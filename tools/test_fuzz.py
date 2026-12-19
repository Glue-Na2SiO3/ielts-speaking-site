"""随机模糊巡检：对全部接口做 500 轮随机 / 边界请求 + 并发写入检查（随机种子固定，可复现）。
用法：python tools/test_fuzz.py [base_url]，环境变量 FUZZ_ROUNDS 可调轮数（默认 500）。
"""
import json
import os
import random
import sys
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import quote

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ROUNDS = int(os.environ.get("FUZZ_ROUNDS", "500"))
random.seed(20261220)
issues = []
ok = 0


def call(method, path, body=None, uid=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if uid is not None:
        req.add_header("X-User-Id", str(uid))
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read().decode("utf-8", "replace")
            try:
                return r.status, (text if raw else json.loads(text or "{}")), text
            except ValueError:
                return r.status, None, text
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text or "{}"), text
        except ValueError:
            return e.code, None, text
    except Exception as e:  # noqa: BLE001
        return 0, None, str(e)


def issue(tag, msg, extra=""):
    issues.append(f"[{tag}] {msg} | {str(extra)[:220]}")
    print(f"  ISSUE [{tag}] {msg} | {str(extra)[:180]}")


def check_round(r, cond, msg, extra=""):
    global ok
    if cond:
        ok += 1
    else:
        issue(f"第{r}轮", msg, extra)


def good(status, data, tag, r, allow=(200,)):
    if status not in allow:
        issue(f"第{r}轮", f"{tag} 状态码异常 {status}", data)
        return False
    if status >= 500:
        issue(f"第{r}轮", f"{tag} 出现 5xx", data)
        return False
    return True


_suffix = str(int(time.time() * 1000) % 1000000)
_, a, _ = call("POST", "/api/users", {"name": "巡检甲" + _suffix})
_, b, _ = call("POST", "/api/users", {"name": "巡检乙" + _suffix})
UA, UB = a["user"]["id"], b["user"]["id"]

# 自建题（供导入 / 删除 / 统计测试）
_, imp, _ = call("POST", "/api/topics/import", {"topics": [
    {"part": 1, "name": "巡检自建一", "questions": [{"zh": "你最喜欢什么颜色？", "sample": "I like blue."}]},
    {"part": 2, "name": "巡检自建卡", "cue": "Describe a test card.", "bullets": ["a", "b", "c"], "sample": "A short sample."},
    {"part": 3, "name": "巡检自建三", "questions": [{"zh": "科技会如何改变教育？", "sample": "It will change a lot."}]},
]}, uid=UA)
CUSTOM = [(x.get("id"), x.get("part")) for x in (imp.get("imported") or [])]
_, impb, _ = call("POST", "/api/topics/import", {"topics": [{"part": 1, "name": "巡检乙的题", "questions": [{"zh": "乙的题目"}]}]}, uid=UB)
CUSTOM_B = ((impb.get("imported") or [{}])[0].get("id"))

QIDS = ["p1-01#0", "p1-02#1", "p2-01#0", "p3-01#0", "p1-01#0"] + [f"{tid}#0" for tid, _ in CUSTOM if tid]
BAD_QIDS = ["no-such#0", "p1-999#0", "u999c1-99#0", "x" * 120]
THEMES = ("warm", "forest", "ocean", "dusk")
LANGS = ("auto", "en-US", "en-GB", "en-AU", "en-CA", "en-IN")
XSS = ["<script>alert(1)</script> hello world", "<img src=x onerror=alert(1)> english words", "<b>bold</b> fine", "  hello   world  "]


def r_qid(valid=0.8):
    return random.choice(QIDS) if random.random() < valid else random.choice(BAD_QIDS)


def r_text():
    kind = random.random()
    if kind < 0.25:
        return random.choice(XSS)
    if kind < 0.4:
        return " ".join(random.choice(["I", "really", "enjoy", "this", "because", "it", "is", "relaxing."]) for _ in range(random.randint(1, 40)))
    if kind < 0.5:
        return ""
    if kind < 0.6:
        return "   \n\t  "
    if kind < 0.7:
        return "测试中文和 emoji 🎧 mixed with English " * random.randint(1, 8)
    if kind < 0.8:
        return "a" * random.choice([1, 50, 200, 1199, 1200, 1201, 4000, 4001, 9000])
    return "This is a normal sentence with several words for the answer. " * random.randint(1, 4)


