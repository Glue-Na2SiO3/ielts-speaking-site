"""迭代专项：全题库导出性能与正确性（v3.5，修复 538 次 N+1 查询）。

覆盖：
- GET /api/topics/export?scope=all 耗时（修复前约 10 秒，修复后 < 1 秒；阈值 4 秒留余量）
- 返回 538 个话题、11,277 道非 Part2 题（Part2 用 cue/sample 不含 questions）
- Part2 项字段（cue/bullets/sample），Part1/3 项 questions 的 zh/en/sample 结构
- 自建话题只出现在自己的 scope=all / scope=mine，不混进别人导出
- scope 非法 422、无用户头 401
- db.questions_by_topic() 分组数量与题目总数一致
"""
import json
import pathlib
import sys
import time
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


s, a = call("POST", "/api/users", {"name": "导出甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "导出乙"})
ub = b["user"]["id"]

# ---------- 性能 ----------
t0 = time.time()
s, ex = call("GET", "/api/topics/export?scope=all", uid=ua)
elapsed = time.time() - t0
print(f"  · /api/topics/export?scope=all 用时 {elapsed:.2f}s，count={ex.get('count')}")
check("导出全题库 200 且耗时 < 4 秒（修复前约 10 秒）", s == 200 and elapsed < 4.0, (s, round(elapsed, 2)))
check("返回版本号 version=1", ex.get("version") == 1, ex.get("version"))
check("导出 538 个话题（内置 45 类 / 538 主题）", ex.get("count") == 538 and len(ex.get("topics") or []) == 538,
      ex.get("count"))

topics = ex.get("topics") or []
part2 = [t for t in topics if t.get("part") == 2]
others = [t for t in topics if t.get("part") in (1, 3)]
check("Part2 话题 192 张且都有 cue / bullets / sample",
      len(part2) == 192 and all("cue" in t and isinstance(t.get("bullets"), list) and "sample" in t for t in part2),
      len(part2))
check("Part2 项不带 questions 字段", all("questions" not in t for t in part2))
qsum = sum(len(t.get("questions") or []) for t in others)
check("Part1/3 题目总数 11,277（不含 192 张 Part2 话题卡）", qsum == 11277, qsum)
check("每道题都有 zh / en 字段", all(isinstance(q.get("zh"), str) and q.get("zh") and isinstance(q.get("en"), str)
                                       for t in others for q in t.get("questions") or []))
check("导出的题目带参考范文 sample", sum(1 for t in others for q in t.get("questions") or [] if q.get("sample")) == 11277)
check("每个 Part1/3 话题都有 questions 数组", all(isinstance(t.get("questions"), list) and len(t["questions"]) >= 1 for t in others))
check("话题字段只包含约定键（_id/part/name/en + 题型专属）",
      all(set(t) <= {"_id", "part", "name", "en", "cue", "bullets", "sample", "questions"} for t in topics),
      [sorted(set(t) - {"_id", "part", "name", "en", "cue", "bullets", "sample", "questions"}) for t in topics[:3]])

# ---------- 隔离 / 自建话题 ----------
s, imp = call("POST", "/api/topics/import", {"topics": [{
    "part": 1, "name": "导出测试话题", "en": "Export Test",
    "questions": [{"zh": "测试题一", "en": "Test question one", "sample": "A sample answer."}],
}]}, uid=ua)
check("甲导入 1 个自建话题", s == 200 and imp.get("count") == 1 and len(imp.get("imported") or []) == 1,
      (s, imp.get("count"), imp.get("imported")))
t0 = time.time()
s, exa = call("GET", "/api/topics/export?scope=all", uid=ua)
check("甲导出 scope=all 含 539 个话题（内置 538 + 自建 1）", s == 200 and exa.get("count") == 539, exa.get("count"))
check("甲导出含自建话题字段与题目", any(t["name"] == "导出测试话题" and t["questions"][0]["zh"] == "测试题一"
                                         for t in exa.get("topics") or []))
s, exa_mine = call("GET", "/api/topics/export?scope=mine", uid=ua)
check("甲 scope=mine 只含自建 1 个话题", s == 200 and exa_mine.get("count") == 1
      and exa_mine["topics"][0]["name"] == "导出测试话题", exa_mine.get("count"))
s, exb = call("GET", "/api/topics/export?scope=all", uid=ub)
check("乙导出不含甲的自建话题（仍 538）", s == 200 and exb.get("count") == 538
      and not any(t["name"] == "导出测试话题" for t in exb.get("topics") or []), exb.get("count"))
s, exb_mine = call("GET", "/api/topics/export?scope=mine", uid=ub)
check("乙 scope=mine 为空", s == 200 and exb_mine.get("count") == 0, exb_mine.get("count"))

# Part2 自建话题导出结构
s, imp2 = call("POST", "/api/topics/import", {"topics": [{
    "part": 2, "name": "自建独白卡", "en": "Custom Cue", "cue": "Describe a test.", "bullets": ["what", "why"], "sample": "Sample.",
}]}, uid=ub)
s, exb_mine2 = call("GET", "/api/topics/export?scope=mine", uid=ub)
t2 = (exb_mine2.get("topics") or [{}])[0]
check("自建 Part2 导出保留 cue / bullets / sample 且无 questions",
      s == 200 and t2.get("part") == 2 and t2.get("cue") == "Describe a test." and t2.get("bullets") == ["what", "why"]
      and "questions" not in t2, t2)

# ---------- 参数 / 鉴权 ----------
s, _ = call("GET", "/api/topics/export?scope=weird", uid=ua)
check("scope 非法返回 422", s == 422, s)
s, _ = call("GET", "/api/topics/export?scope=all")
check("不带用户头返回 401", s == 401, s)

# ---------- db 层分组函数 ----------
try:
    from server import db
    qmap = db.questions_by_topic()
    con = db.connect()
    try:
        total_q = con.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
        distinct_t = con.execute("SELECT COUNT(DISTINCT topic_id) FROM questions").fetchone()[0]
    finally:
        con.close()
    check("db.questions_by_topic() 分组数 / 总题数与数据库一致（内置 11,469 + 本脚本自建）",
          len(qmap) == distinct_t and sum(len(v) for v in qmap.values()) == total_q
          and total_q == 11469 + 2, (len(qmap), distinct_t, sum(len(v) for v in qmap.values()), total_q))
    check("分组后的题目按 seq 升序且 topic_id 一致",
          all(all(x["topic_id"] == tid for x in lst) for tid, lst in qmap.items())
          and all([x["seq"] for x in lst] == sorted(x["seq"] for x in lst) for lst in qmap.values()))
except Exception as e:  # noqa: BLE001
    check("db.questions_by_topic() 可导入", False, e)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
