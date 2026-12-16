"""用临时库验证：最后一个用户不能删（不碰真实 data/app.db）。"""
import pathlib
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import db  # noqa: E402

tmp = pathlib.Path(tempfile.mkdtemp()) / "guard.db"
db.DB_PATH = tmp
db.init_db()

users = db.users()
print("初始用户:", users)
assert len(users) >= 1

if len(users) == 1:
    try:
        db.delete_user(users[0]["id"])
        print("FAIL 最后一个用户竟然被删了")
        sys.exit(1)
    except ValueError as exc:
        print("PASS 最后一个用户被拒绝:", exc)

# 建两个人，删掉一个后另一个仍能删，但删到只剩一个时被拒
a = db.create_user("甲")
b = db.create_user("乙")
db.delete_user(a["id"])
print("PASS 删掉甲后剩余:", [u["name"] for u in db.users()])
db.delete_user(b["id"])
print("PASS 删掉乙后剩余:", [u["name"] for u in db.users()])
try:
    db.delete_user(users[0]["id"])
    print("FAIL 删到最后一个竟然成功")
    sys.exit(1)
except ValueError as exc:
    print("PASS 删到最后一个被拒绝:", exc)

print("guard ok")


