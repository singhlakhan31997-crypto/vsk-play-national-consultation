"""Authoritative single-process multiplayer game server for VSK PLAY.

Supports 5 varied interactive VSK mini-game mechanics (Data Shield drag-drop,
Spot the Gap ray-casted polygon lasso, Wire the 6A Hub node connections,
Data Pipeline sequence builder, and Role & Phish 3-zone triage) with real-time
WebSocket progress sync, mixed-State/UT teams, and animated mascot racing.
"""
from __future__ import annotations

import asyncio
import collections
import csv
import hashlib
import hmac
import io
import json
import math
import os
import random
import re
import secrets
import socket
import sqlite3
import time
from pathlib import Path
from typing import Any

import qrcode
from aiohttp import WSMsgType, web
from openpyxl import Workbook
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from xml.sax.saxutils import escape

BASE = Path(__file__).resolve().parent
CONTENT = json.loads((BASE / "data" / "content.json").read_text(encoding="utf-8"))


class _HybridRow(dict):
    """Dict row that also supports integer indexing like sqlite3.Row (e.g. row[0])."""

    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


class _PostgresResult:
    def __init__(self, rows_list: list[_HybridRow]):
        self._rows = rows_list

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return self._rows

    def __iter__(self):
        return iter(self._rows)


class _PostgresCompatDB:
    """Synchronous psycopg wrapper matching sqlite3.Connection API for VSK Arcade."""

    def __init__(self, url: str):
        import threading
        import psycopg
        from psycopg.rows import dict_row

        self._url = url
        self._psycopg = psycopg
        self._dict_row = dict_row
        self._lock = threading.RLock()
        self._conn = self._connect()

    def _connect(self):
        conn = self._psycopg.connect(self._url, autocommit=True, row_factory=self._dict_row)
        with conn.cursor() as cur:
            cur.execute("CREATE SCHEMA IF NOT EXISTS arcade")
        return conn

    def _ensure(self):
        if self._conn.closed:
            self._conn = self._connect()

    @staticmethod
    def _translate(sql: str) -> str | None:
        s = sql.strip()
        up = s.upper()
        if up.startswith("PRAGMA"):
            return None
        if up == "BEGIN IMMEDIATE":
            return "BEGIN"
        s = s.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "SERIAL PRIMARY KEY")
        if up.startswith("INSERT OR IGNORE INTO"):
            s = re.sub(r"^INSERT\s+OR\s+IGNORE\s+INTO", "INSERT INTO", s, flags=re.I)
            s = s.rstrip(";") + " ON CONFLICT DO NOTHING"
        elif up.startswith("INSERT OR REPLACE INTO GAME_LIBRARY"):
            s = re.sub(r"^INSERT\s+OR\s+REPLACE\s+INTO", "INSERT INTO", s, flags=re.I)
            s = s.rstrip(";") + (
                " ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, type=EXCLUDED.type, "
                "category=EXCLUDED.category, duration=EXCLUDED.duration, config=EXCLUDED.config, "
                "is_builtin=EXCLUDED.is_builtin, updated_at=EXCLUDED.updated_at"
            )
        elif up.startswith("INSERT OR REPLACE INTO SESSION_PLANS"):
            s = re.sub(r"^INSERT\s+OR\s+REPLACE\s+INTO", "INSERT INTO", s, flags=re.I)
            s = s.rstrip(";") + (
                " ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description, "
                "items=EXCLUDED.items, is_builtin=EXCLUDED.is_builtin, updated_at=EXCLUDED.updated_at"
            )
        return s.replace("?", "%s")

    def execute(self, sql: str, params: tuple[Any, ...] = ()):
        pg_sql = self._translate(sql)
        if pg_sql is None:
            return _PostgresResult([_HybridRow({"user_version": 4})])
        if pg_sql.strip().rstrip(";").upper() in ("BEGIN", "COMMIT", "ROLLBACK"):
            return _PostgresResult([])
        with self._lock:
            for attempt in range(2):
                try:
                    self._ensure()
                    with self._conn.transaction():
                        with self._conn.cursor() as cur:
                            cur.execute("SET LOCAL search_path TO arcade")
                            cur.execute(pg_sql, params if params else None)
                            if cur.description is not None:
                                return _PostgresResult([_HybridRow(r) for r in cur.fetchall()])
                            return _PostgresResult([])
                except self._psycopg.OperationalError:
                    if attempt == 1:
                        raise
                    try:
                        self._conn.close()
                    except Exception:
                        pass
                    self._conn = self._connect()
        return _PostgresResult([])

    def executescript(self, script: str) -> None:
        for stmt in [x.strip() for x in script.split(";") if x.strip()]:
            self.execute(stmt)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


_PG_URL = (os.getenv("VSK_DATABASE_URL") or "").strip()
if _PG_URL:
    DB = _PostgresCompatDB(_PG_URL)
    # Ensure public.events has vsk_pulse's schema (in case an earlier run replaced it)
    pub_has_title = DB.execute(
        "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='events' AND column_name='title'"
    ).fetchone()
    if not pub_has_title:
        DB.execute("DROP TABLE IF EXISTS public.events CASCADE")
        DB.execute(
            "CREATE TABLE IF NOT EXISTS public.events ("
            "id TEXT PRIMARY KEY, title TEXT NOT NULL, "
            "subtitle TEXT NOT NULL DEFAULT 'National Consultation 2026', "
            "location TEXT NOT NULL DEFAULT 'Guwahati, Assam', "
            "status TEXT NOT NULL DEFAULT 'active', created_at REAL NOT NULL)"
        )
    DB.executescript((BASE / "schema.sql").read_text(encoding="utf-8"))
else:
    DB_PATH = os.getenv("VSK_DB", str(BASE / "vsk_play.db"))
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    DB = sqlite3.connect(DB_PATH, isolation_level=None)
    DB.row_factory = sqlite3.Row
    # Reset schema cleanly if upgrading schema version from v2 -> v3 on a dev db
    ver = DB.execute("PRAGMA user_version").fetchone()[0]
    if ver and ver < 3:
        for tbl in ("answers", "team_round_scores", "events", "players", "rooms"):
            DB.execute(f"DROP TABLE IF EXISTS {tbl}")
    DB.executescript((BASE / "schema.sql").read_text(encoding="utf-8"))

VALID_GAME_TYPES = ("catcher", "runner", "whack", "sort2", "sort3", "lasso", "wire", "order")
DEFAULT_ZONE_STYLES = [
    ("#FFE7E2", "#BD4533"),
    ("#DCF8EF", "#137D5F"),
    ("#DFF2FE", "#196FA8"),
]


def _slugify(text: str, prefix: str = "game") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return slug[:40] or f"{prefix}-{secrets.token_hex(3)}"


def validate_and_normalize_game(raw: dict[str, Any], idx: int = 0) -> dict[str, Any]:
    require(isinstance(raw, dict), "Game payload must be an object.")
    gtype = str(raw.get("type", "")).strip()
    require(gtype in VALID_GAME_TYPES, f"Unsupported game mechanic: {gtype}")
    title = str(raw.get("title", "")).strip()[:70]
    require(len(title) >= 2, "Game title must be at least 2 characters.")
    gid = _slugify(str(raw.get("id") or title), "game")
    duration = max(15, min(180, int(raw.get("duration", 35))))
    team_idx = max(0, min(5, int(raw.get("teamIndex", 0))))
    pillar = str(raw.get("pillar", "VSK & DPDP")).strip()[:60] or "VSK & DPDP"
    category = str(raw.get("category", "")).strip()[:40] or (
        "Arcade Action" if gtype in ("catcher", "runner", "whack")
        else "DPDP & Security" if gtype in ("sort2", "sort3")
        else "Analytics & Spatial" if gtype == "lasso"
        else "VSK Architecture"
    )
    prompt = str(raw.get("prompt", "")).strip()[:220]
    require(len(prompt) >= 4, f"Game '{title}' needs a clear prompt.")
    subtitle = str(raw.get("subtitle", "")).strip()[:240]
    insight = str(raw.get("insight", "")).strip()[:320] or "Clean governance and human-reviewed telemetry strengthen Vidya Samiksha Kendra."

    out: dict[str, Any] = {
        "index": idx,
        "id": gid,
        "title": title,
        "type": gtype,
        "category": category,
        "pillar": pillar,
        "duration": duration,
        "teamIndex": team_idx,
        "prompt": prompt,
        "subtitle": subtitle,
        "insight": insight,
    }

    if gtype == "catcher":
        items_in = raw.get("items") or []
        require(isinstance(items_in, list) and len(items_in) >= 3, "Packet Catcher needs at least 3 packets.")
        items = []
        for it in items_in[:16]:
            txt = str(it.get("text", "")).strip()[:64]
            tgt = "GOOD" if str(it.get("target", "GOOD")).upper() == "GOOD" else "BAD"
            if txt:
                items.append({"text": txt, "target": tgt, "why": str(it.get("why", "")).strip()[:160]})
        require(any(x["target"] == "GOOD" for x in items) and any(x["target"] == "BAD" for x in items), "Packet Catcher needs at least 1 GOOD and 1 BAD item.")
        out["items"] = items
    elif gtype == "whack":
        items_in = raw.get("items") or []
        require(isinstance(items_in, list) and len(items_in) >= 3, "Breach Buster needs at least 3 alerts.")
        items = []
        for it in items_in[:16]:
            txt = str(it.get("text", "")).strip()[:64]
            tgt = "THREAT" if str(it.get("target", "THREAT")).upper() == "THREAT" else "SAFE"
            if txt:
                items.append({"text": txt, "target": tgt, "why": str(it.get("why", "")).strip()[:160]})
        require(any(x["target"] == "THREAT" for x in items), "Breach Buster needs at least 1 THREAT item.")
        out["items"] = items
    elif gtype == "runner":
        waves_in = raw.get("waves") or []
        require(isinstance(waves_in, list) and len(waves_in) >= 2, "3-Lane Dash needs at least 2 question waves.")
        waves = []
        for w in waves_in[:8]:
            q_txt = str(w.get("q", "")).strip()[:160]
            lanes = [str(x).strip()[:44] for x in (w.get("lanes") or [])[:3]]
            require(bool(q_txt) and len(lanes) == 3 and all(lanes), "Each runner wave needs a question and 3 non-empty lane choices.")
            corr = max(0, min(2, int(w.get("correct", 0))))
            waves.append({"q": q_txt, "lanes": lanes, "correct": corr, "why": str(w.get("why", "")).strip()[:180]})
        out["waves"] = waves
    elif gtype in ("sort2", "sort3"):
        want_zones = 2 if gtype == "sort2" else 3
        zones_in = raw.get("zones") or []
        require(isinstance(zones_in, list) and len(zones_in) == want_zones, f"{gtype} requires exactly {want_zones} zones.")
        zones = []
        for zi, z in enumerate(zones_in):
            default_bg, default_bd = DEFAULT_ZONE_STYLES[zi % len(DEFAULT_ZONE_STYLES)]
            key = str(z.get("key") or chr(65 + zi)).strip()[:4]
            lbl = str(z.get("label", f"Zone {zi+1}")).strip()[:32]
            require(bool(key) and bool(lbl), "Each sort zone needs a key and label.")
            zones.append({
                "key": key,
                "label": lbl,
                "sub": str(z.get("sub", "")).strip()[:36],
                "bg": str(z.get("bg") or default_bg),
                "border": str(z.get("border") or default_bd),
            })
        valid_keys = {z["key"] for z in zones}
        items_in = raw.get("items") or []
        require(isinstance(items_in, list) and len(items_in) >= 3, "Sort games need at least 3 cards.")
        items = []
        for it in items_in[:16]:
            txt = str(it.get("text", "")).strip()[:90]
            tgt = str(it.get("target", zones[0]["key"])).strip()[:4]
            if txt:
                items.append({
                    "text": txt,
                    "target": tgt if tgt in valid_keys else zones[0]["key"],
                    "why": str(it.get("why", "")).strip()[:180],
                })
        require(len(items) >= 3, "At least 3 valid sort cards required.")
        out["zones"] = zones
        out["items"] = items
    elif gtype == "wire":
        nodes_in = raw.get("nodes") or []
        require(isinstance(nodes_in, list) and len(nodes_in) >= 3, "Wire Hub needs at least 3 pillar pairs.")
        team_colors = [t["color"] for t in CONTENT["teams"]]
        nodes = []
        for ni, n in enumerate(nodes_in[:8]):
            pil = str(n.get("pillar", "")).strip()[:40]
            que = str(n.get("question", "")).strip()[:70]
            if pil and que:
                nodes.append({
                    "id": len(nodes),
                    "pillar": pil,
                    "question": que,
                    "color": str(n.get("color") or team_colors[ni % len(team_colors)]),
                })
        require(len(nodes) >= 3, "At least 3 valid wire pairs required.")
        out["nodes"] = nodes
    elif gtype == "order":
        steps_in = raw.get("steps") or []
        require(isinstance(steps_in, list) and len(steps_in) >= 3, "Sequence games need at least 3 steps.")
        steps = []
        for st in steps_in[:8]:
            lbl = str(st.get("label", "")).strip()[:90]
            if lbl:
                steps.append({"id": len(steps), "label": lbl})
        require(len(steps) >= 3, "At least 3 valid sequence steps required.")
        out["steps"] = steps
    elif gtype == "lasso":
        out["radarTitle"] = str(raw.get("radarTitle") or "District Survey Radar").strip()[:64]
        out["targetHint"] = str(raw.get("targetHint") or "target school cluster").strip()[:48]
        out["clusterCount"] = max(4, min(12, int(raw.get("clusterCount", 8))))
        out["decoyCount"] = max(1, min(8, int(raw.get("decoyCount", 3))))

    return out


