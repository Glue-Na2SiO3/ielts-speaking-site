"""录音上传 + 转写自测：python tools/test_upload.py [音频文件]"""
import json
import pathlib
import sys
import urllib.request
import uuid

BASE = "http://127.0.0.1:8000"
src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data/test.wav")
qid = "p1-01#0"

boundary = "----manshuo" + uuid.uuid4().hex
body = bytearray()


def field(name, value):
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
    body.extend(value.encode())
    body.extend(b"\r\n")


field("question_id", qid)
body.extend(f"--{boundary}\r\n".encode())
body.extend(f'Content-Disposition: form-data; name="audio"; filename="{src.name}"\r\n'.encode())
body.extend(b"Content-Type: audio/wav\r\n\r\n")
body.extend(src.read_bytes())
body.extend(b"\r\n")
body.extend(f"--{boundary}--\r\n".encode())

req = urllib.request.Request(
    BASE + "/api/practice",
    data=bytes(body),
    method="POST",
    headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
)
with urllib.request.urlopen(req, timeout=180) as r:
    data = json.loads(r.read().decode())
print(json.dumps(data, ensure_ascii=False, indent=1))
