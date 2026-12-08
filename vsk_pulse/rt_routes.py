"""VSK Roundtable Backend Routes, Group Isolation, Timer Engine, AI Jobs & WebSocket Hub."""
from __future__ import annotations

import asyncio
import json
import os
import secrets
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

from aiohttp import ClientSession, FormData, WSMsgType, web

from ppt_engine.adapter import build_rt_engine_payload, build_screen_slides_from_payload
from rt_ai import build_rt_presentation_slides, synthesize_rt_group, synthesize_rt_question
from rt_exports import (
    build_rt_consolidated_pdf,
    build_rt_csv,
    build_rt_pdf,
    build_rt_pptx,
    build_rt_pptx_from_payload,
    build_rt_xlsx,
)

BASE = Path(__file__).resolve().parent
SEED_PATH = BASE / "data" / "roundtable_official_seed.json"
RT_WS_HUB: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
RT_PENDING_BC: dict[str, asyncio.Task[Any]] = {}
RT_DIRTY_BC: set[str] = set()
RT_AI_SEMAPHORE = asyncio.Semaphore(2)


def load_rt_seed() -> dict[str, Any]:
    return json.loads(SEED_PATH.read_text(encoding="utf-8"))


def build_entity_lookup(seed: dict[str, Any]) -> tuple[dict[str, tuple[int, str]], list[dict[str, Any]]]:
    """Map every State/UT (36) and Autonomous Body (6) + NCERT to its exact group."""
    lookup: dict[str, tuple[int, str]] = {}
    entities: list[dict[str, Any]] = []
    for g in seed["groups"]:
        g_num = int(g["groupNumber"])
        for st_name in g["statesUts"]:
            lookup[st_name.lower()] = (g_num, "state_ut")
            entities.append({"name": st_name, "type": "state_ut", "groupNumber": g_num, "groupName": g["name"]})
        ab = g["autonomousBody"]
        etype = "institution" if ab == "NCERT" else "autonomous_body"
        lookup[ab.lower()] = (g_num, etype)
        entities.append({"name": f"{ab} ({g['name']})", "rawName": ab, "type": etype, "groupNumber": g_num, "groupName": g["name"]})
    return lookup, entities


