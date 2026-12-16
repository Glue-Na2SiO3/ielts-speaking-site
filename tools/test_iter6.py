"""迭代专项：历史复盘详情接口 / 不能看别人的复盘。"""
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


TEXT = "I like my major because the projects are practical and I learn something new every week."
_, a = call("POST", "/api/users", {"name": "复盘甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "复盘乙"})
ub = b["user"]["id"]

s, rv = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT}, ua)
check("复盘返回 id", s == 200 and isinstance(rv.get("id"), int), rv.get("id"))
rid = rv["id"]

s, d = call("GET", f"/api/reports/{rid}", uid=ua)
check("本人可读历史复盘", s == 200 and d.get("id") == rid, (s, d.get("id")))
check("包含原始转写", d.get("transcript") == TEXT, d.get("transcript"))
rep = d.get("report") or {}
check("包含完整 payload（总分/分项/点评）",
      rep.get("total") == rv.get("total") and len(rep.get("dims") or []) == 4 and rep.get("good") and rep.get("bad"),
      {k: rep.get(k) for k in ("total", "engine")})
check("带创建时间", bool(d.get("created_at")), d.get("created_at"))

s, d = call("GET", f"/api/reports/{rid}", uid=ub)
check("别人的复盘看不到 -> 404", s == 404, (s, d))
s, d = call("GET", f"/api/reports/{rid}")
check("不带用户头 -> 401", s == 401, s)
s, d = call("GET", "/api/reports/999999", uid=ua)
check("不存在的复盘 -> 404", s == 404, (s, d))

call("DELETE", f"/api/users/{ua}")
call("DELETE", f"/api/users/{ub}")
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