def r_profile():
    body = {}
    exp400 = False
    exp422 = False
    for key in random.sample(["exam_date", "target_band", "daily_goal", "theme", "nav_names", "voice",
                              "scoring_strict", "auto_play", "review_mode", "topic_marks"], k=random.randint(1, 5)):
        if key == "exam_date":
            v = random.choice(["", "2027-01-09", "2026-12-31", "bad", "2026-13-40", "x" * 30])
            body[key] = v
            if v in ("bad", "2026-13-40"):
                exp400 = True
            if not isinstance(v, str) or len(v) > 20:
                exp422 = True
        elif key == "target_band":
            v = random.choice([5, 6.5, 7, 9, 0, -1, 9.5, 100, "abc"])
            body[key] = v
            if isinstance(v, (int, float)) and not (0 <= v <= 9):
                exp422 = True
            if v == "abc":
                exp422 = True
        elif key == "daily_goal":
            v = random.choice([0, 1, 3, 5, 8, 10, 50, 51, -5, 999, "abc", 3.5])
            body[key] = v
            if v == "abc" or v == 3.5 or (isinstance(v, int) and not (0 <= v <= 50)):
                exp422 = True
        elif key == "theme":
            v = random.choice(list(THEMES) + ["", "rainbow", "WARM", None, 123])
            body[key] = v
            if v is not None and v not in THEMES:
                exp400 = True
        elif key == "nav_names":
            v = random.choice([
                {}, {"notes": "  My Notes  "}, {"notes": "一二三四五六七八九十十一十二十三", "exp": "  "},
                {"part1": "A", "part2": "B", "part3": "C", "notes": "D", "exp": "E", "hacker": "x"},
                ["x"], "abc",
            ])
            body[key] = v
            if not isinstance(v, dict):
                exp422 = True
        elif key == "voice":
            v = random.choice([
                {"lang": "en-GB", "rate": 1.05, "name": "Daniel"},
                {"lang": "auto", "rate": 0.6, "name": ""},
                {"lang": "en-US", "rate": 9, "name": "x" * 120},
                {"lang": "fr-FR", "rate": 1, "name": ""},
                {"lang": "en-US", "rate": "fast"},
                {"lang": "en-US"}, {}, "abc", {"rate": None},
            ])
            body[key] = v
            if not isinstance(v, dict):
                # pydantic dict | None: "abc" / {}? "abc" -> 422, {} -> 200
                exp422 = True
            elif "lang" in v and v["lang"] not in LANGS:
                exp400 = True
            elif "rate" in v and (not isinstance(v["rate"], (int, float)) or isinstance(v["rate"], bool)):
                exp400 = True
        elif key == "scoring_strict":
            v = random.choice(["lenient", "standard", "strict", "bad", "", 123, None])
            body[key] = v
            if v in ("bad", ""):
                exp400 = True
            elif v == 123:
                exp422 = True
        elif key == "auto_play":
            v = random.choice([True, False, "yes", "no", 1, 0, "maybe", None])
            body[key] = v
            if v == "maybe":
                exp422 = True
        elif key == "review_mode":
            v = random.choice(["full", "quick", "bad", "", "FULL", 123, None])
            body[key] = v
            if v in ("bad", "", "FULL"):
                exp400 = True
            elif v == 123:
                exp422 = True
        elif key == "topic_marks":
            v = random.choice([
                {"weak": ["p1-01", " p1-02 ", "p1-01", 5, ""], "new": ["p2-01"], "keep": []},
                {"weak": [], "new": [], "keep": [], "unknown": ["x"]},
                {"weak": "not-a-list", "new": None, "keep": {"a": 1}},
                {"weak": ["x" * 120], "new": ["n"] * 3, "keep": ["p3-01"]},
                {}, ["p1-01"], "abc", 123,
            ])
            body[key] = v
            if v is not None and not isinstance(v, dict):
                exp422 = True
    # Pydantic 的类型校验先于 _profile_patch 的业务校验，所以 422 优先
    expected = 422 if exp422 else (400 if exp400 else 200)
    return body, expected


