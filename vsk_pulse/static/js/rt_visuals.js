/** VSK PLAY Rich Illustrated Roundtable Card & Circular Table Renderer */
import { escapeHtml } from './api.js';

// Subtle VSK PLAY pastel tints matching the 6 official D1 mascots
const GROUP_PALETTE = {
  1: { bg: '#FFF7DF', border: '#F5B731', pill: '#FFBE45', ink: '#6B4600' }, // Attu Marigold
  2: { bg: '#F4F1FF', border: '#9A84DC', pill: '#B5A3E8', ink: '#3B2876' }, // Admi Lavender
  3: { bg: '#FFF0ED', border: '#E86A54', pill: '#F47C68', ink: '#6B1F14' }, // Accu Terracotta
  4: { bg: '#ECF8FE', border: '#4FAEE0', pill: '#75C7E8', ink: '#0E4E6E' }, // Adap Sky
  5: { bg: '#ECFBF2', border: '#54BA83', pill: '#91D5AC', ink: '#0E5231' }, // Assi Mint
  6: { bg: '#F6FBE4', border: '#9EC239', pill: '#D5E77C', ink: '#3D5206' }, // Aivi Pistachio
};

export function groupColors(gn) {
  return GROUP_PALETTE[gn] || GROUP_PALETTE[1];
}

export function shortEntity(name) {
  const MAP = {
    'Andaman & Nicobar Islands': 'A&N Islands',
    'Dadra & Nagar Haveli & Daman & Diu': 'DNH & DD',
  };
  return MAP[name] || name;
}

/**
 * Renders either:
 * - size='lg': Spacious circular Roundtable diagram (Spotlight / Preview) with D1 mascot in middle
 * - default ('sm'|'md'): Illustrated VSK Arcade Table Card with colored D1 mascot header + full non-truncated State seat pills
 */
export function renderRoundtableRing(group, { stateCounts = {}, size = 'sm', highlightEntity = '', showQuestion = false } = {}) {
  const gn = group.groupNumber;
  const pal = groupColors(gn);
  const states = group.statesUts || [];
  const ab = group.autonomousBody;
  const seats = [...states];
  if (ab && !seats.some((s) => s.toLowerCase() === ab.toLowerCase())) seats.push(ab);

  const contribsMap = group.stateContribs || {};
  const n = Math.max(1, seats.length);

  if (size === 'lg') {
    const seatsHtml = seats.map((ent, idx) => {
      const angle = (-Math.PI / 2) + ((2 * Math.PI * idx) / n);
      const left = (50 + 40 * Math.cos(angle)).toFixed(2);
      const top = (50 + 40 * Math.sin(angle)).toFixed(2);
      const joined = Number(stateCounts[ent] || 0);
      const ideas = Number(contribsMap[ent] || 0);
      const isLead = ent.toLowerCase() === (group.leadEntity || '').toLowerCase();
      const active = joined > 0 || ideas > 0;
      return `
        <div class="rt-seat ${active ? 'joined' : 'empty'}"
             style="left:${left}%;top:${top}%;--seat-color:${pal.pill}">
          <span class="rt-seat-avatar" aria-hidden="true">
            ${active ? `<span class="rt-person-figure"><span class="rt-person-head"></span><span class="rt-person-body"></span></span>` : `<span class="rt-empty-dot"></span>`}
            ${joined > 0 ? `<span class="rt-seat-badge num">${joined}</span>` : ''}
          </span>
          <span class="rt-seat-label">${isLead ? '★ ' : ''}${escapeHtml(shortEntity(ent))}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="rt-ring-card rt-ring-lg" style="background:linear-gradient(180deg,${pal.bg} 0%,#FFFFFF 45%);border-color:var(--ink);--grp-accent:${pal.border}">
        <div class="rt-ring-head">
          <span class="badge" style="background:${pal.pill};color:${pal.ink};border-color:var(--ink)">Group ${String(gn).padStart(2, '0')} · ${escapeHtml(group.name)}</span>
          <span class="badge badge-live num">${group.participantCount || 0} Seated · ${group.contributionCount || 0} Ideas</span>
        </div>
        <div class="rt-arena">
          <div class="rt-table-ring" style="background:radial-gradient(circle,#FFFFFF 0%,${pal.bg} 85%);border-color:${pal.border}"></div>
          <div class="rt-table-core">
            <img src="/static/assets/mascots/${escapeHtml(group.mascot || 'attu')}_celebrate.webp" alt="">
            <strong>${escapeHtml(group.name)}</strong>
            <small>Lead: ${escapeHtml(group.leadEntity)}</small>
          </div>
          ${seatsHtml}
        </div>
      </div>
    `;
  }

  // Illustrated VSK Arcade Table Card — Zero truncated names, warm colored header + big mascot!
  const pillsHtml = seats.map((ent) => {
    const joined = Number(stateCounts[ent] || 0);
    const isLead = ent.toLowerCase() === (group.leadEntity || '').toLowerCase();
    const isMe = highlightEntity && ent.toLowerCase() === highlightEntity.toLowerCase();
    const isAB = ent === ab;
    const active = joined > 0;
    return `
      <span class="rt-table-pill ${active ? 'active' : ''} ${isMe ? 'is-me' : ''} ${isLead ? 'is-lead' : ''}"
            style="${active ? `border-color:${pal.border};background:#FFFFFF;` : ''}">
        <span class="rt-pill-dot" style="background:${active ? pal.border : '#CBD5E1'}"></span>
        <span>${isLead ? '★ ' : isAB ? '🏛 ' : ''}${escapeHtml(shortEntity(ent))}</span>
        ${joined > 0 ? `<b class="num" style="color:${pal.ink};background:${pal.bg}">${joined}</b>` : ''}
      </span>
    `;
  }).join('');

  return `
    <article class="rt-vsk-table ${group.status === 'active' ? 'is-active' : ''}" style="--tbl-bg:${pal.bg};--tbl-border:${pal.border};--tbl-pill:${pal.pill};--tbl-ink:${pal.ink}">
      <div class="rt-vsk-table-head">
        <div class="rt-vsk-mascot">
          <img src="/static/assets/mascots/${escapeHtml(group.mascot || 'attu')}_${group.status === 'active' ? 'celebrate' : 'idle'}.webp" alt="${escapeHtml(group.name)}">
        </div>
        <div style="min-width:0;flex:1">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <span class="rt-vsk-gnum num">GROUP ${String(gn).padStart(2, '0')}</span>
            <span class="rt-vsk-stat num">${group.participantCount || 0} 👥 · ${group.contributionCount || 0} 💡</span>
          </div>
          <h4 class="rt-vsk-title">${escapeHtml(group.name)}</h4>
          <div class="rt-vsk-sub">Lead: <b>${escapeHtml(group.leadEntity)}</b> · ${escapeHtml(group.autonomousBody)}</div>
        </div>
      </div>

      <div class="rt-vsk-seats">
        ${pillsHtml}
      </div>

      ${showQuestion ? `
        <div class="rt-vsk-q">
          <span class="num" style="color:var(--indigo);font-weight:800;margin-right:4px">Q${(group.currentQIndex || 0) + 1}:</span>
          ${escapeHtml(group.activeQuestion?.prompt || group.theme)}
        </div>
      ` : ''}
    </article>
  `;
}
