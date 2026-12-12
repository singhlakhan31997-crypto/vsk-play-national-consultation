/**
 * VSK Pledge — Infinite Living Wall (rAF + Delta-Time + GPU translate3d)
 * Bounded DOM pool, variable-width editorial cards, fair queue scheduler,
 * adaptive 0..300+ layouts, live WebSocket insertion without resets.
 */

const TONES = ['cream', 'slate', 'teal', 'mint', 'ochre'];
const GAP_MAP = { spacious: 28, balanced: 20, compact: 14 };
const BUFFER_PX = 360;
const LONG_PLEDGE_CHARS = 260;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashTone(seed) {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

function defaultWallConfig(raw) {
  const c = raw || {};
  return {
    globalSpeed: Math.max(0.25, Math.min(2.5, Number(c.globalSpeed) || 1.0)),
    laneCount: Math.max(1, Math.min(3, Number(c.laneCount) || 3)),
    laneSpeeds: Array.isArray(c.laneSpeeds) && c.laneSpeeds.length >= 3
      ? c.laneSpeeds.map((v) => Math.max(12, Math.min(140, Number(v) || 40)))
      : [42, 36, 46],
    laneDirections: Array.isArray(c.laneDirections) && c.laneDirections.length >= 3
      ? c.laneDirections.map((v, i) => (Number(v) < 0 ? -1 : Number(v) > 0 ? 1 : (i % 2 === 0 ? 1 : -1)))
      : [1, -1, 1],
    typographyScale: Math.max(0.75, Math.min(1.45, Number(c.typographyScale) || 1.0)),
    density: ['spacious', 'balanced', 'compact'].includes(c.density) ? c.density : 'balanced',
    showState: c.showState !== false,
    showAuthor: c.showAuthor !== false,
    showQrOverlay: c.showQrOverlay !== false,
    layoutMode: ['auto', 'lanes_1', 'lanes_2', 'lanes_3'].includes(c.layoutMode) ? c.layoutMode : 'auto',
    longPledgeSpotlight: c.longPledgeSpotlight !== false,
  };
}

/**
 * Offscreen DOM mirror for exact text measurement (zero truncation, zero ellipses).
 */
function getMeasurer() {
  let el = document.getElementById('pl-wall-measurer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pl-wall-measurer';
    el.style.cssText = [
      'position:fixed',
      'left:-99999px',
      'top:-99999px',
      'visibility:hidden',
      'pointer-events:none',
      "font-family:Georgia,'Times New Roman','Noto Serif Devanagari','Noto Sans Devanagari',serif",
      'font-weight:500',
      'line-height:1.38',
      'white-space:pre-wrap',
      'overflow-wrap:break-word',
      'word-break:break-word',
      'padding:0',
      'margin:0',
    ].join(';');
    document.body.appendChild(el);
  }
  return el;
}

function measureCardMetrics(pledge, laneHeight, vw, cfg) {
  const txt = (pledge.pledgeText || '').trim();
  const len = txt.length;
  const scale = cfg.typographyScale || 1.0;
  const baseFactor = vw >= 2400 ? 1.45 : vw >= 1600 ? 1.08 : 0.94;

  // Target width scales smoothly with pledge length
  let targetW = len < 60 ? 310 : len < 120 ? 390 : len < 200 ? 480 : 560;
  targetW = Math.round(targetW * baseFactor * Math.min(1.18, Math.max(0.88, scale)));
  const minW = Math.round(260 * baseFactor);
  const maxW = Math.min(Math.round(vw * 0.46), Math.round(680 * baseFactor));
  targetW = Math.max(minW, Math.min(maxW, targetW));

  const padX = Math.round(Math.max(20, Math.min(34, vw * 0.019)) * 2);
  const padY = Math.round(Math.max(16, Math.min(30, vw * 0.016)) * 2);
  const footH = Math.round(52 * baseFactor);
  const maxCardH = Math.max(130, Math.floor(laneHeight * 0.88));
  const availTextH = Math.max(60, maxCardH - padY - footH - 12);

  let fontPx = Math.round((len < 70 ? 24 : len < 140 ? 21 : len < 220 ? 18.5 : 17) * baseFactor * scale);
  const minFont = Math.round(14 * baseFactor);
  const m = getMeasurer();

  // Fit font size & widen if needed so text NEVER clips or truncates
  let w = targetW;
  let textH = 0;
  while (fontPx >= minFont) {
    m.style.width = `${w - padX}px`;
    m.style.fontSize = `${fontPx}px`;
    m.textContent = txt;
    textH = m.scrollHeight;
    if (textH <= availTextH) break;
    if (w < maxW) {
      w = Math.min(maxW, w + 48);
      m.style.width = `${w - padX}px`;
      textH = m.scrollHeight;
      if (textH <= availTextH) break;
    }
    fontPx -= 1;
  }

  const cardH = Math.min(maxCardH, Math.max(Math.round(118 * baseFactor), textH + padY + footH + 10));
  return { width: w, height: cardH, fontSize: Math.max(minFont, fontPx) };
}

function renderCardInner(pledge, fontSize, cfg) {
  const txt = esc((pledge.pledgeText || '').trim());
  const author = cfg.showAuthor && pledge.authorName ? esc(pledge.authorName) : '';
  const state = cfg.showState && pledge.entityName ? esc(pledge.entityName) : '';
  const primary = author || state || 'Delegate';
  const secondary = author && state ? state : '';
  return `
    <p class="pl-wall-quote" style="font-size:${fontSize}px">“${txt}”</p>
    <div class="pl-wall-card-foot">
      <div>
        <div class="pl-wall-author">${primary}</div>
        ${secondary ? `<div class="pl-wall-state">${secondary}</div>` : ''}
      </div>
      <div class="pl-wall-qmark" aria-hidden="true">”</div>
    </div>
  `;
}

export function createMosaicController(root, ctx) {
  let snap = ctx.snap || null;
  let cfg = defaultWallConfig(snap?.wallConfig);
  let pledges = [];
  let pledgeById = new Map();
  let knownIds = new Set();
  let priorityQueue = [];
  let localShownCounts = new Map();
  let localLastShown = new Map();
  let pendingDisplayIds = new Set();

  let layoutKind = ''; // 'welcome' | 'single' | 'duo' | 'trio' | 'lanes_1' | 'lanes_2' | 'lanes_3'
  let lanes = [];
  let editorialEls = [];
  let spotlightTimer = null;
  let spotlightActiveId = '';
  let lastSpotlightAt = 0;

  let rafId = 0;
  let lastFrameTs = 0;
  let floatClock = 0;
  let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;

  // Build shell once (never wiped on frame or live pledge)
  root.innerHTML = `
    <main class="pl-wall-screen" id="pl-wall-root">
      <header class="pl-wall-header">
        <div class="pl-wall-brand">
          <img src="/static/assets/vsk_play_logo.webp" alt="VSK Play" class="pl-wall-logo">
          <div class="pl-wall-title-block">
            <h1 id="pl-wall-title">National Consultation 3.0 — Living Pledge Wall</h1>
            <p>Rashtriya Vidya Samiksha Kendra · Collective Commitments</p>
          </div>
        </div>
        <div class="pl-wall-header-right">
          <div class="pl-wall-stat">
            <strong id="pl-wall-count" class="num">0 Pledges</strong>
            <span id="pl-wall-entities">0 / 41 States &amp; Bodies</span>
          </div>
          <div class="pl-wall-qr-pill" id="pl-wall-qr-pill">
            <img id="pl-wall-qr-img" src="/api/pledge/sessions/${encodeURIComponent(ctx.code)}/qr" alt="Join QR">
            <div>
              <div class="pl-wall-qr-code num">${esc(ctx.code)}</div>
              <div class="pl-wall-qr-sub">Scan to Pledge</div>
            </div>
          </div>
        </div>
      </header>

      <section class="pl-wall-stage" id="pl-wall-stage"></section>

      <div class="pl-wall-spotlight" id="pl-wall-spotlight" aria-live="polite"></div>

      <footer class="pl-wall-footer">
        <div>
          <span class="pl-live-dot" id="pl-wall-live-dot"></span>
          <span id="pl-wall-conn-text">Live Sync Active</span>
          <span id="pl-wall-pause-badge" style="margin-left:12px;color:#EBC568;font-weight:700;display:none">⏸ PAUSED BY MODERATOR</span>
        </div>
        <div class="num" id="pl-wall-footer-meta">Infinite Living Wall</div>
      </footer>
    </main>
  `;

  const stageEl = root.querySelector('#pl-wall-stage');
  const spotlightEl = root.querySelector('#pl-wall-spotlight');
  const titleEl = root.querySelector('#pl-wall-title');
  const countEl = root.querySelector('#pl-wall-count');
  const entitiesEl = root.querySelector('#pl-wall-entities');
  const qrPillEl = root.querySelector('#pl-wall-qr-pill');
  const liveDotEl = root.querySelector('#pl-wall-live-dot');
  const connTextEl = root.querySelector('#pl-wall-conn-text');
  const pauseBadgeEl = root.querySelector('#pl-wall-pause-badge');
  const footerMetaEl = root.querySelector('#pl-wall-footer-meta');

  function updateHeader() {
    if (!snap) return;
    titleEl.textContent = snap.title || 'VSK Pledge — Living Wall';
    const st = snap.stats || {};
    const n = pledges.length;
    countEl.textContent = `${n} ${n === 1 ? 'Pledge' : 'Pledges'}`;
    entitiesEl.textContent = `${st.participatingEntities || 0} / ${st.totalEntities || 41} States & Bodies`;
    qrPillEl.style.display = cfg.showQrOverlay ? 'flex' : 'none';
    const isOnline = ctx.connected !== false;
    liveDotEl.classList.toggle('off', !isOnline);
    connTextEl.textContent = isOnline ? 'Live Sync Active' : 'Offline Mode (Running Locally)';
    pauseBadgeEl.style.display = snap.paused ? 'inline' : 'none';
  }

  function determineLayoutKind(count) {
    if (count <= 0) return 'welcome';
    if (count === 1) return 'single';
    if (count === 2) return 'duo';
    if (count === 3) return 'trio';
    let wanted = cfg.laneCount;
    if (cfg.layoutMode === 'lanes_1') wanted = 1;
    else if (cfg.layoutMode === 'lanes_2') wanted = 2;
    else if (cfg.layoutMode === 'lanes_3') wanted = 3;
    else {
      if (count <= 6) wanted = Math.min(wanted, 2);
      else if (count <= 15) wanted = Math.min(wanted, 3);
    }
    const stageH = stageEl.clientHeight || window.innerHeight * 0.78;
    if (stageH < 360) wanted = 1;
    else if (stageH < 540) wanted = Math.min(wanted, 2);
    return `lanes_${wanted}`;
  }

  function getActiveVisibleIds() {
    const ids = new Set();
    for (const lane of lanes) {
      for (const item of lane.items) {
        if (item.pledge?.id) ids.add(item.pledge.id);
      }
    }
    return ids;
  }

  function pickNextPledge(excludeIds) {
    if (!pledges.length) return null;

    // 1. Priority queue (newly submitted live pledges)
    while (priorityQueue.length) {
      const pid = priorityQueue.shift();
      const p = pledgeById.get(pid);
      if (p && !excludeIds.has(p.id)) {
        return p;
      }
    }

    // 2. Fair scheduler among pledges NOT currently visible in any lane
    let candidates = pledges.filter((p) => !excludeIds.has(p.id));
    if (!candidates.length) {
      // Only happens if pledges.length < total lane slots (e.g. 4-6 pledges)
      candidates = pledges;
    }

    candidates.sort((a, b) => {
      const ca = (a.displayCount || 0) + (localShownCounts.get(a.id) || 0);
      const cb = (b.displayCount || 0) + (localShownCounts.get(b.id) || 0);
      if (ca !== cb) return ca - cb;
      const la = localLastShown.get(a.id) || a.lastDisplayedAt || 0;
      const lb = localLastShown.get(b.id) || b.lastDisplayedAt || 0;
      if (la !== lb) return la - lb;
      return a.createdAt - b.createdAt;
    });

    const chosen = candidates[0];
    // Trigger dedicated reading overlay if exceptionally long
    if (
      cfg.longPledgeSpotlight &&
      !spotlightActiveId &&
      (chosen.pledgeText || '').length > LONG_PLEDGE_CHARS &&
      Date.now() - lastSpotlightAt > 18000
    ) {
      showLongPledgeSpotlight(chosen);
    }
    return chosen;
  }

  function markShown(pledge) {
    if (!pledge?.id) return;
    localShownCounts.set(pledge.id, (localShownCounts.get(pledge.id) || 0) + 1);
    localLastShown.set(pledge.id, Date.now());
    pendingDisplayIds.add(pledge.id);
  }

  function showLongPledgeSpotlight(pledge) {
    spotlightActiveId = pledge.id;
    lastSpotlightAt = Date.now();
    const tone = hashTone(pledge.id + pledge.entityId);
    const words = (pledge.pledgeText || '').trim().split(/\s+/).filter(Boolean).length;
    const wpm = snap?.readingWpm || 150;
    const minS = snap?.minDurationS || 8;
    const durMs = Math.min(24000, Math.max(minS * 1000, Math.ceil((words / wpm) * 60 * 1000)));
    const vw = window.innerWidth;
    const fontSize = Math.round((vw >= 2400 ? 34 : vw >= 1600 ? 25 : 21) * cfg.typographyScale);

    spotlightEl.innerHTML = `
      <article class="pl-wall-card pl-wall-spotlight-card tone-${tone}">
        <div>
          <div class="pl-wall-spotlight-badge">Featured Long Pledge</div>
          ${renderCardInner(pledge, fontSize, cfg)}
        </div>
      </article>
    `;
    spotlightEl.classList.add('active');
    clearTimeout(spotlightTimer);
    spotlightTimer = setTimeout(() => {
      spotlightEl.classList.remove('active');
      spotlightActiveId = '';
    }, durMs);
  }

  function buildCardElement(pledge, laneHeight) {
    const vw = stageEl.clientWidth || window.innerWidth;
    const metrics = measureCardMetrics(pledge, laneHeight, vw, cfg);
    const tone = hashTone(pledge.entityId + pledge.id);
    const el = document.createElement('article');
    el.className = `pl-wall-card tone-${tone}`;
    el.style.width = `${metrics.width}px`;
    el.style.minHeight = `${metrics.height}px`;
    el.innerHTML = renderCardInner(pledge, metrics.fontSize, cfg);
    return { el, pledge, width: metrics.width, height: metrics.height, x: 0 };
  }

  function rebuildAdaptiveStage() {
    const nextKind = determineLayoutKind(pledges.length);
    layoutKind = nextKind;
    lanes = [];
    editorialEls = [];
    stageEl.style.opacity = '0';

    requestAnimationFrame(() => {
      stageEl.innerHTML = '';

      if (nextKind === 'welcome') {
        const joinUrl = `${location.origin}/pledge/play/${encodeURIComponent(ctx.code)}`;
        stageEl.innerHTML = `
          <div class="pl-wall-welcome">
            <div class="pl-wall-welcome-ring">
              <img src="/static/assets/icons/accreditation.webp" alt="VSK Pledge" style="width:62%;height:62%;object-fit:contain">
            </div>
            <h2>Share Your Commitment for Vidya Samiksha Kendra</h2>
            <p>Scan the QR code on your mobile device to submit your pledge in any Indian language. Approved pledges will appear live on this wall.</p>
            <div class="pl-wall-welcome-qr">
              <img src="/api/pledge/sessions/${encodeURIComponent(ctx.code)}/qr" alt="Join QR">
              <div style="text-align:left">
                <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#4E5E68">Session Code</div>
                <div class="num" style="font-family:var(--font-display);font-size:clamp(28px,2.8vw,48px);font-weight:800;letter-spacing:0.14em;color:#173E55">${esc(ctx.code)}</div>
                <div style="font-size:12px;color:#4E5E68;word-break:break-all">${esc(joinUrl)}</div>
              </div>
            </div>
          </div>
        `;
      } else if (nextKind === 'single' || nextKind === 'duo' || nextKind === 'trio') {
        const wrap = document.createElement('div');
        wrap.className = 'pl-wall-editorial-stage';
        const vw = stageEl.clientWidth || window.innerWidth;
        const vh = stageEl.clientHeight || window.innerHeight * 0.78;
        const count = pledges.length;
        const cardW = count === 1 ? Math.min(920, vw * 0.72) : count === 2 ? Math.min(620, vw * 0.42) : Math.min(460, vw * 0.29);
        const fontBase = (count === 1 ? 30 : count === 2 ? 23 : 19) * (vw >= 2400 ? 1.35 : 1) * cfg.typographyScale;

        pledges.slice(0, 3).forEach((p, idx) => {
          const tone = hashTone(p.entityId + p.id);
          const el = document.createElement('article');
          el.className = `pl-wall-card pl-wall-editorial-card tone-${tone}`;
          el.style.width = `${Math.round(cardW)}px`;
          el.style.minHeight = `${Math.round(Math.min(vh * 0.62, count === 1 ? 340 : 280))}px`;
          el.innerHTML = renderCardInner(p, Math.round(fontBase), cfg);
          wrap.appendChild(el);
          editorialEls.push({ el, idx, phase: idx * 1.9 });
          markShown(p);
        });
        stageEl.appendChild(wrap);
      } else {
        const numLanes = Number(nextKind.split('_')[1]) || 3;
        const lanesWrap = document.createElement('div');
        lanesWrap.className = 'pl-wall-lanes';
        stageEl.appendChild(lanesWrap);

        const gap = GAP_MAP[cfg.density] || 20;
        const stageW = stageEl.clientWidth || window.innerWidth;
        const stageH = stageEl.clientHeight || window.innerHeight * 0.78;
        const laneH = Math.max(150, Math.floor((stageH - gap * (numLanes - 1)) / numLanes));

        const usedIds = new Set();
        for (let li = 0; li < numLanes; li++) {
          const laneEl = document.createElement('div');
          laneEl.className = 'pl-wall-lane';
          lanesWrap.appendChild(laneEl);

          const dir = cfg.laneDirections[li] ?? (li % 2 === 0 ? 1 : -1);
          const laneObj = { index: li, el: laneEl, items: [], currentVel: 0, height: laneH };

          // Populate bounded pool covering stageW + 2*BUFFER_PX
          let cursor = dir > 0 ? stageW + BUFFER_PX : -BUFFER_PX;
          let guard = 0;
          while (guard < 14) {
            guard += 1;
            const p = pickNextPledge(usedIds);
            if (!p) break;
            usedIds.add(p.id);
            const item = buildCardElement(p, laneH);
            if (dir > 0) {
              // Fill from right edge backwards to the left
              cursor -= item.width;
              item.x = cursor;
              cursor -= gap;
            } else {
              // Fill from left edge forwards to the right
              item.x = cursor;
              cursor += item.width + gap;
            }
            item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, -50%, 0)`;
            laneEl.appendChild(item.el);
            laneObj.items.push(item);
            markShown(p);

            if (dir > 0 && cursor < -BUFFER_PX) break;
            if (dir < 0 && cursor > stageW + BUFFER_PX) break;
            // If 4-6 pledges, don't duplicate on initial fill
            if (pledges.length <= 6 && usedIds.size >= pledges.length) break;
          }
          lanes.push(laneObj);
        }
      }

      stageEl.style.opacity = '1';
      footerMetaEl.textContent = `${nextKind.replace('_', ' ').toUpperCase()} · ${cfg.globalSpeed.toFixed(2)}x`;
    });
  }

  function stepAnimation(now) {
    rafId = requestAnimationFrame(stepAnimation);
    if (!lastFrameTs) {
      lastFrameTs = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000));
    lastFrameTs = now;
    floatClock += dt;

    const paused = Boolean(snap?.paused) || reducedMotion;

    if (editorialEls.length) {
      if (!paused) {
        for (const item of editorialEls) {
          const amp = editorialEls.length === 1 ? 26 : 14;
          const dx = Math.sin(floatClock * 0.45 + item.phase) * amp;
          item.el.style.transform = `translate3d(${dx.toFixed(2)}px, 0, 0)`;
        }
      }
      return;
    }

    if (!lanes.length) return;
    const stageW = stageEl.clientWidth || window.innerWidth;
    const gap = GAP_MAP[cfg.density] || 20;

    for (const lane of lanes) {
      const dir = cfg.laneDirections[lane.index] ?? 1;
      const baseSpeed = cfg.laneSpeeds[lane.index] ?? 40;
      const targetVel = paused ? 0 : baseSpeed * cfg.globalSpeed * dir;

      // Smooth acceleration & deceleration without position jumps
      lane.currentVel += (targetVel - lane.currentVel) * Math.min(1, dt * 4.5);
      if (Math.abs(lane.currentVel) < 0.05 && targetVel === 0) lane.currentVel = 0;

      const dx = lane.currentVel * dt;
      if (dx === 0) continue;

      for (const item of lane.items) {
        item.x += dx;
      }

      // Recycle cards that exit viewport + buffer
      if (dir > 0) {
        // Moving Left -> Right
        for (const item of lane.items) {
          if (item.x > stageW + BUFFER_PX) {
            let minX = Infinity;
            for (const other of lane.items) {
              if (other !== item && other.x < minX) minX = other.x;
            }
            if (!Number.isFinite(minX)) minX = 0;
            const activeIds = getActiveVisibleIds();
            if (item.pledge?.id) activeIds.delete(item.pledge.id);
            const nextP = pickNextPledge(activeIds);
            if (nextP) {
              const metrics = measureCardMetrics(nextP, lane.height, stageW, cfg);
              item.pledge = nextP;
              item.width = metrics.width;
              item.height = metrics.height;
              item.el.className = `pl-wall-card tone-${hashTone(nextP.entityId + nextP.id)}`;
              item.el.style.width = `${metrics.width}px`;
              item.el.style.minHeight = `${metrics.height}px`;
              item.el.innerHTML = renderCardInner(nextP, metrics.fontSize, cfg);
              markShown(nextP);
            }
            item.x = Math.min(-BUFFER_PX, minX - gap - item.width);
          }
        }
      } else {
        // Moving Right -> Left
        for (const item of lane.items) {
          if (item.x + item.width < -BUFFER_PX) {
            let maxRight = -Infinity;
            for (const other of lane.items) {
              if (other !== item && other.x + other.width > maxRight) maxRight = other.x + other.width;
            }
            if (!Number.isFinite(maxRight)) maxRight = stageW;
            const activeIds = getActiveVisibleIds();
            if (item.pledge?.id) activeIds.delete(item.pledge.id);
            const nextP = pickNextPledge(activeIds);
            if (nextP) {
              const metrics = measureCardMetrics(nextP, lane.height, stageW, cfg);
              item.pledge = nextP;
              item.width = metrics.width;
              item.height = metrics.height;
              item.el.className = `pl-wall-card tone-${hashTone(nextP.entityId + nextP.id)}`;
              item.el.style.width = `${metrics.width}px`;
              item.el.style.minHeight = `${metrics.height}px`;
              item.el.innerHTML = renderCardInner(nextP, metrics.fontSize, cfg);
              markShown(nextP);
            }
            item.x = Math.max(stageW + BUFFER_PX, maxRight + gap);
          }
        }
      }

      for (const item of lane.items) {
        item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, -50%, 0)`;
      }
    }
  }

  // Periodic display-count reporting to backend
  const flushInterval = setInterval(() => {
    if (!pendingDisplayIds.size || !ctx.code) return;
    const batch = Array.from(pendingDisplayIds).slice(0, 10);
    batch.forEach((id) => pendingDisplayIds.delete(id));
    fetch(`/api/pledge/sessions/${encodeURIComponent(ctx.code)}/displayed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pledgeIds: batch }),
    }).catch(() => {});
  }, 4500);

  // Debounced resize handler (only recalculates if lane count must adapt)
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const nextKind = determineLayoutKind(pledges.length);
      if (nextKind !== layoutKind) rebuildAdaptiveStage();
    }, 260);
  });

  rafId = requestAnimationFrame(stepAnimation);

  function syncPledgePool(newSnap) {
    snap = newSnap;
    const prevCfg = cfg;
    cfg = defaultWallConfig(newSnap?.wallConfig);

    let list = Array.isArray(newSnap?.pledges) ? newSnap.pledges : [];
    if (!list.length && Array.isArray(newSnap?.collections)) {
      list = newSnap.collections.flatMap((c) => c.pledges || []);
    }

    // Deduplicate & preserve chronological order
    const seen = new Set();
    const cleanList = [];
    for (const p of list) {
      if (p?.id && !seen.has(p.id)) {
        seen.add(p.id);
        cleanList.push(p);
      }
    }

    // Detect newly approved pledges for priority lane-boundary insertion
    for (const p of cleanList) {
      if (!knownIds.has(p.id)) {
        knownIds.add(p.id);
        if (pledges.length >= 4 && !priorityQueue.includes(p.id)) {
          priorityQueue.unshift(p.id);
        }
      }
    }

    pledges = cleanList;
    pledgeById = new Map(cleanList.map((p) => [p.id, p]));
    updateHeader();

    const targetKind = determineLayoutKind(pledges.length);
    const metaChanged =
      prevCfg.showAuthor !== cfg.showAuthor ||
      prevCfg.showState !== cfg.showState ||
      prevCfg.typographyScale !== cfg.typographyScale;

    if (targetKind !== layoutKind || pledges.length <= 3) {
      rebuildAdaptiveStage();
    } else if (metaChanged) {
      // Update mounted cards in-place without resetting positions!
      const stageW = stageEl.clientWidth || window.innerWidth;
      for (const lane of lanes) {
        for (const item of lane.items) {
          if (item.pledge) {
            const metrics = measureCardMetrics(item.pledge, lane.height, stageW, cfg);
            item.width = metrics.width;
            item.height = metrics.height;
            item.el.style.width = `${metrics.width}px`;
            item.el.style.minHeight = `${metrics.height}px`;
            item.el.innerHTML = renderCardInner(item.pledge, metrics.fontSize, cfg);
          }
        }
      }
    }
    footerMetaEl.textContent = `${layoutKind.replace('_', ' ').toUpperCase()} · ${cfg.globalSpeed.toFixed(2)}x`;
  }

  return {
    async onSnapshot(newSnap) {
      syncPledgePool(newSnap);
    },
    onNewPledge(pledge) {
      if (!pledge || pledge.moderationStatus !== 'approved') return;
      if (!pledgeById.has(pledge.id)) {
        knownIds.add(pledge.id);
        pledgeById.set(pledge.id, pledge);
        pledges.push(pledge);
        if (pledges.length >= 4) {
          priorityQueue.unshift(pledge.id);
          updateHeader();
        } else {
          updateHeader();
          rebuildAdaptiveStage();
        }
      }
    },
    onCommand(cmd) {
      if (cmd === 'fullscreen') {
        const el = document.documentElement;
        if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
      } else if (cmd === 'next_arrangement') {
        if (lanes.length) {
          // Reverse lane directions smoothly without resetting card positions
          cfg.laneDirections = cfg.laneDirections.map((d) => -d);
        }
      } else if (cmd === 'pause' && snap) {
        snap.paused = true;
        updateHeader();
      } else if (cmd === 'resume' && snap) {
        snap.paused = false;
        updateHeader();
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      clearInterval(flushInterval);
      clearTimeout(spotlightTimer);
    },
  };
}
