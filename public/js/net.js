/**
 * Real-time authoritative session client: WebSocket push + HTTP snapshot recovery.
 */

export class SessionClient {
  constructor({ code, view, playerId = '', hostKey = '', onState, onSticker, onStatus }) {
    this.code = (code || '').toUpperCase();
    this.view = view;
    this.playerId = playerId;
    this.hostKey = hostKey;
    this.onState = onState;
    this.onSticker = onSticker;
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
    if (this.playerId) h['X-Player'] = this.playerId;
    if (this.hostKey) h['X-Host'] = this.hostKey;
    return h;
  }

  async fetchState() {
    const url = `/api/${encodeURIComponent(this.code)}/state?view=${encodeURIComponent(this.view)}`;
    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) throw new Error(await res.text());
    const snap = await res.json();
    this.syncClock(snap.serverTime);
    this.onState?.(snap);
    return snap;
  }

  async post(op, body = {}) {
    const res = await fetch(`/api/${encodeURIComponent(this.code)}/${op}`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }

  syncClock(serverSec) {
    if (!serverSec) return;
    this.clockOffsetMs = serverSec * 1000 - Date.now();
  }

  nowSec() {
    return (Date.now() + this.clockOffsetMs) / 1000;
  }

  connect() {
    if (!this.code || this.closed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({ view: this.view, player: this.playerId || '' });
    if (this.view === 'host' && this.hostKey) qs.set('host_key', this.hostKey);

    try {
      const wsBase = location.pathname.startsWith('/arcade') ? '/arcade/ws/' : '/ws/';
      this.ws = new WebSocket(`${proto}//${location.host}${wsBase}${encodeURIComponent(this.code)}?${qs}`);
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
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 15000);
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'state' && msg.data) {
          this.syncClock(msg.data.serverTime);
          this.onState?.(msg.data);
        } else if (msg.type === 'sticker' && msg.data) {
          this.onSticker?.(msg.data);
        }
      } catch {
        /* ignore malformed frame */
      }
    };

    this.ws.onclose = () => {
      this.onStatus?.(false);
      clearInterval(this.pingTimer);
      if (!this.closed) this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.onStatus?.(false);
    };

    // Gentle safety fallback poll every 6s in case corporate proxy drops WS frames silently
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (!this.closed && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
        this.fetchState().catch(() => {});
      }
    }, 3000);
  }

  scheduleReconnect() {
    setTimeout(() => {
      this.fetchState().catch(() => {});
      this.connect();
    }, this.retryMs);
    this.retryMs = Math.min(5000, Math.round(this.retryMs * 1.5));
  }

  destroy() {
    this.closed = true;
    clearInterval(this.pingTimer);
    clearInterval(this.pollTimer);
    this.ws?.close();
  }
}
