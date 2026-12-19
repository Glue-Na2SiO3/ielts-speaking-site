"""多用户接口自测：创建 / 重名 / 隔离 / 注销 / 最后一个用户保护。"""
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
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw or b"{}")
        except Exception:
            return e.code, {"raw": raw.decode("utf-8", "ignore")}


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


print("== 无用户头 ==")
s, d = call("GET", "/api/state")
check("缺 X-User-Id 返回 401", s == 401, (s, d))
s, d = call("GET", "/api/state", uid=999999)
check("不存在的用户 401", s == 401, (s, d))

print("== 创建用户 ==")
s, d = call("POST", "/api/users", {"name": "测试A"})
check("新建 A 201", s in (200, 201) and d.get("user", {}).get("id"), (s, d))
A = d["user"]["id"]
s, d = call("POST", "/api/users", {"name": "测试A"})
check("重名 400", s == 400, (s, d))
s, d = call("POST", "/api/users", {"name": "  "})
check("空名字 400", s == 400, (s, d))
s, d = call("POST", "/api/users", {"name": "测试B"})
check("新建 B 201", s in (200, 201), (s, d))
B = d["user"]["id"]

print("== 初始状态 ==")
s, d = call("GET", "/api/state", uid=A)
check("A 初始 0 条答案", len(d.get("answers", {})) == 0, list(d.get("answers", {}))[:3])
s, d = call("GET", "/api/stats", uid=A)
tot = sum(d[f"part{p}"]["questions"] for p in (1, 2, 3))
check("A 题库共享 11000+ 题、答过 0 题", tot >= 10000 and sum(d[f"part{p}"]["answered"] for p in (1, 2, 3)) == 0, d)

print("== 写答案 + 隔离 ==")
qid = "p1-01#1"
s, d = call("PUT", "/api/answers/" + qid.replace("#", "%23"), {"content": "I work as a tester."}, uid=A)
check("A 写答案 200", s == 200, (s, d))
s, d = call("GET", "/api/state", uid=A)
check("A 看得到自己的答案", d.get("answers", {}).get(qid, {}).get("content") == "I work as a tester.", d.get("answers"))
s, d = call("GET", "/api/state", uid=B)
check("B 看不到 A 的答案", len(d.get("answers", {})) == 0, list(d.get("answers", {}))[:3])

print("== 自建题库隔离 ==")
topic = {
    "topics": [{
        "part": 1,
        "name": "测试主题",
        "questions": [{"zh": "测试问题？", "en": "Test question?"}],
    }]
}
s, d = call("POST", "/api/topics/import", topic, uid=A)
check("A 导入主题 200", s in (200, 201) and d.get("count") == 1, (s, d))
s, d = call("GET", "/api/topics", uid=B)
check("B 看不到 A 的主题", "测试主题" not in [t["name"] for t in d.get("topics", [])])
s, d = call("GET", "/api/topics", uid=A)
check("A 看得到自己的主题", "测试主题" in [t["name"] for t in d.get("topics", [])])

print("== 复盘记录隔离 ==")
s, d = call("POST", "/api/review", {"question_id": qid, "transcript": "I work as a tester and I like it."}, uid=A)
check("A 生成复盘 200", s == 200 and d.get("total"), (s, str(d)[:120]))
s, d = call("GET", "/api/stats", uid=B)
check("B 复盘数仍为 0", d.get("reports") == 0, d)
s, d = call("GET", "/api/stats", uid=A)
check("A 复盘数为 1", d.get("reports") == 1, d)

print("== profile 独立 ==")
s, d = call("PUT", "/api/profile", {"exam_date": "2026-12-20", "target_band": 7, "daily_goal": 5}, uid=A)
check("A 保存设置 200", s == 200, (s, d))
s, d = call("GET", "/api/profile", uid=B)
check("B 的目标分仍是默认 6.5", d.get("profile", {}).get("target_band") == 6.5, d)

print("== 注销用户 ==")
s, d = call("DELETE", "/api/users/%d" % A)
check("注销 A 200", s == 200, (s, d))
s, d = call("GET", "/api/state", uid=A)
check("A 已无法访问 401", s == 401, (s, d))
s, d = call("GET", "/api/topics", uid=B)
check("A 的自建主题随人删除", "测试主题" not in [t["name"] for t in d.get("topics", [])])
s, d = call("POST", "/api/users", {"name": "测试A"})
check("同名可以重新创建", s in (200, 201), (s, d))
if s in (200, 201):
    A2 = d["user"]["id"]
    s, d = call("GET", "/api/stats", uid=A2)
    check("重建后是全新状态", sum(d[f"part{p}"]["answered"] for p in (1, 2, 3)) == 0 and d.get("reports") == 0, d)
    call("DELETE", "/api/users/%d" % A2)

print("== 最后一个用户保护 ==")
print("  跳过：不在真实库上删人，改由 tools/test_last_user_guard.py 用临时库验证")

print("== 清理 ==")
s, d = call("DELETE", "/api/users/%d" % B)
check("删掉测试用户 B", s == 200, (s, d))

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
