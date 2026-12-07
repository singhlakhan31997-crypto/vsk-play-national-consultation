import { escapeHtml } from './fx.js';
import { i18n } from './i18n.js';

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

export function kpiRing(pct = 0, color = '#4057D6', text = '', size = 62) {
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const r = 24;
  const c = +(2 * Math.PI * r).toFixed(1);
  const off = +(c * (1 - p)).toFixed(1);
  return `
    <svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" style="flex-shrink:0">
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="#E4EAF8" stroke-width="8"/>
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 32 32)" style="transition:stroke-dashoffset 0.7s ease"/>
      <text x="32" y="37" text-anchor="middle" font-family="var(--font-display)" font-size="13" font-weight="800" fill="#243047">${escapeHtml(text || `${Math.round(p * 100)}%`)}</text>
    </svg>
  `;
}

export function topBar({ code = '', connected = null, soundEnabled = false, rightSlot = '' }) {
  const connPill = code
    ? `<div class="pill"><span class="dot-live ${connected === false ? 'off' : ''}"></span> Room <span class="num">${escapeHtml(code)}</span></div>`
    : '';
  return `
    <header class="topbar">
      <a class="brand" href="/">
        <img src="/assets/vsk_play_logo.webp" class="brand-logo" alt="VSK PLAY — National Intelligence Challenge">
      </a>
      <div class="topbar-actions">
        ${connPill}
        ${rightSlot}
        <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-lang" title="Switch English / Hindi">${i18n.label()}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${soundEnabled ? i18n.t('soundOn') : i18n.t('soundOff')}</button>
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
        <h1 style="font-size:clamp(30px,5vw,52px);margin-bottom:10px">${n > 0 ? i18n.t('getReady') : i18n.t('playNow')}</h1>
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
        const pct = entry.score > 0 ? Math.max(11, Math.round((entry.score / maxScore) * 100)) : 8;
        const isYou = highlightTeam === entry.teamIndex;
        const deltaBadge = entry.rankDelta > 0
          ? `<span class="rank-up">▲ +${entry.rankDelta}</span>`
          : entry.rankDelta < 0
            ? `<span class="rank-down">▼ ${entry.rankDelta}</span>`
            : '';
        return `
          <div class="race-lane ${isYou ? 'highlight' : ''}">
            <div class="race-avatar">${mascotImg(meta, entry.rank === 1 && entry.score > 0 ? 'celebrate' : 'idle', compact ? 38 : 44)}</div>
            <div style="min-width:0">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px">
                <b style="font-size:${compact ? '13px' : '15px'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  #${entry.rank} ${escapeHtml(meta.name)} ${isYou ? '(You)' : ''} ${deltaBadge}
                </b>
                ${showBreakdown && entry.memberCount ? `<small class="num" style="font-size:11px;font-weight:700;color:var(--ink-soft)">✓${entry.fullNow} · ⏳${entry.partialNow || 0}/${entry.memberCount} · ${entry.avgAccuracyPct}% acc</small>` : ''}
              </div>
              <div class="race-track-rail">
                <div class="race-track-fill" style="width:${pct}%;background:${meta.color};border-right:2px solid ${meta.dark}">
                  ${entry.score >= 450 ? `<span class="num">${entry.score.toLocaleString()}</span>` : ''}
                </div>
              </div>
            </div>
            <div class="race-pts">
              <div class="num">${entry.score.toLocaleString()}</div>
              ${entry.lastGain ? `<span class="delta num">+${entry.lastGain}</span>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
