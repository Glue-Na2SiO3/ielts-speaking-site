"""慢慢说 · 后端入口（FastAPI + SQLite）。

启动：
    .venv\\Scripts\\python.exe -m uvicorn server.main:app --reload --port 8000
或：
    .venv\\Scripts\\python.exe -m server.main
"""
from __future__ import annotations

import json
import mimetypes
import shutil
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from . import aiconf, db, scoring
from .config import AUDIO_DIR, WEB_DIR, settings
from .textutil import count_words, plain_text

MAX_AUDIO_BYTES = 25 * 1024 * 1024


@asynccontextmanager
async def lifespan(_app: FastAPI):
    counts = db.init_db()
    auto_bk = db.auto_backup()
    cfg = aiconf.load()
    print(f"[db] 题库已就绪：{counts['topics']} 个主题 / {counts['questions']} 道题", flush=True)
    if auto_bk:
        print(f"[backup] 今日自动备份已生成：data/backups/{auto_bk.name}", flush=True)
    print(f"[llm] {cfg['provider']} / {cfg['model']} " +
          ("已启用" if aiconf.llm_ready(cfg) else "未填密钥，复盘走本地规则引擎"), flush=True)
    print(f"[asr] {'已启用 ' + cfg['asr_model'] if aiconf.asr_ready(cfg) else '未启用，录音只保存不转写'}",
          flush=True)
    yield


app = FastAPI(title="慢慢说 · 雅思口语练习", version="3.52.0", lifespan=lifespan)

app.add_middleware(GZipMiddleware, minimum_size=800)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request, call_next):
    """基础安全响应头；接口数据一律不缓存。"""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    path = request.url.path
    if path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    elif path in ("/", "/index.html"):
        # 入口页每次确认，保证能拿到最新 ?v= 版本号
        response.headers["Cache-Control"] = "no-cache"
    elif path in ("/data.js", "/app.js", "/styles.css", "/extras.js", "/offline_review.js"):
        # 带 ?v= 版本号的静态资源可以长缓存（一年、immutable）；无版本号仍每次确认，避免旧缓存
        if "v=" in (request.url.query or ""):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
    return response


def auth(x_access_token: str | None = Header(default=None, alias="X-Access-Token"),
         token: str | None = Query(default=None)):
    """设置了 ACCESS_TOKEN 才校验，本机自用可以不设。"""
    if not settings.access_token:
        return
    if (x_access_token or token) != settings.access_token:
        raise HTTPException(status_code=401, detail="访问口令不正确")


def current_user(x_user_id: str | None = Header(default=None, alias="X-User-Id")) -> int:
    """多用户：所有学习数据都挂在这个 id 下面。没选用户就明确报错，前端会弹登录。"""
    if not x_user_id:
        raise HTTPException(status_code=401, detail="还没选用户")
    try:
        uid = int(x_user_id)
    except ValueError:
        raise HTTPException(status_code=401, detail="用户 id 不对") from None
    if not db.get_user(uid):
        raise HTTPException(status_code=401, detail="这个用户已经不存在了")
    return uid


# ---------------- 用户 ----------------
class UserIn(BaseModel):
    name: str = Field(min_length=1, max_length=20)


@app.get("/api/users", dependencies=[Depends(auth)])
def list_users():
    return {"users": db.users()}


@app.post("/api/users", dependencies=[Depends(auth)])
def new_user(body: UserIn):
    try:
        user = db.create_user(body.name)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from None
    return {"ok": True, "user": user}


@app.patch("/api/users/{uid}", dependencies=[Depends(auth)])
def rename_user(uid: int, body: UserIn, me: int = Depends(current_user)):
    if uid != me:
        raise HTTPException(status_code=403, detail="只能改自己的名字")
    try:
        user = db.rename_user(uid, body.name)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from None
    return {"ok": True, "user": user}


@app.delete("/api/users/{uid}", dependencies=[Depends(auth)])
def remove_user(uid: int):
    try:
        done = db.delete_user(uid)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from None
    if not done:
        raise HTTPException(status_code=404, detail="用户不存在")
    return {"ok": True, "users": db.users()}


# ---------------- 基础 ----------------
@app.get("/api/health")
def health():
    cfg = aiconf.load()
    return {
        "ok": True,
        "version": app.version,
        "llm": {
            "enabled": aiconf.llm_ready(cfg),
            "model": cfg["model"] if aiconf.llm_ready(cfg) else None,
            "provider": cfg["provider"],
        },
        "asr": {
            "enabled": aiconf.asr_ready(cfg),
            "model": cfg["asr_model"] if aiconf.asr_ready(cfg) else None,
            "mode": "local" if cfg.get("asr_local") else ("cloud" if cfg.get("asr_enabled") else "off"),
            "local_installed": aiconf.local_asr_installed(),
        },
        "auth": bool(settings.access_token),
        "users": len(db.users()),
        "db": db.totals(),
    }


