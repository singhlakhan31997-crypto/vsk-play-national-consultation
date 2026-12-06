import { spriteAnim, mascotImg, countdownOverlay, raceTrack } from '../components.js';
import { escapeHtml } from '../fx.js';

/**
 * 1. Participant Mobile Game View (`view=play`).
 * Optimized for 360px-430px portrait touch controllers with zero clutter.
 */
export function renderMobile({ snap, content, local, timeLeft, connected, soundEnabled }) {
  const cfg = snap.config;
  const me = snap.me;

  // Step A: Not yet joined -> State/UT + Role registration card
  if (!me) {
    return `
      <main class="mobile-shell">
        <div class="m-hud">
          <div class="m-hud-team">
            <span class="brand-badge" style="width:36px;height:36px;font-size:17px">★</span>
            <div class="m-hud-meta">
              <b>VSK PLAY</b>
              <small>Room ${escapeHtml(snap.code)}</small>
            </div>
          </div>
          <div class="m-hud-right">
            <span class="dot-live ${connected ? '' : 'off'}"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${soundEnabled ? '🔊' : '🔇'}</button>
          </div>
        </div>

        <section class="card pop-in" style="padding:18px">
          <div style="border-radius:16px;overflow:hidden;margin-bottom:14px;border:2px solid var(--line)">
            <img src="/assets/env/arrival_plaza.webp" alt="Arrival Plaza" style="aspect-ratio:2.1;width:100%;object-fit:cover">
          </div>
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">Hello, India! · ${snap.stats.totalPlayers} Connected</span>
          <h1 style="font-size:28px;margin:4px 0 8px">Join Your Squad</h1>
          <p style="color:var(--ink-soft);margin:0 0 16px;font-size:15px">Select your State/UT. We’ll balance you into one of six mixed mascot-led teams across India.</p>

          <form id="player-join-form">
            <label class="field-label">
              State / Union Territory *
              <select id="join-state" class="select" required>
                <option value="">Choose your State / UT</option>
                ${content.states.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Role
              <select id="join-role" class="select">
                ${content.roles.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Display Name / Callsign (optional)
              <input id="join-name" class="input" maxlength="28" placeholder="e.g. Asha · DIET Mentor">
            </label>
            <button type="submit" class="btn btn-sun btn-lg">Enter Arrival Plaza →</button>
          </form>
        </section>
      </main>
    `;
  }

  const team = content.teams[me.teamIndex];
  const hud = `
    <div class="m-hud">
      <div class="m-hud-team">
        <div class="m-hud-avatar" style="background:${team.soft}">
          <img src="${team.idle}" alt="${escapeHtml(team.mascot)}" style="width:100%;height:100%;object-fit:contain">
        </div>
        <div class="m-hud-meta">
          <b>${escapeHtml(team.name)}</b>
          <small>${escapeHtml(me.state)} · ${escapeHtml(me.name)}</small>
        </div>
      </div>
      <div class="m-hud-right">
        <div class="score-badge num">${me.totalScore.toLocaleString()} pts</div>
        <span class="dot-live ${connected ? '' : 'off'}" title="${connected ? 'Connected live' : 'Reconnecting'}"></span>
        <button type="button" class="btn btn-ghost btn-sm" style="min-height:34px;padding:4px 9px" data-action="toggle-sound">${soundEnabled ? '🔊' : '🔇'}</button>
      </div>
    </div>
  `;

  // Synchronised Countdown Overlay
  if (cfg.round === 1 && cfg.phase === 'countdown') {
    return `${countdownOverlay(timeLeft, [team])}`;
  }

  let bodyHtml = '';

  // Round 0: Animated Lobby + Team Reveal + Reaction Sticker Pad
  if (cfg.round === 0 || cfg.phase === 'lobby') {
    const teamData = snap.teams[me.teamIndex];
    bodyHtml = `
      <section class="squad-banner pop-in" style="background:linear-gradient(160deg, ${team.soft} 0%, #FFFFFF 80%);border-color:${team.dark};box-shadow:0 7px 0 ${team.dark}">
        <span style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:${team.dark}">Your Mascot Squad</span>
        <div style="display:flex;justify-content:center;margin:8px 0">
          ${spriteAnim(team, 112)}
        </div>
        <h2>${escapeHtml(team.name)}</h2>
        <p style="margin:4px 0 0;font-weight:700;color:var(--ink-soft)">${escapeHtml(team.tagline)} · ${escapeHtml(team.pillar)}</p>
        <div class="pill-state">${escapeHtml(me.state)} · ${teamData.memberCount} Squadmates · ${teamData.uniqueStates} States</div>
      </section>

      <section class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <h3 style="font-size:19px">Send Live Stickers to Stage</h3>
          <span style="font-size:12px;font-weight:700;color:var(--mint-dark)">${snap.stats.totalPlayers} Live</span>
        </div>
        <p style="margin:4px 0 8px;font-size:13px;color:var(--ink-soft)">Tap a reaction while the room fills up — watch it pop on the Auditorium LED!</p>
        <div class="sticker-grid">
          ${content.stickers.map((s) => `
            <button type="button" class="sticker-btn" data-action="sticker" data-id="${s.id}">
              <img src="${s.img}" alt="${escapeHtml(s.label)}">
              <span>${escapeHtml(s.label)}</span>
            </button>
          `).join('')}
        </div>
      </section>

      <section class="card" style="background:var(--ivory);padding:14px 16px">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <b style="font-size:14px">Waiting for Moderator to launch Reality Rush…</b>
          <span class="num" style="font-weight:800;color:var(--indigo)">${snap.stats.uniqueStates}/36 States</span>
        </div>
      </section>
    `;
  }

  // Round 1, Phase Question: Reality Rush Controller
  else if (cfg.round === 1 && cfg.phase === 'question') {
    const q = snap.question;
    const locked = me.currentAnswer;
    const totalDur = Math.max(1, cfg.q_duration);
    const pct = Math.max(0, Math.min(100, (timeLeft / totalDur) * 100));
    const urgent = timeLeft <= 5;
    const speedEst = Math.round(300 * (timeLeft / totalDur));
    const curVal = local.sliderVal ?? 18;

    if (locked) {
      bodyHtml = `
        <section class="card pop-in" style="text-align:center;background:linear-gradient(180deg, #E8FBF4 0%, #FFFFFF 65%);border-color:var(--mint-dark);box-shadow:0 7px 0 var(--mint-dark)">
          <div style="display:flex;justify-content:center;margin-bottom:8px">${mascotImg(team, 'happy', 96, 'mascot-bob')}</div>
          <span style="font-size:12px;font-weight:800;color:var(--mint-dark);text-transform:uppercase;letter-spacing:.08em">Answer Locked In!</span>
          <h2 style="font-size:32px;margin:6px 0">${locked.estimate} / 36 States</h2>
          <p style="color:var(--ink-soft);font-size:15px;margin:0 0 16px">Locked in <b>${(locked.elapsedMs / 1000).toFixed(1)}s</b>. Eyes up on the auditorium screen for the reveal!</p>
          <div class="rush-timer-bar" style="margin-bottom:10px"><div class="rush-timer-fill ${urgent ? 'urgent' : ''}" style="width:${pct}%"></div></div>
          <div style="display:flex;justify-content:space-between;font-weight:700;font-size:14px;color:var(--ink-soft)">
            <span>${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} players locked</span>
            <span class="num">${Math.ceil(timeLeft)}s left</span>
          </div>
        </section>
      `;
    } else if (cfg.paused) {
      bodyHtml = `
        <section class="card" style="text-align:center;background:var(--ivory)">
          ${mascotImg(team, 'think', 90)}
          <h2 style="font-size:26px;margin:8px 0">Session Paused</h2>
          <p style="color:var(--ink-soft)">Hold tight — the Moderator paused the timer briefly.</p>
        </section>
      `;
    } else {
      bodyHtml = `
        <section class="card pop-in" style="padding:18px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
            <span style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--indigo)">Q${q.index + 1} of ${snap.totalQuestions} · ${escapeHtml(q.pillar)}</span>
            <span class="pill num" style="padding:4px 10px;${urgent ? 'background:#FFE3DF;border-color:var(--terracotta-dark);color:var(--terracotta-dark)' : ''}">⏱ ${Math.ceil(timeLeft)}s</span>
          </div>
          <div class="rush-timer-bar" style="margin-bottom:14px"><div class="rush-timer-fill ${urgent ? 'urgent' : ''}" style="width:${pct}%"></div></div>

          <h2 style="font-size:22px;line-height:1.2;margin-bottom:8px">${escapeHtml(q.prompt)}</h2>

          <div class="dial-readout">
            <span class="dial-num num" id="dial-display">${curVal}</span>
            <span class="dial-denom">/ 36</span>
          </div>

          <input id="rush-slider" class="arcade-range" type="range" min="0" max="36" value="${curVal}">

          <div class="quick-row">
            <button type="button" class="q-chip" data-action="nudge" data-val="-1">−1</button>
            ${[6, 12, 18, 24, 30].map((v) => `<button type="button" class="q-chip ${curVal === v ? 'active' : ''}" data-action="preset" data-val="${v}">${v}</button>`).join('')}
            <button type="button" class="q-chip" data-action="nudge" data-val="1">+1</button>
          </div>

          <button type="button" class="btn btn-sun btn-lg" id="lock-btn" data-action="lock-answer">
            LOCK IN ANSWER! (+${speedEst} speed)
          </button>
          <p style="text-align:center;font-size:12px;color:var(--ink-soft);margin:8px 0 0;font-weight:600">
            ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} locked · Closer + faster = max team points!
          </p>
        </section>
      `;
    }
  }

  // Round 1, Phase Reveal
  else if (cfg.round === 1 && cfg.phase === 'reveal') {
    const q = snap.question;
    const ans = me.currentAnswer;
    const rev = snap.reveal;
    const exactBadge = ans && ans.delta <= 2 ? '🎯 SHARP EYE!' : ans && ans.delta <= 5 ? '✨ SOLID READ!' : '📊 DATA CALIBRATED!';

    bodyHtml = `
      <section class="card pop-in" style="border-color:${team.dark};background:linear-gradient(180deg, ${team.soft} 0%, #FFFFFF 45%)">
        <div style="display:flex;align-items:center;gap:14px">
          ${mascotImg(team, ans && ans.delta <= 4 ? 'celebrate' : 'happy', 76)}
          <div>
            <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:${team.dark}">${ans ? exactBadge : 'Time Expired'}</span>
            <h2 style="font-size:28px">${ans ? `+${ans.totalPts} pts` : '0 pts'}</h2>
            ${ans ? `<small style="font-weight:700;color:var(--ink-soft)">Accuracy +${ans.accuracyPts} · Speed +${ans.speedPts}${ans.streakPts ? ` · Streak +${ans.streakPts}` : ''}</small>` : ''}
          </div>
        </div>

        <div style="margin:14px 0;padding:12px;border-radius:16px;background:#F4F7FF;border:2px solid var(--line)">
          <div style="display:flex;justify-content:space-between;font-weight:800;font-size:15px;margin-bottom:6px">
            <span>Official RVSK Reality: <b style="color:var(--mint-dark)">${q.target} / 36</b></span>
            ${ans ? `<span>Yours: <b style="color:var(--indigo)">${ans.estimate}</b></span>` : ''}
          </div>
          ${rev ? `<small style="color:var(--ink-soft);font-weight:600">Room mean: ${rev.roomMean ?? '–'} · ${escapeHtml(q.insight)}</small>` : ''}
        </div>
      </section>

      ${raceTrack(content.teams, snap.leaderboard, { compact: true, highlightTeam: me.teamIndex })}

      ${cfg.auto_advance ? `<div style="text-align:center;font-weight:700;font-size:13px;color:var(--ink-soft)">Next step in <span class="num">${Math.max(1, Math.ceil(timeLeft))}s</span>…</div>` : ''}
    `;
  }

  // Round 1, Phase Podium
  else if (cfg.round === 1 && cfg.phase === 'podium') {
    const myStanding = snap.leaderboard.find((x) => x.teamIndex === me.teamIndex);
    bodyHtml = `
      <section class="squad-banner pop-in" style="background:linear-gradient(160deg, #FFF5D2 0%, #FFFFFF 80%);border-color:var(--marigold-dark);box-shadow:0 7px 0 var(--marigold-dark)">
        <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:var(--marigold-dark)">Reality Rush Complete!</span>
        <div style="display:flex;justify-content:center;margin:8px 0">${mascotImg(team, 'celebrate', 108, 'mascot-bob')}</div>
        <h2>${escapeHtml(team.name)} finished #${myStanding?.rank || '–'}!</h2>
        <p style="font-weight:700;color:var(--ink-soft);margin:6px 0 0">Your contribution: <b style="color:var(--indigo)">${me.totalScore.toLocaleString()} pts</b> across ${me.answeredCount} challenges</p>
        ${cfg.auto_advance ? `<div class="pill-state">Advancing to Round 2 in <span class="num">${Math.max(1, Math.ceil(timeLeft))}s</span>…</div>` : ''}
      </section>
      ${raceTrack(content.teams, snap.leaderboard, { compact: true, highlightTeam: me.teamIndex })}
    `;
  }

  // Round 2: Auto-transition arrival at The Suryapur Mystery
  else if (cfg.round >= 2) {
    const sp = content.suryapurPreview;
    bodyHtml = `
      <section class="card pop-in" style="padding:18px;border-color:var(--indigo)">
        <div style="border-radius:16px;overflow:hidden;border:2px solid var(--line);margin-bottom:14px">
          <img src="/assets/env/suryapur_mystery.webp" alt="Suryapur District" style="aspect-ratio:1.9;width:100%;object-fit:cover">
        </div>
        <span style="font-size:12px;font-weight:800;color:var(--terracotta-dark);text-transform:uppercase;letter-spacing:.08em">Round 2 Unlocked</span>
        <h2 style="font-size:26px;margin:4px 0 6px">${escapeHtml(sp.title)}</h2>
        <p style="font-weight:700;color:var(--indigo);margin:0 0 8px">${escapeHtml(sp.headline)}</p>
        <p style="color:var(--ink-soft);font-size:14px;margin:0 0 14px">${escapeHtml(sp.summary)}</p>
        <div style="display:flex;align-items:center;gap:12px;padding:12px;background:${team.soft};border-radius:16px;border:2px solid ${team.dark}">
          ${spriteAnim(team, 58)}
          <div>
            <b>${escapeHtml(team.name)} Investigation Circle Ready</b>
            <div style="font-size:13px;color:var(--ink-soft)">Wait for the Moderator to open Clue Cards on stage.</div>
          </div>
        </div>
      </section>
    `;
  }

  return `<main class="mobile-shell">${hud}${bodyHtml}</main>`;
}

export function bindMobile(root, ctx) {
  const joinForm = root.querySelector('#player-join-form');
  if (joinForm) {
    joinForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const state = root.querySelector('#join-state').value;
      const role = root.querySelector('#join-role').value;
      const name = root.querySelector('#join-name').value.trim();
      await ctx.join({ state, role, name });
    });
  }

  const slider = root.querySelector('#rush-slider');
  const display = root.querySelector('#dial-display');
  if (slider && display) {
    slider.addEventListener('input', (ev) => {
      const val = Number(ev.target.value);
      ctx.local.sliderVal = val;
      display.textContent = String(val);
      root.querySelectorAll('[data-action="preset"]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.val) === val);
      });
    });
  }
}
