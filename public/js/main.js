import { sfx } from './audio.js';
import { boom, celebrateScreen, toast, vibrate } from './fx.js';
import { SessionClient } from './net.js';
import { renderLanding, bindLanding } from './views/landing.js';
import { renderMobile, bindMobile } from './views/mobile.js';
import { renderLed, spawnLedSticker } from './views/led.js';
import { renderHostDesk, renderHostRoom, bindHost } from './views/host.js';
import { renderAnalytics } from './views/analytics.js';

const params = new URLSearchParams(location.search);
const roomCode = (params.get('room') || '').toUpperCase();
const view = params.get('view') || 'play';

const appEl = document.getElementById('app');
if (view === 'led') document.body.classList.add('mode-led');

const state = {
  content: null,
  lanInfo: null,
  snap: null,
  client: null,
  connected: false,
  hostKey: sessionStorage.getItem('vsk-host-key') || '',
  playerId: roomCode ? localStorage.getItem(`vsk-player:${roomCode}`) || '' : '',
  local: { sliderVal: 18 },
  lastSignature: '',
  lastBurstId: 0,
  lastCountdownTick: null,
  lastPhase: '',
  lastQ: -1,
};

function getTimeLeft() {
  if (!state.snap) return 0;
  const cfg = state.snap.config;
  if (cfg.paused) return cfg.paused_left || 0;
  if (!cfg.phase_end) return 0;
  const nowSec = state.client ? state.client.nowSec() : Date.now() / 1000;
  return Math.max(0, cfg.phase_end - nowSec);
}

/**
 * Lightweight 150ms timer update so countdown rings/bars glide smoothly
 * without tearing down interactive inputs or range sliders.
 */
function updateLiveTimers() {
  if (!state.snap) return;
  const cfg = state.snap.config;
  const left = getTimeLeft();

  if (cfg.round === 1 && cfg.phase === 'countdown') {
    const step = Math.ceil(left);
    if (step !== state.lastCountdownTick) {
      state.lastCountdownTick = step;
      sfx.playCountdown(step);
      render();
    }
    return;
  }

  // Soft patch LED / Host timer labels
  const ledTimer = document.getElementById('led-timer');
  if (ledTimer && !cfg.paused && cfg.phase_end) {
    if (cfg.phase === 'question') {
      ledTimer.textContent = String(Math.ceil(left));
      ledTimer.classList.toggle('urgent', left <= 5);
    } else if (cfg.phase === 'reveal') {
      ledTimer.textContent = `Next in ${Math.max(1, Math.ceil(left))}s`;
    } else if (cfg.phase === 'podium') {
      ledTimer.textContent = `${Math.max(1, Math.ceil(left))}s`;
    }
  }

  const hostTimer = document.getElementById('host-timer');
  if (hostTimer && !cfg.paused && cfg.phase_end) {
    hostTimer.textContent = `${Math.ceil(left)}s`;
  }

  // Mobile question smooth progress bar + speed estimate + audio ticks
  if (view === 'play' && cfg.round === 1 && cfg.phase === 'question' && !cfg.paused) {
    const dur = Math.max(1, cfg.q_duration);
    const pct = Math.max(0, Math.min(100, (left / dur) * 100));
    const fill = document.querySelector('.rush-timer-fill');
    if (fill) {
      fill.style.width = `${pct}%`;
      fill.classList.toggle('urgent', left <= 5);
    }
    const pill = document.querySelector('.m-hud ~ section .pill');
    if (pill) pill.textContent = `⏱ ${Math.ceil(left)}s`;

    const lockBtn = document.getElementById('lock-btn');
    if (lockBtn) {
      const sp = Math.round(300 * (left / dur));
      lockBtn.textContent = `LOCK IN ANSWER! (+${sp} speed)`;
    }
  }

  // Final 5s urgency audio ticks on LED & active phones
  if (cfg.round === 1 && cfg.phase === 'question' && !cfg.paused) {
    const sec = Math.ceil(left);
    if (sec <= 5 && sec >= 1 && sec !== state.lastCountdownTick) {
      state.lastCountdownTick = sec;
      if (view === 'led' || (view === 'play' && state.snap.me && !state.snap.me.currentAnswer)) {
        sfx.playTick(sec <= 3);
      }
    }
  }
}

