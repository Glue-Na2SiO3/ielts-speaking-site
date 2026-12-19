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

# ---------------- 逐句诊断 / 地道替换 / 逻辑建议 / 发音预估（v3.3） ----------------
ISSUE_LABELS = {
    "filler": "卡顿填充",
    "repetition": "重复",
    "self_fix": "自我修正",
    "chinglish": "中式表达",
    "grammar": "语法错误",
    "collocation": "搭配错误",
}

# 中文母语者高频中式表达：(正则, 更地道的说法, 简短说明)
CHINGLISH_RULES = [
    (r"\blearn(?:ing)?\s+(?:a lot of\s+)?knowledge\b", "gain knowledge / pick up useful skills", "learn 不直接接 knowledge"),
    (r"\bopen\s+the\s+(light|lights|tv|television|air conditioner|computer)\b", r"turn on the \1", "开灯 / 开电视用 turn on"),
    (r"\bclose\s+the\s+(light|lights|tv|television|air conditioner|computer)\b", r"turn off the \1", "关灯 / 关电视用 turn off"),
    (r"\bvery\s+like\b", "really enjoy / be really into", "very 不修饰动词"),
    (r"\bi\s+very\s+(agree|like|want|hope)\b", r"I really \1 / I strongly agree", "very 不直接修饰动词"),
    (r"\baccording\s+to\s+my\s+opinion\b", "in my view / from my perspective", "according to 后面接别人 / 资料"),
    (r"\bwith\s+the\s+development\s+of\s+(society|science and technology|the economy)\b", "as society changes / nowadays", "万能开头太模板，换成具体场景"),
    (r"\b(?:my|the)\s+english\s+level\b", "my English (skills) / how well I speak English", "level 太笼统"),
    (r"\bplay\s+(?:the\s+)?(?:phone|mobile phone)\b", "use my phone / scroll on my phone", "手机用 use / check"),
    (r"\bwatch\s+the\s+phone\b", "check my phone / look at my phone", "看手机用 check / look at"),
    (r"\bi\s+have\s+a\s+good\s+mood\b", "I'm in a good mood", "情绪用 be in a mood"),
    (r"\bstudy\s+knowledge\b", "study a subject / gain knowledge", "study 后面接学科或具体内容"),
    (r"\bi\s+very\s+interesting\b", "I'm really interested in it", "人感兴趣用 interested"),
]

# 高频语法错误：(正则, 正确写法, 说明)
GRAMMAR_RULES = [
    (r"\bi\s+am\s+agree\b", "I agree", "agree 本身是动词，不加 am"),
    (r"\b(he|she|it)\s+don't\b", r"\1 doesn't", "第三人称单数用 doesn't"),
    (r"\b(he|she|it)\s+(go|want|like|think|have|do|say|make|take|live|work)\b", r"\1 \2s (have→has, go→goes)", "第三人称单数动词要变形"),
    (r"\bthere\s+(?:have|has)\s+(?:many|much|a lot of|some|a|an)\b", "there is / there are ...", "「有」用 there be，不用 there have"),
    (r"\bthere\s+is\s+(?:many|several|a lot of|two|three|some)\b", "there are ...", "复数主语用 there are"),
    (r"\bdidn't\s+(went|saw|ate|took|made|came|got|had|did)\b", r"didn't \1 (用原形: go/see/eat/take/make/come/get/have/do)", "didn't 后面用动词原形"),
    (r"\bmore\s+(better|bigger|easier|faster|happier|cheaper|taller|smaller|older|worse)\b", r"\1", "比较级不要叠 more"),
    (r"\b(informations|advices|furnitures|equipments|homeworks|knowledges)\b", r"\1 (去掉 s: information/advice/furniture/equipment/homework/knowledge)", "不可数名词不加 s"),
    (r"\bpeoples\b", "people", "people 本身就是复数"),
    (r"\bpeople\s+is\b", "people are", "people 是复数"),
    (r"\b(?:have|has)\s+went\b", "have/has gone", "have 后用过去分词 gone"),
    (r"\b(?:have|has)\s+ate\b", "have/has eaten", "have 后用过去分词 eaten"),
    (r"\b(?:have|has)\s+did\b", "have/has done", "have 后用过去分词 done"),
    (r"\b(?:i)\s+(?:am|was)\s+boring\b", "I am/was bored", "说自己觉得无聊用 bored"),
    (r"\ba\s+(apple|orange|egg|umbrella|island|interesting|old|english|idea|open|email|easy|amazing|important|hour)\b", r"an \1", "元音音素前用 an"),
    (r"\ban\s+(university|uniform|useful|european|one)\b", r"a \1", "辅音音素前用 a"),
    (r"\bdoesn't\s+(likes|wants|knows|works|goes|has|thinks|makes)\b", r"doesn't \1 (去掉 s: like/want/know/work/go/have/think/make)", "doesn't 后面用动词原形"),
    (r"\bmany\s+(student|friend|book|place|thing|people is)\b", r"many \1s", "many 后面用复数"),
    (r"\beveryone\s+(are|have)\b", "everyone is / has", "everyone 作主语用单数"),
]

