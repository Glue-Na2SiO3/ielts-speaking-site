"""SQLite 数据层：建表、迁移、灌种子、读写。

多用户：answers / reports / recordings / 自定义主题都按 user_id 隔离，
内置题库 user_id = 0（所有人共享），用户自建主题 user_id = 用户 id。
"""
from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import threading
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable

from .config import AUDIO_DIR, DATA_DIR, DB_PATH, SEED_FILE
from .textutil import count_words

_lock = threading.Lock()


@contextmanager
def session():
    con = connect()
    try:
        yield con
        con.commit()
    finally:
        con.close()


SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  profile     TEXT,
  created_at  TEXT,
  last_active TEXT
);

CREATE TABLE IF NOT EXISTS topics(
  id       TEXT PRIMARY KEY,
  part     INTEGER NOT NULL,
  seq      INTEGER NOT NULL,
  name     TEXT NOT NULL,
  name_en  TEXT,
  cue      TEXT,
  bullets  TEXT,
  sample   TEXT,
  user_id  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS questions(
  id       TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL,
  seq      INTEGER NOT NULL,
  q_zh     TEXT NOT NULL,
  q_en     TEXT,
  sample   TEXT,
  logic    TEXT
);
CREATE INDEX IF NOT EXISTS idx_q_topic ON questions(topic_id);

CREATE TABLE IF NOT EXISTS answers(
  user_id     INTEGER NOT NULL DEFAULT 1,
  question_id TEXT NOT NULL,
  content     TEXT NOT NULL,
  words       INTEGER DEFAULT 0,
  updated_at  TEXT,
  PRIMARY KEY(user_id, question_id)
);

CREATE TABLE IF NOT EXISTS reports(
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL DEFAULT 1,
  question_id TEXT,
  transcript  TEXT,
  total       REAL,
  payload     TEXT,
  created_at  TEXT
);

CREATE TABLE IF NOT EXISTS recordings(
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL DEFAULT 1,
  question_id TEXT,
  path        TEXT,
  bytes       INTEGER,
  transcript  TEXT,
  created_at  TEXT
);

CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS ai(
  user_id INTEGER PRIMARY KEY,
  data    TEXT
);

CREATE TABLE IF NOT EXISTS favorites(
  user_id     INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  created_at  TEXT,
  PRIMARY KEY(user_id, question_id)
);

CREATE TABLE IF NOT EXISTS phrases(
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  text       TEXT NOT NULL,
  source     TEXT DEFAULT '',
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS mock_exams(
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  avg        REAL,
  done       INTEGER DEFAULT 0,
  total      INTEGER DEFAULT 0,
  payload    TEXT,
  created_at TEXT
);
"""

# 索引单独一步：旧库的 reports/recordings 还没有 user_id 列，
# 要在 _migrate() 补完列之后才能建这些索引
INDEXES = """
CREATE INDEX IF NOT EXISTS idx_q_topic ON questions(topic_id);
CREATE INDEX IF NOT EXISTS idx_r_q ON reports(question_id);
CREATE INDEX IF NOT EXISTS idx_r_u ON reports(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ph_user_text ON phrases(user_id, text);
CREATE INDEX IF NOT EXISTS idx_mock_user ON mock_exams(user_id);
"""

PROFILE_DEFAULT = {
    "exam_date": "",
    "target_band": 6.5,
    "daily_goal": 5,
    "theme": "warm",
    "nav_names": {},
    "voice": {"lang": "en-US", "rate": 0.92, "name": ""},
    "scoring_strict": "standard",
    "auto_play": False,
    "review_mode": "full",
    "topic_marks": {"weak": [], "new": [], "keep": []},
}


def now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    return con


# ---------------- 录音文件清理 ----------------
def resolve_recording_path(raw: str) -> Path | None:
    """录音路径优先按 AUDIO_DIR 相对路径解析；只允许删除 AUDIO_DIR 以内的文件。"""
    if not raw:
        return None
    p = Path(raw)
    if not p.is_absolute():
        p = AUDIO_DIR / p
    try:
        p = p.resolve()
        root = AUDIO_DIR.resolve()
    except Exception:  # noqa: BLE001
        return None
    if p != root and root not in p.parents:
        return None
    return p


def _remove_audio_files(paths: Iterable[str]) -> None:
    for raw in paths:
        p = resolve_recording_path(raw)
        if not p:
            continue
        try:
            p.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


# ---------------- 建库 / 迁移 ----------------
def _has_column(con: sqlite3.Connection, table: str, col: str) -> bool:
    try:
        cols = {r["name"] for r in con.execute(f"PRAGMA table_info({table})")}
    except sqlite3.Error:
        return False
    return col in cols


def _migrate(con: sqlite3.Connection) -> None:
    """从单用户版本升级：给旧数据挂到默认用户名下。"""
    if not _has_column(con, "answers", "question_id"):
        return
    if _has_column(con, "answers", "user_id"):
        # 新库：确认至少有一个用户
        if con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"] == 0:
            con.execute(
                "INSERT INTO users(name,profile,created_at,last_active) VALUES(?,?,?,?)",
                ("我", json.dumps(PROFILE_DEFAULT, ensure_ascii=False), now(), now()),
            )
        return

    # 旧库：先建默认用户
    con.execute(
        "INSERT OR IGNORE INTO users(name,profile,created_at,last_active) VALUES(?,?,?,?)",
        ("我", json.dumps(PROFILE_DEFAULT, ensure_ascii=False), now(), now()),
    )
    uid = con.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()["id"]

    # 旧 profile 迁到用户表
    row = con.execute("SELECT value FROM meta WHERE key='profile'").fetchone()
    if row:
        try:
            old = json.loads(row["value"])
            prof = dict(PROFILE_DEFAULT)
            for k in PROF_KEYS:
                if old.get(k) not in (None, ""):
                    prof[k] = old[k]
            con.execute("UPDATE users SET profile=? WHERE id=?", (json.dumps(prof, ensure_ascii=False), uid))
        except Exception:  # noqa: BLE001
            pass

    # answers
    con.executescript("""
    ALTER TABLE answers RENAME TO answers_old;
    CREATE TABLE answers(
      user_id INTEGER NOT NULL DEFAULT 1,
      question_id TEXT NOT NULL,
      content TEXT NOT NULL,
      words INTEGER DEFAULT 0,
      updated_at TEXT,
      PRIMARY KEY(user_id, question_id)
    );
    """)
    con.execute(
        "INSERT INTO answers(user_id,question_id,content,words,updated_at) "
        "SELECT ?,question_id,content,words,updated_at FROM answers_old", (uid,)
    )
    con.execute("DROP TABLE answers_old")

    # reports / recordings
    for table in ("reports", "recordings"):
        if not _has_column(con, table, "user_id"):
            con.execute(f"ALTER TABLE {table} ADD COLUMN user_id INTEGER NOT NULL DEFAULT {uid}")

    # 自定义主题归默认用户，内置仍为 0
    if not _has_column(con, "topics", "user_id"):
        con.execute("ALTER TABLE topics ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0")
    con.execute("UPDATE topics SET user_id=? WHERE id LIKE 'c%'", (uid,))


PROF_KEYS = ("exam_date", "target_band", "daily_goal", "theme", "nav_names", "voice", "scoring_strict", "auto_play", "review_mode", "topic_marks")


def init_db(force_reseed: bool = False) -> dict:
    con = connect()
    try:
        con.executescript(SCHEMA)
        con.commit()
        _migrate(con)
        con.executescript(INDEXES)
        con.commit()
        # 全新库也要有个能进去的人，不然第一次打开是空的
        if con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"] == 0:
            con.execute(
                "INSERT INTO users(name,profile,created_at,last_active) VALUES(?,?,?,?)",
                ("我", json.dumps(PROFILE_DEFAULT, ensure_ascii=False), now(), now()),
            )
            con.commit()

        # 老的全局 AI 设置（含密钥）挪到第一个用户名下；挪完就把全局那份删掉
        old_ai = con.execute("SELECT value FROM meta WHERE key='ai_settings'").fetchone()
        if old_ai:
            uid0 = con.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()["id"]
            con.execute(
                "INSERT OR IGNORE INTO ai(user_id,data) VALUES(?,?)", (uid0, old_ai["value"])
            )
            con.execute("DELETE FROM meta WHERE key='ai_settings'")
            con.commit()

        # 前几版删用户时没清 ai 表，补一刀：清掉没有主人的配置
        con.execute("DELETE FROM ai WHERE user_id NOT IN (SELECT id FROM users)")
        con.commit()

        # v1.8 每日任务默认从 3 题改成 5 题：老用户如果还停在旧默认值 3，升级时一次性换成 5
        # （只做一次；之后用户自己再选 3 / 5 都会保留）
        last_goal_fix = con.execute("SELECT value FROM meta WHERE key='goal_default_5'").fetchone()
        if not last_goal_fix:
            for row in con.execute("SELECT id, profile FROM users").fetchall():
                try:
                    prof = json.loads(row["profile"] or "{}")
                except Exception:  # noqa: BLE001
                    prof = {}
                if prof.get("daily_goal") == 3:
                    prof["daily_goal"] = 5
                    con.execute("UPDATE users SET profile=? WHERE id=?",
                                (json.dumps(prof, ensure_ascii=False), row["id"]))
            con.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('goal_default_5',?)", (now(),))
            con.commit()

        # 题库增量同步：seed.json 内容变了就重灌内置题（保留同 id 题的答案/复盘/录音），
        # 同时把 seed 里已删掉的题号对应数据当孤儿清理掉；没有变化就跳过。
        seeded = con.execute("SELECT value FROM meta WHERE key='seeded'").fetchone()
        seed_hash = _seed_hash()
        hash_row = con.execute("SELECT value FROM meta WHERE key='seed_hash'").fetchone()
        if force_reseed or not seeded or not hash_row or hash_row["value"] != seed_hash:
            _seed(con)
            con.execute(
                "INSERT INTO meta(key,value) VALUES('seed_hash',?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (seed_hash,),
            )
        # 删自建主题/题库更新后清掉找不到题目的答案、报告、录音（旧版没清干净也在这里补）
        _cleanup_orphans(con)
        con.execute(
            "INSERT INTO meta(key,value) VALUES('seeded',?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (now(),),
        )
        con.commit()
        return _counts(con)
    finally:
        con.close()


def auto_backup(keep: int = 20) -> Path | None:
    """每天首次启动时自动热备份一份数据库（data/backups/app_auto_YYYYMMDD.db），
    自动备份只保留最近 keep 份，不动手动备份文件。失败时安静跳过，不影响启动。"""
    backups = DATA_DIR / "backups"
    target = backups / f"app_auto_{datetime.now().strftime('%Y%m%d')}.db"
    try:
        if not DB_PATH.exists() or target.exists():
            return None
        backups.mkdir(parents=True, exist_ok=True)
        src = sqlite3.connect(DB_PATH, timeout=10)
        dst = sqlite3.connect(target, timeout=10)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        autos = sorted(backups.glob("app_auto_*.db"))
        for old in autos[:-max(1, keep)]:
            try:
                old.unlink(missing_ok=True)
            except OSError:
                pass
        return target
    except Exception:  # noqa: BLE001
        try:
            if target.exists():
                target.unlink()
        except OSError:
            pass
        return None


def _seed_hash() -> str:
    try:
        return hashlib.sha256(SEED_FILE.read_bytes()).hexdigest()[:16]
    except Exception:  # noqa: BLE001
        return ""


def _cleanup_orphans(con: sqlite3.Connection) -> None:
    """清理题目已不存在的答案 / 复盘 / 录音记录，并删除对应磁盘录音文件。"""
    con.execute("DELETE FROM reports WHERE question_id IS NOT NULL "
                "AND question_id NOT IN (SELECT id FROM questions)")
    con.execute("DELETE FROM answers WHERE question_id NOT IN (SELECT id FROM questions)")
    orphan_audio = [r["path"] for r in con.execute(
        "SELECT path FROM recordings WHERE question_id IS NOT NULL "
        "AND question_id NOT IN (SELECT id FROM questions)"
    ).fetchall()]
    con.execute("DELETE FROM recordings WHERE question_id IS NOT NULL "
                "AND question_id NOT IN (SELECT id FROM questions)")
    con.execute("DELETE FROM favorites WHERE question_id NOT IN (SELECT id FROM questions)")
    con.commit()
    _remove_audio_files(orphan_audio)


def _counts(con: sqlite3.Connection) -> dict:
    t = con.execute("SELECT COUNT(*) c FROM topics").fetchone()["c"]
    q = con.execute("SELECT COUNT(*) c FROM questions").fetchone()["c"]
    u = con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]
    return {"topics": t, "questions": q, "users": u}


def _seed(con: sqlite3.Connection) -> dict:
    seed = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    con.execute("DELETE FROM topics WHERE user_id=0")
    con.execute("DELETE FROM questions WHERE topic_id NOT IN (SELECT id FROM topics)")

    for part, key in ((1, "part1"), (2, "part2"), (3, "part3")):
        for i, topic in enumerate(seed[key]):
            con.execute(
                "INSERT OR REPLACE INTO topics(id,part,seq,name,name_en,cue,bullets,sample,user_id) "
                "VALUES(?,?,?,?,?,?,?,?,0)",
                (
                    topic["id"], part, i, topic["name"], topic.get("en"),
                    topic.get("cue"),
                    json.dumps(topic.get("bullets") or [], ensure_ascii=False),
                    topic.get("a"),
                ),
            )
            if part == 2:
                con.execute(
                    "INSERT OR REPLACE INTO questions(id,topic_id,seq,q_zh,q_en,sample,logic) VALUES(?,?,?,?,?,?,?)",
                    (topic["id"] + "#0", topic["id"], 0, topic.get("cue") or topic["name"],
                     "You should say: " + " / ".join(topic.get("bullets") or []),
                     topic.get("a"), "故事线：开场定位 → 背景 → 核心细节 → 感受与转折 → 收尾升华"),
                )
            else:
                for j, q in enumerate(topic.get("qs") or []):
                    con.execute(
                        "INSERT OR REPLACE INTO questions(id,topic_id,seq,q_zh,q_en,sample,logic) VALUES(?,?,?,?,?,?,?)",
                        (f'{topic["id"]}#{j}', topic["id"], j, q["zh"], q.get("en"), q.get("a"), None),
                    )

    con.commit()
    return _counts(con)


# ---------------- 用户 ----------------
def create_user(name: str) -> dict:
    name = (name or "").strip()
    if not name:
        raise ValueError("名字不能为空")
    with _lock, session() as con:
        exists = con.execute("SELECT id FROM users WHERE name=?", (name,)).fetchone()
        if exists:
            raise ValueError("这个名字已经有人用了")
        cur = con.execute(
            "INSERT INTO users(name,profile,created_at,last_active) VALUES(?,?,?,?)",
            (name[:20], json.dumps(PROFILE_DEFAULT, ensure_ascii=False), now(), now()),
        )
        return {"id": int(cur.lastrowid), "name": name[:20], "profile": dict(PROFILE_DEFAULT)}


def rename_user(uid: int, name: str) -> dict:
    name = (name or "").strip()
    if not name:
        raise ValueError("名字不能为空")
    name = name[:20]
    with _lock, session() as con:
        row = con.execute("SELECT id FROM users WHERE id=?", (uid,)).fetchone()
        if not row:
            raise ValueError("用户不存在")
        dup = con.execute("SELECT id FROM users WHERE name=? AND id<>?", (name, uid)).fetchone()
        if dup:
            raise ValueError("这个名字已经有人用了")
        con.execute("UPDATE users SET name=? WHERE id=?", (name, uid))
    return {"id": uid, "name": name}


def users() -> list[dict]:
    con = connect()
    try:
        rows = con.execute("SELECT * FROM users ORDER BY id").fetchall()
        out = []
        for r in rows:
            uid = r["id"]
            ans = con.execute("SELECT COUNT(*) c FROM answers WHERE user_id=?", (uid,)).fetchone()["c"]
            rep = con.execute("SELECT COUNT(*) c FROM reports WHERE user_id=?", (uid,)).fetchone()["c"]
            last = con.execute(
                "SELECT MAX(created_at) m FROM reports WHERE user_id=?", (uid,)
            ).fetchone()["m"]
            out.append({
                "id": uid, "name": r["name"],
                "created_at": r["created_at"], "last_active": last or r["last_active"],
                "answered": ans, "reports": rep,
            })
        return out
    finally:
        con.close()


def get_user(uid: int) -> dict | None:
    con = connect()
    try:
        row = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        return dict(row) if row else None
    finally:
        con.close()


def touch_user(uid: int) -> None:
    with _lock, session() as con:
        con.execute("UPDATE users SET last_active=? WHERE id=?", (now(), uid))


def delete_user(uid: int) -> bool:
    con = connect()
    try:
        row = con.execute("SELECT id FROM users WHERE id=?", (uid,)).fetchone()
        if not row:
            return False
        total = con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]
        if total <= 1:
            raise ValueError("至少要留一个用户")
        paths = [r["path"] for r in con.execute(
            "SELECT path FROM recordings WHERE user_id=?", (uid,)
        ).fetchall()]
    finally:
        con.close()

    with _lock, session() as con:
        tids = [r["id"] for r in con.execute(
            "SELECT id FROM topics WHERE user_id=?", (uid,)
        ).fetchall()]
        for tid in tids:
            con.execute("DELETE FROM questions WHERE topic_id=?", (tid,))
            con.execute("DELETE FROM topics WHERE id=?", (tid,))
        con.execute("DELETE FROM answers WHERE user_id=?", (uid,))
        con.execute("DELETE FROM reports WHERE user_id=?", (uid,))
        con.execute("DELETE FROM recordings WHERE user_id=?", (uid,))
        con.execute("DELETE FROM favorites WHERE user_id=?", (uid,))
        con.execute("DELETE FROM phrases WHERE user_id=?", (uid,))
        con.execute("DELETE FROM mock_exams WHERE user_id=?", (uid,))
        con.execute("DELETE FROM ai WHERE user_id=?", (uid,))
        con.execute("DELETE FROM users WHERE id=?", (uid,))

    _remove_audio_files(paths)
    return True


def clear_practice_data(uid: int) -> dict:
    """清空某个用户的练习记录，保留账号、设置、AI 配置与自建题库（v3.13）。"""
    con = connect()
    try:
        paths = [r["path"] for r in con.execute(
            "SELECT path FROM recordings WHERE user_id=?", (uid,)
        ).fetchall()]
    finally:
        con.close()
    with _lock, session() as con:
        counts = {}
        for table, key in (("answers", "answers"), ("reports", "reports"), ("recordings", "recordings"),
                           ("favorites", "favorites"), ("phrases", "phrases"), ("mock_exams", "mocks")):
            cur = con.execute(f"DELETE FROM {table} WHERE user_id=?", (uid,))
            counts[key] = max(0, int(cur.rowcount if cur.rowcount is not None else 0))
    _remove_audio_files(paths)
    return counts


# ---------------- 读 ----------------
def topics(part: int | None = None, uid: int | None = None) -> list[dict]:
    con = connect()
    try:
        where, args = [], []
        if part:
            where.append("part=?")
            args.append(part)
        if uid is not None:
            where.append("(user_id=0 OR user_id=?)")
            args.append(uid)
        sql = "SELECT * FROM topics" + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY part, seq"
        rows = con.execute(sql, tuple(args)).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["bullets"] = json.loads(d.get("bullets") or "[]")
            out.append(d)
        return out
    finally:
        con.close()


def questions_of(topic_id: str) -> list[dict]:
    con = connect()
    try:
        rows = con.execute(
            "SELECT * FROM questions WHERE topic_id=? ORDER BY seq", (topic_id,)
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        con.close()


def questions_by_topic() -> dict[str, list[dict]]:
    """一次查询取出全部题目并按 topic_id 分组（导出全题库用，避免 538 次开连接 N+1）。"""
    con = connect()
    try:
        rows = con.execute("SELECT * FROM questions ORDER BY topic_id, seq").fetchall()
        out: dict[str, list[dict]] = {}
        for r in rows:
            d = dict(r)
            out.setdefault(d["topic_id"], []).append(d)
        return out
    finally:
        con.close()


def question(question_id: str) -> dict | None:
    con = connect()
    try:
        row = con.execute("SELECT * FROM questions WHERE id=?", (question_id,)).fetchone()
        return dict(row) if row else None
    finally:
        con.close()


def all_answers(uid: int) -> dict[str, dict]:
    con = connect()
    try:
        rows = con.execute("SELECT * FROM answers WHERE user_id=?", (uid,)).fetchall()
        return {
            r["question_id"]: {
                "content": r["content"], "words": r["words"], "updated_at": r["updated_at"]
            }
            for r in rows
        }
    finally:
        con.close()


def set_report_payload(uid: int, report_id: int, payload: dict) -> bool:
    """只更新属于该用户的某条复盘 payload（历史详情补存考官追问用）。"""
    with _lock, session() as con:
        cur = con.execute("UPDATE reports SET payload=? WHERE id=? AND user_id=?",
                          (json.dumps(payload, ensure_ascii=False), report_id, uid))
        return cur.rowcount > 0


def get_report(uid: int, report_id: int) -> dict | None:
    con = connect()
    try:
        row = con.execute(
            "SELECT * FROM reports WHERE id=? AND user_id=?", (report_id, uid)
        ).fetchone()
        return dict(row) if row else None
    finally:
        con.close()


def all_reports(uid: int, limit: int = 200) -> list[dict]:
    con = connect()
    try:
        rows = con.execute(
            "SELECT id,question_id,total,created_at FROM reports WHERE user_id=? "
            "ORDER BY id DESC LIMIT ?", (uid, limit)
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        con.close()


def all_reports_full(uid: int, limit: int = 2000) -> list[dict]:
    """备份用：带完整转写与 payload，按时间从旧到新返回。"""
    con = connect()
    try:
        rows = con.execute(
            "SELECT id,question_id,transcript,total,payload,created_at FROM reports "
            "WHERE user_id=? ORDER BY id DESC LIMIT ?", (uid, limit)
        ).fetchall()
        out = []
        for r in reversed(rows):
            d = dict(r)
            raw = d.pop("payload", None)
            try:
                payload = json.loads(raw) if raw else {}
            except (TypeError, ValueError):
                payload = {}
            d["payload"] = payload if isinstance(payload, dict) else {}
            out.append(d)
        return out
    finally:
        con.close()


# ---------------- 写 ----------------
def save_answer(uid: int, question_id: str, content: str) -> dict:
    words = count_words(content)
    with _lock, session() as con:
        con.execute(
            "INSERT INTO answers(user_id,question_id,content,words,updated_at) VALUES(?,?,?,?,?) "
            "ON CONFLICT(user_id,question_id) DO UPDATE SET content=excluded.content,"
            "words=excluded.words,updated_at=excluded.updated_at",
            (uid, question_id, content, words, now()),
        )
    return {"ok": True, "question_id": question_id, "words": words}


def delete_answer(uid: int, question_id: str) -> dict:
    with _lock, session() as con:
        con.execute("DELETE FROM answers WHERE user_id=? AND question_id=?", (uid, question_id))
    return {"ok": True}


def save_report(uid: int, question_id: str | None, transcript: str, payload: dict) -> int:
    with _lock, session() as con:
        cur = con.execute(
            "INSERT INTO reports(user_id,question_id,transcript,total,payload,created_at) "
            "VALUES(?,?,?,?,?,?)",
            (
                uid, question_id, transcript, payload.get("total"),
                json.dumps(payload, ensure_ascii=False), now(),
            ),
        )
        con.execute("UPDATE users SET last_active=? WHERE id=?", (now(), uid))
        return int(cur.lastrowid)


def import_reports(uid: int, rows: list[dict]) -> int:
    """从备份恢复历史复盘：新版备份带完整转写和 payload，旧版只有总分也能恢复。"""
    n = 0
    with _lock, session() as con:
        for r in rows or []:
            try:
                if not isinstance(r, dict):
                    continue
                qid = r.get("question_id")
                total = r.get("total")
                if total is None:
                    continue
                try:
                    total_f = round(max(0.0, min(9.0, float(total))), 1)
                except (TypeError, ValueError):
                    continue
                if qid is not None:
                    if not con.execute("SELECT 1 FROM questions WHERE id=?", (qid,)).fetchone():
                        continue
                created = r.get("created_at") or now()
                if not isinstance(created, str):
                    created = now()
                dup = con.execute(
                    "SELECT id FROM reports WHERE user_id=? AND question_id IS ? AND total=? AND created_at=?",
                    (uid, qid, total_f, created),
                ).fetchone()
                if dup:
                    continue
                payload = r.get("payload")
                if isinstance(payload, str):
                    try:
                        payload = json.loads(payload)
                    except ValueError:
                        payload = {}
                if not isinstance(payload, dict):
                    payload = {}
                payload = dict(payload)
                # 录音文件不在备份里，丢掉旧的 recording_id，防止恢复后串到别人的录音
                payload.pop("recording_id", None)
                payload["total"] = total_f
                if not payload.get("dims") and not payload.get("from_backup"):
                    payload["from_backup"] = True
                transcript = r.get("transcript") if isinstance(r.get("transcript"), str) else ""
                con.execute(
                    "INSERT INTO reports(user_id,question_id,transcript,total,payload,created_at) "
                    "VALUES(?,?,?,?,?,?)",
                    (uid, qid, transcript[:16000], total_f,
                     json.dumps(payload, ensure_ascii=False), created),
                )
                n += 1
            except Exception:  # noqa: BLE001
                continue
    return n


def get_recording(uid: int, recording_id: int) -> dict | None:
    con = connect()
    try:
        row = con.execute(
            "SELECT * FROM recordings WHERE id=? AND user_id=?", (recording_id, uid)
        ).fetchone()
        return dict(row) if row else None
    finally:
        con.close()


def save_recording(uid: int, question_id: str | None, path: str, size: int, transcript: str | None) -> int:
    """path 建议存 AUDIO_DIR 下的相对文件名，整个文件夹迁移后也能找到并清理。"""
    with _lock, session() as con:
        cur = con.execute(
            "INSERT INTO recordings(user_id,question_id,path,bytes,transcript,created_at) "
            "VALUES(?,?,?,?,?,?)",
            (uid, question_id, path, size, transcript, now()),
        )
        return int(cur.lastrowid)


def stats(uid: int) -> dict:
    con = connect()
    try:
        out = {}
        for part in (1, 2, 3):
            total = con.execute(
                "SELECT COUNT(*) c FROM topics WHERE part=? AND (user_id=0 OR user_id=?)",
                (part, uid),
            ).fetchone()["c"]
            qstats = con.execute(
                "SELECT COUNT(*) total,"
                " SUM(CASE WHEN a.question_id IS NOT NULL THEN 1 ELSE 0 END) done "
                "FROM questions q JOIN topics t ON t.id=q.topic_id "
                "LEFT JOIN answers a ON a.question_id=q.id AND a.user_id=? "
                "WHERE t.part=? AND (t.user_id=0 OR t.user_id=?)",
                (uid, part, uid),
            ).fetchone()
            out[f"part{part}"] = {
                "topics": total,
                "questions": qstats["total"] or 0,
                "answered": qstats["done"] or 0,
            }
        # 今日进度 / 连续打卡 / 平均分：学习仪表盘用
        today = datetime.now().astimezone().date()
        today_s = today.isoformat()
        rows = con.execute(
            "SELECT id, question_id, total, created_at FROM reports WHERE user_id=? ORDER BY id", (uid,)
        ).fetchall()
        today_rows = [r for r in rows if (r["created_at"] or "")[:10] == today_s]
        dates = {(r["created_at"] or "")[:10] for r in rows if r["created_at"]}
        cursor = today if today_s in dates else today - timedelta(days=1)
        streak = 0
        while cursor.isoformat() in dates:
            streak += 1
            cursor -= timedelta(days=1)
        totals = [float(r["total"]) for r in rows if r["total"] is not None]
        out["reports"] = len(rows)
        out["today"] = len({r["question_id"] for r in today_rows if r["question_id"]})
        out["reviews_today"] = len(today_rows)
        # 今日已练清单（首页点「今天已练」看明细）：同一道题今天多次复盘只列 1 条，
        # total 取今天最后一次得分，reviews 记今天复盘次数
        today_items: dict[str, dict] = {}
        for r in rows:
            qid = r["question_id"]
            if not qid or (r["created_at"] or "")[:10] != today_s:
                continue
            it = today_items.get(qid)
            if it is None:
                it = {"question_id": qid, "total": r["total"], "reviews": 0,
                      "first_at": r["created_at"], "created_at": r["created_at"], "_rid": r["id"]}
                today_items[qid] = it
            it["reviews"] += 1
            it["total"] = r["total"]
            it["created_at"] = r["created_at"]
            it["_rid"] = r["id"]
        ordered = sorted(
            today_items.values(),
            key=lambda x: (x["created_at"] or "", x["_rid"]),
            reverse=True,
        )
        for it in ordered:
            it.pop("_rid", None)
        out["today_items"] = ordered
        out["streak"] = streak
        out["avg_total"] = round(sum(totals) / len(totals), 1) if totals else None
        out["last_report_at"] = max((r["created_at"] for r in rows if r["created_at"]), default=None)

        # 最近 7 天练习趋势（旧 -> 新）：每天去重已练题数 + 复盘次数
        by_day: dict[str, dict] = {}
        for r in rows:
            ds = (r["created_at"] or "")[:10]
            if not ds:
                continue
            info = by_day.setdefault(ds, {"qids": set(), "reviews": 0})
            if r["question_id"]:
                info["qids"].add(r["question_id"])
            info["reviews"] += 1
        weekday = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
        last7 = []
        for i in range(6, -1, -1):
            ds = (today - timedelta(days=i)).isoformat()
            info = by_day.get(ds, {"qids": set(), "reviews": 0})
            last7.append({
                "date": ds,
                "label": weekday[datetime.fromisoformat(ds).weekday()],
                "is_today": i == 0,
                "count": len(info["qids"]),
                "reviews": info["reviews"],
            })
        out["last7"] = last7
        return out
    finally:
        con.close()


_PART_RE = re.compile(r"^(?:p|u\d+c)([123])-")


def question_part(qid: str | None) -> int:
    """从题目 id 判断属于 Part 1/2/3：内置题 p1-xx#0，自建题 u{uid}c{part}-xx#0。"""
    m = _PART_RE.match(qid or "")
    return int(m.group(1)) if m else 0


_DIM_ORDER = ("fluency", "lexical", "grammar", "structure")


def _dim_rank(name: str) -> int:
    low = (name or "").lower()
    for i, key in enumerate(_DIM_ORDER):
        if key in low:
            return i
    return 9


def progress(uid: int, target_band: float | None = None) -> dict:
    """学习报告：四维平均、最近成绩走势、三部分平均、最该重练的题（都基于当前用户自己的复盘）。"""
    con = connect()
    try:
        rows = con.execute(
            "SELECT id, question_id, total, payload, created_at FROM reports WHERE user_id=? ORDER BY id",
            (uid,),
        ).fetchall()
        answers_count = int(con.execute("SELECT COUNT(*) c FROM answers WHERE user_id=?", (uid,)).fetchone()["c"])
        phrases_count = int(con.execute("SELECT COUNT(*) c FROM phrases WHERE user_id=?", (uid,)).fetchone()["c"])
    finally:
        con.close()
    totals: list[float] = []
    trend: list[dict] = []
    by_part: dict[int, list[float]] = {1: [], 2: [], 3: []}
    dim_sum: dict[str, float] = {}
    dim_cnt: dict[str, int] = {}
    latest: dict[str, dict] = {}
    for r in rows:
        qid = r["question_id"] or ""
        tv: float | None = None
        if r["total"] is not None:
            try:
                tv = float(r["total"])
            except (TypeError, ValueError):
                tv = None
        try:
            payload = json.loads(r["payload"] or "{}")
        except Exception:  # noqa: BLE001
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
        dims: dict[str, float] = {}
        ds = payload.get("dims")
        if isinstance(ds, list):
            for d in ds:
                if not isinstance(d, dict):
                    continue
                name = str(d.get("name") or "").strip()
                try:
                    sv = float(d.get("score"))
                except (TypeError, ValueError):
                    continue
                if not name:
                    continue
                dims[name] = sv
                dim_sum[name] = dim_sum.get(name, 0.0) + sv
                dim_cnt[name] = dim_cnt.get(name, 0) + 1
        part = question_part(qid)
        if tv is not None:
            totals.append(tv)
            trend.append({"total": round(tv, 1), "created_at": r["created_at"], "question_id": qid, "part": part})
            if part in by_part:
                by_part[part].append(tv)
        if qid and tv is not None:
            latest[qid] = {"question_id": qid, "total": tv, "created_at": r["created_at"], "part": part, "dims": dims}

    dims_out = [
        {"name": n, "score": round(dim_sum[n] / dim_cnt[n], 1), "count": dim_cnt[n]}
        for n in sorted(dim_cnt, key=lambda x: (_dim_rank(x), x))
    ]
    weakest = min(dims_out, key=lambda x: x["score"]) if dims_out else None
    try:
        tgt = float(target_band) if target_band not in (None, "") else None
    except (TypeError, ValueError):
        tgt = None
    cutoff = tgt if (tgt and tgt > 0) else 6.5
    weak_all = sorted(latest.values(), key=lambda x: (x["total"], x["created_at"] or ""))
    weak = [w for w in weak_all if w["total"] < cutoff][:10]
    if len(weak) < 5:
        seen = {w["question_id"] for w in weak}
        for w in weak_all:
            if w["question_id"] in seen:
                continue
            weak.append(w)
            seen.add(w["question_id"])
            if len(weak) >= 5:
                break
    weak_out = [{
        "question_id": w["question_id"],
        "total": round(w["total"], 1),
        "created_at": w["created_at"],
        "part": w["part"],
        "gap": round(max(0.0, cutoff - w["total"]), 1),
    } for w in weak[:10]]

    # 最长连续打卡（徽章用；与当前 streak 不同，断签后历史最长仍保留）
    max_streak = 0
    run = 0
    prev_day = None
    for ds in sorted({(r["created_at"] or "")[:10] for r in rows if r["created_at"]}):
        try:
            day = date.fromisoformat(ds)
        except ValueError:
            continue
        run = run + 1 if (prev_day is not None and (day - prev_day).days == 1) else 1
        max_streak = max(max_streak, run)
        prev_day = day

    # 最近 12 周练习热力图（周一起始、按天去重已练题数分 0–4 级）
    today = datetime.now().astimezone().date()
    start = today - timedelta(days=today.weekday() + 7 * 11)
    day_map: dict[str, dict] = {}
    for r in rows:
        ds = (r["created_at"] or "")[:10]
        if not ds:
            continue
        info = day_map.setdefault(ds, {"qids": set(), "reviews": 0})
        if r["question_id"]:
            info["qids"].add(r["question_id"])
        info["reviews"] += 1
    heat_days = []
    for i in range((today - start).days + 1):
        ds = (start + timedelta(days=i)).isoformat()
        info = day_map.get(ds, {"qids": set(), "reviews": 0})
        cnt = len(info["qids"])
        level = 0 if cnt <= 0 else (1 if cnt == 1 else (2 if cnt == 2 else (3 if cnt <= 4 else 4)))
        heat_days.append({"date": ds, "count": cnt, "reviews": info["reviews"], "level": level})
    heatmap = {"start": start.isoformat(), "today": today.isoformat(), "weeks": 12, "days": heat_days}

    # 成就徽章（一次性解锁条件由历史数据推导；连续类用历史最长连续天数）
    max_total = max(totals) if totals else 0.0
    parts_done = sum(1 for p in (1, 2, 3) if by_part[p])
    specs = [
        ("first_review", "初次开口", "完成第 1 次口语复盘", "🎤", len(totals), 1, "次复盘"),
        ("reviews10", "小试牛刀", "累计完成 10 次复盘", "📝", len(totals), 10, "次复盘"),
        ("reviews50", "口语达人", "累计完成 50 次复盘", "🏅", len(totals), 50, "次复盘"),
        ("streak3", "三日不辍", "最长连续打卡 3 天", "🔥", max_streak, 3, "天"),
        ("streak7", "一周坚持", "最长连续打卡 7 天", "🌟", max_streak, 7, "天"),
        ("high7", "七分时刻", "单次复盘拿到 7.0 分", "🎯", round(max_total, 1), 7.0, "分"),
        ("target_hit", "达成目标", f"单次复盘达到目标分 {cutoff:.1f}", "🏆", round(max_total, 1), cutoff, "分"),
        ("all_parts", "三关全能", "Part 1 / 2 / 3 都有复盘记录", "🧭", parts_done, 3, "个部分"),
        ("answers10", "写下十题", "写下 10 道题的答案", "✍️", answers_count, 10, "题"),
        ("phrases10", "句子收藏家", "我的表达本收藏 10 句好句", "📒", phrases_count, 10, "句"),
    ]
    achievements = []
    for aid, name, desc, icon, pr, tg, unit in specs:
        unlocked = float(pr) >= float(tg) - 1e-9
        if unit == "分":
            text = f"{float(pr):.1f} / {float(tg):.1f} 分"
        else:
            text = f"{int(min(pr, tg))} / {int(tg)} {unit}"
        achievements.append({
            "id": aid, "name": name, "desc": desc, "icon": icon,
            "progress": pr, "target": tg, "unlocked": unlocked, "progress_text": text,
        })

    return {
        "reviews": len(rows),
        "graded": len(totals),
        "avg_total": round(sum(totals) / len(totals), 1) if totals else None,
        "best_total": round(max(totals), 1) if totals else None,
        "target_band": tgt,
        "dims": dims_out,
        "weakest_dim": weakest["name"] if weakest else None,
        "trend": trend[-12:],
        "by_part": [{"part": p, "reviews": len(v), "avg": round(sum(v) / len(v), 1) if v else None} for p, v in by_part.items()],
        "weak": weak_out,
        "weak_cutoff": cutoff,
        "practiced": len(latest),
        "max_streak": max_streak,
        "heatmap": heatmap,
        "achievements": achievements,
        "answers_count": answers_count,
        "phrases_count": phrases_count,
    }


# ---------------- 全真模考记录 ----------------
MAX_MOCKS = 100


def _mock_row(row: sqlite3.Row) -> dict:
    try:
        payload = json.loads(row["payload"] or "{}")
    except Exception:  # noqa: BLE001
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    items = payload.get("items") if isinstance(payload.get("items"), list) else []
    part_avg = payload.get("part_avg") if isinstance(payload.get("part_avg"), dict) else {}
    return {
        "id": int(row["id"]),
        "avg": row["avg"],
        "done": int(row["done"] or 0),
        "total": int(row["total"] or 0),
        "part_avg": {str(k): v for k, v in part_avg.items() if str(k) in ("1", "2", "3")},
        "items": [x for x in items if isinstance(x, dict)][:12],
        "created_at": row["created_at"] or "",
    }


def add_mock(uid: int, data: dict) -> dict:
    """保存一次全真模考记录，每个用户只保留最近 MAX_MOCKS 次。"""
    payload = {"items": data.get("items") or [], "part_avg": data.get("part_avg") or {}}
    with _lock, session() as con:
        cur = con.execute(
            "INSERT INTO mock_exams(user_id, avg, done, total, payload, created_at) VALUES(?,?,?,?,?,?)",
            (uid, data.get("avg"), int(data.get("done") or 0), int(data.get("total") or 0),
             json.dumps(payload, ensure_ascii=False), now()),
        )
        mid = int(cur.lastrowid)
        rows = con.execute("SELECT id FROM mock_exams WHERE user_id=? ORDER BY id DESC", (uid,)).fetchall()
        for r in rows[MAX_MOCKS:]:
            con.execute("DELETE FROM mock_exams WHERE id=?", (r["id"],))
        row = con.execute("SELECT * FROM mock_exams WHERE id=?", (mid,)).fetchone()
        return _mock_row(row)


def list_mocks(uid: int, limit: int = 50) -> list[dict]:
    """最近的全真模考记录，新的在前。"""
    limit = max(1, min(200, int(limit or 50)))
    con = connect()
    try:
        rows = con.execute(
            "SELECT * FROM mock_exams WHERE user_id=? ORDER BY id DESC LIMIT ?", (uid, limit)
        ).fetchall()
        return [_mock_row(r) for r in rows]
    finally:
        con.close()


def get_mock(uid: int, mid: int) -> dict | None:
    con = connect()
    try:
        row = con.execute("SELECT * FROM mock_exams WHERE id=? AND user_id=?", (mid, uid)).fetchone()
        return _mock_row(row) if row else None
    finally:
        con.close()


def delete_mock(uid: int, mid: int) -> bool:
    with _lock, session() as con:
        cur = con.execute("DELETE FROM mock_exams WHERE id=? AND user_id=?", (mid, uid))
        return cur.rowcount > 0


def import_mocks(uid: int, items: list) -> int:
    """从备份恢复模考记录：按 (created_at, avg, total) 去重，最多保留 MAX_MOCKS 条。"""
    added = 0
    with _lock, session() as con:
        for it in items or []:
            if not isinstance(it, dict):
                continue
            try:
                avg = round(float(it.get("avg")), 1)
            except (TypeError, ValueError):
                continue
            if avg != avg:
                continue
            avg = max(0.0, min(9.0, avg))
            try:
                total = int(it.get("total") or 0)
                done = int(it.get("done") or 0)
            except (TypeError, ValueError):
                continue
            if total < 1 or total > 20 or done < 0 or done > total:
                continue
            created = it.get("created_at") if isinstance(it.get("created_at"), str) and it.get("created_at") else now()
            dup = con.execute(
                "SELECT id FROM mock_exams WHERE user_id=? AND created_at=? AND avg IS ? AND total=?",
                (uid, created, avg, total),
            ).fetchone()
            if dup:
                continue
            payload = {
                "items": it.get("items") if isinstance(it.get("items"), list) else [],
                "part_avg": it.get("part_avg") if isinstance(it.get("part_avg"), dict) else {},
            }
            con.execute(
                "INSERT INTO mock_exams(user_id, avg, done, total, payload, created_at) VALUES(?,?,?,?,?,?)",
                (uid, avg, done, total, json.dumps(payload, ensure_ascii=False), created),
            )
            added += 1
        rows = con.execute("SELECT id FROM mock_exams WHERE user_id=? ORDER BY id DESC", (uid,)).fetchall()
        for r in rows[MAX_MOCKS:]:
            con.execute("DELETE FROM mock_exams WHERE id=?", (r["id"],))
    return added


# ---------------- 每个用户自己的 AI 配置 ----------------
def get_ai(uid: int) -> str | None:
    con = connect()
    try:
        row = con.execute("SELECT data FROM ai WHERE user_id=?", (uid,)).fetchone()
        return row["data"] if row else None
    finally:
        con.close()


def save_ai(uid: int, payload: str) -> None:
    with _lock, session() as con:
        con.execute(
            "INSERT INTO ai(user_id,data) VALUES(?,?) "
            "ON CONFLICT(user_id) DO UPDATE SET data=excluded.data",
            (uid, payload),
        )


def totals() -> dict:
    """整库概况（不分用户），给 health 用。"""
    con = connect()
    try:
        out = {}
        for part in (1, 2, 3):
            t = con.execute("SELECT COUNT(*) c FROM topics WHERE part=?", (part,)).fetchone()["c"]
            q = con.execute(
                "SELECT COUNT(*) c FROM questions q JOIN topics t ON t.id=q.topic_id WHERE t.part=?",
                (part,),
            ).fetchone()["c"]
            a = con.execute(
                "SELECT COUNT(DISTINCT a.question_id) c FROM answers a "
                "JOIN questions q ON q.id=a.question_id "
                "JOIN topics t ON t.id=q.topic_id WHERE t.part=?",
                (part,),
            ).fetchone()["c"]
            out[f"part{part}"] = {"topics": t, "questions": q, "answered": a}
        out["reports"] = con.execute("SELECT COUNT(*) c FROM reports").fetchone()["c"]
        out["users"] = con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]
        return out
    finally:
        con.close()


def export_rows(table: str) -> Iterable[dict]:
    con = connect()
    try:
        for row in con.execute(f"SELECT * FROM {table}"):
            yield dict(row)
    finally:
        con.close()


# ---------------- 用户设置 ----------------
def get_profile(uid: int) -> dict:
    con = connect()
    try:
        row = con.execute("SELECT profile FROM users WHERE id=?", (uid,)).fetchone()
    finally:
        con.close()
    data = dict(PROFILE_DEFAULT)
    data["nav_names"] = dict(PROFILE_DEFAULT["nav_names"])
    data["voice"] = dict(PROFILE_DEFAULT["voice"])
    data["topic_marks"] = {k: list(v) for k, v in PROFILE_DEFAULT["topic_marks"].items()}
    if row and row["profile"]:
        try:
            data.update(json.loads(row["profile"]))
        except Exception:  # noqa: BLE001
            pass
    tm = data.get("topic_marks") if isinstance(data.get("topic_marks"), dict) else {}
    data["topic_marks"] = {
        k: [x.strip() for x in (tm.get(k) or []) if isinstance(x, str) and x.strip()][:800]
        for k in ("weak", "new", "keep")
    }
    return data


def save_profile(uid: int, patch: dict) -> dict:
    data = get_profile(uid)
    for key in PROF_KEYS:
        if key in patch and patch[key] is not None:
            data[key] = patch[key]
    with _lock, session() as con:
        con.execute("UPDATE users SET profile=? WHERE id=?",
                    (json.dumps(data, ensure_ascii=False), uid))
    return data


# ---------------- 重点题收藏 ----------------
def favorites(uid: int) -> list[str]:
    con = connect()
    try:
        rows = con.execute(
            "SELECT question_id FROM favorites WHERE user_id=? ORDER BY created_at, question_id", (uid,)
        ).fetchall()
        return [r["question_id"] for r in rows]
    finally:
        con.close()


def add_favorite(uid: int, question_id: str) -> None:
    with _lock, session() as con:
        con.execute(
            "INSERT OR IGNORE INTO favorites(user_id,question_id,created_at) VALUES(?,?,?)",
            (uid, question_id, now()),
        )


def remove_favorite(uid: int, question_id: str) -> None:
    with _lock, session() as con:
        con.execute("DELETE FROM favorites WHERE user_id=? AND question_id=?", (uid, question_id))


# ---------------- 我的表达本（收藏好句 / 句型） ----------------
MAX_PHRASES = 500


def _phrase_row(row: sqlite3.Row) -> dict:
    return {"id": int(row["id"]), "text": row["text"], "source": row["source"] or "", "created_at": row["created_at"] or ""}


def list_phrases(uid: int) -> list[dict]:
    con = connect()
    try:
        rows = con.execute(
            "SELECT id, text, source, created_at FROM phrases WHERE user_id=? ORDER BY id DESC", (uid,)
        ).fetchall()
        return [_phrase_row(r) for r in rows]
    finally:
        con.close()


def add_phrase(uid: int, text: str, source: str = "") -> dict:
    """收藏一条好句：同一用户下文字相同不重复收藏；满 500 条返回 full=True。"""
    text = " ".join(str(text or "").split())[:1200].strip()
    source = " ".join(str(source or "").split())[:40]
    if not text:
        return {"item": None, "existed": False, "full": False}
    with _lock, session() as con:
        row = con.execute(
            "SELECT id, text, source, created_at FROM phrases WHERE user_id=? AND text=?", (uid, text)
        ).fetchone()
        if row:
            return {"item": _phrase_row(row), "existed": True, "full": False}
        count = con.execute("SELECT COUNT(*) c FROM phrases WHERE user_id=?", (uid,)).fetchone()["c"]
        if count >= MAX_PHRASES:
            return {"item": None, "existed": False, "full": True}
        cur = con.execute(
            "INSERT INTO phrases(user_id, text, source, created_at) VALUES(?,?,?,?)",
            (uid, text, source, now()),
        )
        row = con.execute(
            "SELECT id, text, source, created_at FROM phrases WHERE id=?", (int(cur.lastrowid),)
        ).fetchone()
        return {"item": _phrase_row(row), "existed": False, "full": False}


def delete_phrase(uid: int, pid: int) -> bool:
    with _lock, session() as con:
        cur = con.execute("DELETE FROM phrases WHERE id=? AND user_id=?", (pid, uid))
        return cur.rowcount > 0


def import_phrases(uid: int, items: list) -> int:
    """从备份恢复表达本：接受 {text, source} 或纯字符串，按文字去重，最多 500 条。"""
    added = 0
    with _lock, session() as con:
        count = con.execute("SELECT COUNT(*) c FROM phrases WHERE user_id=?", (uid,)).fetchone()["c"]
        for it in items or []:
            if isinstance(it, str):
                text, source = it, ""
            elif isinstance(it, dict):
                text = it.get("text") or ""
                source = str(it.get("source") or "")
            else:
                continue
            text = " ".join(str(text).split())[:1200].strip()
            if not text or count >= MAX_PHRASES:
                continue
            if con.execute("SELECT 1 FROM phrases WHERE user_id=? AND text=?", (uid, text)).fetchone():
                continue
            con.execute(
                "INSERT INTO phrases(user_id, text, source, created_at) VALUES(?,?,?,?)",
                (uid, text, " ".join(source.split())[:40], now()),
            )
            count += 1
            added += 1
    return added


# ---------------- 自定义题库 ----------------
def custom_topic_id(con: sqlite3.Connection, part: int, uid: int) -> str:
    prefix = f"u{uid}c{part}-"
    rows = con.execute("SELECT id FROM topics WHERE id LIKE ?", (prefix + "%",)).fetchall()
    used = set()
    for r in rows:
        try:
            used.add(int(r["id"].split("-", 1)[1]))
        except Exception:  # noqa: BLE001
            pass
    n = 1
    while n in used:
        n += 1
    return f"{prefix}{n:02d}"


def add_topics(uid: int, items: list[dict]) -> dict:
    added = []
    with _lock, session() as con:
        for item in items:
            part = int(item["part"])
            tid = custom_topic_id(con, part, uid)
            seq = con.execute(
                "SELECT COALESCE(MAX(seq),-1)+1 s FROM topics WHERE part=?", (part,)
            ).fetchone()["s"]
            con.execute(
                "INSERT INTO topics(id,part,seq,name,name_en,cue,bullets,sample,user_id) "
                "VALUES(?,?,?,?,?,?,?,?,?)",
                (
                    tid, part, seq, item["name"], item.get("en"),
                    item.get("cue"),
                    json.dumps(item.get("bullets") or [], ensure_ascii=False),
                    item.get("sample"), uid,
                ),
            )
            qs = item.get("questions") or []
            if part == 2 and not qs:
                qs = [{
                    "zh": item.get("cue") or item["name"],
                    "en": "You should say: " + " / ".join(item.get("bullets") or []),
                    "sample": item.get("sample"),
                }]
            for j, q in enumerate(qs):
                con.execute(
                    "INSERT INTO questions(id,topic_id,seq,q_zh,q_en,sample,logic) VALUES(?,?,?,?,?,?,?)",
                    (f"{tid}#{j}", tid, j, q["zh"], q.get("en"), q.get("sample") or q.get("a"), q.get("logic")),
                )
            added.append({"id": tid, "part": part, "name": item["name"], "questions": len(qs)})
    return {"added": added, "count": len(added)}


def delete_topic(uid: int, topic_id: str) -> bool:
    with _lock, session() as con:
        row = con.execute(
            "SELECT id FROM topics WHERE id=? AND user_id=?", (topic_id, uid)
        ).fetchone()
        if not row:
            return False
        qids = [r["id"] for r in con.execute(
            "SELECT id FROM questions WHERE topic_id=?", (topic_id,)
        ).fetchall()]
        paths = [r["path"] for r in con.execute(
            "SELECT path FROM recordings WHERE user_id=? AND question_id LIKE ?",
            (uid, topic_id + "#%"),
        ).fetchall()]
        for qid in qids:
            con.execute("DELETE FROM reports WHERE user_id=? AND question_id=?", (uid, qid))
            con.execute("DELETE FROM recordings WHERE user_id=? AND question_id=?", (uid, qid))
        con.execute("DELETE FROM answers WHERE user_id=? AND question_id LIKE ?", (uid, topic_id + "#%"))
        con.execute("DELETE FROM favorites WHERE user_id=? AND question_id LIKE ?", (uid, topic_id + "#%"))
        con.execute("DELETE FROM questions WHERE topic_id=?", (topic_id,))
        con.execute("DELETE FROM topics WHERE id=?", (topic_id,))
    # 事务提交后再删磁盘录音，避免回滚后文件已经没了
    _remove_audio_files(paths)
    return True


def custom_topics(uid: int) -> list[dict]:
    con = connect()
    try:
        rows = con.execute(
            "SELECT * FROM topics WHERE user_id=? ORDER BY part, seq", (uid,)
        ).fetchall()
        out = []
        for r in rows:
            t = dict(r)
            t["bullets"] = json.loads(t.get("bullets") or "[]")
            t["questions"] = [dict(q) for q in con.execute(
                "SELECT * FROM questions WHERE topic_id=? ORDER BY seq", (t["id"],)
            ).fetchall()]
            out.append(t)
        return out
    finally:
        con.close()
