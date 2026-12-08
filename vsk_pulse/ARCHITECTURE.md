# Shared Backend Architecture & Phase 3 Integration Blueprint

## 1. Module Isolation & Shared Foundation
`vsk_pulse` is implemented cleanly as an independent module without touching `../server.py` (VSK Arcade).

### Shared Platform Tables (`schema.sql`)
1. `events` — Consultation event metadata (`evt-guwahati-2026`, location, subtitle).
2. `sessions` — Unified session registry keyed by 6-char `code` with `module_type` (`'pulse'` now; `'roundtable'` in Phase 3), authoritative `state_json`, `settings_json`, and `is_simulation` isolation flag.
3. `participants` — Session-scoped participant identity (`id`, `display_name`, `state_ut`, `institution`, `role`, `connected_at`, `last_seen_at`) with zero Aadhaar/APAAR/student PII.
4. `audit_logs` — Immutable trace of moderator controls, moderation hides/pins, AI generation/publishing, exports, and purges.

### Pulse-Specific Tables
- `pulse_questions` — 7 question types (`single_choice`, `multiple_choice`, `word_cloud`, `open_text`, `rating`, `ranking`, `yes_no`) ordered by `order_index`.
- `pulse_responses` — `UNIQUE(question_id, participant_id)` duplicate guard, `payload_json` preserving every raw response verbatim, `normalized_text` for grouping, `is_hidden` / `is_pinned` moderation flags.
- `pulse_ai_reports` — Server-side AI Collective Intelligence reports with `status` (`draft` vs `published`), `edited_by_mod`, and response-ID traceability.

## 2. Real-Time & Scalability Mechanics
- **Coalesced WebSocket Broadcasts** (`broadcast_session`): Debounces burst submissions (`80ms` window) and caches serialized snapshots per `(view, participant_id)` so 200–1,000 simultaneous answers never cause O(N²) JSON serialization.
- **Reconnect & Draft Recovery**: `PulseClient` (`static/js/api.js`) reconnects with exponential backoff, syncs server clock offset, and triggers `fetchState()` on socket `onopen` and `visibilitychange`; participant inputs persist locally in `localStorage`.
- **Phase 3 (VSK Roundtable) Reuse**: Roundtable will plug directly into `events`, `sessions (module_type='roundtable')`, `participants`, `audit_logs`, `WS_HUB`, and `ai_engine.py` without schema rewrites.
