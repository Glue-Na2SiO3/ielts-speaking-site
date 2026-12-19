"""拓展内容单测：web/extras.js 的话题词伙（VOCAB_PACKS，v3.19 扩到 18 话题 × 8）与每日一听（SONG_DAILY）。

用 Node 在沙箱里执行 extras.js 并导出 JSON，再在 Python 里校验：
- 语法可执行、导出两个常量
- VOCAB_PACKS 恰好 18 个话题、id 唯一、包含新增 8 个高频话题（work / family / friends / music / sport / shopping / weather / reading）
- 每个话题恰好 8 条 [英文词伙, 中文意思, 英文例句]，三条都是非空字符串，例句含英文且不与其他例句重复
- 全库英文词伙不重复、中文意思不重复（大小写不敏感）
- SONG_DAILY 至少 24 首且每首字段完整（t / a / y / mood / level / theme / why / tip / phrases≥3 / search）
"""
import json
import pathlib
import shutil
import subprocess
import sys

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


node = shutil.which("node")
check("环境有 Node.js 可执行", bool(node), node)
if not node:
    print(f"\n结果：{ok} 通过 / {fail} 失败")
    sys.exit(1)

js = (
    "const fs=require('fs'),vm=require('vm');const ctx={};vm.createContext(ctx);"
    "const src=fs.readFileSync(process.argv[1],'utf8');"
    "const out=vm.runInContext(src+';({songs:SONG_DAILY,packs:VOCAB_PACKS})',ctx);"
    "console.log(JSON.stringify(out));"
)
r = subprocess.run([node, "-e", js, str(ROOT / "web" / "extras.js")], capture_output=True, text=True, encoding="utf-8", errors="replace")
check("extras.js 语法正确且能在沙箱执行", r.returncode == 0 and r.stdout.strip().startswith("{"), r.stderr[:200])
if r.returncode != 0 or not r.stdout.strip().startswith("{"):
    print(f"\n结果：{ok} 通过 / {fail} 失败")
    sys.exit(1)
data = json.loads(r.stdout)
packs = data.get("packs") or []
songs = data.get("songs") or []

# ---------------- VOCAB_PACKS ----------------
print("== 话题词伙 VOCAB_PACKS ==")
check("导出 VOCAB_PACKS 为数组", isinstance(packs, list))
check("话题数量 18 个", len(packs) == 18, len(packs))
ids = [p.get("id") for p in packs]
check("话题 id 唯一且都非空", len(set(ids)) == len(ids) and all(isinstance(i, str) and i for i in ids), ids)
for need in ("people", "places", "daily", "study", "tech", "nature", "travel", "food", "feelings", "society",
             "work", "family", "friends", "music", "sport", "shopping", "weather", "reading"):
    check(f"包含话题 {need}", need in ids)

all_terms, all_zh, all_ex = [], [], []
bad_packs = []
for p in packs:
    items = p.get("items") or []
    ok_shape = (isinstance(p.get("name"), str) and p["name"] and isinstance(p.get("tag"), str) and p["tag"]
                and isinstance(p.get("icon"), str) and p["icon"] and len(items) == 8)
    ok_items = all(isinstance(it, list) and len(it) == 3 and all(isinstance(x, str) and x.strip() for x in it) for it in items)
    if not (ok_shape and ok_items):
        bad_packs.append(p.get("id"))
    for it in items:
        if isinstance(it, list) and len(it) == 3:
            all_terms.append(it[0].strip().lower())
            all_zh.append(it[1].strip())
            all_ex.append(it[2].strip())
check("每个话题字段完整且恰好 8 条 [词伙, 中文, 例句]", not bad_packs, bad_packs)
check("词伙总数 144 条", len(all_terms) == 144, len(all_terms))
dups = sorted({x for x in all_terms if all_terms.count(x) > 1})
check("全库英文词伙不重复", not dups, dups[:5])
dups_zh = sorted({x for x in all_zh if all_zh.count(x) > 1})
check("全库中文意思不重复", not dups_zh, dups_zh[:5])
dups_ex = sorted({x for x in all_ex if all_ex.count(x) > 1})
check("英文例句不重复", not dups_ex, dups_ex[:3])
bad_ex = [x for x in all_ex if len(x) < 15 or not any(ch.isalpha() for ch in x)]
check("例句长度合理且为英文", not bad_ex, bad_ex[:3])
bad_zh = [x for x in all_zh if len(x) < 2]
check("中文意思都非空且不少于 2 字", not bad_zh, bad_zh[:3])

# 抽查新增话题里各有一条示例内容
by_id = {p.get("id"): p for p in packs}
check("work 包示例：land a job", any(it[0] == "land a job" for it in by_id["work"]["items"]))
check("weather 包示例：get caught in the rain", any(it[0] == "get caught in the rain" for it in by_id["weather"]["items"]))
check("reading 包示例：a page-turner", any(it[0] == "a page-turner" for it in by_id["reading"]["items"]))

