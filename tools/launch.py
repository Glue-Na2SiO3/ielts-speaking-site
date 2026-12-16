"""启动器：自动挑一个没被占用的端口，开浏览器，跑服务。

用法： .venv\\Scripts\\python.exe tools\\launch.py [首选端口]
"""
from __future__ import annotations

import pathlib
import socket
import sys
import threading
import webbrowser

import uvicorn

# 让 uvicorn 能找到 server 包（脚本在 tools/ 下，比项目根低一层）
ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
import os

os.chdir(ROOT)


def free_port(start: int = 8000, tries: int = 20) -> int:
    for port in range(start, start + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return start


def main() -> None:
    start = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    port = free_port(start)
    url = f"http://127.0.0.1:{port}"

    print()
    print("  ============================================")
    print(f"   慢慢说 · 雅思口语练习  已启动")
    print(f"   {url}")
    print()
    print("   这个窗口别关，关掉网站就停了。")
    print("   ============================================")
    print()

    threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    uvicorn.run("server.main:app", host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
