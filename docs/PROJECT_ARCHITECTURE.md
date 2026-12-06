# Project Architecture — VSK PLAY

## 1. Single-Process Authoritative Architecture

`server.py` runs an `aiohttp` HTTP + WebSocket server backed by SQLite in **WAL mode** (`vsk_play.db`), guaranteeing atomic mutations on a single event loop with zero external database dependencies.

### Four Views Served from One Session
1. **`/?room=CODE` (`view=play`) — Participant Mobile Game**:
   - QR scan / 6-character code joins room -> picks State/UT (36 official) + Role (5) + optional Callsign.
   - Persistent anonymous bearer token (`X-Player` in `localStorage` scoped per room) survives page refresh and network drops.
   - Connects to `/ws/{code}?view=play&player=ID` (with automatic exponential reconnect + `/api/{code}/state` snapshot catch-up).
2. **`/?view=led&room=CODE` — Auditorium LED Presentation**:
   - Subscribes via `/ws/{code}?view=led`.
   - Renders Arrival Plaza lobby + QR, Synchronised Countdown, Reality Rush stage + hidden-guess submission race, Perception vs Reality Reveal, Animated 6-Mascot Team Race Track, Podium, and Automatic Round 2 transition.
3. **`/?view=host` (`&room=CODE`) — Moderator Control Centre**:
   - Authenticated with `X-Host` header (compared via `hmac.compare_digest` against `VSK_HOST_KEY`).
   - Controls room creation, recovery, countdown launch, pause/resume, +15s extend, force reveal, auto-advance toggle, next/back round, test participant simulator, and JSON/CSV/XLSX/PDF report downloads.
4. **`/?view=analytics&room=CODE` — Live Analytics Dashboard**:
   - Subscribes via `/ws/{code}?view=analytics`.
   - Displays live KPIs, 36 State/UT coverage tile grid, 6-Team mixed-allocation balance matrix, per-question Reality Rush estimate distributions vs official RVSK ground truth, and real-time event stream.

---

## 2. Authoritative Session State Machine (`Milestone 1`)

- **`round = 0`, `phase = "lobby"`**: QR join open, mixed-State/UT team allocation active, live reaction stickers float to LED.
- **`round = 1`, `phase = "countdown"`**: Synchronised 3.5-second `3… 2… 1… GO!` countdown triggered by Moderator `start`. Server schedules automatic transition to `phase = "question"`.
- **`round = 1`, `phase = "question"`, `q = 0..4`**: Active VSK Arcade Rush mission timer (`25s / 35s / 45s / 60s` configurable; default `35s`). Each mission features a distinct tactile interactive mini-game testing smart VSK practitioner judgment:
  - `M1`: **Data Shield (`sort2`)** — drag-drop card deck into Locked Vault vs Open Share (including small-cell disclosure awareness)
  - `M2`: **Spot the Gap (`lasso`)** — draw a closed finger loop on HTML5 Canvas around the hidden low-attendance school cluster (validated via server-side ray-casting point-in-polygon)
  - `M3`: **Wire the 6A Hub (`wire`)** — drag live glowing SVG wires connecting all 6 VSK pillars to their school questions
  - `M4`: **Data Pipeline (`order`)** — drag 5 scrambled operational steps into sequence `1 → 5`
  - `M5`: **Role & Phish Gate (`sort3`)** — 3-zone drag-drop across Classroom Teacher, Nodal Officer / AI Review, and Phish Report/Block
  - Live partial progress streams via `POST /api/{code}/progress` to LED Squad Progress bars. Auto-transitions to `"reveal"` when timer expires OR all active players finish.
- **`round = 1`, `phase = "reveal"`, `q = 0..4`**: Server reveals official RVSK truth, room distribution, room mean, per-player deltas, and updated 6-Team Race rankings. If `auto_advance` is enabled, runs an 8-second showcase countdown then transitions to `q + 1` (or `phase = "podium"` after `q = 4`).
- **`round = 1`, `phase = "podium"`**: Final Reality Rush Mascot Podium & MVP highlights. Runs a 10-second auto-transition countdown (if `auto_advance` is enabled) -> automatically enters **Round 2: The Suryapur Mystery (`round = 2, phase = "briefing"`)**.
- **`round = 2`, `phase = "briefing"`**: Automated arrival at Round 2 showcasing `03_Suryapur_Mystery.webp` and team investigation circle briefing.

---

## 3. Mixed-State/UT Team Balancing & Authoritative Scoring

### Team Allocation (`join`)
Always balances across all **6 Mascot Teams** (`0..5`: Attu, Assi, Admi, Accu, Adap, Aivi) by minimizing the tuple:
`(team_member_count, same_state_in_team, same_role_in_team, index)`
so even small sessions activate multiple mixed-State mascot teams and large 300+ rooms achieve optimal cross-India mixing.

### VSK Arcade Rush Scoring (Computed Server-Side Only)
When participant completes mission `q` (via `POST /api/{code}/answer` with `{ qIdx, payload, mistakes }`):
- Server validates `payload` against the mission's authoritative rules (`sort2`, `sort3`, `wire`, `order`, or server-side ray-casting `lasso` point-in-polygon) to compute `ratio` (`0..1`) and `clean` (`0` mistakes & full match).
- `accuracy_pts = max(120, round(1000 * ratio - mistakes * 60))`
- `remaining_ratio = max(0.0, min(1.0, (phase_end - now) / q_duration))`
- `speed_pts = round(300 * remaining_ratio * ratio)`
- `clean_sweep_pts = 150` if `clean` else `0`
- `player_q_score = accuracy_pts + speed_pts + clean_sweep_pts`

**Team Score (Fair across slightly uneven team sizes)**:
- Per question: `mean(player scores in team)` + `50` Synergy Bonus if 100% of active team members submitted in time!
- Cumulative Team Score = sum of team scores across completed/revealed questions (displayed cleanly as integer points).
