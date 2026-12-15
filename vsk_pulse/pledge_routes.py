"""VSK Pledge — National Consultation Backend Routes, WebSocket Hub & Exports."""
from __future__ import annotations

import csv
import io
import json
import re
import secrets
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import qrcode
from aiohttp import WSMsgType, web

BASE = Path(__file__).resolve().parent
STATIC_DIR = BASE / "static"
SCHEMA_PATH = BASE / "pledge_schema.sql"

PLEDGE_WS_HUB: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)

AUTONOMOUS_ENTITIES = [
    ("KVS", "Kendriya Vidyalaya Sangathan (KVS)", "autonomous_body"),
    ("NVS", "Navodaya Vidyalaya Samiti (NVS)", "autonomous_body"),
    ("CBSE", "Central Board of Secondary Education (CBSE)", "autonomous_body"),
    ("NIOS", "National Institute of Open Schooling (NIOS)", "autonomous_body"),
    ("NCERT", "National Council of Educational Research & Training (NCERT)", "institution"),
    ("NCTE", "National Council for Teacher Education (NCTE)", "autonomous_body"),
    ("CIET", "Central Institute of Educational Technology (CIET)", "institution"),
]


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def build_pledge_entities(states_uts: list[str]) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    entities: list[dict[str, Any]] = []
    by_id: dict[str, dict[str, Any]] = {}
    for st in states_uts:
        eid = _slug(st)
        item = {"id": eid, "name": st, "type": "state_ut"}
        entities.append(item)
        by_id[eid] = item
    for code, full_name, etype in AUTONOMOUS_ENTITIES:
        eid = _slug(code)
        item = {"id": eid, "name": full_name, "shortName": code, "type": etype}
        entities.append(item)
        by_id[eid] = item
    entities.sort(key=lambda e: e["name"].lower())
    return entities, by_id


DEFAULT_CONSENT_TEXT = (
    "Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the "
    "collection and live display of my name for this National Consultation session."
)

DEFAULT_WALL_CONFIG: dict[str, Any] = {
    "baseSpeed": 25,
    "globalSpeed": 1.0,
    "laneCount": 3,
    "laneSpeeds": [25, 21, 25],
    "laneDirections": [1, -1, 1],
    "typographyScale": 1.0,
    "density": "balanced",
    "showState": True,
    "showAuthor": True,
    "collectName": False,
    "consentEnabled": True,
    "consentText": DEFAULT_CONSENT_TEXT,
    "displayMode": "qr",
    "showQrOverlay": True,
    "layoutMode": "auto",
    "longPledgeSpotlight": True,
}


