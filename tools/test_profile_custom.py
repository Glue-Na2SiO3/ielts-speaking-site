"""迭代专项：导航自定义名字 / 页面主题（profile 扩展）+ 备份恢复兼容。"""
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


_, a = call("POST", "/api/users", {"name": "改名甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "改名乙"})
ub = b["user"]["id"]

print("== 默认值 ==")
s, p = call("GET", "/api/profile", uid=ua)
prof = p.get("profile") or {}
check("默认主题 warm", s == 200 and prof.get("theme") == "warm", prof)
check("默认没有自定义导航名", prof.get("nav_names") == {}, prof.get("nav_names"))
check("每日任务默认 5 题", prof.get("daily_goal") == 5, prof.get("daily_goal"))
check("默认朗读音色 en-US / 0.92", prof.get("voice") == {"lang": "en-US", "rate": 0.92, "name": ""}, prof.get("voice"))

print("== 保存导航名字（清洗 + 截断 + 忽略非法 key） ==")
s, r = call("PUT", "/api/profile", {
    "nav_names": {
        "notes": "  我的答题笔记  ",
        "part1": "每天三句",
        "part2": "故事时间",
        "part3": "观点碰撞",
        "exp": "句型口袋",
        "hacker": "不要保存",
    }
}, uid=ua)
saved = r.get("profile", {}).get("nav_names") or {}
check("PUT nav_names 200", s == 200, s)
check("5 个入口都保存", len(saved) == 5, saved)
check("去掉首尾空格", saved.get("notes") == "我的答题笔记", saved.get("notes"))
check("忽略未知 key", "hacker" not in saved, saved)
s, r = call("PUT", "/api/profile", {"nav_names": {"notes": "一二三四五六七八九十十一十二十三"}}, uid=ua)
check("超过 12 字截断", (r.get("profile", {}).get("nav_names") or {}).get("notes") == "一二三四五六七八九十十一", r.get("profile", {}).get("nav_names"))
s, r = call("PUT", "/api/profile", {"nav_names": {"notes": "   ", "part1": ""}}, uid=ua)
check("空白名字被清掉", r.get("profile", {}).get("nav_names") == {}, r.get("profile", {}).get("nav_names"))

print("== 主题 ==")
s, r = call("PUT", "/api/profile", {"theme": "forest"}, uid=ua)
check("PUT theme=forest", s == 200 and r.get("profile", {}).get("theme") == "forest", r.get("profile", {}).get("theme"))
s, r = call("PUT", "/api/profile", {"theme": "rainbow"}, uid=ua)
check("非法主题 -> 400", s == 400, (s, r))
s, r = call("PUT", "/api/profile", {"theme": "ocean", "nav_names": {"notes": "答题笔记"}}, uid=ua)
check("同时改主题和导航名", s == 200 and r["profile"]["theme"] == "ocean" and r["profile"]["nav_names"].get("notes") == "答题笔记", r.get("profile"))
s, p = call("GET", "/api/profile", uid=ua)
check("重新 GET 仍持久化", p.get("profile", {}).get("theme") == "ocean" and p.get("profile", {}).get("nav_names", {}).get("notes") == "答题笔记", p.get("profile"))

print("== 用户隔离 ==")
s, p = call("GET", "/api/profile", uid=ub)
check("乙 不受甲影响", p.get("profile", {}).get("theme") == "warm" and p.get("profile", {}).get("nav_names") == {}, p.get("profile"))

print("== 每日任务可选 ==")
s, r = call("PUT", "/api/profile", {"daily_goal": 8}, uid=ua)
check("每日任务改成 8 题", s == 200 and r.get("profile", {}).get("daily_goal") == 8, r.get("profile", {}).get("daily_goal"))
s, r = call("PUT", "/api/profile", {"daily_goal": 3}, uid=ua)
check("每日任务可改回 3 题", s == 200 and r.get("profile", {}).get("daily_goal") == 3, r.get("profile", {}).get("daily_goal"))
s, r = call("PUT", "/api/profile", {"daily_goal": 99}, uid=ua)
check("每日任务超出范围 -> 422", s == 422, (s, r))
s, r = call("PUT", "/api/profile", {"daily_goal": 5}, uid=ua)

print("== 朗读音色（浏览器语音，不花 token） ==")
s, r = call("PUT", "/api/profile", {"voice": {"lang": "en-GB", "rate": 1.05, "name": "  Daniel  "}}, uid=ua)
v = r.get("profile", {}).get("voice") or {}
check("保存英式音色", s == 200 and v.get("lang") == "en-GB" and v.get("rate") == 1.05 and v.get("name") == "Daniel", v)
s, r = call("PUT", "/api/profile", {"voice": {"lang": "en-AU", "rate": 9, "name": ""}}, uid=ua)
check("语速超范围被夹到 1.3", s == 200 and r.get("profile", {}).get("voice", {}).get("rate") == 1.3, r.get("profile", {}).get("voice"))
s, r = call("PUT", "/api/profile", {"voice": {"lang": "en-US", "rate": 0.1}}, uid=ua)
check("语速过低被夹到 0.6", s == 200 and r.get("profile", {}).get("voice", {}).get("rate") == 0.6, r.get("profile", {}).get("voice"))
s, r = call("PUT", "/api/profile", {"voice": {"lang": "fr-FR", "rate": 1}}, uid=ua)
check("不支持的音色 -> 400", s == 400, (s, r))
s, r = call("PUT", "/api/profile", {"voice": {"lang": "auto", "rate": "fast"}}, uid=ua)
check("语速不是数字 -> 400", s == 400, (s, r))
s, r = call("PUT", "/api/profile", {"voice": {"lang": "en-US", "rate": 0.92, "name": "Samantha"}}, uid=ua)
check("切回美式音色", s == 200 and (r.get("profile", {}).get("voice") or {}).get("name") == "Samantha", r.get("profile", {}).get("voice"))

print("== 备份 / 恢复 ==")
s, bk = call("GET", "/api/backup", uid=ua)
check("备份带 theme 和 nav_names", s == 200 and bk.get("profile", {}).get("theme") == "ocean" and bk.get("profile", {}).get("nav_names", {}).get("notes") == "答题笔记", bk.get("profile"))
check("备份带朗读音色", (bk.get("profile", {}).get("voice") or {}).get("lang") == "en-US" and bk.get("profile", {}).get("voice", {}).get("name") == "Samantha", bk.get("profile", {}).get("voice"))
s, r = call("POST", "/api/restore", {"answers": {}, "profile": bk.get("profile")}, uid=ub)
check("恢复到乙 成功", s == 200, (s, r))
s, p = call("GET", "/api/profile", uid=ub)
check("乙 恢复后主题和导航名都在", p.get("profile", {}).get("theme") == "ocean" and p.get("profile", {}).get("nav_names", {}).get("notes") == "答题笔记", p.get("profile"))
check("乙 恢复后朗读音色也在", (p.get("profile", {}).get("voice") or {}).get("name") == "Samantha", p.get("profile", {}).get("voice"))
s, r = call("POST", "/api/restore", {"answers": {}, "profile": {"exam_date": "2027-02-01", "target_band": 7, "daily_goal": 5}}, uid=ub)
s, p = call("GET", "/api/profile", uid=ub)
check("旧备份（没有 theme/nav_names）也能恢复", s == 200 and p.get("profile", {}).get("exam_date") == "2027-02-01", p.get("profile"))
s, r = call("POST", "/api/restore", {"answers": {}, "profile": {"theme": "bad-theme"}}, uid=ub)
check("恢复里主题非法 -> 400", s == 400, (s, r))

print(f"结果：{ok} 通过 / {fail} 失败")
if fail:
    sys.exit(1)
