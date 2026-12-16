"""AI 接入配置：前端可随时切换服务商、填密钥，存进 SQLite，改完立刻生效（不用重启、不用改 .env）。

优先级：数据库里的设置 > .env > 内置默认值。
密钥只存在服务端，前端只能看到掩码。
"""
from __future__ import annotations

import json

from . import db
from .config import settings as env

META_KEY = "ai_settings"

# 预设：前端下拉框就是照这个渲染的
PROVIDERS: list[dict] = [
    {
        "id": "deepseek", "label": "DeepSeek", "note": "便宜、国内直连，推荐",
        "base_url": "https://api.deepseek.com/v1",
        "model": "deepseek-chat",
        "models": ["deepseek-chat", "deepseek-reasoner"],
        "asr": False,
    },
    {
        "id": "ark", "label": "豆包 · 火山方舟", "note": "模型要填接入点 ID（ep-xxxx），国内直连",
        "base_url": "https://ark.cn-beijing.volces.com/api/v3",
        "model": "",
        "models": [],
        "asr": False,
    },
    {
        "id": "dashscope", "label": "通义千问", "note": "阿里云百炼，OpenAI 兼容模式",
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "model": "qwen-plus",
        "models": ["qwen-plus", "qwen-max", "qwen-turbo"],
        "asr": False,
    },
    {
        "id": "openai", "label": "OpenAI", "note": "需要能连外网；自带语音转写",
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "models": ["gpt-4o-mini", "gpt-4o"],
        "asr": True,
    },
    {
        "id": "custom", "label": "自定义（OpenAI 兼容）", "note": "自己填 base_url 和模型名",
        "base_url": "",
        "model": "",
        "models": [],
        "asr": True,
    },
]

DEFAULT_PROVIDER = "deepseek"
FIELDS = ("provider", "base_url", "model", "api_key", "asr_enabled", "asr_local",
          "asr_base_url", "asr_model", "asr_api_key")


def provider_of(pid: str) -> dict:
    return next((p for p in PROVIDERS if p["id"] == pid), PROVIDERS[0])


def _defaults() -> dict:
    p = provider_of(DEFAULT_PROVIDER)
    return {
        "provider": p["id"],
        "base_url": p["base_url"],
        "model": p["model"],
        "api_key": "",
        "asr_enabled": False,
        "asr_local": True,   # 装了本地模型就默认开，用户不用配任何东西
        "asr_base_url": "",
        "asr_model": "whisper-1",
        "asr_api_key": "",
    }


def load(uid: int | None = None) -> dict:
    """读某个用户的配置；从没保存过就按 .env 兜底（.env 也没填就用 DeepSeek 预设）。

    uid 为空时按“机器默认”处理（服务启动日志、健康检查用），取第一个用户。
    """
    if uid is None:
        users = db.users()
        uid = users[0]["id"] if users else 0
    cfg = _defaults()
    raw = db.get_ai(uid) if uid else None

    if raw:
        try:
            stored = json.loads(raw)
        except json.JSONDecodeError:
            stored = {}
        for k in FIELDS:
            if k in stored:
                cfg[k] = stored[k]
        return cfg

    # 首次：把 .env 里已有的迁移进来（用户之前可能配过）
    if env.llm_api_key:
        cfg.update(provider="custom", base_url=env.llm_base_url, model=env.llm_model,
                   api_key=env.llm_api_key)
    if env.asr_api_key:
        cfg.update(asr_enabled=True, asr_base_url=env.asr_base_url,
                   asr_model=env.asr_model, asr_api_key=env.asr_api_key)
    return cfg


def save(uid: int, patch: dict) -> dict:
    cfg = load(uid)
    for k in FIELDS:
        if k in patch and patch[k] is not None:
            cfg[k] = patch[k]
    cfg["provider"] = cfg["provider"] or DEFAULT_PROVIDER
    cfg["asr_enabled"] = bool(cfg["asr_enabled"])
    db.save_ai(uid, json.dumps(cfg, ensure_ascii=False))
    return cfg


def clear_key(uid: int) -> dict:
    return save(uid, {"api_key": "", "asr_api_key": "", "asr_enabled": False})


# ---------------- 生效配置 ----------------
def llm_ready(cfg: dict | None = None) -> bool:
    cfg = cfg or load()
    return bool(cfg.get("api_key") and cfg.get("base_url") and cfg.get("model"))


def llm_conf(cfg: dict | None = None) -> tuple[str, str, str]:
    cfg = cfg or load()
    return cfg["base_url"].rstrip("/"), cfg["api_key"], cfg["model"]


def asr_local_on(cfg: dict | None = None) -> bool:
    cfg = cfg or load()
    return bool(cfg.get("asr_local"))


def local_asr_installed() -> bool:
    """只有「包装好了 + 模型文件在本地」才算真能用，否则前端别承诺转写。"""
    try:
        from . import localasr

        return localasr.available() and localasr.model_present()
    except Exception:  # noqa: BLE001
        return False


def asr_ready(cfg: dict | None = None) -> bool:
    cfg = cfg or load()
    if asr_local_on(cfg):
        return local_asr_installed()
    if not cfg.get("asr_enabled"):
        return False
    return bool(cfg.get("asr_api_key") and (cfg.get("asr_base_url") or cfg.get("base_url")))


def asr_conf(cfg: dict | None = None) -> tuple[str, str, str]:
    cfg = cfg or load()
    base = (cfg.get("asr_base_url") or cfg.get("base_url") or "").rstrip("/")
    return base, cfg.get("asr_api_key") or cfg.get("api_key") or "", cfg.get("asr_model") or "whisper-1"


def public(uid: int | None = None) -> dict:
    """给前端看的：密钥只回掩码。"""
    cfg = load(uid)
    key = cfg.get("api_key") or ""
    p = provider_of(cfg.get("provider"))
    return {
        "provider": cfg.get("provider"),
        "provider_label": p["label"],
        "base_url": cfg.get("base_url"),
        "model": cfg.get("model"),
        "model_options": p["models"],
        "has_key": bool(key),
        "key_hint": ("****" + key[-4:]) if len(key) >= 8 else ("****" if key else ""),
        "asr_enabled": bool(cfg.get("asr_enabled")),
        "asr_local": bool(cfg.get("asr_local")),
        "asr_local_installed": local_asr_installed(),
        "asr_mode": "local" if cfg.get("asr_local") else ("cloud" if cfg.get("asr_enabled") else "off"),
        "asr_base_url": cfg.get("asr_base_url"),
        "asr_model": cfg.get("asr_model"),
        "asr_has_key": bool(cfg.get("asr_api_key")),
        "ready": llm_ready(cfg),
        "asr_ready": asr_ready(cfg),
    }
