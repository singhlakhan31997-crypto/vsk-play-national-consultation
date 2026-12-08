"""Adapter connecting VSK Roundtable DB (rt_summaries, q_summaries, rt_contributions) to VSK Dynamic PPT Engine."""
from __future__ import annotations

import html
import re
from collections import Counter
from typing import Any

TOOL_PATTERNS: list[tuple[str, tuple[str, ...]]] = [
    ("UDISE+", ("udise+", "udise")),
    ("APAAR", ("apaar",)),
    ("DIKSHA", ("diksha",)),
    ("SQAAF", ("sqaaf",)),
    ("PARAKH / NAS / SEAS", ("parakh", "nas", "seas", "pat")),
    ("PGI / PGI-D", ("pgi",)),
    ("VSK / RVSK", ("vsk", "rvsk", "vidya samiksha")),
    ("NIPUN / FLN", ("nipun", "fln")),
    ("PM POSHAN", ("pm poshan", "mid-day meal", "mid day meal")),
    ("SWAYAM / NISHTHA", ("swayam", "nishtha")),
    ("SMS / WhatsApp Alerts", ("sms", "whatsapp")),
    ("Biometric / App Capture", ("biometric", "offline-first", "offline capture", "mobile app")),
    ("AI / Predictive Analytics", ("predictive", "risk index", "ai/ml", "machine learning", "nlp", "early warning")),
    ("APIs / Single Sign-On", ("api", "sso", "connector", "integration", "portal")),
]

KPI_KEYWORDS = ("%", "kpi", "index", "rate", "ratio", "score", "days", "weekly", "monthly", "threshold", "benchmark", "metric", "consecutive")

WORKFLOW_STAGES: list[tuple[str, tuple[str, ...]]] = [
    ("Capture & Sync", ("capture", "offline", "biometric", "entry", "collect", "report")),
    ("Validate & Integrate", ("validate", "udise", "apaar", "integrate", "dedup", "standardis", "api")),
    ("Flag & Analyse", ("flag", "alert", "risk", "index", "detect", "consecutive", "ai", "threshold")),
    ("Intervene & Follow Up", ("follow up", "follow-up", "mentor", "diet", "block", "counsel", "remediat", "deploy", "review")),
]

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[-\s]?)?[6-9]\d{9}(?!\d)")


def _sanitize_text(text: Any) -> str:
    s = html.unescape(str(text or "")).strip()
    s = _EMAIL_RE.sub("[redacted-email]", s)
    s = _PHONE_RE.sub("[redacted-phone]", s)
    return re.sub(r"\s+", " ", s)


def _words(text: str) -> set[str]:
    return {w.strip(".,:;!?()[]{}\"'/-").lower() for w in text.split() if len(w.strip(".,:;!?()[]{}\"'/-")) > 3}


def _dedupe_strs(items: list[str], limit: int = 8) -> list[str]:
    seen: list[set[str]] = []
    out: list[str] = []
    for raw in items:
        t = _sanitize_text(raw)
        if not t:
            continue
        w = _words(t)
        if any((len(w & prev) / max(1, min(len(w), len(prev)))) >= 0.72 for prev in seen if w and prev):
            continue
        seen.append(w)
        out.append(t)
        if len(out) >= limit:
            break
    return out


def _match_sources(text: str, pool: list[dict[str, Any]], limit: int = 3) -> list[str]:
    if not pool:
        return []
    tw = _words(text)
    scored: list[tuple[int, int, str]] = []
    for idx, c in enumerate(pool):
        cw = _words(c["text"])
        overlap = len(tw & cw) if tw and cw else 0
        if overlap > 0:
            scored.append((overlap, -idx, c["id"]))
    scored.sort(reverse=True)
    picked = [cid for _, _, cid in scored[:limit]]
    if picked:
        return picked
    return [pool[0]["id"]]