def _merge_wall_config(raw_json: str | None, patch: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = dict(DEFAULT_WALL_CONFIG)
    cfg["laneSpeeds"] = list(DEFAULT_WALL_CONFIG["laneSpeeds"])
    cfg["laneDirections"] = list(DEFAULT_WALL_CONFIG["laneDirections"])
    if raw_json:
        try:
            saved = json.loads(raw_json)
            if isinstance(saved, dict):
                patch_src = saved.get("wallConfig") if isinstance(saved.get("wallConfig"), dict) else saved
                for k in cfg:
                    if k in patch_src:
                        cfg[k] = patch_src[k]
        except Exception:
            pass
    if patch and isinstance(patch, dict):
        for k in cfg:
            if k in patch:
                cfg[k] = patch[k]
    cfg["baseSpeed"] = max(8, min(65, int(cfg.get("baseSpeed") or 25)))
    cfg["globalSpeed"] = round(max(0.25, min(2.6, float(cfg.get("globalSpeed") or 1.0))), 2)
    cfg["laneCount"] = max(1, min(3, int(cfg.get("laneCount") or 3)))
    raw_speeds = cfg.get("laneSpeeds") if isinstance(cfg.get("laneSpeeds"), list) else [42, 36, 46]
    cfg["laneSpeeds"] = [max(12, min(140, int(raw_speeds[i] if i < len(raw_speeds) else 40))) for i in range(3)]
    raw_dirs = cfg.get("laneDirections") if isinstance(cfg.get("laneDirections"), list) else [1, -1, 1]
    cfg["laneDirections"] = [(-1 if int(raw_dirs[i] if i < len(raw_dirs) else (1 if i % 2 == 0 else -1)) < 0 else 1) for i in range(3)]
    cfg["typographyScale"] = round(max(0.75, min(1.45, float(cfg.get("typographyScale") or 1.0))), 2)
    cfg["density"] = cfg["density"] if cfg.get("density") in ("spacious", "balanced", "compact") else "balanced"
    cfg["layoutMode"] = cfg["layoutMode"] if cfg.get("layoutMode") in ("auto", "lanes_1", "lanes_2", "lanes_3") else "auto"
    cfg["showState"] = bool(cfg.get("showState", True))
    cfg["showAuthor"] = bool(cfg.get("showAuthor", True))
    cfg["collectName"] = bool(cfg.get("collectName", False))
    cfg["consentEnabled"] = bool(cfg.get("consentEnabled", True))
    cfg["consentText"] = _clean_pledge_text(str(cfg.get("consentText") or DEFAULT_CONSENT_TEXT), 600) or DEFAULT_CONSENT_TEXT
    cfg["displayMode"] = cfg["displayMode"] if cfg.get("displayMode") in ("qr", "pledges") else "qr"
    cfg["showQrOverlay"] = bool(cfg.get("showQrOverlay", True))
    cfg["longPledgeSpotlight"] = bool(cfg.get("longPledgeSpotlight", True))
    return cfg


def _clean_pledge_text(raw: str, max_chars: int) -> str:
    text = (raw or "").replace("\r\n", "\n").replace("\r", "\n")
    # Remove null bytes and non-printable control chars except newline/tab
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    # Collapse >2 consecutive blank lines to 2
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) > max_chars:
        text = text[:max_chars]
    return text


async def _ws_send(ws: web.WebSocketResponse, payload: dict[str, Any]) -> None:
    if not ws.closed:
        await ws.send_json(payload)


async def broadcast_pledge(code: str, payload: dict[str, Any], roles: set[str] | None = None) -> None:
    clients = list(PLEDGE_WS_HUB.get(code, {}).values())
    dead: list[int] = []
    for cid, cl in list(PLEDGE_WS_HUB.get(code, {}).items()):
        if roles and cl["role"] not in roles:
            continue
        ws = cl["ws"]
        if ws.closed:
            dead.append(cid)
            continue
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(cid)
    for cid in dead:
        PLEDGE_WS_HUB.get(code, {}).pop(cid, None)


