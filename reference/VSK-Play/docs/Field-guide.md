# Vidya Valley facilitator’s field guide

A phone is the controller. The room display tells the shared story. A moderator moves everybody together. Use a separate browser tab on the LED computer and open the URL from the moderator desk. The room opens paused. Joining stays available throughout the session.

| Mission | Minutes in a 35-minute session | Participant action | Moderator cue and transition |
|---|---:|---|---|
| Hello, India! | 3 | Choose a State/UT, optionally a role. Discover three tips in the valley. | Show the QR beside the landscape. Watch representation grow. Ask the room to keep one question in mind: what does a missing return mean? |
| Perception vs Reality | 5 | Estimate five 6A indicators, then optionally plot a reporting trend and sequence data checkpoints. | Wait for estimates before Reveal. Compare the room mean with the dated snapshot. Explain the difference between operating a programme and integrating its data. |
| The Suryapur Mystery | 8 | Make an initial decision, share a clue, draw the school cluster, classify four evidence notes and decide again. | Give circles time to read colleagues’ observations. Release clues if a contributor is unavailable. Reveal the weighted cluster rates. Ask which further check could change the decision. |
| Connect & Protect | 5 | Route eight data packets, wire five programme sockets and classify five AI/human tasks. | Ask why a two-child aggregate needs review. Carry that practice into the real workshop contributions. |
| Idea Garden | 9 | Plant an innovation, challenge or solution. Browse approved entries, bookmark, join a same-jurisdiction entry, or express interest. | Approve submissions continuously. Invite a cross-State/UT pair to discuss one suggested match. Keep student and contact details off screen. |
| Vision 90 | 3 | Write one feasible individual proposal with a focus area and observable next step. | Prompt for an owner by role and a way to review progress. A proposal does not represent a State/UT commitment. |
| Grand Finale | 2 | See collective counts, matched choices and personal bookmarks. Download a valley postcard. | Discuss one prospective exchange. Export the approved repository and use it to plan follow-up. |

The default is 35 minutes. Durations of 25, 45 and 60 scale the rounds proportionally. The clock closes submissions at zero. The moderator can extend by a minute, pause, resume, reveal or advance. Use Next to skip the current round. Within Connect & Protect, the moderator can skip an individual mini-game. The optional pipe board checks every joining port before confirming a route. Going back preserves submitted answers. The timed session does not advance while the moderator is talking.

## Case and question bank

Edit the room’s source, snapshot date, figures, answer explanations and five KPI prompts during arrival, before responses begin. Verify all five prompts against the table after changing it. The organiser approval toggle records the moderator’s decision. The default figures are provisional. Sample classrooms, schools, staffing and learner results are fictional.

The structured bank is in public/content.json; make_content.py regenerates the supplied seed. Select one investigation per room. The flagship has a school sample and cluster lasso. The other eight use the evidence desk, circle board, pre/post decision and case-specific explanation. Their clues contain the underlying dataset. Each has three distinct intervention choices. A correct choice means that a proposed investigation is supported by these records.

