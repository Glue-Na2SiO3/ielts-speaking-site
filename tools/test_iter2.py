"""迭代专项：改名 / 备份带历史 / 恢复 / 删自建主题连带清报告 / 导出抬头。

用法：python tools/test_iter2.py [http://127.0.0.1:8000]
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


def raw(path, uid):
    req = urllib.request.Request(BASE + path)
    req.add_header("X-User-Id", str(uid))
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


_, d = call("POST", "/api/users", {"name": "迭代甲A"})
ua = d["user"]["id"]

print("== 改自己的称呼 ==")
s, d = call("PATCH", "/api/users/%d" % ua, {"name": "迭代甲B"}, ua)
check("改名成功", s == 200 and d.get("user", {}).get("name") == "迭代甲B", d)
s, d = call("PATCH", "/api/users/%d" % ua, {"name": "我"}, ua)
check("撞名被拦", s == 400, (s, d.get("detail")))
s, d = call("PATCH", "/api/users/%d" % ua, {"name": "  "}, ua)
check("空名被拦", s in (400, 422), s)
s, d = call("PATCH", "/api/users/1", {"name": "改别人"}, ua)
check("不能改别人", s == 403, s)

print("== 备份要带历史，恢复要能还原 ==")
call("PUT", "/api/answers/p1-01%231", {"content": "<p>I am a student at Xidian University.</p>"}, ua)
call("POST", "/api/review", {"question_id": "p1-01#1", "transcript": "I am a student at Xidian University."}, ua)
call("PUT", "/api/profile", {"exam_date": "2027-03-01", "target_band": 7, "daily_goal": 5}, ua)
s, bk = call("GET", "/api/backup", uid=ua)
check("备份含 reports", len(bk.get("reports", [])) >= 1, len(bk.get("reports", [])))
check("备份含 user 信息", (bk.get("user") or {}).get("id") == ua, bk.get("user"))

_, d = call("POST", "/api/users", {"name": "迭代乙A"})
ub = d["user"]["id"]
s, r = call("POST", "/api/restore", {"answers": bk["answers"], "profile": bk.get("profile"), "reports": bk.get("reports", [])}, ub)
check("恢复答案", r.get("restored") == 1, r)
check("恢复历史分", r.get("reports", 0) >= 1, r)
s, st = call("GET", "/api/state", uid=ub)
check("乙 有 1 份历史", len(st.get("reports", [])) == 1, len(st.get("reports", [])))
check("乙 的设置也回来了", (st.get("user", {}).get("profile") or {}).get("target_band") == 7, st.get("user", {}).get("profile"))

print("== 导出带抬头 ==")
txt = raw("/api/export/answers", ub)
check("抬头有名字", "我的口语答案 · 迭代乙" in txt, txt.splitlines()[:1])
check("抬头有题数", "共 1 题" in txt, txt.splitlines()[:3])
tt = raw("/api/export/topic/p1-01", ub)
check("主题导出含我的答案", "我的答案" in tt, "")

print("== 删自建主题，连它的报告一起清 ==")
topics = [{"part": 1, "name": "临时主题X", "questions": [{"zh": "测试题？", "en": "Test?", "sample": "Ok."}]}]
s, r = call("POST", "/api/topics/import", {"topics": topics}, ua)
tid = r["imported"][0]["id"]
qid = tid + "#0"
call("PUT", "/api/answers/" + qid.replace("#", "%23"), {"content": "<p>temp answer</p>"}, ua)
call("POST", "/api/review", {"question_id": qid, "transcript": "temp answer"}, ua)
_, st = call("GET", "/api/state", uid=ua)
before = len([x for x in st.get("reports", []) if x.get("question_id") == qid])
s, _ = call("DELETE", "/api/topics/" + tid, uid=ua)
_, st = call("GET", "/api/state", uid=ua)
after = len([x for x in st.get("reports", []) if x.get("question_id") == qid])
check("删前有报告", before == 1, before)
check("删后报告清零", after == 0, after)
check("删后答案清零", not any(k.startswith(tid) for k in st.get("answers", {})), "")

print("== 清理 ==")
check("删甲", call("DELETE", "/api/users/%d" % ua)[0] == 200)
check("删乙", call("DELETE", "/api/users/%d" % ub)[0] == 200)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)

