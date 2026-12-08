"""Complete 260-Official E2E Flow Verification: Joining -> 6-Table Discussion -> Lead -> AI -> Editable PPTX -> Presentation -> Pulse."""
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
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
from pptx import Presentation

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
DB_TEST = ROOT / "vsk_rt_260_e2e.db"
PORT = "8095"
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk2026"

ENTITIES = [
    "Haryana", "Andaman & Nicobar Islands", "Delhi", "Tripura", "Jharkhand", "Gujarat",
    "Punjab", "Tamil Nadu", "Bihar", "Arunachal Pradesh", "West Bengal", "Rajasthan",
    "Assam", "Andhra Pradesh", "Karnataka", "Uttar Pradesh", "Mizoram", "Ladakh",
    "Chandigarh", "Meghalaya", "Himachal Pradesh", "Jammu & Kashmir", "Goa", "Sikkim",
    "Kerala", "Uttarakhand", "Dadra & Nagar Haveli & Daman & Diu", "Nagaland", "Odisha", "Maharashtra",
    "Puducherry", "Lakshadweep", "Telangana", "Madhya Pradesh", "Manipur", "Chhattisgarh",
    "KVS", "NCTE", "NVS", "NIOS", "CBSE", "NCERT",
]

IDEAS = [
    "Auto-flag 3 consecutive student absences with block MIS SMS alerts.",
    "Integrate UDISE+ and APAAR APIs to eliminate duplicate teacher entry.",
    "Support offline mobile sync and Assamese/Hindi cluster labels.",
    "Track seasonal migration across blocks and districts with DPDP audit logs.",
    "Align SQAAF evidence checklists directly with VSK school dashboards.",
    "Provide DIKSHA adaptive remediation nudges tied to competency outcomes.",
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
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


async def join_260(code: str) -> list[dict]:
    sem = asyncio.Semaphore(100)
    connector = aiohttp.TCPConnector(limit=0)
    out = []
    async with aiohttp.ClientSession(connector=connector) as http:
        async def one(i: int):
            ent = ENTITIES[i % len(ENTITIES)]
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/join",
                    headers={"X-Sim-Client": "1"},
                    json={"entityName": ent, "name": f"Delegate {i + 1} ({ent})"},
                ) as r:
                    assert r.status == 200, await r.text()
                    d = await r.json()
                    out.append(d["participant"])
        await asyncio.gather(*(one(i) for i in range(260)))
    return out


