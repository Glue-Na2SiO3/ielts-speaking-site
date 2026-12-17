"""迭代专项：启动时每日自动备份数据库（同日不重复、保留最近 20 份、不动手动备份）。"""
import datetime as dt
import pathlib
import shutil
import sqlite3
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import db  # noqa: E402

ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


tmp = pathlib.Path(tempfile.mkdtemp(prefix="manshuo_backup_"))
orig = (db.DATA_DIR, db.DB_PATH, db.AUDIO_DIR, db.SEED_FILE)
try:
    db.DATA_DIR = tmp
    db.DB_PATH = tmp / "app.db"
    db.AUDIO_DIR = tmp / "audio"
    db.SEED_FILE = ROOT / "server" / "seed.json"
    db.init_db()
    u = db.create_user("备份用户")["id"]
    db.save_answer(u, "p1-01#0", "<p>backup me</p>")

    print("== 每日自动备份 ==")
    first = db.auto_backup()
    today = dt.datetime.now().strftime("%Y%m%d")
    check("首次启动生成当日自动备份", first is not None and first.exists() and first.name == f"app_auto_{today}.db", first)
    backup_answers = None
    if first is not None:
        bcon = sqlite3.connect(first)
        try:
            backup_answers = bcon.execute("SELECT COUNT(*) FROM answers").fetchone()[0]
        finally:
            bcon.close()
    check("自动备份是有效 SQLite 且含用户答案", backup_answers == 1, backup_answers)
    check("同一天再次启动不重复备份", db.auto_backup() is None, "")

    print("== 自动备份只保留最近 20 份 ==")
    backups = tmp / "backups"
    if first:
        first.unlink()
    for i in range(1, 26):
        (backups / f"app_auto_202401{i:02d}.db").write_bytes(b"old")
    manual = backups / "app_20240101_120000.db"
    manual.write_bytes(b"manual")
    second = db.auto_backup()
    autos = sorted(backups.glob("app_auto_*.db"))
    check("重新生成当日备份", second is not None and second.exists(), second)
    check("自动备份数量不超过 20", len(autos) == 20, len(autos))
    check("最旧的自动备份被清理", not (backups / "app_auto_20240101.db").exists(), "")
    check("手动备份文件不受影响", manual.exists(), "")
finally:
    db.DATA_DIR, db.DB_PATH, db.AUDIO_DIR, db.SEED_FILE = orig
    shutil.rmtree(tmp, ignore_errors=True)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(0 if fail == 0 else 1)
