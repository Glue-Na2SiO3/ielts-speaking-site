"""与 OpenAI 兼容接口通讯（聊天打分 / 语音转写），只用标准库。

每次调用都从 aiconf 现读配置，所以在前端改完模型/密钥立即生效，不用重启。
"""
from __future__ import annotations

import json
import mimetypes
import socket
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from . import aiconf
from .config import settings


class LLMError(RuntimeError):
    pass


def http_error_message(code: int, detail: str = "") -> str:
    """把服务商返回的 HTTP 错误翻译成用户能看懂的中文提示（保留状态码方便排查）。"""
    short = (detail or "").strip()[:300]
    if code == 401:
        prefix = "API Key 无效或未通过认证（HTTP 401）"
    elif code == 402:
        prefix = "账户余额不足（HTTP 402）"
    elif code == 403:
        prefix = "没有权限访问该模型或接口（HTTP 403）"
    elif code == 404:
        prefix = "接口地址或模型名不对（HTTP 404）"
    elif code == 429:
        prefix = "请求太频繁或额度已用尽（HTTP 429）"
    elif code >= 500:
        prefix = f"模型服务暂时出错（HTTP {code}）"
    else:
        prefix = f"HTTP {code}"
    return f"{prefix}：{short}" if short else prefix


def net_error_message(e: Exception) -> str:
    reason = getattr(e, "reason", e)
    text = str(reason)
    low = text.lower()
    if isinstance(reason, ConnectionRefusedError) or "10061" in text or "connection refused" in low:
        return "连不上模型服务：连接被拒绝，请检查 Base URL、网络或代理设置"
    if isinstance(reason, (TimeoutError, socket.timeout)) or "timed out" in low:
        return "模型服务响应超时，请稍后重试或检查网络/代理"
    if "getaddrinfo" in low or "name or service not known" in low or "11001" in text:
        return "模型服务域名解析失败，请检查 Base URL 或网络"
    return "网络请求失败：" + text[:200]


def _post_json(url: str, payload: dict, api_key: str, timeout: int) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "ignore")[:500]
        raise LLMError(http_error_message(e.code, detail)) from e
    except Exception as e:  # noqa: BLE001
        raise LLMError(net_error_message(e)) from e


def chat_json(system: str, user: str, *, timeout: int | None = None, uid: int | None = None) -> dict:
    """要求模型返回 JSON 对象。"""
    cfg = aiconf.load(uid)
    if not aiconf.llm_ready(cfg):
        raise LLMError("未配置模型或密钥")

    base_url, api_key, model = aiconf.llm_conf(cfg)
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.3,
        "response_format": {"type": "json_object"},
    }
    url = base_url + "/chat/completions"
    try:
        data = _post_json(url, payload, api_key, timeout or settings.llm_timeout)
    except LLMError as e:
        # 部分 OpenAI 兼容服务不支持 response_format，被 400/422 拒绝时退回普通 JSON 提示
        if not ("HTTP 400" in str(e) or "HTTP 422" in str(e)):
            raise
        payload.pop("response_format", None)
        payload["messages"][0]["content"] += "\n只输出 JSON 对象本身，不要 Markdown 代码块。"
        data = _post_json(url, payload, api_key, timeout or settings.llm_timeout)

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError) as e:
        raise LLMError(f"返回结构异常: {json.dumps(data, ensure_ascii=False)[:300]}") from e

    content = content.strip()
    if content.startswith("```"):
        content = content.strip("`")
        if content.lower().startswith("json"):
            content = content[4:]
    try:
        return json.loads(content)
    except json.JSONDecodeError as e:
        raise LLMError(f"模型未返回合法 JSON: {content[:200]}") from e


def ping(*, timeout: int = 20, uid: int | None = None) -> dict:
    """测试连通性：发一句最小请求，返回耗时和模型名。"""
    cfg = aiconf.load(uid)
    if not aiconf.llm_ready(cfg):
        raise LLMError("还没填密钥，先保存再测试")
    base_url, api_key, model = aiconf.llm_conf(cfg)
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "Reply with the single word: pong"}],
        "max_tokens": 8,
        "temperature": 0,
    }
    data = _post_json(base_url + "/chat/completions", payload, api_key, timeout)
    try:
        reply = data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError) as e:
        raise LLMError(f"返回结构异常: {json.dumps(data, ensure_ascii=False)[:300]}") from e
    return {"model": data.get("model") or model, "reply": reply[:60]}


def transcribe(path: str | Path, *, language: str = "en", prompt: str = "", uid: int | None = None) -> str:
    """调用 /audio/transcriptions 做语音转写（Whisper 兼容）。"""
    cfg = aiconf.load(uid)
    if not aiconf.asr_ready(cfg):
        raise LLMError("未启用语音转写或未填密钥")

    base_url, api_key, model = aiconf.asr_conf(cfg)
    path = Path(path)
    boundary = "----manshuo" + uuid.uuid4().hex
    body = bytearray()

    def field(name: str, value: str) -> None:
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
        body.extend(value.encode("utf-8"))
        body.extend(b"\r\n")

    field("model", model)
    field("language", language)
    field("response_format", "json")
    if prompt:
        field("prompt", prompt[:800])

    ctype = mimetypes.guess_type(path.name)[0] or "audio/webm"
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(
        f'Content-Disposition: form-data; name="file"; filename="{path.name}"\r\n'.encode()
    )
    body.extend(f"Content-Type: {ctype}\r\n\r\n".encode())
    body.extend(path.read_bytes())
    body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode())

    req = urllib.request.Request(
        base_url + "/audio/transcriptions",
        data=bytes(body),
        method="POST",
        headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Authorization": f"Bearer {api_key}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "ignore")[:300]
        raise LLMError(http_error_message(e.code, detail)) from e
    except Exception as e:  # noqa: BLE001
        raise LLMError(net_error_message(e)) from e

    return (data.get("text") or "").strip()