def _extract_tools(q_contribs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not q_contribs:
        return []
    out: list[dict[str, Any]] = []
    for label, kws in TOOL_PATTERNS:
        matched = [c for c in q_contribs if any(k in c["text"].lower() for k in kws)]
        if not matched:
            continue
        sample = matched[0]["text"][:115].rstrip(".")
        out.append({
            "text": f"{label} ({len(matched)} mention{'s' if len(matched) != 1 else ''}) — {sample}.",
            "source_ids": [c["id"] for c in matched[:4]],
        })
        if len(out) >= 4:
            break
    return out


def _extract_kpis(q_contribs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not q_contribs:
        return []
    out: list[dict[str, Any]] = []
    seen_txt: set[str] = set()
    for c in q_contribs:
        low = c["text"].lower()
        if any(k in low for k in KPI_KEYWORDS):
            short = c["text"][:130]
            if short in seen_txt:
                continue
            seen_txt.add(short)
            metric_lbl = "Indicator"
            for k in ("Attendance", "Absence", "Transition", "Learning", "Accreditation", "SQAAF", "Latency", "Sync", "Compliance", "Biometric"):
                if k.lower() in low:
                    metric_lbl = k
                    break
            out.append({
                "metric": metric_lbl,
                "text": short,
                "source_ids": [c["id"]],
            })
        if len(out) >= 4:
            break
    return out


def _trim_words(text: str, max_len: int = 95) -> str:
    s = _sanitize_text(text)
    if len(s) <= max_len:
        return s
    cut = s[:max_len].rsplit(" ", 1)[0].rstrip(".,;:-(")
    return (cut or s[:max_len]) + "…"


def _extract_workflow(q_contribs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if len(q_contribs) < 2:
        return []
    steps: list[dict[str, Any]] = []
    for stage_name, kws in WORKFLOW_STAGES:
        matched = [c for c in q_contribs if any(k in c["text"].lower() for k in kws)]
        if matched:
            steps.append({
                "text": f"{stage_name}: {_trim_words(matched[0]['text'], 92)}",
                "source_ids": [c["id"] for c in matched[:3]],
            })
    return steps if len(steps) >= 3 else []


def _extract_comparisons(q_rep: dict[str, Any], q_contribs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not q_contribs:
        return []
    challenge_kws = ("challenge", "gap", "lack", "manual", "issue", "delay", "problem", "barrier", "duplicate", "drop", "absence", "low-network", "low-connectivity")
    raw_ch = [c["text"] for c in q_contribs if any(k in c["text"].lower() for k in challenge_kws)]
    if not raw_ch:
        return []
    challenges = _dedupe_strs(raw_ch, 3)
    solutions = _dedupe_strs(q_rep.get("proposedSolutions") or q_rep.get("actionableRecommendations") or [], 3)
    if not challenges or not solutions:
        return []
    out: list[dict[str, Any]] = []
    for idx in range(min(len(challenges), len(solutions), 3)):
        ch = _trim_words(challenges[idx], 115)
        sol = _trim_words(solutions[idx], 125)
        if _words(ch) == _words(sol) or ch.lower() == sol.lower():
            continue
        sids = _match_sources(ch + " " + sol, q_contribs, limit=3)
        out.append({"challenge": ch, "solution": sol, "source_ids": sids})
    return out


def build_rt_engine_payload(
    session: dict[str, Any],
    group: dict[str, Any],
    questions: list[dict[str, Any]],
    q_summaries: dict[str, dict[str, Any]],
    group_summary: dict[str, Any],
    contributions: list[dict[str, Any]],
    official_count: int | None = None,
    approved: bool = False,
) -> dict[str, Any]:
    """Convert live Roundtable DB + AI summaries into validated VSK Dynamic PPT Engine JSON."""
    accepted_raw = [
        c for c in contributions
        if c.get("status", "accepted") == "accepted" and _sanitize_text(c.get("text"))
    ]
    clean_contribs = [
        {
            "id": str(c["id"]),
            "question_id": str(c["question_id"]),
            "state": _sanitize_text(c.get("entity_name") or "State/UT"),
            "text": _sanitize_text(c["text"]),
            "pinned": bool(c.get("is_pinned")),
        }
        for c in accepted_raw
    ]
    entity_counts = Counter(c["state"] for c in clean_contribs)
    unique_contributors = len({str(c.get("participant_id") or "") for c in accepted_raw if c.get("participant_id")})
    officials = official_count if official_count is not None and official_count > 0 else unique_contributors

    members = [group["leadEntity"]]
    for s in group.get("statesUts") or []:
        if s not in members:
            members.append(s)
    if group.get("autonomousBody") and group["autonomousBody"] not in members:
        members.append(group["autonomousBody"])

    q_payloads: list[dict[str, Any]] = []
    enabled_qs = [q for q in questions if q.get("enabled", True)]
    for idx, q in enumerate(enabled_qs, start=1):
        qid = str(q["id"])
        q_rep = q_summaries.get(qid) or {}
        q_contribs = [c for c in clean_contribs if c["question_id"] == qid]

        # Only build rich findings if this question actually received contributions (or keep concise placeholder)
        raw_findings = _dedupe_strs([
            *(q_rep.get("commonSuggestions") or []),
            *(q_rep.get("uniqueRecommendations") or []),
            *(q_rep.get("actionableRecommendations") or []),
        ], limit=6)
        if not raw_findings and q_contribs:
            raw_findings = _dedupe_strs([c["text"] for c in q_contribs], limit=4)

        findings = [
            {"text": f, "source_ids": _match_sources(f, q_contribs, limit=3)}
            for f in raw_findings
            if q_contribs
        ]

        outcomes: list[dict[str, Any]] = []
        if q_contribs and q_rep.get("conclusion"):
            outcomes.append({
                "text": _sanitize_text(q_rep["conclusion"]),
                "source_ids": _match_sources(q_rep["conclusion"], q_contribs, limit=3),
            })

        practices: list[dict[str, Any]] = []
        if q_contribs:
            seen_states: set[str] = set()
            for c in sorted(q_contribs, key=lambda x: (not x["pinned"], x["id"])):
                if c["state"] not in seen_states:
                    seen_states.add(c["state"])
                    practices.append({"text": c["text"][:145], "source_ids": [c["id"]]})
                if len(practices) >= 4:
                    break

        q_payloads.append({
            "id": qid,
            "number": idx,
            "question": _sanitize_text(q.get("prompt") or f"Question {idx}"),
            "findings": findings,
            "tools": _extract_tools(q_contribs),
            "challenges_solutions": _extract_comparisons(q_rep, q_contribs),
            "kpis": _extract_kpis(q_contribs),
            "workflow": _extract_workflow(q_contribs),
            "outcomes": outcomes,
            "practices": practices,
            "presenter_notes": _sanitize_text(q_rep.get("traceabilityNote") or f"Question {idx}: {len(q_contribs)} accepted contributions."),
        })

    # Top-level Expected Outputs & Roadmap & Recommendations (must reference valid clean_contribs if any exist)
    expected_outputs: list[dict[str, Any]] = []
    recommendations: list[dict[str, Any]] = []
    roadmap: list[dict[str, Any]] = []
    if clean_contribs:
        for eo in group_summary.get("expectedOutputCoverage") or []:
            eo_name = _sanitize_text(eo.get("output") or "")
            eo_sum = _sanitize_text(eo.get("summary") or "")
            if not eo_name:
                continue
            expected_outputs.append({
                "output": eo_name,
                "status": str(eo.get("status") or "addressed"),
                "text": eo_sum or "Discussed by working group.",
                "source_ids": _match_sources(eo_name + " " + eo_sum, clean_contribs, limit=3),
            })

        for r_txt in _dedupe_strs(group_summary.get("priorityRecommendations") or [], limit=4):
            recommendations.append({
                "text": r_txt,
                "source_ids": _match_sources(r_txt, clean_contribs, limit=3),
            })

        for idx, ph_txt in enumerate(_dedupe_strs(group_summary.get("implementationFramework") or [], limit=3), start=1):
            phase_label = f"Phase {idx}"
            if ":" in ph_txt[:28]:
                left, right = ph_txt.split(":", 1)
                phase_label = left.strip()
                ph_txt = right.strip()
            roadmap.append({
                "phase": phase_label,
                "text": ph_txt,
                "source_ids": _match_sources(ph_txt, clean_contribs, limit=3),
            })

    return {
        "demo": False,
        "approved": approved,
        "event_date": _sanitize_text(session.get("event_name") or "National Consultation 3.0"),
        "group": {
            "number": int(group["groupNumber"]),
            "theme": _sanitize_text(group.get("name") or group.get("theme") or f"Group {group['groupNumber']}"),
            "lead": _sanitize_text(group["leadEntity"]),
            "partner": _sanitize_text(group.get("autonomousBody") or "—"),
            "members": members,
            "challenge_statement": _sanitize_text(group.get("challengeStatement") or ""),
            "expected_outputs": [_sanitize_text(e) for e in (group.get("expectedOutputs") or [])],
        },
        "official_count": officials,
        "entity_breakdown": dict(entity_counts),
        "contributions": [
            {"id": c["id"], "question_id": c["question_id"], "state": c["state"], "text": c["text"]}
            for c in clean_contribs
        ],
        "questions": q_payloads,
        "expected_outputs": expected_outputs,
        "roadmap": roadmap,
        "recommendations": recommendations,
    }


def build_screen_slides_from_payload(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Mirror the exact 10-min stage PPTX slides into structured JSON for Auditorium Screen & Lead preview."""
    grp = payload["group"]
    records = {str(r["id"]): r for r in (payload.get("contributions") or [])}

    def attr(it: dict[str, Any]) -> str:
        states = sorted({_sanitize_text(records[str(k)]["state"]) for k in (it.get("source_ids") or []) if str(k) in records})
        if len(states) > 4:
            return " · ".join(states[:4]) + f" (+{len(states) - 4})"
        return " · ".join(states)

    slides: list[dict[str, Any]] = [
        {
            "id": "s_cover",
            "kind": "cover",
            "section": "6A Working Group Roundtable",
            "title": grp["theme"],
            "subtitle": f"Group {grp['number']:02d} | {grp['theme']}",
            "groupNumber": grp["number"],
            "theme": grp["theme"],
            "lead": grp["lead"],
            "partner": grp.get("partner", "—"),
            "eventDate": payload.get("event_date", "National Consultation 3.0"),
            "bullets": [
                f"Presented by: {grp['lead']}",
                f"Autonomous Body Partner: {grp.get('partner', '—')}",
                f"Participating States/UTs: {', '.join(grp.get('members', []))}",
            ],
        },
        {
            "id": "s_participation",
            "kind": "participation",
            "section": "01 · Working Group",
            "title": "Participation overview",
            "subtitle": "Group composition and submitted discussion inputs",
            "lead": grp["lead"],
            "partner": grp.get("partner", "—"),
            "stats": [
                {"value": payload.get("official_count", 0), "label": "Officials joined"},
                {"value": len(records), "label": "Contributions"},
                {"value": len(payload.get("questions") or []), "label": "Discussion questions"},
            ],
            "chart": sorted(
                [{"entity": k.replace("Andaman & Nicobar Islands", "A&N Islands"), "count": int(v)} for k, v in (payload.get("entity_breakdown") or {}).items()],
                key=lambda x: (-x["count"], x["entity"]),
            )[:8],
            "bullets": [f"{k}: {v} contributions" for k, v in (payload.get("entity_breakdown") or {}).items()][:8] or ["Awaiting live participation counts."],
        },
    ]

    if grp.get("challenge_statement"):
        eos = grp.get("expected_outputs") or []
        slides.append({
            "id": "s_challenge",
            "kind": "challenge",
            "section": "02 · Challenge Framing",
            "title": grp["challenge_statement"],
            "subtitle": f"Group {grp['number']:02d} ({grp['theme']}) · Official Consultation Mandate",
            "expectedOutputs": eos[:4],
            "bullets": [f"Expected Output: {eo}" for eo in eos[:4]],
        })

    stage_wf_done = False
    stage_comp_done = False
    stage_kpi_done = False

    for q in payload.get("questions") or []:
        qid = str(q["id"])
        q_count = sum(str(r["question_id"]) == qid for r in records.values())
        findings = q.get("findings") or []
        if q_count == 0 and not findings:
            continue

        sec = f"Question {q['number']}"
        tools = q.get("tools") or []
        cards_list = [{"text": it["text"], "attribution": attr(it)} for it in findings[:4]]
        tools_bar = [t["text"].split(" — ")[0] for t in tools[:4]] if tools else []
        slides.append({
            "id": f"s_q_{q['number']}",
            "kind": "cards",
            "section": sec,
            "title": q["question"],
            "subtitle": f"{q_count} contributions recorded",
            "cards": cards_list,
            "toolsBar": tools_bar,
            "bullets": [f"{c['text']} ({c['attribution']})" if c["attribution"] else c["text"] for c in cards_list],
        })

        comps = q.get("challenges_solutions") or []
        if comps and not stage_comp_done:
            rows = [[c.get("challenge", ""), c.get("solution", ""), attr(c)] for c in comps[:5]]
            slides.append({
                "id": f"s_comp_{q['number']}",
                "kind": "table",
                "section": f"{sec} · Challenge vs Solution",
                "title": "Challenges & proposed solutions",
                "subtitle": "Field gaps paired with actionable interventions",
                "headers": ["Field Challenge / Gap", "Proposed Solution", "State(s)"],
                "rows": rows,
                "bullets": [f"{r[0]} -> {r[1]}" for r in rows],
            })
            stage_comp_done = True

        kpis = q.get("kpis") or []
        if kpis and not stage_kpi_done:
            if all(isinstance(k, dict) and k.get("metric") for k in kpis):
                rows = [[k.get("metric", ""), k.get("text", ""), attr(k)] for k in kpis[:5]]
                slides.append({
                    "id": f"s_kpi_{q['number']}",
                    "kind": "table",
                    "section": f"{sec} · KPI Framework",
                    "title": "Suggested KPIs & indicators",
                    "subtitle": "Measurable indicators proposed by working group",
                    "headers": ["Indicator", "Measurement / Operational Focus", "State(s)"],
                    "rows": rows,
                    "bullets": [f"{r[0]}: {r[1]}" for r in rows],
                })
            stage_kpi_done = True

        flow = q.get("workflow") or []
        if flow and not stage_wf_done:
            steps = [{"step": f"{i + 1:02d}", "text": it["text"], "attribution": attr(it)} for i, it in enumerate(flow[:4])]
            slides.append({
                "id": f"s_wf_{q['number']}",
                "kind": "workflow",
                "section": f"{sec} · Proposed Process",
                "title": "From data to decisions",
                "subtitle": "Participant-proposed workflow",
                "steps": steps,
                "bullets": [f"{s['step']}. {s['text']}" for s in steps],
            })
            stage_wf_done = True

    eo_items = payload.get("expected_outputs") or []
    if eo_items:
        rows = [[e.get("output", ""), e.get("status", "addressed").replace("_", " ").title(), e.get("text", ""), attr(e)] for e in eo_items[:5]]
        slides.append({
            "id": "s_eo_map",
            "kind": "table",
            "section": "Consolidation",
            "title": "Expected outputs & discussion mapping",
            "subtitle": "Alignment of group inputs to official deliverables",
            "headers": ["Expected Output", "Status", "Evidence Summary", "State(s)"],
            "rows": rows,
            "bullets": [f"{r[0]} [{r[1]}]: {r[2]}" for r in rows],
        })

    roadmap = payload.get("roadmap") or []
    if roadmap:
        phases = [{"phase": it.get("phase") or f"Phase {i + 1}", "text": it["text"], "attribution": attr(it)} for i, it in enumerate(roadmap[:3])]
        slides.append({
            "id": "s_roadmap",
            "kind": "roadmap",
            "section": "Consolidation · Implementation Roadmap",
            "title": "Phased implementation roadmap",
            "subtitle": f"Action timeline · {grp['lead']} & {grp.get('partner', '—')}",
            "phases": phases,
            "bullets": [f"{p['phase']}: {p['text']}" for p in phases],
        })

    recs = payload.get("recommendations") or []
    if recs:
        cards_list = [{"text": r["text"], "attribution": attr(r)} for r in recs[:4]]
        slides.append({
            "id": "s_recs",
            "kind": "cards",
            "section": "Consolidation",
            "title": "Recommendations & way forward",
            "subtitle": f"Priority actions · {grp['lead']}",
            "cards": cards_list,
            "toolsBar": [],
            "bullets": [f"{c['text']} ({c['attribution']})" if c["attribution"] else c["text"] for c in cards_list],
        })

    return slides