def seed_library_and_plans() -> None:
    now = time.time()
    existing_g = DB.execute("SELECT COUNT(*) FROM game_library").fetchone()[0]
    if existing_g == 0:
        for g in CONTENT.get("games", []):
            norm = validate_and_normalize_game(g)
            DB.execute(
                "INSERT OR IGNORE INTO game_library VALUES(?,?,?,?,?,?,1,?)",
                (norm["id"], norm["title"], norm["type"], norm["category"], norm["duration"], json.dumps(norm), now),
            )
    existing_p = DB.execute("SELECT COUNT(*) FROM session_plans").fetchone()[0]
    if existing_p == 0:
        for p in CONTENT.get("plans", []):
            DB.execute(
                "INSERT OR IGNORE INTO session_plans VALUES(?,?,?,?,1,?)",
                (p["id"], p["name"], p.get("description", ""), json.dumps(p["items"]), now),
            )


def load_library_map() -> dict[str, dict[str, Any]]:
    lib = {}
    for r in rows("SELECT * FROM game_library ORDER BY is_builtin DESC, title ASC"):
        cfg = json.loads(r["config"])
        cfg["id"] = r["id"]
        cfg["isBuiltin"] = bool(r["is_builtin"])
        cfg["updatedAt"] = r["updated_at"]
        lib[r["id"]] = cfg
    return lib


def resolve_playlist(plan_id: str | None = None, raw_items: list[Any] | None = None) -> tuple[list[dict[str, Any]], str]:
    lib = load_library_map()
    resolved: list[dict[str, Any]] = []
    chosen_plan = plan_id or "plan-classic-5"

    if raw_items is not None:
        require(isinstance(raw_items, list) and len(raw_items) >= 1, "Playlist must contain at least 1 game.")
        for idx, entry in enumerate(raw_items[:15]):
            if isinstance(entry, dict) and entry.get("type") and (
                entry.get("items") or entry.get("waves") or entry.get("nodes") or entry.get("steps") or entry.get("type") == "lasso"
            ):
                resolved.append(validate_and_normalize_game(entry, idx=idx))
            elif isinstance(entry, dict) and entry.get("gameId"):
                base = lib.get(entry["gameId"])
                require(base is not None, f"Game '{entry['gameId']}' not found in Game Library.")
                merged = dict(base)
                if "duration" in entry and entry["duration"]:
                    merged["duration"] = int(entry["duration"])
                resolved.append(validate_and_normalize_game(merged, idx=idx))
            elif isinstance(entry, str) and entry in lib:
                resolved.append(validate_and_normalize_game(lib[entry], idx=idx))
        require(len(resolved) >= 1, "No valid games resolved in playlist.")
        return resolved, chosen_plan

    p_row = rows("SELECT * FROM session_plans WHERE id=?", chosen_plan)
    if not p_row:
        p_row = rows("SELECT * FROM session_plans ORDER BY is_builtin DESC, updated_at DESC LIMIT 1")
    if p_row:
        chosen_plan = p_row[0]["id"]
        plan_items = json.loads(p_row[0]["items"])
        for entry in plan_items:
            gid = entry["gameId"] if isinstance(entry, dict) else entry
            base = lib.get(gid)
            if base:
                merged = dict(base)
                if isinstance(entry, dict) and entry.get("duration"):
                    merged["duration"] = int(entry["duration"])
                resolved.append(validate_and_normalize_game(merged, idx=len(resolved)))

    if not resolved:
        for base in list(lib.values())[:6]:
            resolved.append(validate_and_normalize_game(base, idx=len(resolved)))
    return resolved, chosen_plan


