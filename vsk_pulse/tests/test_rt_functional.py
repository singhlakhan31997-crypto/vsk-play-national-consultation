"""End-to-End Playwright + API Verification for VSK Roundtable (Phase 3) & Regression."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
DB_TEST = ROOT / "vsk_rt_func_test.db"
PORT = "8098"
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk2026"


def api(method: str, path: str, body: dict | None = None, headers: dict | None = None, no_mod: bool = False) -> tuple[int, dict]:
    h = {"Content-Type": "application/json"}
    if not no_mod:
        h["X-Moderator-Key"] = MOD_KEY
    if headers:
        h.update(headers)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{BASE_URL}{path}", data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"error": raw}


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
        "VSK_AI_PROVIDER": "local",  # deterministic CI-safe verification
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

        # 1. Seed & 36 States/UTs + 6 ABs check
        st, seed_res = api("GET", "/api/rt/seed")
        assert st == 200
        groups = seed_res["seed"]["groups"]
        assert len(groups) == 6
        all_states = [s for g in groups for s in g["statesUts"]]
        assert len(all_states) == 36 and len(set(all_states)) == 36

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            errs: list[str] = []

            def hook(pg, label):
                pg.on("pageerror", lambda e: errs.append(f"{label} pageerror: {e}"))
                pg.on("console", lambda m: errs.append(f"{label} console: {m.text}") if m.type == "error" else None)

            # Landing page shows active VSK Roundtable alongside Arcade & Pulse
            land = browser.new_context(viewport={"width": 1366, "height": 840}).new_page()
            hook(land, "LANDING")
            land.goto(f"{BASE_URL}/", wait_until="networkidle")
            land.wait_for_function("() => document.body.innerText.includes('Join Roundtable')", timeout=5000)
            land.screenshot(path=str(EVIDENCE / "rt_01_landing.png"))

            # Moderator Desk: Create session
            desk = browser.new_context(viewport={"width": 1366, "height": 880}).new_page()
            hook(desk, "DESK")
            desk.goto(f"{BASE_URL}/rt/desk", wait_until="networkidle")
            desk.fill("#rt-mod-key", MOD_KEY)
            desk.click("#rt-mod-login button[type='submit']")
            desk.wait_for_selector("#rt-create-form", timeout=5000)
            desk.click("#rt-create-form button[type='submit']")
            desk.wait_for_selector("[data-rt-stage='joining']", timeout=6000)
            code = desk.url.rstrip("/").split("/")[-1]
            print("ROUNDTABLE SESSION:", code)
            desk.click("[data-rt-stage='joining']")
            desk.wait_for_selector("[data-rt-ctrl='start_discussion']", timeout=5000)

            # Auditorium Screen (Joining Mode)
            screen = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
            hook(screen, "SCREEN")
            screen.goto(f"{BASE_URL}/rt/screen/{code}", wait_until="networkidle")
            screen.wait_for_selector(".screen-qr-card", timeout=5000)
            screen.screenshot(path=str(EVIDENCE / "rt_02_screen_joining.png"))

            # Security check: Lead state WITHOUT code must NOT get leadAuthorized
            _, j_guj_plain = api("POST", f"/api/rt/sessions/{code}/join", {"entityName": "Gujarat", "name": "Plain Gujarat Officer"})
            assert j_guj_plain["participant"]["groupNumber"] == 1
            assert j_guj_plain["participant"]["leadAuthorized"] is False

            # Get Group 1 lead code from desk snapshot & join Authorised Lead Member (Gujarat)
            _, desk_snap = api("GET", f"/api/rt/sessions/{code}/state?view=desk")
            g1_code = desk_snap["snapshot"]["groups"][0]["leadAccessCode"]

            # Participant Mobile (Haryana -> Group 1)
            part = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
            hook(part, "PARTICIPANT")
            part.goto(f"{BASE_URL}/rt/join/{code}", wait_until="networkidle")
            part.fill("#rt-j-name", "Dr. Meera (Haryana)")
            part.select_option("#rt-j-entity", "Haryana")
            part.click("#rt-join-form button[type='submit']")
            part.wait_for_function("() => document.body.innerText.includes('Group 01')", timeout=5000)

            # Lead Team Dual-Role Workspace (Gujarat + Lead Access Code)
            lead = browser.new_context(viewport={"width": 1280, "height": 840}).new_page()
            hook(lead, "LEAD")
            lead.goto(f"{BASE_URL}/rt/join/{code}", wait_until="networkidle")
            lead.fill("#rt-j-name", "Shri Patel (Gujarat Lead)")
            lead.select_option("#rt-j-entity", "Gujarat")
            lead.click("details summary")
            lead.fill("#rt-j-leadcode", g1_code)
            lead.click("#rt-join-form button[type='submit']")
            lead.wait_for_function("() => document.body.innerText.includes('SECTION A')", timeout=5000)

            # Join Group 2 & Group 6 (NCERT Lead Institution) + KVS AB via API
            _, j_g2 = api("POST", f"/api/rt/sessions/{code}/join", {"entityName": "Rajasthan", "name": "Raj Officer"})
            _, j_g6 = api("POST", f"/api/rt/sessions/{code}/join", {"entityName": "NCERT", "name": "NCERT Lead"})
            _, j_kvs = api("POST", f"/api/rt/sessions/{code}/join", {"entityName": "KVS", "name": "KVS Rep"})
            assert j_g2["participant"]["groupNumber"] == 2
            assert j_g6["participant"]["groupNumber"] == 6
            assert j_kvs["participant"]["groupNumber"] == 1

            # Start all 6 discussions simultaneously!
            with desk.expect_response(lambda res: res.url.endswith("/control") and res.request.method == "POST") as started:
                desk.click("[data-rt-ctrl='start_discussion']")
            assert started.value.ok, started.value.text()
            part.wait_for_selector("#rt-c-input:not([disabled])", timeout=15000)
            lead.wait_for_selector("#rt-c-input:not([disabled])", timeout=15000)
            screen.wait_for_function("() => document.body.innerText.includes('LIVE WORKING GROUP DISCUSSION')", timeout=15000)
            screen.screenshot(path=str(EVIDENCE / "rt_03_screen_discussion.png"))

            # Participant submits 2 independent pointers (no overwrite!)
            part.fill("#rt-c-input", "Flag 3 consecutive days of student absence automatically.")
            part.click("#rt-submit-btn")
            part.wait_for_function("() => document.body.innerText.toUpperCase().includes('MY SUBMITTED POINTERS (1)')", timeout=5000)
            part.fill("#rt-c-input", "Track seasonal migration across blocks with offline sync.")
            part.click("#rt-submit-btn")
            part.wait_for_function("() => document.body.innerText.toUpperCase().includes('MY SUBMITTED POINTERS (2)')", timeout=5000)
            part.screenshot(path=str(EVIDENCE / "rt_04_mobile_participant.png"))

            # Lead Member submits own pointer AND receives Haryana's pointers live in Section B!
            lead.fill("#rt-c-input", "Gujarat Child Tracking System integrates daily cluster nudges.")
            lead.click("#rt-submit-btn")
            lead.wait_for_function("() => document.body.innerText.includes('Flag 3 consecutive days')", timeout=5000)
            lead.locator("[data-rt-pin]").first.click()
            lead.wait_for_function("() => document.body.innerText.includes('Pinned')", timeout=5000)
            lead.screenshot(path=str(EVIDENCE / "rt_05_lead_workspace.png"))

            # Group Isolation Check: Group 2 snapshot must NOT contain Group 1 contributions!
            _, g2_snap = api("GET", f"/api/rt/sessions/{code}/state?view=participant&group=2", headers={"X-Participant": j_g2["participant"]["id"]})
            assert "Flag 3 consecutive days" not in json.dumps(g2_snap)

            # AI Consolidation across all 6 groups
            desk.click("[data-rt-ai-run='all']")
            desk.wait_for_function(
                "() => (document.body.innerText.match(/AI: done/g) || []).length === 6",
                timeout=60000,
            )
            desk.click("[data-rt-stage='consolidation']")
            desk.screenshot(path=str(EVIDENCE / "rt_06_desk_consolidation.png"))

            # Lead approves summary & presentation deck
            lead.click("[data-rt-lead-tab='summary']")
            lead.wait_for_selector("#rt-approve-summary-btn", timeout=6000)
            lead.click("#rt-approve-summary-btn")
            lead.click("[data-rt-lead-tab='deck']")
            lead.wait_for_selector("#rt-approve-pres-btn", timeout=6000)
            lead.click("#rt-approve-pres-btn")

            # Optimistic version conflict test on slide update
            _, lead_snap = api("GET", f"/api/rt/sessions/{code}/state?view=lead&group=1", headers={"X-Participant": j_guj_plain["participant"]["id"]})
            # Plain guj user is unauthorized (403)
            st_403, _ = api("PUT", f"/api/rt/sessions/{code}/groups/1/presentation", {"slides": [{"title": "Hack", "bullets": []}]}, headers={"X-Participant": j_guj_plain["participant"]["id"]}, no_mod=True)
            assert st_403 == 403

            # Launch Presentation on Auditorium Screen + Pulse Poll Bridge
            desk.get_by_role("button", name="5. Presentation", exact=True).click()
            desk.wait_for_selector("[data-rt-launch-pres='1']", timeout=5000)
            with desk.expect_response(lambda res: res.url.endswith("/control") and res.request.method == "POST") as presented:
                desk.click("[data-rt-launch-pres='1']")
            assert presented.value.ok, presented.value.text()
            screen.wait_for_function("() => document.body.innerText.includes('Slide 1 of')", timeout=15000)
            screen.screenshot(path=str(EVIDENCE / "rt_07_screen_presentation.png"))

            # Launch Larger-Group Question in VSK Pulse
            st_lp, lp_res = api("POST", f"/api/rt/sessions/{code}/groups/1/launch-pulse", {})
            assert st_lp == 200 and lp_res["pulseCode"]
            part.wait_for_function("() => document.body.innerText.includes('Larger-Group Live Poll Open')", timeout=5000)

            # Export verification: PPTX (PK), PDF (%PDF), XLSX (PK), CSV (BOM), Consolidated PDF (%PDF)
            for url_path, magic in [
                (f"/api/rt/sessions/{code}/groups/1/export/pptx", b"PK"),
                (f"/api/rt/sessions/{code}/groups/1/export/pdf", b"%PDF"),
                (f"/api/rt/sessions/{code}/export/xlsx", b"PK"),
                (f"/api/rt/sessions/{code}/export/csv", b"\xef\xbb\xbf"),
                (f"/api/rt/sessions/{code}/export/consolidated_pdf", b"%PDF"),
            ]:
                req = urllib.request.Request(f"{BASE_URL}{url_path}", headers={"X-Moderator-Key": MOD_KEY})
                with urllib.request.urlopen(req, timeout=10) as r:
                    raw = r.read()
                    assert r.status == 200 and raw.startswith(magic), f"Bad export {url_path}"

            assert not errs, f"Browser errors: {errs}"
            browser.close()
        print("VSK_ROUNDTABLE_FUNCTIONAL_TEST_PASSED")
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
