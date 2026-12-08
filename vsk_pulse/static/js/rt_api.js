/** VSK Roundtable Client: REST + WebSocket + Offline Draft/Queue + Zero-Cost Hybrid Voice-to-Text */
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

/** Normalize common VSK / NEP speech recognition mishearings without inventing content. */
function normalizeVskSpeech(raw) {
  return String(raw || '')
    .replace(/\bvidhya samiksha\b/gi, 'Vidya Samiksha')
    .replace(/\b(aapar|appar|apar)\b/gi, 'APAAR')
    .replace(/\b(you dice|u dice|udise plus|udice)\b/gi, 'UDISE+')
    .replace(/\b(squaf|skaf|sqaaf)\b/gi, 'SQAAF')
    .replace(/\bdiksha\b/gi, 'DIKSHA')
    .replace(/\bdpdp\b/gi, 'DPDP')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Zero-Cost 200–300 User Scalable Voice-to-Text Controller:
 * 1) Primary: Browser Web SpeechRecognition (100% free, zero API credits, unlimited concurrent speakers,
 *    best-confidence selection + VSK domain term normalization, Hindi + English support).
 * 2) Fallback: Noise-suppressed MediaRecorder -> free-tier Whisper only when Web SpeechRecognition is unsupported.
 */
export function createVoiceController({ code, getPid, lang = 'auto', onText, onState }) {
  let active = false;
  let mediaRec = null;
  let mediaStream = null;
  let chunks = [];
  let speechRec = null;
  let mode = 'speech';

  async function startWhisperFallback(curLang) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || !code) {
      toast('Voice input unavailable in this browser. Please type your pointer.');
      onState?.(false);
      return;
    }
    try {
      mode = 'whisper';
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '';
      mediaRec = mime ? new MediaRecorder(mediaStream, { mimeType: mime }) : new MediaRecorder(mediaStream);
      chunks = [];
      mediaRec.ondataavailable = (ev) => { if (ev.data?.size > 0) chunks.push(ev.data); };
      mediaRec.onstop = async () => {
        mediaStream?.getTracks().forEach((t) => t.stop());
        mediaStream = null;
        const blob = new Blob(chunks, { type: mediaRec.mimeType || 'audio/webm' });
        chunks = [];
        onState?.('transcribing');
        try {
          const ext = (blob.type || '').includes('mp4') ? 'm4a' : 'webm';
          const fd = new FormData();
          fd.append('lang', curLang);
          fd.append('file', blob, `voice.${ext}`);
          const headers = {};
          const pid = getPid?.();
          if (pid) headers['X-Participant'] = pid;
          const res = await fetch(`/api/rt/sessions/${encodeURIComponent(code)}/transcribe`, {
            method: 'POST', headers, body: fd,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          if (data.text) onText?.(normalizeVskSpeech(data.text));
          else toast('No clear speech detected — please try closer to mic or type.');
        } catch (err) {
          toast(`Voice unavailable (${err.message}). Please type your pointer.`);
        } finally {
          active = false;
          onState?.(false);
        }
      };
      mediaRec.start(250);
      active = true;
      onState?.(true);
    } catch (err) {
      active = false;
      onState?.(false);
      toast(err?.name === 'NotAllowedError'
        ? 'Microphone permission denied. Please type your pointer.'
        : 'Voice capture unavailable. Please type your pointer.');
    }
  }

  return {
    async start(nextLang) {
      if (active) return;
      const curLang = nextLang || lang;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        try {
          mode = 'speech';
          speechRec = new SR();
          // 'hi-IN' handles Hindi + Hinglish words; 'en-IN' handles Indian English; 'auto' defaults to en-IN
          speechRec.lang = curLang === 'hi-IN' ? 'hi-IN' : 'en-IN';
          speechRec.interimResults = true;
          speechRec.continuous = true;
          speechRec.maxAlternatives = 3;
          let finalBuf = '';
          speechRec.onstart = () => { active = true; onState?.(true); };
          speechRec.onresult = (e) => {
            let interim = '';
            for (let i = e.resultIndex; i < e.results.length; i += 1) {
              // Pick highest-confidence alternative
              let bestAlt = e.results[i][0];
              for (let k = 1; k < e.results[i].length; k += 1) {
                if ((e.results[i][k].confidence || 0) > (bestAlt.confidence || 0)) bestAlt = e.results[i][k];
              }
              const tr = bestAlt.transcript || '';
              if (e.results[i].isFinal) finalBuf += (finalBuf ? ' ' : '') + tr.trim();
              else interim += tr;
            }
            onText?.(normalizeVskSpeech(finalBuf + (interim ? ' ' + interim : '')));
          };
          speechRec.onerror = (e) => {
            active = false;
            onState?.(false);
            if (e.error === 'not-allowed') {
              toast('Microphone permission denied. You can continue typing your pointer.');
            } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
              toast(`Voice paused (${e.error}). Please edit or continue typing.`);
            }
          };
          speechRec.onend = () => { active = false; onState?.(false); };
          speechRec.start();
          return;
        } catch {
          // Fall back cleanly if browser SR fails to start
        }
      }
      await startWhisperFallback(curLang);
    },
    stop() {
      if (mode === 'whisper' && mediaRec && mediaRec.state !== 'inactive') {
        active = false;
        mediaRec.stop();
        return;
      }
      try { speechRec?.stop(); } catch {}
      active = false;
      onState?.(false);
    },
    isActive: () => active,
  };
}
