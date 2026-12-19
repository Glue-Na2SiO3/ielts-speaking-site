"""迭代专项：学习报告 /api/progress 与今日已练清单 today_items。"""
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta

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

print("== 成就徽章与练习热力图 ==")
today = datetime.now().astimezone().date()
today_s = today.isoformat()
ach_b = {a["id"]: a for a in (prb.get("achievements") or [])}
check("空账号有 10 枚徽章且全部未解锁", len(ach_b) == 10 and not any(a["unlocked"] for a in ach_b.values()), [(k, v["unlocked"]) for k, v in ach_b.items()])
check("徽章字段齐全", all(set(a.keys()) == {"id", "name", "desc", "icon", "progress", "target", "unlocked", "progress_text"} for a in ach_b.values()), list(ach_b.values())[:1])
hb = prb.get("heatmap") or {}
hd = hb.get("days") or []
check("空账号热力图 12 周（周一起始，至少 11 周 77 天）且最后一天是今天", hb.get("weeks") == 12 and len(hd) >= 77 and hd and hd[-1].get("date") == today_s, (hb.get("weeks"), len(hd), hd[-1] if hd else None))
check("空账号热力图全部 0 级", all(d.get("level") == 0 and d.get("count") == 0 for d in hd), hd[:2])
check("空账号最长连续打卡 0 天", prb.get("max_streak") == 0, prb.get("max_streak"))

_, pr = call("GET", "/api/progress", uid=ua)
ach = {a["id"]: a for a in (pr.get("achievements") or [])}
totals_a = [r1["total"], r2["total"], r3["total"], r1b["total"], 5.5]
max_a = round(max(totals_a), 1)
check("甲：初次开口已解锁（5 次复盘）", ach.get("first_review", {}).get("unlocked") is True and ach.get("first_review", {}).get("progress") == 5, ach.get("first_review"))
check("甲：小试牛刀未解锁（5/10）", ach.get("reviews10", {}).get("unlocked") is False and ach.get("reviews10", {}).get("progress") == 5 and "5 / 10" in ach.get("reviews10", {}).get("progress_text", ""), ach.get("reviews10"))
check("甲：三关全能已解锁（3/3）", ach.get("all_parts", {}).get("unlocked") is True and ach.get("all_parts", {}).get("progress") == 3, ach.get("all_parts"))
check("甲：七分时刻与最高分一致", ach.get("high7", {}).get("unlocked") == (max_a >= 7.0) and abs((ach.get("high7", {}).get("progress") or 0) - max_a) < 0.01, (ach.get("high7"), max_a))
check("甲：达成目标按目标分 7.5 判定", ach.get("target_hit", {}).get("target") == 7.5 and ach.get("target_hit", {}).get("unlocked") == (max_a >= 7.5), (ach.get("target_hit"), max_a))
check("甲：连续打卡徽章按最长 1 天（今天+很久以前不连）", pr.get("max_streak") == 1 and ach.get("streak3", {}).get("unlocked") is False and ach.get("streak3", {}).get("progress") == 1, (pr.get("max_streak"), ach.get("streak3")))
check("甲：写下十题 / 句子收藏家 初始为 0", ach.get("answers10", {}).get("progress") == 0 and ach.get("phrases10", {}).get("progress") == 0, (ach.get("answers10"), ach.get("phrases10")))
ha = (pr.get("heatmap") or {}).get("days") or []
last = ha[-1] if ha else {}
check("甲：今天热力图 count=3 reviews=4 level=3", last.get("date") == today_s and last.get("count") == 3 and last.get("reviews") == 4 and last.get("level") == 3, last)
check("甲：热力图长度与起始日期对齐（周一起始）", bool(ha) and datetime.fromisoformat(ha[0]["date"]).weekday() == 0, ha[0] if ha else None)

# 写一条答案、收藏两句好句后，对应徽章进度跟着涨
call("PUT", "/api/answers/p1-01%230", {"content": "<p>I usually get up early and read English news every morning.</p>"}, uid=ua)
call("POST", "/api/phrases", {"text": "I usually get up early and read English news."}, uid=ua)
call("POST", "/api/phrases", {"text": "It gives my week a bit of structure."}, uid=ua)
_, pr = call("GET", "/api/progress", uid=ua)
ach = {a["id"]: a for a in (pr.get("achievements") or [])}
check("写 1 条答案：answers_count=1，写下十题 1/10", pr.get("answers_count") == 1 and ach.get("answers10", {}).get("progress") == 1 and ach.get("answers10", {}).get("unlocked") is False, (pr.get("answers_count"), ach.get("answers10")))
check("收藏 2 句：phrases_count=2，句子收藏家 2/10", pr.get("phrases_count") == 2 and ach.get("phrases10", {}).get("progress") == 2 and ach.get("phrases10", {}).get("unlocked") is False, (pr.get("phrases_count"), ach.get("phrases10")))

# 连续三天打卡（用备份恢复带历史日期的记录）
_, c = call("POST", "/api/users", {"name": "连续丙"})
uc = c["user"]["id"]
reps = []
for i, (qid, total) in enumerate([("p1-01#0", 6.0), ("p1-02#0", 6.2), ("p1-03#0", 6.4)]):
    d = today - timedelta(days=2 - i)
    reps.append({"question_id": qid, "transcript": "A short answer for the streak test.", "total": total, "created_at": f"{d.isoformat()}T10:00:00"})
s, _ = call("POST", "/api/restore", {"answers": {}, "reports": reps, "favorites": [], "phrases": []}, uid=uc)
_, prc = call("GET", "/api/progress", uid=uc)
achc = {a["id"]: a for a in (prc.get("achievements") or [])}
hc = (prc.get("heatmap") or {}).get("days") or []
last3 = hc[-3:]
check("连续 3 天：max_streak=3，三日不辍解锁、一周坚持未解锁", prc.get("max_streak") == 3 and achc.get("streak3", {}).get("unlocked") is True and achc.get("streak7", {}).get("unlocked") is False, (prc.get("max_streak"), achc.get("streak3"), achc.get("streak7")))
check("连续 3 天：热力图最近三天各 1 题 1 级", len(last3) == 3 and all(d.get("count") == 1 and d.get("level") == 1 for d in last3), last3)

print(f"结果：{ok} 通过 / {fail} 失败")
if fail:
    sys.exit(1)
