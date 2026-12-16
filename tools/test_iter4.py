"""迭代专项：录音上传边界 / 删主题清录音 / 恢复数据校验。"""
import json
import os
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = pathlib.Path(os.environ.get("MANSHUO_DATA_DIR") or (ROOT / "data"))
AUDIO_DIR = DATA_DIR / "audio"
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
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text or "{}")
        except Exception:
            return e.code, {}


def upload(uid, qid, filename, content):
    boundary = "----test" + uuid.uuid4().hex
    parts = []
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"question_id\"\r\n\r\n{qid}\r\n".encode()
    )
    parts.append(
        (f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"{filename}\"\r\n"
         f"Content-Type: application/octet-stream\r\n\r\n").encode() + content + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode())
    req = urllib.request.Request(BASE + "/api/practice", data=b"".join(parts), method="POST")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    req.add_header("X-User-Id", str(uid))
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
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


_, d = call("POST", "/api/users", {"name": "上传测试"})
u = d["user"]["id"]

print("== 录音上传边界 ==")
s, d = upload(u, "p1-01#0", "empty.webm", b"")
check("空录音 -> 400", s == 400, (s, d))
s, d = upload(u, "nope#0", "take.webm", b"fake audio data")
check("不存在的题目 -> 404", s == 404, (s, d))
s, d = upload(u, "p1-01#0", "evil.exe", b"fake audio data")
check("可疑扩展名被规范成 .webm", s == 200 and d.get("file", "").endswith(".webm"), (s, d))
f1 = AUDIO_DIR / d.get("file", "")
check("录音文件保存在 data/audio 下", f1.exists(), str(f1))

print("== 删除自建主题连带清理录音文件 ==")
s, r = call("POST", "/api/topics/import", {"topics": [{"part": 1, "name": "录音主题", "questions": [{"zh": "测试录音清理？"}]}]}, u)
tid = r["imported"][0]["id"]
s, d2 = upload(u, tid + "#0", "take.webm", b"fake audio data 2")
f2 = AUDIO_DIR / d2.get("file", "")
check("自建主题录音上传成功", s == 200 and f2.exists(), (s, str(f2)))
s, _ = call("DELETE", "/api/topics/" + tid, uid=u)
check("删主题 200", s == 200, s)
check("删主题后录音文件一起清掉", not f2.exists(), str(f2))
check("无关的录音文件不受影响", f1.exists(), str(f1))

print("== 恢复备份校验 ==")
s, d = call("POST", "/api/restore", {"answers": {}, "profile": {"exam_date": "2027/01/01"}}, u)
check("非法日期 -> 400", s == 400, (s, d))
s, d = call("POST", "/api/restore", {"answers": {}, "profile": {"target_band": 12}}, u)
check("超范围目标分 -> 400", s == 400, (s, d))
s, d = call("POST", "/api/restore", {"answers": {"p1-01#0": {"content": "<p> </p>"}, "p1-01#1": {"content": "<p>valid words here</p>"}}, "profile": {"target_band": 7.5, "exam_date": "2027-05-01", "daily_goal": 4}}, u)
check("合法部分恢复", s == 200 and d.get("restored") == 1, (s, d))
_, prof = call("GET", "/api/profile", uid=u)
p = prof.get("profile", {})
check("恢复的设置生效", p.get("target_band") == 7.5 and p.get("exam_date") == "2027-05-01" and p.get("daily_goal") == 4, p)
_, st = call("GET", "/api/state", uid=u)
check("空内容没被恢复成已练习", "p1-01#0" not in st.get("answers", {}) and "p1-01#1" in st.get("answers", {}), list(st.get("answers", {})))

# 清理
call("DELETE", "/api/users/" + str(u))
check("注销用户后录音文件清掉", not f1.exists(), str(f1))
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
