import { escapeHtml, toast } from './api.js';
import { renderHeader } from './landing.js';
import { renderResultsView } from './charts.js';
import { renderWordCloud } from './wordcloud.js';

function renderQuestionModal(editing, meta, segments = []) {
  if (!editing) return '';
  const q = editing;
  const cfg = q.config || {};
  const types = meta?.questionTypes || [];
  const optsText = (cfg.options || []).join('\n');
  const needsOptions = ['single_choice', 'multiple_choice', 'ranking'].includes(q.qType);
  const segSuggestions = Array.from(new Set(['Presentation 1', 'Presentation 2', 'Presentation 3', 'Presentation 4', ...segments]));

  return `
    <div class="modal-backdrop" id="q-modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Question Editor">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <h2 style="font-size:20px;margin:0">${q.id ? 'Edit Question' : 'New Pulse Question'}</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="q-modal-close">✕</button>
        </div>
        <form id="q-editor-form">
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
            <label class="field-label">
              Presentation / Block
              <input id="qe-segment" list="qe-seg-list" class="input" maxlength="60" value="${escapeHtml(cfg.segment || 'Presentation 1')}" placeholder="Presentation 1">
              <datalist id="qe-seg-list">
                ${segSuggestions.map((s) => `<option value="${escapeHtml(s)}">`).join('')}
              </datalist>
            </label>
            <label class="field-label">
              Question Type
              <select id="qe-type" class="select">
                ${types.map((t) => `<option value="${escapeHtml(t.type)}" ${t.type === q.qType ? 'selected' : ''}>${escapeHtml(t.label)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Timer (sec, 0 = none)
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
    stageHint = 'Average Star Hero + Animated Rating Pillars';
  } else if (previewQ.qType === 'word_cloud') {
    phoneInner = `<div style="background:#fff;border:2px solid var(--indigo);border-radius:14px;padding:12px;text-align:center;font-weight:700;color:var(--ink-soft)">Accountability / पारदर्शिता</div>`;
    stageHint = 'Dense Multi-Angle Collision-Free Word Cloud';
  } else if (previewQ.qType === 'open_text') {
    phoneInner = `<div style="background:#fff;border:2px solid var(--line);border-radius:14px;padding:12px;color:var(--ink-soft);font-size:13px">Write suggestion (max ${cfg.maxLength || 280} chars)…</div>`;
    stageHint = 'Live Spotlight Banner + Pastel Quote Wall + Summary';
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
              <img src="/static/assets/icons/ai_insights.webp" alt="AI & Insights" style="width:28px;height:28px">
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

function renderImportModal(open) {
  if (!open) return '';
  return `
    <div class="modal-backdrop" id="imp-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Upload Presentation Quiz Pack">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h2 style="font-size:20px;margin:0">Upload Presentation Quiz Pack</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="imp-close">✕</button>
        </div>
        <p style="font-size:13px;color:var(--ink-soft);margin:0 0 12px">
          Upload a single <b>.json</b>, <b>.docx</b>, <b>.txt</b>, or <b>.md</b> file containing all your Presentations and their quizzes. All presentation-wise slides will be created automatically in this room.
        </p>
        <form id="imp-form" style="display:grid;gap:12px">
          <label class="field-label">
            Select Document (.json / .docx / .txt / .md)
            <input id="imp-file" type="file" accept=".json,.docx,.txt,.md" class="input" style="padding:8px">
          </label>
          <label class="field-label">
            Or Paste Structured Text / JSON directly
            <textarea id="imp-raw" class="textarea" rows="6" placeholder="# Presentation 1: Attendance&#10;Q: Which metric matters most?&#10;Type: single_choice&#10;- Daily Attendance&#10;- Weekly Alerts&#10;&#10;# Presentation 2: Assessment&#10;Q: Rate readiness&#10;Type: rating"></textarea>
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer">
            <input type="checkbox" id="imp-replace"> Replace existing slides in this session
          </label>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost btn-sm" id="imp-dl-sample">⬇ Download Sample JSON</button>
            <div style="display:flex;gap:8px">
              <button type="button" class="btn btn-ghost" id="imp-cancel">Cancel</button>
              <button type="submit" class="btn btn-primary">Import All Quizzes →</button>
            </div>
          </div>
        </form>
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
              <label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-bottom:8px"><input type="checkbox" id="cs-req-name"> Collect participant Name</label>
              <label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-bottom:16px"><input type="checkbox" id="cs-req-desig"> Collect participant Designation</label>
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
                      <button type="button" class="btn btn-crimson btn-sm" data-del-pulse="${escapeHtml(s.code)}" title="Delete session">Delete</button>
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
  const allQs = snap.questions || [];
  const segments = Array.from(new Set(allQs.map((q) => q.config?.segment).filter(Boolean)));
  const activeSeg = local.activeSegment || 'ALL';
  const qs = activeSeg === 'ALL' ? allQs : allQs.filter((q) => (q.config?.segment || 'General') === activeSeg);
  const activeQ = snap.activeQuestion;
  const ai = snap.aiReport;
  const rep = ai?.report;
  const joinUrl = `${location.origin}/pulse/join/${snap.code}`;
  const modList = snap.results?.moderationList || [];
  const rightTab = local.rightTab || 'moderate';
  const isLocked = Boolean(snap.state?.questions_locked);

  return `
    ${renderHeader({
      showHomeLink: true,
      rightHtml: `
        <button type="button" class="btn btn-ghost btn-sm" id="pulse-rename-btn" title="Rename this Pulse session">✏️ Rename</button>
        <a class="btn btn-ghost btn-sm" href="/pulse/studio">All Sessions</a>
        <a class="btn btn-sun btn-sm" target="_blank" href="/pulse/screen/${encodeURIComponent(snap.code)}">Auditorium Screen ↗</a>
        <a class="btn btn-ghost btn-sm" target="_blank" href="/pulse/join/${encodeURIComponent(snap.code)}">Participant View ↗</a>
        <span class="badge ${connected ? 'badge-live' : 'badge-muted'}"><span class="dot-live ${connected ? '' : 'off'}"></span> ${connected ? 'Synced' : 'Reconnecting'}</span>
      `,
    })}

    <div class="studio-shell">
      <!-- Left Slide Rail -->
      <aside class="studio-rail">
        <div class="panel-title" style="gap:6px;flex-wrap:wrap">
          <span>Slides (${allQs.length})</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm ${isLocked ? 'btn-amber' : 'btn-ghost'}" id="toggle-lock-btn" data-ctrl="toggle_lock" title="Lock finalized questions before event">${isLocked ? '🔒 Locked' : '🔓 Lock'}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="imp-open-btn" title="Upload single doc for all presentations" ${isLocked ? 'disabled' : ''}>📤 Upload Doc</button>
            <button type="button" class="btn btn-primary btn-sm" id="add-q-btn" ${isLocked ? 'disabled' : ''}>+ New</button>
          </div>
        </div>
        ${segments.length ? `
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:10px">
            <select id="seg-filter-select" class="select" style="flex:1;min-width:0;padding:7px 10px;font-size:13px;font-weight:700" aria-label="Filter by Presentation">
              <option value="ALL" ${activeSeg === 'ALL' ? 'selected' : ''}>All Presentations (${allQs.length})</option>
              ${segments.map((sg) => {
                const cnt = allQs.filter((q) => q.config?.segment === sg).length;
                return `<option value="${escapeHtml(sg)}" ${activeSeg === sg ? 'selected' : ''}>${escapeHtml(sg)} (${cnt})</option>`;
              }).join('')}
            </select>
            ${activeSeg !== 'ALL' ? `
              <button type="button" class="btn btn-ghost btn-icon" id="seg-rename-btn" title="Rename Presentation" ${isLocked ? 'disabled' : ''}>✎</button>
              <button type="button" class="btn btn-crimson btn-icon" id="seg-del-btn" title="Delete Presentation &amp; its slides" ${isLocked ? 'disabled' : ''}>✕</button>
            ` : ''}
          </div>
        ` : ''}
        <div class="slide-list">
          ${qs.map((q, listIdx) => {
            const idx = allQs.findIndex((x) => x.id === q.id);
            const isSel = activeQ?.id === q.id;
            const seg = q.config?.segment || '';
            const prevSeg = listIdx > 0 ? (qs[listIdx - 1].config?.segment || '') : null;
            const showGroupHeader = activeSeg === 'ALL' && seg && seg !== prevSeg;
            const segIdx = segments.indexOf(seg);
            return `
              ${showGroupHeader ? `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;padding:7px 4px 3px;min-width:0;overflow:hidden;border-top:${listIdx > 0 ? '1px solid var(--line)' : 'none'};margin-top:${listIdx > 0 ? '6px' : '0'}">
                  <span style="flex:1;min-width:0;font-size:11px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.05em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(seg)}</span>
                  <div style="display:flex;gap:3px;flex-shrink:0">
                    <button type="button" class="btn btn-ghost btn-icon" style="width:22px;height:22px;font-size:11px" data-seg-move="${segIdx}:-1" ${(isLocked || segIdx <= 0) ? 'disabled' : ''} title="Move Presentation Up">↑</button>
                    <button type="button" class="btn btn-ghost btn-icon" style="width:22px;height:22px;font-size:11px" data-seg-move="${segIdx}:1" ${(isLocked || segIdx >= segments.length - 1) ? 'disabled' : ''} title="Move Presentation Down">↓</button>
                    <button type="button" class="btn btn-ghost btn-icon" style="width:22px;height:22px;font-size:11px" data-seg-rename="${escapeHtml(seg)}" ${isLocked ? 'disabled' : ''} title="Rename">✎</button>
                    <button type="button" class="btn btn-crimson btn-icon" style="width:22px;height:22px;font-size:11px" data-seg-del="${escapeHtml(seg)}" ${isLocked ? 'disabled' : ''} title="Delete Presentation">✕</button>
                  </div>
                </div>` : ''}
              <div class="slide-card ${isSel ? 'selected' : ''} ${q.status === 'active' ? 'live' : ''}" data-q-select="${escapeHtml(q.id)}">
                <div class="slide-head">
                  <span>${idx + 1}. ${escapeHtml(q.qType.replace('_', ' '))}</span>
                  <span class="num">${q.responseCount ?? 0}</span>
                </div>
                <div class="slide-title">${escapeHtml(q.prompt)}</div>
                <div class="slide-tools">
                  <button type="button" class="btn btn-ghost btn-icon" data-q-preview="${escapeHtml(q.id)}" title="Preview">👁</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-edit="${escapeHtml(q.id)}" title="Edit" ${isLocked ? 'disabled' : ''}>✎</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-dup="${escapeHtml(q.id)}" title="Duplicate" ${isLocked ? 'disabled' : ''}>⧉</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-up="${idx}" ${(isLocked || idx === 0) ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn btn-ghost btn-icon" data-q-down="${idx}" ${(isLocked || idx === qs.length - 1) ? 'disabled' : ''}>↓</button>
                  <button type="button" class="btn btn-crimson btn-icon" data-q-del="${escapeHtml(q.id)}" ${isLocked ? 'disabled' : ''}>✕</button>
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
                <button type="button" class="seg-btn ${st.screen_mode === m ? 'active' : ''}" data-screen-mode="${m}">${m === 'lobby' ? 'Show QR' : m === 'question' ? 'Show Poll' : 'Show Summary'}</button>
              `).join('')}
            </div>
            <button type="button" class="btn btn-sm ${st.results_visible ? 'btn-ghost' : 'btn-sun'}" data-ctrl="toggle_results" title="Show or hide live results on the Auditorium screen">${st.results_visible ? '👁 Results Shown' : '🙈 Results Hidden'}</button>
            <button type="button" class="btn btn-sm ${snap.settings?.requireName ? 'btn-amber' : 'btn-ghost'}" id="toggle-name-btn" data-ctrl="toggle_require_name" title="Show or hide Name field on participant join screen">${snap.settings?.requireName ? '👤 Name: ON' : '👤 Name: OFF'}</button>
            <button type="button" class="btn btn-sm ${snap.settings?.requireDesignation ? 'btn-amber' : 'btn-ghost'}" id="toggle-desig-btn" data-ctrl="toggle_require_designation" title="Show or hide Designation field on participant join screen">${snap.settings?.requireDesignation ? '🪪 Designation: ON' : '🪪 Designation: OFF'}</button>
            <button type="button" class="btn btn-sm ${snap.settings?.consentEnabled !== false ? 'btn-mint' : 'btn-ghost'}" id="toggle-consent-btn" data-ctrl="toggle_consent" title="Require DPDP Consent when collecting Name or Designation">${snap.settings?.consentEnabled !== false ? '🛡️ DPDP Consent: ON' : '🛡️ DPDP Consent: OFF'}</button>
          </div>
        </div>
        ${(snap.settings?.requireName || snap.settings?.requireDesignation) ? `
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line);display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap">
            <label style="flex:1;min-width:260px;font-size:12px;font-weight:700;color:var(--ink)">DPDP Consent Notice (Shown when Name/Designation is ON)
              <input id="pulse-consent-text" class="input" maxlength="600" style="margin-top:4px;font-size:12px" value="${escapeHtml(snap.settings?.consentText || 'Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this National Consultation session.')}">
            </label>
            <button type="button" class="btn btn-sm btn-primary" id="pulse-save-consent">Save Consent</button>
          </div>
        ` : ''}
      </section>

      <!-- Right Tabbed Inspector: Moderation | Summary | Share & Export -->
      <aside class="panel">
        <div class="seg-group" style="width:100%;margin-bottom:14px">
          <button type="button" class="seg-btn ${rightTab === 'moderate' ? 'active' : ''}" style="flex:1" data-right-tab="moderate">Moderate (${modList.length})</button>
          <button type="button" class="seg-btn ${rightTab === 'ai' ? 'active' : ''}" style="flex:1" data-right-tab="ai">Summary</button>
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
              <button type="button" class="btn btn-primary btn-sm" id="ai-gen-btn" style="width:100%">Summarize Responses (${snap.results?.totalAccepted ?? 0} responses)</button>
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
              ` : `<p style="font-size:13px;color:var(--ink-soft);margin:0">Generate a structured summary and key themes from accepted responses.</p>`}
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

    ${renderQuestionModal(local.editingQ, meta, segments)}
    ${renderImportModal(local.showImport)}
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
      requireDesignation: root.querySelector('#cs-req-desig').checked,
      loadPreset: false,
    });
  });

  root.querySelector('#refresh-sessions-btn')?.addEventListener('click', () => ctx.loadSessions());
  root.querySelectorAll('[data-del-pulse]').forEach((b) => {
    b.addEventListener('click', async () => {
      const code = b.dataset.delPulse;
      if (!confirm(`Delete Pulse session ${code} permanently?`)) return;
      const res = await fetch(`/api/pulse/sessions/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { 'X-Moderator-Key': ctx.modKey || localStorage.getItem('vsk_pulse_mod_key') || 'vsk2026' },
      });
      if (res.ok) {
        toast(`Deleted session ${code}`);
        ctx.loadSessions();
      } else {
        toast('Failed to delete session');
      }
    });
  });

  root.querySelectorAll('[data-right-tab]').forEach((b) => {
    b.addEventListener('click', () => { ctx.local.rightTab = b.dataset.rightTab; ctx.rerender(); });
  });

  const qs = ctx.snap?.questions || [];
  root.querySelector('#add-q-btn')?.addEventListener('click', () => {
    const defSeg = ctx.local.activeSegment && ctx.local.activeSegment !== 'ALL' ? ctx.local.activeSegment : 'Presentation 1';
    ctx.local.editingQ = { qType: 'single_choice', prompt: '', description: '', config: { segment: defSeg, options: ['Option 1', 'Option 2'], timerSec: 60, allowEdit: true, profanityFilter: true } };
    ctx.rerender();
  });

  root.querySelector('#seg-filter-select')?.addEventListener('change', (ev) => {
    ctx.local.activeSegment = ev.target.value;
    ctx.rerender();
  });

  const renameSeg = async (oldName) => {
    const newName = prompt('Rename Presentation:', oldName)?.trim();
    if (!newName || newName === oldName) return;
    const key = ctx.modKey || sessionStorage.getItem('vsk-pulse-mod-key') || 'vsk2026';
    try {
      const res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/segments/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
        body: JSON.stringify({ oldName, newName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rename failed.');
      if (ctx.local.activeSegment === oldName) ctx.local.activeSegment = newName;
      if (data.snapshot && ctx.snap) Object.assign(ctx.snap, data.snapshot);
      toast(`Renamed to "${newName}"`);
      ctx.rerender();
    } catch (err) {
      toast(err.message);
    }
  };
  root.querySelector('#seg-rename-btn')?.addEventListener('click', () => renameSeg(ctx.local.activeSegment));
  root.querySelectorAll('[data-seg-rename]').forEach((b) => b.addEventListener('click', () => renameSeg(b.dataset.segRename)));

  const deleteSeg = async (name) => {
    if (!confirm(`Delete "${name}" and all its slides?`)) return;
    const key = ctx.modKey || sessionStorage.getItem('vsk-pulse-mod-key') || 'vsk2026';
    try {
      const res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/segments/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');
      if (ctx.local.activeSegment === name) ctx.local.activeSegment = 'ALL';
      if (data.snapshot && ctx.snap) Object.assign(ctx.snap, data.snapshot);
      toast(`Deleted "${name}"`);
      ctx.rerender();
    } catch (err) {
      toast(err.message);
    }
  };
  root.querySelector('#seg-del-btn')?.addEventListener('click', () => deleteSeg(ctx.local.activeSegment));
  root.querySelectorAll('[data-seg-del]').forEach((b) => b.addEventListener('click', () => deleteSeg(b.dataset.segDel)));

  root.querySelectorAll('[data-seg-move]').forEach((b) => {
    b.addEventListener('click', async () => {
      const [idxStr, dirStr] = b.dataset.segMove.split(':');
      const idx = Number(idxStr);
      const dir = Number(dirStr);
      const segs = Array.from(new Set((ctx.snap?.questions || []).map((q) => q.config?.segment).filter(Boolean)));
      const swapIdx = idx + dir;
      if (swapIdx < 0 || swapIdx >= segs.length) return;
      [segs[idx], segs[swapIdx]] = [segs[swapIdx], segs[idx]];
      const key = ctx.modKey || sessionStorage.getItem('vsk-pulse-mod-key') || 'vsk2026';
      const res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/segments/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
        body: JSON.stringify({ order: segs }),
      });
      const data = await res.json();
      if (res.ok && data.snapshot && ctx.snap) {
        Object.assign(ctx.snap, data.snapshot);
        ctx.rerender();
      }
    });
  });

  root.querySelector('#pulse-save-consent')?.addEventListener('click', async () => {
    const txt = root.querySelector('#pulse-consent-text')?.value?.trim() || '';
    const key = ctx.modKey || sessionStorage.getItem('vsk-pulse-mod-key') || 'vsk2026';
    const res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
      body: JSON.stringify({ act: 'set_consent_text', consentText: txt }),
    });
    if (res.ok) {
      toast('DPDP Consent text saved!');
      await ctx.refresh?.();
    }
  });

  root.querySelector('#imp-open-btn')?.addEventListener('click', () => {
    ctx.local.showImport = true;
    ctx.rerender();
  });
  if (ctx.local.showImport) {
    const closeImp = () => { ctx.local.showImport = false; ctx.rerender(); };
    root.querySelector('#imp-close')?.addEventListener('click', closeImp);
    root.querySelector('#imp-cancel')?.addEventListener('click', closeImp);
    root.querySelector('#imp-backdrop')?.addEventListener('click', (ev) => { if (ev.target.id === 'imp-backdrop') closeImp(); });
    root.querySelector('#imp-dl-sample')?.addEventListener('click', () => {
      const sample = {
        presentations: [
          {
            name: 'Presentation 1: Attendance',
            questions: [
              { qType: 'single_choice', prompt: 'Which attendance insight is most urgent in your State?', options: ['Early Dropout Alert', 'Teacher Attendance Sync', 'Block-level Dashboard'], timerSec: 60 },
              { qType: 'yes_no', prompt: 'Are all blocks reporting daily attendance via VSK?', timerSec: 45 },
            ],
          },
          {
            name: 'Presentation 2: Assessment',
            questions: [
              { qType: 'rating', prompt: 'Rate your State assessment data readiness (1-5)', timerSec: 45 },
              { qType: 'word_cloud', prompt: 'One word for improving learning assessments', timerSec: 60 },
            ],
          },
        ],
      };
      const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'vsk_pulse_presentations_template.json';
      a.click();
    });
    root.querySelector('#imp-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fileEl = root.querySelector('#imp-file');
      const rawTxt = root.querySelector('#imp-raw')?.value.trim() || '';
      const replaceExisting = Boolean(root.querySelector('#imp-replace')?.checked);
      const key = ctx.modKey || sessionStorage.getItem('vsk-pulse-mod-key') || 'vsk2026';
      try {
        let res;
        if (fileEl?.files?.length) {
          const f = fileEl.files[0];
          const buf = await f.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const fileBase64 = btoa(bin);
          res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
            body: JSON.stringify({ fileBase64, filename: f.name, replaceExisting }),
          });
        } else if (rawTxt) {
          const bodyObj = rawTxt.startsWith('{') ? { ...JSON.parse(rawTxt), replaceExisting } : { rawText: rawTxt, replaceExisting };
          res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
            body: JSON.stringify(bodyObj),
          });
        } else {
          toast('Please select a file or paste quiz content.');
          return;
        }
        const rawResp = await res.text();
        let data = {};
        try { data = JSON.parse(rawResp); } catch { throw new Error(rawResp || `HTTP ${res.status}`); }
        if (!res.ok) throw new Error(data.error || 'Import failed.');
        ctx.local.showImport = false;
        if (data.snapshot && ctx.snap) Object.assign(ctx.snap, data.snapshot);
        toast(`Imported ${data.imported} presentation slides!`);
        ctx.rerender();
      } catch (err) {
        toast(err.message || 'Import failed.');
      }
    });
  }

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
        segment: (root.querySelector('#qe-segment')?.value || '').trim() || 'Presentation 1',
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

  root.querySelector('#pulse-rename-btn')?.addEventListener('click', async () => {
    const nextTitle = prompt('Rename Pulse Session:', ctx.snap?.title || '')?.trim();
    if (!nextTitle) return;
    try {
      const key = ctx.modKey || sessionStorage.getItem('vsk-pulse-mod-key') || 'vsk2026';
      const res = await fetch(`/api/pulse/sessions/${encodeURIComponent(ctx.snap.code)}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': key },
        body: JSON.stringify({ title: nextTitle }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rename failed.');
      toast('Session renamed');
      await ctx.refreshState();
    } catch (err) {
      toast(err.message);
    }
  });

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