# ---------------- AI 设置（前端可改，存库，立即生效） ----------------
class AsrIn(BaseModel):
    enabled: bool = False
    local: bool = False
    base_url: str = ""
    model: str = "whisper-1"
    api_key: str | None = None


class AISettingIn(BaseModel):
    provider: str | None = None
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None
    asr: AsrIn | None = None


@app.get("/api/ai", dependencies=[Depends(auth)])
def ai_get(uid: int = Depends(current_user)):
    return {"providers": aiconf.PROVIDERS, "current": aiconf.public(uid)}


@app.put("/api/ai", dependencies=[Depends(auth)])
def ai_put(body: AISettingIn, uid: int = Depends(current_user)):
    patch: dict = {}
    for k in ("provider", "base_url", "model"):
        v = getattr(body, k)
        if v is not None:
            patch[k] = v.strip()
    # 密钥为空字符串表示“不修改”；要清空请用 DELETE
    if body.api_key:
        patch["api_key"] = body.api_key.strip()
    if body.asr is not None:
        patch["asr_enabled"] = body.asr.enabled
        patch["asr_local"] = body.asr.local
        patch["asr_base_url"] = (body.asr.base_url or "").strip()
        patch["asr_model"] = (body.asr.model or "whisper-1").strip()
        if body.asr.api_key:
            patch["asr_api_key"] = body.asr.api_key.strip()
    aiconf.save(uid, patch)
    return {"ok": True, "current": aiconf.public(uid)}


@app.delete("/api/ai/key", dependencies=[Depends(auth)])
def ai_clear_key(uid: int = Depends(current_user)):
    aiconf.clear_key(uid)
    return {"ok": True, "current": aiconf.public(uid)}


@app.post("/api/ai/test", dependencies=[Depends(auth)])
def ai_test(uid: int = Depends(current_user)):
    from . import llm as llm_mod

    started = time.time()
    try:
        info = llm_mod.ping(uid=uid)
    except Exception as e:  # noqa: BLE001
        return JSONResponse(
            status_code=200,
            content={"ok": False, "error": str(e)[:300],
                     "ms": int((time.time() - started) * 1000)},
        )
    return {"ok": True, "ms": int((time.time() - started) * 1000), **info}


@app.get("/api/state", dependencies=[Depends(auth)])
def state(uid: int = Depends(current_user)):
    """一次性拉全量状态，前端启动时灌进内存。"""
    user = db.get_user(uid)
    if user:
        try:
            user["profile"] = json.loads(user.get("profile") or "{}")
        except Exception:  # noqa: BLE001
            user["profile"] = {}
    return {
        "user": user,
        "answers": db.all_answers(uid),
        "reports": db.all_reports(uid, 50),
        "favorites": db.favorites(uid),
        "phrases": db.list_phrases(uid),
        "stats": db.stats(uid),
        "server": {"llm": aiconf.llm_ready(aiconf.load(uid)), "asr": aiconf.asr_ready(aiconf.load(uid))},
    }


@app.get("/api/stats", dependencies=[Depends(auth)])
def stats(uid: int = Depends(current_user)):
    return db.stats(uid)


@app.get("/api/progress", dependencies=[Depends(auth)])
def progress(uid: int = Depends(current_user)):
    """学习报告：四维平均、最近成绩走势、三部分平均、最该重练的题（只统计当前用户）。"""
    prof = db.get_profile(uid)
    return db.progress(uid, prof.get("target_band"))


# ---------------- 题库 ----------------
@app.get("/api/topics", dependencies=[Depends(auth)])
def topics(part: int | None = Query(default=None, ge=1, le=3),
           uid: int = Depends(current_user)):
    return {"topics": db.topics(part, uid)}


# ---------------- 用户设置 ----------------
NAV_NAME_KEYS = ("notes", "part1", "part2", "part3", "exp")
PROFILE_KEYS = ("exam_date", "target_band", "daily_goal", "theme", "nav_names", "voice", "scoring_strict", "auto_play", "review_mode", "topic_marks")
THEMES = ("warm", "forest", "ocean", "dusk")
REVIEW_MODES = ("full", "quick")   # full=完整评估报告，quick=轻练习快速点评
# 打分严格度：rule 评分整体偏移（宽松 +0.4 / 标准 0 / 严格 -0.4），大模型评分也会收到对应口吻提示
STRICT_LEVELS = ("lenient", "standard", "strict")
# 朗读音色：用浏览器自带语音合成（不花 token）；这里只记偏好，自动 / 美式 / 英式 / 澳式 / 加拿大 / 印度
VOICE_LANGS = ("auto", "en-US", "en-GB", "en-AU", "en-CA", "en-IN")
VOICE_DEFAULT = {"lang": "en-US", "rate": 0.92, "name": ""}


