"""全接口回归：每个 /api 接口都真打一遍，打印状态码与关键字段。

用法：python tools/test_api_all.py [base]
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
OK, BAD = [], []

# 多用户后所有数据接口都要带用户头；测试挂在第一个用户身上
try:
    with urllib.request.urlopen(BASE + "/api/users", timeout=10) as _r:
        UID = json.loads(_r.read())["users"][0]["id"]
except Exception:  # noqa: BLE001
    UID = 1


def call(method: str, path: str, payload=None, timeout=120, raw=False):
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode()
    headers = {"X-User-Id": str(UID)}
    if data:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode("utf-8", "replace")
            return r.status, (body if raw else json.loads(body))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(body)
        except Exception:  # noqa: BLE001
            return e.code, body
    except Exception as e:  # noqa: BLE001
        return 0, str(e)


def check(name: str, cond: bool, detail=""):
    (OK if cond else BAD).append(name)
    print(("  ✓ " if cond else "  ✗ ") + name + (f"  {detail}" if detail else ""))


print(f"== {BASE} ==")

# 1. 基础
code, h = call("GET", "/api/health")
check("GET /api/health", code == 200 and h.get("ok"), f"题量 {h.get('db', {}).get('part1', {}).get('questions')}")

code, s = call("GET", "/api/state")
check("GET /api/state", code == 200 and "answers" in s, f"reports={len(s.get('reports', []))}")

code, st = call("GET", "/api/stats")
check("GET /api/stats", code == 200 and "part1" in st)

# 2. 用户设置
code, p = call("GET", "/api/profile")
check("GET /api/profile", code == 200 and "profile" in p, str(p.get("profile")))
code, p2 = call("PUT", "/api/profile", {"nickname": "测试", "exam_date": "2027-01-09", "target_band": 6.5, "daily_goal": 3})
check("PUT /api/profile", code == 200 and p2["profile"]["exam_date"] == "2027-01-09", str(p2.get("profile")))
code, bad = call("PUT", "/api/profile", {"exam_date": "2027/01/09"})
check("PUT /api/profile 非法日期→400", code == 400, str(bad))

# 3. 题库读
code, t = call("GET", "/api/topics?part=1")
check("GET /api/topics?part=1", code == 200 and t["topics"], f"{len(t['topics'])} 主题")
code, q = call("GET", "/api/topics/p1-01/questions")
check("GET /api/topics/{id}/questions", code == 200 and q["questions"], f"{len(q['questions'])} 题")
code, one = call("GET", "/api/questions/p1-01%230")
check("GET /api/questions/{id}", code == 200 and one["question"]["q_zh"])

# 4. 模板 / 导入 / 导出 / 删除
code, tpl = call("GET", "/api/topics/template")
check("GET /api/topics/template", code == 200 and tpl["topics"], f"{len(tpl['topics'])} 个示例")

custom = {
    "topics": [
        {"part": 1, "name": "测试主题A", "en": "Test A", "questions": [
            {"zh": "这是第一道测试题？", "en": "Is this the first test question?", "sample": "Yes it is."},
            {"zh": "这是第二道测试题？", "en": "Is this the second?"},
        ]},
        {"part": 2, "name": "测试卡片B", "cue": "描述一张测试卡片", "bullets": ["what", "when"], "sample": "I'd like to talk about a test card."},
        {"part": 3, "name": "测试主题C", "questions": [{"zh": "第三个 Part 3 问题？"}]},
    ]
}
code, imp = call("POST", "/api/topics/import", custom)
check("POST /api/topics/import", code == 200 and imp.get("count") == 3, str(imp.get("imported")))
new_ids = [x["id"] for x in imp.get("imported", [])]

code, imp2 = call("POST", "/api/topics/import", {"topics": []})
check("POST /api/topics/import 空→400", code == 400)
code, imp3 = call("POST", "/api/topics/import", {"topics": [{"part": 9, "name": "x"}]})
check("POST /api/topics/import part非法→400", code == 400)

code, ex = call("GET", "/api/topics/export?scope=mine")
check("GET /api/topics/export?scope=mine", code == 200 and len(ex["topics"]) >= 3, f"{len(ex['topics'])} 主题")
code, exa = call("GET", "/api/topics/export?scope=all")
check("GET /api/topics/export?scope=all", code == 200 and len(exa["topics"]) > 40, f"{len(exa['topics'])} 主题")

if new_ids:
    qid = new_ids[0] + "#0"
    code, qq = call("GET", f"/api/questions/{urllib.parse.quote(qid)}")
    check("导入题的 GET /api/questions", code == 200 and qq["question"]["q_zh"].startswith("这是第一道"), qid)

    code, rv = call("POST", "/api/review", {"question_id": qid, "transcript": "Yes, this is the first test question and I think it is quite easy to answer."})
    check("导入题的 POST /api/review", code == 200 and rv.get("total") is not None,
          f"engine={rv.get('engine')} total={rv.get('total')}")

# 5. 答案读写
code, a = call("PUT", "/api/answers/p1-02%230", {"content": "My hometown is a small city in Shaanxi."})
check("PUT /api/answers/{id}", code == 200 and a["words"] > 0)
code, aa = call("GET", "/api/questions/p1-02%230")
check("答案回读", code == 200 and "hometown" in (aa.get("answer") or {}).get("content", ""))
code, d = call("DELETE", "/api/answers/p1-02%230")
check("DELETE /api/answers/{id}", code == 200)

# 6. 复盘 / 录音
code, rv = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": "I am a student at a university in Xian and I study computer science."})
check("POST /api/review", code == 200 and rv.get("dims"), f"engine={rv.get('engine')} total={rv.get('total')}")

# 7. 导出
code, txt = call("GET", "/api/export/topic/p1-01", raw=True)
check("GET /api/export/topic/{id}", code == 200 and "Work & Study" in txt)
code, txt2 = call("GET", "/api/export/answers", raw=True)
check("GET /api/export/answers", code == 200 and isinstance(txt2, str))

# 8. AI 配置
code, ai = call("GET", "/api/ai")
check("GET /api/ai", code == 200 and ai.get("providers"), f"当前 {ai['current']['provider']} ready={ai['current']['ready']}")
code, t = call("POST", "/api/ai/test", {})
check("POST /api/ai/test", code == 200 and (t.get("ok") or t.get("error")), f"{t.get('ms')}ms {t.get('model')}")

# 9. 备份 / 恢复
code, bk = call("GET", "/api/backup")
check("GET /api/backup", code == 200 and "answers" in bk and "profile" in bk)
code, rs = call("POST", "/api/restore", {"answers": bk.get("answers", {}), "profile": bk.get("profile")})
check("POST /api/restore", code == 200 and rs.get("restored") is not None, f"恢复 {rs.get('restored')} 条")

# 10. 删除自定义主题
for tid in new_ids:
    code, dl = call("DELETE", f"/api/topics/{tid}")
    check(f"DELETE /api/topics/{tid}", code == 200)
code, dl2 = call("DELETE", "/api/topics/p1-01")
check("DELETE 内置主题→400", code == 400)

print(f"\n通过 {len(OK)} 项，失败 {len(BAD)} 项")
if BAD:
    print("失败：" + "、".join(BAD))
    sys.exit(1)
