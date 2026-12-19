"""迭代专项：安全响应头 / API 不缓存 / 静态资源 GZip / lifespan 启动正常。"""
import gzip
import json
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


def raw_get(path, headers=None):
    req = urllib.request.Request(BASE + path, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


print("== API 安全响应头与禁止缓存 ==")
s, body, h = raw_get("/api/health")
check("health 200", s == 200, s)
check("X-Content-Type-Options: nosniff", h.get("x-content-type-options") == "nosniff", h.get("x-content-type-options"))
check("Referrer-Policy: no-referrer", h.get("referrer-policy") == "no-referrer", h.get("referrer-policy"))
check("X-Frame-Options: SAMEORIGIN", h.get("x-frame-options") == "SAMEORIGIN", h.get("x-frame-options"))
check("API Cache-Control: no-store", "no-store" in (h.get("cache-control") or ""), h.get("cache-control"))
check("health 版本号已更新", json.loads(body).get("version") == "3.33.0", json.loads(body).get("version"))

print("== 静态页面安全头 ==")
s, body, h = raw_get("/")
check("首页 200", s == 200 and b"<!DOCTYPE html>" in body, s)
check("首页也有安全响应头", h.get("x-content-type-options") == "nosniff" and h.get("x-frame-options") == "SAMEORIGIN", dict(h))

print("== 静态资源 GZip 压缩 ==")
s, body, h = raw_get("/app.js", {"Accept-Encoding": "gzip"})
check("app.js 200", s == 200 and len(body) > 10000, (s, len(body)))
check("大静态文件返回 gzip", (h.get("content-encoding") or "").lower() == "gzip", h.get("content-encoding"))
if (h.get("content-encoding") or "").lower() == "gzip":
    text = gzip.decompress(body).decode("utf-8", "replace")
    check("解压后是前端脚本", "慢慢说" in text and "function render" in text, text[:80])

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
