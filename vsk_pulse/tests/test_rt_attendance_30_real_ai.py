"""32-Member Attendance Group Test with Real Groq AI Consolidation, Lead Mobile Screenshots & PPTX Verification."""
from __future__ import annotations

import asyncio
import io
import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

import aiohttp
from dotenv import load_dotenv
from playwright.sync_api import sync_playwright
from pptx import Presentation

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
DB_TEST = ROOT / "vsk_rt_att30_ai.db"
PORT = "8094"
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk2026"

ATT_ENTITIES = [
    "Haryana", "Gujarat", "Delhi", "Tripura", "Jharkhand",
    "Andaman & Nicobar Islands", "KVS",
]

# Realistic multi-perspective pointers (with intentional thematic overlap to test AI deduplication!)
POINTER_BANK = [
    "Flag 3 consecutive days of student absence automatically for school head follow-up.",
    "Auto-alert block MIS and cluster mentors when a student misses 3 days in a row.",
    "Track seasonal migration of brick-kiln and harvest families across districts via APAAR.",
    "Distinguish chronic absenteeism (>15% monthly absence) from one-off festival holidays.",
    "Link teacher biometric/app attendance with substitute deployment in single-teacher schools.",
    "Enable offline-first attendance capture with SMS/background sync in low-network areas.",
    "Integrate UDISE+ and state attendance portals so teachers never enter attendance twice.",
    "Monitor school-to-school shifting between Government and private schools to prevent silent dropouts.",
    "Build a composite National Attendance Risk Index combining attendance, grade transition, and mid-day meal.",
    "Train DIET and block mentors on weekly 15-minute attendance risk review playbooks.",
    "Provide multilingual Hindi, Gujarati, and regional UI nudges for headmasters.",
    "Ensure DPDP-compliant role-based access so student risk flags stay confidential with authorized mentors.",
]


def run_coro(coro):
    box: dict = {}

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


def api(method: str, path: str, body: dict | None = None, headers: dict | None = None) -> dict:
    h = {"Content-Type": "application/json", "X-Moderator-Key": MOD_KEY}
    if headers:
        h.update(headers)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{BASE_URL}{path}", data=data, headers=h, method=method)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


async def join_and_submit_32(code: str, q_ids: list[str]) -> tuple[list[dict], int]:
    sem = asyncio.Semaphore(40)
    connector = aiohttp.TCPConnector(limit=0)
    parts = []
    submitted = 0
    async with aiohttp.ClientSession(connector=connector) as http:
        async def join_one(i: int):
            ent = ATT_ENTITIES[i % len(ATT_ENTITIES)]
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/join",
                    headers={"X-Sim-Client": "1"},
                    json={"entityName": ent, "name": f"Attendance Officer {i + 1} ({ent})"},
                ) as r:
                    assert r.status == 200, await r.text()
                    parts.append((await r.json())["participant"])

        await asyncio.gather(*(join_one(i) for i in range(32)))

        async def sub_one(p: dict, ptr_idx: int, p_idx: int):
            nonlocal submitted
            qid = q_ids[0]
            txt = f"[{p['entityName']}] {POINTER_BANK[(p_idx * 3 + ptr_idx) % len(POINTER_BANK)]}"
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/contribute",
                    headers={"X-Participant": p["id"], "X-Sim-Client": "1"},
                    json={"questionId": qid, "text": txt, "clientSubId": f"att32_{p_idx}_{ptr_idx}"},
                ) as r:
                    assert r.status == 200, await r.text()
                    submitted += 1

        # 32 members × 3-4 pointers each (~112 pointers)
        tasks = []
        for idx, p in enumerate(parts):
            n_ptrs = 4 if idx % 2 == 0 else 3
            for j in range(n_ptrs):
                tasks.append(sub_one(p, j, idx))
        await asyncio.gather(*tasks)
    return parts, submitted


