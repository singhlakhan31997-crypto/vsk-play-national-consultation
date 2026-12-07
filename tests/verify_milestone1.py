"""End-to-end multi-browser Playwright verification for all 5 VSK mini-games.

Plays all 5 distinct tactile mini-games using real pointer drag/draw actions:
  1. Data Shield (drag-and-drop card deck into 2 vaults)
  2. Spot the Gap (canvas pointer-loop lasso around hidden school cluster)
  3. Wire the 6A Hub (drag SVG wire connections from pillars to sockets)
  4. Data Pipeline (drag 5 scrambled steps into numbered slots)
  5. Role & Phish Gate (drag cards into 3 governance/security zones)
Plus verifies Lobby QR + Stickers, Sync Countdown, Live Progress, Team Racing,
Reload Score Recovery, Podium, Auto Round 2 Transition, and 4 Export formats.
"""
from __future__ import annotations

import json
import math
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
CONTENT = json.loads((ROOT / "data" / "content.json").read_text(encoding="utf-8"))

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
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE_URL}/api/info", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("Server failed to start within timeout.")


def drag_between(page, src_loc, dst_loc) -> None:
    sb = src_loc.bounding_box()
    db = dst_loc.bounding_box()
    assert sb and db, "Missing bounding box for drag!"
    sx, sy = sb["x"] + sb["width"] / 2, sb["y"] + sb["height"] / 2
    dx, dy = db["x"] + db["width"] / 2, db["y"] + db["height"] / 2
    page.mouse.move(sx, sy)
    page.mouse.down()
    page.mouse.move(dx, dy, steps=8)
    page.mouse.up()


def solve_sort_game(page, q_meta, capture_mid_path: Path | None = None) -> None:
    items = q_meta["items"]
    for step in range(len(items)):
        card = page.locator("#active-drag-card")
        card.wait_for(state="visible", timeout=6000)
        orig_idx = int(card.get_attribute("data-orig-idx"))
        target_key = items[orig_idx]["target"]
        if capture_mid_path and step == 2:
            page.screenshot(path=str(capture_mid_path))
        zone = page.locator(f"[data-drop-zone='{target_key}']")
        drag_between(page, card, zone)
        time.sleep(0.15)


def solve_lasso_game(page, code: str, capture_mid_path: Path | None = None) -> None:
    req = urllib.request.Request(f"{BASE_URL}/api/{code}/state?view=host", headers={"X-Host": HOST_KEY})
    with urllib.request.urlopen(req, timeout=5) as r:
        snap = json.loads(r.read())
    gmap = snap["question"]["map"]
    cx, cy = gmap["cx"], gmap["cy"]

    cv = page.locator("#gap-canvas")
    cv.wait_for(state="visible", timeout=6000)
    box = cv.bounding_box()
    scale_x = box["width"] / gmap["width"]
    scale_y = box["height"] / gmap["height"]

    # Draw a real circular pointer loop around (cx, cy) with radius 58
    rad = 58.0
    steps = 20
    pts = [
        (
            box["x"] + (cx + math.cos(i / steps * math.tau) * rad) * scale_x,
            box["y"] + (cy + math.sin(i / steps * math.tau) * rad) * scale_y,
        )
        for i in range(steps + 1)
    ]
    page.mouse.move(pts[0][0], pts[0][1])
    page.mouse.down()
    for px, py in pts[1:]:
        page.mouse.move(px, py)
    page.mouse.up()
    time.sleep(0.25)
    if capture_mid_path:
        page.screenshot(path=str(capture_mid_path))
    page.click("#lasso-lock")


def solve_wire_game(page, q_meta, capture_mid_path: Path | None = None) -> None:
    nodes = q_meta["nodes"]
    for idx in range(len(nodes)):
        if capture_mid_path and idx == 3:
            page.screenshot(path=str(capture_mid_path))
        src = page.locator(f".wire-node[data-node-id='{idx}']")
        dst = page.locator(f".wire-socket[data-socket-id='{idx}']")
        src.wait_for(state="visible", timeout=6000)
        drag_between(page, src, dst)
        time.sleep(0.15)