| Case | Working hypothesis to test | Key evidence and distractor | Objective | Difficulty / suggested time |
|---|---|---|---|---|
| Suryapur | The district may contain schools with very different access conditions. | Remote attendance 56%, urban 98%; filled posts do not establish attendance causes. | Use weighted rates and distinguish association from causation. | Advanced / 8 min |
| Vanishing Attendance | Missing uploads may be confused with absence. | 32 returns from 40 open schools; ten scheduled closures. | Define the expected denominator. | Introductory / 5 min |
| Duplicate School | A name change may duplicate a school. | Ten repeated identifiers among 110 rows; recent dashboard launch is incidental. | Reconcile stable identifiers. | Introductory / 5 min |
| Perfect Dashboard | Green tiles may contain stale data. | 56 of 80 updated this week; historic values still fill the rest. | Test freshness before using coverage. | Intermediate / 6 min |
| Missing Teachers | An off-site duty may explain some missing check-ins. | Ten orders match missing staff; five statuses unresolved. | Investigate exceptions before consequences. | Intermediate / 6 min |
| Learning Puzzle | A subject average may conceal a specific skill gap. | Same 100 learners attempted both tasks; 80 and 40 succeeded. | Choose a skill-specific assessment. | Intermediate / 6 min |
| AI Alert | A broken feed may resemble a change in behaviour. | Four of 20 intervals received; gateway outage covers 16. | Verify an alert with independent evidence. | Intermediate / 6 min |
| Open Data Door | An aggregate filter may disclose a very small group. | Filter reduces 40 learners to two; one status known locally. | Review small-cell disclosure risk. | Advanced / 7 min |
| Connected State | Two source totals may overlap. | 600 and 500 records with 200 confirmed overlaps in one period. | Compute and validate a union. | Intermediate / 6 min |

### Suryapur data dictionary

| Stratum | Schools | Enrolled | Present on common observation day | Proficient in term maths assessment |
|---|---:|---:|---:|---:|
| Remote | 20 | 2,000 | 1,120 | 460 |
| Urban | 60 | 12,000 | 11,760 | 5,880 |
| Other | 20 | 6,000 | 5,520 | 1,860 |
| Total | 100 | 20,000 | 18,400 | 8,200 |

Divide total present by total enrolled for district attendance. All enrolled learners in this fictional cohort took the term assessment. Divide total proficient by total assessed. Teacher availability is a separate staffing measure, 98 filled posts per 100 scheduled posts. The 14 markers illustrate a school field survey sample, not a political map or an estimator of the district rate. Four neighbouring low-rate sites and one isolated low-rate site warrant different follow-up questions.

### Design review

The three concept studies in concepts.html show the composition, colour system and interaction emphasis of each direction. The field atlas was selected for arrival and group identity. The arcade socket diagram was retained for connections and the editorial comparative chart for the district reveal. One visual system carries the story across all three.

| Concept | LED visibility | Phone use | Accessibility and professional suitability |
|---|---|---|---|
| Field atlas | Strong silhouette and readable title; detail too small for a KPI | Crop the illustration; provide separate controls | Decorative scenery carries no exclusive information. Neutral field-note language. |
| Geometric arcade | Bold network marks and strong geometry | Compact tap controls work well | Dense neon treatment and countdown pressure distract from making a considered judgement. |
| Editorial | Large headline percentages and direct labels | One chart per view | Best for quantitative interpretation; weaker character recognition and discovery. |

Warm paper #F8F4E8 and ink #193C38 frame the artwork. Burnt orange #AC4B2A marks editorial emphasis; green #205546 identifies actions. Georgia supplies the display face with system fallbacks; the interface uses an offline system sans. No remote font service or asset licence is required. The six original vector guides have separate silhouettes: Pip the attendance bird, Folio the assessment book, Tock the administration clockhouse, Badge the accreditation shield, Sprig the adaptive seedling, and Nova the AI star. Idle movement is suppressed for reduced-motion preferences. A locally synthesised tone plays only when enabled. Every pointer puzzle also has a tap or keyboard path.

### Evidence and outcomes

A submission is a device identity’s response. One person clearing storage or joining on a second device may appear twice. State/UT representation counts distinct self-selected jurisdictions. Group assignment uses current group size, then state and role distribution; active groups are stable. Topic matching connects approved challenges to another jurisdiction’s approved innovation or solution on the same topic. A match is a suggestion for human confirmation. The participant view presents up to 180 suggested pairs. The export contains the complete set. The CSV has one row per field, the workbook one sheet per section. The PDF is a readable summary of the underlying sections.

The paired learning indicator uses only identities that answered both the initial and final equivalent decision. Comparisons describe this fictional case during this session. Contributions and 90-day proposals are reported separately. Use the topic reach table to distinguish many entries by one jurisdiction from wider representation.
