"""Comprehensive 1,000-participant Roundtable 2.0 load & concurrency test."""
from __future__ import annotations

import asyncio
import io
import json
import os
import statistics
import subprocess
import sys
import time
import uuid
from pathlib import Path

import aiohttp
from pptx import Presentation

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "vsk_rt2_1000_load.db"
PORT = 8097
BASE_URL = f"http://127.0.0.1:{PORT}"
WS_URL = f"ws://127.0.0.1:{PORT}"
MOD_KEY = "vsk2026"
MOD_HEADERS = {"X-Mod-Key": MOD_KEY, "Content-Type": "application/json"}

N_USERS = 1000


def _pct(vals: list[float], p: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, int(round((p / 100.0) * (len(s) - 1))))
    return round(s[idx] * 1000, 1)


def _summarize(name: str, lats: list[float], errors: int) -> None:
    p50 = _pct(lats, 50)
    p95 = _pct(lats, 95)
    mx = round(max(lats) * 1000, 1) if lats else 0.0
    print(f"  [{name}] count={len(lats)} errors={errors} p50={p50}ms p95={p95}ms max={mx}ms")


async def run_load_test() -> None:
    conn = aiohttp.TCPConnector(limit=250)
    timeout = aiohttp.ClientTimeout(total=120)
    async with aiohttp.ClientSession(connector=conn, timeout=timeout) as http:
        # 1. Seed & Session Create & QR SVG
        seed = await (await http.get(f"{BASE_URL}/api/rt2/seed")).json()
        entities = [e["name"] for e in seed["entities"]]
        assert len(entities) >= 36, f"Expected >=36 entities, got {len(entities)}"

        cr = await http.post(f"{BASE_URL}/api/rt2/sessions", headers=MOD_HEADERS, json={"title": "Load Test 1000"})
        assert cr.status == 200, await cr.text()
        code = (await cr.json())["code"]
        qr = await http.get(f"{BASE_URL}/api/rt2/sessions/{code}/qr.svg")
        assert qr.status == 200 and "<svg" in await qr.text()
        for g in range(1, 7):
            cfg_r = await http.post(
                f"{BASE_URL}/api/rt2/sessions/{code}/groups/{g}/config",
                headers=MOD_HEADERS,
                json={"questions": [
                    {"id": f"G{g}Q1", "order": 1, "prompt": f"Group {g} Question 1?", "subquestions": []},
                    {"id": f"G{g}Q2", "order": 2, "prompt": f"Group {g} Question 2?", "subquestions": []},
                ]},
            )
            assert cfg_r.status == 200
        print(f"Session {code} created with {len(entities)} entities & 2 questions/group")

        # 2. 1,000 Concurrent Joins
        join_lats: list[float] = []
        join_errs = 0
        sem = asyncio.Semaphore(120)
        tokens: list[dict] = []

        async def do_join(i: int):
            nonlocal join_errs
            ent = entities[i % len(entities)]
            async with sem:
                t0 = time.perf_counter()
                try:
                    r = await http.post(
                        f"{BASE_URL}/api/rt2/sessions/{code}/join",
                        json={"entityName": ent, "organisation": f"Dept-{i % 10}", "displayName": f"Official-{i}"},
                    )
                    if r.status == 200:
                        data = await r.json()
                        tokens.append({"i": i, "token": data["token"], "group": data["groupNumber"], "entity": ent})
                    else:
                        join_errs += 1
                except Exception:
                    join_errs += 1
                finally:
                    join_lats.append(time.perf_counter() - t0)

        await asyncio.gather(*(do_join(i) for i in range(N_USERS)))
        _summarize("1000 Joins", join_lats, join_errs)
        assert join_errs == 0 and len(tokens) == N_USERS

        # 3. 1,000 Participant WebSockets + 6 Coordinator WSs + Display WS + Moderator WS
        ws_list = []
        ws_errs = 0
        ws_msgs = 0

        async def open_ws(role: str, grp: int = 0):
            nonlocal ws_errs
            try:
                ws = await http.ws_connect(f"{WS_URL}/ws/rt2/{code}?role={role}&group={grp}", heartbeat=30)
                ws_list.append(ws)
            except Exception:
                ws_errs += 1

        # Open in batches of 150 to avoid Windows ephemeral port burst exhaustion
        for start in range(0, N_USERS, 150):
            await asyncio.gather(*(open_ws("participant", 0) for _ in range(start, min(N_USERS, start + 150))))
        await asyncio.gather(*(open_ws("coordinator", g) for g in range(1, 7)), open_ws("display", 0), open_ws("moderator", 0))
        print(f"  [WebSockets] open={len(ws_list)} (target {N_USERS + 8}) errors={ws_errs}")
        assert ws_errs == 0 and len(ws_list) == N_USERS + 8

        # 4. 1,000 Concurrent Participant State Fetches + Question Answers (2 questions + 1 update) + Submit All
        state_lats: list[float] = []
        state_errs = 0
        ans_lats: list[float] = []
        ans_errs = 0
        upd_lats: list[float] = []
        upd_errs = 0
        sub_lats: list[float] = []
        sub_errs = 0

        async def participant_flow(p: dict):
            nonlocal state_errs, ans_errs, upd_errs, sub_errs
            hdr = {"X-Part-Token": p["token"], "Content-Type": "application/json"}
            async with sem:
                t0 = time.perf_counter()
                try:
                    r = await http.get(f"{BASE_URL}/api/rt2/sessions/{code}/state?role=participant", headers=hdr)
                    if r.status != 200:
                        state_errs += 1
                        return
                    pdata = await r.json()
                    qs = pdata["group"]["questions"]
                except Exception:
                    state_errs += 1
                    return
                finally:
                    state_lats.append(time.perf_counter() - t0)

                # Answer Q1 and Q2
                for q in qs[:2]:
                    t1 = time.perf_counter()
                    try:
                        r = await http.post(
                            f"{BASE_URL}/api/rt2/sessions/{code}/suggestions",
                            headers=hdr,
                            json={"questionId": q["id"], "questionOrder": q["order"], "text": f"P{p['i']} answer for Q{q['order']}"},
                        )
                        if r.status != 200:
                            ans_errs += 1
                    except Exception:
                        ans_errs += 1
                    finally:
                        ans_lats.append(time.perf_counter() - t1)

                # Update Q1 answer (verify 1-answer-per-question uniqueness)
                if qs:
                    t2 = time.perf_counter()
                    try:
                        r = await http.post(
                            f"{BASE_URL}/api/rt2/sessions/{code}/suggestions",
                            headers=hdr,
                            json={"questionId": qs[0]["id"], "questionOrder": qs[0]["order"], "text": f"P{p['i']} updated Q1"},
                        )
                        d = await r.json()
                        if r.status != 200 or not d.get("updated"):
                            upd_errs += 1
                    except Exception:
                        upd_errs += 1
                    finally:
                        upd_lats.append(time.perf_counter() - t2)

                # Submit all
                t3 = time.perf_counter()
                try:
                    r = await http.post(f"{BASE_URL}/api/rt2/sessions/{code}/submit-all", headers=hdr, json={})
                    if r.status != 200:
                        sub_errs += 1
                except Exception:
                    sub_errs += 1
                finally:
                    sub_lats.append(time.perf_counter() - t3)

        await asyncio.gather(*(participant_flow(p) for p in tokens))
        _summarize("1000 State Reads", state_lats, state_errs)
        _summarize("2000 Answer Saves", ans_lats, ans_errs)
        _summarize("1000 Answer Updates", upd_lats, upd_errs)
        _summarize("1000 Submit-All", sub_lats, sub_errs)
        assert state_errs == 0 and ans_errs == 0 and upd_errs == 0 and sub_errs == 0

        # 5. 6 Coordinators Fetch State + Moderate Suggestions
        coord_lats: list[float] = []
        coord_errs = 0
        patch_lats: list[float] = []
        patch_errs = 0

        async def coord_flow(g: int):
            nonlocal coord_errs, patch_errs
            t0 = time.perf_counter()
            try:
                r = await http.get(f"{BASE_URL}/api/rt2/sessions/{code}/state?role=coordinator&group={g}", headers=MOD_HEADERS)
                if r.status != 200:
                    coord_errs += 1
                    return
                cdata = await r.json()
                assert len(cdata["stats"]["orgBreakdown"]) >= 5
                suggs = cdata["suggestions"][:5]
            except Exception:
                coord_errs += 1
                return
            finally:
                coord_lats.append(time.perf_counter() - t0)

            for s in suggs:
                t1 = time.perf_counter()
                try:
                    r = await http.patch(
                        f"{BASE_URL}/api/rt2/sessions/{code}/suggestions/{s['id']}",
                        headers=MOD_HEADERS,
                        json={"actor": "coordinator", "status": "reviewed", "isPinned": True},
                    )
                    if r.status != 200:
                        patch_errs += 1
                except Exception:
                    patch_errs += 1
                finally:
                    patch_lats.append(time.perf_counter() - t1)

        await asyncio.gather(*(coord_flow(g) for g in range(1, 7)))
        _summarize("6 Coordinator Reads", coord_lats, coord_errs)
        _summarize("30 Coordinator Moderations", patch_lats, patch_errs)
        assert coord_errs == 0 and patch_errs == 0

        # 6. Moderator Spotlight + PPTX Upload + Publish + Lead Slide Nav + Auditorium Display + Full PPT View
        prs = Presentation()
        for k in range(1, 4):
            prs.slides.add_slide(prs.slide_layouts[1]).shapes.title.text = f"Load Test Slide {k}"
        buf = io.BytesIO()
        prs.save(buf)

        form = aiohttp.FormData()
        form.add_field("file", buf.getvalue(), filename="load_deck.pptx", content_type="application/vnd.openxmlformats-officedocument.presentationml.presentation")
        up = await http.post(f"{BASE_URL}/api/rt2/sessions/{code}/presentations/1", headers={"X-Mod-Key": MOD_KEY}, data=form)
        assert up.status == 200 and (await up.json())["slideCount"] == 3

        pub = await http.post(f"{BASE_URL}/api/rt2/sessions/{code}/presentations/1/publish", headers=MOD_HEADERS, json={"status": "published", "activateOnStage": True})
        assert pub.status == 200
        ctrl = await http.post(f"{BASE_URL}/api/rt2/sessions/{code}/control", headers=MOD_HEADERS, json={"fullPresView": True, "spotlightGroup": 1})
        assert ctrl.status == 200

        # Lead state navigates slides 0 -> 1 -> 2
        lead_p = next(p for p in tokens if p["entity"] == "Gujarat")
        for s_idx in (1, 2):
            sr = await http.post(
                f"{BASE_URL}/api/rt2/sessions/{code}/slide",
                headers={"X-Part-Token": lead_p["token"], "Content-Type": "application/json"},
                json={"group": 1, "slideIdx": s_idx},
            )
            assert sr.status == 200

        # Display & Moderator state under 1,000 users
        t0 = time.perf_counter()
        disp = await http.get(f"{BASE_URL}/api/rt2/sessions/{code}/state?role=display")
        disp_ms = round((time.perf_counter() - t0) * 1000, 1)
        assert disp.status == 200
        djson = await disp.json()
        assert djson["stats"]["totalParticipants"] == N_USERS
        assert djson["stats"]["totalSuggestions"] == N_USERS * 2
        assert djson["session"]["fullPresView"] is True and djson["session"]["activeSlideIdx"] == 2
        print(f"  [Auditorium Display under 1000 users] status=200 time={disp_ms}ms participants={djson['stats']['totalParticipants']} answers={djson['stats']['totalSuggestions']}")

        t0 = time.perf_counter()
        mod_r = await http.get(f"{BASE_URL}/api/rt2/sessions/{code}/state?role=moderator", headers=MOD_HEADERS)
        mod_ms = round((time.perf_counter() - t0) * 1000, 1)
        assert mod_r.status == 200
        print(f"  [Moderator Console under 1000 users] status=200 time={mod_ms}ms")

        # 7. Exports (.xlsx, .docx, .txt) under 1,000 users / 2,000 answers
        for fmt in ("xlsx", "docx", "txt"):
            t0 = time.perf_counter()
            er = await http.get(f"{BASE_URL}/api/rt2/sessions/{code}/export/{fmt}", headers=MOD_HEADERS)
            ebytes = await er.read()
            ems = round((time.perf_counter() - t0) * 1000, 1)
            assert er.status == 200 and len(ebytes) > 1000
            print(f"  [Export .{fmt}] status=200 size={len(ebytes)}B time={ems}ms")

        # Close all WebSockets cleanly
        await asyncio.gather(*(ws.close() for ws in ws_list), return_exceptions=True)
        await http.delete(f"{BASE_URL}/api/rt2/sessions/{code}", headers=MOD_HEADERS)
        print("ALL 1000-USER ROUNDTABLE LOAD CHECKS PASSED!")


def main() -> None:
    for ext in ("", "-wal", "-shm"):
        p = Path(f"{DB_PATH}{ext}")
        if p.exists():
            p.unlink()

    env = os.environ.copy()
    env["VSK_PULSE_PORT"] = str(PORT)
    env["VSK_MOD_KEY"] = MOD_KEY
    env["VSK_PULSE_DB"] = str(DB_PATH)
    env["VSK_DATABASE_URL"] = ""

    proc = subprocess.Popen([sys.executable, "server.py"], cwd=str(BASE_DIR), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        import urllib.request
        for _ in range(30):
            if proc.poll() is not None:
                raise RuntimeError(f"Server exited: {proc.stdout.read().decode('utf-8', 'ignore')}")
            try:
                urllib.request.urlopen(f"{BASE_URL}/rt2/moderator", timeout=2)
                break
            except Exception:
                time.sleep(0.5)
        t_start = time.perf_counter()
        asyncio.run(run_load_test())
        print(f"Total 1000-user suite duration: {round(time.perf_counter() - t_start, 2)}s")
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        for ext in ("", "-wal", "-shm"):
            p = Path(f"{DB_PATH}{ext}")
            if p.exists():
                p.unlink()


if __name__ == "__main__":
    main()
