"""迭代专项：学习报告 /api/progress 与今日已练清单 today_items。"""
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
        with urllib.request.urlopen(req, timeout=30) as r:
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


T1 = ("I usually get up at seven and make a simple breakfast. "
      "After that I go to the library because it is quiet and I can focus on my reading. "
      "In the evening I like to take a short walk with my roommate and talk about the day.")
T2 = ("I would like to talk about my aunt, who is a wonderful cook. "
      "She runs a small family restaurant in my hometown and I often help her in the kitchen during the holidays. "
      "She is patient and kind, and she taught me how to make dumplings when I was ten years old. "
      "I still remember the smell of her kitchen and the way she laughed when I made a mess.")
T3 = ("I think this is important because it affects almost everyone. "
      "On the one hand, it can bring people more choices and save time. "
      "On the other hand, it can also create pressure and make people feel anxious. "
      "So we need to think carefully and find a balance between the benefits and the costs.")

_, a = call("POST", "/api/users", {"name": "报告甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "报告乙"})
ub = b["user"]["id"]

print("== 空账号：报告与今日清单都是空 ==")
s, pr = call("GET", "/api/progress", uid=ua)
check("空报告 200", s == 200, s)
check("空报告 reviews=0", pr.get("reviews") == 0, pr)
check("空报告 avg_total=None", pr.get("avg_total") is None, pr.get("avg_total"))
check("空报告 dims/trend/weak 都是空", pr.get("dims") == [] and pr.get("trend") == [] and pr.get("weak") == [], pr)
check("空报告 by_part 三部分平均都是 None", [p.get("avg") for p in pr.get("by_part", [])] == [None, None, None], pr.get("by_part"))
s, st = call("GET", "/api/stats", uid=ua)
check("空账号 today_items=[]", s == 200 and st.get("today_items") == [], st.get("today_items"))

print("== 三次复盘：走势 / 四维 / 三部分 / 待提高 ==")
call("PUT", "/api/profile", {"target_band": 7.5, "daily_goal": 3}, uid=ua)
_, r1 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": T1}, uid=ua)
_, r2 = call("POST", "/api/review", {"question_id": "p2-01#0", "transcript": T2}, uid=ua)
_, r3 = call("POST", "/api/review", {"question_id": "p3-01#0", "transcript": T3}, uid=ua)
check("三次复盘都有 total 和 4 个分项", all(len(r.get("dims") or []) == 4 for r in (r1, r2, r3)), [r.get("dims") for r in (r1, r2, r3)])

_, st = call("GET", "/api/stats", uid=ua)
items = st.get("today_items") or []
check("today_items 有 3 道题", len(items) == 3 and st.get("today") == 3, (st.get("today"), len(items)))
check("today_items 最新复盘排最前", items and items[0].get("question_id") == "p3-01#0", [x.get("question_id") for x in items])
check("today_items 带题目/分数/次数/时间", items and all(x.get("total") is not None and x.get("reviews") == 1 and x.get("created_at") for x in items), items[:1])

# 同一道题再复盘一次：today 仍算 3 题，reviews_today +1，today_items 里该题次数=2、分数更新为最新
T1b = T1 + " I also like to read English news for twenty minutes before I sleep."
_, r1b = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": T1b}, uid=ua)
_, st = call("GET", "/api/stats", uid=ua)
items = st.get("today_items") or []
it1 = next((x for x in items if x.get("question_id") == "p1-01#0"), {})
check("同题再练：today 仍为 3（去重）", st.get("today") == 3, st.get("today"))
check("同题再练：reviews_today=4", st.get("reviews_today") == 4, st.get("reviews_today"))
check("同题再练：today_items 该题次数=2 且分数为最新", it1.get("reviews") == 2 and abs(it1.get("total", 0) - r1b.get("total", 0)) < 0.01, it1)
check("同题再练：today_items 排到最前", items and items[0].get("question_id") == "p1-01#0", [x.get("question_id") for x in items])

print("== /api/progress ==")
s, pr = call("GET", "/api/progress", uid=ua)
check("progress 200", s == 200, s)
check("reviews=4 graded=4", pr.get("reviews") == 4 and pr.get("graded") == 4, (pr.get("reviews"), pr.get("graded")))
totals = [r1["total"], r2["total"], r3["total"], r1b["total"]]
check("avg_total 与四次平均一致", abs((pr.get("avg_total") or 0) - round(sum(totals) / 4, 1)) < 0.01, (pr.get("avg_total"), totals))
check("best_total=最高分", abs((pr.get("best_total") or 0) - max(totals)) < 0.01, pr.get("best_total"))
check("target_band=7.5 透传", pr.get("target_band") == 7.5, pr.get("target_band"))
dims = pr.get("dims") or []
check("四维平均各 4 次、顺序流利度在前", len(dims) == 4 and [d.get("count") for d in dims] == [4, 4, 4, 4] and "fluency" in dims[0].get("name", "").lower(), dims)
check("weakest_dim 是四维里最低的", pr.get("weakest_dim") == min(dims, key=lambda d: d["score"])["name"], (pr.get("weakest_dim"), [d["score"] for d in dims]))
trend = pr.get("trend") or []
check("trend 4 条且按时间从旧到新", len(trend) == 4 and abs(trend[-1]["total"] - r1b["total"]) < 0.01 and trend[0]["question_id"] == "p1-01#0", [(t["question_id"], t["total"]) for t in trend])
bp = {p["part"]: p for p in pr.get("by_part", [])}
check("by_part：1 有 2 次、2/3 各 1 次", bp.get(1, {}).get("reviews") == 2 and bp.get(2, {}).get("reviews") == 1 and bp.get(3, {}).get("reviews") == 1, pr.get("by_part"))
check("by_part：part1 平均=两次平均", abs((bp.get(1, {}).get("avg") or 0) - round((r1["total"] + r1b["total"]) / 2, 1)) < 0.01, bp.get(1))
weak = pr.get("weak") or []
wq = [w.get("question_id") for w in weak]
check("待提高列表含三道题（最新一次去重）", set(wq) == {"p1-01#0", "p2-01#0", "p3-01#0"} and len(wq) == 3, wq)
check("待提高按分数从低到高", [w["total"] for w in weak] == sorted(w["total"] for w in weak), [w["total"] for w in weak])
check("待提高带 gap 且 cutoff=目标分", pr.get("weak_cutoff") == 7.5 and all(w.get("gap", -1) >= 0 for w in weak), weak)
check("practiced=3 道不同题目", pr.get("practiced") == 3, pr.get("practiced"))

print("== 自建题（u{uid}c2-xx）也算进 Part 2 ==")
s, imp = call("POST", "/api/topics/import", {"topics": [{"part": 2, "name": "我的自建卡", "cue": "Describe a custom card.", "bullets": ["a", "b", "c"], "sample": "A short sample answer for the custom card."}]}, uid=ua)
uid_topic = (imp.get("imported") or [{}])[0].get("id")
check("导入自建话题成功", s == 200 and bool(uid_topic), imp)
s, rc = call("POST", "/api/review", {"question_id": f"{uid_topic}#0", "transcript": T2}, uid=ua)
_, pr = call("GET", "/api/progress", uid=ua)
bp = {p["part"]: p for p in pr.get("by_part", [])}
check("自建卡计入 Part 2（2 次）", bp.get(2, {}).get("reviews") == 2 and pr.get("reviews") == 5, (pr.get("reviews"), pr.get("by_part")))
check("自建卡出现在待提高列表", any(w.get("question_id") == f"{uid_topic}#0" for w in pr.get("weak", [])), [w.get("question_id") for w in pr.get("weak", [])])
_, st = call("GET", "/api/stats", uid=ua)
check("今日清单也含自建卡", any(x.get("question_id") == f"{uid_topic}#0" for x in st.get("today_items", [])), [x.get("question_id") for x in st.get("today_items", [])])
call("DELETE", f"/api/topics/{uid_topic}", uid=ua)
_, pr = call("GET", "/api/progress", uid=ua)
check("删自建卡后报告回到 4 条", pr.get("reviews") == 4 and not any(w.get("question_id") == f"{uid_topic}#0" for w in pr.get("weak", [])), (pr.get("reviews"), [w.get("question_id") for w in pr.get("weak", [])]))

print("== 旧备份只有总分的记录也能统计 ==")
s, rs = call("POST", "/api/restore", {"answers": {}, "reports": [{"question_id": "p1-02#0", "transcript": "A short old answer.", "total": 5.5, "created_at": "2026-01-01T10:00:00"}], "favorites": []}, uid=ua)
_, pr = call("GET", "/api/progress", uid=ua)
check("恢复后 reviews=5 graded=5", s == 200 and pr.get("reviews") == 5 and pr.get("graded") == 5, (s, pr.get("reviews"), pr.get("graded")))
check("四维平均只按有分项的 4 次算", [d.get("count") for d in pr.get("dims", [])] == [4, 4, 4, 4], pr.get("dims"))
check("旧记录进入待提高并排最前（5.5 分）", (pr.get("weak") or [{}])[0].get("question_id") == "p1-02#0" and (pr.get("weak") or [{}])[0].get("gap") == 2.0, (pr.get("weak") or [])[:1])

print("== 用户隔离 & 权限 ==")
_, prb = call("GET", "/api/progress", uid=ub)
check("乙 的报告是空的", prb.get("reviews") == 0 and prb.get("weak") == [] and prb.get("dims") == [], prb)
s, _ = call("GET", "/api/progress")
check("不带用户头 -> 401", s == 401, s)

print(f"结果：{ok} 通过 / {fail} 失败")
if fail:
    sys.exit(1)
