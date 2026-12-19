"""迭代专项：逐句诊断 / 地道替换 / 逻辑建议 / 发音预估（v3.3）。

覆盖：
- 规则引擎诊断：卡顿填充、重复、自我修正、中式表达、语法错误、搭配错误（不重复报重叠问题）
- 高分替换、逻辑优化建议、干净答案无误报、空文本不崩
- 发音预估：文本估算 vs 语音指标（语速 / 停顿 / 最长停顿），好指标分更高，严格度 ±0.4，夹紧 0–9，脏指标丢弃
- 接口：POST /api/review 接收 speech（合法 / 字符串数字 / 脏数据 / 非对象 422），返回并持久化新字段
- 大模型分支：模型返回 issues/upgrades/logic_tips 时清洗后采用，脏条目跳过
"""
import json
import pathlib
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0

BAD_TEXT = (
    "I very like my hometown. I I think it is very big and there have many people. "
    "Um, yesterday I go to the park and do a mistake, I mean I take a photo. "
    "I am agree with you because it is very good. For example, my hometown is beautiful. "
    "So overall, I really enjoy it."
)
GOOD_TEXT = (
    "Well, I'd say my hometown is a great place to grow up. The main reason is that it's small enough "
    "to get around on foot, which means I can meet friends in ten minutes. For example, last summer "
    "we cycled along the river almost every evening. That said, job opportunities are limited, so many "
    "young people move to bigger cities. So overall, I really enjoy going back during holidays."
)


