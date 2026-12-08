"""VSK Roundtable Load & Scalability Benchmark: 100, 230, 300, 500, 1,000 Concurrent Clients."""
from __future__ import annotations

import asyncio
import json
import os
import statistics
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import aiohttp

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
DB_LOAD = ROOT / "vsk_rt_load_test.db"
PORT = "8096"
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


def pct95(vals: list[float]) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    return round(s[min(len(s) - 1, int(0.95 * len(s)))], 1)


async def run_tier(http: aiohttp.ClientSession, n: int) -> dict:
    async with http.post(
        f"{BASE_URL}/api/rt/sessions",
        headers={"X-Moderator-Key": MOD_KEY},
        json={"title": f"RT Load Tier {n}", "isSimulation": True},
    ) as r:
        sess = await r.json()
    code = sess["code"]
    groups = sess["snapshot"]["groups"]

    sem = asyncio.Semaphore(120)
    join_lat = []
    joins = []

    async def join_one(i: int):
        ent = ENTITIES[i % len(ENTITIES)]
        async with sem:
            t0 = time.perf_counter()
            async with http.post(f"{BASE_URL}/api/rt/sessions/{code}/join", headers={"X-Sim-Client": "1"}, json={"entityName": ent, "name": f"Official {i}"}) as r:
                if r.status != 200:
                    raise RuntimeError(f"Join {ent} failed {r.status}: {await r.text()}")
                d = await r.json()
                join_lat.append((time.perf_counter() - t0) * 1000)
                joins.append(d["participant"])

    t_join0 = time.perf_counter()
    await asyncio.gather(*(join_one(i) for i in range(n)))
    join_wall = round((time.perf_counter() - t_join0) * 1000, 1)

    async with http.post(f"{BASE_URL}/api/rt/sessions/{code}/control", headers={"X-Moderator-Key": MOD_KEY}, json={"act": "start_discussion"}) as r:
        assert r.status == 200

    # Refresh snapshot to get each group's active questionId
    async with http.get(f"{BASE_URL}/api/rt/sessions/{code}/state?view=desk", headers={"X-Moderator-Key": MOD_KEY}) as r:
        snap = (await r.json())["snapshot"]
    q_by_grp = {g["groupNumber"]: g["activeQuestion"]["id"] for g in snap["groups"] if g.get("activeQuestion")}

    sub_lat = []
    ok_cnt = 0
    err_cnt = 0

    async def sub_one(p: dict, idx: int):
        nonlocal ok_cnt, err_cnt
        qid = q_by_grp[p["groupNumber"]]
        async with sem:
            t0 = time.perf_counter()
            async with http.post(
                f"{BASE_URL}/api/rt/sessions/{code}/contribute",
                headers={"X-Participant": p["id"], "X-Sim-Client": "1"},
                json={"questionId": qid, "text": f"Pointer from {p['entityName']} #{idx}: strengthen block VSK sync.", "clientSubId": f"load_{idx}"},
            ) as r:
                sub_lat.append((time.perf_counter() - t0) * 1000)
                if r.status == 200:
                    ok_cnt += 1
                else:
                    err_cnt += 1

    t_sub0 = time.perf_counter()
    await asyncio.gather(*(sub_one(p, i) for i, p in enumerate(joins)))
    sub_wall = round((time.perf_counter() - t_sub0) * 1000, 1)

    # Idempotency check on duplicate retry (first 20 participants)
    dup_ok = 0
    for i, p in enumerate(joins[:20]):
        qid = q_by_grp[p["groupNumber"]]
        async with http.post(
            f"{BASE_URL}/api/rt/sessions/{code}/contribute",
            headers={"X-Participant": p["id"]},
            json={"questionId": qid, "text": f"Pointer from {p['entityName']} #{i}: strengthen block VSK sync.", "clientSubId": f"load_{i}"},
        ) as r:
            if r.status == 200:
                dup_ok += 1

    async with http.get(f"{BASE_URL}/api/rt/sessions/{code}/state?view=desk", headers={"X-Moderator-Key": MOD_KEY}) as r:
        final_snap = (await r.json())["snapshot"]
    stored = final_snap["stats"]["totalContributions"]
    assert stored == ok_cnt, f"Lost or duplicate contributions! stored={stored}, ok={ok_cnt}"

    # 6-group simultaneous AI consolidation timing on 300-tier
    ai_wall_ms = 0.0
    if n == 300:
        t_ai0 = time.perf_counter()
        async with http.post(f"{BASE_URL}/api/rt/sessions/{code}/ai/run", headers={"X-Moderator-Key": MOD_KEY}, json={"groups": [1, 2, 3, 4, 5, 6]}) as r:
            assert r.status == 200
        for _ in range(60):
            await asyncio.sleep(0.25)
            async with http.get(f"{BASE_URL}/api/rt/sessions/{code}/state?view=desk", headers={"X-Moderator-Key": MOD_KEY}) as r:
                st = (await r.json())["snapshot"]
            if all(g["aiStatus"] == "done" for g in st["groups"]):
                break
        ai_wall_ms = round((time.perf_counter() - t_ai0) * 1000, 1)

    return {
        "n": n,
        "joined": len(joins),
        "joinWallMs": join_wall,
        "joinP95Ms": pct95(join_lat),
        "submittedOk": ok_cnt,
        "errors": err_cnt,
        "storedExact": stored,
        "subWallMs": sub_wall,
        "subP50Ms": round(statistics.median(sub_lat), 1) if sub_lat else 0,
        "subP95Ms": pct95(sub_lat),
        "rps": round(ok_cnt / max(0.001, sub_wall / 1000), 1),
        "ai6GroupMs": ai_wall_ms,
    }


async def run_all() -> None:
    connector = aiohttp.TCPConnector(limit=0)
    results = []
    async with aiohttp.ClientSession(connector=connector) as http:
        for tier in (100, 230, 300, 500, 1000):
            res = await run_tier(http, tier)
            print("TIER RESULT:", res, flush=True)
            results.append(res)
    (EVIDENCE / "rt_load_metrics.json").write_text(json.dumps(results, indent=2), encoding="utf-8")


def main() -> None:
    for p in (DB_LOAD, Path(str(DB_LOAD) + "-wal"), Path(str(DB_LOAD) + "-shm")):
        if p.exists():
            p.unlink()
    env = os.environ.copy()
    env.update({
        "VSK_PULSE_BIND": "127.0.0.1",
        "VSK_PULSE_PORT": PORT,
        "VSK_PULSE_DB": str(DB_LOAD),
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
        asyncio.run(run_all())
        print("VSK_ROUNDTABLE_LOAD_TEST_PASSED")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        for p in (DB_LOAD, Path(str(DB_LOAD) + "-wal"), Path(str(DB_LOAD) + "-shm")):
            if p.exists():
                p.unlink()


if __name__ == "__main__":
    main()
