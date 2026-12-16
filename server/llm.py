"""与 OpenAI 兼容接口通讯（聊天打分 / 语音转写），只用标准库。

每次调用都从 aiconf 现读配置，所以在前端改完模型/密钥立即生效，不用重启。
"""
from __future__ import annotations

import json
import mimetypes
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from . import aiconf
from .config import settings


class LLMError(RuntimeError):
    pass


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
        raise LLMError(f"HTTP {e.code}: {detail}") from e
    except Exception as e:  # noqa: BLE001
        raise LLMError(str(e)) from e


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
        raise LLMError(f"HTTP {e.code}: {detail}") from e
    except Exception as e:  # noqa: BLE001
        raise LLMError(str(e)) from e

    return (data.get("text") or "").strip()

