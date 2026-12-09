# VSK PLAY — National Consultation 2026 (Phase 1: Landing + VSK Pulse)

Standalone, real-time interactive audience engagement and AI collective-intelligence platform designed for **200–300 simultaneous education officials** at **National Consultation 2026, Guwahati, Assam**.

---

## 1. Local Development & Database Setup

```bash
cd vsk_pulse
cp .env.example .env
pip install -r requirements.txt
python server.py
```

- Database initializes automatically on first run via `schema.sql` using SQLite WAL (`vsk_pulse.db`, `PRAGMA journal_mode=WAL`).
- Default local URLs:
  - **Main Platform Landing Page**: `http://127.0.0.1:8090/`
  - **Moderator Studio**: `http://127.0.0.1:8090/pulse/studio` (default dev key: `vsk2026`)
  - **Participant Join**: `http://127.0.0.1:8090/pulse/join`
  - **Auditorium LED Screen**: `http://127.0.0.1:8090/pulse/screen/{CODE}`
  - **Dev Simulation & Stress Lab**: `http://127.0.0.1:8090/pulse/sim`

---

## 2. Environment Variables (`.env.example`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VSK_PULSE_BIND` | `127.0.0.1` | Bind address (`0.0.0.0` on Render) |
| `VSK_PULSE_PORT` | `8090` | HTTP + WebSocket port (`10000` on Render) |
| `VSK_PULSE_DB` | `vsk_pulse.db` | Local SQLite WAL file path when Postgres is unset |
| `VSK_DATABASE_URL` | *(empty)* | Pooled PostgreSQL connection string. Required on Render. |
| `VSK_DATABASE_URL_UNPOOLED` | *(empty)* | Direct PostgreSQL connection string for schema setup. |
| `VSK_MOD_KEY` | `vsk2026` | Moderator authentication secret |
| `VSK_AI_PROVIDER` | `local` | `local` (zero-cost deterministic) or `openai` (batched) |
| `OPENAI_API_KEY` | *(empty)* | Server-side OpenAI key (only read when `VSK_AI_PROVIDER=openai`) |
| `VSK_SIM_ENABLED` | `1` | Set to `0` in live workshop production |
| `VSK_RETENTION_DAYS` | `30` | Configurable session retention threshold |

---

## 3. Render Deployment Guide (Standalone)

Use `vsk_pulse/render.yaml`:
- **Important**: Do **not** rely on Render Free Tier for a 200–300 official auditorium session (free instances spin down after 15 minutes of inactivity and have tight memory/CPU limits). Use at minimum **Render Starter (512 MB RAM, 0.5 CPU)** or **Standard (2 GB RAM, 1 CPU)** with `VSK_SIM_ENABLED=0`.
- Set `VSK_MOD_KEY` to a strong workshop secret in Render Environment Variables.
- On a fresh Postgres database, set `VSK_DATABASE_URL_UNPOOLED` in the process environment and run `python database.py` from this directory. Apply and test schema changes on an isolated branch first. Existing tables require explicit migrations for column changes.
- Set `VSK_DATABASE_URL` in Render Environment Variables before deploying. Keep both connection strings out of Git.
- Use `GET /healthz` for service health and `GET /healthz?db=1` for an explicit database check.
- On the project owner's Windows laptop, the local deployment handoff lives at `%LOCALAPPDATA%\VSK PLAY\Deployment\DEPLOYMENT_HANDOFF.md`.

---

## 4. Running Tests

```bash
python tests/test_functional.py   # Playwright multi-browser functional + screenshot check
python tests/test_load.py         # Real async WebSocket + HTTP benchmark (10..1,000 clients)
```
