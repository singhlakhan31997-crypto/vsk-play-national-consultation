# VSK Play · Vidya Valley

Open **Vidya-Valley-Rehearsal.html** directly for the self-contained solo edition. Enter rehearsal, select a State/UT, then use Next round to advance. The simulated-arrivals control adds labelled practice contributions. The standalone edition works offline and starts afresh when reopened. The live edition requires one server reachable by every device.

## Live rehearsal on a laptop

Use Python 3.12. From this directory:

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python server.py
```

On Windows use `.venv\Scripts\activate` in cmd. Open http://127.0.0.1:8080, choose Moderator desk and enter the temporary key printed in the terminal. Save the six-character room code. Open the LED link on the presenter computer and open a separate participant tab or device. Click Start / resume. To recover, use Moderator desk → Recover an existing room. An assigned key should be supplied via VSK_HOST_KEY in the service environment before hosting. The generated fallback changes after a restart.

## Venue deployment

Use a single application process with writable persistent storage. Host it behind an HTTPS reverse proxy on a name that participant devices resolve. Forward the public Host header. Serve the HTTP upstream only on loopback or an isolated backend network. Open the moderator desk at the participant-facing hostname so the QR encodes a reachable URL. For local HTTP development on a trusted test network set BIND=0.0.0.0 and use the laptop’s LAN address. A QR based on localhost points each phone back at itself. Preinstall dependencies or build the container before going offline. The game, fonts, illustrations and QR generation have no runtime dependency on the public internet.

```sh
docker build -t vidya-valley .
docker volume create valley-data
docker run --env-file .env -p 127.0.0.1:8080:8080 -v valley-data:/data vidya-valley
```

Copy .env.example to .env and replace the moderator secret before using the Docker example. For a native deployment export variables in the environment; Python does not automatically load .env. Configure your reverse proxy for HTTPS with a trusted certificate and forward to 127.0.0.1:8080. Install certificates and do a phone-to-LED rehearsal on the actual venue network before the event. TLS guidance: https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html

## State, privacy and recovery

Room timers, phases, anonymous bearer identities, submissions, moderation and preferences use SQLite WAL. Clients submit over HTTP; roughly two-second polling retrieves the authoritative snapshot. Refresh or reconnect on the same browser, origin and profile to recover accepted answers. Completed submissions also survive a server restart. Intermediate mini-game steps are saved in the participant tab’s session storage. Closing the tab may discard unfinished steps. It is possible to join late in any round. Polling delay, browser scheduling and venue Wi-Fi affect observable latency. Do not deploy multiple workers against independent database copies.

The moderator key grants access to all rooms on one install. Use separate installs for mutually untrusted organisers. Only approved free text appears publicly. Organisers should identify and remove sensitive information during moderation, approve the snapshot and content, set their retention period, and decide who may access reports. The app does not request real student data. Backups, native server logs and exported reports remain under organiser control.

Run `python backup.py valley.db backup-01.db` on the host for an online consistent backup. After a failure, restart with the same database path, host key and public origin. To restore a backup, stop the service, move the existing database and its accompanying -wal and -shm files aside as a set, copy the backup to the configured DB path, and restart. Use the same room code to recover. Review the timer and extend it if the original deadline passed. Reset requires typing the code and erases participants, responses, entries and marks for that room. The next session should generally get a new code. RETENTION_DAYS deletes expired rooms at server startup, based on the last host mutation; schedule regular restarts or an organiser-managed deletion process for continuously running instances. Delete expired backups and exports according to the event policy.

## Package guide

- public/ — live production assets, content bank and the three browser views
- server.py and schema.sql — service and initial database schema
- docs/Field-guide.md — round storyboard, facilitator cues, fictional cases, design system and metric definitions
- docs/Research.md, docs/concepts.html and docs/Review.md — reference review, design exploration, audit and QA
- evidence/ — actual browser captures and load results
- tests/ — executable browser and service verification
- art.py, make_content.py and build.py — regenerators for vector assets, initial content and standalone edition

Edit public/content.json to customise the seed bank. Run python build.py to regenerate the standalone HTML. Running make_content.py overwrites content.json with its source defaults. Docker build and physical-device venue acceptance are separate from the executed local tests.
