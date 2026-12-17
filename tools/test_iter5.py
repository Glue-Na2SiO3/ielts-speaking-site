"""迭代专项：学习统计（今日已练 / 今日复盘 / 连续打卡 / 平均分）。"""
import json
import sys
import urllib.error
import urllib.request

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
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text or "{}")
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


_, d = call("POST", "/api/users", {"name": "统计测试"})
u = d["user"]["id"]

s, st = call("GET", "/api/stats", uid=u)
check("新用户今日 0 题 / 0 次 / 0 天", s == 200 and st.get("today") == 0 and st.get("reviews_today") == 0 and st.get("streak") == 0, st)
check("新用户平均分为空", st.get("avg_total") is None, st.get("avg_total"))

T1 = "I like my major because it is interesting and I learn a lot from the projects."
s, r1 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": T1}, u)
s, r2 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": T1 + " I really enjoy it."}, u)
_, st = call("GET", "/api/stats", uid=u)
check("同一题练两次：今日已练按题去重 = 1", st.get("today") == 1, st.get("today"))
check("今日复盘次数 = 2", st.get("reviews_today") == 2, st.get("reviews_today"))
check("连续打卡 = 1 天", st.get("streak") == 1, st.get("streak"))
expect_avg = round((r1["total"] + r2["total"]) / 2, 1)
check("平均分计算正确", st.get("avg_total") == expect_avg, (st.get("avg_total"), expect_avg))
check("last_report_at 有值", bool(st.get("last_report_at")), st.get("last_report_at"))

call("POST", "/api/review", {"question_id": "p1-01#1", "transcript": T1}, u)
_, st = call("GET", "/api/stats", uid=u)
check("再练另一题：今日已练 = 2", st.get("today") == 2, st.get("today"))
check("reports 总数 = 3", st.get("reports") == 3, st.get("reports"))

_, state = call("GET", "/api/state", uid=u)
check("/api/state 的 stats 也带今日进度", state.get("stats", {}).get("today") == 2, state.get("stats"))

week = st.get("last7") or []
check("last7 含 7 天数据", len(week) == 7, len(week))
check("最后一天是今天且已练题数一致", bool(week) and week[-1].get("is_today") is True and week[-1].get("count") == 2, week[-1] if week else None)
check("每天都有 date/label/count/reviews 字段", all(all(k in d for k in ("date", "label", "count", "reviews")) for d in week), week[:2])
check("无练习的日期记为 0", all(d["count"] == 0 and d["reviews"] == 0 for d in week[:-1]), [d["count"] for d in week])

call("DELETE", f"/api/users/{u}")
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
