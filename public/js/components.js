import { escapeHtml } from './fx.js';
import { i18n } from './i18n.js';

/**
 * Shared Direction D1 + Corporate Executive UI components.
 */

const CORP_ICONS = {
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  volumeOn: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  volumeOff: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>',
  sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  map: '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" x2="9" y1="3" y2="18"/><line x1="15" x2="15" y1="6" y2="21"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>',
  crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/>',
  lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
};

export function arcadeHref(qs = '') {
  const base = location.pathname.startsWith('/arcade') ? '/arcade' : '/';
  return qs ? `${base}${qs}` : base;
}

export function corpIcon(name, size = 16, cls = '') {
  const path = CORP_ICONS[name] || CORP_ICONS.bolt;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="corp-ico ${cls}" style="display:inline-block;vertical-align:-0.16em;flex-shrink:0">${path}</svg>`;
}

export function spriteAnim(team, size = 76, fast = false) {
  const src = team.icon || team.idle;
  return `<img src="${src}" alt="${escapeHtml(team.mascot || team.name)}" class="mascot-bob ${fast ? 'fast' : ''}" style="width:${size}px;height:${size}px;object-fit:contain;display:inline-block">`;
}

export function mascotImg(team, mood = 'idle', size = 84, extraClass = '') {
  const src = team.icon || team[mood] || team.idle;
  return `<img src="${src}" alt="${escapeHtml(team.mascot || team.name)}" class="${extraClass}" style="width:${size}px;height:${size}px;object-fit:contain">`;
}

export function kpiRing(pct = 0, color = '#1E40AF', text = '', size = 62) {
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const r = 24;
  const c = +(2 * Math.PI * r).toFixed(1);
  const off = +(c * (1 - p)).toFixed(1);
  return `
    <svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" style="flex-shrink:0">
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="#E2E8F0" stroke-width="8"/>
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 32 32)" style="transition:stroke-dashoffset 0.7s ease"/>
      <text x="32" y="37" text-anchor="middle" font-family="var(--font-display)" font-size="13" font-weight="800" fill="#0F172A">${escapeHtml(text || `${Math.round(p * 100)}%`)}</text>
    </svg>
  `;
}

export function topBar({ code = '', connected = null, soundEnabled = false, rightSlot = '' }) {
  const connPill = code
    ? `<div class="pill"><span class="dot-live ${connected === false ? 'off' : ''}"></span> Room <span class="num">${escapeHtml(code)}</span></div>`
    : '';
  return `
    <header class="topbar">
      <a class="brand" href="${arcadeHref()}" style="font-family:var(--font-display);font-weight:800;font-size:20px;color:var(--ink);text-decoration:none">
        VSK PLAY
      </a>
      <div style="flex:1;display:flex;justify-content:center;align-items:center">
        <a href="/" title="VSK PLAY Home" style="display:inline-flex;align-items:center">
          <img src="/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:68px;width:auto;max-width:100%;object-fit:contain;border-radius:99px;border:1px solid var(--line);background:#FFF;padding:4px 16px">
        </a>
      </div>
      <div class="topbar-actions">
        ${connPill}
        ${rightSlot}
        <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-lang" title="Switch English / Hindi">${corpIcon('globe', 15)} ${i18n.label()}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${corpIcon(soundEnabled ? 'volumeOn' : 'volumeOff', 15)} ${soundEnabled ? i18n.t('soundOn') : i18n.t('soundOff')}</button>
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
        <p style="color:#CBD5E1;font-size:18px;margin:0 auto 24px;max-width:40ch">Complete each interactive VSK mission quickly and cleanly — your accuracy and speed power your squad!</p>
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
        <h3 style="font-size:${compact ? '18px' : '22px'};display:flex;align-items:center;gap:8px">${corpIcon('flag', compact ? 18 : 20)} 6A Pillar Squad Race</h3>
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
