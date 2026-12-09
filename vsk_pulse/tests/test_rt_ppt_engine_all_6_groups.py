"""End-to-end test: 33 officials + 115 contributions in Group 1 & all 6 Roundtable groups using VSK Dynamic PPT Engine."""
from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

import aiohttp
from pptx import Presentation

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
DB_PATH = ROOT / "vsk_rt_ppt_engine_test.db"
PORT = "8095"
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk2026"

G1_ENTITIES = [
    "Gujarat", "Haryana", "Delhi", "Tripura", "Jharkhand",
    "Andaman & Nicobar Islands", "KVS",
]

G1_POINTERS = [
    "Flag 3 consecutive days of student absence automatically via SMS and WhatsApp alerts for school heads.",
    "Integrate UDISE+ and state attendance portals via APIs so teachers never enter attendance twice.",
    "Enable offline-first attendance capture with background sync in low-network tribal and island areas.",
    "Build a weighted National Attendance Risk Index combining attendance, grade transition, and PM POSHAN.",
    "Track seasonal migration of families across districts using APAAR IDs to prevent silent dropouts.",
    "Distinguish chronic absenteeism (>15% monthly absence) from one-off festival or weather holidays.",
    "Train DIET and block mentors on weekly 15-minute attendance risk review playbooks.",
    "Link teacher biometric/app attendance with substitute deployment in single-teacher schools.",
    "Ensure DPDP-compliant role-based access so student risk flags remain confidential with authorised mentors.",
    "Provide bilingual regional UI nudges on VSK/RVSK dashboards for cluster resource coordinators.",
]

OTHER_GROUPS_DATA = {
    2: {
        "entities": ["Rajasthan", "Punjab", "Tamil Nadu", "Bihar", "West Bengal", "NCTE"],
        "pointers": [
            "Standardise block-level VSK administrative escalation workflows with weekly SLA review.",
            "Integrate UDISE+ teacher deployment and pupil-teacher ratio APIs into RVSK dashboards.",
            "Automate single-window district administrative alerts for teacher vacancy and infrastructure gaps.",
            "Use predictive staffing metrics to balance teacher rationalisation before academic session starts.",
        ],
    },
    3: {
        "entities": ["Assam", "Karnataka", "Uttar Pradesh", "Mizoram", "Ladakh", "NVS"],
        "pointers": [
            "Digitise SQAAF self-evaluation and peer-verification workflows inside VSK portals.",
            "Track school accreditation readiness score (%) across governance, safety, and learning domains.",
            "Provide offline-capable SQAAF evidence upload for remote hilly and border schools.",
            "Connect DIKSHA teacher PD completion metrics with school accreditation renewal cycles.",
        ],
    },
    4: {
        "entities": ["Himachal Pradesh", "Meghalaya", "Goa", "Jammu & Kashmir", "Sikkim", "NIOS"],
        "pointers": [
            "Connect DIKSHA usage telemetry with NIPUN/FLN competency gaps for targeted micro-remediation.",
            "Deploy adaptive bilingual practice playlists synced weekly via SMS/offline mobile cache.",
            "Monitor student mastery rate (%) per learning outcome across grades 3 to 8.",
            "Empower cluster mentors with AI-curated remedial lesson plans for multi-grade classrooms.",
        ],
    },
    5: {
        "entities": ["Maharashtra", "Kerala", "Uttarakhand", "Odisha", "Nagaland", "CBSE"],
        "pointers": [
            "Align PAT, formative, and PARAKH / NAS / SEAS assessments to a unified competency taxonomy.",
            "Reduce assessment turnaround latency under 48 hours using OMR/OCR mobile scanning and VSK sync.",
            "Track item-level learning gap heatmaps across blocks rather than aggregate pass percentages.",
            "Train SCERT and DIET teams on diagnostic item design and formative feedback loops.",
        ],
    },
    6: {
        "entities": ["NCERT", "Madhya Pradesh", "Telangana", "Chhattisgarh", "Manipur", "Puducherry"],
        "pointers": [
            "Prioritise AI/ML early-warning dropout prediction and automated vernacular mentor briefings.",
            "Enforce human-in-the-loop governance and DPDP privacy safeguards on all VSK predictive models.",
            "Use open-source speech-to-text and NLP clustering to synthesize field feedback in regional languages.",
            "Publish model explainability KPIs and bias audits before scaling AI nudges statewide.",
        ],
    },
}


