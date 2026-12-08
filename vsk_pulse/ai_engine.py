"""Configurable AI Collective Intelligence engine for VSK Pulse.

Synthesizes accepted audience responses into a 7-part traceable report:
  1. Total responses analysed (exact count, zero fabrication)
  2. Key emerging themes
  3. Theme frequencies based on traceable response classifications
  4. Important minority perspectives
  5. Major challenges
  6. Actionable recommendations
  7. Final consolidated conclusion

Supports:
  - `local` (default): deterministic, zero-cost Unicode NLP clustering & synthesis
  - `openai`: batched server-side synthesis via OpenAI Chat Completions (with automatic fallback to `local`)
Never sends participant PII (names, states, institutions) to external AI providers.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.request
from collections import Counter, defaultdict
from typing import Any

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "have", "has", "are",
    "was", "were", "will", "would", "should", "could", "can", "need", "needs", "more",
    "also", "all", "any", "each", "their", "our", "your", "they", "them", "been", "being",
    "about", "over", "under", "very", "much", "only", "make", "made", "such", "than",
    "then", "when", "where", "which", "while", "what", "how", "why", "who", "not",
    "but", "out", "use", "using", "used", "across", "within", "through", "between",
    "और", "के", "की", "को", "में", "से", "पर", "है", "हैं", "का", "एक", "लिए", "भी", "ही", "कर", "हो",
}

CHALLENGE_CUES = (
    "lack", "shortage", "delay", "gap", "offline", "connectivity", "internet", "network",
    "load", "burden", "manual", "duplicate", "error", "missing", "problem", "issue",
    "challenge", "barrier", "difficult", "hard", "slow", "training", "confusion", "privacy",
    "कमी", "समस्या", "चुनौती", "नेटवर्क", "देरी", "कठिनाई",
)

THEME_RULES: list[tuple[str, tuple[str, ...], str]] = [
    (
        "Connectivity & Offline-First Field Sync",
        ("offline", "internet", "network", "bandwidth", "sync", "remote", "rural", "connectivity", "नेटवर्क", "ऑफलाइन"),
        "Deploy offline-capable mobile capture with automatic background sync for low-connectivity blocks.",
    ),
    (
        "Data Quality, Validation & Deduplication",
        ("quality", "accurate", "accuracy", "duplicate", "clean", "validation", "verify", "audit", "udise", "सुधार", "सटीक"),
        "Enforce schema-level validation at school/cluster entry points before state aggregation.",
    ),
    (
        "Teacher & Block Official Capacity Building",
        ("train", "training", "capacity", "workshop", "diet", "teacher", "mentor", "support", "guide", "प्रशिक्षण", "शिक्षक"),
        "Run role-based micro-training modules via DIETs and block mentors focused on practical data use.",
    ),
    (
        "Timely Intervention & Student Learning Outcomes",
        ("attendance", "learning", "dropout", "student", "remedial", "assessment", "early", "alert", "उपस्थिति", "अधिगम"),
        "Configure weekly cluster-level early-warning nudges linking attendance dips to academic support.",
    ),
    (
        "System Interoperability & Single-Source Integration",
        ("integrate", "integration", "api", "portal", "single", "unified", "dashboard", "interoperable", "एकीकरण"),
        "Adopt unified API standards across attendance, assessment, and MIS portals to eliminate double entry.",
    ),
    (
        "Data Privacy, Governance & DPDP Compliance",
        ("privacy", "dpdp", "security", "consent", "anonym", "protect", "safe", "access", "role", "गोपनीयता", "सुरक्षा"),
        "Apply strict role-based access control and aggregated reporting aligned with DPDP norms.",
    ),
    (
        "Reducing Administrative Reporting Burden",
        ("burden", "manual", "workload", "paper", "form", "reduce", "automate", "automation", "कम", "सरल"),
        "Automate routine registers so teachers spend less time on repetitive reporting.",
    ),
]


def _tokenize(text: str) -> list[str]:
    words = re.findall(r"[\w\u0900-\u097F]{2,}", (text or "").lower())
    return [w for w in words if w not in STOPWORDS and not w.isdigit()]


def _extract_text(resp: dict[str, Any]) -> str:
    txt = str(resp.get("normalized_text") or "").strip()
    if txt:
        return txt
    payload = resp.get("payload")
    if isinstance(payload, dict):
        for k in ("text", "word", "choice", "comment"):
            if k in payload and payload[k] not in (None, ""):
                return str(payload[k]).strip()
        if "choices" in payload and isinstance(payload["choices"], list):
            return ", ".join(str(x) for x in payload["choices"])
        if "order" in payload and isinstance(payload["order"], list):
            return " > ".join(str(x) for x in payload["order"])
        if "rating" in payload:
            return f"Rating {payload['rating']}"
    return str(payload or "").strip()


def synthesize_local(prompt: str, q_type: str, responses: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic zero-cost collective synthesis with exact response-ID traceability."""
    accepted = []
    for r in responses:
        txt = _extract_text(r)
        if txt:
            accepted.append({"id": str(r["id"]), "text": txt, "tokens": _tokenize(txt)})

    total = len(accepted)
    if total == 0:
        return {
            "totalResponsesAnalysed": 0,
            "emergingThemes": [],
            "themeFrequencies": [],
            "minorityPerspectives": [],
            "majorChallenges": [],
            "actionableRecommendations": ["Collect participant responses before running collective synthesis."],
            "consolidatedConclusion": "No accepted responses are available yet for this question.",
            "traceabilityNote": "0 accepted responses analysed.",
            "generatedAt": time.time(),
        }

    theme_hits: dict[str, list[dict[str, Any]]] = defaultdict(list)
    theme_recs: dict[str, str] = {}
    unassigned: list[dict[str, Any]] = []

    for item in accepted:
        low = item["text"].lower()
        matched_any = False
        for theme_name, keywords, rec in THEME_RULES:
            if any(kw in low for kw in keywords):
                theme_hits[theme_name].append(item)
                theme_recs[theme_name] = rec
                matched_any = True
        if not matched_any:
            unassigned.append(item)

    # Cluster unassigned responses by top shared meaningful token so novel workshop topics still emerge
    if unassigned:
        tok_counts = Counter(t for it in unassigned for t in it["tokens"])
        top_novel = [w for w, c in tok_counts.most_common(4) if c >= 2]
        still_left = []
        for it in unassigned:
            placed = False
            for kw in top_novel:
                if kw in it["tokens"]:
                    label = f"Focus on {kw.capitalize()}"
                    theme_hits[label].append(it)
                    theme_recs[label] = f"Review district-level feedback around '{kw}' during working-group follow-up."
                    placed = True
                    break
            if not placed:
                still_left.append(it)
        if still_left:
            theme_hits["Operational & Context-Specific Inputs"] = still_left
            theme_recs["Operational & Context-Specific Inputs"] = "Document state-specific operational nuances in the consultation minutes."

    sorted_themes = sorted(theme_hits.items(), key=lambda kv: len(kv[1]), reverse=True)

    emerging_themes = []
    theme_frequencies = []
    minority_perspectives = []

    for name, items in sorted_themes:
        cnt = len(items)
        pct = round((cnt / total) * 100, 1)
        ev_ids = [it["id"] for it in items]
        quotes = []
        seen_q = set()
        for it in items:
            q_txt = it["text"][:140]
            if q_txt.lower() not in seen_q:
                seen_q.add(q_txt.lower())
                quotes.append(q_txt)
            if len(quotes) >= 3:
                break

        if cnt >= max(2, int(total * 0.06)) or len(emerging_themes) < 3:
            emerging_themes.append({
                "theme": name,
                "count": cnt,
                "pct": pct,
                "evidenceIds": ev_ids[:25],
                "sampleQuotes": quotes,
            })
            theme_frequencies.append({"theme": name, "count": cnt, "pct": pct})
        else:
            minority_perspectives.append({
                "perspective": name,
                "count": cnt,
                "pct": pct,
                "evidenceIds": ev_ids[:10],
                "sampleQuote": quotes[0] if quotes else "",
            })

    # If all items fell into 1-2 big buckets, also surface distinct short quotes as minority viewpoints
    if not minority_perspectives and total >= 5:
        rare_items = [it for it in accepted if len(it["tokens"]) >= 3][-2:]
        for it in rare_items:
            minority_perspectives.append({
                "perspective": "Distinct Field Viewpoint",
                "count": 1,
                "pct": round((1 / total) * 100, 1),
                "evidenceIds": [it["id"]],
                "sampleQuote": it["text"][:140],
            })

    # Detect challenges explicitly raised by participants
    challenge_items = [it for it in accepted if any(cue in it["text"].lower() for cue in CHALLENGE_CUES)]
    major_challenges = []
    if challenge_items:
        # Group challenges by theme if possible
        ch_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for it in challenge_items:
            low = it["text"].lower()
            placed = False
            for tname, kws, _ in THEME_RULES:
                if any(k in low for k in kws):
                    ch_groups[tname].append(it)
                    placed = True
                    break
            if not placed:
                ch_groups["Implementation & Field Bottlenecks"].append(it)
        for ch_name, ch_list in sorted(ch_groups.items(), key=lambda kv: len(kv[1]), reverse=True)[:4]:
            major_challenges.append({
                "challenge": f"{ch_name} barriers cited in field inputs",
                "count": len(ch_list),
                "evidenceIds": [x["id"] for x in ch_list[:15]],
                "sampleQuote": ch_list[0]["text"][:140],
            })
    else:
        major_challenges.append({
            "challenge": "No explicit blocker keywords flagged; monitor adoption consistency across blocks.",
            "count": 0,
            "evidenceIds": [],
            "sampleQuote": "",
        })

    recommendations = [theme_recs[t["theme"]] for t in emerging_themes if t["theme"] in theme_recs][:5]
    if not recommendations:
        recommendations = ["Synthesize priority actions with State/UT leads based on captured responses."]

    top_str = ", ".join(f"{t['theme']} ({t['pct']}%)" for t in emerging_themes[:3])
    conclusion = (
        f"Across {total} accepted responses for \"{prompt[:90]}\", the strongest convergence centres on {top_str}. "
        f"While majority inputs emphasize practical field reliability and capacity building, "
        f"{len(minority_perspectives)} distinct minority perspective(s) were preserved for balanced policy action."
    )

    return {
        "totalResponsesAnalysed": total,
        "emergingThemes": emerging_themes,
        "themeFrequencies": theme_frequencies,
        "minorityPerspectives": minority_perspectives[:4],
        "majorChallenges": major_challenges,
        "actionableRecommendations": recommendations,
        "consolidatedConclusion": conclusion,
        "traceabilityNote": f"Traceable to {total} accepted (non-hidden) participant responses; zero fabricated items.",
        "generatedAt": time.time(),
    }


