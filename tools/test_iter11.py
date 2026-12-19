"""迭代专项：打分严格度（scoring_strict）与自动朗读（auto_play）偏好。

覆盖：
- 默认值、非法值校验 400、按用户隔离
- 本地规则引擎宽松 +0.4 / 标准 0 / 严格 -0.4 的逐维偏移、总分重算、0–9 夹紧
- /api/review 读取用户严格度并写入 report.strictness
- 备份 / 恢复保留这两个字段
- 直接调用 scoring.review 的 LLM 回退分支也带严格度
"""
import json
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0

TEXT = (
    "I usually get up at seven and make a simple breakfast because I like cooking. "
    "After that I go to the library which is quiet and I can focus on my reading. "
    "In the evening I take a short walk with my roommate and we talk about the day."
)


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


# ---------------- 1. 纯函数：严格度偏移 ----------------
try:
    from server import scoring
except Exception as e:  # noqa: BLE001
    scoring = None
    print("  (无法导入 server.scoring，跳过纯函数部分)", e)

if scoring is not None:
    lenient = scoring.heuristic(TEXT, "", strict="lenient")
    standard = scoring.heuristic(TEXT, "", strict="standard")
    strict = scoring.heuristic(TEXT, "", strict="strict")
    check("默认/标准 strictness=standard", standard.get("strictness") == "standard", standard.get("strictness"))
    check("宽松 strictness=lenient", lenient.get("strictness") == "lenient", lenient.get("strictness"))
    check("严格 strictness=strict", strict.get("strictness") == "strict", strict.get("strictness"))
    check("宽松总分比标准高 0.4", round(lenient["total"] - standard["total"], 1) == 0.4,
          (lenient["total"], standard["total"]))
    check("严格总分比标准差 0.4", round(standard["total"] - strict["total"], 1) == 0.4,
          (standard["total"], strict["total"]))
    pairs = list(zip(lenient["dims"], standard["dims"], strict["dims"]))
    check("四个维度都逐项 +0.4 / -0.4",
          len(pairs) == 4 and all(
              round(a["score"] - b["score"], 1) == 0.4 and round(b["score"] - c["score"], 1) == 0.4
              for a, b, c in pairs), [(a["score"], b["score"], c["score"]) for a, b, c in pairs])
    check("总分 = 四项平均（重算）",
          abs(standard["total"] - round(sum(d["score"] for d in standard["dims"]) / 4, 1)) <= 0.11,
          (standard["total"], [d["score"] for d in standard["dims"]]))
    unknown = scoring.heuristic(TEXT, "", strict="weird")
    check("未知严格度按 standard 处理", unknown["total"] == standard["total"] and unknown.get("strictness") == "standard")
    # 夹紧：极短文本分数低时，严格不应低于 0；极高分时宽松不应超过 9
    low = scoring.heuristic("yes", "", strict="strict")
    check("严格模式下低分夹紧 >= 0", all(0 <= d["score"] <= 9 for d in low["dims"]) and low["total"] >= 0,
          [d["score"] for d in low["dims"]])
    best = "\n".join(
        "Moreover, I usually go to the library because it is quiet and I can focus on my reading, "
        "which helps me improve my vocabulary and grammar in a very efficient way. "
        "In addition, I often take a short walk with my roommate and we talk about our day, "
        "although sometimes the weather is terrible and we have to stay at home instead. "
        for _ in range(4)
    )
    hi_len = scoring.heuristic(best, "", strict="lenient")
    check("宽松模式下高分夹紧 <= 9", all(0 <= d["score"] <= 9 for d in hi_len["dims"]) and hi_len["total"] <= 9,
          [d["score"] for d in hi_len["dims"]])
    # review 在无密钥时走规则引擎回退，严格度透传
    fails = scoring.review({"sample": ""}, TEXT, strict="strict")
    check("review 回退规则评分透传 strict 且有 strictness",
          fails.get("engine") == "rule" and fails.get("strictness") == "strict", fails.get("strictness"))

# ---------------- 2. 接口：默认值 / 校验 / 隔离 ----------------
s, a = call("POST", "/api/users", {"name": "严格甲"})
ua = a["user"]["id"]
s, b = call("POST", "/api/users", {"name": "严格乙"})
ub = b["user"]["id"]

s, p = call("GET", "/api/profile", uid=ua)
prof = p.get("profile", {})
check("新用户 scoring_strict 默认 standard", s == 200 and prof.get("scoring_strict") == "standard", prof.get("scoring_strict"))
check("新用户 auto_play 默认 false", prof.get("auto_play") is False, prof.get("auto_play"))