class ProfileIn(BaseModel):
    nickname: str | None = Field(default=None, max_length=40)
    exam_date: str | None = Field(default=None, max_length=20)
    target_band: float | None = Field(default=None, ge=0, le=9)
    daily_goal: int | None = Field(default=None, ge=0, le=50)
    theme: str | None = Field(default=None, max_length=16)
    nav_names: dict[str, str] | None = None
    voice: dict | None = None
    scoring_strict: str | None = Field(default=None, max_length=16)
    auto_play: bool | None = None
    review_mode: str | None = Field(default=None, max_length=16)
    topic_marks: dict | None = None


@app.get("/api/profile", dependencies=[Depends(auth)])
def get_profile(uid: int = Depends(current_user)):
    return {"profile": db.get_profile(uid), "user": db.get_user(uid)}


def _profile_patch(body: ProfileIn) -> dict:
    """只保留真正的设置字段，并校验考试日期格式。"""
    patch = body.dict(exclude_none=True)
    patch.pop("nickname", None)
    if "exam_date" in patch:
        raw = (patch["exam_date"] or "").strip()
        if raw:
            try:
                datetime.strptime(raw, "%Y-%m-%d")
            except ValueError:
                raise HTTPException(status_code=400, detail="考试日期要写成 2026-05-16 这种格式") from None
        patch["exam_date"] = raw
    if "theme" in patch:
        if patch["theme"] not in THEMES:
            raise HTTPException(status_code=400, detail="页面主题只能是 " + " / ".join(THEMES))
    if "nav_names" in patch:
        raw_names = patch["nav_names"] or {}
        clean: dict[str, str] = {}
        for key in NAV_NAME_KEYS:
            val = raw_names.get(key)
            if isinstance(val, str):
                val = " ".join(val.split())[:12]
                if val:
                    clean[key] = val
        patch["nav_names"] = clean
    if "voice" in patch:
        raw_voice = patch["voice"] if isinstance(patch["voice"], dict) else {}
        lang = str(raw_voice.get("lang") or VOICE_DEFAULT["lang"]).strip()
        if lang not in VOICE_LANGS:
            raise HTTPException(status_code=400, detail="朗读音色只能是 " + " / ".join(VOICE_LANGS))
        try:
            rate = float(raw_voice.get("rate", VOICE_DEFAULT["rate"]))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="朗读语速要是数字") from None
        if rate != rate:  # NaN
            rate = VOICE_DEFAULT["rate"]
        rate = round(min(1.3, max(0.6, rate)), 2)
        name = str(raw_voice.get("name") or "").strip()[:80]
        patch["voice"] = {"lang": lang, "rate": rate, "name": name}
    if "scoring_strict" in patch:
        if patch["scoring_strict"] not in STRICT_LEVELS:
            raise HTTPException(status_code=400, detail="打分严格度只能是 " + " / ".join(STRICT_LEVELS))
    if "review_mode" in patch:
        if patch["review_mode"] not in REVIEW_MODES:
            raise HTTPException(status_code=400, detail="复盘模式只能是 " + " / ".join(REVIEW_MODES))
    if "topic_marks" in patch:
        raw_marks = patch["topic_marks"] if isinstance(patch["topic_marks"], dict) else {}
        clean_marks: dict[str, list[str]] = {}
        for key in ("weak", "new", "keep"):
            vals = raw_marks.get(key) if isinstance(raw_marks.get(key), list) else []
            seen: list[str] = []
            for v in vals[:800]:
                if isinstance(v, str) and v.strip():
                    val = v.strip()[:80]
                    if val not in seen:
                        seen.append(val)
            clean_marks[key] = seen
        patch["topic_marks"] = clean_marks
    return patch


@app.put("/api/profile", dependencies=[Depends(auth)])
def put_profile(body: ProfileIn, uid: int = Depends(current_user)):
    return {"ok": True, "profile": db.save_profile(uid, _profile_patch(body))}


# ---------------- 题库：导入 / 导出 / 模板 ----------------
class TopicImportIn(BaseModel):
    topics: list[dict] = Field(default_factory=list)


