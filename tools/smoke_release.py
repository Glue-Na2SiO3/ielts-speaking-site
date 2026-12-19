"""发布包只读冒烟（v3.31）：把当前代码打成干净 zip → 解压到临时目录 → 首次启动 → 只读检查后清理。

覆盖：
- 打包（tools/pack.py 到临时 zip）：全部条目在「慢慢说/」下、无 data/ 与 .db、无 .env、
  无测试脚本 / run_tests / monkey_ui、无 __pycache__ / .pyc、必需运行文件齐全、体积 < 30MB、文件数合理
- 解压后在临时目录里首次启动（去掉 MANSHUO_DATA_DIR / 全部 API Key / ACCESS_TOKEN 环境变量，不读写真实 data/app.db）：
  自动创建全新 data/app.db；/api/health 返回源码里的版本号；默认无密钥时 llm/asr 均关闭
- 页面只读检查：/ 含「慢慢说」；app.js / styles.css / extras.js / offline_review.js / data.js 均带 ?v=；
  入口页引用的本地静态资源文件都随包存在；带 ?v= 资源返回 200 且长缓存 immutable；入口页 no-cache；
  /api/health no-store；安全头 X-Content-Type-Options: nosniff
- 运行结束关闭临时服务并删除临时目录（zip + 解压目录），不触碰真实数据

用法：.venv\\Scripts\\python.exe tools\\smoke_release.py
（也可以作为 tools/run_tests.py 的一个脚本被调用，会忽略传入的 base URL）
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def get(url: str, timeout: float = 8):
    req = urllib.request.Request(url, headers={"Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers.items()), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers.items()), e.read()


def hget(headers: dict, key: str) -> str:
    low = key.lower()
    for k, v in headers.items():
        if k.lower() == low:
            return v
    return ""


def main() -> int:
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="manshuo_smoke_release_"))
    zip_path = tmp / "release.zip"
    extract_dir = tmp / "unzipped"
    proc = None
    try:
        # ---------------- 1. 打包 ----------------
        print("== 打包 ==")
        env_pack = os.environ.copy()
        env_pack["MANSHUO_PACK_OUT"] = str(zip_path)
        r = subprocess.run([sys.executable, str(ROOT / "tools" / "pack.py")], env=env_pack,
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
        check("tools/pack.py 构建成功", r.returncode == 0 and zip_path.exists(), (r.returncode, (r.stderr or r.stdout)[-200:]))
        if not zip_path.exists():
            print(f"\n结果：{ok} 通过 / {fail} 失败")
            return 1
        check("zip 非空且 < 30MB", 0 < zip_path.stat().st_size < 30 * 1024 * 1024,
              f"{zip_path.stat().st_size / 1024 / 1024:.2f}MB")

        with zipfile.ZipFile(zip_path) as z:
            names = z.namelist()
            check("zip CRC 校验通过", z.testzip() is None)
            check("全部条目在「慢慢说/」目录下", all(n.startswith("慢慢说/") for n in names), names[:3])
            check("文件数合理（20–120）", 20 <= len([n for n in names if not n.endswith('/')]) <= 120, len(names))
            check("不包含 data/ 或 .db 数据库文件",
                  not any("/data/" in n or n.lower().endswith(".db") for n in names),
                  [n for n in names if "/data/" in n or n.lower().endswith(".db")][:3])
            bad_env = [n for n in names if n.endswith("/.env") or ("/.env." in n and not n.endswith("/.env.example"))]
            check("不包含真实 .env / 密钥文件（允许 .env.example 模板）", not bad_env, bad_env[:3])
            check("包含 .env.example 模板供用户配置", any(n.endswith("/.env.example") for n in names))
            check("不包含测试脚本 / run_tests / monkey_ui",
                  not any("/tools/test_" in n or n.endswith("/tools/run_tests.py") or n.endswith("/monkey_ui.js")
                          or n.endswith("/tools/smoke_release.py") for n in names),
                  [n for n in names if "/tools/test_" in n or "monkey" in n or "smoke_release" in n][:3])
            check("不包含 __pycache__ / .pyc / 日志 / 缓存 zip",
                  not any("__pycache__" in n or n.endswith(".pyc") or n.endswith(".log") for n in names),
                  [n for n in names if "__pycache__" in n or n.endswith(".pyc") or n.endswith(".log")][:3])
            need = [
                "web/index.html", "web/app.js", "web/styles.css", "web/extras.js", "web/offline_review.js", "web/data.js",
                "server/main.py", "server/db.py", "server/scoring.py", "server/seed.json",
                "tools/launch.py", "tools/bootstrap.py", "启动网站.bat", "README.md", "用户手册.md",
            ]
            missing = [x for x in need if ("慢慢说/" + x) not in names]
            check("必需运行文件齐全（web / server / 启动脚本 / 文档）", not missing, missing)
            z.extractall(extract_dir)

        app_root = extract_dir / "慢慢说"
        check("解压成功且 web/index.html 存在", (app_root / "web" / "index.html").is_file(), str(app_root))

        # ---------------- 2. 首次启动 ----------------
        print("== 首次启动（临时目录 / 无密钥 / 不碰真实 data） ==")
        port = free_port()
        base = f"http://127.0.0.1:{port}"
        env = os.environ.copy()
        for k in ("MANSHUO_DATA_DIR", "LLM_API_KEY", "ASR_API_KEY", "ACCESS_TOKEN", "MANSHUO_ACCESS_TOKEN"):
            env.pop(k, None)
        env["PYTHONUTF8"] = "1"
        env["PYTHONIOENCODING"] = "utf-8"
        out_path = tmp / "server.out"
        out_f = open(out_path, "w", encoding="utf-8", errors="replace")
        proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "server.main:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "warning"],
            cwd=str(app_root), env=env, stdout=out_f, stderr=subprocess.STDOUT,
        )
        started = False
        deadline = time.time() + 30
        last_err = ""
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            try:
                st, hdrs, body = get(base + "/api/health", timeout=2)
                if st == 200:
                    started = True
                    break
            except Exception as e:  # noqa: BLE001
                last_err = str(e)
                time.sleep(0.25)
        check("解压后的发布包能首次启动并响应 /api/health", started, last_err or (out_path.read_text(encoding="utf-8", errors="replace")[-300:] if out_path.exists() else ""))
        if not started:
            print(f"\n结果：{ok} 通过 / {fail} 失败")
            return 1

        health = json.loads(body.decode("utf-8", "replace") or "{}")
        src_main = (app_root / "server" / "main.py").read_text(encoding="utf-8", errors="replace")
        mver = re.search(r'version="([0-9]+\.[0-9]+\.[0-9]+)"', src_main)
        src_ver = mver.group(1) if mver else ""
        check("health 版本号与源码一致", bool(src_ver) and health.get("version") == src_ver, (health.get("version"), src_ver))
        check("默认无密钥：大模型未启用", bool((health.get("llm") or {}).get("enabled")) is False, health.get("llm"))
        check("默认无密钥：语音识别未启用", bool((health.get("asr") or {}).get("enabled")) is False, health.get("asr"))
        db_file = app_root / "data" / "app.db"
        check("首次启动自动创建全新 data/app.db（非空）", db_file.is_file() and db_file.stat().st_size > 0,
              f"{db_file} exists={db_file.is_file()}")
        check("启动后 /api/health 禁止缓存（no-store）", "no-store" in hget(hdrs, "Cache-Control").lower(), hget(hdrs, "Cache-Control"))
        check("响应带安全头 nosniff", hget(hdrs, "X-Content-Type-Options").lower() == "nosniff", hget(hdrs, "X-Content-Type-Options"))

        # ---------------- 3. 页面与静态资源只读检查 ----------------
        print("== 页面与静态资源 ==")
        st, hdrs, body = get(base + "/")
        html = body.decode("utf-8", "replace")
        check("GET / 返回 200 且是「慢慢说」入口页", st == 200 and "慢慢说" in html, st)
        check("入口页 no-cache", "no-cache" in hget(hdrs, "Cache-Control").lower(), hget(hdrs, "Cache-Control"))
        refs = re.findall(r'(?:src|href)="([^"]+)"', html)
        local_refs = [x for x in refs if not x.startswith(("data:", "http:", "https:", "//", "#"))]
        assets = ["app.js", "styles.css", "extras.js", "offline_review.js", "data.js"]
        for a in assets:
            hit = [x for x in local_refs if x.split("?")[0].lstrip("./") == a]
            check(f"入口页引用 {a} 且带 ?v= 版本号", bool(hit) and all("?v=" in x for x in hit), hit)
        # 所有本地引用都应能在 web/ 目录里找到对应文件
        missing_refs = []
        for x in local_refs:
            rel = x.split("?")[0].split("#")[0].lstrip("./")
            if not (app_root / "web" / rel).is_file():
                missing_refs.append(x)
        check("入口页引用的本地静态资源都随包存在", not missing_refs, missing_refs[:5])

        for a, ctype in (("app.js", "javascript"), ("styles.css", "text/css"), ("extras.js", "javascript"), ("offline_review.js", "javascript"), ("data.js", "javascript")):
            hit = next((x for x in local_refs if x.split("?")[0].lstrip("./") == a and "?v=" in x), None)
            if not hit:
                check(f"{a} 带版本号可取到且长缓存 immutable", False, "no versioned ref")
                continue
            st, hdrs, body = get(base + "/" + hit.lstrip("./"))
            cc = hget(hdrs, "Cache-Control").lower()
            check(f"{a} 带版本号返回 200 / 非空 / 长缓存 immutable", st == 200 and len(body) > 50 and "immutable" in cc and ctype in hget(hdrs, "Content-Type").lower(),
                  (st, len(body), cc, hget(hdrs, "Content-Type")))
        # 无版本号静态资源不启用长缓存
        st, hdrs, _ = get(base + "/app.js")
        check("无 ?v= 的 app.js 不启用长缓存（no-cache）", st == 200 and "immutable" not in hget(hdrs, "Cache-Control").lower(), hget(hdrs, "Cache-Control"))
        # 接口禁止缓存
        st, hdrs, _ = get(base + "/api/health")
        check("接口 /api/health 不被静态长缓存污染", st == 200 and "immutable" not in hget(hdrs, "Cache-Control").lower(), hget(hdrs, "Cache-Control"))
    finally:
        if proc is not None:
            try:
                proc.terminate()
                try:
                    proc.wait(timeout=6)
                except Exception:  # noqa: BLE001
                    proc.kill()
                    proc.wait(timeout=4)
            except Exception:  # noqa: BLE001
                pass
        try:
            out_f.close()  # type: ignore[has-type]
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.3)
        shutil.rmtree(tmp, ignore_errors=True)

    print(f"\n结果：{ok} 通过 / {fail} 失败")
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
