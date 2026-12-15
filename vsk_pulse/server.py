"""Standalone VSK PLAY — National Consultation 2026 Server (Landing + Shared Foundation + VSK Pulse).

Isolated from existing VSK Arcade (`../server.py`) and ready for Phase 3 VSK Roundtable reuse.
"""
from __future__ import annotations

import asyncio
import csv
import hmac
import html
import io
import json
import logging
import os
import re
import secrets
import time
import unicodedata
from collections import defaultdict, deque
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape as xml_escape

import qrcode
import qrcode.image.svg
from aiohttp import WSMsgType, web
from dotenv import load_dotenv
from openpyxl import Workbook
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from ai_engine import synthesize_responses
from database import Database, migrate_postgres
from rt_routes import register_rt_routes
from rt2_routes import register_rt2_routes
from pledge_routes import register_pledge_routes

BASE = Path(__file__).resolve().parent
load_dotenv(BASE / ".env")

BIND = os.getenv("VSK_PULSE_BIND", "127.0.0.1")
PORT = int(os.getenv("VSK_PULSE_PORT", "8090"))
DB_PATH = Path(os.getenv("VSK_PULSE_DB", str(BASE / "vsk_pulse.db")))
if not DB_PATH.is_absolute():
    DB_PATH = BASE / DB_PATH

MOD_KEY = os.getenv("VSK_MOD_KEY", "vsk2026")
SIM_ENABLED = os.getenv("VSK_SIM_ENABLED", "1").strip() in ("1", "true", "True", "yes")
RETENTION_DAYS = int(os.getenv("VSK_RETENTION_DAYS", "30"))

STATIC_DIR = BASE / "static"
LOGGER = logging.getLogger(__name__)

STATES_UTS = sorted([
    "Andaman & Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar",
    "Central Board of Secondary Education (CBSE)",
    "Central Institute of Educational Technology (CIET)",
    "Chandigarh", "Chhattisgarh", "Dadra & Nagar Haveli and Daman & Diu", "Delhi", "Goa",
    "Gujarat", "Haryana", "Himachal Pradesh", "Jammu & Kashmir", "Jharkhand", "Karnataka",
    "Kendriya Vidyalaya Sangathan (KVS)", "Kerala", "Ladakh", "Lakshadweep",
    "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
    "National Council for Teacher Education (NCTE)",
    "National Council of Educational Research & Training (NCERT)",
    "National Institute of Open Schooling (NIOS)",
    "Navodaya Vidyalaya Samiti (NVS)",
    "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
    "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
], key=str.lower)

PROFANITY_WORDS = {
    "fuck", "shit", "bitch", "asshole", "bastard", "idiot", "stupid", "crap",
    "dumb", "spam", "test123", "asdf", "bakwas", "chutiya", "mc", "bc",
}

RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
WS_HUB: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
PENDING_BROADCAST: dict[str, asyncio.Task[Any]] = {}
BROADCAST_DIRTY: set[str] = set()
PULSE_DEADLINES: dict[str, float] = {}

# ---------------------------------------------------------------------------
# Database access
# ---------------------------------------------------------------------------
DB = Database(DB_PATH, os.getenv("VSK_DATABASE_URL"))
db_rows = DB.rows
db_one = DB.one


async def seed_default_event() -> None:
    if DB.postgres_url:
        col_rows = await db_rows(
            "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='events'"
        )
        cols = {r["column_name"]: r["data_type"] for r in col_rows}
        if cols.get("id") != "text" or "title" not in cols:
            await DB.execute("DROP TABLE IF EXISTS public.events CASCADE")
            await DB.execute(
                "CREATE TABLE public.events ("
                "id TEXT PRIMARY KEY, title TEXT NOT NULL, "
                "subtitle TEXT NOT NULL DEFAULT 'National Consultation 2026', "
                "location TEXT NOT NULL DEFAULT 'Guwahati, Assam', "
                "status TEXT NOT NULL DEFAULT 'active', created_at REAL NOT NULL)"
            )
    await DB.execute(
        "INSERT INTO events (id, title, subtitle, location, status, created_at) VALUES (?,?,?,?,?,?) "
        "ON CONFLICT (id) DO NOTHING",
        ("evt-guwahati-2026", "VSK PLAY", "National Consultation 2026", "Guwahati, Assam", "active", time.time()),
    )
    await DB.execute(
        "CREATE TABLE IF NOT EXISTS dpdp_consents ("
        "id TEXT PRIMARY KEY, "
        "module TEXT NOT NULL, "
        "session_code TEXT NOT NULL, "
        "participant_ref TEXT NOT NULL DEFAULT '', "
        "entity_name TEXT NOT NULL DEFAULT '', "
        "display_name TEXT NOT NULL DEFAULT '', "
        "designation TEXT NOT NULL DEFAULT '', "
        "consent_text TEXT NOT NULL, "
        "accepted INTEGER NOT NULL DEFAULT 1, "
        "accepted_at REAL NOT NULL)"
    )


async def log_dpdp_consent(
    module: str,
    session_code: str,
    participant_ref: str,
    entity_name: str,
    display_name: str,
    designation: str,
    consent_text: str,
) -> None:
    cid = f"dpc_{secrets.token_hex(8)}"
    async with DB.write():
        await DB.execute(
            "INSERT INTO dpdp_consents "
            "(id, module, session_code, participant_ref, entity_name, display_name, designation, consent_text, accepted, accepted_at) "
            "VALUES (?,?,?,?,?,?,?,?,1,?)",
            (cid, module, session_code, participant_ref, entity_name, display_name, designation, consent_text, time.time()),
        )


# ---------------------------------------------------------------------------
# Security, Validation & Rate Limiting
# ---------------------------------------------------------------------------
def sanitize_text(val: Any, max_len: int = 500) -> str:
    txt = unicodedata.normalize("NFC", str(val or ""))
    txt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", txt)
    return txt.strip()[:max_len]


def clean_csv_cell(val: Any) -> str:
    s = str(val or "")
    if s and s[0] in ("=", "+", "-", "@"):
        return "'" + s
    return s


def fail(msg: str, status: int = 400) -> None:
    raise web.HTTPBadRequest(text=msg)


def require(cond: bool, msg: str, status: int = 400) -> None:
    if not cond:
        if status == 403:
            raise web.HTTPForbidden(text=msg)
        if status == 404:
            raise web.HTTPNotFound(text=msg)
        raise web.HTTPBadRequest(text=msg)


def is_moderator(req: web.Request) -> bool:
    key = req.headers.get("X-Moderator-Key") or req.query.get("mod_key") or ""
    return bool(key) and hmac.compare_digest(key.strip(), MOD_KEY)


def require_moderator(req: web.Request) -> None:
    if not is_moderator(req):
        raise web.HTTPForbidden(text="Valid Moderator Key required.")


async def audit_log(session_code: str, actor_role: str, actor_id: str, action: str, detail: dict[str, Any] | None = None) -> None:
    async with DB.write():
        await DB.execute(
            "INSERT INTO audit_logs (session_code, actor_role, actor_id, action, detail_json, created_at) VALUES (?,?,?,?,?,?)",
            (session_code, actor_role, actor_id, action, json.dumps(detail or {}, ensure_ascii=False), time.time()),
        )


def check_rate_limit(key: str, limit: int = 120, window_s: float = 60.0) -> None:
    now = time.time()
    q = RATE_BUCKETS[key]
    while q and now - q[0] > window_s:
        q.popleft()
    if len(q) >= limit:
        raise web.HTTPTooManyRequests(text="Rate limit exceeded. Please wait a moment.")
    q.append(now)


@web.middleware
async def security_middleware(req: web.Request, handler: Any) -> web.Response:
    if req.path.startswith("/api/"):
        ip = req.remote or "local"
        if not req.headers.get("X-Sim-Client"):
            check_rate_limit(f"ip:{ip}", limit=15000, window_s=60.0)
    writes_room_data = (
        req.method in {"POST", "PUT", "PATCH", "DELETE"}
        and req.path.startswith("/api/")
        and req.path != "/api/pulse/sim/run"
        and not req.path.endswith("/transcribe")
        and "/presentations/" not in req.path
        and not req.path.endswith("/import-doc")
        and not req.path.endswith("/master-import-doc")
    )
    if writes_room_data:
        await req.read()
        async with DB.write():
            resp = await handler(req)
    else:
        resp = await handler(req)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if req.path.startswith("/static/") or req.path == "/":
        is_code = req.path == "/" or req.path.endswith((".js", ".css", ".html"))
        resp.headers.setdefault("Cache-Control", "no-store" if is_code else "public, max-age=3600")
    return resp


# ---------------------------------------------------------------------------
# Word Cloud Normalization & Question Helpers
# ---------------------------------------------------------------------------
def normalize_word_entry(raw: str) -> str:
    txt = unicodedata.normalize("NFC", raw or "").strip()
    txt = re.sub(r"[^\w\s\-\u0900-\u097F]", "", txt)
    txt = re.sub(r"\s+", " ", txt).strip().lower()
    # Gentle English plural/variant fold (keep Hindi Unicode untouched)
    if txt and txt.isascii() and len(txt) > 4 and txt.endswith("s") and not txt.endswith("ss"):
        txt = txt[:-1]
    return txt[:48]


def contains_profanity(text: str) -> bool:
    tokens = set(re.findall(r"[\w\u0900-\u097F]+", (text or "").lower()))
    return bool(tokens & PROFANITY_WORDS)


async def get_session(code: str) -> dict[str, Any]:
    row = await db_one("SELECT * FROM sessions WHERE code=?", (code or "").upper())
    if not row:
        raise web.HTTPNotFound(text=f"Session '{code}' not found.")
    row["state"] = json.loads(row["state_json"])
    row["settings"] = json.loads(row["settings_json"])
    return row


