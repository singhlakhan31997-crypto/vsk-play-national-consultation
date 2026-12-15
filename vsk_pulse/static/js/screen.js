import { escapeHtml } from './api.js';
import { renderResultsView } from './charts.js';
import { renderWordCloud } from './wordcloud.js';

export function renderScreen({ snap, connected, timeLeft }) {
  if (!snap) {
    return `
      <div class="screen-shell" style="justify-content:center;align-items:center">
        <h2>Connecting Auditorium Screen…</h2>
      </div>
    `;
  }

  const st = snap.state;
  const q = snap.activeQuestion;
  const joinUrl = `${location.origin}/pulse/join/${snap.code}`;
  const mode = st.screen_mode || (q ? 'question' : 'lobby');

  let body = '';

  if (mode === 'lobby' || !q) {
    body = `
      <div class="screen-lobby" style="flex:1;align-content:center">
        <div>
          <span class="badge badge-cobalt" style="font-size:13px;margin-bottom:12px">National Consultation 2026 · Guwahati, Assam</span>
          <h1 style="font-family:var(--font-display);font-size:clamp(32px,3.6vw,50px);margin:0 0 12px;line-height:1.1">
            ${escapeHtml(snap.title)}
          </h1>
          <p style="font-size:19px;color:var(--ink-soft);margin:0 0 24px">
            Scan the QR code with your mobile camera or visit <b style="color:var(--cobalt)">${escapeHtml(joinUrl)}</b> to participate live.
          </p>
          <div style="display:flex;gap:16px;flex-wrap:wrap">
            <div class="kpi-box" style="min-width:160px">
              <small>Participants Joined</small>
              <strong class="num">${snap.stats.participants}</strong>
            </div>
            <div class="kpi-box" style="min-width:160px">
              <small style="text-transform:none">States/UTs/CABs Joined</small>
              <strong class="num">${snap.stats.uniqueStates}</strong>
            </div>
          </div>
        </div>
        <div class="screen-qr-card">
          <img src="/api/pulse/sessions/${encodeURIComponent(snap.code)}/qr" alt="Join Session QR Code">
          <div style="margin-top:12px;font-size:13px;font-weight:700;color:var(--ink-soft)">SESSION CODE</div>
          <div class="num" style="font-family:var(--font-display);font-size:40px;font-weight:800;letter-spacing:0.12em;color:var(--navy)">${escapeHtml(snap.code)}</div>
        </div>
      </div>
    `;
  } else if (mode === 'ai_conclusion' && snap.aiReport?.status === 'published') {
    const rep = snap.aiReport.report;
    const themes = (rep.emergingThemes || []).slice(0, 4);
    const recs = (rep.actionableRecommendations || []).slice(0, 4);
    const minority = (rep.minorityPerspectives || [])[0];
    const themeColors = ['#4057D6', '#26B88F', '#F59E0B', '#F47C68'];
    const topPct = themes[0]?.pct ?? 0;

    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:12px">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;flex-wrap:wrap">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <span class="badge badge-live">Approved Collective Summary · ${rep.totalResponsesAnalysed} Accepted Responses</span>
            <span class="badge badge-cobalt">Moderator-Reviewed Summary</span>
          </div>
          <span class="badge badge-muted">${escapeHtml(q.prompt).slice(0, 74)}${q.prompt.length > 74 ? '…' : ''}</span>
        </div>

        <div class="ai-hero-banner">
          <div class="ai-aivi-avatar">
            <img src="/static/assets/icons/ai_insights.webp" alt="AI Insights">
          </div>
          <div>
            <span class="badge badge-amber" style="margin-bottom:6px">Consolidated Hall Conclusion</span>
            <p style="margin:0;font-size:17px;font-weight:700;line-height:1.42;color:var(--ink)">
              ${escapeHtml(rep.consolidatedConclusion)}
            </p>
          </div>
          <div class="ai-hero-kpis">
            <div class="ai-kpi-pill">
              <small>Analysed Inputs</small>
              <strong class="num">${rep.totalResponsesAnalysed}</strong>
            </div>
            <div class="ai-kpi-pill" style="background:#ECFDF5">
              <small>Top Convergence</small>
              <strong class="num" style="color:#0D946C">${topPct}%</strong>
            </div>
          </div>
        </div>

        <div class="ai-stage-grid">
          <div class="ai-panel">
            <div class="ai-panel-head">
              <strong style="font-family:var(--font-display);font-size:16px;color:var(--navy)">Key Emerging Themes</strong>
              <span class="badge badge-muted">${themes.length} Core Pillars</span>
            </div>
            ${themes.map((t, i) => {
              const col = themeColors[i % themeColors.length];
              return `
                <div class="ai-theme-item">
                  <div class="ai-theme-top">
                    <span><b class="num" style="color:${col}">#${i + 1}</b> ${escapeHtml(t.theme)}</span>
                    <span class="num" style="color:${col};white-space:nowrap">${t.count} · ${t.pct}%</span>
                  </div>
                  <div class="ai-theme-track">
                    <div class="ai-theme-fill" style="width:${Math.max(8, t.pct)}%;background:${col}"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="ai-panel">
            <div class="ai-panel-head">
              <strong style="font-family:var(--font-display);font-size:16px;color:var(--navy)">Actionable Recommendations</strong>
              <span class="badge badge-live">Policy & Field Ready</span>
            </div>
            ${recs.map((r, i) => `
              <div class="ai-rec-card">
                <span class="ai-rec-num num" style="background:${themeColors[i % themeColors.length]}">0${i + 1}</span>
                <span>${escapeHtml(r)}</span>
              </div>
            `).join('')}
          </div>
        </div>

        ${minority ? `
          <div class="ai-minority-strip">
            <span class="badge badge-amber" style="flex-shrink:0">Preserved Minority Voice</span>
            <span>“${escapeHtml(typeof minority === 'string' ? minority : (minority.text || minority.theme || ''))}”</span>
          </div>
        ` : ''}
      </div>
    `;
  } else {
    const respCount = snap.results?.totalAccepted ?? 0;
    body = `
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:16px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px">
          <div>
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
              <span class="badge badge-cobalt">Question ${q.orderIndex + 1} of ${snap.stats.totalQuestions}</span>
              <span class="badge ${q.status === 'active' ? 'badge-live' : q.status === 'paused' ? 'badge-amber' : 'badge-muted'}">${escapeHtml(q.status.toUpperCase())}</span>
            </div>
            <h1 style="font-family:var(--font-display);font-size:clamp(24px,2.7vw,36px);margin:0;line-height:1.15">${escapeHtml(q.prompt)}</h1>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-shrink:0">
            <div class="kpi-box" style="text-align:center;min-width:110px">
              <small>Responses</small>
              <strong class="num">${respCount}</strong>
            </div>
            ${st.timer_end || st.paused ? `
              <div class="kpi-box" style="text-align:center;min-width:96px;background:var(--amber-soft);border-color:#fde68a">
                <small>Timer</small>
                <strong class="num" id="screen-timer">${st.paused ? '⏸' : `${Math.ceil(Math.max(0, timeLeft))}s`}</strong>
              </div>
            ` : ''}
          </div>
        </div>

        <div style="flex:1;display:flex;flex-direction:column;justify-content:center">
          ${st.results_visible === false
            ? `<div style="padding:48px;text-align:center;background:#F8FAFF;border:2.5px dashed #CBD5E1;border-radius:22px;color:var(--ink-soft)">
                <div style="font-size:38px;margin-bottom:8px">🙈</div>
                <strong style="font-family:var(--font-display);font-size:22px;color:var(--navy)">Live Results Hidden by Moderator</strong>
                <p style="margin:6px 0 0;font-weight:600">Voting is open — results will appear once revealed.</p>
               </div>`
            : renderResultsView(q, snap.results, { large: true })}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;color:var(--ink-soft);border-top:2px solid var(--line);padding-top:10px;gap:12px">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="/api/pulse/sessions/${encodeURIComponent(snap.code)}/qr" alt="QR" style="width:72px;height:72px;border:1.5px solid var(--ink);border-radius:8px;padding:3px;background:#fff">
            <span>Scan QR or visit <b>${escapeHtml(joinUrl)}</b> · Code <b class="num" style="color:var(--indigo)">${escapeHtml(snap.code)}</b></span>
          </div>
          <span class="badge badge-live num">${snap.stats.participants} Officials Connected</span>
        </div>
      </div>
    `;
  }

  return `
    <div class="screen-shell">
      <header class="screen-header">
        <div style="display:flex;align-items:center;gap:14px">
          <img src="/static/assets/national_consultation_2026.webp" alt="National Consultation 2026" style="height:56px;width:auto;object-fit:contain">
          <span class="badge" style="background:rgba(255,255,255,0.14);color:#E8EEFF;border-color:rgba(255,255,255,0.22)">VSK Pulse</span>
        </div>
        <div style="flex:1;display:flex;justify-content:center;align-items:center">
          <img src="/static/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:66px;width:auto;object-fit:contain;border-radius:99px;background:#FFF;padding:4px 16px">
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="badge badge-live"><span class="dot-live ${connected ? '' : 'off'}"></span> ${snap.stats.participants} Live</span>
          <button type="button" class="btn btn-ghost btn-sm" id="screen-fullscreen-btn">Fullscreen</button>
        </div>
      </header>
      <main class="screen-main">
        <img class="screen-watermark" src="/static/assets/env/grand_finale.webp" alt="">
        <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:space-between">${body}</div>
      </main>
    </div>
  `;
}

export function postRenderScreen(root, snap) {
  root.querySelector('#screen-fullscreen-btn')?.addEventListener('click', () => {
    document.documentElement.requestFullscreen?.().catch(() => {});
  });
  const q = snap?.activeQuestion;
  if (q?.qType === 'word_cloud' && snap?.results?.words) {
    const el = root.querySelector(`#wc-stage-${q.id}`);
    renderWordCloud(el, snap.results.words, { large: true });
  }
}
