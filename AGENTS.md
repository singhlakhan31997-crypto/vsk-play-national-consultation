# AGENTS.md — VSK PLAY: National Intelligence Challenge

> **Read this first.** This file preserves recovered project intelligence from migrating **VSK PLAY** (Rashtriya Vidya Samiksha Kendra — National Conclave Interactive Challenge) from earlier prototypes into Antigravity so future sessions never spend tokens re-inspecting archives.

---

## 1. Project Identity & Origin Checkpoints

Three original upstream checkpoints exist in the workspace and **must remain untouched**:

1. **`vsk-arcade.html` (Claude Arcade Prototype)** — *Primary UI/UX & Gameplay Reference*
   - Tactile, joyful, arcade-style experience with `Bricolage Grotesque` + `DM Sans`, chunky 3D-pressable buttons (`box-shadow` depth + press translation), bright palette, spring physics, confetti bursts (`boom()`), animated team race bars, SVG KPI rings, and punchy micro-feedback.
   - **Limitation in original**: Solo/in-memory only, simulated rivals, and independently clickable game tiles on the landing page (which we intentionally replaced with a facilitator-led live multiplayer journey).

2. **`VSK-Play-Vidya-Valley.zip` → extracted to `reference/VSK-Play/` (Work Prototype)** — *Primary Backend, Content & Multiplayer Reference*
   - Single-process Python `aiohttp` + SQLite WAL (`server.py`, `schema.sql`), 6-character room codes, SVG QR generation, 36 Indian States/UTs, 5 roles, mixed-State/UT balanced group allocation, authoritative timers (pause/resume/extend), moderation queue, and PDF/XLSX/CSV/JSON exports.
   - Rich domain bank in `reference/VSK-Play/public/content.json`: 7 rounds (`Hello, India!`, `Perception vs Reality`, `The Suryapur Mystery`, `Connect & Protect`, `Idea Garden`, `Vision 90`, `The Grand Finale`), 5 VSK 6A questions, 9 district investigation cases, data packets, wire sockets, and AI-vs-human prompts.
   - **Limitation in original**: Adopted an austere cream-paper/Georgia-serif "Field Atlas" UI with simple inline SVG icons instead of the approved Direction D1 mascot & environment artwork, used 2-second polling instead of WebSockets, and lacked live team racing, synchronised countdowns, and a dedicated analytics view.

3. **`VSK_PLAY_WebAssets_Part1_Characters_UI.zip` & `Part2_World_Objects_Cinematics.zip` → extracted to `reference/VSK_PLAY_WebAssets/`** (+ `Code_Generated_Image*.png` in root & manifests in `assets_master/`) — *Locked Direction D1 Artwork*
   - **Direction D1: School Companions (Locked)**:
     - **6 Mascots**:
       - **Attu** (`attu`, Marigold `#FFBE45`) — Attendance (School Backpack)
       - **Assi** (`assi`, Mint `#91D5AC`) — Assessment (Pencil-Slate)
       - **Admi** (`admi`, Lavender `#B5A3E8`) — Administration (Tabbed Register)
       - **Accu** (`accu`, Terracotta `#F47C68`) — Accreditation (Quality Seal)
       - **Adap** (`adap`, Sky Blue `#75C7E8`) — Adaptive Learning (Winged Spiral Book)
       - **Aivi** (`aivi`, Pistachio `#D5E77C`) — AI & Insights (Glowing Sparkle Lantern)
     - Includes `1024×1024` genuine transparent RGBA idle sprites (`*_idle.webp`), `4×2` 8-frame animation sheets (`08_Sprite_Sheets/*.webp`), `4×2` expression grids (`*_expressions_8.webp`), `24` reaction stickers, `40` colour + `40` monochrome UI icons, `Vidya_Valley_Master_World.webp`, `7` round environments (`04_Environments/*.webp`), `8` modular object kits (`05_Game_Objects/*.webp`), and `6` opening cinematics (`09_Cinematics/*.webp`).

---

## 2. Hard Creative & Technical Rules