def room_questions(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    qs = cfg.get("questions") or CONTENT.get("games") or CONTENT.get("questions") or []
    out = []
    for i, q in enumerate(qs):
        q_copy = dict(q)
        q_copy["index"] = i
        out.append(q_copy)
    return out


def effective_q_duration(cfg: dict[str, Any], q_idx: int) -> int:
    qs = room_questions(cfg)
    if cfg.get("timing_mode") == "uniform" and int(cfg.get("uniform_duration", 0)) >= 15:
        return int(cfg["uniform_duration"])
    if 0 <= q_idx < len(qs):
        return max(15, min(180, int(qs[q_idx].get("duration") or cfg.get("q_duration", 35) or 35)))
    return int(cfg.get("q_duration", 35) or 35)

HOST_KEY = os.getenv("VSK_HOST_KEY") or secrets.token_urlsafe(12)

WS_HUB: dict[str, dict[int, dict[str, Any]]] = collections.defaultdict(dict)
LIVE_STICKERS: dict[str, collections.deque] = collections.defaultdict(lambda: collections.deque(maxlen=20))
# Ephemeral live progress: room -> q_idx -> player_id -> (done, total)
LIVE_PROGRESS: dict[str, dict[int, dict[str, tuple[int, int]]]] = collections.defaultdict(
    lambda: collections.defaultdict(dict)
)
RATE_LIMIT: dict[tuple, collections.deque] = collections.defaultdict(collections.deque)
BOT_TASKS: dict[str, list[asyncio.Task]] = collections.defaultdict(list)


def rows(sql: str, *args: Any) -> list[dict[str, Any]]:
    return [dict(r) for r in DB.execute(sql, args)]


def fail(msg: str, status: int = 400) -> None:
    raise web.HTTPBadRequest(text=msg) if status == 400 else web.HTTPForbidden(text=msg)


def require(cond: bool, msg: str) -> None:
    if not cond:
        fail(msg)


seed_library_and_plans()


def is_host(req: web.Request) -> bool:
    supplied = req.headers.get("X-Host", "") or req.query.get("host_key", "")
    return bool(supplied) and hmac.compare_digest(supplied, HOST_KEY)


def require_host(req: web.Request) -> None:
    if not is_host(req):
        raise web.HTTPForbidden(text="Valid Moderator key required.")


def public_origin(req: web.Request) -> str:
    override = os.getenv("PUBLIC_ORIGIN", "").rstrip("/")
    if override:
        return override
    proto = req.headers.get("X-Forwarded-Proto", req.scheme).split(",")[0].strip() or "http"
    host = req.headers.get("X-Forwarded-Host", "").split(",")[0].strip() or req.host
    return f"{proto}://{host}"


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


def generate_gap_map(code: str, q_idx: int, cluster_count: int = 8, decoy_count: int = 3) -> dict[str, Any]:
    """Deterministic district school scatter map (640x380) per room + question."""
    cluster_count = max(4, min(12, int(cluster_count or 8)))
    decoy_count = max(1, min(8, int(decoy_count or 3)))
    seed = int(hashlib.sha256(f"{code}:{q_idx}:{cluster_count}:gap".encode()).hexdigest()[:12], 16)
    rng = random.Random(seed)
    w, h = 640, 380
    cx = 140 + rng.random() * (w - 280)
    cy = 105 + rng.random() * (h - 210)
    pts = []
    # Tight hidden cluster schools
    for i in range(cluster_count):
        ang = rng.random() * math.tau
        rad = math.sqrt(rng.random()) * 46.0
        pts.append({"id": i, "x": round(cx + math.cos(ang) * rad, 1), "y": round(cy + math.sin(ang) * rad, 1), "cluster": True, "low": True})
    # Lone decoy low-indicator schools far from cluster
    while len(pts) < cluster_count + decoy_count:
        x = 34 + rng.random() * (w - 68)
        y = 34 + rng.random() * (h - 68)
        if math.hypot(x - cx, y - cy) < 130:
            continue
        pts.append({"id": len(pts), "x": round(x, 1), "y": round(y, 1), "cluster": False, "low": True})
    # Healthy baseline schools
    target_total = max(42, cluster_count + decoy_count + 26)
    while len(pts) < target_total:
        x = 28 + rng.random() * (w - 56)
        y = 28 + rng.random() * (h - 56)
        if math.hypot(x - cx, y - cy) < 74:
            continue
        pts.append({"id": len(pts), "x": round(x, 1), "y": round(y, 1), "cluster": False, "low": False})
    return {"width": w, "height": h, "cx": round(cx, 1), "cy": round(cy, 1), "points": pts, "clusterCount": cluster_count}


def point_in_poly(x: float, y: float, poly: list[list[float]]) -> bool:
    """Ray-casting point-in-polygon check."""
    inside = False
    n = len(poly)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = poly[i][0], poly[i][1]
        xj, yj = poly[j][0], poly[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi:
            inside = not inside
        j = i
    return inside


def evaluate_submission(code: str, q_meta: dict[str, Any], payload: Any, mistakes: int) -> dict[str, Any]:
    """Validate and grade any of the 8 interactive mini-game & arcade mechanics."""
    q_type = q_meta["type"]
    q_idx = q_meta["index"]
    mistakes = max(0, min(30, int(mistakes or 0)))

    if q_type in ("sort2", "sort3"):
        expected = [it["target"] for it in q_meta["items"]]
        require(isinstance(payload, list) and len(payload) == len(expected), "Complete sorting all cards.")
        correct = sum(1 for a, b in zip(payload, expected) if a == b)
        total_items = len(expected)
        ratio = correct / total_items
        return {
            "correct": correct,
            "total": total_items,
            "mistakes": mistakes,
            "ratio": ratio,
            "clean": (correct == total_items and mistakes == 0),
        }

    if q_type == "wire":
        n = len(q_meta["nodes"])
        require(isinstance(payload, list) and len(payload) == n, f"Connect all {n} hub streams.")
        correct = sum(1 for i, val in enumerate(payload) if val == i)
        return {
            "correct": correct,
            "total": n,
            "mistakes": mistakes,
            "ratio": correct / n,
            "clean": (correct == n and mistakes == 0),
        }

    if q_type == "order":
        n = len(q_meta["steps"])
        require(isinstance(payload, list) and len(payload) == n, f"Place all {n} sequence steps.")
        correct = sum(1 for i, val in enumerate(payload) if val == i)
        return {
            "correct": correct,
            "total": n,
            "mistakes": mistakes,
            "ratio": correct / n,
            "clean": (correct == n and mistakes == 0),
        }

    if q_type == "lasso":
        c_cnt = int(q_meta.get("clusterCount", 8))
        d_cnt = int(q_meta.get("decoyCount", 3))
        gmap = generate_gap_map(code, q_idx, c_cnt, d_cnt)
        pts = gmap["points"]
        if isinstance(payload, dict) and isinstance(payload.get("poly"), list) and len(payload["poly"]) >= 4:
            poly = payload["poly"][:200]
            caught_cluster = sum(1 for p in pts if p["cluster"] and point_in_poly(p["x"], p["y"], poly))
            caught_extra = sum(1 for p in pts if not p["cluster"] and point_in_poly(p["x"], p["y"], poly))
        elif isinstance(payload, dict) and isinstance(payload.get("selectedIds"), list):
            sel = set(int(i) for i in payload["selectedIds"])
            caught_cluster = sum(1 for p in pts if p["cluster"] and p["id"] in sel)
            caught_extra = sum(1 for p in pts if not p["cluster"] and p["id"] in sel)
        else:
            fail("Draw a closed loop around the school cluster.")
            return {}

        min_req = max(2, math.ceil(c_cnt * 0.7))
        require(caught_cluster >= min_req and caught_extra <= 6, f"Caught {caught_cluster}/{c_cnt} cluster schools and {caught_extra} extras — tighten your loop!")
        ratio = max(0.35, min(1.0, (caught_cluster / float(c_cnt)) - (caught_extra * 0.06)))
        return {
            "correct": caught_cluster,
            "total": c_cnt,
            "extra": caught_extra,
            "mistakes": mistakes,
            "ratio": ratio,
            "clean": (caught_cluster == c_cnt and caught_extra == 0 and mistakes == 0),
        }

    if q_type == "catcher":
        require(isinstance(payload, dict), "Invalid Packet Catcher submission.")
        total_good = sum(1 for it in q_meta["items"] if it["target"] == "GOOD")
        total_bad = sum(1 for it in q_meta["items"] if it["target"] == "BAD")
        caught_good = max(0, min(total_good, int(payload.get("caughtGood", 0))))
        dodged_bad = max(0, min(total_bad, int(payload.get("dodgedBad", 0))))
        denom = max(1, total_good + total_bad)
        ratio = max(0.25, min(1.0, (caught_good + dodged_bad) / denom))
        return {
            "correct": caught_good + dodged_bad,
            "total": denom,
            "mistakes": mistakes,
            "ratio": ratio,
            "clean": (caught_good == total_good and dodged_bad == total_bad and mistakes == 0),
        }

    if q_type == "runner":
        waves = q_meta["waves"]
        require(isinstance(payload, dict) and isinstance(payload.get("choices"), list) and len(payload["choices"]) == len(waves), "Complete all dash checkpoints.")
        choices = [int(c) for c in payload["choices"]]
        correct = sum(1 for ch, w in zip(choices, waves) if ch == int(w["correct"]))
        ratio = max(0.2, correct / max(1, len(waves)))
        return {
            "correct": correct,
            "total": len(waves),
            "mistakes": mistakes,
            "ratio": ratio,
            "clean": (correct == len(waves) and mistakes == 0),
        }

    if q_type == "whack":
        require(isinstance(payload, dict), "Invalid Breach Buster submission.")
        total_threats = max(1, sum(1 for it in q_meta["items"] if it["target"] == "THREAT"))
        blocked = max(0, min(total_threats, int(payload.get("blocked", 0))))
        ratio = max(0.2, min(1.0, blocked / total_threats))
        return {
            "correct": blocked,
            "total": total_threats,
            "mistakes": mistakes,
            "ratio": ratio,
            "clean": (blocked == total_threats and mistakes == 0),
        }

    fail("Unknown challenge mechanic.")
    return {}


def assign_team(roster: list[dict[str, Any]], state: str, role: str, team_mode: str = "mixed") -> int:
    """Assign player to one of 6 mascot squads according to room team_mode."""
    if team_mode == "state_cluster":
        min_size = min((sum(1 for p in roster if p["team"] == t) for t in range(6)), default=0)
        eligible = [t for t in range(6) if sum(1 for p in roster if p["team"] == t) <= min_size + 3]
        same_state_team = next((t for t in eligible if any(p["team"] == t and p["state"] == state for p in roster)), None)
        if same_state_team is not None:
            return same_state_team
        return min(eligible, key=lambda t: (sum(1 for p in roster if p["team"] == t), t))

    return min(
        range(6),
        key=lambda t: (
            sum(1 for p in roster if p["team"] == t),
            sum(1 for p in roster if p["team"] == t and p["state"] == state),
            sum(1 for p in roster if p["team"] == t and p["role"] == role),
            t,
        ),
    )


def compute_and_lock_team_scores(code: str, q_idx: int) -> None:
    existing = rows("SELECT team FROM team_round_scores WHERE room=? AND q_idx=?", code, q_idx)
    if existing:
        return
    players = rows("SELECT id, team FROM players WHERE room=?", code)
    answers = rows("SELECT player_id, meta, total_pts FROM answers WHERE room=? AND q_idx=?", code, q_idx)
    ans_map = {a["player_id"]: a["total_pts"] for a in answers}
    full_set = {a["player_id"] for a in answers if not json.loads(a["meta"] or "{}").get("partial")}

    for team_idx in range(6):
        members = [p["id"] for p in players if p["team"] == team_idx]
        m_count = len(members)
        if m_count == 0:
            avg = synergy = sub_count = 0
        else:
            scores = [ans_map[m] for m in members if m in ans_map]
            sub_count = len(scores)
            full_count = sum(1 for m in members if m in full_set)
            avg = round(sum(scores) / m_count) if sub_count else 0
            synergy = 50 if (full_count == m_count and m_count > 0) else 0
        total = avg + synergy
        DB.execute(
            "INSERT OR IGNORE INTO team_round_scores VALUES(?,?,?,?,?,?,?,?)",
            (code, q_idx, team_idx, avg, synergy, total, sub_count, m_count),
        )


def active_q_slot(cfg: dict[str, Any]) -> int:
    if cfg.get("round") == 2:
        return 100 + int(cfg.get("r2_idx", 0))
    return int(cfg.get("q_idx", 0))


def round2_cases_list(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    cases_bank = CONTENT.get("cases", [])
    indices = cfg.get("r2_cases") or [0, 6, 7]
    out = []
    for pos, ci in enumerate(indices):
        if 0 <= int(ci) < len(cases_bank):
            c = dict(cases_bank[int(ci)])
            c["casePos"] = pos
            out.append(c)
    if not out and cases_bank:
        c = dict(cases_bank[0])
        c["casePos"] = 0
        out.append(c)
    return out


def current_team_standings(code: str, cfg: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    players = rows("SELECT id, name, state, role, team, is_bot, joined_at FROM players WHERE room=? ORDER BY joined_at ASC", code)
    q_idx = active_q_slot(cfg)
    phase = cfg["phase"]
    q_answers = rows("SELECT player_id, meta, total_pts FROM answers WHERE room=? AND q_idx=?", code, q_idx)
    q_ans_set = {a["player_id"] for a in q_answers}
    q_partial_set = {a["player_id"] for a in q_answers if json.loads(a["meta"] or "{}").get("partial")}
    q_full_set = q_ans_set - q_partial_set
    prog_map = LIVE_PROGRESS.get(code, {}).get(q_idx, {})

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

    all_ans = rows(
        "SELECT p.team, a.meta, a.elapsed_ms FROM answers a JOIN players p ON a.player_id=p.id AND a.room=p.room WHERE a.room=?",
        code,
    )
    acc_by_team: dict[int, list[float]] = collections.defaultdict(list)
    rt_by_team: dict[int, list[int]] = collections.defaultdict(list)
    for a in all_ans:
        m = json.loads(a["meta"] or "{}")
        mistakes = m.get("mistakes", 0)
        ratio = m.get("ratio", 1.0)
        acc_pct = max(0.0, min(100.0, ratio * 100.0 - mistakes * 6.0))
        acc_by_team[a["team"]].append(acc_pct)
        rt_by_team[a["team"]].append(a["elapsed_ms"])

    standings = []
    for t in CONTENT["teams"]:
        ti = t["index"]
        members = [p for p in players if p["team"] == ti]
        states = sorted({p["state"] for p in members})
        roles = sorted({p["role"] for p in members if p["role"]})
        submitted_now = sum(1 for p in members if p["id"] in q_ans_set)
        full_now = sum(1 for p in members if p["id"] in q_full_set)
        partial_now = sum(1 for p in members if p["id"] in q_partial_set)
        playing_now = sum(1 for p in members if p["id"] not in q_ans_set and p["id"] in prog_map and prog_map[p["id"]][0] > 0)
        waiting_now = max(0, len(members) - submitted_now - playing_now)

        latest_join = None
        if members:
            last_m = members[-1]
            latest_join = {"name": last_m["name"], "state": last_m["state"]}

        roster_sample = []
        # Prioritize human players and active progress in the live tracker sample
        ordered_m = sorted(
            members,
            key=lambda m: (m["is_bot"], m["id"] not in q_ans_set, m["id"] not in prog_map, -m["joined_at"]),
        )
        for m in ordered_m[:6]:
            fin = m["id"] in q_ans_set
            dn, tot = prog_map.get(m["id"], (0, 6))
            roster_sample.append({
                "name": m["name"],
                "state": m["state"],
                "finished": fin,
                "done": tot if fin else dn,
                "total": tot,
            })

        if members:
            member_pcts = []
            for p in members:
                if p["id"] in q_ans_set:
                    member_pcts.append(1.0)
                elif p["id"] in prog_map:
                    dn, tot = prog_map[p["id"]]
                    member_pcts.append(min(0.95, dn / max(1, tot)))
                else:
                    member_pcts.append(0.0)
            live_progress_pct = round(sum(member_pcts) / len(members) * 100)
        else:
            live_progress_pct = 0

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
            "latestJoin": latest_join,
            "submittedNow": submitted_now,
            "fullNow": full_now,
            "partialNow": partial_now,
            "playingNow": playing_now,
            "waitingNow": waiting_now,
            "rosterSample": roster_sample,
            "liveProgressPct": live_progress_pct,
            "score": int(cum_map.get(ti, 0)),
            "lastGain": int(last_round_map.get(ti, 0)) if phase in ("reveal", "podium") or cfg["round"] == 2 else 0,
            "avgAccuracyPct": round(sum(acc_by_team[ti]) / len(acc_by_team[ti]), 1) if acc_by_team[ti] else 0.0,
            "avgResponseMs": round(sum(rt_by_team[ti]) / len(rt_by_team[ti])) if rt_by_team[ti] else 0,
        })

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

    qs = room_questions(cfg)
    q_idx = min(max(0, cfg["q_idx"]), max(0, len(qs) - 1))
    score_slot = active_q_slot(cfg)
    phase = cfg["phase"]
    q_meta = dict(qs[q_idx])
    if q_meta["type"] == "lasso":
        gmap = generate_gap_map(code, q_idx, q_meta.get("clusterCount", 8), q_meta.get("decoyCount", 3))
        # Do not expose exact cluster flag until reveal on play/led
        show_cluster = (phase in ("reveal", "podium")) or (cfg["round"] == 2) or (view == "host")
        q_meta["map"] = {
            "width": gmap["width"],
            "height": gmap["height"],
            "cx": gmap["cx"] if show_cluster else None,
            "cy": gmap["cy"] if show_cluster else None,
            "points": [
                {
                    "id": p["id"],
                    "x": p["x"],
                    "y": p["y"],
                    "low": p["low"],
                    **({"cluster": p["cluster"]} if show_cluster else {}),
                }
                for p in gmap["points"]
            ],
        }

    q_answers = rows("SELECT * FROM answers WHERE room=? AND q_idx=?", code, score_slot)
    submitted_count = len(q_answers)
    total_players = len(players)
    online_count = sum(1 for p in players if (now - p["last_seen"]) < 45 or p["is_bot"])
    standings, ranked = current_team_standings(code, cfg)

    # Top individual MVP delegates (real + simulated combined, humans prioritized on ties)
    player_totals = {
        r["player_id"]: r["pts"]
        for r in rows("SELECT player_id, SUM(total_pts) AS pts FROM answers WHERE room=? GROUP BY player_id", code)
    }
    mvp_list = sorted(
        [
            {
                "id": p["id"],
                "name": p["name"],
                "state": p["state"],
                "teamIndex": p["team"],
                "score": int(player_totals.get(p["id"], 0)),
                "isBot": bool(p["is_bot"]),
            }
            for p in players
        ],
        key=lambda x: (-x["score"], x["isBot"], x["name"]),
    )[:5]

    reveal_data = None
    if phase in ("reveal", "podium", "r2_reveal", "finale") or (view in ("host", "analytics") and q_answers):
        metas = [json.loads(a["meta"] or "{}") for a in q_answers]
        full_count = sum(1 for m in metas if not m.get("partial"))
        partial_count = sum(1 for m in metas if m.get("partial"))
        clean_count = sum(1 for m in metas if m.get("clean"))
        avg_mistakes = round(sum(m.get("mistakes", 0) for m in metas) / len(metas), 1) if metas else 0.0
        avg_time_s = round(sum(a["elapsed_ms"] for a in q_answers) / len(q_answers) / 1000.0, 1) if q_answers else 0.0
        fastest_ms = min((a["elapsed_ms"] for a in q_answers), default=0)
        reveal_data = {
            "qIdx": score_slot,
            "responses": len(q_answers),
            "fullCount": full_count,
            "partialCount": partial_count,
            "missedCount": max(0, total_players - full_count - partial_count),
            "cleanSweeps": clean_count,
            "cleanRatePct": round(clean_count / max(1, full_count) * 100) if full_count else 0,
            "avgMistakes": avg_mistakes,
            "avgTimeSec": avg_time_s,
            "fastestSec": round(fastest_ms / 1000.0, 1) if fastest_ms else None,
        }

    # Round 2 Case State
    round2_data = None
    r2_cases = round2_cases_list(cfg)
    r2_idx = min(max(0, int(cfg.get("r2_idx", 0))), max(0, len(r2_cases) - 1))
    if r2_cases:
        cur_case = r2_cases[r2_idx]
        show_r2_key = phase in ("r2_reveal", "finale") or view == "host"
        r2_slot = 100 + r2_idx
        r2_answers = q_answers if cfg.get("round") == 2 else rows("SELECT * FROM answers WHERE room=? AND q_idx=?", code, r2_slot)
        vote_counts = [0] * len(cur_case["options"])
        for ra in r2_answers:
            rm = json.loads(ra["meta"] or "{}")
            ch = rm.get("choice")
            if isinstance(ch, int) and 0 <= ch < len(vote_counts):
                vote_counts[ch] += 1
        shared_events = rows(
            "SELECT payload FROM events WHERE room=? AND kind='r2_clue' ORDER BY id ASC",
            code,
        )
        all_shared_for_case = [
            json.loads(ev["payload"])
            for ev in shared_events
            if json.loads(ev["payload"]).get("r2_idx") == r2_idx
        ]
        my_clue_idx = (int(player["id"][:6], 16) % len(cur_case["clues"])) if player else 0
        team_shared = (
            [s for s in all_shared_for_case if s.get("team") == player["team"]]
            if player else all_shared_for_case
        )
        round2_data = {
            "casePos": r2_idx,
            "totalCases": len(r2_cases),
            "case": {
                "index": cur_case["index"],
                "id": cur_case["id"],
                "title": cur_case["title"],
                "topic": cur_case["topic"],
                "prompt": cur_case["prompt"],
                "options": cur_case["options"],
                "duration": cur_case.get("duration", 45),
                "cluesCount": len(cur_case["clues"]),
                "correct": cur_case["correct"] if show_r2_key else None,
                "insight": cur_case["insight"] if show_r2_key else None,
                "allClues": cur_case["clues"] if show_r2_key else None,
            },
            "myClueIdx": my_clue_idx,
            "myClueText": cur_case["clues"][my_clue_idx],
            "sharedClues": team_shared[-12:],
            "sharedCount": len({(s.get("team"), s.get("clue_idx")) for s in all_shared_for_case}),
            "optionVotes": vote_counts if show_r2_key else None,
        }

    me = None
    if player:
        my_answers = rows("SELECT * FROM answers WHERE room=? AND player_id=? ORDER BY q_idx ASC", code, player["id"])
        my_ans_map = {a["q_idx"]: a for a in my_answers}
        total_my_score = sum(a["total_pts"] for a in my_answers)
        cur_ans = my_ans_map.get(score_slot)
        cur_formatted = None
        if cur_ans:
            m = json.loads(cur_ans["meta"] or "{}")
            cur_formatted = {
                "elapsedMs": cur_ans["elapsed_ms"],
                "accuracyPts": cur_ans["accuracy_pts"],
                "speedPts": cur_ans["speed_pts"],
                "streakPts": cur_ans["streak_pts"],
                "totalPts": cur_ans["total_pts"],
                "mistakes": m.get("mistakes", 0),
                "correct": m.get("correct", 0),
                "total": m.get("total", 0),
                "choice": m.get("choice"),
                "clean": m.get("clean", False),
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

    # Live Shoutout Highlights for LED Ticker
    recent_feed = []
    for ev in rows("SELECT kind, payload, created_at FROM events WHERE room=? AND kind IN ('answer','r2_clue','r2_answer') ORDER BY id DESC LIMIT 6", code):
        p = json.loads(ev["payload"])
        if ev["kind"] == "answer" and p.get("clean"):
            recent_feed.append(f"★ {p.get('name')} ({p.get('state')}) nailed a Clean Sweep!")
        elif ev["kind"] == "r2_clue":
            recent_feed.append(f"🔍 {p.get('name')} shared Clue #{int(p.get('clue_idx',0))+1}!")
        elif ev["kind"] == "r2_answer" and p.get("clean"):
            recent_feed.append(f"🕵️ {p.get('name')} solved Case #{int(p.get('r2_idx',0))+1}!")

    analytics_data = None
    if view in ("analytics", "host"):
        all_q_stats = []
        for qi, qm in enumerate(qs):
            qa = rows("SELECT meta, elapsed_ms FROM answers WHERE room=? AND q_idx=?", code, qi)
            metas = [json.loads(x["meta"] or "{}") for x in qa]
            clean_c = sum(1 for m in metas if m.get("clean"))
            avg_m = round(sum(m.get("mistakes", 0) for m in metas) / len(metas), 1) if metas else None
            avg_rt = round(sum(x["elapsed_ms"] for x in qa) / len(qa)) if qa else None
            all_q_stats.append({
                "index": qi,
                "title": qm["title"],
                "type": qm["type"],
                "pillar": qm["pillar"],
                "responses": len(qa),
                "cleanSweeps": clean_c,
                "cleanRatePct": round(clean_c / len(qa) * 100) if qa else 0,
                "avgMistakes": avg_m,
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
        "question": q_meta,
        "totalQuestions": len(qs),
        "playlist": [
            {
                "index": qi,
                "id": qm.get("id", f"q-{qi}"),
                "title": qm["title"],
                "type": qm["type"],
                "category": qm.get("category", ""),
                "pillar": qm.get("pillar", ""),
                "duration": effective_q_duration(cfg, qi),
            }
            for qi, qm in enumerate(qs)
        ] if view == "host" else None,
        "stats": {
            "totalPlayers": total_players,
            "onlinePlayers": online_count,
            "uniqueStates": len(state_counts),
            "submittedCurrent": submitted_count,
        },
        "statesRollCall": [
            {"state": st, "count": cnt}
            for st, cnt in sorted(state_counts.items(), key=lambda x: (-x[1], x[0]))
        ],
        "teams": standings,
        "leaderboard": ranked,
        "mvpList": mvp_list,
        "recentFeed": recent_feed,
        "round2": round2_data,
        "reveal": reveal_data,
        "me": me,
        "recentStickers": list(LIVE_STICKERS[code])[-8:],
        "analytics": analytics_data,
    }


async def broadcast_room(code: str, extra: dict[str, Any] | None = None) -> None:
    clients = list(WS_HUB.get(code, {}).values())
    if not clients:
        return
    try:
        cfg = load_room(code)
    except web.HTTPNotFound:
        return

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
    _, current_ranked = current_team_standings(code, cfg)
    cfg["prev_team_ranks"] = {str(item["teamIndex"]): item["rank"] for item in current_ranked}

    q_idx = active_q_slot(cfg)
    prog_map = LIVE_PROGRESS.get(code, {}).get(q_idx, {})
    existing_ans = {a["player_id"] for a in rows("SELECT player_id FROM answers WHERE room=? AND q_idx=?", code, q_idx)}

    DB.execute("BEGIN IMMEDIATE")
    try:
        # Award partial credit to any player who solved >=1 step before timer closed
        for pid, (done, total) in prog_map.items():
            if pid not in existing_ans and done > 0 and total > 0:
                ratio = min(0.85, (done / total) * 0.85)
                acc_pts = max(80, round(800 * ratio))
                meta = {"correct": done, "total": total, "mistakes": 0, "ratio": ratio, "clean": False, "partial": True}
                elapsed_ms = max(500, int((now - cfg.get("started_at", now)) * 1000))
                DB.execute(
                    "INSERT OR IGNORE INTO answers VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (code, pid, q_idx, json.dumps(meta), elapsed_ms, acc_pts, 0, 0, acc_pts, now),
                )

        compute_and_lock_team_scores(code, q_idx)
        cfg["phase"] = "r2_reveal" if cfg.get("round") == 2 else "reveal"
        cfg["paused"] = False
        cfg["started_at"] = now
        cfg["phase_end"] = (now + cfg["reveal_duration"]) if cfg["auto_advance"] else 0
        cfg["last_burst_id"] = cfg.get("last_burst_id", 0) + 1
        save_room(code, cfg)
        log_event(code, "r2_reveal" if cfg.get("round") == 2 else "reveal", {"q_idx": q_idx})
        DB.execute("COMMIT")
    except Exception:
        DB.execute("ROLLBACK")
        raise
    return cfg


def advance_step(code: str, cfg: dict[str, Any], now: float) -> dict[str, Any]:
    rnd = cfg["round"]
    phase = cfg["phase"]
    q_idx = cfg["q_idx"]
    qs = room_questions(cfg)
    total_q = len(qs)
    r2_cases = round2_cases_list(cfg)
    r2_idx = int(cfg.get("r2_idx", 0))

    if rnd == 0:
        if cfg.get("start_round") == 2:
            cfg.update(
                round=2,
                phase="briefing",
                r2_idx=0,
                paused=False,
                started_at=now,
                phase_end=0,
                paused_left=0,
            )
            log_event(code, "round_transition", {"round": 2, "title": "The Suryapur Mystery"})
        else:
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
        dur = effective_q_duration(cfg, 0)
        cfg.update(
            phase="question",
            q_duration=dur,
            paused=False,
            started_at=now,
            phase_end=now + dur,
            paused_left=0,
        )
        log_event(code, "question", {"q_idx": q_idx, "duration": dur})
    elif rnd == 1 and phase == "question":
        return transition_to_reveal(code, cfg, now)
    elif rnd == 1 and phase == "reveal":
        if q_idx + 1 < total_q:
            nxt = q_idx + 1
            dur = effective_q_duration(cfg, nxt)
            cfg.update(
                q_idx=nxt,
                q_duration=dur,
                phase="question",
                paused=False,
                started_at=now,
                phase_end=now + dur,
                paused_left=0,
            )
            log_event(code, "question", {"q_idx": cfg["q_idx"], "duration": dur})
        else:
            # Hold indefinitely on Round 1 Podium until Moderator decides whether/when to launch Round 2
            cfg.update(
                phase="podium",
                paused=False,
                started_at=now,
                phase_end=0,
                paused_left=0,
                last_burst_id=cfg.get("last_burst_id", 0) + 1,
            )
            log_event(code, "podium", {"round": 1})
    elif rnd == 1 and phase == "podium":
        cfg.update(
            round=2,
            phase="briefing",
            r2_idx=0,
            paused=False,
            started_at=now,
            phase_end=0,
            paused_left=0,
        )
        log_event(code, "round_transition", {"round": 2, "title": "The Suryapur Mystery"})
    elif rnd == 2 and phase == "briefing":
        case_obj = r2_cases[0]
        dur = int(case_obj.get("duration", 45))
        cfg.update(
            phase="investigate",
            r2_idx=0,
            q_duration=dur,
            paused=False,
            started_at=now,
            phase_end=now + dur,
            paused_left=0,
        )
        log_event(code, "r2_case", {"r2_idx": 0, "title": case_obj["title"]})
    elif rnd == 2 and phase == "investigate":
        return transition_to_reveal(code, cfg, now)
    elif rnd == 2 and phase == "r2_reveal":
        if r2_idx + 1 < len(r2_cases):
            nxt = r2_idx + 1
            case_obj = r2_cases[nxt]
            dur = int(case_obj.get("duration", 45))
            cfg.update(
                r2_idx=nxt,
                phase="investigate",
                q_duration=dur,
                paused=False,
                started_at=now,
                phase_end=now + dur,
                paused_left=0,
            )
            log_event(code, "r2_case", {"r2_idx": nxt, "title": case_obj["title"]})
        else:
            cfg.update(
                phase="finale",
                paused=False,
                started_at=now,
                phase_end=0,
                paused_left=0,
                last_burst_id=cfg.get("last_burst_id", 0) + 1,
            )
            log_event(code, "finale", {"round": 2})
    save_room(code, cfg)
    return cfg


async def schedule_bots_for_r2_case(code: str, r2_idx: int, dur: float) -> None:
    bots = rows("SELECT id, team, name, state FROM players WHERE room=? AND is_bot=1", code)
    if not bots:
        return
    cfg_now = load_room(code)
    r2_cases = round2_cases_list(cfg_now)
    case_obj = r2_cases[min(r2_idx, len(r2_cases) - 1)]
    slot = 100 + r2_idx

    async def bot_investigate(b: dict[str, Any], delay: float) -> None:
        await asyncio.sleep(delay * 0.4)
        try:
            cfg = load_room(code)
            if cfg["round"] == 2 and cfg["phase"] == "investigate" and cfg.get("r2_idx", 0) == r2_idx and not cfg["paused"]:
                c_idx = int(b["id"][:6], 16) % len(case_obj["clues"])
                log_event(code, "r2_clue", {
                    "r2_idx": r2_idx, "clue_idx": c_idx, "text": case_obj["clues"][c_idx],
                    "team": b["team"], "name": b["name"], "state": b["state"], "player_id": b["id"],
                })
                LIVE_PROGRESS[code][slot][b["id"]] = (1, 2)
                await broadcast_room(code, {"kind": "r2_clue"})
        except Exception:
            return

        await asyncio.sleep(max(0.4, delay * 0.6))
        try:
            cfg = load_room(code)
            if cfg["round"] != 2 or cfg["phase"] != "investigate" or cfg.get("r2_idx", 0) != r2_idx or cfg["paused"]:
                return
            now = time.time()
            if now > cfg["phase_end"]:
                return
            if rows("SELECT 1 FROM answers WHERE room=? AND player_id=? AND q_idx=?", code, b["id"], slot):
                return
            right = int(case_obj["correct"])
            choice = right if random.random() < 0.78 else ((right + random.choice([1, 2])) % 3)
            is_ok = (choice == right)
            acc = 1000 if is_ok else 250
            spd = round(300 * max(0.0, (cfg["phase_end"] - now) / max(1.0, float(dur)))) if is_ok else 0
            stk = 150 if is_ok else 0
            meta = {"choice": choice, "correct": 1 if is_ok else 0, "total": 1, "mistakes": 0 if is_ok else 1, "ratio": 1.0 if is_ok else 0.25, "clean": is_ok}
            DB.execute(
                "INSERT OR IGNORE INTO answers VALUES(?,?,?,?,?,?,?,?,?,?)",
                (code, b["id"], slot, json.dumps(meta), int(delay * 1000), acc, spd, stk, acc + spd + stk, now),
            )
            LIVE_PROGRESS[code][slot][b["id"]] = (2, 2)
            await broadcast_room(code, {"kind": "r2_answer"})
        except Exception:
            pass

    tasks = []
    for i, b in enumerate(bots):
        dly = min(max(2.0, dur * 0.55), 1.8 + i * 0.3 + random.uniform(0.1, 0.7))
        tasks.append(asyncio.create_task(bot_investigate(b, dly)))
    BOT_TASKS[code].extend(tasks)


def build_bot_payload(code: str, q_meta: dict[str, Any]) -> tuple[Any, int]:
    q_type = q_meta["type"]
    mistakes = random.choices([0, 0, 1, 2], weights=[45, 25, 20, 10])[0]
    if q_type in ("sort2", "sort3"):
        return [it["target"] for it in q_meta["items"]], mistakes
    if q_type == "wire":
        return list(range(len(q_meta["nodes"]))), mistakes
    if q_type == "order":
        return list(range(len(q_meta["steps"]))), mistakes
    if q_type == "lasso":
        gmap = generate_gap_map(code, q_meta["index"], q_meta.get("clusterCount", 8), q_meta.get("decoyCount", 3))
        cluster_ids = [p["id"] for p in gmap["points"] if p["cluster"]]
        if mistakes > 0:
            cluster_ids = cluster_ids[:-1]
        return {"selectedIds": cluster_ids}, mistakes
    if q_type == "catcher":
        tg = sum(1 for it in q_meta["items"] if it["target"] == "GOOD")
        tb = sum(1 for it in q_meta["items"] if it["target"] == "BAD")
        return {"caughtGood": max(1, tg - (1 if mistakes > 0 else 0)), "dodgedBad": max(0, tb - mistakes)}, mistakes
    if q_type == "runner":
        ch = [int(w["correct"]) for w in q_meta["waves"]]
        if mistakes > 0 and ch:
            ch[0] = (ch[0] + 1) % 3
        return {"choices": ch}, mistakes
    if q_type == "whack":
        tt = sum(1 for it in q_meta["items"] if it["target"] == "THREAT")
        return {"blocked": max(1, tt - (1 if mistakes > 1 else 0))}, mistakes
    return {}, 0


async def schedule_bots_for_question(code: str, q_idx: int, q_duration: float) -> None:
    bots = rows("SELECT id, team FROM players WHERE room=? AND is_bot=1", code)
    if not bots:
        return
    cfg_now = load_room(code)
    qs = room_questions(cfg_now)
    q_meta = qs[min(q_idx, len(qs) - 1)]

    async def bot_play(bot_id: str, mid_delay: float, fin_delay: float) -> None:
        await asyncio.sleep(mid_delay)
        try:
            cfg = load_room(code)
            if cfg["round"] == 1 and cfg["phase"] == "question" and cfg["q_idx"] == q_idx and not cfg["paused"]:
                LIVE_PROGRESS[code][q_idx][bot_id] = (3, 6)
                await broadcast_room(code, {"kind": "progress"})
        except Exception:
            return

        await asyncio.sleep(max(0.4, fin_delay - mid_delay))
        try:
            cfg = load_room(code)
            if cfg["round"] != 1 or cfg["phase"] != "question" or cfg["q_idx"] != q_idx or cfg["paused"]:
                return
            now = time.time()
            if now > cfg["phase_end"]:
                return
            if rows("SELECT 1 FROM answers WHERE room=? AND player_id=? AND q_idx=?", code, bot_id, q_idx):
                return
            payload, mistakes = build_bot_payload(code, q_meta)
            record_answer(code, cfg, bot_id, q_idx, payload, mistakes, now)
            await broadcast_room(code, {"kind": "answer"})
        except Exception:
            pass

    tasks = []
    for i, b in enumerate(bots):
        fin = min(max(1.8, q_duration * 0.55), 1.6 + i * 0.32 + random.uniform(0.1, 0.7))
        mid = fin * 0.45
        tasks.append(asyncio.create_task(bot_play(b["id"], mid, fin)))
    BOT_TASKS[code].extend(tasks)


def record_answer(
    code: str,
    cfg: dict[str, Any],
    player_id: str,
    q_idx: int,
    payload: Any,
    mistakes: int,
    now: float,
) -> bool:
    if rows("SELECT 1 FROM answers WHERE room=? AND player_id=? AND q_idx=?", code, player_id, q_idx):
        return False

    qs = room_questions(cfg)
    q_meta = qs[q_idx]
    grade = evaluate_submission(code, q_meta, payload, mistakes)
    accuracy_pts = max(120, round(1000 * grade["ratio"] - grade["mistakes"] * 60))

    elapsed_ms = max(250, int((now - cfg.get("started_at", now)) * 1000))
    total_dur = max(1.0, float(cfg.get("q_duration", 35)))
    remaining_ratio = max(0.0, min(1.0, (cfg["phase_end"] - now) / total_dur))
    speed_pts = round(300 * remaining_ratio * grade["ratio"])
    streak_pts = 150 if grade["clean"] else 0
    total_pts = accuracy_pts + speed_pts + streak_pts

    DB.execute("BEGIN IMMEDIATE")
    try:
        DB.execute(
            "INSERT OR IGNORE INTO answers VALUES(?,?,?,?,?,?,?,?,?,?)",
            (code, player_id, q_idx, json.dumps(grade), elapsed_ms, accuracy_pts, speed_pts, streak_pts, total_pts, now),
        )
        LIVE_PROGRESS[code][q_idx][player_id] = (grade["total"], grade["total"])
        p = rows("SELECT name, state, team FROM players WHERE room=? AND id=?", code, player_id)
        if p:
            log_event(
                code,
                "answer",
                {"name": p[0]["name"], "state": p[0]["state"], "team": p[0]["team"], "q_idx": q_idx, "clean": grade["clean"]},
            )
        DB.execute("COMMIT")
    except Exception:
        DB.execute("ROLLBACK")
        raise
    return True


async def tick_loop() -> None:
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
            elif (rnd == 1 and phase == "question") or (rnd == 2 and phase == "investigate"):
                slot = active_q_slot(cfg)
                players = rows("SELECT id, is_bot, last_seen FROM players WHERE room=?", code)
                active_ids = {p["id"] for p in players if p["is_bot"] or (now - p["last_seen"]) < 60}
                if not active_ids:
                    active_ids = {p["id"] for p in players}
                ans_ids = {a["player_id"] for a in rows("SELECT player_id FROM answers WHERE room=? AND q_idx=?", code, slot)}
                thresh = int(cfg.get("reveal_threshold", 100))
                elapsed = now - cfg.get("started_at", now)
                all_done = False
                if thresh == 100:
                    all_done = bool(active_ids) and active_ids.issubset(ans_ids) and elapsed >= 1.4
                elif thresh > 0 and players:
                    pct_done = (len(ans_ids) / len(players)) * 100.0
                    min_wait = min(10.0, cfg.get("q_duration", 35) * 0.4)
                    all_done = pct_done >= thresh and elapsed >= min_wait
                if (end and now >= end) or all_done:
                    cfg = transition_to_reveal(code, cfg, now)
                    changed = True
            elif rnd == 1 and phase == "reveal" and cfg.get("auto_advance") and end and now >= end:
                cfg = advance_step(code, cfg, now)
                changed = True
                if cfg["phase"] == "question":
                    asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], cfg["q_duration"]))
            elif rnd == 2 and phase == "r2_reveal" and cfg.get("auto_advance") and end and now >= end:
                cfg = advance_step(code, cfg, now)
                changed = True
                if cfg["phase"] == "investigate":
                    asyncio.create_task(schedule_bots_for_r2_case(code, cfg.get("r2_idx", 0), cfg["q_duration"]))

            if changed:
                await broadcast_room(code, {"kind": "transition", "phase": cfg["phase"], "round": cfg["round"]})


@web.middleware
async def guard(req: web.Request, handler):
    if req.path.startswith("/ws/"):
        return await handler(req)
    if req.method in ("POST", "DELETE"):
        origin = req.headers.get("Origin")
        if origin:
            origin_host = origin.split("://")[-1].split("/")[0].lower()
            allowed_hosts = {
                h.lower()
                for h in (req.host, req.headers.get("X-Forwarded-Host", "").split(",")[0].strip())
                if h
            }
            if origin_host not in allowed_hosts:
                raise web.HTTPForbidden(text="Cross-origin POST rejected.")
        ident = (req.remote, req.path, req.headers.get("X-Player", "")[:64])
        q = RATE_LIMIT[ident]
        now = time.monotonic()
        while q and q[0] < now - 60:
            q.popleft()
        ceiling = 1200 if req.path.endswith("/join") else 600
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
        "publicOrigin": public_origin(req),
        "teams": CONTENT["teams"],
        "rounds": CONTENT["rounds"],
        "mechanics": CONTENT.get("mechanics", []),
    })


