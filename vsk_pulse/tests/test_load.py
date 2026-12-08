"""Real measured Load & Stress Test Suite across 10, 50, 100, 230, 300, 500, and 1,000 participants."""
from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from sim_runner import run_load_simulation

PORT = 8098
BASE_URL = f"http://127.0.0.1:{PORT}"
MOD_KEY = "vsk-pulse-load-test"
TEST_DB = ROOT / "test_load.db"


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
    raise RuntimeError("Load test server failed to start")


async def run_suite() -> list[dict]:
    results = []
    for n in (10, 50, 100, 230, 300, 500, 1000):
        print(f"Running real async WebSocket + HTTP simulation for {n} clients...", flush=True)
        m = await run_load_simulation(BASE_URL, MOD_KEY, count=n)
        print(
            f"  [{n} clients] join={m['joinTotalMs']}ms | ws={m['wsConnected']}/{n} ({m['wsConnectTotalMs']}ms) "
            f"| submit={m['wordCloudSubmitted']}/{n} ({m['submissionsPerSec']}/s) "
            f"| dupGuard={m['duplicateRejected']} | reconnect={m['reconnectedOk']} "
            f"| AI={m['aiAnalysedCount']} in {m['aiAnalysisMs']}ms",
            flush=True,
        )
        assert m["wsConnected"] == n
        assert m["wordCloudSubmitted"] == n
        assert m["duplicateRejected"] is True
        assert m["reconnectedOk"] is True
        assert m["aiAnalysedCount"] == n
        results.append(m)
    return results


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
    try:
        wait_server()
        metrics = asyncio.run(run_suite())
        out_path = ROOT / "evidence" / "load_metrics.json"
        out_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
        print("Saved measured load benchmark to", out_path)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        cleanup_db()


if __name__ == "__main__":
    main()
