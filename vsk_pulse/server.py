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
import os
import re
import secrets
import sqlite3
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
from rt_routes import register_rt_routes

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

STATES_UTS = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
    "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
    "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
    "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
    "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman & Nicobar Islands", "Chandigarh", "Dadra & Nagar Haveli and Daman & Diu",
    "Delhi", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
]

PROFANITY_WORDS = {
    "fuck", "shit", "bitch", "asshole", "bastard", "idiot", "stupid", "crap",
    "dumb", "spam", "test123", "asdf", "bakwas", "chutiya", "mc", "bc",
}

RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
WS_HUB: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
PENDING_BROADCAST: dict[str, asyncio.Task[Any]] = {}
BROADCAST_DIRTY: set[str] = set()

# ---------------------------------------------------------------------------
# Database Setup (SQLite WAL)
# ---------------------------------------------------------------------------
DB = sqlite3.connect(str(DB_PATH), check_same_thread=False, timeout=15.0)
DB.row_factory = sqlite3.Row
DB.executescript((BASE / "schema.sql").read_text(encoding="utf-8"))


def db_rows(sql: str, *params: Any) -> list[dict[str, Any]]:
    cur = DB.execute(sql, params)
    return [dict(r) for r in cur.fetchall()]


def db_one(sql: str, *params: Any) -> dict[str, Any] | None:
    cur = DB.execute(sql, params)
    r = cur.fetchone()
    return dict(r) if r else None


def seed_default_event() -> None:
    now = time.time()
    if not db_one("SELECT id FROM events WHERE id=?", "evt-guwahati-2026"):
        DB.execute(
            "INSERT INTO events (id, title, subtitle, location, status, created_at) VALUES (?,?,?,?,?,?)",
            ("evt-guwahati-2026", "VSK PLAY", "National Consultation 2026", "Guwahati, Assam", "active", now),
        )
        DB.commit()


seed_default_event()

# ---------------------------------------------------------------------------
# Security, Validation & Rate Limiting
# ---------------------------------------------------------------------------
def sanitize_text(val: Any, max_len: int = 500) -> str:
    txt = unicodedata.normalize("NFC", str(val or ""))
    txt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", txt)
    txt = html.escape(txt.strip(), quote=False)
    return txt[:max_len]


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


def audit_log(session_code: str, actor_role: str, actor_id: str, action: str, detail: dict[str, Any] | None = None) -> None:
    DB.execute(
        "INSERT INTO audit_logs (session_code, actor_role, actor_id, action, detail_json, created_at) VALUES (?,?,?,?,?,?)",
        (session_code, actor_role, actor_id, action, json.dumps(detail or {}, ensure_ascii=False), time.time()),
    )
    DB.commit()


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
            check_rate_limit(f"ip:{ip}", limit=240, window_s=60.0)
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


def get_session(code: str) -> dict[str, Any]:
    row = db_one("SELECT * FROM sessions WHERE code=?", (code or "").upper())
    if not row:
        raise web.HTTPNotFound(text=f"Session '{code}' not found.")
    row["state"] = json.loads(row["state_json"])
    row["settings"] = json.loads(row["settings_json"])
    return row


def save_session_state(code: str, state: dict[str, Any]) -> None:
    DB.execute(
        "UPDATE sessions SET state_json=?, updated_at=? WHERE code=?",
        (json.dumps(state, ensure_ascii=False), time.time(), code),
    )
    DB.commit()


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
            "description": "Your input feeds the AI Collective Intelligence synthesis.",
            "config": {"maxLength": 280, "profanityFilter": True, "timerSec": 90, "allowEdit": True},
        },
    ]


def insert_question(session_code: str, q_type: str, prompt: str, description: str, config: dict[str, Any], order_idx: int | None = None) -> dict[str, Any]:
    if order_idx is None:
        r = db_one("SELECT COALESCE(MAX(order_index), -1) AS mx FROM pulse_questions WHERE session_code=?", session_code)
        order_idx = int(r["mx"]) + 1 if r else 0
    qid = "q_" + secrets.token_hex(5)
    now = time.time()
    DB.execute(
        "INSERT INTO pulse_questions (id, session_code, order_index, q_type, prompt, description, config_json, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (qid, session_code, order_idx, q_type, prompt, description, json.dumps(config, ensure_ascii=False), "draft", now),
    )
    DB.commit()
    return db_one("SELECT * FROM pulse_questions WHERE id=?", qid)  # type: ignore


