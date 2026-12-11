import { sfx } from './audio.js';
import { boom, celebrateScreen, toast, vibrate } from './fx.js';
import { SessionClient } from './net.js';
import { arcadeHref } from './components.js';
import { i18n } from './i18n.js';
import { renderLanding, bindLanding } from './views/landing.js';
import { renderMobile, bindMobile, initMiniGameState } from './views/mobile.js';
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
  local: { mg: null },
  lastSignature: '',
  lastBurstId: 0,
  lastCountdownTick: null,
  lastPhase: '',
  lastPaused: false,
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

  const ledTimer = document.getElementById('led-timer');
  if (ledTimer && !cfg.paused && cfg.phase_end) {
    if (cfg.phase === 'question' || cfg.phase === 'investigate') {
      ledTimer.textContent = String(Math.ceil(left));
      ledTimer.classList.toggle('urgent', left <= 5);
    } else if (cfg.phase === 'reveal' || cfg.phase === 'r2_reveal') {
      ledTimer.textContent = `Next in ${Math.max(1, Math.ceil(left))}s`;
    } else if (cfg.phase === 'podium') {
      ledTimer.textContent = `${Math.max(1, Math.ceil(left))}s`;
    }
  }

  const hostTimer = document.getElementById('host-timer');
  if (hostTimer && !cfg.paused && cfg.phase_end) {
    hostTimer.textContent = `${Math.ceil(left)}s`;
  }

  if (view === 'play' && ((cfg.round === 1 && cfg.phase === 'question') || (cfg.round === 2 && cfg.phase === 'investigate')) && !cfg.paused) {
    const dur = Math.max(1, cfg.q_duration);
    const pct = Math.max(0, Math.min(100, (left / dur) * 100));
    const fill = document.querySelector('.rush-timer-fill');
    if (fill) {
      fill.style.width = `${pct}%`;
      fill.classList.toggle('urgent', left <= 5);
    }
    const rNum = document.querySelector('.rush-timer-num');
    if (rNum) {
      rNum.textContent = `${Math.ceil(left)}s`;
      rNum.classList.toggle('urgent', left <= 10);
    }
    const pill = document.getElementById('m-q-pill');
    if (pill) {
      pill.textContent = `⏱ ${Math.ceil(left)}s`;
      pill.style.background = left <= 5 ? '#FFE3DF' : '';
    }
  }

  if ((cfg.round === 1 && cfg.phase === 'question') && !cfg.paused) {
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
  const prevPaused = Boolean(state.lastPaused);
  const prevQ = state.lastQ;
  const prevBurst = state.lastBurstId;

  state.snap = snap;
  state.lastPhase = snap.config.phase;
  state.lastPaused = Boolean(snap.config.paused);
  state.lastQ = snap.config.q_idx;

  if (prevQ !== snap.config.q_idx || (prevPhase !== 'question' && snap.config.phase === 'question')) {
    state.local.cleanupArcade?.();
    state.local.cleanupArcade = null;
    const cacheKey = roomCode && state.playerId ? `vsk-mg:${roomCode}:${state.playerId}:${snap.config.q_idx}` : '';
    let restored = null;
    if (cacheKey) {
      try { restored = JSON.parse(sessionStorage.getItem(cacheKey) || 'null'); } catch { restored = null; }
    }
    state.local.mg = restored && restored.qIdx === snap.question.index && restored.type === snap.question.type
      ? restored
      : initMiniGameState(snap.question);
    state.lastCountdownTick = null;
  }
  if (snap.config.phase !== 'question' || snap.config.paused) {
    state.local.cleanupArcade?.();
    state.local.cleanupArcade = null;
  }

  if (snap.config.last_burst_id > prevBurst) {
    state.lastBurstId = snap.config.last_burst_id;
    if (snap.config.phase === 'reveal' || snap.config.phase === 'r2_reveal') {
      sfx.playReveal();
      if (view === 'led') celebrateScreen();
    } else if (snap.config.phase === 'podium' || snap.config.phase === 'finale') {
      sfx.playVictory();
      celebrateScreen();
    }
  }

  // Never tear down an active mobile mini-game board mid-interaction when only room stats change
  const playingMiniGame = (
    view === 'play' &&
    snap.config.round === 1 &&
    snap.config.phase === 'question' &&
    !snap.config.paused &&
    !prevPaused &&
    snap.me &&
    !snap.me.currentAnswer &&
    prevPhase === 'question' &&
    prevQ === snap.config.q_idx
  );
  if (playingMiniGame) {
    const prog = document.getElementById('mg-room-progress');
    if (prog) prog.textContent = `${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished`;
    return;
  }

  const inputActive = document.activeElement?.id === 'reset-confirm';
  if (inputActive && prevPhase === snap.config.phase && prevQ === snap.config.q_idx) {
    return;
  }

  const sig = JSON.stringify({
    r: snap.config.round,
    p: snap.config.phase,
    q: snap.config.q_idx,
    r2i: snap.config.r2_idx ?? 0,
    r2c: snap.round2?.sharedClues?.length ?? 0,
    paused: snap.config.paused,
    auto: snap.config.auto_advance,
    tm: snap.config.team_mode,
    rt: snap.config.reveal_threshold,
    tmode: snap.config.timing_mode,
    udur: snap.config.uniform_duration,
    qd: snap.config.q_duration,
    tq: snap.totalQuestions,
    pl: snap.playlist?.map((x) => `${x.id}:${x.title}:${x.duration}`) || [],
    meAns: Boolean(snap.me?.currentAnswer),
    meId: snap.me?.id,
    tp: snap.stats.totalPlayers,
    sub: snap.stats.submittedCurrent,
    us: snap.stats.uniqueStates,
    rc: snap.statesRollCall?.length || 0,
    mvp: snap.mvpList?.[0]?.score || 0,
    feed: snap.recentFeed?.[0] || '',
    evId: snap.analytics?.events?.[0]?.id || 0,
    lang: i18n.lang,
    lb: snap.leaderboard.map((x) => `${x.teamIndex}:${x.score}:${x.submittedNow}:${x.liveProgressPct}:${x.memberCount}`),
  });

  if (sig !== state.lastSignature) {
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
      state.client.destroy();
      connectRoomClient();
      await state.client.fetchState();
      celebrateScreen();
    } catch (err) {
      toast(err.message);
    }
  },

  sendProgress(done, total) {
    if (roomCode && state.playerId && state.snap && state.local.mg) {
      try {
        sessionStorage.setItem(`vsk-mg:${roomCode}:${state.playerId}:${state.snap.config.q_idx}`, JSON.stringify(state.local.mg));
      } catch { /* ignore */ }
    }
    if (!state.client || !state.snap) return;
    state.client.post('progress', { qIdx: state.snap.config.q_idx, done, total }).catch(() => { });
  },

  async submitMission(qIdx, payload, mistakes = 0) {
    await state.client.post('answer', { qIdx, payload, mistakes });
    if (roomCode && state.playerId) {
      try { sessionStorage.removeItem(`vsk-mg:${roomCode}:${state.playerId}:${qIdx}`); } catch { /* ignore */ }
    }
    vibrate([22, 25, 22]);
    sfx.playReveal();
    await state.client.fetchState();
  },

  async shareR2Clue(clueIdx = null) {
    try {
      const payload = clueIdx !== null && !Number.isNaN(clueIdx) ? { clueIdx } : {};
      await state.client.post('r2_clue', payload);
      await state.client.fetchState();
    } catch (err) {
      toast(err.message);
    }
  },

  async submitR2Answer(choice, cluesViewed = 0) {
    try {
      await state.client.post('r2_answer', { choice, cluesViewed });
      vibrate([22, 25, 22]);
      sfx.playReveal();
      await state.client.fetchState();
    } catch (err) {
      toast(err.message);
    }
  },

  rerender() {
    render();
  },

  async createRoom({ hostKey, qDuration, autoAdvance, teamMode = 'mixed', revealThreshold = 100, startRound = 1, r2Cases, planId, questions }) {
    try {
      sessionStorage.setItem('vsk-host-key', hostKey);
      const res = await fetch('/api/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Host': hostKey },
        body: JSON.stringify({ qDuration, autoAdvance, teamMode, revealThreshold, startRound, r2Cases, planId, questions }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      location.href = arcadeHref(`?view=host&room=${encodeURIComponent(data.code)}`);
    } catch (err) {
      toast(err.message);
    }
  },

  async connectHostRoom(hostKey) {
    try {
      sessionStorage.setItem('vsk-host-key', hostKey);
      state.hostKey = hostKey;
      state.client?.destroy();
      connectRoomClient();
      await state.client.fetchState();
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
        local: state.local,
      });
      bindHost(appEl, { ...actions, local: state.local, content: state.content, hostKey: state.hostKey });
    } else {
      appEl.innerHTML = renderLanding({ content: state.content, soundEnabled: sfx.enabled });
      bindLanding(appEl);
      return;
    }
    return;
  }

  if (!state.snap) {
    if (view === 'host' && !state.hostKey) {
      appEl.innerHTML = renderHostDesk({
        content: state.content,
        hostKey: '',
        lanInfo: state.lanInfo,
        soundEnabled: sfx.enabled,
        local: state.local,
      });
      const codeInput = document.getElementById('host-recover-code');
      if (codeInput) codeInput.value = roomCode;
      bindHost(appEl, { ...actions, local: state.local, content: state.content, hostKey: '' });
      return;
    }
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
      local: state.local,
    });
    bindHost(appEl, { ...actions, snap: state.snap, local: state.local, content: state.content, hostKey: state.hostKey });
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
    bindMobile(appEl, { ...actions, snap: state.snap, local: state.local, content: state.content });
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
  if (!state._visHooked) {
    state._visHooked = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.client && roomCode) {
        state.client.fetchState().catch(() => {});
      }
    });
  }
}

appEl.addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-action]');
  if (!btn) return;
  const act = btn.dataset.action;

  if (act === 'toggle-lang') {
    i18n.toggle();
    render();
    return;
  }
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
      appEl.innerHTML = renderHostDesk({
        content: state.content,
        hostKey: '',
        lanInfo: state.lanInfo,
        soundEnabled: sfx.enabled,
        local: state.local,
      });
      const codeInput = document.getElementById('host-recover-code');
      if (codeInput) codeInput.value = roomCode;
      bindHost(appEl, { ...actions, local: state.local, content: state.content, hostKey: '' });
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
          local: state.local,
        });
        const codeInput = document.getElementById('host-recover-code');
        if (codeInput) codeInput.value = roomCode;
        bindHost(appEl, { ...actions, local: state.local, content: state.content, hostKey: '' });
        toast(err.message);
      } else {
        appEl.innerHTML = `
          <main class="console-wrap" style="text-align:center;padding-top:60px">
            <div class="card" style="max-width:460px;margin:0 auto">
              <h2 style="font-size:26px">Room Not Found</h2>
              <p style="color:var(--ink-soft)">${err.message}</p>
              <a class="btn" href="${arcadeHref()}">Back to Entrance</a>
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