async def api_host_library(req: web.Request) -> web.Response:
    require_host(req)
    if req.method == "GET":
        lib_rows = rows("SELECT * FROM game_library ORDER BY is_builtin DESC, title ASC")
        games = []
        for r in lib_rows:
            g = json.loads(r["config"])
            g["id"] = r["id"]
            g["isBuiltin"] = bool(r["is_builtin"])
            g["updatedAt"] = r["updated_at"]
            games.append(g)
        plan_rows = rows("SELECT * FROM session_plans ORDER BY is_builtin DESC, updated_at DESC")
        plans = [
            {
                "id": p["id"],
                "name": p["name"],
                "description": p["description"],
                "items": json.loads(p["items"]),
                "isBuiltin": bool(p["is_builtin"]),
            }
            for p in plan_rows
        ]
        return web.json_response({
            "games": games,
            "plans": plans,
            "mechanics": CONTENT.get("mechanics", []),
        })

    body = await req.json()
    norm = validate_and_normalize_game(body)
    now = time.time()
    existing = rows("SELECT is_builtin FROM game_library WHERE id=?", norm["id"])
    is_builtin = existing[0]["is_builtin"] if existing else 0
    DB.execute(
        "INSERT OR REPLACE INTO game_library VALUES(?,?,?,?,?,?,?,?)",
        (norm["id"], norm["title"], norm["type"], norm["category"], norm["duration"], json.dumps(norm), is_builtin, now),
    )
    return web.json_response({"ok": True, "game": norm})


