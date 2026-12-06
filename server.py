"""Authoritative single-process multiplayer game server for VSK PLAY.

Combines WebSocket push updates with HTTP snapshot fallback, SQLite WAL
persistence, mixed-State/UT 6-team allocation, synchronised countdowns,
server-authoritative Reality Rush scoring, and automated round progression.
"""
from __future__ import annotations

import asyncio
import collections
import csv
import hmac
import io
import json
import os
import random
import secrets
import socket
import sqlite3
import time
from pathlib import Path
from typing import Any

import qrcode
import qrcode.image.svg
from aiohttp import WSMsgType, web
from openpyxl import Workbook
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from xml.sax.saxutils import escape

BASE = Path(__file__).resolve().parent
CONTENT = json.loads((BASE / "data" / "content.json").read_text(encoding="utf-8"))

DB_PATH = os.getenv("VSK_DB", str(BASE / "vsk_play.db"))
DB = sqlite3.connect(DB_PATH, isolation_level=None)
DB.row_factory = sqlite3.Row
DB.executescript((BASE / "schema.sql").read_text(encoding="utf-8"))

HOST_KEY = os.getenv("VSK_HOST_KEY") or secrets.token_urlsafe(12)

# Active WebSocket clients per room: code -> {id(ws): dict(ws=WebSocketResponse, view=str, player_id=str)}
WS_HUB: dict[str, dict[int, dict[str, Any]]] = collections.defaultdict(dict)
# Ephemeral live stickers queue per room (pushed via WS and kept briefly for snapshot polling)
LIVE_STICKERS: dict[str, collections.deque] = collections.defaultdict(lambda: collections.deque(maxlen=20))
# Rate-limiter buckets
RATE_LIMIT: dict[tuple, collections.deque] = collections.defaultdict(collections.deque)
# Bot answer tasks so we cancel on reset
BOT_TASKS: dict[str, list[asyncio.Task]] = collections.defaultdict(list)


def rows(sql: str, *args: Any) -> list[dict[str, Any]]:
    return [dict(r) for r in DB.execute(sql, args)]


def fail(msg: str, status: int = 400) -> None:
    raise web.HTTPBadRequest(text=msg) if status == 400 else web.HTTPForbidden(text=msg)


def require(cond: bool, msg: str) -> None:
    if not cond:
        fail(msg)


def is_host(req: web.Request) -> bool:
    supplied = req.headers.get("X-Host", "") or req.query.get("host_key", "")
    return bool(supplied) and hmac.compare_digest(supplied, HOST_KEY)


def require_host(req: web.Request) -> None:
    if not is_host(req):
        raise web.HTTPForbidden(text="Valid Moderator key required.")


def load_room(code: str) -> dict[str, Any]:
    r = rows("SELECT config FROM rooms WHERE code=?", code)
    if not r:
        raise web.HTTPNotFound(text=f"Room {code} not found.")
    return json.loads(r[0]["config"])


def save_room(code: str, cfg: dict[str, Any]) -> None:
    DB.execute(
        "UPDATE rooms SET config=?, touched=? WHERE code=?",
        (json.dumps(cfg), time.time(), code),
    )


def log_event(code: str, kind: str, payload: dict[str, Any]) -> None:
    DB.execute(
        "INSERT INTO events(room, kind, payload, created_at) VALUES(?,?,?,?)",
        (code, kind, json.dumps(payload), time.time()),
    )


def get_player(req: web.Request, code: str, player_override: str | None = None) -> dict[str, Any] | None:
    pid = player_override or req.headers.get("X-Player", "")
    if not pid:
        return None
    res = rows("SELECT * FROM players WHERE room=? AND id=?", code, pid)
    return res[0] if res else None


def detect_lan_ips() -> list[str]:
    ips = set()
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127."):
                ips.add(ip)
    except OSError:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        if not ip.startswith("127."):
            ips.add(ip)
        s.close()
    except OSError:
        pass
    return sorted(ips)


def compute_and_lock_team_scores(code: str, q_idx: int) -> None:
    """Compute authoritative team scores for question q_idx if not already locked."""
    existing = rows("SELECT team FROM team_round_scores WHERE room=? AND q_idx=?", code, q_idx)
    if existing:
        return
    players = rows("SELECT id, team FROM players WHERE room=?", code)
    answers = rows("SELECT player_id, total_pts FROM answers WHERE room=? AND q_idx=?", code, q_idx)
    ans_map = {a["player_id"]: a["total_pts"] for a in answers}

    for team_idx in range(6):
        members = [p["id"] for p in players if p["team"] == team_idx]
        m_count = len(members)
        if m_count == 0:
            avg = 0
            synergy = 0
            sub_count = 0
        else:
            scores = [ans_map[m] for m in members if m in ans_map]
            sub_count = len(scores)
            avg = round(sum(scores) / m_count) if sub_count else 0
            synergy = 50 if (sub_count == m_count and m_count > 0) else 0
        total = avg + synergy
        DB.execute(
            "INSERT OR IGNORE INTO team_round_scores VALUES(?,?,?,?,?,?,?,?)",
            (code, q_idx, team_idx, avg, synergy, total, sub_count, m_count),
        )