def solve_order_game(page, q_meta, capture_mid_path: Path | None = None) -> None:
    steps = q_meta["steps"]
    for idx in range(len(steps)):
        if capture_mid_path and idx == 2:
            page.screenshot(path=str(capture_mid_path))
        tile = page.locator(f".pipe-tile[data-tile-id='{idx}']")
        slot = page.locator(f".pipe-slot[data-slot-idx='{idx}']")
        tile.wait_for(state="visible", timeout=6000)
        drag_between(page, tile, slot)
        time.sleep(0.15)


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

    console_errors: list[str] = []

    try:
        wait_for_server()
        print("Server started cleanly on", BASE_URL)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            def hook_errors(page, tag):
                page.on("pageerror", lambda err: console_errors.append(f"[{tag}] pageerror: {err}"))
                page.on("console", lambda msg: console_errors.append(f"[{tag}] {msg.type}: {msg.text}") if msg.type == "error" else None)

            # 0. API sanity test: verify Mixed vs State-Cluster allocation rules (4 Nagaland players)
            for mode, expect_unique_teams in [("mixed", 4), ("state_cluster", 1)]:
                creq = urllib.request.Request(
                    f"{BASE_URL}/api/create",
                    data=json.dumps({"qDuration": 25, "teamMode": mode}).encode(),
                    headers={"Content-Type": "application/json", "X-Host": HOST_KEY},
                )
                c_code = json.loads(urllib.request.urlopen(creq, timeout=5).read())["code"]
                teams_assigned = set()
                for n_i in range(4):
                    jreq = urllib.request.Request(
                        f"{BASE_URL}/api/{c_code}/join",
                        data=json.dumps({"state": "Nagaland", "role": "SPD", "name": f"Naga {n_i}"}).encode(),
                        headers={"Content-Type": "application/json"},
                    )
                    teams_assigned.add(json.loads(urllib.request.urlopen(jreq, timeout=5).read())["teamIndex"])
                assert len(teams_assigned) == expect_unique_teams, f"Mode {mode} got {teams_assigned}"
            print("Verified Mixed (4 teams) vs State-Cluster (1 team) Nagaland allocation!")

            # 1. Host Control Centre
            host_ctx = browser.new_context(viewport={"width": 1366, "height": 840})
            host_page = host_ctx.new_page()
            hook_errors(host_page, "HOST")
            host_page.goto(f"{BASE_URL}/?view=host", wait_until="networkidle")
            host_page.fill("#host-key-input", HOST_KEY)
            host_page.select_option("#host-plan", "plan-classic-5")
            host_page.select_option("#host-dur", "25")
            host_page.select_option("#host-auto", "1")
            host_page.select_option("#host-team-mode", "mixed")
            host_page.select_option("#host-threshold", "100")
            host_page.click("#host-create-form button[type='submit']")
            host_page.wait_for_url(lambda u: "room=" in u, timeout=8000)
            code = parse_qs(urlparse(host_page.url).query)["room"][0]
            print("Created room:", code)

            # 2. Auditorium LED (1280x720)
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

            # 4. Mobile Player 1 (390x844) & Slow Player 2 (tests partial credit!)
            m1_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            m1_page = m1_ctx.new_page()
            hook_errors(m1_page, "M1")
            m1_page.goto(f"{BASE_URL}/", wait_until="networkidle")
            m1_page.screenshot(path=str(EVIDENCE / "mg_landing.png"))
            m1_page.goto(f"{BASE_URL}/?room={code}", wait_until="networkidle")
            m1_page.wait_for_selector("#player-join-form", timeout=6000)
            m1_page.screenshot(path=str(EVIDENCE / "mg_mobile_join.png"))
            m1_page.select_option("#join-state", "Delhi")
            m1_page.select_option("#join-role", "SPD")
            m1_page.fill("#join-name", "Aarav (Delhi)")
            m1_page.click("#player-join-form button[type='submit']")
            m1_page.wait_for_selector(".squad-banner", timeout=6000)

            m2_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            m2_page = m2_ctx.new_page()
            hook_errors(m2_page, "M2")
            m2_page.goto(f"{BASE_URL}/?room={code}", wait_until="networkidle")
            m2_page.select_option("#join-state", "Nagaland")
            m2_page.select_option("#join-role", "Nodal Officer")
            m2_page.fill("#join-name", "Tenzin (Nagaland)")
            m2_page.click("#player-join-form button[type='submit']")
            m2_page.wait_for_selector(".squad-banner", timeout=6000)

            overflow = m1_page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
            assert not overflow, "Mobile lobby overflow!"

            # Add 12 mixed-State simulated delegates
            host_page.click("[data-host-act='simulate_bots']")
            led_page.wait_for_function("document.querySelector('.led-qr-card b')?.textContent?.trim() === '14'", timeout=6000)

            # Send reaction sticker from Mobile -> appears on LED
            m1_page.click(".sticker-btn >> nth=0")
            led_page.wait_for_selector(".floating-sticker", timeout=5000)
            led_page.screenshot(path=str(EVIDENCE / "mg_led_lobby_rollcall.png"))
            host_page.screenshot(path=str(EVIDENCE / "mg_host_config.png"))

            # Launch Arcade Rush -> 3-2-1 Sync Countdown -> Mission 1
            host_page.click("[data-host-act='start']")
            led_page.wait_for_selector(".countdown-stage", timeout=4000)
            m1_page.wait_for_selector(".countdown-stage", timeout=4000)
            led_page.screenshot(path=str(EVIDENCE / "mg_countdown.png"))

            # Play all 5 distinct interactive mini-games from plan-classic-5!
            games_map = {g["id"]: g for g in CONTENT["games"]}
            qs = [games_map[gid] for gid in ("shield", "gap", "hub", "pipeline", "gate")]

            # Mission 1: Data Shield (M1 completes all 6; M2 sorts 3 cards -> tests mid-mission reload + partial credit!)
            m1_page.wait_for_selector("#active-drag-card", timeout=7000)
            m2_page.wait_for_selector("#active-drag-card", timeout=7000)
            time.sleep(0.35)
            # M2 drags 3 cards, reloads mid-mission (verifies card 4/6 preserved!), then stops before finishing
            for _ in range(3):
                c2 = m2_page.locator("#active-drag-card")
                oid = int(c2.get_attribute("data-orig-idx"))
                drag_between(m2_page, c2, m2_page.locator(f"[data-drop-zone='{qs[0]['items'][oid]['target']}']"))
                time.sleep(0.12)
            m2_page.reload(wait_until="networkidle")
            m2_page.wait_for_function("document.body.innerText.includes('Card 4 of 6')", timeout=6000)
            print("Verified mid-mission reload kept M2 at Card 4 of 6!")

            solve_sort_game(m1_page, qs[0], capture_mid_path=EVIDENCE / "mg_1_shield.png")
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=5000)
            print("Completed Mission 1: Data Shield (drag-drop)")
            time.sleep(1.5)
            led_page.screenshot(path=str(EVIDENCE / "mg_led_question_1.png"))
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_selector(".race-board", timeout=6000)
            # Verify M2 (who only finished 3/6 cards before Reveal) got partial credit > 0!
            m2_page.wait_for_function("() => parseInt((document.querySelector('.score-badge')?.innerText || '').replace(/[^0-9]/g, '') || '0') > 0", timeout=6000)
            m2_pts = int("".join(ch for ch in m2_page.locator(".score-badge").inner_text() if ch.isdigit()) or "0")
            assert m2_pts > 0, f"Expected M2 partial credit > 0, got {m2_pts}"
            print("Verified partial credit awarded to unfinished player on Reveal:", m2_pts)
            time.sleep(1.1)
            led_page.screenshot(path=str(EVIDENCE / "mg_led_reveal.png"))

            # Verify reload recovery preserves Mission 1 score
            score_before = m1_page.locator(".score-badge").inner_text()
            m1_page.reload(wait_until="networkidle")
            m1_page.wait_for_selector(".score-badge", timeout=6000)
            assert m1_page.locator(".score-badge").inner_text() == score_before

            # Mission 2: Spot the Gap (canvas pointer lasso)
            host_page.click("[data-host-act='next']")
            m1_page.wait_for_selector("#gap-canvas", timeout=7000)
            time.sleep(0.35)
            solve_lasso_game(m1_page, code, capture_mid_path=EVIDENCE / "mg_2_lasso.png")
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=5000)
            print("Completed Mission 2: Spot the Gap (canvas lasso)")
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_selector(".race-board", timeout=6000)
            time.sleep(0.5)
            led_page.screenshot(path=str(EVIDENCE / "mg_led_lasso_reveal.png"))

            # Mission 3: Wire the 6A Hub (live SVG wire drag)
            host_page.click("[data-host-act='next']")
            m1_page.wait_for_selector("#wire-board", timeout=7000)
            time.sleep(0.35)
            solve_wire_game(m1_page, qs[2], capture_mid_path=EVIDENCE / "mg_3_wire.png")
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=5000)
            print("Completed Mission 3: Wire the 6A Hub (node drag)")
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_selector(".race-board", timeout=6000)

            # Mission 4: Data Pipeline (sequence drag)
            host_page.click("[data-host-act='next']")
            m1_page.wait_for_selector(".pipe-slots", timeout=7000)
            time.sleep(0.35)
            solve_order_game(m1_page, qs[3], capture_mid_path=EVIDENCE / "mg_4_pipeline.png")
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=5000)
            print("Completed Mission 4: Data Pipeline (sequence drag)")
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_selector(".race-board", timeout=6000)

            # Mission 5: Role & Phish Gate (3-zone sort3 drag-drop)
            host_page.click("[data-host-act='next']")
            m1_page.wait_for_selector("#active-drag-card", timeout=7000)
            time.sleep(0.35)
            solve_sort_game(m1_page, qs[4], capture_mid_path=EVIDENCE / "mg_5_gate.png")
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('MISSION COMPLETED!')", timeout=5000)
            print("Completed Mission 5: Role & Phish Gate (3-zone drag-drop)")
            host_page.click("[data-host-act='reveal']")
            led_page.wait_for_selector(".race-board", timeout=6000)
            ana_page.screenshot(path=str(EVIDENCE / "mg_analytics_live.png"))

            # Advance to Podium -> Hold on Round 1 Winners -> Host launches Round 2
            host_page.click("[data-host-act='next']")
            led_page.wait_for_selector(".podium-wrap", timeout=6000)
            led_page.wait_for_function("document.body.innerText.toUpperCase().includes('ROUND 1 WINNERS')", timeout=6000)
            time.sleep(2.0)
            assert led_page.evaluate("document.body.innerText.toUpperCase().includes('ROUND 1 WINNERS')"), "Round 1 Podium should hold until Moderator launches Round 2!"
            host_page.wait_for_selector("#host-launch-r2-btn", timeout=5000)
            host_page.click("#host-launch-r2-btn")
            led_page.wait_for_function("document.body.innerText.toUpperCase().includes('SURYAPUR')", timeout=8000)
            m1_page.wait_for_function("document.body.innerText.toUpperCase().includes('ROUND 2')", timeout=6000)
            print("Verified Round 1 Winners hold -> Moderator launches Round 2!")

            # Check exports
            for fmt, magic in [("json", b"{"), ("csv", b"\xef\xbb\xbf"), ("xlsx", b"PK"), ("pdf", b"%PDF")]:
                req = urllib.request.Request(f"{BASE_URL}/api/{code}/export?format={fmt}", headers={"X-Host": HOST_KEY})
                with urllib.request.urlopen(req, timeout=5) as resp:
                    assert resp.status == 200 and resp.read().startswith(magic)
            print("Verified JSON, CSV, XLSX, PDF exports.")
            browser.close()

        assert not console_errors, "Console errors detected:\n" + "\n".join(console_errors)
        print("ALL 5 INTERACTIVE MINI-GAMES & MULTIPLAYER CHECKS PASSED!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        cleanup_db()


if __name__ == "__main__":
    main()
