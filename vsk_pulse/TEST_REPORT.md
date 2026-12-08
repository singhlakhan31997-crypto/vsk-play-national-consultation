# VSK Pulse — Actual Functional & Load Test Report

## 1. Functional Verification (`tests/test_functional.py`)
- **Command**: `python vsk_pulse/tests/test_functional.py`
- **Result**: **PASSED** (`exit code 0`, **0** browser console/page errors, **0** HTTP 404/500 errors).
- **Verified Flows**:
  - Main Landing Page branding (`VSK PLAY`, `National Consultation 2026`, `Guwahati, Assam`) and 3 module states (`VSK Arcade` pending, `VSK Pulse` active, `VSK Roundtable` upcoming).
  - Moderator Studio login, session creation, 7-question preset deck, preview modal, duplicate, delete, QR SVG generation, and live screen mode switching.
  - All **7 Question Types** end-to-end across Mobile (`390×844`) and Auditorium Screen (`1280×720`):
    1. `yes_no` (+ Pause → `"Question Paused"` → Resume auto-sync)
    2. `single_choice`
    3. `multiple_choice`
    4. `word_cloud` (Hindi Unicode `"पारदर्शिता"` rendered collision-free)
    5. `rating`
    6. `ranking`
    7. `open_text`
  - AI Collective Intelligence: Draft synthesis → Moderator review → Approve & Publish to Auditorium Screen (`Approved AI Collective Synthesis`).
  - Exports verified (`JSON`, `CSV`, `XLSX`, `PDF`).

## 2. Measured Load & Stress Benchmark (`tests/test_load.py`)
Executed real independent async HTTP + WebSocket connections (`sim_runner.py`) on Windows local Python 3.11 + SQLite WAL (`evidence/load_metrics.json`):

| Virtual Clients | Join Total (ms) | WS Connected | WS Connect (ms) | Submissions OK | Throughput (req/s) | Dup Guard | Reconnect | AI Synthesis (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | :---: | :---: | ---: |
| **10** | 8.2 ms | 10 / 10 | 4.5 ms | 10 / 10 | 1,265.8 /s | Pass | Pass | 2.3 ms |
| **50** | 30.4 ms | 50 / 50 | 20.7 ms | 50 / 50 | 1,440.9 /s | Pass | Pass | 3.5 ms |
| **100** | 62.3 ms | 100 / 100 | 59.5 ms | 100 / 100 | 1,522.1 /s | Pass | Pass | 6.5 ms |
| **230** | 102.1 ms | 230 / 230 | 136.9 ms | 230 / 230 | 635.9 /s | Pass | Pass | 21.5 ms |
| **300** | 116.0 ms | 300 / 300 | 240.7 ms | 300 / 300 | 736.7 /s | Pass | Pass | 628.8 ms |
| **500** | 175.4 ms | 500 / 500 | 403.9 ms | 500 / 500 | 273.2 /s | Pass | Pass | 17.9 ms |
| **1,000** | 305.1 ms | 1,000 / 1,000 | 957.2 ms | 1,000 / 1,000 | 76.8 /s | Pass | Pass | 5,886.4 ms |

## 3. Known Limitations & Notes
1. **Single-Process SQLite WAL**: Write throughput scales comfortably past 300–500 clients (`102–175 ms` burst join), while at `1,000` simultaneous burst writes on a single Windows file lock, throughput tapers to `76.8 req/s` and `local` AI clustering takes `~5.9s` — still `100%` delivery with zero failed requests.
2. **External OpenAI Provider**: When `VSK_AI_PROVIDER=openai` is enabled, batched API calls depend on external OpenAI latency/quota; automatic fallback to `local:deterministic` prevents auditorium stalls.
3. **Render Free Tier**: Free tier sleeps after 15 minutes and is unsuitable for a 200–300 delegate live auditorium; use Render Starter/Standard for the workshop.
4. **Pending Modules**: `VSK Arcade` integration (Phase 5) and `VSK Roundtable` (Phase 3) are intentionally unimplemented per Phase 1 boundaries.
