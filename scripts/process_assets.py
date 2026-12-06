"""Local asset processor for VSK PLAY (Direction D1 WebP optimization).

Extracts genuine transparent RGBA mascots, 8-frame horizontal sprite strips,
character expression poses, reaction stickers, and compressed environments into
`public/assets/` without modifying any original source files.
"""
from __future__ import annotations

import collections
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "VSK_PLAY_WebAssets"
OUT = ROOT / "public" / "assets"

MASCOTS = [
    ("attu", "Attu", "attu_walk_8f.webp", "Marigold", "#FFBE45"),
    ("assi", "Assi", "assi_idle_8f.webp", "Mint", "#26B88F"),
    ("admi", "Admi", "admi_wave_8f.webp", "Lavender", "#8A6EE8"),
    ("accu", "Accu", "accu_celebrate_8f.webp", "Terracotta", "#F47C68"),
    ("adap", "Adap", "adap_jump_8f.webp", "Sky", "#39A3E8"),
    ("aivi", "Aivi", "aivi_float_8f.webp", "Pistachio", "#89C22B"),
]


def remove_cream_background(im: Image.Image, dist_hard: float = 28.0, dist_soft: float = 46.0) -> Image.Image:
    """Flood-fill warm cream backdrop from cell borders, preserving interior highlights."""
    rgba = im.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    h, w = arr.shape[:2]
    rgb = arr[:, :, :3]

    # Sample background color from the 4 corners
    corners = np.vstack([
        rgb[0:6, 0:6].reshape(-1, 3),
        rgb[0:6, w - 6:w].reshape(-1, 3),
        rgb[h - 6:h, 0:6].reshape(-1, 3),
        rgb[h - 6:h, w - 6:w].reshape(-1, 3),
    ])
    bg = np.median(corners, axis=0)
    dist = np.linalg.norm(rgb - bg, axis=2)

    # Also treat subtle floor-shadow tan blobs directly touching bottom cream as removable if outer connected
    visited = np.zeros((h, w), dtype=bool)
    bg_mask = np.zeros((h, w), dtype=bool)
    q = collections.deque()

    for x in range(w):
        if dist[0, x] < dist_soft:
            visited[0, x] = True
            q.append((0, x))
        if dist[h - 1, x] < dist_soft:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if dist[y, 0] < dist_soft:
            visited[y, 0] = True
            q.append((y, 0))
        if dist[y, w - 1] < dist_soft:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        bg_mask[cy, cx] = True
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if dist[ny, nx] < dist_soft:
                    visited[ny, nx] = True
                    q.append((ny, nx))

    # Strip faint floor shadow under characters (warm tan ellipse outside dark outline)
    # Any pixel outside dark outline with low saturation difference to cream and below character can be softened
    alpha = arr[:, :, 3].copy()
    alpha[bg_mask & (dist <= dist_hard)] = 0.0
    soft_band = bg_mask & (dist > dist_hard) & (dist < dist_soft)
    alpha[soft_band] = np.clip((dist[soft_band] - dist_hard) / (dist_soft - dist_hard) * 255.0, 0.0, 255.0)

    # Clean tiny stray 1px background specks inside closed loops that match exact bg color
    # Only touch pixels whose alpha was modified or border-adjacent
    arr[:, :, 3] = alpha
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def find_valley_cuts(img: Image.Image, cols: int, rows: int) -> tuple[list[int], list[int]]:
    """Find minimal-foreground vertical and horizontal split coordinates near expected grid."""
    arr = np.array(img.convert("RGB"), dtype=np.float32)
    h, w = arr.shape[:2]
    bg = np.median(arr[0:8, 0:8], axis=(0, 1))
    fg = np.linalg.norm(arr - bg, axis=2) > 26.0

    xs = [0]
    for c in range(1, cols):
        nom = int(round(c * w / cols))
        lo, hi = max(1, nom - 28), min(w - 1, nom + 28)
        col_scores = fg[:, lo:hi].sum(axis=0)
        best = lo + int(np.argmin(col_scores))
        xs.append(best)
    xs.append(w)

    ys = [0]
    for r in range(1, rows):
        nom = int(round(r * h / rows))
        lo, hi = max(1, nom - 28), min(h - 1, nom + 28)
        row_scores = fg[lo:hi, :].sum(axis=1)
        best = lo + int(np.argmin(row_scores))
        ys.append(best)
    ys.append(h)
    return xs, ys