# ---------------- SONG_DAILY ----------------
print("== 每日一听 SONG_DAILY ==")
check("SONG_DAILY 恰好 30 首（v3.21 扩容 24 → 30）", len(songs) == 30, len(songs))
song_titles = {s.get("t") for s in songs}
for need_song in ("You've Got a Friend", "Three Little Birds", "Roar", "Castle on the Hill", "Let It Go", "What Makes You Beautiful"):
    check(f"歌单包含新增歌曲 {need_song}", need_song in song_titles)
bad_songs = []
for s in songs:
    ph = s.get("phrases") or []
    if not (isinstance(s.get("t"), str) and s["t"] and isinstance(s.get("a"), str) and s["a"]
            and isinstance(s.get("y"), int) and isinstance(s.get("why"), str) and s["why"]
            and isinstance(s.get("tip"), str) and s["tip"] and isinstance(s.get("search"), str) and s["search"]
            and isinstance(ph, list) and len(ph) >= 3 and all(isinstance(x, list) and len(x) == 2 for x in ph)):
        bad_songs.append(s.get("t"))
check("每首歌字段完整（歌名 / 歌手 / 年份 / 推荐语 / 方法 / ≥3 表达 / 搜索词）", not bad_songs, bad_songs[:3])
titles = [s.get("t") for s in songs]
check("歌名不重复", len(set(titles)) == len(titles))

# ---------------- EXPRESSIONS（web/data.js）与 seed.json 一致性（v3.20） ----------------
print("== 高分表达 EXPRESSIONS 与 seed.json ==")
js2 = (
    "const fs=require('fs'),vm=require('vm');const ctx={};vm.createContext(ctx);"
    "const src=fs.readFileSync(process.argv[1],'utf8');"
    "const out=vm.runInContext(src+';({expressions:EXPRESSIONS,notes:NOTES})',ctx);"
    "console.log(JSON.stringify(out));"
)
r2 = subprocess.run([node, "-e", js2, str(ROOT / "web" / "data.js")], capture_output=True, text=True, encoding="utf-8", errors="replace")
check("data.js 语法正确且可导出 EXPRESSIONS / NOTES", r2.returncode == 0 and r2.stdout.strip().startswith("{"), r2.stderr[:200])
exp = []
if r2.returncode == 0 and r2.stdout.strip().startswith("{"):
    exp = json.loads(r2.stdout).get("expressions") or []
check("EXPRESSIONS 解析为数组", isinstance(exp, list) and len(exp) > 0, len(exp))
check("高分表达 5 组 / 44 条（原 4 组 32 条 + 讨论与收束 12 条）",
      len(exp) == 5 and sum(len(g.get("items") or []) for g in exp) == 44,
      [(g.get("name"), len(g.get("items") or [])) for g in exp])
names = [g.get("name") for g in exp]
check("包含新分组「讨论与收束」", "讨论与收束" in names, names)
newg = next((g for g in exp if g.get("name") == "讨论与收束"), {})
items_new = newg.get("items") or []
check("讨论与收束 12 条且都是非空英文句型",
      len(items_new) == 12 and all(isinstance(x, str) and len(x) >= 4 and any(c.isalpha() for c in x) for x in items_new),
      items_new[:3])
all_exp = [x for g in exp for x in (g.get("items") or [])]
check("全库高分表达不重复", len(all_exp) == len(set(all_exp)) and len(all_exp) == 44,
      [x for x in set(all_exp) if all_exp.count(x) > 1][:5])
seed_path = ROOT / "server" / "seed.json"
seed = json.loads(seed_path.read_text(encoding="utf-8"))
check("server/seed.json 的 expressions 与 data.js 完全一致", seed.get("expressions") == exp)
seed_notes = json.loads(r2.stdout).get("notes") if r2.stdout.strip().startswith("{") else None
check("server/seed.json 的 notes 与 data.js 一致", seed.get("notes") == seed_notes)
p1, p2, p3 = seed.get("part1") or [], seed.get("part2") or [], seed.get("part3") or []
total_q = sum(len(t.get("qs") or []) for t in p1) + len(p2) + sum(len(t.get("qs") or []) for t in p3)
check("题库规模未变（178 / 192 / 168，共 11,469 题）",
      len(p1) == 178 and len(p2) == 192 and len(p3) == 168 and total_q == 11469,
      (len(p1), len(p2), len(p3), total_q))
q_em = sum(1 for t in p1 + p3 for q in (t.get("qs") or []) if not q.get("a"))
check("Part 1/3 题目范文仍完整（缺失 0 条）", q_em == 0, q_em)

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
