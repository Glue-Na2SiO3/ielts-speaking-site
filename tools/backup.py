"""数据库备份：python tools/backup.py   （热备份，服务运行时也能用）"""
import datetime as dt
import pathlib
import sqlite3

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = ROOT / "data" / "app.db"
out_dir = ROOT / "data" / "backups"
out_dir.mkdir(parents=True, exist_ok=True)

target = out_dir / f"app_{dt.datetime.now():%Y%m%d_%H%M%S}.db"

with sqlite3.connect(src) as s, sqlite3.connect(target) as d:
    s.backup(d)

# 只保留最近 20 份
old = sorted(out_dir.glob("app_*.db"))[:-20]
for f in old:
    f.unlink()

print("已备份 ->", target)
print("当前备份数：", len(list(out_dir.glob('app_*.db'))))
