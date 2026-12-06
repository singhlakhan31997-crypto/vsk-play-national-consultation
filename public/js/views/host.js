import { topBar, mascotImg } from '../components.js';
import { escapeHtml } from '../fx.js';

/**
 * 3. Moderator Control Centre (`view=host`).
 */
export function renderHostDesk({ content, hostKey, lanInfo, soundEnabled }) {
  return `
    ${topBar({ content, soundEnabled, rightSlot: `<a class="btn btn-ghost btn-sm" href="/">Participant Entrance</a>` })}
    <main class="console-wrap">
      <div class="console-grid">
        <section class="card pop-in">
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">Moderator Control Centre</span>
          <h1 style="font-size:34px;margin:4px 0 8px">Launch a National Session</h1>
          <p style="color:var(--ink-soft);margin:0 0 18px">Create an authoritative multiplayer room with 5 tactile interactive VSK missions synced across Phones, LED, and Live Analytics.</p>

          <form id="host-create-form">
            <label class="field-label">
              Moderator Key (printed in server terminal or VSK_HOST_KEY)
              <input id="host-key-input" type="password" class="input" value="${escapeHtml(hostKey)}" placeholder="Enter moderator key" required>
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
              <label class="field-label">
                Time per Interactive Mission
                <select id="host-dur" class="select">
                  <option value="25">25 seconds (Fast Arcade)</option>
                  <option value="35" selected>35 seconds (Recommended)</option>
                  <option value="45">45 seconds (Conclave Pace)</option>
                  <option value="60">60 seconds (Relaxed)</option>
                </select>
              </label>
              <label class="field-label">
                Auto-Advance Phases
                <select id="host-auto" class="select">
                  <option value="1" selected>ON (Auto-transition rounds)</option>
                  <option value="0">OFF (Manual pacing)</option>
                </select>
              </label>
              <label class="field-label">
                Team Allocation Mode
                <select id="host-team-mode" class="select">
                  <option value="mixed" selected>Mixed State/UT Squads (Recommended)</option>
                  <option value="state_cluster">Same State Together (Clustered)</option>
                </select>
              </label>
              <label class="field-label">
                Early Auto-Reveal Threshold
                <select id="host-threshold" class="select">
                  <option value="100" selected>Wait for 100% Active or Timer</option>
                  <option value="85">85% Done (Best for 200+ Hall)</option>
                  <option value="0">Full Timer / Manual Reveal Only</option>
                </select>
              </label>
            </div>
            <button type="submit" class="btn btn-sun btn-lg">Create Live Room →</button>
          </form>

          <hr style="border:0;border-top:2px solid var(--line);margin:20px 0">
          <form id="host-recover-form" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
            <label class="field-label" style="margin:0;flex:1;min-width:170px">
              Recover Existing Room Code
              <input id="host-recover-code" class="input" maxlength="6" placeholder="A4F91C" style="text-transform:uppercase">
            </label>
            <button type="submit" class="btn btn-ghost">Open Room</button>
          </form>
        </section>

        <aside class="card" style="background:var(--ivory)">
          <img src="/assets/env/arrival_plaza.webp" alt="Arrival Plaza" style="border-radius:16px;border:2px solid var(--line);margin-bottom:14px">
          <h3 style="font-size:20px;margin-bottom:8px">Venue Network Readiness</h3>
          <p style="font-size:14px;color:var(--ink-soft);margin:0 0 10px">Open the Moderator Desk at a hostname/IP reachable by participant phones so the QR points directly to this server.</p>
          ${lanInfo?.lanIps?.length ? `<div style="background:#FFF;border:2px solid var(--line);border-radius:12px;padding:10px;font-size:13px"><b>Detected LAN Address:</b><br><code>http://${escapeHtml(lanInfo.lanIps[0])}:${lanInfo.port}/?view=host</code></div>` : ''}
        </aside>
      </div>
    </main>
  `;
}

export function renderHostRoom({ snap, content, timeLeft, connected, soundEnabled, lanInfo }) {
  const cfg = snap.config;
  const q = snap.question;
  const roundMeta = content.rounds[cfg.round] || content.rounds[0];
  const joinUrl = `${location.origin}/?room=${snap.code}`;
  const ledUrl = `/?view=led&room=${encodeURIComponent(snap.code)}`;
  const analyticsUrl = `/?view=analytics&room=${encodeURIComponent(snap.code)}`;
  const mobileUrl = `/?room=${encodeURIComponent(snap.code)}`;

  const phaseLabel = cfg.round === 0
    ? 'Live Lobby (QR Join Open)'
    : cfg.round === 1
      ? `${q.title} · Mission ${cfg.q_idx + 1}/${snap.totalQuestions} (${cfg.phase.toUpperCase()})`
      : 'Round 2 · The Suryapur Mystery';

  return `
    ${topBar({ content, code: snap.code, connected, soundEnabled, rightSlot: `<span class="pill" style="background:var(--ivory)">Moderator Desk</span>` })}
    <main class="console-wrap">
      <div class="kpi-strip">
        <div class="kpi-card"><small>Participants</small><b class="num">${snap.stats.totalPlayers}</b></div>
        <div class="kpi-card"><small>States / UTs</small><b class="num">${snap.stats.uniqueStates} / 36</b></div>
        <div class="kpi-card"><small>Completed Mission</small><b class="num">${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers}</b></div>
        <div class="kpi-card"><small>Stage Clock</small><b class="num" id="host-timer">${cfg.paused ? 'PAUSED' : cfg.phase_end ? `${Math.ceil(Math.max(0, timeLeft))}s` : 'READY'}</b></div>
      </div>

      <div class="console-grid">
        <section class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
            <div>
              <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">${escapeHtml(roundMeta.title)}</span>
              <h2 style="font-size:26px">${escapeHtml(phaseLabel)}</h2>
            </div>
            <button type="button" class="btn btn-sm ${cfg.auto_advance ? 'btn-mint' : 'btn-ghost'}" data-host-act="toggle_auto">
              Auto-Advance: ${cfg.auto_advance ? 'ON' : 'OFF'}
            </button>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px">
            ${cfg.round === 0 ? `
              <button type="button" class="btn btn-sun" data-host-act="start">🚀 Launch Arcade Rush (3-2-1 Sync)</button>
            ` : `
              <button type="button" class="btn ${cfg.paused ? 'btn-mint' : 'btn-ghost'}" data-host-act="${cfg.paused ? 'resume' : 'pause'}">${cfg.paused ? '▶ Resume Timer' : '⏸ Pause Timer'}</button>
              <button type="button" class="btn btn-ghost" data-host-act="extend">+15s Extend</button>
              ${cfg.phase === 'question' ? `<button type="button" class="btn btn-coral" data-host-act="reveal">👁 Reveal Now</button>` : ''}
              <button type="button" class="btn" data-host-act="next">⏭ Next Step</button>
              <button type="button" class="btn btn-ghost" data-host-act="back">← Back</button>
            `}
          </div>

          <div style="background:var(--ivory);border:2px solid var(--line);border-radius:16px;padding:14px;margin-bottom:16px;display:grid;gap:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <b style="display:block;font-size:15px">Room Rules &amp; Situation Config</b>
                <small style="color:var(--ink-soft)">Team Score = Squad Average (with Timeout Partial Credit) + 50 Full-Squad Synergy.</small>
              </div>
              <button type="button" class="btn btn-sm btn-ghost" data-host-act="simulate_bots">🤖 Add 12 Sim Players</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
              <label class="field-label" style="margin:0;font-size:12px">
                Team Allocation
                <select id="cfg-team-mode" class="select" style="min-height:38px;padding:6px 10px;font-size:13px">
                  <option value="mixed" ${cfg.team_mode !== 'state_cluster' ? 'selected' : ''}>Mixed States</option>
                  <option value="state_cluster" ${cfg.team_mode === 'state_cluster' ? 'selected' : ''}>Same State Together</option>
                </select>
              </label>
              <label class="field-label" style="margin:0;font-size:12px">
                Mission Timer
                <select id="cfg-q-dur" class="select" style="min-height:38px;padding:6px 10px;font-size:13px">
                  ${[25, 35, 45, 60].map((s) => `<option value="${s}" ${cfg.q_duration === s ? 'selected' : ''}>${s}s</option>`).join('')}
                </select>
              </label>
              <label class="field-label" style="margin:0;font-size:12px">
                Reveal Rule
                <select id="cfg-thresh" class="select" style="min-height:38px;padding:6px 10px;font-size:13px">
                  <option value="100" ${cfg.reveal_threshold === 100 ? 'selected' : ''}>100% / Timer</option>
                  <option value="85" ${cfg.reveal_threshold === 85 ? 'selected' : ''}>85% (Large Hall)</option>
                  <option value="0" ${cfg.reveal_threshold === 0 ? 'selected' : ''}>Full Timer Only</option>
                </select>
              </label>
            </div>
          </div>

          ${cfg.round === 1 ? `
            <div style="background:#F4F7FF;border:2px solid var(--line);border-radius:16px;padding:14px;margin-bottom:16px">
              <span style="font-size:11px;font-weight:800;text-transform:uppercase;color:var(--indigo)">Active Mission · ${escapeHtml(q.type.toUpperCase())}</span>
              <h3 style="font-size:19px;margin:4px 0">${escapeHtml(q.title)} — ${escapeHtml(q.prompt)}</h3>
              <p style="margin:0;font-size:14px;font-weight:700;color:var(--mint-dark)">Key Insight: ${escapeHtml(q.insight)}</p>
            </div>
          ` : ''}

          <h3 style="font-size:18px;margin-bottom:8px">Live Squad Standings</h3>
          <table class="data-table">
            <thead>
              <tr><th>Rank</th><th>Squad</th><th>Members</th><th>States</th><th>Progress</th><th>Score</th></tr>
            </thead>
            <tbody>
              ${snap.leaderboard.map((t) => {
                const meta = content.teams[t.teamIndex];
                return `
                  <tr>
                    <td class="num"><b>#${t.rank}</b></td>
                    <td><span style="display:inline-flex;align-items:center;gap:8px">${mascotImg(meta, 'idle', 28)} <b>${escapeHtml(meta.name)}</b></span></td>
                    <td class="num">${t.memberCount}</td>
                    <td class="num">${t.uniqueStates}</td>
                    <td class="num">${t.submittedNow}/${t.memberCount} (${t.liveProgressPct}%)</td>
                    <td class="num"><b>${t.score.toLocaleString()}</b></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>

          <div style="margin-top:18px;padding-top:14px;border-top:2px solid var(--line);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${['json', 'csv', 'xlsx', 'pdf'].map((f) => `<button type="button" class="btn btn-ghost btn-sm" data-export="${f}">⬇ ${f.toUpperCase()}</button>`).join('')}
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <input id="reset-confirm" class="input" style="width:130px;min-height:38px;padding:6px 10px" placeholder="Code ${escapeHtml(snap.code)}">
              <button type="button" class="btn btn-coral btn-sm" id="reset-room-btn">Reset Room</button>
            </div>
          </div>
        </section>

        <aside class="card" style="text-align:center">
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase">Connected Interfaces</span>
          <div style="width:170px;margin:12px auto;padding:8px;background:#FFF;border:2.5px solid var(--ink);border-radius:16px">
            <img src="/api/${encodeURIComponent(snap.code)}/qr" alt="Room QR">
          </div>
          <div class="led-code-big num" style="font-size:32px;display:inline-block;margin-bottom:8px">${escapeHtml(snap.code)}</div>
          <p style="font-size:12px;color:var(--ink-soft);word-break:break-all;margin:0 0 14px">${escapeHtml(joinUrl)}</p>

          <div style="display:grid;gap:10px">
            <a class="btn btn-sun" target="_blank" rel="noopener" href="${ledUrl}">📺 Open Auditorium LED ↗</a>
            <a class="btn btn-mint" target="_blank" rel="noopener" href="${analyticsUrl}">📊 Open Live Analytics ↗</a>
            <a class="btn btn-ghost" target="_blank" rel="noopener" href="${mobileUrl}">📱 Open Mobile Player ↗</a>
          </div>

          ${lanInfo?.lanIps?.length ? `<p style="font-size:12px;color:var(--ink-soft);margin-top:12px">LAN Wi-Fi URL: <code>http://${escapeHtml(lanInfo.lanIps[0])}:${lanInfo.port}/?room=${escapeHtml(snap.code)}</code></p>` : ''}
        </aside>
      </div>
    </main>
  `;
}

export function bindHost(root, ctx) {
  const createForm = root.querySelector('#host-create-form');
  if (createForm) {
    createForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const k = root.querySelector('#host-key-input').value.trim();
      const qDuration = Number(root.querySelector('#host-dur').value);
      const autoAdvance = root.querySelector('#host-auto').value === '1';
      const teamMode = root.querySelector('#host-team-mode')?.value || 'mixed';
      const revealThreshold = Number(root.querySelector('#host-threshold')?.value ?? 100);
      await ctx.createRoom({ hostKey: k, qDuration, autoAdvance, teamMode, revealThreshold });
    });
  }
  const applyCfg = () => {
    const teamMode = root.querySelector('#cfg-team-mode')?.value;
    const qDuration = Number(root.querySelector('#cfg-q-dur')?.value);
    const revealThreshold = Number(root.querySelector('#cfg-thresh')?.value);
    if (teamMode) ctx.hostAction('set_config', { teamMode, qDuration, revealThreshold });
  };
  ['#cfg-team-mode', '#cfg-q-dur', '#cfg-thresh'].forEach((sel) => {
    root.querySelector(sel)?.addEventListener('change', applyCfg);
  });
  const recForm = root.querySelector('#host-recover-form');
  if (recForm) {
    recForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const k = root.querySelector('#host-key-input').value.trim();
      const code = root.querySelector('#host-recover-code').value.trim().toUpperCase();
      if (!/^[A-F0-9]{6}$/.test(code)) {
        alert('Enter the 6-character room code.');
        return;
      }
      sessionStorage.setItem('vsk-host-key', k);
      location.href = `/?view=host&room=${encodeURIComponent(code)}`;
    });
  }
  root.querySelectorAll('[data-host-act]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.hostAction(btn.dataset.hostAct));
  });
  root.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.exportFile(btn.dataset.export));
  });
  const resetBtn = root.querySelector('#reset-room-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const confirm = root.querySelector('#reset-confirm').value.trim().toUpperCase();
      ctx.hostAction('reset', { confirm });
    });
  }
}
