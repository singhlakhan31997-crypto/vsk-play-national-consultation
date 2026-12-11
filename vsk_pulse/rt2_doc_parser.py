"""Smart .docx / .txt Parser for VSK PLAY Roundtable 2.0 Group-wise Questions & Sub-pointers."""
from __future__ import annotations

import io
import re
from typing import Any

from docx import Document

GROUP_KEYWORDS = {
    1: ["group 01", "group 1", "g01", "attendance"],
    2: ["group 02", "group 2", "g02", "administration"],
    3: ["group 03", "group 3", "g03", "accreditation"],
    4: ["group 04", "group 4", "g04", "adaptive learning"],
    5: ["group 05", "group 5", "g05", "assessment"],
    6: ["group 06", "group 6", "g06", "artificial intelligence", "ai & insights"],
}

Q_PREFIX_RE = re.compile(r"^(?:Q\s*\d+[\.\:\)]|\d+[\.\:\)])\s*(.+)$", re.IGNORECASE)
BULLET_RE = re.compile(r"^[\-\*\•\◦\▪]+\s*(.+)$")


def _detect_group(line: str) -> int | None:
    low = line.lower().strip()
    if len(low) > 90:
        return None
    m = re.search(r"\b(?:group\s*0?([1-6])|g0([1-6]))\b", low)
    if m:
        return int(m.group(1) or m.group(2))
    for gnum, kws in GROUP_KEYWORDS.items():
        if any(kw in low for kw in kws):
            return gnum
    return None


def parse_questions_document(file_bytes: bytes, filename: str) -> dict[int, list[dict[str, Any]]]:
    """Extract group-wise questions and subquestion pointers from .docx or .txt."""
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    lines: list[tuple[str, bool]] = []  # (text, is_list_or_indented)

    if ext == "docx":
        doc = Document(io.BytesIO(file_bytes))
        for p in doc.paragraphs:
            txt = p.text.strip()
            if not txt:
                continue
            style_name = (p.style.name or "").lower() if p.style else ""
            is_bullet = "list" in style_name or bool(BULLET_RE.match(txt))
            lines.append((txt, is_bullet))
    elif ext == "txt":
        raw = file_bytes.decode("utf-8", errors="replace")
        for line in raw.splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            is_indented = line.startswith(("  ", "\t")) or bool(BULLET_RE.match(stripped))
            lines.append((stripped, is_indented))
    else:
        raise ValueError("Unsupported document format. Please upload .docx or .txt.")

    parsed: dict[int, list[dict[str, Any]]] = {}
    current_group: int | None = None
    current_q: dict[str, Any] | None = None

    for text, is_sub in lines:
        is_bullet_line = bool(BULLET_RE.match(text)) or is_sub
        detected_g = None if (is_bullet_line or text.endswith("?")) else _detect_group(text)
        if detected_g is not None and not Q_PREFIX_RE.match(text):
            current_group = detected_g
            parsed.setdefault(current_group, [])
            current_q = None
            continue

        if current_group is None:
            continue

        qm = Q_PREFIX_RE.match(text)
        if qm:
            q_list = parsed.setdefault(current_group, [])
            order = len(q_list) + 1
            current_q = {
                "id": f"g{current_group}_q{order}",
                "order": order,
                "prompt": qm.group(1).strip(),
                "subquestions": [],
            }
            q_list.append(current_q)
            continue

        bm = BULLET_RE.match(text)
        clean_sub = bm.group(1).strip() if bm else text.strip()
        if current_q is not None and (is_sub or current_q["prompt"].endswith(":")):
            current_q["subquestions"].append(clean_sub)
        elif text.endswith("?") or text.endswith(":"):
            q_list = parsed.setdefault(current_group, [])
            order = len(q_list) + 1
            current_q = {
                "id": f"g{current_group}_q{order}",
                "order": order,
                "prompt": text,
                "subquestions": [],
            }
            q_list.append(current_q)

    return {g: qs for g, qs in parsed.items() if qs}