def current_team_standings(code: str, cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """Build 6 mascot team standings with rank deltas and live submission progress."""
    players = rows("SELECT id, name, state, role, team, is_bot FROM players WHERE room=?", code)
    q_idx = cfg["q_idx"]
    phase = cfg["phase"]
    q_answers = rows("SELECT player_id, total_pts FROM answers WHERE room=? AND q_idx=?", code, q_idx)
    q_ans_set = {a["player_id"] for a in q_answers}

    locked_rows = rows(
        "SELECT team, SUM(total_pts) AS cum_pts FROM team_round_scores WHERE room=? GROUP BY team",
        code,
    )
    cum_map = {r["team"]: r["cum_pts"] for r in locked_rows}

    last_round_rows = rows(
        "SELECT team, total_pts FROM team_round_scores WHERE room=? AND q_idx=?",
        code,
        q_idx,
    )
    last_round_map = {r["team"]: r["total_pts"] for r in last_round_rows}

    # Include total individual accuracy average per team for Analytics
    all_ans = rows(
        "SELECT p.team, a.estimate, a.q_idx, a.elapsed_ms, a.total_pts "
        "FROM answers a JOIN players p ON a.player_id=p.id AND a.room=p.room WHERE a.room=?",
        code,
    )
    acc_by_team: dict[int, list[float]] = collections.defaultdict(list)
    rt_by_team: dict[int, list[int]] = collections.defaultdict(list)
    for a in all_ans:
        target = CONTENT["questions"][a["q_idx"]]["target"]
        acc_pct = max(0.0, 100.0 * (1.0 - abs(a["estimate"] - target) / 36.0))
        acc_by_team[a["team"]].append(acc_pct)
        rt_by_team[a["team"]].append(a["elapsed_ms"])

    standings = []
    for t in CONTENT["teams"]:
        ti = t["index"]
        members = [p for p in players if p["team"] == ti]
        states = sorted({p["state"] for p in members})
        roles = sorted({p["role"] for p in members if p["role"]})
        submitted_now = sum(1 for p in members if p["id"] in q_ans_set)
        standings.append({
            "teamIndex": ti,
            "id": t["id"],
            "name": t["name"],
            "mascot": t["mascot"],
            "pillar": t["pillar"],
            "tagline": t["tagline"],
            "color": t["color"],
            "dark": t["dark"],
            "soft": t["soft"],
            "memberCount": len(members),
            "uniqueStates": len(states),
            "states": states,
            "roles": roles,
            "membersPreview": [{"name": m["name"], "state": m["state"], "isBot": bool(m["is_bot"])} for m in members[-8:]],
            "submittedNow": submitted_now,
            "score": int(cum_map.get(ti, 0)),
            "lastGain": int(last_round_map.get(ti, 0)) if phase in ("reveal", "podium") or cfg["round"] == 2 else 0,
            "avgAccuracyPct": round(sum(acc_by_team[ti]) / len(acc_by_team[ti]), 1) if acc_by_team[ti] else 0.0,
            "avgResponseMs": round(sum(rt_by_team[ti]) / len(rt_by_team[ti])) if rt_by_team[ti] else 0,
        })

    # Rank descending by score, then avgAccuracyPct, then memberCount
    ranked = sorted(standings, key=lambda x: (-x["score"], -x["avgAccuracyPct"], -x["memberCount"], x["teamIndex"]))
    prev_ranks = cfg.get("prev_team_ranks", {})
    for rank, item in enumerate(ranked, 1):
        item["rank"] = rank
        prev = prev_ranks.get(str(item["teamIndex"]))
        item["rankDelta"] = (prev - rank) if (prev is not None and item["score"] > 0) else 0
    return standings, ranked


def build_snapshot(code: str, cfg: dict[str, Any], view: str = "play", player: dict[str, Any] | None = None) -> dict[str, Any]:
    now = time.time()
    players = rows("SELECT id, name, state, role, team, is_bot, last_seen FROM players WHERE room=? ORDER BY joined_at ASC", code)
    state_counts = collections.Counter(p["state"] for p in players)
    role_counts = collections.Counter(p["role"] for p in players)

    q_idx = cfg["q_idx"]
    phase = cfg["phase"]
    q_meta = CONTENT["questions"][q_idx]

    q_answers = rows("SELECT * FROM answers WHERE room=? AND q_idx=?", code, q_idx)
    submitted_count = len(q_answers)
    total_players = len(players)
    online_count = sum(1 for p in players if (now - p["last_seen"]) < 45 or p["is_bot"])

    standings, ranked = current_team_standings(code, cfg)

    # Question public info: NEVER leak target answer while phase == "question" on play/led!
    show_truth = (phase in ("reveal", "podium")) or (cfg["round"] == 2) or (view == "host")
    question_payload = {
        "index": q_meta["index"],
        "pillar": q_meta["pillar"],
        "teamIndex": q_meta["teamIndex"],
        "prompt": q_meta["prompt"],
        "shortLabel": q_meta["shortLabel"],
        "max": q_meta["max"],
        "sourceNote": q_meta["sourceNote"],
    }
    if show_truth:
        question_payload["target"] = q_meta["target"]
        question_payload["insight"] = q_meta["insight"]

    # Reveal analytics for current question (only visible in reveal/podium or host/analytics after reveal)
    reveal_data = None
    if phase in ("reveal", "podium") or (view in ("host", "analytics") and q_answers):
        estimates = [a["estimate"] for a in q_answers]
        mean_est = round(sum(estimates) / len(estimates), 1) if estimates else None
        # 6 histogram buckets: 0-6, 7-12, 13-18, 19-24, 25-30, 31-36
        buckets = [0] * 6
        for est in estimates:
            b = min(5, max(0, (est - 1) // 6)) if est > 0 else 0
            buckets[b] += 1
        exact_hits = sum(1 for est in estimates if abs(est - q_meta["target"]) <= 1)
        if phase in ("reveal", "podium") or view in ("host", "analytics"):
            reveal_data = {
                "qIdx": q_idx,
                "target": q_meta["target"] if (phase in ("reveal", "podium") or view == "host") else None,
                "roomMean": mean_est if (phase in ("reveal", "podium") or view == "host") else None,
                "responses": len(estimates),
                "exactOrClose": exact_hits if (phase in ("reveal", "podium") or view == "host") else None,
                "buckets": buckets if (phase in ("reveal", "podium") or view == "host") else None,
            }

    # Player-specific personal telemetry
    me = None
    if player:
        my_answers = rows("SELECT * FROM answers WHERE room=? AND player_id=? ORDER BY q_idx ASC", code, player["id"])
        my_ans_map = {a["q_idx"]: a for a in my_answers}
        total_my_score = sum(a["total_pts"] for a in my_answers)
        cur_ans = my_ans_map.get(q_idx)
        cur_formatted = None
        if cur_ans:
            cur_formatted = {
                "estimate": cur_ans["estimate"],
                "elapsedMs": cur_ans["elapsed_ms"],
                "accuracyPts": cur_ans["accuracy_pts"] if show_truth else None,
                "speedPts": cur_ans["speed_pts"] if show_truth else None,
                "streakPts": cur_ans["streak_pts"] if show_truth else None,
                "totalPts": cur_ans["total_pts"] if show_truth else None,
                "delta": abs(cur_ans["estimate"] - q_meta["target"]) if show_truth else None,
            }
        me = {
            "id": player["id"],
            "name": player["name"],
            "state": player["state"],
            "role": player["role"],
            "teamIndex": player["team"],
            "totalScore": total_my_score,
            "answeredCount": len(my_answers),
            "currentAnswer": cur_formatted,
        }

    # Analytics deep metrics (for view=analytics & view=host)
    analytics_data = None
    if view in ("analytics", "host"):
        all_q_stats = []
        for qi, qm in enumerate(CONTENT["questions"]):
            qa = rows("SELECT estimate, elapsed_ms, total_pts FROM answers WHERE room=? AND q_idx=?", code, qi)
            ests = [x["estimate"] for x in qa]
            mean_v = round(sum(ests) / len(ests), 1) if ests else None
            avg_rt = round(sum(x["elapsed_ms"] for x in qa) / len(qa)) if qa else None
            is_revealed = (cfg["round"] == 2) or (qi < q_idx) or (qi == q_idx and phase in ("reveal", "podium")) or (view == "host")
            all_q_stats.append({
                "index": qi,
                "shortLabel": qm["shortLabel"],
                "pillar": qm["pillar"],
                "target": qm["target"] if is_revealed else None,
                "responses": len(qa),
                "roomMean": mean_v if is_revealed else None,
                "deltaGap": round(mean_v - qm["target"], 1) if (is_revealed and mean_v is not None) else None,
                "avgResponseMs": avg_rt,
            })
        recent_events = rows(
            "SELECT id, kind, payload, created_at FROM events WHERE room=? ORDER BY id DESC LIMIT 18",
            code,
        )
        for ev in recent_events:
            ev["payload"] = json.loads(ev["payload"])
        analytics_data = {
            "statesMap": dict(state_counts),
            "rolesMap": dict(role_counts),
            "questions": all_q_stats,
            "events": recent_events,
            "botsCount": sum(1 for p in players if p["is_bot"]),
            "humansCount": sum(1 for p in players if not p["is_bot"]),
        }

    return {
        "code": code,
        "serverTime": now,
        "config": cfg,
        "question": question_payload,
        "totalQuestions": len(CONTENT["questions"]),
        "stats": {
            "totalPlayers": total_players,
            "onlinePlayers": online_count,
            "uniqueStates": len(state_counts),
            "submittedCurrent": submitted_count,
        },
        "teams": standings,
        "leaderboard": ranked,
        "reveal": reveal_data,
        "me": me,
        "recentStickers": list(LIVE_STICKERS[code])[-8:],
        "analytics": analytics_data,
    }


async def broadcast_room(code: str, extra: dict[str, Any] | None = None) -> None:
    """Push fresh authoritative state to every WebSocket subscriber in a room."""
    clients = list(WS_HUB.get(code, {}).values())
    if not clients:
        return
    try:
        cfg = load_room(code)
    except web.HTTPNotFound:
        return

    # Cache per (view, player_id) snapshot inside one broadcast pass
    cache: dict[tuple[str, str], str] = {}
    dead = []
    for client in clients:
        ws = client["ws"]
        if ws.closed:
            dead.append(ws)
            continue
        view = client["view"]
        pid = client["player_id"]
        ck = (view, pid)
        if ck not in cache:
            p_rows = rows("SELECT * FROM players WHERE room=? AND id=?", code, pid) if pid else []
            player = p_rows[0] if p_rows else None
            snap = build_snapshot(code, cfg, view=view, player=player)
            if extra:
                snap["event"] = extra
            cache[ck] = json.dumps({"type": "state", "data": snap})
        try:
            await ws.send_str(cache[ck])
        except Exception:
            dead.append(ws)

    for ws in dead:
        WS_HUB[code].pop(id(ws), None)


async def broadcast_sticker(code: str, sticker_obj: dict[str, Any]) -> None:
    LIVE_STICKERS[code].append(sticker_obj)
    msg = json.dumps({"type": "sticker", "data": sticker_obj})
    dead = []
    for client in list(WS_HUB.get(code, {}).values()):
        ws = client["ws"]
        if ws.closed:
            dead.append(ws)
            continue
        try:
            await ws.send_str(msg)
        except Exception:
            dead.append(ws)
    for ws in dead:
        WS_HUB[code].pop(id(ws), None)


def transition_to_reveal(code: str, cfg: dict[str, Any], now: float) -> dict[str, Any]:
    """Snapshot previous ranks, compute authoritative team scores, and enter reveal."""
    _, current_ranked = current_team_standings(code, cfg)
    cfg["prev_team_ranks"] = {str(item["teamIndex"]): item["rank"] for item in current_ranked}

    DB.execute("BEGIN IMMEDIATE")
    try:
        compute_and_lock_team_scores(code, cfg["q_idx"])
        cfg["phase"] = "reveal"
        cfg["paused"] = False
        cfg["started_at"] = now
        cfg["phase_end"] = (now + cfg["reveal_duration"]) if cfg["auto_advance"] else 0
        cfg["last_burst_id"] = cfg.get("last_burst_id", 0) + 1
        save_room(code, cfg)
        log_event(code, "reveal", {"q_idx": cfg["q_idx"]})
        DB.execute("COMMIT")
    except Exception:
        DB.execute("ROLLBACK")
        raise
    return cfg


def advance_step(code: str, cfg: dict[str, Any], now: float) -> dict[str, Any]:
    """Advance room cleanly to the next state step."""
    rnd = cfg["round"]
    phase = cfg["phase"]
    q_idx = cfg["q_idx"]
    total_q = len(CONTENT["questions"])

    if rnd == 0:
        cfg.update(
            round=1,
            phase="countdown",
            q_idx=0,
            paused=False,
            started_at=now,
            phase_end=now + 3.0,
            paused_left=0,
        )
        log_event(code, "countdown", {"round": 1})
    elif rnd == 1 and phase == "countdown":
        cfg.update(
            phase="question",
            paused=False,
            started_at=now,
            phase_end=now + cfg["q_duration"],
            paused_left=0,
        )
        log_event(code, "question", {"q_idx": q_idx})
    elif rnd == 1 and phase == "question":
        return transition_to_reveal(code, cfg, now)
    elif rnd == 1 and phase == "reveal":
        if q_idx + 1 < total_q:
            cfg.update(
                q_idx=q_idx + 1,
                phase="question",
                paused=False,
                started_at=now,
                phase_end=now + cfg["q_duration"],
                paused_left=0,
            )
            log_event(code, "question", {"q_idx": cfg["q_idx"]})
        else:
            cfg.update(
                phase="podium",
                paused=False,
                started_at=now,
                phase_end=(now + cfg["podium_duration"]) if cfg["auto_advance"] else 0,
                paused_left=0,
                last_burst_id=cfg.get("last_burst_id", 0) + 1,
            )
            log_event(code, "podium", {"round": 1})
    elif rnd == 1 and phase == "podium":
        cfg.update(
            round=2,
            phase="briefing",
            paused=False,
            started_at=now,
            phase_end=0,
            paused_left=0,
        )
        log_event(code, "round_transition", {"round": 2, "title": "The Suryapur Mystery"})
    save_room(code, cfg)
    return cfg


async def schedule_bots_for_question(code: str, q_idx: int, q_duration: float) -> None:
    """Have simulated bot players lock realistic answers during a live test round."""
    bots = rows("SELECT id, team FROM players WHERE room=? AND is_bot=1", code)
    if not bots:
        return
    target = CONTENT["questions"][q_idx]["target"]

    async def bot_submit(bot_id: str, delay: float) -> None:
        await asyncio.sleep(delay)
        try:
            cfg = load_room(code)
            if cfg["round"] != 1 or cfg["phase"] != "question" or cfg["q_idx"] != q_idx or cfg["paused"]:
                return
            now = time.time()
            if now > cfg["phase_end"]:
                return
            # Realistic distribution around target (some close, some noisy)
            spread = random.choice([1, 2, 3, 4, 6, 8, 10])
            estimate = max(0, min(36, target + random.randint(-spread, spread)))
            record_answer(code, cfg, bot_id, q_idx, estimate, now)
            await broadcast_room(code, {"kind": "answer"})
        except Exception:
            pass

    tasks = []
    for i, b in enumerate(bots):
        delay = min(max(1.2, q_duration * 0.68), 1.4 + i * 0.45 + random.uniform(0.1, 1.2))
        t = asyncio.create_task(bot_submit(b["id"], delay))
        tasks.append(t)
    BOT_TASKS[code].extend(tasks)


def record_answer(code: str, cfg: dict[str, Any], player_id: str, q_idx: int, estimate: int, now: float) -> bool:
    """Server-authoritative answer grading & storage. Returns True if newly accepted."""
    already = rows("SELECT 1 FROM answers WHERE room=? AND player_id=? AND q_idx=?", code, player_id, q_idx)
    if already:
        return False

    q_meta = CONTENT["questions"][q_idx]
    target = q_meta["target"]
    delta = abs(estimate - target)

    accuracy_pts = max(50, round(1000 * max(0.0, 1.0 - delta / 18.0)))
    elapsed_ms = max(120, int((now - cfg.get("started_at", now)) * 1000))
    total_dur = max(1.0, float(cfg.get("q_duration", 20)))
    remaining_ratio = max(0.0, min(1.0, (cfg["phase_end"] - now) / total_dur))
    speed_pts = round(300 * remaining_ratio) if delta <= 6 else 0

    streak_pts = 0
    if q_idx > 0 and delta <= 3:
        prev = rows("SELECT estimate FROM answers WHERE room=? AND player_id=? AND q_idx=?", code, player_id, q_idx - 1)
        if prev:
            prev_target = CONTENT["questions"][q_idx - 1]["target"]
            if abs(prev[0]["estimate"] - prev_target) <= 3:
                streak_pts = 100

    total_pts = accuracy_pts + speed_pts + streak_pts

    DB.execute("BEGIN IMMEDIATE")
    try:
        DB.execute(
            "INSERT OR IGNORE INTO answers VALUES(?,?,?,?,?,?,?,?,?,?)",
            (code, player_id, q_idx, estimate, elapsed_ms, accuracy_pts, speed_pts, streak_pts, total_pts, now),
        )
        p = rows("SELECT name, state, team FROM players WHERE room=? AND id=?", code, player_id)
        if p:
            log_event(code, "answer", {"name": p[0]["name"], "state": p[0]["state"], "team": p[0]["team"], "q_idx": q_idx})
        DB.execute("COMMIT")
    except Exception:
        DB.execute("ROLLBACK")
        raise
    return True


async def tick_loop() -> None:
    """Authoritative background ticker handling synchronised countdowns and auto-transitions."""
    while True:
        await asyncio.sleep(0.25)
        now = time.time()
        active_rooms = rows("SELECT code, config FROM rooms WHERE touched > ?", now - 14400)
        for row in active_rooms:
            code = row["code"]
            cfg = json.loads(row["config"])
            if cfg.get("paused"):
                continue

            rnd = cfg["round"]
            phase = cfg["phase"]
            end = cfg.get("phase_end", 0)
            changed = False

            if rnd == 1 and phase == "countdown" and end and now >= end:
                cfg = advance_step(code, cfg, now)
                changed = True
                asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], cfg["q_duration"]))
            elif rnd == 1 and phase == "question":
                players = rows("SELECT id, is_bot, last_seen FROM players WHERE room=?", code)
                active_ids = {p["id"] for p in players if p["is_bot"] or (now - p["last_seen"]) < 60}
                if not active_ids:
                    active_ids = {p["id"] for p in players}
                ans_ids = {a["player_id"] for a in rows("SELECT player_id FROM answers WHERE room=? AND q_idx=?", code, cfg["q_idx"])}
                all_done = bool(active_ids) and active_ids.issubset(ans_ids) and (now - cfg.get("started_at", now) >= 1.4)
                if (end and now >= end) or (cfg.get("auto_reveal_all", True) and all_done):
                    cfg = transition_to_reveal(code, cfg, now)
                    changed = True
            elif rnd == 1 and phase == "reveal" and cfg.get("auto_advance") and end and now >= end:
                cfg = advance_step(code, cfg, now)
                changed = True
                if cfg["phase"] == "question":
                    asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], cfg["q_duration"]))
            elif rnd == 1 and phase == "podium" and cfg.get("auto_advance") and end and now >= end:
                cfg = advance_step(code, cfg, now)
                changed = True

            if changed:
                await broadcast_room(code, {"kind": "transition", "phase": cfg["phase"], "round": cfg["round"]})


