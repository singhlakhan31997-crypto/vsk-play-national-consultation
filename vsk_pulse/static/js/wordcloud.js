import { escapeHtml } from './api.js';

/**
 * Dense organic Mentimeter-style Unicode Word Cloud renderer.
 */
const PALETTE = ['#4057D6', '#137D5F', '#BD4533', '#B87A08', '#243047', '#553BB3', '#196FA8'];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function renderWordCloud(container, words = [], { large = false } = {}) {
  if (!container) return;
  if (!words.length) {
    container.innerHTML = `<div style="height:360px;display:grid;place-items:center;color:var(--ink-mut);font-weight:700">Waiting for words from participants…</div>`;
    return;
  }

  const rect = container.getBoundingClientRect();
  const W = Math.max(420, rect.width || (large ? 1020 : 720));
  const H = Math.max(360, rect.height || (large ? 420 : 340));
  container.style.height = `${H}px`;

  const maxCnt = Math.max(1, ...words.map((w) => w.count));
  const minCnt = Math.min(...words.map((w) => w.count));
  const placed = [];

  const sorted = [...words].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const minFont = large ? 18 : 14;
  const maxFont = large ? 72 : 48;

  const nodes = [];
  sorted.forEach((w, idx) => {
    const ratio = maxCnt === minCnt ? 1 : (w.count - minCnt) / (maxCnt - minCnt);
    const fontSize = Math.round(minFont + Math.pow(ratio, 0.78) * (maxFont - minFont));
    const h = hashStr(w.key);
    const isAscii = /^[\x20-\x7F]+$/.test(w.text);
    const vertical = idx >= 5 && isAscii && w.text.length <= 14 && (h % 5 === 0);

    const rawW = Math.min(W * 0.65, Math.max(44, w.text.length * fontSize * 0.57 + 12));
    const rawH = fontSize * 1.15;
    const boxW = vertical ? rawH : rawW;
    const boxH = vertical ? rawW : rawH;

    const startAngle = (h % 360) * (Math.PI / 180);
    let chosen = null;

    for (let step = 0; step < 520; step++) {
      const a = startAngle + step * 0.3;
      const rx = 6 + step * 1.35;
      const ry = 4 + step * 0.82;
      const cx = W / 2 + Math.cos(a) * rx;
      const cy = H / 2 + Math.sin(a) * ry;

      const left = cx - boxW / 2;
      const right = cx + boxW / 2;
      const top = cy - boxH / 2;
      const bottom = cy + boxH / 2;

      if (left < 8 || right > W - 8 || top < 8 || bottom > H - 8) continue;

      let collides = false;
      for (const p of placed) {
        if (!(right + 5 < p.left || left - 5 > p.right || bottom + 4 < p.top || top - 4 > p.bottom)) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        chosen = { cx, cy, left, right, top, bottom };
        break;
      }
    }

    if (chosen) {
      placed.push(chosen);
      const color = PALETTE[h % PALETTE.length];
      nodes.push(
        `<span class="wc-word ${vertical ? 'vertical' : ''}" style="left:${chosen.cx}px;top:${chosen.cy}px;font-size:${fontSize}px;color:${color}" title="${escapeHtml(w.text)} (${w.count})">${escapeHtml(w.text)}</span>`
      );
    }
  });

  container.innerHTML = nodes.join('');
}
