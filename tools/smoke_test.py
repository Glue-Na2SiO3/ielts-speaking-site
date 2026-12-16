"""接口自测：python tools/smoke_test.py"""
import json
import urllib.request

BASE = "http://127.0.0.1:8000"


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=10) as r:
        return json.loads(r.read().decode())


def send(method, path, payload=None):
    data = json.dumps(payload or {}, ensure_ascii=False).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def main():
    health = get("/api/health")
    print("health:", health["ok"], health["db"]["part1"], "llm=", health["llm"]["enabled"])

    qid = "p1-01#0"
    saved = send("PUT", f"/api/answers/{qid.replace('#', '%23')}", {
        "content": "<p>I am a full-time student at a university in Xi an. "
                   "Mainly because I like coding, so I spend most of my time in the lab.</p>"
    })
    print("save:", saved)

    state = get("/api/state")
    print("state answers:", list(state["answers"].keys())[:5], "count=", len(state["answers"]))

    rep = send("POST", "/api/review", {
        "question_id": qid,
        "transcript": "I am a full-time student at a university in Xi an. Mainly because I like "
                      "coding, so I spend most of my time in the lab, you know, and I also, um, "
                      "do some projects with my classmates."
    })
    print("review:", rep["total"], rep["engine"], rep["words"], "words",
          [(d["name"], d["score"]) for d in rep["dims"]])
    print("good:", rep["good"][:1])
    print("bad:", rep["bad"][:1])

    with urllib.request.urlopen(BASE + "/api/export/topic/p1-01", timeout=10) as r:
        text = r.read().decode()
    print("export head:", text.splitlines()[0], "| lines:", len(text.splitlines()))

    topics = get("/api/topics?part=2")
    print("part2 topics:", len(topics["topics"]), "first:", topics["topics"][0]["name"])

    print("OK 全部接口通过")


if __name__ == "__main__":
    main()
