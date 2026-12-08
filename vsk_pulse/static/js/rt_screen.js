/** VSK Roundtable 16:9 Auditorium Display (7 Modes) */
import { escapeHtml } from './api.js';

export function renderRtScreen({ snap, connected, timeLeft }) {
  if (!snap) {
    return `<div class="screen-shell" style="justify-content:center;align-items:center"><h2>Connecting Roundtable Auditorium Display…</h2></div>`;
  }

  const st = snap.state || {};
  const mode = st.screenMode || 'joining';
  const groups = snap.groups || [];
  const joinUrl = `${location.origin}/rt/join/${snap.code}`;
  let body = '';

  if (mode === 'joining') {
    body = `
      <div style="flex:1;display:grid;grid-template-columns:1.1fr 340px;gap:28px;align-items:center">
        <div style="display:grid;gap:16px">
          <div>
            <span class="badge badge-cobalt" style="margin-bottom:8px">6A WORKING GROUP ROUNDTABLE</span>
            <h1 style="font-family:var(--font-display);font-size:clamp(28px,3.2vw,44px);margin:0 0 8px;line-height:1.1">${escapeHtml(snap.title)}</h1>
            <p style="font-size:17px;color:var(--ink-soft);margin:0">Scan the common QR code once, choose your State/UT or Autonomous Body, and join your assigned working group automatically.</p>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">
            ${groups.map((g) => `
              <div style="background:#F8FAFF;border:2px solid #DFE6F8;border-radius:16px;padding:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                  <span class="badge badge-cobalt">G${String(g.groupNumber).padStart(2, '0')}</span>
                  <strong class="num" style="font-size:20px;color:var(--indigo)">${g.participantCount}</strong>
                </div>
                <div style="font-weight:800;font-size:14px">${escapeHtml(g.name)}</div>
                <div style="font-size:12px;color:var(--ink-soft)">Lead: ${escapeHtml(g.leadEntity)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="screen-qr-card">
          <img src="/api/rt/sessions/${escapeHtml(snap.code)}/qr" alt="Roundtable QR">
          <div style="margin-top:10px;font-size:12px;font-weight:800;color:var(--ink-soft)">SESSION CODE</div>
          <div class="num" style="font-family:var(--font-display);font-size:38px;font-weight:800;letter-spacing:0.12em;color:var(--navy)">${escapeHtml(snap.code)}</div>
          <div style="font-size:12px;color:var(--ink-soft);margin-top:4px">${escapeHtml(joinUrl)}</div>
        </div>
      </div>
    `;
  } else if (mode === 'discussion') {
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
          <div>
            <span class="badge badge-live">LIVE WORKING GROUP DISCUSSION · ROUND ${st.activeRound || 1}</span>
            <h2 style="font-family:var(--font-display);font-size:28px;margin:4px 0 0">6A Parallel Working Groups</h2>
          </div>
          <div class="kpi-box" style="background:var(--amber-soft);border-color:#fde68a;min-width:130px;text-align:center">
            <small>Time Remaining</small>
            <strong class="num" id="rt-screen-timer">${st.paused ? '⏸' : `${Math.ceil(Math.max(0, timeLeft))}s`}</strong>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;flex:1;align-content:center">
          ${groups.map((g) => `
            <div style="background:#FFFFFF;border:2.5px solid var(--ink);border-radius:18px;padding:14px 16px;box-shadow:0 4px 0 var(--ink);display:flex;flex-direction:column;justify-content:space-between;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="badge badge-cobalt">G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)}</span>
                <span class="badge ${g.status === 'active' ? 'badge-live' : 'badge-muted'}">${escapeHtml(g.status)}</span>
              </div>
              <div style="font-size:14px;font-weight:800;line-height:1.3">${escapeHtml(g.activeQuestion?.prompt || g.theme)}</div>
              <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--ink-soft);border-top:1.5px solid var(--line);padding-top:6px">
                <span>Lead: <b>${escapeHtml(g.leadEntity)}</b></span>
                <span class="num"><b>${g.contributionCount}</b> pointers</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (mode === 'spotlight') {
    const gn = Number(st.spotlightGroup || 1);
    const g = groups.find((x) => x.groupNumber === gn) || groups[0];
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:18px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="badge badge-amber">GROUP SPOTLIGHT · G${String(g.groupNumber).padStart(2, '0')}</span>
          <span class="badge badge-live num" id="rt-screen-timer">${Math.ceil(Math.max(0, timeLeft))}s</span>
        </div>
        <h1 style="font-family:var(--font-display);font-size:36px;margin:0">${escapeHtml(g.name)}: ${escapeHtml(g.theme)}</h1>
        <div style="background:#EEF2FF;border:2.5px solid var(--indigo);border-radius:20px;padding:22px">
          <div style="font-size:13px;font-weight:800;color:var(--indigo);margin-bottom:6px">ACTIVE DISCUSSION QUESTION</div>
          <div style="font-size:24px;font-weight:800;line-height:1.3">${escapeHtml(g.activeQuestion?.prompt || g.challengeStatement)}</div>
        </div>
        <div style="display:flex;gap:14px">
          <div class="kpi-box"><small>Lead</small><strong>${escapeHtml(g.leadEntity)}</strong></div>
          <div class="kpi-box"><small>Officials</small><strong class="num">${g.participantCount}</strong></div>
          <div class="kpi-box"><small>Pointers</small><strong class="num">${g.contributionCount}</strong></div>
        </div>
      </div>
    `;
  } else if (mode === 'consolidation') {
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:16px">
        <h2 style="font-family:var(--font-display);font-size:30px;margin:0">AI Consolidation & Presentation Preparation</h2>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">
          ${groups.map((g) => `
            <div style="background:#FFFFFF;border:2px solid var(--ink);border-radius:18px;padding:16px;display:grid;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong>G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)}</strong>
                <span class="badge ${g.aiStatus === 'done' ? 'badge-live' : 'badge-amber'}">AI: ${escapeHtml(g.aiStatus)}</span>
              </div>
              <div style="font-size:13px;color:var(--ink-soft)">Lead: ${escapeHtml(g.leadEntity)} · <b class="num">${g.contributionCount}</b> pointers</div>
              <div class="badge ${g.presStatus === 'approved' ? 'badge-live' : 'badge-cobalt'}">Deck: ${escapeHtml(g.presStatus)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (mode === 'queue') {
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:16px">
        <h2 style="font-family:var(--font-display);font-size:30px;margin:0">Working Group Presentation Queue</h2>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">
          ${groups.map((g) => `
            <div style="background:#FFFFFF;border:2.5px solid var(--ink);border-radius:18px;padding:16px;display:grid;gap:8px">
              <span class="badge badge-cobalt">Slot #${g.groupNumber} · ${escapeHtml(g.leadEntity)}</span>
              <strong style="font-size:18px">${escapeHtml(g.name)}</strong>
              <span class="badge ${g.presStatus === 'approved' ? 'badge-live' : 'badge-amber'}">${g.presStatus === 'approved' ? '✓ Ready to Present' : escapeHtml(g.presStatus)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (mode === 'presentation') {
    const gn = Number(st.presentingGroup || 1);
    const g = groups.find((x) => x.groupNumber === gn) || groups[0];
    const pres = (snap.presentations || {})[gn];
    const slides = pres?.slides || [];
    const si = Math.min(Math.max(0, Number(st.slideIdx || 0)), Math.max(0, slides.length - 1));
    const sl = slides[si] || { title: `${g.name} Presentation`, subtitle: g.theme, bullets: ['Awaiting presentation approval.'] };

    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="badge badge-cobalt">GROUP ${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name.toUpperCase())} · LEAD: ${escapeHtml(g.leadEntity.toUpperCase())}</span>
          <span class="badge badge-amber num">Slide ${si + 1} of ${Math.max(1, slides.length)}</span>
        </div>
        <div style="flex:1;background:#FFFFFF;border:2.5px solid var(--ink);border-radius:22px;padding:28px 34px;box-shadow:0 5px 0 var(--ink);display:flex;flex-direction:column;justify-content:center;gap:14px">
          <h1 style="font-family:var(--font-display);font-size:clamp(26px,3vw,40px);margin:0;color:var(--navy)">${escapeHtml(sl.title)}</h1>
          ${sl.subtitle ? `<div style="font-size:18px;font-weight:700;color:var(--indigo)">${escapeHtml(sl.subtitle)}</div>` : ''}
          <ul style="margin:6px 0 0;padding-left:24px;display:grid;gap:10px;font-size:clamp(16px,1.7vw,21px);font-weight:600;line-height:1.38">
            ${(sl.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
          </ul>
        </div>
      </div>
    `;
  } else if (mode === 'larger_pulse') {
    const pCode = st.activePulseCode || '';
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:16px">
        <span class="badge badge-live">LARGER-GROUP CONSULTATION POLL OPEN IN VSK PULSE</span>
        <h1 style="font-family:var(--font-display);font-size:38px;margin:0">Vote Live on Your Device</h1>
        <p style="font-size:18px;color:var(--ink-soft);margin:0">Participants already in Roundtable can tap <b>Vote Now</b> on their screen, or open Pulse PIN <b class="num">${escapeHtml(pCode)}</b>.</p>
        ${pCode ? `<a class="btn btn-sun btn-lg" href="/pulse/screen/${escapeHtml(pCode)}">Open Live VSK Pulse Results Screen →</a>` : ''}
      </div>
    `;
  }

  return `
    <div class="screen-shell">
      <header class="screen-header">
        <div style="display:flex;align-items:center;gap:14px">
          <img src="/static/assets/vsk_play_logo.webp" alt="VSK PLAY" style="height:50px;width:auto;object-fit:contain">
          <span class="badge" style="background:rgba(255,255,255,0.14);color:#E8EEFF;border-color:rgba(255,255,255,0.22)">VSK Roundtable · National Consultation 2026</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="badge badge-live"><span class="dot-live ${connected ? '' : 'off'}"></span> ${snap.stats?.totalParticipants || 0} Joined</span>
          <button type="button" class="btn btn-ghost btn-sm" id="rt-screen-fs">Fullscreen</button>
        </div>
      </header>
      <main class="screen-main">
        <img class="screen-watermark" src="/static/assets/env/grand_finale.webp" alt="">
        <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:space-between">${body}</div>
      </main>
    </div>
  `;
}
