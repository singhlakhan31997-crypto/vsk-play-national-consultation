# Creative Direction & UX Research — VSK PLAY

## 1. Visual Fusion: Claude Arcade × Direction D1 (School Companions)

We combine the **tactile arcade energy** of `vsk-arcade.html` with the **warm, character-rich Indian school aesthetic** of **Direction D1: School Companions**:

- **Typography**:
  - Display: `"Bricolage Grotesque"` (weights 700–800, tight `-0.025em` tracking) — energetic, friendly, unmistakable on both a phone and a 30-meter auditorium LED.
  - Body & Telemetry: `"DM Sans"` (weights 400, 500, 700, `tabular-nums` for live timers and score counters).
  - Bundled locally in `public/fonts/` so venue networks work with zero internet reliance.

- **Palette & Surfaces**:
  - Deep Ink Outline / Text: `#243047`
  - Arcade Canvas Surface: `#F4F6FD` / Warm Ivory Highlight `#FFF6E5`
  - Primary Action Indigo: `#4057D6` (press shadow `#28399E`)
  - High-Contrast LED Stage Backdrop: Deep Navy `#18223A` + translucent environment framing (`01_Arrival_Plaza.webp`, `02_Discovery_Lab.webp`, `03_Suryapur_Mystery.webp`, `07_Grand_Finale.webp`) so glowing cards and sprites pop dramatically on bright auditorium projectors.

- **Six Mascot-Led Mixed Teams**:
| Team ID | Mascot | Pillar | Primary Hex | Shadow Hex | Tagline |
|---|---|---|---|---|---|
| `attu` | **Attu** (Backpack) | Attendance | `#FFBE45` | `#C78A16` | Attendance Pioneers |
| `assi` | **Assi** (Pencil-Slate) | Assessment | `#26B88F` | `#168062` | Assessment Navigators |
| `admi` | **Admi** (Tabbed Binder) | Administration | `#8A6EE8` | `#5B42B5` | Admin Architects |
| `accu` | **Accu** (Quality Seal) | Accreditation | `#F47C68` | `#BD4D3B` | Quality Guardians |
| `adap` | **Adap** (Winged Notebook) | Adaptive Learning | `#39A3E8` | `#1D71AB` | Adaptive Flyers |
| `aivi` | **Aivi** (Insight Lantern) | AI & Insights | `#89C22B` | `#5E8A16` | Insight Luminaries |

---

## 2. Research Synthesis (Kahoot, Jackbox, Blooket, Mentimeter, Nintendo, Google Doodles)

1. **Jackbox & Kahoot ("Big Screen Stage + Personal Phone Controller")**:
   - LED owns spectacle: QR code, giant prompts, animated mascots, live timers, suspense bars, and dramatic reveals.
   - Mobile owns fast tactile input: zero long paragraphs, giant thumb-zone buttons, instant lock-in freeze state so players look back up at the stage!
2. **Mentimeter (Anti-Anchoring Live Reveal)**:
   - Individual estimates stay **strictly hidden** while the timer is active so early guesses don't bias the room. Only submission progress ticks upward live until Reveal!
3. **Blooket & Mario Party (Team Racing Momentum)**:
   - Mixed State/UT teams eliminate state-vs-state friction and spark cross-India camaraderie.
   - Normalized Team Score + Synergy Bonus ensures teams of slightly different headcounts race fairly across the 6-lane **Vidya Valley Race Track**, celebrating movers (`▲ SURGE`) and top 3 podium winners.
4. **Nintendo WarioWare & Google Doodle Games ("Juice" & Tactile Physics)**:
   - Every tap feels physical: 3D depressed buttons (`translateY(4px)`), spring-overshoot pop-ins, squash-and-stretch sprite animations, confetti bursts (`boom()`), Web Audio countdown/chime cues (mutable), and mobile micro-haptics (`navigator.vibrate`).
   - Every interaction starts in <1 second with one clear verb ("Lock Answer!", "Send Sticker!").

---

## 3. Anti-Patterns Strictly Avoided

- No independently clickable solo mini-game cards on the landing/lobby view.
- No sterile gray SaaS dashboards or cramped multi-column admin tables on participant/LED views.
- No generic emoji or crude SVG character substitutes where official D1 assets exist.
- No infinite-polling flicker or unsynchronised clocks between phone and LED.
