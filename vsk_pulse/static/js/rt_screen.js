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
    const kind = sl.kind || 'legacy';

    let slideInner = '';
    if (kind === 'cover') {
      const leadName = sl.lead || g.leadEntity;
      const partnerName = sl.partner || g.autonomousBody || '';
      const otherStates = (g.statesUts || []).filter((s) => s !== leadName).map(shortEntity);
      const supportingLine = [partnerName, ...otherStates].filter(Boolean).join(' · ');
      slideInner = `
        <div style="flex:1;background:linear-gradient(125deg,#3C529E 0%,#566CE0 52%,#7E8FF7 100%);color:#FFFFFF;padding:26px 46px;display:flex;justify-content:space-between;align-items:stretch;gap:28px;position:relative;overflow:hidden">
          <div style="position:absolute;right:-50px;top:-70px;width:410px;height:410px;border-radius:50%;background:rgba(255,255,255,0.12);pointer-events:none"></div>
          <div style="position:absolute;right:180px;top:24px;width:240px;height:240px;border-radius:50%;background:rgba(255,255,255,0.16);pointer-events:none"></div>
          <div style="display:flex;flex-direction:column;justify-content:space-between;max-width:56%;z-index:1;padding:4px 0">
            <img src="/static/assets/rt/cover_logos.png" alt="Ministry of Education · NCERT · Government of Assam" style="height:78px;width:auto;object-fit:contain;align-self:flex-start">
            <div style="display:flex;flex-direction:column;gap:10px;margin:auto 0">
              <div style="font-size:22px;font-weight:600;color:#EEF2FF">${escapeHtml(sl.section || '6A Working Group Roundtable')}</div>
              <div style="font-size:24px;font-weight:700;color:#FFFFFF;margin-top:6px">Vidya Samiksha Kendra</div>
              <h1 style="font-family:var(--font-display);font-size:clamp(42px,4.6vw,60px);margin:0;line-height:1.06;color:#FFFFFF">${escapeHtml(sl.theme || sl.title)}</h1>
              <div style="height:4px;width:480px;max-width:100%;background:#FFC852;border-radius:4px"></div>
              <div style="display:flex;align-items:center;gap:12px;margin-top:8px">
                <span style="background:rgba(255,255,255,0.22);padding:10px 38px;border-radius:999px;font-size:17px;font-weight:700;letter-spacing:0.05em">PRESENTED BY</span>
                <span style="width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,0.24);display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700">›</span>
              </div>
              <div style="font-size:30px;font-weight:800;color:#FFFFFF;margin-top:2px">${escapeHtml(leadName)}</div>
              ${supportingLine ? `<div style="font-size:15px;font-weight:600;color:#DCE4FF;line-height:1.35">With ${escapeHtml(supportingLine)}</div>` : ''}
            </div>
            <div style="font-size:16px;color:#E4EAFF">${escapeHtml(sl.eventDate || 'National Consultation 3.0')}</div>
          </div>
          <div style="align-self:flex-end;background:#FFFFFF;border-top-left-radius:300px;border-top-right-radius:300px;padding:24px 26px 28px;display:flex;flex-direction:column;align-items:center;gap:22px;box-shadow:0 12px 32px rgba(10,20,60,0.22);width:440px;margin-bottom:-26px;z-index:1">
            <div style="width:380px;height:380px;border-radius:50%;background:linear-gradient(160deg,#4E63D6 0%,#7788F5 100%);display:flex;align-items:center;justify-content:center;padding:12px">
              <img src="/static/assets/rt/cover_nc3_badge.png" alt="National Consultation 3.0 2026" style="width:100%;height:auto;object-fit:contain">
            </div>
            <div style="background:linear-gradient(90deg,#3D54AE,#677AE8);color:#FFFFFF;padding:13px 28px;border-radius:999px;font-weight:700;font-size:20px;text-align:center;min-width:310px">Group ${String(g.groupNumber).padStart(2, '0')} | ${escapeHtml(g.name)}</div>
          </div>
        </div>
      `;
    } else {
      let contentHtml = '';
      if (kind === 'participation') {
        const stats = sl.stats || [];
        const chart = sl.chart || [];
        const maxC = Math.max(1, ...chart.map((c) => Number(c.count || 0)));
        const cardColors = [
          { bg: '#777FEF', fg: '#FFFFFF' },
          { bg: '#ECEEFF', fg: '#1D466B' },
          { bg: '#FFC852', fg: '#1D466B' },
        ];
        contentHtml = `
          <div style="display:grid;grid-template-columns:320px 1fr;gap:24px;align-items:stretch;height:100%">
            <div style="display:grid;gap:12px">
              ${stats.map((stItem, idx) => `
                <div style="background:${cardColors[idx % 3].bg};color:${cardColors[idx % 3].fg};border-radius:16px;padding:14px 20px;display:flex;flex-direction:column;justify-content:center">
                  <div class="num" style="font-size:34px;font-weight:800;line-height:1">${escapeHtml(String(stItem.value))}</div>
                  <div style="font-size:14px;font-weight:700;margin-top:4px;opacity:0.92">${escapeHtml(stItem.label)}</div>
                </div>
              `).join('')}
            </div>
            <div style="background:#F8FAFF;border:1.5px solid #D5DCF7;border-radius:16px;padding:16px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:10px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="color:#1D466B;font-size:15px">Lead: ${escapeHtml(sl.lead || g.leadEntity)}  |  Partner: ${escapeHtml(sl.partner || g.autonomousBody)}</strong>
                <span style="font-size:12px;color:#53657A;font-weight:700">Contributions by State / UT / AB</span>
              </div>
              <div style="display:grid;gap:8px;flex:1;align-content:center">
                ${chart.map((row) => {
                  const wPct = Math.max(6, Math.round((Number(row.count || 0) / maxC) * 100));
                  return `
                    <div style="display:grid;grid-template-columns:140px 1fr 40px;align-items:center;gap:10px;font-size:13px;font-weight:700;color:#1D466B">
                      <span style="text-overflow:ellipsis;overflow:hidden;white-space:nowrap">${escapeHtml(row.entity)}</span>
                      <div style="background:#ECEEFF;height:16px;border-radius:999px;overflow:hidden"><div style="width:${wPct}%;height:100%;background:#777FEF;border-radius:999px"></div></div>
                      <span class="num" style="text-align:right">${escapeHtml(String(row.count))}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        `;
      } else if (kind === 'challenge') {
        const eos = sl.expectedOutputs || [];
        const eoColors = ['#777FEF', '#FFC852', '#FF9138', '#1B9E77'];
        contentHtml = `
          <div style="display:grid;gap:12px;align-content:center;height:100%">
            ${eos.map((eo, idx) => `
              <div style="display:flex;align-items:center;gap:14px;background:#ECEEFF;border:1.5px solid #D5DCF7;border-radius:14px;padding:12px 18px">
                <span class="num" style="width:38px;height:38px;border-radius:10px;background:${eoColors[idx % 4]};color:${idx % 4 === 1 || idx % 4 === 2 ? '#1D466B' : '#FFFFFF'};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;flex-shrink:0">0${idx + 1}</span>
                <span style="font-size:18px;font-weight:700;color:#1D466B">Expected Output: ${escapeHtml(eo)}</span>
              </div>
            `).join('')}
          </div>
        `;
      } else if (kind === 'cards') {
        const cList = sl.cards || [];
        const tBar = sl.toolsBar || [];
        contentHtml = `
          <div style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;height:100%">
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;flex:1">
              ${cList.map((c) => `
                <div style="background:#ECEEFF;border:1.5px solid #D5DCF7;border-left:7px solid #777FEF;border-radius:14px;padding:14px 18px;display:flex;flex-direction:column;justify-content:space-between;gap:8px">
                  <div style="font-size:clamp(15px,1.4vw,19px);font-weight:700;color:#24354B;line-height:1.35">${escapeHtml(c.text)}</div>
                  ${c.attribution ? `<div style="font-size:12px;font-weight:800;color:#1D466B">${escapeHtml(c.attribution)}</div>` : ''}
                </div>
              `).join('')}
            </div>
            ${tBar.length ? `<div style="background:#FFC852;color:#1D466B;border-radius:12px;padding:10px 16px;font-size:14px;font-weight:800">Tools &amp; Platforms: ${tBar.map(escapeHtml).join('  •  ')}</div>` : ''}
          </div>
        `;
      } else if (kind === 'table') {
        const headers = sl.headers || [];
        const rows = sl.rows || [];
        contentHtml = `
          <div style="overflow:hidden;border-radius:14px;border:1.5px solid #D5DCF7">
            <table style="width:100%;border-collapse:collapse;font-size:14px">
              <thead>
                <tr style="background:#1D466B;color:#FFFFFF">
                  ${headers.map((h) => `<th style="padding:11px 14px;text-align:left;font-weight:800">${escapeHtml(h)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${rows.map((r, ri) => `
                  <tr style="background:${ri % 2 === 0 ? '#ECEEFF' : '#FFFFFF'}">
                    ${r.map((cell, ci) => `<td style="padding:10px 14px;border-top:1px solid #D5DCF7;font-weight:${ci === 0 ? '800' : '600'};color:${ci === 0 ? '#1D466B' : '#24354B'}">${escapeHtml(cell)}</td>`).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else if (kind === 'workflow') {
        const steps = sl.steps || [];
        const arrowCols = ['#777FEF', '#999BFF', '#FFC852', '#FF9138'];
        contentHtml = `
          <div style="display:grid;grid-template-columns:repeat(${Math.max(1, steps.length)},minmax(0,1fr));gap:14px;align-items:stretch;height:100%">
            ${steps.map((sItem, i) => `
              <div style="display:flex;flex-direction:column;gap:10px">
                <div style="background:${arrowCols[i % 4]};color:${i === 0 ? '#FFFFFF' : '#1D466B'};font-weight:800;font-size:18px;padding:12px 16px;border-radius:12px;display:flex;justify-content:space-between;align-items:center">
                  <span class="num">${escapeHtml(sItem.step)}</span>
                  <span>→</span>
                </div>
                <div style="flex:1;background:#ECEEFF;border:1.5px solid #D5DCF7;border-radius:14px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px">
                  <div style="font-size:15px;font-weight:700;color:#1D466B;line-height:1.35">${escapeHtml(sItem.text)}</div>
                  ${sItem.attribution ? `<div style="font-size:11px;font-weight:700;color:#53657A">${escapeHtml(sItem.attribution)}</div>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      } else if (kind === 'roadmap') {
        const phases = sl.phases || [];
        const phCols = ['#777FEF', '#FFC852', '#1B9E77'];
        contentHtml = `
          <div style="display:grid;grid-template-columns:repeat(${Math.max(1, phases.length)},minmax(0,1fr));gap:16px;align-items:stretch;height:100%">
            ${phases.map((pItem, i) => `
              <div style="display:flex;flex-direction:column;gap:10px">
                <div style="background:${phCols[i % 3]};color:${i === 1 ? '#1D466B' : '#FFFFFF'};font-weight:800;font-size:16px;padding:12px 16px;border-radius:12px">${escapeHtml(pItem.phase)}</div>
                <div style="flex:1;background:#ECEEFF;border:1.5px solid #D5DCF7;border-radius:14px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:10px">
                  <div style="font-size:16px;font-weight:700;color:#24354B;line-height:1.4">${escapeHtml(pItem.text)}</div>
                  ${pItem.attribution ? `<div style="font-size:12px;font-weight:800;color:#1D466B">${escapeHtml(pItem.attribution)}</div>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      } else {
        contentHtml = `
          <div style="display:flex;flex-direction:column;justify-content:center;gap:10px;height:100%">
            ${(sl.bullets || []).map((b, bi) => `
              <div style="display:flex;gap:12px;align-items:center;background:#ECEEFF;border:1.5px solid #D5DCF7;border-radius:14px;padding:11px 16px;font-size:clamp(15px,1.45vw,19px);font-weight:600;line-height:1.35">
                <span class="badge num" style="flex-shrink:0;background:${pal.pill};color:${pal.ink};border-color:var(--ink)">0${bi + 1}</span>
                <span>${escapeHtml(b)}</span>
              </div>
            `).join('')}
          </div>
        `;
      }

      slideInner = `
        <div style="display:flex;height:100%">
          <div style="width:10px;background:#777FEF;flex-shrink:0"></div>
          <div style="flex:1;display:flex;flex-direction:column">
            <div style="height:5px;background:#EEF2FF"><div style="height:100%;width:${pct}%;background:#777FEF;transition:width 0.3s ease"></div></div>
            <div style="padding:18px 28px 10px;border-bottom:1.5px solid #E6ECFA">
              ${sl.section ? `<div style="font-size:12px;font-weight:800;letter-spacing:0.06em;color:#1D466B;text-transform:uppercase">${escapeHtml(sl.section)}</div>` : ''}
              <h1 style="font-family:var(--font-display);font-size:clamp(22px,2.4vw,32px);margin:4px 0 0;color:#1D466B">${escapeHtml(sl.title)}</h1>
              ${sl.subtitle ? `<div style="font-size:14px;font-weight:600;color:#53657A;margin-top:3px">${escapeHtml(sl.subtitle)}</div>` : ''}
            </div>
            <div style="flex:1;padding:18px 28px;display:flex;flex-direction:column;justify-content:center">${contentHtml}</div>
          </div>
        </div>
      `;
    }

    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div style="display:flex;gap:10px;align-items:center">
            <img src="/static/assets/mascots/${escapeHtml(g.mascot)}_celebrate.webp" alt="" style="width:40px;height:40px;object-fit:contain">
            <span class="badge" style="background:${pal.pill};color:${pal.ink};border-color:var(--ink)">GROUP ${String(g.groupNumber).padStart(2, '0')} · ${escapeHtml(g.name.toUpperCase())} · LEAD: ${escapeHtml(g.leadEntity.toUpperCase())}</span>
          </div>
          <span class="badge badge-amber num" style="font-size:13px">Slide ${si + 1} of ${totalSlides}</span>
        </div>

        <div style="flex:1;background:#FFFFFF;border:2.5px solid var(--ink);border-radius:22px;overflow:hidden;box-shadow:0 5px 0 var(--ink);display:flex;flex-direction:column">
          ${slideInner}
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
