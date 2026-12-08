/** VSK Roundtable Simplified Stage-Based Moderator Desk */
import { escapeHtml } from './api.js';
import { renderRoundtableRing, groupColors } from './rt_visuals.js';

const STAGES = [
  { id: 'setup', label: '1. Setup' },
  { id: 'joining', label: '2. Joining' },
  { id: 'discussion', label: '3. Discussion' },
  { id: 'consolidation', label: '4. Consolidation' },
  { id: 'presentation', label: '5. Presentation' },
  { id: 'reports', label: '6. Reports' },
];

export function renderRtDesk({ modKey, sessions, code, snap, connected, timeLeft, local }) {
  if (!modKey) {
    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable</strong><span>Moderator Desk</span></div></a>
        <a class="btn btn-ghost btn-sm" href="/">← Home</a>
      </header>
      <main class="container" style="max-width:440px;padding-top:44px">
        <div class="card">
          <h2 style="margin:0 0 8px">Moderator Desk Sign-In</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px;font-size:14px">Enter the unified VSK PLAY Moderator Key to run Roundtable sessions.</p>
          <form id="rt-mod-login" style="display:grid;gap:12px">
            <input class="input" id="rt-mod-key" type="password" placeholder="Moderator Key (vsk2026)" required>
            <button class="btn btn-sun btn-lg" type="submit">Unlock Desk →</button>
          </form>
        </div>
      </main>
    `;
  }

  if (!code || !snap) {
    return `
      <header class="topbar">
        <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>VSK Roundtable · Moderator Desk</strong><span>National Consultation 2026</span></div></a>
        <div style="display:flex;gap:8px">
          <a class="btn btn-ghost btn-sm" href="/">← VSK PLAY Home</a>
          <a class="btn btn-ghost btn-sm" href="/pulse/sim">Simulation Lab</a>
        </div>
      </header>
      <main class="container" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;padding-top:24px">
        <section class="card">
          <h3 style="margin:0 0 8px">Create Roundtable Session</h3>
          <p style="color:var(--ink-soft);font-size:14px;margin:0 0 14px">Pre-loads all 6 Working Groups, 36 States/UTs, 6 Autonomous Bodies, and official agenda questions.</p>
          <form id="rt-create-form" style="display:grid;gap:10px">
            <input class="input" id="rt-new-title" value="National Consultation 2026 — 6A Roundtable" required>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <div><label style="font-size:12px;font-weight:800">Round Duration (sec)</label><input class="input" id="rt-new-roundsec" type="number" value="300" min="60" max="1800"></div>
              <div><label style="font-size:12px;font-weight:800">Presentation Slot (sec)</label><input class="input" id="rt-new-pressec" type="number" value="600" min="120" max="1800"></div>
            </div>
            <button class="btn btn-sun btn-lg" type="submit">Create Roundtable Session →</button>
          </form>
        </section>

        <section class="card">
          <h3 style="margin:0 0 12px">Existing Sessions</h3>
          <div style="display:grid;gap:8px">
            ${(sessions || []).length === 0 ? `<p style="color:var(--ink-mut);font-size:14px">No sessions yet.</p>` : sessions.map((s) => `
              <a class="btn btn-ghost" style="justify-content:space-between" href="/rt/desk/${escapeHtml(s.code)}">
                <span><b>${escapeHtml(s.code)}</b> · ${escapeHtml(s.title)}</span>
                <span class="badge badge-cobalt">${escapeHtml(s.stage)}</span>
              </a>
            `).join('')}
          </div>
        </section>
      </main>
    `;
  }

  const stage = snap.stage || 'setup';
  const groups = snap.groups || [];
  const st = snap.state || {};
  const stateCounts = snap.stats?.stateCounts || {};
  const selGroup = Number(local.deskGroup || 1);
  const joinUrl = `${location.origin}/rt/join/${snap.code}`;
  let body = '';

  if (stage === 'setup') {
    const grpQs = (snap.questions || []).filter((q) => q.groupNumber === selGroup);
    body = `
      <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:16px;align-items:start">
        <section class="card" style="display:grid;gap:12px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3 style="margin:0">Session Setup & Groups</h3>
            <button type="button" class="btn btn-emerald btn-sm" data-rt-stage="joining">Open Joining Stage →</button>
          </div>
          <form id="rt-cfg-form" style="display:grid;gap:8px">
            <input class="input" id="rt-cfg-event" value="${escapeHtml(snap.eventName)}">
            <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end">
              <div><label style="font-size:11px;font-weight:800">Round (sec)</label><input class="input" id="rt-cfg-round" type="number" value="${snap.config?.roundSec || 300}"></div>
              <div><label style="font-size:11px;font-weight:800">Slide Slot (sec)</label><input class="input" id="rt-cfg-pres" type="number" value="${snap.config?.presentationSec || 600}"></div>
              <button class="btn btn-sun btn-sm" type="submit">Save</button>
            </div>
          </form>
          <div style="display:grid;gap:8px">
            ${groups.map((g) => `
              <div style="background:${g.groupNumber === selGroup ? '#EEF2FF' : '#F8FAFF'};border:2px solid ${g.groupNumber === selGroup ? 'var(--indigo)' : '#DFE6F8'};border-radius:12px;padding:10px;display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div>
                  <div style="font-weight:800;font-size:13px">G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)} (${escapeHtml(g.leadEntity)} / ${escapeHtml(g.autonomousBody)})</div>
                  <div style="font-size:11px;color:var(--ink-soft)">${escapeHtml(g.statesUts.join(', '))}</div>
                  ${(g.interventions || []).some((iv) => iv.incomplete) ? `<span class="badge badge-amber" style="margin-top:4px;font-size:10px">⚠ Source Intervention Incomplete (Karnataka*-)</span>` : ''}
                </div>
                <div style="text-align:right;flex-shrink:0">
                  <div class="badge badge-cobalt num" style="font-size:11px">Lead: ${escapeHtml(g.leadAccessCode || '')}</div>
                  <button type="button" class="btn btn-ghost btn-sm" style="margin-top:4px" data-rt-desk-grp="${g.groupNumber}">Questions</button>
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <section class="card" style="display:grid;gap:10px">
          <h3 style="margin:0">G${String(selGroup).padStart(2, '0')} Official Questions (${grpQs.length})</h3>
          <div style="display:grid;gap:8px;max-height:540px;overflow-y:auto">
            ${grpQs.map((q) => `
              <div style="background:#F8FAFF;border:1.5px solid #DFE6F8;border-radius:12px;padding:10px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
                  <span class="badge ${q.enabled ? 'badge-live' : 'badge-muted'}">Q${q.orderIndex + 1}</span>
                  <button type="button" class="btn btn-ghost btn-sm" data-rt-toggle-q="${escapeHtml(q.id)}" data-rt-enabled="${q.enabled ? '1' : '0'}">${q.enabled ? 'Disable' : 'Enable'}</button>
                </div>
                <div style="font-size:13px;font-weight:700">${escapeHtml(q.prompt)}</div>
              </div>
            `).join('')}
          </div>
        </section>
      </div>
    `;
  } else if (stage === 'joining') {
    body = `
      <div style="display:grid;grid-template-columns:300px 1fr;gap:16px;align-items:start">
        <section class="card" style="text-align:center;display:grid;gap:10px">
          <img src="/api/rt/sessions/${escapeHtml(snap.code)}/qr" alt="QR" style="width:180px;height:180px;margin:0 auto;border:2px solid var(--ink);border-radius:16px;padding:8px;background:#fff">
          <div class="num" style="font-family:var(--font-display);font-size:32px;font-weight:800;letter-spacing:0.12em">${escapeHtml(snap.code)}</div>
          <div style="font-size:11px;color:var(--ink-soft);word-break:break-all">${escapeHtml(joinUrl)}</div>
          <div class="kpi-box"><small>Total Officials Seated</small><strong class="num">${snap.stats?.totalParticipants || 0}</strong></div>
          <button type="button" class="btn btn-emerald btn-lg" data-rt-ctrl="start_discussion">▶ Start All 6 Roundtables →</button>
        </section>

        <section style="display:grid;gap:12px">
          <div class="rt-grid-6">
            ${groups.map((g) => renderRoundtableRing(g, { stateCounts, size: 'sm' })).join('')}
          </div>
          <div class="card" style="max-height:220px;overflow-y:auto;display:grid;gap:6px">
            <strong style="font-size:13px">Recent Joined Officials (${(snap.participants || []).length})</strong>
            ${(snap.participants || []).slice(0, 30).map((p) => `
              <div style="background:#F8FAFF;border:1px solid #DFE6F8;border-radius:10px;padding:6px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px">
                <span><b>${escapeHtml(p.name || 'Delegate')}</b> · ${escapeHtml(p.entityName)} · <span class="badge badge-cobalt">G${String(p.groupNumber).padStart(2, '0')}</span> ${p.leadAuthorized ? '<span class="badge badge-amber">Lead</span>' : ''}</span>
                <button type="button" class="btn btn-ghost btn-sm" data-rt-make-coord="${escapeHtml(p.id)}" data-rt-grp="${p.groupNumber}">Set Coordinator</button>
              </div>
            `).join('')}
          </div>
        </section>
      </div>
    `;
  } else if (stage === 'discussion') {
    body = `
      <div style="display:grid;gap:14px">
        <section class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-emerald btn-sm" data-rt-ctrl="next_round">⏭ Next Round (All 6)</button>
            <button type="button" class="btn btn-ghost btn-sm" data-rt-ctrl="${st.paused ? 'resume_all' : 'pause_all'}">${st.paused ? '▶ Resume All' : '⏸ Pause All'}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-rt-ctrl="extend_timer" data-rt-sec="60">+1 Min</button>
            <button type="button" class="btn btn-crimson btn-sm" data-rt-ctrl="end_round">⏹ Stop Round</button>
            <button type="button" class="btn btn-ghost btn-sm" data-rt-ctrl="screen_mode" data-rt-mode="discussion">Show 6-Table View</button>
            <button type="button" class="btn btn-sun btn-sm" data-rt-ai-run="all">✦ Run AI Consolidation →</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="badge badge-cobalt num">Round ${st.activeRound || 1}</span>
            <span class="badge badge-amber num" id="rt-desk-timer">${st.paused ? '⏸ Paused' : `${Math.ceil(Math.max(0, timeLeft))}s`}</span>
          </div>
        </section>

        <div class="rt-grid-6">
          ${groups.map((g) => `
            <div style="display:grid;gap:6px">
              ${renderRoundtableRing(g, { stateCounts, size: 'sm', showQuestion: true })}
              <div style="display:flex;gap:6px">
                <button type="button" class="btn btn-ghost btn-sm" style="flex:1" data-rt-skip="${g.groupNumber}">Skip Q</button>
                <button type="button" class="btn btn-ghost btn-sm" style="flex:1" data-rt-spotlight="${g.groupNumber}">Spotlight Screen</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (stage === 'consolidation') {
    body = `
      <div style="display:grid;gap:14px">
        <section class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <h3 style="margin:0">AI Consolidation & Editable Decks</h3>
            <p style="margin:2px 0 0;font-size:13px;color:var(--ink-soft)">Total ${snap.stats?.totalContributions || 0} contributions across ${snap.stats?.totalParticipants || 0} officials.</p>
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-sun" data-rt-ai-run="all">✦ Run AI for All 6 Groups</button>
            <button type="button" class="btn btn-emerald" data-rt-stage="presentation">Go to Presentations →</button>
          </div>
        </section>
        <div class="rt-grid-6">
          ${groups.map((g) => {
            const pal = groupColors(g.groupNumber);
            return `
            <article class="card" style="display:grid;gap:10px;padding:16px;background:linear-gradient(180deg,${pal.bg} 0%,#FFFFFF 38%)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div style="display:flex;align-items:center;gap:8px">
                  <img src="/static/assets/mascots/${escapeHtml(g.mascot)}_idle.webp" alt="" style="width:34px;height:34px;object-fit:contain">
                  <strong>G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)}</strong>
                </div>
                <span class="badge ${g.aiStatus === 'done' ? 'badge-live' : g.aiStatus === 'failed' ? 'badge-amber' : 'badge-cobalt'}">AI: ${escapeHtml(g.aiStatus)}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-soft)">Lead: <b>${escapeHtml(g.leadEntity)}</b> · <b class="num">${g.contributionCount}</b> pointers · Deck: <b>${escapeHtml(g.presStatus)}</b></div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn btn-ghost btn-sm" data-rt-ai-run="${g.groupNumber}">Run AI</button>
                <a class="btn btn-ghost btn-sm" href="/api/rt/sessions/${escapeHtml(snap.code)}/groups/${g.groupNumber}/export/pptx">PPTX</a>
                <button type="button" class="btn btn-emerald btn-sm" data-rt-mod-approve="${g.groupNumber}" ${g.presStatus === 'approved' ? 'disabled' : ''}>${g.presStatus === 'approved' ? '✓ Approved' : 'Approve Deck'}</button>
              </div>
            </article>
          `; }).join('')}
        </div>
      </div>
    `;
  } else if (stage === 'presentation') {
    const presGn = Number(st.presentingGroup || 0);
    body = `
      <div style="display:grid;gap:14px">
        ${presGn ? `
          <section class="card" style="background:#131B33;color:#fff;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
            <div>
              <span class="badge badge-amber">LIVE ON AUDITORIUM SCREEN</span>
              <h3 style="margin:4px 0 0;color:#fff">Group ${String(presGn).padStart(2, '0')} · Slide ${(st.slideIdx || 0) + 1}</h3>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-ghost btn-sm" data-rt-pres-nav="prev">← Prev Slide</button>
              <button type="button" class="btn btn-sun btn-sm" data-rt-pres-nav="next">Next Slide →</button>
              <button type="button" class="btn btn-emerald btn-sm" data-rt-transfer-remote="${presGn}">Give Remote to Lead</button>
              <button type="button" class="btn btn-crimson btn-sm" data-rt-ctrl="exit_presentation">Return to Queue</button>
            </div>
          </section>
        ` : `
          <div class="card" style="padding:12px 16px;background:#F8FAFF;font-size:13px;color:var(--ink-soft)">
            <b>Stage 5 Guide:</b> Click <b>▶ Present on Screen</b> to project a group's deck on the Auditorium Screen. After presenting, click <b>Whole-Hall Vote (Pulse)</b> to ask the entire auditorium that group's official "Question for Larger Groups" from the agenda.
          </div>
        `}
        <div class="rt-grid-6">
          ${groups.map((g) => {
            const pal = groupColors(g.groupNumber);
            const lqText = (g.largerGroupQuestions || [])[0] || '';
            return `
            <article class="card" style="display:grid;gap:10px;padding:16px;background:linear-gradient(180deg,${pal.bg} 0%,#FFFFFF 38%)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div style="display:flex;align-items:center;gap:8px">
                  <img src="/static/assets/mascots/${escapeHtml(g.mascot)}_celebrate.webp" alt="" style="width:34px;height:34px;object-fit:contain">
                  <strong>G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)}</strong>
                </div>
                <span class="badge ${g.presStatus === 'approved' ? 'badge-live' : 'badge-amber'}">${escapeHtml(g.presStatus)}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-soft)">Lead: <b>${escapeHtml(g.leadEntity)}</b> · <b class="num">${g.contributionCount}</b> ideas · ${(g.largerGroupQuestions || []).length} Auditorium Q(s)</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn btn-sun btn-sm" data-rt-launch-pres="${g.groupNumber}">▶ Present on Screen</button>
                <button type="button" class="btn btn-emerald btn-sm" data-rt-launch-pulse="${g.groupNumber}" title="Launch Whole-Hall VSK Pulse Poll: ${escapeHtml(lqText)}">✦ Whole-Hall Vote (Pulse)</button>
              </div>
            </article>
          `; }).join('')}
        </div>
      </div>
    `;
  } else {
    body = `
      <section class="card" style="display:grid;gap:14px">
        <h3 style="margin:0">Roundtable Consultation Exports</h3>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn btn-sun" href="/api/rt/sessions/${escapeHtml(snap.code)}/export/xlsx">Download Excel (.xlsx)</a>
          <a class="btn btn-ghost" href="/api/rt/sessions/${escapeHtml(snap.code)}/export/csv">Download CSV</a>
          <a class="btn btn-emerald" href="/api/rt/sessions/${escapeHtml(snap.code)}/export/consolidated_pdf">Consolidated Report (.pdf)</a>
          <a class="btn btn-ghost" href="/api/rt/sessions/${escapeHtml(snap.code)}/export/json">Raw JSON</a>
        </div>
        <div class="rt-grid-6">
          ${groups.map((g) => `
            <div style="background:#F8FAFF;border:1.5px solid #DFE6F8;border-radius:12px;padding:12px;display:grid;gap:8px">
              <strong>G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)}</strong>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <a class="btn btn-sun btn-sm" href="/api/rt/sessions/${escapeHtml(snap.code)}/groups/${g.groupNumber}/export/pptx">Editable PPTX</a>
                <a class="btn btn-ghost btn-sm" href="/api/rt/sessions/${escapeHtml(snap.code)}/groups/${g.groupNumber}/export/pdf">PDF</a>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    `;
  }

  return `
    <header class="topbar">
      <a class="brand" href="/"><img class="brand-logo" src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY"><div class="brand-text"><strong>Roundtable Desk · ${escapeHtml(snap.code)}</strong><span>${escapeHtml(snap.title)}</span></div></a>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <a class="btn btn-sun btn-sm" target="_blank" rel="noopener" href="/rt/screen/${escapeHtml(snap.code)}">Auditorium Screen ↗</a>
        <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="/rt/join/${escapeHtml(snap.code)}">Participant View ↗</a>
        <span class="badge ${connected ? 'badge-live' : 'badge-amber'}">${connected ? 'Live' : 'Syncing'}</span>
      </div>
    </header>
    <main class="container" style="display:grid;gap:14px;padding-top:16px">
      <nav style="display:flex;gap:6px;flex-wrap:wrap">
        ${STAGES.map((s) => `<button type="button" class="btn btn-sm ${stage === s.id ? 'btn-sun' : 'btn-ghost'}" data-rt-stage="${s.id}">${s.label}</button>`).join('')}
      </nav>
      ${body}
    </main>
  `;
}