function handleStateUpdate(snap) {
  const prevPhase = state.lastPhase;
  const prevQ = state.lastQ;
  const prevBurst = state.lastBurstId;

  state.snap = snap;
  state.lastPhase = snap.config.phase;
  state.lastQ = snap.config.q_idx;

  // Reset mobile dial to neutral 18 when a new question starts
  if (prevQ !== snap.config.q_idx || (prevPhase !== 'question' && snap.config.phase === 'question')) {
    state.local.sliderVal = 18;
    state.lastCountdownTick = null;
  }

  // Trigger celebratory audio & confetti on Reveal / Podium!
  if (snap.config.last_burst_id > prevBurst) {
    state.lastBurstId = snap.config.last_burst_id;
    if (snap.config.phase === 'reveal') {
      sfx.playReveal();
      if (view === 'led') celebrateScreen();
    } else if (snap.config.phase === 'podium') {
      sfx.playVictory();
      celebrateScreen();
    }
  }

  // Avoid tearing down DOM if mobile player is actively dragging the slider in the same question
  const sliderActive = document.activeElement?.id === 'rush-slider' || document.activeElement?.id === 'reset-confirm';
  const sig = JSON.stringify({
    r: snap.config.round,
    p: snap.config.phase,
    q: snap.config.q_idx,
    paused: snap.config.paused,
    auto: snap.config.auto_advance,
    meAns: Boolean(snap.me?.currentAnswer),
    meId: snap.me?.id,
    tp: snap.stats.totalPlayers,
    sub: snap.stats.submittedCurrent,
    us: snap.stats.uniqueStates,
    lb: snap.leaderboard.map((x) => `${x.teamIndex}:${x.score}:${x.submittedNow}:${x.memberCount}`),
  });

  if (sliderActive && prevPhase === snap.config.phase && prevQ === snap.config.q_idx) {
    // Only update submission counter subtly if slider is held
    return;
  }

  if (sig !== state.lastSignature || view === 'analytics') {
    state.lastSignature = sig;
    render();
  }
}

