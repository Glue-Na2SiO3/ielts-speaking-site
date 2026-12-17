"""迭代专项：备份包含完整复盘（转写 + 点评 payload），恢复可还原、去重、兼容旧备份。"""
import json
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0
TEXT = "I like my major because the projects are practical and I learn something useful every week."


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


_, a = call("POST", "/api/users", {"name": "备份甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "备份乙"})
ub = b["user"]["id"]

call("PUT", "/api/answers/p1-01%230", {"content": "<p>My answer before backup.</p>"}, ua)
call("PUT", "/api/favorites/p1-01%230", uid=ua)
call("PUT", "/api/favorites/p2-01%230", uid=ua)
_, rv = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT}, ua)

print("== 新版备份带完整复盘 ==")
s, bk = call("GET", "/api/backup", uid=ua)
check("备份版本号 = 3", s == 200 and bk.get("version") == 3, bk.get("version"))
reps = bk.get("reports") or []
check("备份含 1 条复盘", len(reps) == 1, len(reps))
r0 = reps[0] if reps else {}
check("备份保存了原始转写", r0.get("transcript") == TEXT, r0.get("transcript"))
payload = r0.get("payload") or {}
check("备份保存了完整 payload（dims/good/bad）",
      len(payload.get("dims") or []) == 4 and payload.get("good") and payload.get("bad"),
      list(payload.keys()))
check("备份包含收藏题列表", sorted(bk.get("favorites") or []) == ["p1-01#0", "p2-01#0"], bk.get("favorites"))

print("== 恢复到另一个用户 ==")
s, r = call("POST", "/api/restore", {
    "answers": bk.get("answers", {}), "profile": bk.get("profile"), "reports": reps,
    "favorites": bk.get("favorites", []) + ["nope#0"],
}, ub)
check("恢复 1 条答案 + 1 条完整复盘 + 2 条收藏", s == 200 and r.get("restored") == 1 and r.get("reports") == 1 and r.get("favorites") == 2, r)
_, state = call("GET", "/api/state", uid=ub)
check("乙的收藏也恢复了（无效题号被跳过）", sorted(state.get("favorites") or []) == ["p1-01#0", "p2-01#0"], state.get("favorites"))
new_reports = [x for x in state.get("reports", []) if x.get("question_id") == "p1-01#0"]
check("乙的历史列表出现该复盘", len(new_reports) == 1, len(new_reports))
if new_reports:
    _, detail = call("GET", f"/api/reports/{new_reports[0]['id']}", uid=ub)
    rp = detail.get("report") or {}
    check("恢复后详情含转写", detail.get("transcript") == TEXT, detail.get("transcript"))
    check("恢复后详情含分项和点评", len(rp.get("dims") or []) == 4 and rp.get("good") and rp.get("bad"), list(rp.keys()))
    check("恢复后的完整复盘不再标 from_backup", not rp.get("from_backup"), rp.get("from_backup"))
    check("总分保留", rp.get("total") == rv.get("total"), (rp.get("total"), rv.get("total")))

print("== 重复恢复不会刷屏 ==")
s, r = call("POST", "/api/restore", {"answers": {}, "profile": None, "reports": reps, "favorites": bk.get("favorites", [])}, ub)
check("同一份备份再恢复：复盘 0 条新增、收藏 0 条新增", s == 200 and r.get("reports") == 0 and r.get("favorites") == 0, r)
_, state = call("GET", "/api/state", uid=ub)
check("乙仍然只有 1 条该题复盘", len([x for x in state.get("reports", []) if x.get("question_id") == "p1-01#0"]) == 1, "")

print("== 兼容旧版轻量备份 / 异常数据 ==")
old_rows = [
    {"question_id": "p1-01#0", "total": 7.0, "created_at": "2025-01-02T10:00:00+08:00",
     "transcript": "old transcript from lightweight backup",
     "payload": {"total": 7.0, "recording_id": 99}},
    {"question_id": "nope#0", "total": 6.0, "created_at": "2025-01-03T10:00:00+08:00"},
    {"question_id": "p1-01#1", "total": "bad", "created_at": "2025-01-04T10:00:00+08:00"},
]
s, r = call("POST", "/api/restore", {"answers": {}, "profile": None, "reports": old_rows}, ub)
check("旧备份只恢复合法且题目存在的 1 条", s == 200 and r.get("reports") == 1, r)
_, state = call("GET", "/api/state", uid=ub)
old_item = next((x for x in state.get("reports", []) if x.get("created_at") == "2025-01-02T10:00:00+08:00"), None)
check("旧备份记录可按时间找到", old_item is not None, state.get("reports"))
if old_item:
    _, detail = call("GET", f"/api/reports/{old_item['id']}", uid=ub)
    rp = detail.get("report") or {}
    check("旧备份转写可保留", detail.get("transcript") == "old transcript from lightweight backup", detail.get("transcript"))
    check("旧备份无分项时标记 from_backup", rp.get("from_backup") is True, rp.get("from_backup"))
    check("旧备份的 recording_id 被剥离", "recording_id" not in rp, rp.get("recording_id"))

call("DELETE", f"/api/users/{ua}")
call("DELETE", f"/api/users/{ub}")
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