# 搭配错误：(正则, 正确搭配, 说明)
COLLOCATION_RULES = [
    (r"\bdo\s+(?:a\s+)?mistake(s)?\b", "make a mistake / make mistakes", "mistake 搭配 make"),
    (r"\bmake\s+(?:my\s+|the\s+)?homework\b", "do my homework", "作业用 do"),
    (r"\blook\s+(?:at\s+)?tv\b", "watch TV", "看电视用 watch"),
    (r"\bsay\s+a\s+question\b", "ask a question", "提问用 ask"),
    (r"\bmake\s+a\s+photo\b", "take a photo", "拍照用 take"),
    (r"\btake\s+a\s+decision\b", "make a decision", "做决定用 make"),
    (r"\bdo\s+a\s+choice\b", "make a choice", "做选择用 make"),
    (r"\bmake\s+an\s+exam\b", "take an exam", "参加考试用 take"),
    (r"\bgo\s+to\s+home\b", "go home", "home 前不加 to"),
    (r"\bdiscuss\s+about\b", "discuss (不加 about)", "discuss 是及物动词"),
    (r"\bmarry\s+with\b", "marry sb / get married to", "marry 不接 with"),
    (r"\bcontact\s+with\b", "contact sb / get in touch with", "contact 不接 with"),
    (r"\bvery\s+enjoy\b", "really enjoy", "very 不修饰动词"),
]

# 自我修正信号
SELF_FIX_RE = re.compile(
    r"\b(sorry,?\s+i\s+mean|i\s+mean|i\s+meant|or\s+rather|no\s+wait|wait,?\s+no|let\s+me\s+rephrase|what\s+i\s+mean\s+is)\b",
    re.I,
)
REPEAT_RE = re.compile(r"\b([A-Za-z][A-Za-z'’-]{0,20})\s+\1(?:\s+\1)?\b", re.I)

# 高分替换：把常见「安全词」升级成更像 7+ 的表达
UPGRADE_MAP = [
    (r"\bvery\s+good\b|\bvery\s+great\b", "excellent / fantastic / impressive", "具体形容好在哪"),
    (r"\bvery\s+bad\b|\bvery\s+terrible\b", "awful / dreadful / disappointing", "换成有画面感的贬义词"),
    (r"\bvery\s+big\b|\bvery\s+large\b", "enormous / massive / spacious", "大而不空"),
    (r"\bvery\s+small\b|\bvery\s+little\b", "tiny / compact / cosy", "小得可爱 / 紧凑"),
    (r"\bvery\s+important\b|\bvery\s+necessary\b", "crucial / essential / vital", "重要程度更明确"),
    (r"\bvery\s+happy\b|\bvery\s+glad\b", "delighted / thrilled / over the moon", "情绪更饱满"),
    (r"\bvery\s+interesting\b|\bvery\s+fun\b", "fascinating / captivating / enjoyable", "有趣也更具体"),
    (r"\bvery\s+tired\b|\bvery\s+busy\b", "exhausted / swamped / snowed under", "疲惫 / 忙的地道说法"),
    (r"\bvery\s+often\b", "quite frequently / on a regular basis", "频率副词升级"),
    (r"\ba\s+lot\s+of\b", "plenty of / a great deal of / numerous", "量词更丰富"),
    (r"\bi\s+think\b", "In my view / Personally, I'd say", "观点句换开头"),
    (r"\bi\s+like\b", "I'm really into / I'm fond of", "喜欢不只是 like"),
    (r"\bmore\s+and\s+more\b", "an increasing number of / a growing number of", "越来越多更书面"),
    (r"\bnowadays\b", "These days / At the moment", "开头别总用 Nowadays"),
    (r"\bmany\s+people\s+think\b", "A lot of people believe / It's widely felt that", "引出观点更自然"),
    (r"\bin\s+a\s+word\b", "All in all / On balance", "总结别用中式 In a word"),
    (r"\bvery\s+beautiful\b", "stunning / picturesque", "景色 / 人好看更具体"),
    (r"\bvery\s+hard\b", "demanding / challenging", "难 / 努力换词"),
    (r"\bget\s+better\b", "improve / pick up / make progress", "进步不止 get better"),
    (r"\ba\s+good\s+way\b", "an effective way / a great approach", "好方法更具体"),
]

