"""VSK PLAY — Roundtable 2.0 Presentation Upload, PDF/PPTX Conversion & Slide Image Cache."""
from __future__ import annotations

import io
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
from pptx.enum.dml import MSO_FILL
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.enum.text import PP_ALIGN

LOGGER = logging.getLogger(__name__)

_FONT_CANDIDATES_REG = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "arial.ttf",
]
_FONT_CANDIDATES_BOLD = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "arialbd.ttf",
]


def _pick_font_path(bold: bool = False) -> str | None:
    for p in (_FONT_CANDIDATES_BOLD if bold else _FONT_CANDIDATES_REG):
        if Path(p).exists():
            return p
    return None


def _get_font(size_px: int, bold: bool = False, cache: dict | None = None):
    sz = max(10, min(220, int(size_px)))
    key = (bold, sz)
    if cache is not None and key in cache:
        return cache[key]
    fp = _pick_font_path(bold) or _pick_font_path(not bold)
    try:
        font = ImageFont.truetype(fp, sz) if fp else ImageFont.load_default()
    except OSError:
        font = ImageFont.load_default()
    if cache is not None:
        cache[key] = font
    return font


def _rgb_tuple(color_obj) -> tuple[int, int, int] | None:
    try:
        if color_obj and color_obj.type is not None and getattr(color_obj, "rgb", None):
            rgb = color_obj.rgb
            return (rgb[0], rgb[1], rgb[2])
    except Exception:
        pass
    return None


def _is_dark(rgb: tuple[int, int, int]) -> bool:
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) < 140


