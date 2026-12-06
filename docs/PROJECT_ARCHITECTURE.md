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
- **`round = 1`, `phase = "question"`, `q = 0..4`**: Active Reality Rush timer (15s / 20s / 30s configurable; default 20s). Tracks `started_at` & `deadline` in UTC epoch seconds. Auto-transitions to `"reveal"` when timer expires OR all connected active human players submit.
- **`round = 1`, `phase = "reveal"`, `q = 0..4`**: Server reveals official RVSK truth, room distribution, room mean, per-player deltas, and updated 6-Team Race rankings. If `auto_advance` is enabled, runs an 8-second showcase countdown then transitions to `q + 1` (or `phase = "podium"` after `q = 4`).
- **`round = 1`, `phase = "podium"`**: Final Reality Rush Mascot Podium & MVP highlights. Runs a 10-second auto-transition countdown (if `auto_advance` is enabled) -> automatically enters **Round 2: The Suryapur Mystery (`round = 2, phase = "briefing"`)**.
- **`round = 2`, `phase = "briefing"`**: Automated arrival at Round 2 showcasing `03_Suryapur_Mystery.webp` and team investigation circle briefing.

---

## 3. Mixed-State/UT Team Balancing & Authoritative Scoring

### Team Allocation (`join`)
Always balances across all **6 Mascot Teams** (`0..5`: Attu, Assi, Admi, Accu, Adap, Aivi) by minimizing the tuple:
`(team_member_count, same_state_in_team, same_role_in_team, index)`
so even small sessions activate multiple mixed-State mascot teams and large 300+ rooms achieve optimal cross-India mixing.

### Reality Rush Scoring (Computed Server-Side Only)
When participant submits `{ q, estimate }` before `deadline`:
- `delta = abs(estimate - actual)`
- `accuracy_pts = max(50, round(1000 * max(0.0, 1.0 - delta / 18.0)))` (exact match = `1000`)
- `remaining_ratio = max(0.0, min(1.0, (deadline - now) / question_duration))`
- `speed_pts = round(300 * remaining_ratio)` if `delta <= 6` else `0` (prevents blind instant spam from beating accuracy!)
- `streak_pts = 100` if `delta <= 3` and previous question also had `delta <= 3` else `0`
- `player_q_score = accuracy_pts + speed_pts + streak_pts`

**Team Score (Fair across slightly uneven team sizes)**:
- Per question: `mean(player scores in team)` + `50` Synergy Bonus if 100% of active team members submitted in time!
- Cumulative Team Score = sum of team scores across completed/revealed questions (displayed cleanly as integer points).
