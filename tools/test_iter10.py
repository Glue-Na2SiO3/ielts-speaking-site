"""迭代专项：重点题收藏接口（按用户隔离、幂等、删主题/删用户清理）。"""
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


_, a = call("POST", "/api/users", {"name": "收藏甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "收藏乙"})
ub = b["user"]["id"]

s, st = call("GET", "/api/state", uid=ua)
check("新用户 favorites 为空数组", s == 200 and st.get("favorites") == [], st.get("favorites"))

s, d = call("PUT", "/api/favorites/p1-01%230", uid=ua)
check("收藏一题成功", s == 200 and d.get("favorite") is True, (s, d))
s, d = call("PUT", "/api/favorites/p1-01%230", uid=ua)
_, st = call("GET", "/api/state", uid=ua)
check("重复收藏幂等且 state 里出现该题", s == 200 and st.get("favorites") == ["p1-01#0"], st.get("favorites"))

call("PUT", "/api/favorites/p2-01%230", uid=ua)
_, st = call("GET", "/api/state", uid=ua)
check("可收藏多题", sorted(st.get("favorites") or []) == ["p1-01#0", "p2-01#0"], st.get("favorites"))
_, stb = call("GET", "/api/state", uid=ub)
check("乙看不到甲的收藏", stb.get("favorites") == [], stb.get("favorites"))
s, _ = call("PUT", "/api/favorites/nope%230", uid=ua)
check("收藏不存在的题 -> 404", s == 404, s)
s, _ = call("PUT", "/api/favorites/p1-01%230", uid=999999)
check("不存在的用户 -> 401", s == 401, s)

s, d = call("DELETE", "/api/favorites/p1-01%230", uid=ua)
_, st = call("GET", "/api/state", uid=ua)
check("取消收藏后移除", s == 200 and st.get("favorites") == ["p2-01#0"], st.get("favorites"))

# 收藏自建题目后删除主题，收藏应一起清掉
_, imp = call("POST", "/api/topics/import", {"topics": [{"part": 1, "name": "收藏主题", "questions": [{"zh": "收藏测试？"}]}]}, ua)
tid = imp["imported"][0]["id"]
call("PUT", "/api/favorites/" + tid.replace("#", "%23") + "%230", uid=ua)
_, st = call("GET", "/api/state", uid=ua)
check("收藏自建题成功", tid + "#0" in (st.get("favorites") or []), st.get("favorites"))
call("DELETE", "/api/topics/" + tid, uid=ua)
_, st = call("GET", "/api/state", uid=ua)
check("删除主题后对应收藏被清理", tid + "#0" not in (st.get("favorites") or []), st.get("favorites"))

# 删除用户不报错（收藏随用户清理）
s, _ = call("DELETE", f"/api/users/{ua}")
check("注销有收藏的用户成功", s == 200, s)
call("DELETE", f"/api/users/{ub}")
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
