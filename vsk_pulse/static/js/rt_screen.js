/** VSK Roundtable 16:9 Visual Auditorium Display (7 Modes with Circular Seating) */
import { escapeHtml } from './api.js';
import { renderRoundtableRing, shortEntity, groupColors } from './rt_visuals.js';

export function renderRtScreen({ snap, connected, timeLeft }) {
  if (!snap) {
    return `<div class="screen-shell" style="justify-content:center;align-items:center"><h2>Connecting Roundtable Auditorium Display…</h2></div>`;
  }

  const st = snap.state || {};
  const mode = st.screenMode || 'joining';
  const groups = snap.groups || [];
  const stateCounts = snap.stats?.stateCounts || {};
  const joinUrl = `${location.origin}/rt/join/${snap.code}`;
  let body = '';

  if (mode === 'joining') {
    body = `
      <div style="flex:1;display:grid;grid-template-columns:1fr 224px;gap:16px;align-items:center">
        <div style="display:grid;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
            <div>
              <span class="badge badge-cobalt" style="margin-bottom:4px">6A WORKING GROUP ROUNDTABLE · COMMON QR JOINING</span>
              <h1 style="font-family:var(--font-display);font-size:clamp(22px,2.3vw,30px);margin:0;line-height:1.12">${escapeHtml(snap.title)}</h1>
            </div>
            <span class="badge badge-live num" style="font-size:14px">${snap.stats?.totalParticipants || 0} Officials Seated</span>
          </div>
          <div class="rt-grid-6">
            ${groups.map((g) => renderRoundtableRing(g, { stateCounts, size: 'sm' })).join('')}
          </div>
        </div>

        <div class="screen-qr-card" style="padding:14px">
          <img src="/api/rt/sessions/${escapeHtml(snap.code)}/qr" alt="Roundtable QR" style="width:158px;height:158px">
          <div style="margin-top:8px;font-size:11px;font-weight:800;color:var(--ink-soft)">SESSION CODE</div>
          <div class="num" style="font-family:var(--font-display);font-size:28px;font-weight:800;letter-spacing:0.12em;color:var(--navy)">${escapeHtml(snap.code)}</div>
          <div style="font-size:10px;color:var(--ink-soft);margin-top:4px;word-break:break-all">${escapeHtml(joinUrl)}</div>
        </div>
      </div>
    `;
  } else if (mode === 'discussion') {
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
          <div>
            <span class="badge badge-live">LIVE WORKING GROUP DISCUSSION · ROUND ${st.activeRound || 1}</span>
            <h2 style="font-family:var(--font-display);font-size:24px;margin:2px 0 0">6A Parallel Roundtables · ${snap.stats?.totalContributions || 0} Live Ideas</h2>
          </div>
          <div class="kpi-box" style="background:var(--amber-soft);border-color:#fde68a;min-width:124px;text-align:center;padding:8px 14px">
            <small>Time Left</small>
            <strong class="num" id="rt-screen-timer">${st.paused ? '⏸' : `${Math.ceil(Math.max(0, timeLeft))}s`}</strong>
          </div>
        </div>

        <div class="rt-grid-6" style="flex:1;align-content:stretch">
          ${groups.map((g) => renderRoundtableRing(g, { stateCounts, size: 'sm', showQuestion: true })).join('')}
        </div>
      </div>
    `;
  } else if (mode === 'spotlight') {
    const gn = Number(st.spotlightGroup || 1);
    const g = groups.find((x) => x.groupNumber === gn) || groups[0];
    const approvedSums = (snap.summaries || []).filter((s) => s.groupNumber === gn);
    body = `
      <div style="flex:1;display:grid;grid-template-columns:1.05fr 1fr;gap:24px;align-items:center">
        <div class="rt-spotlight-table">
          ${renderRoundtableRing(g, { stateCounts, size: 'lg' })}
        </div>
        <div style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="badge badge-amber">TABLE SPOTLIGHT · GROUP ${String(g.groupNumber).padStart(2, '0')}</span>
            <span class="badge badge-live num" id="rt-screen-timer">${st.paused ? '⏸ Paused' : `${Math.ceil(Math.max(0, timeLeft))}s`}</span>
          </div>
          <h1 style="font-family:var(--font-display);font-size:32px;margin:0;line-height:1.15">${escapeHtml(g.name)}: ${escapeHtml(g.theme)}</h1>
          <div style="background:#EEF2FF;border:2.5px solid var(--indigo);border-radius:18px;padding:18px">
            <div style="font-size:12px;font-weight:800;color:var(--indigo);margin-bottom:4px">CURRENT DISCUSSION QUESTION</div>
            <div style="font-size:20px;font-weight:800;line-height:1.3">${escapeHtml(g.activeQuestion?.prompt || g.challengeStatement)}</div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <div class="kpi-box"><small>Lead</small><strong>${escapeHtml(g.leadEntity)}</strong></div>
            <div class="kpi-box"><small>Officials</small><strong class="num">${g.participantCount}</strong></div>
            <div class="kpi-box"><small>Pointers</small><strong class="num">${g.contributionCount}</strong></div>
          </div>
          ${approvedSums.length ? `
            <div style="background:#ECFDF5;border:2px solid var(--mint);border-radius:14px;padding:12px;font-size:14px;font-weight:700">
              ✓ Approved Summary Highlight: ${escapeHtml(approvedSums[0].report?.executiveSummary || approvedSums[0].report?.conclusion || '')}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  } else if (mode === 'consolidation') {
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h2 style="font-family:var(--font-display);font-size:28px;margin:0">AI Consolidation & Presentation Preparation</h2>
          <span class="badge badge-cobalt num">${snap.stats?.totalContributions || 0} Total Pointers Analysed</span>
        </div>
        <div class="rt-grid-6">
          ${groups.map((g) => {
            const pal = groupColors(g.groupNumber);
            return `
            <div style="background:linear-gradient(180deg,${pal.bg} 0%,#FFFFFF 35%);border:2.5px solid var(--ink);border-radius:18px;padding:14px 16px;box-shadow:0 4px 0 var(--ink);display:grid;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <div style="display:flex;align-items:center;gap:8px">
                  <img src="/static/assets/mascots/${escapeHtml(g.mascot)}_celebrate.webp" alt="" style="width:40px;height:40px;object-fit:contain">
                  <strong>G${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name)}</strong>
                </div>
                <span class="badge ${g.aiStatus === 'done' ? 'badge-live' : g.aiStatus === 'failed' ? 'badge-amber' : 'badge-cobalt'}">AI: ${escapeHtml(g.aiStatus)}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-soft)">Lead: <b>${escapeHtml(g.leadEntity)}</b> · <b class="num">${g.participantCount}</b> officials · <b class="num">${g.contributionCount}</b> ideas</div>
              <span class="badge ${g.presStatus === 'approved' ? 'badge-live' : 'badge-amber'}">Presentation: ${escapeHtml(g.presStatus)}</span>
            </div>
          `; }).join('')}
        </div>
      </div>
    `;
  } else if (mode === 'queue') {
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:16px">
        <h2 style="font-family:var(--font-display);font-size:30px;margin:0">Working Group Presentation Queue</h2>
        <div class="rt-grid-6">
          ${groups.map((g) => `
            <div style="background:#FFFFFF;border:2.5px solid var(--ink);border-radius:18px;padding:16px;box-shadow:0 4px 0 var(--ink);display:grid;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="badge badge-cobalt">Slot #${g.groupNumber}</span>
                <img src="/static/assets/mascots/${escapeHtml(g.mascot)}_idle.webp" alt="" style="width:38px;height:38px;object-fit:contain">
              </div>
              <strong style="font-size:18px">${escapeHtml(g.name)}</strong>
              <div style="font-size:13px;color:var(--ink-soft)">Lead: <b>${escapeHtml(g.leadEntity)}</b> · AB: ${escapeHtml(g.autonomousBody)}</div>
              <span class="badge ${g.presStatus === 'approved' ? 'badge-live' : 'badge-amber'}">${g.presStatus === 'approved' ? '✓ Approved & Ready' : escapeHtml(g.presStatus)}</span>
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
    const sl = slides[si] || { title: `${g.name} Presentation`, subtitle: g.theme, bullets: ['Awaiting presentation slides.'] };
    const pal = groupColors(g.groupNumber);
    const totalSlides = Math.max(1, slides.length);
    const pct = Math.round(((si + 1) / totalSlides) * 100);

    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div style="display:flex;gap:10px;align-items:center">
            <img src="/static/assets/mascots/${escapeHtml(g.mascot)}_celebrate.webp" alt="" style="width:44px;height:44px;object-fit:contain">
            <span class="badge" style="background:${pal.pill};color:${pal.ink};border-color:var(--ink)">GROUP ${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name.toUpperCase())} · LEAD: ${escapeHtml(g.leadEntity.toUpperCase())}</span>
          </div>
          <span class="badge badge-amber num" style="font-size:13px">Slide ${si + 1} of ${totalSlides}</span>
        </div>

        <div style="flex:1;background:#FFFFFF;border:2.5px solid var(--ink);border-radius:22px;overflow:hidden;box-shadow:0 5px 0 var(--ink);display:flex;flex-direction:column">
          <div style="height:6px;background:#EEF2FF"><div style="height:100%;width:${pct}%;background:${pal.border};transition:width 0.3s ease"></div></div>
          <div style="background:linear-gradient(135deg,${pal.bg} 0%,#FFFFFF 110%);border-bottom:2px solid var(--line);padding:20px 30px">
            <h1 style="font-family:var(--font-display);font-size:clamp(24px,2.7vw,36px);margin:0;color:var(--navy)">${escapeHtml(sl.title)}</h1>
            ${sl.subtitle ? `<div style="font-size:16px;font-weight:700;color:var(--indigo);margin-top:4px">${escapeHtml(sl.subtitle)}</div>` : ''}
          </div>
          <div style="flex:1;padding:20px 30px;display:flex;flex-direction:column;justify-content:center;gap:10px">
            ${(sl.bullets || []).map((b, bi) => `
              <div style="display:flex;gap:12px;align-items:center;background:#F8FAFF;border:1.5px solid #DFE6F8;border-radius:14px;padding:11px 16px;font-size:clamp(15px,1.45vw,19px);font-weight:600;line-height:1.35">
                <span class="badge num" style="flex-shrink:0;background:${pal.pill};color:${pal.ink};border-color:var(--ink)">0${bi + 1}</span>
                <span>${escapeHtml(b)}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--ink-soft)">
          <span>States at Table: ${(g.statesUts || []).map(shortEntity).join(' · ')}</span>
          <span class="num">${g.participantCount} Officials · ${g.contributionCount} Contributions</span>
        </div>
      </div>
    `;
  } else if (mode === 'larger_pulse') {
    const pCode = st.activePulseCode || '';
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:16px">
        <span class="badge badge-live">LARGER-GROUP CONSULTATION POLL OPEN IN VSK PULSE</span>
        <h1 style="font-family:var(--font-display);font-size:38px;margin:0">Vote Live on Your Device</h1>
        <p style="font-size:18px;color:var(--ink-soft);margin:0">Participants already in Roundtable can tap <b>Vote in Pulse →</b> on their screen, or open Pulse PIN <b class="num">${escapeHtml(pCode)}</b>.</p>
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
          <span class="badge badge-live num"><span class="dot-live ${connected ? '' : 'off'}"></span> ${snap.stats?.totalParticipants || 0} Joined</span>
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
