"""打包发布校验（v3.18）：验证 tools/pack.py 的 keep() 过滤与 zip 内容。

覆盖：
- keep() 排除整个 data/（app.db / models / backups / audio）、.env、.venv、测试脚本、开发脚本、__pycache__、日志、zip
- keep() 保留运行必需文件（web/、server/、tools/bootstrap.py / launch.py / seed.json、启动网站.bat、README、用户手册、.env.example）
- 在临时目录真正打一次包：zip 可读、全部在「慢慢说/」目录下、不含任何隐私数据 / 测试脚本、必需文件齐全、体积合理（< 30MB）
"""
import importlib.util
import os
import pathlib
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


tmp_out = pathlib.Path(tempfile.mkdtemp(prefix="manshuo_pack_")) / "pack_test.zip"
os.environ["MANSHUO_PACK_OUT"] = str(tmp_out)
spec = importlib.util.spec_from_file_location("manshuo_pack", ROOT / "tools" / "pack.py")
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


def K(rel):
    return pack.keep(ROOT / rel)


# ---------- keep() 过滤 ----------
print("== keep() 过滤 ==")
for rel in ("data/app.db", "data/models/base.en/model.bin", "data/backups/app_auto_20261220.db",
            "data/audio/p1-01_0_x.webm", "data/server.err.log", "data/boom.txt",
            ".env", ".venv/Scripts/python.exe", ".venv/Lib/site-packages/x.py",
            "tools/test_iter19.py", "tools/test_fuzz.py", "tools/monkey_ui.js", "tools/test_pack.py",
            "tools/run_tests.py", "tools/build_bank.mjs", "tools/samples.mjs", "tools/p2_samples.mjs",
            "tools/seed_core.json", "web/__pycache__/x.pyc", "server/foo.log", "data/../some.zip",
            ".gitignore", "data/app.db.bak_before_users", "data/app.db.tmp_testbak"):
    check(f"不打包 {rel}", K(rel) is False, K(rel))

for rel in ("web/index.html", "web/app.js", "web/styles.css", "web/extras.js", "web/data.js",
            "server/main.py", "server/db.py", "server/seed.json", "server/scoring.py",
            "tools/bootstrap.py", "tools/launch.py", "tools/backup.py", "tools/seed.json",
            "启动网站.bat", ".env.example", "requirements.txt", "README.md", "用户手册.md"):
    check(f"保留 {rel}", K(rel) is True, K(rel))

# ---------- 真正打一次包到临时目录 ----------
print("== 打包内容 ==")
pack.main()
check("zip 已生成且非空", tmp_out.exists() and tmp_out.stat().st_size > 100_000, tmp_out.stat().st_size if tmp_out.exists() else "missing")
size_mb = tmp_out.stat().st_size / 1024 / 1024
print(f"  · 临时包大小：{size_mb:.2f} MB")
check("压缩包体积合理（< 30MB，不含本地模型 / 备份 / 录音）", size_mb < 30, round(size_mb, 2))

with zipfile.ZipFile(tmp_out) as z:
    names = z.namelist()
    bad_crc = z.testzip()
check("zip 完整可读（CRC 校验通过）", bad_crc is None, bad_crc)
check("全部文件位于「慢慢说/」目录下", names and all(n.startswith("慢慢说/") for n in names), names[:3])
check("没有 data/ 任何文件", not any("/data/" in n or n.endswith("/data") for n in names),
      [n for n in names if "/data/" in n][:5])
check("没有数据库 / 密钥 / gitignore / 日志 / pyc / zip",
      not any(n.endswith((".db", ".db-shm", ".db-wal", ".log", ".pyc", ".zip")) or n.endswith("/.env")
              or n.endswith("/.gitignore") for n in names),
      [n for n in names if n.endswith((".db", ".log", ".pyc", ".zip", "/.env"))][:5])
check("没有测试 / 开发脚本（test_* / run_tests / monkey_ui / *.mjs / seed_core / __pycache__）",
      not any("/tools/test_" in n or n.endswith("/tools/run_tests.py") or n.endswith("/monkey_ui.js")
              or n.endswith(".mjs") or n.endswith("/seed_core.json") or "__pycache__" in n for n in names),
      [n for n in names if "/tools/test_" in n or n.endswith(".mjs")][:5])
check("没有 .venv / .git / node_modules", not any(("/.venv/" in n or "/.git/" in n or "/node_modules/" in n) for n in names))
required = ["慢慢说/web/index.html", "慢慢说/web/app.js", "慢慢说/web/styles.css", "慢慢说/web/extras.js",
            "慢慢说/web/data.js", "慢慢说/server/main.py", "慢慢说/server/db.py", "慢慢说/server/seed.json",
            "慢慢说/server/scoring.py", "慢慢说/tools/bootstrap.py", "慢慢说/tools/launch.py",
            "慢慢说/启动网站.bat", "慢慢说/.env.example", "慢慢说/requirements.txt", "慢慢说/README.md", "慢慢说/用户手册.md"]
missing = [r for r in required if r not in names]
check("运行必需文件齐全（web / server / 启动脚本 / 文档）", not missing, missing)
check("没有排除 docs 截图与用户手册", "慢慢说/用户手册.md" in names and "慢慢说/README.md" in names)
check("文件总数合理（20–120 个）", 20 <= len(names) <= 120, len(names))

print(f"\n结果：{ok} 通过 / {fail} 失败")
try:
    tmp_out.unlink()
    tmp_out.parent.rmdir()
except Exception:
    pass
sys.exit(1 if fail else 0)
