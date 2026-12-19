"""迭代专项：复盘显示模式 review_mode（full=完整评估报告 / quick=轻练习快速点评，v3.9）。

覆盖：
- 默认 full；PUT quick / full 合法；非法值 400、空串 400、非字符串 422
- 与 scoring_strict / auto_play / topic_marks 等设置共存，局部更新不丢
- 按用户隔离；备份包含 review_mode；恢复备份还原（含旧备份无字段兼容）
- 注销重建回默认 full；401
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


s, a = call("POST", "/api/users", {"name": "模式甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "模式乙"})
ub = b["user"]["id"]

s, p = call("GET", "/api/profile", uid=ua)
check("新用户 review_mode 默认 full", s == 200 and p["profile"].get("review_mode") == "full", p["profile"].get("review_mode"))

s, p = call("PUT", "/api/profile", {"review_mode": "quick"}, uid=ua)
check("保存 quick 成功", s == 200 and p["profile"].get("review_mode") == "quick", (s, p.get("profile", {}).get("review_mode")))
s, p = call("GET", "/api/profile", uid=ua)
check("重新读取仍为 quick", p["profile"].get("review_mode") == "quick", p["profile"].get("review_mode"))

for bad in ("fast", "full ", "QUICK", ""):
    s, _ = call("PUT", "/api/profile", {"review_mode": bad}, uid=ua)
    check(f"非法 review_mode={bad!r} 返回 400", s == 400, s)
s, _ = call("PUT", "/api/profile", {"review_mode": 123}, uid=ua)
check("review_mode 非字符串返回 422", s == 422, s)

s, p = call("GET", "/api/profile", uid=ua)
check("非法请求不改变已保存的 quick", p["profile"].get("review_mode") == "quick", p["profile"].get("review_mode"))

# 局部更新其它设置不丢 review_mode
call("PUT", "/api/profile", {"scoring_strict": "strict", "auto_play": True,
                             "topic_marks": {"weak": ["p1-01"], "new": [], "keep": []}}, uid=ua)
s, p = call("GET", "/api/profile", uid=ua)
check("局部更新其它设置保留 quick 与其它字段",
      p["profile"].get("review_mode") == "quick" and p["profile"].get("scoring_strict") == "strict"
      and p["profile"].get("auto_play") is True and p["profile"].get("topic_marks", {}).get("weak") == ["p1-01"],
      p["profile"])

# 用户隔离
s, pb = call("GET", "/api/profile", uid=ub)
check("乙用户不受甲用户 review_mode 影响", pb["profile"].get("review_mode") == "full", pb["profile"].get("review_mode"))
call("PUT", "/api/profile", {"review_mode": "quick"}, uid=ub)
s, pa = call("GET", "/api/profile", uid=ua)
check("乙设 quick 不影响甲（甲仍 quick，各自独立）", pa["profile"].get("review_mode") == "quick")
call("PUT", "/api/profile", {"review_mode": "full"}, uid=ub)
s, pa = call("GET", "/api/profile", uid=ua)
s, pb = call("GET", "/api/profile", uid=ub)
check("乙切回 full 后甲仍为 quick", pa["profile"].get("review_mode") == "quick" and pb["profile"].get("review_mode") == "full",
      (pa["profile"].get("review_mode"), pb["profile"].get("review_mode")))

# 备份 / 恢复
s, bk = call("GET", "/api/backup", uid=ua)
check("备份包含 review_mode=quick", s == 200 and bk.get("profile", {}).get("review_mode") == "quick", bk.get("profile", {}).get("review_mode"))
call("PUT", "/api/profile", {"review_mode": "full"}, uid=ua)
s, res = call("POST", "/api/restore", {"profile": bk.get("profile")}, uid=ua)
s, p = call("GET", "/api/profile", uid=ua)
check("恢复备份还原 quick", res.get("ok") is True and p["profile"].get("review_mode") == "quick", p["profile"].get("review_mode"))
# 旧备份没有 review_mode：恢复后保留当前值还是默认？至少不报错且合法
old_prof = {k: v for k, v in (bk.get("profile") or {}).items() if k != "review_mode"}
s, res2 = call("POST", "/api/restore", {"profile": old_prof}, uid=ua)
s, p = call("GET", "/api/profile", uid=ua)
check("旧备份缺 review_mode 时恢复成功且值为合法 full/quick", res2.get("ok") is True and p["profile"].get("review_mode") in ("full", "quick"),
      p["profile"].get("review_mode"))
# 备份里带非法 review_mode → restore 返回 400
bad_prof = dict(bk.get("profile") or {})
bad_prof["review_mode"] = "weird"
s, _ = call("POST", "/api/restore", {"profile": bad_prof}, uid=ua)
check("恢复备份里 review_mode 非法返回 400", s == 400, s)

# 注销重建回默认
s, c = call("POST", "/api/users", {"name": "模式丙"})
uc = c["user"]["id"]
call("PUT", "/api/profile", {"review_mode": "quick"}, uid=uc)
call("DELETE", "/api/users/%d" % uc, uid=uc)
s, c2 = call("POST", "/api/users", {"name": "模式丙"})
uc2 = c2["user"]["id"]
s, p = call("GET", "/api/profile", uid=uc2)
check("重建同名用户 review_mode 回默认 full", p["profile"].get("review_mode") == "full", p["profile"].get("review_mode"))

# 401
s, _ = call("PUT", "/api/profile", {"review_mode": "quick"})
check("不带用户头 401", s == 401, s)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
