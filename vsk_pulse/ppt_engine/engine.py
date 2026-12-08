"""VSK Dynamic PPT Engine — Reference-based editable PowerPoint generator."""
from __future__ import annotations

import argparse
import html
import io
import json
import textwrap
from pathlib import Path
from typing import Any

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

BASE = Path(__file__).parent
NAVY = "1D466B"
PURPLE = "777FEF"
LAVENDER = "999BFF"
PALE = "ECEEFF"
GOLD = "FFC852"
ORANGE = "FF9138"
INK = "24354B"
WHITE = "FFFFFF"
MUTED = "53657A"
TEAL = "1B9E77"
BORDER = "D5DCF7"


def rgb(c: str) -> RGBColor:
    return RGBColor.from_string(c)


def _clean(text: Any) -> str:
    return html.unescape(str(text or "")).strip()


def rect(s, x: float, y: float, w: float, h: float, c: str, kind=MSO_SHAPE.RECTANGLE, border_c: str | None = None):
    a = s.shapes.add_shape(kind, *map(Inches, (x, y, w, h)))
    a.fill.solid()
    a.fill.fore_color.rgb = rgb(c)
    if border_c:
        a.line.color.rgb = rgb(border_c)
        a.line.width = Pt(1.0)
    else:
        a.line.fill.background()
    a.shadow.inherit = False
    return a


def _fit_font_size(text: str, box_w: float, box_h: float, preferred: int, min_size: int = 11) -> int:
    """Estimate wrapped lines and step down font size to prevent vertical overflow."""
    t = _clean(text)
    if not t:
        return preferred
    size = preferred
    while size > min_size:
        chars_per_line = max(12, int((box_w * 72.0) / (size * 0.54)))
        lines = 0
        for para in t.split("\n"):
            lines += max(1, len(textwrap.wrap(para, chars_per_line, break_long_words=True, break_on_hyphens=False)) or 1)
        needed_h = lines * (size * 1.32) / 72.0 + 0.08
        if needed_h <= box_h:
            return size
        size -= 1
    return min_size


def txt(
    s,
    x: float,
    y: float,
    w: float,
    h: float,
    t: Any,
    size: int = 20,
    c: str = INK,
    b: bool = False,
    align=None,
    auto_fit: bool = True,
    min_size: int = 11,
):
    clean_t = _clean(t)
    final_size = _fit_font_size(clean_t, w, h, size, min_size) if auto_fit else size
    a = s.shapes.add_textbox(*map(Inches, (x, y, w, h)))
    f = a.text_frame
    f.word_wrap = True
    f.margin_left = f.margin_right = Inches(0.04)
    f.margin_top = f.margin_bottom = Inches(0.02)
    for i, line in enumerate(clean_t.split("\n")):
        p = f.paragraphs[0] if i == 0 else f.add_paragraph()
        p.text = line
        p.font.name = "Calibri"
        p.font.size = Pt(final_size)
        p.font.bold = b
        p.font.color.rgb = rgb(c)
        p.space_after = Pt(3)
        if align is not None:
            p.alignment = align
    return a


def chunks(a: list[Any], n: int) -> list[list[Any]]:
    return [a[i : i + n] for i in range(0, len(a), n)]


def split_text(t: Any, n: int = 175) -> list[str]:
    clean_t = _clean(t)
    return textwrap.wrap(clean_t, n, break_long_words=True, break_on_hyphens=False) or [""]


def replace(shape, t: str) -> None:
    f = shape.text_frame
    p = f.paragraphs[0]
    r = p.runs[0] if p.runs else p.add_run()
    r.text = _clean(t)
    for rr in list(p.runs)[1:]:
        rr.text = ""
    for pp in list(f.paragraphs)[1:]:
        pp._p.getparent().remove(pp._p)


