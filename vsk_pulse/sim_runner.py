"""Async independent-client Load & Stress Simulator for VSK Pulse (10..1,000 participants).

Simulates realistic independent HTTP + WebSocket clients against a running server.
All sessions created here carry `isSimulation=True` so production data is never contaminated.
"""
from __future__ import annotations

import asyncio
import json
import random
import time
from typing import Any

import aiohttp

STATES = [
    "Assam", "Maharashtra", "Karnataka", "Gujarat", "Uttar Pradesh", "Kerala",
    "Tamil Nadu", "Odisha", "Bihar", "Rajasthan", "Delhi", "West Bengal",
]

SAMPLE_WORDS = [
    "Accountability", "Transparency", "Offline Sync", "पारदर्शिता", "गुणवत्ता",
    "Attendance", "Early Alert", "Simplicity", "Teacher Support", "Real-time",
    "Data Quality", "Interoperability",
]

SAMPLE_OPEN_TEXTS = [
    "Deploy offline-first mobile sync because rural blocks face frequent internet drops.",
    "Need unified APIs across UDISE+ and state attendance portals to stop duplicate entry.",
    "Provide weekly DIET mentor training so teachers act on learning alerts early.",
    "Ensure strict DPDP privacy and role-based access control on all school dashboards.",
    "Automate daily attendance registers to reduce manual reporting burden on headmasters.",
    "Add Hindi and regional language voice hints for block-level MIS operators.",
]


