/**
 * Tactile game juice: confetti explosions, mobile haptics & toast notifications.
 */

const PALETTE = ['#FFBE45', '#26B88F', '#8A6EE8', '#F47C68', '#39A3E8', '#89C22B', '#4057D6'];

export function boom(x, y, count = 26) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.getElementById('fx-layer');
  if (!layer) return;
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('i');
    const size = 7 + (i % 5);
    piece.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${size}px;height:${size}px;border-radius:${i % 2 ? '50%' : '3px'};background:${PALETTE[i % PALETTE.length]};pointer-events:none;z-index:95;`;
    layer.appendChild(piece);
    const angle = Math.random() * Math.PI * 2;
    const dist = 65 + Math.random() * 155;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist + 75;
    piece.animate(
      [
        { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 680}deg) scale(0.5)`, opacity: 0 },
      ],
      { duration: 850 + Math.random() * 450, easing: 'cubic-bezier(.2,.85,.3,1)' }
    ).onfinish = () => piece.remove();
  }
}

export function celebrateScreen() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  boom(w * 0.25, h * 0.32, 28);
  setTimeout(() => boom(w * 0.75, h * 0.3, 28), 160);
  setTimeout(() => boom(w * 0.5, h * 0.24, 34), 320);
}

export function vibrate(pattern = 18) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}

let toastTimer;
export function toast(msg, ms = 3600) {
  const el = document.getElementById('toast-layer');
  if (!el) return;
  el.innerHTML = msg ? `<div class="toast-msg">${escapeHtml(msg)}</div>` : '';
  clearTimeout(toastTimer);
  if (msg) toastTimer = setTimeout(() => { el.innerHTML = ''; }, ms);
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}
