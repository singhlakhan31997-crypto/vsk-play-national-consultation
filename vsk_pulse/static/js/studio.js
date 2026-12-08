import { escapeHtml, toast } from './api.js';
import { renderHeader } from './landing.js';
import { renderResultsView } from './charts.js';
import { renderWordCloud } from './wordcloud.js';

function renderQuestionModal(editing, meta) {
  if (!editing) return '';
  const q = editing;
  const cfg = q.config || {};
  const types = meta?.questionTypes || [];
  const optsText = (cfg.options || []).join('\n');
  const needsOptions = ['single_choice', 'multiple_choice', 'ranking'].includes(q.qType);

  return `
    <div class="modal-backdrop" id="q-modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Question Editor">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <h2 style="font-size:20px;margin:0">${q.id ? 'Edit Question' : 'New Pulse Question'}</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="q-modal-close">✕</button>
        </div>
        <form id="q-editor-form">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <label class="field-label">
              Question Type
              <select id="qe-type" class="select">
                ${types.map((t) => `<option value="${escapeHtml(t.type)}" ${t.type === q.qType ? 'selected' : ''}>${escapeHtml(t.label)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Timer (seconds, 0 = no timer)
              <input id="qe-timer" type="number" min="0" max="600" class="input num" value="${Number(cfg.timerSec ?? 60)}">
            </label>
          </div>
          <label class="field-label">
            Question Prompt *
            <input id="qe-prompt" class="input" maxlength="280" value="${escapeHtml(q.prompt || '')}" required placeholder="e.g. Which VSK capability needs strengthening first?">
          </label>
          <label class="field-label">
            Subtitle / Instruction (optional)
            <input id="qe-desc" class="input" maxlength="280" value="${escapeHtml(q.description || '')}" placeholder="Brief guidance for officials">
          </label>
          ${needsOptions ? `
            <label class="field-label">
              Options (one per line)
              <textarea id="qe-options" class="textarea" placeholder="Option A&#10;Option B&#10;Option C">${escapeHtml(optsText)}</textarea>
            </label>
          ` : ''}
          ${q.qType === 'multiple_choice' ? `<label class="field-label">Max Selectable Choices <input id="qe-max-sel" type="number" min="1" max="12" class="input num" value="${Number(cfg.maxSelect ?? 3)}"></label>` : ''}
          ${q.qType === 'rating' ? `
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
              <label class="field-label">Scale Max <input id="qe-scale-max" type="number" min="3" max="10" class="input num" value="${Number(cfg.scaleMax ?? 5)}"></label>
              <label class="field-label">Low Label <input id="qe-low" class="input" value="${escapeHtml(cfg.lowLabel || 'Low')}"></label>
              <label class="field-label">High Label <input id="qe-high" class="input" value="${escapeHtml(cfg.highLabel || 'High')}"></label>
            </div>` : ''}
          ${q.qType === 'yes_no' ? `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <label class="field-label">Yes Button Label <input id="qe-yes" class="input" value="${escapeHtml(cfg.yesLabel || 'Yes')}"></label>
              <label class="field-label">No Button Label <input id="qe-no" class="input" value="${escapeHtml(cfg.noLabel || 'No')}"></label>
            </div>` : ''}
          ${q.qType === 'word_cloud' ? `<label class="field-label">Max Visible Words on Screen <input id="qe-max-words" type="number" min="10" max="100" class="input num" value="${Number(cfg.maxWords ?? 45)}"></label>` : ''}
          <div style="display:flex;gap:16px;flex-wrap:wrap;margin:6px 0 16px">
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600"><input type="checkbox" id="qe-allow-edit" ${cfg.allowEdit !== false ? 'checked' : ''}> Allow participants to edit response</label>
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600"><input type="checkbox" id="qe-profanity" ${cfg.profanityFilter !== false ? 'checked' : ''}> Enable content profanity filter</label>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px">
            <button type="button" class="btn btn-ghost" id="q-modal-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Question</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderPreviewModal(previewQ) {
  if (!previewQ) return '';
  const cfg = previewQ.config || {};
  const opts = cfg.options || [];
  let phoneInner = '';
  let stageHint = '';

  if (previewQ.qType === 'yes_no') {
    phoneInner = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div class="yesno-box yes" style="padding:14px"><b>👍 ${escapeHtml(cfg.yesLabel || 'Yes')}</b></div>
        <div class="yesno-box no" style="padding:14px"><b>✋ ${escapeHtml(cfg.noLabel || 'No')}</b></div>
      </div>`;
    stageHint = 'Split Emerald/Marigold Donut Gauge + Total Vote Ring';
  } else if (previewQ.qType === 'rating') {
    const mx = Number(cfg.scaleMax || 5);
    phoneInner = `<div class="rating-pills">${Array.from({ length: mx }, (_, i) => i + 1).map((n) => `<div class="rating-pill" style="display:grid;place-items:center;min-height:46px">★${n}</div>`).join('')}</div>`;
    stageHint = 'Hall Average Star Hero + Animated Rating Pillars';
  } else if (previewQ.qType === 'word_cloud') {
    phoneInner = `<div style="background:#fff;border:2px solid var(--indigo);border-radius:14px;padding:12px;text-align:center;font-weight:700;color:var(--ink-soft)">Accountability / पारदर्शिता</div>`;
    stageHint = 'Dense Multi-Angle Collision-Free Word Cloud';
  } else if (previewQ.qType === 'open_text') {
    phoneInner = `<div style="background:#fff;border:2px solid var(--line);border-radius:14px;padding:12px;color:var(--ink-soft);font-size:13px">Write suggestion (max ${cfg.maxLength || 280} chars)…</div>`;
    stageHint = 'Live Spotlight Banner + Pastel Quote Wall + AI Synthesis';
  } else {
    phoneInner = opts.slice(0, 5).map((o, i) => `<div style="padding:8px 10px;background:#fff;border:1.5px solid var(--line);border-radius:10px;margin-bottom:6px;font-size:13px;font-weight:700">${previewQ.qType === 'ranking' ? `#${i + 1}` : ['A', 'B', 'C', 'D', 'E'][i] || '•'} · ${escapeHtml(o)}</div>`).join('');
    stageHint = previewQ.qType === 'ranking' ? 'Stepped Olympic Gold/Silver/Bronze Podium' : 'Animated Mentimeter Columns with Leading Crown';
  }

  return `
    <div class="modal-backdrop" id="preview-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Question Preview">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <span class="badge badge-cobalt">Question Visual Preview · ${escapeHtml(previewQ.qType.replace('_', ' ').toUpperCase())}</span>
          <button type="button" class="btn btn-ghost btn-sm" id="preview-close">✕ Close</button>
        </div>
        <div class="preview-split">
          <div class="phone-frame">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
              <img src="/static/assets/mascots/aivi_idle.webp" alt="Aivi" style="width:28px;height:28px">
              <strong style="font-size:12px">Mobile Participant View</strong>
            </div>
            <h3 style="font-size:16px;margin:0 0 6px">${escapeHtml(previewQ.prompt)}</h3>
            ${previewQ.description ? `<p style="font-size:12px;color:var(--ink-soft);margin:0 0 10px">${escapeHtml(previewQ.description)}</p>` : ''}
            ${phoneInner}
          </div>
          <div class="panel" style="box-shadow:none;background:var(--surface-subtle)">
            <span class="badge badge-live" style="margin-bottom:8px">Auditorium Stage Visual</span>
            <h3 style="font-size:18px;margin:0 0 8px">${escapeHtml(stageHint)}</h3>
            <p style="font-size:13px;color:var(--ink-soft);margin:0 0 12px">
              Timer: <b>${cfg.timerSec ? `${cfg.timerSec}s` : 'Manual'}</b> · Edit Allowed: <b>${cfg.allowEdit !== false ? 'Yes' : 'No'}</b>
            </p>
            <button type="button" class="btn btn-emerald btn-sm" id="preview-activate-btn" data-qid="${escapeHtml(previewQ.id)}">▶ Launch This Question Live</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderStudio({ code, modKey, sessions, snap, meta, connected, timeLeft, local }) {
  if (!modKey) {
    return `
      ${renderHeader({ showHomeLink: true })}
      <main class="container" style="max-width:500px;padding-top:48px">
        <div class="panel">
          <span class="badge badge-cobalt" style="margin-bottom:8px">VSK Pulse · Moderator Access</span>
          <h1 style="font-size:24px;margin:0 0 8px">Sign In to Moderator Studio</h1>
          <p style="font-size:14px;color:var(--ink-soft);margin:0 0 16px">Use your Moderator Key (<code>vsk2026</code>) to manage sessions, live polls, moderation, and AI synthesis.</p>
          <form id="mod-login-form">
            <label class="field-label">
              Moderator Key
              <input id="mod-key-input" type="password" autocomplete="new-password" class="input" placeholder="Enter Moderator Key" required>
            </label>
            <button type="submit" class="btn btn-primary btn-lg" style="width:100%">Unlock Studio →</button>
          </form>
        </div>
      </main>
    `;
  }

  if (!code) {
    return `
      ${renderHeader({ showHomeLink: true, rightHtml: `<span class="badge badge-cobalt">VSK Pulse Studio</span>` })}
      <main class="container">
        <div style="display:grid;grid-template-columns:1fr 1.2fr;gap:24px;align-items:start">
          <section class="panel">
            <h1 style="font-size:24px;margin:0 0 6px">Create New Pulse Session</h1>
            <p style="font-size:14px;color:var(--ink-soft);margin:0 0 16px">Preloaded with 7 National Consultation 2026 sample questions.</p>
            <form id="create-session-form">
              <label class="field-label">Session Title *<input id="cs-title" class="input" value="VSK National Consultation — Plenary Feedback" required></label>
              <label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-bottom:8px"><input type="checkbox" id="cs-req-state" checked> Prompt participants for State / UT</label>
              <label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-bottom:8px"><input type="checkbox" id="cs-req-name"> Require participant Name</label>
              <label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-bottom:16px"><input type="checkbox" id="cs-preset" checked> Load 7-type Consultation Workshop Deck</label>
              <button type="submit" class="btn btn-sun btn-lg" style="width:100%">Create Session &amp; Open Studio →</button>
            </form>
          </section>

          <section class="panel">
            <div class="panel-title">
              <span>Existing Pulse Sessions</span>
              <button type="button" class="btn btn-ghost btn-sm" id="refresh-sessions-btn">↻ Refresh</button>
            </div>
            ${sessions.length ? `
              <div style="display:grid;gap:10px">
                ${sessions.map((s) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px;border:1.5px solid var(--line);border-radius:14px">
                    <div>
                      <strong style="display:block">${escapeHtml(s.title)}</strong>
                      <small class="num" style="color:var(--ink-soft)">Code: <b>${escapeHtml(s.code)}</b> · ${s.questions_count} Qs · ${s.participants_count} joined</small>
                    </div>
                    <div style="display:flex;gap:6px">
                      <a class="btn btn-ghost btn-sm" target="_blank" href="/pulse/screen/${encodeURIComponent(s.code)}">Screen ↗</a>
                      <a class="btn btn-primary btn-sm" href="/pulse/studio/${encodeURIComponent(s.code)}">Open Studio</a>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : `<p style="color:var(--ink-mut);font-size:14px">No sessions created yet.</p>`}
          </section>
        </div>
      </main>
    `;
  }

  if (!snap) {
    return `${renderHeader({ showHomeLink: true })}<main class="container"><div class="panel">Loading session ${escapeHtml(code)}…</div></main>`;
  }

  const st = snap.state;
  const qs = snap.questions || [];
  const activeQ = snap.activeQuestion;
  const ai = snap.aiReport;
  const rep = ai?.report;
  const joinUrl = `${location.origin}/pulse/join/${snap.code}`;
  const modList = snap.results?.moderationList || [];
  const rightTab = local.rightTab || 'moderate';

  return `
    ${renderHeader({
      showHomeLink: true,
      rightHtml: `
        <a class="btn btn-ghost btn-sm" href="/pulse/studio">All Sessions</a>
        <a class="btn btn-sun btn-sm" target="_blank" href="/pulse/screen/${encodeURIComponent(snap.code)}">Auditorium Screen ↗</a>
        <a class="btn btn-ghost btn-sm" target="_blank" href="/pulse/join/${encodeURIComponent(snap.code)}">Participant View ↗</a>
        <span class="badge ${connected ? 'badge-live' : 'badge-muted'}"><span class="dot-live ${connected ? '' : 'off'}"></span> ${connected ? 'Synced' : 'Reconnecting'}</span>
      `,
    })}

    <div class="studio-shell">
      <!-- Left Slide Rail -->
      <aside class="studio-rail">
        <div class="panel-title">
          <span>Slides (${qs.length})</span>
          <button type="button" class="btn btn-primary btn-sm" id="add-q-btn">+ New Slide</button>
        </div>
        <div class="slide-list">
          ${qs.map((q, idx) => {
            const isSel = activeQ?.id === q.id;
            return `
              <div class="slide-card ${isSel ? 'selected' : ''} ${q.status === 'active' ? 'live' : ''}" data-q-select="${escapeHtml(q.id)}">
                <div class="slide-head">
                  <span>${idx + 1}. ${escapeHtml(q.qType.replace('_', ' '))}</span>
                  <span class="num">${q.responseCount ?? 0}</span>
                </div>
                <div class="slide-title">${escapeHtml(q.prompt)}</div>
                <div class="slide-tools">
                  <button type="button" class="btn btn-ghost btn-icon" data-q-preview="${escapeHtml(q.id)}" title="Preview">👁</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-edit="${escapeHtml(q.id)}" title="Edit">✎</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-dup="${escapeHtml(q.id)}" title="Duplicate">⧉</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-down="${idx}" ${idx === qs.length - 1 ? 'disabled' : ''}>↓</button>
                  <button type="button" class="btn btn-crimson btn-icon" data-q-del="${escapeHtml(q.id)}">✕</button>
                </div>
              </div>
            `;
          }).join('') || `<p style="color:var(--ink-mut);font-size:13px">Add your first slide.</p>`}
        </div>
      </aside>

      <!-- Center Presentation Canvas & Dock -->
      <section class="studio-stage">
        <div class="studio-stage-top">
          <div>
            <small style="font-size:11px;font-weight:800;color:var(--indigo);text-transform:uppercase">${escapeHtml(snap.title)} · PIN ${escapeHtml(snap.code)}</small>
            <h1 style="font-size:21px;margin:2px 0 0">${activeQ ? escapeHtml(activeQ.prompt) : 'Select a Slide to Present'}</h1>
          </div>
          <div class="studio-pills">
            <span class="stat-chip">Joined <b class="num">${snap.stats.participants}</b></span>
            <span class="stat-chip">States <b class="num">${snap.stats.uniqueStates}</b></span>
            <span class="stat-chip">Votes <b class="num">${snap.results?.totalAccepted ?? 0}</b></span>
            <span class="stat-chip">Clock <b class="num" id="studio-timer">${st.paused ? 'PAUSED' : st.timer_end ? `${Math.ceil(Math.max(0, timeLeft))}s` : 'OPEN'}</b></span>
          </div>
        </div>

        <div style="min-height:320px;display:flex;flex-direction:column;justify-content:center">
          ${activeQ ? renderResultsView(activeQ, snap.results, { large: true }) : `<p style="text-align:center;color:var(--ink-mut);font-weight:600">Click any slide on the left or press <b>Present</b> below.</p>`}
        </div>

        <div class="studio-dock">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-emerald btn-sm" data-ctrl="activate" title="Start or reopen voting on the selected slide" ${!qs.length ? 'disabled' : ''}>${activeQ?.status === 'closed' ? '▶ Reopen Poll' : '▶ Start Poll'}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ctrl="${st.paused ? 'resume' : 'pause'}" title="Pause or resume voting and countdown timer" ${!activeQ ? 'disabled' : ''}>${st.paused ? '▶ Resume Timer' : '⏸ Pause Timer'}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ctrl="extend_timer" title="Add 15 seconds to the countdown" ${!activeQ ? 'disabled' : ''}>+15s Time</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ctrl="prev" title="Move to previous slide and start voting" ${!qs.length ? 'disabled' : ''}>← Prev Slide</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ctrl="next" title="Move to next slide and start voting" ${!qs.length ? 'disabled' : ''}>Next Slide →</button>
            <button type="button" class="btn btn-crimson btn-sm" data-ctrl="close" title="Stop voting on this question (keeps results on screen)" ${!activeQ || activeQ.status === 'closed' ? 'disabled' : ''}>⏹ Stop Voting</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <div class="seg-group" aria-label="Screen Mode">
              ${['lobby', 'question', 'ai_conclusion'].map((m) => `
                <button type="button" class="seg-btn ${st.screen_mode === m ? 'active' : ''}" data-screen-mode="${m}">${m === 'lobby' ? 'Show QR' : m === 'question' ? 'Show Poll' : 'Show AI'}</button>
              `).join('')}
            </div>
            <button type="button" class="btn btn-sm ${st.results_visible ? 'btn-ghost' : 'btn-sun'}" data-ctrl="toggle_results" title="Show or hide live results on the Auditorium screen">${st.results_visible ? '👁 Results Shown' : '🙈 Results Hidden'}</button>
          </div>
        </div>
      </section>

      <!-- Right Tabbed Inspector: Moderation | AI Synthesis | Share & Export -->
      <aside class="panel">
        <div class="seg-group" style="width:100%;margin-bottom:14px">
          <button type="button" class="seg-btn ${rightTab === 'moderate' ? 'active' : ''}" style="flex:1" data-right-tab="moderate">Moderate (${modList.length})</button>
          <button type="button" class="seg-btn ${rightTab === 'ai' ? 'active' : ''}" style="flex:1" data-right-tab="ai">✦ AI</button>
          <button type="button" class="seg-btn ${rightTab === 'share' ? 'active' : ''}" style="flex:1" data-right-tab="share">QR &amp; Export</button>
        </div>

        ${rightTab === 'moderate' ? `
          <div style="display:grid;gap:8px;max-height:460px;overflow-y:auto">
            ${modList.slice(0, 50).map((r) => `
              <div style="border:1.5px solid var(--line);border-radius:12px;padding:9px 11px;background:${r.isHidden ? 'var(--crimson-soft)' : '#fff'};font-size:13px">
                <div style="font-weight:600;margin-bottom:4px;${r.isHidden ? 'text-decoration:line-through;color:var(--ink-mut)' : ''}">${escapeHtml(r.text)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <small style="color:var(--ink-mut)">${escapeHtml(r.stateUt || r.participantName)}</small>
                  <div style="display:flex;gap:4px">
                    <button type="button" class="btn btn-ghost btn-sm" data-mod-pin="${escapeHtml(r.id)}" data-val="${r.isPinned ? '0' : '1'}">${r.isPinned ? 'Unpin' : 'Pin'}</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-mod-hide="${escapeHtml(r.id)}" data-val="${r.isHidden ? '0' : '1'}">${r.isHidden ? 'Restore' : 'Hide'}</button>
                  </div>
                </div>
              </div>
            `).join('') || `<p style="font-size:13px;color:var(--ink-mut);margin:0">Incoming responses appear here for moderation.</p>`}
          </div>
        ` : rightTab === 'ai' ? `
          ${activeQ ? `
            <div style="display:grid;gap:10px">
              <button type="button" class="btn btn-primary btn-sm" id="ai-gen-btn" style="width:100%">✦ Generate AI Synthesis (${snap.results?.totalAccepted ?? 0} responses)</button>
              ${rep ? `
                <div class="ai-report-box" style="padding:12px">
                  <span class="badge ${ai.status === 'published' ? 'badge-live' : 'badge-amber'}">${ai.status === 'published' ? '✓ Published on Stage' : 'Draft — Review & Approve'}</span>
                  <textarea id="ai-conclusion-edit" class="textarea" style="min-height:110px;font-size:13px">${escapeHtml(rep.consolidatedConclusion)}</textarea>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="btn btn-ghost btn-sm" id="ai-save-edit-btn" style="flex:1">Save Edit</button>
                    <button type="button" class="btn btn-emerald btn-sm" id="ai-pub-btn" style="flex:1">Approve &amp; Publish →</button>
                  </div>
                  <div style="font-size:12px">
                    <b>Themes:</b>
                    ${(rep.emergingThemes || []).slice(0, 4).map((t) => `<div>• ${escapeHtml(t.theme)} (${t.pct}%)</div>`).join('')}
                  </div>
                </div>
              ` : `<p style="font-size:13px;color:var(--ink-soft);margin:0">Synthesize themes, minority perspectives, and conclusions from accepted responses.</p>`}
            </div>
          ` : `<p style="font-size:13px;color:var(--ink-mut);margin:0">Select a slide first.</p>`}
        ` : `
          <div style="text-align:center;display:grid;gap:12px">
            <img src="/api/pulse/sessions/${encodeURIComponent(snap.code)}/qr" alt="QR Code" style="width:160px;height:160px;margin:0 auto;border:2px solid var(--line);border-radius:12px;padding:6px;background:#fff">
            <div class="num" style="font-family:var(--font-display);font-size:26px;font-weight:800;letter-spacing:0.1em">${escapeHtml(snap.code)}</div>
            <p style="font-size:12px;color:var(--ink-soft);word-break:break-all;margin:0">${escapeHtml(joinUrl)}</p>
            <button type="button" class="btn btn-ghost btn-sm" id="copy-join-btn">Copy Join Link</button>
            <div style="border-top:1.5px solid var(--line);padding-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px">
              ${['json', 'csv', 'xlsx', 'pdf'].map((fmt) => `<button type="button" class="btn btn-ghost btn-sm" data-export="${fmt}">⬇ ${fmt.toUpperCase()}</button>`).join('')}
            </div>
          </div>
        `}
      </aside>
    </div>

    ${renderQuestionModal(local.editingQ, meta)}
    ${renderPreviewModal(local.previewQ)}
  `;
}

export function bindStudio(root, ctx) {
  const activeQ = ctx.snap?.activeQuestion;
  if (activeQ?.qType === 'word_cloud' && ctx.snap?.results?.words) {
    renderWordCloud(root.querySelector(`#wc-stage-${activeQ.id}`), ctx.snap.results.words, { large: true });
  }

  root.querySelector('#mod-login-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const k = root.querySelector('#mod-key-input').value.trim();
    if (k) ctx.setModKey(k);
  });

  root.querySelector('#create-session-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await ctx.createSession({
      title: root.querySelector('#cs-title').value.trim(),
      requireState: root.querySelector('#cs-req-state').checked,
      requireName: root.querySelector('#cs-req-name').checked,
      loadPreset: root.querySelector('#cs-preset').checked,
    });
  });

  root.querySelector('#refresh-sessions-btn')?.addEventListener('click', () => ctx.loadSessions());

  root.querySelectorAll('[data-right-tab]').forEach((b) => {
    b.addEventListener('click', () => { ctx.local.rightTab = b.dataset.rightTab; ctx.rerender(); });
  });

  const qs = ctx.snap?.questions || [];
  root.querySelector('#add-q-btn')?.addEventListener('click', () => {
    ctx.local.editingQ = { qType: 'single_choice', prompt: '', description: '', config: { options: ['Option 1', 'Option 2'], timerSec: 60, allowEdit: true, profanityFilter: true } };
    ctx.rerender();
  });

  root.querySelectorAll('[data-q-select]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if (ev.target.closest('button')) return;
      ctx.control('activate', { questionId: el.dataset.qSelect });
    });
  });

  root.querySelectorAll('[data-q-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const q = qs.find((x) => x.id === b.dataset.qEdit);
      if (q) { ctx.local.editingQ = JSON.parse(JSON.stringify(q)); ctx.rerender(); }
    });
  });

  root.querySelectorAll('[data-q-preview]').forEach((b) => {
    b.addEventListener('click', () => {
      const q = qs.find((x) => x.id === b.dataset.qPreview);
      if (q) { ctx.local.previewQ = q; ctx.rerender(); }
    });
  });
  root.querySelector('#preview-close')?.addEventListener('click', () => { ctx.local.previewQ = null; ctx.rerender(); });
  root.querySelector('#preview-activate-btn')?.addEventListener('click', (ev) => {
    const qid = ev.currentTarget.dataset.qid;
    ctx.local.previewQ = null;
    ctx.control('activate', { questionId: qid });
  });

  root.querySelectorAll('[data-q-dup]').forEach((b) => b.addEventListener('click', () => ctx.duplicateQuestion(b.dataset.qDup)));
  root.querySelectorAll('[data-q-del]').forEach((b) => b.addEventListener('click', () => ctx.deleteQuestion(b.dataset.qDel)));
  root.querySelectorAll('[data-q-up]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.qUp);
      if (i > 0) {
        const ids = qs.map((x) => x.id);
        [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
        ctx.reorderQuestions(ids);
      }
    });
  });
  root.querySelectorAll('[data-q-down]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.qDown);
      if (i < qs.length - 1) {
        const ids = qs.map((x) => x.id);
        [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]];
        ctx.reorderQuestions(ids);
      }
    });
  });

  if (ctx.local.editingQ) {
    const closeM = () => { ctx.local.editingQ = null; ctx.rerender(); };
    root.querySelector('#q-modal-close')?.addEventListener('click', closeM);
    root.querySelector('#q-modal-cancel')?.addEventListener('click', closeM);
    root.querySelector('#qe-type')?.addEventListener('change', (ev) => {
      ctx.local.editingQ.qType = ev.target.value;
      ctx.local.editingQ.prompt = root.querySelector('#qe-prompt')?.value || '';
      ctx.rerender();
    });
    root.querySelector('#q-editor-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const qType = root.querySelector('#qe-type').value;
      const prompt = root.querySelector('#qe-prompt').value.trim();
      const description = root.querySelector('#qe-desc').value.trim();
      const cfg = {
        timerSec: Number(root.querySelector('#qe-timer')?.value || 0),
        allowEdit: Boolean(root.querySelector('#qe-allow-edit')?.checked),
        profanityFilter: Boolean(root.querySelector('#qe-profanity')?.checked),
      };
      const optEl = root.querySelector('#qe-options');
      if (optEl) cfg.options = optEl.value.split('\n').map((s) => s.trim()).filter(Boolean);
      if (qType === 'multiple_choice') cfg.maxSelect = Number(root.querySelector('#qe-max-sel')?.value || 3);
      if (qType === 'rating') {
        cfg.scaleMax = Number(root.querySelector('#qe-scale-max')?.value || 5);
        cfg.lowLabel = root.querySelector('#qe-low')?.value || 'Low';
        cfg.highLabel = root.querySelector('#qe-high')?.value || 'High';
      }
      if (qType === 'yes_no') {
        cfg.yesLabel = root.querySelector('#qe-yes')?.value || 'Yes';
        cfg.noLabel = root.querySelector('#qe-no')?.value || 'No';
      }
      if (qType === 'word_cloud') cfg.maxWords = Number(root.querySelector('#qe-max-words')?.value || 45);
      await ctx.saveQuestion({ id: ctx.local.editingQ.id, qType, prompt, description, config: cfg });
      ctx.local.editingQ = null;
      ctx.rerender();
    });
  }

  root.querySelectorAll('[data-ctrl]').forEach((b) => b.addEventListener('click', () => ctx.control(b.dataset.ctrl)));
  root.querySelectorAll('[data-screen-mode]').forEach((b) => b.addEventListener('click', () => ctx.control('screen_mode', { mode: b.dataset.screenMode })));

  root.querySelector('#copy-join-btn')?.addEventListener('click', async () => {
    const url = `${location.origin}/pulse/join/${ctx.snap.code}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    toast('Copied participant join link!');
  });

  root.querySelectorAll('[data-mod-hide]').forEach((b) => {
    b.addEventListener('click', () => ctx.moderateResponse(b.dataset.modHide, { hidden: b.dataset.val === '1' }));
  });
  root.querySelectorAll('[data-mod-pin]').forEach((b) => {
    b.addEventListener('click', () => ctx.moderateResponse(b.dataset.modPin, { pinned: b.dataset.val === '1' }));
  });

  root.querySelector('#ai-gen-btn')?.addEventListener('click', () => ctx.aiGenerate(activeQ.id));
  root.querySelector('#ai-save-edit-btn')?.addEventListener('click', () => {
    const txt = root.querySelector('#ai-conclusion-edit')?.value || '';
    ctx.aiUpdate(activeQ.id, { consolidatedConclusion: txt });
  });
  root.querySelector('#ai-pub-btn')?.addEventListener('click', () => ctx.aiPublish(activeQ.id));

  root.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => ctx.exportSession(b.dataset.export)));
}
