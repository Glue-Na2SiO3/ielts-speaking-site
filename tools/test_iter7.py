"""迭代专项：复盘关联录音 + 历史录音回放接口（按用户隔离）。"""
import json
import sys
import urllib.error
import urllib.request
import uuid

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ok = fail = 0
AUDIO_BYTES = b"fake webm audio payload for history playback test"


def call(method, path, body=None, uid=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if uid is not None:
        req.add_header("X-User-Id", str(uid))
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            payload = r.read()
            if raw:
                return r.status, payload, r.headers
            return r.status, json.loads(payload.decode() or "{}")
    except urllib.error.HTTPError as e:
        payload = e.read()
        if raw:
            return e.code, payload, e.headers
        try:
            return e.code, json.loads(payload.decode("utf-8", "replace") or "{}")
        except Exception:
            return e.code, {}


def upload(uid, qid, content, filename="take.webm"):
    boundary = "----test" + uuid.uuid4().hex
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"question_id\"\r\n\r\n{qid}\r\n".encode(),
        (f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"{filename}\"\r\n"
         "Content-Type: audio/webm\r\n\r\n").encode() + content + b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    req = urllib.request.Request(BASE + "/api/practice", data=b"".join(parts), method="POST")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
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


_, a = call("POST", "/api/users", {"name": "录音回放甲"})
ua = a["user"]["id"]
_, b = call("POST", "/api/users", {"name": "录音回放乙"})
ub = b["user"]["id"]

s, up = upload(ua, "p1-01#0", AUDIO_BYTES)
rid = up.get("recording_id")
check("上传录音成功并返回 recording_id", s == 200 and isinstance(rid, int), (s, up))

print("== 历史录音读取 ==")
s, body, headers = call("GET", f"/api/recordings/{rid}/audio", uid=ua, raw=True)
check("本人可读取录音字节", s == 200 and body == AUDIO_BYTES, (s, len(body)))
check("Content-Type 是音频", str(headers.get("content-type", "")).startswith(("audio/", "video/")), headers.get("content-type"))
s, _, _ = call("GET", f"/api/recordings/{rid}/audio", uid=ub, raw=True)
check("别人读取 -> 404", s == 404, s)
s, _, _ = call("GET", f"/api/recordings/{rid}/audio", raw=True)
check("不带用户头 -> 401", s == 401, s)
s, _, _ = call("GET", "/api/recordings/999999/audio", uid=ua, raw=True)
check("不存在的录音 -> 404", s == 404, s)

print("== 复盘关联录音 ==")
TEXT = "I like my major because the projects are practical and I learn a lot from them."
s, rv = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT, "recording_id": rid}, ua)
check("复盘成功并带上 recording_id", s == 200 and rv.get("recording_id") == rid, (s, rv.get("recording_id")))
s, detail = call("GET", f"/api/reports/{rv.get('id')}", uid=ua)
check("历史复盘详情里能拿到 recording_id", (detail.get("report") or {}).get("recording_id") == rid, (detail.get("report") or {}).get("recording_id"))

s, rv2 = call("POST", "/api/review", {"question_id": "p1-01#1", "transcript": TEXT, "recording_id": rid}, ua)
check("录音和题目对不上 -> 忽略关联但复盘成功", s == 200 and "recording_id" not in rv2, (s, rv2.get("recording_id")))
s, rv3 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT, "recording_id": rid}, ub)
check("拿别人的录音 id -> 忽略关联且复盘成功", s == 200 and "recording_id" not in rv3, (s, rv3.get("recording_id")))
s, rv4 = call("POST", "/api/review", {"question_id": "p1-01#0", "transcript": TEXT, "recording_id": 999999}, ua)
check("不存在的 recording_id -> 忽略关联", s == 200 and "recording_id" not in rv4, (s, rv4.get("recording_id")))

call("DELETE", f"/api/users/{ua}")
call("DELETE", f"/api/users/{ub}")
print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
