import { boom, escapeHtml, vibrate } from './fx.js';
import { sfx } from './audio.js';

/**
 * Playable real-time arcade mini-game engines:
 *  1. `catcher` - Packet Catcher Arena (60fps touch-drag + pad/keyboard mascot shield)
 *  2. `runner`  - 3-Lane Vidya Dash (swipe / tap-lane / arrow-key checkpoint runner)
 *  3. `whack`   - Breach Buster (6-terminal live reflex smasher)
 */

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function shuffleArr(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function renderArcadeBody(q, mg, snap, timeLeft, headerHtml) {
  if (q.type === 'catcher') {
    const total = q.items.length;
    return `
      <section class="card pop-in" style="padding:14px 16px">
        ${headerHtml}
        <div class="mg-status">
          <span>Resolved: <b class="num" id="arc-count">${mg.resolved || 0} / ${total}</b> · Caught Safe: <b class="num" id="arc-good" style="color:var(--mint-dark)">${mg.caughtGood || 0}</b></span>
          <span>Combo: <b class="num" id="arc-combo">x${mg.combo || 1}</b> · Oops: <b class="num" id="mg-mistakes">${mg.mistakes || 0}</b></span>
        </div>
        <div class="arcade-stage-wrap">
          <canvas id="arcade-catcher-cv" class="arcade-canvas" width="640" height="390"></canvas>
          <div class="arcade-controls-row">
            <button type="button" class="btn btn-ghost btn-sm arcade-pad-btn" id="catcher-left">◀ Left</button>
            <span style="font-size:11px;font-weight:700;color:var(--ink-soft);text-align:center">Drag arena or hold</span>
            <button type="button" class="btn btn-ghost btn-sm arcade-pad-btn" id="catcher-right">Right ▶</button>
          </div>
        </div>
        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback || 'Catch SAFE aggregates — dodge raw PII leaks!')}</p>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  if (q.type === 'runner') {
    const waveIdx = Math.min(mg.waveIdx || 0, q.waves.length - 1);
    const wave = q.waves[waveIdx];
    return `
      <section class="card pop-in" style="padding:14px 16px">
        ${headerHtml}
        <div class="mg-status">
          <span>Wave <b class="num" id="arc-wave">${waveIdx + 1} / ${q.waves.length}</b> · Clean: <b class="num" id="arc-good" style="color:var(--mint-dark)">${mg.correctCount || 0}</b></span>
          <span>Mistakes: <b class="num" id="mg-mistakes">${mg.mistakes || 0}</b></span>
        </div>
        <div class="runner-prompt-box" id="runner-wave-q">
          <span class="runner-wave-tag">Checkpoint ${waveIdx + 1}</span>
          <b id="runner-q-text">${escapeHtml(wave?.q || '')}</b>
        </div>
        <div class="arcade-stage-wrap">
          <canvas id="arcade-runner-cv" class="arcade-canvas" width="640" height="350"></canvas>
          <div class="runner-lane-btns">
            <button type="button" class="btn btn-ghost btn-sm" data-lane="0">◀ Left</button>
            <button type="button" class="btn btn-sun btn-sm" data-lane="1">▲ Center</button>
            <button type="button" class="btn btn-ghost btn-sm" data-lane="2">Right ▶</button>
            <button type="button" class="btn btn-mint btn-sm" id="runner-boost" title="Lock lane & sprint">⚡ Boost</button>
          </div>
        </div>
        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback || 'Tap a lane or swipe left/right to pass through the compliant gate!')}</p>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  if (q.type === 'whack') {
    const threatsTotal = q.items.filter((x) => x.target === 'THREAT').length;
    return `
      <section class="card pop-in" style="padding:14px 16px">
        ${headerHtml}
        <div class="mg-status">
          <span>Breaches Busted: <b class="num" id="arc-busted">${mg.blocked || 0} / ${threatsTotal}</b></span>
          <span>Combo: <b class="num" id="arc-combo">x${mg.combo || 1}</b> · Oops: <b class="num" id="mg-mistakes">${mg.mistakes || 0}</b></span>
        </div>
        <div class="whack-grid" id="whack-grid">
          ${Array.from({ length: 6 }, (_, i) => `
            <button type="button" class="whack-slot" data-slot="${i}">
              <div class="whack-port-top">Node 0${i + 1}</div>
              <div class="whack-body">
                <span class="whack-idle-dot">Listening…</span>
              </div>
              <div class="whack-fuse"><i></i></div>
            </button>
          `).join('')}
        </div>
        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback || 'Tap RED threats & phishing links — leave safe VSK syncs untouched!')}</p>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  return '';
}

export function bindArcadeGame(root, q, mg, ctx, teamMeta) {
  if (q.type === 'catcher') {
    return bindCatcherGame(root, q, mg, ctx, teamMeta);
  }
  if (q.type === 'runner') {
    return bindRunnerGame(root, q, mg, ctx, teamMeta);
  }
  if (q.type === 'whack') {
    return bindWhackGame(root, q, mg, ctx);
  }
  return null;
}

function setFeedback(root, text, kind = '') {
  const fb = root.querySelector('#mg-fb');
  if (fb) {
    fb.textContent = text;
    fb.className = `mg-feedback ${kind}`;
  }
}

/* ============================================================================
 * ENGINE 1: DPDP PACKET CATCHER (60fps Canvas Drag + Pads + Keyboard)
 * ========================================================================== */
function bindCatcherGame(root, q, mg, ctx, teamMeta) {
  const cv = root.querySelector('#arcade-catcher-cv');
  if (!cv) return null;
  const g = cv.getContext('2d');
  const W = cv.width;
  const H = cv.height;

  const mascotSprite = new Image();
  mascotSprite.src = teamMeta?.icon || teamMeta?.idle || '/assets/icons/ai_insights.webp';

  mg._doneIds = mg._doneIds || [];
  const doneSet = new Set(mg._doneIds);
  const queue = shuffleArr(q.items.map((it, idx) => ({ ...it, idx })).filter((it) => !doneSet.has(it.idx)));
  const totalItems = q.items.length;
  const activeDrops = [];
  const pops = [];

  let playerX = W / 2;
  let targetX = W / 2;
  let holdDir = 0;
  let resolved = mg.resolved || 0;
  let caughtGood = mg.caughtGood || 0;
  let dodgedBad = mg.dodgedBad || 0;
  let mistakes = mg.mistakes || 0;
  let combo = mg.combo || 1;
  let spawnTimer = 0.7;
  let hintLeft = resolved > 0 ? 0 : 2.0;
  let ended = false;
  let rafId = 0;
  let lastTs = performance.now();
  let shakeTime = 0;

  const updateHud = () => {
    const cEl = root.querySelector('#arc-count');
    const gEl = root.querySelector('#arc-good');
    const kEl = root.querySelector('#arc-combo');
    const mEl = root.querySelector('#mg-mistakes');
    if (cEl) cEl.textContent = `${resolved} / ${totalItems}`;
    if (gEl) gEl.textContent = String(caughtGood);
    if (kEl) kEl.textContent = `x${combo}`;
    if (mEl) mEl.textContent = String(mistakes);
    mg.resolved = resolved;
    mg.caughtGood = caughtGood;
    mg.dodgedBad = dodgedBad;
    mg.mistakes = mistakes;
    mg.combo = combo;
  };

  const finish = async () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(rafId);
    const rect = cv.getBoundingClientRect();
    boom(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);
    try {
      await ctx.submitMission(q.index, { caughtGood, dodgedBad }, mistakes);
    } catch { /* ignore */ }
  };

  const pointerToX = (ev) => {
    const r = cv.getBoundingClientRect();
    return Math.max(58, Math.min(W - 58, ((ev.clientX - r.left) / r.width) * W));
  };

  let dragging = false;
  cv.onpointerdown = (ev) => {
    dragging = true;
    targetX = pointerToX(ev);
    cv.setPointerCapture(ev.pointerId);
  };
  cv.onpointermove = (ev) => {
    if (!dragging) return;
    targetX = pointerToX(ev);
  };
  cv.onpointerup = () => { dragging = false; };

  const leftBtn = root.querySelector('#catcher-left');
  const rightBtn = root.querySelector('#catcher-right');
  if (leftBtn) {
    leftBtn.onpointerdown = () => { holdDir = -1; };
    leftBtn.onpointerup = leftBtn.onpointerleave = () => { if (holdDir < 0) holdDir = 0; };
  }
  if (rightBtn) {
    rightBtn.onpointerdown = () => { holdDir = 1; };
    rightBtn.onpointerup = rightBtn.onpointerleave = () => { if (holdDir > 0) holdDir = 0; };
  }

  const onKeyDown = (ev) => {
    if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') holdDir = -1;
    if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') holdDir = 1;
  };
  const onKeyUp = (ev) => {
    if (['ArrowLeft', 'a', 'A', 'ArrowRight', 'd', 'D'].includes(ev.key)) holdDir = 0;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const step = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (hintLeft > 0) hintLeft = Math.max(0, hintLeft - dt);

    if (holdDir !== 0) {
      targetX = Math.max(58, Math.min(W - 58, playerX + holdDir * 440 * dt));
    }
    playerX += (targetX - playerX) * Math.min(1, dt * 15);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (hintLeft > 0) hintLeft = Math.max(0, hintLeft - dt);

    spawnTimer -= dt;
    if (queue.length > 0 && spawnTimer <= 0 && activeDrops.length < 2) {
      const next = queue.shift();
      // Keep lanes well spaced and easy to read on mobile
      const laneX = activeDrops.length === 1 && activeDrops[0].x < W / 2
        ? W * (0.58 + Math.random() * 0.25)
        : activeDrops.length === 1
          ? W * (0.17 + Math.random() * 0.25)
          : W * (0.2 + Math.random() * 0.6);
      activeDrops.push({
        ...next,
        x: Math.max(102, Math.min(W - 102, laneX)),
        y: -36,
        vy: 82 + Math.min(28, resolved * 3),
        w: 196,
        h: 48,
      });
      spawnTimer = 1.9;
    }

    const catchY = H - 72;
    for (let i = activeDrops.length - 1; i >= 0; i--) {
      const d = activeDrops[i];
      d.y += d.vy * dt;

      const hitBasket = (d.y + d.h / 2 >= catchY - 22) && (d.y - d.h / 2 <= catchY + 26) && Math.abs(d.x - playerX) <= 78;
      if (hitBasket) {
        activeDrops.splice(i, 1);
        resolved++;
        mg._doneIds.push(d.idx);
        if (d.target === 'GOOD') {
          caughtGood++;
          combo = Math.min(5, combo + 1);
          sfx.playLock();
          vibrate(14);
          pops.push({ x: playerX, y: catchY - 30, text: `+100 ✓`, color: '#137D5F', life: 0.9 });
          setFeedback(root, `Safe Catch! ${d.why || d.text}`, 'ok');
          ctx.onMood?.('happy');
        } else {
          mistakes++;
          combo = 1;
          shakeTime = 0.35;
          sfx.playTick(true);
          vibrate([15, 25, 15]);
          pops.push({ x: playerX, y: catchY - 30, text: `DPDP Leak!`, color: '#BD4533', life: 1.0 });
          setFeedback(root, `Dodge violations! ${d.why || d.text}`, 'bad');
          ctx.onMood?.('think');
        }
        updateHud();
        ctx.sendProgress(resolved, totalItems);
      } else if (d.y - d.h / 2 > H - 10) {
        activeDrops.splice(i, 1);
        resolved++;
        mg._doneIds.push(d.idx);
        if (d.target === 'BAD') {
          dodgedBad++;
          pops.push({ x: d.x, y: H - 24, text: `Blocked ✓`, color: '#1E40AF', life: 0.8 });
          setFeedback(root, `Clean dodge! Avoided: ${d.text}`, 'ok');
        } else {
          combo = 1;
          pops.push({ x: d.x, y: H - 24, text: `Missed Safe`, color: '#B87A08', life: 0.8 });
          setFeedback(root, `Missed safe data: ${d.text}`, '');
        }
        updateHud();
        ctx.sendProgress(resolved, totalItems);
      }
    }

    for (let i = pops.length - 1; i >= 0; i--) {
      pops[i].y -= 38 * dt;
      pops[i].life -= dt;
      if (pops[i].life <= 0) pops.splice(i, 1);
    }

    // Render arena
    g.save();
    if (shakeTime > 0) {
      g.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);
    }
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#EEF4FF');
    bg.addColorStop(0.84, '#F9FCFF');
    bg.addColorStop(1, '#DCF8EF');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // Subtle vertical guides & grass floor
    g.strokeStyle = 'rgba(64,87,214,0.08)';
    g.lineWidth = 2;
    for (let gx = 80; gx < W; gx += 80) {
      g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, H - 30); g.stroke();
    }
    g.fillStyle = '#91D5AC';
    g.fillRect(0, H - 26, W, 26);

    // Draw falling packets as neutral crisp capsules so player reads content
    for (const d of activeDrops) {
      drawRoundedRect(g, d.x - d.w / 2, d.y - d.h / 2, d.w, d.h, 14);
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = '#0F172A';
      g.stroke();

      // Top indicator chip
      g.fillStyle = '#FFF2CE';
      drawRoundedRect(g, d.x - d.w / 2 + 8, d.y - 14, 26, 26, 8);
      g.fill();
      g.fillStyle = '#0F172A';
      g.font = 'bold 14px "DM Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('📦', d.x - d.w / 2 + 21, d.y - 1);

      g.font = '700 13px "DM Sans", sans-serif';
      g.textAlign = 'left';
      const lines = wrapText(g, d.text, d.w - 48);
      const startY = d.y - ((lines.length - 1) * 7.5);
      lines.forEach((ln, li) => g.fillText(ln, d.x - d.w / 2 + 40, startY + li * 15));
    }

    // Draw Mascot Shield Catcher Tray
    const bx = playerX;
    const by = catchY;
    drawRoundedRect(g, bx - 64, by + 4, 128, 30, 14);
    g.fillStyle = teamMeta?.color || '#D97706';
    g.fill();
    g.lineWidth = 3.5;
    g.strokeStyle = '#0F172A';
    g.stroke();
    if (mascotSprite.complete && mascotSprite.naturalWidth) {
      g.drawImage(mascotSprite, bx - 24, by - 36, 48, 48);
    }
    g.fillStyle = '#0F172A';
    g.font = '800 12px "Bricolage Grotesque", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SAFE SHIELD', bx, by + 20);

    // Floating score pops
    for (const p of pops) {
      g.globalAlpha = Math.max(0, p.life);
      g.fillStyle = p.color;
      g.font = '800 16px "Bricolage Grotesque", sans-serif';
      g.textAlign = 'center';
      g.fillText(p.text, p.x, p.y);
      g.globalAlpha = 1;
    }

    if (hintLeft > 0) {
      g.globalAlpha = Math.min(1, hintLeft);
      drawRoundedRect(g, W / 2 - 145, 18, 290, 36, 18);
      g.fillStyle = '#0F172A';
      g.fill();
      g.fillStyle = '#D97706';
      g.font = '800 14px "DM Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('👆 Slide / Drag Left or Right!', W / 2, 36);
      g.globalAlpha = 1;
    }
    g.restore();

    if (queue.length === 0 && activeDrops.length === 0 && !ended) {
      ctx.onMood?.('celebrate');
      finish();
      return;
    }
    if (!ended) rafId = requestAnimationFrame(step);
  };

  rafId = requestAnimationFrame(step);
  return () => {
    ended = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}

/* ============================================================================
 * ENGINE 2: 3-LANE VIDYA DASH (Swipe / Tap Lane / Keyboard Runner)
 * ========================================================================== */
function bindRunnerGame(root, q, mg, ctx, teamMeta) {
  const cv = root.querySelector('#arcade-runner-cv');
  if (!cv) return null;
  const g = cv.getContext('2d');
  const W = cv.width;
  const H = cv.height;

  const mascotSprite = new Image();
  mascotSprite.src = teamMeta?.icon || teamMeta?.celebrate || '/assets/icons/attendance.webp';

  const waves = q.waves || [];
  mg._choices = mg._choices || [];
  const choices = mg._choices;
  let waveIdx = Math.max(mg.waveIdx || 0, choices.length);
  let lane = 1;
  let runnerX = W / 2;
  let gateY = 8;
  let gateSpeed = 58 + waveIdx * 6; // comfortable ~4.2s per checkpoint
  let stripeOffset = 0;
  let pauseAfterHit = 0;
  let mistakes = mg.mistakes || 0;
  let correctCount = mg.correctCount || 0;
  let ended = false;
  let rafId = 0;
  let lastTs = performance.now();

  const laneCenter = (l) => W * (l === 0 ? 0.175 : l === 1 ? 0.5 : 0.825);

  const syncWaveDom = () => {
    const cur = waves[Math.min(waveIdx, waves.length - 1)];
    const qt = root.querySelector('#runner-q-text');
    const wt = root.querySelector('.runner-wave-tag');
    const aw = root.querySelector('#arc-wave');
    const ag = root.querySelector('#arc-good');
    const mk = root.querySelector('#mg-mistakes');
    if (qt && cur) qt.textContent = cur.q;
    if (wt) wt.textContent = `Checkpoint ${Math.min(waveIdx + 1, waves.length)}`;
    if (aw) aw.textContent = `${Math.min(waveIdx + 1, waves.length)} / ${waves.length}`;
    if (ag) ag.textContent = String(correctCount);
    if (mk) mk.textContent = String(mistakes);
    mg.waveIdx = waveIdx;
    mg.correctCount = correctCount;
    mg.mistakes = mistakes;
  };

  const setLane = (newLane) => {
    const clamped = Math.max(0, Math.min(2, newLane));
    if (clamped !== lane) {
      lane = clamped;
      sfx.playTick(false);
      root.querySelectorAll('[data-lane]').forEach((b) => {
        b.classList.toggle('btn-sun', Number(b.dataset.lane) === lane);
        b.classList.toggle('btn-ghost', Number(b.dataset.lane) !== lane);
      });
    }
  };

  let boostActive = false;
  let hintLeft = waveIdx > 0 ? 0 : 2.0;
  const boostBtn = root.querySelector('#runner-boost');
  if (boostBtn) {
    boostBtn.onclick = () => { if (!pauseAfterHit && !ended) boostActive = true; };
  }
  root.querySelectorAll('[data-lane]').forEach((b) => {
    b.onclick = () => { setLane(Number(b.dataset.lane)); };
  });

  // Canvas tap or swipe left/right
  let swipeStartX = null;
  cv.onpointerdown = (ev) => {
    swipeStartX = ev.clientX;
  };
  cv.onpointerup = (ev) => {
    if (swipeStartX !== null && Math.abs(ev.clientX - swipeStartX) > 28) {
      setLane(lane + (ev.clientX > swipeStartX ? 1 : -1));
    } else {
      const r = cv.getBoundingClientRect();
      const relX = (ev.clientX - r.left) / r.width;
      setLane(relX < 0.34 ? 0 : relX < 0.67 ? 1 : 2);
    }
    swipeStartX = null;
  };

  const onKeyDown = (ev) => {
    if (ev.key === 'ArrowLeft' || ev.key === 'a') setLane(lane - 1);
    else if (ev.key === 'ArrowRight' || ev.key === 'd') setLane(lane + 1);
    else if (ev.key === ' ' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!pauseAfterHit && !ended) boostActive = true;
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const finish = async () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(rafId);
    const r = cv.getBoundingClientRect();
    boom(r.left + r.width / 2, r.top + r.height / 2, 26);
    try {
      await ctx.submitMission(q.index, { choices }, mistakes);
    } catch { /* ignore */ }
  };

  const step = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (hintLeft > 0) hintLeft = Math.max(0, hintLeft - dt);

    runnerX += (laneCenter(lane) - runnerX) * Math.min(1, dt * 16);
    stripeOffset = (stripeOffset + dt * (boostActive ? 360 : 180)) % 44;

    if (pauseAfterHit > 0) {
      pauseAfterHit -= dt;
      if (pauseAfterHit <= 0) {
        pauseAfterHit = 0;
        boostActive = false;
        waveIdx++;
        if (waveIdx >= waves.length) {
          finish();
          return;
        }
        gateY = 8;
        gateSpeed = 58 + waveIdx * 6;
        syncWaveDom();
      }
    } else if (waveIdx < waves.length) {
      gateY += dt * (boostActive ? 420 : gateSpeed);
      if (gateY >= H - 96) {
        const w = waves[waveIdx];
        choices.push(lane);
        if (lane === Number(w.correct)) {
          correctCount++;
          sfx.playLock();
          vibrate(18);
          setFeedback(root, `✓ Great dash! ${w.why || ''}`, 'ok');
          ctx.onMood?.('happy');
        } else {
          mistakes++;
          sfx.playTick(true);
          vibrate([15, 25, 15]);
          setFeedback(root, `✕ Wrong gate! ${w.why || ''}`, 'bad');
          ctx.onMood?.('think');
        }
        syncWaveDom();
        ctx.sendProgress(choices.length, waves.length);
        pauseAfterHit = 0.72;
      }
    }

    // Draw 3-Lane Highway
    g.fillStyle = '#0F172A';
    g.fillRect(0, 0, W, H);
    for (let li = 0; li < 3; li++) {
      g.fillStyle = li === lane ? 'rgba(255,190,69,0.14)' : 'rgba(255,255,255,0.04)';
      g.fillRect(li * (W / 3) + 6, 0, W / 3 - 12, H);
    }

    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 4;
    g.setLineDash([22, 22]);
    g.lineDashOffset = -stripeOffset;
    for (const dx of [W / 3, (W * 2) / 3]) {
      g.beginPath(); g.moveTo(dx, 0); g.lineTo(dx, H); g.stroke();
    }
    g.setLineDash([]);

    // Draw incoming 3-gate wave row
    if (waveIdx < waves.length) {
      const curWave = waves[waveIdx];
      curWave.lanes.forEach((lbl, li) => {
        const gx = li * (W / 3) + 12;
        const gw = W / 3 - 24;
        const gh = 68;
        const isHit = pauseAfterHit > 0 && li === lane;
        const isRight = pauseAfterHit > 0 && li === Number(curWave.correct);
        drawRoundedRect(g, gx, gateY, gw, gh, 14);
        g.fillStyle = isRight ? '#DCF8EF' : isHit ? '#FFE7E2' : '#FFFFFF';
        g.fill();
        g.lineWidth = 3.5;
        g.strokeStyle = isRight ? '#137D5F' : isHit ? '#BD4533' : (li === lane ? '#D97706' : '#1E40AF');
        g.stroke();

        g.fillStyle = '#0F172A';
        g.font = '800 13px "DM Sans", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const lines = wrapText(g, lbl, gw - 18);
        const midY = gateY + gh / 2 - ((lines.length - 1) * 7.5);
        lines.forEach((ln, k) => g.fillText(ln, gx + gw / 2, midY + k * 15));
      });
    }

    // Draw sprinting Mascot
    const bob = Math.sin(now / 95) * 4;
    g.beginPath();
    g.ellipse(runnerX, H - 30, 28, 9, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fill();
    if (mascotSprite.complete && mascotSprite.naturalWidth) {
      g.drawImage(mascotSprite, runnerX - 30, H - 86 + bob, 60, 60);
    }

    if (hintLeft > 0) {
      g.globalAlpha = Math.min(1, hintLeft);
      drawRoundedRect(g, W / 2 - 150, H - 135, 300, 34, 17);
      g.fillStyle = '#D97706';
      g.fill();
      g.fillStyle = '#0F172A';
      g.font = '800 13px "DM Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('👆 Tap a Lane or Swipe Left / Right!', W / 2, H - 118);
      g.globalAlpha = 1;
    }

    if (!ended) rafId = requestAnimationFrame(step);
  };

  syncWaveDom();
  rafId = requestAnimationFrame(step);
  return () => {
    ended = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown);
  };
}

/* ============================================================================
 * ENGINE 3: BREACH BUSTER (6-Node Live Reflex Arcade)
 * ========================================================================== */
function bindWhackGame(root, q, mg, ctx) {
  const grid = root.querySelector('#whack-grid');
  if (!grid) return null;

  const items = q.items || [];
  const threatsTotal = Math.max(1, items.filter((x) => x.target === 'THREAT').length);
  const slots = Array.from({ length: 6 }, () => ({ active: null, expiresAt: 0, spawnedAt: 0 }));
  mg._busted = mg._busted || [];
  const bustedIds = new Set(mg._busted);
  const pendingIndices = shuffleArr(items.map((_, i) => i).filter((i) => !bustedIds.has(i)));

  let blocked = bustedIds.size;
  let mistakes = mg.mistakes || 0;
  let combo = mg.combo || 1;
  let closed = false;

  const updateHud = () => {
    const bEl = root.querySelector('#arc-busted');
    const cEl = root.querySelector('#arc-combo');
    const mEl = root.querySelector('#mg-mistakes');
    if (bEl) bEl.textContent = `${blocked} / ${threatsTotal}`;
    if (cEl) cEl.textContent = `x${combo}`;
    if (mEl) mEl.textContent = String(mistakes);
    mg.blocked = blocked;
    mg.mistakes = mistakes;
    mg.combo = combo;
  };

  const renderSlots = (now) => {
    slots.forEach((slot, idx) => {
      const btn = grid.querySelector(`[data-slot="${idx}"]`);
      if (!btn) return;
      const body = btn.querySelector('.whack-body');
      const fuse = btn.querySelector('.whack-fuse i');
      if (slot.active) {
        const pct = Math.max(0, Math.min(100, ((slot.expiresAt - now) / (slot.expiresAt - slot.spawnedAt)) * 100));
        if (!btn.classList.contains('live') || btn.dataset.itemIdx !== String(slot.active.idx)) {
          btn.classList.add('live');
          btn.dataset.itemIdx = String(slot.active.idx);
          body.innerHTML = `<span class="whack-msg">${escapeHtml(slot.active.text)}</span>`;
        }
        if (fuse) fuse.style.width = `${pct}%`;
      } else {
        if (btn.classList.contains('live')) {
          btn.classList.remove('live');
          delete btn.dataset.itemIdx;
          body.innerHTML = `<span class="whack-idle-dot">Listening…</span>`;
          if (fuse) fuse.style.width = '0%';
        }
      }
    });
  };

  const finish = async () => {
    if (closed) return;
    closed = true;
    clearInterval(timerId);
    const r = grid.getBoundingClientRect();
    boom(r.left + r.width / 2, r.top + r.height / 2, 24);
    try {
      await ctx.submitMission(q.index, { blocked }, mistakes);
    } catch { /* ignore */ }
  };

  const spawnNext = (now) => {
    const activeCount = slots.filter((s) => s.active).length;
    if (activeCount >= 3 || pendingIndices.length === 0) return;
    const freeIdx = shuffleArr([0, 1, 2, 3, 4, 5]).find((i) => !slots[i].active);
    if (freeIdx === undefined) return;
    const itemIdx = pendingIndices.shift();
    const itemObj = items[itemIdx];
    slots[freeIdx] = {
      active: { ...itemObj, idx: itemIdx },
      spawnedAt: now,
      expiresAt: now + (itemObj.target === 'THREAT' ? 3500 : 2300),
    };
  };

  grid.querySelectorAll('.whack-slot').forEach((btn) => {
    btn.onclick = (ev) => {
      if (closed) return;
      const sIdx = Number(btn.dataset.slot);
      const cur = slots[sIdx];
      if (!cur.active) return;
      const item = cur.active;
      slots[sIdx] = { active: null, expiresAt: 0, spawnedAt: 0 };

      if (item.target === 'THREAT') {
        if (!bustedIds.has(item.idx)) {
          bustedIds.add(item.idx);
          mg._busted.push(item.idx);
          blocked = bustedIds.size;
        }
        combo = Math.min(5, combo + 1);
        sfx.playLock();
        vibrate(15);
        boom(ev.clientX || btn.getBoundingClientRect().left + 60, ev.clientY || btn.getBoundingClientRect().top + 40, 14);
        btn.classList.add('hit-ok');
        setTimeout(() => btn.classList.remove('hit-ok'), 320);
        setFeedback(root, `💥 Blocked! ${item.why || item.text}`, 'ok');
        ctx.onMood?.('happy');
        ctx.sendProgress(blocked, threatsTotal);
      } else {
        mistakes++;
        combo = 1;
        sfx.playTick(true);
        vibrate([12, 22, 12]);
        btn.classList.add('hit-bad');
        setTimeout(() => btn.classList.remove('hit-bad'), 350);
        setFeedback(root, `Oops! Safe query: ${item.why || item.text}`, 'bad');
        ctx.onMood?.('think');
      }
      updateHud();
      renderSlots(performance.now());
      if (blocked >= threatsTotal) {
        finish();
      }
    };
  });

  // Spawn initial two immediately for snappy feel
  const t0 = performance.now();
  spawnNext(t0);
  spawnNext(t0);
  renderSlots(t0);

  let lastSpawn = t0;
  const timerId = setInterval(() => {
    if (closed) return;
    const now = performance.now();
    slots.forEach((s, i) => {
      if (s.active && now >= s.expiresAt) {
        const missed = s.active;
        slots[i] = { active: null, expiresAt: 0, spawnedAt: 0 };
        if (missed.target === 'THREAT' && !bustedIds.has(missed.idx)) {
          // Give one extra chance in queue if unbusted
          pendingIndices.push(missed.idx);
        }
      }
    });
    if (now - lastSpawn >= 720) {
      spawnNext(now);
      lastSpawn = now;
    }
    renderSlots(now);
  }, 80);

  return () => {
    closed = true;
    clearInterval(timerId);
  };
}
