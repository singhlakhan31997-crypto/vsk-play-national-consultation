/** Shared Uncluttered Visual Roundtable Component (Clean Geometric Ring + Legible Seats) */
import { escapeHtml } from './api.js';

const SHORT_ENTITY = {
  'Andaman & Nicobar Islands': 'A&N Islands',
  'Dadra & Nagar Haveli & Daman & Diu': 'DNH & DD',
  'Arunachal Pradesh': 'Arunachal',
  'Himachal Pradesh': 'Himachal Pr.',
  'Jammu & Kashmir': 'J&K',
  'Madhya Pradesh': 'Madhya Pr.',
  'Uttar Pradesh': 'Uttar Pr.',
  'Andhra Pradesh': 'Andhra Pr.',
};

export function shortEntity(name) {
  return SHORT_ENTITY[name] || name;
}

/**
 * Renders a crisp, clutter-free visual Roundtable:
 * - size='lg' (Spotlight / Preview): Spacious radial ring with clear air between every State seat.
 * - size='sm'|'md' (6-Table Auditorium Grid / Desk): Geometric circular table with glowing orbital
 *   seat figures + clean non-overlapping 2-column State seat roster beside it.
 */
export function renderRoundtableRing(group, { stateCounts = {}, size = 'sm', highlightEntity = '', showQuestion = false } = {}) {
  const gn = group.groupNumber;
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
             style="left:${left}%;top:${top}%;--seat-color:${escapeHtml(group.color || '#4057D6')}">
          <span class="rt-seat-avatar" aria-hidden="true">
            ${active ? `<span class="rt-person-figure"><span class="rt-person-head"></span><span class="rt-person-body"></span></span>` : `<span class="rt-empty-dot"></span>`}
            ${joined > 0 ? `<span class="rt-seat-badge num">${joined}</span>` : ''}
          </span>
          <span class="rt-seat-label">${isLead ? '★ ' : ''}${escapeHtml(shortEntity(ent))}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="rt-ring-card rt-ring-lg ${group.status === 'active' ? 'is-active' : ''}" style="--grp-accent:${escapeHtml(group.color || '#4057D6')}">
        <div class="rt-ring-head">
          <span class="badge badge-cobalt">G${String(gn).padStart(2, '0')} · ${escapeHtml(group.name)}</span>
          <span class="badge badge-live num">${group.participantCount || 0} Seated · ${group.contributionCount || 0} Ideas</span>
        </div>
        <div class="rt-arena">
          <div class="rt-table-ring"></div>
          <div class="rt-table-core">
            <img src="/static/assets/mascots/${escapeHtml(group.mascot || 'attu')}_celebrate.webp" alt="">
            <strong>${escapeHtml(group.name)}</strong>
            <small>Lead: ${escapeHtml(shortEntity(group.leadEntity))}</small>
          </div>
          ${seatsHtml}
        </div>
      </div>
    `;
  }

  // Clean geometric Roundtable graphic (orbital character nodes around center table, ZERO overlapping text!)
  const orbDots = seats.map((ent, idx) => {
    const angle = (-Math.PI / 2) + ((2 * Math.PI * idx) / n);
    const left = (50 + 39 * Math.cos(angle)).toFixed(1);
    const top = (50 + 39 * Math.sin(angle)).toFixed(1);
    const joined = Number(stateCounts[ent] || 0);
    const active = joined > 0 || Number(contribsMap[ent] || 0) > 0;
    const isMe = highlightEntity && ent.toLowerCase() === highlightEntity.toLowerCase();
    return `
      <span class="rt-mini-seat ${active ? 'joined' : ''} ${isMe ? 'is-me' : ''}"
            style="left:${left}%;top:${top}%;--seat-color:${escapeHtml(group.color || '#4057D6')}"
            title="${escapeHtml(ent)}: ${joined} seated">
        ${active ? '<span class="rt-mini-head"></span>' : ''}
      </span>
    `;
  }).join('');

  const seatPills = seats.map((ent) => {
    const joined = Number(stateCounts[ent] || 0);
    const isLead = ent.toLowerCase() === (group.leadEntity || '').toLowerCase();
    const isMe = highlightEntity && ent.toLowerCase() === highlightEntity.toLowerCase();
    const active = joined > 0;
    return `
      <div class="rt-clean-seat ${active ? 'joined' : ''} ${isMe ? 'is-me' : ''}">
        <span class="rt-clean-dot" style="background:${active ? escapeHtml(group.color || '#4057D6') : '#CBD5E1'}"></span>
        <span class="rt-clean-name">${isLead ? '★ ' : ''}${escapeHtml(shortEntity(ent))}</span>
        <span class="rt-clean-cnt num">${joined}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="rt-clean-card ${group.status === 'active' ? 'is-active' : ''}">
      <div class="rt-ring-head">
        <span class="badge badge-cobalt">G${String(gn).padStart(2, '0')} · ${escapeHtml(group.name)}</span>
        <span class="badge ${group.status === 'active' ? 'badge-live' : 'badge-muted'} num">
          ${group.participantCount || 0}👥 · ${group.contributionCount || 0}💡
        </span>
      </div>

      <div class="rt-clean-body">
        <div class="rt-mini-table" style="--grp-accent:${escapeHtml(group.color || '#4057D6')}">
          <div class="rt-mini-core">
            <img src="/static/assets/mascots/${escapeHtml(group.mascot || 'attu')}_${group.status === 'active' ? 'celebrate' : 'idle'}.webp" alt="">
          </div>
          ${orbDots}
        </div>
        <div class="rt-clean-roster">
          ${seatPills}
        </div>
      </div>

      ${showQuestion ? `
        <div class="rt-ring-q">
          ${escapeHtml(group.activeQuestion?.prompt || group.theme)}
        </div>
      ` : ''}
    </div>
  `;
}
