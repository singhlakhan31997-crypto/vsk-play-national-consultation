"""VSK PLAY — Roundtable 2.0 Exports (Excel .xlsx 5-sheet, Word .docx, AI-Ready .txt)."""
from __future__ import annotations

import io
import json
from datetime import datetime
from typing import Any

from docx import Document
from docx.shared import Pt, RGBColor
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill


def _fmt_ts(ts: float | None) -> str:
    if not ts:
        return ""
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S")


def build_rt2_xlsx(
    session: dict[str, Any],
    groups: list[dict[str, Any]],
    participants: list[dict[str, Any]],
    suggestions: list[dict[str, Any]],
    group_filter: int | None = None,
) -> bytes:
    """Build 5-sheet Excel workbook:
    1. Group Summary
    2. Question-wise Responses
    3. State-wise Responses
    4. Reviewed Recommendations
    5. Raw Responses
    """
    wb = Workbook()
    header_fill = PatternFill("solid", fgColor="1E40AF")
    header_font = Font(bold=True, color="FFFFFF", size=11)

    target_groups = [g for g in groups if group_filter is None or g["group_num"] == group_filter]
    group_map = {g["group_num"]: g for g in target_groups}
    part_map = {p["id"]: p for p in participants}

    q_lookup: dict[tuple[int, str], str] = {}
    for g in target_groups:
        for q in g.get("questions", []):
            q_lookup[(g["group_num"], q["id"])] = q.get("prompt", q["id"])

    filtered_parts = [p for p in participants if group_filter is None or p["group_num"] == group_filter]
    filtered_suggs = [s for s in suggestions if group_filter is None or s["group_num"] == group_filter]

    def style_header(ws: Any, headers: list[str]) -> None:
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

    # Sheet 1: Group Summary
    ws1 = wb.active
    ws1.title = "Group Summary"
    style_header(ws1, [
        "Group #", "Group Name", "Lead State", "Supporting Body",
        "Participants Joined", "Participants Responded", "Total Suggestions",
        "Reviewed", "Pinned", "Excluded", "Draft (Unsubmitted)",
    ])
    for g in target_groups:
        gn = g["group_num"]
        gp = [p for p in filtered_parts if p["group_num"] == gn]
        gs = [s for s in filtered_suggs if s["group_num"] == gn]
        responded_ids = {s["participant_id"] for s in gs}
        ws1.append([
            gn, g["name"], g["lead_entity"], g["supporting_body"],
            len(gp), len(responded_ids), len(gs),
            sum(1 for s in gs if s["status"] == "reviewed"),
            sum(1 for s in gs if s["is_pinned"]),
            sum(1 for s in gs if s["status"] == "excluded"),
            sum(1 for s in gs if not s["is_submitted"]),
        ])

    # Sheet 2: Question-wise Responses
    ws2 = wb.create_sheet("Question-wise Responses")
    style_header(ws2, [
        "Group", "Question #", "Question Prompt", "State / UT / CAB", "Organisation",
        "Participant ID", "Refined / Active Response", "Original Response",
        "Review Status", "Pinned", "Submission Status", "Timestamp",
    ])
    for s in sorted(filtered_suggs, key=lambda x: (x["group_num"], x["question_order"], x["created_at"])):
        g = group_map.get(s["group_num"], {})
        p = part_map.get(s["participant_id"], {})
        active_txt = s["refined_text"].strip() or s["original_text"]
        ws2.append([
            g.get("name", f"Group {s['group_num']}"),
            f"Q{s['question_order']}",
            q_lookup.get((s["group_num"], s["question_id"]), s["question_id"]),
            p.get("entity_name", ""),
            p.get("organisation", ""),
            s["participant_id"][:10],
            active_txt,
            s["original_text"],
            s["status"].title(),
            "Yes" if s["is_pinned"] else "No",
            "Submitted" if s["is_submitted"] else "Auto-saved Draft",
            _fmt_ts(s["updated_at"]),
        ])

    # Sheet 3: State-wise Responses
    ws3 = wb.create_sheet("State-wise Responses")
    style_header(ws3, [
        "State / UT / CAB", "Organisation", "Group", "Question #",
        "Participant ID", "Response", "Status", "Timestamp",
    ])
    for s in sorted(filtered_suggs, key=lambda x: (part_map.get(x["participant_id"], {}).get("entity_name", ""), x["question_order"])):
        g = group_map.get(s["group_num"], {})
        p = part_map.get(s["participant_id"], {})
        ws3.append([
            p.get("entity_name", ""),
            p.get("organisation", ""),
            g.get("name", ""),
            f"Q{s['question_order']}",
            s["participant_id"][:10],
            s["refined_text"].strip() or s["original_text"],
            s["status"].title(),
            _fmt_ts(s["updated_at"]),
        ])

    # Sheet 4: Reviewed Recommendations
    ws4 = wb.create_sheet("Reviewed Recommendations")
    style_header(ws4, [
        "Group", "Question #", "State / UT / CAB", "Pinned",
        "Reviewed Recommendation", "Original Contribution", "Timestamp",
    ])
    reviewed = [s for s in filtered_suggs if s["status"] == "reviewed" or s["is_pinned"]]
    for s in sorted(reviewed, key=lambda x: (x["group_num"], -x["is_pinned"], x["question_order"])):
        g = group_map.get(s["group_num"], {})
        p = part_map.get(s["participant_id"], {})
        ws4.append([
            g.get("name", ""),
            f"Q{s['question_order']}",
            p.get("entity_name", ""),
            "Pinned" if s["is_pinned"] else "",
            s["refined_text"].strip() or s["original_text"],
            s["original_text"],
            _fmt_ts(s["updated_at"]),
        ])

    # Sheet 5: Raw Responses
    ws5 = wb.create_sheet("Raw Responses")
    style_header(ws5, [
        "Suggestion ID", "Group #", "Participant ID", "State / UT / CAB",
        "Participant Name (if collected)", "Question ID", "Original Unmodified Text",
        "Status", "Submitted", "Created At",
    ])
    for s in sorted(filtered_suggs, key=lambda x: x["created_at"]):
        p = part_map.get(s["participant_id"], {})
        ws5.append([
            s["id"],
            s["group_num"],
            s["participant_id"],
            p.get("entity_name", ""),
            p.get("display_name", "") if session.get("collect_name") else "(Anonymized)",
            s["question_id"],
            s["original_text"],
            s["status"],
            "Yes" if s["is_submitted"] else "No",
            _fmt_ts(s["created_at"]),
        ])

    for ws in wb.worksheets:
        for col in ws.columns:
            max_len = max((len(str(c.value or "")) for c in col), default=12)
            ws.column_dimensions[col[0].column_letter].width = min(max(max_len + 3, 14), 56)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_rt2_docx(
    session: dict[str, Any],
    groups: list[dict[str, Any]],
    participants: list[dict[str, Any]],
    suggestions: list[dict[str, Any]],
    group_filter: int | None = None,
) -> bytes:
    """Build human-readable Word (.docx) report with Group Overview, Question-wise & State-wise contributions."""
    doc = Document()
    title = doc.add_heading(f"{session['title']} — Knowledge Exchange Lab Report", level=0)
    title.runs[0].font.color.rgb = RGBColor(0x1E, 0x40, 0xAF)

    meta_p = doc.add_paragraph()
    meta_p.add_run(f"Session Code: {session['code']}  |  Status: {session['status'].upper()}  |  Generated: {datetime.now().strftime('%d %b %Y, %H:%M')}").font.size = Pt(10)

    target_groups = [g for g in groups if group_filter is None or g["group_num"] == group_filter]
    part_map = {p["id"]: p for p in participants}

    for g in target_groups:
        gn = g["group_num"]
        gp = [p for p in participants if p["group_num"] == gn]
        gs = [s for s in suggestions if s["group_num"] == gn and s["status"] != "excluded"]

        doc.add_heading(f"Group {gn:02d}: {g['name']}", level=1)
        ov = doc.add_paragraph()
        ov.add_run(f"Lead: {g['lead_entity']}  |  Supporting: {g['supporting_body']}  |  Participants: {len(gp)}  |  Active Suggestions: {len(gs)}").bold = True

        doc.add_heading("Question-wise Suggestions", level=2)
        for q in g.get("questions", []):
            doc.add_heading(f"Q{q['order']}. {q['prompt']}", level=3)
            q_suggs = [s for s in gs if s["question_id"] == q["id"]]
            if not q_suggs:
                doc.add_paragraph("No suggestions recorded yet.", style="List Bullet")
                continue
            for s in sorted(q_suggs, key=lambda x: (-x["is_pinned"], x["status"] != "reviewed", x["created_at"])):
                p = part_map.get(s["participant_id"], {})
                tag = "[PINNED] " if s["is_pinned"] else ("[REVIEWED] " if s["status"] == "reviewed" else "")
                txt = s["refined_text"].strip() or s["original_text"]
                para = doc.add_paragraph(style="List Bullet")
                r1 = para.add_run(f"{tag}{p.get('entity_name', 'Delegate')}: ")
                r1.bold = True
                para.add_run(txt)

        doc.add_heading("State / Organisation Contributions", level=2)
        by_state: dict[str, int] = {}
        for s in gs:
            st = part_map.get(s["participant_id"], {}).get("entity_name", "Unknown")
            by_state[st] = by_state.get(st, 0) + 1
        for st_name, cnt in sorted(by_state.items(), key=lambda kv: -kv[1]):
            doc.add_paragraph(f"{st_name}: {cnt} suggestion(s)", style="List Bullet")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def build_rt2_ai_txt(
    session: dict[str, Any],
    groups: list[dict[str, Any]],
    participants: list[dict[str, Any]],
    suggestions: list[dict[str, Any]],
    group_filter: int | None = None,
) -> str:
    """Build AI-ready anonymized text (.txt) for ChatGPT / Claude presentation synthesis.
    By default, participant names are strictly omitted for data privacy.
    """
    target_groups = [g for g in groups if group_filter is None or g["group_num"] == group_filter]
    part_map = {p["id"]: p for p in participants}

    lines = [
        "======================================================================",
        f"VSK PLAY — KNOWLEDGE EXCHANGE LAB AI-READY SYNTHESIS EXPORT",
        f"Session: {session['title']} (Code: {session['code']})",
        "Privacy Note: Participant personal names are excluded by default.",
        "======================================================================",
        "",
        "PROMPT INSTRUCTION FOR PRESENTATION GENERATION:",
        "Please analyze the reviewed and participant suggestions below, merge",
        "similar ideas, and synthesize 6-8 crisp, actionable policy & technical",
        "recommendations per group suitable for an executive 16:9 presentation.",
        "",
    ]

    for g in target_groups:
        gn = g["group_num"]
        gs = [s for s in suggestions if s["group_num"] == gn and s["status"] != "excluded"]
        lines.append(f"## GROUP {gn:02d}: {g['name'].upper()}")
        lines.append(f"Lead: {g['lead_entity']} | Supporting: {g['supporting_body']}")
        if g.get("theme"):
            lines.append(f"Theme: {g['theme']}")
        lines.append("")

        for q in g.get("questions", []):
            lines.append(f"### Q{q['order']}: {q['prompt']}")
            q_suggs = [s for s in gs if s["question_id"] == q["id"]]
            if not q_suggs:
                lines.append("- (No suggestions recorded)")
            else:
                for idx, s in enumerate(sorted(q_suggs, key=lambda x: (-x["is_pinned"], x["status"] != "reviewed", x["created_at"])), 1):
                    p = part_map.get(s["participant_id"], {})
                    badge = "PINNED" if s["is_pinned"] else s["status"].upper()
                    txt = s["refined_text"].strip() or s["original_text"]
                    lines.append(f"{idx}. [{badge} | {p.get('entity_name', 'State/UT')}] {txt}")
            lines.append("")
        lines.append("-" * 70)
        lines.append("")

    return "\n".join(lines)