def _clean_topic(raw: dict, idx: int) -> dict:
    if not isinstance(raw, dict):
        raise HTTPException(status_code=400, detail=f"第 {idx + 1} 个主题格式不对")
    try:
        part = int(raw.get("part"))
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"第 {idx + 1} 个主题缺 part（1/2/3）") from None
    if part not in (1, 2, 3):
        raise HTTPException(status_code=400, detail=f"第 {idx + 1} 个主题的 part 只能是 1、2、3")
    name = str(raw.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail=f"第 {idx + 1} 个主题缺 name（主题名）")

    qs_in = raw.get("questions") or raw.get("qs") or []
    questions = []
    for j, q in enumerate(qs_in):
        if not isinstance(q, dict):
            raise HTTPException(status_code=400, detail=f"「{name}」第 {j + 1} 题格式不对")
        zh = str(q.get("zh") or q.get("q") or "").strip()
        if not zh:
            raise HTTPException(status_code=400, detail=f"「{name}」第 {j + 1} 题缺题干 zh")
        questions.append({
            "zh": zh,
            "en": str(q.get("en") or "").strip() or None,
            "sample": str(q.get("sample") or q.get("a") or "").strip() or None,
            "logic": str(q.get("logic") or "").strip() or None,
        })

    if part in (1, 3) and not questions:
        raise HTTPException(status_code=400, detail=f"「{name}」是 Part {part}，至少要有一道题")
    if part == 2 and not (questions or raw.get("cue")):
        raise HTTPException(status_code=400, detail=f"「{name}」是 Part 2，需要 cue（题卡）")

    bullets = raw.get("bullets") or []
    if not isinstance(bullets, list):
        bullets = []
    return {
        "part": part,
        "name": name[:60],
        "en": str(raw.get("en") or "").strip() or None,
        "cue": str(raw.get("cue") or "").strip() or None,
        "bullets": [str(b)[:200] for b in bullets][:8],
        "sample": str(raw.get("sample") or "").strip() or None,
        "questions": questions[:40],
    }


@app.get("/api/topics/export", dependencies=[Depends(auth)])
def export_topics(scope: str = Query(default="all", pattern="^(all|mine)$"),
                  uid: int = Depends(current_user)):
    rows = db.custom_topics(uid) if scope == "mine" else []
    if scope == "all":
        # 一次查询取回全部题目再按话题分组：原来 538 个话题各开一次连接要 6 秒+
        qmap = db.questions_by_topic()
        for t in db.topics(None, uid):
            t["questions"] = qmap.get(t["id"], [])
            rows.append(t)
    out = []
    for t in rows:
        item = {
            "_id": t["id"],
            "part": t["part"],
            "name": t["name"],
            "en": t.get("name_en") or t.get("en") or "",
        }
        if t["part"] == 2:
            item["cue"] = t.get("cue") or ""
            item["bullets"] = t.get("bullets") or []
            item["sample"] = t.get("sample") or ""
        else:
            item["questions"] = [
                {"zh": q["q_zh"], "en": q.get("q_en") or "", "sample": q.get("sample") or ""}
                for q in t["questions"]
            ]
        out.append(item)
    return {"version": 1, "count": len(out), "topics": out}


@app.get("/api/topics/template", dependencies=[Depends(auth)])
def topics_template(uid: int = Depends(current_user)):
    return {
        "version": 1,
        "说明": "把下面 topics 里的内容换成你自己的，part 1/3 用 questions，part 2 用 cue+bullets。改完在「我的题库」里粘贴导入。",
        "topics": [
            {
                "part": 1,
                "name": "我的专业",
                "en": "My Major",
                "questions": [
                    {"zh": "你为什么选这个专业？", "en": "Why did you choose this major?",
                     "sample": "I chose it mainly because ..."},
                    {"zh": "你觉得这个专业最难的地方是什么？", "en": "What is the hardest part of it?"},
                ],
            },
            {
                "part": 2,
                "name": "一次难忘的旅行",
                "en": "A memorable trip",
                "cue": "描述一次你难忘的旅行",
                "bullets": ["where you went", "who you went with", "what you did", "why it was memorable"],
                "sample": "I'd like to talk about ...",
            },
            {
                "part": 3,
                "name": "旅行与社会",
                "en": "Travel & Society",
                "questions": [
                    {"zh": "为什么现在的人更喜欢出国旅行？", "en": "Why do people travel abroad more than before?"},
                ],
            },
        ],
    }


@app.post("/api/topics/import", dependencies=[Depends(auth)])
def import_topics(body: TopicImportIn, uid: int = Depends(current_user)):
    raw = body.topics
    if not raw:
        raise HTTPException(status_code=400, detail="没读到 topics，检查一下是不是少了外层大括号")
    if len(raw) > 100:
        raise HTTPException(status_code=400, detail="一次最多导入 100 个主题")
    cleaned = [_clean_topic(t, i) for i, t in enumerate(raw)]
    done = db.add_topics(uid, cleaned)
    stats = db.stats(uid)
    return {"ok": True, "imported": done["added"], "count": done["count"], "stats": stats}


@app.delete("/api/topics/{topic_id}", dependencies=[Depends(auth)])
def remove_topic(topic_id: str, uid: int = Depends(current_user)):
    if not db.delete_topic(uid, topic_id):
        raise HTTPException(status_code=400, detail="只能删除自己导入的主题")
    return {"ok": True, "stats": db.stats(uid)}