def call(method, path, body=None, uid=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if uid is not None:
        req.add_header("X-User-Id", str(uid))
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8", "replace") or "{}")
        except Exception:
            return e.code, {}


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


from server import scoring  # noqa: E402

# ---------------- 1. 诊断规则 ----------------
print("== 诊断规则 ==")
diag = scoring.diagnose(BAD_TEXT)
types = {pb["type"] for it in diag["issues"] for pb in it["problems"]}
check("识别出六类问题中的多数（chinglish/grammar/collocation/self_fix/repetition）",
      {"chinglish", "grammar", "collocation", "self_fix", "repetition"} <= types, types)
check("每个诊断项都有 index/sentence/problems",
      all({"index", "sentence", "problems"} <= set(it) for it in diag["issues"]) and len(diag["issues"]) >= 3,
      [(it["index"], it["sentence"][:20]) for it in diag["issues"]])
check("每个 problem 都有 type/label/text/better/hint",
      all({"type", "label", "text", "better", "hint"} <= set(pb) for it in diag["issues"] for pb in it["problems"]))
check("issue_count 等于问题总数",
      diag["issue_count"] == sum(len(it["problems"]) for it in diag["issues"]), diag["issue_count"])
first_texts = [pb["text"].lower() for it in diag["issues"] if it["index"] == 0 for pb in it["problems"]]
check("重叠的中式表达只报一次（very like 与 I very like 不重复）",
      not ("very like" in first_texts and "i very like" in first_texts), first_texts)
gram = [pb for it in diag["issues"] for pb in it["problems"] if pb["type"] == "grammar"]
check("I am agree → I agree", any("I am agree" in pb["text"] and pb["better"] == "I agree" for pb in gram),
      [(pb["text"], pb["better"]) for pb in gram][:5])
check("there have many → there is / there are",
      any("there have many" in pb["text"].lower() and "there is" in pb["better"].lower() for pb in gram),
      [(pb["text"], pb["better"]) for pb in gram][:5])
coll = [pb for it in diag["issues"] for pb in it["problems"] if pb["type"] == "collocation"]
check("do a mistake → make a mistake",
      any("do a mistake" in pb["text"].lower() and "make a mistake" in pb["better"].lower() for pb in coll),
      [(pb["text"], pb["better"]) for pb in coll])
self_fix = [pb for it in diag["issues"] for pb in it["problems"] if pb["type"] == "self_fix"]
check("I mean 归为自我修正", any("i mean" in pb["text"].lower() for pb in self_fix), [pb["text"] for pb in self_fix])
check("重复词 I I 被标出", any(pb["type"] == "repetition" and pb["text"].lower() == "i i"
                                for it in diag["issues"] for pb in it["problems"]))

# 填充词单独一条
d_fill = scoring.diagnose("Um, I think it is good. You know, I like it.")
fill_probs = [pb for it in d_fill["issues"] for pb in it["problems"] if pb["type"] == "filler"]
check("填充词 um / you know 被标出", len({pb["text"].lower() for pb in fill_probs}) >= 2,
      [pb["text"] for pb in fill_probs])
check("填充词有替换建议", all(pb["better"] for pb in fill_probs))

# 高分替换
ups = diag["upgrades"]
up_from = [u["from"].lower() for u in ups]
check("高分替换列出 very good / very big / I think 等",
      "very good" in up_from and "very big" in up_from and "i think" in up_from, up_from)
check("高分替换字段完整且不重复", all({"from", "to", "note"} <= set(u) for u in ups)
      and len(up_from) == len(set(up_from)), ups)
check("高分替换最多 5 条", len(ups) <= 5, len(ups))

# 逻辑建议
tips = diag["logic_tips"]
check("缺少让步 / 转折时给出逻辑建议", any("让步" in t or "转折" in t for t in tips), tips)
d_plain = scoring.diagnose("I like music. It is nice. I listen every day.")
tips_plain = d_plain["logic_tips"]
check("无原因 / 例子 / 转折时给出多条逻辑建议",
      any("原因" in t for t in tips_plain) and any("例子" in t for t in tips_plain)
      and any("让步" in t or "转折" in t for t in tips_plain), tips_plain)
check("逻辑建议最多 5 条", len(tips) <= 5 and len(tips_plain) <= 5)

# 干净答案不误报
d_good = scoring.diagnose(GOOD_TEXT)
check("表达规范的答案无误报", d_good["issues"] == [] and d_good["issue_count"] == 0,
      [(it["sentence"][:30], [(pb["type"], pb["text"]) for pb in it["problems"]]) for it in d_good["issues"]])
check("规范答案的逻辑建议不超过 2 条", len(d_good["logic_tips"]) <= 2, d_good["logic_tips"])
d_empty = scoring.diagnose("")
check("空文本不崩且诊断为空", d_empty["issues"] == [] and d_empty["upgrades"] == [] and d_empty["logic_tips"] == [])

# 特殊字符不崩
weird = scoring.diagnose("<script>alert(1)</script> I I I am agree. " + "a" * 500)
check("超长 / 特殊字符文本诊断不崩且截断句子",
      isinstance(weird["issues"], list) and all(len(it["sentence"]) <= 280 for it in weird["issues"]))

# ---------------- 2. 发音预估 ----------------
print("== 发音预估 ==")
p_text = scoring.estimate_pronunciation(BAD_TEXT)
check("无语音指标时 source=text", p_text["source"] == "text" and "不需要" not in p_text["label"], p_text)
check("文本估算有 score / weak_points / tips / disclaimer",
      0 <= p_text["score"] <= 9 and p_text["weak_points"] and p_text["tips"] and p_text["disclaimer"])
p_text_good = scoring.estimate_pronunciation(GOOD_TEXT)
check("文本估算：带填充词的答案分 <= 干净答案 + 0.2（填充扣分生效）",
      p_text["score"] <= p_text_good["score"] + 0.2, (p_text["score"], p_text_good["score"]))
p_bad_audio = scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 60, "seconds": 30, "pauses": 12, "longest_pause": 6})
p_good_audio = scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 140, "seconds": 30, "pauses": 1, "longest_pause": 1})
check("语音指标：卡顿多的分明显低于流畅的", p_bad_audio["source"] == "audio"
      and p_bad_audio["score"] + 1.0 <= p_good_audio["score"], (p_bad_audio["score"], p_good_audio["score"]))
check("语音指标写入 metrics", p_good_audio["metrics"].get("wpm") == 140 and p_good_audio["metrics"].get("pauses") == 1,
      p_good_audio["metrics"])
check("语速偏慢 / 停顿偏多 / 最长停顿都有中文薄弱点",
      any("语速偏慢" in w for w in p_bad_audio["weak_points"])
      and any("停顿偏多" in w for w in p_bad_audio["weak_points"])
      and any("最长停顿" in w for w in p_bad_audio["weak_points"]), p_bad_audio["weak_points"])
check("音频指标正常时给出正面反馈", any("接近自然" in w or "继续保持" in w for w in p_good_audio["weak_points"]),
      p_good_audio["weak_points"])
check("语速偏快被扣分并提示", scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 240, "seconds": 20, "pauses": 0})
      ["score"] < p_good_audio["score"])
