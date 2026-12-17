"""迭代专项：seed.json 变化时增量同步内置题库，不丢用户答案，清理被删题目的孤儿数据。"""
import json
import pathlib
import shutil
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import db  # noqa: E402

ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


def make_seed(q_texts, part1_name="T1"):
    return {
        "part1": [{"id": "p1-01", "name": part1_name, "en": "T1",
                   "qs": [{"zh": t, "en": t, "a": "A"} for t in q_texts]}],
        "part2": [{"id": "p2-01", "name": "T2", "en": "T2", "cue": "Cue", "bullets": ["a", "b"], "a": "Sample"}],
        "part3": [{"id": "p3-01", "name": "T3", "en": "T3", "qs": [{"zh": "P3Q", "en": "P3Q", "a": "A"}]}],
    }


tmp = pathlib.Path(tempfile.mkdtemp(prefix="manshuo_seed_"))
orig = (db.DATA_DIR, db.DB_PATH, db.AUDIO_DIR, db.SEED_FILE)
try:
    db.DATA_DIR = tmp
    db.DB_PATH = tmp / "app.db"
    db.AUDIO_DIR = tmp / "audio"
    db.SEED_FILE = tmp / "seed.json"
    db.AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    # 第一次建库：p1-01 有 #0 / #1 / #2 三题
    db.SEED_FILE.write_text(json.dumps(make_seed(["Q0", "Q1", "Q2"]), ensure_ascii=False), encoding="utf-8")
    counts1 = db.init_db()
    check("首次建库题量 = 5", counts1["questions"] == 5, counts1)
    u = db.create_user("种子用户")["id"]
    for i in (0, 1, 2):
        db.save_answer(u, f"p1-01#{i}", f"<p>my answer for q{i}</p>")
        db.save_report(u, f"p1-01#{i}", f"transcript q{i}", {"total": 6.0 + i})
        fname = f"q{i}.webm"
        (db.AUDIO_DIR / fname).write_bytes(b"audio")
        db.save_recording(u, f"p1-01#{i}", fname, 5, None)
    # 自建主题 + 答案，不应被题库同步影响
    added = db.add_topics(u, [{"part": 1, "name": "我的主题", "questions": [{"zh": "自定义题？"}]}])["added"]
    cid = added[0]["id"]
    db.save_answer(u, cid + "#0", "<p>custom answer</p>")
    con = db.connect()
    old_hash = con.execute("SELECT value FROM meta WHERE key='seed_hash'").fetchone()["value"]
    con.close()

    # 第二次启动：seed 不变 -> 不重灌，数据原样
    counts_same = db.init_db()
    check("seed 未变化不重灌", counts_same["questions"] == 6, counts_same)  # 5 道内置 + 1 道自建
    con = db.connect()
    check("seed_hash 已写入", con.execute("SELECT value FROM meta WHERE key='seed_hash'").fetchone()["value"] == old_hash, "")
    con.close()

    # 修改 seed：删掉第 3 题（#2），更新 Q0 文案和主题名
    db.SEED_FILE.write_text(json.dumps(make_seed(["Q0 新版", "Q1 保留"], part1_name="T1 改名"), ensure_ascii=False), encoding="utf-8")
    counts2 = db.init_db()
    check("删题同步后题量 = 5（4 内置 + 1 自建）", counts2["questions"] == 5, counts2)
    check("主题名更新", db.topics()[0]["name"] == "T1 改名", db.topics()[0]["name"])
    check("Q0 文案更新", db.question("p1-01#0")["q_zh"] == "Q0 新版", db.question("p1-01#0")["q_zh"])
    check("被删的 #2 已移除", db.question("p1-01#2") is None, db.question("p1-01#2"))

    answers = db.all_answers(u)
    check("同 id 题的答案保留", answers.get("p1-01#0", {}).get("content") == "<p>my answer for q0</p>", answers.get("p1-01#0"))
    check("被删题目的答案清理", "p1-01#2" not in answers, list(answers))
    check("自建主题答案保留", answers.get(cid + "#0", {}).get("content") == "<p>custom answer</p>", list(answers))
    check("自建主题仍存在", any(t["id"] == cid for t in db.custom_topics(u)), [t["id"] for t in db.custom_topics(u)])

    con = db.connect()
    rep_qids = [r["question_id"] for r in con.execute("SELECT question_id FROM reports WHERE user_id=?", (u,)).fetchall()]
    rec_paths = [r["path"] for r in con.execute("SELECT path FROM recordings WHERE user_id=?", (u,)).fetchall()]
    con.close()
    check("同 id 题的复盘保留", "p1-01#0" in rep_qids and "p1-01#1" in rep_qids, rep_qids)
    check("被删题目的复盘清理", "p1-01#2" not in rep_qids, rep_qids)
    check("同 id 题的录音记录保留", "q0.webm" in rec_paths and "q1.webm" in rec_paths, rec_paths)
    check("被删题目的录音记录清理", "q2.webm" not in rec_paths, rec_paths)
    check("保留题目的录音文件还在", (db.AUDIO_DIR / "q0.webm").exists(), "")
    check("被删题目的录音文件被删除", not (db.AUDIO_DIR / "q2.webm").exists(), "")

    # 再加回两题（#2 回来、#3 新增）
    db.SEED_FILE.write_text(json.dumps(make_seed(["Q0 新版", "Q1 保留", "Q2 回来", "Q3 新增"]), ensure_ascii=False), encoding="utf-8")
    counts3 = db.init_db()
    check("新增题同步后题量 = 7（6 内置 + 1 自建）", counts3["questions"] == 7, counts3)
    check("#2 与 #3 已加入", db.question("p1-01#2") is not None and db.question("p1-01#3") is not None, "")
    check("旧题答案仍保留", "p1-01#0" in db.all_answers(u) and cid + "#0" in db.all_answers(u), list(db.all_answers(u)))

    counts4 = db.init_db()
    check("重复启动数据稳定", counts4["questions"] == 7 and "p1-01#0" in db.all_answers(u), counts4)
finally:
    db.DATA_DIR, db.DB_PATH, db.AUDIO_DIR, db.SEED_FILE = orig
    shutil.rmtree(tmp, ignore_errors=True)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