@app.get("/api/topics/{topic_id}/questions", dependencies=[Depends(auth)])
def topic_questions(topic_id: str, uid: int = Depends(current_user)):
    items = db.questions_of(topic_id)
    if not items:
        raise HTTPException(status_code=404, detail="主题不存在")
    answers = db.all_answers(uid)
    for q in items:
        q["saved"] = q["id"] in answers
        q["content"] = answers.get(q["id"], {}).get("content")
    return {"topic_id": topic_id, "questions": items}


@app.get("/api/questions/{question_id}", dependencies=[Depends(auth)])
def question(question_id: str, uid: int = Depends(current_user)):
    row = db.question(question_id)
    if not row:
        raise HTTPException(status_code=404, detail="题目不存在")
    answer = db.all_answers(uid).get(question_id)
    return {"question": row, "answer": answer}


# ---------------- 答案 ----------------
class AnswerIn(BaseModel):
    content: str = Field(default="", max_length=20000)


@app.put("/api/answers/{question_id}", dependencies=[Depends(auth)])
def put_answer(question_id: str, body: AnswerIn, uid: int = Depends(current_user)):
    if not db.question(question_id):
        raise HTTPException(status_code=404, detail="题目不存在")
    # 去掉标签后一个英文词都没有：视为清空答案，不计入已练习
    if count_words(body.content) == 0:
        db.delete_answer(uid, question_id)
        return {"ok": True, "question_id": question_id, "words": 0, "deleted": True}
    return db.save_answer(uid, question_id, body.content)


@app.delete("/api/answers/{question_id}", dependencies=[Depends(auth)])
def del_answer(question_id: str, uid: int = Depends(current_user)):
    return db.delete_answer(uid, question_id)


# ---------------- 重点题收藏 ----------------
@app.put("/api/favorites/{question_id}", dependencies=[Depends(auth)])
def put_favorite(question_id: str, uid: int = Depends(current_user)):
    if not db.question(question_id):
        raise HTTPException(status_code=404, detail="题目不存在")
    db.add_favorite(uid, question_id)
    return {"ok": True, "question_id": question_id, "favorite": True}


@app.delete("/api/favorites/{question_id}", dependencies=[Depends(auth)])
def del_favorite(question_id: str, uid: int = Depends(current_user)):
    db.remove_favorite(uid, question_id)
    return {"ok": True, "question_id": question_id, "favorite": False}


# ---------------- 我的表达本（收藏好句 / 句型） ----------------
class PhraseIn(BaseModel):
    text: str = Field(default="", max_length=4000)
    source: str | None = Field(default=None, max_length=80)


@app.get("/api/phrases", dependencies=[Depends(auth)])
def get_phrases(uid: int = Depends(current_user)):
    return {"phrases": db.list_phrases(uid)}


@app.post("/api/phrases", dependencies=[Depends(auth)])
def post_phrase(body: PhraseIn, uid: int = Depends(current_user)):
    text = " ".join((body.text or "").split())[:1200].strip()
    if not text:
        raise HTTPException(status_code=400, detail="好句不能是空的")
    source = " ".join(str(body.source or "").split())[:40]
    r = db.add_phrase(uid, text, source)
    if r.get("full"):
        raise HTTPException(status_code=400, detail=f"表达本最多收藏 {db.MAX_PHRASES} 条，先删掉一些吧")
    return {"ok": True, "existed": bool(r.get("existed")), "item": r.get("item")}


@app.delete("/api/phrases/{pid}", dependencies=[Depends(auth)])
def del_phrase(pid: int, uid: int = Depends(current_user)):
    if not db.delete_phrase(uid, pid):
        raise HTTPException(status_code=404, detail="这条收藏不存在")
    return {"ok": True}


# ---------------- 全真模考记录 ----------------
class MockIn(BaseModel):
    avg: float | None = None
    done: int = 0
    total: int = 0
    part_avg: dict | None = None
    items: list = Field(default_factory=list)


def _clean_mock(body: MockIn) -> dict:
    total = int(body.total or 0)
    done = int(body.done or 0)
    if total < 1 or total > 12:
        raise HTTPException(status_code=400, detail="模考题数不对")
    if done < 0 or done > total:
        raise HTTPException(status_code=400, detail="完成题数不对")
    if body.avg is None:
        raise HTTPException(status_code=400, detail="缺少模考平均分")
    try:
        avg = float(body.avg)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="模考平均分要是数字") from None
    if avg != avg or avg < 0 or avg > 9:
        raise HTTPException(status_code=400, detail="模考平均分要在 0–9 之间")
    avg = round(avg, 1)
    items = []
    for it in (body.items or [])[:12]:
        if not isinstance(it, dict):
            continue
        qid = str(it.get("qid") or "").strip()[:80]
        try:
            part = int(it.get("part") or 0)
        except (TypeError, ValueError):
            part = 0
        if part not in (1, 2, 3) or not qid:
            continue
        tv = it.get("total")
        try:
            tv = round(float(tv), 1) if tv is not None else None
        except (TypeError, ValueError):
            tv = None
        if tv is not None:
            tv = max(0.0, min(9.0, tv))
        items.append({"qid": qid, "part": part, "total": tv})
    raw_pa = body.part_avg if isinstance(body.part_avg, dict) else {}
    part_avg = {}
    for k in ("1", "2", "3"):
        v = raw_pa.get(k)
        try:
            part_avg[k] = round(max(0.0, min(9.0, float(v))), 1) if v is not None else None
        except (TypeError, ValueError):
            part_avg[k] = None
    return {"avg": avg, "done": done, "total": total, "items": items, "part_avg": part_avg}