async def save_session_state(code: str, state: dict[str, Any]) -> None:
    await DB.execute(
        "UPDATE sessions SET state_json=?, updated_at=? WHERE code=?",
        (json.dumps(state, ensure_ascii=False), time.time(), code),
    )
    await update_pulse_deadline(code, state)


async def update_pulse_deadline(code: str, state: dict[str, Any]) -> None:
    if DB.defer(lambda: update_pulse_deadline(code, state)):
        return
    deadline = float(state.get("timer_end") or 0)
    if deadline and not state.get("paused"):
        PULSE_DEADLINES[code] = deadline
    else:
        PULSE_DEADLINES.pop(code, None)


def build_preset_questions() -> list[dict[str, Any]]:
    return [
        {
            "q_type": "yes_no",
            "prompt": "Is your State/UT VSK currently integrated with daily school attendance & assessment alerts?",
            "description": "Quick pulse check across all participating States & UTs.",
            "config": {"yesLabel": "Yes — Integrated", "noLabel": "Not Yet / Partial", "timerSec": 45, "allowEdit": True},
        },
        {
            "q_type": "single_choice",
            "prompt": "Which VSK pillar needs the highest technical strengthening in 2026–27?",
            "description": "Select the single highest priority area for your State/UT.",
            "config": {
                "options": [
                    "Attendance (Student & Teacher)",
                    "Assessment (NAS / PARAKH / SLAS)",
                    "Administration & Infrastructure",
                    "Accreditation & Quality Assurance",
                    "Adaptive Learning & Remedial Nudges",
                    "AI & Predictive Insights",
                ],
                "timerSec": 60,
                "allowEdit": True,
            },
        },
        {
            "q_type": "multiple_choice",
            "prompt": "Which field-level challenges slow down data reliability at the block/cluster level?",
            "description": "Select up to 3 operational bottlenecks.",
            "config": {
                "options": [
                    "Intermittent rural network connectivity",
                    "Duplicate entry across portals",
                    "Teacher/headmaster training gaps",
                    "Delayed validation & audit checks",
                    "Unclear action workflows from alerts",
                ],
                "maxSelect": 3,
                "timerSec": 60,
                "allowEdit": True,
            },
        },
        {
            "q_type": "word_cloud",
            "prompt": "In 1–2 words, what defines a truly effective Vidya Samiksha Kendra?",
            "description": "English or Hindi words welcome (live animated word cloud).",
            "config": {"maxWords": 45, "profanityFilter": True, "timerSec": 60, "allowEdit": False},
        },
        {
            "q_type": "rating",
            "prompt": "How confident is your State team in using VSK insights for weekly block reviews?",
            "description": "1 = Just getting started · 5 = Fully embedded in weekly governance.",
            "config": {"scaleMax": 5, "lowLabel": "Getting Started", "highLabel": "Embedded Weekly", "timerSec": 45, "allowEdit": True},
        },
        {
            "q_type": "ranking",
            "prompt": "Rank these national consultation priorities from #1 (Highest) to #4 (Lowest):",
            "description": "Order items based on immediate 90-day impact.",
            "config": {
                "options": [
                    "Offline-first mobile data capture",
                    "Unified APIs & single-source UDISE+ sync",
                    "DIET/Block mentor action playbooks",
                    "DPDP privacy & role-based dashboards",
                ],
                "timerSec": 75,
                "allowEdit": True,
            },
        },
        {
            "q_type": "open_text",
            "prompt": "Share one concrete recommendation or field success story for National Consultation 2026:",
            "description": "Your input feeds the Collective Summary.",
            "config": {"maxLength": 280, "profanityFilter": True, "timerSec": 90, "allowEdit": True},
        },
    ]


async def insert_question(session_code: str, q_type: str, prompt: str, description: str, config: dict[str, Any], order_idx: int | None = None) -> dict[str, Any]:
    if order_idx is None:
        r = await db_one("SELECT COALESCE(MAX(order_index), -1) AS mx FROM pulse_questions WHERE session_code=?", session_code)
        order_idx = int(r["mx"]) + 1 if r else 0
    qid = "q_" + secrets.token_hex(5)
    now = time.time()
    await DB.execute(
        "INSERT INTO pulse_questions (id, session_code, order_index, q_type, prompt, description, config_json, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (qid, session_code, order_idx, q_type, prompt, description, json.dumps(config, ensure_ascii=False), "draft", now),
    )
    return await db_one("SELECT * FROM pulse_questions WHERE id=?", qid)  # type: ignore


async def aggregate_question_results(q_row: dict[str, Any], include_hidden: bool = False) -> dict[str, Any]:
    cfg = json.loads(q_row["config_json"])
    q_type = q_row["q_type"]
    qid = q_row["id"]
    rows_all = await db_rows(
        """
        SELECT r.*, p.display_name, p.state_ut, p.institution
        FROM pulse_responses r
        JOIN participants p ON p.id = r.participant_id
        WHERE r.question_id=?
        ORDER BY r.is_pinned DESC, r.created_at DESC
        """,
        qid,
    )
    accepted = [r for r in rows_all if not r["is_hidden"]]
    hidden_count = len(rows_all) - len(accepted)
    total = len(accepted)

    summary: dict[str, Any] = {
        "questionId": qid,
        "qType": q_type,
        "totalAccepted": total,
        "hiddenCount": hidden_count,
    }

    if q_type == "single_choice":
        options = cfg.get("options") or []
        counts = [0] * len(options)
        for r in accepted:
            pl = json.loads(r["payload_json"])
            idx = pl.get("choiceIndex")
            if isinstance(idx, int) and 0 <= idx < len(options):
                counts[idx] += 1
        summary["bars"] = [
            {
                "index": i,
                "label": opt,
                "count": counts[i],
                "pct": round((counts[i] / total) * 100, 1) if total else 0.0,
            }
            for i, opt in enumerate(options)
        ]

    elif q_type == "multiple_choice":
        options = cfg.get("options") or []
        counts = [0] * len(options)
        for r in accepted:
            pl = json.loads(r["payload_json"])
            for idx in set(pl.get("choiceIndices") or []):
                if isinstance(idx, int) and 0 <= idx < len(options):
                    counts[idx] += 1
        summary["bars"] = [
            {
                "index": i,
                "label": opt,
                "count": counts[i],
                "pct": round((counts[i] / total) * 100, 1) if total else 0.0,
            }
            for i, opt in enumerate(options)
        ]

    elif q_type == "yes_no":
        yes_lbl = cfg.get("yesLabel", "Yes")
        no_lbl = cfg.get("noLabel", "No")
        yes_cnt = 0
        no_cnt = 0
        for r in accepted:
            pl = json.loads(r["payload_json"])
            if pl.get("vote") == "yes":
                yes_cnt += 1
            elif pl.get("vote") == "no":
                no_cnt += 1
        summary["yes"] = {"label": yes_lbl, "count": yes_cnt, "pct": round((yes_cnt / total) * 100, 1) if total else 0.0}
        summary["no"] = {"label": no_lbl, "count": no_cnt, "pct": round((no_cnt / total) * 100, 1) if total else 0.0}

    elif q_type == "rating":
        scale_max = int(cfg.get("scaleMax", 5))
        buckets = [0] * scale_max
        val_sum = 0
        for r in accepted:
            pl = json.loads(r["payload_json"])
            v = pl.get("rating")
            if isinstance(v, int) and 1 <= v <= scale_max:
                buckets[v - 1] += 1
                val_sum += v
        summary["scaleMax"] = scale_max
        summary["average"] = round(val_sum / total, 2) if total else 0.0
        summary["buckets"] = [
            {"value": i + 1, "count": buckets[i], "pct": round((buckets[i] / total) * 100, 1) if total else 0.0}
            for i in range(scale_max)
        ]

    elif q_type == "ranking":
        options = cfg.get("options") or []
        n = len(options)
        borda = [0] * n
        pos_sum = [0] * n
        first_cnt = [0] * n
        for r in accepted:
            pl = json.loads(r["payload_json"])
            order = pl.get("order") or []
            for pos, opt_idx in enumerate(order):
                if isinstance(opt_idx, int) and 0 <= opt_idx < n:
                    borda[opt_idx] += max(0, n - pos)
                    pos_sum[opt_idx] += pos + 1
                    if pos == 0:
                        first_cnt[opt_idx] += 1
        ranked = [
            {
                "index": i,
                "label": options[i],
                "score": borda[i],
                "avgRank": round(pos_sum[i] / total, 2) if total else 0.0,
                "firstCount": first_cnt[i],
            }
            for i in range(n)
        ]
        ranked.sort(key=lambda x: (-x["score"], x["avgRank"]))
        summary["ranking"] = ranked

    elif q_type == "word_cloud":
        max_words = int(cfg.get("maxWords", 45))
        freq: dict[str, int] = defaultdict(int)
        display_form: dict[str, str] = {}
        for r in accepted:
            norm = r["normalized_text"]
            if not norm:
                continue
            freq[norm] += 1
            if norm not in display_form:
                pl = json.loads(r["payload_json"])
                display_form[norm] = str(pl.get("word") or norm).strip()[:48]
        sorted_words = sorted(freq.items(), key=lambda kv: (-kv[1], kv[0]))[:max_words]
        summary["words"] = [
            {"key": k, "text": display_form.get(k, k), "count": cnt}
            for k, cnt in sorted_words
        ]

    elif q_type == "open_text":
        cards = []
        for r in accepted[:120]:
            pl = json.loads(r["payload_json"])
            cards.append({
                "id": r["id"],
                "text": str(pl.get("text") or r["normalized_text"]),
                "stateUt": r["state_ut"],
                "isPinned": bool(r["is_pinned"]),
                "createdAt": r["created_at"],
            })
        summary["cards"] = cards

    if include_hidden:
        mod_list = []
        for r in rows_all[:200]:
            pl = json.loads(r["payload_json"])
            mod_list.append({
                "id": r["id"],
                "text": str(pl.get("text") or pl.get("word") or r["normalized_text"] or json.dumps(pl)),
                "participantName": r["display_name"],
                "stateUt": r["state_ut"],
                "isHidden": bool(r["is_hidden"]),
                "isPinned": bool(r["is_pinned"]),
                "createdAt": r["created_at"],
            })
        summary["moderationList"] = mod_list

    return summary


