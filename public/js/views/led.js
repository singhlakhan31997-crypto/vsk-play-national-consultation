import { spriteAnim, mascotImg, countdownOverlay, raceTrack } from '../components.js';
import { escapeHtml } from '../fx.js';

/**
 * 2. Auditorium LED Presentation (`view=led`).
 * Showcases live Lobby QR + Stickers, 5 Interactive Mini-Game Missions,
 * Squad Live Progress, Reveal Takeaways, Animated Mascot Race, and Round 2.
 */
function renderLedMissionPreview(q) {
  if (q.type === 'sort2' || q.type === 'sort3') {
    return `
      <div style="display:grid;grid-template-columns:repeat(${q.zones.length},1fr);gap:12px;margin-top:14px">
        ${q.zones.map((z) => `
          <div style="background:${z.bg};border:3px dashed ${z.border};border-radius:18px;padding:14px;text-align:center">
            <b style="display:block;font-family:var(--font-display);font-size:20px">${escapeHtml(z.label)}</b>
            <small style="color:var(--ink-soft);font-weight:700">${escapeHtml(z.sub)}</small>
          </div>
        `).join('')}
      </div>
    `;
  }
  if (q.type === 'lasso') {
    return `
      <div style="margin-top:12px;background:#F4F7FF;border:2.5px solid var(--line);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:block;font-size:17px">${escapeHtml(q.radarTitle || 'District Survey Radar')}</b>
          <small style="color:var(--ink-soft);font-weight:600">Phones are circling the hidden ${escapeHtml(q.targetHint || 'cluster')} while avoiding decoys.</small>
        </div>
        <span class="pill" style="background:#FFE7E2;border-color:var(--terracotta-dark);color:var(--terracotta-dark)">Draw Loop</span>
      </div>
    `;
  }
  if (q.type === 'catcher') {
    return `
      <div style="margin-top:12px;background:#EEF4FF;border:2.5px solid var(--indigo);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:block;font-size:17px">🧺 Arcade Packet Catcher (${(q.items || []).length} Packets)</b>
          <small style="color:var(--ink-soft);font-weight:600">Delegates slide their mascot shield on phones — catch safe aggregates, dodge DPDP leaks!</small>
        </div>
        <span class="pill" style="background:#FFF2CE;border-color:var(--marigold-dark);color:var(--marigold-dark)">Live Arcade</span>
      </div>
    `;
  }
  if (q.type === 'runner') {
    return `
      <div style="margin-top:12px;background:#243047;color:#FFF;border:2.5px solid var(--indigo);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:block;font-size:17px">🏃 3-Lane Vidya Dash (${(q.waves || []).length} Checkpoints)</b>
          <small style="color:#CFD9FF;font-weight:600">Swiping across highway lanes to dash through DPDP-compliant portals!</small>
        </div>
        <span class="pill" style="background:#DCF8EF;border-color:var(--mint-dark);color:var(--mint-dark)">3-Lane Run</span>
      </div>
    `;
  }
  if (q.type === 'whack') {
    const threats = (q.items || []).filter((x) => x.target === 'THREAT').length;
    return `
      <div style="margin-top:12px;background:#FFE7E2;border:2.5px solid var(--terracotta-dark);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:block;font-size:17px">💥 Breach Buster Reflex (${threats} Active Threats)</b>
          <small style="color:var(--ink-soft);font-weight:600">Phones smash incoming DPDP leaks &amp; phishing traps across 6 Vidya Valley ports!</small>
        </div>
        <span class="pill" style="background:#FFF;border-color:var(--terracotta-dark);color:var(--terracotta-dark)">Reflex Smash</span>
      </div>
    `;
  }
  if (q.type === 'wire') {
    return `
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px">
        ${q.nodes.map((n) => `
          <span class="pill" style="border-color:${n.color};background:#FFFFFF;font-size:13px">🔌 ${escapeHtml(n.pillar)}</span>
        `).join('')}
      </div>
    `;
  }
  if (q.type === 'order') {
    return `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:14px">
        ${['1. School', '2. Block', '3. District', '4. State', '5. National'].map((s, i) => `
          <span class="pill" style="font-size:13px;background:var(--ivory)">${s}</span>${i < 4 ? '<span style="font-weight:800;color:var(--indigo)">→</span>' : ''}
        `).join('')}
      </div>
    `;
  }
  return '';
}

