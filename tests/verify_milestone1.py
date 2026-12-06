"""End-to-end Milestone 1 multi-browser verification & screenshot suite.

Spins up server.py with a disposable SQLite DB, opens 4 real browser views
(Host, 16:9 LED, Live Analytics, and two 390x844 Mobile participants), walks
Lobby -> Stickers -> Sync Countdown -> Reality Rush Q1..Q5 -> Team Race ->
Podium -> Automatic Round 2 Transition, tests exports & reload recovery, and
saves screenshots into `evidence/` for visual quality review.
"""
from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(exist_ok=True)

PORT = 8095
BASE_URL = f"http://127.0.0.1:{PORT}"
HOST_KEY = "vsk-verify-key"
TEST_DB = ROOT / "verify_m1.db"


def cleanup_db():
    for suffix in ("", "-wal", "-shm"):
        p = Path(str(TEST_DB) + suffix)
        if p.exists():
            p.unlink()


def wait_for_server(timeout_s: float = 12.0) -> None:
    import urllib.request
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE_URL}/api/info", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("Server failed to start within timeout.")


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
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )

    console_errors: list[str] = []

    try:
        wait_for_server()
        print("Server started cleanly on", BASE_URL)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            def hook_errors(page, tag):
                page.on("pageerror", lambda err: console_errors.append(f"[{tag}] pageerror: {err}"))
                page.on("console", lambda msg: console_errors.append(f"[{tag}] {msg.type}: {msg.text}") if msg.type == "error" else None)

            # 1. Moderator Control Centre
            host_ctx = browser.new_context(viewport={"width": 1366, "height": 840})
            host_page = host_ctx.new_page()
            hook_errors(host_page, "HOST")
            host_page.goto(f"{BASE_URL}/?view=host", wait_until="networkidle")
            host_page.fill("#host-key-input", HOST_KEY)
            host_page.select_option("#host-dur", "15")
            host_page.select_option("#host-auto", "1")
            host_page.click("#host-create-form button[type='submit']")
            host_page.wait_for_url(lambda u: "room=" in u, timeout=8000)
            code = parse_qs(urlparse(host_page.url).query)["room"][0]
            print("Created room:", code)

            # 2. Auditorium LED (1280x720 16:9)
            led_ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            led_page = led_ctx.new_page()
            hook_errors(led_page, "LED")
            led_page.goto(f"{BASE_URL}/?view=led&room={code}", wait_until="networkidle")
            led_page.wait_for_selector(".led-qr-box img", timeout=6000)

            # 3. Live Analytics Dashboard
            ana_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            ana_page = ana_ctx.new_page()
            hook_errors(ana_page, "ANALYTICS")
            ana_page.goto(f"{BASE_URL}/?view=analytics&room={code}", wait_until="networkidle")
            ana_page.wait_for_selector(".states-grid", timeout=6000)

            # 4. Two Mobile Participant Sessions (390x844)
            m1_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            m1_page = m1_ctx.new_page()
            hook_errors(m1_page, "M1")
            m1_page.goto(f"{BASE_URL}/?room={code}", wait_until="networkidle")
            m1_page.select_option("#join-state", "Delhi")
            m1_page.select_option("#join-role", "SPD")
            m1_page.fill("#join-name", "Aarav (Delhi)")
            m1_page.click("#player-join-form button[type='submit']")
            m1_page.wait_for_selector(".squad-banner", timeout=6000)

            m2_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            m2_page = m2_ctx.new_page()
            hook_errors(m2_page, "M2")
            m2_page.goto(f"{BASE_URL}/?room={code}", wait_until="networkidle")
            m2_page.select_option("#join-state", "Kerala")
            m2_page.select_option("#join-role", "Nodal Officer")
            m2_page.fill("#join-name", "Meera (Kerala)")
            m2_page.click("#player-join-form button[type='submit']")
            m2_page.wait_for_selector(".squad-banner", timeout=6000)

            # Verify mixed-team allocation placed Delhi & Kerala on distinct mascot teams
            t1_name = m1_page.locator(".squad-banner h2").inner_text()
            t2_name = m2_page.locator(".squad-banner h2").inner_text()
            print("Assigned teams:", t1_name, "|", t2_name)
            assert t1_name != t2_name, "Expected first two players from different States to balance across distinct teams!"

            # Check zero horizontal overflow on Mobile 390px
            overflow = m1_page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
            assert not overflow, "Mobile lobby has horizontal overflow!"

            # Spawn 12 mixed-State simulated delegates for realistic auditorium race
            host_page.click("[data-host-act='simulate_bots']")
            led_page.wait_for_function("document.querySelector('.led-qr-card b')?.textContent?.trim() === '14'", timeout=6000)
            ana_page.wait_for_function("document.body.innerText.includes('14')", timeout=6000)

            # Send reaction sticker from Mobile 1 -> appears on LED
            m1_page.click(".sticker-btn >> nth=0")
            led_page.wait_for_selector(".floating-sticker", timeout=5000)

            # Capture Lobby screenshots across all 4 interfaces
            led_page.screenshot(path=str(EVIDENCE / "m1_led_lobby.png"))
            m1_page.screenshot(path=str(EVIDENCE / "m1_mobile_lobby.png"))
            host_page.screenshot(path=str(EVIDENCE / "m1_host_lobby.png"))
            ana_page.screenshot(path=str(EVIDENCE / "m1_analytics_lobby.png"))
            print("Captured lobby screenshots.")

            # Launch Reality Rush -> Synchronised Countdown -> Q1
            host_page.click("[data-host-act='start']")
            led_page.wait_for_selector(".countdown-stage", timeout=4000)
            m1_page.wait_for_selector(".countdown-stage", timeout=4000)
            led_page.screenshot(path=str(EVIDENCE / "m1_led_countdown.png"))
            print("Verified synchronised countdown across LED & Mobile.")

            # Wait for auto transition from countdown -> Q1
            m1_page.wait_for_selector("#rush-slider", timeout=6000)
            led_page.wait_for_selector(".led-q-card", timeout=6000)
            time.sleep(0.6)
            m1_page.screenshot(path=str(EVIDENCE / "m1_mobile_question.png"))
            led_page.screenshot(path=str(EVIDENCE / "m1_led_question.png"))

            # Mobile 1 & Mobile 2 lock answers on Q1
            m1_page.click("[data-action='preset'][data-val='30']")
            m1_page.click("#lock-btn")
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('ANSWER LOCKED IN!')", timeout=5000)

            m2_page.click("[data-action='preset'][data-val='24']")
            m2_page.click("#lock-btn")

            # Wait for Q1 reveal (either when all bots submit or timer ends)
            led_page.wait_for_selector(".compare-bars", timeout=18000)
            m1_page.wait_for_selector(".race-board", timeout=8000)
            time.sleep(1.3)  # let CSS race-track & bars animate cleanly
            led_page.screenshot(path=str(EVIDENCE / "m1_led_reveal_race.png"))
            m1_page.screenshot(path=str(EVIDENCE / "m1_mobile_reveal.png"))
            ana_page.screenshot(path=str(EVIDENCE / "m1_analytics_live.png"))
            print("Captured Q1 Reveal & Mascot Race screenshots.")

            # Verify Mobile 1 reload reconnection preserves score & team!
            score_before = m1_page.locator(".score-badge").inner_text()
            m1_page.reload(wait_until="networkidle")
            m1_page.wait_for_selector(".score-badge", timeout=6000)
            score_after = m1_page.locator(".score-badge").inner_text()
            assert score_before == score_after, f"Reconnect score mismatch: {score_before} vs {score_after}"
            print("Verified reload reconnection preserved score:", score_after)

            # Fast-walk Q2..Q5 via Moderator Next Step or answers, then verify Podium -> Auto Round 2
            for q in range(1, 5):
                # Wait or advance to question q
                if "REVEAL" in host_page.locator("h2").first.inner_text().upper():
                    host_page.click("[data-host-act='next']")
                m1_page.wait_for_selector("#rush-slider", timeout=12000)
                m1_page.click("[data-action='preset'][data-val='18']")
                m1_page.click("#lock-btn")
                m2_page.wait_for_selector("#rush-slider", timeout=6000)
                m2_page.click("[data-action='preset'][data-val='18']")
                m2_page.click("#lock-btn")
                time.sleep(0.5)
                if host_page.locator("[data-host-act='reveal']").count():
                    host_page.click("[data-host-act='reveal']")
                led_page.wait_for_selector(".compare-bars", timeout=8000)

            # Advance from Q5 Reveal -> Podium
            if "REVEAL" in host_page.locator("h2").first.inner_text().upper():
                host_page.click("[data-host-act='next']")
            led_page.wait_for_selector(".podium-wrap", timeout=8000)
            time.sleep(0.8)
            led_page.screenshot(path=str(EVIDENCE / "m1_led_podium.png"))
            print("Captured Reality Rush Podium screenshot.")

            # Wait for AUTOMATIC transition from Podium -> Round 2 (The Suryapur Mystery)
            led_page.wait_for_function("document.body.innerText.toUpperCase().includes('AUTOMATIC ROUND TRANSITION')", timeout=14000)
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('ROUND 2 UNLOCKED')", timeout=6000)
            time.sleep(0.6)
            led_page.screenshot(path=str(EVIDENCE / "m1_led_round2_auto.png"))
            m1_page.screenshot(path=str(EVIDENCE / "m1_mobile_round2.png"))
            print("Verified automatic transition to Round 2 across LED & Mobile!")

            # Check exports via authenticated HTTP
            import urllib.request
            for fmt, magic in [("json", b"{"), ("csv", b"\xef\xbb\xbf"), ("xlsx", b"PK"), ("pdf", b"%PDF")]:
                req = urllib.request.Request(
                    f"{BASE_URL}/api/{code}/export?format={fmt}",
                    headers={"X-Host": HOST_KEY},
                )
                with urllib.request.urlopen(req, timeout=5) as resp:
                    payload = resp.read()
                    assert resp.status == 200 and payload.startswith(magic), f"Bad {fmt} export!"
            print("Verified JSON, CSV, XLSX, PDF exports.")

            browser.close()

        assert not console_errors, "Browser console/page errors detected:\n" + "\n".join(console_errors)
        print("ALL MILESTONE 1 CHECKS PASSED WITH ZERO ERRORS!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        cleanup_db()


if __name__ == "__main__":
    main()
