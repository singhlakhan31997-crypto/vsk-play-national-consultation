import { PulseClient, toast } from './api.js';
import { renderLanding, bindLanding } from './landing.js?v=5';
import { renderStudio, bindStudio } from './studio.js?v=8';
import { renderParticipant, bindParticipant } from './participant.js?v=3';
import { renderScreen, postRenderScreen } from './screen.js?v=3';
import { renderSimLab, bindSimLab } from './sim.js';
import { initRoundtableApp } from './rt_app.js';

const appEl = document.getElementById('app');

function parseRoute() {
  const parts = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  if (parts.length === 0) return { route: 'landing', code: '' };
  if (parts[0] === 'pulse') {
    const sub = parts[1] || 'join';
    const code = (parts[2] || '').toUpperCase();
    return { route: sub, code };
  }
  if (parts[0] === 'rt') {
    const sub = parts[1] || 'join';
    const code = (parts[2] || '').toUpperCase();
    return { route: `rt_${sub}`, sub, code };
  }
  return { route: 'landing', code: '' };
}

const parsedRoute = parseRoute();
const { route, code } = parsedRoute;

function safeGet(kind, key) {
  try { return (kind === 'session' ? sessionStorage : localStorage).getItem(key) || ''; } catch { return ''; }
}

const state = {
  meta: null,
  modKey: safeGet('session', 'vsk-pulse-mod-key'),
  sessions: [],
  snap: null,
  client: null,
  connected: false,
  participantId: code ? safeGet('local', `vsk-pulse-pid:${code}`) : '',
  local: { editingQ: null, previewQ: null, editingQid: null, draft: null },
  simState: { running: false, metrics: null },
  lastQId: '',
  lastSig: '',
};

function getTimeLeft() {
  const st = state.snap?.state;
  if (!st) return 0;
  if (st.paused) return Number(st.paused_left || 0);
  if (!st.timer_end) return 0;
  const nowSec = state.client ? state.client.nowSec() : Date.now() / 1000;
  return Math.max(0, Number(st.timer_end) - nowSec);
}

function updateLiveTimers() {
  const st = state.snap?.state;
  if (!st || st.paused || !st.timer_end) return;
  const left = Math.ceil(getTimeLeft());
  const studioT = document.getElementById('studio-timer');
  if (studioT) studioT.textContent = `${left}s`;
  const screenT = document.getElementById('screen-timer');
  if (screenT) screenT.textContent = `${left}s`;
  const partT = document.getElementById('p-timer-badge');
  if (partT) partT.textContent = `⏱ ${left}s`;
}

function handleState(snap) {
  const prevQId = state.lastQId;
  state.snap = snap;
  state.lastQId = snap.activeQuestion?.id || '';

  if (route === 'join' && state.lastQId && prevQId !== state.lastQId) {
    state.local.editingQid = null;
    try {
      const saved = localStorage.getItem(`vsk-pulse-draft:${code}:${state.lastQId}`);
      state.local.draft = saved ? JSON.parse(saved) : null;
    } catch {
      state.local.draft = null;
    }
  }

  // Avoid wiping participant input mid-typing if question & status did not change
  const activeId = document.activeElement?.id;
  if (route === 'join' && (activeId === 'p-word-input' || activeId === 'p-text-input') && prevQId === state.lastQId && snap.activeQuestion?.status === 'active') {
    return;
  }

  // Avoid wiping moderator conclusion textarea while typing
  if (route === 'studio' && activeId === 'ai-conclusion-edit' && prevQId === state.lastQId) {
    return;
  }

  const sig = route === 'join'
    ? (!snap.me
        ? JSON.stringify({ me: null, settings: snap.settings })
        : JSON.stringify({
            st: snap.state,
            q: snap.activeQuestion,
            me: snap.me,
            mr: snap.myResponse,
            settings: snap.settings,
          }))
    : JSON.stringify({
        st: snap.state,
        q: snap.activeQuestion,
        res: snap.results,
        ai: snap.aiReport,
        me: snap.me,
        mr: snap.myResponse,
        stats: snap.stats,
        qs: (snap.questions || []).map((x) => `${x.id}:${x.prompt}:${x.segment}`).join('|'),
      });
  if (sig !== state.lastSig) {
    state.lastSig = sig;
    render();
  }
}