check("严格度：宽松比标准高 0.4、严格低 0.4",
      round(scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 140, "seconds": 30, "pauses": 1}, "lenient")["score"]
            - scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 140, "seconds": 30, "pauses": 1}, "standard")["score"], 1) == 0.4
      and round(scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 140, "seconds": 30, "pauses": 1}, "standard")["score"]
                - scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": 140, "seconds": 30, "pauses": 1}, "strict")["score"], 1) == 0.4)
check("极端指标夹紧在 0–9", 0 <= scoring.estimate_pronunciation("hi", {"wpm": 0, "seconds": 1, "pauses": 999,
                                                                    "longest_pause": 600}, "strict")["score"] <= 9)
check("脏语音指标全部丢弃后退回文本估算",
      scoring.estimate_pronunciation(GOOD_TEXT, {"wpm": "abc", "seconds": -3, "pauses": 10 ** 9})["source"] == "text")
check("clean_speech 接受数字字符串并补算 wpm",
      scoring.clean_speech({"words": "30", "seconds": "15", "pauses": "2"}) == {"words": 30.0, "seconds": 15.0,
                                                                               "pauses": 2.0, "wpm": 120.0})
check("clean_speech 拒绝非 dict / 空 / NaN",
      scoring.clean_speech(None) is None and scoring.clean_speech([1, 2]) is None
      and scoring.clean_speech({}) is None and scoring.clean_speech({"wpm": float("nan")}) is None)

# 大模型分支：mock llm.chat_json，验证 issues/upgrades/logic_tips 清洗
orig_chat = scoring.llm.chat_json
try:
    scoring.llm.chat_json = lambda *a, **k: {
        "fluency": 7, "lexical": 7, "grammar": 7, "structure": 7,
        "good": ["流利"], "bad": ["注意搭配"], "rewrite": "A rewritten answer.",
        "issues": [
            {"index": 0, "sentence": "I very like it.", "problems": [
                {"type": "chinglish", "text": "very like", "better": "really enjoy", "hint": "very 不修饰动词"},
                {"type": "unknown_kind", "text": "x", "better": "y", "hint": "z"},
                "bad-problem",
            ]},
            {"sentence": "", "problems": [{"type": "grammar", "text": "a"}]},
            "bad-item",
        ],
        "upgrades": [{"from": "very good", "to": "excellent", "note": "更具体"}, {"from": "", "to": "x"}, "bad"],
        "logic_tips": ["补一个例子", 123, None, {"x": 1}],
    }
    llm_res = scoring.review({"q_zh": "测试", "q_en": "Test", "sample": ""}, BAD_TEXT,
                             speech={"wpm": 140, "seconds": 30, "pauses": 1}, strict="standard")
    check("LLM 分支 engine=llm 且带 new fields",
          llm_res["engine"] == "llm" and isinstance(llm_res["issues"], list) and isinstance(llm_res["upgrades"], list))
    check("LLM 诊断：保留合法问题、未知类型归为 grammar、跳过坏条目",
          len(llm_res["issues"]) == 1 and len(llm_res["issues"][0]["problems"]) == 2
          and llm_res["issues"][0]["problems"][1]["type"] == "grammar"
          and llm_res["issues"][0]["problems"][1]["label"] == "语法错误", llm_res["issues"])
    check("LLM 替换：只保留完整条目", llm_res["upgrades"] == [{"from": "very good", "to": "excellent", "note": "更具体"}],
          llm_res["upgrades"])
    check("LLM 逻辑建议：过滤非字符串 / 空值", llm_res["logic_tips"] == ["补一个例子", "123"], llm_res["logic_tips"])
    check("LLM 分支发音预估仍按语音指标", llm_res["pronunciation"]["source"] == "audio"
          and llm_res["pronunciation"]["metrics"]["wpm"] == 140, llm_res["pronunciation"])
    # 模型没给诊断时回退本地规则诊断
    scoring.llm.chat_json = lambda *a, **k: {
        "fluency": 7, "lexical": 7, "grammar": 7, "structure": 7,
        "good": ["流利"], "bad": ["注意搭配"], "rewrite": "A rewritten answer.",
    }
    llm_res2 = scoring.review({}, BAD_TEXT)
    check("LLM 未返回诊断时自动补本地规则诊断",
          len(llm_res2["issues"]) >= 3 and llm_res2["upgrades"] and llm_res2["logic_tips"], llm_res2.get("issues"))
