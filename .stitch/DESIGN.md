# DESIGN.md — VSK PLAY: Corporate Executive Edition

## 1. Strategic Positioning & UI/UX Research Synthesis

**Shift**: Transition VSK PLAY from a playful "arcade/cartoon" prototype into an **Executive National Conclave & Enterprise Intelligence Platform** suitable for Ministry-level leadership, State Directors, IAS/NIC delegates, and corporate-grade auditoriums—while preserving the **4-screen synchronized multiplayer energy** (Auditorium LED, Participant Mobile, Moderator Control Centre, Live Analytics).

### Key UX Benchmarks Applied
1. **Executive Stage Clarity (TED / McKinsey / Apple Keynote)**:
   - High-contrast **Obsidian Slate (`#0B1220`)** stage canvas with **Glassmorphic Surface Cards (`rgba(255,255,255,0.06)` + `1px solid rgba(255,255,255,0.12)`)** for the Auditorium LED so data, QR codes, timers, and team progress bars are razor-sharp from 30 meters away.
   - Zero visual clutter, zero cartoonish drop-shadows; replaced with **1px hairline borders**, **tabular-nums**, and **smooth horizontal progress rails**.
2. **Frictionless Mobile Delegate Controller (Stripe / Linear / Kahoot Pro)**:
   - Crisp **Alabaster (`#F8FAFC`)** background with **Pure White (`#FFFFFF`)** elevated cards, `1px solid #E2E8F0` borders, and **8px–12px** crisp corner radius.
   - Thumb-zone primary CTAs (`48px+` touch targets), clear progress steppers, and instant lock-in confirmation states so delegates look back up at the main stage.
3. **Command-Center Precision (Linear / Datadog / Bloomberg)**:
   - Moderator Control Centre and Live Analytics use **dense, scannable bento grids**, live WebSocket health badges, authoritative countdown controls, moderation queues, and State/UT participation heat-indicators.

---

## 2. Color System & Semantic Tokens

### Core Neutrals
- **Stage Dark Canvas (LED)**: `#0B1220` (Deep Obsidian Navy)
- **Stage Elevated Surface**: `#131C31` with `1px solid rgba(148, 163, 184, 0.16)`
- **App Light Canvas (Mobile / Host / Analytics)**: `#F8FAFC` (Crisp Alabaster)
- **Card Surface**: `#FFFFFF` with `1px solid #E2E8F0`
- **Primary Ink**: `#0F172A` (Slate 900)
- **Secondary Ink**: `#475569` (Slate 600)
- **Muted / Meta Ink**: `#94A3B8` (Slate 400)

### Brand & Action Accents
- **Primary Executive Blue**: `#1D4ED8` (hover `#1E40AF`, light tint `#EFF6FF`)
- **Sovereign Gold (Highlight / Leader / Podium)**: `#D97706` (bright `#F59E0B`, tint `#FEF3C7`)
- **Success / Verified**: `#059669` (Emerald 600, tint `#ECFDF5`)
- **Warning / Attention**: `#D97706` (Amber 600)
- **Critical / Alert**: `#DC2626` (Red 600, tint `#FEF2F2`)

### VSK 6A Pillar Accents (Corporate Muted-Vibrant)
| Pillar ID | Pillar Name | Accent Hex | Subtle Tint |
|---|---|---|---|
| `attu` | Attendance | `#D97706` (Amber Gold) | `#FEF3C7` |
| `assi` | Assessment | `#059669` (Emerald) | `#D1FAE5` |
| `admi` | Administration | `#4F46E5` (Indigo) | `#E0E7FF` |
| `accu` | Accreditation | `#E11D48` (Rose Crimson) | `#FFE4E6` |
| `adap` | Adaptive Learning | `#0284C7` (Sky Blue) | `#E0F2FE` |
| `aivi` | AI & Insights | `#65A30D` (Sage Lime) | `#ECFCCB` |

---

## 3. Typography & Hierarchy
- **Display / Headlines**: `Plus Jakarta Sans` or `Bricolage Grotesque` (weights 600–700, `-0.02em` tracking) — authoritative, modern, geometric.
- **Body & UI**: `Inter` / `DM Sans` (weights 400, 500, 600).
- **Telemetry / Timers / Scores**: `tabular-nums` + monospace accents (`JetBrains Mono` for room codes like `VSK-842` and live timers `01:45`).

---

## 4. Geometry, Elevation & Motion
- **Radius**: `10px`–`12px` for cards (`rounded-xl`), `8px` for buttons/inputs (`rounded-lg`), `9999px` for status pills.
- **Elevation**: Hairline `1px` borders + whisper-soft shadows (`0 1px 3px rgba(15, 23, 42, 0.06), 0 8px 24px rgba(15, 23, 42, 0.04)`). No thick 3D cartoon borders.
- **Motion**: Smooth `180ms cubic-bezier(0.16, 1, 0.3, 1)` transitions, subtle live pulse dots for WebSocket status, and clean horizontal bar fills.
