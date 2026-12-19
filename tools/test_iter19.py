"""迭代专项：历史复盘补存考官追问 PUT /api/reports/{id}/followups（v3.14）。

覆盖：
- 复盘后 PUT 追问 200，清洗（跳过非 dict / 空英文、截断 en/zh 300、tip 160、engine 归类、keyword 40、最多 10 条）
- GET /api/reports/{id} 的 report.followups 持久化正确，原 total/dims/issues 不被破坏
- 空列表可清空追问；重复 PUT 覆盖
- 别人的复盘 404；不存在的复盘 404；未授权 401；followups 非数组 422
- 历史复盘仍向后兼容：没有 followups 的旧记录 GET 正常
- 备份包含带 followups 的复盘 payload
- 按用户隔离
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


s, a = call("POST", "/api/users", {"name": "历史甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "历史乙"})
ub = b["user"]["id"]

s, rv = call("POST", "/api/review", {"question_id": "p1-01#0",
                                     "transcript": "I very like my hometown because it is quiet and I usually read books there."}, uid=ua)
rid = rv.get("id")
check("先产生一条本地规则复盘（带 issues）", s == 200 and rid and isinstance(rv.get("issues"), list) and rv.get("total"), (s, rid))
total0 = rv.get("total")
issues0 = len(rv.get("issues") or [])

payload = [
    {"question_en": "  You mentioned   your hometown.   Could you tell me more about it?  ", "question_zh": " 你提到了家乡，能多说一点吗？",
     "tip": " 补一个具体细节 ", "engine": "rule", "keyword": "hometown"},
    {"question_en": "q" * 400, "question_zh": "中" * 400, "tip": "t" * 400, "engine": "weird", "keyword": "k" * 80},
    {"question_en": "", "question_zh": "空英文"}, {"question_en": 123, "question_zh": None},
    {"question_en": "No keyword entry?", "question_zh": "没有关键词"},
]
s, res = call("PUT", f"/api/reports/{rid}/followups", {"followups": payload}, uid=ua)
check("PUT 追问返回 200 且只保留 4 条合法项", s == 200 and res.get("ok") is True and res.get("count") == 4, (s, res.get("count")))
fu = res.get("followups") or []
check("第一条空白规整 + 字段保留", fu and fu[0]["question_en"] == "You mentioned your hometown. Could you tell me more about it?"
      and fu[0]["question_zh"] == "你提到了家乡，能多说一点吗？" and fu[0]["tip"] == "补一个具体细节"
      and fu[0]["engine"] == "rule" and fu[0]["keyword"] == "hometown", fu[:1])
check("超长字段被截断（en/zh ≤300、tip ≤160、keyword ≤40）",
      len(fu) > 1 and len(fu[1]["question_en"]) == 300 and len(fu[1]["question_zh"]) == 300
      and len(fu[1]["tip"]) == 160 and len(fu[1]["keyword"]) == 40, [(len(x["question_en"]), len(x["tip"])) for x in fu[1:2]])
check("未知 engine 归一为 rule", fu[1]["engine"] == "rule", fu[1]["engine"])
check("空英文条目被跳过、数字英文转成字符串", all(isinstance(x["question_en"], str) and x["question_en"] for x in fu)
      and len(fu) == 4 and not any("空英文" in (x.get("question_zh") or "") for x in fu), fu)
check("无 keyword 的条目 keyword 为空字符串", fu[3].get("keyword") == "", fu[3])
s_bad, _ = call("PUT", f"/api/reports/{rid}/followups", {"followups": ["junk"]}, uid=ua)
check("followups 数组里混入非对象返回 422", s_bad == 422, s_bad)

s, det = call("GET", f"/api/reports/{rid}", uid=ua)
rep = det.get("report") or {}
check("历史详情持久化 followups（4 条）", s == 200 and len(rep.get("followups") or []) == 4
      and rep["followups"][0]["question_en"].startswith("You mentioned"), rep.get("followups"))
check("原 total / dims / issues 未被破坏",
      rep.get("total") == total0 and len(rep.get("dims") or []) == 4 and len(rep.get("issues") or []) == issues0,
      (rep.get("total"), len(rep.get("dims") or []), len(rep.get("issues") or [])))

# 覆盖 + 最多 10 条
many = [{"question_en": f"Follow-up question number {i}?", "question_zh": f"追问 {i}", "tip": "t", "engine": "llm", "keyword": "k"} for i in range(15)]
s, res2 = call("PUT", f"/api/reports/{rid}/followups", {"followups": many}, uid=ua)
s, det2 = call("GET", f"/api/reports/{rid}", uid=ua)
check("超过 10 条只保留前 10 条且覆盖旧值", s == 200 and res2.get("count") == 10
      and len(det2["report"].get("followups") or []) == 10
      and det2["report"]["followups"][0]["engine"] == "llm", (res2.get("count"), len(det2["report"].get("followups") or [])))

# 清空
s, res3 = call("PUT", f"/api/reports/{rid}/followups", {"followups": []}, uid=ua)
s, det3 = call("GET", f"/api/reports/{rid}", uid=ua)
check("空列表清空 followups", s == 200 and res3.get("count") == 0 and det3["report"].get("followups") == [],
      det3["report"].get("followups"))

# 再存回 2 条供备份测试
call("PUT", f"/api/reports/{rid}/followups", {"followups": many[:2]}, uid=ua)
s, bk = call("GET", "/api/backup", uid=ua)
bk_reps = bk.get("reports") or []
bk_rep0 = next((x for x in bk_reps if x.get("id") == rid), None)
check("备份包含带 followups 的复盘 payload", s == 200 and bk_rep0 is not None
      and len((bk_rep0.get("payload") or {}).get("followups") or []) == 2,
      None if bk_rep0 is None else list((bk_rep0.get("payload") or {}).keys()))

# 权限 / 校验
s, _ = call("PUT", f"/api/reports/{rid}/followups", {"followups": many[:1]}, uid=ub)
check("乙修改甲的复盘追问返回 404", s == 404, s)
s, _ = call("PUT", "/api/reports/999999/followups", {"followups": []}, uid=ua)
check("不存在的复盘返回 404", s == 404, s)
s, _ = call("PUT", f"/api/reports/{rid}/followups", {"followups": []})
check("不带用户头返回 401", s == 401, s)
s, _ = call("PUT", f"/api/reports/{rid}/followups", {"followups": "not-a-list"}, uid=ua)
check("followups 不是数组返回 422", s == 422, s)
s, resx = call("PUT", f"/api/reports/{rid}/followups", {"followups": [{"question_en": "x", "bad": {"nested": [1, 2]}, "tip": ["a"]}]}, uid=ua)
check("列表里带嵌套怪字段也不崩且只保留约定字段", s == 200 and resx.get("count") == 1
      and set(resx["followups"][0]) == {"question_en", "question_zh", "tip", "engine", "keyword"}, resx.get("followups"))
call("PUT", f"/api/reports/{rid}/followups", {"followups": many[:2]}, uid=ua)  # 还原为 2 条，供下面的隔离断言

# 乙自己的复盘可独立保存
s, rb = call("POST", "/api/review", {"question_id": "p2-01#0", "transcript": "I would like to talk about a memorable trip to the mountains with my friends."}, uid=ub)
rid_b = rb.get("id")
s, resb = call("PUT", f"/api/reports/{rid_b}/followups", {"followups": [{"question_en": "Why was that trip memorable?", "question_zh": "为什么那次旅行难忘？"}]}, uid=ub)
s, detb = call("GET", f"/api/reports/{rid_b}", uid=ub)
check("乙可保存自己复盘的追问且与甲隔离", s == 200 and len(detb["report"].get("followups") or []) == 1
      and detb["report"]["followups"][0]["question_en"] == "Why was that trip memorable?", detb.get("report", {}).get("followups"))
s, deta = call("GET", f"/api/reports/{rid}", uid=ua)
check("甲复盘的追问仍为 2 条（不受乙影响）", len(deta["report"].get("followups") or []) == 2, deta.get("report", {}).get("followups"))

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
