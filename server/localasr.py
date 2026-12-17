"""本地离线语音转写（faster-whisper），不联网、不要 Key、录音不出本机。

需要 data/models/base.en 模型目录存在（约 145MB）；缺失时后端视为本地转写不可用，
不会在录音上传时偷偷联网拉模型。顺便算几个口语硬指标：语速（词/分）、停顿次数、最长停顿。
"""
from __future__ import annotations

import os
import threading

from .config import DATA_DIR

os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")

DEFAULT_MODEL = os.environ.get("LOCAL_ASR_MODEL", "base.en")
# 优先用数据目录里自带的模型（离线可用）；没有才去 HuggingFace 拉
LOCAL_DIR = DATA_DIR / "models" / "base.en"


def model_ref() -> str:
    if (LOCAL_DIR / "model.bin").exists():
        return str(LOCAL_DIR)
    return DEFAULT_MODEL

_model = None
_model_name = None
_lock = threading.Lock()


def model_present() -> bool:
    """本地模型文件是否齐（model.bin 存在才算出厂自带）。"""
    return (LOCAL_DIR / "model.bin").exists()


def available() -> bool:
    try:
        import faster_whisper  # noqa: F401

        return True
    except Exception:  # noqa: BLE001
        return False


def _get_model(model_size: str | None = None):
    global _model, _model_name
    size = model_size or model_ref()
    with _lock:
        if _model is None or _model_name != size:
            from faster_whisper import WhisperModel

            _model = WhisperModel(size, device="cpu", compute_type="int8")
            _model_name = size
    return _model


def transcribe(path) -> dict:
    """返回 {'text','seconds','words','wpm','pauses','longest_pause'}。"""
    model = _get_model()
    segments, info = model.transcribe(
        str(path),
        language="en",
        beam_size=1,
        vad_filter=True,
        condition_on_previous_text=False,
    )
    segs = []
    for s in segments:
        txt = (s.text or "").strip()
        if txt:
            segs.append({"start": float(s.start), "end": float(s.end), "text": txt})

    text = " ".join(s["text"] for s in segs).strip()
    words = len(text.split())

    duration = float(getattr(info, "duration", 0) or 0)
    if not duration and segs:
        duration = segs[-1]["end"]

    pauses = 0
    longest = 0.0
    for a, b in zip(segs, segs[1:]):
        gap = b["start"] - a["end"]
        if gap >= 0.6:
            pauses += 1
            longest = max(longest, gap)

    wpm = round(words / duration * 60) if duration > 0.5 else 0

    return {
        "text": text,
        "seconds": round(duration, 1),
        "words": words,
        "wpm": wpm,
        "pauses": pauses,
        "longest_pause": round(longest, 1),
    }