# 语音估算：检测不到音频数据时也给出基于文本的粗略参考
def _num(v):
    try:
        f = float(v)
        return f if f == f and f not in (float("inf"), float("-inf")) else None
    except (TypeError, ValueError):
        return None


def clean_speech(raw) -> dict | None:
    """校验前端传来的语音指标（语速 / 停顿），脏数据直接丢弃。"""
    if not isinstance(raw, dict):
        return None
    out: dict = {}
    for key, hi in (("seconds", 3600), ("words", 5000), ("wpm", 400), ("pauses", 1000), ("longest_pause", 600)):
        if key not in raw:
            continue
        v = _num(raw.get(key))
        if v is None or v < 0 or v > hi:
            continue
        out[key] = round(v, 2)
    if not out:
        return None
    if "wpm" not in out and out.get("seconds", 0) > 0.5 and "words" in out:
        out["wpm"] = round(out["words"] / out["seconds"] * 60, 1)
    return out or None


def _match_rules(rules, sentence: str):
    hits = []
    for pat, better, hint in rules:
        for m in re.finditer(pat, sentence, re.I):
            fixed = better
            if m.groups():
                for gi in range(1, len(m.groups()) + 1):
                    gv = m.group(gi)
                    fixed = fixed.replace("\\%d" % gi, gv if gv is not None else "")
            else:
                fixed = fixed.replace(r"\1", "")
            hits.append({"text": m.group(0), "better": fixed, "hint": hint, "start": m.start(), "end": m.end()})
    return hits


