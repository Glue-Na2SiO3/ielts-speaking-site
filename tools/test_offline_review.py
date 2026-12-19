"""纯离线复盘增强评估单测（v3.28）：web/offline_review.js 与 server/scoring.py 对齐。

用 Node 加载 web/offline_review.js，对同一批文本 / 语音指标与 Python 规则引擎逐项比对：
- 逐句诊断问题类型 / issue_count / 每条 problem 的 better 与 sentence
- 高分替换 from/to/note、逻辑建议条数与文案
- 发音预估：纯文本 / 语音指标（语速、停顿、最长停顿）/ 严格度 ±0.4 / 脏指标丢弃 / 0–9 夹紧
- 空文本、干净答案、无 DOM 依赖、无网络依赖
"""
import json
import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server import scoring  # noqa: E402

ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {name}")
    else:
        fail += 1
        print(f"  FAIL  {name} {extra}")


BAD_TEXT = (
    "I very like my hometown. I I think it is very big and there have many people. "
    "Um, yesterday I go to the park and do a mistake, I mean I take a photo. "
    "I am agree with you because it is very good. For example, my hometown is beautiful. "
    "So overall, I really enjoy it."
)
GOOD_TEXT = (
    "Well, I'd say my hometown is a great place to grow up. The main reason is that it's small enough "
    "to get around on foot, which means I can meet friends in ten minutes. For example, last summer "
    "we cycled along the river almost every evening. That said, job opportunities are limited, so many "
    "young people move to bigger cities. So overall, I really enjoy going back during holidays."
)
PLAIN_TEXT = "I like music. It is nice. I listen every day."
EMPTY_TEXT = ""
SPEECH_GOOD = {"wpm": 140, "seconds": 30, "pauses": 1, "longest_pause": 1}
SPEECH_BAD = {"wpm": 60, "seconds": 30, "pauses": 12, "longest_pause": 6}
SPEECH_DIRTY = {"wpm": "abc", "seconds": -3, "pauses": 10 ** 9}

node = shutil.which("node")
check("环境有 Node.js 可执行", bool(node), node)
if not node:
    print(f"\n结果：{ok} 通过 / {fail} 失败")
    sys.exit(1)

js = r"""
const m = require(process.argv[1]);
const payload = JSON.parse(process.argv[2]);
const out = {};
for (const [k, text] of Object.entries(payload.texts)) {
  out[k] = {
    diag: m.diagnose(text),
    pron_text: m.estimatePronunciation(text),
    extras_plain: m.reviewExtras(text),
    lenient: m.estimatePronunciation(text, payload.speechGood, 'lenient').score,
    standard: m.estimatePronunciation(text, payload.speechGood, 'standard').score,
    strict: m.estimatePronunciation(text, payload.speechGood, 'strict').score,
  };
  out[k].pron_good = m.estimatePronunciation(text, payload.speechGood);
  out[k].pron_bad = m.estimatePronunciation(text, payload.speechBad);
  out[k].pron_dirty = m.estimatePronunciation(text, payload.speechDirty);
  out[k].extras_audio = m.reviewExtras(text, payload.speechGood);
}
out.has_global = typeof globalThis.offlineReviewExtras === 'function' && typeof globalThis.offlineDiagnose === 'function';
out.string_speech = m.estimatePronunciation(payload.texts.bad, { wpm: '140', seconds: '30', pauses: '1', longest_pause: '1' }).source;
out.ceil = m.estimatePronunciation('hi', { wpm: 0, seconds: 1, pauses: 999, longest_pause: 0 }).score;
console.log(JSON.stringify(out));
"""

payload = {
    "texts": {"bad": BAD_TEXT, "good": GOOD_TEXT, "plain": PLAIN_TEXT, "empty": EMPTY_TEXT, "weird": "<script>alert(1)</script> I I I am agree. " + "a" * 500},
    "speechGood": SPEECH_GOOD,
    "speechBad": SPEECH_BAD,
    "speechDirty": SPEECH_DIRTY,
}
r = subprocess.run([node, "-e", js, str(ROOT / "web" / "offline_review.js"), json.dumps(payload)],
                   capture_output=True, text=True, encoding="utf-8", errors="replace")
check("offline_review.js 可在无 DOM 的 Node 沙箱加载并执行", r.returncode == 0 and r.stdout.strip().startswith("{"), r.stderr[:240])
if r.returncode != 0 or not r.stdout.strip().startswith("{"):
    print(f"\n结果：{ok} 通过 / {fail} 失败")
    sys.exit(1)
js_out = json.loads(r.stdout)

