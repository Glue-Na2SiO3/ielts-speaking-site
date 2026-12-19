"""评分规则单测：填充词误判 / 目标分透传 / 模型字段缺失时回退。"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import llm, scoring  # noqa: E402

ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


print("== 填充词：like 只在口头禅时算 ==")
check("I like coding 不算填充词", scoring.find_fillers("I like coding and I would like to learn more.") == [])
check("I really like it 不算", scoring.find_fillers("I really like it.") == [])
check("It was, like, really good 算 1 个", len(scoring.find_fillers("It was, like, really good.")) == 1)
check("I was like, no way 算 1 个", len(scoring.find_fillers("I was like, no way.")) == 1)
check("um / you know 照常算", scoring.find_fillers("Um, you know, I think so.") == ["um", "you know"])
h = scoring.heuristic("I like my major because I like coding and I really like my classmates.", "")
check("正常表达 fillers=0", h["fillers"] == 0, h["fillers"])
h2 = scoring.heuristic("Um, I was, like, really tired, you know.", "")
check("口头禅 fillers=3", h2["fillers"] == 3, h2["fillers"])

print("== review：目标分传给大模型 ==")
seen = {}
orig_llm_review = scoring.llm_review
scoring.llm_review = lambda q, t, band_hint="", uid=None, strict="standard", speech=None: (seen.update(band_hint=band_hint, uid=uid) or {"engine": "llm", "total": 7})
try:
    r = scoring.review({}, "test", band_hint="7.0", uid=42)
    check("band_hint 透传", seen == {"band_hint": "7.0", "uid": 42}, seen)
finally:
    scoring.llm_review = orig_llm_review

print("== 模型字段缺失 / 非数字 -> 回退本地规则 ==")
orig_chat = llm.chat_json
try:
    llm.chat_json = lambda *a, **k: {"fluency": 7}
    r = scoring.review({}, "I like coding because it is fun.", uid=1)
    check("缺字段回退 rule", r.get("engine") == "rule" and "缺少评分字段" in (r.get("fallback_reason") or ""), r.get("fallback_reason"))

    llm.chat_json = lambda *a, **k: {"fluency": "seven", "lexical": 7, "grammar": 7, "structure": 7}
    r = scoring.review({}, "I like coding because it is fun.", uid=1)
    check("非数字回退 rule", r.get("engine") == "rule" and "不是数字" in (r.get("fallback_reason") or ""), r.get("fallback_reason"))

    llm.chat_json = lambda *a, **k: {"fluency": 7, "lexical": 7, "grammar": 6.5, "structure": 7, "good": ["ok"], "bad": ["more"], "rewrite": "x"}
    r = scoring.review({}, "I like coding because it is fun.", uid=1)
    check("正常返回 llm", r.get("engine") == "llm" and r.get("total") == 6.9, r.get("total"))
finally:
    llm.chat_json = orig_chat

print("== 没配置密钥时安静走规则，不显示 AI 失败警告 ==")
def _raise_no_cfg(*a, **k):
    raise llm.LLMError("未配置模型或密钥")

orig_chat = llm.chat_json
llm.chat_json = _raise_no_cfg
try:
    r = scoring.review({}, "I like coding because it is fun and useful.", uid=1)
finally:
    llm.chat_json = orig_chat
check("未配置密钥 engine=rule", r.get("engine") == "rule", r.get("engine"))
check("未配置密钥不带 fallback_reason", not r.get("fallback_reason"), r.get("fallback_reason"))

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
