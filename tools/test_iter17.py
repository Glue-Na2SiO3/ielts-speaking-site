"""迭代专项：静态资源缓存策略与 ETag 协商（v3.11 性能）。

覆盖：
- 入口页 / 与 /index.html：Cache-Control no-cache（每次确认拿到最新 ?v= 版本号）
- 带 ?v= 的 app.js / styles.css / extras.js / data.js：Cache-Control public, max-age=31536000, immutable
- 不带 ?v= 的静态资源：Cache-Control no-cache（避免旧缓存）
- /api/health 等接口：Cache-Control no-store
- 静态资源带 ETag / Last-Modified，可用 If-None-Match 得到 304
- 安全头仍存在（nosniff / SAMEORIGIN / Referrer-Policy）
"""
import json
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0


def fetch(path, headers=None, method="GET"):
    req = urllib.request.Request(BASE + path, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), b""


def hdr(headers, name):
    for k, v in headers.items():
        if k.lower() == name.lower():
            return v
    return ""


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


# 入口页
s, h, b = fetch("/")
check("GET / 200", s == 200 and b"app.js" in b, s)
check("入口页 Cache-Control = no-cache", hdr(h, "Cache-Control") == "no-cache", hdr(h, "Cache-Control"))
s, h, _ = fetch("/index.html")
check("index.html Cache-Control = no-cache", s == 200 and hdr(h, "Cache-Control") == "no-cache", hdr(h, "Cache-Control"))

# 带 ?v= 的资源：长缓存 immutable
for path, needle in (("/app.js?v=test", b"function"), ("/styles.css?v=test", b"{"), ("/extras.js?v=2", b""), ("/data.js?v=2", b"")):
    s, h, b = fetch(path)
    cc = hdr(h, "Cache-Control")
    check(f"GET {path} 200 且长缓存 immutable",
          s == 200 and "max-age=31536000" in cc and "immutable" in cc and "public" in cc, (s, cc))
    check(f"{path} 带 ETag", bool(hdr(h, "ETag")), hdr(h, "ETag"))

# 不带版本号：no-cache
for path in ("/app.js", "/styles.css", "/data.js", "/extras.js"):
    s, h, _ = fetch(path)
    check(f"GET {path}（无 ?v=）Cache-Control = no-cache", s == 200 and hdr(h, "Cache-Control") == "no-cache", (s, hdr(h, "Cache-Control")))

# ETag 协商 → 304
s, h, _ = fetch("/data.js")
etag = hdr(h, "ETag")
s2, h2, b2 = fetch("/data.js", {"If-None-Match": etag})
check("带 If-None-Match 请求 /data.js 返回 304 且无正文", s == 200 and bool(etag) and s2 == 304 and b2 == b"", (s, etag, s2, len(b2)))

# 接口不缓存
s, h, b = fetch("/api/health")
check("GET /api/health Cache-Control = no-store", s == 200 and hdr(h, "Cache-Control") == "no-store", (s, hdr(h, "Cache-Control")))
check("接口 JSON 可解析且 version 存在", "version" in json.loads(b.decode()), b[:80])

# 安全头
s, h, _ = fetch("/")
check("安全头齐全（nosniff / SAMEORIGIN / Referrer-Policy）",
      hdr(h, "X-Content-Type-Options") == "nosniff" and hdr(h, "X-Frame-Options") == "SAMEORIGIN"
      and hdr(h, "Referrer-Policy") == "no-referrer",
      (hdr(h, "X-Content-Type-Options"), hdr(h, "X-Frame-Options"), hdr(h, "Referrer-Policy")))

# GZip 压缩（data.js 是大文件）
s, h, b = fetch("/data.js?v=gz", {"Accept-Encoding": "gzip"})
raw_len = len(b)
check("带 ?v= 且 Accept-Encoding: gzip 的 data.js 可正常返回 200", s == 200 and raw_len > 1000, (s, raw_len))

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
