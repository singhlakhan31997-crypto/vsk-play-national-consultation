/** Shared real-time Voice Dictation / Recorder helper (Pause, Resume, Remove, Done, EN/HI). */
export function voiceSlotHtml(prefix, disabled = false) {
  return `
    <div style="display:flex;justify-content:flex-end;margin-top:6px">
      <button type="button" id="${prefix}-vbtn" class="btn btn-ghost btn-sm" style="border:1.5px solid #CBD5E1;border-radius:10px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;background:#F8FAFC;color:#0F172A" ${disabled ? 'disabled' : ''}>🎙 Voice Record</button>
    </div>
    <div id="${prefix}-vpanel" style="display:none;background:#EEF2FF;border:2px solid #1E40AF;border-radius:14px;padding:12px;margin-top:8px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <div style="display:flex;align-items:center;gap:8px">
          <span id="${prefix}-vdot" style="width:10px;height:10px;border-radius:50%;background:#DC2626;display:inline-block"></span>
          <b id="${prefix}-vstatus" style="font-size:13px;color:#0F172A">Listening live...</b>
          <span id="${prefix}-vtimer" style="font-size:12px;font-weight:800;padding:2px 8px;border-radius:999px;background:#FFF;border:1px solid #CBD5E1">00:00</span>
        </div>
        <select id="${prefix}-vlang" style="padding:4px 8px;font-size:12px;height:30px;border-radius:8px;border:1.5px solid #CBD5E1;background:#FFF">
          <option value="en-IN">English (India)</option>
          <option value="hi-IN">Hindi (हिन्दी)</option>
        </select>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
        <button type="button" id="${prefix}-vpause" style="padding:8px 6px;border-radius:10px;border:1.5px solid #92400E;background:#FFBE45;color:#0F172A;font-weight:800;font-size:12px;cursor:pointer">⏸ Pause</button>
        <button type="button" id="${prefix}-vremove" style="padding:8px 6px;border-radius:10px;border:1.5px solid #991B1B;background:#DC2626;color:#FFF;font-weight:800;font-size:12px;cursor:pointer">🗑 Remove</button>
        <button type="button" id="${prefix}-vdone" style="padding:8px 6px;border-radius:10px;border:1.5px solid #065F46;background:#059669;color:#FFF;font-weight:800;font-size:12px;cursor:pointer">✓ Done</button>
      </div>
    </div>
  `;
}

export function bindVoiceSlot(root, { prefix, inputSelector, maxLen = 1500, notify = () => {} }) {
  const btn = root.querySelector(`#${prefix}-vbtn`);
  const panel = root.querySelector(`#${prefix}-vpanel`);
  const input = root.querySelector(inputSelector);
  if (!btn || !panel || !input) return;

  let state = 'idle'; // idle | recording | paused
  let rec = null;
  let baseText = '';
  let committed = '';
  let secs = 0;
  let tick = null;

  const fmt = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const syncInput = (val) => {
    input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const updateUi = () => {
    const dot = root.querySelector(`#${prefix}-vdot`);
    const st = root.querySelector(`#${prefix}-vstatus`);
    const pb = root.querySelector(`#${prefix}-vpause`);
    const tm = root.querySelector(`#${prefix}-vtimer`);
    if (tm) tm.textContent = fmt(secs);
    if (state === 'recording') {
      if (dot) dot.style.background = '#DC2626';
      if (st) st.textContent = 'Listening live...';
      if (pb) pb.textContent = '⏸ Pause';
    } else if (state === 'paused') {
      if (dot) dot.style.background = '#D97706';
      if (st) st.textContent = 'Paused';
      if (pb) pb.textContent = '▶ Resume';
    }
  };

  const startRec = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      notify('Live voice typing works in Chrome/Edge. Please use keyboard on this browser.');
      panel.style.display = 'none';
      return;
    }
    state = 'recording';
    panel.style.display = 'block';
    updateUi();
    if (!tick) {
      tick = setInterval(() => {
        if (state === 'recording') {
          secs++;
          const tm = root.querySelector(`#${prefix}-vtimer`);
          if (tm) tm.textContent = fmt(secs);
        }
      }, 1000);
    }
    const r = new SR();
    rec = r;
    r.lang = root.querySelector(`#${prefix}-vlang`)?.value || 'en-IN';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (ev) => {
      let fin = '';
      let inter = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const tr = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) fin += tr + ' ';
        else inter += tr;
      }
      if (fin) committed = (committed + ' ' + fin).trim();
      const combined = [baseText, committed, inter.trim()].filter(Boolean).join(' ').slice(0, maxLen);
      syncInput(combined);
    };
    r.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        notify('Microphone permission denied.');
        stopAll(false);
      }
    };
    r.onend = () => {
      if (state === 'recording') {
        try { startRec(); } catch {}
      }
    };
    try { r.start(); } catch {}
  };

  const stopAll = (clear) => {
    state = 'idle';
    clearInterval(tick);
    tick = null;
    if (rec) { try { rec.onend = null; rec.stop(); } catch {} rec = null; }
    if (clear) {
      syncInput(baseText);
      committed = '';
    }
    secs = 0;
    panel.style.display = 'none';
  };

  btn.addEventListener('click', () => {
    if (state !== 'idle') return;
    baseText = input.value.trim();
    committed = '';
    secs = 0;
    startRec();
  });
  root.querySelector(`#${prefix}-vpause`)?.addEventListener('click', () => {
    if (state === 'recording') {
      state = 'paused';
      if (rec) { try { rec.onend = null; rec.stop(); } catch {} rec = null; }
      updateUi();
    } else if (state === 'paused') {
      startRec();
    }
  });
  root.querySelector(`#${prefix}-vremove`)?.addEventListener('click', () => {
    stopAll(true);
    notify('Recorded voice text removed.');
  });
  root.querySelector(`#${prefix}-vdone`)?.addEventListener('click', () => {
    stopAll(false);
    notify('Voice input added.');
  });
  root.querySelector(`#${prefix}-vlang`)?.addEventListener('change', () => {
    if (state === 'recording') {
      if (rec) { try { rec.onend = null; rec.stop(); } catch {} rec = null; }
      startRec();
    }
  });
}
