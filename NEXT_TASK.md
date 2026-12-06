# NEXT_TASK.md — Roadmap After Milestone 1

## Milestone 1 Status (Completed & Verified)
- [x] Project intelligence recovered & documented (`AGENTS.md`, `docs/`)
- [x] Asset pipeline (`scripts/process_assets.py` -> transparent WebP sprites, stickers, icons, environments)
- [x] Authoritative WebSocket + SQLite WAL backend (`server.py`, `schema.sql`, `data/content.json`)
- [x] Four connected views: Mobile, LED, Moderator, Live Analytics
- [x] Full multi-browser Playwright verification & screenshot visual QA (`tests/verify_milestone1.py`)

---

## Next Up — Milestone 2: Complete Remaining Rounds on the Verified Engine

Once Milestone 1 is verified and committed to Git:

1. **Round 2 — The Suryapur Mystery (`round = 2`, `03_Suryapur_Mystery.webp`)**:
   - Upgrade from `briefing` into full interactive play:
     - Pre-evidence decision vote (`pre`)
     - Circle Clue Sharing inside each Mascot Team (using `D.cases[case]`)
     - Interactive **Spot the Gap** polygon-lasso & numbered-site fallback (adapted from `vsk-arcade.html` + `VSK-Play` ray-crossing verification)
     - Evidence Card Sorting (`Data Shield` style rapid sort)
     - Post-evidence decision (`post`) + Animated Paired Learning Reveal on LED & Analytics!

2. **Round 3 — Connect & Protect (`round = 3`, `04_Secure_Data_Station.webp`)**:
   - **Data Shield** drag-and-drop / tactile swipe packet sorting (`Restricted` / `Authorised analytics` / `Review`)
   - **Wire the Hub** animated 5-A circuit builder connecting `Attendance`, `Assessment`, `Administration`, `Accreditation`, `Adaptive Learning`
   - **AI or Human?** rapid micro-triage + optional Route Pipe puzzle (`04_Network_Kit.webp`)

3. **Round 4 — Idea Garden (`round = 4`, `05_Idea_Garden.webp`)**:
   - Participants plant `Innovation`, `Challenge`, or `Solution` blooms; Moderator approves in real time; approved ideas sprout animated blossoms on LED; live cross-State/UT matching & collaboration interests!

4. **Round 5 & 6 — Vision 90 & Grand Finale (`06_Future_Park.webp` & `07_Grand_Finale.webp`)**:
   - 90-day personal action pledge, collective impact showcase, downloadable personalized Mascot Team Postcard (`PNG`/`WebP`), and complete multi-round PDF/XLSX/CSV/JSON Conclave Report!