def aggregate_question_results(q_row: dict[str, Any], include_hidden: bool = False) -> dict[str, Any]:
    cfg = json.loads(q_row["config_json"])
    q_type = q_row["q_type"]
    qid = q_row["id"]
    rows_all = db_rows(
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


def build_session_snapshot(code: str, view: str = "participant", participant_id: str = "") -> dict[str, Any]:
    sess = get_session(code)
    state = sess["state"]
    settings = sess["settings"]
    now = time.time()

    q_rows = db_rows("SELECT * FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)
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
            q_item["responseCount"] = DB.execute(
                "SELECT COUNT(*) FROM pulse_responses WHERE question_id=? AND is_hidden=0", (qr["id"],)
            ).fetchone()[0]
        questions_out.append(q_item)

    p_count = DB.execute("SELECT COUNT(*) FROM participants WHERE session_code=?", (code,)).fetchone()[0]
    ws_count = len(WS_HUB.get(code, {}))
    states_active = DB.execute(
        "SELECT COUNT(DISTINCT state_ut) FROM participants WHERE session_code=? AND state_ut != ''", (code,)
    ).fetchone()[0]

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
            active_results = aggregate_question_results(active_q_row, include_hidden=(view == "studio"))

        # Fetch AI report (studio gets draft or published; screen gets published only)
        if view == "studio":
            ai_row = db_one(
                "SELECT * FROM pulse_ai_reports WHERE question_id=? ORDER BY created_at DESC LIMIT 1",
                active_q_row["id"],
            )
        else:
            ai_row = db_one(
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
            mr = db_one(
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
        p_row = db_one(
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
                        snap = build_session_snapshot(code, view=v, participant_id=pid)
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
        try:
            sess_rows = db_rows("SELECT code, state_json FROM sessions WHERE module_type='pulse'")
            for sr in sess_rows:
                st = json.loads(sr["state_json"])
                if not st.get("paused") and st.get("timer_end") and now >= float(st["timer_end"]):
                    qid = st.get("active_q_id")
                    st["timer_end"] = 0
                    if qid:
                        DB.execute("UPDATE pulse_questions SET status='closed' WHERE id=? AND status='active'", (qid,))
                    save_session_state(sr["code"], st)
                    await broadcast_session(sr["code"])
        except Exception:
            pass


# ---------------------------------------------------------------------------
# API Endpoints: Platform, Sessions, Questions, Responses, Moderation, AI, Export
# ---------------------------------------------------------------------------
async def api_healthz(req: web.Request) -> web.Response:
    DB.execute("SELECT 1").fetchone()
    total_ws = sum(len(v) for v in WS_HUB.values())
    return web.json_response({
        "status": "ok",
        "service": "vsk-pulse-platform",
        "wsConnections": total_ws,
        "simEnabled": SIM_ENABLED,
        "aiProvider": os.getenv("VSK_AI_PROVIDER", "local"),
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
    row = db_one("SELECT code, module_type FROM sessions WHERE code=?", code)
    if row:
        return web.json_response({"found": True, "module": row["module_type"], "url": f"/pulse/join/{code}"})
    rt_row = db_one("SELECT code FROM rt_sessions WHERE code=?", code)
    if rt_row:
        return web.json_response({"found": True, "module": "roundtable", "url": f"/rt/join/{code}"})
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
    rows_out = db_rows(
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
    DB.execute(
        "INSERT INTO sessions (code, event_id, module_type, title, state_json, settings_json, is_simulation, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (code, "evt-guwahati-2026", "pulse", title, json.dumps(state), json.dumps(settings), 1 if is_sim else 0, now, now),
    )
    DB.commit()

    if body.get("loadPreset", True):
        for idx, pq in enumerate(build_preset_questions()):
            insert_question(code, pq["q_type"], pq["prompt"], pq["description"], pq["config"], idx)

    audit_log(code, "moderator", "mod", "session_created", {"title": title, "isSimulation": is_sim})
    return web.json_response({"code": code, "session": build_session_snapshot(code, view="studio")})


def make_qr_svg(url: str) -> bytes:
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return buf.getvalue()


async def api_session_qr(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    get_session(code)
    proto = req.headers.get("X-Forwarded-Proto", req.scheme)
    host = req.headers.get("Host", f"127.0.0.1:{PORT}")
    return web.Response(body=make_qr_svg(f"{proto}://{host}/pulse/join/{code}"), content_type="image/svg+xml")


async def api_session_state(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    view = req.query.get("view", "participant")
    if view == "studio":
        require_moderator(req)
    pid = req.headers.get("X-Participant") or req.query.get("pid") or ""
    return web.json_response(build_session_snapshot(code, view=view, participant_id=pid))


async def api_join_session(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    sess = get_session(code)
    body = await req.json()
    existing_id = sanitize_text(body.get("participantId") or "", 40)
    if existing_id:
        old = db_one("SELECT * FROM participants WHERE id=? AND session_code=?", existing_id, code)
        if old:
            DB.execute("UPDATE participants SET last_seen_at=? WHERE id=?", (time.time(), existing_id))
            DB.commit()
            return web.json_response({"participantId": existing_id, "reconnected": True})

    state_ut = sanitize_text(body.get("stateUt") or "", 64)
    display_name = sanitize_text(body.get("displayName") or "", 48) or (state_ut or "Delegate")
    institution = sanitize_text(body.get("institution") or "", 80)
    role = sanitize_text(body.get("role") or "Education Official", 48)
    if sess["settings"].get("requireState") and state_ut and state_ut not in STATES_UTS:
        # Allow custom institution/state if non-empty, or validate list when matches
        pass

    pid = "p_" + secrets.token_hex(6)
    now = time.time()
    DB.execute(
        "INSERT INTO participants (id, session_code, display_name, state_ut, institution, role, is_simulation, connected_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (pid, code, display_name, state_ut, institution, role, sess["is_simulation"], now, now),
    )
    DB.commit()
    await broadcast_session(code)
    return web.json_response({"participantId": pid, "reconnected": False})


async def api_questions_crud(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    get_session(code)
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
    row = insert_question(code, q_type, prompt, desc, cfg)
    audit_log(code, "moderator", "mod", "question_created", {"qid": row["id"], "qType": q_type})
    await broadcast_session(code)
    return web.json_response({"question": row, "snapshot": build_session_snapshot(code, view="studio")})


async def api_question_item(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    get_session(code)
    existing = db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(existing is not None, "Question not found.", 404)

    if req.method == "DELETE":
        DB.execute("DELETE FROM pulse_questions WHERE id=?", (qid,))
        sess = get_session(code)
        if sess["state"].get("active_q_id") == qid:
            sess["state"]["active_q_id"] = ""
            sess["state"]["timer_end"] = 0
            sess["state"]["screen_mode"] = "lobby"
            save_session_state(code, sess["state"])
        DB.commit()
        audit_log(code, "moderator", "mod", "question_deleted", {"qid": qid})
        await broadcast_session(code)
        return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})

    body = await req.json()
    q_type = body.get("qType", existing["q_type"])
    prompt = sanitize_text(body.get("prompt") or existing["prompt"], 280)
    desc = sanitize_text(body.get("description") if "description" in body else existing["description"], 280)
    cfg = body.get("config") if "config" in body else json.loads(existing["config_json"])
    DB.execute(
        "UPDATE pulse_questions SET q_type=?, prompt=?, description=?, config_json=? WHERE id=?",
        (q_type, prompt, desc, json.dumps(cfg, ensure_ascii=False), qid),
    )
    DB.commit()
    audit_log(code, "moderator", "mod", "question_updated", {"qid": qid})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_question_duplicate(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    q = db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(q is not None, "Question not found.", 404)
    new_q = insert_question(code, q["q_type"], f"{q['prompt']} (Copy)", q["description"], json.loads(q["config_json"]))
    audit_log(code, "moderator", "mod", "question_duplicated", {"src": qid, "dst": new_q["id"]})
    await broadcast_session(code)
    return web.json_response({"question": new_q, "snapshot": build_session_snapshot(code, view="studio")})


async def api_questions_reorder(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    get_session(code)
    body = await req.json()
    ids = body.get("orderIds") or []
    for idx, qid in enumerate(ids):
        DB.execute("UPDATE pulse_questions SET order_index=? WHERE id=? AND session_code=?", (idx, qid, code))
    DB.commit()
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_session_control(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    sess = get_session(code)
    st = sess["state"]
    body = await req.json()
    act = body.get("act")
    now = time.time()
    q_list = db_rows("SELECT * FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)

    if act in ("activate", "reopen"):
        qid = body.get("questionId") or st.get("active_q_id") or (q_list[0]["id"] if q_list else "")
        q = db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
        require(q is not None, "Question not found.", 404)
        cfg = json.loads(q["config_json"])
        dur = int(body.get("timerSec") or cfg.get("timerSec") or 60)
        DB.execute("UPDATE pulse_questions SET status='closed' WHERE session_code=? AND status='active' AND id!=?", (code, qid))
        DB.execute("UPDATE pulse_questions SET status='active' WHERE id=?", (qid,))
        DB.commit()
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
                DB.execute("UPDATE pulse_questions SET status='paused' WHERE id=?", (st["active_q_id"],))
                DB.commit()

    elif act == "resume":
        if st.get("paused"):
            st["paused"] = False
            left = float(st.get("paused_left") or 0)
            st["timer_end"] = now + left if left > 0 else 0
            st["paused_left"] = 0
            if st.get("active_q_id"):
                DB.execute("UPDATE pulse_questions SET status='active' WHERE id=?", (st["active_q_id"],))
                DB.commit()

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
            DB.execute("UPDATE pulse_questions SET status='closed' WHERE id=?", (st["active_q_id"],))
            DB.commit()

    elif act in ("next", "prev"):
        require(len(q_list) > 0, "No questions in this session.")
        cur_id = st.get("active_q_id")
        cur_idx = next((i for i, x in enumerate(q_list) if x["id"] == cur_id), -1)
        nxt_idx = min(len(q_list) - 1, cur_idx + 1) if act == "next" else max(0, cur_idx - 1)
        nxt = q_list[nxt_idx]
        cfg = json.loads(nxt["config_json"])
        dur = int(cfg.get("timerSec") or 60)
        DB.execute("UPDATE pulse_questions SET status='closed' WHERE session_code=? AND status='active'", (code,))
        DB.execute("UPDATE pulse_questions SET status='active' WHERE id=?", (nxt["id"],))
        DB.commit()
        st["active_q_id"] = nxt["id"]
        st["paused"] = False
        st["paused_left"] = 0
        st["timer_end"] = now + dur if dur > 0 else 0
        st["screen_mode"] = "question"

    elif act == "toggle_results":
        st["results_visible"] = not bool(st.get("results_visible", True))

    elif act == "screen_mode":
        mode = body.get("mode", "question")
        require(mode in ("lobby", "question", "results", "ai_conclusion"), "Invalid screen mode.")
        st["screen_mode"] = mode

    else:
        fail(f"Unsupported control action: {act}")

    save_session_state(code, st)
    audit_log(code, "moderator", "mod", f"control:{act}", {"activeQ": st.get("active_q_id")})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_submit_response(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    sess = get_session(code)
    pid = req.headers.get("X-Participant") or ""
    require(bool(pid), "Join session before submitting.")
    p = db_one("SELECT * FROM participants WHERE id=? AND session_code=?", pid, code)
    require(p is not None, "Participant not found in this session.")

    if not req.headers.get("X-Sim-Client"):
        check_rate_limit(f"part:{pid}", limit=40, window_s=60.0)

    body = await req.json()
    qid = body.get("questionId") or sess["state"].get("active_q_id")
    q = db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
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

    existing = db_one("SELECT id FROM pulse_responses WHERE question_id=? AND participant_id=?", qid, pid)
    now = time.time()
    allow_edit = bool(cfg.get("allowEdit", sess["settings"].get("allowEdit", True)))

    if existing:
        require(allow_edit, "Duplicate submission prevented for this question.")
        DB.execute(
            "UPDATE pulse_responses SET payload_json=?, normalized_text=?, updated_at=? WHERE id=?",
            (json.dumps(clean_payload, ensure_ascii=False), norm_text, now, existing["id"]),
        )
        rid = existing["id"]
    else:
        rid = "r_" + secrets.token_hex(6)
        DB.execute(
            "INSERT INTO pulse_responses (id, session_code, question_id, participant_id, payload_json, normalized_text, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
            (rid, code, qid, pid, json.dumps(clean_payload, ensure_ascii=False), norm_text, now, now),
        )
    DB.execute("UPDATE participants SET last_seen_at=? WHERE id=?", (now, pid))
    DB.commit()

    await broadcast_session(code)
    return web.json_response({"ok": True, "responseId": rid, "edited": bool(existing)})


async def api_moderate_response(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    rid = req.match_info["rid"]
    body = await req.json()
    r = db_one("SELECT * FROM pulse_responses WHERE id=? AND session_code=?", rid, code)
    require(r is not None, "Response not found.", 404)
    hidden = 1 if body.get("hidden", r["is_hidden"]) else 0
    pinned = 1 if body.get("pinned", r["is_pinned"]) else 0
    DB.execute("UPDATE pulse_responses SET is_hidden=?, is_pinned=? WHERE id=?", (hidden, pinned, rid))
    DB.commit()
    audit_log(code, "moderator", "mod", "moderate_response", {"rid": rid, "hidden": bool(hidden), "pinned": bool(pinned)})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_ai_generate(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    q = db_one("SELECT * FROM pulse_questions WHERE id=? AND session_code=?", qid, code)
    require(q is not None, "Question not found.", 404)

    rows_acc = db_rows(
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
    DB.execute(
        "INSERT INTO pulse_ai_reports (id, session_code, question_id, provider, status, report_json, edited_by_mod, created_at) VALUES (?,?,?,?,?,?,?,?)",
        (ai_id, code, qid, provider, "draft", json.dumps(report, ensure_ascii=False), 0, now),
    )
    DB.commit()
    audit_log(code, "moderator", "mod", "ai_generated", {"qid": qid, "aiId": ai_id, "provider": provider, "count": len(formatted)})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_ai_update(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    body = await req.json()
    ai_row = db_one("SELECT * FROM pulse_ai_reports WHERE question_id=? AND session_code=? ORDER BY created_at DESC LIMIT 1", qid, code)
    require(ai_row is not None, "Generate an AI draft first.", 404)

    rep = json.loads(ai_row["report_json"])
    if "consolidatedConclusion" in body:
        rep["consolidatedConclusion"] = sanitize_text(body["consolidatedConclusion"], 1500)
    if "actionableRecommendations" in body and isinstance(body["actionableRecommendations"], list):
        rep["actionableRecommendations"] = [sanitize_text(x, 300) for x in body["actionableRecommendations"] if str(x).strip()]
    DB.execute(
        "UPDATE pulse_ai_reports SET report_json=?, edited_by_mod=1 WHERE id=?",
        (json.dumps(rep, ensure_ascii=False), ai_row["id"]),
    )
    DB.commit()
    audit_log(code, "moderator", "mod", "ai_edited", {"qid": qid, "aiId": ai_row["id"]})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_ai_publish(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    qid = req.match_info["qid"]
    sess = get_session(code)
    ai_row = db_one("SELECT * FROM pulse_ai_reports WHERE question_id=? AND session_code=? ORDER BY created_at DESC LIMIT 1", qid, code)
    require(ai_row is not None, "Generate an AI draft before publishing.", 404)

    now = time.time()
    DB.execute("UPDATE pulse_ai_reports SET status='published', published_at=? WHERE id=?", (now, ai_row["id"]))
    DB.commit()
    sess["state"]["screen_mode"] = "ai_conclusion"
    sess["state"]["active_q_id"] = qid
    save_session_state(code, sess["state"])
    audit_log(code, "moderator", "mod", "ai_published", {"qid": qid, "aiId": ai_row["id"]})
    await broadcast_session(code)
    return web.json_response({"ok": True, "snapshot": build_session_snapshot(code, view="studio")})


async def api_export(req: web.Request) -> web.Response:
    require_moderator(req)
    code = req.match_info["code"].upper()
    fmt = req.query.get("format", "json").lower()
    sess = get_session(code)
    q_rows = db_rows("SELECT * FROM pulse_questions WHERE session_code=? ORDER BY order_index ASC", code)
    p_rows = db_rows("SELECT id, display_name, state_ut, institution, role, connected_at FROM participants WHERE session_code=?", code)

    questions_summary = []
    responses_flat = []
    for qr in q_rows:
        agg = aggregate_question_results(qr, include_hidden=True)
        ai_row = db_one("SELECT status, provider, report_json FROM pulse_ai_reports WHERE question_id=? ORDER BY created_at DESC LIMIT 1", qr["id"])
        questions_summary.append({
            "order": qr["order_index"] + 1,
            "type": qr["q_type"],
            "prompt": qr["prompt"],
            "accepted": agg["totalAccepted"],
            "hidden": agg["hiddenCount"],
            "aiStatus": ai_row["status"] if ai_row else "none",
            "aiConclusion": json.loads(ai_row["report_json"]).get("consolidatedConclusion", "") if ai_row else "",
        })
        for resp in agg.get("moderationList", []):
            responses_flat.append({
                "question": qr["prompt"],
                "type": qr["q_type"],
                "stateUt": resp["stateUt"],
                "text": resp["text"],
                "hidden": resp["isHidden"],
            })

    data = {
        "Session": [{"code": code, "title": sess["title"], "participants": len(p_rows)}],
        "Questions": questions_summary,
        "Responses": responses_flat,
    }
    audit_log(code, "moderator", "mod", "export_report", {"format": fmt})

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
            for row in rs[:150]:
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
        cur = DB.execute("DELETE FROM sessions WHERE is_simulation=1")
    else:
        cur = DB.execute("DELETE FROM sessions WHERE created_at < ?", (cutoff,))
    deleted = cur.rowcount
    DB.commit()
    audit_log("", "moderator", "mod", "retention_purge", {"deleted": deleted, "simOnly": sim_only})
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
    get_session(code)
    view = req.query.get("view", "participant")
    pid = req.query.get("pid", "")
    if view == "studio":
        require_moderator(req)

    ws = web.WebSocketResponse(heartbeat=25.0)
    await ws.prepare(req)
    WS_HUB[code][id(ws)] = {"ws": ws, "view": view, "participant_id": pid}
    try:
        snap = build_session_snapshot(code, view=view, participant_id=pid if view == "participant" else "")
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
    app["ticker"] = asyncio.create_task(timer_tick_loop())
    if "rt_timer_tick" in app:
        app["rt_ticker"] = asyncio.create_task(app["rt_timer_tick"]())


async def on_cleanup(app: web.Application) -> None:
    app["ticker"].cancel()
    if "rt_ticker" in app:
        app["rt_ticker"].cancel()


def _create_pulse_session_from_rt(title: str, qs: list[dict[str, Any]], is_sim: bool = False) -> str:
    code = secrets.token_hex(3).upper()
    now = time.time()
    settings = {"requireName": False, "profanityFilter": True, "allowEdit": True}
    state = {"active_q_id": "", "paused": False, "paused_left": 0, "timer_end": 0, "results_visible": True, "screen_mode": "lobby"}
    DB.execute(
        "INSERT INTO sessions (code, event_id, module_type, title, state_json, settings_json, is_simulation, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (code, "evt-guwahati-2026", "pulse", title, json.dumps(state), json.dumps(settings), 1 if is_sim else 0, now, now),
    )
    for idx, q in enumerate(qs):
        insert_question(code, q["qType"], q["prompt"], q.get("description", ""), q.get("config", {}), order_idx=idx)
    DB.commit()
    return code


def create_app() -> web.Application:
    app = web.Application(middlewares=[security_middleware], client_max_size=4 * 1024 * 1024)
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
    app.router.add_get("/api/pulse/sessions/{code}/qr", api_session_qr)
    app.router.add_get("/api/pulse/sessions/{code}/state", api_session_state)
    app.router.add_post("/api/pulse/sessions/{code}/join", api_join_session)
    app.router.add_post("/api/pulse/sessions/{code}/questions", api_questions_crud)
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

    app.router.add_static("/static", STATIC_DIR)
    return app


if __name__ == "__main__":
    print(f"VSK PLAY (National Consultation 2026 — Pulse Phase 1) on http://{BIND}:{PORT}", flush=True)
    web.run_app(create_app(), host=BIND, port=PORT, print=None)
