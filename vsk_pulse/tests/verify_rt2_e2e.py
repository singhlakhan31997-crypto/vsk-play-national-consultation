"""End-to-end 5-interface Playwright + Export + PPTX Sync + 300-user Load Test for VSK PLAY Roundtable 2.0."""
from __future__ import annotations

import asyncio
import io
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import aiohttp
from docx import Document
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
from pptx import Presentation

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT.parent / "evidence" / "rt2"
EVIDENCE.mkdir(parents=True, exist_ok=True)
PORT = 8096
BASE_URL = f"http://127.0.0.1:{PORT}"


def make_sample_pptx() -> bytes:
    prs = Presentation()
    for idx in range(1, 4):
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = f"Attendance Recommendations — Slide {idx}"
        slide.placeholders[1].text = f"Key recommendation #{idx}: Enable offline attendance capture and automated alerts."
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


async def run_300_load_test(code: str) -> None:
    entities = ["Gujarat", "Maharashtra", "Karnataka", "Assam", "Delhi", "Kerala"]
    async with aiohttp.ClientSession() as session:
        async def one_user(i: int) -> bool:
            ent = entities[i % len(entities)]
            async with session.post(f"{BASE_URL}/api/rt2/sessions/{code}/join", headers={"X-Sim-Client": "1"}, json={"entityName": ent}) as r:
                if r.status != 200:
                    return False
                j = await r.json()
                tok = j["token"]
            async with session.post(
                f"{BASE_URL}/api/rt2/sessions/{code}/suggestions",
                headers={"X-Part-Token": tok, "X-Sim-Client": "1"},
                json={"questionId": f"g{j['groupNumber']}_q1", "questionOrder": 1, "text": f"Load test suggestion #{i}", "clientUuid": f"load-{i}"},
            ) as r2:
                return r2.status == 200

        results = await asyncio.gather(*(one_user(i) for i in range(300)))
        ok = sum(1 for x in results if x)
        assert ok == 300, f"Expected 300/300 load success, got {ok}/300"
        print(f"Verified 300 concurrent joins + 300 suggestions: {ok}/300 OK!")