def _clear_old_slides(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    for pat in ("slide_*.png", "slide_*.webp"):
        for old in out_dir.glob(pat):
            old.unlink(missing_ok=True)


def _render_pdf_to_pngs(pdf_path: Path, out_dir: Path, url_prefix: str, ver: int) -> list[str]:
    _clear_old_slides(out_dir)

    urls: list[str] = []
    doc = fitz.open(str(pdf_path))
    try:
        for i, page in enumerate(doc, 1):
            # Target >=2400px width for razor-sharp 1080p/4K auditorium LED display
            zoom = max(2.5, min(4.0, 2400.0 / max(1.0, float(page.rect.width))))
            pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
            im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            fname = f"slide_{i:02d}.webp"
            im.save(str(out_dir / fname), format="WEBP", quality=94, method=4)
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
    """Visual PPTX-to-WebP renderer using python-pptx + Pillow when LibreOffice is unavailable."""
    _clear_old_slides(out_dir)

    prs = Presentation(str(pptx_path))
    sw_emu = float(prs.slide_width or 12192000)
    sh_emu = float(prs.slide_height or 6858000)
    W = 1600
    H = max(600, min(1400, int(round(W * (sh_emu / sw_emu)))))
    scale_x = W / sw_emu
    scale_y = H / sh_emu
    # 1 pt = 12700 EMU
    pt_to_px = 12700.0 * scale_y
    font_cache: dict = {}
    urls: list[str] = []

    def _slide_bg_rgb(slide) -> tuple[int, int, int]:
        layout = getattr(slide, "slide_layout", None)
        master = getattr(layout, "slide_master", None) if layout else getattr(slide, "slide_master", None)
        for src in (slide, layout, master):
            if not src:
                continue
            try:
                fill = src.background.fill
                if fill.type == MSO_FILL.SOLID:
                    rgb = _rgb_tuple(fill.fore_color)
                    if rgb:
                        return rgb
            except Exception:
                pass
        return (255, 255, 255)

    def _apply_bg_image(img: Image.Image, slide) -> None:
        layout = getattr(slide, "slide_layout", None)
        master = getattr(layout, "slide_master", None) if layout else getattr(slide, "slide_master", None)
        r_ns = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed"
        a_ns = "{http://schemas.openxmlformats.org/drawingml/2006/main}blip"
        for src in (slide, layout, master):
            if not src:
                continue
            try:
                bg_el = getattr(src.background, "_element", None)
                if bg_el is None:
                    continue
                blip = bg_el.find(f".//{a_ns}")
                if blip is not None:
                    rid = blip.get(r_ns)
                    if rid and hasattr(src, "part"):
                        rel = src.part.related_part(rid)
                        pic = Image.open(io.BytesIO(rel.blob)).convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
                        img.paste(pic, (0, 0))
                        return
            except Exception:
                continue

    def _draw_shape(img: Image.Image, draw: ImageDraw.ImageDraw, shape, ox: float, oy: float, bg_rgb: tuple[int, int, int]) -> None:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            gx = ox + float(shape.left or 0)
            gy = oy + float(shape.top or 0)
            for child in shape.shapes:
                _draw_shape(img, draw, child, gx, gy, bg_rgb)
            return

        x = int(round((ox + float(shape.left or 0)) * scale_x))
        y = int(round((oy + float(shape.top or 0)) * scale_y))
        w = max(1, int(round(float(shape.width or 0) * scale_x)))
        h = max(1, int(round(float(shape.height or 0) * scale_y)))

        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            try:
                pic = Image.open(io.BytesIO(shape.image.blob))
                pic = pic.convert("RGBA") if pic.mode in ("RGBA", "LA", "P") else pic.convert("RGB")
                pic = pic.resize((w, h), Image.Resampling.LANCZOS)
                if pic.mode == "RGBA":
                    img.paste(pic, (x, y), pic)
                else:
                    img.paste(pic, (x, y))
            except Exception:
                pass
            return

        shape_fill_rgb = None
        try:
            if hasattr(shape, "fill") and shape.fill.type == MSO_FILL.SOLID:
                shape_fill_rgb = _rgb_tuple(shape.fill.fore_color)
                if shape_fill_rgb:
                    draw.rectangle([x, y, x + w, y + h], fill=shape_fill_rgb)
        except Exception:
            pass

        if getattr(shape, "has_text_frame", False):
            local_bg = shape_fill_rgb or bg_rgb
            default_fg = (248, 250, 252) if _is_dark(local_bg) else (24, 34, 53)
            cy = y + 4
            for para in shape.text_frame.paragraphs:
                txt = (para.text or "").strip()
                if not txt:
                    cy += 12
                    continue
                first_run = para.runs[0] if para.runs else None
                font_pt = None
                is_bold = False
                fg = None
                if first_run is not None:
                    if first_run.font.size:
                        font_pt = first_run.font.size.pt
                    is_bold = bool(first_run.font.bold)
                    fg = _rgb_tuple(first_run.font.color)
                if font_pt is None and para.font.size:
                    font_pt = para.font.size.pt
                if not is_bold and para.font.bold:
                    is_bold = True
                if fg is None:
                    fg = _rgb_tuple(para.font.color) or default_fg
                px_sz = int(round((font_pt or 18) * pt_to_px))
                font = _get_font(px_sz, bold=is_bold, cache=font_cache)
                max_w = max(40, w - 8)
                line_h = max(14, int(px_sz * 1.18))
                for raw_line in txt.splitlines():
                    words = raw_line.split()
                    wrapped_lines: list[str] = []
                    cur = ""
                    for word in words:
                        cand = f"{cur} {word}".strip()
                        if not cur or draw.textlength(cand, font=font) <= max_w:
                            cur = cand
                        else:
                            wrapped_lines.append(cur)
                            cur = word
                    if cur or not wrapped_lines:
                        wrapped_lines.append(cur)
                    for line in wrapped_lines:
                        if cy + line_h > y + h + 24 and cy > y + 10:
                            break
                        tx = x + 4
                        if para.alignment == PP_ALIGN.CENTER:
                            lw = draw.textlength(line, font=font)
                            tx = max(x, x + int((w - lw) / 2))
                        elif para.alignment == PP_ALIGN.RIGHT:
                            lw = draw.textlength(line, font=font)
                            tx = max(x, x + w - int(lw) - 4)
                        draw.text((tx, cy), line, fill=fg, font=font)
                        cy += line_h
                cy += max(4, int(px_sz * 0.2))

    for idx, slide in enumerate(prs.slides, 1):
        bg_rgb = _slide_bg_rgb(slide)
        img = Image.new("RGB", (W, H), bg_rgb)
        _apply_bg_image(img, slide)
        draw = ImageDraw.Draw(img)

        layout = getattr(slide, "slide_layout", None)
        master = getattr(layout, "slide_master", None) if layout else None
        for layer in (master, layout):
            if not layer:
                continue
            for sh in getattr(layer, "shapes", []):
                try:
                    if getattr(sh, "is_placeholder", False):
                        continue
                    _draw_shape(img, draw, sh, 0.0, 0.0, bg_rgb)
                except Exception:
                    continue

        for shape in slide.shapes:
            try:
                _draw_shape(img, draw, shape, 0.0, 0.0, bg_rgb)
            except Exception:
                continue

        fname = f"slide_{idx:02d}.webp"
        img.save(str(out_dir / fname), format="WEBP", quality=86, method=4)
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
                    [
                        soffice,
                        "--headless",
                        "--norestore",
                        "--nolockcheck",
                        f"-env:UserInstallation=file://{tmp}/lo_profile",
                        "--convert-to",
                        "pdf",
                        "--outdir",
                        tmp,
                        str(orig_path),
                    ],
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
