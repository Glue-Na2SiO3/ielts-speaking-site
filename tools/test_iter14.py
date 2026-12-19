"""迭代专项：考官追问 /api/followup（v3.7）。

覆盖：
- 离线模板（测试环境无 Key）：Part1 / Part2 / Part3 不同追问方向、从回答提取关键词、中文翻译与答题提示
- 连续追问：传入 asked 时避开已问过的问题，能连续给出不同追问；asked 超过 8 条只取最近 8 条
- 参数校验：404 不存在题、400 空回答、422 asked 非字符串数组、401 无用户头、长回答 / 特殊字符不崩
- 大模型分支（mock llm.chat_json）：合法返回 engine=llm；字段缺失 / 英文为空 / 重复已问过 / 非 dict 时回退离线模板并带 fallback_reason
- 用户隔离：不同用户追问互不影响、不写入对方数据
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


TEXT = ("I usually go to the library near my apartment because it is quiet and I can focus on my reading. "
        "My roommate often comes with me and we talk about our courses and sometimes we grab coffee afterwards.")


def check_fu_shape(name, d, part=None):
    check(name, isinstance(d.get("question_en"), str) and len(d["question_en"]) >= 8
          and "?" in d["question_en"] and isinstance(d.get("question_zh"), str) and d["question_zh"]
          and isinstance(d.get("tip"), str) and d["tip"] and d.get("keyword")
          and (part is None or d.get("part") == part)
          and d.get("engine") in ("rule", "llm"), d)


# ---------------- 1. /api/followup ----------------
print("== /api/followup（无 Key 离线模板） ==")
s, a = call("POST", "/api/users", {"name": "追问甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "追问乙"})
ub = b["user"]["id"]

for qid, part in (("p1-01#0", 1), ("p2-01#0", 2), ("p3-01#0", 3)):
    s, d = call("POST", "/api/followup", {"question_id": qid, "transcript": TEXT, "asked": []}, uid=ua)
    check(f"{qid} 离线追问 200 / engine=rule / part={part}", s == 200 and d.get("engine") == "rule" and d.get("part") == part, (s, d))
    check_fu_shape(f"{qid} 追问字段完整（英文问句 / 中文 / 提示 / 关键词）", d, part)
    check(f"{qid} 问题引用了回答里的关键词", d.get("keyword") in ("library", "apartment", "reading", "roommate", "courses", "coffee") or len(d.get("keyword", "")) >= 4, d.get("keyword"))

s, d1 = call("POST", "/api/followup", {"question_id": "p3-01#0", "transcript": TEXT, "asked": []}, uid=ua)
s, d2 = call("POST", "/api/followup", {"question_id": "p3-01#0", "transcript": TEXT, "asked": [d1["question_en"]]}, uid=ua)
check("连续追问：传入 asked 后给出不同问题", s == 200 and d2["question_en"] != d1["question_en"], (d1["question_en"], d2.get("question_en")))
check("asked_count 反映已问数量", d1.get("asked_count") == 0 and d2.get("asked_count") == 1, (d1.get("asked_count"), d2.get("asked_count")))

asked = []
seen = set()
for i in range(6):
    s, dx = call("POST", "/api/followup", {"question_id": "p3-01#0", "transcript": TEXT, "asked": asked}, uid=ua)
    if s != 200:
        break
    seen.add(dx["question_en"])
    asked.append(dx["question_en"])
check("连续追问 6 次都不重复（模板 + 追加角度）", len(seen) == 6 and len(asked) == 6, (len(seen), len(asked)))

s, dlong = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": TEXT, "asked": ["q %d" % i for i in range(20)]}, uid=ua)
check("asked 超过 8 条只取最近 8 条", s == 200 and dlong.get("asked_count") == 8, (s, dlong.get("asked_count")))

s, dshort = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": "yes", "asked": []}, uid=ua)
check("极短回答也能给出通用追问（关键词回退 that）", s == 200 and dshort.get("engine") == "rule" and dshort.get("keyword") == "that"
      and "?" in dshort.get("question_en", ""), (s, dshort.get("question_en"), dshort.get("keyword")))

s, dzh = call("POST", "/api/followup", {"question_id": "p3-01#0", "transcript": "我喜欢在图书馆看书因为很安静，我的室友也经常一起来。", "asked": []}, uid=ua)
check("中文回答也能给出追问（不崩）", s == 200 and "?" in dzh.get("question_en", ""), (s, dzh.get("question_en")))

s, dxss = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": "<script>alert(1)</script> " + TEXT, "asked": []}, uid=ua)
check("回答含 HTML 不崩且按 JSON 文本返回", s == 200 and "?" in dxss.get("question_en", ""), s)

# 参数 / 鉴权
s, _ = call("POST", "/api/followup", {"question_id": "nope#0", "transcript": TEXT}, uid=ua)
check("不存在的题返回 404", s == 404, s)
s, _ = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": "   "}, uid=ua)
check("空回答返回 400", s == 400, s)
s, _ = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": ""}, uid=ua)
check("缺回答返回 400", s == 400, s)
s, _ = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": TEXT, "asked": [1, 2]}, uid=ua)
check("asked 非字符串数组返回 422", s == 422, s)
s, _ = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": TEXT})
check("不带用户头返回 401", s == 401, s)
s, dlongtext = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": "library " * 800}, uid=ua)
check("长回答（6000 字符，限内）正常返回追问", s == 200 and "?" in dlongtext.get("question_en", ""), s)
s, _ = call("POST", "/api/followup", {"question_id": "p1-01#0", "transcript": "library " * 2000}, uid=ua)
check("超限回答（1.6 万字符）返回 422", s == 422, s)

s, db_other = call("POST", "/api/followup", {"question_id": "p2-01#0", "transcript": TEXT, "asked": []}, uid=ub)
check("乙用户也能正常追问且互不影响", s == 200 and db_other.get("part") == 2, (s, db_other.get("part")))

# ---------------- 2. 纯函数 + 大模型分支 ----------------
print("== 大模型分支（mock llm.chat_json） ==")
from server import db, llm, scoring  # noqa: E402

row = db.question("p3-01#0")
orig_chat = llm.chat_json
try:
    llm.chat_json = lambda *a, **k: {"question_en": "You mentioned the library. Why do you think quiet spaces matter for students today?",
                                     "question_zh": "你提到了图书馆。你觉得为什么安静的空间对今天的学生很重要？",
                                     "tip": "先给一个理由，再补一个例子。"}
    r = scoring.make_followup(row, TEXT, [], uid=1)
    check("LLM 返回合法追问 → engine=llm，字段采用模型输出",
          r.get("engine") == "llm" and "quiet spaces" in r["question_en"] and r["question_zh"].startswith("你提到了图书馆")
          and r.get("source") == "llm" and "fallback_reason" not in r, r)

    llm.chat_json = lambda *a, **k: {"question_en": "You mentioned the library. Why do you think quiet spaces matter for students today?",
                                     "question_zh": "你提到了图书馆。", "tip": "t"}
    r_dup = scoring.make_followup(row, TEXT, ["You mentioned the library. Why do you think quiet spaces matter for students today?"], uid=1)
    check("LLM 重复已问过的问题 → 回退离线模板并带 fallback_reason",
          r_dup.get("engine") == "rule" and r_dup.get("fallback_reason") and r_dup["question_en"] != "You mentioned the library. Why do you think quiet spaces matter for students today?", r_dup)

    llm.chat_json = lambda *a, **k: {"question_en": "", "question_zh": "中文", "tip": "t"}
    r_bad = scoring.make_followup(row, TEXT, [], uid=1)
    check("LLM 返回空英文 → 回退离线模板并带 fallback_reason", r_bad.get("engine") == "rule" and r_bad.get("fallback_reason"), r_bad)

    llm.chat_json = lambda *a, **k: {"question_en": "Why is that so important to you today?", "question_zh": "", "tip": "t"}
    r_bad2 = scoring.make_followup(row, TEXT, [], uid=1)
    check("LLM 返回空中文 → 回退离线模板", r_bad2.get("engine") == "rule" and r_bad2.get("fallback_reason"), r_bad2)

    llm.chat_json = lambda *a, **k: ["not", "a", "dict"]
    r_bad3 = scoring.make_followup(row, TEXT, [], uid=1)
    check("LLM 返回非对象 → 回退离线模板", r_bad3.get("engine") == "rule" and r_bad3.get("fallback_reason"), r_bad3)

    def boom(*a, **k):
        raise RuntimeError("模型超时")
    llm.chat_json = boom
    r_err = scoring.make_followup(row, TEXT, [], uid=1)
    check("LLM 抛异常 → 回退离线模板且 fallback_reason=模型超时",
          r_err.get("engine") == "rule" and "模型超时" in (r_err.get("fallback_reason") or ""), r_err)
finally:
    llm.chat_json = orig_chat

# 未配置密钥静默回退（不把「未配置模型或密钥」当成错误提示）
llm.chat_json = orig_chat
r_no = scoring.make_followup(row, TEXT, [], uid=None)
check("无密钥时安静回退离线模板（不带 fallback_reason）",
      r_no.get("engine") == "rule" and "未配置" not in (r_no.get("fallback_reason") or ""), r_no.get("fallback_reason"))

# 关键词提取
kws = scoring._transcript_keywords("I love playing basketball with my brother because basketball keeps me healthy and happy. Basketball is fun.")
check("关键词提取优先高频实词（basketball 在前）", kws and kws[0] == "basketball", kws)
check("关键词过滤停用词与短词", all(len(k) >= 4 and k not in scoring.FOLLOWUP_STOP for k in kws), kws)
check("空文本关键词回退 ['that']", scoring._transcript_keywords("") == ["that"], scoring._transcript_keywords(""))

# 自建话题 part 推断
custom_row = {"id": "u2c2-01#0", "topic_id": "u2c2-01", "q_zh": "自建题", "q_en": "Custom question"}
r_custom = scoring.make_followup(custom_row, TEXT, [], uid=1)
check("自建 Part2 话题（u2c2-）按 part=2 生成独白式追问", r_custom.get("part") == 2 and "talked about" in r_custom.get("question_en", ""), r_custom)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
