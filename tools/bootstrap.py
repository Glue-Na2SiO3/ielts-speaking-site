"""首启引导：建虚拟环境 → 装依赖（失败自动换镜像）→ 启动网站。

所有中文提示都放在这里而不是 .bat 里，避免 cmd 解析 UTF-8 批处理时把中文切坏。
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENV = ROOT / ".venv"
VPY = VENV / "Scripts" / "python.exe" if os.name == "nt" else VENV / "bin" / "python"
MIRROR = "https://pypi.tuna.tsinghua.edu.cn/simple"

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass


def info(msg: str) -> None:
    print(f"  {msg}", flush=True)


def base_python() -> str:
    for cand in ("py", "python"):
        try:
            subprocess.run([cand, "-c", "print(1)"], capture_output=True, timeout=20, check=True)
            return cand
        except Exception:  # noqa: BLE001
            continue
    print("\n  [!] 没找到 Python。请先安装 Python 3.10 或更高版本：")
    print("      https://www.python.org/downloads/")
    print('      安装时务必勾选 "Add python.exe to PATH"，装完重新双击「启动网站.bat」。\n')
    sys.exit(1)


def run(cmd: list[str]) -> int:
    return subprocess.run(cmd, cwd=str(ROOT)).returncode


def main() -> None:
    print("\n  ============================================")
    print("   慢慢说 · 雅思口语练习")
    print("  ============================================\n")

    if not VPY.exists():
        py = base_python()
        info("[1/3] 首次运行，创建运行环境（约 1 分钟）...")
        if run([py, "-m", "venv", str(VENV)]) != 0 or not VPY.exists():
            print("\n  [!] 创建虚拟环境失败。多半是 Python 版本太旧或安装不完整。\n")
            sys.exit(1)

    need = subprocess.run(
        [str(VPY), "-c", "import fastapi, uvicorn, multipart"],
        capture_output=True,
    ).returncode != 0

    if need:
        info("[2/3] 正在安装依赖（需要联网，约 200MB，首次 3-10 分钟）...")
        rc = run([str(VPY), "-m", "pip", "install", "-q", "--disable-pip-version-check",
                  "-r", str(ROOT / "requirements.txt")])
        if rc != 0:
            info("默认源没成功，换清华镜像再试一次...")
            rc = run([str(VPY), "-m", "pip", "install", "-q", "--disable-pip-version-check",
                      "-r", str(ROOT / "requirements.txt"), "-i", MIRROR])
        if rc != 0:
            print("\n  [!] 依赖安装失败。检查一下网络（公司网/校园网有时会拦），或者手动执行：")
            print(f"      {VPY} -m pip install -r requirements.txt -i {MIRROR}\n")
            sys.exit(1)
    else:
        info("[2/3] 依赖已就绪。")

    if subprocess.run([str(VPY), "-c", "import faster_whisper"],
                      capture_output=True).returncode != 0:
        info("提示：本地语音转写组件没装上，录音后需要自己打字（不影响打分）。")

    info("[3/3] 启动中，浏览器会自动打开...")
    sys.exit(run([str(VPY), str(ROOT / "tools" / "launch.py")]))


if __name__ == "__main__":
    main()
