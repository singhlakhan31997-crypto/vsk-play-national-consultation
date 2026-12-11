/** VSK Roundtable Overhead Conference Table SVG (ported from vsk-roundtable.html + wired to live state) */
import { escapeHtml } from './api.js';

const TABLE_COLORS = {
  1: '#EAB547', // Attendance (Marigold)
  2: '#A595DB', // Administration (Lavender)
  3: '#E98C7E', // Accreditation (Terracotta)
  4: '#75C0DE', // Adaptive Learning (Sky Blue)
  5: '#79C9A4', // Assessment (Mint)
  6: '#B5CF67', // Artificial Intelligence (Pistachio)
};

const GROUP_PALETTE = {
  1: { bg: '#FFF7DF', border: '#EAB547', pill: '#EAB547', ink: '#19263D' },
  2: { bg: '#F4F1FF', border: '#A595DB', pill: '#A595DB', ink: '#19263D' },
  3: { bg: '#FFF0ED', border: '#E98C7E', pill: '#E98C7E', ink: '#19263D' },
  4: { bg: '#ECF8FE', border: '#75C0DE', pill: '#75C0DE', ink: '#19263D' },
  5: { bg: '#ECFBF2', border: '#79C9A4', pill: '#79C9A4', ink: '#19263D' },
  6: { bg: '#F6FBE4', border: '#B5CF67', pill: '#B5CF67', ink: '#19263D' },
};

const WRAP_MAP = {
  'Andaman & Nicobar Islands': 'Andaman &|Nicobar Islands',
  'Arunachal Pradesh': 'Arunachal|Pradesh',
  'Dadra & Nagar Haveli & Daman & Diu': 'Dadra & Nagar Haveli|& Daman & Diu',
};

const GROUP_ICON_MAP = {
  1: 'attendance',
  2: 'administration',
  3: 'accreditation',
  4: 'adaptive_learning',
  5: 'assessment',
  6: 'ai_insights',
  attu: 'attendance',
  admi: 'administration',
  accu: 'accreditation',
  adap: 'adaptive_learning',
  assi: 'assessment',
  aivi: 'ai_insights',
};

export function groupIconUrl(g) {
  const key = GROUP_ICON_MAP[g?.mascot] || GROUP_ICON_MAP[g?.key] || GROUP_ICON_MAP[g?.groupNumber] || (g?.mascot) || 'attendance';
  return `/static/assets/icons/${key}.webp`;
}

export function groupColors(gn) {
  return GROUP_PALETTE[gn] || GROUP_PALETTE[1];
}

export function shortEntity(name) {
  return name;
}

/** Order 7 seats with Lead State/Institution at top (index 0), 5 other States/UTs, and AB at index 6. */
function orderedSeats(group) {
  const lead = group.leadEntity;
  const ab = group.autonomousBody;
  const others = (group.statesUts || []).filter((s) => s.toLowerCase() !== lead.toLowerCase());
  const seats = [lead, ...others];
  if (ab && ab.toLowerCase() !== lead.toLowerCase() && !seats.some((s) => s.toLowerCase() === ab.toLowerCase())) {
    seats.push(ab);
  }
  return seats;
}