@app.get("/api/mocks", dependencies=[Depends(auth)])
def get_mocks(limit: int = Query(default=50, ge=1, le=200), uid: int = Depends(current_user)):
    return {"mocks": db.list_mocks(uid, limit)}


@app.post("/api/mocks", dependencies=[Depends(auth)])
def post_mock(body: MockIn, uid: int = Depends(current_user)):
    return {"ok": True, "mock": db.add_mock(uid, _clean_mock(body))}


@app.get("/api/mocks/{mid}", dependencies=[Depends(auth)])
def get_mock(mid: int, uid: int = Depends(current_user)):
    m = db.get_mock(uid, mid)
    if not m:
        raise HTTPException(status_code=404, detail="模考记录不存在")
    return {"mock": m}


@app.delete("/api/mocks/{mid}", dependencies=[Depends(auth)])
def del_mock(mid: int, uid: int = Depends(current_user)):
    if not db.delete_mock(uid, mid):
        raise HTTPException(status_code=404, detail="模考记录不存在")
    return {"ok": True}


# ---------------- 复盘 ----------------
class ReviewIn(BaseModel):
    question_id: str
    transcript: str = Field(default="", max_length=8000)
    band_hint: str = ""
    recording_id: int | None = None
    speech: dict | None = None


class FollowupIn(BaseModel):
    question_id: str
    transcript: str = Field(default="", max_length=8000)
    asked: list[str] = Field(default_factory=list)


@app.post("/api/review", dependencies=[Depends(auth)])
def review(body: ReviewIn, uid: int = Depends(current_user)):
    row = db.question(body.question_id)
    if not row:
        raise HTTPException(status_code=404, detail="题目不存在")
    text = (body.transcript or "").strip()
    if not text:
        # 不允许拿范文当考生答案来打分，否则用户什么都不说也能得高分
        raise HTTPException(status_code=400, detail="请先把要复盘的内容发过来")
    # 关联本次录音（必须是自己名下、同一道题的录音；对不上就忽略，不影响复盘）
    recording_id = body.recording_id
    if recording_id is not None:
        rec = db.get_recording(uid, recording_id)
        if not rec or rec.get("question_id") != body.question_id:
            recording_id = None
    report = scoring.review(row, text, band_hint=(body.band_hint or "").strip()[:20], uid=uid,
                            strict=db.get_profile(uid).get("scoring_strict") or "standard",
                            speech=scoring.clean_speech(body.speech))
    if recording_id is not None:
        report["recording_id"] = recording_id
    report_id = db.save_report(uid, body.question_id, text, report)
    report["id"] = report_id
    return report


@app.post("/api/followup", dependencies=[Depends(auth)])
def followup(body: FollowupIn, uid: int = Depends(current_user)):
    """考官追问：顺着考生刚才的回答追问一个问题（大模型优先，失败 / 无 Key 回退离线模板）。"""
    row = db.question(body.question_id)
    if not row:
        raise HTTPException(status_code=404, detail="题目不存在")
    text = (body.transcript or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="先用一两句话回答，再让考官追问")
    asked = [x.strip()[:300] for x in (body.asked or []) if isinstance(x, str) and x.strip()][-8:]
    out = scoring.make_followup(row, text, asked, uid=uid)
    out["asked_count"] = len(asked)
    return out


class FollowupsIn(BaseModel):
    followups: list[dict] = Field(default_factory=list)