s, _ = call("PUT", "/api/profile", {"scoring_strict": "super"}, uid=ua)
check("非法打分严格度返回 400", s == 400, s)
s, _ = call("PUT", "/api/profile", {"scoring_strict": ""}, uid=ua)
check("空打分严格度返回 400", s == 400, s)
s, _ = call("PUT", "/api/profile", {"scoring_strict": 123}, uid=ua)
check("非字符串打分严格度返回 422", s == 422, s)

s, p = call("PUT", "/api/profile", {"scoring_strict": "lenient", "auto_play": True}, uid=ua)
prof = p.get("profile", {})
check("保存 lenient + auto_play=true", s == 200 and prof.get("scoring_strict") == "lenient" and prof.get("auto_play") is True,
      (prof.get("scoring_strict"), prof.get("auto_play")))
s, p = call("GET", "/api/profile", uid=ub)
prof_b = p.get("profile", {})
check("乙用户不受甲用户偏好影响", prof_b.get("scoring_strict") == "standard" and prof_b.get("auto_play") is False,
      (prof_b.get("scoring_strict"), prof_b.get("auto_play")))
s, p = call("GET", "/api/profile", uid=ua)
check("重新读取偏好仍在", p.get("profile", {}).get("scoring_strict") == "lenient" and p.get("profile", {}).get("auto_play") is True)

# 只改 auto_play 不应重置 scoring_strict
s, p = call("PUT", "/api/profile", {"auto_play": False}, uid=ua)
check("局部更新 auto_play 保留 scoring_strict",
      s == 200 and p["profile"].get("scoring_strict") == "lenient" and p["profile"].get("auto_play") is False)

# ---------------- 3. 复盘接口读取用户严格度 ----------------
totals = {}
for level in ("lenient", "standard", "strict"):
    s, _ = call("PUT", "/api/profile", {"scoring_strict": level}, uid=ua)
    check(f"切换到 {level}", s == 200, s)
    s, rep = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT}, uid=ua)
    rep = rep if isinstance(rep, dict) else {}
    totals[level] = rep.get("total")
    check(f"{level} 复盘成功且 strictness={level}", s == 200 and rep.get("strictness") == level,
          (s, rep.get("strictness")))
check("同一段话：宽松 > 标准 > 严格", (totals.get("lenient") or 0) > (totals.get("standard") or 0) > (totals.get("strict") or 0),
      totals)
check("相邻档差 0.4", round((totals["lenient"] - totals["standard"]), 1) == 0.4
      and round((totals["standard"] - totals["strict"]), 1) == 0.4, totals)

# 乙用户仍是标准，不受甲影响
s, rep_b = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT}, uid=ub)
rep_b = rep_b if isinstance(rep_b, dict) else {}
check("乙用户复盘使用自己的 standard", s == 200 and rep_b.get("strictness") == "standard"
      and rep_b.get("total") == totals.get("standard"), (rep_b.get("strictness"), rep_b.get("total")))

# ---------------- 4. 备份 / 恢复保留偏好 ----------------
s, bk = call("GET", "/api/backup", uid=ua)
check("导出备份成功", s == 200 and isinstance(bk, dict), s)
s, _ = call("PUT", "/api/profile", {"scoring_strict": "standard", "auto_play": False}, uid=ua)
s, res = call("POST", "/api/restore", {"profile": bk.get("profile")}, uid=ua)
check("恢复备份成功", s == 200 and res.get("ok") is True, (s, res))
s, p = call("GET", "/api/profile", uid=ua)
check("恢复后 scoring_strict / auto_play 还原",
      p.get("profile", {}).get("scoring_strict") == "strict" and p.get("profile", {}).get("auto_play") is False,
      (p.get("profile", {}).get("scoring_strict"), p.get("profile", {}).get("auto_play")))

# ---------------- 5. 注销清理后再建新用户回到默认 ----------------
s, c = call("POST", "/api/users", {"name": "严格丙"})
uc = c["user"]["id"]
call("PUT", "/api/profile", {"scoring_strict": "strict", "auto_play": True}, uid=uc)
call("DELETE", "/api/users/%d" % uc, uid=uc)
s, c2 = call("POST", "/api/users", {"name": "严格丙"})
uc2 = c2["user"]["id"]
s, p = call("GET", "/api/profile", uid=uc2)
check("重建同名用户偏好回到默认", p.get("profile", {}).get("scoring_strict") == "standard"
      and p.get("profile", {}).get("auto_play") is False, p.get("profile", {}).get("scoring_strict"))

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
