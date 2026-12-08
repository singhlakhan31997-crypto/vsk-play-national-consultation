"""Live 200-Response Auditorium Visual & Concurrency Test for VSK Pulse.

Opens a real 1280x720 Chromium Auditorium Screen, drives 200 concurrent async HTTP clients
across Single Choice, Word Cloud (English + Hindi), Rating, Ranking, Open Text, and
AI Collective Intelligence (200 responses analysed), and captures live screenshots.
"""
from __future__ import annotations

import asyncio
import json
import os
import random
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

import aiohttp
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(exist_ok=True)

PORT = 8099
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk2026"
TEST_DB = ROOT / "test_200.db"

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


def cleanup_db() -> None:
    for suf in ("", "-wal", "-shm"):
        p = Path(str(TEST_DB) + suf)
        if p.exists():
            p.unlink()


def wait_server() -> None:
    deadline = time.time() + 12.0
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE_URL}/healthz", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("Server failed to start")


async def join_200(code: str) -> list[str]:
    connector = aiohttp.TCPConnector(limit=0)
    async with aiohttp.ClientSession(connector=connector) as http:
        sem = asyncio.Semaphore(80)

        async def one(i: int) -> str:
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/pulse/sessions/{code}/join",
                    headers={"X-Sim-Client": "1"},
                    json={"stateUt": STATES[i % len(STATES)], "displayName": f"Official-{i+1}"},
                ) as r:
                    assert r.status == 200
                    return (await r.json())["participantId"]

        return await asyncio.gather(*(one(i) for i in range(200)))


async def submit_200(code: str, qid: str, payloads: list[dict], pids: list[str]) -> None:
    connector = aiohttp.TCPConnector(limit=0)
    async with aiohttp.ClientSession(connector=connector) as http:
        sem = asyncio.Semaphore(80)

        async def one(pid: str, pl: dict) -> None:
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/pulse/sessions/{code}/respond",
                    headers={"X-Participant": pid, "X-Sim-Client": "1"},
                    json={"questionId": qid, "payload": pl},
                ) as r:
                    assert r.status == 200, await r.text()

        await asyncio.gather(*(one(pid, pl) for pid, pl in zip(pids, payloads)))


def run_coro(coro) -> object:
    box: dict = {}

    def _target() -> None:
        try:
            box["res"] = asyncio.run(coro)
        except Exception as exc:
            box["err"] = exc

    t = threading.Thread(target=_target)
    t.start()
    t.join()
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


def main() -> None:
    cleanup_db()
    env = os.environ.copy()
    env["VSK_PULSE_BIND"] = "127.0.0.1"
    env["VSK_PULSE_PORT"] = str(PORT)
    env["VSK_MOD_KEY"] = MOD_KEY
    env["VSK_PULSE_DB"] = str(TEST_DB)
    env["VSK_SIM_ENABLED"] = "1"
    env["VSK_AI_PROVIDER"] = "local"

    proc = subprocess.Popen(
        [sys.executable, str(ROOT / "server.py")],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    try:
        wait_server()
        sess = api_post("/api/pulse/sessions", {"title": "Guwahati National Consultation — 200 Officials Live", "isSimulation": True, "loadPreset": True})
        code = sess["code"]
        qs = sess["session"]["questions"]
        q_by_type = {q["qType"]: q for q in qs}

        pids = asyncio.run(join_200(code))
        print(f"Joined 200 officials into {code}")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            screen = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
            screen.goto(f"{BASE_URL}/pulse/screen/{code}", wait_until="networkidle")

            # 1. Single Choice (200 votes)
            sc = q_by_type["single_choice"]
            api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": sc["id"]})
            weights = [0, 0, 0, 1, 1, 2, 3, 4, 5, 5, 5, 5]
            run_coro(submit_200(code, sc["id"], [{"choiceIndex": weights[i % len(weights)]} for i in range(200)], pids))
            screen.wait_for_function("() => document.body.innerText.includes('200')", timeout=8000)
            time.sleep(0.7)
            screen.screenshot(path=str(EVIDENCE / "live_200_columns.png"))

            # 2. Word Cloud (200 English + Hindi words)
            wc = q_by_type["word_cloud"]
            api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": wc["id"]})
            word_pool = [w for w, c in WORDS_200 for _ in range(c)]
            word_payloads = [{"word": word_pool[i % len(word_pool)]} for i in range(200)]
            run_coro(submit_200(code, wc["id"], word_payloads, pids))
            screen.wait_for_function("() => document.querySelectorAll('.wc-word').length >= 10", timeout=8000)
            time.sleep(0.8)
            screen.screenshot(path=str(EVIDENCE / "live_200_wordcloud.png"))

            # 3. Rating Scale (200 votes)
            rt = q_by_type["rating"]
            api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": rt["id"]})
            rate_pool = [2, 3, 3, 4, 4, 4, 4, 5, 5, 5]
            run_coro(submit_200(code, rt["id"], [{"rating": rate_pool[i % len(rate_pool)]} for i in range(200)], pids))
            screen.wait_for_function("() => document.body.innerText.includes('HALL AVERAGE')", timeout=8000)
            time.sleep(0.7)
            screen.screenshot(path=str(EVIDENCE / "live_200_rating.png"))

            # 4. Ranking (200 votes)
            rk = q_by_type["ranking"]
            api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": rk["id"]})
            orders = [[0, 1, 2, 3], [1, 0, 2, 3], [0, 2, 1, 3], [0, 1, 3, 2], [2, 0, 1, 3]]
            run_coro(submit_200(code, rk["id"], [{"order": orders[i % len(orders)]} for i in range(200)], pids))
            screen.wait_for_function("() => document.body.innerText.includes('#1 Top Priority')", timeout=8000)
            time.sleep(0.7)
            screen.screenshot(path=str(EVIDENCE / "live_200_ranking.png"))

            # 5. Open Text Wall (200 responses)
            ot = q_by_type["open_text"]
            api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": ot["id"]})
            ot_payloads = [{"text": f"{TEXTS_200[i % len(TEXTS_200)]} [{STATES[i % len(STATES)]}]"} for i in range(200)]
            run_coro(submit_200(code, ot["id"], ot_payloads, pids))
            screen.wait_for_function("() => document.body.innerText.includes('Showing 6 of 200')", timeout=10000)
            time.sleep(0.7)
            screen.screenshot(path=str(EVIDENCE / "live_200_wall.png"))

            # 6. AI Collective Synthesis (200 responses analysed -> published)
            api_post(f"/api/pulse/sessions/{code}/questions/{ot['id']}/ai/generate", {})
            api_post(f"/api/pulse/sessions/{code}/questions/{ot['id']}/ai/publish", {})
            screen.wait_for_function("() => document.body.innerText.includes('200 Accepted Responses')", timeout=8000)
            time.sleep(0.5)
            screen.screenshot(path=str(EVIDENCE / "live_200_ai.png"))

            browser.close()
        print("LIVE_200_AUDITORIUM_TEST_OK")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        cleanup_db()


if __name__ == "__main__":
    main()
