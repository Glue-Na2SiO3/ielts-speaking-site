"""复盘评分：优先用大模型，失败或无密钥时退回本地规则引擎。"""
from __future__ import annotations

import re

from . import llm

CORE_FILLERS = re.compile(
    r"\b(um+|uh+|er+|ah+|you know|i mean|sort of|kind of|basically|actually)\b", re.I
)
LIKE_WORD = re.compile(r"\blike\b", re.I)


def find_fillers(text: str) -> list[str]:
    """数口语填充词。'like' 只在作口头禅时算（如 ', like,' / 'like,' ），
    'I like coding' / 'would like to' 里的实义动词不算，避免误扣流利度。"""
    hits = [m.group(0).lower() for m in CORE_FILLERS.finditer(text)]
    for m in LIKE_WORD.finditer(text):
        before = text[:m.start()].rstrip()
        after = text[m.end():].lstrip()
        discourse = (
            (before.endswith(",") and after.startswith(","))
            or after.startswith(",")
            or (before.endswith(",") and after[:1] in ".!?")
        )
        if discourse:
            hits.append("like")
    return hits
CONNECTORS = re.compile(
    r"\b(however|although|though|because|so that|that said|as far as|on balance|"
    r"to a large extent|for example|for instance|in other words|the main reason|"
    r"what's more|what’s more|meanwhile|whereas|in contrast|on top of that)\b",
    re.I,
)
OPENERS = re.compile(
    r"\b(i’d say|i'd say|as far as i’m concerned|as far as i'm concerned|the main reason|"
    r"on balance|so yeah|all in all|i’d like to talk about|i'd like to talk about)\b",
    re.I,
)
WORD = re.compile(r"[A-Za-z][A-Za-z'’-]*")

DIM_NAMES = {
    "fluency": "流利度 Fluency",
    "lexical": "词汇 Lexical",
    "grammar": "语法 Grammar",
    "structure": "结构 Structure",
}
# 打分严格度整体偏移：宽松 +0.4 / 标准 0 / 严格 -0.4（用于本地规则引擎；大模型另给口吻提示）
STRICT_OFFSETS = {"lenient": 0.4, "standard": 0.0, "strict": -0.4}


def _strict_adjust(dims: dict, strict: str = "standard"):
    """按打分严格度整体平移四项分数（0–9 夹紧），返回 (dims, total)。"""
    off = STRICT_OFFSETS.get(strict or "standard", 0.0)
    if off:
        dims = {k: round(_clamp(float(v) + off, 0.0, 9.0), 1) for k, v in dims.items()}
    return dims, round(sum(dims.values()) / max(1, len(dims)), 1)


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def heuristic(text: str, sample: str = "", strict: str = "standard") -> dict:
    """本地规则引擎，和前端旧版算法一致，离线也能出分。"""
    t = " ".join((text or "").split())
    words = WORD.findall(t)
    n = len(words)
    sents = [s for s in re.split(r"(?<=[.!?])\s+", t) if len(s.strip()) > 2]
    avg_len = round(n / len(sents)) if sents else n

    fillers = find_fillers(t)
    connectors = CONNECTORS.findall(t)
    uniq = len({w.lower() for w in words})
    long_words = len([w for w in words if len(w) >= 8])
    ratio = uniq / max(n, 1)

    fluency = _clamp(5.6 + min(n, 160) / 160 * 1.2 - (len(fillers) / max(n, 1)) * 18, 4.5, 8.5)
    if n and n < 25:
        fluency -= 0.6
    lexical = _clamp(5.8 + ratio * 2.2 + min(long_words / max(n, 1), 0.2) * 5, 4.5, 8.8)
    grammar = _clamp(
        5.9 + min(len(connectors), 5) * 0.22 + (0.35 if 8 <= avg_len <= 22 else -0.15), 4.5, 8.6
    )
    structure = _clamp(
        5.7
        + min(len(connectors), 4) * 0.3
        + (0.45 if 40 <= n <= 190 else 0)
        + (0.35 if OPENERS.search(t) else 0),
        4.5,
        8.8,
    )

    dims = {
        "fluency": round(fluency, 1),
        "lexical": round(lexical, 1),
        "grammar": round(grammar, 1),
        "structure": round(structure, 1),
    }
    dims, total = _strict_adjust(dims, strict)

    good: list[str] = []
    bad: list[str] = []

    if n >= 40:
        good.append(f"长度合适：{n} 词，已经能撑满作答时间，不会出现冷场。")
    if len(connectors) >= 2:
        good.append(f"用了 {len(connectors)} 处逻辑连接（however / because / that said 等），答案有推进感。")
    if avg_len >= 8:
        good.append(f"平均句长 {avg_len} 词，句子不是“主谓宾”一刀切，有复合句意识。")
    if ratio > 0.55:
        good.append("用词重复率低，同一个意思换着说法，听起来不像背稿。")
    if not good:
        good.append("愿意开口就是进步，先把答案写完整，再去抠细节。")

    if fillers:
        bad.append(f"出现了 {len(fillers)} 处填充词（um / like / you know），下一轮试着用半秒停顿代替。")
    if len(connectors) < 2:
        bad.append("缺少显性逻辑词，建议至少补一个原因（the main reason is that…）和一个转折（that said…）。")
    if n < 40:
        bad.append(f"只有 {n} 词，回答偏短。补一个具体细节：时间、地点、数字，比形容词有用。")
    if n > 200:
        bad.append(f"写了 {n} 词，考场上说不完；删掉重复解释，留一个最强的例子即可。")
    if not bad:
        bad.append("细节还可以更具体：把 “a lot of food” 换成 “a bowl of noodles with chili oil”。")

    return {
        "total": total,
        "words": n,
        "sentences": len(sents),
        "avgLen": avg_len,
        "fillers": len(fillers),
        "dims": [{"name": DIM_NAMES[k], "score": v} for k, v in dims.items()],
        "good": good[:3],
        "bad": bad[:3],
        "text": _plain(total, n, len(sents), dims, bad),
        "engine": "rule",
        "strictness": strict if strict in STRICT_OFFSETS else "standard",
    }