/** Renders the exact overhead wooden conference table SVG from vsk-roundtable.html with live server counts. */
export function renderRoundtableRing(group, { stateCounts = {}, highlightEntity = '', showQuestion = false, largeFonts = false } = {}) {
  const gn = group.groupNumber;
  const color = TABLE_COLORS[gn] || '#EAB547';
  const title = group.name || '';
  const seats = orderedSeats(group);
  const counts = seats.map((s) => Number(stateCounts[s] || 0));
  const totalJoined = Number(group.participantCount ?? counts.reduce((a, b) => a + b, 0));

  const cx = 210;
  const cy = 178;
  const pos = [[210, 29], [350, 81], [350, 185], [315, 310], [105, 310], [70, 185], [70, 81]];

  let chairs = '';
  let labels = '';
  let papers = '';

  seats.forEach((rawState, i) => {
    const p = pos[i % pos.length];
    const [x, y] = p;
    const angle = (i * 360) / Math.max(1, seats.length);
    const a = (angle * Math.PI) / 180;
    const display = WRAP_MAP[rawState] || rawState;
    const lines = display.split('|');
    const w = i === 0 ? 214 : 150;
    const chairX = cx + 100 * Math.sin(a);
    const chairY = cy - 100 * Math.cos(a);
    const isMe = highlightEntity && rawState.toLowerCase() === highlightEntity.toLowerCase();
    const fsBase = largeFonts ? 15 : 13.5;
    const fsSmall = largeFonts ? 12.5 : 11.5;
    const badgeR = largeFonts ? 14 : 13;
    const badgeFs = largeFonts ? 14 : 13;

    chairs += `
      <g transform="translate(${cx} ${cy}) rotate(${angle})">
        <rect x="-24" y="-118" width="48" height="39" rx="12" fill="#26334b"/>
        <rect x="-20" y="-116" width="40" height="25" rx="9" fill="${color}"/>
        <rect x="-16" y="-99" width="32" height="22" rx="6" fill="${color}"/>
        <path d="M-23 -101 V-85 M23 -101 V-85" stroke="#26334b" stroke-width="5" stroke-linecap="round"/>
      </g>`;

    papers += `
      <g transform="translate(${cx} ${cy}) rotate(${angle})">
        <rect x="-10" y="-76" width="20" height="14" rx="2" fill="white" stroke="#a8b5c8"/>
        <path d="M-7 -72 H7 M-7 -68 H7" stroke="#a8b5c8"/>
        <circle cx="16" cy="-62" r="3" fill="#26334b"/>
        <path d="M16 -62 Q22 -68 19 -74" fill="none" stroke="#26334b" stroke-width="1.8"/>
      </g>`;

    labels += `
      <path d="M${chairX.toFixed(1)} ${chairY.toFixed(1)} L${x} ${y}" stroke="${color}" stroke-width="1.5" fill="none"/>
      <g transform="translate(${x} ${y})">
        <rect x="${-w / 2}" y="-25" width="${w}" height="50" rx="10"
              fill="${i === 0 ? color : isMe ? '#fff8e6' : '#fff'}"
              stroke="${isMe ? '#26334b' : color}" stroke-width="${isMe ? '2.5' : '1.8'}"/>
        ${lines.map((l, j) => `
          <text x="-12" y="${lines.length === 1 ? 5 : -4 + j * 15}" font-size="${l.length > 18 ? fsSmall : fsBase}"
                font-weight="800" text-anchor="middle" fill="#19263d">${escapeHtml((i === 0 ? '★ ' : '') + l)}</text>
        `).join('')}
        <circle cx="${w / 2 - 16}" cy="0" r="${badgeR}" fill="${counts[i] > 0 ? '#dff4e9' : '#eef0f5'}"/>
        <text x="${w / 2 - 16}" y="5" text-anchor="middle" font-size="${badgeFs}" font-weight="800" fill="${counts[i] > 0 ? '#176d53' : '#657087'}">${counts[i]}</text>
      </g>`;
  });

  const titleLines = title.length > 15 ? title.split(' ') : [title];

  return `
    <article class="rt-table-card ${group.status === 'active' ? 'is-active' : ''}">
      <svg viewBox="-16 -6 452 356" role="img" aria-label="${escapeHtml(title)} roundtable">
        <ellipse cx="210" cy="185" rx="90" ry="87" fill="#e4e7ef"/>
        ${chairs}
        <circle cx="210" cy="184" r="85" fill="#b18b65"/>
        <circle cx="210" cy="178" r="85" fill="#f2dec3" stroke="#c4a17b" stroke-width="1.5"/>
        <circle cx="210" cy="178" r="80" fill="none" stroke="#fff8ed" stroke-width="2"/>
        ${papers}
        <circle cx="210" cy="178" r="57" fill="#fffdf7" stroke="${color}" stroke-width="2.2"/>
        <image href="${groupIconUrl(group)}" x="197" y="109" width="26" height="26"/>
        <rect x="172" y="136" width="76" height="17" rx="8.5" fill="${color}"/>
        <text x="210" y="148" text-anchor="middle" font-size="11" font-weight="800" fill="#19263d">GROUP 0${gn}</text>
        ${titleLines.map((l, j) => `
          <text x="210" y="${titleLines.length === 1 ? 172 : 165 + j * 15}" text-anchor="middle" font-size="${largeFonts ? 15 : 14}" font-weight="800" fill="#19263d">${escapeHtml(l)}</text>
        `).join('')}
        <text x="210" y="207" text-anchor="middle" font-size="${largeFonts ? 34 : 30}" font-weight="800" fill="#19263d">${totalJoined}</text>
        <text x="210" y="222" text-anchor="middle" font-size="${largeFonts ? 12 : 11}" font-weight="700" fill="#657087">${showQuestion ? `${group.contributionCount || 0} Ideas` : 'Joined'}</text>
        ${labels}
      </svg>
      ${showQuestion ? `
        <div class="rt-vsk-q">
          <span class="num" style="color:var(--indigo);font-weight:800;margin-right:4px">Q${(group.currentQIndex || 0) + 1}:</span>
          ${escapeHtml(group.activeQuestion?.prompt || group.theme)}
        </div>
      ` : ''}
    </article>
  `;
}
