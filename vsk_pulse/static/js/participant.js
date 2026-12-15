import { escapeHtml, toast } from './api.js';
import { voiceSlotHtml, bindVoiceSlot } from './voice_helper.js';

function draftKey(code, qid) {
  return `vsk-pulse-draft:${code}:${qid}`;
}

export function renderParticipant({ code, snap, meta, connected, local }) {
  if (!code) {
    return `
      <main class="mobile-shell" style="padding-top:48px">
        <div class="panel">
          <div style="margin-bottom:12px">
            <strong style="font-family:var(--font-display);font-size:20px">VSK Pulse</strong>
            <div style="font-size:13px;color:var(--ink-soft)">National Consultation 2026</div>
          </div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0 0 8px">Enter Session Code</h1>
          <form id="p-code-form" style="display:grid;gap:10px">
            <input id="p-code-val" class="input num" maxlength="6" placeholder="e.g. A4F91C" style="text-transform:uppercase;font-weight:700;letter-spacing:0.12em" required>
            <button type="submit" class="btn btn-primary btn-lg">Continue →</button>
          </form>
        </div>
      </main>
    `;
  }

  if (!snap) {
    return `
      <main class="mobile-shell" style="padding-top:60px;text-align:center">
        <div class="panel">
          <h2 style="font-family:var(--font-display);margin:0 0 6px">Connecting to ${escapeHtml(code)}…</h2>
          <p style="margin:0;color:var(--ink-soft)">Syncing with live consultation session.</p>
        </div>
      </main>
    `;
  }

  if (!snap.me) {
    const reqName = Boolean(snap.settings?.requireName);
    const reqDesig = Boolean(snap.settings?.requireDesignation);
    const reqState = Boolean(snap.settings?.requireState);
    const states = meta?.states || [];
    return `
      <main class="mobile-shell">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <strong style="font-family:var(--font-display);font-size:18px">VSK Pulse</strong>
            <div style="font-size:12px;color:var(--ink-soft)">Session <b class="num">${escapeHtml(snap.code)}</b></div>
          </div>
          <span class="badge ${connected ? 'badge-live' : 'badge-muted'}"><span class="dot-live ${connected ? '' : 'off'}"></span> ${connected ? 'Live' : 'Connecting'}</span>
        </div>

        <section class="panel">
          <h1 style="font-family:var(--font-display);font-size:22px;margin:0 0 6px">${escapeHtml(snap.title)}</h1>
          <p style="font-size:14px;color:var(--ink-soft);margin:0 0 16px">No registration required. Share minimal details to begin.</p>
          <form id="p-join-form">
            <label class="field-label">
              State / UT / Autonomous Body ${reqState ? '*' : '(optional)'}
              <select id="p-state" class="select" ${reqState ? 'required' : ''}>
                <option value="">Select State / UT / CAB</option>
                ${states.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
              </select>
            </label>
            ${reqName ? `
              <label class="field-label">
                Participant Name *
                <input id="p-name" class="input" maxlength="48" placeholder="Enter your full name" required>
              </label>
            ` : ''}
            ${reqDesig ? `
              <label class="field-label">
                Designation *
                <input id="p-inst" class="input" maxlength="80" placeholder="e.g. State MIS Lead / Director" required>
              </label>
            ` : ''}
            ${((reqName || reqDesig) && snap.settings?.consentEnabled !== false) ? `
              <label style="display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border-radius:12px;background:#EFF6FF;border:1.5px solid #BFDBFE;cursor:pointer;font-size:12.5px;line-height:1.45;margin-bottom:12px;color:var(--ink)">
                <input id="p-consent-check" type="checkbox" required style="margin-top:3px;width:17px;height:17px;flex-shrink:0">
                <span>
                  <strong style="display:block;margin-bottom:2px;color:#1E40AF">DPDP Act, 2023 — Participant Consent *</strong>
                  ${escapeHtml(snap.settings?.consentText || 'Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this National Consultation session.')}
                </span>
              </label>
            ` : ''}
            <button type="submit" class="btn btn-primary btn-lg" style="width:100%">Join Consultation →</button>
          </form>
        </section>
      </main>
    `;
  }

  const q = snap.activeQuestion;
  const st = snap.state;

  const header = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;max-width:100%;box-sizing:border-box;background:#FFFFFF;border:2.5px solid var(--line);border-radius:18px;box-shadow:0 4px 0 #D4DCF0;padding:8px 12px">
      <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0">
        <div style="width:40px;height:40px;border-radius:12px;background:#EEF7D5;border:2px solid var(--ink);display:grid;place-items:center;flex-shrink:0">
          <img src="/static/assets/icons/ai_insights.webp" alt="AI & Insights" style="width:32px;height:32px;object-fit:contain">
        </div>
        <div style="min-width:0;flex:1">
          <strong style="font-family:var(--font-display);font-size:15px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(snap.me.displayName)}</strong>
          <small style="color:var(--ink-soft);font-size:12px;font-weight:700;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(snap.me.stateUt || 'Delegate')} · ${escapeHtml(snap.code)}</small>
        </div>
      </div>
      <span class="badge ${connected ? 'badge-live' : 'badge-muted'}" style="flex-shrink:0;white-space:nowrap"><span class="dot-live ${connected ? '' : 'off'}"></span> ${connected ? 'Live' : 'Reconnecting'}</span>
    </div>
  `;

  if (!q) {
    return `
      <main class="mobile-shell">
        ${header}
        <section class="panel" style="text-align:center;padding:32px 20px">
          <span class="badge badge-cobalt" style="margin-bottom:10px">Lobby Open</span>
          <h2 style="font-family:var(--font-display);font-size:22px;margin:0 0 8px">Welcome to ${escapeHtml(snap.title)}</h2>
          <p style="color:var(--ink-soft);margin:0;font-size:14px">
            The Moderator will launch the first question shortly. Keep this screen open — questions arrive automatically.
          </p>
        </section>
      </main>
    `;
  }

  if (q.status === 'paused' || st.paused) {
    return `
      <main class="mobile-shell">
        ${header}
        <section class="panel" style="text-align:center;padding:28px 20px">
          <span class="badge badge-amber" style="margin-bottom:10px">Paused</span>
          <h2 style="font-family:var(--font-display);font-size:21px;margin:0 0 6px">Question Paused</h2>
          <p style="color:var(--ink-soft);margin:0;font-size:14px">Waiting for Moderator to resume.</p>
        </section>
      </main>
    `;
  }

  const submitted = snap.myResponse;
  const allowEdit = Boolean(q.config?.allowEdit ?? snap.settings?.allowEdit ?? true);
  const editingNow = Boolean(local.editingQid === q.id);

  if (q.status === 'closed') {
    return `
      <main class="mobile-shell">
        ${header}
        <section class="panel" style="text-align:center;padding:28px 20px">
          <span class="badge badge-muted" style="margin-bottom:10px">Closed</span>
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 8px">${escapeHtml(q.prompt)}</h2>
          <p style="color:var(--ink-soft);margin:0;font-size:14px">
            ${submitted ? 'Your response was recorded. View live results on the auditorium screen.' : 'This question is closed. Next question will appear automatically.'}
          </p>
        </section>
      </main>
    `;
  }

  if (submitted && !editingNow) {
    return `
      <main class="mobile-shell">
        ${header}
        <section class="panel" style="text-align:center;padding:28px 20px;border-color:var(--mint-dark);background:linear-gradient(180deg, #E5FBF3 0%, #FFFFFF 70%)">
          <img src="/static/assets/icons/ai_insights.webp" alt="AI & Insights" style="width:84px;height:84px;object-fit:contain;margin:0 auto 8px">
          <span class="badge badge-live" style="margin-bottom:10px">✓ Response Recorded</span>
          <h2 style="font-size:22px;margin:0 0 8px">Thank you!</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px;font-size:14px">
            Your input for "${escapeHtml(q.prompt)}" has been saved.
          </p>
          ${allowEdit ? `<button type="button" class="btn btn-ghost" id="p-edit-btn">Edit My Response</button>` : ''}
        </section>
      </main>
    `;
  }

  // Render input widget per question type
  const t = q.qType;
  const cfg = q.config || {};
  let inputHtml = '';

  if (t === 'single_choice') {
    const opts = cfg.options || [];
    const sel = local.draft?.choiceIndex ?? submitted?.payload?.choiceIndex ?? -1;
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    inputHtml = `
      <div style="display:grid;gap:9px;margin-bottom:14px">
        ${opts.map((opt, idx) => `
          <button type="button" class="choice-btn ${sel === idx ? 'selected' : ''}" data-p-single="${idx}">
            <span style="display:flex;align-items:center;gap:10px">
              <span style="width:28px;height:28px;border-radius:8px;background:${sel === idx ? 'var(--indigo)' : 'var(--ivory)'};color:${sel === idx ? '#fff' : 'var(--ink)'};border:1.5px solid var(--ink);display:grid;place-items:center;font-weight:800;font-size:13px;flex-shrink:0">${letters[idx] || idx + 1}</span>
              <span>${escapeHtml(opt)}</span>
            </span>
            <span style="font-size:18px">${sel === idx ? '✓' : '○'}</span>
          </button>
        `).join('')}
      </div>
    `;
  } else if (t === 'multiple_choice') {
    const opts = cfg.options || [];
    const maxSel = Number(cfg.maxSelect || opts.length);
    const chosen = new Set(local.draft?.choiceIndices ?? submitted?.payload?.choiceIndices ?? []);
    inputHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <span style="font-size:12px;color:var(--ink-soft);font-weight:700">Select up to ${maxSel} options</span>
        <span class="badge badge-cobalt num">${chosen.size} / ${maxSel} selected</span>
      </div>
      <div style="display:grid;gap:9px;margin-bottom:14px">
        ${opts.map((opt, idx) => `
          <button type="button" class="choice-btn ${chosen.has(idx) ? 'selected' : ''}" data-p-multi="${idx}">
            <span>${escapeHtml(opt)}</span>
            <span style="font-size:18px">${chosen.has(idx) ? '☑' : '☐'}</span>
          </button>
        `).join('')}
      </div>
    `;
  } else if (t === 'yes_no') {
    const vote = local.draft?.vote ?? submitted?.payload?.vote ?? '';
    inputHtml = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
        <button type="button" class="choice-btn ${vote === 'yes' ? 'selected' : ''}" style="justify-content:center;flex-direction:column;padding:18px 12px;background:${vote === 'yes' ? 'var(--emerald-soft)' : '#fff'};border-color:${vote === 'yes' ? 'var(--mint-dark)' : 'var(--line)'}" data-p-yesno="yes">
          <span style="font-size:26px">👍</span>
          <span>${escapeHtml(cfg.yesLabel || 'Yes')}</span>
        </button>
        <button type="button" class="choice-btn ${vote === 'no' ? 'selected' : ''}" style="justify-content:center;flex-direction:column;padding:18px 12px;background:${vote === 'no' ? 'var(--amber-soft)' : '#fff'};border-color:${vote === 'no' ? 'var(--marigold-dark)' : 'var(--line)'}" data-p-yesno="no">
          <span style="font-size:26px">✋</span>
          <span>${escapeHtml(cfg.noLabel || 'No')}</span>
        </button>
      </div>
    `;
  } else if (t === 'rating') {
    const maxS = Number(cfg.scaleMax || 5);
    const val = local.draft?.rating ?? submitted?.payload?.rating ?? 0;
    inputHtml = `
      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--ink-soft);margin-bottom:8px">
        <span>${escapeHtml(cfg.lowLabel || 'Low')}</span>
        <span>${escapeHtml(cfg.highLabel || 'High')}</span>
      </div>
      <div class="rating-pills" style="margin-bottom:14px">
        ${Array.from({ length: maxS }, (_, i) => i + 1).map((n) => `
          <button type="button" class="rating-pill ${val >= n ? 'selected' : ''}" data-p-rate="${n}">
            <span style="display:block;font-size:18px;line-height:1">★</span>
            <span class="num" style="font-size:13px">${n}</span>
          </button>
        `).join('')}
      </div>
    `;
  } else if (t === 'ranking') {
    const opts = cfg.options || [];
    const order = local.draft?.order || submitted?.payload?.order || opts.map((_, i) => i);
    const badgeColors = ['var(--marigold)', 'var(--indigo)', 'var(--mint)'];
    inputHtml = `
      <p style="font-size:12px;font-weight:700;color:var(--ink-soft);margin:0 0 8px">Use arrows to rank from #1 (Top Priority) to #${opts.length}</p>
      <div style="display:grid;gap:8px;margin-bottom:14px">
        ${order.map((optIdx, pos) => `
          <div class="rank-item">
            <span style="display:flex;align-items:center;gap:10px;font-size:14px;font-weight:700">
              <span class="num" style="width:28px;height:28px;border-radius:50%;background:${badgeColors[pos] || 'var(--surface-subtle)'};color:${pos === 1 ? '#fff' : 'var(--ink)'};border:1.5px solid var(--ink);display:grid;place-items:center;font-weight:800;font-size:12px;flex-shrink:0">#${pos + 1}</span>
              <span>${escapeHtml(opts[optIdx] || '')}</span>
            </span>
            <div style="display:flex;gap:4px">
              <button type="button" class="btn btn-ghost btn-sm" data-rank-up="${pos}" ${pos === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="btn btn-ghost btn-sm" data-rank-down="${pos}" ${pos === order.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } else if (t === 'word_cloud') {
    const word = local.draft?.word ?? submitted?.payload?.word ?? '';
    inputHtml = `
      <label class="field-label">
        Enter 1–3 words (English or Hindi Unicode)
        <input id="p-word-input" class="input" maxlength="64" value="${escapeHtml(word)}" placeholder="e.g. Accountability / पारदर्शिता" style="font-size:17px;font-weight:700;text-align:center">
      </label>
      ${voiceSlotHtml('pw')}
    `;
  } else if (t === 'open_text') {
    const maxLen = Number(cfg.maxLength || 280);
    const txt = local.draft?.text ?? submitted?.payload?.text ?? '';
    inputHtml = `
      <label class="field-label">
        <span style="display:flex;justify-content:space-between">
          <span>Your suggestion or insight</span>
          <span class="num" id="p-char-count" style="color:var(--ink-mut)">${txt.length} / ${maxLen}</span>
        </span>
        <textarea id="p-text-input" class="textarea" maxlength="${maxLen}" placeholder="Write clearly for collective synthesis…">${escapeHtml(txt)}</textarea>
      </label>
      ${voiceSlotHtml('pt')}
    `;
  }

  return `
    <main class="mobile-shell">
      ${header}
      <section class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <span class="badge badge-cobalt">Live Question</span>
          ${st.timer_end ? `<span class="badge badge-amber num" id="p-timer-badge">⏱ Active</span>` : ''}
        </div>
        <h1 style="font-family:var(--font-display);font-size:21px;margin:0 0 6px">${escapeHtml(q.prompt)}</h1>
        ${q.description ? `<p style="font-size:13px;color:var(--ink-soft);margin:0 0 14px">${escapeHtml(q.description)}</p>` : '<div style="height:10px"></div>'}
        ${inputHtml}
        <button type="button" class="btn btn-primary btn-lg" id="p-submit-btn" style="width:100%">
          ${submitted ? 'Update Response →' : 'Submit Response →'}
        </button>
      </section>
    </main>
  `;
}

export function bindParticipant(root, ctx) {
  root.querySelector('#p-code-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const val = root.querySelector('#p-code-val').value.trim().toUpperCase();
    if (val) location.href = `/pulse/join/${encodeURIComponent(val)}`;
  });

  let joining = false;
  root.querySelector('#p-join-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (joining) return;
    joining = true;
    const btn = root.querySelector('#p-join-form button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Joining…'; }
    try {
      await ctx.join({
        stateUt: root.querySelector('#p-state')?.value || '',
        displayName: root.querySelector('#p-name')?.value.trim() || '',
        institution: root.querySelector('#p-inst')?.value.trim() || '',
        consentAccepted: Boolean(root.querySelector('#p-consent-check')?.checked),
      });
    } catch {
      if (btn) { btn.disabled = false; btn.textContent = 'Join Consultation →'; }
    } finally {
      joining = false;
    }
  });

  root.querySelector('#p-edit-btn')?.addEventListener('click', () => {
    ctx.local.editingQid = ctx.snap?.activeQuestion?.id || null;
    ctx.rerender();
  });

  const q = ctx.snap?.activeQuestion;
  if (!q) return;

  const saveDraft = (d) => {
    ctx.local.draft = d;
    try {
      localStorage.setItem(draftKey(ctx.snap.code, q.id), JSON.stringify(d));
    } catch { /* ignore */ }
  };

  root.querySelectorAll('[data-p-single]').forEach((b) => {
    b.addEventListener('click', () => {
      saveDraft({ choiceIndex: Number(b.dataset.pSingle) });
      ctx.rerender();
    });
  });

  root.querySelectorAll('[data-p-multi]').forEach((b) => {
    b.addEventListener('click', () => {
      const maxSel = Number(q.config?.maxSelect || (q.config?.options || []).length);
      const cur = new Set(ctx.local.draft?.choiceIndices ?? ctx.snap.myResponse?.payload?.choiceIndices ?? []);
      const idx = Number(b.dataset.pMulti);
      if (cur.has(idx)) cur.delete(idx);
      else if (cur.size < maxSel) cur.add(idx);
      else toast(`Maximum ${maxSel} choices allowed.`);
      saveDraft({ choiceIndices: [...cur] });
      ctx.rerender();
    });
  });

  root.querySelectorAll('[data-p-yesno]').forEach((b) => {
    b.addEventListener('click', () => {
      saveDraft({ vote: b.dataset.pYesno });
      ctx.rerender();
    });
  });

  root.querySelectorAll('[data-p-rate]').forEach((b) => {
    b.addEventListener('click', () => {
      saveDraft({ rating: Number(b.dataset.pRate) });
      ctx.rerender();
    });
  });

  const ensureOrder = () => ctx.local.draft?.order || ctx.snap.myResponse?.payload?.order || (q.config?.options || []).map((_, i) => i);
  root.querySelectorAll('[data-rank-up]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.rankUp);
      const ord = [...ensureOrder()];
      if (i > 0) [ord[i - 1], ord[i]] = [ord[i], ord[i - 1]];
      saveDraft({ order: ord });
      ctx.rerender();
    });
  });
  root.querySelectorAll('[data-rank-down]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.rankDown);
      const ord = [...ensureOrder()];
      if (i < ord.length - 1) [ord[i], ord[i + 1]] = [ord[i + 1], ord[i]];
      saveDraft({ order: ord });
      ctx.rerender();
    });
  });

  root.querySelector('#p-word-input')?.addEventListener('input', (ev) => {
    saveDraft({ word: ev.target.value });
  });
  root.querySelector('#p-text-input')?.addEventListener('input', (ev) => {
    saveDraft({ text: ev.target.value });
    const cc = root.querySelector('#p-char-count');
    if (cc) cc.textContent = `${ev.target.value.length} / ${q.config?.maxLength || 280}`;
  });
  bindVoiceSlot(root, { prefix: 'pw', inputSelector: '#p-word-input', maxLen: 64, notify: toast });
  bindVoiceSlot(root, { prefix: 'pt', inputSelector: '#p-text-input', maxLen: Number(q.config?.maxLength || 280), notify: toast });

  root.querySelector('#p-submit-btn')?.addEventListener('click', async () => {
    let payload = {};
    const t = q.qType;
    if (t === 'single_choice') {
      const idx = ctx.local.draft?.choiceIndex ?? ctx.snap.myResponse?.payload?.choiceIndex;
      if (typeof idx !== 'number' || idx < 0) { toast('Please select an option.'); return; }
      payload = { choiceIndex: idx };
    } else if (t === 'multiple_choice') {
      const idxs = ctx.local.draft?.choiceIndices ?? ctx.snap.myResponse?.payload?.choiceIndices ?? [];
      if (!idxs.length) { toast('Please select at least one option.'); return; }
      payload = { choiceIndices: idxs };
    } else if (t === 'yes_no') {
      const vote = ctx.local.draft?.vote ?? ctx.snap.myResponse?.payload?.vote;
      if (!vote) { toast('Please choose Yes or No.'); return; }
      payload = { vote };
    } else if (t === 'rating') {
      const rating = ctx.local.draft?.rating ?? ctx.snap.myResponse?.payload?.rating;
      if (!rating) { toast('Please pick a rating.'); return; }
      payload = { rating };
    } else if (t === 'ranking') {
      payload = { order: ensureOrder() };
    } else if (t === 'word_cloud') {
      const word = (root.querySelector('#p-word-input')?.value || '').trim();
      if (!word) { toast('Please enter a word.'); return; }
      payload = { word };
    } else if (t === 'open_text') {
      const text = (root.querySelector('#p-text-input')?.value || '').trim();
      if (text.length < 3) { toast('Please enter at least 3 characters.'); return; }
      payload = { text };
    }

    const btn = root.querySelector('#p-submit-btn');
    if (btn) btn.disabled = true;
    try {
      await ctx.submitResponse(q.id, payload);
      ctx.local.editingQid = null;
      ctx.local.draft = null;
      try { localStorage.removeItem(draftKey(ctx.snap.code, q.id)); } catch { /* ignore */ }
      ctx.rerender();
    } catch (err) {
      toast(err.message);
      if (btn) btn.disabled = false;
    }
  });
}