finally:
    scoring.llm.chat_json = orig_chat

# ---------------- 3. 接口 ----------------
print("== 接口 ==")
s, a = call("POST", "/api/users", {"name": "诊断甲"})
ua = a["user"]["id"]

s, r = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": BAD_TEXT,
                                    "speech": {"wpm": 140, "seconds": 30, "pauses": 1, "longest_pause": 1}}, uid=ua)
check("带 speech 复盘返回 200", s == 200 and r.get("id"), (s, r.get("id")))
check("接口返回 issues / upgrades / logic_tips / pronunciation",
      isinstance(r.get("issues"), list) and len(r["issues"]) >= 3 and len(r.get("upgrades") or []) >= 1
      and len(r.get("logic_tips") or []) >= 1 and isinstance(r.get("pronunciation"), dict),
      {k: (len(r[k]) if isinstance(r.get(k), (list, dict)) else r.get(k)) for k in ("issues", "upgrades", "logic_tips", "pronunciation")})
check("speech 生效：pronunciation.source=audio 且 wpm=140",
      r["pronunciation"]["source"] == "audio" and r["pronunciation"]["metrics"].get("wpm") == 140, r.get("pronunciation"))
check("原有四点 dims 仍为 4 项", len(r.get("dims") or []) == 4, len(r.get("dims") or []))
rid = r["id"]
s, detail = call("GET", f"/api/reports/{rid}", uid=ua)
payload = detail.get("report") or {}
check("新字段随复盘持久化到历史详情",
      isinstance(payload.get("issues"), list) and len(payload["issues"]) >= 3
      and isinstance(payload.get("pronunciation"), dict) and payload["pronunciation"].get("source") == "audio",
      list(payload.keys()))

s, r2 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": BAD_TEXT}, uid=ua)
check("不带 speech 时 pronunciation.source=text", s == 200 and r2.get("pronunciation", {}).get("source") == "text",
      r2.get("pronunciation", {}).get("source"))
s, r3 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": BAD_TEXT,
                                     "speech": {"wpm": "150", "seconds": "25", "pauses": "1"}}, uid=ua)
check("speech 字符串数字可正常解析", s == 200 and r3["pronunciation"]["source"] == "audio"
      and r3["pronunciation"]["metrics"].get("wpm") == 150, r3.get("pronunciation"))
s, r4 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": BAD_TEXT,
                                     "speech": {"wpm": "abc", "seconds": -5, "pauses": 10 ** 9}}, uid=ua)
check("speech 全是脏数据时不报错并退回文本估算", s == 200 and r4["pronunciation"]["source"] == "text", (s, r4.get("pronunciation")))
s, r5 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": BAD_TEXT, "speech": [1, 2]}, uid=ua)
check("speech 不是对象返回 422", s == 422, s)
s, r6 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": GOOD_TEXT,
                                     "speech": {"wpm": 140, "seconds": 30, "pauses": 1}}, uid=ua)
check("规范答案接口返回 issues 为空、issue_count 为 0",
      s == 200 and r6.get("issues") == [] and r6.get("issue_count") == 0, (s, r6.get("issue_count")))

call("PUT", "/api/profile", {"scoring_strict": "lenient"}, uid=ua)
s, rl = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": GOOD_TEXT,
                                     "speech": {"wpm": 140, "seconds": 30, "pauses": 1}}, uid=ua)
call("PUT", "/api/profile", {"scoring_strict": "strict"}, uid=ua)
s2, rs = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": GOOD_TEXT,
                                      "speech": {"wpm": 140, "seconds": 30, "pauses": 1}}, uid=ua)
check("严格度同样作用于发音预估（宽松 − 严格 = 0.8）",
      s == 200 and s2 == 200 and round(rl["pronunciation"]["score"] - rs["pronunciation"]["score"], 1) == 0.8,
      (rl.get("pronunciation", {}).get("score"), rs.get("pronunciation", {}).get("score")))

# XSS 文本不崩，问题按原文存（前端负责转义）
s, rx = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": "<img src=x onerror=alert(1)> I am agree."}, uid=ua)
check("含 HTML 的答案复盘不崩", s == 200 and isinstance(rx.get("issues"), list), s)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
