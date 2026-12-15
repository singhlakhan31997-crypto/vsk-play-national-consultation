"""VSK PLAY — Roundtable 2.0 Backend Routes, Group Isolation, PPTX/PDF Sync & WebSocket Hub."""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import re
import secrets
import shutil
import time
import unicodedata
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

from aiohttp import WSMsgType, web

from rt2_doc_parser import parse_questions_document
from rt2_exports import build_rt2_ai_txt, build_rt2_docx, build_rt2_xlsx
from rt2_ppt import process_uploaded_presentation

BASE = Path(__file__).resolve().parent
SEED_PATH = BASE / "data" / "roundtable_official_seed.json"
RT2_SCHEMA_PATH = BASE / "rt2_schema.sql"
RT2_UPLOADS_DIR = BASE / "rt2_uploads"
RT2_SLIDES_DIR = BASE / "rt2_slides"

RT2_WS_HUB: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
RT2_PENDING_BC: dict[str, asyncio.Task[Any]] = {}
_RT2_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_MAX_ANSWER_CHARS = 2000


def _clean_rt2_text(val: Any, max_len: int = _MAX_ANSWER_CHARS) -> str:
    txt = unicodedata.normalize("NFC", str(val or ""))
    txt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", txt)
    return txt.strip()[:max_len]


def _rt2_rate_check(key: str, limit: int = 30, window_s: float = 60.0) -> None:
    now = time.time()
    q = _RT2_RATE_BUCKETS[key]
    while q and now - q[0] > window_s:
        q.popleft()
    if len(q) >= limit:
        raise web.HTTPTooManyRequests(
            text=json.dumps({"error": "Too many requests. Please wait a moment."}),
            content_type="application/json",
        )
    q.append(now)
LOGGER = logging.getLogger(__name__)

CORP_GROUP_COLORS = {
    1: "#D97706",  # Attendance — Sovereign Gold
    2: "#059669",  # Assessment — Emerald
    3: "#4F46E5",  # Administration — Corporate Indigo
    4: "#E11D48",  # Accreditation — Rose Crimson
    5: "#0284C7",  # Adaptive Learning — Enterprise Sky
    6: "#4D7C0F",  # Artificial Intelligence — Executive Sage
}


def _load_seed() -> dict[str, Any]:
    return json.loads(SEED_PATH.read_text(encoding="utf-8"))


def _build_entity_map(seed: dict[str, Any]) -> tuple[dict[str, tuple[int, str]], list[dict[str, Any]]]:
    lookup: dict[str, tuple[int, str]] = {}
    entities: list[dict[str, Any]] = []
    for g in seed["groups"]:
        gn = int(g["groupNumber"])
        for st in g["statesUts"]:
            lookup[st.lower()] = (gn, "state_ut")
            entities.append({"name": st, "type": "state_ut", "groupNumber": gn, "groupName": g["name"]})
        ab = g.get("autonomousBody", "")
        if ab:
            etype = "institution" if ab == "NCERT" else "autonomous_body"
            lookup[ab.lower()] = (gn, etype)
            entities.append({"name": ab, "type": etype, "groupNumber": gn, "groupName": g["name"]})
    entities.sort(key=lambda e: e["name"].lower())
    return lookup, entities


def _gen_code(length: int = 6) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