async def api_host_library_delete(req: web.Request) -> web.Response:
    require_host(req)
    gid = req.match_info["gid"]
    cnt = DB.execute("SELECT COUNT(*) FROM game_library").fetchone()[0]
    require(cnt > 1, "At least one game must remain in the Game Library.")
    DB.execute("DELETE FROM game_library WHERE id=?", (gid,))
    return web.json_response({"ok": True})


async def api_host_library_reset(req: web.Request) -> web.Response:
    require_host(req)
    now = time.time()
    for g in CONTENT.get("games", []):
        norm = validate_and_normalize_game(g)
        DB.execute(
            "INSERT OR REPLACE INTO game_library VALUES(?,?,?,?,?,?,1,?)",
            (norm["id"], norm["title"], norm["type"], norm["category"], norm["duration"], json.dumps(norm), now),
        )
    for p in CONTENT.get("plans", []):
        DB.execute(
            "INSERT OR REPLACE INTO session_plans VALUES(?,?,?,?,1,?)",
            (p["id"], p["name"], p.get("description", ""), json.dumps(p["items"]), now),
        )
    return web.json_response({"ok": True})


async def api_host_plans(req: web.Request) -> web.Response:
    require_host(req)
    body = await req.json()
    require(isinstance(body, dict), "JSON object expected.")
    name = str(body.get("name", "")).strip()[:70]
    require(len(name) >= 2, "Plan name must be at least 2 characters.")
    desc = str(body.get("description", "")).strip()[:200]
    pid = _slugify(str(body.get("id") or name), "plan")
    raw_items = body.get("items") or []
    require(isinstance(raw_items, list) and len(raw_items) >= 1, "A plan needs at least 1 game.")
    lib = load_library_map()
    clean_items = []
    for it in raw_items[:15]:
        gid = it.get("gameId") if isinstance(it, dict) else it
        if gid in lib:
            dur = max(15, min(180, int(it.get("duration") if isinstance(it, dict) and it.get("duration") else lib[gid].get("duration", 35))))
            clean_items.append({"gameId": gid, "duration": dur})
    require(len(clean_items) >= 1, "Select at least 1 valid game from the library.")
    now = time.time()
    existing = rows("SELECT is_builtin FROM session_plans WHERE id=?", pid)
    is_builtin = existing[0]["is_builtin"] if existing else 0
    DB.execute(
        "INSERT OR REPLACE INTO session_plans VALUES(?,?,?,?,?,?)",
        (pid, name, desc, json.dumps(clean_items), is_builtin, now),
    )
    return web.json_response({"ok": True, "plan": {"id": pid, "name": name, "description": desc, "items": clean_items}})


