/** VSK Pledge — Unified Router, WebSocket Sync & Offline Recovery */
import { renderPledgeMobile, bindPledgeMobile } from './pledge_mobile.js?v=25';
import { createMosaicController } from './pledge_mosaic.js?v=25';
import { renderPledgeModerator, bindPledgeModerator } from './pledge_moderator.js?v=25';

const root = document.getElementById('pledge-app');
const toastRoot = document.getElementById('pledge-toast');
let lastMobileSig = '';

function toast(msg) {
  if (!toastRoot) return;
  const el = document.createElement('div');
  el.className = 'pledge-toast-item';
  el.textContent = msg;
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function parseRoute() {
  const parts = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  // /pledge | /pledge/play/:code | /pledge/display/:code | /pledge/moderator/:code
  const sub = parts[1] || 'play';
  const code = (parts[2] || '').toUpperCase();
  if (sub === 'display' || sub === 'screen') return { mode: 'display', code };
  if (sub === 'moderator') return { mode: 'moderator', code };
  return { mode: 'play', code };
}

const { mode, code } = parseRoute();

const ctx = {
  mode,
  code,
  modKey: sessionStorage.getItem('vsk-pulse-mod-key') || '',
  entities: [],
  sessions: [],
  snap: null,
  connected: false,
  local: {
    entityId: code ? (localStorage.getItem(`vsk-pledge-entity:${code}`) || '') : '',
    draftText: code ? (localStorage.getItem(`vsk-pledge-draft:${code}`) || '') : '',
    entitySearch: '',
    submittedSuccess: false,
    submitting: false,
    errorMsg: '',
    modSearch: '',
    modFilterEntity: '',
    modFilterStatus: 'all',
  },
  toast,
  rerender: render,
  refreshState,
  setModKey(k) {
    ctx.modKey = k;
    sessionStorage.setItem('vsk-pulse-mod-key', k);
    boot();
  },
};

let mosaicCtrl = null;
let ws = null;
let wsRetryMs = 700;

function render() {
  if (mode === 'display') {
    if (!mosaicCtrl) mosaicCtrl = createMosaicController(root, ctx);
    return;
  }
  if (mode === 'moderator') {
    root.innerHTML = renderPledgeModerator(ctx);
    bindPledgeModerator(root, ctx);
    return;
  }
  root.innerHTML = renderPledgeMobile(ctx);
  bindPledgeMobile(root, ctx);
}

async function refreshState() {
  if (!code) return;
  const headers = {};
  if (mode === 'moderator' && ctx.modKey) headers['X-Moderator-Key'] = ctx.modKey;
  try {
    const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(code)}/state`, { headers });
    if (!res.ok) {
      if ((res.status === 400 || res.status === 404) && !ctx.snap) {
        ctx.notFound = true;
        render();
        return;
      }
      throw new Error(await res.text());
    }
    ctx.notFound = false;
    const snap = await res.json();
    ctx.snap = snap;
    try { sessionStorage.setItem(`vsk-pledge-cache:${code}`, JSON.stringify(snap)); } catch { /* ignore */ }
    if (mode === 'display') {
      if (!mosaicCtrl) mosaicCtrl = createMosaicController(root, ctx);
      await mosaicCtrl.onSnapshot(snap);
    } else if (mode !== 'moderator' && document.getElementById('pl-submit-form')) {
      const wc = snap.session?.wallConfig || {};
      const msig = JSON.stringify([snap.session?.status, wc.collectName, wc.consentEnabled, wc.consentText, wc.maxChars, ctx.local.submittedSuccess]);
      if (msig !== lastMobileSig) {
        lastMobileSig = msig;
        render();
      }
    } else {
      const wc = snap.session?.wallConfig || {};
      lastMobileSig = JSON.stringify([snap.session?.status, wc.collectName, wc.consentEnabled, wc.consentText, wc.maxChars, ctx.local.submittedSuccess]);
      render();
    }
  } catch {
    // Restore cached snapshot on temporary network drop
    if (!ctx.snap) {
      try {
        const cached = sessionStorage.getItem(`vsk-pledge-cache:${code}`);
        if (cached) {
          ctx.snap = JSON.parse(cached);
          if (mode === 'display') {
            if (!mosaicCtrl) mosaicCtrl = createMosaicController(root, ctx);
            await mosaicCtrl.onSnapshot(ctx.snap);
          } else {
            render();
          }
        }
      } catch { /* ignore */ }
    }
  }
}

function connectWs() {
  if (!code) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const role = mode === 'display' ? 'display' : mode === 'moderator' ? 'moderator' : 'play';
  try {
    ws = new WebSocket(`${proto}//${location.host}/ws/pledge/${encodeURIComponent(code)}?role=${role}`);
  } catch {
    setTimeout(connectWs, wsRetryMs);
    return;
  }

  ws.onopen = () => {
    ctx.connected = true;
    wsRetryMs = 700;
    refreshState();
    setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN) ws.send('ping');
    }, 20000);
  };

  ws.onmessage = async (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'pledge_new') {
        await refreshState();
        if (mode === 'display' && mosaicCtrl && msg.pledge) mosaicCtrl.onNewPledge(msg.pledge);
      } else if (msg.type === 'pledge_moderated' || msg.type === 'session_updated') {
        if (msg.type === 'session_updated' && msg.session) {
          ctx.snap = msg.session;
          if (mode === 'display' && mosaicCtrl) await mosaicCtrl.onSnapshot(ctx.snap);
          else render();
        }
        await refreshState();
      } else if (msg.type === 'display_command' && mode === 'display' && mosaicCtrl) {
        if (msg.command === 'pause' || msg.command === 'resume') await refreshState();
        mosaicCtrl.onCommand(msg.command);
      }
    } catch { /* ignore */ }
  };

  ws.onclose = () => {
    ctx.connected = false;
    setTimeout(() => {
      wsRetryMs = Math.min(8000, wsRetryMs * 1.5);
      connectWs();
    }, wsRetryMs);
  };
}

async function boot() {
  try {
    const entRes = await fetch('/api/pledge/entities');
    if (entRes.ok) ctx.entities = (await entRes.json()).entities || [];
  } catch { /* ignore */ }

  if (mode === 'moderator' && ctx.modKey && !code) {
    try {
      const res = await fetch('/api/pledge/sessions', { headers: { 'X-Moderator-Key': ctx.modKey } });
      if (res.status === 403 || res.status === 401) {
        ctx.modKey = '';
        sessionStorage.removeItem('vsk-pulse-mod-key');
        toast('Invalid Moderator Key');
      } else if (res.ok) {
        ctx.sessions = (await res.json()).sessions || [];
      }
    } catch { /* ignore */ }
  }

  render();
  if (code) {
    await refreshState();
    connectWs();
  }
}

boot();
