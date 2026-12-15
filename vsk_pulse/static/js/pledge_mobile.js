/** VSK Pledge — Participant Mobile Interface */
import { voiceSlotHtml, bindVoiceSlot } from './voice_helper.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeIdemKey() {
  return `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function renderPledgeMobile(ctx) {
  const { code, snap, entities, local } = ctx;

  if (!code) {
    return `
      <main class="pl-mobile-shell">
        <header class="pl-mobile-header">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="/static/assets/icon_action_wall.webp" alt="VSK Action Wall" style="width:36px;height:36px;object-fit:contain">
            <div>
              <strong style="font-family:var(--font-display);font-size:17px;color:var(--pl-navy)">VSK Action Wall</strong>
              <div style="font-size:12px;color:var(--pl-ink-soft)">National Consultation</div>
            </div>
          </div>
          <a class="pl-btn pl-btn-ghost pl-btn-sm" href="/">← Home</a>
        </header>
        <section class="pl-mobile-card">
          <span class="pl-badge pl-badge-teal" style="width:fit-content">Participant Entrance</span>
          <h1 style="margin:0;font-family:var(--font-display);font-size:26px;color:var(--pl-navy)">Join VSK Action Wall</h1>
          <p style="margin:0;font-size:14px;color:var(--pl-ink-soft);line-height:1.5">
            Scan the auditorium QR code or enter the 6-character session code below to share your commitment.
          </p>
          <form id="pl-code-form" style="display:grid;gap:12px">
            <input id="pl-code-input" class="pl-input num" maxlength="6" placeholder="E.g. A4F91C" style="text-transform:uppercase;text-align:center;font-weight:800;letter-spacing:0.16em;font-size:20px" required>
            <button type="submit" class="pl-btn pl-btn-teal">Continue →</button>
          </form>
        </section>
      </main>
    `;
  }

  if (ctx.notFound && !snap) {
    return `
      <main class="pl-mobile-shell" style="justify-content:center;align-items:center;text-align:center">
        <div class="pl-mobile-card" style="width:100%">
          <h2 style="margin:0;font-family:var(--font-display);color:var(--pl-navy)">Session Not Found</h2>
          <p style="margin:0;color:var(--pl-ink-soft);font-size:14px">Room code <b>${esc(code)}</b> does not exist or has ended.</p>
          <a class="pl-btn pl-btn-primary" href="/pledge" style="margin-top:8px">Enter Another Code</a>
        </div>
      </main>
    `;
  }

  if (!snap) {
    return `
      <main class="pl-mobile-shell" style="justify-content:center;align-items:center;text-align:center">
        <div class="pl-mobile-card" style="width:100%">
          <h2 style="margin:0;font-family:var(--font-display)">Connecting to Session ${esc(code)}…</h2>
          <p style="margin:0;color:var(--pl-ink-soft);font-size:14px">Loading participating States, UTs &amp; Autonomous Bodies.</p>
        </div>
      </main>
    `;
  }

  if (local.submittedSuccess) {
    const selEnt = entities.find((e) => e.id === local.entityId);
    return `
      <main class="pl-mobile-shell">
        <header class="pl-mobile-header">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="/static/assets/icon_action_wall.webp" alt="VSK Action Wall" style="width:34px;height:34px;object-fit:contain">
            <div>
              <strong style="font-family:var(--font-display);font-size:16px;color:var(--pl-navy)">VSK Action Wall</strong>
              <div style="font-size:12px;color:var(--pl-ink-soft)">Room <span class="num">${esc(code)}</span></div>
            </div>
          </div>
          <span class="pl-badge pl-badge-teal">${esc(selEnt?.name || '')}</span>
        </header>

        <section class="pl-confirm-card">
          <div class="pl-confirm-ring">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <span class="pl-badge pl-badge-teal" style="margin:0 auto">Action Recorded</span>
          <h1 style="margin:0;font-family:var(--font-display);font-size:24px;color:var(--pl-navy);line-height:1.25">
            Your commitment is now part of our collective future.
          </h1>
          <p style="margin:0;font-size:14px;color:var(--pl-ink-soft);line-height:1.5">
            ${snap.autoApprove
              ? 'Your action has been added to the live auditorium Action Wall for ' + esc(selEnt?.name || 'your organisation') + '.'
              : 'Your action has been received and queued for moderator review.'}
          </p>
          <div style="display:grid;gap:10px;margin-top:6px">
            <button type="button" class="pl-btn pl-btn-teal" id="pl-another-btn">Submit Another Action</button>
          </div>
        </section>
      </main>
    `;
  }

  const maxChars = Number(snap.maxChars || 1500);
  const query = (local.entitySearch || '').trim().toLowerCase();
  const filtered = entities.filter((e) =>
    !query || e.name.toLowerCase().includes(query) || (e.shortName && e.shortName.toLowerCase().includes(query))
  );
  const selectedEntity = entities.find((e) => e.id === local.entityId);
  const textLen = (local.draftText || '').length;
  const closed = snap.status !== 'open';

  return `
    <main class="pl-mobile-shell">
      <header class="pl-mobile-header">
        <div style="display:flex;align-items:center;gap:10px">
          <img src="/static/assets/icon_action_wall.webp" alt="VSK Action Wall" style="width:34px;height:34px;object-fit:contain">
          <div>
            <strong style="font-family:var(--font-display);font-size:16px;color:var(--pl-navy)">VSK Action Wall</strong>
            <div style="font-size:12px;color:var(--pl-ink-soft)">National Consultation · <span class="num">${esc(code)}</span></div>
          </div>
        </div>
        <span class="pl-badge ${closed ? 'pl-badge-red' : 'pl-badge-teal'}">${closed ? 'Closed' : 'Open'}</span>
      </header>

      <section class="pl-mobile-card">
        <div>
          <span class="pl-badge pl-badge-amber" style="margin-bottom:8px">Our Collective Promise</span>
          <h1 style="margin:0;font-family:var(--font-display);font-size:24px;color:var(--pl-navy)">Share Your Commitment</h1>
          <p style="margin:4px 0 0;font-size:13px;color:var(--pl-ink-soft);line-height:1.45">
            Select your State, UT, or Autonomous Body and write your commitment for the VSK Action Wall.
          </p>
        </div>

        ${closed ? `
          <div style="padding:14px;border-radius:12px;background:#FBE4DC;color:#8A2C17;font-size:14px;font-weight:600">
            Submissions are currently closed by the Moderator.
          </div>
        ` : ''}

        <form id="pl-submit-form" style="display:grid;gap:14px">
          <div>
            <label style="display:block;font-size:13px;font-weight:700;color:var(--pl-navy);margin-bottom:6px">
              1. State / UT / Autonomous Body *
            </label>
            <input id="pl-entity-search" class="pl-input" type="search" placeholder="Search State, UT, KVS, NCERT…" value="${esc(local.entitySearch || '')}" autocomplete="off">
            ${selectedEntity ? `
              <div style="margin-top:8px;padding:8px 12px;border-radius:10px;background:#EDF5F3;border:1.5px solid var(--pl-teal);display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;color:var(--pl-teal)">
                <span>✓ ${esc(selectedEntity.name)}</span>
                <button type="button" id="pl-clear-entity" style="border:0;background:none;color:var(--pl-ink-soft);font-weight:700;cursor:pointer">Change</button>
              </div>
            ` : `
              <div class="pl-entity-dropdown" role="listbox" aria-label="Participating Entities">
                ${filtered.length ? filtered.map((e) => `
                  <button type="button" class="pl-entity-opt ${local.entityId === e.id ? 'selected' : ''}" data-entity-pick="${esc(e.id)}">
                    <span>${esc(e.name)}</span>
                    <small style="color:var(--pl-ink-soft);font-size:11px">${e.type === 'state_ut' ? 'State/UT' : 'CAB / Body'}</small>
                  </button>
                `).join('') : `<div style="padding:12px;font-size:13px;color:var(--pl-ink-soft)">No matching entity found.</div>`}
              </div>
            `}
          </div>

          ${snap.wallConfig?.collectName ? `
            <div>
              <label for="pl-author-input" style="display:block;font-size:13px;font-weight:700;color:var(--pl-navy);margin-bottom:6px">
                2. Your Name <span style="font-weight:500;color:var(--pl-ink-soft)">(Optional)</span>
              </label>
              <input id="pl-author-input" class="pl-input" type="text" maxlength="80" placeholder="e.g. Vivek Sharma" value="${esc(local.authorName || '')}" ${closed ? 'disabled' : ''}>
            </div>
            ${snap.wallConfig?.consentEnabled !== false ? `
              <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border-radius:12px;background:#EFF6FF;border:1.5px solid #BFDBFE;cursor:pointer;font-size:12.5px;line-height:1.45;color:var(--pl-navy)">
                <input id="pl-consent-check" type="checkbox" ${local.consentAccepted ? 'checked' : ''} ${closed ? 'disabled' : ''} style="margin-top:3px;width:17px;height:17px;flex:none">
                <span>
                  <strong style="display:block;margin-bottom:2px;color:#1E40AF">DPDP Act, 2023 — Participant Consent *</strong>
                  ${esc(snap.wallConfig?.consentText || 'Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and live display of my name for this National Consultation session.')}
                </span>
              </label>
            ` : ''}
          ` : ''}

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <label for="pl-text-area" style="font-size:13px;font-weight:700;color:var(--pl-navy)">${snap.wallConfig?.collectName ? '3.' : '2.'} Your Action / Commitment *</label>
              <span id="pl-char-counter" class="num" style="font-size:12px;font-weight:700;color:${textLen > maxChars ? '#B91C1C' : 'var(--pl-ink-soft)'}">${textLen} / ${maxChars}</span>
            </div>
            <textarea id="pl-text-area" class="pl-textarea" rows="6" maxlength="${maxChars}" placeholder="Write your commitment in English, Hindi, or any Indian language…" ${closed ? 'disabled' : ''}>${esc(local.draftText || '')}</textarea>
            ${voiceSlotHtml('pl', closed)}
          </div>

          ${local.errorMsg ? `
            <div style="padding:10px 12px;border-radius:10px;background:#FBE4DC;color:#8A2C17;font-size:13px;font-weight:600">
              ${esc(local.errorMsg)}
            </div>
          ` : ''}

          <button type="submit" id="pl-submit-btn" class="pl-btn pl-btn-teal" ${closed || local.submitting ? 'disabled' : ''}>
            ${local.submitting ? 'Submitting…' : 'Submit to Action Wall →'}
          </button>
        </form>
      </section>
    </main>
  `;
}

export function bindPledgeMobile(root, ctx) {
  const { code, snap, local, rerender, toast } = ctx;

  const codeForm = root.querySelector('#pl-code-form');
  if (codeForm) {
    codeForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const c = root.querySelector('#pl-code-input').value.trim().toUpperCase();
      if (c.length >= 4) location.href = `/pledge/play/${encodeURIComponent(c)}`;
    });
    return;
  }

  const anotherBtn = root.querySelector('#pl-another-btn');
  if (anotherBtn) {
    anotherBtn.addEventListener('click', () => {
      local.submittedSuccess = false;
      local.draftText = '';
      local.errorMsg = '';
      local.idemKey = makeIdemKey();
      try { localStorage.removeItem(`vsk-pledge-draft:${code}`); } catch { /* ignore */ }
      rerender();
    });
    return;
  }

  const searchEl = root.querySelector('#pl-entity-search');
  if (searchEl) {
    searchEl.addEventListener('input', (ev) => {
      local.entitySearch = ev.target.value;
      const list = root.querySelector('.pl-entity-dropdown');
      if (list) {
        const q = local.entitySearch.trim().toLowerCase();
        const filtered = ctx.entities.filter((e) =>
          !q || e.name.toLowerCase().includes(q) || (e.shortName && e.shortName.toLowerCase().includes(q))
        );
        list.innerHTML = filtered.length ? filtered.map((e) => `
          <button type="button" class="pl-entity-opt ${local.entityId === e.id ? 'selected' : ''}" data-entity-pick="${esc(e.id)}">
            <span>${esc(e.name)}</span>
            <small style="color:var(--pl-ink-soft);font-size:11px">${e.type === 'state_ut' ? 'State/UT' : 'CAB / Body'}</small>
          </button>
        `).join('') : `<div style="padding:12px;font-size:13px;color:var(--pl-ink-soft)">No matching entity found.</div>`;
        list.querySelectorAll('[data-entity-pick]').forEach((btn) => {
          btn.addEventListener('click', () => {
            local.entityId = btn.dataset.entityPick;
            try { localStorage.setItem(`vsk-pledge-entity:${code}`, local.entityId); } catch { /* ignore */ }
            rerender();
          });
        });
      }
    });
  }

  root.querySelectorAll('[data-entity-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      local.entityId = btn.dataset.entityPick;
      try { localStorage.setItem(`vsk-pledge-entity:${code}`, local.entityId); } catch { /* ignore */ }
      rerender();
    });
  });

  const clearBtn = root.querySelector('#pl-clear-entity');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      local.entityId = '';
      rerender();
    });
  }

  const ta = root.querySelector('#pl-text-area');
  const counter = root.querySelector('#pl-char-counter');
  if (ta) {
    ta.addEventListener('input', () => {
      local.draftText = ta.value;
      if (counter && snap) {
        counter.textContent = `${ta.value.length} / ${snap.maxChars}`;
        counter.style.color = ta.value.length > snap.maxChars ? '#B91C1C' : 'var(--pl-ink-soft)';
      }
      try { localStorage.setItem(`vsk-pledge-draft:${code}`, ta.value); } catch { /* ignore */ }
    });
    bindVoiceSlot(root, {
      prefix: 'pl',
      inputSelector: '#pl-text-area',
      maxLen: snap?.maxChars || 1500,
      notify: (msg) => { local.errorMsg = msg; rerender(); },
    });
  }

  const authorEl = root.querySelector('#pl-author-input');
  if (authorEl) {
    authorEl.addEventListener('input', (ev) => {
      local.authorName = ev.target.value;
    });
  }

  const consentChk = root.querySelector('#pl-consent-check');
  if (consentChk) {
    consentChk.addEventListener('change', () => {
      local.consentAccepted = consentChk.checked;
    });
  }

  const form = root.querySelector('#pl-submit-form');
  if (form) {
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (local.submitting) return;
      local.errorMsg = '';
      if (!local.entityId) {
        local.errorMsg = 'Please select your State, UT, or Autonomous Body.';
        rerender();
        return;
      }
      const text = (local.draftText || '').trim();
      if (text.length < 5) {
        local.errorMsg = 'Please write at least 5 characters for your action.';
        rerender();
        return;
      }
      const needsConsent = Boolean(ctx.snap?.wallConfig?.collectName && ctx.snap?.wallConfig?.consentEnabled !== false);
      if (needsConsent && !local.consentAccepted) {
        local.errorMsg = 'Please accept the DPDP consent notice before submitting.';
        rerender();
        return;
      }
      if (!local.idemKey) local.idemKey = makeIdemKey();
      local.submitting = true;
      rerender();

      try {
        const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(code)}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entityId: local.entityId,
            authorName: (local.authorName || '').trim(),
            consentAccepted: Boolean(local.consentAccepted),
            pledgeText: local.draftText,
            idempotencyKey: local.idemKey,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Submission failed.');
        local.submitting = false;
        local.submittedSuccess = true;
        local.draftText = '';
        try { localStorage.removeItem(`vsk-pledge-draft:${code}`); } catch { /* ignore */ }
        rerender();
      } catch (err) {
        local.submitting = false;
        local.errorMsg = err.message || 'Network error. Your draft is safely preserved — please try again.';
        toast(local.errorMsg);
        rerender();
      }
    });
  }
}