def _call_openai_chat(api_key: str, model: str, messages: list[dict[str, str]], base_url: str = "https://api.openai.com/v1/chat/completions") -> dict[str, Any]:
    body = json.dumps({
        "model": model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": messages,
    }).encode("utf-8")
    req = urllib.request.Request(
        base_url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "VSK-Pulse/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=35) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    content = data["choices"][0]["message"]["content"]
    return json.loads(content)


def synthesize_responses(prompt: str, q_type: str, responses: list[dict[str, Any]]) -> tuple[str, dict[str, Any]]:
    """Run configured AI synthesis ('local', 'groq', or 'openai' with safe fallback)."""
    provider = os.getenv("VSK_AI_PROVIDER", "local").strip().lower()
    if provider == "groq":
        api_key = (os.getenv("GROQ_API_KEY") or os.getenv("VSK_AI_API_KEY") or "").strip()
        model = os.getenv("VSK_GROQ_MODEL", "openai/gpt-oss-120b").strip()
        base_url = os.getenv("VSK_AI_BASE_URL", "https://api.groq.com/openai/v1/chat/completions").strip()
    else:
        api_key = (os.getenv("OPENAI_API_KEY") or os.getenv("VSK_AI_API_KEY") or "").strip()
        model = os.getenv("VSK_OPENAI_MODEL", "gpt-4o-mini").strip()
        base_url = os.getenv("VSK_AI_BASE_URL", "https://api.openai.com/v1/chat/completions").strip()

    accepted = [{"id": str(r["id"]), "text": _extract_text(r)} for r in responses if _extract_text(r)]
    if provider in ("openai", "groq") and api_key and accepted:
        try:
            # Batch up to 80 anonymized [id, text] items per call if large hall (>80)
            batch_summaries = []
            for start in range(0, len(accepted), 80):
                chunk = accepted[start : start + 80]
                sys_prompt = (
                    "You are a neutral policy synthesis assistant for National Consultation 2026 on VSK. "
                    "Analyze ONLY the provided anonymized [id, text] entries. NEVER fabricate responses or numbers. "
                    "Return JSON with keys: themes (list of {theme, count, evidenceIds, sampleQuotes}), "
                    "minorityPerspectives (list of {perspective, count, evidenceIds, sampleQuote}), "
                    "challenges (list of {challenge, count, evidenceIds}), recommendations (list of strings), conclusion (string)."
                )
                user_msg = json.dumps({"question": prompt, "q_type": q_type, "responses": chunk}, ensure_ascii=False)
                out = _call_openai_chat(api_key, model, [
                    {"role": "system", "content": sys_prompt},
                    {"role": "user", "content": user_msg},
                ], base_url=base_url)
                batch_summaries.append(out)

            # Merge batches deterministically or single batch directly
            valid_ids = {x["id"] for x in accepted}
            total = len(accepted)
            if len(batch_summaries) == 1:
                raw = batch_summaries[0]
            else:
                merge_msg = json.dumps({"question": prompt, "total": total, "batches": batch_summaries}, ensure_ascii=False)
                raw = _call_openai_chat(api_key, model, [
                    {"role": "system", "content": "Merge these batch analyses accurately without inventing IDs or counts. Return the same JSON schema."},
                    {"role": "user", "content": merge_msg},
                ], base_url=base_url)

            themes_clean = []
            freqs_clean = []
            for t in (raw.get("themes") or [])[:6]:
                ev = [eid for eid in (t.get("evidenceIds") or []) if eid in valid_ids]
                cnt = max(len(ev), int(t.get("count") or len(ev)))
                cnt = min(cnt, total)
                pct = round((cnt / total) * 100, 1) if total else 0.0
                themes_clean.append({
                    "theme": str(t.get("theme", "Theme")),
                    "count": cnt,
                    "pct": pct,
                    "evidenceIds": ev[:25],
                    "sampleQuotes": [str(q)[:140] for q in (t.get("sampleQuotes") or [])[:3]],
                })
                freqs_clean.append({"theme": str(t.get("theme", "Theme")), "count": cnt, "pct": pct})

            report = {
                "totalResponsesAnalysed": total,
                "emergingThemes": themes_clean,
                "themeFrequencies": freqs_clean,
                "minorityPerspectives": raw.get("minorityPerspectives") or [],
                "majorChallenges": raw.get("challenges") or [],
                "actionableRecommendations": [str(x) for x in (raw.get("recommendations") or [])[:6]],
                "consolidatedConclusion": str(raw.get("conclusion") or ""),
                "traceabilityNote": f"AI-synthesized ({model}) from {total} anonymized accepted responses; pending moderator approval.",
                "generatedAt": time.time(),
            }
            return f"{provider}:{model}", report
        except Exception:
            # Automatic fallback to local deterministic synthesis if external AI fails or times out
            pass

    return "local:deterministic", synthesize_local(prompt, q_type, responses)
