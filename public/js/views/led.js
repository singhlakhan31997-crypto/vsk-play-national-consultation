import { spriteAnim, mascotImg, countdownOverlay, raceTrack, corpIcon, arcadeHref } from '../components.js';
import { escapeHtml } from '../fx.js';
import { i18n } from '../i18n.js';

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
      <div style="margin-top:12px;background:#F8FAFC;border:2.5px solid var(--line);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:block;font-size:17px">${escapeHtml(q.radarTitle || 'District Survey Radar')}</b>
          <small style="color:var(--ink-soft);font-weight:600">Phones are circling the hidden ${escapeHtml(q.targetHint || 'cluster')} while avoiding decoys.</small>
        </div>
        <span class="pill" style="background:#FEE2E2;border-color:var(--terracotta-dark);color:var(--terracotta-dark)">Draw Loop</span>
      </div>
    `;
  }
  if (q.type === 'catcher') {
    return `
      <div style="margin-top:12px;background:#EFF6FF;border:2.5px solid var(--indigo);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:flex;align-items:center;gap:6px;font-size:17px">${corpIcon('shield', 18)} Arcade Packet Catcher (${(q.items || []).length} Packets)</b>
          <small style="color:var(--ink-soft);font-weight:600">Delegates slide their mascot shield on phones — catch safe aggregates, dodge DPDP leaks!</small>
        </div>
        <span class="pill" style="background:#FEF3C7;border-color:var(--marigold-dark);color:var(--marigold-dark)">Live Arcade</span>
      </div>
    `;
  }
  if (q.type === 'runner') {
    return `
      <div style="margin-top:12px;background:#0F172A;color:#FFF;border:2.5px solid var(--indigo);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:flex;align-items:center;gap:6px;font-size:17px">${corpIcon('bolt', 18)} 3-Lane Vidya Dash (${(q.waves || []).length} Checkpoints)</b>
          <small style="color:#CBD5E1;font-weight:600">Swiping across highway lanes to dash through DPDP-compliant portals!</small>
        </div>
        <span class="pill" style="background:#D1FAE5;border-color:var(--mint-dark);color:var(--mint-dark)">3-Lane Run</span>
      </div>
    `;
  }
  if (q.type === 'whack') {
    const threats = (q.items || []).filter((x) => x.target === 'THREAT').length;
    return `
      <div style="margin-top:12px;background:#FEE2E2;border:2.5px solid var(--terracotta-dark);border-radius:18px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:14px">
        <div>
          <b style="display:flex;align-items:center;gap:6px;font-size:17px">${corpIcon('shield', 18)} Breach Buster Reflex (${threats} Active Threats)</b>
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
  const joinUrl = `${location.origin}${arcadeHref(`?room=${encodeURIComponent(snap.code)}`)}`;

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
            <div class="led-pill num" style="display:inline-flex;align-items:center;gap:6px"><img src="/assets/icons/location.webp" alt="" style="width:20px;height:20px;object-fit:contain"> ${snap.stats.uniqueStates} / 36 States &amp; UTs</div>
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

          <div style="position:relative;z-index:2;margin-top:12px;background:rgba(19,27,51,0.78);border:2px solid rgba(255,255,255,0.18);border-radius:18px;padding:10px 14px;overflow:hidden">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12px;font-weight:800;color:#CFD9FF;text-transform:uppercase;letter-spacing:.06em">
              <span>All-India Roll Call (Unique States &amp; UTs)</span>
              <span class="num">${roll.length} / 36 Active</span>
            </div>
            ${roll.length > 12 ? `
              <div class="led-marquee">
                <div class="led-marquee-track">
                  ${[...roll, ...roll].map((r) => `
                    <span class="state-tag" style="background:#E5FBF3;border-color:var(--mint-dark);flex-shrink:0">${escapeHtml(r.state)} <b class="num" style="color:var(--mint-dark)">· ${r.count}</b></span>
                  `).join('')}
                </div>
              </div>
            ` : `
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${roll.map((r) => `
                  <span class="state-tag" style="background:#E5FBF3;border-color:var(--mint-dark)">${escapeHtml(r.state)} <b class="num" style="color:var(--mint-dark)">· ${r.count}</b></span>
                `).join('') || `<span style="font-size:13px;color:#B7C4EB">States &amp; UTs will light up here as delegates scan the QR code…</span>`}
              </div>
            `}
          </div>

          <div class="sticker-stage" id="led-sticker-stage"></div>
        </div>

        <div class="led-qr-card">
          <span style="font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--indigo);display:inline-flex;align-items:center;gap:6px"><img src="/assets/icons/qr.webp" alt="" style="width:20px;height:20px;object-fit:contain"> Scan on Your Phone to Join</span>
          <div class="led-qr-box">
            <img src="/api/${encodeURIComponent(snap.code)}/qr" alt="Join QR Code">
          </div>
          <div class="led-code-big num">${escapeHtml(snap.code)}</div>
          <p style="margin:0;font-weight:700;font-size:15px;color:var(--ink-soft);word-break:break-all">${escapeHtml(joinUrl)}</p>
          <div style="display:flex;gap:12px;align-items:center;background:var(--bg);padding:10px 16px;border-radius:14px;border:2px solid var(--line);width:100%;justify-content:center">
            <img src="/assets/icons/group.webp" alt="" style="width:26px;height:26px;object-fit:contain">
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
          ${(snap.recentFeed || []).length ? `
            <div class="led-feed-bar">
              <span>⚡ Live Highlights:</span>
              ${(snap.recentFeed || []).slice(0, 3).map((txt) => `<span class="feed-chip">${escapeHtml(txt)}</span>`).join('')}
            </div>
          ` : ''}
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
    const runnersUp = snap.leaderboard.slice(3, 6);
    const mvps = (snap.mvpList || []).slice(0, 3);
    stageHtml = `
      <div class="led-world-card" style="padding:22px 26px;text-align:center;justify-content:space-around">
        <img class="led-env-bg" src="/assets/env/grand_finale.webp" alt="" style="opacity:0.3">
        <div style="position:relative;z-index:2">
          <span class="kicker-pill" style="background:var(--marigold);color:#FFF;border-color:#FFF">${escapeHtml(i18n.t('r1WinnersTitle'))}</span>
          <h1 style="font-size:clamp(32px,4.1vw,54px);margin:8px 0 14px">Vidya Valley Round 1 Winners!</h1>

          <div class="podium-wrap">
            ${ordered.map((entry) => {
              const meta = content.teams[entry.teamIndex];
              const cls = entry.rank === 1 ? 'first' : entry.rank === 2 ? 'second' : 'third';
              const medal = entry.rank === 1 ? `${corpIcon('trophy', 15)} 1st Place` : entry.rank === 2 ? `${corpIcon('award', 15)} 2nd Place` : `${corpIcon('award', 15)} 3rd Place`;
              return `
                <div class="podium-step ${cls} pop-in" style="border-color:${meta.dark}">
                  <b style="font-size:14px;color:${meta.dark}">${medal}</b>
                  <div style="display:flex;justify-content:center;margin:8px 0">${spriteAnim(meta, entry.rank === 1 ? 100 : 80, true)}</div>
                  <h3 style="font-size:22px">${escapeHtml(meta.name)}</h3>
                  <div class="num" style="font-family:var(--font-display);font-size:30px;font-weight:800;color:var(--indigo);margin:4px 0">${entry.score.toLocaleString()}</div>
                  <small style="color:var(--ink-soft);font-weight:700">${entry.uniqueStates} States · ${entry.avgAccuracyPct}% accuracy</small>
                </div>
              `;
            }).join('')}
          </div>

          ${runnersUp.length ? `
            <div class="podium-runners">
              ${runnersUp.map((entry) => {
                const meta = content.teams[entry.teamIndex];
                return `<span class="runner-chip">#${entry.rank} <b>${escapeHtml(meta.name)}</b> <i class="num">${entry.score.toLocaleString()}</i></span>`;
              }).join('')}
            </div>
          ` : ''}

          ${mvps.length ? `
            <div class="podium-runners" style="margin-top:8px">
              <span style="font-size:12px;font-weight:800;color:#FDE68A;text-transform:uppercase">${corpIcon('crown', 13)} Top Delegates:</span>
              ${mvps.map((m, i) => `<span class="runner-chip" style="background:#FEF3C7;border-color:var(--marigold-dark)">${i === 0 ? corpIcon('crown', 13) : corpIcon('award', 13)} ${escapeHtml(m.name)} (${escapeHtml(m.state)}) · <b class="num">${m.score}</b></span>`).join('')}
            </div>
          ` : ''}

          <div style="margin-top:14px;display:inline-flex;align-items:center;gap:12px;background:#FFFFFF;color:var(--ink);padding:10px 22px;border-radius:99px;border:3px solid var(--ink);font-weight:800">
            <span>${corpIcon('trophy', 16)} ${escapeHtml(i18n.t('r1HoldingSub'))}</span>
          </div>
          <div class="sticker-stage" id="led-sticker-stage"></div>
        </div>
      </div>
    `;
  } else if (cfg.round === 2 && cfg.phase === 'briefing') {
    const sp = content.suryapurPreview;
    const r2 = snap.round2 || {};
    stageHtml = `
      <div class="led-world-card" style="padding:32px;justify-content:center">
        <img class="led-env-bg" src="/assets/env/suryapur_mystery.webp" alt="" style="opacity:0.25">
        <div style="position:relative;z-index:2;max-width:960px;margin:0 auto;text-align:center;background:rgba(19,27,51,0.78);backdrop-filter:blur(6px);padding:28px 32px;border-radius:28px;border:2px solid rgba(255,255,255,0.16)">
          <span class="kicker-pill" style="background:var(--terracotta);border-color:#FFF">Round 2 Unlocked · ${r2.totalCases || 3} Live Investigation Cases</span>
          <h1 style="font-size:clamp(38px,5vw,60px);margin:12px 0">${escapeHtml(sp.title)}</h1>
          <p style="font-size:22px;font-weight:700;color:var(--marigold);margin:0 auto 12px">${escapeHtml(sp.headline)}</p>
          <p style="font-size:17px;color:#F0F4FF;max-width:60ch;margin:0 auto 22px">${escapeHtml(sp.summary)}</p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;max-width:680px;margin:0 auto 22px">
            ${sp.metrics.map((m) => `
              <div style="background:#FFFFFF;color:var(--ink);border-radius:20px;border:3px solid var(--ink);padding:16px">
                <b class="num" style="font-family:var(--font-display);font-size:36px;color:var(--indigo)">${escapeHtml(m.value)}</b>
                <span style="display:block;font-weight:700;font-size:13px;color:var(--ink-soft)">${escapeHtml(m.label)}</span>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:center;gap:14px">
            ${content.teams.map((t) => spriteAnim(t, 68)).join('')}
          </div>
        </div>
      </div>
    `;
  } else if (cfg.round === 2 && cfg.phase === 'investigate') {
    const r2 = snap.round2 || {};
    const c = r2.case || {};
    const totalP = Math.max(1, snap.stats.totalPlayers);
    const subPct = Math.round((snap.stats.submittedCurrent / totalP) * 100);
    const urgent = timeLeft <= 10 && !cfg.paused;
    const shared = r2.sharedClues || [];

    stageHtml = `
      <div class="led-rush-grid">
        <div class="led-q-card">
          <img class="led-env-bg" src="/assets/env/suryapur_mystery.webp" alt="" style="opacity:0.12">
          <div style="position:relative;z-index:2">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:14px">
              <span class="pill" style="background:var(--ivory);border-color:var(--terracotta-dark);color:var(--terracotta-dark)">
                Case ${(r2.casePos ?? 0) + 1} of ${r2.totalCases || 3} · ${escapeHtml(c.topic || '')}
              </span>
              <div class="led-timer-circle num ${urgent ? 'urgent' : ''}" id="led-timer">
                ${cfg.paused ? '⏸' : Math.ceil(Math.max(0, timeLeft))}
              </div>
            </div>
            <h1 style="font-size:clamp(24px,2.7vw,36px);margin:10px 0 6px">${escapeHtml(c.title || 'District Case')}</h1>
            <p style="font-size:16px;font-weight:700;color:var(--ink-soft);margin:0 0 12px">${escapeHtml(c.prompt || '')}</p>

            <div style="background:#F4F7FF;border:2px solid var(--line);border-radius:16px;padding:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <b style="font-size:13px;color:var(--indigo);text-transform:uppercase">🕵️ Live Field Clues Shared</b>
                <span class="pill num" style="padding:3px 10px;font-size:12px">${shared.length} Shared</span>
              </div>
              <div style="display:grid;gap:6px;max-height:150px;overflow:hidden">
                ${shared.slice(-4).reverse().map((sc) => `
                  <div style="background:#FFF;border:1.5px solid var(--line);border-radius:11px;padding:6px 10px;font-size:12px">
                    <b style="color:var(--indigo)">Clue #${sc.clue_idx + 1} · ${escapeHtml(sc.name)} (${escapeHtml(sc.state)}):</b>
                    <span style="color:var(--ink)">${escapeHtml(sc.text)}</span>
                  </div>
                `).join('') || `<p style="margin:4px 0;font-size:13px;color:var(--ink-mut)">Teams are inspecting their phones &amp; sharing district field clues…</p>`}
              </div>
            </div>
          </div>

          <div style="position:relative;z-index:2;margin-top:12px">
            <div style="display:flex;justify-content:space-between;font-weight:800;font-size:15px;margin-bottom:5px">
              <span>Diagnoses Submitted</span>
              <span class="num">${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} (${subPct}%)</span>
            </div>
            <div class="rush-timer-bar" style="height:16px">
              <div class="rush-timer-fill" style="width:${subPct}%;background:linear-gradient(90deg, var(--terracotta), var(--marigold))"></div>
            </div>
            ${(snap.recentFeed || []).length ? `
              <div class="led-feed-bar" style="margin-top:8px">
                <span>🔍 Activity:</span>
                ${(snap.recentFeed || []).slice(0, 3).map((txt) => `<span class="feed-chip">${escapeHtml(txt)}</span>`).join('')}
              </div>
            ` : ''}
          </div>
        </div>

        <div class="race-board" style="justify-content:flex-start;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3 style="font-size:21px">🔍 Squad Case Progress</h3>
            <span style="font-size:12px;font-weight:700;color:var(--ink-soft)">Cumulative + Clue Share Bonus</span>
          </div>
          <div style="display:grid;gap:8px;flex:1;align-content:space-evenly">
            ${snap.teams.map((t) => {
              const meta = content.teams[t.teamIndex];
              const pct = t.liveProgressPct || 0;
              const allIn = t.memberCount > 0 && t.submittedNow >= t.memberCount;
              return `
                <div style="padding:9px 12px;border-radius:16px;border:2px solid ${allIn ? 'var(--mint-dark)' : 'var(--line)'};background:${allIn ? '#E5FBF3' : 'var(--bg)'}">
                  <div style="display:grid;grid-template-columns:42px 150px 1fr 56px;align-items:center;gap:10px">
                    <div style="text-align:center">${mascotImg(meta, allIn ? 'celebrate' : 'think', 38)}</div>
                    <div>
                      <b style="display:block;font-size:14px">${escapeHtml(meta.name)}</b>
                      <small class="num" style="color:var(--ink-soft);font-weight:700">✓ ${t.submittedNow} / ${t.memberCount} solved</small>
                    </div>
                    <div class="race-track-rail" style="height:22px;overflow:hidden">
                      <div class="race-track-fill" style="width:${pct}%;min-width:${pct ? '12px' : '0'};background:${meta.color}"></div>
                    </div>
                    <div style="text-align:right;font-weight:800" class="num">${t.score.toLocaleString()}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  } else if (cfg.round === 2 && cfg.phase === 'r2_reveal') {
    const r2 = snap.round2 || {};
    const c = r2.case || {};
    const votes = r2.optionVotes || [0, 0, 0];
    const totalVotes = Math.max(1, votes.reduce((a, b) => a + b, 0));
    stageHtml = `
      <div class="led-rush-grid">
        <div class="led-q-card">
          <div>
            <span class="pill" style="background:#E3F9F1;border-color:var(--mint-dark);color:var(--mint-dark)">Case ${(r2.casePos ?? 0) + 1}/${r2.totalCases || 3} · Root Cause Verified</span>
            <h2 style="font-size:clamp(20px,2.1vw,26px);margin:10px 0 8px">${escapeHtml(c.title || '')}</h2>
            <div style="display:grid;gap:8px;margin:10px 0">
              ${(c.options || []).map((opt, idx) => {
                const isOk = idx === c.correct;
                const vPct = Math.round(((votes[idx] || 0) / totalVotes) * 100);
                return `
                  <div style="padding:10px 12px;border-radius:14px;border:2.5px solid ${isOk ? 'var(--mint-dark)' : 'var(--line)'};background:${isOk ? '#E5FBF3' : 'var(--bg)'}">
                    <div style="display:flex;justify-content:space-between;font-weight:800;font-size:13px;margin-bottom:4px">
                      <span>${isOk ? '✓' : ['A', 'B', 'C'][idx] + '.'} ${escapeHtml(opt)}</span>
                      <span class="num">${votes[idx] || 0} votes (${vPct}%)</span>
                    </div>
                    <div class="rush-timer-bar" style="height:10px"><div class="rush-timer-fill" style="width:${vPct}%;background:${isOk ? 'var(--mint-dark)' : 'var(--indigo)'}"></div></div>
                  </div>
                `;
              }).join('')}
            </div>
            <div style="background:#F4F7FF;border:2px solid var(--indigo);border-radius:14px;padding:12px;font-size:14px;font-weight:600">
              💡 ${escapeHtml(c.insight || '')}
            </div>
          </div>
        </div>
        ${raceTrack(content.teams, snap.leaderboard, { showBreakdown: true })}
      </div>
    `;
  } else {
    const top3 = snap.leaderboard.slice(0, 3);
    const ordered = [top3[1], top3[0], top3[2]].filter(Boolean);
    const runnersUp = snap.leaderboard.slice(3, 6);
    const mvps = (snap.mvpList || []).slice(0, 3);
    stageHtml = `
      <div class="led-world-card" style="padding:22px 26px;text-align:center;justify-content:space-around">
        <img class="led-env-bg" src="/assets/env/grand_finale.webp" alt="" style="opacity:0.32">
        <div style="position:relative;z-index:2">
          <span class="kicker-pill" style="background:var(--marigold);color:#FFF;border-color:#FFF">${corpIcon('trophy', 15)} Grand National Intelligence Finale</span>
          <h1 style="font-size:clamp(32px,4.2vw,54px);margin:8px 0 14px">National Conclave Champions!</h1>
          <div class="podium-wrap">
            ${ordered.map((entry) => {
              const meta = content.teams[entry.teamIndex];
              const cls = entry.rank === 1 ? 'first' : entry.rank === 2 ? 'second' : 'third';
              const medal = entry.rank === 1 ? `${corpIcon('trophy', 15)} Grand Champion` : entry.rank === 2 ? `${corpIcon('award', 15)} 2nd Place` : `${corpIcon('award', 15)} 3rd Place`;
              return `
                <div class="podium-step ${cls} pop-in" style="border-color:${meta.dark}">
                  <b style="font-size:14px;color:${meta.dark}">${medal}</b>
                  <div style="display:flex;justify-content:center;margin:8px 0">${spriteAnim(meta, entry.rank === 1 ? 100 : 80, true)}</div>
                  <h3 style="font-size:22px">${escapeHtml(meta.name)}</h3>
                  <div class="num" style="font-family:var(--font-display);font-size:30px;font-weight:800;color:var(--indigo);margin:4px 0">${entry.score.toLocaleString()}</div>
                  <small style="color:var(--ink-soft);font-weight:700">${entry.uniqueStates} States</small>
                </div>
              `;
            }).join('')}
          </div>
          ${runnersUp.length ? `
            <div class="podium-runners">
              ${runnersUp.map((entry) => {
                const meta = content.teams[entry.teamIndex];
                return `<span class="runner-chip">#${entry.rank} <b>${escapeHtml(meta.name)}</b> <i class="num">${entry.score.toLocaleString()}</i></span>`;
              }).join('')}
            </div>
          ` : ''}
          ${mvps.length ? `
            <div class="podium-runners" style="margin-top:8px">
              <span style="font-size:12px;font-weight:800;color:#FDE68A;text-transform:uppercase">${corpIcon('crown', 13)} Conclave MVPs:</span>
              ${mvps.map((m, i) => `<span class="runner-chip" style="background:#FEF3C7;border-color:var(--marigold-dark)">${i === 0 ? corpIcon('crown', 13) : corpIcon('award', 13)} ${escapeHtml(m.name)} (${escapeHtml(m.state)}) · <b class="num">${m.score}</b></span>`).join('')}
            </div>
          ` : ''}
          <div class="sticker-stage" id="led-sticker-stage"></div>
        </div>
      </div>
    `;
  }

  return `
    <div class="led-stage">
      <div class="led-topbar">
        <div class="led-brand">
          <img src="/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:72px;width:auto;object-fit:contain;border-radius:99px;background:#FFF;padding:4px 16px">
          <span class="led-pill" style="font-size:14px;padding:6px 14px;color:#E6ECFF">${escapeHtml(roundMeta.title)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="led-pill"><span class="dot-live ${connected ? '' : 'off'}"></span> Room <b class="num">${escapeHtml(snap.code)}</b></div>
          <div class="led-pill num">${corpIcon('users', 15)} ${snap.stats.totalPlayers} · ${corpIcon('map', 15)} ${snap.stats.uniqueStates}/36</div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-lang">${corpIcon('globe', 15)} ${i18n.label()}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="fullscreen">${corpIcon('maximize', 15)} Fullscreen</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${corpIcon(soundEnabled ? 'volumeOn' : 'volumeOff', 15)}</button>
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