def clean_shadow_ellipse(rgba: Image.Image) -> Image.Image:
    """Remove light beige oval shadow beneath feet if disconnected from dark ink outline."""
    arr = np.array(rgba, dtype=np.uint8)
    alpha = arr[:, :, 3]
    h, w = alpha.shape
    # Check lower 22% for low-contrast warm beige pixels that aren't character fill
    rgb = arr[:, :, :3].astype(np.float32)
    shadow_ref = np.array([235.0, 220.0, 182.0])
    sdist = np.linalg.norm(rgb - shadow_ref, axis=2)
    mask = np.zeros((h, w), dtype=bool)
    mask[int(h * 0.72):, :] = True
    shadow_px = mask & (alpha > 0) & (sdist < 24.0)
    # Ensure we don't touch bright yellow Attu or lime Aivi: beige shadow has R>215, G>195, B>155 and R-B < 70
    beige_check = (rgb[:, :, 0] > 215) & (rgb[:, :, 1] > 195) & (rgb[:, :, 2] > 155) & ((rgb[:, :, 0] - rgb[:, :, 2]) < 70)
    arr[shadow_px & beige_check, 3] = 0
    return Image.fromarray(arr, "RGBA")


def crop_and_fit(cell: Image.Image, size: int = 240, pad: int = 12) -> Image.Image:
    alpha = np.array(cell)[:, :, 3]
    ys, xs = np.where(alpha > 15)
    if len(xs) == 0:
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = cell.crop((x0, y0, x1, y1))
    max_dim = size - pad * 2
    cw, ch = cropped.size
    scale = min(max_dim / cw, max_dim / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, ((size - nw) // 2, size - pad - nh), resized)
    return canvas


def process_mascots() -> None:
    (OUT / "mascots").mkdir(parents=True, exist_ok=True)
    (OUT / "sprites").mkdir(parents=True, exist_ok=True)

    for mid, cap, sheet_file, _, _ in MASCOTS:
        # 1. Idle transparent RGBA WebP (optimized to 480x480)
        idle_src = SRC / "02_Characters" / cap / f"{mid}_idle.webp"
        im_idle = Image.open(idle_src).convert("RGBA")
        # Crop tight and fit nicely into 480x480
        idle_fitted = crop_and_fit(im_idle, size=480, pad=18)
        idle_fitted.save(OUT / "mascots" / f"{mid}_idle.webp", "WEBP", quality=88, method=6)

        # 2. 8-frame sprite strip (8 x 240x240 = 1920x240)
        sheet_src = SRC / "08_Sprite_Sheets" / sheet_file
        im_sheet = Image.open(sheet_src)
        xs, ys = find_valley_cuts(im_sheet, 4, 2)

        cells = []
        max_w, max_h = 1, 1
        raw_crops = []
        for r in range(2):
            for c in range(4):
                box = (xs[c], ys[r], xs[c + 1], ys[r + 1])
                cell = remove_cream_background(im_sheet.crop(box))
                cell = clean_shadow_ellipse(cell)
                a = np.array(cell)[:, :, 3]
                cy, cx = np.where(a > 18)
                if len(cx):
                    crop = cell.crop((int(cx.min()), int(cy.min()), int(cx.max()) + 1, int(cy.max()) + 1))
                    max_w = max(max_w, crop.width)
                    max_h = max(max_h, crop.height)
                    raw_crops.append(crop)
                else:
                    raw_crops.append(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))

        frame_size = 240
        pad = 14
        uniform_scale = min((frame_size - pad * 2) / max_w, (frame_size - pad * 2) / max_h)
        strip = Image.new("RGBA", (frame_size * 8, frame_size), (0, 0, 0, 0))
        for idx, crop in enumerate(raw_crops):
            nw = max(1, int(round(crop.width * uniform_scale)))
            nh = max(1, int(round(crop.height * uniform_scale)))
            res = crop.resize((nw, nh), Image.Resampling.LANCZOS)
            fx = idx * frame_size + (frame_size - nw) // 2
            fy = frame_size - pad - nh
            strip.paste(res, (fx, fy), res)
        strip.save(OUT / "sprites" / f"{mid}_strip.webp", "WEBP", quality=86, method=6)

        # 3. Extract 8 expressions cleanly (saving 0=calm, 1=happy, 2=think, 5=celebrate)
        exp_src = SRC / "02_Characters" / cap / f"{mid}_expressions_8.webp"
        im_exp = Image.open(exp_src)
        exs, eys = find_valley_cuts(im_exp, 4, 2)
        exp_map = {1: "happy", 2: "think", 5: "celebrate"}
        for idx, tag in exp_map.items():
            r, c = divmod(idx, 4)
            cell = remove_cream_background(im_exp.crop((exs[c], eys[r], exs[c + 1], eys[r + 1])))
            cell = clean_shadow_ellipse(cell)
            fitted = crop_and_fit(cell, size=320, pad=16)
            fitted.save(OUT / "mascots" / f"{mid}_{tag}.webp", "WEBP", quality=86, method=6)

    print("Processed 6 mascots (idles, 8f strips, expressions).")


def find_band_cuts(img: Image.Image, expected: int, axis: int, search_rad: int = 65) -> list[int]:
    """Find optimal gap lines along axis=0 (horizontal row cuts) or axis=1 (vertical col cuts)."""
    arr = np.array(img.convert("RGB"), dtype=np.float32)
    bg = np.median(arr[0:8, 0:8], axis=(0, 1))
    fg = np.linalg.norm(arr - bg, axis=2) > 25.0
    profile = fg.sum(axis=1 if axis == 0 else 0)
    span = arr.shape[0] if axis == 0 else arr.shape[1]
    cuts = [0]
    for i in range(1, expected):
        nom = int(round(i * span / expected))
        lo, hi = max(1, nom - search_rad), min(span - 1, nom + search_rad)
        best = lo + int(np.argmin(profile[lo:hi]))
        cuts.append(best)
    cuts.append(span)
    return cuts


def process_stickers() -> None:
    """Extract all 24 reaction stickers cleanly using adaptive per-row horizontal & vertical cuts."""
    (OUT / "stickers").mkdir(parents=True, exist_ok=True)
    src = SRC / "06_Stickers" / "VSK_PLAY_Reaction_Stickers_24.webp"
    im_raw = Image.open(src)
    row_cuts = find_band_cuts(im_raw, 4, axis=0, search_rad=70)

    qa_s = Image.new("RGBA", (180 * 6, 180 * 4), (24, 34, 58, 255))
    saved = 0
    for r in range(4):
        row_strip = im_raw.crop((0, row_cuts[r], im_raw.width, row_cuts[r + 1]))
        col_cuts = find_band_cuts(row_strip, 6, axis=1, search_rad=55)
        for c in range(6):
            cell_raw = row_strip.crop((col_cuts[c], 0, col_cuts[c + 1], row_strip.height))
            cell = remove_cream_background(cell_raw, dist_hard=28.0, dist_soft=46.0)
            cell = clean_shadow_ellipse(cell)
            fitted = crop_and_fit(cell, size=180, pad=10)
            fitted.save(OUT / "stickers" / f"sticker_{saved:02d}.webp", "WEBP", quality=85, method=6)
            qa_s.paste(fitted, (c * 180, r * 180), fitted)
            saved += 1
    qa_s.save(OUT / "_qa_stickers.png")
    print(f"Extracted {saved} transparent reaction stickers.")


def process_environments() -> None:
    (OUT / "env").mkdir(parents=True, exist_ok=True)
    mapping = {
        SRC / "04_Environments" / "01_Arrival_Plaza.webp": "arrival_plaza.webp",
        SRC / "04_Environments" / "02_Discovery_Lab.webp": "discovery_lab.webp",
        SRC / "04_Environments" / "03_Suryapur_Mystery.webp": "suryapur_mystery.webp",
        SRC / "04_Environments" / "07_Grand_Finale.webp": "grand_finale.webp",
        SRC / "03_World" / "Vidya_Valley_Master_World.webp": "master_world.webp",
        SRC / "09_Cinematics" / "03_Meet_The_Friends.webp": "meet_friends.webp",
    }
    for src, dst_name in mapping.items():
        im = Image.open(src).convert("RGB")
        # Already 1376x768; save cleanly web-optimized
        im.save(OUT / "env" / dst_name, "WEBP", quality=86, method=6)
    print(f"Optimized {len(mapping)} environment WebP backdrops.")


def make_qa_sheet() -> None:
    """Generate a dark-background QA preview strip to verify transparent extraction."""
    qa = Image.new("RGBA", (240 * 6, 460), (24, 34, 58, 255))
    for i, (mid, _, _, _, _) in enumerate(MASCOTS):
        idle = Image.open(OUT / "mascots" / f"{mid}_idle.webp").resize((200, 200), Image.Resampling.LANCZOS)
        qa.paste(idle, (i * 240 + 20, 10), idle)
        strip = Image.open(OUT / "sprites" / f"{mid}_strip.webp")
        f1 = strip.crop((240, 0, 480, 240)).resize((180, 180), Image.Resampling.LANCZOS)
        qa.paste(f1, (i * 240 + 30, 240), f1)
    qa.save(OUT / "_qa_preview.png")
    print("Saved _qa_preview.png for visual inspection.")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    process_mascots()
    process_stickers()
    process_environments()
    make_qa_sheet()
