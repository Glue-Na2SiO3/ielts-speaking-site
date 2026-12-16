"""边界情况测试：空内容 / 极短答案 / Part 2 长答案 / 跑题。"""
import json
import time
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000"


def post(path, payload, timeout=120):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload, ensure_ascii=False).encode(),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


cases = [
    ("空内容", "p1-01#0", ""),
    ("极短", "p1-02#0", "Yes."),
    ("Part2 卡片", "p2-01#0",
     "I'd like to talk about my uncle, who is genuinely the best cook I know. "
     "He runs a tiny noodle place near my old high school, and he has been doing it for almost "
     "twenty years. I first realised how good he was when I was about ten; my parents were both "
     "working late, so I stayed at his shop and he made me a bowl of hand-pulled noodles with "
     "beef and chilli oil. The smell alone was enough to make me hungry. What impresses me most "
     "is not just the taste but the way he treats food: he tastes the soup three or four times "
     "before serving, and he never rushes. He also remembers what every regular customer likes, "
     "which is why the queue outside is always long. And honestly, I think that is why I admire "
     "him so much - he is not chasing anything fancy, he just does one simple thing properly, "
     "every single day. So yes, he is the person I would pick if I had to name the best cook "
     "I have ever met."),
]

for name, qid, text in cases:
    t0 = time.time()
    code, rep = post("/api/review", {"question_id": qid, "transcript": text})
    cost = time.time() - t0
    if code != 200:
        print(f"[{name}] HTTP {code} -> {rep}")
        continue
    print(f"[{name}] {cost:.1f}s engine={rep.get('engine')} total={rep.get('total')} "
          f"words={rep.get('words')} dims={[d['score'] for d in rep.get('dims', [])]}")
    print("   bad:", (rep.get('bad') or [''])[0][:110])
    print("   rewrite:", (rep.get('rewrite') or '')[:90])