async def api_host_plans_delete(req: web.Request) -> web.Response:
    require_host(req)
    pid = req.match_info["pid"]
    cnt = DB.execute("SELECT COUNT(*) FROM session_plans").fetchone()[0]
    require(cnt > 1, "Keep at least one Session Plan.")
    DB.execute("DELETE FROM session_plans WHERE id=?", (pid,))
    return web.json_response({"ok": True})


async def api_host_rooms(req: web.Request) -> web.Response:
    require_host(req)
    room_rows = rows("SELECT code, config, created_at, touched FROM rooms ORDER BY touched DESC LIMIT 20")
    out = []
    for r in room_rows:
        code = r["code"]
        cfg = json.loads(r["config"])
        p_rows = rows("SELECT DISTINCT state FROM players WHERE room=?", code)
        p_cnt = DB.execute("SELECT COUNT(*) FROM players WHERE room=?", (code,)).fetchone()[0]
        top = rows(
            "SELECT team, SUM(total_pts) AS pts FROM team_round_scores WHERE room=? GROUP BY team ORDER BY pts DESC LIMIT 1",
            code,
        )
        top_team = CONTENT["teams"][top[0]["team"]]["name"] if top and top[0]["pts"] > 0 else None
        out.append({
            "code": code,
            "round": cfg.get("round", 0),
            "phase": cfg.get("phase", "lobby"),
            "planId": cfg.get("plan_id", ""),
            "gamesCount": len(room_questions(cfg)),
            "r2Count": len(round2_cases_list(cfg)),
            "playersCount": p_cnt,
            "uniqueStates": len(p_rows),
            "topTeam": top_team,
            "createdAt": r["created_at"],
            "touchedAt": r["touched"],
        })
    return web.json_response({"rooms": out})


