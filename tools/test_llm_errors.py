"""迭代专项：大模型错误提示中文化 / 不支持 response_format 时自动重试。"""
import http.server
import json
import pathlib
import socket
import sys
import threading

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import aiconf, llm  # noqa: E402

ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


CALLS = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length)
        CALLS.append({"path": self.path, "body": raw.decode("utf-8", "replace")})
        if self.path.startswith("/bad"):
            code, payload = 401, {"error": "invalid api key"}
        elif self.path.startswith("/rate"):
            code, payload = 429, {"error": "rate limit"}
        elif self.path.startswith("/boom"):
            code, payload = 500, {"error": "server error"}
        elif self.path.startswith("/retry"):
            body = json.loads(raw)
            if "response_format" in body:
                code, payload = 400, {"error": "response_format is not supported"}
            else:
                code, payload = 200, {"choices": [{"message": {"content": "{\"ok\": true}"}}]}
        else:
            code, payload = 404, {"error": "not found"}
        data = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
port = srv.server_address[1]
base = f"http://127.0.0.1:{port}"
threading.Thread(target=srv.serve_forever, daemon=True).start()


def expect_error(path, needles):
    try:
        llm._post_json(base + path, {}, "sk-test", 5)
        return "没有抛出错误"
    except llm.LLMError as e:
        msg = str(e)
        return "" if all(n in msg for n in needles) else "提示不符：" + msg


print("== HTTP 错误中文化（保留状态码） ==")
err = expect_error("/bad", ["API Key 无效", "HTTP 401"])
check("401 -> API Key 无效", not err, err)
err = expect_error("/rate", ["请求太频繁", "HTTP 429"])
check("429 -> 请求太频繁/额度用尽", not err, err)
err = expect_error("/boom", ["模型服务暂时出错", "HTTP 500"])
check("500 -> 模型服务暂时出错", not err, err)

print("== 网络错误中文化 ==")
s = socket.socket()
s.bind(("127.0.0.1", 0))
closed_port = s.getsockname()[1]
s.close()
try:
    llm._post_json(f"http://127.0.0.1:{closed_port}/x", {}, "sk-test", 6)
    err = "没有抛出错误"
except llm.LLMError as e:
    err = "" if "连不上模型服务" in str(e) and "连接被拒绝" in str(e) else "提示不符：" + str(e)
check("连接被拒绝 -> 中文友好提示", not err, err)

print("== 不支持 response_format 自动重试 ==")
orig_load = aiconf.load
aiconf.load = lambda uid=None: {
    "provider": "custom", "base_url": base + "/retry", "model": "fake-model", "api_key": "sk-test",
}
CALLS.clear()
try:
    result = llm.chat_json("system", "user", uid=1)
    check("重试后成功返回 JSON", result == {"ok": True}, result)
    check("共请求 2 次（第一次带 response_format）", len(CALLS) == 2 and "response_format" in CALLS[0]["body"] and "response_format" not in CALLS[1]["body"], len(CALLS))
    check("重试时追加了只输出 JSON 的提示", "只输出 JSON" in CALLS[1]["body"], CALLS[1]["body"][-120:])
finally:
    aiconf.load = orig_load
    srv.shutdown()

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