function renderLedRevealSummary(q) {
  if (q.type === 'sort2' || q.type === 'sort3') {
    return `
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px">
        ${q.items.map((it) => {
          const z = q.zones.find((zn) => zn.key === it.target);
          return `
            <div style="background:${z.bg};border:2px solid ${z.border};border-radius:12px;padding:8px 10px;font-size:13px">
              <b style="display:block">${escapeHtml(it.text)}</b>
              <small style="color:${z.border};font-weight:800">→ ${escapeHtml(z.label)}</small>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
  if (q.type === 'lasso' && q.map) {
    return `
      <div style="margin-top:10px">
        <svg viewBox="0 0 ${q.map.width} ${q.map.height}" style="width:100%;max-height:210px;background:#F4F7FF;border:2.5px solid var(--ink);border-radius:16px">
          ${q.map.cx ? `<circle cx="${q.map.cx}" cy="${q.map.cy}" r="58" fill="rgba(244,124,104,0.18)" stroke="#BD4533" stroke-width="4" stroke-dasharray="8 6"/>` : ''}
          ${q.map.points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.cluster ? 8 : 6}" fill="${p.low ? '#F47C68' : '#26B88F'}" stroke="#243047" stroke-width="1.5"/>`).join('')}
        </svg>
      </div>
    `;
  }
  if (q.type === 'wire') {
    return `
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px">
        ${q.nodes.map((n) => `
          <div style="background:#F4F7FF;border:2px solid ${n.color};border-radius:12px;padding:8px 10px;font-size:13px">
            <b style="color:var(--indigo)">${escapeHtml(n.pillar)}</b>
            <small style="display:block;color:var(--ink-soft);font-weight:600">→ ${escapeHtml(n.question)}</small>
          </div>
        `).join('')}
      </div>
    `;
  }
  if (q.type === 'order') {
    return `
      <div style="display:grid;gap:6px;margin-top:10px">
        ${q.steps.map((s, idx) => `
          <div style="display:flex;align-items:center;gap:10px;background:#DCF8EF;border:2px solid var(--mint-dark);border-radius:11px;padding:6px 10px;font-size:13px;font-weight:700">
            <span style="width:22px;height:22px;border-radius:50%;background:var(--mint-dark);color:#FFF;display:grid;place-items:center;font-size:12px">${idx + 1}</span>
            <span>${escapeHtml(s.label)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }
  if (q.type === 'catcher' || q.type === 'whack') {
    return `
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px">
        ${(q.items || []).slice(0, 6).map((it) => {
          const good = it.target === 'GOOD' || it.target === 'SAFE';
          return `
            <div style="background:${good ? '#DCF8EF' : '#FFE7E2'};border:2px solid ${good ? '#137D5F' : '#BD4533'};border-radius:12px;padding:7px 10px;font-size:13px">
              <b style="display:block">${escapeHtml(it.text)}</b>
              <small style="color:${good ? '#137D5F' : '#BD4533'};font-weight:800">${good ? '✓ Safe' : '⛔ Block / Dodge'}</small>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
  if (q.type === 'runner') {
    return `
      <div style="display:grid;gap:6px;margin-top:10px">
        ${(q.waves || []).map((w, idx) => `
          <div style="background:#F4F7FF;border:2px solid var(--indigo);border-radius:11px;padding:6px 10px;font-size:13px">
            <b style="color:var(--indigo)">Q${idx + 1}:</b> ${escapeHtml(w.q)}
            <span style="display:inline-block;margin-left:6px;color:var(--mint-dark);font-weight:800">→ ${escapeHtml(w.lanes[w.correct])}</span>
          </div>
        `).join('')}
      </div>
    `;
  }
  return '';
}

export function renderLed({ snap, content, timeLeft, connected, soundEnabled }) {
  const cfg = snap.config;
  const roundMeta = content.rounds[cfg.round] || content.rounds[0];
  const joinUrl = `${location.origin}/?room=${snap.code}`;

  if (cfg.round === 1 && cfg.phase === 'countdown') {
    return `${countdownOverlay(timeLeft, content.teams)}`;
  }

  let stageHtml = '';

  if (cfg.round === 0 || cfg.phase === 'lobby') {
    const modeTag = cfg.team_mode === 'state_cluster' ? 'State-Clustered Squads' : 'Mixed State/UT Squads';
    const roll = snap.statesRollCall || [];
    stageHtml = `
      <div class="led-lobby-grid">
        <div class="led-world-card">
          <img class="led-env-bg" src="/assets/env/arrival_plaza.webp" alt="">
          <div style="position:relative;z-index:2;display:flex;justify-content:space-between;align-items:flex-end;gap:12px">
            <div>
              <span class="kicker-pill">Arrival Plaza · ${modeTag}</span>
              <h1 style="font-size:clamp(30px,3.2vw,44px);margin-top:6px">Hello, India!</h1>
            </div>
            <div class="led-pill num">🌍 ${snap.stats.uniqueStates} / 36 States &amp; UTs</div>
          </div>

          <div class="led-teams-grid">
            ${snap.teams.map((t) => {
              const meta = content.teams[t.teamIndex];
              return `
                <div class="led-team-tent" style="--team-dark:${meta.dark};background:linear-gradient(175deg, ${meta.soft} 0%, #FFFFFF 48%)">
                  <div class="led-team-head">
                    ${spriteAnim(meta, 52)}
                    <div style="min-width:0">
                      <b style="display:block;font-family:var(--font-display);font-size:17px">${escapeHtml(meta.name)}</b>
                      <small class="num" style="color:var(--ink-soft);font-weight:700">${t.memberCount} Joined · ${t.uniqueStates} States</small>
                    </div>
                  </div>
                  <div class="led-state-chips">
                    ${t.latestJoin
                      ? `<span class="state-tag" style="background:${meta.soft};border-color:${meta.dark}">✨ ${escapeHtml(t.latestJoin.name)} · ${escapeHtml(t.latestJoin.state)}</span>`
                      : `<span style="font-size:12px;color:var(--ink-mut);font-weight:600">Waiting for first delegate…</span>`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div style="position:relative;z-index:2;margin-top:12px;background:rgba(19,27,51,0.78);border:2px solid rgba(255,255,255,0.18);border-radius:18px;padding:10px 14px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12px;font-weight:800;color:#CFD9FF;text-transform:uppercase;letter-spacing:.06em">
              <span>All-India Roll Call (Unique States &amp; UTs)</span>
              <span class="num">${roll.length} / 36 Active</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;max-height:66px;overflow:hidden">
              ${roll.slice(0, 18).map((r) => `
                <span class="state-tag" style="background:#E5FBF3;border-color:var(--mint-dark)">${escapeHtml(r.state)} <b class="num" style="color:var(--mint-dark)">· ${r.count}</b></span>
              `).join('') || `<span style="font-size:13px;color:#B7C4EB">States &amp; UTs will light up here as delegates scan the QR code…</span>`}
              ${roll.length > 18 ? `<span class="state-tag" style="background:var(--marigold)">+${roll.length - 18} more States</span>` : ''}
            </div>
          </div>

          <div class="sticker-stage" id="led-sticker-stage"></div>
        </div>

        <div class="led-qr-card">
          <span style="font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--indigo)">📱 Scan on Your Phone to Join</span>
          <div class="led-qr-box">
            <img src="/api/${encodeURIComponent(snap.code)}/qr" alt="Join QR Code">
          </div>
          <div class="led-code-big num">${escapeHtml(snap.code)}</div>
          <p style="margin:0;font-weight:700;font-size:15px;color:var(--ink-soft);word-break:break-all">${escapeHtml(joinUrl)}</p>
          <div style="display:flex;gap:12px;align-items:center;background:var(--bg);padding:10px 16px;border-radius:14px;border:2px solid var(--line);width:100%;justify-content:center">
            <b class="num" style="font-family:var(--font-display);font-size:28px;color:var(--indigo)">${snap.stats.totalPlayers}</b>
            <span style="font-weight:700;font-size:14px;color:var(--ink-soft)">Delegates Connected</span>
          </div>
        </div>
      </div>
    `;
  } else if (cfg.round === 1 && cfg.phase === 'question') {
    const q = snap.question;
    const hostMascot = content.teams[q.teamIndex] || content.teams[0];
    const totalP = Math.max(1, snap.stats.totalPlayers);
    const subPct = Math.round((snap.stats.submittedCurrent / totalP) * 100);
    const urgent = timeLeft <= 5 && !cfg.paused;

    stageHtml = `
      <div class="led-rush-grid">
        <div class="led-q-card">
          <img class="led-env-bg" src="/assets/env/discovery_lab.webp" alt="" style="opacity:0.12">
          <div style="position:relative;z-index:2">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:14px">
              <span class="pill" style="background:var(--ivory);border-color:var(--marigold-dark)">
                Mission ${q.index + 1} of ${snap.totalQuestions} · ${escapeHtml(q.title)}
              </span>
              <div class="led-timer-circle num ${urgent ? 'urgent' : ''}" id="led-timer">
                ${cfg.paused ? '⏸' : Math.ceil(Math.max(0, timeLeft))}
              </div>
            </div>
            <h1 style="font-size:clamp(26px,2.9vw,40px)">${escapeHtml(q.prompt)}</h1>
            <p style="font-size:16px;font-weight:700;color:var(--ink-soft);margin:0">${escapeHtml(q.subtitle)}</p>
            ${renderLedMissionPreview(q)}
          </div>

          <div style="position:relative;z-index:2;display:flex;align-items:center;gap:18px;background:var(--bg);padding:14px 18px;border-radius:20px;border:2.5px solid var(--line);margin-top:16px">
            ${spriteAnim(hostMascot, 76)}
            <div style="flex:1">
              <div style="display:flex;justify-content:space-between;font-weight:800;font-size:16px;margin-bottom:6px">
                <span>Missions Completed</span>
                <span class="num">${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} (${subPct}%)</span>
              </div>
              <div class="rush-timer-bar" style="height:18px">
                <div class="rush-timer-fill" style="width:${subPct}%;background:linear-gradient(90deg, var(--indigo), var(--mint))"></div>
              </div>
              <small style="color:var(--ink-soft);font-weight:600;display:block;margin-top:6px">Play interactively on your phone — 0-mistake clean sweeps earn +150 bonus!</small>
            </div>
          </div>
        </div>

        <div class="race-board" style="justify-content:flex-start;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3 style="font-size:21px">⚡ Live Squad &amp; Player Tracker</h3>
            <span style="font-size:12px;font-weight:700;color:var(--ink-soft)">Squad Avg + Synergy</span>
          </div>
          <div style="display:grid;gap:8px;flex:1;align-content:space-evenly">
            ${snap.teams.map((t) => {
              const meta = content.teams[t.teamIndex];
              const pct = t.liveProgressPct || 0;
              const allIn = t.memberCount > 0 && t.submittedNow >= t.memberCount;
              const showChips = snap.stats.totalPlayers <= 42 && t.rosterSample?.length;
              return `
                <div style="padding:8px 12px;border-radius:16px;border:2px solid ${allIn ? 'var(--mint-dark)' : 'var(--line)'};background:${allIn ? '#E5FBF3' : 'var(--bg)'}">
                  <div style="display:grid;grid-template-columns:42px 150px 1fr 56px;align-items:center;gap:10px">
                    <div style="text-align:center">${mascotImg(meta, allIn ? 'celebrate' : 'think', 38)}</div>
                    <div>
                      <b style="display:block;font-size:14px">${escapeHtml(meta.name)}</b>
                      <small class="num" style="color:var(--ink-soft);font-weight:700">✓ ${t.submittedNow} · ⏳ ${t.playingNow || 0} · ${t.memberCount} tot</small>
                    </div>
                    <div class="race-track-rail" style="height:22px;overflow:hidden">
                      <div class="race-track-fill" style="width:${pct}%;min-width:${pct ? '12px' : '0'};background:${meta.color};border-right:${pct ? `2px solid ${meta.dark}` : 'none'}"></div>
                    </div>
                    <div style="text-align:right;font-weight:800" class="num">${pct}%</div>
                  </div>
                  ${showChips ? `
                    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;padding-left:52px">
                      ${t.rosterSample.slice(0, 4).map((m) => `
                        <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:#FFF;border:1.5px solid ${m.finished ? 'var(--mint-dark)' : m.done ? 'var(--indigo)' : 'var(--line)'};color:${m.finished ? 'var(--mint-dark)' : 'var(--ink-soft)'}">
                          ${m.finished ? '✓' : m.done ? `⏳${m.done}/${m.total}` : '•'} ${escapeHtml(m.name.split(' ')[0])}
                        </span>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  } else if (cfg.round === 1 && cfg.phase === 'reveal') {
    const q = snap.question;
    const rev = snap.reveal || {};

    stageHtml = `
      <div class="led-rush-grid">
        <div class="led-q-card">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="pill" style="background:#E3F9F1;border-color:var(--mint-dark);color:var(--mint-dark)">Mission ${q.index + 1}/${snap.totalQuestions} · ${escapeHtml(q.title)}</span>
              ${cfg.auto_advance ? `<span class="pill num" id="led-timer">Next in ${Math.max(1, Math.ceil(timeLeft))}s</span>` : ''}
            </div>
            <h2 style="font-size:clamp(20px,2.1vw,28px);margin:10px 0 6px">${escapeHtml(q.insight)}</h2>
            ${renderLedRevealSummary(q)}
          </div>

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px">
            <div style="background:var(--bg);border:2px solid var(--line);border-radius:14px;padding:10px;text-align:center">
              <b class="num" style="font-family:var(--font-display);font-size:22px;color:var(--mint-dark)">${rev.fullCount ?? 0} Full${rev.partialCount ? ` · ${rev.partialCount} Part` : ''}</b>
              <small style="display:block;font-weight:700;color:var(--ink-soft)">${rev.missedCount ? `${rev.missedCount} Missed` : 'Room Completion'}</small>
            </div>
            <div style="background:var(--bg);border:2px solid var(--line);border-radius:14px;padding:10px;text-align:center">
              <b class="num" style="font-family:var(--font-display);font-size:24px;color:var(--mint-dark)">${rev.cleanRatePct ?? 0}%</b>
              <small style="display:block;font-weight:700;color:var(--ink-soft)">Clean Sweeps (0 Err)</small>
            </div>
            <div style="background:var(--bg);border:2px solid var(--line);border-radius:14px;padding:10px;text-align:center">
              <b class="num" style="font-family:var(--font-display);font-size:24px;color:var(--indigo)">${rev.avgTimeSec ?? '–'}s</b>
              <small style="display:block;font-weight:700;color:var(--ink-soft)">Avg Solve Time</small>
            </div>
          </div>
        </div>

        ${raceTrack(content.teams, snap.leaderboard, { showBreakdown: true })}
      </div>
    `;
  } else if (cfg.round === 1 && cfg.phase === 'podium') {
    const top3 = snap.leaderboard.slice(0, 3);
    const ordered = [top3[1], top3[0], top3[2]].filter(Boolean);
    stageHtml = `
      <div class="led-world-card" style="padding:26px;text-align:center;justify-content:space-around">
        <img class="led-env-bg" src="/assets/env/grand_finale.webp" alt="" style="opacity:0.3">
        <div style="position:relative;z-index:2">
          <span class="kicker-pill" style="background:var(--marigold);color:var(--ink);border-color:#FFF">VSK Arcade Rush Champions</span>
          <h1 style="font-size:clamp(34px,4.5vw,58px);margin:10px 0 18px">Vidya Valley Podium!</h1>

          <div class="podium-wrap">
            ${ordered.map((entry) => {
              const meta = content.teams[entry.teamIndex];
              const cls = entry.rank === 1 ? 'first' : entry.rank === 2 ? 'second' : 'third';
              const medal = entry.rank === 1 ? '🥇 1st Place' : entry.rank === 2 ? '🥈 2nd Place' : '🥉 3rd Place';
              return `
                <div class="podium-step ${cls} pop-in" style="border-color:${meta.dark}">
                  <b style="font-size:14px;color:${meta.dark}">${medal}</b>
                  <div style="display:flex;justify-content:center;margin:8px 0">${spriteAnim(meta, entry.rank === 1 ? 104 : 84, true)}</div>
                  <h3 style="font-size:24px">${escapeHtml(meta.name)}</h3>
                  <div class="num" style="font-family:var(--font-display);font-size:32px;font-weight:800;color:var(--indigo);margin:4px 0">${entry.score.toLocaleString()}</div>
                  <small style="color:var(--ink-soft);font-weight:700">${entry.uniqueStates} States · ${entry.avgAccuracyPct}% accuracy</small>
                </div>
              `;
            }).join('')}
          </div>

          <div style="margin-top:20px;display:inline-flex;align-items:center;gap:12px;background:#FFFFFF;color:var(--ink);padding:10px 22px;border-radius:99px;border:3px solid var(--ink);font-weight:800">
            ${cfg.auto_advance ? `<span>🚀 Next Round: <b>The Suryapur Mystery</b> starting in <span class="num" id="led-timer">${Math.max(1, Math.ceil(timeLeft))}s</span>…</span>` : '<span>Arcade Rush Complete — Ready for Round 2!</span>'}
          </div>
        </div>
      </div>
    `;
  } else {
    const sp = content.suryapurPreview;
    stageHtml = `
      <div class="led-world-card" style="padding:32px;justify-content:center">
        <img class="led-env-bg" src="/assets/env/suryapur_mystery.webp" alt="" style="opacity:0.25">
        <div style="position:relative;z-index:2;max-width:960px;margin:0 auto;text-align:center;background:rgba(19,27,51,0.72);backdrop-filter:blur(6px);padding:28px 32px;border-radius:28px;border:2px solid rgba(255,255,255,0.16)">
          <span class="kicker-pill" style="background:var(--terracotta);border-color:#FFF">Automatic Round Transition · Round 2</span>
          <h1 style="font-size:clamp(38px,5vw,64px);margin:12px 0">${escapeHtml(sp.title)}</h1>
          <p style="font-size:24px;font-weight:700;color:var(--marigold);margin:0 auto 14px">${escapeHtml(sp.headline)}</p>
          <p style="font-size:18px;color:#F0F4FF;max-width:60ch;margin:0 auto 24px">${escapeHtml(sp.summary)}</p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;max-width:680px;margin:0 auto 24px">
            ${sp.metrics.map((m) => `
              <div style="background:#FFFFFF;color:var(--ink);border-radius:20px;border:3px solid var(--ink);padding:16px">
                <b class="num" style="font-family:var(--font-display);font-size:38px;color:var(--indigo)">${escapeHtml(m.value)}</b>
                <span style="display:block;font-weight:700;font-size:13px;color:var(--ink-soft)">${escapeHtml(m.label)}</span>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:center;gap:14px">
            ${content.teams.map((t) => spriteAnim(t, 72)).join('')}
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="led-stage">
      <div class="led-topbar">
        <div class="led-brand">
          <img src="/assets/vsk_play_logo.webp" class="led-logo" alt="VSK PLAY">
          <span class="led-pill" style="font-size:14px;padding:6px 14px;color:#E6ECFF">${escapeHtml(roundMeta.title)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="led-pill"><span class="dot-live ${connected ? '' : 'off'}"></span> Room <b class="num">${escapeHtml(snap.code)}</b></div>
          <div class="led-pill num">👥 ${snap.stats.totalPlayers} · 🗺️ ${snap.stats.uniqueStates}/36</div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="fullscreen">⛶ Fullscreen</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${soundEnabled ? '🔊' : '🔇'}</button>
        </div>
      </div>
      <div class="led-main">${stageHtml}</div>
    </div>
  `;
}

export function spawnLedSticker(sticker) {
  const stage = document.getElementById('led-sticker-stage');
  if (!stage) return;
  const el = document.createElement('div');
  el.className = 'floating-sticker';
  const left = 10 + Math.random() * 78;
  el.style.left = `${left}%`;
  el.innerHTML = `<img src="${sticker.img}" alt="${escapeHtml(sticker.label)}"><span>${escapeHtml(sticker.playerName)} · ${escapeHtml(sticker.label)}</span>`;
  stage.appendChild(el);
  setTimeout(() => el.remove(), 3300);
}