async def api_host_rooms_delete(req: web.Request) -> web.Response:
    require_host(req)
    code = req.match_info["code"].upper()
    with DB:
        for tbl in ("answers", "reactions", "events", "team_round_scores", "players"):
            try:
                DB.execute(f"DELETE FROM {tbl} WHERE room=?", (code,))
            except Exception:
                pass
        DB.execute("DELETE FROM rooms WHERE code=?", (code,))
    return web.json_response({"ok": True, "deleted": code})


async def api_create(req: web.Request) -> web.Response:
    require_host(req)
    body = await req.json()
    raw_dur = int(body.get("qDuration", 0))
    if raw_dur == 0:
        timing_mode = "per_game"
        uniform_dur = 0
    else:
        require(15 <= raw_dur <= 180, "Duration must be 0 (per-game) or 15-180 seconds.")
        timing_mode = "uniform"
        uniform_dur = raw_dur
    auto_adv = bool(body.get("autoAdvance", True))
    team_mode = body.get("teamMode", "mixed")
    require(team_mode in ("mixed", "state_cluster"), "Team mode must be mixed or state_cluster.")
    reveal_thresh = int(body.get("revealThreshold", 100))
    require(reveal_thresh in (0, 85, 100), "Threshold must be 0, 85, or 100.")
    start_round = int(body.get("startRound", 1))
    require(start_round in (1, 2), "Start round must be 1 or 2.")
    r2_cases_in = body.get("r2Cases") or [0, 6, 7]
    max_c = max(0, len(CONTENT.get("cases", [])) - 1)
    r2_cases = [max(0, min(max_c, int(c))) for c in (r2_cases_in if isinstance(r2_cases_in, list) else [0])][:6] or [0]

    playlist, plan_id = resolve_playlist(body.get("planId"), body.get("questions"))
    first_dur = uniform_dur if timing_mode == "uniform" else int(playlist[0].get("duration", 35))
    code = secrets.token_hex(3).upper()
    now = time.time()
    cfg = {
        "round": 0,
        "phase": "lobby",
        "start_round": start_round,
        "q_idx": 0,
        "r2_idx": 0,
        "r2_cases": r2_cases,
        "plan_id": plan_id,
        "timing_mode": timing_mode,
        "uniform_duration": uniform_dur,
        "q_duration": first_dur,
        "questions": playlist,
        "reveal_duration": 7,
        "podium_duration": 9,
        "auto_advance": auto_adv,
        "auto_reveal_all": True,
        "team_mode": team_mode,
        "reveal_threshold": reveal_thresh,
        "paused": False,
        "started_at": now,
        "phase_end": 0,
        "paused_left": 0,
        "prev_team_ranks": {},
        "last_burst_id": 0,
    }
    DB.execute("INSERT INTO rooms VALUES(?,?,?,?)", (code, json.dumps(cfg), now, now))
    log_event(code, "room_created", {"code": code, "plan_id": plan_id, "games": len(playlist), "timing_mode": timing_mode, "start_round": start_round})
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
        ref = req.headers.get("Referer", "")
        prefix = "/arcade" if "/arcade" in ref else ""
        join_url = f"{public_origin(req)}{prefix}/?room={code}" if prefix else f"{public_origin(req)}/?room={code}"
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
        assigned_team = assign_team(roster, state, role, cfg.get("team_mode", "mixed"))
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

    if op == "progress":
        player = get_player(req, code)
        if not player:
            raise web.HTTPUnauthorized(text="Join the room first.")
        q_idx = int(body.get("qIdx", -1))
        done = max(0, int(body.get("done", 0)))
        total = max(1, int(body.get("total", 1)))
        if cfg["round"] == 1 and cfg["phase"] == "question" and q_idx == cfg["q_idx"]:
            LIVE_PROGRESS[code][q_idx][player["id"]] = (done, total)
            await broadcast_room(code, {"kind": "progress"})
        return web.json_response({"ok": True})

    if op == "answer":
        player = get_player(req, code)
        if not player:
            raise web.HTTPUnauthorized(text="Join the room first.")
        require(cfg["round"] == 1 and cfg["phase"] == "question", "Submissions are closed for this phase.")
        require(not cfg["paused"], "Session is currently paused by the Moderator.")
        require(now <= cfg["phase_end"] + 0.8, "Time expired for this mission.")

        q_idx = int(body.get("qIdx", -1))
        require(q_idx == cfg["q_idx"], "Mission already advanced; refreshing state.")
        payload = body.get("payload")
        mistakes = int(body.get("mistakes", 0))

        accepted = record_answer(code, cfg, player["id"], q_idx, payload, mistakes, now)
        require(accepted, "Mission already completed.")
        await broadcast_room(code, {"kind": "answer", "qIdx": q_idx, "team": player["team"]})
        return web.json_response({"ok": True})

    if op == "r2_clue":
        player = get_player(req, code)
        if not player:
            raise web.HTTPUnauthorized(text="Join the room first.")
        require(cfg["round"] == 2 and cfg["phase"] == "investigate", "Case investigation is not active.")
        r2_idx = int(cfg.get("r2_idx", 0))
        r2_cases = round2_cases_list(cfg)
        case_obj = r2_cases[min(r2_idx, len(r2_cases) - 1)]
        clues = case_obj["clues"]
        clue_idx = int(body.get("clueIdx", int(player["id"][:6], 16) % len(clues)))
        clue_idx = max(0, min(len(clues) - 1, clue_idx))
        slot = 100 + r2_idx
        existing_shared = [
            json.loads(ev["payload"])
            for ev in rows("SELECT payload FROM events WHERE room=? AND kind='r2_clue'", code)
        ]
        already = any(
            s.get("r2_idx") == r2_idx and s.get("team") == player["team"] and s.get("clue_idx") == clue_idx
            for s in existing_shared
        )
        if not already:
            log_event(code, "r2_clue", {
                "r2_idx": r2_idx,
                "clue_idx": clue_idx,
                "text": clues[clue_idx],
                "team": player["team"],
                "name": player["name"],
                "state": player["state"],
                "player_id": player["id"],
            })
        cur_p = LIVE_PROGRESS[code][slot].get(player["id"], (0, 2))
        if cur_p[0] < 1:
            LIVE_PROGRESS[code][slot][player["id"]] = (1, 2)
        await broadcast_room(code, {"kind": "r2_clue", "r2Idx": r2_idx, "team": player["team"]})
        return web.json_response({"ok": True, "clueIdx": clue_idx, "text": clues[clue_idx]})

    if op == "r2_answer":
        player = get_player(req, code)
        if not player:
            raise web.HTTPUnauthorized(text="Join the room first.")
        require(cfg["round"] == 2 and cfg["phase"] == "investigate", "Submissions are closed for this case.")
        require(not cfg["paused"], "Session is currently paused by the Moderator.")
        require(now <= cfg["phase_end"] + 0.8, "Time expired for this case.")
        r2_idx = int(cfg.get("r2_idx", 0))
        slot = 100 + r2_idx
        require(not rows("SELECT 1 FROM answers WHERE room=? AND player_id=? AND q_idx=?", code, player["id"], slot), "Already submitted for this case.")
        r2_cases = round2_cases_list(cfg)
        case_obj = r2_cases[min(r2_idx, len(r2_cases) - 1)]
        choice = int(body.get("choice", -1))
        require(0 <= choice < len(case_obj["options"]), "Select a valid case option.")
        clues_viewed = max(0, int(body.get("cluesViewed", 0)))
        is_ok = (choice == int(case_obj["correct"]))
        acc_pts = 1000 if is_ok else 250
        elapsed_ms = max(250, int((now - cfg.get("started_at", now)) * 1000))
        total_dur = max(1.0, float(cfg.get("q_duration", 45)))
        rem = max(0.0, min(1.0, (cfg["phase_end"] - now) / total_dur))
        speed_pts = round(300 * rem) if is_ok else 0
        streak_pts = 150 if (is_ok and clues_viewed > 0) else 0
        total_pts = acc_pts + speed_pts + streak_pts
        meta = {
            "choice": choice,
            "correct": 1 if is_ok else 0,
            "total": 1,
            "mistakes": 0 if is_ok else 1,
            "ratio": 1.0 if is_ok else 0.25,
            "clean": is_ok,
        }
        DB.execute(
            "INSERT OR IGNORE INTO answers VALUES(?,?,?,?,?,?,?,?,?,?)",
            (code, player["id"], slot, json.dumps(meta), elapsed_ms, acc_pts, speed_pts, streak_pts, total_pts, now),
        )
        LIVE_PROGRESS[code][slot][player["id"]] = (2, 2)
        log_event(code, "r2_answer", {"name": player["name"], "state": player["state"], "team": player["team"], "r2_idx": r2_idx, "clean": is_ok})
        await broadcast_room(code, {"kind": "r2_answer", "r2Idx": r2_idx, "team": player["team"]})
        return web.json_response({"ok": True})

    if op == "host":
        require_host(req)
        act = body.get("act")
        if act == "start":
            require(cfg["round"] == 0 or cfg["phase"] == "lobby", "Already started.")
            cfg = advance_step(code, cfg, now)
        elif act == "start_round2":
            if isinstance(body.get("r2Cases"), list) and body["r2Cases"]:
                max_c = max(0, len(CONTENT.get("cases", [])) - 1)
                cfg["r2_cases"] = [max(0, min(max_c, int(c))) for c in body["r2Cases"]][:6]
            cfg.update(round=2, r2_idx=0, paused=False, started_at=now, paused_left=0)
            if body.get("immediate"):
                case_obj = round2_cases_list(cfg)[0]
                dur = int(case_obj.get("duration", 45))
                cfg.update(phase="investigate", q_duration=dur, phase_end=now + dur)
                log_event(code, "r2_case", {"r2_idx": 0, "title": case_obj["title"]})
                save_room(code, cfg)
                asyncio.create_task(schedule_bots_for_r2_case(code, 0, dur))
            else:
                cfg.update(phase="briefing", phase_end=0)
                log_event(code, "round_transition", {"round": 2, "title": "The Suryapur Mystery"})
                save_room(code, cfg)
        elif act == "set_r2_cases":
            max_c = max(0, len(CONTENT.get("cases", [])) - 1)
            raw_c = body.get("r2Cases") or [0]
            cfg["r2_cases"] = [max(0, min(max_c, int(c))) for c in raw_c][:6] or [0]
            save_room(code, cfg)
        elif act == "next":
            cfg = advance_step(code, cfg, now)
            if cfg["round"] == 1 and cfg["phase"] == "question":
                asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], cfg["q_duration"]))
            elif cfg["round"] == 2 and cfg["phase"] == "investigate":
                asyncio.create_task(schedule_bots_for_r2_case(code, cfg.get("r2_idx", 0), cfg["q_duration"]))
        elif act == "back":
            if cfg["round"] == 2 and cfg["phase"] == "finale":
                cfg.update(phase="r2_reveal", paused=True, paused_left=cfg["reveal_duration"], phase_end=0)
            elif cfg["round"] == 2 and cfg["phase"] in ("investigate", "r2_reveal") and cfg.get("r2_idx", 0) > 0:
                prev_i = cfg["r2_idx"] - 1
                dur = int(round2_cases_list(cfg)[prev_i].get("duration", 45))
                cfg.update(r2_idx=prev_i, phase="investigate", q_duration=dur, paused=False, started_at=now, phase_end=now + dur)
            elif cfg["round"] == 2:
                cfg.update(round=1, phase="podium", paused=False, phase_end=0)
            elif cfg["round"] == 1 and cfg["q_idx"] > 0:
                cfg.update(q_idx=cfg["q_idx"] - 1, phase="question", paused=False, started_at=now, phase_end=now + cfg["q_duration"])
            else:
                cfg.update(round=0, phase="lobby", q_idx=0, paused=False, phase_end=0)
            save_room(code, cfg)
        elif act == "reveal":
            require(
                (cfg["round"] == 1 and cfg["phase"] == "question") or (cfg["round"] == 2 and cfg["phase"] == "investigate"),
                "Only active missions or cases can be revealed early.",
            )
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
                if cfg["round"] == 1 and cfg["phase"] == "question":
                    asyncio.create_task(schedule_bots_for_question(code, cfg["q_idx"], left))
                elif cfg["round"] == 2 and cfg["phase"] == "investigate":
                    asyncio.create_task(schedule_bots_for_r2_case(code, cfg.get("r2_idx", 0), left))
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
        elif act == "set_config":
            if "teamMode" in body:
                require(body["teamMode"] in ("mixed", "state_cluster"), "Invalid team mode.")
                cfg["team_mode"] = body["teamMode"]
            if "qDuration" in body:
                qd = int(body["qDuration"])
                if qd == 0:
                    cfg["timing_mode"] = "per_game"
                    cfg["uniform_duration"] = 0
                    cfg["q_duration"] = effective_q_duration(cfg, cfg["q_idx"])
                else:
                    require(15 <= qd <= 180, "Invalid duration (15-180s or 0 for per-game).")
                    cfg["timing_mode"] = "uniform"
                    cfg["uniform_duration"] = qd
                    cfg["q_duration"] = qd
            if "revealThreshold" in body:
                rt = int(body["revealThreshold"])
                require(rt in (0, 85, 100), "Invalid reveal threshold.")
                cfg["reveal_threshold"] = rt
            save_room(code, cfg)
        elif act == "set_playlist":
            require(cfg["round"] == 0 or cfg["phase"] == "lobby", "Live playlist edits are only allowed in the Lobby before starting.")
            playlist, plan_id = resolve_playlist(body.get("planId"), body.get("questions"))
            cfg["questions"] = playlist
            if body.get("planId"):
                cfg["plan_id"] = plan_id
            cfg["q_duration"] = effective_q_duration(cfg, 0)
            save_room(code, cfg)
            log_event(code, "playlist_updated", {"count": len(playlist)})
        elif act == "simulate_bots":
            count = min(18, max(6, int(body.get("count", 12))))
            roster = rows("SELECT team, state, role FROM players WHERE room=?", code)
            available_states = [s for s in CONTENT["states"] if s not in {r["state"] for r in roster}] or list(CONTENT["states"])
            random.shuffle(available_states)
            for i in range(count):
                st = available_states[i % len(available_states)]
                rl = CONTENT["roles"][i % len(CONTENT["roles"])]
                t = assign_team(roster, st, rl, cfg.get("team_mode", "mixed"))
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
            elif cfg["round"] == 2 and cfg["phase"] == "investigate":
                asyncio.create_task(schedule_bots_for_r2_case(code, cfg.get("r2_idx", 0), cfg["q_duration"]))
        elif act == "reset":
            require(body.get("confirm", "").upper() == code, "Type the exact room code to confirm reset.")
            for task in BOT_TASKS.pop(code, []):
                task.cancel()
            for tbl in ("answers", "team_round_scores", "events", "players"):
                DB.execute(f"DELETE FROM {tbl} WHERE room=?", (code,))
            LIVE_STICKERS[code].clear()
            LIVE_PROGRESS.pop(code, None)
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
        "TopDelegatesMVP": snap.get("mvpList", []),
        "MissionTelemetry": snap["analytics"]["questions"] if snap["analytics"] else [],
        "Round2Investigations": [
            {
                "case": c["title"],
                "responses": len(rows("SELECT 1 FROM answers WHERE room=? AND q_idx=?", code, 100 + idx)),
            }
            for idx, c in enumerate(round2_cases_list(cfg))
        ],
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
        story = [Paragraph(f"VSK PLAY — Arcade Rush Session Report ({code})", styles["Title"])]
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