const actions = {
  async join({ state: st, role, name }) {
    try {
      const res = await state.client.post('join', { state: st, role, name });
      state.playerId = res.id;
      state.client.playerId = res.id;
      localStorage.setItem(`vsk-player:${roomCode}`, res.id);
      vibrate(25);
      sfx.playLock();
      // Reconnect WS with player identity bound
      state.client.destroy();
      connectRoomClient();
      await state.client.fetchState();
      celebrateScreen();
    } catch (err) {
      toast(err.message);
    }
  },

  async createRoom({ hostKey, qDuration, autoAdvance }) {
    try {
      sessionStorage.setItem('vsk-host-key', hostKey);
      const res = await fetch('/api/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Host': hostKey },
        body: JSON.stringify({ qDuration, autoAdvance }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      location.href = `/?view=host&room=${encodeURIComponent(data.code)}`;
    } catch (err) {
      toast(err.message);
    }
  },

  async hostAction(act, extra = {}) {
    try {
      await state.client.post('host', { act, ...extra });
      await state.client.fetchState();
    } catch (err) {
      toast(err.message);
    }
  },

  async exportFile(fmt) {
    try {
      const res = await fetch(`/api/${encodeURIComponent(roomCode)}/export?format=${fmt}`, {
        headers: { 'X-Host': state.hostKey },
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `VSK-PLAY-${roomCode}.${fmt}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    } catch (err) {
      toast(err.message);
    }
  },
};

function render() {
  if (!state.content) return;
  const timeLeft = getTimeLeft();

  if (!roomCode) {
    if (view === 'host') {
      appEl.innerHTML = renderHostDesk({
        content: state.content,
        hostKey: state.hostKey,
        lanInfo: state.lanInfo,
        soundEnabled: sfx.enabled,
      });
      bindHost(appEl, { ...actions, local: state.local });
    } else {
      appEl.innerHTML = renderLanding({ content: state.content, soundEnabled: sfx.enabled });
      bindLanding(appEl);
    }
    return;
  }

  if (!state.snap) {
    appEl.innerHTML = `
      <main class="console-wrap" style="text-align:center;padding-top:60px">
        <div class="card" style="max-width:460px;margin:0 auto">
          <h2 style="font-size:26px">Connecting to Room ${roomCode}…</h2>
          <p style="color:var(--ink-soft)">Syncing with the authoritative session.</p>
        </div>
      </main>
    `;
    return;
  }

  if (view === 'led') {
    appEl.innerHTML = renderLed({
      snap: state.snap,
      content: state.content,
      timeLeft,
      connected: state.connected,
      soundEnabled: sfx.enabled,
    });
  } else if (view === 'host') {
    appEl.innerHTML = renderHostRoom({
      snap: state.snap,
      content: state.content,
      timeLeft,
      connected: state.connected,
      soundEnabled: sfx.enabled,
      lanInfo: state.lanInfo,
    });
    bindHost(appEl, { ...actions, local: state.local });
  } else if (view === 'analytics') {
    appEl.innerHTML = renderAnalytics({
      snap: state.snap,
      content: state.content,
      connected: state.connected,
      soundEnabled: sfx.enabled,
    });
  } else {
    appEl.innerHTML = renderMobile({
      snap: state.snap,
      content: state.content,
      local: state.local,
      timeLeft,
      connected: state.connected,
      soundEnabled: sfx.enabled,
    });
    bindMobile(appEl, { ...actions, local: state.local });
  }
}

function connectRoomClient() {
  state.client = new SessionClient({
    code: roomCode,
    view,
    playerId: state.playerId,
    hostKey: state.hostKey,
    onState: handleStateUpdate,
    onSticker: (sticker) => {
      if (view === 'led') {
        sfx.playSticker();
        spawnLedSticker(sticker);
      }
    },
    onStatus: (ok) => {
      state.connected = ok;
      document.querySelectorAll('.dot-live').forEach((d) => d.classList.toggle('off', !ok));
    },
  });
  state.client.connect();
}

appEl.addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-action]');
  if (!btn) return;
  const act = btn.dataset.action;

  if (act === 'toggle-sound') {
    sfx.toggle();
    render();
    return;
  }
  if (act === 'fullscreen') {
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      /* ignore */
    }
    return;
  }
  if (act === 'sticker') {
    const stickerId = Number(btn.dataset.id);
    vibrate(14);
    sfx.playSticker();
    const r = btn.getBoundingClientRect();
    boom(r.left + r.width / 2, r.top + r.height / 2, 12);
    state.client.post('sticker', { stickerId }).catch((e) => toast(e.message));
    return;
  }
  if (act === 'preset') {
    state.local.sliderVal = Number(btn.dataset.val);
    const sl = document.getElementById('rush-slider');
    const dp = document.getElementById('dial-display');
    if (sl) sl.value = String(state.local.sliderVal);
    if (dp) dp.textContent = String(state.local.sliderVal);
    document.querySelectorAll('[data-action="preset"]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.val) === state.local.sliderVal);
    });
    vibrate(10);
    return;
  }
  if (act === 'nudge') {
    const next = Math.max(0, Math.min(36, (state.local.sliderVal ?? 18) + Number(btn.dataset.val)));
    state.local.sliderVal = next;
    const sl = document.getElementById('rush-slider');
    const dp = document.getElementById('dial-display');
    if (sl) sl.value = String(next);
    if (dp) dp.textContent = String(next);
    document.querySelectorAll('[data-action="preset"]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.val) === next);
    });
    vibrate(8);
    return;
  }
  if (act === 'lock-answer') {
    if (!state.snap || btn.disabled) return;
    btn.disabled = true;
    const estimate = state.local.sliderVal ?? 18;
    const qIdx = state.snap.config.q_idx;
    const r = btn.getBoundingClientRect();
    try {
      await state.client.post('answer', { qIdx, estimate });
      vibrate([22, 25, 22]);
      sfx.playLock();
      boom(r.left + r.width / 2, r.top + r.height / 2, 28);
      await state.client.fetchState();
    } catch (err) {
      btn.disabled = false;
      toast(err.message);
    }
  }
});

(async () => {
  const [contentRes, infoRes] = await Promise.all([
    fetch('/data/content.json'),
    fetch('/api/info'),
  ]);
  state.content = await contentRes.json();
  state.lanInfo = await infoRes.json();

  if (roomCode) {
    if (view === 'host' && !state.hostKey) {
      // Prompt clean host auth if someone pasted host room link without key in sessionStorage
      appEl.innerHTML = renderHostDesk({
        content: state.content,
        hostKey: '',
        lanInfo: state.lanInfo,
        soundEnabled: sfx.enabled,
      });
      const codeInput = document.getElementById('host-recover-code');
      if (codeInput) codeInput.value = roomCode;
      bindHost(appEl, { ...actions, local: state.local });
      return;
    }
    connectRoomClient();
    try {
      await state.client.fetchState();
    } catch (err) {
      if (view === 'host') {
        sessionStorage.removeItem('vsk-host-key');
        state.hostKey = '';
        appEl.innerHTML = renderHostDesk({
          content: state.content,
          hostKey: '',
          lanInfo: state.lanInfo,
          soundEnabled: sfx.enabled,
        });
        const codeInput = document.getElementById('host-recover-code');
        if (codeInput) codeInput.value = roomCode;
        bindHost(appEl, { ...actions, local: state.local });
        toast(err.message);
      } else {
        appEl.innerHTML = `
          <main class="console-wrap" style="text-align:center;padding-top:60px">
            <div class="card" style="max-width:460px;margin:0 auto">
              <h2 style="font-size:26px">Room Not Found</h2>
              <p style="color:var(--ink-soft)">${err.message}</p>
              <a class="btn" href="/">Back to Entrance</a>
            </div>
          </main>
        `;
      }
    }
  } else {
    render();
  }

  setInterval(updateLiveTimers, 150);
})();