def diagnose(text: str) -> dict:
    """逐句标注问题 + 高分替换 + 逻辑建议（不依赖大模型，离线也可用）。"""
    t = " ".join((text or "").split())
    if not t:
        return {"issues": [], "issue_count": 0, "upgrades": [], "logic_tips": []}
    raw_sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", t) if len(s.strip()) > 1]
    if not raw_sents and t:
        raw_sents = [t]
    issues = []
    for idx, sent in enumerate(raw_sents[:24]):
        probs = []
        seen = set()
        spans: list[tuple[int, int]] = []

        def add(kind, text, better="", hint="", span=None):
            key = (kind, text.lower())
            if key in seen or len(probs) >= 5:
                return
            if span and any(not (span[1] <= s or span[0] >= e) for s, e in spans):
                return
            seen.add(key)
            if span:
                spans.append(span)
            probs.append({"type": kind, "label": ISSUE_LABELS[kind], "text": text, "better": better, "hint": hint})

        # 自我修正（放在填充词之前，避免 I mean 重复计）
        for m in SELF_FIX_RE.finditer(sent):
            add("self_fix", m.group(0), "想好整句再开口，非改不可时用半拍停顿 + 重说关键词", "自我修正会打断连贯，流利度扣分", m.span())
        # 填充词
        for f in find_fillers(sent):
            if f == "i mean" and any(p["type"] == "self_fix" for p in probs):
                continue
            add("filler", f, "用 0.5 秒安静停顿代替 um / like / you know", "口头禅少一个，流利度立刻好看")
        # 重复词
        for m in REPEAT_RE.finditer(sent):
            add("repetition", m.group(0), m.group(1), "同一个词连续重复，删掉多余的", m.span())
        for m in _match_rules(CHINGLISH_RULES, sent):
            add("chinglish", m["text"], m["better"], m["hint"], (m["start"], m["end"]))
        for m in _match_rules(GRAMMAR_RULES, sent):
            add("grammar", m["text"], m["better"], m["hint"], (m["start"], m["end"]))
        for m in _match_rules(COLLOCATION_RULES, sent):
            add("collocation", m["text"], m["better"], m["hint"], (m["start"], m["end"]))
        if probs:
            issues.append({"index": idx, "sentence": sent[:280], "problems": probs})

    # 高分替换
    upgrades = []
    seen_up = set()
    for pat, to, note in UPGRADE_MAP:
        for m in re.finditer(pat, t, re.I):
            low = m.group(0).lower()
            if low in seen_up:
                continue
            seen_up.add(low)
            upgrades.append({"from": m.group(0), "to": to, "note": note})
            if len(upgrades) >= 5:
                break
        if len(upgrades) >= 5:
            break

    # 逻辑建议
    low = t.lower()
    logic_tips = []
    words = WORD.findall(t)
    first = (raw_sents[0].lower() if raw_sents else "")
    direct = bool(re.search(r"\b(i'?d say|i think|i believe|in my view|well|actually|yes|no|definitely|personally|as far as)\b", first)) or len(WORD.findall(first)) <= 14
    if words and not direct:
        logic_tips.append("开头先直接回应题目（Well, I'd say… / Personally, …），别绕圈。")
    if not re.search(r"\b(because|since|as\s+\w+\s+is|the main reason|that's why)\b", low):
        logic_tips.append("补一个原因：the main reason is that… / because…，让观点站得住。")
    if not re.search(r"\b(for example|for instance|such as|like when|once i|last (week|year|summer|winter)|when i was)\b", low):
        logic_tips.append("加一个具体例子：for example, last week I…，细节比形容词更有说服力。")
    if not re.search(r"\b(however|although|though|that said|on the other hand|but\s|whereas|even though)\b", low):
        logic_tips.append("加一句让步或转折：That said, … / Although it's …, I still…，Part 3 尤其加分。")
    last = (raw_sents[-1].lower() if raw_sents else "")
    if words and not re.search(r"\b(so overall|all in all|overall|which is why|that's why|i really|i'd love|in short|on balance)\b", last):
        logic_tips.append("最后用一句感受 / 总结收束：So overall, … / which is why I really enjoy it.")
    if 0 < len(words) < 30:
        logic_tips.insert(0, "答案偏短：按「回答 → 原因 → 例子 → 感受」四步扩到 3–4 句。")
    return {
        "issues": issues,
        "issue_count": sum(len(x["problems"]) for x in issues),
        "upgrades": upgrades,
        "logic_tips": logic_tips[:5],
    }


