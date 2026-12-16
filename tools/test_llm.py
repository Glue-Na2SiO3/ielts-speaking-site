"""真·大模型复盘联调：python tools/test_llm.py <api_key>"""
import json
import sys
import time
import urllib.request

BASE = "http://127.0.0.1:8000"


def post(path, payload, timeout=120):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload, ensure_ascii=False).encode(),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def put(path, payload):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload, ensure_ascii=False).encode(),
        method="PUT",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


key = sys.argv[1]
cur = put("/api/ai", {"provider": "deepseek",
                      "base_url": "https://api.deepseek.com/v1",
                      "model": "deepseek-chat",
                      "api_key": key})
print("保存配置 ->", cur["current"]["provider_label"], cur["current"]["model"],
      "has_key=", cur["current"]["has_key"], "ready=", cur["current"]["ready"])

t0 = time.time()
print("连通测试 ->", post("/api/ai/test", {}), f"{time.time()-t0:.1f}s")

samples = [
    ("p1-01#0", "I am a sophomore majoring in computer science at Xidian University. "
                "Um, I spend most of my day in the lab, you know, because I really enjoy building "
                "small projects with my classmates. It is, uh, quite challenging but I learn a lot. "
                "For example, last month we made a small chat app, and it taught me how to debug "
                "under pressure."),
    ("p3-01#0", "Well, I think technology has changed the way we study in many ways. First, "
                "students can find information much faster than before. But on the other hand, "
                "I think it also makes people lazy, because they just copy answers from the "
                "internet instead of thinking by themselves. So I would say it depends on how "
                "we use it."),
]

for qid, text in samples:
    t0 = time.time()
    rep = post("/api/review", {"question_id": qid, "transcript": text})
    cost = time.time() - t0
    print(f"\n=== {qid}  {cost:.1f}s ===")
    print("engine:", rep.get("engine"), "total:", rep.get("total"),
          "words:", rep.get("words"), "fillers:", rep.get("fillers"))
    print("dims:", [(d["name"], d["score"]) for d in rep.get("dims", [])])
    print("good:", rep.get("good"))
    print("bad:", rep.get("bad"))
    print("rewrite:", (rep.get("rewrite") or "")[:180])
    print("fallback:", rep.get("fallback_reason"))

print("\nOK")
