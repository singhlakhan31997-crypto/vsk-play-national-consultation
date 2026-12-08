"""VSK Roundtable Export Generators: Editable PPTX, PDF, Excel, CSV & Consolidated Report."""
from __future__ import annotations

import csv
import html
import io
import json
from typing import Any

from openpyxl import Workbook
from ppt_engine.engine import build_bytes as _engine_build_bytes
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


def build_rt_pptx_from_payload(payload: dict[str, Any], mode: str = "stage") -> bytes:
    """Generate an editable 16:9 PowerPoint deck (.pptx) via the reference-based VSK Dynamic PPT Engine."""
    return _engine_build_bytes(payload, mode=mode)


def build_rt_pptx(group: dict[str, Any], slides: list[dict[str, Any]], event_title: str) -> bytes:
    """Generate an editable 16:9 PowerPoint deck (.pptx) with VSK PLAY branding."""
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    NAVY = RGBColor(0x13, 0x1B, 0x33)
    INDIGO = RGBColor(0x40, 0x57, 0xD6)
    SUN = RGBColor(0xFF, 0xBE, 0x45)
    EMERALD = RGBColor(0x26, 0xB8, 0x8F)
    IVORY = RGBColor(0xF3, 0xF6, 0xFE)
    WHITE = RGBColor(0xFF, 0xFF, 0xFF)
    MUTED = RGBColor(0x4A, 0x58, 0x7A)

    for idx, sl in enumerate(slides):
        slide = prs.slides.add_slide(blank)

        # Light canvas background shape
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
        bg.fill.solid()
        bg.fill.fore_color.rgb = NAVY if idx == 0 else IVORY
        bg.line.fill.background()

        # Top accent bar
        bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.16))
        bar.fill.solid()
        bar.fill.fore_color.rgb = SUN if idx == 0 else INDIGO
        bar.line.fill.background()

        # Group badge pill
        pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.7), Inches(0.42), Inches(4.4), Inches(0.42))
        pill.fill.solid()
        pill.fill.fore_color.rgb = SUN if idx == 0 else EMERALD
        pill.line.fill.background()
        ptf = pill.text_frame
        ptf.text = f"GROUP {group['groupNumber']:02d} · {group['name'].upper()} · {group['leadEntity'].upper()}"
        ptf.paragraphs[0].font.size = Pt(11)
        ptf.paragraphs[0].font.bold = True
        ptf.paragraphs[0].font.color.rgb = NAVY

        # Title
        tb = slide.shapes.add_textbox(Inches(0.7), Inches(1.0), Inches(11.9), Inches(1.0))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = str(sl.get("title") or "")
        p.font.size = Pt(32 if idx == 0 else 28)
        p.font.bold = True
        p.font.color.rgb = WHITE if idx == 0 else NAVY

        # Subtitle
        if sl.get("subtitle"):
            sub_tb = slide.shapes.add_textbox(Inches(0.7), Inches(1.88), Inches(11.9), Inches(0.5))
            stf = sub_tb.text_frame
            stf.word_wrap = True
            sp = stf.paragraphs[0]
            sp.text = str(sl["subtitle"])
            sp.font.size = Pt(16)
            sp.font.bold = True
            sp.font.color.rgb = SUN if idx == 0 else INDIGO

        # Content card (white editable container)
        card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.7), Inches(2.45), Inches(11.9), Inches(4.35))
        card.fill.solid()
        card.fill.fore_color.rgb = RGBColor(0x1C, 0x26, 0x45) if idx == 0 else WHITE
        card.line.color.rgb = INDIGO if idx == 0 else NAVY
        card.line.width = Pt(1.5)

        bullets = [str(b).strip() for b in (sl.get("bullets") or []) if str(b).strip()]
        btb = slide.shapes.add_textbox(Inches(1.05), Inches(2.7), Inches(11.2), Inches(3.85))
        btf = btb.text_frame
        btf.word_wrap = True
        for bi, btxt in enumerate(bullets[:7]):
            bp = btf.paragraphs[0] if bi == 0 else btf.add_paragraph()
            bp.text = f"•  {html.unescape(btxt)}"
            bp.font.size = Pt(16 if len(bullets) <= 5 else 14)
            bp.font.color.rgb = WHITE if idx == 0 else NAVY
            bp.space_after = Pt(10)

        # Footer
        ftb = slide.shapes.add_textbox(Inches(0.7), Inches(6.95), Inches(11.9), Inches(0.35))
        ftf = ftb.text_frame
        fp = ftf.paragraphs[0]
        fp.text = f"VSK PLAY · {event_title[:68]}   |   Slide {idx + 1} of {len(slides)}"
        fp.font.size = Pt(10)
        fp.font.color.rgb = RGBColor(0xB8, 0xC4, 0xE6) if idx == 0 else MUTED

    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def build_rt_pdf(group: dict[str, Any], slides: list[dict[str, Any]], event_title: str) -> bytes:
    """Export group presentation slides as PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4))
    styles = getSampleStyleSheet()
    story = [
        Paragraph(f"VSK Roundtable — Group {group['groupNumber']:02d}: {group['name']} ({group['leadEntity']})", styles["Title"]),
        Paragraph(event_title, styles["Normal"]),
        Spacer(1, 14),
    ]
    for idx, sl in enumerate(slides, 1):
        story.append(Paragraph(f"Slide {idx}: {sl.get('title', '')}", styles["Heading2"]))
        if sl.get("subtitle"):
            story.append(Paragraph(str(sl["subtitle"]), styles["Italic"]))
        for b in sl.get("bullets") or []:
            if str(b).strip():
                story.append(Paragraph(f"• {b}", styles["Normal"]))
        story.append(Spacer(1, 12))
    doc.build(story)
    return buf.getvalue()


def build_rt_xlsx(session: dict[str, Any], groups: list[dict[str, Any]], contributions: list[dict[str, Any]]) -> bytes:
    """Export raw contributions and group overview to Excel (.xlsx)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Raw Contributions"
    ws.append(["Group", "Theme", "State/UT or Institution", "Question ID", "Contribution", "Status", "Pinned", "Created At"])
    g_map = {g["groupNumber"]: g for g in groups}
    for c in contributions:
        g = g_map.get(c["group_number"], {})
        ws.append([
            f"G{c['group_number']:02d} {g.get('name', '')}",
            g.get("theme", ""),
            c["entity_name"],
            c["question_id"],
            c["text"],
            c["status"],
            "Yes" if c["is_pinned"] else "No",
            c["created_at"],
        ])

    ws2 = wb.create_sheet("Groups Overview")
    ws2.append(["Group", "Theme", "Lead", "Autonomous Body", "States/UTs", "Status", "AI Status", "Presentation Status"])
    for g in groups:
        ws2.append([
            f"G{g['groupNumber']:02d} {g['name']}",
            g["theme"],
            g["leadEntity"],
            g["autonomousBody"],
            ", ".join(g["statesUts"]),
            g["status"],
            g["aiStatus"],
            g["presStatus"],
        ])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_rt_csv(groups: list[dict[str, Any]], contributions: list[dict[str, Any]]) -> bytes:
    """Export UTF-8 BOM CSV of raw Roundtable contributions."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Group", "State/UT or Institution", "Question ID", "Contribution", "Status", "Pinned", "Timestamp"])
    g_map = {g["groupNumber"]: g for g in groups}
    for c in contributions:
        g = g_map.get(c["group_number"], {})
        w.writerow([
            f"G{c['group_number']:02d} {g.get('name', '')}",
            c["entity_name"],
            c["question_id"],
            c["text"],
            c["status"],
            "Yes" if c["is_pinned"] else "No",
            c["created_at"],
        ])
    return ("\ufeff" + out.getvalue()).encode("utf-8")


def build_rt_consolidated_pdf(
    session: dict[str, Any],
    groups: list[dict[str, Any]],
    group_summaries: dict[int, dict[str, Any]],
) -> bytes:
    """Consolidated 6-group consultation PDF report."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4)
    styles = getSampleStyleSheet()
    story = [
        Paragraph(f"VSK Roundtable Consolidated Consultation Report — {session['title']}", styles["Title"]),
        Paragraph(session["event_name"], styles["Normal"]),
        Spacer(1, 14),
    ]
    for g in groups:
        story.append(Paragraph(f"Group {g['groupNumber']:02d}: {g['name']} (Lead: {g['leadEntity']} | AB: {g['autonomousBody']})", styles["Heading2"]))
        story.append(Paragraph(f"Theme: {g['theme']}", styles["Italic"]))
        rep = group_summaries.get(g["groupNumber"]) or {}
        if rep.get("executiveSummary"):
            story.append(Paragraph(rep["executiveSummary"], styles["Normal"]))
        for rec in (rep.get("priorityRecommendations") or [])[:4]:
            story.append(Paragraph(f"• {rec}", styles["Normal"]))
        story.append(Spacer(1, 10))
    doc.build(story)
    return buf.getvalue()