@app.put("/api/reports/{report_id}/followups", dependencies=[Depends(auth)])
def put_report_followups(report_id: int, body: FollowupsIn, uid: int = Depends(current_user)):
    """把本次复盘里考官追问过的问题补存进复盘 payload，方便历史复盘回看（v3.14）。"""
    row = db.get_report(uid, report_id)
    if not row:
        raise HTTPException(status_code=404, detail="复盘记录不存在")
    try:
        payload = json.loads(row.get("payload") or "{}")
    except (TypeError, ValueError):
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    clean: list[dict] = []
    for item in (body.followups or [])[:10]:
        if not isinstance(item, dict):
            continue
        en = " ".join(str(item.get("question_en") or "").split())[:300]
        zh = " ".join(str(item.get("question_zh") or "").split())[:300]
        if not en:
            continue
        clean.append({
            "question_en": en,
            "question_zh": zh,
            "tip": " ".join(str(item.get("tip") or "").split())[:160],
            "engine": "llm" if item.get("engine") == "llm" else "rule",
            "keyword": str(item.get("keyword") or "")[:40],
        })
    payload["followups"] = clean
    if not db.set_report_payload(uid, report_id, payload):
        raise HTTPException(status_code=404, detail="复盘记录不存在")
    return {"ok": True, "count": len(clean), "followups": clean}


@app.get("/api/reports/{report_id}", dependencies=[Depends(auth)])
def get_report(report_id: int, uid: int = Depends(current_user)):
    """查看某一次历史复盘的完整内容（只能看自己的）。"""
    row = db.get_report(uid, report_id)
    if not row:
        raise HTTPException(status_code=404, detail="复盘记录不存在")
    try:
        payload = json.loads(row.get("payload") or "{}")
    except (TypeError, ValueError):
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    payload["id"] = row["id"]
    payload["total"] = row.get("total") if payload.get("total") is None else payload.get("total")
    return {
        "id": row["id"],
        "question_id": row.get("question_id"),
        "transcript": row.get("transcript") or "",
        "total": row.get("total"),
        "created_at": row.get("created_at"),
        "report": payload,
    }


# ---------------- 录音 ----------------
@app.post("/api/practice", dependencies=[Depends(auth)])
async def practice(
    question_id: str = Form(...),
    audio: UploadFile = File(...),
    uid: int = Depends(current_user),
):
    if not db.question(question_id):
        raise HTTPException(status_code=404, detail="题目不存在")

    allowed_suffix = {".webm", ".ogg", ".oga", ".mp3", ".wav", ".m4a", ".mp4", ".aac", ".flac"}
    suffix = Path(audio.filename or "take.webm").suffix.lower()
    if suffix not in allowed_suffix:
        suffix = ".webm"
    name = f"{question_id.replace('#', '_')}_{int(time.time())}_{uuid.uuid4().hex[:6]}{suffix}"
    target = AUDIO_DIR / name
    size = 0
    with target.open("wb") as fh:
        while chunk := await audio.read(1 << 16):
            size += len(chunk)
            if size > MAX_AUDIO_BYTES:
                fh.close()
                target.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="录音超过 25MB")
            fh.write(chunk)
    if size == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="录音是空的，请重新录一遍")

    transcript, asr_error, speech = None, None, None
    cfg = aiconf.load(uid)
    asr_ready = aiconf.asr_ready(cfg)
    asr_mode = "local" if aiconf.asr_local_on(cfg) else "cloud"
    if asr_ready and asr_mode == "local":
        try:
            from . import localasr

            # 本地转写是 CPU 密集操作，放到线程池里跑，避免卡住其它接口
            out = await run_in_threadpool(localasr.transcribe, target)
            transcript = out.pop("text", "") or None
            speech = out
        except Exception as e:  # noqa: BLE001
            asr_error = "本地转写失败：" + str(e)[:200]
    elif asr_ready:
        try:
            from . import llm as llm_mod

            transcript = await run_in_threadpool(llm_mod.transcribe, target, uid=uid)
        except Exception as e:  # noqa: BLE001
            asr_error = str(e)[:200]

    rid = db.save_recording(uid, question_id, name, size, transcript)
    return {
        "ok": True,
        "recording_id": rid,
        "file": name,
        "bytes": size,
        "transcript": transcript,
        "speech": speech,
        "asr": {"enabled": asr_ready, "mode": asr_mode, "error": asr_error},
    }


@app.get("/api/recordings/{recording_id}/audio", dependencies=[Depends(auth)])
def recording_audio(recording_id: int, uid: int = Depends(current_user)):
    """回听自己的历史录音；只能取当前用户名下的录音文件。"""
    row = db.get_recording(uid, recording_id)
    if not row:
        raise HTTPException(status_code=404, detail="录音不存在")
    path = db.resolve_recording_path(row.get("path") or "")
    if not path or not path.exists():
        raise HTTPException(status_code=404, detail="录音文件已不存在")
    media = mimetypes.guess_type(path.name)[0] or "audio/webm"
    if media == "video/webm":
        media = "audio/webm"
    return FileResponse(path, media_type=media, headers={"Cache-Control": "private, max-age=3600"})


# ---------------- 导出 ----------------
@app.get("/api/export/topic/{topic_id}", response_class=PlainTextResponse,
         dependencies=[Depends(auth)])