@web.middleware
async def guard(req: web.Request, handler):
    if req.path.startswith("/ws/"):
        return await handler(req)
    if req.method == "POST":
        origin = req.headers.get("Origin")
        if origin and origin.split("://")[-1] != req.host:
            raise web.HTTPForbidden(text="Cross-origin POST rejected.")
        ident = (req.remote, req.path, req.headers.get("X-Player", "")[:64])
        q = RATE_LIMIT[ident]
        now = time.monotonic()
        while q and q[0] < now - 60:
            q.popleft()
        ceiling = 1200 if req.path.endswith("/join") else 300
        if len(q) >= ceiling:
            raise web.HTTPTooManyRequests(text="Rate limit exceeded; retry shortly.")
        q.append(now)
    try:
        resp = await handler(req)
    except (ValueError, KeyError, TypeError) as exc:
        raise web.HTTPBadRequest(text=f"Invalid payload: {exc}") from exc
    resp.headers.update({
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store",
    })
    return resp


async def api_info(req: web.Request) -> web.Response:
    return web.json_response({
        "lanIps": detect_lan_ips(),
        "port": int(os.getenv("PORT", "8080")),
        "teams": CONTENT["teams"],
        "rounds": CONTENT["rounds"],
    })


async def api_create(req: web.Request) -> web.Response:
    require_host(req)
    body = await req.json()
    q_dur = int(body.get("qDuration", 20))
    require(q_dur in (12, 15, 20, 30), "Duration must be 12, 15, 20, or 30 seconds.")
    auto_adv = bool(body.get("autoAdvance", True))
    code = secrets.token_hex(3).upper()
    now = time.time()
    cfg = {
        "round": 0,
        "phase": "lobby",
        "q_idx": 0,
        "q_duration": q_dur,
        "reveal_duration": 7,
        "podium_duration": 9,
        "auto_advance": auto_adv,
        "auto_reveal_all": True,
        "paused": False,
        "started_at": now,
        "phase_end": 0,
        "paused_left": 0,
        "prev_team_ranks": {},
        "last_burst_id": 0,
    }
    DB.execute("INSERT INTO rooms VALUES(?,?,?,?)", (code, json.dumps(cfg), now, now))
    log_event(code, "room_created", {"code": code, "q_duration": q_dur})
    return web.json_response({"code": code})