def register_pledge_routes(app: web.Application, helpers: dict[str, Any]) -> None:
    DB = helpers["DB"]
    db_one = helpers["db_one"]
    db_rows = helpers["db_rows"]
    fail = helpers["fail"]
    require = helpers["require"]
    require_moderator = helpers["require_moderator"]
    log_dpdp_consent = helpers.get("log_dpdp_consent")
    is_moderator = helpers["is_moderator"]
    check_rate_limit = helpers["check_rate_limit"]
    states_uts: list[str] = helpers["STATES_UTS"]
    gen_code = helpers["gen_code"]
    public_origin = helpers["public_origin"]

    ENTITIES, ENTITY_BY_ID = build_pledge_entities(states_uts)

    async def init_pledge_schema(_app: web.Application) -> None:
        if SCHEMA_PATH.exists():
            raw = SCHEMA_PATH.read_text(encoding="utf-8")
            async with DB.write():
                for stmt in [s.strip() for s in raw.split(";") if s.strip()]:
                    await DB.execute(stmt)
                try:
                    await DB.execute("ALTER TABLE pledges ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT ''")
                except Exception:
                    try:
                        await DB.execute("ALTER TABLE pledges ADD COLUMN author_name TEXT NOT NULL DEFAULT ''")
                    except Exception:
                        pass

    app.on_startup.append(init_pledge_schema)

    def _serialize_pledge(r: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": r["id"],
            "sessionCode": r["session_code"],
            "entityId": r["entity_id"],
            "entityName": r["entity_name"],
            "entityType": r["entity_type"],
            "authorName": r.get("author_name") or "",
            "pledgeText": r["pledge_text"],
            "moderationStatus": r["moderation_status"],
            "displayCount": int(r.get("display_count") or 0),
            "lastDisplayedAt": float(r.get("last_displayed_at") or 0),
            "createdAt": float(r["created_at"]),
        }

    async def build_pledge_snapshot(code: str, include_all: bool = False) -> dict[str, Any]:
        sess = await db_one("SELECT * FROM pledge_sessions WHERE code=?", code)
        if not sess:
            fail("Pledge session not found.", 404)

        rows = await db_rows(
            "SELECT * FROM pledges WHERE session_code=? ORDER BY created_at ASC",
            code,
        )
        approved = [_serialize_pledge(r) for r in rows if r["moderation_status"] == "approved"]
        pending_cnt = sum(1 for r in rows if r["moderation_status"] == "pending")
        hidden_cnt = sum(1 for r in rows if r["moderation_status"] in ("hidden", "rejected"))
        displayed_cnt = sum(1 for p in approved if p["displayCount"] > 0)

        collections: dict[str, dict[str, Any]] = {}
        for p in approved:
            eid = p["entityId"]
            if eid not in collections:
                collections[eid] = {
                    "entityId": eid,
                    "entityName": p["entityName"],
                    "entityType": p["entityType"],
                    "pledges": [],
                }
            collections[eid]["pledges"].append(p)

        out: dict[str, Any] = {
            "code": sess["code"],
            "title": sess["title"],
            "status": sess["status"],
            "autoApprove": bool(sess["auto_approve"]),
            "maxChars": int(sess["max_chars"]),
            "readingWpm": int(sess["reading_wpm"]),
            "minDurationS": int(sess["min_duration_s"]),
            "paused": bool(sess["paused"]),
            "wallConfig": _merge_wall_config(sess.get("settings_json")),
            "pledges": approved,
            "createdAt": float(sess["created_at"]),
            "serverTime": time.time(),
            "collections": list(collections.values()),
            "stats": {
                "totalPledges": len(rows),
                "approvedPledges": len(approved),
                "pendingPledges": pending_cnt,
                "hiddenPledges": hidden_cnt,
                "displayedPledges": displayed_cnt,
                "participatingEntities": len(collections),
                "totalEntities": len(ENTITIES),
            },
        }
        if include_all:
            out["allPledges"] = [_serialize_pledge(r) for r in reversed(rows)]
        return out

    # ── UI Shell ──────────────────────────────────────────────────────────────

    async def pledge_shell(req: web.Request) -> web.Response:
        return web.FileResponse(STATIC_DIR / "pledge.html")

    app.router.add_get("/pledge", pledge_shell)
    app.router.add_get("/pledge/", pledge_shell)
    app.router.add_get("/pledge/play", pledge_shell)
    app.router.add_get("/pledge/play/{code}", pledge_shell)
    app.router.add_get("/pledge/join", pledge_shell)
    app.router.add_get("/pledge/join/{code}", pledge_shell)
    app.router.add_get("/pledge/display/{code}", pledge_shell)
    app.router.add_get("/pledge/screen/{code}", pledge_shell)
    app.router.add_get("/pledge/moderator", pledge_shell)
    app.router.add_get("/pledge/moderator/{code}", pledge_shell)

    # ── Entities & Sessions ───────────────────────────────────────────────────

    async def api_entities(req: web.Request) -> web.Response:
        return web.json_response({"entities": ENTITIES, "total": len(ENTITIES)})

    async def api_list_sessions(req: web.Request) -> web.Response:
        require_moderator(req)
        rows = await db_rows(
            "SELECT s.*, "
            "(SELECT COUNT(*) FROM pledges p WHERE p.session_code=s.code) AS total_pledges, "
            "(SELECT COUNT(DISTINCT p.entity_id) FROM pledges p WHERE p.session_code=s.code AND p.moderation_status='approved') AS entity_count "
            "FROM pledge_sessions s ORDER BY s.created_at DESC LIMIT 30"
        )
        return web.json_response({
            "sessions": [
                {
                    "code": r["code"],
                    "title": r["title"],
                    "status": r["status"],
                    "autoApprove": bool(r["auto_approve"]),
                    "maxChars": int(r["max_chars"]),
                    "totalPledges": int(r.get("total_pledges") or 0),
                    "entityCount": int(r.get("entity_count") or 0),
                    "createdAt": float(r["created_at"]),
                }
                for r in rows
            ]
        })

    async def api_create_session(req: web.Request) -> web.Response:
        require_moderator(req)
        body = await req.json() if req.can_read_body else {}
        title = str(body.get("title") or "National Consultation — Collective Pledge").strip()[:160]
        auto_approve = 1 if body.get("autoApprove", True) else 0
        max_chars = max(200, min(3000, int(body.get("maxChars") or 1500)))
        reading_wpm = max(80, min(300, int(body.get("readingWpm") or 150)))
        min_duration_s = max(4, min(30, int(body.get("minDurationS") or 8)))

        code = ""
        for _ in range(10):
            cand = gen_code(6)
            if not await db_one("SELECT 1 FROM pledge_sessions WHERE code=?", cand):
                code = cand
                break
        require(bool(code), "Could not allocate session code.")

        now = time.time()
        async with DB.write():
            await DB.execute(
                "INSERT INTO pledge_sessions (code, title, status, auto_approve, max_chars, reading_wpm, min_duration_s, paused, settings_json, created_at) "
                "VALUES (?, ?, 'open', ?, ?, ?, ?, 0, '{}', ?)",
                (code, title, auto_approve, max_chars, reading_wpm, min_duration_s, now),
            )
        snap = await build_pledge_snapshot(code, include_all=True)
        return web.json_response(snap)

    async def api_delete_session(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        sess = await db_one("SELECT 1 FROM pledge_sessions WHERE code=?", code)
        if not sess:
            fail("Pledge session not found.", 404)
        async with DB.write():
            await DB.execute("DELETE FROM pledges WHERE session_code=?", (code,))
            await DB.execute("DELETE FROM pledge_sessions WHERE code=?", (code,))
        return web.json_response({"ok": True})

    async def api_rename_session(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        sess = await db_one("SELECT 1 FROM pledge_sessions WHERE code=?", code)
        if not sess:
            fail("Pledge session not found.", 404)
        body = await req.json()
        title = str(body.get("title") or "").strip()[:160]
        require(len(title) >= 2, "Session title is required.")
        async with DB.write():
            await DB.execute("UPDATE pledge_sessions SET title=? WHERE code=?", (title, code))
        return web.json_response({"ok": True, "title": title})

    async def api_state(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        include_all = is_moderator(req)
        snap = await build_pledge_snapshot(code, include_all=include_all)
        return web.json_response(snap)

    # ── Participant Submission ────────────────────────────────────────────────

    async def api_submit(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        sess = await db_one("SELECT * FROM pledge_sessions WHERE code=?", code)
        if not sess:
            fail("Pledge session not found.", 404)
        require(sess["status"] == "open", "Submissions are currently closed by the moderator.", 403)

        body = await req.json()
        entity_id = str(body.get("entityId") or "").strip().lower()
        ent = ENTITY_BY_ID.get(entity_id)
        require(ent is not None, "Please select a valid State, UT, or Autonomous Body.")

        max_chars = int(sess["max_chars"] or 1500)
        raw_text = str(body.get("pledgeText") or "")
        pledge_text = _clean_pledge_text(raw_text, max_chars)
        require(len(pledge_text) >= 5, "Please write at least 5 characters for your pledge.")
        require(len(raw_text.strip()) <= max_chars + 20, f"Pledge exceeds the {max_chars}-character limit.")

        idem = str(body.get("idempotencyKey") or "").strip()[:80]
        if not idem:
            idem = secrets.token_hex(12)

        # Idempotent check before rate-limiting retries
        existing = await db_one(
            "SELECT * FROM pledges WHERE session_code=? AND idempotency_key=?",
            code, idem,
        )
        if existing:
            return web.json_response({"ok": True, "duplicate": True, "pledge": _serialize_pledge(existing)})

        check_rate_limit(f"pledge_sub:{code}:{entity_id}", limit=60, window_s=60.0)

        pid = f"plg_{secrets.token_hex(8)}"
        mod_status = "approved" if sess["auto_approve"] else "pending"
        wcfg = _merge_wall_config(sess.get("settings_json"))
        if wcfg.get("collectName") and wcfg.get("consentEnabled", True):
            require(bool(body.get("consentAccepted")), "Please accept the DPDP consent notice before submitting.")
        author_name = re.sub(r"[\x00-\x1f\x7f]", "", str(body.get("authorName") or "")).strip()[:80] if wcfg.get("collectName") else ""
        now = time.time()

        async with DB.write():
            await DB.execute(
                "INSERT INTO pledges (id, session_code, entity_id, entity_name, entity_type, author_name, pledge_text, moderation_status, display_count, last_displayed_at, idempotency_key, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)",
                (pid, code, ent["id"], ent["name"], ent["type"], author_name, pledge_text, mod_status, idem, now),
            )
        row = await db_one("SELECT * FROM pledges WHERE id=?", pid)
        pledge_obj = _serialize_pledge(row)
        if wcfg.get("collectName") and wcfg.get("consentEnabled", True) and log_dpdp_consent:
            await log_dpdp_consent("action_wall", code, pid, ent["name"], author_name, "", str(wcfg.get("consentText") or DEFAULT_CONSENT_TEXT))

        await broadcast_pledge(code, {
            "type": "pledge_new",
            "pledge": pledge_obj,
        })
        return web.json_response({"ok": True, "duplicate": False, "pledge": pledge_obj})

    # ── Moderation, Settings & Display Tracking ───────────────────────────────

    async def api_moderate(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        pid = req.match_info["pledge_id"]
        body = await req.json()
        action = str(body.get("action") or "").lower()
        status_map = {"approve": "approved", "hide": "hidden", "reject": "rejected", "pending": "pending"}
        require(action in status_map, "Invalid moderation action.")
        new_status = status_map[action]

        row = await db_one("SELECT * FROM pledges WHERE id=? AND session_code=?", pid, code)
        if not row:
            fail("Pledge not found.", 404)

        async with DB.write():
            await DB.execute("UPDATE pledges SET moderation_status=? WHERE id=?", (new_status, pid))
        updated = await db_one("SELECT * FROM pledges WHERE id=?", pid)
        pledge_obj = _serialize_pledge(updated)
        await broadcast_pledge(code, {"type": "pledge_moderated", "pledge": pledge_obj})
        return web.json_response({"ok": True, "pledge": pledge_obj})

    async def api_settings(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        sess = await db_one("SELECT * FROM pledge_sessions WHERE code=?", code)
        if not sess:
            fail("Session not found.", 404)
        body = await req.json()

        status = str(body.get("status") or sess["status"]).lower()
        require(status in ("open", "closed"), "Status must be open or closed.")
        auto_approve = 1 if body.get("autoApprove", bool(sess["auto_approve"])) else 0
        max_chars = max(200, min(3000, int(body.get("maxChars") or sess["max_chars"])))
        reading_wpm = max(80, min(300, int(body.get("readingWpm") or sess["reading_wpm"])))
        min_duration_s = max(4, min(30, int(body.get("minDurationS") or sess["min_duration_s"])))
        paused = 1 if body.get("paused", bool(sess["paused"])) else 0
        wall_cfg = _merge_wall_config(
            sess.get("settings_json"),
            body.get("wallConfig") if isinstance(body.get("wallConfig"), dict) else None,
        )
        settings_json_str = json.dumps({"wallConfig": wall_cfg})

        async with DB.write():
            await DB.execute(
                "UPDATE pledge_sessions SET status=?, auto_approve=?, max_chars=?, reading_wpm=?, min_duration_s=?, paused=?, settings_json=? WHERE code=?",
                (status, auto_approve, max_chars, reading_wpm, min_duration_s, paused, settings_json_str, code),
            )
        snap = await build_pledge_snapshot(code, include_all=False)
        await broadcast_pledge(code, {"type": "session_updated", "session": snap})
        return web.json_response({"ok": True, "session": snap})

    async def api_control(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        body = await req.json()
        cmd = str(body.get("command") or "").lower()
        require(cmd in ("next_arrangement", "pause", "resume", "fullscreen"), "Invalid display command.")
        if cmd in ("pause", "resume"):
            async with DB.write():
                await DB.execute("UPDATE pledge_sessions SET paused=? WHERE code=?", (1 if cmd == "pause" else 0, code))
        await broadcast_pledge(code, {"type": "display_command", "command": cmd})
        return web.json_response({"ok": True, "command": cmd})

    async def api_mark_displayed(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        body = await req.json()
        ids = [str(x) for x in (body.get("pledgeIds") or [])][:12]
        if ids:
            now = time.time()
            placeholders = ",".join("?" for _ in ids)
            async with DB.write():
                await DB.execute(
                    f"UPDATE pledges SET display_count = display_count + 1, last_displayed_at = ? WHERE session_code = ? AND id IN ({placeholders})",
                    (now, code, *ids),
                )
        return web.json_response({"ok": True})

    # ── QR & Export ───────────────────────────────────────────────────────────

    async def api_qr(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        join_url = f"{public_origin(req)}/pledge/play/{code}"
        qr = qrcode.QRCode(border=2, box_size=10, error_correction=qrcode.constants.ERROR_CORRECT_M)
        qr.add_data(join_url)
        qr.make(fit=True)
        img = qr.make_image(fill_color="#173E55", back_color="#FFFFFF")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return web.Response(body=buf.getvalue(), content_type="image/png")

    async def api_export(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        fmt = (req.query.get("format") or "json").lower()
        snap = await build_pledge_snapshot(code, include_all=True)

        if fmt == "csv":
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(["Entity Name", "Entity Type", "Pledge ID", "Status", "Display Count", "Submitted At", "Pledge Text"])
            for col in snap["collections"]:
                for p in col["pledges"]:
                    writer.writerow([
                        col["entityName"], col["entityType"], p["id"],
                        p["moderationStatus"], p["displayCount"], p["createdAt"], p["pledgeText"],
                    ])
            return web.Response(
                text=buf.getvalue(),
                content_type="text/csv",
                headers={"Content-Disposition": f'attachment; filename="vsk_pledge_{code}.csv"'},
            )

        return web.Response(
            text=json.dumps(snap, ensure_ascii=False, indent=2),
            content_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="vsk_pledge_{code}.json"'},
        )

    # ── WebSocket Hub ─────────────────────────────────────────────────────────

    async def ws_pledge(req: web.Request) -> web.WebSocketResponse:
        code = req.match_info["code"].upper()
        role = (req.query.get("role") or "display").lower()
        ws = web.WebSocketResponse(heartbeat=25)
        await ws.prepare(req)

        cid = id(ws)
        PLEDGE_WS_HUB[code][cid] = {"ws": ws, "role": role}
        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT and msg.data == "ping":
                    await _ws_send(ws, {"type": "pong"})
                elif msg.type in (WSMsgType.ERROR, WSMsgType.CLOSE):
                    break
        finally:
            PLEDGE_WS_HUB[code].pop(cid, None)
            if not PLEDGE_WS_HUB[code]:
                PLEDGE_WS_HUB.pop(code, None)
        return ws

    app.router.add_get("/api/pledge/entities", api_entities)
    app.router.add_get("/api/pledge/sessions", api_list_sessions)
    app.router.add_post("/api/pledge/sessions", api_create_session)
    app.router.add_delete("/api/pledge/sessions/{code}", api_delete_session)
    app.router.add_post("/api/pledge/sessions/{code}/rename", api_rename_session)
    app.router.add_get("/api/pledge/sessions/{code}/state", api_state)
    app.router.add_post("/api/pledge/sessions/{code}/submit", api_submit)
    app.router.add_post("/api/pledge/sessions/{code}/moderate/{pledge_id}", api_moderate)
    app.router.add_post("/api/pledge/sessions/{code}/settings", api_settings)
    app.router.add_post("/api/pledge/sessions/{code}/control", api_control)
    app.router.add_post("/api/pledge/sessions/{code}/displayed", api_mark_displayed)
    app.router.add_get("/api/pledge/sessions/{code}/qr", api_qr)
    app.router.add_get("/api/pledge/sessions/{code}/export", api_export)
    app.router.add_get("/ws/pledge/{code}", ws_pledge)
