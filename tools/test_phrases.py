"""迭代专项：我的表达本 /api/phrases（收藏好句）+ 备份恢复兼容。"""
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


_, a = call("POST", "/api/users", {"name": "表达甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "表达乙"})
ub = b["user"]["id"]

print("== 默认空 ==")
s, d = call("GET", "/api/phrases", uid=ua)
check("空表达本 200", s == 200 and d.get("phrases") == [], (s, d))

print("== 收藏 / 清洗 / 去重 ==")
s, r1 = call("POST", "/api/phrases", {"text": "  I'm a big fan of\n hand-pulled noodles.  ", "source": "  review rewrite "}, uid=ua)
item1 = r1.get("item") or {}
check("收藏第一条 200", s == 200 and r1.get("existed") is False, (s, r1))
check("多余空白被压成一个空格", item1.get("text") == "I'm a big fan of hand-pulled noodles.", item1.get("text"))
check("source 去空白保存", item1.get("source") == "review rewrite", item1.get("source"))
check("带 id 与 created_at", isinstance(item1.get("id"), int) and bool(item1.get("created_at")), item1)
s, r1b = call("POST", "/api/phrases", {"text": "I'm a big fan of hand-pulled noodles.", "source": "expression"}, uid=ua)
check("同一句话再收藏 -> existed=True 且同 id", s == 200 and r1b.get("existed") is True and (r1b.get("item") or {}).get("id") == item1.get("id"), r1b)
_, d = call("GET", "/api/phrases", uid=ua)
check("去重后只有 1 条", len(d.get("phrases") or []) == 1, len(d.get("phrases") or []))

long_text = "This is a long sentence. " * 60  # 1500 字符
s, r2 = call("POST", "/api/phrases", {"text": long_text, "source": "sample"}, uid=ua)
item2 = r2.get("item") or {}
check("超长好句截断到 1200 字符以内且非空", s == 200 and 1190 <= len(item2.get("text") or "") <= 1200 and item2.get("text", "").startswith("This is a long sentence."), (s, len(item2.get("text") or "")))
s, r = call("POST", "/api/phrases", {"text": "   \n\t "}, uid=ua)
check("空白好句 -> 400", s == 400, (s, r))
s, r = call("POST", "/api/phrases", {"text": "a" * 4100}, uid=ua)
check("超过 4000 字符 -> 422", s == 422, (s, r))
s, r = call("POST", "/api/phrases", {"text": "Short and sweet."}, uid=ua)
check("不传 source 也能收藏", s == 200 and (r.get("item") or {}).get("source") == "", r)

_, d = call("GET", "/api/phrases", uid=ua)
items = d.get("phrases") or []
check("列表 3 条且最新在前", len(items) == 3 and items[0].get("text") == "Short and sweet." and items[-1].get("id") == item1.get("id"), [x.get("id") for x in items])
check("列表字段齐全", all(set(x.keys()) == {"id", "text", "source", "created_at"} for x in items), items[:1])

print("== 用户隔离 & 删除 ==")
_, d = call("GET", "/api/phrases", uid=ub)
check("乙 的表达本是空的", d.get("phrases") == [], d.get("phrases"))
s, _ = call("DELETE", f"/api/phrases/{item1['id']}", uid=ub)
check("乙 删不掉甲的收藏 -> 404", s == 404, s)
s, rb = call("POST", "/api/phrases", {"text": "I'm a big fan of hand-pulled noodles.", "source": "expression"}, uid=ub)
check("乙 收藏同一句是自己的新条目", s == 200 and (rb.get("item") or {}).get("id") != item1.get("id") and rb.get("existed") is False, rb)
s, _ = call("DELETE", f"/api/phrases/{(rb.get('item') or {}).get('id')}", uid=ub)
check("乙 删自己的收藏 200", s == 200, s)
s, _ = call("DELETE", f"/api/phrases/{(rb.get('item') or {}).get('id')}", uid=ub)
check("再删一次 -> 404", s == 404, s)
s, _ = call("DELETE", "/api/phrases/999999", uid=ua)
check("删不存在的 -> 404", s == 404, s)
s, _ = call("DELETE", f"/api/phrases/{item2['id']}", uid=ua)
check("甲 删自己的收藏 200", s == 200, s)
_, d = call("GET", "/api/phrases", uid=ua)
check("甲 删完剩 2 条", len(d.get("phrases") or []) == 2, len(d.get("phrases") or []))
s, _ = call("GET", "/api/phrases")
check("不带用户头 -> 401", s == 401, s)
s, _ = call("POST", "/api/phrases", {"text": "no user header"})
check("不带用户头收藏 -> 401", s == 401, s)

print("== 备份 / 恢复 ==")
# 乙 先收藏回第一句，用来验证恢复时按文字去重（不会把同句加两遍）
call("POST", "/api/phrases", {"text": "I'm a big fan of hand-pulled noodles."}, uid=ub)
s, bk = call("GET", "/api/backup", uid=ua)
check("备份包含 phrases（2 条）", s == 200 and len(bk.get("phrases") or []) == 2 and bk["phrases"][0].get("text") == "Short and sweet.", bk.get("phrases"))
s, r = call("POST", "/api/restore", {"answers": {}, "phrases": bk.get("phrases"), "favorites": [], "reports": []}, uid=ub)
check("恢复到乙：只新增 1 条（同句去重）", s == 200 and r.get("phrases") == 1, (s, r))
_, d = call("GET", "/api/phrases", uid=ub)
check("乙 恢复后有 2 条", len(d.get("phrases") or []) == 2 and {x.get("text") for x in d["phrases"]} == {"I'm a big fan of hand-pulled noodles.", "Short and sweet."}, d.get("phrases"))
s, r = call("POST", "/api/restore", {"answers": {}, "phrases": bk.get("phrases"), "favorites": [], "reports": []}, uid=ub)
check("重复恢复不重复添加", s == 200 and r.get("phrases") == 0, (s, r))
s, r = call("POST", "/api/restore", {"answers": {}, "phrases": ["A plain string phrase.", 123, {"source": "x"}, {"text": "   "}, {"text": "  Spaced   out  phrase  "}], "favorites": [], "reports": []}, uid=ub)
_, d = call("GET", "/api/phrases", uid=ub)
texts = {x.get("text") for x in d.get("phrases") or []}
check("旧格式纯字符串也能恢复，坏条目被跳过", s == 200 and r.get("phrases") == 2 and "A plain string phrase." in texts and "Spaced out phrase" in texts, (s, r, texts))

print("== 注销用户连带清掉表达本 ==")
_, c = call("POST", "/api/users", {"name": "表达丙"})
uc = c["user"]["id"]
call("POST", "/api/phrases", {"text": "A phrase that should be removed with its owner."}, uid=uc)
s, _ = call("DELETE", f"/api/users/{uc}")
check("注销丙 200", s == 200, s)
s, _ = call("GET", "/api/phrases", uid=uc)
check("丙 的账号不存在 -> 401", s == 401, s)
_, d = call("GET", "/api/phrases", uid=ua)
check("甲 的表达本不受影响", len(d.get("phrases") or []) == 2, len(d.get("phrases") or []))

print(f"结果：{ok} 通过 / {fail} 失败")
if fail:
    sys.exit(1)