async def api_room(req: web.Request) -> web.Response:
    code = req.match_info["code"].upper()
    op = req.match_info["op"]
    cfg = load_room(code)

    if op == "state" and req.method == "GET":
        view = req.query.get("view", "play")
        if view == "host":
            require_host(req)
        player = get_player(req, code)
        if player:
            DB.execute("UPDATE players SET last_seen=? WHERE id=?", (time.time(), player["id"]))
        return web.json_response(build_snapshot(code, cfg, view=view, player=player))

    if op == "qr" and req.method == "GET":
        join_url = f"{req.url.origin()}/?room={code}"
        qr = qrcode.QRCode(border=2, box_size=10, error_correction=qrcode.constants.ERROR_CORRECT_M)
        qr.add_data(join_url)
        qr.make(fit=True)
        img = qr.make_image(fill_color="#243047", back_color="#FFFFFF")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return web.Response(body=buf.getvalue(), content_type="image/png")

    if op == "export" and req.method == "GET":
        require_host(req)
        return export_report(code, cfg, req.query.get("format", "json"))

    if req.method != "POST":
        raise web.HTTPMethodNotAllowed(req.method, ["POST"])

    body = await req.json()
    require(isinstance(body, dict), "JSON object expected.")
    now = time.time()

    if op == "join":
        state = body.get("state", "")
        role = body.get("role", "Other") or "Other"
        raw_name = str(body.get("name", "")).strip()
        require(state in CONTENT["states"], "Select a valid Indian State/UT.")
        require(role in CONTENT["roles"], "Select a valid role.")

        existing = get_player(req, code)
        if existing:
            DB.execute("UPDATE players SET last_seen=? WHERE id=?", (now, existing["id"]))
            return web.json_response({"id": existing["id"], "teamIndex": existing["team"], "restored": True})

        name = raw_name[:28] if len(raw_name) >= 2 else f"{state.split()[0]} Delegate"
        roster = rows("SELECT team, state, role FROM players WHERE room=?", code)
        # Balanced mixed-State/UT allocation across all 6 mascot teams
        assigned_team = min(
            range(6),
            key=lambda t: (
                sum(1 for p in roster if p["team"] == t),
                sum(1 for p in roster if p["team"] == t and p["state"] == state),
                sum(1 for p in roster if p["team"] == t and p["role"] == role),
                t,
            ),
        )
        pid = secrets.token_hex(16)
        DB.execute(
            "INSERT INTO players VALUES(?,?,?,?,?,?,?,?,?)",
            (pid, code, name, state, role, assigned_team, 0, now, now),
        )
        log_event(code, "join", {"name": name, "state": state, "role": role, "team": assigned_team})
        await broadcast_room(code, {"kind": "join", "team": assigned_team, "state": state, "name": name})
        return web.json_response({"id": pid, "teamIndex": assigned_team, "restored": False})

    if op == "sticker":
        player = get_player(req, code)
        if not player:
            raise web.HTTPUnauthorized(text="Join the room first.")
        sid = int(body.get("stickerId", 0))
        sticker = next((s for s in CONTENT["stickers"] if s["id"] == sid), CONTENT["stickers"][0])
        payload = {
            "id": secrets.token_hex(4),
            "stickerId": sticker["id"],
            "label": sticker["label"],
            "img": sticker["img"],
            "playerName": player["name"],
            "state": player["state"],
            "teamIndex": player["team"],
            "ts": now,
        }
        await broadcast_sticker(code, payload)
        return web.json_response({"ok": True})

    if op == "answer":
        player = get_player(req, code)
        if not player:
            raise web.HTTPUnauthorized(text="Join the room first.")
        require(cfg["round"] == 1 and cfg["phase"] == "question", "Submissions are closed for this phase.")
        require(not cfg["paused"], "Session is currently paused by the Moderator.")
        require(now <= cfg["phase_end"] + 0.6, "Time expired for this question.")

        q_idx = int(body.get("qIdx", -1))
        estimate = int(body.get("estimate", -1))
        require(q_idx == cfg["q_idx"], "Question already advanced; refreshing state.")
        require(0 <= estimate <= 36, "Estimate must be between 0 and 36.")

        accepted = record_answer(code, cfg, player["id"], q_idx, estimate, now)
        require(accepted, "Answer already locked for this question.")
        await broadcast_room(code, {"kind": "answer", "qIdx": q_idx, "team": player["team"]})
        return web.json_response({"ok": True})

    if op == "host":
        require_host(req)
        act = body.get("act")
        if act == "start":
            require(cfg["round"] == 0 or cfg["phase"] == "lobby", "Already started.")
            cfg = advance_step(code, cfg, now)
        elif act == "next":
            cfg = advance_step(code, cfg, now)
            if cfg["round"] == 1 and cfg["phase"] == "question":
                asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], cfg["q_duration"]))
        elif act == "back":
            if cfg["round"] == 2:
                cfg.update(round=1, phase="podium", paused=True, paused_left=cfg["podium_duration"], phase_end=0)
            elif cfg["round"] == 1 and cfg["q_idx"] > 0:
                cfg.update(q_idx=cfg["q_idx"] - 1, phase="question", paused=False, started_at=now, phase_end=now + cfg["q_duration"])
            else:
                cfg.update(round=0, phase="lobby", q_idx=0, paused=False, phase_end=0)
            save_room(code, cfg)
        elif act == "reveal":
            require(cfg["round"] == 1 and cfg["phase"] == "question", "Only active questions can be revealed early.")
            cfg = transition_to_reveal(code, cfg, now)
        elif act == "pause":
            if not cfg["paused"] and cfg["phase_end"]:
                cfg["paused"] = True
                cfg["paused_left"] = max(0.0, cfg["phase_end"] - now)
                save_room(code, cfg)
        elif act == "resume":
            if cfg["paused"]:
                cfg["paused"] = False
                left = cfg.get("paused_left") or cfg["q_duration"]
                cfg["phase_end"] = now + left
                save_room(code, cfg)
        elif act == "extend":
            if cfg["paused"]:
                cfg["paused_left"] = cfg.get("paused_left", 0) + 15
            elif cfg["phase_end"]:
                cfg["phase_end"] += 15
            save_room(code, cfg)
        elif act == "toggle_auto":
            cfg["auto_advance"] = not cfg.get("auto_advance", True)
            if cfg["auto_advance"] and cfg["phase"] in ("reveal", "podium") and not cfg["phase_end"]:
                dur = cfg["reveal_duration"] if cfg["phase"] == "reveal" else cfg["podium_duration"]
                cfg["phase_end"] = now + dur
            save_room(code, cfg)
        elif act == "set_duration":
            dur = int(body.get("qDuration", 20))
            require(dur in (12, 15, 20, 30), "Choose 12, 15, 20, or 30 seconds.")
            cfg["q_duration"] = dur
            save_room(code, cfg)
        elif act == "simulate_bots":
            count = min(18, max(6, int(body.get("count", 12))))
            roster = rows("SELECT team, state, role FROM players WHERE room=?", code)
            available_states = [s for s in CONTENT["states"] if s not in {r["state"] for r in roster}] or list(CONTENT["states"])
            random.shuffle(available_states)
            for i in range(count):
                st = available_states[i % len(available_states)]
                rl = CONTENT["roles"][i % len(CONTENT["roles"])]
                t = min(
                    range(6),
                    key=lambda idx: (
                        sum(1 for p in roster if p["team"] == idx),
                        sum(1 for p in roster if p["team"] == idx and p["state"] == st),
                        sum(1 for p in roster if p["team"] == idx and p["role"] == rl),
                        idx,
                    ),
                )
                bid = "bot_" + secrets.token_hex(8)
                bname = f"{st.split()[0]} (Sim)"
                DB.execute(
                    "INSERT INTO players VALUES(?,?,?,?,?,?,?,?,?)",
                    (bid, code, bname, st, rl, t, 1, now, now),
                )
                roster.append({"team": t, "state": st, "role": rl})
            log_event(code, "simulate_bots", {"count": count})
            if cfg["round"] == 1 and cfg["phase"] == "question":
                asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], cfg["q_duration"]))
        elif act == "reset":
            require(body.get("confirm", "").upper() == code, "Type the exact room code to confirm reset.")
            for task in BOT_TASKS.pop(code, []):
                task.cancel()
            for tbl in ("answers", "team_round_scores", "events", "players"):
                DB.execute(f"DELETE FROM {tbl} WHERE room=?", (code,))
            LIVE_STICKERS[code].clear()
            cfg.update(round=0, phase="lobby", q_idx=0, paused=False, phase_end=0, paused_left=0, prev_team_ranks={}, last_burst_id=0)
            save_room(code, cfg)
        else:
            fail(f"Unknown host action: {act}")

        await broadcast_room(code, {"kind": "host", "act": act})
        return web.json_response({"ok": True, "config": cfg})

    fail("Unsupported operation.")
    return web.json_response({})