def estimate_pronunciation(text: str, speech: dict | None = None, strict: str = "standard") -> dict:
    """发音预估：有语音指标（语速 / 停顿）时按指标估，纯文本时给粗略参考。
    说明：这不是真实的声学发音测评，只用于练习时的方向提示。"""
    t = " ".join((text or "").split())
    sp = clean_speech(speech)
    off = STRICT_OFFSETS.get(strict or "standard", 0.0)
    weak: list[str] = []
    tips = ["对照示范答案跟读：先切「🐢 慢速 0.75×」逐句模仿，再录一段和原句对比。",
            "录音回放切 0.75×，听自己的重音、句尾语调和词尾有没有吞掉。"]
    generic = ["词尾 -ed / -s / -es 读出来（worked / wants / places）",
               "th /θ/ /ð/ 别读成 s / z（think / this / three）",
               "双元音 /eɪ/ /aɪ/ /əʊ/ 滑动到位，别读成单元音"]
    if sp:
        source = "audio"
        wpm = sp.get("wpm") or 0
        seconds = sp.get("seconds") or 0
        pauses = sp.get("pauses") or 0
        longest = sp.get("longest_pause") or 0
        score = 6.6
        if wpm and 118 <= wpm <= 170:
            score += 0.45
        elif wpm:
            if wpm < 90:
                score -= min(1.3, (90 - wpm) / 45)
                weak.append(f"语速偏慢（约 {round(wpm)} 词/分）：先把常用句型练熟，目标 120–160 词/分。")
            elif wpm < 118:
                score -= 0.15
                weak.append(f"语速略慢（约 {round(wpm)} 词/分）：减少思考停顿，可以跟读范文找节奏。")
            elif wpm > 190:
                score -= min(1.1, (wpm - 190) / 70)
                weak.append(f"语速偏快（约 {round(wpm)} 词/分）：容易吞音，刻意在连接词后停半拍。")
            elif wpm > 170:
                score -= 0.1
                weak.append(f"语速稍快（约 {round(wpm)} 词/分）：关键实词放慢、读清楚。")
        if seconds > 0:
            ppm = pauses / max(seconds / 60, 0.25)
            if ppm > 6:
                score -= min(1.0, (ppm - 6) * 0.1)
                weak.append(f"停顿偏多（每分钟约 {round(ppm)} 次）：用 well / I mean 前先停半拍再组织下一句。")
            elif ppm <= 2.5:
                score += 0.25
        if longest >= 4:
            score -= 0.45
            weak.append(f"最长停顿约 {round(longest, 1)} 秒：卡住时用一句救场句（That's a good question…）接住。")
        if 0 < seconds < 12:
            score -= 0.5
            weak.append("录音较短，发音样本不够，练到 30 秒以上估分会更稳。")
        metrics = {"wpm": round(wpm) if wpm else None, "seconds": round(seconds, 1) if seconds else None,
                   "pauses": int(pauses), "longest_pause": round(longest, 1)}
        if not weak:
            weak.append("语速和停顿接近自然交流，继续保持；重点抠个别音的口型。")
    else:
        source = "text"
        words = WORD.findall(t)
        n = len(words)
        sents = [s for s in re.split(r"(?<=[.!?])\s+", t) if s.strip()]
        avg = n / max(1, len(sents))
        fillers = find_fillers(t)
        score = 6.0 + (0.3 if 8 <= avg <= 20 else 0) - min(0.8, len(fillers) * 0.2)
        score += 0.25 if len([w for w in words if len(w) >= 8]) / max(1, n) >= 0.12 else 0
        if fillers:
            weak.append("卡壳时容易带出 um / uh：" + "、".join(sorted(set(fillers))[:3]) + "，试着用半秒停顿代替。")
        weak.extend(generic[:2])
        metrics = {"words": n, "avg_sentence": round(avg, 1)}
    score = round(_clamp(score + off, 0.0, 9.0), 1)
    return {
        "score": score,
        "source": source,
        "label": "基于语速与停顿估算" if source == "audio" else "基于文本粗略估算",
        "disclaimer": "发音预估用于练习方向参考，不是真实声学测评；接入语音评测服务后可升级为准确发音分。",
        "metrics": metrics,
        "weak_points": weak[:4],
        "tips": tips,
    }


def _attach_diagnostics(result: dict, text: str, speech: dict | None, strict: str) -> dict:
    if not isinstance(result, dict):
        return result
    if "issues" not in result or "upgrades" not in result or "logic_tips" not in result:
        result.update(diagnose(text))
    if "pronunciation" not in result:
        result["pronunciation"] = estimate_pronunciation(text, speech, strict)
    return result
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


