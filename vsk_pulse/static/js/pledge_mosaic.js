/**
 * VSK Pledge — Auditorium Adaptive Living Mosaic
 * Real DOM-based text measurement, sentence/word pagination, fair scheduler & FLIP motion.
 */

const TONES = ['ivory', 'blue', 'sage', 'mustard', 'terracotta', 'teal', 'navy'];
const ARRANGEMENTS = ['hero_4', 'duo_2', 'balanced_6', 'long_3'];
const SLOT_COUNTS = { solo_1: 1, pair_2: 2, hero_4: 5, duo_2: 4, balanced_6: 6, long_3: 3 };

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashTone(entityId) {
  let h = 0;
  for (let i = 0; i < entityId.length; i++) h = (h * 31 + entityId.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

/**
 * Off-screen DOM mirror used for exact font-metric measurement (zero guesswork).
 */
function getMeasureNode() {
  let el = document.getElementById('pl-dom-measurer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pl-dom-measurer';
    el.style.cssText = [
      'position:fixed',
      'left:-99999px',
      'top:-99999px',
      'visibility:hidden',
      'pointer-events:none',
      'font-family:var(--font-body)',
      'font-weight:500',
      'line-height:1.42',
      'white-space:pre-wrap',
      'overflow-wrap:anywhere',
      'word-break:break-word',
      'padding:0',
      'margin:0',
    ].join(';');
    document.body.appendChild(el);
  }
  return el;
}

function measureTextFits(text, widthPx, heightPx, fontSizePx) {
  const m = getMeasureNode();
  m.style.width = `${Math.max(80, Math.floor(widthPx))}px`;
  m.style.fontSize = `${fontSizePx}px`;
  m.textContent = text;
  return m.scrollHeight <= heightPx + 1 && m.scrollWidth <= widthPx + 1;
}

/**
 * Splits text at natural sentence or word boundaries so every page fits cleanly
 * inside (widthPx x heightPx) at fontSizePx without ever looping infinitely.
 */
function paginateText(text, widthPx, heightPx, fontSizePx) {
  const clean = (text || '').trim();
  if (!clean) return [''];
  if (measureTextFits(clean, widthPx, heightPx, fontSizePx)) return [clean];

  // Tokenize into paragraphs/words preserving newlines
  const tokens = clean.split(/(\s+)/);
  const pages = [];
  let idx = 0;

  while (idx < tokens.length) {
    let lo = idx + 1;
    let hi = tokens.length;
    let best = idx + 1;

    // Binary search largest prefix that fits
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cand = tokens.slice(idx, mid).join('').trim();
      if (!cand || measureTextFits(cand, widthPx, heightPx, fontSizePx)) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    let chunk = tokens.slice(idx, best).join('').trim();
    // If even a single unbroken long token doesn't fit, slice characters safely
    if (!chunk || !measureTextFits(chunk, widthPx, heightPx, fontSizePx)) {
      const rawTok = tokens[idx] || '';
      let cLo = 1;
      let cHi = rawTok.length;
      let cBest = Math.min(rawTok.length, 16);
      while (cLo <= cHi) {
        const cMid = (cLo + cHi) >> 1;
        if (measureTextFits(rawTok.slice(0, cMid), widthPx, heightPx, fontSizePx)) {
          cBest = cMid;
          cLo = cMid + 1;
        } else {
          cHi = cMid - 1;
        }
      }
      chunk = rawTok.slice(0, Math.max(1, cBest));
      const rest = rawTok.slice(chunk.length);
      if (rest) {
        tokens.splice(idx, 1, chunk, rest);
      }
      best = idx + 1;
    }

    if (chunk) pages.push(chunk);
    idx = Math.max(best, idx + 1);
    while (idx < tokens.length && /^\s+$/.test(tokens[idx])) idx++;
  }

  return pages.length ? pages : [clean];
}

function fitPledgeToBox(text, widthPx, heightPx, isLargeSlot) {
  const vhScale = Math.max(0.76, Math.min(2.05, window.innerHeight / 1080));
  const maxFs = Math.round((isLargeSlot ? 42 : 31) * vhScale);
  const minFs = Math.round((isLargeSlot ? 20 : 16) * vhScale);

  // Try descending font sizes until entire pledge fits on 1 page
  for (let fs = maxFs; fs >= minFs; fs -= 1.5) {
    if (measureTextFits(text, widthPx, heightPx, fs)) {
      return { fontSize: fs, pages: [text] };
    }
  }
  // Paginate at comfortable readable size
  const pageFs = Math.max(minFs, Math.round((isLargeSlot ? 24 : 18) * vhScale));
  const pages = paginateText(text, widthPx, heightPx, pageFs);
  return { fontSize: pageFs, pages };
}

export function createMosaicController(root, ctx) {
  const engine = {
    arrangement: 'hero_4',
    arrangementOverride: null,
    activeTiles: [], // [{ entityId, entityName, tone, pledge, indexInEntity, totalInEntity, pageIdx, pages, fontSize }]
    entityCursor: new Map(), // entityId -> next pledge index
    entityLastShown: new Map(), // entityId -> timestamp
    pledgeShownCounts: new Map(), // pledgeId -> count
    highlightEntities: new Set(),
    timer: null,
    tickInt: null,
    strokeTimers: [],
    resizeObs: null,
    destroyed: false,
  };

  function pickArrangement(collections) {
    if (engine.arrangementOverride) return engine.arrangementOverride;
    if (!collections.length) return 'hero_4';
    const sample = collections.slice(0, 6).map((c) => {
      const cur = engine.entityCursor.get(c.entityId) || 0;
      const p = c.pledges[cur % c.pledges.length];
      return p ? p.pledgeText.length : 0;
    });
    const avgLen = sample.reduce((a, b) => a + b, 0) / Math.max(1, sample.length);
    const maxLen = Math.max(0, ...sample);

    if (collections.length === 1) return 'solo_1';
    if (collections.length === 2) return 'pair_2';
    if (collections.length <= 3 || maxLen > 700 || avgLen > 480) return 'long_3';
    if (avgLen < 140 && collections.length >= 6) return 'balanced_6';
    if (avgLen > 280) return 'duo_2';
    return 'hero_4';
  }

  function pickNextBatch(snap) {
    const cols = (snap?.collections || []).filter((c) => c.pledges && c.pledges.length > 0);
    if (!cols.length) return { arr: 'hero_4', items: [] };

    // Sort entities fairly: prioritize entities with unshown pledges, then least recently shown
    const scored = cols.map((c) => {
      const unshown = c.pledges.filter((p) => (engine.pledgeShownCounts.get(p.id) || p.displayCount || 0) === 0).length;
      const lastAt = engine.entityLastShown.get(c.entityId) || 0;
      return { col: c, unshown, lastAt };
    });
    scored.sort((a, b) => {
      if ((a.unshown > 0) !== (b.unshown > 0)) return a.unshown > 0 ? -1 : 1;
      if (a.lastAt !== b.lastAt) return a.lastAt - b.lastAt;
      return b.unshown - a.unshown;
    });

    const arr = pickArrangement(scored.map((s) => s.col));
    const maxSlots = Math.min(SLOT_COUNTS[arr] || 5, scored.length);
    const chosen = scored.slice(0, maxSlots);

    // Put longest pledge in slot 0 (which is the largest feature tile in hero_4 / duo_2)
    const items = chosen.map(({ col }) => {
      // Pick first unshown pledge in this entity, else round-robin cursor
      let idx = col.pledges.findIndex((p) => (engine.pledgeShownCounts.get(p.id) || p.displayCount || 0) === 0);
      if (idx === -1) {
        idx = (engine.entityCursor.get(col.entityId) || 0) % col.pledges.length;
      }
      engine.entityCursor.set(col.entityId, (idx + 1) % col.pledges.length);
      engine.entityLastShown.set(col.entityId, Date.now());
      const pledge = col.pledges[idx];
      return {
        entityId: col.entityId,
        entityName: col.entityName,
        tone: hashTone(col.entityId),
        pledge,
        indexInEntity: idx + 1,
        totalInEntity: col.pledges.length,
        pageIdx: 0,
        pages: [pledge.pledgeText],
        fontSize: 20,
      };
    });

    if (arr === 'hero_4' || arr === 'duo_2') {
      items.sort((a, b) => b.pledge.pledgeText.length - a.pledge.pledgeText.length);
    }

    return { arr, items };
  }

  function measureAndFitAll(stageEl) {
    if (!stageEl) return;
    const tileEls = stageEl.querySelectorAll('.pl-tile');
    tileEls.forEach((tileEl, idx) => {
      const item = engine.activeTiles[idx];
      if (!item) return;
      const bodyEl = tileEl.querySelector('.pl-tile-body');
      const textEl = tileEl.querySelector('.pl-tile-text');
      if (!bodyEl || !textEl) return;

      const rect = bodyEl.getBoundingClientRect();
      const availW = Math.max(120, rect.width - 4);
      const availH = Math.max(140, rect.height > 40 ? rect.height - 4 : window.innerHeight * 0.45);
      const isLarge = engine.arrangement === 'solo_1' ||
        engine.arrangement === 'pair_2' ||
        (engine.arrangement === 'hero_4' && idx === 0) ||
        (engine.arrangement === 'duo_2' && idx < 2) ||
        engine.arrangement === 'long_3';

      const fit = fitPledgeToBox(item.pledge.pledgeText, availW, availH, isLarge);
      item.pages = fit.pages;
      item.fontSize = fit.fontSize;
      if (item.pageIdx >= item.pages.length) item.pageIdx = 0;

      textEl.style.fontSize = `${item.fontSize}px`;
      textEl.textContent = item.pages[item.pageIdx] || '';

      const pageBadge = tileEl.querySelector('.pl-tile-page');
      if (pageBadge) {
        pageBadge.textContent = item.pages.length > 1 ? `Part ${item.pageIdx + 1}/${item.pages.length}` : '';
        pageBadge.style.display = item.pages.length > 1 ? 'inline' : 'none';
      }
    });
  }

  function renderMosaic(snap, connected) {
    if (engine.destroyed) return;
    const stats = snap?.stats || {};
    const stageEl = root.querySelector('.pl-mosaic-stage');

    // FLIP: capture previous tile rects by entityId
    const prevRects = new Map();
    if (stageEl) {
      stageEl.querySelectorAll('.pl-tile[data-entity-id]').forEach((el) => {
        prevRects.set(el.dataset.entityId, el.getBoundingClientRect());
      });
    }

    const tilesHtml = engine.activeTiles.length ? engine.activeTiles.map((t, idx) => {
      const isHi = engine.highlightEntities.has(t.entityId);
      const tone = engine.arrangement === 'hero_4'
        ? (['teal', 'mustard', 'blue', 'terracotta', 'sage'][idx] || t.tone)
        : t.tone;
      return `
        <article class="pl-tile tone-${tone} ${isHi ? 'is-highlight' : ''}" data-entity-id="${esc(t.entityId)}">
          <svg class="pl-tile-stroke-svg" aria-hidden="true">
            <rect class="pl-tile-stroke-rect" pathLength="100"/>
          </svg>
          <div class="pl-tile-deco" aria-hidden="true"></div>
          <header class="pl-tile-head">
            <div class="pl-tile-entity">${esc(t.entityName)}</div>
          </header>
          <div class="pl-tile-body">
            <p class="pl-tile-text" style="font-size:${t.fontSize}px">“${esc(t.pages[t.pageIdx] || t.pledge.pledgeText)}”</p>
          </div>
          <footer class="pl-tile-footer">
            <span class="num">${t.indexInEntity} of ${t.totalInEntity} commitments</span>
            <span class="pl-tile-page num" style="display:${t.pages.length > 1 ? 'inline' : 'none'}">
              ${t.pages.length > 1 ? `Part ${t.pageIdx + 1}/${t.pages.length}` : ''}
            </span>
          </footer>
        </article>
      `;
    }).join('') : `
      <div style="grid-column:1/-1;display:grid;place-items:center;text-align:center;padding:40px">
        <div>
          <div style="font-size:14px;font-weight:800;color:var(--pl-teal);letter-spacing:0.1em;text-transform:uppercase;margin-bottom:8px">Live Collective Mosaic</div>
          <h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:clamp(28px,3vw,46px);color:var(--pl-navy)">Awaiting First Commitments…</h2>
          <p style="margin:0;color:var(--pl-ink-soft);font-size:clamp(15px,1.2vw,22px)">Pledges submitted by delegates will appear here automatically.</p>
        </div>
      </div>
    `;

    root.innerHTML = `
      <div class="pl-mosaic-screen">
        <div style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0" aria-hidden="true">
          <svg class="pl-mosaic-bg-arc" style="top:-120px;right:-120px;width:420px;height:420px" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="90" fill="none" stroke="#EBC568" stroke-width="18"/>
          </svg>
        </div>
        <header class="pl-mosaic-header">
          <div class="pl-mosaic-brand">
            <img src="/static/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:clamp(40px,4.5vh,62px);width:auto;object-fit:contain;border-radius:99px;background:#FFF;padding:3px 12px;border:1px solid var(--pl-line)">
            <div class="pl-mosaic-title-block">
              <h1>Together, <em style="font-style:italic;color:var(--pl-teal)">we transform.</em></h1>
              <p>VSK Pledge · Our Collective Promise</p>
            </div>
          </div>
          <div class="pl-mosaic-meta-right">
            <strong>National Consultation 3.0</strong>
            <span>Guwahati | 18–19 December 2026</span>
          </div>
        </header>

        <main class="pl-mosaic-stage arr-${engine.arrangement}">
          ${tilesHtml}
        </main>

        <footer class="pl-mosaic-footer">
          <div>
            <span class="pl-live-dot ${connected ? '' : 'off'}"></span>
            <span>${snap?.paused ? 'Display Paused' : connected ? 'Live Mosaic Sync' : 'Reconnecting (Cached Mode)'}</span>
          </div>
          <div class="num" style="display:flex;gap:22px;color:var(--pl-navy)">
            <span><strong id="pl-total-pledges">${stats.approvedPledges || 0}</strong> Pledges Received</span>
            <span><strong id="pl-total-entities">${stats.participatingEntities || 0}</strong> / ${stats.totalEntities || 41} Participating Entities</span>
          </div>
          <div class="num" style="display:flex;align-items:center;gap:14px">
            <span id="pl-batch-timer" style="color:var(--pl-teal);font-weight:700"></span>
            <span>Every commitment matters.</span>
          </div>
        </footer>
      </div>
    `;

    const newStage = root.querySelector('.pl-mosaic-stage');
    measureAndFitAll(newStage);
    syncStrokeGeometry();

    // FLIP animate tiles that moved or entered
    if (newStage && prevRects.size) {
      newStage.querySelectorAll('.pl-tile[data-entity-id]').forEach((el) => {
        const prev = prevRects.get(el.dataset.entityId);
        const next = el.getBoundingClientRect();
        if (prev) {
          const dx = prev.left - next.left;
          const dy = prev.top - next.top;
          if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
            el.style.transition = 'none';
            el.style.transform = `translate(${dx}px, ${dy}px)`;
            requestAnimationFrame(() => {
              el.style.transition = 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)';
              el.style.transform = '';
            });
          }
        }
      });
    }

    if (engine.resizeObs) engine.resizeObs.disconnect();
    if (newStage && typeof ResizeObserver !== 'undefined') {
      engine.resizeObs = new ResizeObserver(() => measureAndFitAll(newStage));
      engine.resizeObs.observe(newStage);
    }
  }

  function syncStrokeGeometry() {
    root.querySelectorAll('.pl-tile').forEach((tileEl) => {
      const svg = tileEl.querySelector('.pl-tile-stroke-svg');
      const rect = tileEl.querySelector('.pl-tile-stroke-rect');
      if (!svg || !rect) return;
      const r = tileEl.getBoundingClientRect();
      const w = Math.max(40, Math.round(r.width));
      const h = Math.max(40, Math.round(r.height));
      const br = parseFloat(getComputedStyle(tileEl).borderTopLeftRadius) || 20;
      const pad = 1.5;
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      rect.setAttribute('x', String(pad));
      rect.setAttribute('y', String(pad));
      rect.setAttribute('width', String(Math.max(10, w - pad * 2)));
      rect.setAttribute('height', String(Math.max(10, h - pad * 2)));
      rect.setAttribute('rx', String(Math.max(4, br - pad)));
      rect.setAttribute('ry', String(Math.max(4, br - pad)));
    });
  }

  function scheduleNextTick(snap) {
    clearTimeout(engine.timer);
    clearInterval(engine.tickInt);
    engine.strokeTimers.forEach((id) => clearTimeout(id));
    engine.strokeTimers = [];
    if (engine.destroyed || snap?.paused) return;

    syncStrokeGeometry();

    const wpm = Number(snap?.readingWpm || 150);
    const minDur = Number(snap?.minDurationS || 8);
    const tiles = Array.from(root.querySelectorAll('.pl-tile'));
    const cardDurs = engine.activeTiles.map((t) => {
      const words = (t.pages[t.pageIdx] || '').trim().split(/\s+/).filter(Boolean).length;
      return Math.max(3000, Math.round((words / (wpm / 60)) * 1000) + 1200);
    });
    const totalMs = Math.max(minDur * 1000, cardDurs.reduce((a, b) => a + b, 0));

    // Sequential per-card border stroke animation (strictly one card after another)
    let offsetMs = 0;
    tiles.forEach((tileEl, idx) => {
      const rect = tileEl.querySelector('.pl-tile-stroke-rect');
      const dur = cardDurs[idx] || 3500;
      if (rect) {
        rect.style.transition = 'none';
        rect.style.strokeDashoffset = '100';
        const tid = setTimeout(() => {
          if (engine.destroyed || ctx.snap?.paused) return;
          rect.getBoundingClientRect();
          rect.style.transition = `stroke-dashoffset ${dur}ms linear`;
          rect.style.strokeDashoffset = '0';
        }, offsetMs + 50);
        engine.strokeTimers.push(tid);
      }
      offsetMs += dur;
    });

    // Live batch countdown timer in footer
    let remSec = Math.ceil(totalMs / 1000);
    const timerEl = root.querySelector('#pl-batch-timer');
    if (timerEl) timerEl.textContent = `Next in ${remSec}s`;
    clearInterval(engine.tickInt);
    engine.tickInt = setInterval(() => {
      if (engine.destroyed || ctx.snap?.paused) return;
      remSec = Math.max(0, remSec - 1);
      const el = root.querySelector('#pl-batch-timer');
      if (el) el.textContent = remSec > 0 ? `Next in ${remSec}s` : '';
    }, 1000);

    engine.timer = setTimeout(() => {
      if (engine.destroyed || ctx.snap?.paused) return;
      // Check if any active tile still has remaining pages
      let anyPaged = false;
      engine.activeTiles.forEach((t) => {
        if (t.pageIdx + 1 < t.pages.length) {
          t.pageIdx += 1;
          anyPaged = true;
        }
      });
      if (anyPaged) {
        renderMosaic(ctx.snap, ctx.connected);
        scheduleNextTick(ctx.snap);
        return;
      }

      // Mark completed pledges as displayed on server (fire-and-forget)
      const shownIds = engine.activeTiles.map((t) => t.pledge.id);
      shownIds.forEach((id) => engine.pledgeShownCounts.set(id, (engine.pledgeShownCounts.get(id) || 0) + 1));
      if (shownIds.length && ctx.code) {
        fetch(`/api/pledge/sessions/${encodeURIComponent(ctx.code)}/displayed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pledgeIds: shownIds }),
        }).catch(() => {});
      }

      advanceBatch(ctx.snap);
    }, totalMs);
  }

  async function advanceBatch(snap) {
    await document.fonts?.ready;
    const { arr, items } = pickNextBatch(snap);
    engine.arrangement = arr;
    engine.activeTiles = items;
    renderMosaic(snap, ctx.connected);
    scheduleNextTick(snap);
  }

  return {
    async onSnapshot(snap) {
      await document.fonts?.ready;
      if (!engine.activeTiles.length) {
        const { arr, items } = pickNextBatch(snap);
        engine.arrangement = arr;
        engine.activeTiles = items;
        renderMosaic(snap, ctx.connected);
        scheduleNextTick(snap);
      } else {
        // Batch already playing: update footer stats in-place so we never wipe active stroke animations
        const st = snap.stats || {};
        const tp = root.querySelector('#pl-total-pledges');
        const te = root.querySelector('#pl-total-entities');
        if (tp) tp.textContent = String(st.approvedPledges || 0);
        if (te) te.textContent = String(st.participatingEntities || 0);
        if (!engine.timer) scheduleNextTick(snap);
      }
    },
    onNewPledge(pledge) {
      if (pledge.moderationStatus !== 'approved') return;
      const existingTile = engine.activeTiles.find((t) => t.entityId === pledge.entityId);
      if (existingTile) {
        engine.highlightEntities.add(pledge.entityId);
        setTimeout(() => engine.highlightEntities.delete(pledge.entityId), 3500);
        renderMosaic(ctx.snap, ctx.connected);
      } else if (engine.activeTiles.length < (SLOT_COUNTS[engine.arrangement] || 5)) {
        engine.highlightEntities.add(pledge.entityId);
        setTimeout(() => engine.highlightEntities.delete(pledge.entityId), 3500);
        advanceBatch(ctx.snap);
      }
    },
    onCommand(cmd) {
      if (cmd === 'next_arrangement') {
        const idx = ARRANGEMENTS.indexOf(engine.arrangement);
        engine.arrangementOverride = ARRANGEMENTS[(idx + 1) % ARRANGEMENTS.length];
        advanceBatch(ctx.snap);
        engine.arrangementOverride = null;
      } else if (cmd === 'fullscreen') {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
      } else if (cmd === 'pause' || cmd === 'resume') {
        renderMosaic(ctx.snap, ctx.connected);
        if (cmd === 'resume') scheduleNextTick(ctx.snap);
      }
    },
    destroy() {
      engine.destroyed = true;
      clearTimeout(engine.timer);
      clearInterval(engine.tickInt);
      engine.strokeTimers.forEach((id) => clearTimeout(id));
      engine.strokeTimers = [];
      if (engine.resizeObs) engine.resizeObs.disconnect();
    },
  };
}
