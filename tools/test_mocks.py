"""迭代专项：全真模考记录 /api/mocks（保存、清洗、列表、详情、删除、隔离、备份恢复、上限）。"""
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


_, a = call("POST", "/api/users", {"name": "模考甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "模考乙"})
ub = b["user"]["id"]

print("== 默认空 ==")
s, d = call("GET", "/api/mocks", uid=ua)
check("空模考记录 200", s == 200 and d.get("mocks") == [], (s, d))

print("== 参数校验 ==")
s, r = call("POST", "/api/mocks", {"done": 6, "total": 6}, uid=ua)
check("缺平均分 -> 400", s == 400, (s, r))
s, r = call("POST", "/api/mocks", {"avg": 12, "done": 6, "total": 6}, uid=ua)
check("平均分超出 0–9 -> 400", s == 400, (s, r))
s, r = call("POST", "/api/mocks", {"avg": 6.5, "done": 0, "total": 0}, uid=ua)
check("题数为 0 -> 400", s == 400, (s, r))
s, r = call("POST", "/api/mocks", {"avg": 6.5, "done": 7, "total": 6}, uid=ua)
check("完成题数大于总题数 -> 400", s == 400, (s, r))
s, r = call("POST", "/api/mocks", {"avg": 6.5, "done": 20, "total": 20}, uid=ua)
check("总题数超上限 -> 400", s == 400, (s, r))

print("== 保存一套模考 ==")
mock1 = {
    "avg": 6.6, "done": 6, "total": 6,
    "part_avg": {"1": 6.6, "2": 6.5, "3": 6.8},
    "items": [
        {"qid": "p1-01#0", "part": 1, "total": 6.7},
        {"qid": "p1-01#1", "part": 1, "total": 6.5},
        {"qid": "p1-01#2", "part": 1, "total": 6.5},
        {"qid": "p2-01#0", "part": 2, "total": 6.5},
        {"qid": "p3-01#0", "part": 3, "total": 6.8},
        {"qid": "p3-01#1", "part": 3, "total": 6.7},
    ],
}
s, r = call("POST", "/api/mocks", mock1, uid=ua)
m1 = r.get("mock") or {}
check("保存模考 200", s == 200 and r.get("ok") is True and isinstance(m1.get("id"), int), (s, r))
check("返回平均分 / 题数 / 时间", m1.get("avg") == 6.6 and m1.get("done") == 6 and m1.get("total") == 6 and bool(m1.get("created_at")), m1)
check("返回三部分平均", m1.get("part_avg") == {"1": 6.6, "2": 6.5, "3": 6.8}, m1.get("part_avg"))
check("返回 6 道逐题得分", len(m1.get("items") or []) == 6 and m1["items"][0].get("qid") == "p1-01#0", m1.get("items"))

print("== 脏数据清洗 ==")
mock2 = {
    "avg": 6.36, "done": 2, "total": 4,
    "part_avg": {"1": "6.2", "2": None, "3": 12, "4": 7.0},
    "items": [
        {"qid": "p1-01#0", "part": 1, "total": 6.2, "evil": "x"},
        {"qid": "", "part": 1, "total": 5.0},
        {"qid": "bad-part#0", "part": 9, "total": 5.0},
        {"qid": "p3-01#0", "part": 3, "total": 9.9},
        "not-a-dict",
        {"qid": "p2-01#0", "part": 2, "total": None},
    ],
}
s, r = call("POST", "/api/mocks", mock2, uid=ua)
m2 = r.get("mock") or {}
check("第二套保存 200 且平均分保留 1 位小数", s == 200 and m2.get("avg") == 6.4, (s, m2.get("avg")))
check("非法题目被丢掉，只留 3 条", [x.get("qid") for x in (m2.get("items") or [])] == ["p1-01#0", "p3-01#0", "p2-01#0"], m2.get("items"))
check("逐题得分上限夹到 9.0、额外字段被丢弃", m2["items"][1].get("total") == 9.0 and set(m2["items"][0].keys()) == {"qid", "part", "total"}, m2.get("items"))
check("三部分平均清洗：字符串转数字 / None 保留 / 超范围夹到 9", m2.get("part_avg") == {"1": 6.2, "2": None, "3": 9.0}, m2.get("part_avg"))

print("== 列表 / 详情 ==")
s, d = call("GET", "/api/mocks", uid=ua)
lst = d.get("mocks") or []
check("列表 2 条且新的在前", len(lst) == 2 and lst[0].get("id") == m2.get("id") and lst[1].get("id") == m1.get("id"), [x.get("id") for x in lst])
check("列表带完整明细（分数 / 三部分 / 逐题）", lst[1].get("avg") == 6.6 and lst[1].get("part_avg", {}).get("3") == 6.8 and len(lst[1].get("items") or []) == 6, lst[1].keys())
s, d = call("GET", f"/api/mocks/{m1['id']}", uid=ua)
check("按 id 查详情 200", s == 200 and (d.get("mock") or {}).get("id") == m1.get("id"), (s, d))
s, _ = call("GET", "/api/mocks?limit=1", uid=ua)
check("limit=1 只回最新一条", len((_ or {}).get("mocks") or []) == 1, _)

print("== 用户隔离 & 删除 ==")
_, d = call("GET", "/api/mocks", uid=ub)
check("乙 的模考记录是空的", d.get("mocks") == [], d.get("mocks"))
s, _ = call("GET", f"/api/mocks/{m1['id']}", uid=ub)
check("乙 看甲的模考详情 -> 404", s == 404, s)
s, _ = call("DELETE", f"/api/mocks/{m1['id']}", uid=ub)
check("乙 删甲的模考记录 -> 404", s == 404, s)
s, _ = call("GET", "/api/mocks")
check("不带用户头 -> 401", s == 401, s)
s, _ = call("POST", "/api/mocks", {"avg": 6.0, "done": 1, "total": 1})
check("不带用户头提交 -> 401", s == 401, s)
s, _ = call("GET", "/api/mocks/999999", uid=ua)
check("查不存在的记录 -> 404", s == 404, s)
s, _ = call("DELETE", f"/api/mocks/{m1['id']}", uid=ua)
check("甲 删自己的模考记录 200", s == 200, s)
s, _ = call("DELETE", f"/api/mocks/{m1['id']}", uid=ua)
check("再删一次 -> 404", s == 404, s)
_, d = call("GET", "/api/mocks", uid=ua)
check("删除后甲剩 1 条", len(d.get("mocks") or []) == 1 and d["mocks"][0].get("id") == m2.get("id"), d.get("mocks"))

print("== 备份 / 恢复 ==")
s, bk = call("GET", "/api/backup", uid=ua)
check("备份包含 mocks（1 条且明细完整）", s == 200 and len(bk.get("mocks") or []) == 1 and bk["mocks"][0].get("avg") == 6.4 and len(bk["mocks"][0].get("items") or []) == 3, bk.get("mocks"))
s, r = call("POST", "/api/restore", {"answers": {}, "mocks": bk.get("mocks"), "reports": [], "favorites": [], "phrases": []}, uid=ub)
check("恢复到乙 新增 1 条", s == 200 and r.get("mocks") == 1, (s, r))
_, d = call("GET", "/api/mocks", uid=ub)
check("乙 恢复后有 1 条且明细一致", len(d.get("mocks") or []) == 1 and d["mocks"][0].get("avg") == 6.4 and len(d["mocks"][0].get("items") or []) == 3, d.get("mocks"))
s, r = call("POST", "/api/restore", {"answers": {}, "mocks": bk.get("mocks"), "reports": [], "favorites": [], "phrases": []}, uid=ub)
check("重复恢复不重复添加", s == 200 and r.get("mocks") == 0, (s, r))
bad_restore = [
    "not-a-dict", {"avg": "xx", "total": 6}, {"avg": 6.0, "total": 0, "done": 0}, {"avg": 6.0, "total": 3, "done": 5},
    {"avg": 6.0, "total": 6, "done": 6, "created_at": "2026-01-01T10:00:00"},
    {"avg": 6.0, "total": 6, "done": 6, "created_at": "2026-01-01T10:00:00"},
]
s, r = call("POST", "/api/restore", {"answers": {}, "mocks": bad_restore, "reports": [], "favorites": [], "phrases": []}, uid=ub)
check("旧/坏格式模考记录被跳过，重复条目只进 1 条", s == 200 and r.get("mocks") == 1, (s, r))

print("== 只保留最近 100 条 ==")
_, c = call("POST", "/api/users", {"name": "模考丙"})
uc = c["user"]["id"]
many = [{"avg": round(4.0 + (i % 40) * 0.1, 1), "total": 6, "done": 6, "created_at": f"2026-01-01T10:{i // 60:02d}:{i % 60:02d}"} for i in range(105)]
s, r = call("POST", "/api/restore", {"answers": {}, "mocks": many, "reports": [], "favorites": [], "phrases": []}, uid=uc)
_, d = call("GET", "/api/mocks?limit=200", uid=uc)
check("恢复 105 条后只保留 100 条", s == 200 and r.get("mocks") == 105 and len(d.get("mocks") or []) == 100, (s, r.get("mocks"), len(d.get("mocks") or [])))

print(f"结果：{ok} 通过 / {fail} 失败")
if fail:
    sys.exit(1)