def r_followup():
    qid = random.choice(["p1-01#0", "p2-01#0", "p3-01#0", "nope#0", ""])
    tr = random.choice([
        "", "   ", "yes",
        "I usually go to the library because it is quiet. " * 3,
        "a" * 9000,
        "I am agree with <script>alert(1)</script>.",
        "我喜欢图书馆因为很安静，室友也经常一起来。",
        "My roommate and I often study together and grab coffee afterwards.",
    ])
    asked = random.choice([[], ["You mentioned the library. Could you tell me a bit more about it?"],
                           ["q%d" % i for i in range(12)], "abc", [1, 2]])
    body = {"question_id": qid, "transcript": tr}
    if random.random() < 0.85:
        body["asked"] = asked
    exp422 = ("asked" in body and not (isinstance(asked, list) and all(isinstance(x, str) for x in asked))) or len(tr) > 8000
    return body, exp422


def r_mock():
    avg = random.choice([None, 6.6, 7, 0, 9, -1, 9.5, "6.5", "abc", 6.36, "10"])
    total = random.choice([6, 1, 12, 0, 13, 20, -1])
    done = random.choice([6, 0, 2, 7, 20])
    items = random.choice([
        [{"qid": "p1-01#0", "part": 1, "total": 6.7}, {"qid": "p2-01#0", "part": 2, "total": 6.5}, "junk", {"qid": "", "part": 1, "total": 5}],
        [{"qid": "p3-01#0", "part": 9, "total": "abc"}, {"qid": "x" * 200, "part": 3, "total": 12, "evil": {"a": 1}}],
        [], None,
    ])
    body = {"done": done, "total": total}
    if avg is not None:
        body["avg"] = avg
    if items is not None:
        body["items"] = items
    if random.random() < 0.7:
        body["part_avg"] = random.choice([{"1": 6.6, "2": None, "3": "9.9"}, {"1": "abc"}, None, {}])
    # 期望：avg 缺失 / 非数字字符串 / 越界，或题数不合法 => 非 200
    exp_bad = False
    valid_num = False
    if avg is not None:
        try:
            av = float(avg)
            valid_num = 0 <= av <= 9
        except (TypeError, ValueError):
            valid_num = False
    if not valid_num:
        exp_bad = True
    if not (1 <= total <= 12) or done < 0 or done > total:
        exp_bad = True
    return body, (200 if not exp_bad else (400, 422))