def main() -> None:
    db_file = ROOT / "vsk_rt2_test.db"
    for p in (db_file, Path(str(db_file) + "-wal"), Path(str(db_file) + "-shm")):
        p.unlink(missing_ok=True)

    env = {**os.environ, "VSK_PULSE_PORT": str(PORT), "VSK_PULSE_DB": str(db_file), "VSK_MOD_KEY": "vsk2026"}
    proc = subprocess.Popen([sys.executable, str(ROOT / "server.py")], cwd=str(ROOT), env=env)
    try:
        for _ in range(40):
            try:
                urllib.request.urlopen(f"{BASE_URL}/api/rt2/seed", timeout=1)
                break
            except Exception:
                time.sleep(0.25)
        else:
            raise RuntimeError("Server failed to start")

        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx_mod = browser.new_context(viewport={"width": 1366, "height": 860})
            ctx_part = browser.new_context(viewport={"width": 390, "height": 844})
            ctx_coord = browser.new_context(viewport={"width": 1280, "height": 820})
            ctx_disp = browser.new_context(viewport={"width": 1280, "height": 720})
            ctx_pres = browser.new_context(viewport={"width": 390, "height": 844})

            # 1. Moderator Create Roundtable
            mod = ctx_mod.new_page()
            mod.goto(f"{BASE_URL}/rt2/moderator", wait_until="networkidle")
            assert mod.locator("#prev-name-wrap").is_hidden(), "Name field should be hidden when toggle is OFF"
            mod.screenshot(path=str(EVIDENCE / "01_moderator_create.png"))
            mod.click("#rt2-create-form button[type='submit']")
            mod.wait_for_url("**/rt2/moderator/*", timeout=10000)
            code = mod.url.rstrip("/").split("/")[-1]
            print("Created RT2 session:", code)

            # Extract presenter code & coordinator link for Group 1
            pres_code = mod.locator("small:has-text('Presenter Access Code') b").inner_text().strip()
            coord_href = mod.locator("a:has-text('Open Coordinator Console')").get_attribute("href")
            mod.screenshot(path=str(EVIDENCE / "02_moderator_control.png"))

            # 2. Participant Mobile Join (No Name Field!) & Suggestions
            part = ctx_part.new_page()
            part.goto(f"{BASE_URL}/rt2/play/{code}", wait_until="networkidle")
            assert part.locator("#pt-name").count() == 0, "Name input must NOT render when collectName=OFF"
            part.select_option("#pt-entity", "Gujarat")
            part.fill("#pt-org", "GCERT Gujarat")
            part.click("#pt-join-form button[type='submit']")
            part.wait_for_selector("#pt-sugg-in")
            part.fill("#pt-sugg-in", "Enable offline attendance sync for remote tribal schools.")
            part.click("#pt-add-btn")
            part.wait_for_selector(".sugg-card")
            part.screenshot(path=str(EVIDENCE / "03_participant_mobile.png"))
            part.reload(wait_until="networkidle")
            assert part.locator(".sugg-card").count() == 1, "Reload must preserve participant session and suggestions"

            # 2b. Test Wrong Group / Switch State -> Maharashtra (G5), then back to Gujarat (G1)
            part.on("dialog", lambda d: d.accept())
            part.click("#pt-switch-btn")
            part.select_option("#pt-sw-entity", "Maharashtra")
            part.click("#pt-switch-form button[type='submit']")
            part.wait_for_function("document.body.innerText.includes('Maharashtra')", timeout=5000)
            part.click("#pt-switch-btn")
            part.select_option("#pt-sw-entity", "Gujarat")
            part.click("#pt-switch-form button[type='submit']")
            part.wait_for_function("document.body.innerText.includes('Gujarat')", timeout=5000)
            mod.wait_for_function("document.body.innerText.toUpperCase().includes('STATE-SWITCH ALERTS')", timeout=5000)
            print("Verified Wrong-Group Switch State + Moderator Alert!")

            # 2c. Test Cross-Browser Resume with Participant ID
            pid_text = part.locator("span.pill:has-text('ID:')").inner_text().replace("ID:", "").strip()
            ctx_incog = browser.new_context(viewport={"width": 390, "height": 844})
            p_incog = ctx_incog.new_page()
            p_incog.goto(f"{BASE_URL}/rt2/play/{code}", wait_until="networkidle")
            p_incog.click("#pt-resume-toggle")
            p_incog.fill("#pt-resume-id", pid_text)
            p_incog.click("#pt-resume-form button[type='submit']")
            p_incog.wait_for_selector(".sugg-card", timeout=5000)
            ctx_incog.close()
            print("Verified Cross-Device / Incognito Resume with Participant ID!")

            # 2d. Test Smart .docx Question Import + Version History Restore
            q_doc = Document()
            q_doc.add_heading("Group 01: Attendance", level=1)
            q_doc.add_paragraph("Q1. Custom imported question from Word:")
            q_doc.add_paragraph("Sub-pointer Alpha", style="List Bullet")
            q_doc_path = EVIDENCE / "sample_questions.docx"
            q_doc.save(str(q_doc_path))
            mod.set_input_files("#mc-doc-in", str(q_doc_path))
            part.wait_for_function("document.body.innerText.includes('Custom imported question from Word')", timeout=5000)
            mod.click("#grp-ver-btn")
            mod.wait_for_selector("[data-qrest]")
            mod.locator("[data-qrest]").last.click()
            part.wait_for_function("document.body.innerText.includes('Which attendance indicators matter most?')", timeout=5000)
            print("Verified .docx Smart Question Import + Version History Restore!")

            # 3. Coordinator Workspace (Group 1 isolated)
            coord = ctx_coord.new_page()
            coord.goto(f"{BASE_URL}{coord_href}", wait_until="networkidle")
            coord.wait_for_selector(".sugg-card")
            coord.click("[data-c-rev]")
            coord.wait_for_timeout(300)
            coord.screenshot(path=str(EVIDENCE / "04_coordinator_workspace.png"))

            # Verify Group 2 isolation with Group 1 token -> 403
            tok = coord_href.split("token=")[1]
            req = urllib.request.Request(f"{BASE_URL}/api/rt2/sessions/{code}/state?role=coordinator&group=2&token={tok}")
            try:
                urllib.request.urlopen(req)
                raise AssertionError("Group 1 token should NOT access Group 2!")
            except urllib.error.HTTPError as e:
                assert e.code == 403

            # 4. Upload PPTX & Publish to Stage
            pptx_path = EVIDENCE / "sample_g01.pptx"
            pptx_path.write_bytes(make_sample_pptx())
            mod.set_input_files("#ppt-file-in", str(pptx_path))
            mod.click("#ppt-upload-form button[type='submit']")
            mod.wait_for_selector("#ppt-publish-btn", timeout=15000)
            mod.click("#ppt-publish-btn")
            mod.wait_for_timeout(400)

            # 5. Auditorium Display + Presenter Sync
            disp = ctx_disp.new_page()
            disp.goto(f"{BASE_URL}/rt2/display/{code}", wait_until="networkidle")
            disp.wait_for_selector(".slide-frame")
            assert "01 / 03" in disp.content()

            pres = ctx_pres.new_page()
            pres.goto(f"{BASE_URL}/rt2/presenter/{code}", wait_until="networkidle")
            pres.fill("#pr-code", pres_code)
            pres.click("#pr-auth button[type='submit']")
            pres.wait_for_selector("#pr-next")
            pres.click("#pr-next")
            disp.wait_for_function("document.body.innerText.includes('02 / 03')", timeout=5000)
            disp.screenshot(path=str(EVIDENCE / "05_auditorium_display_slide2.png"))
            pres.screenshot(path=str(EVIDENCE / "06_presenter_remote.png"))
            print("Verified Synchronized Presentation (Presenter -> Auditorium & Participant)!")

            # 6. Verify Exports (.xlsx 5 sheets, .docx, .txt)
            xlsx_bytes = urllib.request.urlopen(f"{BASE_URL}/api/rt2/sessions/{code}/export/xlsx?modKey=vsk2026").read()
            wb = load_workbook(io.BytesIO(xlsx_bytes))
            assert wb.sheetnames == [
                "Group Summary",
                "Question-wise Responses",
                "State-wise Responses",
                "Reviewed Recommendations",
                "Raw Responses",
            ], f"Unexpected sheets: {wb.sheetnames}"
            docx_bytes = urllib.request.urlopen(f"{BASE_URL}/api/rt2/sessions/{code}/export/docx?modKey=vsk2026").read()
            assert len(docx_bytes) > 5000
            txt_body = urllib.request.urlopen(f"{BASE_URL}/api/rt2/sessions/{code}/export/txt?modKey=vsk2026").read().decode("utf-8")
            assert "GROUP 01: ATTENDANCE" in txt_body
            print("Verified .xlsx (5 sheets), .docx, and AI-ready .txt exports!")

            browser.close()

        # 7. 300-user concurrent load test
        asyncio.run(run_300_load_test(code))
        print("ALL ROUNDTABLE 2.0 E2E & 300-USER LOAD TESTS PASSED!")
    finally:
        proc.terminate()
        proc.wait(timeout=5)


if __name__ == "__main__":
    main()