def main() -> None:
    for p in (DB_TEST, Path(str(DB_TEST) + "-wal"), Path(str(DB_TEST) + "-shm")):
        if p.exists():
            p.unlink()

    env = os.environ.copy()
    env.update({
        "VSK_PULSE_BIND": "127.0.0.1",
        "VSK_PULSE_PORT": PORT,
        "VSK_PULSE_DB": str(DB_TEST),
        "VSK_MOD_KEY": MOD_KEY,
        "VSK_SIM_ENABLED": "1",
        # Uses real Groq AI from .env!
        "VSK_AI_PROVIDER": os.getenv("VSK_AI_PROVIDER", "groq"),
        "GROQ_API_KEY": os.getenv("GROQ_API_KEY", ""),
        "VSK_GROQ_MODEL": os.getenv("VSK_GROQ_MODEL", "openai/gpt-oss-120b"),
    })
    proc = subprocess.Popen([sys.executable, str(ROOT / "server.py")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        for _ in range(30):
            try:
                with urllib.request.urlopen(f"{BASE_URL}/healthz", timeout=1) as r:
                    if r.status == 200:
                        break
            except Exception:
                time.sleep(0.25)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            desk = browser.new_context(viewport={"width": 1366, "height": 860}).new_page()
            desk.goto(f"{BASE_URL}/rt/desk", wait_until="networkidle")
            desk.fill("#rt-mod-key", MOD_KEY)
            desk.click("#rt-mod-login button[type='submit']")
            desk.wait_for_selector("#rt-create-form", timeout=5000)
            desk.click("#rt-create-form button[type='submit']")
            desk.wait_for_selector("[data-rt-stage='joining']", timeout=6000)
            code = desk.url.rstrip("/").split("/")[-1]
            desk.click("[data-rt-stage='joining']")
            desk.wait_for_selector("[data-rt-ctrl='start_discussion']", timeout=5000)

            # Get Group 1 Lead Code + start discussion
            desk_snap = api("GET", f"/api/rt/sessions/{code}/state?view=desk")["snapshot"]
            g1_code = desk_snap["groups"][0]["leadAccessCode"]
            g1_qs = [q["id"] for q in desk_snap["questions"] if q["groupNumber"] == 1]

            # Lead Team MOBILE View (390x844)!
            lead_mob = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
            lead_mob.goto(f"{BASE_URL}/rt/join/{code}", wait_until="networkidle")
            lead_mob.fill("#rt-j-name", "Shri Patel (Gujarat Lead)")
            lead_mob.select_option("#rt-j-entity", "Gujarat")
            lead_mob.click("details summary")
            lead_mob.fill("#rt-j-leadcode", g1_code)
            lead_mob.click("#rt-join-form button[type='submit']")
            lead_mob.wait_for_function("() => document.body.innerText.includes('SECTION A')", timeout=6000)

            desk.click("[data-rt-ctrl='start_discussion']")
            lead_mob.wait_for_selector("#rt-c-input:not([disabled])", timeout=6000)

            # 32 Attendance members join & submit 3-4 pointers each (~112 pointers)
            parts, sub_cnt = run_coro(join_and_submit_32(code, g1_qs))
            print(f"32 ATTENDANCE MEMBERS SUBMITTED {sub_cnt} POINTERS!")

            # Gujarat Lead submits 3 own pointers & pins top pointers on MOBILE!
            for lp in (
                "Gujarat Child Tracking System flags 3-day absence for immediate cluster follow-up.",
                "Define Top 10 standardized National Attendance KPIs across all 36 States/UTs.",
                "Create a weighted National Attendance Risk Index combining attendance and transition drop.",
            ):
                lead_mob.fill("#rt-c-input", lp)
                lead_mob.click("#rt-submit-btn")
                time.sleep(0.25)

            lead_mob.wait_for_function(f"() => document.body.innerText.includes('Group Inputs ({sub_cnt + 3})')", timeout=8000)
            lead_mob.screenshot(path=str(EVIDENCE / "att30_01_lead_mobile_section_a.png"))

            # Scroll to Section B (Group Inputs on Mobile) and pin top 2
            lead_mob.locator("[data-rt-lead-tab='pointers']").scroll_into_view_if_needed()
            lead_mob.locator("[data-rt-pin]").first.click()
            time.sleep(0.3)
            lead_mob.screenshot(path=str(EVIDENCE / "att30_02_lead_mobile_inputs.png"))

            # Trigger Real Groq AI Consolidation on Group 1 (Attendance)!
            api("POST", f"/api/rt/sessions/{code}/ai/run", {"groups": [1]})
            for _ in range(90):
                time.sleep(0.5)
                st = api("GET", f"/api/rt/sessions/{code}/state?view=desk")["snapshot"]
                if st["groups"][0]["aiStatus"] in ("done", "failed"):
                    print("GROUP 1 AI STATUS:", st["groups"][0]["aiStatus"], "JOB:", st["aiJobs"][0] if st["aiJobs"] else None)
                    break

            # Lead Mobile: AI Summary Tab + Approve
            lead_mob.click("[data-rt-lead-tab='summary']")
            lead_mob.wait_for_selector("#rt-approve-summary-btn", timeout=8000)
            lead_mob.locator("[data-rt-lead-tab='summary']").scroll_into_view_if_needed()
            lead_mob.screenshot(path=str(EVIDENCE / "att30_03_lead_mobile_ai_summary.png"))
            lead_mob.click("#rt-approve-summary-btn")

            # Lead Mobile: Presentation Deck Tab + Approve
            lead_mob.click("[data-rt-lead-tab='deck']")
            lead_mob.wait_for_selector("#rt-approve-pres-btn", timeout=8000)
            lead_mob.locator("[data-rt-lead-tab='deck']").scroll_into_view_if_needed()
            lead_mob.screenshot(path=str(EVIDENCE / "att30_04_lead_mobile_deck.png"))
            lead_mob.click("#rt-approve-pres-btn")

            # Download PPTX & print every slide's exact content
            req_pptx = urllib.request.Request(f"{BASE_URL}/api/rt/sessions/{code}/groups/1/export/pptx", headers={"X-Moderator-Key": MOD_KEY})
            with urllib.request.urlopen(req_pptx, timeout=15) as r:
                pptx_bytes = r.read()
            (EVIDENCE / "att30_group1_attendance.pptx").write_bytes(pptx_bytes)
            prs = Presentation(io.BytesIO(pptx_bytes))
            print(f"\n=== REAL AI PPTX ({len(prs.slides)} SLIDES) ===")
            for si, sl in enumerate(prs.slides, 1):
                texts = [sh.text.strip().replace("\n", " | ") for sh in sl.shapes if sh.has_text_frame and sh.text.strip()]
                print(f"Slide {si}: {texts}")

            # Present on Auditorium Screen & capture Key Slides (Slide 1, Findings, Expected Outputs, Recommendations)
            screen = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
            screen.goto(f"{BASE_URL}/rt/screen/{code}", wait_until="networkidle")
            api("POST", f"/api/rt/sessions/{code}/control", {"act": "launch_presentation", "groupNumber": 1})
            screen.wait_for_function("() => document.body.innerText.includes('Slide 1 of')", timeout=6000)
            screen.screenshot(path=str(EVIDENCE / "att30_05_screen_slide1.png"))

            # Slide 4 (Findings)
            api("POST", f"/api/rt/sessions/{code}/control", {"act": "pres_nav", "dir": "goto", "slideIdx": 3})
            screen.wait_for_function("() => document.body.innerText.includes('Slide 4 of')", timeout=5000)
            screen.screenshot(path=str(EVIDENCE / "att30_06_screen_slide4_findings.png"))

            # Slide 7 (Expected Outputs)
            api("POST", f"/api/rt/sessions/{code}/control", {"act": "pres_nav", "dir": "goto", "slideIdx": 6})
            screen.wait_for_function("() => document.body.innerText.includes('Slide 7 of')", timeout=5000)
            screen.screenshot(path=str(EVIDENCE / "att30_07_screen_slide7_outputs.png"))

            # Last Slide (Priority Recommendations & Way Forward)
            api("POST", f"/api/rt/sessions/{code}/control", {"act": "pres_nav", "dir": "goto", "slideIdx": len(prs.slides) - 1})
            screen.wait_for_function(f"() => document.body.innerText.includes('Slide {len(prs.slides)} of')", timeout=5000)
            screen.screenshot(path=str(EVIDENCE / "att30_08_screen_last_recs.png"))

            browser.close()
        print("ATTENDANCE_32_REAL_AI_TEST_COMPLETE")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        for p in (DB_TEST, Path(str(DB_TEST) + "-wal"), Path(str(DB_TEST) + "-shm")):
            if p.exists():
                p.unlink()


if __name__ == "__main__":
    main()
