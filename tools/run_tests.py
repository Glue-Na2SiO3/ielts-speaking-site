"""隔离回归测试：在临时数据目录 + 随机端口起一个干净服务，跑完自动关停清理。

不会读写真实的 data/app.db。

用法：
    .venv\\Scripts\\python.exe tools\\run_tests.py
    .venv\\Scripts\\python.exe tools\\run_tests.py tools\\test_api_all.py tools\\test_users.py
"""
from __future__ import annotations

import os
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

DEFAULT_SCRIPTS = [
    "tools/test_scoring.py",
    "tools/test_llm_errors.py",
    "tools/test_api_all.py",
    "tools/test_users.py",
    "tools/test_user_keys.py",
    "tools/test_iter2.py",
    "tools/test_iter3.py",
    "tools/test_iter4.py",
    "tools/test_iter5.py",
    "tools/test_iter6.py",
    "tools/test_iter7.py",
    "tools/test_iter8.py",
    "tools/test_iter9.py",
    "tools/test_seed_sync.py",
    "tools/test_auto_backup.py",
    "tools/test_iter10.py",
    "tools/test_profile_custom.py",
    "tools/test_progress.py",
    "tools/test_phrases.py",
    "tools/test_mocks.py",
    "tools/test_iter11.py",
    "tools/test_iter12.py",
    "tools/test_iter13.py",
    "tools/test_iter14.py",
    "tools/test_iter15.py",
    "tools/test_iter16.py",
    "tools/test_iter17.py",
    "tools/test_iter18.py",
    "tools/test_iter19.py",
    "tools/test_pack.py",
    "tools/test_extras.py",
    "tools/test_offline_review.py",
    "tools/smoke_release.py",
]


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_ready(base: str, proc: subprocess.Popen, timeout: float = 25) -> None:
    deadline = time.time() + timeout
    last = ""
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"测试服务提前退出，退出码 {proc.returncode}")
        try:
            with urllib.request.urlopen(base + "/api/health", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception as e:  # noqa: BLE001
            last = str(e)
            time.sleep(0.25)
    raise RuntimeError(f"测试服务启动超时：{last}")


def main() -> int:
    scripts = sys.argv[1:] or DEFAULT_SCRIPTS
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="manshuo_test_"))
    port = free_port()
    base = f"http://127.0.0.1:{port}"

    env = os.environ.copy()
    env.update({
        "MANSHUO_DATA_DIR": str(tmp),
        "HOST": "127.0.0.1",
        "PORT": str(port),
        "ACCESS_TOKEN": "",
        "LLM_API_KEY": "",
        "ASR_API_KEY": "",
        "LLM_BASE_URL": "http://127.0.0.1:9/v1",  # 故意不可达，强制本地规则评分
        "PYTHONIOENCODING": "utf-8",
    })
    log = open(tmp / "server.log", "wb")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server.main:app", "--host", "127.0.0.1",
         "--port", str(port), "--log-level", "warning"],
        cwd=str(ROOT), env=env, stdout=log, stderr=subprocess.STDOUT,
    )
    failed: list[str] = []
    try:
        wait_ready(base, proc)
        print(f"隔离测试服务已启动：{base}  (data={tmp})")
        for script in scripts:
            path = pathlib.Path(script)
            if not path.is_absolute():
                path = ROOT / script
            if not path.exists():
                print(f"跳过不存在的脚本：{script}")
                failed.append(script)
                continue
            print(f"\n===== {path.name} =====")
            r = subprocess.run([sys.executable, str(path), base], env=env)
            if r.returncode != 0:
                failed.append(path.name)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
        log.close()
        if failed:
            print("\n服务端日志末尾：")
            try:
                tail = (tmp / "server.log").read_bytes().decode("utf-8", "replace").splitlines()[-30:]
                print("\n".join(tail))
            except Exception:  # noqa: BLE001
                pass
        shutil.rmtree(tmp, ignore_errors=True)

    if failed:
        print("\n失败脚本：" + "、".join(failed))
        return 1
    print("\n全部隔离回归通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
