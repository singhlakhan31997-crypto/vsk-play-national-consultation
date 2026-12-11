"""VSK PLAY — Roundtable 2.0 Presentation Upload, PDF/PPTX Conversion & Slide Image Cache."""
from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
import textwrap
import time
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation

LOGGER = logging.getLogger(__name__)


def _render_pdf_to_pngs(pdf_path: Path, out_dir: Path, url_prefix: str, ver: int) -> list[str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("slide_*.png"):
        old.unlink(missing_ok=True)

    urls: list[str] = []
    doc = fitz.open(str(pdf_path))
    try:
        mat = fitz.Matrix(1.8, 1.8)
        for i, page in enumerate(doc, 1):
            pix = page.get_pixmap(matrix=mat, alpha=False)
            fname = f"slide_{i:02d}.png"
            pix.save(str(out_dir / fname))
            urls.append(f"{url_prefix}/{fname}?v={ver}")
    finally:
        doc.close()
    return urls


def _render_pptx_fallback_pngs(
    pptx_path: Path,
    out_dir: Path,
    url_prefix: str,
    group_name: str,
    lead_entity: str,
    ver: int,
) -> list[str]:
    """Fallback renderer when LibreOffice is unavailable: extracts slide title & bullets into clean 16:9 PNGs."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("slide_*.png"):
        old.unlink(missing_ok=True)

    prs = Presentation(str(pptx_path))
    urls: list[str] = []
    W, H = 1600, 900
    try:
        font_title = ImageFont.truetype("arialbd.ttf", 52)
        font_body = ImageFont.truetype("arial.ttf", 30)
        font_meta = ImageFont.truetype("arialbd.ttf", 22)
    except OSError:
        font_title = ImageFont.load_default()
        font_body = ImageFont.load_default()
        font_meta = ImageFont.load_default()

    for idx, slide in enumerate(prs.slides, 1):
        img = Image.new("RGB", (W, H), "#0B1220")
        draw = ImageDraw.Draw(img)
        draw.rectangle([0, 0, W, 14], fill="#1E40AF")
        draw.rectangle([48, 48, W - 48, H - 48], fill="#131C31", outline="#334155", width=2)
        draw.text((88, 76), f"{group_name.upper()}  •  LEAD: {lead_entity.upper()}", fill="#F59E0B", font=font_meta)
        draw.text((W - 220, 76), f"SLIDE {idx:02d} / {len(prs.slides):02d}", fill="#94A3B8", font=font_meta)

        texts: list[str] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t:
                    texts.append(t)

        title = texts[0].splitlines()[0] if texts else f"{group_name} — Slide {idx}"
        y = 148
        for line in textwrap.wrap(title, width=44)[:2]:
            draw.text((88, y), line, fill="#F8FAFC", font=font_title)
            y += 66
        draw.line([(88, y + 10), (W - 88, y + 10)], fill="#1E40AF", width=3)
        y += 40

        body_blocks = texts[1:] if len(texts) > 1 else ["Presentation slide converted for auditorium display."]
        for block in body_blocks[:8]:
            for raw_line in block.splitlines():
                raw_line = raw_line.strip()
                if not raw_line:
                    continue
                for wrapped in textwrap.wrap(raw_line, width=78):
                    if y > H - 100:
                        break
                    draw.text((96, y), wrapped, fill="#E2E8F0", font=font_body)
                    y += 42
                y += 8

        fname = f"slide_{idx:02d}.png"
        img.save(str(out_dir / fname), format="PNG")
        urls.append(f"{url_prefix}/{fname}?v={ver}")

    return urls


def process_uploaded_presentation(
    file_bytes: bytes,
    filename: str,
    upload_dir: Path,
    slides_dir: Path,
    url_prefix: str,
    group_name: str,
    lead_entity: str,
) -> tuple[str, Path, list[str]]:
    """Save original file and convert PDF/PPTX into ordered PNG slide images."""
    upload_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(filename).suffix.lower()
    if ext not in (".pdf", ".pptx", ".ppt"):
        raise ValueError("Only .pdf, .pptx, and .ppt files are supported.")

    ver = int(time.time())
    orig_path = upload_dir / f"presentation{ext}"
    orig_path.write_bytes(file_bytes)

    if ext == ".pdf":
        urls = _render_pdf_to_pngs(orig_path, slides_dir, url_prefix, ver)
        return "pdf", orig_path, urls

    # Try LibreOffice headless conversion first if installed
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if soffice:
        try:
            with tempfile.TemporaryDirectory() as tmp:
                subprocess.run(
                    [soffice, "--headless", "--convert-to", "pdf", "--outdir", tmp, str(orig_path)],
                    check=True,
                    timeout=90,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                )
                pdf_out = Path(tmp) / "presentation.pdf"
                if pdf_out.exists():
                    urls = _render_pdf_to_pngs(pdf_out, slides_dir, url_prefix, ver)
                    return ext.lstrip("."), orig_path, urls
        except Exception as exc:
            LOGGER.warning("LibreOffice conversion failed, using fallback renderer: %s", exc)

    if ext == ".ppt":
        raise ValueError("Legacy .ppt conversion requires LibreOffice; please save as .pptx or .pdf and upload.")

    urls = _render_pptx_fallback_pngs(orig_path, slides_dir, url_prefix, group_name, lead_entity, ver)
    return "pptx", orig_path, urls
