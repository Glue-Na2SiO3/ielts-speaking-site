"""按用户隔离 API Key：一人一份，互不影响；注销用户时他的 Key 一起删。

不依赖默认用户有没有 Key，自己建两个临时用户来验证。
用法：python tools/test_user_keys.py [http://127.0.0.1:8000]
"""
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
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw or b"{}")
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


TRANSCRIPT = "I am a student and I like my major very much."

print("== 两个新用户都是干净状态 ==")
s, d = call("POST", "/api/users", {"name": "甲"})
a = d["user"]["id"]
s, d = call("POST", "/api/users", {"name": "乙"})
b = d["user"]["id"]
for uid, tag in ((a, "甲"), (b, "乙")):
    s, d = call("GET", "/api/ai", uid=uid)
    check(f"{tag} 没 Key", d["current"]["has_key"] is False and d["current"]["ready"] is False, d["current"])
s, d = call("POST", "/api/review", {"question_id": "p1-01#1", "transcript": TRANSCRIPT}, uid=a)
check("甲 没 Key 时复盘走本地规则", d.get("engine") == "rule", (d.get("engine"), d.get("fallback_reason")))

print("== 甲存自己的 Key，乙不受影响 ==")
s, d = call("PUT", "/api/ai", {"provider": "custom", "base_url": "https://example.invalid/v1",
                               "model": "fake-model", "api_key": "sk-tenant-1234"}, uid=a)
check("甲 保存 Key", s == 200 and d["current"]["has_key"] is True, d["current"].get("key_hint"))
check("甲 只看到自己的后四位", d["current"]["key_hint"] == "****1234", d["current"].get("key_hint"))
s, d = call("GET", "/api/ai", uid=b)
check("乙 仍然没 Key", d["current"]["has_key"] is False, d["current"])

print("== 甲的坏 Key 只坑自己 ==")
s, d = call("POST", "/api/review", {"question_id": "p1-01#1", "transcript": TRANSCRIPT}, uid=a)
check("甲 坏 Key 回退规则", d.get("engine") == "rule", d.get("fallback_reason"))
s, d = call("POST", "/api/review", {"question_id": "p1-01#1", "transcript": TRANSCRIPT}, uid=b)
check("乙 照常出分", s == 200 and d.get("engine") == "rule", (s, d.get("engine")))

print("== 清空只清自己 ==")
s, d = call("DELETE", "/api/ai/key", uid=a)
check("甲 清空后没 Key", d["current"]["has_key"] is False, d["current"])
s, d = call("PUT", "/api/ai", {"provider": "custom", "base_url": "https://example.invalid/v1",
                               "model": "fake-model", "api_key": "sk-tenant-9999"}, uid=b)
check("乙 存自己那把", d["current"]["key_hint"] == "****9999", d["current"].get("key_hint"))

print("== 注销用户，Key 跟着走 ==")
s, d = call("DELETE", "/api/users/%d" % b)
check("删掉乙", s == 200, s)
s, d = call("GET", "/api/ai", uid=b)
check("乙 的位置已经不存在", s == 401, s)
s, d = call("POST", "/api/users", {"name": "乙"})
b2 = d["user"]["id"]
s, d = call("GET", "/api/ai", uid=b2)
check("新建同名用户是空的，不继承旧 Key", d["current"]["has_key"] is False, d["current"])

print("== 清理 ==")
s, _ = call("DELETE", "/api/users/%d" % a)
check("删掉甲", s == 200, s)
s, _ = call("DELETE", "/api/users/%d" % b2)
check("删掉乙（重建）", s == 200, s)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