async def run_load_simulation(base_url: str, mod_key: str, count: int = 230) -> dict[str, Any]:
    headers = {"X-Moderator-Key": mod_key, "Content-Type": "application/json", "X-Sim-Client": "1"}
    connector = aiohttp.TCPConnector(limit=0, limit_per_host=0)
    timeout = aiohttp.ClientTimeout(total=120)

    async with aiohttp.ClientSession(connector=connector, timeout=timeout) as http:
        # 1. Create isolated simulation session with preset questions
        async with http.post(
            f"{base_url}/api/pulse/sessions",
            headers=headers,
            json={"title": f"Sim Load {count} Clients", "isSimulation": True, "loadPreset": True},
        ) as r:
            assert r.status == 200, await r.text()
            data = await r.json()
            code = data["code"]
            qs = data["session"]["questions"]

        # Activate word_cloud question (idx 3) and open_text (idx 6)
        wc_q = next(q for q in qs if q["qType"] == "word_cloud")
        ot_q = next(q for q in qs if q["qType"] == "open_text")

        # 2. Simultaneous join of N independent clients
        t_join0 = time.perf_counter()
        sem = asyncio.Semaphore(80)

        async def join_one(i: int) -> str:
            async with sem:
                st = STATES[i % len(STATES)]
                async with http.post(
                    f"{base_url}/api/pulse/sessions/{code}/join",
                    headers={"X-Sim-Client": "1"},
                    json={"stateUt": st, "displayName": f"SimOfficial-{i+1}", "role": "Official"},
                ) as resp:
                    assert resp.status == 200, await resp.text()
                    j = await resp.json()
                    return j["participantId"]

        pids = await asyncio.gather(*(join_one(i) for i in range(count)))
        join_ms = round((time.perf_counter() - t_join0) * 1000, 1)

        # 3. Connect concurrent WebSockets (cap simultaneous WS sockets at min(count, 400) on single test process or full count)
        ws_url_base = base_url.replace("http://", "ws://").replace("https://", "wss://")
        ws_conns: list[aiohttp.ClientWebSocketResponse] = []

        async def open_ws(pid: str) -> None:
            async with sem:
                ws = await http.ws_connect(f"{ws_url_base}/ws/{code}?view=participant&pid={pid}")
                await ws.receive_json()
                ws_conns.append(ws)

        t_ws0 = time.perf_counter()
        await asyncio.gather(*(open_ws(pid) for pid in pids))
        ws_connect_ms = round((time.perf_counter() - t_ws0) * 1000, 1)

        # 4. Activate Word Cloud (allowEdit=False) and submit N concurrent responses
        async with http.post(
            f"{base_url}/api/pulse/sessions/{code}/control",
            headers=headers,
            json={"act": "activate", "questionId": wc_q["id"]},
        ) as r:
            assert r.status == 200

        t_sub0 = time.perf_counter()

        async def submit_wc(i: int, pid: str) -> int:
            async with sem:
                word = SAMPLE_WORDS[i % len(SAMPLE_WORDS)]
                async with http.post(
                    f"{base_url}/api/pulse/sessions/{code}/respond",
                    headers={"X-Participant": pid, "X-Sim-Client": "1"},
                    json={"questionId": wc_q["id"], "payload": {"word": word}},
                ) as resp:
                    return resp.status

        statuses = await asyncio.gather(*(submit_wc(i, pid) for i, pid in enumerate(pids)))
        sub_ms = round((time.perf_counter() - t_sub0) * 1000, 1)
        ok_count = sum(1 for s in statuses if s == 200)

        # 5. Verify duplicate submission prevention on allowEdit=False question
        async with http.post(
            f"{base_url}/api/pulse/sessions/{code}/respond",
            headers={"X-Participant": pids[0], "X-Sim-Client": "1"},
            json={"questionId": wc_q["id"], "payload": {"word": "DuplicateAttempt"}},
        ) as dup_resp:
            dup_rejected = dup_resp.status == 400

        # 6. Test Reconnection recovery for client #0
        await ws_conns[0].close()
        async with http.post(
            f"{base_url}/api/pulse/sessions/{code}/join",
            headers={"X-Sim-Client": "1"},
            json={"participantId": pids[0]},
        ) as rec_resp:
            rec_json = await rec_resp.json()
            reconnected_ok = bool(rec_json.get("reconnected"))

        # 7. Switch to Open-Text & submit N responses -> Benchmark AI Collective Intelligence
        async with http.post(
            f"{base_url}/api/pulse/sessions/{code}/control",
            headers=headers,
            json={"act": "activate", "questionId": ot_q["id"]},
        ) as r:
            assert r.status == 200

        async def submit_ot(i: int, pid: str) -> int:
            async with sem:
                txt = SAMPLE_OPEN_TEXTS[i % len(SAMPLE_OPEN_TEXTS)] + f" (District #{(i % 25) + 1})"
                async with http.post(
                    f"{base_url}/api/pulse/sessions/{code}/respond",
                    headers={"X-Participant": pid, "X-Sim-Client": "1"},
                    json={"questionId": ot_q["id"], "payload": {"text": txt}},
                ) as resp:
                    return resp.status

        ot_statuses = await asyncio.gather(*(submit_ot(i, pid) for i, pid in enumerate(pids)))
        ot_ok = sum(1 for s in ot_statuses if s == 200)

        t_ai0 = time.perf_counter()
        async with http.post(
            f"{base_url}/api/pulse/sessions/{code}/questions/{ot_q['id']}/ai/generate",
            headers=headers,
            json={},
        ) as ai_resp:
            assert ai_resp.status == 200, await ai_resp.text()
            ai_data = await ai_resp.json()
        ai_ms = round((time.perf_counter() - t_ai0) * 1000, 1)
        ai_analysed = ai_data["snapshot"]["aiReport"]["report"]["totalResponsesAnalysed"]

        for ws in ws_conns:
            if not ws.closed:
                await ws.close()

        return {
            "sessionCode": code,
            "isSimulation": True,
            "participants": count,
            "wsConnected": len(ws_conns),
            "joinTotalMs": join_ms,
            "joinAvgMs": round(join_ms / max(1, count), 2),
            "wsConnectTotalMs": ws_connect_ms,
            "wordCloudSubmitted": ok_count,
            "submitTotalMs": sub_ms,
            "submissionsPerSec": round(ok_count / max(0.001, sub_ms / 1000), 1),
            "duplicateRejected": dup_rejected,
            "reconnectedOk": reconnected_ok,
            "openTextSubmitted": ot_ok,
            "aiAnalysisMs": ai_ms,
            "aiAnalysedCount": ai_analysed,
        }