def export_topic(topic_id: str, uid: int = Depends(current_user)):
    topic = next((t for t in db.topics(None, uid) if t["id"] == topic_id), None)
    if not topic:
        raise HTTPException(status_code=404, detail="主题不存在")
    qs = db.questions_of(topic_id)
    mine = db.all_answers(uid)
    lines = [f'{topic["name"]} · {topic.get("name_en") or ""}', ""]
    for i, q in enumerate(qs, 1):
        lines.append(f"{i}. {q['q_zh']}")
        lines.append(f"   {q['q_en'] or ''}")
        lines.append(f"   范文：{q['sample'] or ''}")
        own = mine.get(f"{topic_id}#{i - 1}")
        if own and own.get("content"):
            lines.append("   我的答案：" + plain_text(own["content"]).replace("\n", "\n   "))
        lines.append("")
    return "\n".join(lines)


@app.get("/api/export/answers", response_class=PlainTextResponse, dependencies=[Depends(auth)])
def export_answers(uid: int = Depends(current_user)):
    answers = db.all_answers(uid)
    if not answers:
        return "还没有保存过答案。"
    user = db.get_user(uid) or {}
    head = [
        f"我的口语答案 · {user.get('name', '')}",
        f"导出时间：{datetime.now().astimezone().isoformat(timespec='seconds')}",
        f"共 {len(answers)} 题",
        "",
        "=" * 32,
        "",
    ]
    lines = []
    for qid, item in answers.items():
        row = db.question(qid) or {}
        topic = row.get("q_zh", "")
        lines.append(f"### {topic or qid}")
        lines.append(f"（{qid}）")
        lines.append(plain_text(item["content"]))
        lines.append("")
    return "\n".join(head + lines)


# ---------------- 我的数据（备份 / 恢复） ----------------
@app.get("/api/backup", dependencies=[Depends(auth)])
def backup(uid: int = Depends(current_user)):
    return {
        "version": 3,
        "exported_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "user": db.get_user(uid),
        "profile": db.get_profile(uid),
        "answers": db.all_answers(uid),
        # 完整复盘（转写 + 分项/点评/改写）；录音文件不包含在 JSON 备份里
        "reports": db.all_reports_full(uid, 2000),
        "favorites": db.favorites(uid),
        "phrases": db.list_phrases(uid),
        "mocks": db.list_mocks(uid, 100),
    }


class RestoreIn(BaseModel):
    answers: dict[str, dict] = Field(default_factory=dict)
    profile: dict | None = None
    reports: list[dict] = Field(default_factory=list)
    favorites: list[str] = Field(default_factory=list)
    phrases: list = Field(default_factory=list)
    mocks: list = Field(default_factory=list)


@app.post("/api/restore", dependencies=[Depends(auth)])
def restore(body: RestoreIn, uid: int = Depends(current_user)):
    n = 0
    for qid, item in (body.answers or {}).items():
        content = (item or {}).get("content") if isinstance(item, dict) else None
        if not isinstance(content, str) or not db.question(qid):
            continue
        content = content[:20000]
        # 与 PUT /api/answers 同口径：去了标签没有任何英文词的不恢复
        if count_words(content) == 0:
            continue
        db.save_answer(uid, qid, content)
        n += 1
    if body.profile:
        allowed = {k: v for k, v in body.profile.items() if k in PROFILE_KEYS}
        try:
            prof = ProfileIn(**allowed)
        except ValidationError:
            raise HTTPException(status_code=400, detail="备份里的设置格式不对") from None
        db.save_profile(uid, _profile_patch(prof))
    reps = db.import_reports(uid, body.reports or [])
    # 恢复重点题收藏（只接受当前题库里存在的题号，重复导入不重复计数）
    fav_added = 0
    existing_fav = set(db.favorites(uid))
    for qid in (body.favorites or [])[:2000]:
        if not isinstance(qid, str) or not qid or qid in existing_fav:
            continue
        if not db.question(qid):
            continue
        db.add_favorite(uid, qid)
        existing_fav.add(qid)
        fav_added += 1
    phr_added = db.import_phrases(uid, body.phrases or [])
    mock_added = db.import_mocks(uid, body.mocks or [])
    return {"ok": True, "restored": n, "reports": reps, "favorites": fav_added, "phrases": phr_added,
            "mocks": mock_added, "stats": db.stats(uid)}


@app.delete("/api/practice-data", dependencies=[Depends(auth)])
def clear_practice_data(uid: int = Depends(current_user)):
    """清空当前用户的练习记录（答案 / 复盘 / 录音 / 收藏 / 表达本 / 模考记录），保留账号、设置、AI 配置与自建题库。"""
    cleared = db.clear_practice_data(uid)
    return {"ok": True, "cleared": cleared, "stats": db.stats(uid)}


# ---------------- 静态站点 ----------------
if WEB_DIR.exists():
    app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server.main:app", host=settings.host, port=settings.port, reload=False)