async def run_flow() -> dict:
    async with aiohttp.ClientSession() as http:
        # 1. Create session
        async with http.post(
            f"{BASE_URL}/api/rt/sessions",
            headers={"X-Moderator-Key": MOD_KEY},
            json={"eventName": "National Consultation 3.0 — VSK 6A Roundtable"},
        ) as resp:
            assert resp.status == 200, await resp.text()
            sess = await resp.json()
            code = sess["code"]

        # 1b. Join 33 officials in Group 1 + officials in Groups 2-6
        g1_pids = []
        for idx in range(33):
            ent = G1_ENTITIES[idx % len(G1_ENTITIES)]
            role = "lead" if idx == 0 else "participant"
            async with http.post(
                f"{BASE_URL}/api/rt/sessions/{code}/join",
                json={"groupNumber": 1, "entityName": ent, "name": f"Delegate {idx+1}", "role": role},
            ) as resp:
                assert resp.status == 200, await resp.text()
                g1_pids.append((await resp.json(), ent))
        g1_qs = [q for q in g1_pids[0][0]["snapshot"]["questions"] if q["enabled"]]

        other_pids: dict[int, tuple[list, list]] = {}
        for gn, cfg in OTHER_GROUPS_DATA.items():
            pids = []
            for idx, ent in enumerate(cfg["entities"]):
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/join",
                    json={"groupNumber": gn, "entityName": ent, "name": f"G{gn} Official {idx+1}", "role": "lead" if idx == 0 else "participant"},
                ) as resp:
                    assert resp.status == 200
                    pids.append((await resp.json(), ent))
            g_qs = [q for q in pids[0][0]["snapshot"]["questions"] if q["enabled"]]
            other_pids[gn] = (pids, g_qs)

        # 2. Step through Rounds 1..4 so multiple questions are genuinely discussed & answered!
        # Group 1 gets 115 contributions across Rounds 1..4 (30 + 30 + 30 + 25 = 115)
        round_counts_g1 = [30, 30, 30, 25]
        g1_idx = 0
        for r_idx, count_r in enumerate(round_counts_g1):
            act = "start_discussion" if r_idx == 0 else "next_round"
            async with http.post(
                f"{BASE_URL}/api/rt/sessions/{code}/control",
                headers={"X-Moderator-Key": MOD_KEY},
                json={"act": act, "seconds": 600},
            ) as resp:
                assert resp.status == 200, await resp.text()

            q1 = g1_qs[r_idx]
            for _ in range(count_r):
                p_info, ent = g1_pids[g1_idx % 33]
                ptr = G1_POINTERS[g1_idx % len(G1_POINTERS)]
                txt = f"[{ent}] {ptr} (Round Q{r_idx + 1} #{g1_idx + 1})"
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/contribute",
                    headers={"X-Participant": p_info["participant"]["id"], "X-Sim-Client": "1"},
                    json={"questionId": q1["id"], "text": txt},
                ) as resp:
                    assert resp.status == 200, await resp.text()
                g1_idx += 1

            # Also submit 4 contributions per round in Groups 2-6 (for first 3 rounds = 12 per group)
            if r_idx < 3:
                for gn, cfg in OTHER_GROUPS_DATA.items():
                    pids, g_qs = other_pids[gn]
                    qg = g_qs[min(r_idx, len(g_qs) - 1)]
                    for k in range(4):
                        p_info, ent = pids[(r_idx * 4 + k) % len(pids)]
                        ptr = cfg["pointers"][(r_idx * 4 + k) % len(cfg["pointers"])]
                        async with http.post(
                            f"{BASE_URL}/api/rt/sessions/{code}/contribute",
                            headers={"X-Participant": p_info["participant"]["id"], "X-Sim-Client": "1"},
                            json={"questionId": qg["id"], "text": f"[{ent}] {ptr}"},
                        ) as resp:
                            assert resp.status == 200, await resp.text()

        # 5. Verify exact DB counts for Group 1 (33 officials & 115 contributions)
        test_url = os.environ.get("VSK_DATABASE_URL")
        if test_url:
            import psycopg

            con = psycopg.connect(test_url, autocommit=True)
            param = "%s"
        else:
            con = sqlite3.connect(str(DB_PATH))
            param = "?"
        try:
            g1_off_db = con.execute(
                f"SELECT COUNT(*) FROM rt_participants WHERE session_code={param} AND group_number=1", (code,)
            ).fetchone()[0]
            g1_con_db = con.execute(
                f"SELECT COUNT(*) FROM rt_contributions WHERE session_code={param} AND group_number=1", (code,)
            ).fetchone()[0]
        finally:
            con.close()
        assert g1_off_db == 33, f"Expected 33 officials in DB, got {g1_off_db}"
        assert g1_con_db == 115, f"Expected 115 contributions in DB, got {g1_con_db}"
        print(f"DB VERIFIED: Session {code} Group 1 -> {g1_off_db} officials, {g1_con_db} contributions")

        # 6. Run AI consolidation across all 6 groups
        async with http.post(
            f"{BASE_URL}/api/rt/sessions/{code}/ai/run",
            headers={"X-Moderator-Key": MOD_KEY},
            json={"groups": [1, 2, 3, 4, 5, 6]},
        ) as resp:
            assert resp.status == 200, await resp.text()

        for _ in range(45):
            await asyncio.sleep(1.0)
            async with http.get(f"{BASE_URL}/api/rt/sessions/{code}/state?view=desk", headers={"X-Moderator-Key": MOD_KEY}) as resp:
                st = (await resp.json())["snapshot"]
            statuses = {g["groupNumber"]: g["aiStatus"] for g in st["groups"]}
            if all(v in ("done", "failed") for v in statuses.values()):
                print("AI CONSOLIDATION STATUS:", statuses)
                assert all(v == "done" for v in statuses.values()), f"Some AI jobs failed: {statuses}"
                break
        else:
            raise TimeoutError("Timed out waiting for AI consolidation on all 6 groups")

        # 7. Export PPTX for all 6 groups & verify no Appendix / no empty question slides
        out_files = []
        for gn in range(1, 7):
            async with http.get(f"{BASE_URL}/api/rt/sessions/{code}/groups/{gn}/export/pptx") as resp:
                assert resp.status == 200, await resp.text()
                data = await resp.read()
                p = EVIDENCE / f"engine_g{gn:02d}_stage.pptx"
                p.write_bytes(data)
                prs = Presentation(str(p))
                all_text = "\n".join(
                    sh.text for sl in prs.slides for sh in sl.shapes if sh.has_text_frame
                )
                assert "ILLUSTRATIVE SAMPLE" not in all_text, f"Demo watermark leaked into Group {gn}"
                assert "Source contribution register" not in all_text, f"Appendix leaked into Group {gn}"
                assert "No consolidated findings supplied" not in all_text, f"Empty question slide leaked into Group {gn}"
                if gn == 1:
                    assert "33" in all_text and "115" in all_text, "Group 1 counts (33, 115) missing from PPTX"
                    assert "QUESTION 5" not in all_text and "QUESTION 6" not in all_text, "Unanswered questions Q5/Q6 should be skipped"
                print(f"GROUP {gn:02d} PPTX: {len(prs.slides)} slides -> {p.name}")
                out_files.append(p)

        # Verify auto-skipping when a question has NO tools and NO challenges
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        from ppt_engine.adapter import build_rt_engine_payload
        from ppt_engine.engine import build_presentation
        minimal_payload = build_rt_engine_payload(
            {"event_name": "National Consultation 3.0"},
            {"groupNumber": 1, "name": "Attendance", "theme": "Attendance", "leadEntity": "Gujarat", "autonomousBody": "KVS", "statesUts": ["Gujarat"], "challengeStatement": "Test challenge", "expectedOutputs": ["Output 1"]},
            [
                {"id": "q1", "prompt": "Answered question without tools or challenges?", "enabled": True},
                {"id": "q2", "prompt": "Unanswered question?", "enabled": True},
            ],
            {"q1": {"commonSuggestions": ["Conduct weekly school review meetings."], "conclusion": "Weekly reviews improve follow-up."}},
            {"expectedOutputCoverage": [{"output": "Output 1", "status": "addressed", "summary": "Discussed."}], "priorityRecommendations": ["Hold weekly review meetings."], "implementationFramework": []},
            [{"id": "c1", "question_id": "q1", "entity_name": "Gujarat", "participant_id": "p1", "text": "Conduct weekly school review meetings.", "status": "accepted", "is_pinned": 0}],
            official_count=1,
        )
        prs_min = build_presentation(minimal_payload, mode="stage")
        min_text = "\n".join(sh.text for sl in prs_min.slides for sh in sl.shapes if sh.has_text_frame)
        assert "Unanswered question?" not in min_text, "Unanswered q2 should be skipped"
        assert "Tools & Platforms" not in min_text, "Tools should be omitted when none mentioned"
        assert "Challenges & proposed solutions" not in min_text, "Challenges & solutions should be omitted when none mentioned"
        assert "Source contribution register" not in min_text, "Appendix should be omitted"
        print(f"AUTO-SKIP VERIFIED: minimal deck has {len(prs_min.slides)} slides (no empty Q, no tools, no challenges, no appendix)")

        # 8. Launch Group 1 presentation on live Auditorium Screen & capture Playwright screenshots
        async with http.post(
            f"{BASE_URL}/api/rt/sessions/{code}/control",
            headers={"X-Moderator-Key": MOD_KEY},
            json={"act": "launch_presentation", "groupNumber": 1},
        ) as resp:
            assert resp.status == 200, await resp.text()

        from playwright.async_api import async_playwright
        async with async_playwright() as pw:
            browser = await pw.chromium.launch()
            page = await browser.new_page(viewport={"width": 1440, "height": 900})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            await page.goto(f"{BASE_URL}/rt/screen/{code}", wait_until="networkidle")
            await page.wait_for_timeout(800)
            await page.screenshot(path=str(EVIDENCE / "auditorium_slide1_cover.png"))

            for target_idx, fname in [(1, "auditorium_slide2_participation.png"), (3, "auditorium_slide4_q1.png"), (5, "auditorium_slide6_workflow.png"), (11, "auditorium_slide12_roadmap.png")]:
                # Step next_slide until target_idx
                async with http.post(
                    f"{BASE_URL}/api/rt/sessions/{code}/control",
                    headers={"X-Moderator-Key": MOD_KEY},
                    json={"act": "pres_nav", "dir": "goto", "slideIdx": target_idx},
                ) as r2:
                    assert r2.status == 200, await r2.text()
                await page.reload(wait_until="networkidle")
                await page.wait_for_timeout(500)
                await page.screenshot(path=str(EVIDENCE / fname))
            assert not errors, f"Auditorium Screen JS errors: {errors}"
            await browser.close()
        print("AUDITORIUM SCREEN VERIFIED IN PLAYWRIGHT (0 errors)")

        return {"code": code, "files": [str(f) for f in out_files]}


def main() -> None:
    for suffix in ("", "-wal", "-shm"):
        p = Path(str(DB_PATH) + suffix)
        if p.exists():
            p.unlink()

    env = os.environ.copy()
    env["VSK_PULSE_BIND"] = "127.0.0.1"
    env["VSK_PULSE_PORT"] = PORT
    env["VSK_PULSE_DB"] = str(DB_PATH)
    env["VSK_MOD_KEY"] = MOD_KEY
    env["VSK_SIM_ENABLED"] = "0"

    proc = subprocess.Popen(
        [sys.executable, str(ROOT / "server.py")],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        time.sleep(2.5)
        res = asyncio.run(run_flow())
        print("PPT_ENGINE_ALL_6_GROUPS_PASSED:", json.dumps(res))
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
