"""配置：读取 .env / 环境变量。所有密钥只在服务端保存。"""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = BASE_DIR / "web"
SEED_FILE = BASE_DIR / "server" / "seed.json"


def _load_dotenv() -> None:
    """极简 .env 解析，避免额外依赖。"""
    env_file = BASE_DIR / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv()

# 数据目录默认在项目下的 data/；可用 MANSHUO_DATA_DIR 指定独立目录（测试或无痕运行）
DATA_DIR = Path(os.environ.get("MANSHUO_DATA_DIR") or (BASE_DIR / "data")).resolve()
DB_PATH = DATA_DIR / "app.db"
AUDIO_DIR = DATA_DIR / "audio"


def get(key: str, default: str = "") -> str:
    return os.environ.get(key, default).strip()


class Settings:
    host = get("HOST", "127.0.0.1")
    port = int(get("PORT", "8000") or 8000)

    # 简单口令保护：为空表示不校验（本机自用即可）
    access_token = get("ACCESS_TOKEN")

    # 兼容 OpenAI 协议的任意模型服务（豆包方舟 / DeepSeek / 通义 / OpenAI 均可）
    llm_base_url = get("LLM_BASE_URL", "https://api.openai.com/v1")
    llm_api_key = get("LLM_API_KEY")
    llm_model = get("LLM_MODEL", "gpt-4o-mini")
    llm_timeout = int(get("LLM_TIMEOUT", "60") or 60)

    # 语音转写：同样走 OpenAI 兼容的 /audio/transcriptions
    asr_base_url = get("ASR_BASE_URL") or llm_base_url
    asr_api_key = get("ASR_API_KEY") or llm_api_key
    asr_model = get("ASR_MODEL", "whisper-1")

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key)

    @property
    def asr_enabled(self) -> bool:
        return bool(self.asr_api_key)


settings = Settings()
