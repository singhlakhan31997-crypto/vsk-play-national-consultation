/** VSK Roundtable Simplified Mobile Participant & Dual-Role Lead Team Workspace */
import { escapeHtml } from './api.js';
import { renderRoundtableRing, shortEntity } from './rt_visuals.js';

export function renderRtParticipant({ code, snap, entities, connected, timeLeft, local }) {
  // 1. No session code -> clean PIN entry
  if (!code) {
    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>National Consultation 2026</span></div></a>
        <a class="btn btn-ghost btn-sm" href="/">← Home</a>
      </header>
      <main class="container" style="max-width:460px;padding-top:44px">
        <div class="card">
          <h2 style="margin:0 0 6px">Join VSK Roundtable</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px;font-size:14px">Enter the 6-character code from the auditorium screen.</p>
          <form id="rt-code-form" style="display:grid;gap:12px">
            <input class="input" id="rt-code-input" placeholder="E.G. A4F91C" maxlength="8" style="text-transform:uppercase;font-weight:800;letter-spacing:0.12em;text-align:center" required>
            <button class="btn btn-sun btn-lg" type="submit">Join Session →</button>
          </form>
        </div>
      </main>
    `;
  }

  if (!snap) {
    return `<div style="min-height:100vh;display:grid;place-items:center"><h3>Connecting to Roundtable ${escapeHtml(code)}…</h3></div>`;
  }

  const me = snap.me;
  const grp = snap.myGroup;
  const stateCounts = snap.stats?.stateCounts || {};

  // 2. Simplified Joining Experience + Visual Roundtable Seat Preview
  if (!me || !grp) {
    const ents = entities || [];
    const selEnt = local.selectedEntity || '';
    const previewMatch = ents.find((e) => (e.rawName || e.name) === selEnt);
    const previewGrp = previewMatch ? (snap.groups || []).find((g) => g.groupNumber === previewMatch.groupNumber) : null;

    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>PIN ${escapeHtml(code)}</span></div></a>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Live' : 'Connecting'}</span>
      </header>
      <main class="container" style="max-width:520px;padding-top:20px">
        <div class="card" style="display:grid;gap:14px">
          <div>
            <span class="badge badge-cobalt" style="margin-bottom:6px">National Consultation 2026</span>
            <h2 style="margin:0 0 4px">${escapeHtml(snap.title)}</h2>
            <p style="color:var(--ink-soft);margin:0;font-size:14px">Select your State/UT or Autonomous Body to take your seat at your working group table.</p>
          </div>

          <form id="rt-join-form" style="display:grid;gap:12px">
            ${snap.config?.requireName !== false ? `
              <div>
                <label style="font-size:13px;font-weight:800;display:block;margin-bottom:4px">Your Name / Designation</label>
                <input class="input" id="rt-j-name" placeholder="e.g. Dr. Ananya (SCERT)" value="${escapeHtml(local.joinName || '')}" required>
              </div>
            ` : ''}

            <div>
              <label style="font-size:13px;font-weight:800;display:block;margin-bottom:4px">State / UT / Autonomous Body</label>
              <select class="select" id="rt-j-entity" required>
                <option value="">-- Choose State/UT or Institution --</option>
                ${ents.map((e) => {
                  const val = e.rawName || e.name;
                  return `<option value="${escapeHtml(val)}" ${selEnt === val ? 'selected' : ''}>${escapeHtml(e.name)}</option>`;
                }).join('')}
              </select>
            </div>

            ${previewGrp ? `
              <div>
                <div style="font-size:12px;font-weight:800;color:var(--indigo);margin-bottom:6px">YOUR ASSIGNED ROUNDTABLE SEAT</div>
                ${renderRoundtableRing(previewGrp, { stateCounts, size: 'sm', highlightEntity: selEnt })}
              </div>
            ` : ''}

            <details style="font-size:13px;color:var(--ink-soft)">
              <summary style="cursor:pointer;font-weight:700">Lead State / Coordinator? (Enter Access Code)</summary>
              <input class="input" id="rt-j-leadcode" placeholder="Lead Access Code (e.g. G1-XXXX)" style="margin-top:8px;text-transform:uppercase">
            </details>

            <button class="btn btn-sun btn-lg" type="submit">Take My Seat & Join →</button>
          </form>
        </div>
      </main>
    `;
  }

  // 3. Active Session: Participant Discussion & Dual-Role Lead Workspace
  const activeQ = grp.activeQuestion;
  const myContribs = (snap.myContributions || []).filter((c) => !activeQ || c.questionId === activeQ.id);
  const myAllContribs = snap.myContributions || [];
  const pendingQueue = local.pendingQueue || [];
  const isLead = Boolean(me.leadAuthorized);
  const activePulse = snap.state?.activePulseCode;
  const ann = snap.state?.announcement;

  const seatedChips = [
    ...(grp.statesUts || []),
    ...(!grp.statesUts.includes(grp.autonomousBody) ? [grp.autonomousBody] : []),
  ].map((ent) => {
    const cnt = Number(stateCounts[ent] || 0);
    const isMe = ent.toLowerCase() === me.entityName.toLowerCase();
    return `<span class="badge ${isMe ? 'badge-amber' : cnt > 0 ? 'badge-live' : 'badge-muted'}" style="font-size:11px">${isMe ? 'You · ' : ''}${escapeHtml(shortEntity(ent))}${cnt > 0 ? ` (${cnt})` : ''}</span>`;
  }).join('');

  const sectionA = `
    <section class="card" style="display:grid;gap:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <div style="display:flex;gap:10px;align-items:center;min-width:0">
          <img src="/static/assets/mascots/${escapeHtml(grp.mascot)}_idle.webp" alt="" style="width:44px;height:44px;object-fit:contain;flex-shrink:0">
          <div style="min-width:0">
            <span class="badge badge-cobalt">Group ${String(grp.groupNumber).padStart(2, '0')} · ${escapeHtml(grp.name)}</span>
            <div style="font-size:12px;color:var(--ink-soft);font-weight:700;margin-top:2px">Seated as <b>${escapeHtml(me.entityName)}</b> · Lead: ${escapeHtml(grp.leadEntity)}</div>
          </div>
        </div>
        ${activeQ ? `
          <span class="badge ${activeQ.status === 'active' ? 'badge-live' : 'badge-amber'} num" id="rt-p-timer" style="font-size:14px;padding:6px 12px">
            ${snap.state?.paused ? '⏸ Paused' : activeQ.status === 'active' ? `⏱ ${Math.ceil(Math.max(0, timeLeft))}s` : activeQ.status.toUpperCase()}
          </span>
        ` : `<span class="badge badge-muted">Waiting</span>`}
      </div>

      ${ann ? `<div style="background:#FFF8E6;border:2px solid var(--marigold);border-radius:12px;padding:10px 12px;font-size:13px;font-weight:700">📢 ${escapeHtml(ann)}</div>` : ''}

      ${activePulse ? `
        <div style="background:#ECFDF5;border:2.5px solid var(--mint);border-radius:16px;padding:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <strong style="color:#0D946C">Larger-Group Live Poll Open!</strong>
            <div style="font-size:13px;color:var(--ink-soft)">No extra QR needed — tap below to vote in VSK Pulse.</div>
          </div>
          <a class="btn btn-emerald btn-sm" href="/pulse/join/${escapeHtml(activePulse)}">Vote in Pulse →</a>
        </div>
      ` : ''}

      ${!activeQ ? `
        <div style="padding:22px 16px;text-align:center;background:#F8FAFF;border-radius:16px;border:2px dashed #CBD5E1;display:grid;gap:10px">
          <strong style="font-family:var(--font-display);font-size:18px">
            ${grp.status === 'completed' || snap.stage === 'consolidation' ? 'Discussion Round Completed — Reviewing Summary' : 'Seated in Roundtable Lobby'}
          </strong>
          <p style="margin:0;color:var(--ink-soft);font-size:13px">${escapeHtml(grp.challengeStatement)}</p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center">${seatedChips}</div>
        </div>
      ` : `
        <div style="background:#F8FAFF;border:2px solid #DFE6F8;border-radius:16px;padding:14px 16px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span style="font-size:11px;font-weight:800;color:var(--indigo);letter-spacing:0.04em">QUESTION ${activeQ.orderIndex + 1} OF ${grp.totalEnabledQuestions}</span>
            <span style="font-size:11px;font-weight:800;color:var(--ink-mut)" class="num">${grp.contributionCount} table ideas</span>
          </div>
          <h3 style="margin:0;font-size:19px;line-height:1.3;color:var(--navy)">${escapeHtml(activeQ.prompt)}</h3>
          ${(activeQ.subquestions || []).length ? `
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;color:var(--ink-soft);display:grid;gap:3px">
              ${activeQ.subquestions.map((sq) => `<li>${escapeHtml(sq)}</li>`).join('')}
            </ul>
          ` : ''}
        </div>

        <form id="rt-contrib-form" style="display:grid;gap:10px">
          <textarea class="textarea" id="rt-c-input" rows="3" maxlength="600" placeholder="Share one clear suggestion or field insight (you can add multiple pointers)…" ${activeQ.status !== 'active' ? 'disabled' : ''}>${escapeHtml(local.draftText || '')}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div style="display:flex;gap:6px;align-items:center">
              <button type="button" class="btn btn-sm ${local.recording ? 'btn-crimson' : 'btn-ghost'}" id="rt-voice-btn" ${activeQ.status !== 'active' ? 'disabled' : ''}>
                ${local.recording ? '⏹ Stop Voice' : '🎙 Voice'}
              </button>
              <select class="select" id="rt-voice-lang" style="width:auto;padding:5px 10px;font-size:12px">
                <option value="en-IN" ${local.voiceLang === 'en-IN' ? 'selected' : ''}>English</option>
                <option value="hi-IN" ${local.voiceLang === 'hi-IN' ? 'selected' : ''}>हिन्दी</option>
              </select>
            </div>
            <button type="submit" class="btn btn-sun" id="rt-submit-btn" ${activeQ.status !== 'active' ? 'disabled' : ''}>Submit Pointer →</button>
          </div>
          <div style="font-size:11px;color:var(--ink-mut)">Privacy note: Do not submit Aadhaar, APAAR IDs, or identifiable student records.</div>
        </form>
      `}

      ${pendingQueue.length ? `<div class="badge badge-amber">⏳ ${pendingQueue.length} pointer(s) queued offline — auto-syncing…</div>` : ''}

      <div>
        <div style="font-size:12px;font-weight:800;color:var(--ink-soft);text-transform:uppercase;margin-bottom:6px">
          My Submitted Pointers (${myContribs.length})
        </div>
        ${myContribs.length === 0 ? `<p style="margin:0;font-size:13px;color:var(--ink-mut)">No pointers submitted for this question yet.</p>` : `
          <div style="display:grid;gap:8px">
            ${myContribs.map((c, idx) => `
              <div style="background:#FFFFFF;border:1.5px solid #DFE6F8;border-radius:12px;padding:10px 12px;display:grid;gap:8px">
                ${local.editingContribId === c.id ? `
                  <input class="input" id="rt-edit-inline-inp" value="${escapeHtml(local.editingContribText ?? c.text)}">
                  <div style="display:flex;gap:6px;justify-content:flex-end">
                    <button type="button" class="btn btn-ghost btn-sm" id="rt-edit-cancel">Cancel</button>
                    <button type="button" class="btn btn-emerald btn-sm" data-rt-edit-save="${escapeHtml(c.id)}">Save</button>
                  </div>
                ` : `
                  <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                    <div style="font-size:13px;line-height:1.35"><b style="color:var(--indigo)">#${myContribs.length - idx}</b> ${escapeHtml(c.text)}</div>
                    ${snap.config?.allowEdit !== false ? `
                      <div style="display:flex;gap:4px;flex-shrink:0">
                        <button type="button" class="btn btn-ghost btn-sm" data-rt-edit="${escapeHtml(c.id)}" data-rt-text="${escapeHtml(c.text)}">Edit</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-rt-withdraw="${escapeHtml(c.id)}">Withdraw</button>
                      </div>
                    ` : ''}
                  </div>
                `}
              </div>
            `).join('')}
          </div>
        `}
      </div>

      ${activeQ ? `
        <div style="border-top:1.5px solid var(--line);padding-top:10px;display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          <span style="font-size:11px;font-weight:800;color:var(--ink-mut);margin-right:4px">AT TABLE:</span>
          ${seatedChips}
        </div>
      ` : ''}
    </section>
  `;

  if (!isLead) {
    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>${escapeHtml(me.entityName)} · G${String(grp.groupNumber).padStart(2, '0')}</span></div></a>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Synced' : 'Reconnecting…'}</span>
      </header>
      <main class="container" style="max-width:640px;padding-top:14px">
        ${sectionA}
      </main>
    `;
  }

  // Dual-role Lead Team Workspace
  const gContribs = snap.groupContributions || [];
  const fEntity = local.filterEntity || 'all';
  const fScope = local.filterScope || 'all';
  const filtered = gContribs.filter((c) => {
    if (fEntity !== 'all' && c.entityName !== fEntity) return false;
    if (fScope === 'mine' && c.participantId !== me.id) return false;
    if (fScope === 'pinned' && !c.isPinned) return false;
    return true;
  });
  const leadTab = local.leadTab || 'pointers';
  const groupSummary = (snap.summaries || []).find((s) => s.scope === 'group');
  const pres = (snap.presentations || {})[grp.groupNumber];
  const isPresenter = Number(snap.state?.presenterGroup || 0) === grp.groupNumber;
  const editIdx = local.editingSlideIdx;
  const editSl = (editIdx !== null && editIdx !== undefined && pres?.slides?.[editIdx]) ? pres.slides[editIdx] : null;

  let tabBody = '';
  if (leadTab === 'pointers') {
    tabBody = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <select class="select" id="rt-lead-filter-entity" style="width:auto;padding:6px 10px;font-size:12px">
            <option value="all">All States/UTs</option>
            ${grp.statesUts.map((s) => `<option value="${escapeHtml(s)}" ${fEntity === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
          </select>
          <select class="select" id="rt-lead-filter-scope" style="width:auto;padding:6px 10px;font-size:12px">
            <option value="all" ${fScope === 'all' ? 'selected' : ''}>All (${gContribs.length})</option>
            <option value="mine" ${fScope === 'mine' ? 'selected' : ''}>Mine (${myAllContribs.length})</option>
            <option value="pinned" ${fScope === 'pinned' ? 'selected' : ''}>Pinned</option>
          </select>
        </div>
        <span style="font-size:12px;font-weight:700;color:var(--ink-mut)">Pin key insights to highlight for AI synthesis</span>
      </div>
      <div style="max-height:340px;overflow-y:auto;display:grid;gap:8px">
        ${filtered.length === 0 ? `<p style="color:var(--ink-mut);font-size:13px">Waiting for group contributions…</p>` : filtered.map((c) => `
          <div style="background:${c.isPinned ? '#FFFBEB' : '#F8FAFF'};border:1.5px solid ${c.isPinned ? '#F59E0B' : '#DFE6F8'};border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
            <div>
              <div style="font-size:12px;font-weight:800;color:var(--indigo)">${escapeHtml(c.entityName)} ${c.isPinned ? '· 📌 Pinned' : ''}</div>
              <div style="font-size:13px;line-height:1.35;margin-top:2px">${escapeHtml(c.text)}</div>
            </div>
            <button type="button" class="btn btn-sm ${c.isPinned ? 'btn-sun' : 'btn-ghost'}" data-rt-pin="${escapeHtml(c.id)}">${c.isPinned ? 'Pinned' : 'Pin'}</button>
          </div>
        `).join('')}
      </div>
    `;
  } else if (leadTab === 'summary') {
    const rep = groupSummary?.report;
    tabBody = !rep ? `
      <div style="padding:26px;text-align:center;color:var(--ink-mut);font-size:14px">
        AI Consolidation has not been triggered yet. Ask the Moderator Desk to run Consolidation once discussions finish.
      </div>
    ` : `
      <div style="display:grid;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span class="badge ${groupSummary.status === 'approved' ? 'badge-live' : 'badge-amber'}">Summary Status: ${escapeHtml(groupSummary.status)}</span>
          <button type="button" class="btn btn-emerald btn-sm" id="rt-approve-summary-btn" ${groupSummary.status === 'approved' ? 'disabled' : ''}>
            ${groupSummary.status === 'approved' ? '✓ Summary Approved' : 'Approve Group Summary'}
          </button>
        </div>
        <div style="background:#EEF2FF;border-radius:12px;padding:12px;font-size:13px;font-weight:600;line-height:1.4">
          ${escapeHtml(rep.executiveSummary || '')}
        </div>
        <div>
          <strong style="font-size:12px;color:var(--navy)">Expected Output Coverage</strong>
          <div style="display:grid;gap:6px;margin-top:6px">
            ${(rep.expectedOutputCoverage || []).map((eo) => `
              <div style="background:#F8FAFF;border:1.5px solid #DFE6F8;border-radius:10px;padding:8px 10px;font-size:12px">
                <div style="display:flex;justify-content:space-between;gap:6px;font-weight:800">
                  <span>${escapeHtml(eo.output)}</span>
                  <span class="badge ${eo.status === 'addressed' ? 'badge-live' : 'badge-amber'}" style="font-size:10px">${escapeHtml(eo.status)}</span>
                </div>
                <div style="color:var(--ink-soft);margin-top:2px">${escapeHtml(eo.summary || '')}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  } else {
    tabBody = !pres ? `
      <div style="padding:26px;text-align:center;color:var(--ink-mut);font-size:14px">
        Presentation slides will appear automatically after AI Consolidation completes.
      </div>
    ` : editSl ? `
      <form id="rt-slide-editor-form" style="display:grid;gap:10px;background:#F8FAFF;border:2px solid var(--indigo);border-radius:14px;padding:12px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>Editing Slide ${editIdx + 1} of ${pres.slides.length}</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="rt-slide-cancel">← Back to Slides</button>
        </div>
        <label style="font-size:12px;font-weight:800">Slide Title</label>
        <input class="input" id="rt-sl-title" value="${escapeHtml(editSl.title)}" required>
        <label style="font-size:12px;font-weight:800">Subtitle</label>
        <input class="input" id="rt-sl-sub" value="${escapeHtml(editSl.subtitle || '')}">
        <label style="font-size:12px;font-weight:800">Slide Bullets (one per line)</label>
        <textarea class="textarea" id="rt-sl-bullets" rows="5">${escapeHtml((editSl.bullets || []).join('\n'))}</textarea>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="submit" class="btn btn-sun btn-sm" id="rt-slide-save-btn">Save Slide Changes</button>
        </div>
      </form>
    ` : `
      <div style="display:grid;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <span class="badge ${pres.status === 'approved' ? 'badge-live' : 'badge-amber'}">Deck v${pres.version} · ${escapeHtml(pres.status)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <a class="btn btn-ghost btn-sm" href="/api/rt/sessions/${escapeHtml(code)}/groups/${grp.groupNumber}/export/pptx">Download PPTX</a>
            <a class="btn btn-ghost btn-sm" href="/api/rt/sessions/${escapeHtml(code)}/groups/${grp.groupNumber}/export/pdf">PDF</a>
            <button type="button" class="btn btn-emerald btn-sm" id="rt-approve-pres-btn" ${pres.status === 'approved' ? 'disabled' : ''}>
              ${pres.status === 'approved' ? '✓ Deck Approved' : 'Approve Final Deck'}
            </button>
          </div>
        </div>
        <div style="display:grid;gap:6px;max-height:300px;overflow-y:auto">
          ${pres.slides.map((sl, si) => `
            <div style="background:#FFFFFF;border:1.5px solid #DFE6F8;border-radius:12px;padding:9px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px">
              <div style="min-width:0">
                <div style="font-size:13px;font-weight:800"><span class="num" style="color:var(--indigo)">#${si + 1}</span> ${escapeHtml(sl.title)}</div>
                <div style="font-size:11px;color:var(--ink-mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml((sl.bullets || [])[0] || sl.subtitle || '')}</div>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" data-rt-edit-slide="${si}">Edit Slide</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  return `
    <header class="topbar">
      <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>Lead Team Workspace · G${String(grp.groupNumber).padStart(2, '0')}</strong><span>${escapeHtml(grp.leadEntity)} · ${escapeHtml(grp.name)}</span></div></a>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="badge badge-amber">★ Authorised Lead</span>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Live Sync' : 'Reconnecting'}</span>
      </div>
    </header>
    <main class="container" style="display:grid;gap:14px;padding-top:14px">
      ${isPresenter ? `
        <div class="card" style="background:#131B33;color:#fff;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <span class="badge badge-amber">LIVE PRESENTER REMOTE ACTIVE</span>
            <strong style="display:block;margin-top:4px">Slide ${(snap.state?.slideIdx || 0) + 1} on Auditorium Screen</strong>
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-ghost btn-sm" id="rt-remote-prev">← Prev Slide</button>
            <button type="button" class="btn btn-sun btn-sm" id="rt-remote-next">Next Slide →</button>
          </div>
        </div>
      ` : ''}

      <div class="rt-lead-grid">
        <div>
          <div style="font-size:11px;font-weight:800;color:var(--indigo);margin-bottom:6px;letter-spacing:0.05em">SECTION A · MY CONTRIBUTION (${escapeHtml(me.entityName)})</div>
          ${sectionA}
        </div>

        <section class="card" style="display:grid;gap:12px">
          ${renderRoundtableRing(grp, { stateCounts, size: 'sm', highlightEntity: me.entityName })}

          <div class="rt-tabs">
            <button type="button" class="rt-tab-btn ${leadTab === 'pointers' ? 'active' : ''}" data-rt-lead-tab="pointers">💬 Group Inputs (${gContribs.length})</button>
            <button type="button" class="rt-tab-btn ${leadTab === 'summary' ? 'active' : ''}" data-rt-lead-tab="summary">✦ AI Summary</button>
            <button type="button" class="rt-tab-btn ${leadTab === 'deck' ? 'active' : ''}" data-rt-lead-tab="deck">📊 Presentation Deck</button>
          </div>

          ${tabBody}
        </section>
      </div>
    </main>
  `;
}
