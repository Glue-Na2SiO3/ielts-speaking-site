"""打包发布：生成一个干净的 zip，可以直接发给用户。

python tools/pack.py
"""
from __future__ import annotations

import os
import pathlib
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
# 允许测试或自定义输出路径（默认放在项目上级目录）
OUT = pathlib.Path(os.environ.get("MANSHUO_PACK_OUT") or (ROOT.parent / "慢慢说-雅思口语练习.zip"))

# 整个 data/ 都不发货：app.db 含用户数据与 API Key，backups 含历史数据库，audio 含录音，
# models 是本地 whisper 模型（100MB+），logs 无意义；用户首次启动会自动创建 data/ 并初始化数据库。
SKIP_DIRS = {".venv", "__pycache__", ".git", "backups", "audio", "data", "node_modules", ".idea", ".vscode"}
SKIP_FILES = {".env", "app.db", "app.db-shm", "app.db-wal",
              ".gitignore", "打包发布.bat", "打开网站.bat", "使用说明.md"}
SKIP_SUFFIX = {".pyc", ".log", ".zip"}

# 开发期自测脚本，不发给用户
DEV_TOOLS = {"test_llm.py", "test_edge.py", "test_upload.py", "smoke_test.py",
             "export_seed.mjs", "test_api_all.py", "test_users.py",
             "test_last_user_guard.py", "test_user_keys.py", "test_iter2.py", "test_iter2b.py",
             "test_iter3.py", "test_iter4.py", "test_iter5.py", "test_iter6.py",
             "test_iter7.py", "test_iter8.py", "test_iter9.py", "test_iter10.py",
             "test_scoring.py", "test_llm_errors.py", "test_seed_sync.py", "test_auto_backup.py",
             "test_profile_custom.py", "test_progress.py", "test_phrases.py", "test_mocks.py", "test_iter11.py", "test_iter12.py", "test_iter13.py", "test_iter14.py", "test_iter15.py", "test_iter16.py", "test_iter17.py", "test_iter18.py", "test_iter19.py", "test_pack.py", "test_extras.py", "test_offline_review.py", "smoke_release.py", "test_fuzz.py", "monkey_ui.js",
             "build_bank.mjs", "samples.mjs", "p2_samples.mjs", "seed_core.json",
             "run_tests.py",
             "_dump_schema.py", "_check_data.py", "_peek_ids.py", "_peek_ai.py"}
SKIP_EXTRA = {f"tools/{name}" for name in DEV_TOOLS}


def keep(p: pathlib.Path) -> bool:
    rel = p.relative_to(ROOT)
    if any(part in SKIP_DIRS for part in rel.parts[:-1]):
        return False
    if p.name in SKIP_FILES or p.suffix in SKIP_SUFFIX:
        return False
    # 数据库连同一切备份（可能含用户数据和 API Key）都不发货
    if p.name.startswith("app.db"):
        return False
    if rel.as_posix() in SKIP_EXTRA:
        return False
    if rel.parts[:1] == ("data",) and p.suffix in {".png", ".jpg", ".md", ".py"}:
        return False
    return True


def main() -> None:
    files = [p for p in ROOT.rglob("*") if p.is_file() and keep(p)]
    total = sum(p.stat().st_size for p in files)

    if OUT.exists():
        OUT.unlink()
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for p in files:
            z.write(p, pathlib.Path("慢慢说") / p.relative_to(ROOT))

    print(f"打包完成：{OUT}")
    print(f"文件数 {len(files)}，原始大小 {total/1024/1024:.1f} MB，压缩包 {OUT.stat().st_size/1024/1024:.1f} MB")
    print("用户解压后双击『启动网站.bat』即可。")


if __name__ == "__main__":
    main()