def register_rt2_routes(app: web.Application, helpers: dict[str, Any]) -> None:
    """Attach Roundtable 2.0 schema, REST APIs, WebSocket hub, and UI routes."""
    DB = helpers["DB"]
    make_qr_svg = helpers["make_qr_svg"]
    MOD_KEY = helpers["MOD_KEY"]
    log_dpdp_consent = helpers.get("log_dpdp_consent")

    seed = _load_seed()
    entity_lookup, entity_list = _build_entity_map(seed)

    async def _init_rt2_schema(_app: web.Application) -> None:
        schema_sql = RT2_SCHEMA_PATH.read_text(encoding="utf-8") + """
CREATE TABLE IF NOT EXISTS rt2_slide_files (
  session_code TEXT NOT NULL,
  group_num INTEGER NOT NULL,
  filename TEXT NOT NULL,
  data_b64 TEXT NOT NULL,
  PRIMARY KEY (session_code, group_num, filename)
);
"""
        if DB.writer is not None:
            await DB.writer.executescript(schema_sql)
        elif DB.pool is not None:
            async with DB.pool.connection() as conn:
                await conn.execute(schema_sql)
        # Seed persistent Master Question Bank if empty
        existing_m = await DB.rows("SELECT group_num FROM rt2_master_groups")
        if not existing_m:
            now = time.time()
            async with DB.write():
                for g in seed["groups"]:
                    gn = int(g["groupNumber"])
                    qjson = "[]"
                    await DB.execute(
                        """INSERT INTO rt2_master_groups (group_num, name, color, lead_entity, supporting_body, theme, questions_json, updated_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                        (gn, g["name"], CORP_GROUP_COLORS.get(gn, g["color"]), g["leadEntity"], g.get("autonomousBody", ""), g.get("theme", ""), qjson, now),
                    )
                    await DB.execute(
                        """INSERT INTO rt2_master_versions (id, group_num, version_num, source, note, questions_json, created_at)
                           VALUES (?, ?, 1, 'seed', 'Initial Official Seed', ?, ?)""",
                        (f"MV-{secrets.token_hex(5).upper()}", gn, qjson, now),
                    )

    app.on_startup.append(_init_rt2_schema)

    async def _db_exec(query: str, params: tuple[Any, ...] = ()) -> None:
        async with DB.write():
            await DB.execute(query, params)

    async def _get_session(code: str) -> dict[str, Any] | None:
        return await DB.one("SELECT * FROM rt2_sessions WHERE code = ?", code.upper())

    async def _get_groups(code: str) -> list[dict[str, Any]]:
        rows = await DB.rows("SELECT * FROM rt2_groups WHERE session_code = ? ORDER BY group_num", code.upper())
        for r in rows:
            r["entities"] = json.loads(r.get("entities_json") or "[]")
            r["questions"] = json.loads(r.get("questions_json") or "[]")
        return rows

    async def _get_presentations(code: str) -> list[dict[str, Any]]:
        rows = await DB.rows("SELECT * FROM rt2_presentations WHERE session_code = ? ORDER BY group_num", code.upper())
        for r in rows:
            r["slides"] = json.loads(r.get("slides_json") or "[]")
        return rows

    async def _ws_send(ws: web.WebSocketResponse, payload: dict[str, Any]) -> None:
        if ws.closed:
            return
        try:
            await ws.send_json(payload)
        except Exception:
            pass

    async def _broadcast_event(code: str, event_type: str, payload: dict[str, Any], target_group: int | None = None) -> None:
        conns = list(RT2_WS_HUB.get(code, {}).values())
        if not conns:
            return
        msg = {"type": event_type, **payload}
        tasks = []
        for c in conns:
            if target_group is not None and c["role"] == "coordinator" and c.get("group") != target_group:
                continue
            tasks.append(_ws_send(c["ws"], msg))
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    def _schedule_pulse(code: str, target_group: int | None = None) -> None:
        if code in RT2_PENDING_BC:
            return

        async def _flush() -> None:
            await asyncio.sleep(0.12)
            RT2_PENDING_BC.pop(code, None)
            await _broadcast_event(code, "rt2_refresh", {"ts": time.time(), "group": target_group}, target_group)

        RT2_PENDING_BC[code] = asyncio.create_task(_flush())

    def _check_mod(request: web.Request, sess: dict[str, Any]) -> bool:
        key = request.headers.get("X-Mod-Key") or request.query.get("modKey") or ""
        return key in (MOD_KEY, sess["mod_key"])

    def _check_coord(request: web.Request, sess: dict[str, Any], groups: list[dict[str, Any]], group_num: int) -> bool:
        if _check_mod(request, sess):
            return True
        tok = request.headers.get("X-Coord-Token") or request.query.get("token") or ""
        for g in groups:
            if g["group_num"] == group_num and g["coordinator_token"] == tok:
                return True
        return False

    # ── UI Shell & Slide Static Routes ──────────────────────────────────────────

    async def rt2_shell(request: web.Request) -> web.Response:
        html_path = BASE / "static" / "rt2.html"
        return web.FileResponse(html_path, headers={"Cache-Control": "no-store"})

    async def rt2_slide_file(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        fname = request.match_info["fname"]
        if "/" in fname or "\\" in fname or ".." in fname:
            raise web.HTTPBadRequest()
        fpath = RT2_SLIDES_DIR / code / f"g{gnum:02d}" / fname
        if fpath.is_file():
            return web.FileResponse(fpath, headers={"Cache-Control": "public, max-age=86400"})
        row = await DB.one(
            "SELECT data_b64 FROM rt2_slide_files WHERE session_code = ? AND group_num = ? AND filename = ?",
            code, gnum, fname,
        )
        if not row:
            raise web.HTTPNotFound()
        raw = base64.b64decode(row["data_b64"])
        try:
            fpath.parent.mkdir(parents=True, exist_ok=True)
            fpath.write_bytes(raw)
        except Exception:
            pass
        ct = "image/webp" if fname.lower().endswith(".webp") else "image/png"
        return web.Response(body=raw, content_type=ct, headers={"Cache-Control": "public, max-age=86400"})

    # ── Seed & Session Creation ─────────────────────────────────────────────────

    async def api_seed(request: web.Request) -> web.Response:
        return web.json_response({
            "eventTitle": seed.get("eventTitle", "National Consultation"),
            "entities": entity_list,
            "groups": [
                {
                    "groupNumber": int(g["groupNumber"]),
                    "code": g["code"],
                    "name": g["name"],
                    "color": CORP_GROUP_COLORS.get(int(g["groupNumber"]), g["color"]),
                    "leadEntity": g["leadEntity"],
                    "supportingBody": g.get("autonomousBody", ""),
                    "theme": g.get("theme", ""),
                    "statesUts": g["statesUts"],
                    "questions": g["questions"],
                }
                for g in seed["groups"]
            ],
        })

    async def api_create_session(request: web.Request) -> web.Response:
        body = await request.json()
        mod_key = body.get("modKey") or request.headers.get("X-Mod-Key") or ""
        if mod_key != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)

        code = _gen_code(6)
        while await _get_session(code):
            code = _gen_code(6)

        now = time.time()
        title = (body.get("title") or "National Consultation").strip()[:140]
        collect_name = 1 if body.get("collectName") else 0
        voice_enabled = 1 if body.get("voiceEnabled", True) else 0
        allow_edit = 1 if body.get("allowEdit", True) else 0
        status = body.get("initialStatus") or "joining"
        presenter_code = _gen_code(6)

        master_rows = await DB.rows("SELECT * FROM rt2_master_groups ORDER BY group_num")
        master_map = {int(r["group_num"]): r for r in master_rows}
        custom_groups = {int(g["groupNumber"]): g for g in (body.get("groups") or []) if "groupNumber" in g}
        coord_links: list[dict[str, Any]] = []

        cfg_init = dict(body.get("config") or {})
        cfg_init["collectDesignation"] = bool(body.get("collectDesignation", cfg_init.get("collectDesignation", False)))
        if "spotlightAuto" not in cfg_init:
            cfg_init["spotlightAuto"] = bool(body.get("spotlightAuto", True))
        if cfg_init["spotlightAuto"] and "spotlightStartedAt" not in cfg_init:
            cfg_init["spotlightStartedAt"] = now
        async with DB.write():
            await DB.execute(
                """INSERT INTO rt2_sessions
                   (code, title, status, collect_name, voice_enabled, allow_edit, joining_open, submissions_open, show_qr, display_mode, active_pres_group, active_slide_idx, presenter_code, presenter_group, mod_key, config_json, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, 'joining', 1, 0, ?, 1, ?, ?, ?, ?)""",
                (code, title, status, collect_name, voice_enabled, allow_edit, presenter_code, mod_key, json.dumps(cfg_init), now, now),
            )
            for g in seed["groups"]:
                gn = int(g["groupNumber"])
                mg = master_map.get(gn, {})
                cg = custom_groups.get(gn, {})
                lead = (cg.get("leadEntity") or mg.get("lead_entity") or g["leadEntity"]).strip()
                supp = (cg.get("supportingBody") or mg.get("supporting_body") or g.get("autonomousBody") or "").strip()
                questions = cg.get("questions") or (json.loads(mg["questions_json"]) if mg.get("questions_json") else g["questions"])
                ctok = secrets.token_urlsafe(10)
                entities = [{"name": s, "type": "state_ut"} for s in g["statesUts"]]
                if supp:
                    entities.append({"name": supp, "type": "autonomous_body"})

                await DB.execute(
                    """INSERT INTO rt2_groups
                       (session_code, group_num, code, name, color, lead_entity, supporting_body, theme, coordinator_token, entities_json, questions_json, coord_last_seen)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)""",
                    (
                        code, gn, g["code"], cg.get("name") or g["name"],
                        CORP_GROUP_COLORS.get(gn, g["color"]), lead, supp,
                        cg.get("theme") or g.get("theme", ""), ctok,
                        json.dumps(entities), json.dumps(questions),
                    ),
                )
                await DB.execute(
                    """INSERT INTO rt2_presentations (session_code, group_num, status) VALUES (?, ?, 'awaiting')""",
                    (code, gn),
                )
                await DB.execute(
                    """INSERT INTO rt2_question_versions (id, session_code, group_num, version_num, source, note, questions_json, created_at)
                       VALUES (?, ?, ?, 1, 'seed', 'Initial Official Seed', ?, ?)""",
                    (f"QV-{secrets.token_hex(5).upper()}", code, gn, json.dumps(questions), now),
                )
                coord_links.append({"groupNumber": gn, "name": g["name"], "token": ctok})

        return web.json_response({
            "code": code,
            "title": title,
            "presenterCode": presenter_code,
            "coordinators": coord_links,
        })

    async def api_list_sessions(request: web.Request) -> web.Response:
        if request.headers.get("X-Mod-Key") != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        rows = await DB.rows("SELECT code, title, status, collect_name, created_at, updated_at FROM rt2_sessions ORDER BY created_at DESC LIMIT 20")
        return web.json_response({"sessions": rows})

    async def api_delete_session(request: web.Request) -> web.Response:
        if request.headers.get("X-Mod-Key") != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        code = request.match_info["code"].upper()
        async with DB.write():
            for tbl in ("rt2_slide_files", "rt2_events", "rt2_suggestions", "rt2_participants", "rt2_presentations", "rt2_question_versions", "rt2_groups"):
                await DB.execute(f"DELETE FROM {tbl} WHERE session_code = ?", (code,))
            await DB.execute("DELETE FROM rt2_sessions WHERE code = ?", (code,))
        return web.json_response({"ok": True, "deleted": code})

    async def api_qr_svg(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        pub_origin = (os.getenv("PUBLIC_ORIGIN") or "").strip().rstrip("/")
        if pub_origin:
            base_url = pub_origin
        else:
            proto = (request.headers.get("X-Forwarded-Proto") or request.scheme or "http").split(",")[0].strip()
            host = (request.headers.get("X-Forwarded-Host") or request.host).split(",")[0].strip()
            base_url = f"{proto}://{host}"
        join_url = f"{base_url}/rt2/play/{code}"
        svg = make_qr_svg(join_url)
        return web.Response(body=svg, content_type="image/svg+xml", headers={"Cache-Control": "no-store"})

    # ── Participant Join ────────────────────────────────────────────────────────

    async def api_join(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)

        body = await request.json()
        existing_tok = (body.get("token") or "").strip()
        if existing_tok:
            ex = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, existing_tok)
            if ex:
                await _db_exec("UPDATE rt2_participants SET last_seen = ? WHERE id = ?", (time.time(), ex["id"]))
                return web.json_response({
                    "participantId": ex["id"],
                    "token": ex["token"],
                    "groupNumber": ex["group_num"],
                    "entityName": ex["entity_name"],
                    "organisation": ex["organisation"],
                    "displayName": ex["display_name"],
                })

        if not sess["joining_open"]:
            return web.json_response({"error": "Participant joining is currently closed by the Moderator."}, status=403)
        _rt2_rate_check(f"rt2_join:{request.remote or 'local'}", limit=1500, window_s=60.0)

        entity_name = _clean_rt2_text(body.get("entityName"), 120)
        if not entity_name:
            return web.json_response({"error": "Please select your State / UT / CAB."}, status=400)

        mapped = entity_lookup.get(entity_name.lower())
        if not mapped:
            for k, v in entity_lookup.items():
                if entity_name.lower() in k or k in entity_name.lower():
                    mapped = v
                    break
        if not mapped:
            return web.json_response({"error": f"Unknown State/UT/CAB: {entity_name}"}, status=400)

        group_num, entity_type = mapped
        cfg_obj = json.loads(sess.get("config_json") or "{}")
        collect_desig = bool(cfg_obj.get("collectDesignation", False))
        consent_req = bool(cfg_obj.get("consentEnabled", True))
        organisation = _clean_rt2_text(body.get("designation") or body.get("organisation"), 100) if collect_desig else ""
        display_name = _clean_rt2_text(body.get("displayName"), 80) if sess["collect_name"] else ""
        if sess["collect_name"] and not display_name:
            return web.json_response({"error": "Please enter your name."}, status=400)
        if collect_desig and not organisation:
            return web.json_response({"error": "Please enter your designation."}, status=400)
        if (sess["collect_name"] or collect_desig) and consent_req and not bool(body.get("consentAccepted")):
            return web.json_response({"error": "Please accept the DPDP consent notice to join."}, status=400)

        pid = f"P-{secrets.token_hex(5).upper()}"
        tok = secrets.token_urlsafe(16)
        now = time.time()
        await _db_exec(
            """INSERT INTO rt2_participants
               (id, session_code, group_num, entity_name, entity_type, organisation, display_name, token, submitted_all, joined_at, last_seen)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)""",
            (pid, code, group_num, entity_name, entity_type, organisation, display_name, tok, now, now),
        )
        if (sess["collect_name"] or collect_desig) and consent_req and log_dpdp_consent:
            c_txt = str(cfg_obj.get("consentText") or "Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this Knowledge Exchange Lab session.")
            await log_dpdp_consent("knowledge_exchange_lab", code, pid, entity_name, display_name, organisation, c_txt)
        _schedule_pulse(code, group_num)
        resp = web.json_response({
            "participantId": pid,
            "token": tok,
            "groupNumber": group_num,
            "entityName": entity_name,
            "organisation": organisation,
            "displayName": display_name,
        })
        resp.set_cookie(f"rt2_ptok_{code}", tok, max_age=7 * 86400, path="/", samesite="Lax")
        return resp

    # ── State Snapshot (Role-Isolated) ──────────────────────────────────────────

    async def api_state(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)

        role = (request.query.get("role") or "display").lower()
        groups = await _get_groups(code)
        presentations = await _get_presentations(code)
        pres_map = {p["group_num"]: p for p in presentations}
        now = time.time()

        cfg_obj = json.loads(sess.get("config_json") or "{}")
        base_session = {
            "code": sess["code"],
            "title": sess["title"],
            "status": sess["status"],
            "collectName": bool(sess["collect_name"]),
            "collectDesignation": bool(cfg_obj.get("collectDesignation", False)),
            "consentEnabled": bool(cfg_obj.get("consentEnabled", True)),
            "consentText": str(cfg_obj.get("consentText") or "Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this Knowledge Exchange Lab session."),
            "voiceEnabled": bool(sess["voice_enabled"]),
            "allowEdit": bool(sess["allow_edit"]),
            "joiningOpen": bool(sess["joining_open"]),
            "submissionsOpen": bool(sess["submissions_open"]),
            "showQr": bool(sess["show_qr"]),
            "displayMode": sess["display_mode"],
            "activePresGroup": sess["active_pres_group"],
            "activeSlideIdx": sess["active_slide_idx"],
            "presenterGroup": sess["presenter_group"],
            "spotlightGroup": int(cfg_obj.get("spotlightGroup", 0)),
            "spotlightAuto": bool(cfg_obj.get("spotlightAuto", True)),
            "spotlightSeconds": int(cfg_obj.get("spotlightSeconds", 12)),
            "spotlightStartedAt": float(cfg_obj.get("spotlightStartedAt", 0)),
            "fullPresView": bool(cfg_obj.get("fullPresView", False)),
            "questionsLocked": bool(cfg_obj.get("questionsLocked", False)),
            "serverNow": now,
        }

        if role == "participant":
            tok = request.headers.get("X-Part-Token") or request.query.get("token") or ""
            me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, tok) if tok else None
            my_group = next((g for g in groups if me and g["group_num"] == me["group_num"]), None)
            my_suggs = await DB.rows(
                "SELECT * FROM rt2_suggestions WHERE session_code = ? AND participant_id = ? ORDER BY created_at ASC",
                code, me["id"],
            ) if me else []
            pub_pres = {
                gn: {
                    "groupNum": gn,
                    "status": p["status"],
                    "slideCount": p["slide_count"],
                    "slides": p["slides"],
                }
                for gn, p in pres_map.items()
                if p["status"] == "published"
            }
            is_lead = bool(me and my_group and me["entity_name"].lower() == my_group["lead_entity"].lower())
            cfg_obj = json.loads(sess.get("config_json") or "{}")
            lead_can_present = bool(cfg_obj.get("leadCanPresent", True))
            can_present = bool(is_lead and lead_can_present and me["group_num"] == sess["active_pres_group"])
            return web.json_response({
                "session": base_session,
                "participant": {
                    "id": me["id"],
                    "groupNumber": me["group_num"],
                    "entityName": me["entity_name"],
                    "organisation": me["organisation"],
                    "displayName": me["display_name"],
                    "submittedAll": bool(me["submitted_all"]),
                    "isLead": is_lead,
                    "canPresent": can_present,
                } if me else None,
                "group": {
                    "groupNumber": my_group["group_num"],
                    "code": my_group["code"],
                    "name": my_group["name"],
                    "color": my_group["color"],
                    "leadEntity": my_group["lead_entity"],
                    "supportingBody": my_group["supporting_body"],
                    "theme": my_group["theme"],
                    "questions": my_group["questions"],
                } if my_group else None,
                "suggestions": my_suggs,
                "publishedPresentations": pub_pres,
            })

        if role == "coordinator":
            gnum = int(request.query.get("group") or 0)
            if not _check_coord(request, sess, groups, gnum):
                return web.json_response({"error": "Unauthorized coordinator access"}, status=403)
            await _db_exec("UPDATE rt2_groups SET coord_last_seen = ? WHERE session_code = ? AND group_num = ?", (now, code, gnum))
            grp = next((g for g in groups if g["group_num"] == gnum), None)
            parts = await DB.rows("SELECT * FROM rt2_participants WHERE session_code = ? AND group_num = ? ORDER BY joined_at ASC", code, gnum)
            suggs = await DB.rows("SELECT * FROM rt2_suggestions WHERE session_code = ? AND group_num = ? ORDER BY created_at DESC", code, gnum)
            for s in suggs:
                s["revisionHistory"] = json.loads(s.get("revision_history_json") or "[]")
            org_counts: dict[str, int] = defaultdict(int)
            for p in parts:
                org_counts[p["entity_name"]] += 1
            group_entities = [
                (e["name"] if isinstance(e, dict) else str(e))
                for e in (grp["entities"] if grp else [])
            ]
            for k in org_counts:
                if k not in group_entities:
                    group_entities.append(k)
            lead_name = (grp["lead_entity"] if grp else "").lower()
            org_breakdown = [
                {
                    "name": ent,
                    "count": org_counts.get(ent, 0),
                    "isLead": ent.lower() == lead_name,
                }
                for ent in group_entities
            ]
            org_breakdown.sort(key=lambda item: (-item["count"], not item["isLead"], item["name"]))
            responded_ids = {s["participant_id"] for s in suggs}
            return web.json_response({
                "session": base_session,
                "group": grp,
                "participants": parts,
                "suggestions": suggs,
                "presentation": pres_map.get(gnum),
                "stats": {
                    "participantsJoined": len(parts),
                    "participantsResponded": len(responded_ids),
                    "totalSuggestions": len(suggs),
                    "orgsJoined": sum(1 for v in org_counts.values() if v > 0),
                    "totalOrgs": len(grp["entities"]) if grp else 0,
                    "orgBreakdown": org_breakdown,
                },
            })

        if role == "presenter":
            pcode = (request.headers.get("X-Presenter-Code") or request.query.get("presenterCode") or "").upper()
            if not _check_mod(request, sess) and pcode != sess["presenter_code"]:
                return web.json_response({"error": "Invalid Presenter Access Code"}, status=403)
            ag = sess["active_pres_group"]
            grp = next((g for g in groups if g["group_num"] == ag), None)
            pres = pres_map.get(ag)
            return web.json_response({
                "session": base_session,
                "group": {
                    "groupNumber": grp["group_num"],
                    "name": grp["name"],
                    "leadEntity": grp["lead_entity"],
                    "supportingBody": grp["supporting_body"],
                } if grp else None,
                "presentation": pres,
            })

        parts_all = await DB.rows(
            "SELECT id, group_num, entity_name, organisation, display_name, submitted_all, joined_at FROM rt2_participants WHERE session_code = ? ORDER BY joined_at DESC",
            code,
        )
        suggs_all = await DB.rows("SELECT id, group_num, participant_id, status, is_pinned, is_submitted FROM rt2_suggestions WHERE session_code = ?", code)
        ans_counts: dict[str, int] = defaultdict(int)
        for s in suggs_all:
            ans_counts[s["participant_id"]] += 1
        group_stats = []
        total_responded = len({s["participant_id"] for s in suggs_all})
        for g in groups:
            gn = g["group_num"]
            gp = [p for p in parts_all if p["group_num"] == gn]
            gs = [s for s in suggs_all if s["group_num"] == gn]
            resp_cnt = len({s["participant_id"] for s in gs})
            pct = round((resp_cnt / len(gp)) * 100) if gp else 0
            p_info = pres_map.get(gn, {})
            state_counts: dict[str, int] = defaultdict(int)
            for p in gp:
                state_counts[p["entity_name"]] += 1
            item: dict[str, Any] = {
                "groupNumber": gn,
                "code": g["code"],
                "name": g["name"],
                "color": g["color"],
                "leadEntity": g["lead_entity"],
                "supportingBody": g["supporting_body"],
                "autonomousBody": g["supporting_body"],
                "statesUts": [e["name"] if isinstance(e, dict) else str(e) for e in g["entities"] if (e.get("type") == "state_ut" if isinstance(e, dict) else True)],
                "entities": [e["name"] if isinstance(e, dict) else str(e) for e in g["entities"]],
                "stateCounts": dict(state_counts),
                "participantCount": len(gp),
                "participantsJoined": len(gp),
                "participantsResponded": resp_cnt,
                "yetToRespond": max(0, len(gp) - resp_cnt),
                "suggestionsCount": len(gs),
                "respondedPct": pct,
                "presentation": {
                    "status": p_info.get("status", "awaiting"),
                    "slideCount": p_info.get("slide_count", 0),
                    "slides": p_info.get("slides", []),
                    "filename": p_info.get("filename", ""),
                },
            }
            if role == "moderator":
                item["coordinatorToken"] = g["coordinator_token"]
                item["coordinatorOnline"] = (now - float(g.get("coord_last_seen") or 0)) < 35
                item["questions"] = g["questions"]
                item["participants"] = [
                    {
                        "id": p["id"],
                        "entityName": p["entity_name"],
                        "organisation": p.get("organisation") or "",
                        "displayName": p.get("display_name") or "",
                        "submittedAll": bool(p["submitted_all"]),
                        "answeredCount": ans_counts.get(p["id"], 0),
                    }
                    for p in gp
                ]
            group_stats.append(item)

        if role == "display":
            ag = sess["active_pres_group"]
            active_grp = next((g for g in groups if g["group_num"] == ag), None)
            active_pres = pres_map.get(ag)
            return web.json_response({
                "session": base_session,
                "stats": {
                    "totalParticipants": len(parts_all),
                    "totalSuggestions": len(suggs_all),
                    "totalResponded": total_responded,
                    "activeGroups": len(groups),
                },
                "groups": group_stats,
                "activePresentation": {
                    "groupNumber": ag,
                    "groupName": active_grp["name"] if active_grp else "",
                    "leadEntity": active_grp["lead_entity"] if active_grp else "",
                    "supportingBody": active_grp["supporting_body"] if active_grp else "",
                    "slides": active_pres["slides"] if active_pres else [],
                    "slideCount": active_pres["slide_count"] if active_pres else 0,
                },
            })

        if not _check_mod(request, sess):
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        cfg_obj = json.loads(sess.get("config_json") or "{}")
        events = await DB.rows("SELECT id, kind, message, created_at FROM rt2_events WHERE session_code = ? ORDER BY created_at DESC LIMIT 15", code)
        return web.json_response({
            "session": {**base_session, "presenterCode": sess["presenter_code"], "leadCanPresent": bool(cfg_obj.get("leadCanPresent", True))},
            "stats": {
                "totalParticipants": len(parts_all),
                "totalSuggestions": len(suggs_all),
                "totalResponded": total_responded,
                "activeGroups": len(groups),
            },
            "groups": group_stats,
            "events": events,
        })

    # ── Suggestions CRUD (Auto-save, Idempotent, Revision History) ──────────────

    async def api_add_suggestion(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)
        if not sess["submissions_open"]:
            return web.json_response({"error": "Response collection is currently paused/closed."}, status=403)

        body = await request.json()
        tok = request.headers.get("X-Part-Token") or body.get("token") or ""
        me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, tok)
        if not me:
            return web.json_response({"error": "Participant session not found"}, status=401)

        if me.get("submitted_all"):
            return web.json_response({"error": "You have already submitted all answers."}, status=403)
        _rt2_rate_check(f"rt2_part:{me['id']}", limit=30, window_s=60.0)

        raw_text = unicodedata.normalize("NFC", str(body.get("text") or ""))
        raw_text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw_text).strip()
        if not raw_text:
            return web.json_response({"error": "Answer text cannot be empty"}, status=400)
        if len(raw_text) > _MAX_ANSWER_CHARS:
            return web.json_response({"error": f"Answer cannot exceed {_MAX_ANSWER_CHARS} characters."}, status=400)
        text = raw_text

        client_uuid = (body.get("clientUuid") or secrets.token_hex(8)).strip()
        existing = await DB.one("SELECT * FROM rt2_suggestions WHERE session_code = ? AND client_uuid = ?", code, client_uuid)
        if existing:
            return web.json_response({"suggestion": existing, "deduplicated": True})

        qid = (body.get("questionId") or "").strip()
        qorder = int(body.get("questionOrder") or 1)
        lang = (body.get("lang") or "en")[:8]
        now = time.time()

        prev_ans = await DB.one(
            "SELECT * FROM rt2_suggestions WHERE session_code = ? AND participant_id = ? AND question_id = ?",
            code, me["id"], qid,
        ) if qid else await DB.one(
            "SELECT * FROM rt2_suggestions WHERE session_code = ? AND participant_id = ? AND question_order = ?",
            code, me["id"], qorder,
        )
        if prev_ans:
            if not sess["allow_edit"]:
                return web.json_response({"error": "Editing is currently disabled."}, status=403)
            async with DB.write():
                await DB.execute(
                    "UPDATE rt2_suggestions SET original_text = ?, lang = ?, updated_at = ? WHERE id = ?",
                    (text, lang, now, prev_ans["id"]),
                )
                await DB.execute("UPDATE rt2_participants SET last_seen = ? WHERE id = ?", (now, me["id"]))
            updated = await DB.one("SELECT * FROM rt2_suggestions WHERE id = ?", prev_ans["id"])
            _schedule_pulse(code, me["group_num"])
            return web.json_response({"suggestion": updated, "updated": True})

        sid = f"S-{secrets.token_hex(6).upper()}"

        async with DB.write():
            await DB.execute(
                """INSERT INTO rt2_suggestions
                   (id, client_uuid, session_code, group_num, participant_id, question_id, question_order, original_text, refined_text, revision_history_json, status, is_pinned, is_duplicate, is_submitted, lang, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '[]', 'new', 0, 0, 0, ?, ?, ?)""",
                (sid, client_uuid, code, me["group_num"], me["id"], qid, qorder, text, lang, now, now),
            )
            await DB.execute("UPDATE rt2_participants SET last_seen = ? WHERE id = ?", (now, me["id"]))

        created = await DB.one("SELECT * FROM rt2_suggestions WHERE id = ?", sid)
        _schedule_pulse(code, me["group_num"])
        return web.json_response({"suggestion": created})

    async def api_patch_suggestion(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sid = request.match_info["sid"]
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)
        sugg = await DB.one("SELECT * FROM rt2_suggestions WHERE id = ? AND session_code = ?", sid, code)
        if not sugg:
            return web.json_response({"error": "Suggestion not found"}, status=404)

        body = await request.json()
        groups = await _get_groups(code)
        now = time.time()

        if _check_coord(request, sess, groups, sugg["group_num"]) and body.get("actor") == "coordinator":
            hist = json.loads(sugg.get("revision_history_json") or "[]")
            refined = body.get("refinedText")
            if refined is not None:
                refined = refined.strip()
                prev = sugg["refined_text"] or sugg["original_text"]
                if refined != prev:
                    hist.append({"prev": prev, "at": now, "by": "coordinator"})
            else:
                refined = sugg["refined_text"]

            status = body.get("status") if body.get("status") in ("new", "reviewed", "excluded") else sugg["status"]
            pinned = int(bool(body["isPinned"])) if "isPinned" in body else sugg["is_pinned"]
            dup = int(bool(body["isDuplicate"])) if "isDuplicate" in body else sugg["is_duplicate"]
            await _db_exec(
                """UPDATE rt2_suggestions
                   SET refined_text = ?, revision_history_json = ?, status = ?, is_pinned = ?, is_duplicate = ?, updated_at = ?
                   WHERE id = ?""",
                (refined, json.dumps(hist), status, pinned, dup, now, sid),
            )
            _schedule_pulse(code, sugg["group_num"])
            return web.json_response({"suggestion": await DB.one("SELECT * FROM rt2_suggestions WHERE id = ?", sid)})

        tok = request.headers.get("X-Part-Token") or body.get("token") or ""
        me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, tok)
        if not me or me["id"] != sugg["participant_id"]:
            return web.json_response({"error": "Unauthorized"}, status=403)
        if not sess["allow_edit"] or not sess["submissions_open"]:
            return web.json_response({"error": "Editing is currently disabled."}, status=403)
        _rt2_rate_check(f"rt2_part:{me['id']}", limit=30, window_s=60.0)

        new_text = _clean_rt2_text(body.get("text"), _MAX_ANSWER_CHARS + 1)
        if not new_text:
            return web.json_response({"error": "Text cannot be empty"}, status=400)
        if len(new_text) > _MAX_ANSWER_CHARS:
            return web.json_response({"error": f"Answer cannot exceed {_MAX_ANSWER_CHARS} characters."}, status=400)
        await _db_exec("UPDATE rt2_suggestions SET original_text = ?, updated_at = ? WHERE id = ?", (new_text, now, sid))
        _schedule_pulse(code, sugg["group_num"])
        return web.json_response({"suggestion": await DB.one("SELECT * FROM rt2_suggestions WHERE id = ?", sid)})

    async def api_delete_suggestion(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sid = request.match_info["sid"]
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)
        sugg = await DB.one("SELECT * FROM rt2_suggestions WHERE id = ? AND session_code = ?", sid, code)
        if not sugg:
            return web.json_response({"error": "Suggestion not found"}, status=404)

        tok = request.headers.get("X-Part-Token") or request.query.get("token") or ""
        me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, tok)
        if not me or me["id"] != sugg["participant_id"]:
            return web.json_response({"error": "Unauthorized"}, status=403)
        if not sess["allow_edit"] or not sess["submissions_open"]:
            return web.json_response({"error": "Deleting is disabled."}, status=403)

        await _db_exec("DELETE FROM rt2_suggestions WHERE id = ?", (sid,))
        _schedule_pulse(code, sugg["group_num"])
        return web.json_response({"ok": True})

    async def api_submit_all(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)
        body = await request.json()
        tok = request.headers.get("X-Part-Token") or body.get("token") or ""
        me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, tok)
        if not me:
            return web.json_response({"error": "Participant not found"}, status=401)
        _rt2_rate_check(f"rt2_part:{me['id']}", limit=30, window_s=60.0)
        now = time.time()
        async with DB.write():
            await DB.execute("UPDATE rt2_suggestions SET is_submitted = 1, updated_at = ? WHERE session_code = ? AND participant_id = ?", (now, code, me["id"]))
            await DB.execute("UPDATE rt2_participants SET submitted_all = 1, last_seen = ? WHERE id = ?", (now, me["id"]))
        _schedule_pulse(code, me["group_num"])
        return web.json_response({"ok": True})

    # ── Moderator Controls & Group Config ───────────────────────────────────────

    async def api_control(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        body = await request.json()
        fields: list[str] = []
        vals: list[Any] = []
        mapping = {
            "title": "title",
            "status": "status",
            "collectName": "collect_name",
            "voiceEnabled": "voice_enabled",
            "allowEdit": "allow_edit",
            "joiningOpen": "joining_open",
            "submissionsOpen": "submissions_open",
            "showQr": "show_qr",
            "displayMode": "display_mode",
            "activePresGroup": "active_pres_group",
            "activeSlideIdx": "active_slide_idx",
            "presenterGroup": "presenter_group",
        }
        for k, col in mapping.items():
            if k in body:
                v = body[k]
                if isinstance(v, bool):
                    v = 1 if v else 0
                fields.append(f"{col} = ?")
                vals.append(v)
        if body.get("regeneratePresenterCode"):
            fields.append("presenter_code = ?")
            vals.append(_gen_code(6))
        if any(k in body for k in ("leadCanPresent", "spotlightGroup", "spotlightAuto", "spotlightSeconds", "fullPresView", "questionsLocked", "collectDesignation", "consentEnabled", "consentText")):
            cfg_obj = json.loads(sess.get("config_json") or "{}")
            if "collectDesignation" in body:
                cfg_obj["collectDesignation"] = bool(body["collectDesignation"])
            if "consentEnabled" in body:
                cfg_obj["consentEnabled"] = bool(body["consentEnabled"])
            if "consentText" in body:
                cfg_obj["consentText"] = _clean_rt2_text(body["consentText"], 600)
            if "leadCanPresent" in body:
                cfg_obj["leadCanPresent"] = bool(body["leadCanPresent"])
            if "fullPresView" in body:
                cfg_obj["fullPresView"] = bool(body["fullPresView"])
            if "questionsLocked" in body:
                cfg_obj["questionsLocked"] = bool(body["questionsLocked"])
            if "spotlightGroup" in body:
                cfg_obj["spotlightGroup"] = max(0, min(6, int(body["spotlightGroup"])))
                if "spotlightAuto" not in body:
                    cfg_obj["spotlightAuto"] = False
            if "spotlightAuto" in body:
                cfg_obj["spotlightAuto"] = bool(body["spotlightAuto"])
                if cfg_obj["spotlightAuto"]:
                    cfg_obj["spotlightStartedAt"] = time.time()
            if "spotlightSeconds" in body:
                cfg_obj["spotlightSeconds"] = max(5, min(120, int(body["spotlightSeconds"])))
                if cfg_obj.get("spotlightAuto"):
                    cfg_obj["spotlightStartedAt"] = time.time()
            fields.append("config_json = ?")
            vals.append(json.dumps(cfg_obj))
        if fields:
            fields.append("updated_at = ?")
            vals.append(time.time())
            vals.append(code)
            async with DB.write():
                await DB.execute(f"UPDATE rt2_sessions SET {', '.join(fields)} WHERE code = ?", tuple(vals))
                if body.get("displayMode") == "presentation":
                    target_g = int(body.get("activePresGroup") or sess["active_pres_group"] or 1)
                    pres_rows = await DB.rows("SELECT group_num, status, slide_count FROM rt2_presentations WHERE session_code = ? AND slide_count > 0 ORDER BY group_num ASC", code)
                    if pres_rows:
                        chosen = next((pr for pr in pres_rows if int(pr["group_num"]) == target_g), pres_rows[0])
                        cg = int(chosen["group_num"])
                        if cg != target_g or "activePresGroup" not in body:
                            await DB.execute("UPDATE rt2_sessions SET active_pres_group = ?, active_slide_idx = 0 WHERE code = ?", (cg, code))
                        if chosen["status"] != "published":
                            await DB.execute("UPDATE rt2_presentations SET status = 'published' WHERE session_code = ? AND group_num = ?", (code, cg))
            await _broadcast_event(code, "rt2_refresh", {"ts": time.time()})
        return web.json_response({"ok": True, "session": await _get_session(code)})

    async def _save_q_version(code: str, gnum: int, questions: list[dict[str, Any]], source: str, note: str = "") -> int:
        row = await DB.one(
            "SELECT COALESCE(MAX(version_num), 0) AS mx FROM rt2_question_versions WHERE session_code = ? AND group_num = ?",
            code, gnum,
        )
        vnum = int(row["mx"] if row else 0) + 1
        vid = f"QV-{secrets.token_hex(5).upper()}"
        await _db_exec(
            """INSERT INTO rt2_question_versions (id, session_code, group_num, version_num, source, note, questions_json, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (vid, code, gnum, vnum, source, note, json.dumps(questions), time.time()),
        )
        return vnum

    async def api_update_group_config(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        if json.loads(sess.get("config_json") or "{}").get("questionsLocked"):
            return web.json_response({"error": "Questions are locked by Moderator. Unlock first to edit."}, status=403)
        body = await request.json()
        fields: list[str] = []
        vals: list[Any] = []
        if "leadEntity" in body:
            fields.append("lead_entity = ?")
            vals.append(body["leadEntity"].strip())
        if "supportingBody" in body:
            fields.append("supporting_body = ?")
            vals.append(body["supportingBody"].strip())
        if "questions" in body and isinstance(body["questions"], list):
            qs_clean = []
            for idx, q in enumerate(body["questions"], 1):
                qs_clean.append({
                    "id": q.get("id") or f"g{gnum}_q{idx}",
                    "order": idx,
                    "prompt": str(q.get("prompt") or "").strip(),
                    "subquestions": [str(s).strip() for s in (q.get("subquestions") or []) if str(s).strip()],
                })
            fields.append("questions_json = ?")
            vals.append(json.dumps(qs_clean))
            await _save_q_version(code, gnum, qs_clean, "manual", body.get("note") or "Edited in Moderator Console")
        if fields:
            vals.extend([code, gnum])
            await _db_exec(f"UPDATE rt2_groups SET {', '.join(fields)} WHERE session_code = ? AND group_num = ?", tuple(vals))
            await _broadcast_event(code, "rt2_refresh", {"ts": time.time(), "group": gnum})
        return web.json_response({"ok": True})

    async def api_get_versions(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        rows = await DB.rows(
            "SELECT id, version_num, source, note, questions_json, created_at FROM rt2_question_versions WHERE session_code = ? AND group_num = ? ORDER BY version_num DESC LIMIT 25",
            code, gnum,
        )
        for r in rows:
            r["questions"] = json.loads(r.get("questions_json") or "[]")
        return web.json_response({"versions": rows})

    async def api_restore_version(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        vid = request.match_info["vid"]
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        if json.loads(sess.get("config_json") or "{}").get("questionsLocked"):
            return web.json_response({"error": "Questions are locked by Moderator. Unlock first to restore."}, status=403)
        ver = await DB.one(
            "SELECT * FROM rt2_question_versions WHERE id = ? AND session_code = ? AND group_num = ?",
            vid, code, gnum,
        )
        if not ver:
            return web.json_response({"error": "Version not found"}, status=404)
        qs = json.loads(ver["questions_json"])
        await _save_q_version(code, gnum, qs, "restore", f"Restored from v{ver['version_num']}")
        await _db_exec("UPDATE rt2_groups SET questions_json = ? WHERE session_code = ? AND group_num = ?", (ver["questions_json"], code, gnum))
        await _broadcast_event(code, "rt2_refresh", {"ts": time.time(), "group": gnum})
        return web.json_response({"ok": True})

    async def api_import_doc(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        if json.loads(sess.get("config_json") or "{}").get("questionsLocked"):
            return web.json_response({"error": "Questions are locked by Moderator. Unlock first to import."}, status=403)
        post = await request.post()
        fobj = post.get("file")
        if fobj is None or not hasattr(fobj, "file"):
            return web.json_response({"error": "No .docx or .txt file uploaded"}, status=400)
        filename = fobj.filename or "questions.docx"
        try:
            parsed = parse_questions_document(fobj.file.read(), filename)
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)
        if not parsed:
            return web.json_response({"error": "No group-wise questions detected in document."}, status=400)

        updated_groups: list[int] = []
        for gnum, qs in parsed.items():
            await _save_q_version(code, gnum, qs, "doc_import", f"Imported from {filename}")
            await _db_exec("UPDATE rt2_groups SET questions_json = ? WHERE session_code = ? AND group_num = ?", (json.dumps(qs), code, gnum))
            updated_groups.append(gnum)
        await _broadcast_event(code, "rt2_refresh", {"ts": time.time()})
        return web.json_response({"ok": True, "updatedGroups": sorted(updated_groups), "counts": {str(k): len(v) for k, v in parsed.items()}})

    async def api_switch_group(request: web.Request) -> web.Response:
        """Allow participant who accidentally picked the wrong State/UT/CAB to switch to the right group."""
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)
        body = await request.json()
        tok = request.headers.get("X-Part-Token") or body.get("token") or ""
        me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, tok)
        if not me:
            return web.json_response({"error": "Participant session not found"}, status=401)
        entity_name = (body.get("entityName") or "").strip()
        mapped = entity_lookup.get(entity_name.lower())
        if not mapped:
            return web.json_response({"error": f"Unknown State/UT/CAB: {entity_name}"}, status=400)
        new_group, entity_type = mapped
        organisation = (body.get("organisation") or entity_name).strip()[:100]
        now = time.time()
        async with DB.write():
            await DB.execute(
                "UPDATE rt2_participants SET group_num = ?, entity_name = ?, entity_type = ?, organisation = ?, last_seen = ? WHERE id = ?",
                (new_group, entity_name, entity_type, organisation, now, me["id"]),
            )
            await DB.execute("UPDATE rt2_suggestions SET group_num = ? WHERE session_code = ? AND participant_id = ?", (new_group, code, me["id"]))
            msg = f"{me['id']} switched State/Group: {me['entity_name']} (G{me['group_num']:02d}) → {entity_name} (G{new_group:02d})"
            await DB.execute(
                "INSERT INTO rt2_events (id, session_code, kind, message, created_at) VALUES (?, ?, 'state_switch', ?, ?)",
                (f"EV-{secrets.token_hex(5).upper()}", code, msg, now),
            )
        await _broadcast_event(code, "rt2_refresh", {"ts": now, "group": new_group})
        return web.json_response({"ok": True, "groupNumber": new_group, "entityName": entity_name})

    async def api_resume(request: web.Request) -> web.Response:
        """Resume an existing participant session by Participant ID (e.g. if browser cache cleared)."""
        code = request.match_info["code"].upper()
        body = await request.json()
        pid = (body.get("participantId") or "").strip().upper()
        me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND id = ?", code, pid)
        if not me:
            return web.json_response({"error": "Participant ID not found in this session."}, status=404)
        await _db_exec("UPDATE rt2_participants SET last_seen = ? WHERE id = ?", (time.time(), me["id"]))
        resp = web.json_response({"token": me["token"], "participantId": me["id"], "groupNumber": me["group_num"]})
        resp.set_cookie(f"rt2_ptok_{code}", me["token"], max_age=7 * 86400, path="/", samesite="Lax")
        return resp

    # ── Presentation Upload, Publish & Synchronized Slide Control ───────────────

    async def api_upload_presentation(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)

        post = await request.post()
        fobj = post.get("file")
        if fobj is None or not hasattr(fobj, "file"):
            return web.json_response({"error": "No presentation file uploaded"}, status=400)
        filename = fobj.filename or "presentation.pdf"
        file_bytes = fobj.file.read()
        if not file_bytes:
            return web.json_response({"error": "No presentation file uploaded"}, status=400)

        grp = await DB.one("SELECT * FROM rt2_groups WHERE session_code = ? AND group_num = ?", code, gnum)
        if not grp:
            return web.json_response({"error": "Group not found"}, status=404)

        try:
            ftype, orig_path, slide_urls = await asyncio.to_thread(
                process_uploaded_presentation,
                file_bytes=file_bytes,
                filename=filename,
                upload_dir=RT2_UPLOADS_DIR / code / f"g{gnum:02d}",
                slides_dir=RT2_SLIDES_DIR / code / f"g{gnum:02d}",
                url_prefix=f"/rt2_slides/{code}/{gnum}",
                group_name=grp["name"],
                lead_entity=grp["lead_entity"],
            )
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)
        except Exception as exc:
            return web.json_response({"error": f"Presentation conversion failed: {exc}"}, status=400)

        now = time.time()
        slides_dir = RT2_SLIDES_DIR / code / f"g{gnum:02d}"
        slide_files = sorted(list(slides_dir.glob("slide_*.webp")) + list(slides_dir.glob("slide_*.png")))
        slide_blobs = [
            (code, gnum, sf.name, base64.b64encode(sf.read_bytes()).decode("ascii"))
            for sf in slide_files
        ]
        async with DB.write():
            await DB.execute(
                """INSERT INTO rt2_presentations (session_code, group_num, filename, file_type, original_path, slide_count, slides_json, status, uploaded_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 'ready', ?)
                   ON CONFLICT(session_code, group_num) DO UPDATE SET
                     filename = excluded.filename,
                     file_type = excluded.file_type,
                     original_path = excluded.original_path,
                     slide_count = excluded.slide_count,
                     slides_json = excluded.slides_json,
                     status = 'ready',
                     uploaded_at = excluded.uploaded_at""",
                (code, gnum, filename, ftype, str(orig_path), len(slide_urls), json.dumps(slide_urls), now),
            )
            await DB.execute("DELETE FROM rt2_slide_files WHERE session_code = ? AND group_num = ?", (code, gnum))
            if slide_blobs:
                await DB.executemany(
                    "INSERT INTO rt2_slide_files (session_code, group_num, filename, data_b64) VALUES (?, ?, ?, ?)",
                    slide_blobs,
                )
            if sess["active_pres_group"] == gnum:
                await DB.execute(
                    "UPDATE rt2_sessions SET active_slide_idx = 0, updated_at = ? WHERE code = ?",
                    (now, code),
                )
        await _broadcast_event(code, "rt2_refresh", {"ts": now})
        return web.json_response({
            "ok": True,
            "fileType": ftype,
            "slideCount": len(slide_urls),
            "slides": slide_urls,
        })

    async def api_delete_presentation(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        now = time.time()
        async with DB.write():
            await DB.execute("DELETE FROM rt2_presentations WHERE session_code = ? AND group_num = ?", (code, gnum))
            await DB.execute("DELETE FROM rt2_slide_files WHERE session_code = ? AND group_num = ?", (code, gnum))
            if sess["active_pres_group"] == gnum:
                next_mode = "progress" if sess["display_mode"] == "presentation" else sess["display_mode"]
                await DB.execute(
                    "UPDATE rt2_sessions SET active_slide_idx = 0, display_mode = ?, updated_at = ? WHERE code = ?",
                    (next_mode, now, code),
                )
        for folder in (RT2_SLIDES_DIR / code / f"g{gnum:02d}", RT2_UPLOADS_DIR / code / f"g{gnum:02d}"):
            if folder.exists():
                shutil.rmtree(folder, ignore_errors=True)
        await _broadcast_event(code, "rt2_refresh", {"ts": now})
        return web.json_response({"ok": True})

    async def api_publish_presentation(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        gnum = int(request.match_info["group"])
        sess = await _get_session(code)
        if not sess or not _check_mod(request, sess):
            return web.json_response({"error": "Unauthorized"}, status=403)
        body = await request.json()
        status = body.get("status") if body.get("status") in ("ready", "under_review", "published") else "published"
        async with DB.write():
            await DB.execute("UPDATE rt2_presentations SET status = ? WHERE session_code = ? AND group_num = ?", (status, code, gnum))
            if body.get("activateOnStage"):
                await DB.execute(
                    "UPDATE rt2_sessions SET active_pres_group = ?, active_slide_idx = 0, display_mode = 'presentation', status = 'presentation', updated_at = ? WHERE code = ?",
                    (gnum, time.time(), code),
                )
        await _broadcast_event(code, "rt2_refresh", {"ts": time.time()})
        return web.json_response({"ok": True})

    async def api_slide_nav(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)
        body = await request.json()
        ag = int(body.get("group") or sess["active_pres_group"])
        pcode = (request.headers.get("X-Presenter-Code") or body.get("presenterCode") or "").upper()
        part_tok = request.headers.get("X-Part-Token") or ""
        part_ok = False
        if part_tok:
            me = await DB.one("SELECT * FROM rt2_participants WHERE session_code = ? AND token = ?", code, part_tok)
            grp = await DB.one("SELECT * FROM rt2_groups WHERE session_code = ? AND group_num = ?", code, ag)
            cfg_obj = json.loads(sess.get("config_json") or "{}")
            if me and grp and bool(cfg_obj.get("leadCanPresent", True)) and me["group_num"] == ag and me["entity_name"].lower() == grp["lead_entity"].lower():
                part_ok = True
        if not _check_mod(request, sess) and pcode != sess["presenter_code"] and not part_ok:
            return web.json_response({"error": "Unauthorized slide control"}, status=403)
        pres = await DB.one("SELECT slide_count FROM rt2_presentations WHERE session_code = ? AND group_num = ?", code, ag)
        if not pres or not pres.get("slide_count"):
            return web.json_response({"error": "No presentation slides available for this group."}, status=400)
        max_idx = max(0, int(pres["slide_count"]) - 1)
        idx = max(0, min(max_idx, int(body.get("slideIdx", sess["active_slide_idx"]))))
        await _db_exec(
            "UPDATE rt2_sessions SET active_pres_group = ?, active_slide_idx = ?, updated_at = ? WHERE code = ?",
            (ag, idx, time.time(), code),
        )
        await _broadcast_event(code, "rt2_slide", {"group": ag, "slideIdx": idx})
        return web.json_response({"ok": True, "group": ag, "slideIdx": idx})

    # ── Exports (.xlsx, .docx, .txt) ────────────────────────────────────────────

    async def api_export(request: web.Request) -> web.Response:
        code = request.match_info["code"].upper()
        fmt = request.match_info["fmt"].lower()
        sess = await _get_session(code)
        if not sess:
            return web.json_response({"error": "Session not found"}, status=404)

        groups = await _get_groups(code)
        group_filter = int(request.query["group"]) if request.query.get("group") else None
        if group_filter is not None:
            if not _check_coord(request, sess, groups, group_filter):
                return web.json_response({"error": "Unauthorized"}, status=403)
        elif not _check_mod(request, sess):
            return web.json_response({"error": "Moderator access required for full export"}, status=403)

        parts = await DB.rows("SELECT * FROM rt2_participants WHERE session_code = ?", code)
        suggs = await DB.rows("SELECT * FROM rt2_suggestions WHERE session_code = ?", code)
        tag = f"G{group_filter:02d}" if group_filter else "ALL"

        if fmt == "xlsx":
            data = build_rt2_xlsx(sess, groups, parts, suggs, group_filter)
            return web.Response(
                body=data,
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                headers={"Content-Disposition": f'attachment; filename="VSK_RT2_{code}_{tag}.xlsx"'},
            )
        if fmt == "docx":
            data = build_rt2_docx(sess, groups, parts, suggs, group_filter)
            return web.Response(
                body=data,
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                headers={"Content-Disposition": f'attachment; filename="VSK_RT2_{code}_{tag}.docx"'},
            )
        if fmt == "txt":
            txt = build_rt2_ai_txt(sess, groups, parts, suggs, group_filter)
            return web.Response(
                text=txt,
                content_type="text/plain",
                charset="utf-8",
                headers={"Content-Disposition": f'attachment; filename="VSK_RT2_{code}_{tag}_AI_Ready.txt"'},
            )
        return web.json_response({"error": "Unsupported format"}, status=400)

    # ── WebSocket Hub ───────────────────────────────────────────────────────────

    async def ws_rt2(request: web.Request) -> web.WebSocketResponse:
        code = request.match_info["code"].upper()
        role = (request.query.get("role") or "display").lower()
        gnum = int(request.query.get("group") or 0)
        ws = web.WebSocketResponse(heartbeat=25)
        await ws.prepare(request)

        cid = id(ws)
        RT2_WS_HUB[code][cid] = {"ws": ws, "role": role, "group": gnum}
        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT and msg.data == "ping":
                    await _ws_send(ws, {"type": "pong"})
                elif msg.type in (WSMsgType.ERROR, WSMsgType.CLOSE):
                    break
        finally:
            RT2_WS_HUB[code].pop(cid, None)
            if not RT2_WS_HUB[code]:
                RT2_WS_HUB.pop(code, None)
        return ws

    app.router.add_get("/rt2", rt2_shell)
    app.router.add_get("/rt2/moderator", rt2_shell)
    app.router.add_get("/rt2/moderator/{code}", rt2_shell)
    app.router.add_get("/rt2/play", rt2_shell)
    app.router.add_get("/rt2/play/{code}", rt2_shell)
    app.router.add_get("/rt2/coordinator/{code}/{group}", rt2_shell)
    app.router.add_get("/rt2/display/{code}", rt2_shell)
    app.router.add_get("/rt2/presenter/{code}", rt2_shell)
    app.router.add_get("/rt2_slides/{code}/{group}/{fname}", rt2_slide_file)

    async def api_master_groups(request: web.Request) -> web.Response:
        rows = await DB.rows("SELECT * FROM rt2_master_groups ORDER BY group_num")
        for r in rows:
            r["questions"] = json.loads(r.get("questions_json") or "[]")
        return web.json_response({"groups": rows})

    async def _save_master_version(gnum: int, questions: list[dict[str, Any]], source: str, note: str) -> None:
        row = await DB.one("SELECT COALESCE(MAX(version_num), 0) AS mx FROM rt2_master_versions WHERE group_num = ?", gnum)
        vnum = int(row["mx"] if row else 0) + 1
        await _db_exec(
            "INSERT INTO rt2_master_versions (id, group_num, version_num, source, note, questions_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (f"MV-{secrets.token_hex(5).upper()}", gnum, vnum, source, note, json.dumps(questions), time.time()),
        )

    async def api_master_group_save(request: web.Request) -> web.Response:
        if request.headers.get("X-Mod-Key") != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        gnum = int(request.match_info["group"])
        body = await request.json()
        qs_clean = [
            {
                "id": q.get("id") or f"g{gnum}_q{idx}",
                "order": idx,
                "prompt": str(q.get("prompt") or "").strip(),
                "subquestions": [str(s).strip() for s in (q.get("subquestions") or []) if str(s).strip()],
            }
            for idx, q in enumerate(body.get("questions") or [], 1)
            if str(q.get("prompt") or "").strip()
        ]
        lead = (body.get("leadEntity") or "").strip()
        supp = (body.get("supportingBody") or "").strip()
        await _db_exec(
            "UPDATE rt2_master_groups SET lead_entity = ?, supporting_body = ?, questions_json = ?, updated_at = ? WHERE group_num = ?",
            (lead, supp, json.dumps(qs_clean), time.time(), gnum),
        )
        await _save_master_version(gnum, qs_clean, "manual", "Pre-session Question Bank edit")
        return web.json_response({"ok": True})

    async def api_master_versions(request: web.Request) -> web.Response:
        if request.headers.get("X-Mod-Key") != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        gnum = int(request.match_info["group"])
        rows = await DB.rows("SELECT id, version_num, source, note, questions_json, created_at FROM rt2_master_versions WHERE group_num = ? ORDER BY version_num DESC LIMIT 25", gnum)
        for r in rows:
            r["questions"] = json.loads(r.get("questions_json") or "[]")
        return web.json_response({"versions": rows})

    async def api_master_restore(request: web.Request) -> web.Response:
        if request.headers.get("X-Mod-Key") != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        gnum = int(request.match_info["group"])
        vid = request.match_info["vid"]
        ver = await DB.one("SELECT * FROM rt2_master_versions WHERE id = ? AND group_num = ?", vid, gnum)
        if not ver:
            return web.json_response({"error": "Version not found"}, status=404)
        qs = json.loads(ver["questions_json"])
        await _db_exec("UPDATE rt2_master_groups SET questions_json = ?, updated_at = ? WHERE group_num = ?", (ver["questions_json"], time.time(), gnum))
        await _save_master_version(gnum, qs, "restore", f"Restored from v{ver['version_num']}")
        return web.json_response({"ok": True})

    async def api_master_import_doc(request: web.Request) -> web.Response:
        if request.headers.get("X-Mod-Key") != MOD_KEY:
            return web.json_response({"error": "Invalid Moderator Key"}, status=403)
        post = await request.post()
        fobj = post.get("file")
        if fobj is None or not hasattr(fobj, "file"):
            return web.json_response({"error": "No .docx or .txt file uploaded"}, status=400)
        filename = fobj.filename or "questions.docx"
        parsed = parse_questions_document(fobj.file.read(), filename)
        if not parsed:
            return web.json_response({"error": "No group-wise questions detected in document."}, status=400)
        for gnum, qs in parsed.items():
            await _db_exec("UPDATE rt2_master_groups SET questions_json = ?, updated_at = ? WHERE group_num = ?", (json.dumps(qs), time.time(), gnum))
            await _save_master_version(gnum, qs, "doc_import", f"Imported from {filename}")
        return web.json_response({"ok": True, "updatedGroups": sorted(parsed.keys())})

    app.router.add_get("/api/rt2/seed", api_seed)
    app.router.add_get("/api/rt2/master-groups", api_master_groups)
    app.router.add_post("/api/rt2/master-groups/{group}", api_master_group_save)
    app.router.add_get("/api/rt2/master-groups/{group}/versions", api_master_versions)
    app.router.add_post("/api/rt2/master-groups/{group}/restore/{vid}", api_master_restore)
    app.router.add_post("/api/rt2/master-import-doc", api_master_import_doc)
    app.router.add_get("/api/rt2/sessions", api_list_sessions)
    app.router.add_post("/api/rt2/sessions", api_create_session)
    app.router.add_delete("/api/rt2/sessions/{code}", api_delete_session)
    app.router.add_get("/api/rt2/sessions/{code}/qr.svg", api_qr_svg)
    app.router.add_post("/api/rt2/sessions/{code}/join", api_join)
    app.router.add_post("/api/rt2/sessions/{code}/resume", api_resume)
    app.router.add_post("/api/rt2/sessions/{code}/switch-group", api_switch_group)
    app.router.add_get("/api/rt2/sessions/{code}/state", api_state)
    app.router.add_post("/api/rt2/sessions/{code}/suggestions", api_add_suggestion)
    app.router.add_patch("/api/rt2/sessions/{code}/suggestions/{sid}", api_patch_suggestion)
    app.router.add_delete("/api/rt2/sessions/{code}/suggestions/{sid}", api_delete_suggestion)
    app.router.add_post("/api/rt2/sessions/{code}/submit-all", api_submit_all)
    app.router.add_post("/api/rt2/sessions/{code}/control", api_control)
    app.router.add_post("/api/rt2/sessions/{code}/import-doc", api_import_doc)
    app.router.add_post("/api/rt2/sessions/{code}/groups/{group}/config", api_update_group_config)
    app.router.add_get("/api/rt2/sessions/{code}/groups/{group}/versions", api_get_versions)
    app.router.add_post("/api/rt2/sessions/{code}/groups/{group}/restore/{vid}", api_restore_version)
    app.router.add_post("/api/rt2/sessions/{code}/presentations/{group}", api_upload_presentation)
    app.router.add_delete("/api/rt2/sessions/{code}/presentations/{group}", api_delete_presentation)
    app.router.add_post("/api/rt2/sessions/{code}/presentations/{group}/publish", api_publish_presentation)
    app.router.add_post("/api/rt2/sessions/{code}/slide", api_slide_nav)
    app.router.add_get("/api/rt2/sessions/{code}/export/{fmt}", api_export)
    app.router.add_get("/ws/rt2/{code}", ws_rt2)