print("== 逐句诊断 / 高分替换 / 逻辑建议：与 Python scoring 对齐 ==")
for key, text in (("bad", BAD_TEXT), ("good", GOOD_TEXT), ("plain", PLAIN_TEXT), ("empty", EMPTY_TEXT), ("weird", "<script>alert(1)</script> I I I am agree. " + "a" * 500)):
    py = scoring.diagnose(text)
    jsd = js_out[key]["diag"]
    check(f"{key}：issue_count 与 Python 一致（{py['issue_count']}）", jsd["issue_count"] == py["issue_count"], (jsd["issue_count"], py["issue_count"]))
    check(f"{key}：逐句诊断逐条一致（类型 / 文本 / 替换 / 提示）",
          jsd["issues"] == py["issues"],
          ([ (i.get("index"), [(p.get("type"), p.get("text"), p.get("better")) for p in i.get("problems", [])]) for i in jsd["issues"]][:2],
           [(i.get("index"), [(p.get("type"), p.get("text"), p.get("better")) for p in i.get("problems", [])]) for i in py["issues"]][:2]))
    check(f"{key}：高分替换与 Python 一致", jsd["upgrades"] == py["upgrades"], (jsd["upgrades"][:2], py["upgrades"][:2]))
    check(f"{key}：逻辑建议与 Python 一致", jsd["logic_tips"] == py["logic_tips"], (jsd["logic_tips"], py["logic_tips"]))

bad = js_out["bad"]["diag"]
types = {pb["type"] for it in bad["issues"] for pb in it["problems"]}
check("BAD_TEXT 覆盖六类问题（filler/repetition/self_fix/chinglish/grammar/collocation）",
      {"filler", "repetition", "self_fix", "chinglish", "grammar", "collocation"} <= types, types)
check("每个 problem 都有 type/label/text/better/hint",
      all({"type", "label", "text", "better", "hint"} <= set(pb) for it in bad["issues"] for pb in it["problems"]))
check("空文本安全返回空结构", js_out["empty"]["diag"] == {"issues": [], "issue_count": 0, "upgrades": [], "logic_tips": []}, js_out["empty"]["diag"])
check("全局暴露 offlineDiagnose / offlineEstimatePronunciation / offlineReviewExtras", js_out["has_global"])

print("== 发音预估：与 Python scoring 对齐 ==")
for key, text in (("bad", BAD_TEXT), ("good", GOOD_TEXT), ("plain", PLAIN_TEXT), ("empty", EMPTY_TEXT)):
    py_t = scoring.estimate_pronunciation(text)
    py_g = scoring.estimate_pronunciation(text, SPEECH_GOOD)
    py_b = scoring.estimate_pronunciation(text, SPEECH_BAD)
    py_d = scoring.estimate_pronunciation(text, SPEECH_DIRTY)
    jt, jg, jb, jd = js_out[key]["pron_text"], js_out[key]["pron_good"], js_out[key]["pron_bad"], js_out[key]["pron_dirty"]
    check(f"{key}：纯文本发音预估一致（score/source/label/weak_points）",
          (jt["score"], jt["source"], jt["label"], jt["weak_points"]) == (py_t["score"], py_t["source"], py_t["label"], py_t["weak_points"]),
          ((jt["score"], jt["source"], jt["weak_points"]), (py_t["score"], py_t["source"], py_t["weak_points"])))
    check(f"{key}：语音指标发音预估一致（好指标 wpm=140）",
          (jg["score"], jg["source"], jg["metrics"], jg["weak_points"]) == (py_g["score"], py_g["source"], py_g["metrics"], py_g["weak_points"]),
          ((jg["score"], jg["metrics"], jg["weak_points"]), (py_g["score"], py_g["metrics"], py_g["weak_points"])))
    check(f"{key}：语音指标发音预估一致（差指标 wpm=60 / 停顿多）",
          (jb["score"], jb["source"], jb["metrics"], jb["weak_points"]) == (py_b["score"], py_b["source"], py_b["metrics"], py_b["weak_points"]),
          ((jb["score"], jb["metrics"], jb["weak_points"]), (py_b["score"], py_b["metrics"], py_b["weak_points"])))
    check(f"{key}：脏指标全部丢弃后退回纯文本估算", (jd["score"], jd["source"]) == (py_d["score"], py_d["source"]), (jd["score"], jd["source"], py_d["score"], py_d["source"]))

badr = js_out["bad"]
check("干净指标分数高于差指标", badr["pron_good"]["score"] > badr["pron_bad"]["score"], (badr["pron_good"]["score"], badr["pron_bad"]["score"]))
check("严格度偏移：lenient = standard + 0.4，strict = standard - 0.4",
      round(badr["lenient"] - badr["standard"], 1) == 0.4 and round(badr["standard"] - badr["strict"], 1) == 0.4,
      (badr["lenient"], badr["standard"], badr["strict"]))
check("字符串数字语音指标可解析为 audio 来源", js_out["string_speech"] == "audio", js_out["string_speech"])
check("极端指标夹紧在 0–9", 0 <= js_out["ceil"] <= 9, js_out["ceil"])
check("reviewExtras 合并四块增强字段（issues/issue_count/upgrades/logic_tips/pronunciation）",
      {"issues", "issue_count", "upgrades", "logic_tips", "pronunciation"} <= set(badr["extras_audio"]) and badr["extras_audio"]["pronunciation"]["source"] == "audio")
check("reviewExtras 纯文本也带发音预估（source=text）", badr["extras_plain"]["pronunciation"]["source"] == "text")

print(f"\n结果：{ok} 通过 / {fail} 失败")
sys.exit(1 if fail else 0)