for rnd in range(1, ROUNDS + 1):
    uid = random.choice([UA, UA, UB, None, 999999, "abc"])
    act = random.choices(
        ["get", "profile", "answer", "fav", "review", "phrase", "mock", "import", "restore", "followup", "misc"],
        weights=[22, 13, 11, 7, 11, 9, 9, 4, 3, 8, 3], k=1)[0]

    if act == "get":
        path = random.choice([
            "/api/health", "/api/state", "/api/stats", "/api/profile", "/api/progress", "/api/phrases",
            "/api/mocks", "/api/mocks?limit=1", "/api/mocks?limit=999", "/api/topics", "/api/topics?part=2",
            f"/api/topics/{random.choice(['p1-01', 'p2-01', 'u999c1-01', 'nope'])}/questions",
            f"/api/questions/{quote(r_qid())}", "/api/topics/template",
            "/api/topics/export?scope=all", "/api/topics/export?scope=mine", "/api/export/answers", "/api/backup", "/api/ai",
            "/api/mocks/abc", "/api/mocks/1", f"/api/reports/{random.randint(1, 30)}", "/api/nope",
        ])
        st, d, _ = call("GET", path, uid=uid)
        if path == "/api/nope":
            # 不存在的路由不经过鉴权依赖，带不带用户头都是 404
            check_round(rnd, st == 404, f"不存在的路由应 404，实际 {st}", d)
        elif uid in (None, 999999, "abc"):
            # 未带用户头 / 无效用户：除 health 外都应 401
            if path == "/api/health":
                good(st, d, f"GET {path}", rnd, (200,))
            else:
                check_round(rnd, st == 401, f"GET {path} 未授权应 401，实际 {st}", d)
        elif path.startswith("/api/mocks?limit=999"):
            check_round(rnd, st in (200, 422), f"GET {path} 应 200 或 422，实际 {st}", d)
        elif path.startswith("/api/questions/") or path.startswith("/api/mocks/abc") or path.startswith("/api/topics/u999c1-01") or "nope" in path or "u999c1-99" in path:
            check_round(rnd, st in (200, 404, 422), f"GET {path} 状态码异常 {st}", d)
        elif path.startswith("/api/topics/export") and "scope=all" in path:
            good(st, d, f"GET {path}", rnd, (200,))
            check_round(rnd, isinstance(d, dict) and d.get("count", 0) >= 540, f"导出全部题库数量异常 {path}", d if not isinstance(d, dict) else d.get("count"))
        elif path.startswith("/api/mocks/1") or path.startswith("/api/reports/"):
            # 资源可能不属于该用户 -> 404 或 200
            check_round(rnd, st in (200, 404), f"GET {path} 状态码异常 {st}", d)
        else:
            good(st, d, f"GET {path}", rnd, (200,))

    elif act == "profile":
        body, expected = r_profile()
        puid = UA if random.random() < 0.85 else uid
        st, d, _ = call("PUT", "/api/profile", body, uid=puid)
        if puid not in (UA, UB):
            check_round(rnd, st == 401, f"PUT /api/profile 无效用户应 401，实际 {st}", d)
        elif expected == 200:
            good(st, d, f"PUT /api/profile {list(body.keys())}", rnd, (200,))
            if st == 200:
                p = d.get("profile") or {}
                check_round(rnd, p.get("theme") in THEMES, "profile.theme 不在合法集合", p.get("theme"))
                nn = p.get("nav_names")
                check_round(rnd, isinstance(nn, dict) and set(nn.keys()) <= {"notes", "part1", "part2", "part3", "exp"} and all(isinstance(v, str) and 0 < len(v) <= 12 for v in nn.values()), "profile.nav_names 不合法", nn)
                vc = p.get("voice")
                check_round(rnd, isinstance(vc, dict) and vc.get("lang") in LANGS and 0.6 <= float(vc.get("rate", 0)) <= 1.3 and len(str(vc.get("name", ""))) <= 80, "profile.voice 不合法", vc)
                check_round(rnd, p.get("scoring_strict") in ("lenient", "standard", "strict"), "profile.scoring_strict 不合法", p.get("scoring_strict"))
                check_round(rnd, isinstance(p.get("auto_play"), bool), "profile.auto_play 应为 bool", p.get("auto_play"))
                check_round(rnd, p.get("review_mode") in ("full", "quick"), "profile.review_mode 不合法", p.get("review_mode"))
                tm = p.get("topic_marks")
                check_round(rnd, isinstance(tm, dict) and set(tm.keys()) == {"weak", "new", "keep"}
                            and all(isinstance(tm[k], list) and len(tm[k]) <= 800 and len(tm[k]) == len(set(tm[k]))
                                    and all(isinstance(x, str) and 0 < len(x) <= 80 for x in tm[k]) for k in ("weak", "new", "keep")),
                            "profile.topic_marks 不合法", tm)
        else:
            check_round(rnd, st in (400, 422), f"PUT /api/profile 非法请求期望 400/422 实际 {st} body={body}", d)

    elif act == "followup":
        body, exp422 = r_followup()
        fuid = UA if random.random() < 0.8 else uid
        st, d, _ = call("POST", "/api/followup", body, uid=fuid)
        if fuid not in (UA, UB):
            check_round(rnd, st == 401, f"POST /api/followup 无效用户应 401，实际 {st}", d)
        elif exp422:
            check_round(rnd, st == 422, f"POST /api/followup 非法请求期望 422 实际 {st} body={str(body)[:80]}", d)
        elif body.get("question_id") in ("", "nope#0"):
            # 题号不存在（含空题号）先返回 404，再校验回答是否为空
            check_round(rnd, st == 404, f"POST /api/followup 不存在题 / 空题号应 404，实际 {st}", d)
        elif not body.get("transcript", "").strip():
            check_round(rnd, st == 400, f"POST /api/followup 空回答应 400，实际 {st}", d)
        else:
            good(st, d, "POST /api/followup", rnd, (200,))
            if st == 200:
                check_round(rnd, isinstance(d.get("question_en"), str) and "?" in d["question_en"]
                            and d.get("engine") in ("rule", "llm") and d.get("part") in (1, 2, 3)
                            and isinstance(d.get("question_zh"), str) and d["question_zh"],
                            "followup 返回不完整", d)

    elif act == "answer":
        qid = r_qid(0.75)
        path = "/api/answers/" + quote(qid, safe="")
        if random.random() < 0.7:
            content = r_text()
            st, d, _ = call("PUT", path, {"content": content}, uid=uid if uid in (UA, UB, None) else UA)
            if uid is None:
                check_round(rnd, st == 401, f"PUT 答案未授权应 401，实际 {st}", d)
            elif not qid or qid in BAD_QIDS:
                check_round(rnd, st == 404, f"PUT 答案到不存在题目 {qid[:20]} 应 404，实际 {st}", d)
            elif len(content) > 20000:
                check_round(rnd, st == 422, f"超长答案应 422，实际 {st}", d)
            else:
                good(st, d, "PUT 答案", rnd, (200,))
                if st == 200:
                    if d.get("deleted"):
                        check_round(rnd, d.get("words") == 0, "清空答案时 words 应为 0", d)
                    else:
                        check_round(rnd, isinstance(d.get("words"), int) and d.get("words") > 0, "保存答案 words 应为正整数", d)
        else:
            st, d, _ = call("DELETE", path, uid=UA)
            good(st, d, "DELETE 答案", rnd, (200,))

    elif act == "fav":
        qid = r_qid(0.7)
        path = "/api/favorites/" + quote(qid, safe="")
        method = random.choice(["PUT", "DELETE"])
        st, d, _ = call(method, path, uid=UA)
        if method == "PUT" and (not qid or qid in BAD_QIDS):
            check_round(rnd, st == 404, f"收藏不存在题目应 404，实际 {st}", d)
        else:
            good(st, d, f"{method} 收藏", rnd, (200,))

    elif act == "review":
        qid = r_qid(0.8)
        tr = random.choice([
            "", "   ", "hello world " * random.randint(1, 30),
            "我觉得这个题很难 but I will try my best to answer it clearly. " * random.randint(1, 6),
            "<script>alert(1)</script> some words here", "a" * 9000, "word " * 1600,
        ])
        body = {"question_id": qid, "transcript": tr, "band_hint": random.choice(["", "7.0", "6.5", "x" * 40])}
        ruid = random.choice([UA, UA, None])
        st, d, _ = call("POST", "/api/review", body, uid=ruid)
        if ruid is None:
            check_round(rnd, st == 401, f"POST /api/review 未授权应 401，实际 {st}", d)
            continue
        if len(tr) > 8000:
            check_round(rnd, st == 422, f"超长 transcript 应 422，实际 {st}", d)
        elif not qid or qid in BAD_QIDS:
            check_round(rnd, st == 404, f"复盘不存在题目应 404，实际 {st}", d)
        elif not tr.strip():
            check_round(rnd, st == 400, f"空白 transcript 应 400，实际 {st}", d)
        else:
            good(st, d, "POST /api/review", rnd, (200,))
            if st == 200:
                check_round(rnd, 0 <= float(d.get("total", -1)) <= 9, "复盘 total 超出 0–9", d.get("total"))
                check_round(rnd, isinstance(d.get("dims"), list) and len(d.get("dims") or []) == 4, "复盘 dims 应有 4 项", d.get("dims"))
                rid = d.get("id")
                if rid and random.random() < 0.3:
                    s1, d1, _ = call("GET", f"/api/reports/{rid}", uid=UA)
                    s2, _, _ = call("GET", f"/api/reports/{rid}", uid=UB)
                    check_round(rnd, s1 == 200 and s2 == 404, f"复盘详情可见性异常 same={s1} other={s2}", d1)

    elif act == "phrase":
        if random.random() < 0.65:
            text = r_text()
            src = random.choice([None, "", "复盘改写", "话题词伙", "x" * 100, 123])
            body = {"text": text}
            if src is not None:
                body["source"] = src
            st, d, _ = call("POST", "/api/phrases", body, uid=random.choice([UA, UB]))
            norm = " ".join(text.split())[:1200].strip()
            if len(text) > 4000 or (src is not None and not isinstance(src, str)) or (isinstance(src, str) and len(src) > 80):
                check_round(rnd, st == 422, f"非法表达本请求应 422，实际 {st}", d)
            elif not norm:
                check_round(rnd, st == 400, f"空白好句应 400，实际 {st}", d)
            else:
                good(st, d, "POST /api/phrases", rnd, (200,))
                if st == 200:
                    it = d.get("item") or {}
                    check_round(rnd, it.get("text") == norm and len(it.get("text", "")) <= 1200, "表达本 text 清洗结果不对", (it.get("text", "")[:40], len(it.get("text", ""))))
                    check_round(rnd, len(str(it.get("source", ""))) <= 40, "表达本 source 过长", it.get("source"))
        else:
            _, lst, _ = call("GET", "/api/phrases", uid=UA)
            arr = (lst or {}).get("phrases") or []
            pid = random.choice([x["id"] for x in arr] + [random.randint(1, 50), 999999]) if arr else random.randint(1, 50)
            st, d, _ = call("DELETE", f"/api/phrases/{pid}", uid=random.choice([UA, UB]))
            check_round(rnd, st in (200, 404), f"DELETE 表达本状态码异常 {st}", d)

    elif act == "mock":
        if random.random() < 0.6:
            body, expected = r_mock()
            st, d, _ = call("POST", "/api/mocks", body, uid=UA)
            if expected == 200:
                good(st, d, "POST /api/mocks", rnd, (200,))
                if st == 200:
                    m = d.get("mock") or {}
                    check_round(rnd, 0 <= float(m.get("avg", -1)) <= 9 and len(m.get("items") or []) <= 12, "模考返回数据异常", m)
                    check_round(rnd, set((m.get("part_avg") or {}).keys()) <= {"1", "2", "3"}, "模考 part_avg 键异常", m.get("part_avg"))
            else:
                check_round(rnd, st in expected, f"POST /api/mocks 期望 {expected} 实际 {st} body={str(body)[:120]}", d)
        else:
            st, d, _ = call("GET", random.choice(["/api/mocks", "/api/mocks?limit=3"]), uid=random.choice([UA, UB]))
            good(st, d, "GET /api/mocks", rnd, (200,))
            check_round(rnd, isinstance((d or {}).get("mocks"), list), "mocks 应为列表", d)

    elif act == "import":
        kind = random.random()
        if kind < 0.4:
            bad = random.choice([
                {"topics": []}, {"topics": [{"part": 9, "name": "x", "questions": [{"zh": "q"}]}]},
                {"topics": [{"part": 1, "name": "", "questions": [{"zh": "q"}]}]},
                {"topics": [{"part": 2, "name": "缺卡片"}]}, {"topics": [{"part": 1, "name": "无题"}]}, {},
            ])
            st, d, _ = call("POST", "/api/topics/import", bad, uid=UB)
            check_round(rnd, st == 400, f"非法导入应 400，实际 {st}", d)
        elif kind < 0.8:
            st, d, _ = call("POST", "/api/topics/import", {"topics": [{"part": random.choice([1, 3]), "name": "巡检临时" + str(rnd), "questions": [{"zh": "临时题目", "sample": "A sample."}]}]}, uid=UB)
            good(st, d, "合法导入", rnd, (200,))
            if st == 200 and random.random() < 0.8:
                tid = ((d.get("imported") or [{}])[0]).get("id")
                if tid:
                    st2, d2, _ = call("DELETE", f"/api/topics/{tid}", uid=UB)
                    check_round(rnd, st2 == 200, f"删除自己刚导入的主题失败 {st2}", d2)
        else:
            tid = random.choice(["p1-01", "p2-01", CUSTOM_B, "u999c1-01", "nope"])
            st, d, _ = call("DELETE", f"/api/topics/{tid}", uid=UA)
            if tid in ("p1-01", "p2-01"):
                check_round(rnd, st == 400, f"删除内置主题应 400，实际 {st}", d)
            else:
                check_round(rnd, st in (200, 400, 404), f"删除自建主题状态码异常 {st}", d)

    elif act == "restore":
        body = random.choice([
            {"answers": {}, "profile": None, "reports": [], "favorites": [], "phrases": [], "mocks": []},
            {"answers": {}, "profile": {"theme": "bad-theme"}},
            {"answers": {}, "profile": {"target_band": 99}},
            {"answers": {}, "reports": [{"question_id": "p1-01#0", "total": "abc"}, {"total": 6}, {"question_id": "nope#0", "total": 5}], "mocks": ["x", {"avg": "bad"}, {"avg": 6, "total": 0, "done": 0}]},
            {"answers": {}, "phrases": ["plain phrase", 123, {"text": ""}, {"text": " ok phrase "}], "favorites": ["p1-01#0", "nope", 123]},
        ])
        st, d, _ = call("POST", "/api/restore", body, uid=UB if random.random() < 0.5 else UA)
        bad_prof = isinstance(body.get("profile"), dict) and (body["profile"].get("theme") == "bad-theme" or body["profile"].get("target_band") == 99)
        bad_fav = isinstance(body.get("favorites"), list) and any(not isinstance(x, str) for x in body["favorites"])
        if bad_prof:
            check_round(rnd, st == 400, f"恢复非法设置应 400，实际 {st}", d)
        elif bad_fav:
            check_round(rnd, st in (200, 422), f"恢复含非法收藏项应 200/422，实际 {st}", d)
        else:
            good(st, d, "POST /api/restore", rnd, (200,))

    else:  # misc
        choice = random.random()
        if choice < 0.3:
            s, d, _ = call("GET", "/api/users", uid=UA)
            good(s, d, "GET /api/users", rnd, (200,))
        elif choice < 0.5:
            s, d, _ = call("PATCH", f"/api/users/{UA}", {"name": random.choice(["", "  ", "巡检甲改" + _suffix[:4], "巡检乙" + _suffix, "x" * 30])}, uid=UA)
            check_round(rnd, s in (200, 400, 404, 422), f"PATCH 用户名状态码异常 {s}", d)
        elif choice < 0.7:
            s, d, _ = call("PUT", "/api/ai", {"provider": "deepseek", "api_key": "", "base_url": "", "model": "deepseek-chat"}, uid=UA)
            good(s, d, "PUT /api/ai", rnd, (200,))
            s2, d2, _ = call("DELETE", "/api/ai/key", uid=UA)
            good(s2, d2, "DELETE /api/ai/key", rnd, (200,))
        elif choice < 0.85:
            s, d, _ = call("POST", "/api/ai/test", {}, uid=UA)
            check_round(rnd, s == 200 and isinstance(d, dict) and "ok" in d, f"POST /api/ai/test 返回异常 {s}", d)
        else:
            s, d, _ = call("DELETE", "/api/users/999999", uid=UA)
            check_round(rnd, s in (400, 404), f"删除不存在用户状态码异常 {s}", d)

