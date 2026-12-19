"""迭代专项：话题标记 topic_marks（薄弱 / 当季新题 / 保留题，v3.8）。

覆盖：
- 默认 {weak:[], new:[], keep:[]}；旧 profile 自动补默认
- PUT 校验与清洗：去空白、去重、单条截断 80、跳过非字符串 / 嵌套对象、每类最多 800 条、忽略未知键
- 类型错误：topic_marks 非对象 422、字段值非列表时清空、空对象清空
- 按用户隔离；局部更新整体替换语义；其它设置（scoring_strict / auto_play）不受影响
- 备份 / 恢复保留 topic_marks；注销重建回默认
- 401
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


s, a = call("POST", "/api/users", {"name": "标记甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "标记乙"})
ub = b["user"]["id"]

s, p = call("GET", "/api/profile", uid=ua)
check("新用户 topic_marks 默认三类空数组",
      s == 200 and p["profile"].get("topic_marks") == {"weak": [], "new": [], "keep": []}, p["profile"].get("topic_marks"))

# 合法保存 + 清洗
s, p = call("PUT", "/api/profile", {"topic_marks": {
    "weak": ["p1-01", " p1-02 ", "p1-01", "", "   ", 123, None, {"x": 1}, ["nested"], "x" * 120],
    "new": ["p2-01", "p3-02", "p2-01"],
    "keep": ["p1-03"],
    "unknown": ["ignored", "p1-99"],
}}, uid=ua)
tm = p.get("profile", {}).get("topic_marks", {})
check("保存合法 topic_marks 返回 200", s == 200, s)
check("weak 去重 / 去空白 / 跳过非字符串 / 截断 80",
      tm.get("weak") == ["p1-01", "p1-02", "x" * 80], tm.get("weak"))
check("new 去重保序", tm.get("new") == ["p2-01", "p3-02"], tm.get("new"))
check("keep 保留", tm.get("keep") == ["p1-03"], tm.get("keep"))
check("未知键被忽略", "unknown" not in tm and set(tm) == {"weak", "new", "keep"}, list(tm))

s, p2 = call("GET", "/api/profile", uid=ua)
check("重新读取 topic_marks 持续保存", s == 200 and p2["profile"]["topic_marks"] == tm, p2["profile"].get("topic_marks"))
s, pb = call("GET", "/api/profile", uid=ub)
check("乙用户不受甲用户标记影响", pb["profile"]["topic_marks"] == {"weak": [], "new": [], "keep": []},
      pb["profile"].get("topic_marks"))

# 与其它设置共存
call("PUT", "/api/profile", {"scoring_strict": "strict", "auto_play": True}, uid=ua)
s, p3 = call("GET", "/api/profile", uid=ua)
check("局部改其它设置不丢 topic_marks", p3["profile"]["topic_marks"] == tm
      and p3["profile"]["scoring_strict"] == "strict" and p3["profile"]["auto_play"] is True, p3["profile"])
call("PUT", "/api/profile", {"topic_marks": {"weak": ["p3-01"], "new": [], "keep": []}}, uid=ua)
s, p4 = call("GET", "/api/profile", uid=ua)
check("再次提交 topic_marks 整体替换且不影响其它设置",
      p4["profile"]["topic_marks"] == {"weak": ["p3-01"], "new": [], "keep": []}
      and p4["profile"]["scoring_strict"] == "strict", p4["profile"])

# 非法输入
s, _ = call("PUT", "/api/profile", {"topic_marks": ["p1-01"]}, uid=ua)
check("topic_marks 传数组返回 422", s == 422, s)
s, _ = call("PUT", "/api/profile", {"topic_marks": "p1-01"}, uid=ua)
check("topic_marks 传字符串返回 422", s == 422, s)
s, p5 = call("PUT", "/api/profile", {"topic_marks": {"weak": "not-a-list", "new": None, "keep": {"a": 1}}}, uid=ua)
check("字段值不是列表时清空为 []", s == 200 and p5["profile"]["topic_marks"] == {"weak": [], "new": [], "keep": []},
      p5.get("profile", {}).get("topic_marks"))
s, p6 = call("PUT", "/api/profile", {"topic_marks": {}}, uid=ua)
check("空对象清空三类标记", s == 200 and p6["profile"]["topic_marks"] == {"weak": [], "new": [], "keep": []},
      p6.get("profile", {}).get("topic_marks"))

# 上限 800
many = [f"t-{i}" for i in range(900)] + ["t-1", "t-2"]
s, p7 = call("PUT", "/api/profile", {"topic_marks": {"weak": many, "new": [], "keep": []}}, uid=ua)
check("单类最多保留 800 条（先到先得、去重）",
      s == 200 and len(p7["profile"]["topic_marks"]["weak"]) == 800
      and p7["profile"]["topic_marks"]["weak"][0] == "t-0" and p7["profile"]["topic_marks"]["weak"][-1] == "t-799",
      len(p7.get("profile", {}).get("topic_marks", {}).get("weak", [])))

# 备份 / 恢复
call("PUT", "/api/profile", {"topic_marks": {"weak": ["p1-01", "p2-02"], "new": ["p3-03"], "keep": ["p1-04"]}}, uid=ua)
s, bk = call("GET", "/api/backup", uid=ua)
check("备份包含 topic_marks", s == 200 and bk.get("profile", {}).get("topic_marks", {}).get("weak") == ["p1-01", "p2-02"], bk.get("profile", {}).get("topic_marks"))
call("PUT", "/api/profile", {"topic_marks": {"weak": [], "new": [], "keep": []}}, uid=ua)
s, res = call("POST", "/api/restore", {"profile": bk.get("profile")}, uid=ua)
s, p8 = call("GET", "/api/profile", uid=ua)
check("恢复备份还原 topic_marks",
      res.get("ok") is True and p8["profile"]["topic_marks"] == {"weak": ["p1-01", "p2-02"], "new": ["p3-03"], "keep": ["p1-04"]},
      p8["profile"].get("topic_marks"))
# 恢复中的坏标记同样清洗
bad_prof = dict(bk.get("profile") or {})
bad_prof["topic_marks"] = {"weak": ["  p1-01  ", "p1-01", 5], "new": "bad", "keep": ["k" * 100]}
s, res2 = call("POST", "/api/restore", {"profile": bad_prof}, uid=ua)
s, p9 = call("GET", "/api/profile", uid=ua)
tm9 = p9["profile"]["topic_marks"]
check("恢复带坏标记的备份时清洗", res2.get("ok") is True and tm9 == {"weak": ["p1-01"], "new": [], "keep": ["k" * 80]}, tm9)

# 注销重建回默认
s, c = call("POST", "/api/users", {"name": "标记丙"})
uc = c["user"]["id"]
call("PUT", "/api/profile", {"topic_marks": {"weak": ["p1-01"], "new": ["p2-01"], "keep": ["p3-01"]}}, uid=uc)
call("DELETE", "/api/users/%d" % uc, uid=uc)
s, c2 = call("POST", "/api/users", {"name": "标记丙"})
uc2 = c2["user"]["id"]
s, p10 = call("GET", "/api/profile", uid=uc2)
check("重建同名用户 topic_marks 回默认",
      p10["profile"]["topic_marks"] == {"weak": [], "new": [], "keep": []}, p10["profile"].get("topic_marks"))

# 401
s, _ = call("PUT", "/api/profile", {"topic_marks": {"weak": ["p1-01"]}})
check("不带用户头 401", s == 401, s)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
