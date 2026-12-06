import { spriteAnim, mascotImg, countdownOverlay, raceTrack } from '../components.js';
import { escapeHtml } from '../fx.js';

/**
 * 2. Auditorium LED Presentation (`view=led`).
 * High-contrast 16:9 theatrical display built for distant auditorium legibility.
 */
export function renderLed({ snap, content, timeLeft, connected, soundEnabled }) {
  const cfg = snap.config;
  const roundMeta = content.rounds[cfg.round] || content.rounds[0];
  const joinUrl = `${location.origin}/?room=${snap.code}`;

  if (cfg.round === 1 && cfg.phase === 'countdown') {
    return `${countdownOverlay(timeLeft, content.teams)}`;
  }

  let stageHtml = '';

  // Round 0: Animated Live Lobby (Arrival Plaza + 6 Mascot Tents + Big QR)
  if (cfg.round === 0 || cfg.phase === 'lobby') {
    stageHtml = `
      <div class="led-lobby-grid">
        <div class="led-world-card">
          <img class="led-env-bg" src="/assets/env/arrival_plaza.webp" alt="">
          <div style="position:relative;z-index:2;display:flex;justify-content:space-between;align-items:flex-end;gap:12px">
            <div>
              <span class="kicker-pill">Arrival Plaza · Mixed State/UT Squads</span>
              <h1 style="font-size:clamp(32px,3.6vw,50px);margin-top:8px">Hello, India!</h1>
            </div>
            <div class="led-pill num">🌍 ${snap.stats.uniqueStates} / 36 States &amp; UTs</div>
          </div>

          <div class="led-teams-grid">
            ${snap.teams.map((t) => {
              const meta = content.teams[t.teamIndex];
              const statesShow = t.states.slice(0, 4);
              const extra = Math.max(0, t.states.length - 4);
              return `
                <div class="led-team-tent" style="--team-dark:${meta.dark};background:linear-gradient(175deg, ${meta.soft} 0%, #FFFFFF 48%)">
                  <div class="led-team-head">
                    ${spriteAnim(meta, 56)}
                    <div style="min-width:0">
                      <b style="display:block;font-family:var(--font-display);font-size:17px">${escapeHtml(meta.name)}</b>
                      <small style="color:var(--ink-soft);font-weight:700">${t.memberCount} joined · ${escapeHtml(meta.pillar)}</small>
                    </div>
                  </div>
                  <div class="led-state-chips">
                    ${statesShow.map((st) => `<span class="state-tag">${escapeHtml(st)}</span>`).join('')}
                    ${extra ? `<span class="state-tag">+${extra} more</span>` : ''}
                    ${!statesShow.length ? `<span style="font-size:12px;color:var(--ink-mut);font-weight:600">Waiting for first delegate…</span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div class="sticker-stage" id="led-sticker-stage"></div>
        </div>

        <div class="led-qr-card">
          <span style="font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--indigo)">Scan on Your Phone to Join</span>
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
  }

  // Round 1, Phase Question: Reality Rush Live Stage (Guesses hidden!)
  else if (cfg.round === 1 && cfg.phase === 'question') {
    const q = snap.question;
    const hostMascot = content.teams[q.teamIndex] || content.teams[1];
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
                Question ${q.index + 1} of ${snap.totalQuestions} · ${escapeHtml(q.pillar)}
              </span>
              <div class="led-timer-circle num ${urgent ? 'urgent' : ''}" id="led-timer">
                ${cfg.paused ? '⏸' : Math.ceil(Math.max(0, timeLeft))}
              </div>
            </div>
            <h1>${escapeHtml(q.prompt)}</h1>
            <p style="font-size:18px;font-weight:700;color:var(--ink-soft);margin:0">${escapeHtml(q.sourceNote)} · Scale: 0 to 36 States &amp; UTs</p>
          </div>

          <div style="position:relative;z-index:2;display:flex;align-items:center;gap:18px;background:var(--bg);padding:14px 18px;border-radius:20px;border:2.5px solid var(--line);margin-top:16px">
            ${spriteAnim(hostMascot, 82)}
            <div style="flex:1">
              <div style="display:flex;justify-content:space-between;font-weight:800;font-size:16px;margin-bottom:6px">
                <span>Live Room Lock-Ins</span>
                <span class="num">${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} (${subPct}%)</span>
              </div>
              <div class="rush-timer-bar" style="height:18px">
                <div class="rush-timer-fill" style="width:${subPct}%;background:linear-gradient(90deg, var(--indigo), var(--mint))"></div>
              </div>
              <small style="color:var(--ink-soft);font-weight:600;display:block;margin-top:6px">Individual estimates stay hidden until Reveal to prevent bias!</small>
            </div>
          </div>
        </div>

        <div class="race-board" style="justify-content:flex-start;gap:14px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3 style="font-size:22px">⚡ Squad Readiness</h3>
            <span style="font-size:13px;font-weight:700;color:var(--ink-soft)">Full squad lock-in = +50 Synergy!</span>
          </div>
          <div style="display:grid;gap:10px;flex:1;align-content:space-evenly">
            ${snap.teams.map((t) => {
              const meta = content.teams[t.teamIndex];
              const mCount = Math.max(1, t.memberCount);
              const tPct = t.memberCount ? Math.round((t.submittedNow / mCount) * 100) : 0;
              const allIn = t.memberCount > 0 && t.submittedNow >= t.memberCount;
              return `
                <div class="race-lane" style="${allIn ? `background:#E5FBF3;border-color:var(--mint-dark)` : ''}">
                  <div style="text-align:center">${mascotImg(meta, allIn ? 'celebrate' : 'think', 42)}</div>
                  <div>
                    <b style="display:block;font-size:15px">${escapeHtml(meta.name)}</b>
                    <small style="color:var(--ink-soft);font-weight:700">${allIn ? '✓ ALL LOCKED!' : `${t.submittedNow}/${t.memberCount} locked`}</small>
                  </div>
                  <div class="race-track-rail" style="height:26px;overflow:hidden">
                    <div class="race-track-fill" style="width:${tPct}%;min-width:${tPct ? '14px' : '0'};background:${meta.color};border-right:${tPct ? `2px solid ${meta.dark}` : 'none'}"></div>
                  </div>
                  <div style="text-align:right;font-weight:800" class="num">${tPct}%</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // Round 1, Phase Reveal: Perception vs Reality + Animated Team Racing Leaderboard
  else if (cfg.round === 1 && cfg.phase === 'reveal') {
    const q = snap.question;
    const rev = snap.reveal || {};
    const meanVal = rev.roomMean ?? 0;
    const maxBucket = Math.max(1, ...(rev.buckets || [1]));
    const bucketLabels = ['0–6', '7–12', '13–18', '19–24', '25–30', '31–36'];

    stageHtml = `
      <div class="led-rush-grid">
        <div class="led-q-card">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="pill" style="background:#E3F9F1;border-color:var(--mint-dark);color:var(--mint-dark)">Perception vs Reality · Q${q.index + 1}/${snap.totalQuestions}</span>
              ${cfg.auto_advance ? `<span class="pill num" id="led-timer">Next in ${Math.max(1, Math.ceil(timeLeft))}s</span>` : ''}
            </div>
            <h2 style="font-size:clamp(22px,2.4vw,32px);margin:12px 0 8px">${escapeHtml(q.prompt)}</h2>
            <p style="margin:0;color:var(--ink-soft);font-weight:700;font-size:16px">${escapeHtml(q.insight)}</p>
          </div>

          <div class="compare-bars">
            <div class="cbar-row">
              <span>Official RVSK</span>
              <div class="cbar-track"><div class="cbar-fill" style="width:${(q.target / 36) * 100}%;background:var(--mint)"></div></div>
              <span class="num" style="font-size:22px;color:var(--mint-dark)">${q.target} / 36</span>
            </div>
            <div class="cbar-row">
              <span>Room Mean</span>
              <div class="cbar-track"><div class="cbar-fill" style="width:${(meanVal / 36) * 100}%;background:var(--indigo)"></div></div>
              <span class="num" style="font-size:22px;color:var(--indigo)">${rev.roomMean ?? '–'}</span>
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--ink-soft);margin-bottom:4px">
              <span>Room Distribution (${rev.responses || 0} answers)</span>
              <span>${rev.exactOrClose || 0} within ±1</span>
            </div>
            <div class="hist-grid">
              ${(rev.buckets || [0, 0, 0, 0, 0, 0]).map((cnt, idx) => `
                <div class="hist-col">
                  <div class="hist-bar" style="height:${cnt ? Math.max(12, Math.round((cnt / maxBucket) * 64)) : 4}px;${cnt ? '' : 'opacity:0.2'}"></div>
                  <small>${bucketLabels[idx]}</small>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        ${raceTrack(content.teams, snap.leaderboard)}
      </div>
    `;
  }

  // Round 1, Phase Podium
  else if (cfg.round === 1 && cfg.phase === 'podium') {
    const top3 = snap.leaderboard.slice(0, 3);
    const ordered = [top3[1], top3[0], top3[2]].filter(Boolean);
    stageHtml = `
      <div class="led-world-card" style="padding:26px;text-align:center;justify-content:space-around">
        <img class="led-env-bg" src="/assets/env/grand_finale.webp" alt="" style="opacity:0.3">
        <div style="position:relative;z-index:2">
          <span class="kicker-pill" style="background:var(--marigold);color:var(--ink);border-color:#FFF">Reality Rush Champions</span>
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
            ${cfg.auto_advance ? `<span>🚀 Next Round: <b>The Suryapur Mystery</b> starting in <span class="num" id="led-timer">${Math.max(1, Math.ceil(timeLeft))}s</span>…</span>` : '<span>Reality Rush Complete — Ready for Round 2!</span>'}
          </div>
        </div>
      </div>
    `;
  }

  // Round 2: Auto-Transition Arrival Screen
  else {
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
          <span class="brand-badge">★</span>
          <span>VSK <span style="color:var(--marigold)">PLAY</span></span>
          <span style="font-size:15px;font-weight:600;color:#B7C4EB;margin-left:6px">${escapeHtml(roundMeta.title)}</span>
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
