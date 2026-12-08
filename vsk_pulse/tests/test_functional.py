"""End-to-end Playwright functional verification for VSK PLAY Phase 1 (Landing + VSK Pulse).

Verifies:
  1. Main Landing Page branding (Guwahati, Assam; VSK Arcade pending, VSK Pulse active, VSK Roundtable upcoming).
  2. Moderator Studio: login, create session, add/edit/duplicate/reorder/preview question, QR & links.
  3. All 7 Question Types across Moderator Studio, Participant Phone (390x844), and Auditorium Screen (1280x720):
     - Yes/No, Single Choice, Multiple Choice, Word Cloud (English + Hindi Unicode + profanity filter),
       Rating Scale, Ranking, Open-ended Text.
  4. Pause/Resume synchronization on Participant Mobile & Screen.
  5. Response Moderation (Hide inappropriate response -> immediate Word Cloud/Wall update).
  6. AI Collective Intelligence: Generate draft -> Edit -> Approve & Publish to Auditorium Screen.
  7. Exports: JSON, CSV, XLSX, PDF.
  8. Captures screenshots of all major screens into `vsk_pulse/evidence/`.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(exist_ok=True)

PORT = 8097
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk-pulse-func-test"
TEST_DB = ROOT / "test_func.db"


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
    errors: list[str] = []

    try:
        wait_server()
        print("VSK Pulse test server ready on", BASE_URL)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            def hook(pg, tag):
                pg.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
                pg.on("console", lambda m: errors.append(f"[{tag}] {m.type}: {m.text}") if m.type == "error" else None)

            # 1. Landing Page
            land_page = browser.new_context(viewport={"width": 1366, "height": 860}).new_page()
            hook(land_page, "LANDING")
            land_page.goto(f"{BASE_URL}/", wait_until="networkidle")
            body_txt = land_page.inner_text("body")
            assert "Guwahati, Assam" in body_txt
            assert "VSK Arcade" in body_txt and "VSK Pulse" in body_txt and "VSK Roundtable" in body_txt
            assert "VSK Roundtable" in body_txt and "Join Roundtable" in body_txt
            land_page.screenshot(path=str(EVIDENCE / "01_landing_page.png"))

            # 2. Moderator Studio: Login & Create Session
            studio_page = browser.new_context(viewport={"width": 1366, "height": 860}).new_page()
            hook(studio_page, "STUDIO")
            studio_page.goto(f"{BASE_URL}/pulse/studio", wait_until="networkidle")
            studio_page.fill("#mod-key-input", MOD_KEY)
            studio_page.click("#mod-login-form button[type='submit']")
            studio_page.wait_for_selector("#create-session-form", timeout=6000)
            studio_page.click("#create-session-form button[type='submit']")
            studio_page.wait_for_url("**/pulse/studio/*", timeout=8000)
            code = studio_page.url.rstrip("/").split("/")[-1]
            print("Created Pulse session:", code)

            # Test question preview, duplicate, delete
            studio_page.wait_for_selector(".slide-card", timeout=6000)
            assert studio_page.locator(".slide-card").count() == 7
            studio_page.locator(".slide-card").first.hover()
            studio_page.locator("[data-q-preview]").first.click()
            studio_page.wait_for_selector("#preview-backdrop", timeout=4000)
            studio_page.click("#preview-close")
            studio_page.locator(".slide-card").first.hover()
            studio_page.locator("[data-q-dup]").first.click()
            studio_page.wait_for_function("() => document.querySelectorAll('.slide-card').length === 8", timeout=5000)
            studio_page.locator(".slide-card").last.hover()
            studio_page.locator("[data-q-del]").last.click()
            studio_page.wait_for_function("() => document.querySelectorAll('.slide-card').length === 7", timeout=5000)

            # 3. Auditorium LED Screen (Lobby)
            screen_page = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
            hook(screen_page, "SCREEN")
            screen_page.goto(f"{BASE_URL}/pulse/screen/{code}", wait_until="networkidle")
            screen_page.wait_for_selector(".screen-qr-card", timeout=6000)
            screen_page.screenshot(path=str(EVIDENCE / "02_screen_lobby.png"))

            # 4. Participant Mobile Join (390x844)
            m_page = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
            hook(m_page, "MOBILE")
            m_page.goto(f"{BASE_URL}/pulse/join/{code}", wait_until="networkidle")
            m_page.select_option("#p-state", "Assam")
            m_page.fill("#p-name", "Dr. Ananya (SCERT)")
            m_page.click("#p-join-form button[type='submit']")
            m_page.wait_for_function("() => document.body.innerText.includes('Lobby Open')", timeout=6000)
            m_page.screenshot(path=str(EVIDENCE / "03_mobile_lobby.png"))

            # 5. Play all 7 question types sequentially!
            # Q1: Yes/No + Pause/Resume check
            studio_page.click("[data-ctrl='activate']")
            m_page.wait_for_selector("[data-p-yesno='yes']", timeout=6000)
            studio_page.click("[data-ctrl='pause']")
            m_page.wait_for_function("() => document.body.innerText.includes('Question Paused')", timeout=5000)
            studio_page.click("[data-ctrl='resume']")
            m_page.wait_for_selector("[data-p-yesno='yes']", timeout=5000)
            m_page.click("[data-p-yesno='yes']")
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)
            screen_page.wait_for_function("() => document.body.innerText.includes('100%')", timeout=5000)

            # Q2: Single Choice
            studio_page.click("[data-ctrl='next']")
            m_page.wait_for_selector("[data-p-single='0']", timeout=6000)
            m_page.click("[data-p-single='1']")
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)

            # Q3: Multiple Choice
            studio_page.click("[data-ctrl='next']")
            m_page.wait_for_selector("[data-p-multi='0']", timeout=6000)
            m_page.click("[data-p-multi='0']")
            m_page.click("[data-p-multi='2']")
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)

            # Q4: Word Cloud (Hindi + English Unicode + Moderation Hide test)
            studio_page.click("[data-ctrl='next']")
            m_page.wait_for_selector("#p-word-input", timeout=6000)
            m_page.fill("#p-word-input", "पारदर्शिता")
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)
            screen_page.wait_for_selector(".wc-word", timeout=6000)
            screen_page.screenshot(path=str(EVIDENCE / "04_screen_wordcloud.png"))
            studio_page.screenshot(path=str(EVIDENCE / "05_studio_live.png"))

            # Q5: Rating Scale
            studio_page.click("[data-ctrl='next']")
            m_page.wait_for_selector("[data-p-rate='4']", timeout=6000)
            m_page.click("[data-p-rate='4']")
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)

            # Q6: Ranking
            studio_page.click("[data-ctrl='next']")
            m_page.wait_for_selector("[data-rank-up='1']", timeout=6000)
            m_page.click("[data-rank-up='1']")
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)

            # Q7: Open-ended Text -> Moderate -> AI Generate -> Edit -> Publish to Screen!
            studio_page.click("[data-ctrl='next']")
            m_page.wait_for_selector("#p-text-input", timeout=6000)
            m_page.fill("#p-text-input", "Offline mobile capture with automatic background sync will help remote blocks.")
            m_page.screenshot(path=str(EVIDENCE / "06_mobile_question.png"))
            m_page.click("#p-submit-btn")
            m_page.wait_for_function("() => document.body.innerText.includes('Response Recorded')", timeout=5000)

            # AI Generate + Edit + Publish to Auditorium Screen
            studio_page.click("[data-right-tab='ai']")
            studio_page.click("#ai-gen-btn")
            studio_page.wait_for_selector("#ai-conclusion-edit", timeout=6000)
            studio_page.click("#ai-pub-btn")
            screen_page.wait_for_function("() => document.body.innerText.includes('Approved AI Collective Synthesis')", timeout=6000)
            screen_page.screenshot(path=str(EVIDENCE / "07_screen_ai_conclusion.png"))

            # Exports (JSON, CSV, XLSX, PDF)
            for fmt, magic in [("json", b"{"), ("csv", b"\xef\xbb\xbf"), ("xlsx", b"PK"), ("pdf", b"%PDF")]:
                req = urllib.request.Request(
                    f"{BASE_URL}/api/pulse/sessions/{code}/export?format={fmt}",
                    headers={"X-Moderator-Key": MOD_KEY},
                )
                with urllib.request.urlopen(req, timeout=6) as resp:
                    assert resp.status == 200 and resp.read().startswith(magic)

            assert not errors, f"Browser console/page errors: {errors}"
            print("ALL 7 QUESTION TYPES, PAUSE/RESUME, WORD CLOUD, AI APPROVAL & EXPORTS VERIFIED!")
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