async def short_redirect(req: web.Request) -> web.Response:
    parts = [p for p in req.path.strip("/").split("/") if p]
    mode = parts[0].lower() if parts else ""
    code = parts[1].upper() if len(parts) > 1 else ""
    if mode == "host":
        loc = f"/?view=host&room={code}" if code else "/?view=host"
    elif mode == "led":
        loc = f"/?view=led&room={code}" if code else "/?view=led"
    elif mode in ("stats", "analytics"):
        loc = f"/?view=analytics&room={code}" if code else "/?view=analytics"
    elif mode in ("play", "join") and code:
        loc = f"/?room={code}"
    else:
        loc = "/"
    raise web.HTTPFound(loc)


async def healthz(req: web.Request) -> web.Response:
    DB.execute("SELECT 1").fetchone()
    return web.json_response({"status": "ok", "service": "vsk-play"})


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
    app = web.Application(middlewares=[guard], client_max_size=262144)
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)

    app.router.add_get("/", index)
    app.router.add_get("/healthz", healthz)
    app.router.add_get("/host", short_redirect)
    app.router.add_get("/host/{code}", short_redirect)
    app.router.add_get("/led", short_redirect)
    app.router.add_get("/led/{code}", short_redirect)
    app.router.add_get("/play/{code}", short_redirect)
    app.router.add_get("/join/{code}", short_redirect)
    app.router.add_get("/analytics/{code}", short_redirect)
    app.router.add_get("/stats/{code}", short_redirect)
    app.router.add_get("/data/content.json", content_handler)
    app.router.add_get("/api/info", api_info)
    app.router.add_post("/api/create", api_create)
    app.router.add_get("/api/host/library", api_host_library)
    app.router.add_get("/api/host/rooms", api_host_rooms)
    app.router.add_delete("/api/host/rooms/{code}", api_host_rooms_delete)
    app.router.add_post("/api/host/library", api_host_library)
    app.router.add_post("/api/host/library/reset", api_host_library_reset)
    app.router.add_delete("/api/host/library/{gid}", api_host_library_delete)
    app.router.add_post("/api/host/plans", api_host_plans)
    app.router.add_delete("/api/host/plans/{pid}", api_host_plans_delete)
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
