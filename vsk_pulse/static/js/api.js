/**
 * Shared real-time WebSocket + HTTP client with automatic reconnect and local draft recovery.
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&amp;', '&')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function toast(msg) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

export class PulseClient {
  constructor({ code, view, participantId = '', modKey = '', onState, onStatus }) {
    this.code = (code || '').toUpperCase();
    this.view = view;
    this.participantId = participantId;
    this.modKey = modKey;
    this.onState = onState;
    this.onStatus = onStatus;
    this.ws = null;
    this.closed = false;
    this.clockOffsetMs = 0;
    this.retryMs = 600;
    this.pingTimer = null;
    this.pollTimer = null;
  }

  headers() {
    const h = { 'Content-Type': 'application/json' };
    if (this.participantId) h['X-Participant'] = this.participantId;
    if (this.modKey) h['X-Moderator-Key'] = this.modKey;
    return h;
  }

  async api(path, { method = 'GET', body } = {}) {
    const res = await fetch(path, {
      method,
      headers: this.headers(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }

  async fetchState() {
    const url = `/api/pulse/sessions/${encodeURIComponent(this.code)}/state?view=${encodeURIComponent(this.view)}`;
    const snap = await this.api(url);
    if (snap.serverTime) this.clockOffsetMs = snap.serverTime * 1000 - Date.now();
    this.onState?.(snap);
    return snap;
  }

  nowSec() {
    return (Date.now() + this.clockOffsetMs) / 1000;
  }

  connect() {
    if (!this.code || this.closed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({ view: this.view, pid: this.participantId || '' });
    if (this.view === 'studio' && this.modKey) qs.set('mod_key', this.modKey);

    try {
      this.ws = new WebSocket(`${proto}//${location.host}/ws/${encodeURIComponent(this.code)}?${qs}`);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.retryMs = 600;
      this.onStatus?.(true);
      this.fetchState().catch(() => {});
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send('ping');
      }, 15000);
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'state' && msg.data) {
          if (msg.data.serverTime) this.clockOffsetMs = msg.data.serverTime * 1000 - Date.now();
          this.onState?.(msg.data);
        }
      } catch {
        /* ignore */
      }
    };

    this.ws.onclose = () => {
      this.onStatus?.(false);
      clearInterval(this.pingTimer);
      if (!this.closed) this.scheduleReconnect();
    };

    this.ws.onerror = () => this.onStatus?.(false);

    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (!this.closed && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
        this.fetchState().catch(() => {});
      }
    }, 3000);
  }

  scheduleReconnect() {
    setTimeout(() => {
      if (this.closed) return;
      this.fetchState().catch(() => {});
      this.connect();
    }, this.retryMs);
    this.retryMs = Math.min(5000, Math.round(this.retryMs * 1.4));
  }

  destroy() {
    this.closed = true;
    clearInterval(this.pingTimer);
    clearInterval(this.pollTimer);
    try { this.ws?.close(); } catch { /* ignore */ }
  }
}
