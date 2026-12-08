/** Shared Visual Roundtable Circular Seating Component (VSK PLAY Design Tokens) */
import { escapeHtml } from './api.js';

const SHORT_ENTITY = {
  'Andaman & Nicobar Islands': 'A&N Islands',
  'Dadra & Nagar Haveli & Daman & Diu': 'DNH & DD',
  'Arunachal Pradesh': 'Arunachal',
  'Himachal Pradesh': 'Himachal',
  'Jammu & Kashmir': 'J&K',
  'Madhya Pradesh': 'Madhya Pr.',
  'Uttar Pradesh': 'Uttar Pr.',
  'Andhra Pradesh': 'Andhra Pr.',
};

export function shortEntity(name) {
  return SHORT_ENTITY[name] || name;
}

/**
 * Renders a circular Roundtable conference diagram with the D1 mascot & theme
 * at the table center and States/UTs + Autonomous Body seated radially around it.
 */
export function renderRoundtableRing(group, { stateCounts = {}, size = 'md', highlightEntity = '', showQuestion = false } = {}) {
  const gn = group.groupNumber;
  const states = group.statesUts || [];
  const ab = group.autonomousBody;
  // Build seat list: all States/UTs plus Autonomous Body if distinct from NCERT lead
  const seats = [...states];
  if (ab && !seats.some((s) => s.toLowerCase() === ab.toLowerCase())) {
    seats.push(ab);
  }
  const n = Math.max(1, seats.length);
  const contribsMap = group.stateContribs || {};

  // Geometry percentages inside square/wide container
  const radiusX = size === 'lg' ? 40 : size === 'sm' ? 37 : 38.5;
  const radiusY = size === 'lg' ? 39 : size === 'sm' ? 37 : 38.5;

  const seatsHtml = seats.map((ent, idx) => {
    const angle = (-Math.PI / 2) + ((2 * Math.PI * idx) / n);
    const left = (50 + radiusX * Math.cos(angle)).toFixed(2);
    const top = (50 + radiusY * Math.sin(angle)).toFixed(2);
    const joined = Number(stateCounts[ent] || 0);
    const ideas = Number(contribsMap[ent] || 0);
    const isLead = ent.toLowerCase() === (group.leadEntity || '').toLowerCase();
    const isMe = highlightEntity && ent.toLowerCase() === highlightEntity.toLowerCase();
    const isAB = ent === ab;
    const active = joined > 0 || ideas > 0;

    return `
      <div class="rt-seat ${active ? 'joined' : 'empty'} ${isMe ? 'is-me' : ''} ${isLead ? 'is-lead' : ''}"
           style="left:${left}%;top:${top}%;--seat-color:${escapeHtml(group.color || '#4057D6')}"
           title="${escapeHtml(ent)}: ${joined} official(s), ${ideas} pointer(s)">
        <span class="rt-seat-avatar" aria-hidden="true">
          ${active ? `
            <span class="rt-person-figure">
              <span class="rt-person-head"></span>
              <span class="rt-person-body"></span>
            </span>
          ` : `<span class="rt-empty-dot"></span>`}
          ${joined > 0 ? `<span class="rt-seat-badge num">${joined}</span>` : ''}
        </span>
        <span class="rt-seat-label">${isLead ? '★ ' : isAB ? '🏛 ' : ''}${escapeHtml(shortEntity(ent))}</span>
        ${ideas > 0 && size !== 'sm' ? `<span class="rt-seat-ideas num">${ideas}💡</span>` : ''}
      </div>
    `;
  }).join('');

  return `
    <div class="rt-ring-card rt-ring-${size} ${group.status === 'active' ? 'is-active' : ''}" style="--grp-accent:${escapeHtml(group.color || '#4057D6')}">
      <div class="rt-ring-head">
        <div style="display:flex;align-items:center;gap:6px;min-width:0">
          <span class="badge badge-cobalt">G${String(gn).padStart(2, '0')} · ${escapeHtml(group.name)}</span>
          ${isFinite(gn) ? `<span class="badge badge-amber" style="font-size:10px">Lead: ${escapeHtml(shortEntity(group.leadEntity))}</span>` : ''}
        </div>
        <span class="badge ${group.status === 'active' ? 'badge-live' : group.status === 'approved' ? 'badge-live' : 'badge-muted'} num">
          ${group.participantCount || 0}👥 · ${group.contributionCount || 0}💡
        </span>
      </div>

      <div class="rt-arena">
        <div class="rt-table-ring"></div>
        <div class="rt-table-core">
          <img src="/static/assets/mascots/${escapeHtml(group.mascot || 'attu')}_${group.status === 'active' ? 'celebrate' : 'idle'}.webp" alt="${escapeHtml(group.name)}">
          ${size === 'lg' ? `<strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(group.autonomousBody)}</small>` : `<small class="num">Q${(group.currentQIndex || 0) + 1}/${group.totalEnabledQuestions || 0}</small>`}
        </div>
        ${seatsHtml}
      </div>

      ${showQuestion ? `
        <div class="rt-ring-q">
          ${escapeHtml(group.activeQuestion?.prompt || group.theme)}
        </div>
      ` : ''}
    </div>
  `;
}