async def build_session_snapshot(
    code: str, view: str = "participant", participant_id: str = "",
    *, members: dict[str, dict[str, Any]] | None = None,
    responses: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    sess = await get_session(code)
    state = sess["state"]
    settings = sess["settings"]
    now = time.time()

    q_rows = await db_rows("SELECT * FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)
    questions_out = []
    active_q_row = None
    for qr in q_rows:
        q_item = {
            "id": qr["id"],
            "orderIndex": qr["order_index"],
            "qType": qr["q_type"],
            "prompt": qr["prompt"],
            "description": qr["description"],
            "config": json.loads(qr["config_json"]),
            "status": qr["status"],
        }
        if qr["id"] == state.get("active_q_id"):
            active_q_row = qr
        if view == "studio":
            q_item["responseCount"] = (await db_one(
                "SELECT COUNT(*) AS total FROM pulse_responses WHERE question_id=? AND is_hidden=0", qr["id"]
            ))["total"]
        questions_out.append(q_item)

    p_count = (await db_one("SELECT COUNT(*) AS total FROM participants WHERE session_code=?", code))["total"]
    ws_count = len(WS_HUB.get(code, {}))
    states_active = (await db_one(
        "SELECT COUNT(DISTINCT state_ut) AS total FROM participants WHERE session_code=? AND state_ut != ''", code
    ))["total"]

    # Auto-close check if timer elapsed and autoClose is set
    active_q_out = None
    active_results = None
    ai_report_out = None
    my_response = None

    if active_q_row:
        active_q_out = {
            "id": active_q_row["id"],
            "orderIndex": active_q_row["order_index"],
            "qType": active_q_row["q_type"],
            "prompt": active_q_row["prompt"],
            "description": active_q_row["description"],
            "config": json.loads(active_q_row["config_json"]),
            "status": active_q_row["status"],
        }
        show_results = (view == "studio") or bool(state.get("results_visible", True))
        if show_results:
            active_results = await aggregate_question_results(active_q_row, include_hidden=(view == "studio"))

        # Fetch AI report (studio gets draft or published; screen gets published only)
        if view == "studio":
            ai_row = await db_one(
                "SELECT * FROM pulse_ai_reports WHERE question_id=? ORDER BY created_at DESC LIMIT 1",
                active_q_row["id"],
            )
        else:
            ai_row = await db_one(
                "SELECT * FROM pulse_ai_reports WHERE question_id=? AND status='published' ORDER BY published_at DESC LIMIT 1",
                active_q_row["id"],
            )
        if ai_row:
            ai_report_out = {
                "id": ai_row["id"],
                "provider": ai_row["provider"],
                "status": ai_row["status"],
                "editedByMod": bool(ai_row["edited_by_mod"]),
                "report": json.loads(ai_row["report_json"]),
                "createdAt": ai_row["created_at"],
                "publishedAt": ai_row["published_at"],
            }

        if participant_id:
            mr = responses.get(participant_id) if responses is not None else await db_one(
                "SELECT id, payload_json, updated_at FROM pulse_responses WHERE question_id=? AND participant_id=?",
                active_q_row["id"],
                participant_id,
            )
            if mr:
                my_response = {
                    "id": mr["id"],
                    "payload": json.loads(mr["payload_json"]),
                    "updatedAt": mr["updated_at"],
                }

    me = None
    if participant_id:
        p_row = members.get(participant_id) if members is not None else await db_one(
            "SELECT id, display_name, state_ut, institution, role FROM participants WHERE id=? AND session_code=?",
            participant_id,
            code,
        )
        if p_row:
            me = {
                "id": p_row["id"],
                "displayName": p_row["display_name"],
                "stateUt": p_row["state_ut"],
                "institution": p_row["institution"],
                "role": p_row["role"],
            }

    return {
        "code": code,
        "eventId": sess["event_id"],
        "moduleType": sess["module_type"],
        "title": sess["title"],
        "isSimulation": bool(sess["is_simulation"]),
        "serverTime": now,
        "state": state,
        "settings": settings,
        "stats": {
            "participants": p_count,
            "connectedWs": ws_count,
            "uniqueStates": states_active,
            "totalQuestions": len(questions_out),
        },
        "questions": questions_out if view == "studio" else [],
        "activeQuestion": active_q_out,
        "results": active_results,
        "aiReport": ai_report_out,
        "me": me,
        "myResponse": my_response,
    }


async def broadcast_session(code: str) -> None:
    """Coalesced WebSocket broadcast so 200-1,000 rapid submissions don't serialize redundantly."""
    if DB.defer(lambda: broadcast_session(code)):
        return
    BROADCAST_DIRTY.add(code)
    if code in PENDING_BROADCAST and not PENDING_BROADCAST[code].done():
        return

    async def _flush() -> None:
        while code in BROADCAST_DIRTY:
            BROADCAST_DIRTY.discard(code)
            await asyncio.sleep(0.08)
            clients = list(WS_HUB.get(code, {}).values())
            if not clients:
                continue
            with DB.snapshot_reads():
                members = responses = None
                if any(cl["view"] == "participant" and cl["participant_id"] for cl in clients):
                    try:
                        current = await get_session(code)
                    except web.HTTPNotFound:
                        return
                    members = {
                        row["id"]: row for row in await db_rows(
                            "SELECT id, display_name, state_ut, institution, role FROM participants WHERE session_code=?", code
                        )
                    }
                    qid = current["state"].get("active_q_id")
                    responses = {
                        row["participant_id"]: row for row in await db_rows(
                            "SELECT participant_id, id, payload_json, updated_at FROM pulse_responses WHERE session_code=? AND question_id=?",
                            code, qid,
                        )
                    } if qid else {}
                cache: dict[tuple[str, str], str] = {}
                dead = []
                for cl in clients:
                    ws = cl["ws"]
                    if ws.closed:
                        dead.append(ws)
                        continue
                    v = cl["view"]
                    pid = cl["participant_id"] if v == "participant" else ""
                    ck = (v, pid)
                    if ck not in cache:
                        try:
                            snap = await build_session_snapshot(code, view=v, participant_id=pid, members=members, responses=responses)
                            cache[ck] = json.dumps({"type": "state", "data": snap}, ensure_ascii=False)
                        except web.HTTPNotFound:
                            return
                    try:
                        await ws.send_str(cache[ck])
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    WS_HUB[code].pop(id(ws), None)

    PENDING_BROADCAST[code] = asyncio.create_task(_flush())


async def timer_tick_loop() -> None:
    """Authoritative server timer watcher: pauses/closes expired active questions."""
    while True:
        await asyncio.sleep(0.5)
        now = time.time()
        for code, deadline in tuple(PULSE_DEADLINES.items()):
            if now < deadline:
                continue
            try:
                async with DB.write():
                    current = (await get_session(code))["state"]
                    if current.get("paused") or not current.get("timer_end") or now < float(current["timer_end"]):
                        await update_pulse_deadline(code, current)
                        continue
                    qid = current.get("active_q_id")
                    current["timer_end"] = 0
                    if qid:
                        await DB.execute("UPDATE pulse_questions SET status='closed' WHERE id=? AND status='active'", (qid,))
                    await save_session_state(code, current)
                    await broadcast_session(code)
            except web.HTTPNotFound:
                PULSE_DEADLINES.pop(code, None)
            except Exception:
                LOGGER.exception("Failed to advance Pulse timer")


# ---------------------------------------------------------------------------
# API Endpoints: Platform, Sessions, Questions, Responses, Moderation, AI, Export
# ---------------------------------------------------------------------------
async def api_healthz(req: web.Request) -> web.Response:
    if req.query.get("db") == "1":
        await db_one("SELECT 1")
    total_ws = sum(len(v) for v in WS_HUB.values())
    return web.json_response({
        "status": "ok",
        "service": "vsk-pulse-platform",
        "wsConnections": total_ws,
        "simEnabled": SIM_ENABLED,
        "database": "postgres" if DB.postgres_url else "sqlite",
    })


async def api_meta(req: web.Request) -> web.Response:
    return web.json_response({
        "platform": "VSK PLAY",
        "subtitle": "National Consultation 2026",
        "location": "Guwahati, Assam",
        "states": STATES_UTS,
        "simEnabled": SIM_ENABLED,
        "questionTypes": [
            {"type": "single_choice", "label": "Single Choice", "viz": "Animated Bar Chart"},
            {"type": "multiple_choice", "label": "Multiple Choice", "viz": "Multi-Response Distribution"},
            {"type": "word_cloud", "label": "Word Cloud", "viz": "Dynamic Frequency Word Cloud"},
            {"type": "open_text", "label": "Open-ended Text", "viz": "Animated Response Wall"},
            {"type": "rating", "label": "Rating Scale", "viz": "Average & Distribution"},
            {"type": "ranking", "label": "Priority Ranking", "viz": "Aggregated Borda Ranking"},
            {"type": "yes_no", "label": "Yes / No", "viz": "Percentage Distribution"},
        ],
    })


async def api_resolve_code(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    row = await db_one("SELECT code, module_type FROM sessions WHERE code=?", code)
    if row:
        return web.json_response({"found": True, "module": row["module_type"], "url": f"/pulse/join/{code}"})
    rt_row = await db_one("SELECT code FROM rt_sessions WHERE code=?", code)
    if rt_row:
        return web.json_response({"found": True, "module": "roundtable", "url": f"/rt/join/{code}"})
    pledge_row = await db_one("SELECT code FROM pledge_sessions WHERE code=?", code)
    if pledge_row:
        return web.json_response({"found": True, "module": "pledge", "url": f"/pledge/play/{code}"})
    # Also check standalone VSK Arcade instance without touching its codebase
    import urllib.request
    host = req.headers.get("Host", "127.0.0.1:8090")
    is_local = host.startswith("127.0.0.1") or host.startswith("localhost")
    arcade_base = f"http://{host.split(':')[0]}:8080" if is_local else "https://vskplay.onrender.com"
    try:
        with urllib.request.urlopen(f"{arcade_base}/api/{code}/state?view=play", timeout=2) as r:
            if r.status == 200:
                return web.json_response({"found": True, "module": "arcade", "url": f"{arcade_base}/?room={code}"})
    except Exception:
        pass
    return web.json_response({"found": False, "error": f"Session '{code}' not found."}, status=404)


async def api_list_sessions(req: web.Request) -> web.Response:
    require_moderator(req)
    sim_flag = 1 if req.query.get("sim") == "1" else 0
    rows_out = await db_rows(
        """
        SELECT s.code, s.title, s.module_type, s.is_simulation, s.created_at, s.updated_at, s.state_json,
               (SELECT COUNT(*) FROM participants p WHERE p.session_code = s.code) AS participants_count,
               (SELECT COUNT(*) FROM pulse_questions q WHERE q.session_code = s.code) AS questions_count
        FROM sessions s
        WHERE s.module_type='pulse' AND s.is_simulation=?
        ORDER BY s.updated_at DESC LIMIT 40
        """,
        sim_flag,
    )
    for r in rows_out:
        r["state"] = json.loads(r.pop("state_json"))
    return web.json_response({"sessions": rows_out})


async def api_delete_session(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    async with DB.write():
        for tbl in ("pulse_responses", "pulse_ai_reports", "pulse_questions", "participants"):
            await DB.execute(f"DELETE FROM {tbl} WHERE session_code=?", (code,))
        await DB.execute("DELETE FROM sessions WHERE code=?", (code,))
    return web.json_response({"ok": True, "deleted": code})


async def api_create_session(req: web.Request) -> web.Response:
    require_moderator(req)
    body = await req.json()
    is_sim = bool(body.get("isSimulation", False))
    if is_sim:
        require(SIM_ENABLED, "Simulation mode is disabled on this environment.", 403)
    title = sanitize_text(body.get("title") or "VSK National Consultation Session", 120)
    require(len(title) >= 2, "Session title is required.")
    settings = {
        "requireName": bool(body.get("requireName", False)),
        "requireDesignation": bool(body.get("requireDesignation", False)),
        "requireState": bool(body.get("requireState", True)),
        "allowEdit": bool(body.get("allowEdit", True)),
        "profanityFilter": bool(body.get("profanityFilter", True)),
    }
    code = secrets.token_hex(3).upper()
    now = time.time()
    state = {
        "active_q_id": "",
        "timer_end": 0,
        "paused": False,
        "paused_left": 0,
        "results_visible": True,
        "screen_mode": "lobby",
    }
    await DB.execute(
        "INSERT INTO sessions (code, event_id, module_type, title, state_json, settings_json, is_simulation, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (code, "evt-guwahati-2026", "pulse", title, json.dumps(state), json.dumps(settings), 1 if is_sim else 0, now, now),
    )

    # Hardcoded preset quizzes disabled — sessions start empty for user/doc-uploaded quizzes.

    await audit_log(code, "moderator", "mod", "session_created", {"title": title, "isSimulation": is_sim})
    return web.json_response({"code": code, "session": await build_session_snapshot(code, view="studio")})


async def api_rename_pulse_session(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    await get_session(code)
    body = await req.json()
    title = sanitize_text(body.get("title") or "", 120)
    require(len(title) >= 2, "Session title is required.")
    async with DB.write():
        await DB.execute("UPDATE sessions SET title=?, updated_at=? WHERE code=?", (title, time.time(), code))
    await broadcast_session(code)
    return web.json_response({"ok": True, "title": title})


def make_qr_svg(url: str) -> bytes:
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return buf.getvalue()


async def api_session_qr(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    await get_session(code)
    proto = req.headers.get("X-Forwarded-Proto", req.scheme)
    host = req.headers.get("Host", f"127.0.0.1:{PORT}")
    return web.Response(body=make_qr_svg(f"{proto}://{host}/pulse/join/{code}"), content_type="image/svg+xml")


async def api_session_state(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    view = req.query.get("view", "participant")
    if view == "studio":
        require_moderator(req)
    pid = req.headers.get("X-Participant") or req.query.get("pid") or ""
    return web.json_response(await build_session_snapshot(code, view=view, participant_id=pid))


async def api_join_session(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    body = await req.json()
    existing_id = sanitize_text(body.get("participantId") or "", 40)
    if existing_id:
        old = await db_one("SELECT * FROM participants WHERE id=? AND session_code=?", existing_id, code)
        if old:
            await DB.execute("UPDATE participants SET last_seen_at=? WHERE id=?", (time.time(), existing_id))
            return web.json_response({"participantId": existing_id, "reconnected": True})

    state_ut = sanitize_text(body.get("stateUt") or "", 64)
    display_name = sanitize_text(body.get("displayName") or "", 48) or (state_ut or "Delegate")
    institution = sanitize_text(body.get("institution") or "", 80)
    role = sanitize_text(body.get("role") or "Education Official", 48)
    if sess["settings"].get("requireState") and state_ut and state_ut not in STATES_UTS:
        # Allow custom institution/state if non-empty, or validate list when matches
        pass

    if (sess["settings"].get("requireName") or sess["settings"].get("requireDesignation")) and sess["settings"].get("consentEnabled", True):
        require(bool(body.get("consentAccepted")), "Please accept the DPDP consent notice to continue.")

    pid = "p_" + secrets.token_hex(6)
    now = time.time()
    await DB.execute(
        "INSERT INTO participants (id, session_code, display_name, state_ut, institution, role, is_simulation, connected_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (pid, code, display_name, state_ut, institution, role, sess["is_simulation"], now, now),
    )
    if (sess["settings"].get("requireName") or sess["settings"].get("requireDesignation")) and sess["settings"].get("consentEnabled", True):
        c_txt = str(sess["settings"].get("consentText") or "Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this National Consultation session.")
        await log_dpdp_consent("pulse", code, pid, state_ut, display_name, institution, c_txt)
    await broadcast_session(code)
    return web.json_response({"participantId": pid, "reconnected": False})


async def api_questions_crud(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to edit.", 403)
    body = await req.json()
    q_type = body.get("qType", "single_choice")
    require(
        q_type in ("single_choice", "multiple_choice", "word_cloud", "open_text", "rating", "ranking", "yes_no"),
        "Invalid question type.",
    )
    prompt = sanitize_text(body.get("prompt") or "", 280)
    require(len(prompt) >= 3, "Question prompt must be at least 3 characters.")
    desc = sanitize_text(body.get("description") or "", 280)
    cfg = body.get("config") or {}
    row = await insert_question(code, q_type, prompt, desc, cfg)
    await audit_log(code, "moderator", "mod", "question_created", {"qid": row["id"], "qType": q_type})
    await broadcast_session(code)
    return web.json_response({"question": row, "snapshot": await build_session_snapshot(code, view="studio")})


def _parse_text_quiz_pack(raw_text: str) -> list[dict[str, Any]]:
    """Parse structured Markdown/TXT/DOCX lines into presentation-grouped questions."""
    valid_types = {"single_choice", "multiple_choice", "word_cloud", "open_text", "rating", "ranking", "yes_no"}
    items: list[dict[str, Any]] = []
    cur_seg = "Presentation 1"
    cur_q: dict[str, Any] | None = None

    def flush_q() -> None:
        nonlocal cur_q
        if cur_q and cur_q.get("prompt"):
            if cur_q["qType"] in ("single_choice", "multiple_choice", "ranking") and not cur_q["config"].get("options"):
                cur_q["config"]["options"] = ["Option A", "Option B", "Option C"]
            items.append(cur_q)
        cur_q = None

    for raw_line in raw_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        # Presentation / Section header: "# Presentation 1", "## Session 2: AI", "[Presentation 3]"
        if line.startswith("#") or (line.startswith("[") and line.endswith("]")):
            flush_q()
            hdr = line.lstrip("#").strip().strip("[]").strip()
            if hdr:
                cur_seg = hdr[:60]
            continue
        if line.lower().startswith("presentation:") or line.lower().startswith("segment:"):
            flush_q()
            cur_seg = line.split(":", 1)[1].strip()[:60] or cur_seg
            continue

        # New question: "Q: ..." or "Q1: ..." or "1. ..."
        q_match = re.match(r"^(?:Q\d*\s*[:.\-]\s*|\d+[.)]\s+)(.+)$", line, re.IGNORECASE)
        if q_match:
            flush_q()
            cur_q = {
                "qType": "single_choice",
                "prompt": q_match.group(1).strip()[:280],
                "description": "",
                "config": {"segment": cur_seg, "options": []},
            }
            continue

        if cur_q is None:
            continue

        low = line.lower()
        if low.startswith("type:"):
            qt = line.split(":", 1)[1].strip().lower().replace(" ", "_")
            if qt in valid_types:
                cur_q["qType"] = qt
        elif low.startswith("desc:") or low.startswith("description:"):
            cur_q["description"] = line.split(":", 1)[1].strip()[:280]
        elif low.startswith("timer:"):
            try:
                cur_q["config"]["timerSec"] = max(0, min(600, int(re.sub(r"\D", "", line.split(":", 1)[1]) or 0)))
            except ValueError:
                pass
        elif low.startswith("options:"):
            opts = [o.strip() for o in re.split(r"[|;,]", line.split(":", 1)[1]) if o.strip()]
            cur_q["config"]["options"].extend(opts)
        elif re.match(r"^(?:[-*•]|[A-Da-d][.)])\s+(.+)$", line):
            opt = re.sub(r"^(?:[-*•]|[A-Da-d][.)])\s+", "", line).strip()
            if opt:
                cur_q["config"]["options"].append(opt)

    flush_q()
    return items


async def api_import_questions(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to import.", 403)

    replace_existing = False
    parsed_items: list[dict[str, Any]] = []
    valid_types = {"single_choice", "multiple_choice", "word_cloud", "open_text", "rating", "ranking", "yes_no"}

    ctype = (req.content_type or "").lower()
    if "multipart/form-data" in ctype:
        post = await req.post()
        replace_existing = str(post.get("replaceExisting") or "").strip().lower() in ("1", "true", "yes")
        file_field = post.get("file")
        require(file_field is not None and hasattr(file_field, "file"), "No file uploaded.")
        filename = (getattr(file_field, "filename", "") or "").lower()
        file_bytes = file_field.file.read()

        require(len(file_bytes) > 0, "Uploaded file is empty.")
        if filename.endswith(".json"):
            data = json.loads(file_bytes.decode("utf-8"))
        elif filename.endswith(".docx"):
            import docx
            doc = docx.Document(io.BytesIO(file_bytes))
            raw_text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
            parsed_items = _parse_text_quiz_pack(raw_text)
            data = None
        else:
            parsed_items = _parse_text_quiz_pack(file_bytes.decode("utf-8", errors="replace"))
            data = None
    else:
        data = await req.json()
        replace_existing = bool(data.get("replaceExisting", False))
        if isinstance(data.get("fileBase64"), str):
            import base64
            file_bytes = base64.b64decode(data["fileBase64"])
            filename = str(data.get("filename") or "").lower()
            if filename.endswith(".json"):
                data = json.loads(file_bytes.decode("utf-8"))
            elif filename.endswith(".docx"):
                import docx
                doc = docx.Document(io.BytesIO(file_bytes))
                raw_text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
                parsed_items = _parse_text_quiz_pack(raw_text)
                data = None
            else:
                parsed_items = _parse_text_quiz_pack(file_bytes.decode("utf-8", errors="replace"))
                data = None
        elif isinstance(data.get("rawText"), str):
            parsed_items = _parse_text_quiz_pack(data["rawText"])
            data = None

    if data is not None:
        if isinstance(data.get("presentations"), list):
            for pres in data["presentations"]:
                seg = sanitize_text(pres.get("name") or pres.get("title") or "Presentation 1", 60)
                for q in pres.get("questions") or []:
                    qt = str(q.get("qType") or q.get("type") or "single_choice").lower()
                    if qt not in valid_types:
                        qt = "single_choice"
                    cfg = dict(q.get("config") or {})
                    if q.get("options") and not cfg.get("options"):
                        cfg["options"] = [str(o) for o in q["options"]]
                    if q.get("timerSec") is not None:
                        cfg["timerSec"] = int(q["timerSec"])
                    cfg["segment"] = seg
                    parsed_items.append({
                        "qType": qt,
                        "prompt": sanitize_text(q.get("prompt") or q.get("question") or "", 280),
                        "description": sanitize_text(q.get("description") or "", 280),
                        "config": cfg,
                    })
        elif isinstance(data.get("questions"), list):
            for q in data["questions"]:
                qt = str(q.get("qType") or q.get("type") or "single_choice").lower()
                if qt not in valid_types:
                    qt = "single_choice"
                cfg = dict(q.get("config") or {})
                if q.get("segment") and not cfg.get("segment"):
                    cfg["segment"] = sanitize_text(q["segment"], 60)
                if q.get("options") and not cfg.get("options"):
                    cfg["options"] = [str(o) for o in q["options"]]
                parsed_items.append({
                    "qType": qt,
                    "prompt": sanitize_text(q.get("prompt") or q.get("question") or "", 280),
                    "description": sanitize_text(q.get("description") or "", 280),
                    "config": cfg,
                })

    parsed_items = [it for it in parsed_items if len(it.get("prompt") or "") >= 3]
    require(len(parsed_items) > 0, "No valid questions found in the uploaded document.")

    if replace_existing:
        await DB.execute("DELETE FROM pulse_questions WHERE session_code=?", (code,))
        sess = await get_session(code)
        sess["state"]["active_q_id"] = ""
        sess["state"]["screen_mode"] = "lobby"
        await save_session_state(code, sess["state"])

    for it in parsed_items:
        await insert_question(code, it["qType"], it["prompt"], it.get("description", ""), it.get("config", {}))

    await audit_log(code, "moderator", "mod", "questions_imported", {"count": len(parsed_items), "replace": replace_existing})
    await broadcast_session(code)
    return web.json_response({"ok": True, "imported": len(parsed_items), "snapshot": await build_session_snapshot(code, view="studio")})


async def api_rename_segment(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to rename.", 403)
    body = await req.json()
    old_name = str(body.get("oldName") or "").strip()
    new_name = sanitize_text(body.get("newName") or "", 60)
    require(bool(old_name) and len(new_name) >= 2, "Valid presentation name is required.")

    q_rows = await db_rows("SELECT id, config_json FROM pulse_questions WHERE session_code=?", code)
    updated = 0
    for qr in q_rows:
        cfg = json.loads(qr["config_json"] or "{}")
        if (cfg.get("segment") or "General") == old_name:
            cfg["segment"] = new_name
            await DB.execute("UPDATE pulse_questions SET config_json=? WHERE id=?", (json.dumps(cfg), qr["id"]))
            updated += 1

    await audit_log(code, "moderator", "mod", "segment_renamed", {"old": old_name, "new": new_name, "count": updated})
    await broadcast_session(code)
    return web.json_response({"ok": True, "updated": updated, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_reorder_segments(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to reorder.", 403)
    body = await req.json()
    order = [str(x) for x in (body.get("order") or [])]
    q_rows = await db_rows("SELECT id, config_json, order_index FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)
    rank_map = {name: i for i, name in enumerate(order)}
    sorted_rows = sorted(
        q_rows,
        key=lambda r: (
            rank_map.get(json.loads(r["config_json"] or "{}").get("segment") or "General", len(order)),
            int(r["order_index"]),
        ),
    )
    for new_idx, qr in enumerate(sorted_rows):
        await DB.execute("UPDATE pulse_questions SET order_index=? WHERE id=?", (new_idx, qr["id"]))
    await audit_log(code, "moderator", "mod", "segments_reordered", {"order": order})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_delete_segment(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to delete.", 403)
    body = await req.json()
    seg_name = str(body.get("name") or "").strip()
    require(bool(seg_name), "Presentation name is required.")
    q_rows = await db_rows("SELECT id, config_json FROM pulse_questions WHERE session_code=?", code)
    del_ids = [qr["id"] for qr in q_rows if (json.loads(qr["config_json"] or "{}").get("segment") or "General") == seg_name]
    for qid in del_ids:
        await DB.execute("DELETE FROM pulse_questions WHERE id=?", (qid,))
        if sess["state"].get("active_q_id") == qid:
            sess["state"]["active_q_id"] = ""
            sess["state"]["timer_end"] = 0
            sess["state"]["screen_mode"] = "lobby"
    await save_session_state(code, sess["state"])
    await audit_log(code, "moderator", "mod", "segment_deleted", {"name": seg_name, "count": len(del_ids)})
    await broadcast_session(code)
    return web.json_response({"ok": True, "deleted": len(del_ids), "snapshot": await build_session_snapshot(code, view="studio")})


async def api_question_item(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to edit.", 403)
    existing = await db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(existing is not None, "Question not found.", 404)

    if req.method == "DELETE":
        await DB.execute("DELETE FROM pulse_questions WHERE id=?", (qid,))
        sess = await get_session(code)
        if sess["state"].get("active_q_id") == qid:
            sess["state"]["active_q_id"] = ""
            sess["state"]["timer_end"] = 0
            sess["state"]["screen_mode"] = "lobby"
            await save_session_state(code, sess["state"])
        await audit_log(code, "moderator", "mod", "question_deleted", {"qid": qid})
        await broadcast_session(code)
        return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})

    body = await req.json()
    q_type = body.get("qType", existing["q_type"])
    prompt = sanitize_text(body.get("prompt") or existing["prompt"], 280)
    desc = sanitize_text(body.get("description") if "description" in body else existing["description"], 280)
    cfg = body.get("config") if "config" in body else json.loads(existing["config_json"])
    await DB.execute(
        "UPDATE pulse_questions SET q_type=?, prompt=?, description=?, config_json=? WHERE id=?",
        (q_type, prompt, desc, json.dumps(cfg, ensure_ascii=False), qid),
    )
    await audit_log(code, "moderator", "mod", "question_updated", {"qid": qid})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_question_duplicate(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to edit.", 403)
    q = await db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(q is not None, "Question not found.", 404)
    new_q = await insert_question(code, q["q_type"], f"{q['prompt']} (Copy)", q["description"], json.loads(q["config_json"]))
    await audit_log(code, "moderator", "mod", "question_duplicated", {"src": qid, "dst": new_q["id"]})
    await broadcast_session(code)
    return web.json_response({"question": new_q, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_questions_reorder(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    require(not bool(sess["state"].get("questions_locked", False)), "Questions are locked. Unlock first to reorder.", 403)
    body = await req.json()
    ids = body.get("orderIds") or []
    for idx, qid in enumerate(ids):
        await DB.execute("UPDATE pulse_questions SET order_index=? WHERE id=? AND session_code=?", (idx, qid, code))
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_session_control(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    st = sess["state"]
    body = await req.json()
    act = body.get("act")
    now = time.time()
    q_list = await db_rows("SELECT * FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)

    if act in ("activate", "reopen"):
        qid = body.get("questionId") or st.get("active_q_id") or (q_list[0]["id"] if q_list else "")
        q = await db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
        require(q is not None, "Question not found.", 404)
        cfg = json.loads(q["config_json"])
        dur = int(body.get("timerSec") or cfg.get("timerSec") or 60)
        await DB.execute("UPDATE pulse_questions SET status='closed' WHERE session_code=? AND status='active' AND id!=?", (code, qid))
        await DB.execute("UPDATE pulse_questions SET status='active' WHERE id=?", (qid,))
        st["active_q_id"] = qid
        st["paused"] = False
        st["paused_left"] = 0
        st["timer_end"] = now + dur if dur > 0 else 0
        st["screen_mode"] = body.get("screenMode", "question")

    elif act == "pause":
        if not st.get("paused"):
            st["paused"] = True
            st["paused_left"] = max(0.0, float(st.get("timer_end") or 0) - now) if st.get("timer_end") else 0
            if st.get("active_q_id"):
                await DB.execute("UPDATE pulse_questions SET status='paused' WHERE id=?", (st["active_q_id"],))

    elif act == "resume":
        if st.get("paused"):
            st["paused"] = False
            left = float(st.get("paused_left") or 0)
            st["timer_end"] = now + left if left > 0 else 0
            st["paused_left"] = 0
            if st.get("active_q_id"):
                await DB.execute("UPDATE pulse_questions SET status='active' WHERE id=?", (st["active_q_id"],))

    elif act == "extend_timer":
        add_s = int(body.get("seconds", 15))
        if st.get("paused"):
            st["paused_left"] = float(st.get("paused_left") or 0) + add_s
        elif st.get("timer_end"):
            st["timer_end"] = float(st["timer_end"]) + add_s
        else:
            st["timer_end"] = now + add_s

    elif act == "close":
        st["timer_end"] = 0
        st["paused"] = False
        if st.get("active_q_id"):
            await DB.execute("UPDATE pulse_questions SET status='closed' WHERE id=?", (st["active_q_id"],))

    elif act in ("next", "prev"):
        require(len(q_list) > 0, "No questions in this session.")
        cur_id = st.get("active_q_id")
        cur_idx = next((i for i, x in enumerate(q_list) if x["id"] == cur_id), -1)
        nxt_idx = min(len(q_list) - 1, cur_idx + 1) if act == "next" else max(0, cur_idx - 1)
        nxt = q_list[nxt_idx]
        cfg = json.loads(nxt["config_json"])
        dur = int(cfg.get("timerSec") or 60)
        await DB.execute("UPDATE pulse_questions SET status='closed' WHERE session_code=? AND status='active'", (code,))
        await DB.execute("UPDATE pulse_questions SET status='active' WHERE id=?", (nxt["id"],))
        st["active_q_id"] = nxt["id"]
        st["paused"] = False
        st["paused_left"] = 0
        st["timer_end"] = now + dur if dur > 0 else 0
        st["screen_mode"] = "question"

    elif act == "toggle_results":
        st["results_visible"] = not bool(st.get("results_visible", True))

    elif act == "toggle_lock":
        st["questions_locked"] = not bool(st.get("questions_locked", False))

    elif act == "toggle_require_name":
        settings = dict(sess.get("settings") or {})
        next_val = not bool(settings.get("requireName", False))
        settings["requireName"] = next_val
        if next_val and "consentEnabled" not in settings:
            settings["consentEnabled"] = True
        async with DB.write():
            await DB.execute("UPDATE sessions SET settings_json=? WHERE code=?", (json.dumps(settings), code))

    elif act == "toggle_require_designation":
        settings = dict(sess.get("settings") or {})
        next_val = not bool(settings.get("requireDesignation", False))
        settings["requireDesignation"] = next_val
        if next_val and "consentEnabled" not in settings:
            settings["consentEnabled"] = True
        async with DB.write():
            await DB.execute("UPDATE sessions SET settings_json=? WHERE code=?", (json.dumps(settings), code))

    elif act == "toggle_consent":
        settings = dict(sess.get("settings") or {})
        settings["consentEnabled"] = not bool(settings.get("consentEnabled", True))
        async with DB.write():
            await DB.execute("UPDATE sessions SET settings_json=? WHERE code=?", (json.dumps(settings), code))

    elif act == "set_consent_text":
        settings = dict(sess.get("settings") or {})
        settings["consentText"] = sanitize_text(body.get("consentText") or "", 600)
        async with DB.write():
            await DB.execute("UPDATE sessions SET settings_json=? WHERE code=?", (json.dumps(settings), code))

    elif act == "screen_mode":
        mode = body.get("mode", "question")
        require(mode in ("lobby", "question", "results", "ai_conclusion"), "Invalid screen mode.")
        st["screen_mode"] = mode

    else:
        fail(f"Unsupported control action: {act}")

    await save_session_state(code, st)
    await audit_log(code, "moderator", "mod", f"control:{act}", {"activeQ": st.get("active_q_id")})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_submit_response(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    sess = await get_session(code)
    pid = req.headers.get("X-Participant") or ""
    require(bool(pid), "Join session before submitting.")
    p = await db_one("SELECT * FROM participants WHERE id=? AND session_code=?", pid, code)
    require(p is not None, "Participant not found in this session.")

    if not req.headers.get("X-Sim-Client"):
        check_rate_limit(f"part:{pid}", limit=40, window_s=60.0)

    body = await req.json()
    qid = body.get("questionId") or sess["state"].get("active_q_id")
    q = await db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(q is not None, "Question not found.")
    require(q["status"] == "active", "This question is currently closed or paused.")

    cfg = json.loads(q["config_json"])
    q_type = q["q_type"]
    raw_payload = body.get("payload") or {}
    clean_payload: dict[str, Any] = {}
    norm_text = ""

    if q_type == "single_choice":
        opts = cfg.get("options") or []
        idx = int(raw_payload.get("choiceIndex", -1))
        require(0 <= idx < len(opts), "Select a valid option.")
        clean_payload = {"choiceIndex": idx, "choice": opts[idx]}
        norm_text = opts[idx]

    elif q_type == "multiple_choice":
        opts = cfg.get("options") or []
        max_sel = int(cfg.get("maxSelect", len(opts)))
        idxs = [int(x) for x in (raw_payload.get("choiceIndices") or []) if isinstance(x, int) and 0 <= x < len(opts)]
        idxs = list(dict.fromkeys(idxs))[:max_sel]
        require(len(idxs) >= 1, "Select at least one option.")
        clean_payload = {"choiceIndices": idxs, "choices": [opts[i] for i in idxs]}
        norm_text = ", ".join(opts[i] for i in idxs)

    elif q_type == "yes_no":
        vote = str(raw_payload.get("vote", "")).lower()
        require(vote in ("yes", "no"), "Vote must be yes or no.")
        clean_payload = {"vote": vote}
        norm_text = vote

    elif q_type == "rating":
        scale_max = int(cfg.get("scaleMax", 5))
        rating = int(raw_payload.get("rating", 0))
        require(1 <= rating <= scale_max, f"Rating must be between 1 and {scale_max}.")
        clean_payload = {"rating": rating}
        norm_text = f"Rating {rating}/{scale_max}"

    elif q_type == "ranking":
        opts = cfg.get("options") or []
        order = [int(x) for x in (raw_payload.get("order") or []) if isinstance(x, int) and 0 <= x < len(opts)]
        require(len(order) == len(opts) and len(set(order)) == len(opts), "Rank all options once.")
        clean_payload = {"order": order, "labels": [opts[i] for i in order]}
        norm_text = " > ".join(opts[i] for i in order)

    elif q_type == "word_cloud":
        raw_word = sanitize_text(raw_payload.get("word") or "", 64)
        require(len(raw_word) >= 1, "Enter a word or short phrase.")
        if cfg.get("profanityFilter", True) and sess["settings"].get("profanityFilter", True):
            require(not contains_profanity(raw_word), "Response blocked by workshop content filter.")
        norm_text = normalize_word_entry(raw_word)
        require(len(norm_text) >= 1, "Enter a valid word.")
        clean_payload = {"word": raw_word}

    elif q_type == "open_text":
        max_len = int(cfg.get("maxLength", 280))
        raw_txt = sanitize_text(raw_payload.get("text") or "", max_len)
        require(len(raw_txt) >= 3, "Please enter a response of at least 3 characters.")
        if cfg.get("profanityFilter", True) and sess["settings"].get("profanityFilter", True):
            require(not contains_profanity(raw_txt), "Response blocked by workshop content filter.")
        norm_text = raw_txt
        clean_payload = {"text": raw_txt}

    existing = await db_one("SELECT id FROM pulse_responses WHERE question_id=? AND participant_id=?", qid, pid)
    now = time.time()
    allow_edit = bool(cfg.get("allowEdit", sess["settings"].get("allowEdit", True)))

    if existing:
        require(allow_edit, "Duplicate submission prevented for this question.")
        await DB.execute(
            "UPDATE pulse_responses SET payload_json=?, normalized_text=?, updated_at=? WHERE id=?",
            (json.dumps(clean_payload, ensure_ascii=False), norm_text, now, existing["id"]),
        )
        rid = existing["id"]
    else:
        rid = "r_" + secrets.token_hex(6)
        await DB.execute(
            "INSERT INTO pulse_responses (id, session_code, question_id, participant_id, payload_json, normalized_text, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
            (rid, code, qid, pid, json.dumps(clean_payload, ensure_ascii=False), norm_text, now, now),
        )
    await DB.execute("UPDATE participants SET last_seen_at=? WHERE id=?", (now, pid))

    await broadcast_session(code)
    return web.json_response({"ok": True, "responseId": rid, "edited": bool(existing)})


async def api_moderate_response(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    rid = req.match_info["rid"]
    body = await req.json()
    r = await db_one("SELECT * FROM pulse_responses WHERE id=? AND session_code=?", rid, code)
    require(r is not None, "Response not found.", 404)
    hidden = 1 if body.get("hidden", r["is_hidden"]) else 0
    pinned = 1 if body.get("pinned", r["is_pinned"]) else 0
    await DB.execute("UPDATE pulse_responses SET is_hidden=?, is_pinned=? WHERE id=?", (hidden, pinned, rid))
    await audit_log(code, "moderator", "mod", "moderate_response", {"rid": rid, "hidden": bool(hidden), "pinned": bool(pinned)})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_ai_generate(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    q = await db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(q is not None, "Question not found.", 404)

    rows_acc = await db_rows(
        "SELECT id, payload_json, normalized_text FROM pulse_responses WHERE question_id=? AND is_hidden=0 ORDER BY created_at ASC",
        qid,
    )
    formatted = [
        {"id": r["id"], "normalized_text": r["normalized_text"], "payload": json.loads(r["payload_json"])}
        for r in rows_acc
    ]
    provider, report = synthesize_responses(q["prompt"], q["q_type"], formatted)
    ai_id = "ai_" + secrets.token_hex(5)
    now = time.time()
    await DB.execute(
        "INSERT INTO pulse_ai_reports (id, session_code, question_id, provider, status, report_json, edited_by_mod, created_at) VALUES (?,?,?,?,?,?,?,?)",
        (ai_id, code, qid, provider, "draft", json.dumps(report, ensure_ascii=False), 0, now),
    )
    await audit_log(code, "moderator", "mod", "ai_generated", {"qid": qid, "aiId": ai_id, "provider": provider, "count": len(formatted)})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_ai_update(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    body = await req.json()
    ai_row = await db_one("SELECT * FROM pulse_ai_reports WHERE question_id=? AND session_code=? ORDER BY created_at DESC LIMIT 1", qid, code)
    require(ai_row is not None, "Generate an AI draft first.", 404)

    rep = json.loads(ai_row["report_json"])
    if "consolidatedConclusion" in body:
        rep["consolidatedConclusion"] = sanitize_text(body["consolidatedConclusion"], 1500)
    if "actionableRecommendations" in body and isinstance(body["actionableRecommendations"], list):
        rep["actionableRecommendations"] = [sanitize_text(x, 300) for x in body["actionableRecommendations"] if str(x).strip()]
    await DB.execute(
        "UPDATE pulse_ai_reports SET report_json=?, edited_by_mod=1 WHERE id=?",
        (json.dumps(rep, ensure_ascii=False), ai_row["id"]),
    )
    await audit_log(code, "moderator", "mod", "ai_edited", {"qid": qid, "aiId": ai_row["id"]})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_ai_publish(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    sess = await get_session(code)
    ai_row = await db_one("SELECT * FROM pulse_ai_reports WHERE question_id=? AND session_code=? ORDER BY created_at DESC LIMIT 1", qid, code)
    require(ai_row is not None, "Generate an AI draft before publishing.", 404)

    now = time.time()
    await DB.execute("UPDATE pulse_ai_reports SET status='published', published_at=? WHERE id=?", (now, ai_row["id"]))
    sess["state"]["screen_mode"] = "ai_conclusion"
    sess["state"]["active_q_id"] = qid
    await save_session_state(code, sess["state"])
    await audit_log(code, "moderator", "mod", "ai_published", {"qid": qid, "aiId": ai_row["id"]})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": await build_session_snapshot(code, view="studio")})


async def api_export(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    fmt = req.query.get("format", "json").lower()
    sess = await get_session(code)
    q_rows = await db_rows("SELECT * FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)
    p_rows = await db_rows("SELECT id, display_name, state_ut, institution, role, connected_at FROM participants WHERE session_code=?", code)

    questions_summary = []
    responses_flat = []
    for qr in q_rows:
        agg = await aggregate_question_results(qr, include_hidden=True)
        ai_row = await db_one("SELECT status, provider, report_json FROM pulse_ai_reports WHERE question_id=? ORDER BY created_at DESC LIMIT 1", qr["id"])
        questions_summary.append({
            "order": qr["order_index"] + 1,
            "type": qr["q_type"],
            "prompt": qr["prompt"],
            "accepted": agg["totalAccepted"],
            "hidden": agg["hiddenCount"],
            "aiStatus": ai_row["status"] if ai_row else "none",
            "aiConclusion": json.loads(ai_row["report_json"]).get("consolidatedConclusion", "") if ai_row else "",
        })
        all_resps = await db_rows(
            "SELECT r.*, p.state_ut, p.display_name FROM pulse_responses r LEFT JOIN participants p ON r.participant_id=p.id WHERE r.question_id=? ORDER BY r.created_at ASC",
            qr["id"],
        )
        for r in all_resps:
            pl = json.loads(r["payload_json"])
            resp_text = str(pl.get("text") or pl.get("word") or r["normalized_text"] or json.dumps(pl))
            responses_flat.append({
                "question": qr["prompt"],
                "type": qr["q_type"],
                "stateUt": r["state_ut"] or "",
                "text": resp_text,
                "hidden": bool(r["is_hidden"]),
            })

    data = {
        "Session": [{"code": code, "title": sess["title"], "participants": len(p_rows)}],
        "Questions": questions_summary,
        "Responses": responses_flat,
    }
    await audit_log(code, "moderator", "mod", "export_report", {"format": fmt})

    out = io.BytesIO()
    if fmt == "json":
        out.write(json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"))
    elif fmt == "csv":
        s = io.StringIO()
        w = csv.writer(s)
        w.writerow(["Section", "Row", "Field", "Value"])
        for sec, rs in data.items():
            for i, row in enumerate(rs, 1):
                for k, v in row.items():
                    w.writerow([sec, i, k, clean_csv_cell(v)])
        out.write(s.getvalue().encode("utf-8-sig"))
    elif fmt == "xlsx":
        wb = Workbook()
        wb.remove(wb.active)
        for sec, rs in data.items():
            ws = wb.create_sheet(sec[:31])
            if rs:
                ws.append(list(rs[0].keys()))
                for row in rs:
                    ws.append([clean_csv_cell(v) for v in row.values()])
        wb.save(out)
    elif fmt == "pdf":
        styles = getSampleStyleSheet()
        story = [Paragraph(f"VSK Pulse — National Consultation 2026 ({code})", styles["Title"])]
        for sec, rs in data.items():
            story.append(Paragraph(sec, styles["Heading2"]))
            for row in rs:
                line = " | ".join(f"{k}: {v}" for k, v in row.items())
                story.extend([Paragraph(xml_escape(line), styles["BodyText"]), Spacer(1, 4)])
        SimpleDocTemplate(out).build(story)
    else:
        fail("Unsupported format (use json, csv, xlsx, pdf).")

    return web.Response(
        body=out.getvalue(),
        headers={"Content-Disposition": f"attachment; filename=VSK-PULSE-{code}.{fmt}"},
    )


async def api_admin_purge(req: web.Request) -> web.Response:
    require_moderator(req)
    body = await req.json()
    days = int(body.get("olderThanDays", RETENTION_DAYS))
    sim_only = bool(body.get("simulationsOnly", False))
    cutoff = time.time() - days * 86400
    if sim_only:
        cur = await DB.execute("DELETE FROM sessions WHERE is_simulation=1")
    else:
        cur = await DB.execute("DELETE FROM sessions WHERE created_at < ?", (cutoff,))
    deleted = cur
    await audit_log("", "moderator", "mod", "retention_purge", {"deleted": deleted, "simOnly": sim_only})
    return web.json_response({"ok": True, "deletedSessions": deleted})


# ---------------------------------------------------------------------------
# Dev Simulation Trigger Endpoint (Strictly Isolated & Gated)
# ---------------------------------------------------------------------------
async def api_sim_run(req: web.Request) -> web.Response:
    require(SIM_ENABLED, "Simulation Lab is disabled on this environment.", 403)
    require_moderator(req)
    body = await req.json()
    count = max(1, min(1000, int(body.get("participants", 50))))
    from sim_runner import run_load_simulation

    base_url = f"http://127.0.0.1:{PORT}"
    metrics = await run_load_simulation(base_url, MOD_KEY, count=count)
    return web.json_response({"ok": True, "metrics": metrics})


# ---------------------------------------------------------------------------
# WebSocket Handler
# ---------------------------------------------------------------------------
async def ws_handler(req: web.Request) -> web.WebSocketResponse:
    code = req.match_info["code"].upper()
    await get_session(code)
    view = req.query.get("view", "participant")
    pid = req.query.get("pid", "")
    if view == "studio":
        require_moderator(req)

    ws = web.WebSocketResponse(heartbeat=25.0)
    await ws.prepare(req)
    WS_HUB[code][id(ws)] = {"ws": ws, "view": view, "participant_id": pid}
    try:
        snap = await build_session_snapshot(code, view=view, participant_id=pid if view == "participant" else "")
        await ws.send_str(json.dumps({"type": "state", "data": snap}, ensure_ascii=False))
        async for msg in ws:
            if msg.type == WSMsgType.TEXT and msg.data == "ping":
                await ws.send_str('{"type":"pong"}')
            elif msg.type == WSMsgType.ERROR:
                break
    finally:
        WS_HUB[code].pop(id(ws), None)
    return ws


async def spa_index(req: web.Request) -> web.Response:
    return web.FileResponse(STATIC_DIR / "index.html")


async def on_startup(app: web.Application) -> None:
    if os.getenv("RENDER") == "true" and not DB.postgres_url:
        raise RuntimeError("VSK_DATABASE_URL is required on Render.")
    if DB.postgres_url:
        from psycopg import AsyncConnection
        async with await AsyncConnection.connect(DB.postgres_url, connect_timeout=10, autocommit=True) as conn:
            cur = await conn.execute(
                "SELECT data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='events' AND column_name='id'"
            )
            row = await cur.fetchone()
            if row and row[0] != "text":
                await conn.execute("DROP TABLE IF EXISTS public.events CASCADE")
        await migrate_postgres(DB.postgres_url)
    await DB.open()
    async with DB.write():
        await seed_default_event()
    for row in await db_rows("SELECT code, state_json FROM sessions WHERE module_type='pulse'"):
        await update_pulse_deadline(row["code"], json.loads(row["state_json"]))
    await app["rt_restore_timers"]()
    app["ticker"] = asyncio.create_task(timer_tick_loop())
    if "rt_timer_tick" in app:
        app["rt_ticker"] = asyncio.create_task(app["rt_timer_tick"]())


async def on_cleanup(app: web.Application) -> None:
    tasks = [
        *(app[key] for key in ("ticker", "rt_ticker") if key in app),
        *PENDING_BROADCAST.values(),
        *app.get("rt_background_tasks", ()),
    ]
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    await DB.close()


async def _create_pulse_session_from_rt(title: str, qs: list[dict[str, Any]], is_sim: bool = False) -> str:
    code = secrets.token_hex(3).upper()
    now = time.time()
    settings = {"requireName": False, "profanityFilter": True, "allowEdit": True}
    state = {"active_q_id": "", "paused": False, "paused_left": 0, "timer_end": 0, "results_visible": True, "screen_mode": "lobby"}
    await DB.execute(
        "INSERT INTO sessions (code, event_id, module_type, title, state_json, settings_json, is_simulation, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (code, "evt-guwahati-2026", "pulse", title, json.dumps(state), json.dumps(settings), 1 if is_sim else 0, now, now),
    )
    for idx, q in enumerate(qs):
        await insert_question(code, q["qType"], q["prompt"], q.get("description", ""), q.get("config", {}), order_idx=idx)
    return code


def create_app() -> web.Application:
    app = web.Application(middlewares=[security_middleware], client_max_size=150 * 1024 * 1024)
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)

    app.router.add_get("/", spa_index)
    app.router.add_get("/pulse", spa_index)
    app.router.add_get("/pulse/studio", spa_index)
    app.router.add_get("/pulse/studio/{code}", spa_index)
    app.router.add_get("/pulse/join", spa_index)
    app.router.add_get("/pulse/join/{code}", spa_index)
    app.router.add_get("/pulse/screen", spa_index)
    app.router.add_get("/pulse/screen/{code}", spa_index)
    app.router.add_get("/pulse/sim", spa_index)

    app.router.add_get("/healthz", api_healthz)
    app.router.add_get("/api/meta", api_meta)
    app.router.add_get("/api/resolve/{code}", api_resolve_code)
    app.router.add_get("/api/pulse/sessions", api_list_sessions)
    app.router.add_post("/api/pulse/sessions", api_create_session)
    app.router.add_post("/api/pulse/sessions/{code}/rename", api_rename_pulse_session)
    app.router.add_delete("/api/pulse/sessions/{code}", api_delete_session)
    app.router.add_get("/api/pulse/sessions/{code}/qr", api_session_qr)
    app.router.add_get("/api/pulse/sessions/{code}/state", api_session_state)
    app.router.add_post("/api/pulse/sessions/{code}/join", api_join_session)
    app.router.add_post("/api/pulse/sessions/{code}/questions", api_questions_crud)
    app.router.add_post("/api/pulse/sessions/{code}/import", api_import_questions)
    app.router.add_post("/api/pulse/sessions/{code}/segments/rename", api_rename_segment)
    app.router.add_post("/api/pulse/sessions/{code}/segments/reorder", api_reorder_segments)
    app.router.add_post("/api/pulse/sessions/{code}/segments/delete", api_delete_segment)
    app.router.add_post("/api/pulse/sessions/{code}/questions/reorder", api_questions_reorder)
    app.router.add_route("*", "/api/pulse/sessions/{code}/questions/{qid}", api_question_item)
    app.router.add_post("/api/pulse/sessions/{code}/questions/{qid}/duplicate", api_question_duplicate)
    app.router.add_post("/api/pulse/sessions/{code}/control", api_session_control)
    app.router.add_post("/api/pulse/sessions/{code}/respond", api_submit_response)
    app.router.add_post("/api/pulse/sessions/{code}/responses/{rid}/moderate", api_moderate_response)
    app.router.add_post("/api/pulse/sessions/{code}/questions/{qid}/ai/generate", api_ai_generate)
    app.router.add_put("/api/pulse/sessions/{code}/questions/{qid}/ai/update", api_ai_update)
    app.router.add_post("/api/pulse/sessions/{code}/questions/{qid}/ai/publish", api_ai_publish)
    app.router.add_get("/api/pulse/sessions/{code}/export", api_export)
    app.router.add_post("/api/pulse/admin/purge", api_admin_purge)
    app.router.add_post("/api/pulse/sim/run", api_sim_run)
    app.router.add_get("/ws/{code}", ws_handler)

    register_rt_routes(app, {
        "DB": DB,
        "db_one": db_one,
        "db_rows": db_rows,
        "fail": fail,
        "require": require,
        "require_moderator": require_moderator,
        "is_moderator": is_moderator,
        "sanitize_text": sanitize_text,
        "make_qr_svg": make_qr_svg,
        "check_rate_limit": check_rate_limit,
        "gen_code": lambda: secrets.token_hex(3).upper(),
        "serve_index": spa_index,
        "audit_log": audit_log,
        "create_pulse_session": _create_pulse_session_from_rt,
    })

    register_rt2_routes(app, {
        "DB": DB,
        "make_qr_svg": make_qr_svg,
        "MOD_KEY": MOD_KEY,
        "log_dpdp_consent": log_dpdp_consent,
    })

    def _public_origin(req: web.Request) -> str:
        proto = req.headers.get("X-Forwarded-Proto", req.scheme or "http")
        host = req.headers.get("X-Forwarded-Host") or req.headers.get("Host") or f"{BIND}:{PORT}"
        return f"{proto}://{host}"

    register_pledge_routes(app, {
        "DB": DB,
        "db_one": db_one,
        "db_rows": db_rows,
        "fail": fail,
        "log_dpdp_consent": log_dpdp_consent,
        "require": require,
        "require_moderator": require_moderator,
        "is_moderator": is_moderator,
        "check_rate_limit": check_rate_limit,
        "STATES_UTS": STATES_UTS,
        "gen_code": lambda n=6: secrets.token_hex((n + 1) // 2).upper()[:n],
        "public_origin": _public_origin,
    })

    app.router.add_static("/static", STATIC_DIR)

    # Mount VSK Arcade on /arcade so a single Render service hosts Roundtable, Pulse & Arcade
    arcade_root = BASE.parent
    if (arcade_root / "server.py").exists() and (arcade_root / "public").exists():
        os.environ.setdefault("VSK_HOST_KEY", MOD_KEY)
        import importlib.util
        spec = importlib.util.spec_from_file_location("vsk_arcade_server", str(arcade_root / "server.py"))
        if spec and spec.loader:
            arcade_srv = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(arcade_srv)
            app.router.add_get("/arcade", arcade_srv.index)
            app.router.add_get("/arcade/", arcade_srv.index)
            app.router.add_get("/arcade/ws/{code}", arcade_srv.ws_handler)
            async def _arcade_short_redirect(req: web.Request) -> web.Response:
                parts = [p for p in req.path.strip("/").split("/") if p]
                mode = parts[0].lower() if parts else ""
                code = parts[1].upper() if len(parts) > 1 else ""
                if mode == "led":
                    loc = f"/arcade?view=led&room={code}" if code else "/arcade?view=led"
                elif mode in ("stats", "analytics"):
                    loc = f"/arcade?view=analytics&room={code}" if code else "/arcade?view=analytics"
                elif mode in ("play", "join") and code:
                    loc = f"/arcade?room={code}"
                else:
                    loc = "/arcade"
                raise web.HTTPFound(loc)
            app.router.add_get("/led/{code}", _arcade_short_redirect)
            app.router.add_get("/stats/{code}", _arcade_short_redirect)
            app.router.add_get("/analytics/{code}", _arcade_short_redirect)
            app.router.add_get("/play/{code}", _arcade_short_redirect)
            app.on_startup.append(arcade_srv.on_startup)
            app.on_cleanup.append(arcade_srv.on_cleanup)
            app.router.add_get("/data/content.json", arcade_srv.content_handler)
            app.router.add_get("/api/info", arcade_srv.api_info)
            app.router.add_post("/api/create", arcade_srv.api_create)
            app.router.add_get("/api/host/library", arcade_srv.api_host_library)
            app.router.add_get("/api/host/rooms", arcade_srv.api_host_rooms)
            app.router.add_delete("/api/host/rooms/{code}", arcade_srv.api_host_rooms_delete)
            app.router.add_post("/api/host/library", arcade_srv.api_host_library)
            app.router.add_post("/api/host/library/reset", arcade_srv.api_host_library_reset)
            app.router.add_delete("/api/host/library/{gid}", arcade_srv.api_host_library_delete)
            app.router.add_post("/api/host/plans", arcade_srv.api_host_plans)
            app.router.add_delete("/api/host/plans/{pid}", arcade_srv.api_host_plans_delete)
            app.router.add_route("*", "/api/{code}/{op}", arcade_srv.api_room)
            app.router.add_static("/assets", arcade_root / "public" / "assets")
            app.router.add_static("/fonts", arcade_root / "public" / "fonts")
            app.router.add_static("/css", arcade_root / "public" / "css")
            app.router.add_static("/js", arcade_root / "public" / "js")

    return app


if __name__ == "__main__":
    print(f"VSK PLAY (National Consultation 2026 — Pulse Phase 1) on http://{BIND}:{PORT}", flush=True)
    loop = asyncio.SelectorEventLoop() if os.name == "nt" and DB.postgres_url else None
    web.run_app(create_app(), host=BIND, port=PORT, print=None, loop=loop)
