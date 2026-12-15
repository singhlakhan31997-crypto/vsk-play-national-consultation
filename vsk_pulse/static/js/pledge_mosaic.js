/**
 * VSK Pledge — Infinite Motion Wall (Exact vsk-pledge-wall.html Reference)
 * Bounded DOM recycling pool, variable card widths (230/290/340px),
 * 3 alternating-direction lanes (R->L, L->R @ 0.85x, R->L), 25 px/s default,
 * adaptive 0 / 1-3 floating editorial / 4-6 (2 lanes) / 7-300+ (3 lanes).
 */

const COLORS = ['cream', 'green', 'gold', 'blue', 'pale'];
const GAP_PX = 14;
const BUFFER_PX = 380;
const LONG_PLEDGE_CHARS = 260;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function defaultWallConfig(raw) {
  const c = raw || {};
  return {
    baseSpeed: Math.max(8, Math.min(65, Number(c.baseSpeed) || Math.round((Number(c.globalSpeed) || 1) * 25))),
    globalSpeed: Math.max(0.25, Math.min(2.6, Number(c.globalSpeed) || 1.0)),
    laneCount: Math.max(1, Math.min(3, Number(c.laneCount) || 3)),
    laneSpeeds: Array.isArray(c.laneSpeeds) && c.laneSpeeds.length >= 3
      ? c.laneSpeeds.map((v) => Math.max(8, Math.min(90, Number(v) || 25)))
      : [25, 21, 25],
    laneDirections: Array.isArray(c.laneDirections) && c.laneDirections.length >= 3
      ? c.laneDirections.map((v, i) => (Number(v) < 0 ? -1 : Number(v) > 0 ? 1 : (i % 2 === 0 ? 1 : -1)))
      : [1, -1, 1], // 1 = R->L (upper/lower), -1 = L->R (middle)
    typographyScale: Math.max(0.75, Math.min(1.45, Number(c.typographyScale) || 1.0)),
    density: ['spacious', 'balanced', 'compact'].includes(c.density) ? c.density : 'balanced',
    showState: c.showState !== false,
    showAuthor: c.showAuthor !== false,
    displayMode: c.displayMode === 'pledges' ? 'pledges' : 'qr',
    showQrOverlay: c.showQrOverlay !== false,
    layoutMode: ['auto', 'lanes_1', 'lanes_2', 'lanes_3'].includes(c.layoutMode) ? c.layoutMode : 'auto',
    longPledgeSpotlight: c.longPledgeSpotlight !== false,
  };
}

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
      "font-family:Georgia,'Noto Serif Devanagari',serif",
      'line-height:1.3',
      'white-space:pre-wrap',
      'overflow-wrap:anywhere',
      'padding:0',
      'margin:0',
    ].join(';');
    document.body.appendChild(el);
  }
  return el;
}

function measureTileMetrics(pledge, laneHeight, cfg) {
  const txt = (pledge.pledgeText || '').trim();
  const len = txt.length;
  const scale = cfg.typographyScale || 1.0;

  // Exact reference widths: 230 / 290 / 340px (widens smoothly only if long text needs room)
  let width = len > 65 ? 340 : len < 35 ? 230 : 290;
  if (len > 140) width = 380;
  if (len > 220) width = 440;

  let fontSize = Math.round(19 * scale);
  const availH = Math.max(64, (laneHeight || 160) - 72);
  const m = getMeasurer();

  while (fontSize >= 13) {
    m.style.width = `${width - 40}px`;
    m.style.fontSize = `${fontSize}px`;
    m.textContent = `“${txt}”`;
    if (m.scrollHeight <= availH) break;
    if (width < 480) {
      width = Math.min(480, width + 40);
      m.style.width = `${width - 40}px`;
      if (m.scrollHeight <= availH) break;
    }
    fontSize -= 1;
  }

  return { width, fontSize };
}