def heuristic(text: str, sample: str = "", strict: str = "standard", speech: dict | None = None) -> dict:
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

    out = {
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
    return _attach_diagnostics(out, t, speech, strict)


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
  "rewrite": "把考生答案改写成本人水平略微拔高、可直接背诵的版本，保持原意，120词以内",
  "issues": [{"index": 0, "sentence": "原句", "problems": [{"type": "grammar|chinglish|collocation|filler|repetition|self_fix", "text": "原词", "better": "更地道的写法", "hint": "简短中文说明"}]}],
  "upgrades": [{"from": "原文里的普通表达", "to": "7+ 地道替换", "note": "为什么更好"}],
  "logic_tips": ["最多3条中文逻辑优化建议"]
}
评分参考：Fluency 看连贯与停顿填充；Lexical 看词汇多样性与地道搭配；Grammar 看句式复杂度和错误密度；Structure 看是否覆盖题目要点、逻辑推进。
逐句诊断请只引用考生原文中真实出现的问题，不要编造；没有问题时 issues 返回空数组。
如果考生答案不足 15 词，四项均不超过 5.5，并在 bad 里指出答案过短。"""


def llm_review(question: dict, transcript: str, band_hint: str = "", uid: int | None = None, strict: str = "standard", speech: dict | None = None) -> dict:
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

    diag = diagnose(text)
    # 大模型如果按提示词给出了句式诊断 / 替换 / 逻辑建议，清洗后优先采用；没有就用本地规则诊断
    raw_issues = _clean_llm_issues(raw.get("issues"))
    if raw_issues:
        diag["issues"] = raw_issues
        diag["issue_count"] = sum(len(x["problems"]) for x in raw_issues)
    raw_up = _clean_llm_upgrades(raw.get("upgrades"))
    if raw_up:
        diag["upgrades"] = raw_up
    raw_tips = [str(x).strip()[:160] for x in (raw.get("logic_tips") or []) if isinstance(x, (str, int, float)) and str(x).strip()][:5]
    if raw_tips:
        diag["logic_tips"] = raw_tips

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
        "issues": diag["issues"],
        "issue_count": diag["issue_count"],
        "upgrades": diag["upgrades"],
        "logic_tips": diag["logic_tips"],
        "pronunciation": estimate_pronunciation(text, speech, strict),
    }
    return out


def _clean_llm_issues(raw) -> list:
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw[:24]:
        if not isinstance(item, dict):
            continue
        sentence = str(item.get("sentence") or "").strip()[:280]
        probs_raw = item.get("problems") if isinstance(item.get("problems"), list) else []
        probs = []
        for p in probs_raw[:5]:
            if not isinstance(p, dict):
                continue
            kind = str(p.get("type") or "grammar").strip().lower()
            if kind not in ISSUE_LABELS:
                kind = "grammar"
            probs.append({
                "type": kind,
                "label": ISSUE_LABELS[kind],
                "text": str(p.get("text") or "")[:120],
                "better": str(p.get("better") or "")[:160],
                "hint": str(p.get("hint") or "")[:160],
            })
        if probs and sentence:
            out.append({"index": int(item.get("index") or len(out)), "sentence": sentence, "problems": probs})
    return out


def _clean_llm_upgrades(raw) -> list:
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw[:5]:
        if not isinstance(item, dict):
            continue
        frm = str(item.get("from") or "").strip()[:80]
        to = str(item.get("to") or "").strip()[:120]
        if frm and to:
            out.append({"from": frm, "to": to, "note": str(item.get("note") or "")[:120]})
    return out


def review(question: dict, transcript: str, band_hint: str = "", uid: int | None = None,
           strict: str = "standard", speech: dict | None = None) -> dict:
    """先试大模型，失败则回退规则引擎，并在结果里标注原因。"""
    try:
        result = llm_review(question, transcript, band_hint=band_hint, uid=uid, strict=strict, speech=speech)
        return _attach_diagnostics(result, transcript, speech, strict)
    except Exception as e:  # noqa: BLE001
        reason = str(e)[:200]
        result = heuristic(transcript, question.get("sample") or "", strict=strict, speech=speech)
        result["engine"] = "rule"
        # 本来就没配密钥是正常的本地规则模式，不当成"AI 失败"来报警
        if "未配置模型或密钥" not in reason:
            result["fallback_reason"] = reason
        return result


# ---------------- 考官追问（v3.7）：大模型顺着回答追问，无 Key / 失败时用离线模板 ----------------
FOLLOWUP_STOP = {
    "this", "that", "these", "those", "there", "their", "them", "then", "than", "they", "with", "from",
    "your", "yours", "about", "would", "could", "should", "really", "because", "which", "while", "where",
    "when", "what", "with", "have", "has", "had", "been", "being", "were", "was", "are", "is", "am", "will",
    "just", "very", "much", "many", "some", "more", "most", "also", "like", "people", "think", "thing",
    "things", "good", "well", "make", "makes", "made", "take", "takes", "took", "time", "times", "know",
    "want", "need", "much", "such", "only", "even", "still", "into", "over", "after", "before", "every",
    "always", "usually", "often", "sometimes", "never", "here", "there", "other", "another", "first",
    "last", "year", "years", "day", "days", "going", "get", "gets", "got", "can", "cannot", "dont", "don't",
    "im", "i'm", "its", "it's", "you", "yourself", "myself", "himself", "herself", "ourselves",
}
FOLLOWUP_TEMPLATES = {
    1: [
        ("You mentioned {kw}. Could you tell me a bit more about it?", "你提到了 {kw}，能再多说一点吗？",
         "用 2–3 句补一个具体细节：什么时候、和谁、发生了什么。"),
        ("Why is {kw} important to you?", "为什么 {kw} 对你很重要？",
         "先给直接原因（the main reason is that…），再补一个小例子。"),
        ("How often do you do or experience {kw}? Has it changed since you were younger?",
         "你多久会有一次 {kw} 相关的经历？和你小时候相比有变化吗？",
         "用 usually / these days 对比过去，注意时态。"),
        ("Is {kw} something you would recommend to a friend? Why or why not?",
         "你会把 {kw} 推荐给朋友吗？为什么？",
         "先表态，再给理由和一个让步（That said…）。"),
    ],
    2: [
        ("You talked about {kw}. Why was that experience so memorable for you?",
         "你讲到了 {kw}。为什么那段经历让你印象这么深？",
         "抓一个细节：当时的一个画面 / 一句话 / 一种感受。"),
        ("What would you do differently if you could experience {kw} again?",
         "如果能重新经历一次 {kw}，你会有什么不同的做法？",
         "用 If I could…, I would… 的虚拟语气。"),
        ("How did {kw} affect the people who were with you?",
         "当时的 {kw} 对和你在一起的人有什么影响？",
         "把镜头分一点给别人，答案会更立体。"),
        ("Would you recommend {kw} to other students? Why?",
         "你会把 {kw} 推荐给其他学生吗？为什么？",
         "用一句感受收束：So overall, …"),
    ],
    3: [
        ("Why do you think {kw} has become more common in recent years?",
         "你觉得为什么近年来 {kw} 越来越常见？",
         "用「观点 → 原因 → 例子 → 让步」四步展开。"),
        ("How might {kw} change in the future?", "未来 {kw} 可能会发生什么变化？",
         "用 I think it will… / It might… 预测，并补一句原因。"),
        ("Do you think everyone experiences {kw} in the same way?",
         "你觉得每个人对 {kw} 的体验都一样吗？",
         "先分情况：It depends on… / For younger people…"),
        ("What are the advantages and disadvantages of {kw}?",
         "{kw} 有什么优点和缺点？",
         "用 On the one hand… On the other hand… 做平衡。"),
        ("Should schools or governments pay more attention to {kw}? Why?",
         "学校或政府应该更重视 {kw} 吗？为什么？",
         "给出一个具体建议（for example, schools could…）。"),
    ],
}
FOLLOWUP_SYSTEM = """你是雅思口语考官。请顺着考生刚才的回答，追问一个自然的英文问题（像 Part 3 讨论，最多 25 个词）。
只输出一个 JSON 对象，不要解释：
{"question_en": "英文追问", "question_zh": "中文翻译", "tip": "一句中文答题提示"}
要求：问题必须与考生回答中的具体内容（人物、地点、原因、例子）直接相关；不要重复已经问过的问题；不要问太宽泛的套话；语言难度贴近雅思 6–7.5 分场景。"""


def _norm_q(s: str) -> str:
    return re.sub(r"[^a-z0-9\u4e00-\u9fff]+", " ", str(s or "").lower()).strip()


def _transcript_keywords(text: str, limit: int = 4) -> list[str]:
    words = [w.lower() for w in re.findall(r"[A-Za-z][A-Za-z'’-]{3,}", text or "")]
    freq: dict[str, int] = {}
    order: list[str] = []
    for w in words:
        base = w.strip("'’-")
        if len(base) < 4 or base in FOLLOWUP_STOP:
            continue
        if base.endswith("ing") and len(base) > 6:
            base = base[:-3] or base
        if base.endswith("s") and not base.endswith("ss") and len(base) > 4:
            base = base[:-1]
        if base in FOLLOWUP_STOP or len(base) < 4:
            continue
        if base not in freq:
            order.append(base)
            freq[base] = 0
        freq[base] += 1
    ranked = sorted(order, key=lambda w: (-(freq[w] * 2 + min(len(w), 10)), order.index(w)))
    return ranked[:limit] or ["that"]


def offline_followup(question: dict, transcript: str, asked: list[str], part: int) -> dict:
    """不依赖模型的追问：从回答里挑关键词 + 按 Part 选模板，并避开已问过的问题。"""
    templates = FOLLOWUP_TEMPLATES.get(part, FOLLOWUP_TEMPLATES[3])
    asked_norm = {_norm_q(x) for x in (asked or []) if str(x).strip()}
    kws = _transcript_keywords(transcript)
    for kw in kws:
        for i, (en_t, zh_t, tip) in enumerate(templates):
            en = en_t.format(kw=kw)
            n = _norm_q(en)
            if n not in asked_norm:
                return {
                    "question_en": en,
                    "question_zh": zh_t.format(kw=kw),
                    "tip": tip,
                    "engine": "rule",
                    "part": part,
                    "keyword": kw,
                    "source": "template",
                }
    # 所有模板都用过：追加一个不同的角度（仍然避开完全重复）
    kw = kws[0]
    base = templates[len(asked or []) % len(templates)][0].format(kw=kw)
    for suffix in ("Can you give me a specific example?", "What do you think about that?", "How do you feel about that?"):
        en = f"{base} {suffix}"
        if _norm_q(en) not in asked_norm:
            return {
                "question_en": en,
                "question_zh": "能结合你自己的经历，再具体说说吗？",
                "tip": "给一个真实的小例子，比泛泛而谈更加分。",
                "engine": "rule",
                "part": part,
                "keyword": kw,
                "source": "template",
            }
    return {"question_en": base, "question_zh": "关于这个话题，你还有什么想补充的吗？",
            "tip": "用一句感受收束你的回答。", "engine": "rule", "part": part, "keyword": kw, "source": "template"}


def make_followup(question: dict, transcript: str, asked: list[str] | None = None, uid: int | None = None) -> dict:
    """先试大模型追问，失败 / 未配置时回退离线模板。"""
    asked = [str(x).strip()[:300] for x in (asked or []) if str(x).strip()][-8:]
    try:
        part = int(question.get("part") or 0)
    except (TypeError, ValueError):
        part = 0
    if part not in (1, 2, 3):
        # 题库 questions 表没有 part 列：按 topic_id 前缀推断（p1- / p2- / p3- / 自建 u2c2-）
        tid = str(question.get("topic_id") or question.get("id") or "")
        m = re.match(r"^(?:p|u\d+c)([123])-", tid)
        part = int(m.group(1)) if m else 1
    fb = offline_followup(question, transcript, asked, part)
    q_zh = question.get("q_zh") or question.get("cue") or ""
    q_en = question.get("q_en") or ""
    user = f"""当前题目（中文）：{q_zh}
