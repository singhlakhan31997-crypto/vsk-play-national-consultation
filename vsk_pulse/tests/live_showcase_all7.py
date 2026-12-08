"""Visible 3-tab Chromium walkthrough of ALL 7 VSK Pulse question types:
Tab 1: Moderator Studio (including Question Preview Popup!)
Tab 2: Participant Mobile View
Tab 3: Auditorium LED Screen (with 60 live responses streamed per question)
"""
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

STATES = ["Assam", "Maharashtra", "Karnataka", "Gujarat", "Uttar Pradesh", "Kerala", "Tamil Nadu", "Odisha"]
WORDS = ["Accountability", "पारदर्शिता", "Offline Sync", "Attendance", "Data Quality", "गुणवत्ता", "Real-time", "Simplicity"]
TEXTS = [
    "Deploy offline-first mobile sync for rural blocks with weak connectivity.",
    "Unify UDISE+ and state attendance APIs to eliminate duplicate manual entry.",
    "Provide weekly DIET mentor action playbooks for early student support.",
    "Enforce strict DPDP privacy and role-based access across all district views.",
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


async def join_n(code: str, n: int) -> list[str]:
    async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(limit=0)) as http:
        async def one(i: int) -> str:
            async with http.post(
                f"{BASE_URL}/api/pulse/sessions/{code}/join",
                headers={"X-Sim-Client": "1"},
                json={"stateUt": STATES[i % len(STATES)], "displayName": f"Official-{i+1}"},
            ) as r:
                return (await r.json())["participantId"]
        return await asyncio.gather(*(one(i) for i in range(n)))


async def submit_n(code: str, qid: str, payloads: list[dict], pids: list[str]) -> None:
    async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(limit=0)) as http:
        sem = asyncio.Semaphore(30)
        async def one(pid: str, pl: dict):
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/pulse/sessions/{code}/respond",
                    headers={"X-Participant": pid, "X-Sim-Client": "1"},
                    json={"questionId": qid, "payload": pl},
                ) as r:
                    return r.status
        await asyncio.gather(*(one(pid, pl) for pid, pl in zip(pids, payloads)))


def main() -> None:
    sess = api_post("/api/pulse/sessions", {"title": "All 7 Question Types Showcase", "isSimulation": True, "loadPreset": True})
    code = sess["code"]
    qs = sess["session"]["questions"]
    pids = run_coro(join_n(code, 60))
    print(f"SHOWCASE SESSION: {code}", flush=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False, args=["--start-maximized"])
        ctx = browser.new_context(no_viewport=True)

        # Tab 1: Moderator Studio
        studio = ctx.new_page()
        studio.goto(f"{BASE_URL}/pulse/studio/{code}", wait_until="networkidle")
        studio.fill("#mod-key-input", MOD_KEY)
        studio.click("#mod-login-form button[type='submit']")
        studio.wait_for_selector(".slide-card", timeout=8000)

        # Tab 2: Participant Mobile View
        mobile = ctx.new_page()
        mobile.set_viewport_size({"width": 420, "height": 820})
        mobile.goto(f"{BASE_URL}/pulse/join/{code}", wait_until="networkidle")
        mobile.select_option("#p-state", "Assam")
        mobile.fill("#p-name", "Dr. Ananya (SCERT)")
        mobile.click("#p-join-form button[type='submit']")
        mobile.wait_for_function("() => document.body.innerText.includes('Lobby Open')", timeout=6000)

        # Tab 3: Auditorium LED Screen
        screen = ctx.new_page()
        screen.goto(f"{BASE_URL}/pulse/screen/{code}", wait_until="networkidle")

        payload_builders = {
            "yes_no": lambda i: {"vote": "yes" if i % 4 != 0 else "no"},
            "single_choice": lambda i: {"choiceIndex": [0, 0, 1, 2, 4, 5, 5, 5][i % 8]},
            "multiple_choice": lambda i: {"choiceIndices": [[0, 1], [0, 2, 4], [1, 3], [0, 2]][i % 4]},
            "word_cloud": lambda i: {"word": WORDS[i % len(WORDS)]},
            "rating": lambda i: {"rating": [3, 4, 4, 5, 5][i % 5]},
            "ranking": lambda i: {"order": [[0, 1, 2, 3], [1, 0, 2, 3], [0, 2, 1, 3]][i % 3]},
            "open_text": lambda i: {"text": f"{TEXTS[i % len(TEXTS)]} [{STATES[i % len(STATES)]}]"},
        }

        for idx, q in enumerate(qs):
            # A. Show Preview Popup in Studio tab
            studio.bring_to_front()
            studio.locator(".slide-card").nth(idx).hover()
            studio.locator(f"[data-q-preview='{q['id']}']").click()
            studio.wait_for_selector("#preview-backdrop", timeout=4000)
            time.sleep(2.4)
            studio.click("#preview-close")

            # B. Activate Question & show Participant Mobile UI tab
            api_post(f"/api/pulse/sessions/{code}/control", {"act": "activate", "questionId": q["id"]})
            mobile.bring_to_front()
            time.sleep(2.8)

            # C. Stream 60 live responses & switch to Auditorium Screen tab
            screen.bring_to_front()
            pls = [payload_builders[q["qType"]](i) for i in range(60)]
            run_coro(submit_n(code, q["id"], pls, pids))
            time.sleep(3.5)

        # D. Finally publish AI Synthesis onto Auditorium Screen
        ot_q = next(q for q in qs if q["qType"] == "open_text")
        api_post(f"/api/pulse/sessions/{code}/questions/{ot_q['id']}/ai/generate", {})
        api_post(f"/api/pulse/sessions/{code}/questions/{ot_q['id']}/ai/publish", {})
        screen.bring_to_front()
        time.sleep(6.0)
        browser.close()
    print("ALL_7_TYPES_SHOWCASE_COMPLETE")


if __name__ == "__main__":
    main()