def register_rt_routes(app: web.Application, helpers: dict[str, Any]) -> None:
    """Attach all VSK Roundtable API, WebSocket, and UI routes onto the existing aiohttp app."""
    DB = helpers["DB"]
    db_one = helpers["db_one"]
    db_rows = helpers["db_rows"]
    fail = helpers["fail"]
    require = helpers["require"]
    require_moderator = helpers["require_moderator"]
    is_moderator = helpers["is_moderator"]
    sanitize_text = helpers["sanitize_text"]
    make_qr_svg = helpers["make_qr_svg"]
    check_rate_limit = helpers["check_rate_limit"]
    gen_code = helpers["gen_code"]
    serve_index = helpers["serve_index"]
    audit_log = helpers["audit_log"]
    create_pulse_session = helpers["create_pulse_session"]

    seed = load_rt_seed()
    entity_lookup, entities_list = build_entity_lookup(seed)

    def get_rt_session(code: str) -> dict[str, Any]:
        row = db_one("SELECT * FROM rt_sessions WHERE code=?", code.upper())
        require(row is not None, "Roundtable session not found.", 404)
        d = dict(row)
        d["config"] = json.loads(d.get("config_json") or "{}")
        d["state"] = json.loads(d.get("state_json") or "{}")
        return d

    def save_rt_state(code: str, state: dict[str, Any]) -> None:
        DB.execute("UPDATE rt_sessions SET state_json=? WHERE code=?", (json.dumps(state), code))
        DB.commit()

    def get_rt_groups(code: str) -> list[dict[str, Any]]:
        rows = db_rows("SELECT * FROM rt_groups WHERE session_code=? ORDER BY group_number ASC", code)
        out = []
        for r in rows:
            out.append({
                "id": r["id"],
                "groupNumber": r["group_number"],
                "code": r["code"],
                "name": r["name"],
                "theme": r["theme"],
                "leadEntity": r["lead_entity"],
                "leadType": r["lead_type"],
                "autonomousBody": r["autonomous_body"],
                "mascot": r["mascot"],
                "color": r["color"],
                "challengeStatement": r["challenge_statement"],
                "statesUts": json.loads(r["states_json"]),
                "expectedOutputs": json.loads(r["expected_outputs_json"]),
                "largerGroupQuestions": json.loads(r["larger_questions_json"]),
                "interventions": json.loads(r["interventions_json"]),
                "leadAccessCode": r["lead_access_code"],
                "primaryCoordinatorId": r["primary_coordinator_id"],
                "backupCoordinatorId": r["backup_coordinator_id"],
                "currentQIndex": r["current_q_index"],
                "status": r["status"],
                "presStatus": r["pres_status"],
                "aiStatus": r["ai_status"],
            })
        return out

    def get_rt_questions(code: str, group_num: int | None = None) -> list[dict[str, Any]]:
        if group_num is not None:
            rows = db_rows(
                "SELECT * FROM rt_questions WHERE session_code=? AND group_number=? ORDER BY order_index ASC",
                code, group_num,
            )
        else:
            rows = db_rows(
                "SELECT * FROM rt_questions WHERE session_code=? ORDER BY group_number ASC, order_index ASC",
                code,
            )
        return [
            {
                "id": r["id"],
                "groupNumber": r["group_number"],
                "orderIndex": r["order_index"],
                "officialId": r["official_id"],
                "prompt": r["prompt"],
                "subquestions": json.loads(r["subquestions_json"]),
                "enabled": bool(r["enabled"]),
                "status": r["status"],
                "isModified": bool(r["is_modified"]),
            }
            for r in rows
        ]

    def build_rt_snapshot(code: str, view: str = "participant", group_num: int = 0, participant_id: str = "") -> dict[str, Any]:
        sess = get_rt_session(code)
        groups = get_rt_groups(code)
        st = sess["state"]
        cfg = sess["config"]

        # Participant lookup
        me = None
        if participant_id:
            prow = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", participant_id, code)
            if prow:
                me = {
                    "id": prow["id"],
                    "name": prow["name"],
                    "entityName": prow["entity_name"],
                    "entityType": prow["entity_type"],
                    "groupNumber": prow["group_number"],
                    "role": prow["role"],
                    "leadAuthorized": bool(prow["lead_authorized"]),
                }
                group_num = prow["group_number"]

        # Group-wise participant & accepted contribution counts (safe aggregates)
        p_counts = {
            r["group_number"]: r["cnt"]
            for r in db_rows("SELECT group_number, COUNT(*) AS cnt FROM rt_participants WHERE session_code=? GROUP BY group_number", code)
        }
        c_counts = {
            r["group_number"]: r["cnt"]
            for r in db_rows("SELECT group_number, COUNT(*) AS cnt FROM rt_contributions WHERE session_code=? AND status='accepted' GROUP BY group_number", code)
        }
        state_counts = {
            r["entity_name"]: r["cnt"]
            for r in db_rows("SELECT entity_name, COUNT(*) AS cnt FROM rt_participants WHERE session_code=? GROUP BY entity_name", code)
        }
        contrib_by_grp_ent: dict[int, dict[str, int]] = defaultdict(dict)
        for r in db_rows("SELECT group_number, entity_name, COUNT(*) AS cnt FROM rt_contributions WHERE session_code=? AND status='accepted' GROUP BY group_number, entity_name", code):
            contrib_by_grp_ent[r["group_number"]][r["entity_name"]] = r["cnt"]

        groups_public = []
        for g in groups:
            gn = g["groupNumber"]
            qs_grp = [q for q in get_rt_questions(code, gn) if q["enabled"]]
            cur_q = qs_grp[g["currentQIndex"]] if qs_grp and 0 <= g["currentQIndex"] < len(qs_grp) else None
            item = {
                "groupNumber": gn,
                "code": g["code"],
                "name": g["name"],
                "theme": g["theme"],
                "leadEntity": g["leadEntity"],
                "leadType": g["leadType"],
                "autonomousBody": g["autonomousBody"],
                "mascot": g["mascot"],
                "color": g["color"],
                "challengeStatement": g["challengeStatement"],
                "statesUts": g["statesUts"],
                "expectedOutputs": g["expectedOutputs"],
                "largerGroupQuestions": g["largerGroupQuestions"],
                "interventions": g["interventions"],
                "currentQIndex": g["currentQIndex"],
                "totalEnabledQuestions": len(qs_grp),
                "activeQuestion": cur_q,
                "status": g["status"],
                "presStatus": g["presStatus"],
                "aiStatus": g["aiStatus"],
                "participantCount": p_counts.get(gn, 0),
                "contributionCount": c_counts.get(gn, 0),
                "stateContribs": contrib_by_grp_ent.get(gn, {}),
                "primaryCoordinatorId": g["primaryCoordinatorId"],
                "backupCoordinatorId": g["backupCoordinatorId"],
            }
            if view == "desk":
                item["leadAccessCode"] = g["leadAccessCode"]
            groups_public.append(item)

        # Group-isolated data (ONLY for participant/lead's own group, or desk!)
        my_group = next((g for g in groups_public if g["groupNumber"] == group_num), None) if group_num else None
        my_questions = get_rt_questions(code, group_num) if (view in ("participant", "lead") and group_num) else (get_rt_questions(code) if view == "desk" else [])

        my_contribs: list[dict[str, Any]] = []
        group_contribs: list[dict[str, Any]] = []
        if group_num and view in ("participant", "lead"):
            if participant_id:
                rows_mc = db_rows(
                    "SELECT * FROM rt_contributions WHERE session_code=? AND group_number=? AND participant_id=? AND status!='withdrawn' ORDER BY created_at DESC",
                    code, group_num, participant_id,
                )
                my_contribs = [
                    {
                        "id": r["id"],
                        "questionId": r["question_id"],
                        "text": r["text"],
                        "status": r["status"],
                        "revisionCount": r["revision_count"],
                        "createdAt": r["created_at"],
                    }
                    for r in rows_mc
                ]
            if view == "lead" and me and me["leadAuthorized"]:
                rows_gc = db_rows(
                    "SELECT * FROM rt_contributions WHERE session_code=? AND group_number=? AND status!='withdrawn' ORDER BY is_pinned DESC, priority_rank DESC, created_at DESC LIMIT 300",
                    code, group_num,
                )
                group_contribs = [
                    {
                        "id": r["id"],
                        "questionId": r["question_id"],
                        "participantId": r["participant_id"],
                        "entityName": r["entity_name"],
                        "text": r["text"],
                        "status": r["status"],
                        "isPinned": bool(r["is_pinned"]),
                        "priorityRank": r["priority_rank"],
                        "createdAt": r["created_at"],
                    }
                    for r in rows_gc
                ]

        # Approved / draft summaries & presentations (strictly scoped)
        summaries_out: list[dict[str, Any]] = []
        presentations_out: dict[int, dict[str, Any]] = {}
        if view == "desk":
            for sr in db_rows("SELECT * FROM rt_summaries WHERE session_code=?", code):
                summaries_out.append({
                    "id": sr["id"], "groupNumber": sr["group_number"], "scope": sr["scope"],
                    "questionId": sr["question_id"], "status": sr["status"], "report": json.loads(sr["report_json"]),
                })
            for pr in db_rows("SELECT * FROM rt_presentations WHERE session_code=?", code):
                presentations_out[pr["group_number"]] = {
                    "groupNumber": pr["group_number"], "status": pr["status"], "version": pr["version"],
                    "slides": json.loads(pr["slides_json"]),
                }
        elif view == "lead" and group_num and me and me["leadAuthorized"]:
            for sr in db_rows("SELECT * FROM rt_summaries WHERE session_code=? AND group_number=?", code, group_num):
                summaries_out.append({
                    "id": sr["id"], "groupNumber": sr["group_number"], "scope": sr["scope"],
                    "questionId": sr["question_id"], "status": sr["status"], "report": json.loads(sr["report_json"]),
                })
            pr = db_one("SELECT * FROM rt_presentations WHERE session_code=? AND group_number=?", code, group_num)
            if pr:
                presentations_out[group_num] = {
                    "groupNumber": group_num, "status": pr["status"], "version": pr["version"],
                    "slides": json.loads(pr["slides_json"]),
                }
        elif view == "screen":
            pres_gn = int(st.get("presentingGroup") or 0)
            if pres_gn:
                pr = db_one("SELECT * FROM rt_presentations WHERE session_code=? AND group_number=? AND status IN ('draft','approved','published')", code, pres_gn)
                if pr:
                    presentations_out[pres_gn] = {
                        "groupNumber": pres_gn, "status": pr["status"], "version": pr["version"],
                        "slides": json.loads(pr["slides_json"]),
                    }
            spot_gn = int(st.get("spotlightGroup") or 0)
            if spot_gn:
                for sr in db_rows("SELECT * FROM rt_summaries WHERE session_code=? AND group_number=? AND status='approved'", code, spot_gn):
                    summaries_out.append({
                        "id": sr["id"], "groupNumber": spot_gn, "scope": sr["scope"],
                        "questionId": sr["question_id"], "status": sr["status"], "report": json.loads(sr["report_json"]),
                    })

        participants_list = []
        ai_jobs_out = []
        if view == "desk":
            participants_list = [
                {
                    "id": p["id"], "name": p["name"], "entityName": p["entity_name"],
                    "entityType": p["entity_type"], "groupNumber": p["group_number"],
                    "role": p["role"], "leadAuthorized": bool(p["lead_authorized"]),
                }
                for p in db_rows("SELECT * FROM rt_participants WHERE session_code=? ORDER BY joined_at DESC LIMIT 400", code)
            ]
            ai_jobs_out = [dict(j) for j in db_rows("SELECT * FROM rt_ai_jobs WHERE session_code=? ORDER BY created_at DESC LIMIT 60", code)]

        return {
            "code": sess["code"],
            "title": sess["title"],
            "eventName": sess["event_name"],
            "stage": sess["stage"],
            "config": cfg,
            "state": st,
            "serverTime": time.time(),
            "stats": {
                "totalParticipants": sum(p_counts.values()),
                "totalContributions": sum(c_counts.values()),
                "stateCounts": state_counts,
            },
            "groups": groups_public,
            "myGroup": my_group,
            "questions": my_questions,
            "myContributions": my_contribs,
            "groupContributions": group_contribs,
            "summaries": summaries_out,
            "presentations": presentations_out,
            "participants": participants_list,
            "aiJobs": ai_jobs_out,
            "me": me,
        }

    async def broadcast_rt(code: str) -> None:
        RT_DIRTY_BC.add(code)
        if code in RT_PENDING_BC and not RT_PENDING_BC[code].done():
            return

        async def _flush() -> None:
            while code in RT_DIRTY_BC:
                RT_DIRTY_BC.discard(code)
                await asyncio.sleep(0.08)
                clients = list(RT_WS_HUB.get(code, {}).values())
                if not clients:
                    continue
                cache: dict[tuple[str, int, str], str] = {}
                dead = []
                for cl in clients:
                    ws = cl["ws"]
                    if ws.closed:
                        dead.append(ws)
                        continue
                    v = cl["view"]
                    gn = int(cl.get("group_num") or 0)
                    pid = cl.get("participant_id") or ""
                    # Lead & participant snapshots depend on pid/group; desk & screen are shared
                    ck = (v, gn, pid if v in ("participant", "lead") else "")
                    if ck not in cache:
                        try:
                            snap = build_rt_snapshot(code, view=v, group_num=gn, participant_id=pid)
                            cache[ck] = json.dumps({"type": "rt_state", "data": snap}, ensure_ascii=False)
                        except web.HTTPNotFound:
                            return
                    try:
                        await ws.send_str(cache[ck])
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    RT_WS_HUB[code].pop(id(ws), None)

        RT_PENDING_BC[code] = asyncio.create_task(_flush())

    # ------------------------------------------------------------------
    # API Routes
    # ------------------------------------------------------------------
    async def api_rt_seed(req: web.Request) -> web.Response:
        return web.json_response({"seed": seed, "entities": entities_list})

    async def api_rt_sessions(req: web.Request) -> web.Response:
        if req.method == "GET":
            require_moderator(req)
            rows = db_rows("SELECT code, title, event_name, stage, is_simulation, created_at FROM rt_sessions ORDER BY created_at DESC LIMIT 40")
            return web.json_response({"sessions": [dict(r) for r in rows]})

        require_moderator(req)
        body = await req.json()
        title = sanitize_text(body.get("title") or "National Consultation 2026 — 6A Roundtable", 140)
        event_name = sanitize_text(body.get("eventName") or seed["eventTitle"], 180)
        is_sim = 1 if body.get("isSimulation") else 0
        code = gen_code()
        now = time.time()
        cfg = {
            "roundSec": int(body.get("roundSec") or seed["schedule"]["defaultDiscussionRoundSec"]),
            "presentationSec": int(body.get("presentationSec") or seed["schedule"]["defaultPresentationSlotSec"]),
            "requireName": bool(body.get("requireName", True)),
            "allowEdit": bool(body.get("allowEdit", True)),
            "queueOrder": [1, 2, 3, 4, 5, 6],
        }
        state = {
            "activeRound": 0,
            "paused": False,
            "pausedLeft": 0.0,
            "timerEnd": 0.0,
            "screenMode": "joining",
            "spotlightGroup": 0,
            "presentingGroup": 0,
            "slideIdx": 0,
            "presenterGroup": 0,
            "presTimerEnd": 0.0,
            "announcement": "",
            "activePulseCode": "",
        }
        DB.execute(
            "INSERT INTO rt_sessions (code, title, event_name, stage, config_json, state_json, is_simulation, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (code, title, event_name, "setup", json.dumps(cfg), json.dumps(state), is_sim, now),
        )
        for g in seed["groups"]:
            gn = int(g["groupNumber"])
            gid = f"rtg_{code}_{gn}"
            lead_code = f"G{gn}-{secrets.token_hex(2).upper()}"
            DB.execute(
                """INSERT INTO rt_groups
                (id, session_code, group_number, code, name, theme, lead_entity, lead_type, autonomous_body,
                 mascot, color, challenge_statement, states_json, expected_outputs_json, larger_questions_json,
                 interventions_json, lead_access_code)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    gid, code, gn, g["code"], g["name"], g["theme"], g["leadEntity"], g["leadType"],
                    g["autonomousBody"], g["mascot"], g["color"], g["challengeStatement"],
                    json.dumps(g["statesUts"]), json.dumps(g["expectedOutputs"]),
                    json.dumps(g["largerGroupQuestions"]), json.dumps(g["interventions"]), lead_code,
                ),
            )
            for idx, q in enumerate(g["questions"]):
                qid = f"rtq_{code}_g{gn}_{idx + 1}_{secrets.token_hex(2)}"
                DB.execute(
                    "INSERT INTO rt_questions (id, session_code, group_number, order_index, official_id, prompt, subquestions_json, enabled, status) VALUES (?,?,?,?,?,?,?,?,?)",
                    (qid, code, gn, idx, q["id"], q["prompt"], json.dumps(q.get("subquestions") or []), 1, "pending"),
                )
        DB.commit()
        audit_log(code, "moderator", "mod", "rt_session_created", {"title": title})
        return web.json_response({"code": code, "snapshot": build_rt_snapshot(code, view="desk")})

    async def api_rt_state(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        view = req.query.get("view", "participant")
        if view == "desk":
            require_moderator(req)
        pid = req.headers.get("X-Participant", "") or req.query.get("pid", "")
        gn = int(req.query.get("group") or 0)
        return web.json_response({"snapshot": build_rt_snapshot(code, view=view, group_num=gn, participant_id=pid)})

    async def api_rt_qr(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        get_rt_session(code)
        host = req.headers.get("Host", "127.0.0.1:8090")
        proto = req.headers.get("X-Forwarded-Proto", req.scheme)
        svg = make_qr_svg(f"{proto}://{host}/rt/join/{code}")
        return web.Response(body=svg, content_type="image/svg+xml", headers={"Cache-Control": "no-store"})

    async def api_rt_join(req: web.Request) -> web.Response:
        if req.headers.get("X-Sim-Client") != "1":
            check_rate_limit(f"rt_join:{req.remote}", 600)
        code = req.match_info["code"].upper()
        sess = get_rt_session(code)
        body = await req.json()
        raw_in = str(body.get("entityName") or body.get("stateUt") or "").strip()[:100]
        require(bool(raw_in), "Please select your State/UT or Autonomous Body.")
        match = entity_lookup.get(raw_in.lower())
        require(match is not None, f"Unrecognized State/UT or Institution: {sanitize_text(raw_in, 100)}")
        raw_entity = next((e.get("rawName") or e["name"] for e in entities_list if (e.get("rawName") or e["name"]).lower() == raw_in.lower()), raw_in)
        group_num, entity_type = match
        name = sanitize_text(body.get("name") or "", 64)
        if sess["config"].get("requireName", True):
            require(len(name) >= 2, "Please enter your name or designation (at least 2 characters).")

        # Verify optional lead access code (never auto-grant lead privileges by state alone!)
        lead_code_in = (body.get("leadCode") or "").strip().upper()
        grp_row = db_one("SELECT * FROM rt_groups WHERE session_code=? AND group_number=?", code, group_num)
        lead_auth = 0
        role = "participant"
        if lead_code_in:
            require(grp_row and lead_code_in == grp_row["lead_access_code"].upper(), "Invalid Lead Team access code.", 403)
            lead_auth = 1
            role = "lead_member"

        existing_pid = sanitize_text(body.get("participantId") or "", 40)
        now = time.time()
        if existing_pid:
            ex = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", existing_pid, code)
            if ex:
                if lead_auth:
                    DB.execute("UPDATE rt_participants SET lead_authorized=1, role='lead_member', last_seen=? WHERE id=?", (now, existing_pid))
                    DB.commit()
                else:
                    DB.execute("UPDATE rt_participants SET last_seen=? WHERE id=?", (now, existing_pid))
                    DB.commit()
                return web.json_response({
                    "participant": {"id": ex["id"], "groupNumber": ex["group_number"], "entityName": ex["entity_name"], "leadAuthorized": bool(ex["lead_authorized"] or lead_auth)},
                    "snapshot": build_rt_snapshot(code, view="lead" if (ex["lead_authorized"] or lead_auth) else "participant", group_num=ex["group_number"], participant_id=ex["id"]),
                })

        pid = "rtp_" + secrets.token_hex(6)
        tok = secrets.token_urlsafe(12)
        DB.execute(
            "INSERT INTO rt_participants (id, session_code, group_number, name, entity_name, entity_type, role, lead_authorized, token, joined_at, last_seen) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (pid, code, group_num, name, raw_entity, entity_type, role, lead_auth, tok, now, now),
        )
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({
            "participant": {"id": pid, "token": tok, "groupNumber": group_num, "entityName": raw_entity, "leadAuthorized": bool(lead_auth)},
            "snapshot": build_rt_snapshot(code, view="lead" if lead_auth else "participant", group_num=group_num, participant_id=pid),
        })

    async def api_rt_config(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        sess = get_rt_session(code)
        body = await req.json()
        cfg = dict(sess["config"])
        for k in ("roundSec", "presentationSec", "requireName", "allowEdit", "queueOrder"):
            if k in body:
                cfg[k] = body[k]
        title = sanitize_text(body.get("title") or sess["title"], 140)
        event_name = sanitize_text(body.get("eventName") or sess["event_name"], 180)
        stage = body.get("stage", sess["stage"])
        require(stage in ("setup", "joining", "discussion", "consolidation", "presentation", "reports"), "Invalid stage.")
        DB.execute(
            "UPDATE rt_sessions SET title=?, event_name=?, stage=?, config_json=? WHERE code=?",
            (title, event_name, stage, json.dumps(cfg), code),
        )
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True, "snapshot": build_rt_snapshot(code, view="desk")})

    async def api_rt_reassign(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        pid = req.match_info["pid"]
        body = await req.json()
        raw_in = str(body.get("entityName") or "").strip()[:100]
        match = entity_lookup.get(raw_in.lower())
        require(match is not None, "Invalid State/UT or Institution.")
        new_entity = next((e.get("rawName") or e["name"] for e in entities_list if (e.get("rawName") or e["name"]).lower() == raw_in.lower()), raw_in)
        gn, etype = match
        lead_auth = int(bool(body.get("leadAuthorized", False)))
        role = body.get("role") or ("lead_member" if lead_auth else "participant")
        DB.execute(
            "UPDATE rt_participants SET group_number=?, entity_name=?, entity_type=?, role=?, lead_authorized=? WHERE id=? AND session_code=?",
            (gn, new_entity, etype, role, lead_auth, pid, code),
        )
        DB.commit()
        audit_log(code, "moderator", "mod", "rt_participant_reassigned", {"pid": pid, "group": gn, "entity": new_entity})
        await broadcast_rt(code)
        return web.json_response({"ok": True, "snapshot": build_rt_snapshot(code, view="desk")})

    async def api_rt_assign_coord(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        gn = int(req.match_info["gnum"])
        body = await req.json()
        primary = sanitize_text(body.get("primaryCoordinatorId") or "", 40)
        backup = sanitize_text(body.get("backupCoordinatorId") or "", 40)
        DB.execute(
            "UPDATE rt_groups SET primary_coordinator_id=?, backup_coordinator_id=? WHERE session_code=? AND group_number=?",
            (primary, backup, code, gn),
        )
        for pid_c in (primary, backup):
            if pid_c:
                DB.execute("UPDATE rt_participants SET role='coordinator', lead_authorized=1 WHERE id=? AND session_code=?", (pid_c, code))
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True, "snapshot": build_rt_snapshot(code, view="desk")})

    async def api_rt_question_edit(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        qid = req.match_info["qid"]
        q = db_one("SELECT * FROM rt_questions WHERE id=? AND session_code=?", qid, code)
        require(q is not None, "Question not found.", 404)
        body = await req.json()
        prompt = sanitize_text(body.get("prompt") or q["prompt"], 400)
        enabled = 1 if body.get("enabled", bool(q["enabled"])) else 0
        order_idx = int(body.get("orderIndex", q["order_index"]))
        subs = body.get("subquestions")
        subs_json = json.dumps([sanitize_text(s, 180) for s in subs]) if isinstance(subs, list) else q["subquestions_json"]
        DB.execute(
            "UPDATE rt_questions SET prompt=?, subquestions_json=?, enabled=?, order_index=?, is_modified=1 WHERE id=?",
            (prompt, subs_json, enabled, order_idx, qid),
        )
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True, "snapshot": build_rt_snapshot(code, view="desk")})

    async def api_rt_control(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        sess = get_rt_session(code)
        st = dict(sess["state"])
        cfg = sess["config"]
        body = await req.json()
        act = body.get("act")
        now = time.time()

        if act == "set_stage":
            stage = body.get("stage", "joining")
            require(stage in ("setup", "joining", "discussion", "consolidation", "presentation", "reports"), "Invalid stage.")
            DB.execute("UPDATE rt_sessions SET stage=? WHERE code=?", (stage, code))
            if stage == "joining":
                st["screenMode"] = "joining"
            elif stage == "discussion":
                st["screenMode"] = "discussion"
            elif stage == "consolidation":
                st["screenMode"] = "consolidation"
            elif stage == "presentation":
                st["screenMode"] = "queue" if not st.get("presentingGroup") else "presentation"

        elif act in ("start_discussion", "next_round"):
            dur = int(body.get("seconds") or cfg.get("roundSec") or 300)
            DB.execute("UPDATE rt_sessions SET stage='discussion' WHERE code=?", (code,))
            for g in get_rt_groups(code):
                gn = g["groupNumber"]
                qs = [q for q in get_rt_questions(code, gn) if q["enabled"]]
                if not qs:
                    continue
                next_idx = 0 if act == "start_discussion" and g["status"] == "waiting" else g["currentQIndex"] + (1 if act == "next_round" else 0)
                DB.execute("UPDATE rt_questions SET status='closed' WHERE session_code=? AND group_number=? AND status='active'", (code, gn))
                if next_idx >= len(qs):
                    DB.execute("UPDATE rt_groups SET status='completed', current_q_index=? WHERE session_code=? AND group_number=?", (len(qs) - 1, code, gn))
                else:
                    DB.execute("UPDATE rt_questions SET status='active' WHERE id=?", (qs[next_idx]["id"],))
                    DB.execute("UPDATE rt_groups SET status='active', current_q_index=? WHERE session_code=? AND group_number=?", (next_idx, code, gn))
            st["activeRound"] = int(st.get("activeRound") or 0) + 1
            st["paused"] = False
            st["pausedLeft"] = 0.0
            st["timerEnd"] = now + dur
            st["screenMode"] = "discussion"

        elif act == "pause_all":
            if not st.get("paused"):
                st["paused"] = True
                st["pausedLeft"] = max(0.0, float(st.get("timerEnd") or 0) - now) if st.get("timerEnd") else 0.0
                DB.execute("UPDATE rt_groups SET status='paused' WHERE session_code=? AND status='active'", (code,))
                DB.execute("UPDATE rt_questions SET status='paused' WHERE session_code=? AND status='active'", (code,))

        elif act == "resume_all":
            if st.get("paused"):
                st["paused"] = False
                left = float(st.get("pausedLeft") or 0)
                st["timerEnd"] = now + left if left > 0 else 0.0
                st["pausedLeft"] = 0.0
                DB.execute("UPDATE rt_groups SET status='active' WHERE session_code=? AND status='paused'", (code,))
                DB.execute("UPDATE rt_questions SET status='active' WHERE session_code=? AND status='paused'", (code,))

        elif act == "extend_timer":
            add_s = int(body.get("seconds") or 60)
            if st.get("paused"):
                st["pausedLeft"] = float(st.get("pausedLeft") or 0) + add_s
            elif st.get("timerEnd"):
                st["timerEnd"] = float(st["timerEnd"]) + add_s
            else:
                st["timerEnd"] = now + add_s

        elif act == "end_round":
            st["paused"] = False
            st["timerEnd"] = 0.0
            DB.execute("UPDATE rt_questions SET status='closed' WHERE session_code=? AND status IN ('active','paused')", (code,))

        elif act in ("skip_group_q", "reopen_group_q", "group_set_q"):
            gn = int(body.get("groupNumber") or 1)
            qs = [q for q in get_rt_questions(code, gn) if q["enabled"]]
            grp = db_one("SELECT * FROM rt_groups WHERE session_code=? AND group_number=?", code, gn)
            require(grp is not None and len(qs) > 0, "Group or questions not found.")
            idx = int(body.get("qIndex") if act == "group_set_q" else (grp["current_q_index"] + 1 if act == "skip_group_q" else grp["current_q_index"]))
            DB.execute("UPDATE rt_questions SET status='closed' WHERE session_code=? AND group_number=? AND status IN ('active','paused')", (code, gn))
            if idx >= len(qs):
                DB.execute("UPDATE rt_groups SET status='completed' WHERE session_code=? AND group_number=?", (gn,))
            else:
                idx = max(0, idx)
                DB.execute("UPDATE rt_questions SET status='active' WHERE id=?", (qs[idx]["id"],))
                DB.execute("UPDATE rt_groups SET status='active', current_q_index=? WHERE session_code=? AND group_number=?", (idx, code, gn))

        elif act == "screen_mode":
            mode = body.get("mode", "joining")
            require(mode in ("joining", "discussion", "spotlight", "consolidation", "queue", "presentation", "larger_pulse"), "Invalid screen mode.")
            st["screenMode"] = mode
            if "spotlightGroup" in body:
                st["spotlightGroup"] = int(body["spotlightGroup"] or 0)

        elif act == "announce":
            st["announcement"] = sanitize_text(body.get("text") or "", 240)

        elif act == "launch_presentation":
            gn = int(body.get("groupNumber") or 1)
            # Ensure a real presentation deck exists even if Moderator launches before running Consolidation
            ex_pr = db_one("SELECT id FROM rt_presentations WHERE session_code=? AND group_number=?", code, gn)
            if not ex_pr:
                grp_obj = next((g for g in get_rt_groups(code) if g["groupNumber"] == gn), None)
                if grp_obj:
                    all_c = [dict(r) for r in db_rows("SELECT * FROM rt_contributions WHERE session_code=? AND group_number=? ORDER BY created_at ASC", code, gn)]
                    qs_list = get_rt_questions(code, gn)
                    q_sums_map = {
                        str(r["question_id"]): json.loads(r["report_json"])
                        for r in db_rows("SELECT question_id, report_json FROM rt_summaries WHERE session_code=? AND group_number=? AND scope='question'", code, gn)
                    }
                    _, g_rep = synthesize_rt_group(grp_obj, list(q_sums_map.values()), all_c)
                    off_row = db_one("SELECT COUNT(*) AS c FROM rt_participants WHERE session_code=? AND group_number=?", code, gn)
                    off_cnt = int(off_row["c"]) if off_row else 0
                    payload = build_rt_engine_payload(sess, grp_obj, qs_list, q_sums_map, g_rep, all_c, official_count=off_cnt, approved=True)
                    slides = build_screen_slides_from_payload(payload)
                    DB.execute(
                        "INSERT INTO rt_presentations (id, session_code, group_number, slides_json, status, version, updated_at) VALUES (?,?,?,?,'published',1,?)",
                        ("rtp_" + secrets.token_hex(5), code, gn, json.dumps(slides), now),
                    )
                    DB.execute("UPDATE rt_groups SET pres_status='approved' WHERE session_code=? AND group_number=?", (code, gn))
            else:
                DB.execute("UPDATE rt_presentations SET status='published', updated_at=? WHERE session_code=? AND group_number=? AND status='draft'", (now, code, gn))
            DB.execute("UPDATE rt_sessions SET stage='presentation' WHERE code=?", (code,))
            st["presentingGroup"] = gn
            st["slideIdx"] = 0
            st["screenMode"] = "presentation"
            st["presTimerEnd"] = now + int(cfg.get("presentationSec") or 600)

        elif act == "pres_nav":
            gn = int(st.get("presentingGroup") or 0)
            pr = db_one("SELECT slides_json FROM rt_presentations WHERE session_code=? AND group_number=?", code, gn)
            slides = json.loads(pr["slides_json"]) if pr else []
            cur = int(st.get("slideIdx") or 0)
            direction = body.get("dir", "next")
            if direction == "next":
                st["slideIdx"] = min(max(0, len(slides) - 1), cur + 1)
            elif direction == "prev":
                st["slideIdx"] = max(0, cur - 1)
            else:
                st["slideIdx"] = max(0, min(max(0, len(slides) - 1), int(body.get("slideIdx") or 0)))

        elif act == "pres_timer":
            if body.get("action") == "stop":
                st["presTimerEnd"] = 0.0
            else:
                st["presTimerEnd"] = now + int(body.get("seconds") or cfg.get("presentationSec") or 600)

        elif act == "transfer_remote":
            st["presenterGroup"] = int(body.get("groupNumber") or 0)

        elif act == "exit_presentation":
            st["presentingGroup"] = 0
            st["presTimerEnd"] = 0.0
            st["screenMode"] = "queue"

        else:
            fail(f"Unknown Roundtable control action: {act}")

        DB.commit()
        save_rt_state(code, st)
        audit_log(code, "moderator", "mod", f"rt_control:{act}", {"stage": sess["stage"]})
        await broadcast_rt(code)
        return web.json_response({"ok": True, "snapshot": build_rt_snapshot(code, view="desk")})

    async def api_rt_pres_remote(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        pid = req.headers.get("X-Participant", "")
        p = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", pid, code)
        require(p is not None and bool(p["lead_authorized"]), "Authorised Lead Team remote required.", 403)
        sess = get_rt_session(code)
        st = dict(sess["state"])
        require(int(st.get("presenterGroup") or 0) == int(p["group_number"]), "Remote control not assigned to your group.", 403)
        body = await req.json()
        pr = db_one("SELECT slides_json FROM rt_presentations WHERE session_code=? AND group_number=?", code, p["group_number"])
        slides = json.loads(pr["slides_json"]) if pr else []
        cur = int(st.get("slideIdx") or 0)
        if body.get("dir") == "next":
            st["slideIdx"] = min(max(0, len(slides) - 1), cur + 1)
        elif body.get("dir") == "prev":
            st["slideIdx"] = max(0, cur - 1)
        save_rt_state(code, st)
        await broadcast_rt(code)
        return web.json_response({"ok": True, "slideIdx": st["slideIdx"]})

    # ------------------------------------------------------------------
    # Contributions & Live Collaboration
    # ------------------------------------------------------------------
    async def api_rt_contribute(req: web.Request) -> web.Response:
        if req.headers.get("X-Sim-Client") != "1":
            check_rate_limit(f"rt_contrib:{req.remote}", 1200)
        code = req.match_info["code"].upper()
        sess = get_rt_session(code)
        pid = req.headers.get("X-Participant", "")
        p = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", pid, code)
        require(p is not None, "Join the Roundtable session first.", 401)
        body = await req.json()
        qid = str(body.get("questionId") or "")
        text = sanitize_text(body.get("text") or "", 600)
        client_sub_id = sanitize_text(body.get("clientSubId") or secrets.token_hex(6), 64)
        require(len(text) >= 3, "Pointer must be at least 3 characters.")

        q = db_one("SELECT * FROM rt_questions WHERE id=? AND session_code=? AND group_number=?", qid, code, p["group_number"])
        require(q is not None, "Question does not belong to your working group.", 403)
        require(q["status"] == "active", "Submissions are closed or paused for this question.", 409)

        # Idempotent check
        dup = db_one(
            "SELECT id FROM rt_contributions WHERE session_code=? AND participant_id=? AND question_id=? AND client_sub_id=?",
            code, pid, qid, client_sub_id,
        )
        if dup:
            return web.json_response({
                "ok": True,
                "contributionId": dup["id"],
                "snapshot": build_rt_snapshot(code, view="lead" if p["lead_authorized"] else "participant", group_num=p["group_number"], participant_id=pid),
            })

        cid = "rtc_" + secrets.token_hex(6)
        now = time.time()
        DB.execute(
            """INSERT INTO rt_contributions
            (id, session_code, group_number, question_id, participant_id, entity_name, text, client_sub_id, status, created_at, updated_at)
            VALUES (?,?,?,?,?,?,?,?,'accepted',?,?)""",
            (cid, code, p["group_number"], qid, pid, p["entity_name"], text, client_sub_id, now, now),
        )
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({
            "ok": True,
            "contributionId": cid,
            "snapshot": build_rt_snapshot(code, view="lead" if p["lead_authorized"] else "participant", group_num=p["group_number"], participant_id=pid),
        })

    async def api_rt_edit_contrib(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        cid = req.match_info["cid"]
        sess = get_rt_session(code)
        pid = req.headers.get("X-Participant", "")
        c = db_one("SELECT * FROM rt_contributions WHERE id=? AND session_code=?", cid, code)
        require(c is not None, "Contribution not found.", 404)
        mod = is_moderator(req)
        require(mod or c["participant_id"] == pid, "You can only edit your own pointer.", 403)
        if not mod:
            require(bool(sess["config"].get("allowEdit", True)), "Editing is disabled by the moderator.", 403)
        body = await req.json()
        now = time.time()
        if body.get("withdraw"):
            DB.execute("UPDATE rt_contributions SET status='withdrawn', updated_at=? WHERE id=?", (now, cid))
            DB.execute("INSERT INTO rt_contribution_revisions (contribution_id, prev_text, new_text, edited_by, edited_at) VALUES (?,?,?,?,?)", (cid, c["text"], "[WITHDRAWN]", pid or "mod", now))
        else:
            new_txt = sanitize_text(body.get("text") or "", 600)
            require(len(new_txt) >= 3, "Pointer must be at least 3 characters.")
            DB.execute("INSERT INTO rt_contribution_revisions (contribution_id, prev_text, new_text, edited_by, edited_at) VALUES (?,?,?,?,?)", (cid, c["text"], new_txt, pid or "mod", now))
            DB.execute("UPDATE rt_contributions SET text=?, revision_count=revision_count+1, updated_at=? WHERE id=?", (new_txt, now, cid))
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True})

    async def api_rt_pin_contrib(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        cid = req.match_info["cid"]
        c = db_one("SELECT * FROM rt_contributions WHERE id=? AND session_code=?", cid, code)
        require(c is not None, "Contribution not found.", 404)
        pid = req.headers.get("X-Participant", "")
        if not is_moderator(req):
            p = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", pid, code)
            require(p is not None and bool(p["lead_authorized"]) and int(p["group_number"]) == int(c["group_number"]), "Authorised Lead Team access required.", 403)
        body = await req.json()
        pinned = int(bool(body.get("pinned", not bool(c["is_pinned"]))))
        prio = int(body.get("priorityRank", 1 if pinned else 0))
        DB.execute("UPDATE rt_contributions SET is_pinned=?, priority_rank=? WHERE id=?", (pinned, prio, cid))
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True, "pinned": bool(pinned)})

    # ------------------------------------------------------------------
    # AI Collective Intelligence Queue & Consolidation
    # ------------------------------------------------------------------
    async def _run_group_ai(code: str, gn: int) -> None:
        job_id = "rtj_" + secrets.token_hex(5)
        now = time.time()
        DB.execute(
            "INSERT INTO rt_ai_jobs (id, session_code, group_number, scope, status, created_at) VALUES (?,?,?,'group','queued',?)",
            (job_id, code, gn, now),
        )
        DB.execute("UPDATE rt_groups SET ai_status='queued' WHERE session_code=? AND group_number=?", (code, gn))
        DB.commit()
        await broadcast_rt(code)

        async with RT_AI_SEMAPHORE:
            try:
                DB.execute("UPDATE rt_ai_jobs SET status='running' WHERE id=?", (job_id,))
                DB.execute("UPDATE rt_groups SET ai_status='running' WHERE session_code=? AND group_number=?", (code, gn))
                DB.commit()

                grp = next(g for g in get_rt_groups(code) if g["groupNumber"] == gn)
                qs = [q for q in get_rt_questions(code, gn) if q["enabled"]]
                all_c = [dict(r) for r in db_rows("SELECT * FROM rt_contributions WHERE session_code=? AND group_number=? ORDER BY created_at ASC", code, gn)]

                q_summaries = []
                last_prov = "local:deterministic"
                for q in qs:
                    qc = [c for c in all_c if c["question_id"] == q["id"]]
                    prov, q_rep = await asyncio.to_thread(synthesize_rt_question, grp, q, qc)
                    last_prov = prov
                    q_summaries.append(q_rep)
                    ex_s = db_one("SELECT id FROM rt_summaries WHERE session_code=? AND group_number=? AND scope='question' AND question_id=?", code, gn, q["id"])
                    if ex_s:
                        DB.execute("UPDATE rt_summaries SET report_json=?, version=version+1, updated_at=? WHERE id=?", (json.dumps(q_rep), time.time(), ex_s["id"]))
                    else:
                        DB.execute(
                            "INSERT INTO rt_summaries (id, session_code, group_number, scope, question_id, report_json, status, updated_at) VALUES (?,?,?,?,?,?,'draft',?)",
                            ("rts_" + secrets.token_hex(5), code, gn, "question", q["id"], json.dumps(q_rep), time.time()),
                        )

                prov_g, g_rep = await asyncio.to_thread(synthesize_rt_group, grp, q_summaries, all_c)
                ex_gs = db_one("SELECT id FROM rt_summaries WHERE session_code=? AND group_number=? AND scope='group'", code, gn)
                if ex_gs:
                    DB.execute("UPDATE rt_summaries SET report_json=?, version=version+1, updated_at=? WHERE id=?", (json.dumps(g_rep), time.time(), ex_gs["id"]))
                else:
                    DB.execute(
                        "INSERT INTO rt_summaries (id, session_code, group_number, scope, question_id, report_json, status, updated_at) VALUES (?,?,?,'group','',?,'draft',?)",
                        ("rts_" + secrets.token_hex(5), code, gn, json.dumps(g_rep), time.time()),
                    )

                # Build editable slide deck automatically matching the VSK Dynamic PPT Engine!
                sess_row = get_rt_session(code)
                q_sums_map = {str(s["questionId"]): s for s in q_summaries if s.get("questionId")}
                off_row = db_one("SELECT COUNT(*) AS c FROM rt_participants WHERE session_code=? AND group_number=?", code, gn)
                off_cnt = int(off_row["c"]) if off_row else 0
                payload = build_rt_engine_payload(sess_row, grp, get_rt_questions(code, gn), q_sums_map, g_rep, all_c, official_count=off_cnt, approved=False)
                slides = build_screen_slides_from_payload(payload)
                ex_pr = db_one("SELECT id FROM rt_presentations WHERE session_code=? AND group_number=?", code, gn)
                if ex_pr:
                    DB.execute("UPDATE rt_presentations SET slides_json=?, version=version+1, updated_at=? WHERE id=?", (json.dumps(slides), time.time(), ex_pr["id"]))
                else:
                    DB.execute(
                        "INSERT INTO rt_presentations (id, session_code, group_number, slides_json, status, version, updated_at) VALUES (?,?,?,?,'draft',1,?)",
                        ("rtp_" + secrets.token_hex(5), code, gn, json.dumps(slides), time.time()),
                    )

                DB.execute("UPDATE rt_groups SET ai_status='done', pres_status='ready' WHERE session_code=? AND group_number=?", (code, gn))
                DB.execute("UPDATE rt_ai_jobs SET status='done', provider=?, finished_at=? WHERE id=?", (prov_g or last_prov, time.time(), job_id))
                DB.commit()
            except Exception as exc:
                DB.execute("UPDATE rt_groups SET ai_status='failed' WHERE session_code=? AND group_number=?", (code, gn))
                DB.execute("UPDATE rt_ai_jobs SET status='failed', error_msg=?, finished_at=? WHERE id=?", (str(exc)[:240], time.time(), job_id))
                DB.commit()
            await broadcast_rt(code)

    async def api_rt_ai_run(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        get_rt_session(code)
        body = await req.json() if req.can_read_body else {}
        gnums = body.get("groups") or [1, 2, 3, 4, 5, 6]
        DB.execute("UPDATE rt_sessions SET stage='consolidation' WHERE code=?", (code,))
        DB.commit()
        for gn in gnums:
            asyncio.create_task(_run_group_ai(code, int(gn)))
        return web.json_response({"ok": True, "queuedGroups": gnums})

    async def api_rt_summary_approve(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        gn = int(req.match_info["gnum"])
        pid = req.headers.get("X-Participant", "")
        if not is_moderator(req):
            p = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", pid, code)
            require(p is not None and bool(p["lead_authorized"]) and int(p["group_number"]) == gn, "Lead Team authorisation required.", 403)
        DB.execute("UPDATE rt_summaries SET status='approved', approved_by=? WHERE session_code=? AND group_number=?", (pid or "mod", code, gn))
        DB.execute("UPDATE rt_groups SET status='approved' WHERE session_code=? AND group_number=?", (code, gn))
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True})

    # ------------------------------------------------------------------
    # Presentation Editing & Approval
    # ------------------------------------------------------------------
    async def api_rt_pres_update(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        gn = int(req.match_info["gnum"])
        pid = req.headers.get("X-Participant", "")
        if not is_moderator(req):
            p = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", pid, code)
            require(p is not None and bool(p["lead_authorized"]) and int(p["group_number"]) == gn, "Lead Team authorisation required.", 403)
        body = await req.json()
        slides = body.get("slides")
        require(isinstance(slides, list) and len(slides) >= 1, "At least one slide is required.")
        pr = db_one("SELECT * FROM rt_presentations WHERE session_code=? AND group_number=?", code, gn)
        if pr and "version" in body and int(body["version"]) != int(pr["version"]):
            fail("Presentation was updated by another team member. Refreshing latest version.", 409)
        now = time.time()
        if pr:
            DB.execute("UPDATE rt_presentations SET slides_json=?, version=version+1, updated_at=? WHERE id=?", (json.dumps(slides), now, pr["id"]))
            new_ver = int(pr["version"]) + 1
        else:
            DB.execute(
                "INSERT INTO rt_presentations (id, session_code, group_number, slides_json, status, version, updated_at) VALUES (?,?,?,?,'draft',1,?)",
                ("rtp_" + secrets.token_hex(5), code, gn, json.dumps(slides), now),
            )
            new_ver = 1
        DB.execute("UPDATE rt_groups SET pres_status='ready' WHERE session_code=? AND group_number=?", (code, gn))
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True, "version": new_ver})

    async def api_rt_pres_approve(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        gn = int(req.match_info["gnum"])
        pid = req.headers.get("X-Participant", "")
        if not is_moderator(req):
            p = db_one("SELECT * FROM rt_participants WHERE id=? AND session_code=?", pid, code)
            require(p is not None and bool(p["lead_authorized"]) and int(p["group_number"]) == gn, "Lead Team / Coordinator authorisation required.", 403)
        DB.execute("UPDATE rt_presentations SET status='approved', approved_by=? WHERE session_code=? AND group_number=?", (pid or "mod", code, gn))
        DB.execute("UPDATE rt_groups SET pres_status='approved' WHERE session_code=? AND group_number=?", (code, gn))
        DB.commit()
        await broadcast_rt(code)
        return web.json_response({"ok": True})

    # ------------------------------------------------------------------
    # Crowd-Noise-Resistant Voice-to-Text (Groq Whisper large-v3-turbo)
    # ------------------------------------------------------------------
    async def api_rt_transcribe(req: web.Request) -> web.Response:
        check_rate_limit(f"rt_stt:{req.remote}", 60)
        code = req.match_info["code"].upper()
        get_rt_session(code)
        pid = req.headers.get("X-Participant", "")
        if pid:
            p = db_one("SELECT id FROM rt_participants WHERE id=? AND session_code=?", pid, code)
            require(p is not None, "Invalid participant session.", 401)
        else:
            require_moderator(req)

        groq_key = (os.getenv("GROQ_API_KEY") or "").strip()
        require(bool(groq_key), "Cloud Whisper transcription unavailable; using browser speech fallback.", 503)

        reader = await req.multipart()
        audio_bytes = b""
        filename = "voice.webm"
        content_type = "audio/webm"
        lang = "auto"
        async for part in reader:
            if part.name == "file":
                filename = part.filename or "voice.webm"
                content_type = part.headers.get("Content-Type", "audio/webm")
                audio_bytes = await part.read(decode=False)
            elif part.name == "lang":
                lang = (await part.text()).strip().lower()

        require(100 <= len(audio_bytes) <= 3_500_000, "Audio clip empty or too large (max 3.5 MB).")
        whisper_model = os.getenv("VSK_WHISPER_MODEL", "whisper-large-v3-turbo").strip()

        fd = FormData()
        fd.add_field("model", whisper_model)
        fd.add_field("response_format", "json")
        fd.add_field("temperature", "0")
        fd.add_field(
            "prompt",
            "Vidya Samiksha Kendra VSK RVSK APAAR UDISE+ SQAAF DIKSHA DPDP Act NCERT SCERT KVS NVS CBSE NIOS",
        )
        if lang.startswith("hi"):
            fd.add_field("language", "hi")
        elif lang.startswith("en"):
            fd.add_field("language", "en")
        fd.add_field("file", audio_bytes, filename=filename, content_type=content_type)

        async with ClientSession() as http:
            async with http.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {groq_key}", "User-Agent": "VSK-Pulse/1.0"},
                data=fd,
                timeout=30,
            ) as resp:
                raw_txt = await resp.text()
                if resp.status != 200:
                    fail(f"Transcription service error ({resp.status}).", 502)
                data = json.loads(raw_txt)
        text = sanitize_text(str(data.get("text") or "").strip(), 600)
        return web.json_response({"ok": True, "text": text, "provider": f"groq:{whisper_model}"})

    # ------------------------------------------------------------------
    # VSK Pulse Larger-Group Question Bridge
    # ------------------------------------------------------------------
    async def api_rt_launch_pulse(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        gn = int(req.match_info["gnum"])
        sess = get_rt_session(code)
        grp = next((g for g in get_rt_groups(code) if g["groupNumber"] == gn), None)
        require(grp is not None, "Group not found.", 404)
        larger_qs = grp.get("largerGroupQuestions") or []
        require(len(larger_qs) > 0, "No larger-group question configured for this group.")

        pulse_qs = []
        for idx, lq in enumerate(larger_qs[:4]):
            pulse_qs.append({
                "qType": "yes_no" if idx == 0 else "open_text",
                "prompt": lq,
                "description": f"Larger-Group Consultation · Group {gn:02d} ({grp['name']} — {grp['leadEntity']})",
                "config": {"timerSec": 60, "allowEdit": True},
            })
        p_code = create_pulse_session(f"Larger-Group Poll · G{gn:02d} {grp['name']}", pulse_qs, is_sim=bool(sess["is_simulation"]))
        st = dict(sess["state"])
        st["activePulseCode"] = p_code
        st["screenMode"] = "larger_pulse"
        save_rt_state(code, st)
        await broadcast_rt(code)
        return web.json_response({"ok": True, "pulseCode": p_code, "pulseScreenUrl": f"/pulse/screen/{p_code}", "pulseJoinUrl": f"/pulse/join/{p_code}"})

    # ------------------------------------------------------------------
    # Exports (PPTX, PDF, XLSX, CSV, Consolidated PDF)
    # ------------------------------------------------------------------
    async def api_rt_group_export(req: web.Request) -> web.Response:
        code = req.match_info["code"].upper()
        gn = int(req.match_info["gnum"])
        fmt = req.match_info["fmt"].lower()
        sess = get_rt_session(code)
        grp = next((g for g in get_rt_groups(code) if g["groupNumber"] == gn), None)
        require(grp is not None, "Group not found.", 404)
        pr = db_one("SELECT slides_json, status FROM rt_presentations WHERE session_code=? AND group_number=?", code, gn)
        slides = json.loads(pr["slides_json"]) if pr else build_rt_presentation_slides(grp, {"expectedOutputCoverage": [{"output": eo, "status": "requires_further_discussion", "summary": "Pending AI consolidation."} for eo in grp["expectedOutputs"]]}, [])
        if fmt == "json":
            return web.json_response({"group": grp, "slides": slides})
        if fmt in ("pptx", "pptx_appendix"):
            mode = "appendix" if (fmt == "pptx_appendix" or req.query.get("mode") == "appendix") else "stage"
            questions = get_rt_questions(code, gn)
            q_sums = {
                str(r["question_id"]): json.loads(r["report_json"])
                for r in db_rows("SELECT question_id, report_json FROM rt_summaries WHERE session_code=? AND group_number=? AND scope='question'", code, gn)
            }
            gs_row = db_one("SELECT report_json FROM rt_summaries WHERE session_code=? AND group_number=? AND scope='group'", code, gn)
            g_sum = json.loads(gs_row["report_json"]) if gs_row else {
                "expectedOutputCoverage": [{"output": eo, "status": "requires_further_discussion", "summary": "Pending AI consolidation."} for eo in grp["expectedOutputs"]]
            }
            contribs = [dict(r) for r in db_rows("SELECT * FROM rt_contributions WHERE session_code=? AND group_number=? ORDER BY created_at ASC", code, gn)]
            off_row = db_one("SELECT COUNT(*) AS c FROM rt_participants WHERE session_code=? AND group_number=?", code, gn)
            official_count = int(off_row["c"]) if off_row else 0
            approved = bool(pr and pr["status"] in ("approved", "published"))
            payload = build_rt_engine_payload(sess, grp, questions, q_sums, g_sum, contribs, official_count=official_count, approved=approved)
            data = await asyncio.to_thread(build_rt_pptx_from_payload, payload, mode)
            suffix = "_Appendix" if mode == "appendix" else ""
            return web.Response(
                body=data,
                content_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
                headers={"Content-Disposition": f'attachment; filename="VSK_RT_{code}_G{gn:02d}{suffix}.pptx"'},
            )
        if fmt == "pdf":
            data = await asyncio.to_thread(build_rt_pdf, grp, slides, sess["event_name"])
            return web.Response(body=data, content_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="VSK_RT_{code}_G{gn:02d}.pdf"'})
        fail("Unsupported group export format.")

    async def api_rt_session_export(req: web.Request) -> web.Response:
        require_moderator(req)
        code = req.match_info["code"].upper()
        fmt = req.match_info["fmt"].lower()
        sess = get_rt_session(code)
        groups = get_rt_groups(code)
        contribs = [dict(r) for r in db_rows("SELECT * FROM rt_contributions WHERE session_code=? ORDER BY group_number ASC, created_at ASC", code)]
        if fmt == "json":
            return web.json_response({"session": sess, "groups": groups, "contributions": contribs})
        if fmt == "csv":
            data = build_rt_csv(groups, contribs)
            return web.Response(body=data, content_type="text/csv", headers={"Content-Disposition": f'attachment; filename="VSK_RT_{code}.csv"'})
        if fmt == "xlsx":
            data = await asyncio.to_thread(build_rt_xlsx, sess, groups, contribs)
            return web.Response(body=data, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": f'attachment; filename="VSK_RT_{code}.xlsx"'})
        if fmt == "consolidated_pdf":
            g_sums = {
                r["group_number"]: json.loads(r["report_json"])
                for r in db_rows("SELECT group_number, report_json FROM rt_summaries WHERE session_code=? AND scope='group'", code)
            }
            data = await asyncio.to_thread(build_rt_consolidated_pdf, sess, groups, g_sums)
            return web.Response(body=data, content_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="VSK_RT_{code}_Consolidated.pdf"'})
        fail("Unsupported export format.")

    # ------------------------------------------------------------------
    # WebSocket /ws/rt/{code}
    # ------------------------------------------------------------------
    async def ws_rt_handler(req: web.Request) -> web.WebSocketResponse:
        code = req.match_info["code"].upper()
        get_rt_session(code)
        view = req.query.get("view", "participant")
        pid = req.query.get("pid", "")
        gn = int(req.query.get("group") or 0)
        ws = web.WebSocketResponse(heartbeat=25)
        await ws.prepare(req)
        RT_WS_HUB[code][id(ws)] = {"ws": ws, "view": view, "group_num": gn, "participant_id": pid}
        try:
            snap = build_rt_snapshot(code, view=view, group_num=gn, participant_id=pid)
            await ws.send_str(json.dumps({"type": "rt_state", "data": snap}, ensure_ascii=False))
            async for msg in ws:
                if msg.type == WSMsgType.TEXT and msg.data == "ping":
                    await ws.send_str('{"type":"pong"}')
                elif msg.type == WSMsgType.ERROR:
                    break
        finally:
            RT_WS_HUB[code].pop(id(ws), None)
        return ws

    # Register API & WebSocket routes
    app.router.add_get("/api/rt/seed", api_rt_seed)
    app.router.add_get("/api/rt/sessions", api_rt_sessions)
    app.router.add_post("/api/rt/sessions", api_rt_sessions)
    app.router.add_get("/api/rt/sessions/{code}/state", api_rt_state)
    app.router.add_get("/api/rt/sessions/{code}/qr", api_rt_qr)
    app.router.add_post("/api/rt/sessions/{code}/join", api_rt_join)
    app.router.add_post("/api/rt/sessions/{code}/config", api_rt_config)
    app.router.add_post("/api/rt/sessions/{code}/participants/{pid}/reassign", api_rt_reassign)
    app.router.add_post("/api/rt/sessions/{code}/groups/{gnum}/assign-coordinator", api_rt_assign_coord)
    app.router.add_post("/api/rt/sessions/{code}/questions/{qid}", api_rt_question_edit)
    app.router.add_post("/api/rt/sessions/{code}/control", api_rt_control)
    app.router.add_post("/api/rt/sessions/{code}/pres-remote", api_rt_pres_remote)
    app.router.add_post("/api/rt/sessions/{code}/contribute", api_rt_contribute)
    app.router.add_put("/api/rt/sessions/{code}/contributions/{cid}", api_rt_edit_contrib)
    app.router.add_post("/api/rt/sessions/{code}/contributions/{cid}/pin", api_rt_pin_contrib)
    app.router.add_post("/api/rt/sessions/{code}/ai/run", api_rt_ai_run)
    app.router.add_post("/api/rt/sessions/{code}/groups/{gnum}/summary/approve", api_rt_summary_approve)
    app.router.add_put("/api/rt/sessions/{code}/groups/{gnum}/presentation", api_rt_pres_update)
    app.router.add_post("/api/rt/sessions/{code}/groups/{gnum}/presentation/approve", api_rt_pres_approve)
    app.router.add_post("/api/rt/sessions/{code}/groups/{gnum}/launch-pulse", api_rt_launch_pulse)
    app.router.add_post("/api/rt/sessions/{code}/transcribe", api_rt_transcribe)
    app.router.add_get("/api/rt/sessions/{code}/groups/{gnum}/export/{fmt}", api_rt_group_export)
    app.router.add_get("/api/rt/sessions/{code}/export/{fmt}", api_rt_session_export)
    app.router.add_get("/ws/rt/{code}", ws_rt_handler)

    # SPA Shell routes for Roundtable
    for path in ("/rt/desk", "/rt/desk/{code}", "/rt/join", "/rt/join/{code}", "/rt/lead/{code}", "/rt/screen/{code}"):
        app.router.add_get(path, serve_index)

    # Return helper for unified /api/resolve/{code} & background timer loop
    async def rt_timer_tick() -> None:
        while True:
            await asyncio.sleep(1.0)
            now = time.time()
            for r in db_rows("SELECT code, state_json FROM rt_sessions WHERE stage='discussion'"):
                st = json.loads(r["state_json"] or "{}")
                if not st.get("paused") and st.get("timerEnd") and now >= float(st["timerEnd"]):
                    st["timerEnd"] = 0.0
                    save_rt_state(r["code"], st)
                    DB.execute("UPDATE rt_questions SET status='closed' WHERE session_code=? AND status='active'", (r["code"],))
                    DB.commit()
                    await broadcast_rt(r["code"])

    app["rt_timer_tick"] = rt_timer_tick
