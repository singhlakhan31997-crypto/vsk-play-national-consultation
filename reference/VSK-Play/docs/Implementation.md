# Implementation notes

The product uses the browser DOM and SVG for resolution-independent artwork, controls and geometry. The participant, moderator and LED views use one content model, with independent presentation logic. A second game engine would duplicate the same touch handling and scene state for these short interactions.

The service uses Python/aiohttp, SQLite and a single process. SQLite transactions cover each mutation. Each browser polls the authoritative state about every two seconds; a reconnect always fetches a full snapshot. The server owns room progression and time boundaries. Host creation uses a separate credential; anonymous participant tokens are random and scoped to one room. The room code is a join invitation and can be displayed on the LED.

| Boundary | Representation | Behaviour |
|---|---|---|
| Room | Six-character code and JSON configuration | The current phase, case, deadline, reveal, pause and skip settings survive restart. |
| Participant | Random token, optional role, state and group | A browser stores its token locally. Group assignment is stable while the participant disconnects. |
| Accepted responses | Composite primary key of room, identity and step | First accepted answer wins. Group clues derive from participants’ shared cards. |
| Contributions | Individual author, kind, topic, text and moderation status | Room members can view approved contributions. Moderator can approve or reject pending entries. Same-State/UT colleagues can associate themselves with a published entry. |
| Preferences | Participant, target post, optional paired challenge, intent and current value | Updating the same preference preserves one current state. |
| Reporting | Host-only export of room aggregates and approved text | Includes approved items, status counts, topic reach, numerical estimates, matched case choices, proposals, suggestions and collaboration interest. |

## Development sequence and validation

1. Audit the existing three mechanics and collect reference evidence.
2. Select a direction from the three concept studies and define the numerical case bank.
3. Connect the estimate-and-reveal round to persisted participant, host and LED state.
4. Integrate the full story, evidence board, privacy routing, matching and report formats.
5. Exercise the real service under load. Compare before/after browser captures and revise arrival, investigation and shared-screen composition.
6. Walk the full live journey, interrupt connectivity, restart the service and verify recovery and exports.

## Test commands

Use a disposable database and a test key. Start the server with PORT=8078, VSK_HOST_KEY and VSK_DB set. Run tests/load.py with the same host key. tests/recovery.py creates and removes its own temporary database on port 8091. tests/case_math.py has no runtime service dependency. The browser tests require Linux WebKitGTK 4.1, GTK3, a display and ImageMagick import. tests/network.py runs a temporary delayed proxy on port 8079. tests/demo_video.py also requires ffmpeg with X11 capture. Set DISPLAY to the display used for the browser. The optional tests/screens.py helper targets a separately installed Chromium binary.

The JSON content is configurable and no report is pre-populated with workshop results. A clean database is initialised from schema.sql on first run. The package contains test evidence rather than a database of real attendee records.
