"""迭代专项：答案词数口径 / 空答案删除 / HTML 导出去标签。"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0


def call(method, path, body=None, uid=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if uid is not None:
        req.add_header("X-User-Id", str(uid))
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            text = r.read().decode("utf-8")
            return r.status, (text if raw else json.loads(text or "{}"))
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


_, d = call("POST", "/api/users", {"name": "词数测试"})
u = d["user"]["id"]
q = "p1-01#0"
qp = urllib.parse.quote(q, safe="")

print("== 富文本词数只数正文 ==")
s, r = call("PUT", f"/api/answers/{qp}", {"content": "<p>Hello <b>world</b> again</p>"}, u)
check("PUT 成功", s == 200 and not r.get("deleted"), r)
check("words=3（不把 HTML 标签当词）", r.get("words") == 3, r.get("words"))

_, st = call("GET", "/api/state", uid=u)
check("state 里 words 也是 3", st["answers"][q]["words"] == 3, st["answers"][q])

s, txt = call("GET", "/api/export/answers", uid=u, raw=True)
check("导出答案不含 HTML 标签", "<p>" not in txt and "Hello world again" in txt, txt[:200])

print("== 空答案视为清空 ==")
s, r = call("PUT", f"/api/answers/{qp}", {"content": "<p><br></p>"}, u)
check("空富文本返回 deleted", s == 200 and r.get("deleted") is True and r.get("words") == 0, r)
_, st = call("GET", "/api/state", uid=u)
check("state 中已移除该答案", q not in st["answers"], list(st["answers"]))
s, r = call("PUT", f"/api/answers/{qp}", {"content": "  ...  "}, u)
check("纯标点也视为清空", s == 200 and r.get("deleted") is True, r)

print("== 主题导出保留我的答案并去标签 ==")
call("PUT", f"/api/answers/{qp}", {"content": "<p>Line one</p><p>Line two</p>"}, u)
s, txt = call("GET", "/api/export/topic/p1-01", uid=u, raw=True)
check("主题导出含我的答案", "我的答案：Line one" in txt and "<p>" not in txt, txt[:400])

call("DELETE", f"/api/users/{u}")
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
