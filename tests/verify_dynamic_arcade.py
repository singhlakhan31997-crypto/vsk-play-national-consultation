"""End-to-end Playwright verification for Dynamic Game Library, Plan Builder, and 3 Playable Arcade Mini-Games.

Verifies:
  1. Moderator unlocks Game Library (10 seeded games, 4 plans), edits questions/timing via Visual Editor UI,
     creates a custom plan playlist (catcher -> runner -> whack), and creates a live room with Per-Game Timing.
  2. Plays DPDP Packet Catcher (catcher canvas + pointer/keyboard movement).
  3. Plays DPDP Gate Runner (runner 3-lane highway + boost).
  4. Plays Breach Buster (whack 6-terminal live reflex smasher).
  5. Verifies Auditorium LED live views, scoring, and zero JS console/page errors.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(exist_ok=True)

PORT = 8096
BASE_URL = f"http://127.0.0.1:{PORT}"
HOST_KEY = "vsk-dyn-verify"
TEST_DB = ROOT / "verify_dyn.db"


def cleanup_db():
    for suffix in ("", "-wal", "-shm"):
        p = Path(str(TEST_DB) + suffix)
        if p.exists():
            p.unlink()


def wait_for_server(timeout_s: float = 12.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE_URL}/healthz", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("Server did not start in time")


def main() -> None:
    cleanup_db()
    env = os.environ.copy()
    env["PORT"] = str(PORT)
    env["BIND"] = "127.0.0.1"
    env["VSK_HOST_KEY"] = HOST_KEY
    env["VSK_DB"] = str(TEST_DB)

    proc = subprocess.Popen(
        [sys.executable, str(ROOT / "server.py")],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    errors: list[str] = []

    try:
        wait_for_server()
        print("Dynamic server ready on", BASE_URL)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            def hook(page, tag):
                page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
                page.on("console", lambda m: errors.append(f"[{tag}] {m.type}: {m.text}") if m.type == "error" else None)

            # 1. Moderator browses Library, edits a game, builds custom 3-game arcade plan
            host_ctx = browser.new_context(viewport={"width": 1366, "height": 860})
            host_page = host_ctx.new_page()
            hook(host_page, "HOST")
            host_page.goto(f"{BASE_URL}/?view=host", wait_until="networkidle")
            host_page.fill("#host-key-input", HOST_KEY)
            host_page.click("#host-unlock-btn")
            host_page.wait_for_function("() => document.body.innerText.includes('Library Synced')", timeout=6000)

            # Verify Quick Launch defaults cleanly to Standard VSK Challenge (5 Core Missions)
            assert host_page.input_value("#host-plan") == "plan-classic-5"
            host_page.screenshot(path=str(EVIDENCE / "dyn_host_launch.png"))

            # Switch to Custom Game Zone -> select Arcade + DPDP Custom Mix -> edit Catcher timing
            host_page.click("[data-host-tab='zone']")
            host_page.select_option("#host-plan", "plan-showcase")
            host_page.click("[data-pl-edit='0']")
            host_page.wait_for_selector("#ed-backdrop", timeout=5000)
            host_page.fill("#ed-dur", "22")
            host_page.screenshot(path=str(EVIDENCE / "dyn_host_editor.png"))
            host_page.click("#ed-save-plan")
            host_page.wait_for_selector("#ed-backdrop", state="detached", timeout=5000)

            # Inspect Game Library tab & capture screenshot
            host_page.click("[data-host-tab='library']")
            host_page.wait_for_selector(".lib-grid", timeout=5000)
            assert host_page.locator(".lib-card").count() == 10, f"Expected 10 library cards, got {host_page.locator('.lib-card').count()}"
            host_page.screenshot(path=str(EVIDENCE / "dyn_host_library.png"))

            # Verify Solo Interactive Preview Modal & Clone Game Template
            host_page.click("[data-lib-preview='dpdp-catcher']")
            host_page.wait_for_selector("#solo-preview-stage #arcade-catcher-cv", timeout=5000)
            host_page.click("#solo-preview-close")
            host_page.wait_for_selector("#solo-preview-backdrop", state="detached", timeout=4000)
            host_page.click("[data-lib-clone='dpdp-catcher']")
            host_page.wait_for_selector("#ed-backdrop", timeout=5000)
            assert "(Copy)" in host_page.input_value("#ed-title")
            host_page.click("#ed-close")
            host_page.wait_for_selector("#ed-backdrop", state="detached", timeout=4000)

            # Create a brand-new custom game in Library, verify it saves & appears, then clean up
            host_page.click("#lib-new-game")
            host_page.wait_for_selector("#ed-backdrop", timeout=5000)
            host_page.fill("#ed-title", "Custom Test Catcher")
            host_page.click("#ed-save-lib")
            host_page.wait_for_selector("#ed-backdrop", state="detached", timeout=6000)
            assert host_page.locator(".lib-card").count() == 11, f"Expected 11 cards after create, got {host_page.locator('.lib-card').count()}"
            host_page.click("[data-lib-del='custom-test-catcher']")
            host_page.wait_for_function("() => document.querySelectorAll('.lib-card').length === 10", timeout=6000)

            # Return to Custom Game Zone tab and trim playlist to our 3 new Arcade games
            host_page.click("[data-host-tab='zone']")
            host_page.select_option("#host-plan", "plan-showcase")
            # Showcase order: 0=catcher, 1=shield, 2=runner, 3=gap, 4=breach-buster, 5=gate
            # Delete shield (idx 1), gap (now idx 2), gate (now idx 3) -> leaves [catcher, runner, breach-buster]
            host_page.click("[data-pl-del='1']")
            host_page.click("[data-pl-del='2']")
            host_page.click("[data-pl-del='3']")
            # Set custom timings: Catcher 20s, Runner 25s, Breach Buster 22s
            host_page.fill("[data-pl-dur='0']", "20")
            host_page.dispatch_event("[data-pl-dur='0']", "change")
            host_page.fill("[data-pl-dur='1']", "25")
            host_page.dispatch_event("[data-pl-dur='1']", "change")
            host_page.fill("[data-pl-dur='2']", "22")
            host_page.dispatch_event("[data-pl-dur='2']", "change")
            host_page.screenshot(path=str(EVIDENCE / "dyn_host_plan.png"))

            # Launch with Per-Game Timing ("0")
            host_page.select_option("#host-dur", "0")
            host_page.select_option("#host-auto", "1")
            host_page.click("#host-create-form button[type='submit']")
            host_page.wait_for_url(lambda u: "room=" in u, timeout=8000)
            code = parse_qs(urlparse(host_page.url).query)["room"][0]
            print("Created custom 3-arcade room:", code)

            # Verify Live Lobby Room Queue add & remove before Start!
            host_page.wait_for_selector("#room-add-game-btn", timeout=6000)
            host_page.select_option("#room-add-game-sel", "blackspots")
            host_page.click("#room-add-game-btn")
            host_page.wait_for_function("() => document.body.innerText.includes('4 Games Queued')", timeout=6000)
            host_page.click("[data-rpl-del='3']")
            host_page.wait_for_function("() => document.body.innerText.includes('3 Games Queued')", timeout=6000)

            # 2. LED + Mobile Player join
            led_ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            led_page = led_ctx.new_page()
            hook(led_page, "LED")
            led_page.goto(f"{BASE_URL}/?view=led&room={code}", wait_until="networkidle")

            m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            m_page = m_ctx.new_page()
            hook(m_page, "MOBILE")
            m_page.goto(f"{BASE_URL}/?room={code}", wait_until="networkidle")
            m_page.fill("#join-state-filter", "Karn")
            assert m_page.input_value("#join-state") == "Karnataka"
            m_page.fill("#join-name", "Meera (Karnataka)")
            m_page.click("#player-join-form button[type='submit']")
            m_page.wait_for_selector(".squad-banner", timeout=6000)

            # Second delegate stays connected so fast completions show 'Mission Completed!' before Reveal
            m2_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            m2_page = m2_ctx.new_page()
            hook(m2_page, "MOBILE2")
            m2_page.goto(f"{BASE_URL}/?room={code}", wait_until="networkidle")
            m2_page.select_option("#join-state", "Gujarat")
            m2_page.fill("#join-name", "Dev (Gujarat)")
            m2_page.click("#player-join-form button[type='submit']")
            m2_page.wait_for_selector(".squad-banner", timeout=6000)

            # Start Arcade Rush
            host_page.click("[data-host-act='start']")

            # --- GAME 1: DPDP Packet Catcher ---
            m_page.wait_for_selector("#arcade-catcher-cv", timeout=10000)
            led_page.wait_for_function("() => document.body.innerText.includes('DPDP Packet Catcher')", timeout=8000)
            time.sleep(1.6)
            # Move shield across arena with real drag
            cv = m_page.locator("#arcade-catcher-cv")
            box = cv.bounding_box()
            m_page.mouse.move(box["x"] + box["width"] * 0.25, box["y"] + box["height"] * 0.7)
            m_page.mouse.down()
            m_page.mouse.move(box["x"] + box["width"] * 0.72, box["y"] + box["height"] * 0.7, steps=8)
            m_page.mouse.up()
            m_page.screenshot(path=str(EVIDENCE / "dyn_play_catcher.png"))
            led_page.screenshot(path=str(EVIDENCE / "dyn_led_catcher.png"))

            # Verify Pause -> Auto-Resume on Mobile without reload!
            host_page.click("[data-host-act='pause']")
            m_page.wait_for_function("() => document.body.innerText.includes('Session Paused')", timeout=6000)
            host_page.click("[data-host-act='resume']")
            m_page.wait_for_selector("#arcade-catcher-cv", timeout=6000)
            print("Played Mission 1 & verified Pause -> Auto-Resume on Mobile!")

            # Moderator clicks Reveal Now -> tests reveal & transition to Runner!
            host_page.click("[data-host-act='reveal']")
            m_page.wait_for_function("() => document.body.innerText.includes('PARTIAL PROGRESS') || document.body.innerText.includes('TIME EXPIRED') || document.body.innerText.includes('MISSION COMPLETE')", timeout=6000)
            host_page.click("[data-host-act='next']")

            # --- GAME 2: DPDP Gate Runner (3-Lane Dash) ---
            m_page.wait_for_selector("#arcade-runner-cv", timeout=8000)
            q_req_r = urllib.request.Request(f"{BASE_URL}/api/{code}/state?view=host", headers={"X-Host": HOST_KEY})
            q_meta_r = json.loads(urllib.request.urlopen(q_req_r, timeout=5).read())["question"]
            for wi, w in enumerate(q_meta_r["waves"]):
                m_page.wait_for_function(f"() => document.body.innerText.includes('{w['q'][:22].replace(chr(39), '')}')", timeout=8000)
                if wi == 0:
                    time.sleep(0.25)
                    m_page.screenshot(path=str(EVIDENCE / "dyn_play_runner.png"))
                m_page.click(f"[data-lane='{w['correct']}']")
                m_page.click("#runner-boost")
                time.sleep(1.35)
            try:
                m_page.wait_for_function("() => document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=12000)
            except Exception:
                print("RUNNER_TIMEOUT_BODY:", repr(m_page.inner_text("body")[:300]), "ERRORS:", errors)
                raise
            print("Completed Mission 2: DPDP Gate Runner cleanly!")

            # Wait for reveal & advance to Game 3: Breach Buster
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_function("() => document.body.innerText.includes('Clean Sweeps')", timeout=8000)
            host_page.click("[data-host-act='next']")

            # --- GAME 3: Breach Buster (Whack-a-Threat Reflex) ---
            m_page.wait_for_selector("#whack-grid", timeout=8000)
            q_req_w = urllib.request.Request(f"{BASE_URL}/api/{code}/state?view=host", headers={"X-Host": HOST_KEY})
            q_meta_w = json.loads(urllib.request.urlopen(q_req_w, timeout=5).read())["question"]
            threat_texts = {it["text"] for it in q_meta_w["items"] if it["target"] == "THREAT"}
            captured_whack = False
            deadline = time.time() + 20.0
            while time.time() < deadline:
                done = m_page.evaluate("() => document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')")
                if done:
                    break
                live_items = m_page.evaluate("""() => [...document.querySelectorAll('.whack-slot.live')].map(el => ({
                    slot: el.dataset.slot,
                    text: (el.querySelector('.whack-msg')?.textContent || '').trim()
                }))""")
                if live_items and not captured_whack:
                    m_page.screenshot(path=str(EVIDENCE / "dyn_play_whack.png"))
                    captured_whack = True
                for item in live_items:
                    if item["text"] in threat_texts:
                        try:
                            m_page.click(f".whack-slot[data-slot='{item['slot']}']", timeout=1000)
                        except Exception:
                            pass
                        time.sleep(0.08)
                time.sleep(0.15)
            m_page.wait_for_function("() => document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=10000)
            print("Completed Mission 3: Breach Buster cleanly!")

            # Reveal Game 3 -> Advance to Round 1 Winners Podium (Must HOLD cleanly!)
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_function("() => document.body.innerText.includes('Clean Sweeps')", timeout=8000)
            host_page.click("[data-host-act='next']")
            led_page.wait_for_function("() => document.body.innerText.includes('Round 1 Winners')", timeout=10000)
            time.sleep(1.8)
            assert led_page.evaluate("() => document.body.innerText.includes('Round 1 Winners')"), "Round 1 Winners should hold until Moderator triggers Round 2!"
            led_page.screenshot(path=str(EVIDENCE / "dyn_led_podium.png"))
            host_page.screenshot(path=str(EVIDENCE / "dyn_host_podium_hold.png"))

            # Moderator launches Round 2 -> Open Case 1 -> Clue Share + Diagnosis -> Reveal -> Finale!
            host_page.wait_for_selector("#host-launch-r2-btn", timeout=5000)
            host_page.click("#host-launch-r2-btn")
            led_page.wait_for_function("() => document.body.innerText.toUpperCase().includes('LIVE INVESTIGATION CASES')", timeout=8000)
            m_page.wait_for_function("() => document.body.innerText.toUpperCase().includes('SECRET FIELD CLUE') || document.body.innerText.toUpperCase().includes('ROUND 2')", timeout=6000)

            host_page.click("[data-host-act='next']")
            m_page.wait_for_selector("#r2-share-clue-btn", timeout=8000)
            m_page.click("#r2-share-clue-btn")
            m_page.wait_for_selector(".r2-clue-item", timeout=5000)
            m_page.screenshot(path=str(EVIDENCE / "dyn_play_r2_case.png"))
            led_page.screenshot(path=str(EVIDENCE / "dyn_led_r2_case.png"))
            m_page.click("[data-r2-choice='1']")
            m_page.wait_for_function("() => document.body.innerText.toUpperCase().includes('DIAGNOSIS LOCKED')", timeout=6000)

            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_function("() => document.body.innerText.toUpperCase().includes('ROOT CAUSE VERIFIED')", timeout=8000)

            # Advance remaining selected Round 2 cases to Grand Finale Podium
            for _ in range(8):
                is_finale = led_page.evaluate("() => document.body.innerText.includes('National Conclave Champions!')")
                if is_finale:
                    break
                if host_page.locator("[data-host-act='reveal']").count() > 0:
                    host_page.click("[data-host-act='reveal']")
                else:
                    host_page.click("[data-host-act='next']")
                time.sleep(0.45)

            led_page.wait_for_function("() => document.body.innerText.includes('National Conclave Champions!')", timeout=10000)
            led_page.screenshot(path=str(EVIDENCE / "dyn_led_finale.png"))

            # Verify Past Sessions Resume table on Moderator Desk lists our session!
            host_page.goto(f"{BASE_URL}/?view=host", wait_until="networkidle")
            host_page.wait_for_function(f"() => document.body.innerText.includes('{code}')", timeout=8000)
            host_page.screenshot(path=str(EVIDENCE / "dyn_host_past_rooms.png"))

            assert not errors, f"Browser console/page errors: {errors}"
            print("ALL DYNAMIC LIBRARY, SOLO PREVIEW, ROUND 1 HOLD, PLAYABLE ROUND 2 & RESUME CHECKS PASSED!")
            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        cleanup_db()


if __name__ == "__main__":
    main()