1. **Preserve Original Files**: Never overwrite or delete `vsk-arcade.html`, `Code_Generated_Image*.png`, `VSK-Play-Vidya-Valley.zip`, or `VSK_PLAY_WebAssets_*.zip`.
2. **Use Official D1 Assets Only**: Never generate placeholder mascots, generic emoji stand-ins, or bespoke SVG replacements when Direction D1 WebP assets exist. Optimize and slice via `scripts/process_assets.py` into `public/assets/`.
3. **No Generic Dashboards or Independent Game Cards**: All gameplay flows through a single moderator-paced, server-authoritative multiplayer session across 4 synchronised views.
4. **Offline-Capable, Zero Paid Runtime APIs**: Fonts (`public/fonts/`), QR generation (`qrcode`/`reportlab`), synthesized Web Audio feedback, and WebP assets run 100% locally with zero runtime external API dependencies.
5. **Authoritative Server State**: Timers, team assignment, scoring (accuracy + speed + streak), and round progression live in `server.py` + SQLite WAL (`vsk_play.db`), synced via **WebSockets (`/ws/{code}`)** with automatic HTTP `/api/{code}/state` snapshot recovery.
6. **Verify With Real Browser Renders**: Any UI or multiplayer milestone must be tested across live multi-browser contexts (Mobile, LED, Host, Analytics) using Playwright + Chromium/Chrome, inspecting actual screenshots before declaring done.

---

## 3. Repository Layout

```text
├── AGENTS.md                        # Persistent agent onboarding guide (this file)
├── NEXT_TASK.md                     # Exact next milestone instructions
├── docs/
│   ├── CREATIVE_DIRECTION.md        # Visual system, typography, D1 + Arcade rules & UX research
│   └── PROJECT_ARCHITECTURE.md      # Backend, WebSocket protocol, scoring & DB schema
├── scripts/
│   └── process_assets.py            # Local Python/PIL script: slices & alpha-keys WebP sprites/stickers/icons
├── server.py                        # Authoritative aiohttp + WebSocket + SQLite WAL game server
├── schema.sql                       # SQLite WAL tables (rooms, players, answers, reactions, events)
├── data/
│   └── content.json                 # Educational content bank (States/UTs, 6A indicators, cases, teams)
├── public/
│   ├── index.html                   # Single shell routing Mobile / LED / Host / Analytics views
│   ├── fonts/                       # Locally bundled Bricolage Grotesque & DM Sans .woff2
│   ├── assets/                      # Processed, transparent WebP sprites, stickers, icons & environments
│   ├── css/app.css                  # Unified Direction D1 + Claude Arcade tactile stylesheet
│   └── js/                          # Modular ES6 client (state, audio, fx, mobile, led, host, analytics)
├── tests/                           # Automated API, load, and multi-browser Playwright verification
├── reference/                       # Extracted VSK-Play & VSK_PLAY_WebAssets (read-only reference)
├── assets_master/                   # Original Asset_Manifest_Part1.json & Part2.json
├── vsk-arcade.html                  # Original Claude Arcade prototype (untouched)
├── Code_Generated_Image*.png        # Original mascot PNGs (untouched)
└── *.zip                            # Original ZIP packages (untouched)
```

---

## 4. Common Commands

- **Process/rebuild optimized WebP assets**:
  `python scripts/process_assets.py`
- **Start the live multiplayer server**:
  `python server.py` (uses `PORT=8080`, `BIND=127.0.0.1`, `VSK_DB=vsk_play.db`, `VSK_HOST_KEY` optional — prints temporary key if unset)
- **Four Synchronised Interfaces** (replace `CODE` with room code):
  - Participant Mobile Game: `http://127.0.0.1:8080/?room=CODE`
  - Auditorium LED Presentation: `http://127.0.0.1:8080/?view=led&room=CODE`
  - Moderator Control Centre: `http://127.0.0.1:8080/?view=host` (or `&room=CODE`)
  - Live Analytics Dashboard: `http://127.0.0.1:8080/?view=analytics&room=CODE`
- **Run end-to-end verification**:
  `python tests/verify_milestone1.py`

---

## 5. Current Development Checkpoint

- **Milestone 1 + 5-Mini-Game Interactive Upgrade**: **Completed & Verified** (`tests/verify_milestone1.py` passed across 4 live browser contexts with zero errors, verifying real pointer drag/draw across all 5 missions: *Data Shield*, *Spot the Gap*, *Wire the 6A Hub*, *Data Pipeline*, and *Role & Phish Gate*). See `NEXT_TASK.md` for Milestone 2 (Suryapur Mystery interactive case, Idea Garden, Vision 90, Grand Finale).
