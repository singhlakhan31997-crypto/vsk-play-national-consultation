# Prototype audit, design critique and verification

## Prototype findings

The source audit covered the 125-line original supplied as vsk-arcade.html. The original hub also ran in a browser with the remote font import disabled for offline inspection.

| Original behaviour observed in source | Consequence | Replacement |
|---|---|---|
| home() renders five fixed rival scores and assigns the player to Blue. | The chart can change without any other attendee participating. | Live rooms derive all metrics from persisted room records. Practice simulations are labelled. |
| add() increments the in-memory running score on every completion; result overlays offer Play again. | Replays can inflate totals. | A unique room, identity and answer key preserves the first accepted submission. The game rewards collective progress. |
| gB() creates 12 target schools in a random cluster, but tests a bounding ellipse calculated from extrema. | Concave boundaries can include schools never enclosed by the participant. | Ray-crossing point-in-polygon evaluation checks the actual path. Participants can also select numbered sites. |
| The home tile promises 30 seconds for Spot the Gap. The drawing function starts no such timer. Wire the Hub also advertises 45 seconds without enforcing it. | The advertised time budget diverges from gameplay. | Server deadlines enforce the selected round duration, including pause, resume and extension. Sub-games share the round budget. |
| Data Shield sends all aggregate examples to an “open” bucket. | Small filtered groups and audience authorisation disappear from the decision. | Three destinations distinguish restricted data, approved analytics and review. |
| gC() treats responsible AI as the sixth equivalent socket. | The visual can imply a sixth independent programme stream. | Five sockets describe programme areas. The separate AI/human task covers oversight across them. |
| Pointer-first drag, a canvas-only selection and animated feedback dominate. | Participants need an alternative to precise motion and colour perception. | Tap/keyboard destinations, numbered site controls, labelled triangles, reduced-motion rendering and optional sound. |
| One in-memory screen owns all progress. | Refresh and a multi-device event cannot share a reliable workshop state. | Authenticated host controls, persistent records, approved public text, session isolation and reconnecting clients. |

## Refinement record

1. **Arrival and discovery.** The initial browser capture showed three text buttons floating above empty space. Put the seeds at three separate landmarks inside an interactive valley scene. Found markers visibly change and reveal investigation tips. Compare evidence/arrival-initial.png and evidence/arrival-cycle1.png.
2. **Investigation and reveal.** The initial lasso panel gave targets without enough survey context. Added a labelled field grid, four evidence categories, staged group clues and a four-bar comparison showing the remote, urban, other and weighted district results. Kept host control of the live reveal. Compare evidence/investigation-initial.png, evidence/investigation-cycle2.png and evidence/mobile-reveal.png.
3. **Connections, contributions and LED composition.** Replaced progress-only feedback with visible hub sockets and traced connections, added a rotatable route with reciprocal-port validation, and attached approved entries to flowers. Rebuilt the LED view around one scene and one readable live panel. KPI and contribution exhibits rotate in place. Links and flowers in the finale derive from real accepted work. See evidence/prototype-hub.png, evidence/circuit-desktop.png, evidence/garden-final.png and evidence/led-finale.png.

The lobby follows the shared-screen convention documented by Jackbox. The network diagram takes a visual cue from Mini Metro’s legible connections. The editorial reveal concentrates on one interpretable comparison, as in an interactive data story. These are workshop design choices; no award or external panel evaluation is implied.

## Executed verification

| Area | Executed check |
|---|---|
| Seven-round live journey | A WebKitGTK browser created a room, joined as Delhi, submitted estimates, shared evidence, drew a synthetic pointer polygon, classified evidence, completed the data, programme and AI tasks, submitted garden and 90-day entries, bookmarked an approved contribution and reached the finale. Host API controls advanced the room between screens. |
| Real-time round transitions | An independent proxy added 350 ms per request. With polling alone a phone-sized browser followed the moderator, showed an interruption when the proxy returned 503 and automatically recovered the new round. |
| Device layouts | Desktop WebKitGTK at 375/390 px phone widths, 768 px tablet width, 1440 px desktop and 1920 × 1080 LED. Checked for horizontal overflow, inspected captures and used SVG pointer and numbered-site alternatives. These are desktop browser viewports. |
| Keyboard and motion | Used native X11 keyboard events to activate a button, adjust the slider, tab to submit and save an estimate. Switched the GTK reduced-motion preference during a browser session and verified the guide’s computed animation was disabled. |
| Authority and persistence | Tested late join, host key requirement, separate rooms, invalid answer rejection, pause/extend/resume, duplicate answer retention, server restart with the original database and key, online backup integrity, and confirmed reset. |
| Knowledge exchange | A challenge and solution in different jurisdictions sharing one topic produced one suggested match after approval. Unapproved body text stayed off the public feed. Pair confirmation and repeated collaboration-interest requests were verified. |
| Reporting | Downloaded JSON, CSV, PDF and XLSX over the moderator endpoint. Checked file signatures for PDF and XLSX. Verified the suggested-match export against the room records. |
| Arithmetic | Checked the fictional cohort denominators, remote and urban rates, assessment total, attendance total, alternate case arithmetic, 36 unique jurisdictions and nine case answer indices. |
| Standalone rehearsal | Opened the file directly, followed the round controls, completed trend plotting, ordered all six checkpoints, verified both disconnected and connected pipe states and recorded a real browser walkthrough. |
| Concurrent API load | Ran 80, 120, 200 and 300 concurrent simulated participant tasks. Each performed join, five writes and five reads. Verified hidden estimates, group allocation, first-write behaviour and the exact reveal counts. evidence/load.json contains final measured latencies. |

The load test times a write followed by its verifying snapshot on the same machine. They do not predict Wi-Fi transport, venue projector delay or physical-device capacity. All four loads reached the expected count. The 300-participant run produced 1,500 estimates across six groups of 50. It does not exercise 300 real phones, a full 35-minute soak or hundreds of simultaneous long-text exports.

### Issues found while testing

The initially available Chromium launcher had no browser binary. Browser verification used the installed WebKitGTK engine. Remote font loading stalled capture of the legacy prototype; the inspection copy used its system fallback. The first long-text assertion in the test harness truncated the browser title; the corrected harness performs the comparison inside the page. A second check used the wrong text case for visually uppercase labels; the DOM assertion now accounts for that styling. The reduced-motion test also exposed a live preference-change issue. The app now synchronises a root style class and supplies a still version of the valley artwork.

### Event acceptance still open

Organiser approval of source, snapshot date, branding and final agenda; a rehearsal on the actual Android and iOS devices, Wi-Fi and LED; venue HTTPS configuration and backup location; a human accessibility review with screen readers; and an independent security and privacy review. No public deployment or Docker build was exercised in this environment. The desktop WebKit run is not an iPhone Safari certification. Unicode contributions are preserved in JSON and XLSX; the PDF uses standard built-in fonts and needs organiser verification for regional-script output. Use the workbook for multilingual contributions until the venue PDF font workflow is validated.