async def submit_260_two_each(code: str, participants: list[dict], q_by_grp: dict[int, str]) -> int:
    sem = asyncio.Semaphore(100)
    connector = aiohttp.TCPConnector(limit=0)
    ok = 0
    async with aiohttp.ClientSession(connector=connector) as http:
        async def one(p: dict, ptr_num: int, idx: int):
            nonlocal ok
            qid = q_by_grp[p["groupNumber"]]
            txt = f"[{p['entityName']}] P{ptr_num}: {IDEAS[(idx + ptr_num) % len(IDEAS)]}"
            async with sem:
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/contribute",
                    headers={"X-Participant": p["id"], "X-Sim-Client": "1"},
                    json={"questionId": qid, "text": txt, "clientSubId": f"e2e_{idx}_{ptr_num}"},
                ) as r:
                    assert r.status == 200, await r.text()
                    ok += 1

        tasks = []
        for idx, p in enumerate(participants):
            tasks.append(one(p, 1, idx))
            tasks.append(one(p, 2, idx))
        await asyncio.gather(*tasks)
    return ok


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
        "VSK_AI_PROVIDER": "local",
        "VSK_SIM_ENABLED": "1",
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
            errs: list[str] = []

            def hook(pg, label):
                pg.on("pageerror", lambda e: errs.append(f"{label} pageerror: {e}"))
                pg.on("console", lambda m: errs.append(f"{label} console: {m.text}") if m.type == "error" else None)

            # 1. Moderator Desk: Create session & open Joining stage
            desk = browser.new_context(viewport={"width": 1366, "height": 880}).new_page()
            hook(desk, "DESK")
            desk.goto(f"{BASE_URL}/rt/desk", wait_until="networkidle")
            desk.fill("#rt-mod-key", MOD_KEY)
            desk.click("#rt-mod-login button[type='submit']")
            desk.wait_for_selector("#rt-create-form", timeout=5000)
            desk.click("#rt-create-form button[type='submit']")
            desk.wait_for_selector("[data-rt-stage='joining']", timeout=6000)
            code = desk.url.rstrip("/").split("/")[-1]
            desk.click("[data-rt-stage='joining']")
            desk.wait_for_selector("[data-rt-ctrl='start_discussion']", timeout=5000)

            # 2. Auditorium Display (Joining Mode) + 260 Officials Join!
            screen = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
            hook(screen, "SCREEN")
            screen.goto(f"{BASE_URL}/rt/screen/{code}", wait_until="networkidle")
            parts = run_coro(join_260(code))
            assert len(parts) == 260
            screen.wait_for_function("() => document.body.innerText.includes('260 Officials Seated')", timeout=8000)
            time.sleep(0.4)
            screen.screenshot(path=str(EVIDENCE / "rt_250_01_joining.png"))

            # 3. Participant Mobile Joining Preview (Visual Roundtable Seat) & Join
            part = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
            hook(part, "PARTICIPANT")
            part.goto(f"{BASE_URL}/rt/join/{code}", wait_until="networkidle")
            part.fill("#rt-j-name", "Dr. Meera (Haryana)")
            part.select_option("#rt-j-entity", "Haryana")
            part.wait_for_function("() => document.body.innerText.includes('YOUR ASSIGNED ROUNDTABLE SEAT')", timeout=5000)
            part.screenshot(path=str(EVIDENCE / "rt_250_02_participant_join.png"))
            part.click("#rt-join-form button[type='submit']")
            part.wait_for_function("() => document.body.innerText.includes('Group 01')", timeout=5000)

            # 4. Authorised Lead Team Join (Gujarat + Lead Access Code)
            desk_snap = api("GET", f"/api/rt/sessions/{code}/state?view=desk")["snapshot"]
            g1_code = desk_snap["groups"][0]["leadAccessCode"]
            lead = browser.new_context(viewport={"width": 1366, "height": 880}).new_page()
            hook(lead, "LEAD")
            lead.goto(f"{BASE_URL}/rt/join/{code}", wait_until="networkidle")
            lead.fill("#rt-j-name", "Shri Patel (Gujarat Lead)")
            lead.select_option("#rt-j-entity", "Gujarat")
            lead.click("details summary")
            lead.fill("#rt-j-leadcode", g1_code)
            lead.click("#rt-join-form button[type='submit']")
            lead.wait_for_function("() => document.body.innerText.includes('SECTION A')", timeout=5000)

            # 5. Start All 6 Discussions -> 260 submit 2 pointers each (= 520 live ideas!)
            desk.click("[data-rt-ctrl='start_discussion']")
            part.wait_for_selector("#rt-c-input:not([disabled])", timeout=6000)
            lead.wait_for_selector("#rt-c-input:not([disabled])", timeout=6000)
            disc_snap = api("GET", f"/api/rt/sessions/{code}/state?view=desk")["snapshot"]
            q_by_grp = {g["groupNumber"]: g["activeQuestion"]["id"] for g in disc_snap["groups"]}
            sent_cnt = run_coro(submit_260_two_each(code, parts, q_by_grp))
            assert sent_cnt == 520

            # Participant & Lead submit live pointers + inline edit + pin
            part.fill("#rt-c-input", "Auto-trigger block remedial teams when attendance drops below 75%.")
            part.click("#rt-submit-btn")
            part.wait_for_function("() => document.body.innerText.toUpperCase().includes('MY SUBMITTED POINTERS (1)')", timeout=5000)
            part.screenshot(path=str(EVIDENCE / "rt_250_04_participant.png"))

            lead.fill("#rt-c-input", "Gujarat Child Tracking System links cluster daily attendance nudges.")
            lead.click("#rt-submit-btn")
            lead.wait_for_function("() => document.body.innerText.includes('Auto-trigger block remedial teams')", timeout=6000)
            lead.locator("[data-rt-pin]").first.click()
            time.sleep(0.3)
            lead.screenshot(path=str(EVIDENCE / "rt_250_05_lead_pointers.png"))

            screen.wait_for_function("() => document.body.innerText.includes('522 Live Ideas')", timeout=8000)
            time.sleep(0.4)
            screen.screenshot(path=str(EVIDENCE / "rt_250_03_discussion.png"))

            # Spotlight Group 1 Roundtable on Auditorium Screen
            desk.locator("[data-rt-spotlight='1']").click()
            screen.wait_for_function("() => document.body.innerText.includes('TABLE SPOTLIGHT')", timeout=6000)
            time.sleep(0.3)
            screen.screenshot(path=str(EVIDENCE / "rt_250_06_spotlight.png"))

            # 6. Moderator runs AI Consolidation -> Wait for all 6 groups AI: done
            desk.click("[data-rt-ai-run='all']")
            desk.wait_for_function(
                "() => Array.from(document.querySelectorAll('.badge')).filter(b => b.innerText.trim() === 'AI: done').length === 6",
                timeout=15000,
            )

            # 7. Lead Team: Review AI Summary & Approve -> Edit Presentation Slide Inline & Approve Deck!
            lead.click("[data-rt-lead-tab='summary']")
            lead.wait_for_selector("#rt-approve-summary-btn", timeout=5000)
            lead.click("#rt-approve-summary-btn")
            lead.click("[data-rt-lead-tab='deck']")
            lead.wait_for_selector("[data-rt-edit-slide='0']", timeout=5000)
            lead.click("[data-rt-edit-slide='0']")
            custom_title = "Group 01: Attendance Early Warning (262-Official Consensus)"
            lead.fill("#rt-sl-title", custom_title)
            lead.click("#rt-slide-save-btn")
            lead.wait_for_function("() => document.body.innerText.includes('Group 01: Attendance Early Warning')", timeout=5000)
            lead.screenshot(path=str(EVIDENCE / "rt_250_07_lead_pres_editor.png"))
            lead.click("#rt-approve-pres-btn")
            lead.wait_for_function("() => document.body.innerText.includes('Deck Approved')", timeout=5000)

            # 8. Real Editable PPTX + Excel + Consolidated PDF Inspection!
            req_pptx = urllib.request.Request(f"{BASE_URL}/api/rt/sessions/{code}/groups/1/export/pptx", headers={"X-Moderator-Key": MOD_KEY})
            with urllib.request.urlopen(req_pptx, timeout=15) as r:
                pptx_bytes = r.read()
            prs = Presentation(io.BytesIO(pptx_bytes))
            assert len(prs.slides) >= 7, f"Expected >=7 slides, got {len(prs.slides)}"
            slide1_txt = "\n".join(sh.text for sh in prs.slides[0].shapes if sh.has_text_frame)
            slide3_txt = "\n".join(sh.text for sh in prs.slides[2].shapes if sh.has_text_frame)
            assert custom_title in slide1_txt, f"Edited title missing from editable PPTX slide 1! Got: {slide1_txt}"
            assert "Contributions" in slide3_txt and "Officials" in slide3_txt, f"Real participation metrics missing from PPTX slide 3! {slide3_txt}"
            print(f"PPTX VERIFIED: {len(prs.slides)} editable slides, edited title + real stats confirmed inside .pptx!")

            req_xlsx = urllib.request.Request(f"{BASE_URL}/api/rt/sessions/{code}/export/xlsx", headers={"X-Moderator-Key": MOD_KEY})
            with urllib.request.urlopen(req_xlsx, timeout=15) as r:
                wb = load_workbook(io.BytesIO(r.read()))
            assert wb["Raw Contributions"].max_row == 523, f"Expected 522 data rows + 1 header = 523, got {wb['Raw Contributions'].max_row}"

            req_cpdf = urllib.request.Request(f"{BASE_URL}/api/rt/sessions/{code}/export/consolidated_pdf", headers={"X-Moderator-Key": MOD_KEY})
            with urllib.request.urlopen(req_cpdf, timeout=15) as r:
                assert r.read().startswith(b"%PDF")

            # 9. Moderator Launches Group 1 Presentation -> Transfers Remote -> Lead Advances Slide!
            desk.click("[data-rt-stage='presentation']")
            desk.wait_for_selector("[data-rt-launch-pres='1']", timeout=5000)
            desk.click("[data-rt-launch-pres='1']")
            screen.wait_for_function("() => document.body.innerText.includes('Group 01: Attendance Early Warning')", timeout=6000)
            desk.click("[data-rt-transfer-remote='1']")
            lead.wait_for_selector("#rt-remote-next", timeout=5000)
            lead.click("#rt-remote-next")
            screen.wait_for_function("() => document.body.innerText.includes('Slide 2 of')", timeout=5000)
            time.sleep(0.3)
            screen.screenshot(path=str(EVIDENCE / "rt_250_08_auditorium_pres.png"))

            # 10. Launch Larger-Group Poll into VSK Pulse -> Participant clicks straight into Pulse & votes!
            lp_res = api("POST", f"/api/rt/sessions/{code}/groups/1/launch-pulse", {})
            p_code = lp_res["pulseCode"]
            part.wait_for_function("() => document.body.innerText.includes('Vote in Pulse')", timeout=5000)
            part.click("text=Vote in Pulse")
            part.wait_for_function("() => document.body.innerText.includes('Assam') || document.body.innerText.includes('Join')", timeout=6000)

            assert not errs, f"Browser console/page errors: {errs}"
            browser.close()
        print("FULL_260_OFFICIAL_ROUNDTABLE_TO_PPTX_AI_PRESENTATION_PASSED")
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
