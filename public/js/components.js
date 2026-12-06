import { escapeHtml } from './fx.js';

/**
 * Shared Direction D1 + Claude Arcade UI components.
 */

export function spriteAnim(team, size = 76, fast = false) {
  return `<span class="sprite-anim ${fast ? 'fast' : ''}" style="--sp-size:${size}px;background-image:url('${team.strip}')" role="img" aria-label="${escapeHtml(team.mascot)}"></span>`;
}

export function mascotImg(team, mood = 'idle', size = 84, extraClass = '') {
  const src = team[mood] || team.idle;
  return `<img src="${src}" alt="${escapeHtml(team.mascot)}" class="${extraClass}" style="width:${size}px;height:${size}px;object-fit:contain">`;
}

export function topBar({ content, code = '', connected = null, soundEnabled = false, rightSlot = '' }) {
  const connPill = code
    ? `<div class="pill"><span class="dot-live ${connected === false ? 'off' : ''}"></span> Room <span class="num">${escapeHtml(code)}</span></div>`
    : '';
  return `
    <header class="topbar">
      <a class="brand" href="/">
        <img src="/assets/vsk_play_logo.webp" class="brand-logo" alt="VSK PLAY — National Intelligence Challenge">
      </a>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${connPill}
        ${rightSlot}
        <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${soundEnabled ? '🔊 Sound on' : '🔇 Sound off'}</button>
      </div>
    </header>
  `;
}

export function countdownOverlay(secondsLeft, teams = []) {
  const n = Math.ceil(Math.max(0, secondsLeft));
  const label = n > 0 ? String(n) : 'GO!';
  return `
    <div class="countdown-stage pop-in">
      <div>
        <img src="/assets/vsk_play_logo.webp" class="hero-logo" style="margin:0 auto 10px" alt="VSK PLAY">
        <div class="kicker-pill" style="margin-bottom:16px">Synchronised Launch · VSK Arcade Rush</div>
        <div class="countdown-ring num">${label}</div>
        <h1 style="font-size:clamp(30px,5vw,52px);margin-bottom:10px">${n > 0 ? 'Get Ready!' : 'Play Now!'}</h1>
        <p style="color:#CFD9FF;font-size:18px;margin:0 auto 24px;max-width:40ch">Complete each interactive VSK mission quickly and cleanly — your accuracy and speed power your squad!</p>
        <div style="display:flex;justify-content:center;gap:14px;flex-wrap:wrap">
          ${teams.map((t) => spriteAnim(t, 68, true)).join('')}
        </div>
      </div>
    </div>
  `;
}

/**
 * Animated 6-Mascot Team Racing Leaderboard across Vidya Valley track.
 */
export function raceTrack(teamsMeta, leaderboard, { compact = false, highlightTeam = null, showBreakdown = false } = {}) {
  const maxScore = Math.max(1000, ...leaderboard.map((t) => t.score));
  return `
    <div class="race-board">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px">
        <h3 style="font-size:${compact ? '18px' : '22px'}">🏁 Mascot Squad Race</h3>
        <span style="font-size:12px;font-weight:700;color:var(--ink-soft)">${compact ? 'Live Squads' : 'Squad Avg Score + Full-Team Synergy'}</span>
      </div>
      ${leaderboard.map((entry) => {
        const meta = teamsMeta[entry.teamIndex];
        const pct = entry.score > 0 ? Math.max(10, Math.min(92, Math.round((entry.score / maxScore) * 86) + 6)) : 6;
        const isMe = highlightTeam === entry.teamIndex;
        const crown = entry.rank === 1 && entry.score > 0 ? '👑 ' : '';
        const surge = !compact && entry.rankDelta > 0 ? `<span class="surge-tag">▲ +${entry.rankDelta}</span>` : '';
        const subText = compact
          ? `${entry.memberCount}p · ${entry.uniqueStates} States`
          : showBreakdown
            ? `✓ ${entry.fullNow || 0}/${entry.memberCount} Full${entry.partialNow ? ` · ⏳ ${entry.partialNow} Partial` : ''}`
            : `${entry.memberCount} players · ${entry.uniqueStates} States`;
        return `
          <div class="race-lane ${entry.rank === 1 && entry.score > 0 ? 'leader' : ''}" style="${isMe ? `outline:3px solid ${meta.dark};` : ''}">
            <div class="race-rank num">${crown}#${entry.rank}</div>
            <div style="min-width:0">
              <div style="font-weight:800;font-size:${compact ? '13px' : '15px'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${escapeHtml(meta.name)} ${surge}
              </div>
              <small style="color:var(--ink-soft);font-weight:600">${subText}</small>
            </div>
            <div class="race-track-rail">
              <div class="race-track-fill" style="width:${pct}%;background:linear-gradient(90deg, ${meta.soft}, ${meta.color});border-right:2px solid ${meta.dark}"></div>
              <div class="race-runner" style="left:${pct}%">
                ${spriteAnim(meta, compact ? 46 : 56, entry.lastGain > 0)}
              </div>
            </div>
            <div style="text-align:right">
              <b class="num" style="font-family:var(--font-display);font-size:${compact ? '17px' : '21px'}">${entry.score.toLocaleString()}</b>
              ${entry.lastGain > 0 ? `<small style="display:block;color:var(--mint-dark);font-weight:800">+${entry.lastGain}</small>` : '<small style="display:block;color:var(--ink-mut)">pts</small>'}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