print("== 并发写入 6 线程 × 15 次 ==")
conc_errors = []


def worker(wid):
    for i in range(15):
        k = random.random()
        try:
            if k < 0.28:
                st, d, _ = call("PUT", "/api/answers/" + quote("p1-01#0", safe=""), {"content": f"Worker {wid} round {i} wrote this English sentence for concurrency testing."}, uid=UB)
            elif k < 0.48:
                st, d, _ = call("PUT", "/api/favorites/p1-02%230", uid=UB)
            elif k < 0.68:
                st, d, _ = call("POST", "/api/phrases", {"text": f"Concurrency phrase {wid}-{i} for testing.", "source": "巡检"}, uid=UB)
            elif k < 0.82:
                st, d, _ = call("POST", "/api/mocks", {"avg": 6.5, "done": 6, "total": 6, "part_avg": {"1": 6.5, "2": 6.5, "3": 6.5}, "items": []}, uid=UB)
            elif k < 0.92:
                st, d, _ = call("PUT", "/api/profile", {
                    "review_mode": "quick" if i % 2 else "full",
                    "auto_play": bool(i % 2),
                    "scoring_strict": ["lenient", "standard", "strict"][(wid + i) % 3],
                    "topic_marks": {"weak": ["p1-01", f"p3-0{i % 3}"], "new": [f"p2-0{i % 3}"], "keep": []},
                }, uid=UB)
            else:
                st, d, _ = call("POST", "/api/followup", {"question_id": "p3-01#0", "transcript": "I usually go to the library because it is quiet and I can focus on my reading.", "asked": []}, uid=UB)
            if st != 200:
                conc_errors.append(f"w{wid}#{i} status={st} {str(d)[:80]}")
        except Exception as e:  # noqa: BLE001
            conc_errors.append(f"w{wid}#{i} exc={e}")


threads = [threading.Thread(target=worker, args=(w,)) for w in range(6)]
for t in threads:
    t.start()
for t in threads:
    t.join()
for e in conc_errors[:8]:
    issue("并发", e)
ok += (90 - len(conc_errors)) if len(conc_errors) <= 90 else 0

print(f"巡检 {ROUNDS} 轮 + 90 次并发写入：通过 {ok} 项，问题 {len(issues)} 个")
for x in issues[:25]:
    print("  -", x)
print(f"结果：{ok} 通过 / {len(issues)} 问题")
if issues:
    sys.exit(1)