当前题目（英文）：{q_en}
考生刚才的回答：
{(transcript or "").strip()[:3000]}
已经问过的追问（不要重复）：
{chr(10).join("- " + x for x in asked) if asked else "（还没有）"}
请输出一个顺着回答的英文追问 JSON。"""
    try:
        raw = llm.chat_json(FOLLOWUP_SYSTEM, user, uid=uid)
        if not isinstance(raw, dict):
            raise ValueError("模型返回格式不对")
        en = " ".join(str(raw.get("question_en") or "").split())[:300]
        zh = " ".join(str(raw.get("question_zh") or "").split())[:300]
        tip = " ".join(str(raw.get("tip") or "").split())[:160]
        if not en or not zh or not re.search(r"[A-Za-z]", en) or len(en) < 8:
            raise ValueError("模型返回的追问不完整")
        if any(_norm_q(en) == _norm_q(a) for a in asked):
            raise ValueError("模型重复了已经问过的问题")
        return {"question_en": en, "question_zh": zh, "tip": tip or "用 2–3 句回答，并给一个具体例子。",
                "engine": "llm", "part": part, "keyword": fb.get("keyword"), "source": "llm"}
    except Exception as e:  # noqa: BLE001
        reason = str(e)[:200]
        if "未配置模型或密钥" not in reason:
            fb["fallback_reason"] = reason
        return fb