def _plain(total, n, sents, dims, bad) -> str:
    head = f"【复盘】{total}/9 ｜ {n} 词 · {sents} 句\n"
    body = "  ".join(f"{DIM_NAMES[k]}: {v}" for k, v in dims.items())
    tail = "\n\n改进：\n- " + "\n- ".join(bad)
    return head + body + tail


SYSTEM_PROMPT = """你是雅思口语考官兼教练，评分严格贴合 IELTS Speaking Band Descriptors。
只输出一个 JSON 对象，不要任何解释文字，字段如下：
{
  "fluency": 0-9 的数字(一位小数),
  "lexical": 0-9,
  "grammar": 0-9,
  "structure": 0-9,
  "good": ["最多3条中文点评，指出具体做得好的地方，引用考生原句"],
  "bad": ["最多3条中文可执行建议，必须给出改写示例"],
  "rewrite": "把考生答案改写成本人水平略微拔高、可直接背诵的版本，保持原意，120词以内"
}
评分参考：Fluency 看连贯与停顿填充；Lexical 看词汇多样性与地道搭配；Grammar 看句式复杂度和错误密度；Structure 看是否覆盖题目要点、逻辑推进。
如果考生答案不足 15 词，四项均不超过 5.5，并在 bad 里指出答案过短。"""


def llm_review(question: dict, transcript: str, band_hint: str = "", uid: int | None = None, strict: str = "standard") -> dict:
    q_zh = question.get("q_zh") or ""
    q_en = question.get("q_en") or ""
    sample = question.get("sample") or ""

    user = f"""题目（中文）：{q_zh}
题目（英文）：{q_en}
{f'参考范文（只用于判断要点是否覆盖，不要照抄评分）：{sample[:600]}' if sample else ''}
考生答案（语音转写，可能有个别识别错误，请宽容处理拼写）：
{transcript}
{f'考生目标分数：{band_hint}（点评和改写向这个分数靠拢）' if band_hint else ''}
评分严格度：{ {'lenient': '宽松（多鼓励，分数可略高于实际）', 'strict': '严格（对语法、搭配和重复更挑剔，分数按官方口径从严）'}.get(strict, '标准（按 IELTS 官方口径）') }
请按要求输出 JSON。"""

    raw = llm.chat_json(SYSTEM_PROMPT, user, uid=uid)
    keys = ("fluency", "lexical", "grammar", "structure")
    missing = [k for k in keys if raw.get(k) is None]
    if missing:
        raise ValueError("模型返回缺少评分字段：" + "、".join(missing))
    try:
        dims_raw = {k: float(raw[k]) for k in keys}
    except (TypeError, ValueError) as e:
        raise ValueError("模型返回的评分不是数字") from e
    for k, v in dims_raw.items():
        dims_raw[k] = round(_clamp(v, 0, 9), 1)
    dims_raw, total = _strict_adjust(dims_raw, strict)

    text = " ".join((transcript or "").split())
    words = WORD.findall(text)
    sents = [s for s in re.split(r"(?<=[.!?])\s+", text) if len(s.strip()) > 2]

    good = [str(x) for x in (raw.get("good") or [])][:3] or ["整体表达完整，可以在此基础上打磨细节。"]
    bad = [str(x) for x in (raw.get("bad") or [])][:3] or ["再补充一个具体例子，让答案更有画面感。"]
    rewrite = str(raw.get("rewrite") or "").strip()

    out = {
        "total": total,
        "words": len(words),
        "sentences": len(sents),
        "avgLen": round(len(words) / len(sents)) if sents else len(words),
        "fillers": len(find_fillers(text)),
        "dims": [{"name": DIM_NAMES[k], "score": v} for k, v in dims_raw.items()],
        "good": good,
        "bad": bad,
        "text": _plain(total, len(words), len(sents), dims_raw, bad),
        "engine": "llm",
        "strictness": strict if strict in STRICT_OFFSETS else "standard",
        "rewrite": rewrite,
    }
    return out


def review(question: dict, transcript: str, band_hint: str = "", uid: int | None = None, strict: str = "standard") -> dict:
    """先试大模型，失败则回退规则引擎，并在结果里标注原因。"""
    try:
        return llm_review(question, transcript, band_hint=band_hint, uid=uid, strict=strict)
    except Exception as e:  # noqa: BLE001
        reason = str(e)[:200]
        result = heuristic(transcript, question.get("sample") or "", strict=strict)
        result["engine"] = "rule"
        # 本来就没配密钥是正常的本地规则模式，不当成"AI 失败"来报警
        if "未配置模型或密钥" not in reason:
            result["fallback_reason"] = reason
        return result