function tileInnerHtml(pledge, fontSize, cfg, customQuoteStyle = '') {
  const txt = esc((pledge.pledgeText || '').trim());
  const author = cfg.showAuthor && pledge.authorName ? esc(pledge.authorName) : '';
  const state = cfg.showState && pledge.entityName ? esc(pledge.entityName) : '';
  const personLine = author || state || '';
  const stateLine = author && state ? state : '';
  const qStyle = customQuoteStyle || `font-size:${fontSize}px`;
  return `
    <div class="quote" style="${qStyle}">“${txt}”</div>
    ${personLine ? `<div class="person">${personLine}</div>` : ''}
    ${stateLine ? `<div class="state">${stateLine}</div>` : ''}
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

  let layoutKind = ''; // 'empty' | 'few_1' | 'few_2' | 'few_3' | 'lanes_1' | 'lanes_2' | 'lanes_3'
  let lanes = [];
  let colorCursor = 0;
  let spotlightTimer = null;
  let spotlightActiveId = '';
  let lastSpotlightAt = 0;

  let rafId = 0;
  let lastTs = 0;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;

  root.innerHTML = `
    <main class="pl-wall-screen" id="pl-wall-root">
      <div class="pl-wall-edge"></div>
      <header class="pl-wall-header">
        <div class="pl-wall-brand-text">
          <div class="brand" id="pl-wall-brand">VSK ACTION WALL</div>
          <div class="sub">A COLLECTIVE COMMITMENT</div>
        </div>
        <div class="pl-wall-header-right">
          <div class="pl-wall-live">
            <span class="pl-live-dot" id="pl-wall-live-dot"></span>
            <span id="pl-wall-live-txt">● LIVE</span>
            <span id="pl-wall-count" style="opacity:0.8">0 ACTIONS</span>
            <span id="pl-wall-pause-badge" style="color:#EBC568;display:none">· PAUSED</span>
          </div>
          <div class="pl-wall-qr-pill" id="pl-wall-qr-pill">
            <img src="/api/pledge/sessions/${encodeURIComponent(ctx.code)}/qr" alt="Join QR">
            <div>
              <div class="pl-wall-qr-code">${esc(ctx.code)}</div>
              <div class="pl-wall-qr-sub">SCAN TO SHARE</div>
            </div>
          </div>
        </div>
      </header>

      <div class="pl-wall-viewport" id="pl-wall-viewport"></div>
      <div class="pl-wall-spotlight" id="pl-wall-spotlight" aria-live="polite"></div>

      <footer class="pl-wall-footer">EVERY VOICE · EVERY COMMITMENT · ONE FUTURE</footer>
    </main>
  `;

  const wallRootEl = root.querySelector('#pl-wall-root');
  const viewportEl = root.querySelector('#pl-wall-viewport');
  const spotlightEl = root.querySelector('#pl-wall-spotlight');
  const countEl = root.querySelector('#pl-wall-count');
  const qrPillEl = root.querySelector('#pl-wall-qr-pill');
  const liveDotEl = root.querySelector('#pl-wall-live-dot');
  const liveTxtEl = root.querySelector('#pl-wall-live-txt');
  const pauseBadgeEl = root.querySelector('#pl-wall-pause-badge');

  function updateHeader() {
    const n = pledges.length;
    countEl.textContent = `${n} ${n === 1 ? 'ACTION' : 'ACTIONS'}`;
    qrPillEl.style.display = (cfg.showQrOverlay && layoutKind !== 'empty') ? 'flex' : 'none';
    const isOnline = ctx.connected !== false;
    liveDotEl.classList.toggle('off', !isOnline);
    liveTxtEl.textContent = isOnline ? 'LIVE' : 'OFFLINE';
    pauseBadgeEl.style.display = snap?.paused ? 'inline' : 'none';
  }

  function minCardsForLane() {
    const vw = viewportEl.clientWidth || window.innerWidth || 1280;
    return Math.max(6, Math.ceil((vw + BUFFER_PX * 2) / 280));
  }

  function determineLayoutKind(n) {
    if (cfg.displayMode === 'qr') return 'empty';
    if (n <= 0) return 'empty';
    if (n === 1) return 'few_1';
    if (n === 2) return 'few_2';
    if (n === 3) return 'few_3';
    const perLane = minCardsForLane();
    if (n < perLane * 2 && cfg.layoutMode === 'auto') return 'few_grid';
    let rows = n < perLane * 3 ? 2 : 3;
    if (cfg.layoutMode === 'lanes_1') rows = 1;
    else if (cfg.layoutMode === 'lanes_2') rows = n >= perLane * 2 ? 2 : 1;
    else if (cfg.layoutMode === 'lanes_3') rows = n >= perLane * 3 ? 3 : (n >= perLane * 2 ? 2 : 1);
    return `lanes_${rows}`;
  }

  function normPledgeText(p) {
    return (p?.pledgeText || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function getActiveVisibleState() {
    const ids = new Set();
    const texts = new Set();
    for (const lane of lanes) {
      for (const item of lane.items) {
        if (item.pledge?.id) ids.add(item.pledge.id);
        const nt = normPledgeText(item.pledge);
        if (nt) texts.add(nt);
      }
    }
    return { ids, texts };
  }

  function pickNextPledge(excludeIds, excludeTexts = new Set()) {
    if (!pledges.length) return null;
    while (priorityQueue.length) {
      const pid = priorityQueue.shift();
      const p = pledgeById.get(pid);
      if (p && !excludeIds.has(p.id) && !excludeTexts.has(normPledgeText(p))) return p;
    }
    let candidates = pledges.filter((p) => !excludeIds.has(p.id) && !excludeTexts.has(normPledgeText(p)));
    if (!candidates.length) candidates = pledges.filter((p) => !excludeIds.has(p.id));
    if (!candidates.length) candidates = pledges;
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

  function nextColorClass(idxSeed) {
    const idx = idxSeed !== undefined ? idxSeed : colorCursor++;
    return COLORS[idx % COLORS.length];
  }

  function showLongPledgeSpotlight(pledge) {
    spotlightActiveId = pledge.id;
    lastSpotlightAt = Date.now();
    const color = nextColorClass();
    const words = (pledge.pledgeText || '').trim().split(/\s+/).filter(Boolean).length;
    const durMs = Math.min(22000, Math.max((snap?.minDurationS || 8) * 1000, Math.ceil((words / (snap?.readingWpm || 150)) * 60000)));
    spotlightEl.innerHTML = `<div class="pl-wall-tile ${color}">${tileInnerHtml(pledge, 24, cfg, '')}</div>`;
    spotlightEl.classList.add('active');
    clearTimeout(spotlightTimer);
    spotlightTimer = setTimeout(() => {
      spotlightEl.classList.remove('active');
      spotlightActiveId = '';
    }, durMs);
  }

  function buildLaneTile(pledge, laneHeight, colorIdx) {
    const m = measureTileMetrics(pledge, laneHeight, cfg);
    const el = document.createElement('div');
    el.className = `pl-wall-tile ${nextColorClass(colorIdx)}`;
    el.style.width = `${m.width}px`;
    el.innerHTML = tileInnerHtml(pledge, m.fontSize, cfg);
    return { el, pledge, width: m.width, x: 0 };
  }

  function rebuildStage() {
    const nextKind = determineLayoutKind(pledges.length);
    layoutKind = nextKind;
    wallRootEl.classList.toggle('qr-mode', nextKind === 'empty');
    updateHeader();
    lanes = [];
    viewportEl.replaceChildren();
    viewportEl.className = 'pl-wall-viewport';

    if (nextKind === 'empty') {
      const joinUrl = `${location.origin}/pledge/play/${encodeURIComponent(ctx.code)}`;
      const entityCount = snap?.stats?.participatingEntities ?? new Set(pledges.map((p) => p.entityId).filter(Boolean)).size;
      viewportEl.innerHTML = `
        <div class="pl-qr-shell">
          <header class="pl-qr-hdr">
            <div style="display:flex;align-items:center;gap:14px">
              <img src="/static/assets/national_consultation_2026.webp" alt="National Consultation 2026" style="height:54px;width:auto;object-fit:contain">
              <span class="pl-qr-hdr-pill">VSK Action Wall</span>
            </div>
            <div style="flex:1;display:flex;justify-content:center;align-items:center">
              <img src="/static/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:60px;width:auto;object-fit:contain;border-radius:99px;background:#FFF;padding:4px 16px">
            </div>
            <span class="pl-qr-live-pill"><span class="dot"></span> LIVE · ${esc(ctx.code)}</span>
          </header>
          <div class="pl-qr-main">
            <img class="pl-qr-watermark" src="/static/assets/env/grand_finale.webp" alt="">
            <div class="pl-wall-empty">
              <div class="pl-wall-empty-info">
                <span class="pl-qr-tag">National Consultation 2026 · Guwahati, Assam</span>
                <h2>VSK Action Wall — National Consultation</h2>
                <p class="pl-wall-empty-sub">Scan the QR code with your mobile camera or visit <span style="color:#1E40AF">${esc(joinUrl)}</span> to submit your action live.</p>
                <div class="pl-qr-kpis">
                  <div class="pl-qr-kpi"><small>Actions Recorded</small><b class="num" id="pl-qr-total">${pledges.length}</b></div>
                  <div class="pl-qr-kpi"><small style="text-transform:none">States/UTs/CABs Joined</small><b class="num" id="pl-qr-entities">${entityCount}</b></div>
                </div>
              </div>
              <div class="pl-wall-empty-qr">
                <img src="/api/pledge/sessions/${encodeURIComponent(ctx.code)}/qr" alt="Join QR">
                <div class="pl-wall-empty-qr-lbl">SESSION CODE</div>
                <div class="pl-wall-empty-qr-code num">${esc(ctx.code)}</div>
              </div>
            </div>
          </div>
        </div>
      `;
      return;
    }

    if (nextKind.startsWith('few_')) {
      viewportEl.classList.add('few');
      if (nextKind === 'few_1') viewportEl.classList.add('single');
      if (nextKind === 'few_grid') viewportEl.classList.add('grid');
      const limit = nextKind === 'few_grid' ? pledges.length : 3;
      const fSize = nextKind === 'few_grid' ? (pledges.length > 10 ? 17 : 20) : 24;
      pledges.slice(0, limit).forEach((p, idx) => {
        const el = document.createElement('div');
        el.className = `pl-wall-tile ${nextColorClass(idx)}`;
        el.innerHTML = tileInnerHtml(p, fSize, cfg, ' ');
        viewportEl.appendChild(el);
        markShown(p);
      });
      return;
    }

    const rows = Number(nextKind.split('_')[1]) || 3;
    const vw = viewportEl.clientWidth || window.innerWidth;
    const vh = viewportEl.clientHeight || (window.innerHeight - 130);
    const laneH = Math.max(110, Math.floor((vh - 12 * (rows - 1)) / rows));
    const usedIds = new Set();
    const usedTexts = new Set();

    for (let r = 0; r < rows; r++) {
      const laneEl = document.createElement('div');
      laneEl.className = 'pl-wall-lane';
      viewportEl.appendChild(laneEl);

      // Exact vsk-pledge-wall.html directions: r%2===0 -> dir 1 (R->L), r===1 -> dir -1 (L->R) at 0.85x
      const dir = cfg.laneDirections[r] ?? (r % 2 === 0 ? 1 : -1);
      const mult = r === 1 ? 0.85 : 1.0;
      const laneObj = { index: r, el: laneEl, items: [], dir, mult, height: laneH, currentSpeed: 0 };

      let cursor = dir > 0 ? -BUFFER_PX : vw + BUFFER_PX;
      let guard = 0;
      while (guard < 16) {
        guard += 1;
        const p = pickNextPledge(usedIds, usedTexts);
        if (!p) break;
        usedIds.add(p.id);
        const nt = normPledgeText(p);
        if (nt) usedTexts.add(nt);
        const item = buildLaneTile(p, laneH, r + guard);
        if (dir > 0) {
          // Moving R -> L: lay out from left (-BUFFER) rightward across viewport
          item.x = cursor;
          cursor += item.width + GAP_PX;
        } else {
          // Moving L -> R: lay out from right (+BUFFER) leftward across viewport
          cursor -= item.width;
          item.x = cursor;
          cursor -= GAP_PX;
        }
        item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, 0, 0)`;
        laneEl.appendChild(item.el);
        laneObj.items.push(item);
        markShown(p);

        if (dir > 0 && cursor > vw + BUFFER_PX * 2) break;
        if (dir < 0 && cursor < -BUFFER_PX * 2) break;
      }
      lanes.push(laneObj);
    }
  }

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    if (!lastTs) {
      lastTs = now;
      return;
    }
    const dt = Math.min((now - lastTs) / 1000, 0.05);
    lastTs = now;

    if (!lanes.length || reducedMotion) return;
    const paused = Boolean(snap?.paused);
    const vw = viewportEl.clientWidth || window.innerWidth;

    for (const lane of lanes) {
      const dir = cfg.laneDirections[lane.index] ?? lane.dir;
      const base = cfg.baseSpeed || 25;
      const targetSpeed = paused ? 0 : base * lane.mult;
      lane.currentSpeed += (targetSpeed - lane.currentSpeed) * Math.min(1, dt * 6);
      if (Math.abs(lane.currentSpeed) < 0.05 && targetSpeed === 0) lane.currentSpeed = 0;

      const step = dt * lane.currentSpeed;
      if (step === 0) continue;

      for (const item of lane.items) {
        // dir = 1 -> R->L (x decreases); dir = -1 -> L->R (x increases)
        item.x += dir > 0 ? -step : step;
      }

      if (dir > 0) {
        // R -> L: recycle items exiting left edge to right trailing edge
        for (const item of lane.items) {
          if (item.x + item.width < -BUFFER_PX) {
            let maxRight = -Infinity;
            for (const o of lane.items) {
              if (o !== item && o.x + o.width > maxRight) maxRight = o.x + o.width;
            }
            if (!Number.isFinite(maxRight)) maxRight = vw;
            const { ids: activeIds, texts: activeTexts } = getActiveVisibleState();
            if (item.pledge?.id) activeIds.delete(item.pledge.id);
            const curTxt = normPledgeText(item.pledge);
            if (curTxt) activeTexts.delete(curTxt);
            const nextP = pickNextPledge(activeIds, activeTexts);
            if (nextP) {
              const m = measureTileMetrics(nextP, lane.height, cfg);
              item.pledge = nextP;
              item.width = m.width;
              item.el.className = `pl-wall-tile ${nextColorClass()}`;
              item.el.style.width = `${m.width}px`;
              item.el.innerHTML = tileInnerHtml(nextP, m.fontSize, cfg);
              markShown(nextP);
            }
            item.x = maxRight + GAP_PX;
          }
        }
      } else {
        // L -> R: recycle items exiting right edge to left trailing edge
        for (const item of lane.items) {
          if (item.x > vw + BUFFER_PX) {
            let minX = Infinity;
            for (const o of lane.items) {
              if (o !== item && o.x < minX) minX = o.x;
            }
            if (!Number.isFinite(minX)) minX = 0;
            const { ids: activeIds, texts: activeTexts } = getActiveVisibleState();
            if (item.pledge?.id) activeIds.delete(item.pledge.id);
            const curTxt = normPledgeText(item.pledge);
            if (curTxt) activeTexts.delete(curTxt);
            const nextP = pickNextPledge(activeIds, activeTexts);
            if (nextP) {
              const m = measureTileMetrics(nextP, lane.height, cfg);
              item.pledge = nextP;
              item.width = m.width;
              item.el.className = `pl-wall-tile ${nextColorClass()}`;
              item.el.style.width = `${m.width}px`;
              item.el.innerHTML = tileInnerHtml(nextP, m.fontSize, cfg);
              markShown(nextP);
            }
            item.x = minX - GAP_PX - item.width;
          }
        }
      }

      for (const item of lane.items) {
        item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, 0, 0)`;
      }
    }
  }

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

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const nextKind = determineLayoutKind(pledges.length);
      if (nextKind !== layoutKind) rebuildStage();
    }, 260);
  });

  rafId = requestAnimationFrame(animate);

  function syncSnapshot(newSnap) {
    snap = newSnap;
    const prevCfg = cfg;
    cfg = defaultWallConfig(newSnap?.wallConfig);

    let list = Array.isArray(newSnap?.pledges) ? newSnap.pledges : [];
    if (!list.length && Array.isArray(newSnap?.collections)) {
      list = newSnap.collections.flatMap((c) => c.pledges || []);
    }

    const seen = new Set();
    const cleanList = [];
    for (const p of list) {
      if (p?.id && !seen.has(p.id)) {
        seen.add(p.id);
        cleanList.push(p);
      }
    }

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

    if (targetKind !== layoutKind || targetKind.startsWith('few_')) {
      rebuildStage();
    } else if (metaChanged) {
      for (const lane of lanes) {
        for (const item of lane.items) {
          if (item.pledge) {
            const m = measureTileMetrics(item.pledge, lane.height, cfg);
            item.width = m.width;
            item.el.style.width = `${m.width}px`;
            item.el.innerHTML = tileInnerHtml(item.pledge, m.fontSize, cfg);
          }
        }
      }
    }
  }

  return {
    async onSnapshot(newSnap) {
      syncSnapshot(newSnap);
    },
    onNewPledge(pledge) {
      if (!pledge || pledge.moderationStatus !== 'approved') return;
      if (!pledgeById.has(pledge.id)) {
        knownIds.add(pledge.id);
        pledgeById.set(pledge.id, pledge);
        pledges.push(pledge);
        if (cfg.displayMode === 'qr') {
          updateHeader();
          const tEl = root.querySelector('#pl-qr-total');
          if (tEl) tEl.textContent = String(pledges.length);
          const eEl = root.querySelector('#pl-qr-entities');
          if (eEl) eEl.textContent = String(new Set(pledges.map((p) => p.entityId).filter(Boolean)).size);
        } else if (!layoutKind.startsWith('few_') && layoutKind !== 'empty') {
          priorityQueue.unshift(pledge.id);
          updateHeader();
        } else {
          updateHeader();
          rebuildStage();
        }
      }
    },
    onCommand(cmd) {
      if (cmd === 'fullscreen') {
        const el = document.documentElement;
        if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
      } else if (cmd === 'next_arrangement') {
        cfg.laneDirections = cfg.laneDirections.map((d) => -d);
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