async def ws_handler(req: web.Request) -> web.WebSocketResponse:
    code = req.match_info["code"].upper()
    cfg = load_room(code)
    view = req.query.get("view", "play")
    pid = req.query.get("player", "")
    if view == "host" and not is_host(req):
        raise web.HTTPForbidden(text="Host key required for host stream.")

    ws = web.WebSocketResponse(heartbeat=20.0)
    await ws.prepare(req)

    client = {"ws": ws, "view": view, "player_id": pid}
    WS_HUB[code][id(ws)] = client

    try:
        player = get_player(req, code, pid)
        if player:
            DB.execute("UPDATE players SET last_seen=? WHERE id=?", (time.time(), player["id"]))
        snap = build_snapshot(code, cfg, view=view, player=player)
        await ws.send_str(json.dumps({"type": "state", "data": snap}))

        async for msg in ws:
            if msg.type == WSMsgType.TEXT:
                try:
                    data = json.loads(msg.data)
                    if data.get("type") == "ping" and pid:
                        DB.execute("UPDATE players SET last_seen=? WHERE id=?", (time.time(), pid))
                        await ws.send_str(json.dumps({"type": "pong", "t": time.time()}))
                except Exception:
                    pass
            elif msg.type == WSMsgType.ERROR:
                break
    finally:
        WS_HUB[code].pop(id(ws), None)
    return ws


