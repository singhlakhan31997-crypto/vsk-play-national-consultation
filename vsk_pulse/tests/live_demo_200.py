"""Visible live-browser 200-official Auditorium demo against http://127.0.0.1:8090."""
from __future__ import annotations

import asyncio
import json
import threading
import time
import urllib.request

import aiohttp
from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:8090"
MOD_KEY = "vsk2026"

STATES = [
    "Assam", "Maharashtra", "Karnataka", "Gujarat", "Uttar Pradesh", "Kerala",
    "Tamil Nadu", "Odisha", "Bihar", "Rajasthan", "Delhi", "West Bengal",
    "Madhya Pradesh", "Telangana", "Punjab", "Haryana",
]

WORDS_200 = [
    ("Accountability", 28), ("पारदर्शिता", 22), ("Offline Sync", 20), ("Attendance", 18),
    ("Data Quality", 16), ("Real-time", 14), ("Teacher Support", 13), ("गुणवत्ता", 12),
    ("Early Alert", 11), ("Interoperability", 10), ("Simplicity", 9), ("DPDP Privacy", 8),
    ("Training", 7), ("Mentorship", 6), ("Learning Gains", 6),
]

TEXTS_200 = [
    "Deploy offline-first mobile sync because rural blocks face frequent internet drops.",
    "Unify UDISE+ and state attendance APIs so teachers never do double data entry.",
    "Provide weekly DIET mentor action playbooks rather than raw tables alone.",
    "Enforce strict DPDP privacy and role-based access control across all district views.",
    "Automate morning attendance nudges and link them to block remedial teams.",
    "Add Hindi and Assamese UI labels for cluster-level MIS coordinators.",
]


def run_coro(coro):
    box = {}
    def _t():
        try:
            box["res"] = asyncio.run(coro)
        except Exception as e:
            box["err"] = e
    th = threading.Thread(target=_t)
    th.start()
    th.join()
    if "err" in box:
        raise box["err"]
    return box.get("res")


def api_post(path: str, body: dict) -> dict:
    req = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Moderator-Key": MOD_KEY, "X-Sim-Client": "1"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


async def join_wave(code: str, start: int, count: int) -> list[str]:
    connector = aiohttp.TCPConnector(limit=0)
    async with aiohttp.ClientSession(connector=connector) as http:
        async def one(i: int) -> str:
            async with http.post(
                f"{BASE_URL}/api/pulse/sessions/{code}/join",
                headers={"X-Sim-Client": "1"},
                json={"stateUt": STATES[i % len(STATES)], "displayName": f"Official-{i+1}"},
            ) as r:
                return (await r.json())["participantId"]
        return await asyncio.gather(*(one(i) for i in range(start, start + count)))


async def submit_wave(code: str, qid: str, payloads: list[dict], pids: list[str]) -> None:
    connector = aiohttp.TCPConnector(limit=0)
    async with aiohttp.ClientSession(connector=connector) as http:
        sem = asyncio.Semaphore(50)
        async def one(pid: str, pl: dict):
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/pulse/sessions/{code}/respond",
                    headers={"X-Participant": pid, "X-Sim-Client": "1"},
                    json={"questionId": qid, "payload": pl},
                ) as r:
                    return r.status
        await asyncio.gather(*(one(pid, pl) for pid, pl in zip(pids, payloads)))


def stream_200(code: str, qid: str, payloads: list[dict], pids: list[str]) -> None:
    # Stream in 5 waves so the user watches live animations grow smoothly on screen
    for i in range(0, 200, 40):
        run_coro(submit_wave(code, qid, payloads[i : i + 40], pids[i : i + 40]))
        time.sleep(0.55)


def main() -> None:
    sess = api_post("/api/pulse/sessions", {"title": "Guwahati National Consultation — Live 200 Demo", "isSimulation": True, "loadPreset": True})
    code = sess["code"]
    qs = sess["session"]["questions"]
    q_by_type = {q["qType"]: q for q in qs}
    print(f"LIVE DEMO SESSION: {BASE_URL}/pulse/screen/{code}", flush=True)
    print(f"STUDIO URL:        {BASE_URL}/pulse/studio/{code}", flush=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False, args=["--start-maximized"])
        ctx = browser.new_context(no_viewport=True)
        screen = ctx.new_page()
        screen.goto(f"{BASE_URL}/pulse/screen/{code}", wait_until="networkidle")
        time.sleep(1.5)

        # 1. Watch 200 officials join the Lobby in waves
        pids: list[str] = []
        for s in range(0, 200, 40):
            pids.extend(run_coro(join_wave(code, s, 40)))
            time.sleep(0.6)
        time.sleep(1.8)

        # 2. Single Choice (Columns grow live)
        sc = q_by_type["single_choice"]
        api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": sc["id"]})
        weights = [0, 0, 0, 1, 1, 2, 3, 4, 5, 5, 5, 5]
        stream_200(code, sc["id"], [{"choiceIndex": weights[i % len(weights)]} for i in range(200)], pids)
        time.sleep(2.5)

        # 3. Word Cloud (English + Hindi)
        wc = q_by_type["word_cloud"]
        api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": wc["id"]})
        word_pool = [w for w, c in WORDS_200 for _ in range(c)]
        stream_200(code, wc["id"], [{"word": word_pool[i % len(word_pool)]} for i in range(200)], pids)
        time.sleep(3.0)

        # 4. Rating Scale
        rt = q_by_type["rating"]
        api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": rt["id"]})
        rate_pool = [2, 3, 3, 4, 4, 4, 4, 5, 5, 5]
        stream_200(code, rt["id"], [{"rating": rate_pool[i % len(rate_pool)]} for i in range(200)], pids)
        time.sleep(2.5)

        # 5. Open Text Wall + AI Collective Synthesis
        ot = q_by_type["open_text"]
        api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": ot["id"]})
        stream_200(code, ot["id"], [{"text": f"{TEXTS_200[i % len(TEXTS_200)]} [{STATES[i % len(STATES)]}]"} for i in range(200)], pids)
        time.sleep(2.5)

        api_post(f"/api/pulse/sessions/{code}/questions/{ot['id']}/ai/generate", {})
        api_post(f"/api/pulse/sessions/{code}/questions/{ot['id']}/ai/publish", {})
        time.sleep(8.0)
        browser.close()
    print("LIVE_VISIBLE_DEMO_COMPLETE")


if __name__ == "__main__":
    main()
