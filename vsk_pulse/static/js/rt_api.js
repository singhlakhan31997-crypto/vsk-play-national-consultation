/** VSK Roundtable Client: REST + WebSocket + Offline Draft/Queue + Voice-to-Text */
import { toast } from './api.js';

export class RtClient {
  constructor(code, { view = 'participant', group = 0, pid = '', modKey = '' } = {}) {
    this.code = (code || '').toUpperCase();
    this.view = view;
    this.group = group;
    this.pid = pid;
    this.modKey = modKey;
    this.ws = null;
    this.closed = false;
    this.offsetSec = 0;
    this.onState = () => {};
    this.onConn = () => {};
    this.retryMs = 1000;
  }

  headers() {
    const h = { 'Content-Type': 'application/json' };
    if (this.pid) h['X-Participant'] = this.pid;
    if (this.modKey) h['X-Moderator-Key'] = this.modKey;
    return h;
  }

  async req(method, url, body = null) {
    const opts = { method, headers: this.headers() };
    if (body !== null) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (data.snapshot?.serverTime) {
      this.offsetSec = data.snapshot.serverTime - Date.now() / 1000;
    }
    return data;
  }

  nowSec() {
    return Date.now() / 1000 + this.offsetSec;
  }

  connect() {
    if (!this.code || this.closed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      view: this.view,
      group: String(this.group || 0),
      pid: this.pid || '',
    });
    this.ws = new WebSocket(`${proto}//${location.host}/ws/rt/${encodeURIComponent(this.code)}?${qs}`);
    this.ws.onopen = () => {
      this.retryMs = 1000;
      this.onConn(true);
      this._hb = setInterval(() => {
        if (this.ws?.readyState === 1) this.ws.send('ping');
      }, 20000);
    };
    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'rt_state' && msg.data) {
          if (msg.data.serverTime) this.offsetSec = msg.data.serverTime - Date.now() / 1000;
          this.onState(msg.data);
        }
      } catch {
        // ignore malformed frames
      }
    };
    this.ws.onclose = () => {
      clearInterval(this._hb);
      this.onConn(false);
      if (!this.closed) {
        setTimeout(() => this.connect(), this.retryMs);
        this.retryMs = Math.min(8000, this.retryMs * 1.5);
      }
    };
  }

  close() {
    this.closed = true;
    clearInterval(this._hb);
    try { this.ws?.close(); } catch {}
  }
}

/** Browser SpeechRecognition wrapper (Hindi / English / Mixed) — never auto-submits */
export function createVoiceController({ lang = 'en-IN', onText, onState }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    return {
      supported: false,
      start: () => toast('Voice input not supported in this browser. Please type your pointer.'),
      stop: () => {},
    };
  }
  let rec = null;
  let active = false;
  return {
    supported: true,
    start(nextLang) {
      if (active) return;
      try {
        rec = new SR();
        rec.lang = nextLang || lang;
        rec.interimResults = true;
        rec.continuous = true;
        let finalBuf = '';
        rec.onstart = () => { active = true; onState?.(true); };
        rec.onresult = (e) => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i += 1) {
            const tr = e.results[i][0].transcript;
            if (e.results[i].isFinal) finalBuf += (finalBuf ? ' ' : '') + tr.trim();
            else interim += tr;
          }
          onText?.((finalBuf + (interim ? ' ' + interim : '')).trim());
        };
        rec.onerror = (e) => {
          active = false;
          onState?.(false);
          const msg = e.error === 'not-allowed'
            ? 'Microphone permission denied. You can continue typing your suggestion.'
            : `Voice capture stopped (${e.error || 'unavailable'}).`;
          toast(msg);
        };
        rec.onend = () => { active = false; onState?.(false); };
        rec.start();
      } catch {
        active = false;
        onState?.(false);
        toast('Could not start microphone. Please type your pointer.');
      }
    },
    stop() {
      try { rec?.stop(); } catch {}
      active = false;
      onState?.(false);
    },
    isActive: () => active,
  };
}