def build_presentation(
    data: dict[str, Any],
    template: str | Path = BASE / "reference.pptx",
    mode: str = "stage",
) -> Presentation:
    """Build an editable 16:9 Presentation object from structured Roundtable JSON."""
    p = Presentation(str(template))
    cover = p.slides[0]
    ids = p.slides._sldIdLst
    for el in list(ids)[1:]:
        p.part.drop_rel(el.rId)
        ids.remove(el)

    demo = bool(data.get("demo", False))
    approved = bool(data.get("approved", False))
    group = data["group"]
    theme = _clean(group["theme"])
    num = int(group["number"])
    qs = data.get("questions") or []
    records = {str(r["id"]): r for r in (data.get("contributions") or [])}
    stage_mode = mode == "stage"

    # Cover slide (retain original National Consultation graphics, logos & Montserrat cover)
    for sh in list(cover.shapes):
        if not sh.has_text_frame:
            continue
        t = sh.text
        if t == "Vidya Samiksha Kendra":
            sh.top = Inches(2.55)
            sh.height = Inches(0.42)
            sh.text_frame.vertical_anchor = MSO_ANCHOR.TOP
            replace(sh, "Vidya Samiksha Kendra")
            if sh.text_frame.paragraphs[0].runs:
                sh.text_frame.paragraphs[0].runs[0].font.size = Pt(18)
        elif t.startswith("State / UT Presentation"):
            replace(sh, "6A Working Group Roundtable")
        elif t == "[Enter State / UT Name]":
            replace(sh, f"Group {num:02d} | {theme}")
        elif t == "[Name]":
            replace(sh, _clean(group["lead"]))
        elif t.startswith("[DD Month"):
            replace(sh, _clean(data.get("event_date", "National Consultation 3.0")))
    txt(cover, 0.72, 3.25, 6.5, 0.55, theme, 28, WHITE, True)
    supporting = [m for m in (group.get("members") or []) if _clean(m) != _clean(group["lead"])]
    if supporting:
        txt(cover, 0.72, 5.58, 6.8, 0.55, "With " + " · ".join(_clean(m).replace("Andaman & Nicobar Islands", "A&N Islands") for m in supporting), 13, "DCE4FF", False, min_size=10)
    if demo:
        txt(cover, 0.72, 6.75, 6.0, 0.35, "ILLUSTRATIVE SAMPLE • NOT WORKSHOP FINDINGS", 13, WHITE, True)

    def slide(section: str, title: str, sub: str = ""):
        s = p.slides.add_slide(p.slide_layouts[3])
        s.background.fill.solid()
        s.background.fill.fore_color.rgb = rgb(WHITE)
        rect(s, 0, 0, 0.15, 7.5, PURPLE)
        txt(s, 0.58, 0.30, 12.0, 0.32, section.upper(), 12, NAVY, True, auto_fit=False)
        txt(s, 0.58, 0.68, 12.15, 1.05, title, 28, NAVY, True, min_size=18)
        if sub:
            txt(s, 0.60, 1.78, 12.0, 0.42, sub, 14, MUTED, min_size=11)
        rect(s, 0.60, 6.98, 12.10, 0.025, PURPLE)
        prefix = "ILLUSTRATIVE SAMPLE  ·  " if demo else ("DRAFT  ·  " if not approved else "")
        footer = f"{prefix}{_clean(data.get('event_date', 'National Consultation 3.0'))}  ·  Vidya Samiksha Kendra"
        txt(s, 0.60, 7.06, 11.1, 0.28, footer[:115], 11, MUTED, auto_fit=False)
        txt(s, 12.0, 7.05, 0.65, 0.30, str(len(p.slides)), 12, NAVY, True, PP_ALIGN.RIGHT, auto_fit=False)
        return s

    def notes(s, items: list[dict[str, Any]], extra: str = "") -> None:
        lines = [extra] if extra else []
        for it in items:
            ids2 = [str(x) for x in it.get("source_ids", [])]
            lines.append(f"{_clean(it.get('text', ''))} | Sources: {', '.join(ids2)}")
            for sid in ids2[:2]:
                rec = records.get(sid)
                if rec:
                    lines.append(f"  [{sid} · {rec.get('state', '')}] {_clean(rec.get('text', ''))}")
        s.notes_slide.notes_text_frame.text = "\n".join(lines).strip()

    def validate(items: list[dict[str, Any]], qid: str | None = None) -> None:
        for it in items:
            if not it.get("source_ids"):
                raise ValueError("Missing evidence: " + str(it.get("text", "")))
            for k in it["source_ids"]:
                sk = str(k)
                if sk not in records or (qid is not None and str(records[sk]["question_id"]) != str(qid)):
                    raise ValueError("Invalid source " + sk)

    def attribution(it: dict[str, Any]) -> str:
        states = sorted({_clean(records[str(k)]["state"]) for k in it["source_ids"] if str(k) in records})
        if len(states) > 4:
            return " · ".join(states[:4]) + f" (+{len(states) - 4})"
        return " · ".join(states)

    def cards(
        section: str,
        title: str,
        items: list[dict[str, Any]],
        sub: str = "",
        extra: str = "",
        max_cards: int | None = None,
        tools_strip: list[dict[str, Any]] | None = None,
    ) -> None:
        src_items = items[:max_cards] if max_cards else items
        expanded = []
        for it in src_items:
            parts = split_text(it["text"], 175)
            for part in (parts[:1] if stage_mode else parts):
                expanded.append(dict(it, text=part))
        has_strip = bool(tools_strip and stage_mode)
        card_h = 1.78 if has_strip else 1.96
        row_step = 1.92 if has_strip else 2.15
        for j, batch in enumerate(chunks(expanded, 4)):
            s = slide(section, title + (" — continued" if j else ""), sub)
            for i, it in enumerate(batch):
                x = 0.6 + (i % 2) * 6.15
                y = 2.34 + (i // 2) * row_step
                rect(s, x, y, 5.92, card_h, PALE, MSO_SHAPE.ROUNDED_RECTANGLE, border_c=BORDER)
                rect(s, x + 0.12, y + 0.16, 0.09, card_h - 0.34, PURPLE)
                txt(s, x + 0.32, y + 0.14, 5.38, card_h - 0.62, it["text"], 18 if has_strip else 19, INK, True, min_size=11)
                txt(s, x + 0.32, y + card_h - 0.42, 5.38, 0.34, attribution(it), 11, NAVY, True, min_size=10)
            if has_strip and j == 0:
                tool_names = "  •  ".join(_clean(t["text"]).split(" — ")[0] for t in tools_strip[:4])
                rect(s, 0.60, 6.26, 12.10, 0.56, GOLD, MSO_SHAPE.ROUNDED_RECTANGLE)
                txt(s, 0.78, 6.33, 11.75, 0.42, f"Tools & Platforms: {tool_names}", 13, NAVY, True, min_size=10)
            notes(s, batch, extra)

    def add_table_slide(
        section: str,
        title: str,
        sub: str,
        headers: list[str],
        rows: list[list[str]],
        col_widths: list[float],
        evidence_items: list[dict[str, Any]],
    ) -> None:
        max_rows = 5 if stage_mode else 6
        for j, batch in enumerate(chunks(rows, max_rows)):
            s = slide(section, title + (" — continued" if j else ""), sub)
            tbl_shape = s.shapes.add_table(len(batch) + 1, len(headers), Inches(0.6), Inches(2.35), Inches(sum(col_widths)), Inches(4.25))
            tbl = tbl_shape.table
            for ci, cw in enumerate(col_widths):
                tbl.columns[ci].width = Inches(cw)
            for ci, htxt in enumerate(headers):
                cell = tbl.cell(0, ci)
                cell.fill.solid()
                cell.fill.fore_color.rgb = rgb(NAVY)
                cell.vertical_anchor = MSO_ANCHOR.MIDDLE
                p0 = cell.text_frame.paragraphs[0]
                p0.text = _clean(htxt)
                p0.font.name = "Calibri"
                p0.font.size = Pt(13)
                p0.font.bold = True
                p0.font.color.rgb = rgb(WHITE)
            for ri, rvals in enumerate(batch, start=1):
                bg_c = PALE if ri % 2 == 1 else WHITE
                for ci, val in enumerate(rvals):
                    cell = tbl.cell(ri, ci)
                    cell.fill.solid()
                    cell.fill.fore_color.rgb = rgb(bg_c)
                    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
                    p0 = cell.text_frame.paragraphs[0]
                    p0.text = _clean(val)
                    p0.font.name = "Calibri"
                    p0.font.size = Pt(12)
                    p0.font.bold = (ci == 0)
                    p0.font.color.rgb = rgb(NAVY if ci == 0 else INK)
            notes(s, evidence_items)

    # ── Slide 2: Participation Overview (+ Editable Chart when entity_breakdown exists) ──
    s = slide("01 · Working group", "Participation overview", "Group composition and submitted discussion inputs")
    stats = [
        (data.get("official_count", "Not supplied"), "Officials joined"),
        (len(records), "Contributions"),
        (len(qs), "Discussion questions"),
    ]
    breakdown: dict[str, int] = data.get("entity_breakdown") or {}
    if len(breakdown) >= 2:
        # Left column: 3 compact KPI cards; Right column: native editable bar chart
        for i, (v, l) in enumerate(stats):
            y = 2.35 + i * 1.48
            rect(s, 0.60, y, 4.10, 1.30, [PURPLE, PALE, GOLD][i], MSO_SHAPE.ROUNDED_RECTANGLE)
            txt(s, 0.85, y + 0.14, 3.60, 0.62, str(v), 34, WHITE if i == 0 else NAVY, True, auto_fit=False)
            txt(s, 0.85, y + 0.78, 3.60, 0.36, l, 15, WHITE if i == 0 else NAVY, auto_fit=False)
        txt(s, 5.00, 2.32, 7.65, 0.36, f"Lead: {_clean(group['lead'])}   |   Partner: {_clean(group.get('partner', '—'))}", 15, NAVY, True)
        chart_data = CategoryChartData()
        top_entities = sorted(breakdown.items(), key=lambda kv: (-int(kv[1]), kv[0]))[:8]
        chart_data.categories = [_clean(k).replace("Andaman & Nicobar Islands", "A&N Islands")[:24] for k, _ in top_entities]
        chart_data.add_series("Contributions", [int(v) for _, v in top_entities])
        chart_frame = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(5.00), Inches(2.78), Inches(7.70), Inches(3.92), chart_data)
        chart = chart_frame.chart
        chart.has_legend = False
        chart.has_title = True
        chart.chart_title.text_frame.text = "Contributions by State / UT / Autonomous Body"
        chart.chart_title.text_frame.paragraphs[0].font.size = Pt(13)
        chart.chart_title.text_frame.paragraphs[0].font.bold = True
        chart.chart_title.text_frame.paragraphs[0].font.color.rgb = rgb(NAVY)
        plot = chart.plots[0]
        plot.has_data_labels = True
        plot.data_labels.font.size = Pt(11)
        plot.data_labels.font.color.rgb = rgb(NAVY)
        for pt in plot.series[0].points:
            pt.format.fill.solid()
            pt.format.fill.fore_color.rgb = rgb(PURPLE)
    else:
        for i, (v, l) in enumerate(stats):
            x = 0.6 + i * 4.13
            rect(s, x, 2.5, 3.9, 1.7, [PURPLE, PALE, GOLD][i], MSO_SHAPE.ROUNDED_RECTANGLE)
            txt(s, x + 0.25, 2.68, 3.4, 0.75, str(v), 40, WHITE if i == 0 else NAVY, True, auto_fit=False)
            txt(s, x + 0.25, 3.55, 3.4, 0.4, l, 18, WHITE if i == 0 else NAVY, auto_fit=False)
        txt(s, 0.65, 4.55, 12.0, 0.4, f"Lead: {_clean(group['lead'])}   |   Partner: {_clean(group.get('partner', '—'))}", 20, NAVY, True)
        txt(s, 0.65, 5.15, 12.0, 1.35, "  •  ".join(_clean(m) for m in group.get("members", [])), 18)

    # ── Optional Challenge & Official Expected Outputs Frame (concise) ──
    if group.get("challenge_statement"):
        s_ch = slide("02 · Challenge framing", _clean(group["challenge_statement"]), f"Group {num:02d} ({theme}) · Official Consultation Mandate")
        eos = group.get("expected_outputs") or []
        for idx, eo in enumerate(eos[:4]):
            y = 2.45 + idx * 1.05
            rect(s_ch, 0.6, y, 12.1, 0.88, PALE, MSO_SHAPE.ROUNDED_RECTANGLE, border_c=BORDER)
            rect(s_ch, 0.75, y + 0.16, 0.56, 0.56, [PURPLE, GOLD, ORANGE, TEAL][idx % 4], MSO_SHAPE.ROUNDED_RECTANGLE)
            txt(s_ch, 0.75, y + 0.24, 0.56, 0.4, f"0{idx + 1}", 16, WHITE if idx % 4 in (0, 3) else NAVY, True, PP_ALIGN.CENTER, auto_fit=False)
            txt(s_ch, 1.50, y + 0.16, 10.95, 0.58, f"Expected Output: {_clean(eo)}", 17, NAVY, True, min_size=12)

    # ── Question-Wise Slides ──
    stage_workflow_done = False
    stage_comp_done = False
    stage_kpi_done = False

    for q in qs:
        section = "Question " + str(q["number"])
        title = _clean(q["question"])
        qid = q["id"]
        q_count = sum(str(r["question_id"]) == str(qid) for r in records.values())
        sub = f"{q_count} contributions recorded"

        findings = q.get("findings", [])
        validate(findings, qid)
        tools = q.get("tools", [])
        validate(tools, qid)
        comparisons = q.get("challenges_solutions", [])
        validate(comparisons, qid)
        kpis = q.get("kpis", [])
        validate(kpis, qid)
        flow = q.get("workflow", [])
        validate(flow, qid)

        # Always skip unanswered questions with zero contributions and zero findings
        if q_count == 0 and not findings:
            continue

        if len(title) > 115 and not stage_mode:
            for part in split_text(title, 360):
                s_q = slide(section, "Discussion question")
                txt(s_q, 0.65, 2.4, 12.0, 3.8, part, 28, NAVY, True)
            title = "Discussion findings"

        if findings:
            cards(
                section,
                title,
                findings,
                sub,
                q.get("presenter_notes", ""),
                max_cards=4 if stage_mode else None,
                tools_strip=tools if stage_mode else None,
            )
        else:
            s_empty = slide(section, title, sub)
            txt(s_empty, 0.65, 2.7, 12.0, 1.0, "No consolidated findings supplied.", 24, MUTED)

        if not stage_mode and tools:
            cards(section + " · Tools & platforms", "Tools & platforms mentioned", tools, "Referenced by participating States/UTs", q.get("presenter_notes", ""))

        if comparisons and (not stage_mode or not stage_comp_done):
            rows = [[c.get("challenge", ""), c.get("solution", ""), attribution(c)] for c in comparisons]
            add_table_slide(section + " · Challenge vs Solution", "Challenges & proposed solutions", "Field gaps paired with actionable interventions", ["Field Challenge / Gap", "Proposed Solution", "State(s)"], rows, [4.6, 5.2, 2.3], comparisons)
            stage_comp_done = True

        if kpis and (not stage_mode or not stage_kpi_done):
            if all(isinstance(k, dict) and k.get("metric") for k in kpis):
                rows = [[k.get("metric", ""), k.get("text", ""), attribution(k)] for k in kpis]
                add_table_slide(section + " · KPI framework", "Suggested KPIs & indicators", "Measurable indicators proposed by working group", ["Indicator", "Measurement / Operational Focus", "State(s)"], rows, [3.6, 6.2, 2.3], kpis)
            else:
                cards(section + " · Suggested KPIs", "Suggested KPIs", kpis, extra=q.get("presenter_notes", ""), max_cards=4 if stage_mode else None)
            stage_kpi_done = True

        if flow and (not stage_mode or not stage_workflow_done):
            for batch in chunks(flow, 4):
                if not batch:
                    continue
                s_w = slide(section + " · Proposed process", "From data to decisions", "Participant-proposed workflow")
                w = 12.1 / len(batch)
                for i, it in enumerate(batch):
                    x = 0.6 + i * w
                    rect(s_w, x, 2.65, w - 0.13, 0.80, [PURPLE, LAVENDER, GOLD, ORANGE][i % 4], MSO_SHAPE.RIGHT_ARROW)
                    txt(s_w, x + 0.15, 2.82, w - 0.55, 0.40, f"{i + 1:02d}", 20, WHITE if i == 0 else NAVY, True, auto_fit=False)
                    txt(s_w, x + 0.10, 3.65, w - 0.25, 2.15, it["text"], 18, NAVY, True, min_size=12)
                    txt(s_w, x + 0.10, 5.95, w - 0.25, 0.65, attribution(it), 11, MUTED, min_size=10)
                notes(s_w, batch)
            stage_workflow_done = True

        extra_cats = [] if stage_mode else [("outcomes", "Emerging outcomes"), ("practices", "State experiences"), ("challenges", "Challenges & gaps"), ("recommendations", "Proposed actions")]
        for key, label in extra_cats:
            items = q.get(key, [])
            validate(items, qid)
            if items:
                cards(section + " · " + label, label, items, extra=q.get("presenter_notes", ""))

    # ── Consolidation: Expected Outputs Table, Roadmap Infographic & Recommendations ──
    eo_items = data.get("expected_outputs", [])
    validate(eo_items)
    if eo_items:
        if all(isinstance(e, dict) and e.get("output") for e in eo_items):
            rows = [[e.get("output", ""), e.get("status", "Addressed").replace("_", " ").title(), e.get("text", ""), attribution(e)] for e in eo_items]
            add_table_slide("Consolidation", "Expected outputs & discussion mapping", "Alignment of group inputs to official deliverables", ["Expected Output", "Status", "Evidence Summary", "State(s)"], rows, [3.2, 1.8, 4.9, 2.2], eo_items)
        else:
            cards("Consolidation", "Expected outputs & discussion mapping", eo_items)

    roadmap_items = data.get("roadmap", [])
    validate(roadmap_items)
    if roadmap_items:
        for batch in chunks(roadmap_items, 3):
            s_r = slide("Consolidation · Implementation roadmap", "Phased implementation roadmap", f"Action timeline · {_clean(group['lead'])} & {_clean(group.get('partner', '—'))}")
            w = 12.1 / len(batch)
            for i, it in enumerate(batch):
                x = 0.6 + i * w
                rect(s_r, x, 2.55, w - 0.16, 0.78, [PURPLE, GOLD, TEAL][i % 3], MSO_SHAPE.CHEVRON)
                phase_lbl = _clean(it.get("phase") or f"Phase {i + 1}")
                txt(s_r, x + 0.45, 2.72, w - 0.85, 0.42, phase_lbl, 17, WHITE if i in (0, 2) else NAVY, True, auto_fit=True, min_size=12)
                rect(s_r, x, 3.50, w - 0.16, 3.05, PALE, MSO_SHAPE.ROUNDED_RECTANGLE, border_c=BORDER)
                txt(s_r, x + 0.18, 3.66, w - 0.50, 2.10, it["text"], 16, INK, True, min_size=11)
                txt(s_r, x + 0.18, 5.95, w - 0.50, 0.45, attribution(it), 11, NAVY, True, min_size=10)
            notes(s_r, batch)

    rec_items = data.get("recommendations", [])
    validate(rec_items)
    if rec_items:
        cards("Consolidation", "Recommendations & way forward", rec_items, f"Priority actions · {_clean(group['lead'])}", max_cards=4 if stage_mode else None)

    return p


def build(
    data: dict[str, Any],
    output: str | Path,
    template: str | Path = BASE / "reference.pptx",
    mode: str = "full",
) -> int:
    prs = build_presentation(data, template=template, mode=mode)
    prs.save(str(output))
    return len(prs.slides)


def build_bytes(
    data: dict[str, Any],
    template: str | Path = BASE / "reference.pptx",
    mode: str = "stage",
) -> bytes:
    prs = build_presentation(data, template=template, mode=mode)
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("input")
    a.add_argument("output")
    a.add_argument("--template", default=str(BASE / "reference.pptx"))
    a.add_argument("--mode", choices=["stage", "appendix", "full"], default="full")
    v = a.parse_args()
    print(build(json.loads(Path(v.input).read_text(encoding="utf8")), v.output, v.template, mode=v.mode))
