/** VSK Roundtable Participant + Dual-Role Lead Team Workspace */
import { escapeHtml } from './api.js';

export function renderRtParticipant({ code, snap, seed, entities, connected, timeLeft, local }) {
  // 1. No session code entered yet -> Join by PIN
  if (!code) {
    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>National Consultation 2026</span></div></a>
        <a class="btn btn-ghost btn-sm" href="/">← Home</a>
      </header>
      <main class="container" style="max-width:480px;padding-top:44px">
        <div class="card">
          <h2 style="margin:0 0 8px">Join VSK Roundtable</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px">Enter the 6-character Roundtable code from the auditorium screen.</p>
          <form id="rt-code-form" style="display:grid;gap:12px">
            <input class="input" id="rt-code-input" placeholder="E.G. A4F91C" maxlength="8" style="text-transform:uppercase;font-weight:800;letter-spacing:0.12em;text-align:center" required>
            <button class="btn btn-sun btn-lg" type="submit">Continue →</button>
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

  // 2. Joining flow (Select State/UT or Autonomous Body -> auto-map group)
  if (!me || !grp) {
    const ents = entities || [];
    const selEnt = local.selectedEntity || '';
    const previewMatch = ents.find((e) => (e.rawName || e.name) === selEnt);
    const previewGrp = previewMatch ? (snap.groups || []).find((g) => g.groupNumber === previewMatch.groupNumber) : null;

    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>Session ${escapeHtml(code)}</span></div></a>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Live' : 'Connecting'}</span>
      </header>
      <main class="container" style="max-width:520px;padding-top:24px">
        <div class="card">
          <span class="badge badge-cobalt" style="margin-bottom:8px">${escapeHtml(snap.eventName)}</span>
          <h2 style="margin:0 0 6px">${escapeHtml(snap.title)}</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px;font-size:14px">Select your State/UT or Autonomous Body to join your assigned working group automatically.</p>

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
                <option value="">-- Select State/UT or Institution --</option>
                ${ents.map((e) => {
                  const val = e.rawName || e.name;
                  return `<option value="${escapeHtml(val)}" ${selEnt === val ? 'selected' : ''}>${escapeHtml(e.name)}</option>`;
                }).join('')}
              </select>
            </div>

            ${previewGrp ? `
              <div style="background:#EEF2FF;border:2px solid var(--indigo);border-radius:14px;padding:12px;display:flex;gap:12px;align-items:center">
                <img src="/static/assets/mascots/${escapeHtml(previewGrp.mascot)}_idle.webp" alt="" style="width:52px;height:52px;object-fit:contain">
                <div>
                  <div class="badge badge-cobalt" style="margin-bottom:4px">Group ${String(previewGrp.groupNumber).padStart(2, '0')} · ${escapeHtml(previewGrp.name)}</div>
                  <div style="font-size:13px;font-weight:700">${escapeHtml(previewGrp.theme)}</div>
                  <div style="font-size:12px;color:var(--ink-soft)">Lead: <b>${escapeHtml(previewGrp.leadEntity)}</b> · AB: <b>${escapeHtml(previewGrp.autonomousBody)}</b></div>
                </div>
              </div>
            ` : ''}

            <details style="font-size:13px;color:var(--ink-soft)">
              <summary style="cursor:pointer;font-weight:700">Authorised Lead Team Member? (Optional Access Code)</summary>
              <input class="input" id="rt-j-leadcode" placeholder="Enter Lead Access Code (e.g. G1-XXXX)" style="margin-top:8px;text-transform:uppercase">
            </details>

            <button class="btn btn-sun btn-lg" type="submit">Confirm & Join Working Group →</button>
          </form>
        </div>
      </main>
    `;
  }

  // 3. Active Participant / Lead Team Workspace
  const activeQ = grp.activeQuestion;
  const myContribs = (snap.myContributions || []).filter((c) => !activeQ || c.questionId === activeQ.id);
  const myAllContribs = snap.myContributions || [];
  const pendingQueue = local.pendingQueue || [];
  const isLead = Boolean(me.leadAuthorized);
  const activePulse = snap.state?.activePulseCode;
  const ann = snap.state?.announcement;

  const sectionA = `
    <section class="card" style="display:grid;gap:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div style="display:flex;gap:8px;align-items:center">
          <img src="/static/assets/mascots/${escapeHtml(grp.mascot)}_idle.webp" alt="" style="width:40px;height:40px;object-fit:contain">
          <div>
            <span class="badge badge-cobalt">Group ${String(grp.groupNumber).padStart(2, '0')} · ${escapeHtml(grp.name)}</span>
            <div style="font-size:12px;color:var(--ink-soft);font-weight:700">${escapeHtml(me.entityName)} · Lead: ${escapeHtml(grp.leadEntity)}</div>
          </div>
        </div>
        ${activeQ ? `
          <span class="badge ${activeQ.status === 'active' ? 'badge-live' : 'badge-amber'} num" id="rt-p-timer">
            ${snap.state?.paused ? '⏸ Paused' : activeQ.status === 'active' ? `⏱ ${Math.ceil(Math.max(0, timeLeft))}s` : activeQ.status.toUpperCase()}
          </span>
        ` : `<span class="badge badge-muted">Waiting for Moderator</span>`}
      </div>

      ${ann ? `<div style="background:#FFF8E6;border:2px solid var(--marigold);border-radius:12px;padding:10px 12px;font-size:13px;font-weight:700">📢 ${escapeHtml(ann)}</div>` : ''}

      ${activePulse ? `
        <div style="background:#ECFDF5;border:2.5px solid var(--mint);border-radius:16px;padding:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <strong style="color:#0D946C">Larger-Group Live Poll Open!</strong>
            <div style="font-size:13px;color:var(--ink-soft)">Tap to vote in VSK Pulse without scanning a new QR code.</div>
          </div>
          <a class="btn btn-emerald btn-sm" href="/pulse/join/${escapeHtml(activePulse)}">Vote Now →</a>
        </div>
      ` : ''}

      ${!activeQ ? `
        <div style="padding:28px 16px;text-align:center;background:#F8FAFF;border-radius:16px;border:2px dashed #CBD5E1">
          <strong style="font-family:var(--font-display);font-size:18px;display:block;margin-bottom:6px">
            ${grp.status === 'completed' || snap.stage === 'consolidation' ? 'Discussion Round Completed' : 'Ready in Working Group Lobby'}
          </strong>
          <p style="margin:0;color:var(--ink-soft);font-size:14px">${escapeHtml(grp.challengeStatement)}</p>
        </div>
      ` : `
        <div style="background:#F8FAFF;border:2px solid #DFE6F8;border-radius:16px;padding:14px">
          <div style="font-size:12px;font-weight:800;color:var(--indigo);margin-bottom:4px">QUESTION ${activeQ.orderIndex + 1} OF ${grp.totalEnabledQuestions}</div>
          <h3 style="margin:0;font-size:18px;line-height:1.3">${escapeHtml(activeQ.prompt)}</h3>
          ${(activeQ.subquestions || []).length ? `
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;color:var(--ink-soft);display:grid;gap:3px">
              ${activeQ.subquestions.map((sq) => `<li>${escapeHtml(sq)}</li>`).join('')}
            </ul>
          ` : ''}
        </div>

        <form id="rt-contrib-form" style="display:grid;gap:10px">
          <textarea class="textarea" id="rt-c-input" rows="3" maxlength="600" placeholder="Type one clear pointer or suggestion (you can submit multiple pointers for this question)…" ${activeQ.status !== 'active' ? 'disabled' : ''}>${escapeHtml(local.draftText || '')}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <button type="button" class="btn btn-sm ${local.recording ? 'btn-crimson' : 'btn-ghost'}" id="rt-voice-btn" ${activeQ.status !== 'active' ? 'disabled' : ''}>
                ${local.recording ? '⏹ Stop Voice' : '🎙 Voice Input'}
              </button>
              <select class="select" id="rt-voice-lang" style="width:auto;padding:5px 10px;font-size:12px">
                <option value="en-IN" ${local.voiceLang === 'en-IN' ? 'selected' : ''}>English (IN)</option>
                <option value="hi-IN" ${local.voiceLang === 'hi-IN' ? 'selected' : ''}>हिन्दी (Hindi)</option>
              </select>
            </div>
            <button type="submit" class="btn btn-sun" id="rt-submit-btn" ${activeQ.status !== 'active' ? 'disabled' : ''}>Submit Pointer →</button>
          </div>
          <div style="font-size:11px;color:var(--ink-mut)">Privacy notice: Do not enter Aadhaar, APAAR IDs, or identifiable student records.</div>
        </form>
      `}

      ${pendingQueue.length ? `
        <div class="badge badge-amber">⏳ ${pendingQueue.length} pointer(s) pending network sync…</div>
      ` : ''}

      <div>
        <div style="font-size:12px;font-weight:800;color:var(--ink-soft);text-transform:uppercase;margin-bottom:6px">
          My Submitted Pointers (${myContribs.length})
        </div>
        ${myContribs.length === 0 ? `<p style="margin:0;font-size:13px;color:var(--ink-mut)">No pointers submitted for this question yet.</p>` : `
          <div style="display:grid;gap:8px">
            ${myContribs.map((c, idx) => `
              <div style="background:#FFFFFF;border:1.5px solid #DFE6F8;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                <div style="font-size:13px;line-height:1.35"><b style="color:var(--indigo)">#${myContribs.length - idx}</b> ${escapeHtml(c.text)}</div>
                ${snap.config?.allowEdit !== false ? `
                  <div style="display:flex;gap:4px;flex-shrink:0">
                    <button type="button" class="btn btn-ghost btn-sm" data-rt-edit="${escapeHtml(c.id)}" data-rt-text="${escapeHtml(c.text)}">Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-rt-withdraw="${escapeHtml(c.id)}">Withdraw</button>
                  </div>
                ` : ''}
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </section>
  `;

  if (!isLead) {
    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>${escapeHtml(me.entityName)} · Group ${String(grp.groupNumber).padStart(2, '0')}</span></div></a>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Synced' : 'Reconnecting…'}</span>
      </header>
      <main class="container" style="max-width:660px;padding-top:16px">
        ${sectionA}
      </main>
    `;
  }

  // Dual-role Lead Team Workspace (Section A + Section B)
  const gContribs = snap.groupContributions || [];
  const fEntity = local.filterEntity || 'all';
  const fScope = local.filterScope || 'all';
  const filtered = gContribs.filter((c) => {
    if (fEntity !== 'all' && c.entityName !== fEntity) return false;
    if (fScope === 'mine' && c.participantId !== me.id) return false;
    if (fScope === 'pinned' && !c.isPinned) return false;
    return true;
  });
  const groupSummary = (snap.summaries || []).find((s) => s.scope === 'group');
  const pres = (snap.presentations || {})[grp.groupNumber];
  const isPresenter = Number(snap.state?.presenterGroup || 0) === grp.groupNumber;

  return `
    <header class="topbar">
      <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>Lead Team Workspace · G${String(grp.groupNumber).padStart(2, '0')}</strong><span>${escapeHtml(grp.leadEntity)} · ${escapeHtml(grp.name)}</span></div></a>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="badge badge-amber">★ Authorised Lead</span>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Live Sync' : 'Reconnecting'}</span>
      </div>
    </header>
    <main class="container" style="display:grid;gap:16px;padding-top:16px">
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

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start">
        <div>
          <div style="font-size:12px;font-weight:800;color:var(--indigo);margin-bottom:6px">SECTION A · MY CONTRIBUTION</div>
          ${sectionA}
        </div>

        <section class="card" style="display:grid;gap:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div>
              <div style="font-size:12px;font-weight:800;color:var(--indigo)">SECTION B · GROUP CONTRIBUTIONS</div>
              <h3 style="margin:0">Live Inputs (${gContribs.length})</h3>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <select class="select" id="rt-lead-filter-entity" style="width:auto;padding:6px 10px;font-size:12px">
                <option value="all">All States/UTs</option>
                ${grp.statesUts.map((s) => `<option value="${escapeHtml(s)}" ${fEntity === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
              </select>
              <select class="select" id="rt-lead-filter-scope" style="width:auto;padding:6px 10px;font-size:12px">
                <option value="all" ${fScope === 'all' ? 'selected' : ''}>All Pointers</option>
                <option value="mine" ${fScope === 'mine' ? 'selected' : ''}>My Pointers (${myAllContribs.length})</option>
                <option value="pinned" ${fScope === 'pinned' ? 'selected' : ''}>Pinned Only</option>
              </select>
            </div>
          </div>

          <div style="max-height:360px;overflow-y:auto;display:grid;gap:8px">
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

          ${groupSummary ? `
            <div style="background:#EEF2FF;border:2px solid var(--indigo);border-radius:14px;padding:12px;display:grid;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong>AI Group Summary (${escapeHtml(groupSummary.status)})</strong>
                <button type="button" class="btn btn-emerald btn-sm" id="rt-approve-summary-btn" ${groupSummary.status === 'approved' ? 'disabled' : ''}>
                  ${groupSummary.status === 'approved' ? '✓ Approved' : 'Approve Summary'}
                </button>
              </div>
              <p style="margin:0;font-size:13px">${escapeHtml(groupSummary.report?.executiveSummary || '')}</p>
            </div>
          ` : ''}

          ${pres ? `
            <div style="background:#F8FAFF;border:2px solid var(--ink);border-radius:14px;padding:12px;display:grid;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                <strong>Group Presentation Deck (${pres.slides.length} slides · v${pres.version})</strong>
                <div style="display:flex;gap:6px">
                  <a class="btn btn-ghost btn-sm" href="/api/rt/sessions/${escapeHtml(code)}/groups/${grp.groupNumber}/export/pptx">PPTX</a>
                  <button type="button" class="btn btn-emerald btn-sm" id="rt-approve-pres-btn" ${pres.status === 'approved' ? 'disabled' : ''}>
                    ${pres.status === 'approved' ? '✓ Approved' : 'Approve Deck'}
                  </button>
                </div>
              </div>
              <div style="display:grid;gap:6px;max-height:240px;overflow-y:auto">
                ${pres.slides.map((sl, si) => `
                  <div style="background:#fff;border:1.5px solid #DFE6F8;border-radius:10px;padding:8px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <div style="font-size:13px"><b>#${si + 1}</b> ${escapeHtml(sl.title)}</div>
                    <button type="button" class="btn btn-ghost btn-sm" data-rt-edit-slide="${si}">Edit Slide</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      </div>
    </main>
  `;
}