async function modFetch(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': state.modKey },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

const ctx = {
  get modKey() { return state.modKey; },
  get snap() { return state.snap; },
  get local() { return state.local; },
  get simState() { return state.simState; },
  rerender: () => render(),

  async setModKey(k) {
    state.modKey = k;
    sessionStorage.setItem('vsk-pulse-mod-key', k);
    if (route === 'studio' && !code) {
      await ctx.loadSessions();
    } else if (route === 'studio' && code) {
      connectClient('studio');
      await state.client.fetchState().catch((e) => {
        toast(e.message);
        state.modKey = '';
        sessionStorage.removeItem('vsk-pulse-mod-key');
      });
    }
    render();
  },

  async loadSessions() {
    if (!state.modKey) return;
    try {
      const data = await modFetch('/api/pulse/sessions?sim=0');
      state.sessions = data.sessions || [];
      render();
    } catch (err) {
      toast(err.message);
      if (err.message.toLowerCase().includes('moderator key')) {
        state.modKey = '';
        sessionStorage.removeItem('vsk-pulse-mod-key');
        render();
      }
    }
  },

  async createSession(payload) {
    try {
      const data = await modFetch('/api/pulse/sessions', { method: 'POST', body: payload });
      location.href = `/pulse/studio/${encodeURIComponent(data.code)}`;
    } catch (err) {
      toast(err.message);
    }
  },

  async saveQuestion(q) {
    try {
      const data = q.id
        ? await modFetch(`/api/pulse/sessions/${code}/questions/${q.id}`, { method: 'PUT', body: q })
        : await modFetch(`/api/pulse/sessions/${code}/questions`, { method: 'POST', body: q });
      handleState(data.snapshot);
    } catch (err) {
      toast(err.message);
    }
  },

  async duplicateQuestion(qid) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/questions/${qid}/duplicate`, { method: 'POST', body: {} });
      handleState(data.snapshot);
    } catch (err) { toast(err.message); }
  },

  async deleteQuestion(qid) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/questions/${qid}`, { method: 'DELETE' });
      handleState(data.snapshot);
    } catch (err) { toast(err.message); }
  },

  async reorderQuestions(orderIds) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/questions/reorder`, { method: 'POST', body: { orderIds } });
      handleState(data.snapshot);
    } catch (err) { toast(err.message); }
  },

  async control(act, extra = {}) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/control`, { method: 'POST', body: { act, ...extra } });
      handleState(data.snapshot);
    } catch (err) { toast(err.message); }
  },

  async moderateResponse(rid, opts) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/responses/${rid}/moderate`, { method: 'POST', body: opts });
      handleState(data.snapshot);
    } catch (err) { toast(err.message); }
  },

  async aiGenerate(qid) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/questions/${qid}/ai/generate`, { method: 'POST', body: {} });
      handleState(data.snapshot);
      toast('AI Collective Synthesis draft ready for review.');
    } catch (err) { toast(err.message); }
  },

  async aiUpdate(qid, payload) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/questions/${qid}/ai/update`, { method: 'PUT', body: payload });
      handleState(data.snapshot);
      toast('Saved edits to synthesis draft.');
    } catch (err) { toast(err.message); }
  },

  async aiPublish(qid) {
    try {
      const data = await modFetch(`/api/pulse/sessions/${code}/questions/${qid}/ai/publish`, { method: 'POST', body: {} });
      handleState(data.snapshot);
      toast('Approved synthesis published to Auditorium Screen!');
    } catch (err) { toast(err.message); }
  },

  async exportSession(fmt) {
    try {
      const res = await fetch(`/api/pulse/sessions/${code}/export?format=${fmt}`, { headers: { 'X-Moderator-Key': state.modKey } });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `VSK-PULSE-${code}.${fmt}`;
      a.click();
    } catch (err) { toast(err.message); }
  },

  async join(payload) {
    try {
      const res = await state.client.api(`/api/pulse/sessions/${code}/join`, { method: 'POST', body: payload });
      state.participantId = res.participantId;
      state.client.participantId = res.participantId;
      try { localStorage.setItem(`vsk-pulse-pid:${code}`, res.participantId); } catch { /* private mode */ }
      try { document.activeElement?.blur?.(); } catch { /* ignore */ }
      state.client.destroy();
      connectClient('participant');
      await state.client.fetchState();
      render();
    } catch (err) {
      toast(err.message || 'Unable to join session.');
      throw err;
    }
  },

  async submitResponse(questionId, payload) {
    await state.client.api(`/api/pulse/sessions/${code}/respond`, {
      method: 'POST',
      body: { questionId, payload },
    });
    await state.client.fetchState();
  },
};

function connectClient(view) {
  state.client = new PulseClient({
    code,
    view,
    participantId: state.participantId,
    modKey: state.modKey,
    onState: handleState,
    onStatus: (ok) => {
      state.connected = ok;
      document.querySelectorAll('.dot-live').forEach((d) => d.classList.toggle('off', !ok));
    },
  });
  state.client.connect();
}

function render() {
  if (!state.meta) return;
  const timeLeft = getTimeLeft();

  if (route === 'landing') {
    appEl.innerHTML = renderLanding(state.meta);
    bindLanding(appEl);
  } else if (route === 'studio') {
    appEl.innerHTML = renderStudio({
      code,
      modKey: state.modKey,
      sessions: state.sessions,
      snap: state.snap,
      meta: state.meta,
      connected: state.connected,
      timeLeft,
      local: state.local,
    });
    bindStudio(appEl, ctx);
  } else if (route === 'screen') {
    appEl.innerHTML = renderScreen({ snap: state.snap, connected: state.connected, timeLeft });
    postRenderScreen(appEl, state.snap);
  } else if (route === 'sim') {
    appEl.innerHTML = renderSimLab({ modKey: state.modKey, meta: state.meta, simState: state.simState });
    bindSimLab(appEl, ctx);
  } else if (state.notFound && !state.snap) {
    appEl.innerHTML = `<main class="mobile-shell" style="padding-top:48px;text-align:center"><section class="panel"><h2 style="font-family:var(--font-display);margin:0 0 8px">Session Not Found</h2><p style="color:var(--ink-soft);margin:0 0 14px">Room code <b>${code}</b> does not exist or has ended.</p><a class="btn btn-primary" href="/pulse">Enter Another Code</a></section></main>`;
  } else {
    appEl.innerHTML = renderParticipant({ code, snap: state.snap, meta: state.meta, connected: state.connected, local: state.local });
    bindParticipant(appEl, ctx);
  }
}

(async () => {
  if (route.startsWith('rt_')) {
    await initRoundtableApp(appEl, parsedRoute.sub, code);
    return;
  }
  try {
    const res = await fetch('/api/meta');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.meta = await res.json();
  } catch (err) {
    appEl.innerHTML = `<main class="mobile-shell" style="padding-top:40px;text-align:center"><section class="panel"><h2>Connecting…</h2><p style="color:var(--ink-soft)">${err?.message || 'Network error'}</p><button class="btn btn-primary" onclick="location.reload()">Retry</button></section></main>`;
    return;
  }

  if (route === 'studio' && !code && state.modKey) {
    await ctx.loadSessions();
  } else if (route === 'studio' && code && state.modKey) {
    connectClient('studio');
    await state.client.fetchState().catch(() => {});
  } else if (route === 'screen' && code) {
    connectClient('screen');
    await state.client.fetchState().catch((err) => {
      if (!state.snap) { state.notFound = err?.message || 'Session not found'; state.client?.close?.(); }
    });
  } else if (route === 'join' && code) {
    connectClient('participant');
    if (state.participantId) {
      await fetch(`/api/pulse/sessions/${code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participantId: state.participantId }),
      }).catch(() => {});
    }
    await state.client.fetchState().catch((err) => {
      if (!state.snap) { state.notFound = err?.message || 'Session not found'; state.client?.close?.(); }
    });
  }

  render();
  setInterval(updateLiveTimers, 250);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.client && code) state.client.fetchState().catch(() => {});
  });
})();