def clean_cell(v: Any) -> Any:
    return "'" + v if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@")) else v


def export_report(code: str, cfg: dict[str, Any], fmt: str) -> web.Response:
    snap = build_snapshot(code, cfg, view="host")
    data = {
        "Summary": [{
            "room": code,
            "round": cfg["round"],
            "phase": cfg["phase"],
            "participants": snap["stats"]["totalPlayers"],
            "unique_states": snap["stats"]["uniqueStates"],
        }],
        "TeamStandings": [
            {
                "rank": t["rank"],
                "team": t["name"],
                "mascot": t["mascot"],
                "members": t["memberCount"],
                "unique_states": t["uniqueStates"],
                "score": t["score"],
                "avg_accuracy_pct": t["avgAccuracyPct"],
                "avg_response_ms": t["avgResponseMs"],
            }
            for t in snap["leaderboard"]
        ],
        "RealityRushQuestions": snap["analytics"]["questions"] if snap["analytics"] else [],
        "StateCoverage": [{"state": k, "participants": v} for k, v in sorted(snap["analytics"]["statesMap"].items())],
    }

    out = io.BytesIO()
    if fmt == "json":
        out.write(json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"))
    elif fmt == "csv":
        s = io.StringIO()
        w = csv.writer(s)
        w.writerow(["section", "record", "field", "value"])
        for sec, rs in data.items():
            for i, row in enumerate(rs, 1):
                for k, v in row.items():
                    w.writerow([sec, i, k, clean_cell(v)])
        out.write(s.getvalue().encode("utf-8-sig"))
    elif fmt == "xlsx":
        wb = Workbook()
        wb.remove(wb.active)
        for sec, rs in data.items():
            ws = wb.create_sheet(sec[:31])
            if rs:
                ws.append(list(rs[0].keys()))
                for row in rs:
                    ws.append([clean_cell(v) for v in row.values()])
                ws.freeze_panes = "A2"
        wb.save(out)
    elif fmt == "pdf":
        styles = getSampleStyleSheet()
        story = [Paragraph(f"VSK PLAY — Reality Rush Session Report ({code})", styles["Title"])]
        for sec, rs in data.items():
            story.append(Paragraph(sec, styles["Heading2"]))
            for row in rs:
                line = " · ".join(f"{k}: {v}" for k, v in row.items())
                story.extend([Paragraph(escape(line), styles["BodyText"]), Spacer(1, 4)])
        SimpleDocTemplate(out).build(story)
    else:
        fail("Unsupported report format.")

    return web.Response(
        body=out.getvalue(),
        headers={"Content-Disposition": f"attachment; filename=VSK-PLAY-{code}.{fmt}"},
    )


async def index(req: web.Request) -> web.Response:
    return web.FileResponse(BASE / "public" / "index.html")


async def content_handler(req: web.Request) -> web.Response:
    return web.json_response(CONTENT)


async def on_startup(app: web.Application) -> None:
    app["ticker"] = asyncio.create_task(tick_loop())


async def on_cleanup(app: web.Application) -> None:
    app["ticker"].cancel()
    for tasks in BOT_TASKS.values():
        for t in tasks:
            t.cancel()


def create_app() -> web.Application:
    app = web.Application(middlewares=[guard], client_max_size=32768)
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)

    app.router.add_get("/", index)
    app.router.add_get("/data/content.json", content_handler)
    app.router.add_get("/api/info", api_info)
    app.router.add_post("/api/create", api_create)
    app.router.add_route("*", "/api/{code}/{op}", api_room)
    app.router.add_get("/ws/{code}", ws_handler)

    app.router.add_static("/assets", BASE / "public" / "assets")
    app.router.add_static("/fonts", BASE / "public" / "fonts")
    app.router.add_static("/css", BASE / "public" / "css")
    app.router.add_static("/js", BASE / "public" / "js")
    return app


if __name__ == "__main__":
    if not os.getenv("VSK_HOST_KEY"):
        print(f"VSK PLAY Moderator Key: {HOST_KEY}", flush=True)
    host_bind = os.getenv("BIND", "127.0.0.1")
    port = int(os.getenv("PORT", "8080"))
    web.run_app(create_app(), host=host_bind, port=port)
