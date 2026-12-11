import { topBar, mascotImg, kpiRing, corpIcon } from '../components.js';
import { escapeHtml } from '../fx.js';

/**
 * 4. Live Analytics Dashboard (`view=analytics`).
 */
export function renderAnalytics({ snap, content, connected, soundEnabled }) {
  const cfg = snap.config;
  const a = snap.analytics || { statesMap: {}, rolesMap: {}, questions: [], events: [], botsCount: 0, humansCount: 0 };
  const totalP = snap.stats.totalPlayers;
  const subPct = totalP ? Math.round((snap.stats.submittedCurrent / totalP) * 100) : 0;
  const avgTeamAcc = snap.leaderboard.some((t) => t.avgAccuracyPct > 0)
    ? (snap.leaderboard.filter((t) => t.avgAccuracyPct > 0).reduce((s, t) => s + t.avgAccuracyPct, 0) /
       snap.leaderboard.filter((t) => t.avgAccuracyPct > 0).length).toFixed(1)
    : '–';

  return `
    ${topBar({
      content,
      code: snap.code,
      connected,
      soundEnabled,
      rightSlot: `<span class="pill" style="background:#D1FAE5;border-color:var(--mint-dark);color:var(--mint-dark)">Live Analytics</span>`,
    })}
    <main class="console-wrap">
      <div class="kpi-strip">
        <div class="kpi-card">
          <small>Active Delegates</small>
          <b class="num">${totalP}</b>
          <span style="font-size:12px;color:var(--ink-soft);font-weight:600">${a.humansCount} live · ${a.botsCount} sim</span>
        </div>
        <div class="kpi-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <small>National Coverage</small>
            <b class="num">${snap.stats.uniqueStates} / 36</b>
            <span style="font-size:12px;color:var(--ink-soft);font-weight:600">States &amp; UTs</span>
          </div>
          ${kpiRing(Math.round((snap.stats.uniqueStates / 36) * 100), 'var(--mint-dark)', `${Math.round((snap.stats.uniqueStates / 36) * 100)}%`, 58)}
        </div>
        <div class="kpi-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <small>Current Stage Done</small>
            <b class="num">${snap.stats.submittedCurrent} / ${totalP}</b>
            <span style="font-size:12px;color:var(--ink-soft);font-weight:600">Completed</span>
          </div>
          ${kpiRing(subPct, 'var(--indigo)', `${subPct}%`, 58)}
        </div>
        <div class="kpi-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <small>Mean Accuracy</small>
            <b class="num">${avgTeamAcc}${avgTeamAcc === '–' ? '' : '%'}</b>
            <span style="font-size:12px;color:var(--ink-soft);font-weight:600">R${cfg.round} · ${escapeHtml(cfg.phase)}</span>
          </div>
          ${kpiRing(avgTeamAcc === '–' ? 0 : Number(avgTeamAcc), 'var(--marigold-dark)', avgTeamAcc === '–' ? '–' : `${Math.round(Number(avgTeamAcc))}%`, 58)}
        </div>
      </div>

      <div class="console-grid">
        <div style="display:grid;gap:18px">
          <section class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
              <h2 style="font-size:22px">Mixed-State Squad Balance &amp; Performance</h2>
              <span style="font-size:12px;font-weight:700;color:var(--ink-soft)">Server-Authoritative</span>
            </div>
            <table class="data-table">
              <thead>
                <tr><th>Rank</th><th>Squad</th><th>Size</th><th>States</th><th>Avg Accuracy</th><th>Avg Speed</th><th>Score</th></tr>
              </thead>
              <tbody>
                ${snap.leaderboard.map((t) => {
                  const meta = content.teams[t.teamIndex];
                  return `
                    <tr>
                      <td class="num"><b>#${t.rank}</b></td>
                      <td>
                        <div style="display:flex;align-items:center;gap:8px">
                          ${mascotImg(meta, 'idle', 30)}
                          <div><b>${escapeHtml(meta.name)}</b><small style="display:block;color:var(--ink-soft)">${escapeHtml(meta.pillar)}</small></div>
                        </div>
                      </td>
                      <td class="num">${t.memberCount}</td>
                      <td class="num">${t.uniqueStates}</td>
                      <td class="num">${t.avgAccuracyPct ? `${t.avgAccuracyPct}%` : '–'}</td>
                      <td class="num">${t.avgResponseMs ? `${(t.avgResponseMs / 1000).toFixed(1)}s` : '–'}</td>
                      <td class="num"><b style="color:var(--indigo)">${t.score.toLocaleString()}</b></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </section>

          <section class="card">
            <h2 style="font-size:22px;margin-bottom:12px">Interactive Mini-Game Mission Telemetry</h2>
            <div style="display:grid;gap:12px">
              ${a.questions.map((q) => `
                <div style="padding:12px;border-radius:16px;background:var(--bg);border:1.5px solid var(--line)">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                    <b>M${q.index + 1} · ${escapeHtml(q.title)} <small style="color:var(--indigo)">(${escapeHtml(q.type)})</small></b>
                    <span class="num" style="font-size:13px;font-weight:700;color:var(--ink-soft)">
                      ${q.responses} completed ${q.avgResponseMs ? `· avg ${(q.avgResponseMs / 1000).toFixed(1)}s` : ''}
                    </span>
                  </div>
                  ${q.responses ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
                      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;font-size:13px;font-weight:700;flex:1">
                        <div>Clean Sweeps: <b style="color:var(--mint-dark)">${q.cleanRatePct}%</b></div>
                        <div>Avg Mistakes: <b style="color:var(--terracotta-dark)">${q.avgMistakes ?? 0}</b></div>
                        <div>Pillar: <b style="color:var(--indigo)">${escapeHtml(q.pillar)}</b></div>
                      </div>
                      ${kpiRing(q.cleanRatePct ?? 0, 'var(--mint-dark)', `${q.cleanRatePct ?? 0}%`, 46)}
                    </div>
                  ` : `<div style="font-size:13px;color:var(--ink-mut);font-weight:600">Awaiting mission completions…</div>`}
                </div>
              `).join('')}
            </div>
          </section>

          <section class="card">
            <h2 style="font-size:22px;margin-bottom:12px">36 Indian States &amp; UTs Live Representation</h2>
            <div class="states-grid">
              ${content.states.map((st) => {
                const cnt = a.statesMap[st] || 0;
                return `
                  <div class="state-cell ${cnt ? 'active' : ''}">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(st)}</span>
                    ${cnt ? `<span class="cnt num">${cnt}</span>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        </div>

        <aside style="display:grid;gap:18px">
          <section class="card">
            <h3 style="font-size:19px;margin-bottom:10px;display:flex;align-items:center;gap:8px">${corpIcon('award', 18)} Top Individual Delegates (MVP)</h3>
            ${(snap.mvpList || []).length ? `
              <div style="display:grid;gap:8px">
                ${(snap.mvpList || []).map((m, idx) => {
                  const tMeta = content.teams[m.teamIndex] || content.teams[0];
                  return `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:12px;background:var(--bg);border:1.5px solid ${idx === 0 ? 'var(--marigold-dark)' : 'var(--line)'}">
                      <div style="display:flex;align-items:center;gap:8px;min-width:0">
                        <b class="num" style="width:20px">${idx === 0 ? corpIcon('crown', 15) : `#${idx + 1}`}</b>
                        ${mascotImg(tMeta, 'idle', 26)}
                        <div style="min-width:0">
                          <b style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(m.name)}</b>
                          <small style="color:var(--ink-soft);font-size:11px">${escapeHtml(m.state)}</small>
                        </div>
                      </div>
                      <b class="num" style="color:var(--indigo);font-size:14px">${m.score.toLocaleString()}</b>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : '<p style="color:var(--ink-mut);font-size:13px">MVP leaderboard updates live once missions begin…</p>'}
          </section>

          <section class="card">
            <h3 style="font-size:19px;margin-bottom:10px">Role Composition</h3>
            ${content.roles.map((r) => {
              const cnt = a.rolesMap[r] || 0;
              const pct = totalP ? Math.round((cnt / totalP) * 100) : 0;
              return `
                <div style="margin-bottom:10px">
                  <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:3px">
                    <span>${escapeHtml(r)}</span>
                    <span class="num">${cnt} (${pct}%)</span>
                  </div>
                  <div style="height:8px;background:var(--line);border-radius:99px;overflow:hidden">
                    <div style="height:100%;width:${pct}%;background:var(--indigo)"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </section>

          <section class="card">
            <h3 style="font-size:19px;margin-bottom:10px">Live Session Event Stream</h3>
            <div style="display:grid;gap:8px;max-height:420px;overflow-y:auto">
              ${a.events.map((ev) => {
                const dt = new Date(ev.created_at * 1000).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
                const p = ev.payload || {};
                const teamName = typeof p.team === 'number' ? content.teams[p.team]?.name : '';
                let desc = JSON.stringify(p);
                if (ev.kind === 'room_created') desc = `Room ${p.code} opened (${p.games ?? 5} games · ${p.timing_mode || 'moderator'} timing)`;
                else if (ev.kind === 'join') desc = `${p.name} (${p.state} · ${p.role}) joined ${teamName}`;
                else if (ev.kind === 'simulate_bots') desc = `Added ${p.count} simulated delegates across mixed squads`;
                else if (ev.kind === 'countdown') desc = `Synchronised countdown started for Arcade Rush`;
                else if (ev.kind === 'question') desc = `Mission ${(p.q_idx ?? 0) + 1} opened`;
                else if (ev.kind === 'answer') desc = `${p.name} (${teamName}) completed M${(p.q_idx ?? 0) + 1}${p.clean ? ' ★ Clean Sweep!' : ''}`;
                else if (ev.kind === 'reveal') desc = `Revealed M${(p.q_idx ?? 0) + 1} & updated team race`;
                else if (ev.kind === 'podium') desc = `Round 1 Winners celebrated — awaiting Round 2`;
                else if (ev.kind === 'round2_started' || ev.kind === 'round_transition') desc = `Round 2 (${p.cases ? `${p.cases} cases` : p.title || 'Suryapur Mystery'}) started`;
                else if (ev.kind === 'r2_case') desc = `Opened District Case #${(p.case_pos ?? 0) + 1}: ${p.title || ''}`;
                else if (ev.kind === 'r2_clue') desc = `${p.name} shared Clue #${(p.clue_idx ?? 0) + 1} to Squad Board`;
                else if (ev.kind === 'r2_answer') desc = `${p.name} diagnosed Case (${p.correct ? '✓ Correct' : 'Recorded'})`;
                else if (ev.kind === 'r2_reveal') desc = `Verified Root Cause for Case #${(p.case_pos ?? 0) + 1}`;
                else if (ev.kind === 'finale') desc = `Grand National Championship Finale crowned!`;
                return `
                  <div style="padding:8px 10px;border-radius:12px;background:var(--bg);border:1.5px solid var(--line);font-size:13px">
                    <div style="display:flex;justify-content:space-between;font-weight:700">
                      <span style="color:var(--indigo);text-transform:uppercase">${escapeHtml(ev.kind.replace('_', ' '))}</span>
                      <span class="num" style="color:var(--ink-mut)">${dt}</span>
                    </div>
                    <div style="color:var(--ink-soft);font-size:12px;margin-top:2px">${escapeHtml(desc)}</div>
                  </div>
                `;
              }).join('') || '<p style="color:var(--ink-mut);font-size:14px">Waiting for live events…</p>'}
            </div>
          </section>
        </aside>
      </div>
    </main>
  `;
}
