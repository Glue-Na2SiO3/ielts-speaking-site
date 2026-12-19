"""迭代专项：清空我的练习记录 DELETE /api/practice-data（保留账号与设置，v3.13）。

覆盖：
- 未带用户头 / 无效用户 401
- 清空答案 / 复盘 / 收藏 / 表达本 / 模考记录（返回清除计数），重复调用计数为 0
- 保留账号、profile 设置（主题 / 严格度 / 复盘模式 / 话题标记 / 导航名）、AI 配置、自建题库
- 不影响另一个用户的数据
- 清空后 /api/state、/api/progress、/api/mocks、/api/phrases、/api/export/answers 均为空或零
- 清空前导出的备份在清空后仍可恢复
- 清空不影响注销流程与用户列表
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
            raw = r.read().decode("utf-8", "replace")
            try:
                return r.status, json.loads(raw or "{}")
            except ValueError:
                return r.status, raw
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


s, a = call("POST", "/api/users", {"name": "清理甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "清理乙"})
ub = b["user"]["id"]

# 甲：铺各种数据 + 设置 + 自建题库 + AI
call("PUT", "/api/profile", {"theme": "ocean", "scoring_strict": "strict", "review_mode": "quick",
                             "topic_marks": {"weak": ["p1-01"], "new": [], "keep": []}, "nav_names": {"notes": "我的笔记"}}, uid=ua)
call("PUT", "/api/answers/p1-01%230", {"content": "<p>My answer before clearing practice data.</p>"}, uid=ua)
call("PUT", "/api/favorites/p1-01%230", uid=ua)
call("PUT", "/api/favorites/p1-02%230", uid=ua)
call("POST", "/api/phrases", {"text": "A phrase to be cleared later.", "source": "测试"}, uid=ua)
call("POST", "/api/mocks", {"avg": 6.5, "done": 6, "total": 6, "part_avg": {"1": 6.5, "2": 6.5, "3": 6.5}, "items": []}, uid=ua)
s, rv = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": "I usually go to the library because it is quiet and I can read books."}, uid=ua)
call("POST", "/api/topics/import", {"topics": [{"part": 1, "name": "保留的自建话题", "en": "Keep Me",
                                                "questions": [{"zh": "测试", "en": "Test", "sample": "Sample."}]}]}, uid=ua)
s, ai_before = call("GET", "/api/ai", uid=ua)
call("PUT", "/api/ai", {"provider": "deepseek", "api_key": "sk-test-clear-1234", "base_url": "", "model": "deepseek-chat"}, uid=ua)
# 乙：也有数据，不应被甲清空影响
call("PUT", "/api/answers/p3-01%230", {"content": "<p>User B answer should stay after A clears.</p>"}, uid=ub)
call("PUT", "/api/favorites/p3-01%230", uid=ub)
s, bk = call("GET", "/api/backup", uid=ua)
check("清空前备份成功且含答案 / 复盘 / 收藏 / 表达本 / 模考",
      s == 200 and len(bk.get("answers") or {}) == 1 and len(bk.get("reports") or []) == 1
      and len(bk.get("favorites") or []) == 2 and len(bk.get("phrases") or []) == 1 and len(bk.get("mocks") or []) == 1,
      {k: (len(bk.get(k)) if isinstance(bk.get(k), (list, dict)) else bk.get(k)) for k in ("answers", "reports", "favorites", "phrases", "mocks")})

# 鉴权
s, _ = call("DELETE", "/api/practice-data")
check("不带用户头 401", s == 401, s)
s, _ = call("DELETE", "/api/practice-data", uid=999999)
check("无效用户 401", s == 401, s)

# 清空甲
s, res = call("DELETE", "/api/practice-data", uid=ua)
cl = res.get("cleared") if isinstance(res, dict) else {}
check("DELETE /api/practice-data 返回 200 ok", s == 200 and res.get("ok") is True, (s, res if not isinstance(res, dict) else list(res.keys())))
check("清除计数：1 答案 / 1 复盘 / 2 收藏 / 1 表达本 / 1 模考",
      cl.get("answers") == 1 and cl.get("reports") == 1 and cl.get("favorites") == 2
      and cl.get("phrases") == 1 and cl.get("mocks") == 1, cl)

# 清空后状态
s, st = call("GET", "/api/state", uid=ua)
check("清空后 state：答案空 / 收藏空 / 表达本空 / 复盘列表空",
      s == 200 and (st.get("answers") or {}) == {} and (st.get("favorites") or []) == []
      and (st.get("phrases") or []) == [] and (st.get("reports") or []) == [],
      {k: st.get(k) for k in ("answers", "favorites", "phrases", "reports")})
s, pr = call("GET", "/api/progress", uid=ua)
check("清空后学习报告：reviews=0 / dims=[] / weak=[] / trend=[]",
      s == 200 and pr.get("reviews") == 0 and pr.get("dims") == [] and pr.get("weak") == [] and pr.get("trend") == [],
      {k: pr.get(k) for k in ("reviews", "dims", "weak", "trend")})
s, mk = call("GET", "/api/mocks", uid=ua)
check("清空后模考记录为空", s == 200 and (mk.get("mocks") or []) == [], s)
s, ph = call("GET", "/api/phrases", uid=ua)
check("清空后表达本为空", s == 200 and (ph.get("phrases") or []) == [], s)
s, ea = call("GET", "/api/export/answers", uid=ua)
check("清空后导出答案提示还没有保存过", s == 200 and "还没有保存过答案" in str(ea), str(ea)[:60])

# 保留项
s, p = call("GET", "/api/profile", uid=ua)
prof = p.get("profile") or {}
check("保留账号与 profile 设置（主题 / 严格度 / 复盘模式 / 话题标记 / 导航名）",
      s == 200 and prof.get("theme") == "ocean" and prof.get("scoring_strict") == "strict"
      and prof.get("review_mode") == "quick" and prof.get("topic_marks", {}).get("weak") == ["p1-01"]
      and prof.get("nav_names", {}).get("notes") == "我的笔记", {k: prof.get(k) for k in ("theme", "scoring_strict", "review_mode", "topic_marks", "nav_names")})
s, mine = call("GET", "/api/topics/export?scope=mine", uid=ua)
check("保留自建题库（1 个自建话题）", s == 200 and mine.get("count") == 1 and mine["topics"][0]["name"] == "保留的自建话题", mine.get("count"))
s, ai_after = call("GET", "/api/ai", uid=ua)
cur_ai = (ai_after.get("current") or {}) if isinstance(ai_after, dict) else {}
check("保留 AI 配置（带 Key 的服务商仍在，Key 后四位不变）",
      s == 200 and cur_ai.get("has_key") is True and cur_ai.get("key_hint") == "****1234"
      and cur_ai.get("provider") == "deepseek", cur_ai)
check("用户仍在用户列表里", any(u.get("id") == ua for u in (call("GET", "/api/users", uid=ua)[1].get("users") or [])))

# 乙不受影响
s, sb = call("GET", "/api/state", uid=ub)
check("乙的答案与收藏不受影响",
      s == 200 and len(sb.get("answers") or {}) >= 1 and "p3-01#0" in (sb.get("favorites") or []),
      (list((sb.get("answers") or {}).keys()), sb.get("favorites")))
s, pb = call("GET", "/api/profile", uid=ub)
check("乙的设置不受影响（默认 full / warm）", pb["profile"].get("theme") == "warm" and pb["profile"].get("review_mode") == "full",
      (pb["profile"].get("theme"), pb["profile"].get("review_mode")))

# 再清一次：计数全 0
s, res2 = call("DELETE", "/api/practice-data", uid=ua)
cl2 = res2.get("cleared") if isinstance(res2, dict) else {}
check("重复清空返回 200 且计数全 0",
      s == 200 and all((cl2.get(k) or 0) == 0 for k in ("answers", "reports", "favorites", "phrases", "mocks")), cl2)

# 清空前备份仍可恢复
s, rr = call("POST", "/api/restore", {"answers": bk.get("answers") or {}, "profile": None, "reports": bk.get("reports") or [],
                                      "favorites": bk.get("favorites") or [], "phrases": bk.get("phrases") or [], "mocks": bk.get("mocks") or []}, uid=ua)
check("清空后用清空前备份恢复成功", s == 200 and rr.get("restored") == 1 and rr.get("reports") == 1 and rr.get("favorites") == 2
      and rr.get("phrases") == 1 and rr.get("mocks") == 1, rr)
s, st2 = call("GET", "/api/state", uid=ua)
check("恢复后答案与收藏回来", "p1-01#0" in (st2.get("answers") or {}) and len(st2.get("favorites") or []) == 2, list((st2.get("answers") or {}).keys()))

# 恢复空状态（仅测试用户，临时库无妨）：再次清空后注销仍正常
s, res3 = call("DELETE", "/api/practice-data", uid=ua)
check("再次清空成功", s == 200 and res3.get("cleared", {}).get("answers") == 1, res3.get("cleared"))
s, _ = call("DELETE", "/api/users/%d" % ua, uid=ua)
check("清空后注销账号仍正常", s == 200, s)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
