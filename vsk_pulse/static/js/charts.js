import { escapeHtml } from './api.js';

const PILLAR_COLORS = [
  '#4057D6', // Indigo
  '#26B88F', // Mint
  '#FFBE45', // Marigold
  '#F47C68', // Terracotta
  '#8A6EE8', // Lavender
  '#39A3E8', // Sky
];

export function renderResultsView(q, results, { large = false } = {}) {
  if (!q) return '';
  if (!results) {
    return `<div style="padding:36px;text-align:center;color:var(--ink-mut);font-weight:700">Results hidden by Moderator until reveal.</div>`;
  }

  const t = q.qType;
  if (t === 'single_choice' || t === 'multiple_choice') {
    const isMulti = t === 'multiple_choice';
    const bars = results.bars || [];
    const maxCnt = Math.max(1, ...bars.map((b) => b.count));

    if (large && bars.length >= 2 && bars.length <= 6) {
      return `
        <div>
          <div class="menti-columns" style="--cols:${bars.length}">
            ${bars.map((b, i) => {
              const isLeader = b.count > 0 && b.count === maxCnt;
              const hPct = results.totalAccepted ? Math.max(6, Math.round((b.count / maxCnt) * 100)) : 5;
              const col = PILLAR_COLORS[i % PILLAR_COLORS.length];
              return `
                <div class="menti-col ${isLeader ? 'leader' : ''}">
                  ${isLeader ? `<span class="menti-crown">★ Leading</span>` : ''}
                  <div class="menti-stat">
                    ${isMulti
                      ? `<b class="num">${b.count}</b><small class="num">votes</small>`
                      : `<b class="num">${b.pct}%</b><small class="num">${b.count} votes</small>`}
                  </div>
                  <div class="menti-pillar-wrap">
                    <div class="menti-pillar-fill" style="height:${hPct}%;background:${col}"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div style="display:grid;grid-template-columns:repeat(${bars.length},minmax(90px,1fr));gap:24px;padding:0 16px">
            ${bars.map((b) => `<div class="menti-label">${escapeHtml(b.label)}</div>`).join('')}
          </div>
        </div>
      `;
    }

    return `
      <div class="chart-bars">
        ${bars.map((b, i) => {
          const fillW = isMulti ? (b.count ? Math.max(4, Math.round((b.count / maxCnt) * 100)) : 0) : b.pct;
          return `
            <div class="bar-row">
              <div class="bar-meta">
                <span>${escapeHtml(b.label)}</span>
                <span class="num">${isMulti ? `<b>${b.count}</b> votes` : `<b>${b.count}</b> (${b.pct}%)`}</span>
              </div>
              <div class="bar-track" style="height:${large ? 18 : 13}px">
                <div class="bar-fill" style="width:${fillW}%;background:${PILLAR_COLORS[i % PILLAR_COLORS.length]}"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  if (t === 'yes_no') {
    const y = results.yes || { label: 'Yes', count: 0, pct: 0 };
    const n = results.no || { label: 'No', count: 0, pct: 0 };
    const r = 74;
    const circ = 2 * Math.PI * r;
    const yesArc = (y.pct / 100) * circ;

    if (large) {
      return `
        <div class="yesno-arena">
          <div class="yesno-box yes">
            <small style="font-weight:800;color:var(--mint-dark);text-transform:uppercase">${escapeHtml(y.label)}</small>
            <div class="num" style="font-family:var(--font-display);font-size:56px;font-weight:800;color:var(--mint-dark)">${y.pct}%</div>
            <span class="num" style="font-weight:700;color:var(--ink-soft)">${y.count} votes</span>
          </div>

          <div class="yesno-donut-wrap">
            <svg width="190" height="190" viewBox="0 0 190 190" style="transform:rotate(-90deg)">
              <circle cx="95" cy="95" r="${r}" fill="none" stroke="#FFE3A3" stroke-width="24"/>
              <circle cx="95" cy="95" r="${r}" fill="none" stroke="#26B88F" stroke-width="24"
                stroke-dasharray="${yesArc} ${circ}" stroke-linecap="round"/>
            </svg>
            <div class="yesno-donut-center">
              <b class="num" style="font-family:var(--font-display);font-size:30px;color:var(--ink)">${results.totalAccepted}</b>
              <small style="display:block;font-size:11px;font-weight:800;color:var(--ink-soft)">TOTAL</small>
            </div>
          </div>

          <div class="yesno-box no">
            <small style="font-weight:800;color:var(--marigold-dark);text-transform:uppercase">${escapeHtml(n.label)}</small>
            <div class="num" style="font-family:var(--font-display);font-size:56px;font-weight:800;color:var(--marigold-dark)">${n.pct}%</div>
            <span class="num" style="font-weight:700;color:var(--ink-soft)">${n.count} votes</span>
          </div>
        </div>
      `;
    }

    return `
      <div class="yesno-split">
        <div class="yesno-box yes">
          <small style="font-weight:800;color:var(--mint-dark);text-transform:uppercase">${escapeHtml(y.label)}</small>
          <div class="num" style="font-family:var(--font-display);font-size:36px;font-weight:800;color:var(--mint-dark)">${y.pct}%</div>
          <span class="num" style="font-weight:700;color:var(--ink-soft)">${y.count} responses</span>
        </div>
        <div class="yesno-box no">
          <small style="font-weight:800;color:var(--marigold-dark);text-transform:uppercase">${escapeHtml(n.label)}</small>
          <div class="num" style="font-family:var(--font-display);font-size:36px;font-weight:800;color:var(--marigold-dark)">${n.pct}%</div>
          <span class="num" style="font-weight:700;color:var(--ink-soft)">${n.count} responses</span>
        </div>
      </div>
    `;
  }

  if (t === 'rating') {
    const buckets = results.buckets || [];
    const maxB = Math.max(1, ...buckets.map((b) => b.count));
    const starsFilled = Math.round(Number(results.average || 0));
    const starText = '★'.repeat(starsFilled) + '☆'.repeat(Math.max(0, (results.scaleMax || 5) - starsFilled));

    if (large) {
      return `
        <div class="rating-summary" style="align-items:flex-end">
          <div class="rating-big">
            <small style="font-size:12px;font-weight:800;color:var(--marigold-dark)">AVERAGE</small>
            <b class="num" style="margin:6px 0">${results.average ?? 0}</b>
            <div style="color:var(--marigold-dark);font-size:22px;letter-spacing:2px;margin-bottom:4px">${starText}</div>
            <span class="num" style="font-size:13px;font-weight:700;color:var(--ink-soft)">out of ${results.scaleMax || 5} (${results.totalAccepted} votes)</span>
          </div>
          <div style="flex:1">
            <div class="menti-columns" style="--cols:${buckets.length};padding-top:0">
              ${buckets.map((bk, idx) => {
                const hPct = results.totalAccepted ? Math.max(6, Math.round((bk.count / maxB) * 100)) : 5;
                return `
                  <div class="menti-col">
                    <div class="menti-stat">
                      <b class="num" style="font-size:22px">${bk.pct}%</b>
                      <small class="num">${bk.count}</small>
                    </div>
                    <div class="menti-pillar-wrap" style="height:175px">
                      <div class="menti-pillar-fill" style="height:${hPct}%;background:${PILLAR_COLORS[idx % PILLAR_COLORS.length]}"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
            <div style="display:grid;grid-template-columns:repeat(${buckets.length},minmax(60px,1fr));gap:24px;padding:0 16px">
              ${buckets.map((bk) => `<div class="menti-label num">★ ${bk.value}</div>`).join('')}
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="rating-summary">
        <div class="rating-big" style="padding:14px 18px;min-width:130px">
          <small style="font-size:11px;font-weight:800;color:var(--ink-soft)">AVERAGE</small>
          <b class="num" style="font-size:36px">${results.average ?? 0}</b>
          <span class="num" style="font-size:12px;color:var(--ink-soft)">/ ${results.scaleMax || 5} (${results.totalAccepted})</span>
        </div>
        <div class="chart-bars" style="flex:1;min-width:220px">
          ${buckets.map((bk) => `
            <div class="bar-row">
              <div class="bar-meta"><span class="num">★ ${bk.value}</span><span class="num">${bk.count} (${bk.pct}%)</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${bk.pct}%"></div></div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  if (t === 'ranking') {
    const items = results.ranking || [];
    const maxScore = Math.max(1, ...items.map((x) => x.score));

    if (large && items.length >= 3) {
      // Stepped Olympic Podium order: #2 left, #1 tall center, #3 right
      const pod = [
        { item: items[1], cls: 'second', medal: '🥈 #2 Priority' },
        { item: items[0], cls: 'first', medal: '🥇 #1 Top Priority' },
        { item: items[2], cls: 'third', medal: '🥉 #3 Priority' },
      ];
      const rest = items.slice(3);
      return `
        <div>
          <div class="olympic-podium">
            ${pod.map((p) => `
              <div class="olympic-step ${p.cls}">
                <span style="font-size:13px;font-weight:800;color:var(--ink-soft)">${p.medal}</span>
                <h3 style="font-size:19px;margin:10px 0 8px;line-height:1.25">${escapeHtml(p.item.label)}</h3>
                <div class="num" style="font-size:13px;font-weight:800;color:var(--indigo)">
                  Avg Rank #${p.item.avgRank || '–'} · ${p.item.firstCount} #1 votes
                </div>
              </div>
            `).join('')}
          </div>
          ${rest.length ? `
            <div class="chart-bars">
              ${rest.map((it, idx) => `
                <div class="bar-row">
                  <div class="bar-meta">
                    <span><b class="num">#${idx + 4}</b> ${escapeHtml(it.label)}</span>
                    <span class="num">Avg rank #${it.avgRank || '–'}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((it.score / maxScore) * 100)}%"></div></div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    return `
      <div class="chart-bars">
        ${items.map((it, idx) => `
          <div class="bar-row">
            <div class="bar-meta">
              <span><b class="num">#${idx + 1}</b> ${escapeHtml(it.label)}</span>
              <span class="num">Avg rank ${it.avgRank || '–'} · ${it.firstCount} #1 votes</span>
            </div>
            <div class="bar-track" style="height:${large ? 18 : 13}px">
              <div class="bar-fill" style="width:${Math.round((it.score / maxScore) * 100)}%;background:${idx === 0 ? 'var(--mint)' : 'var(--indigo)'}"></div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  if (t === 'word_cloud') {
    return `<div class="wordcloud-stage" id="wc-stage-${escapeHtml(q.id)}"></div>`;
  }

  if (t === 'open_text') {
    const cards = results.cards || [];
    if (!cards.length) {
      return `<div style="padding:36px;text-align:center;color:var(--ink-mut);font-weight:700">Waiting for written responses…</div>`;
    }
    const visibleCards = large ? cards.slice(0, 6) : cards;
    const latest = cards[0];
    return `
      <div>
        ${large && latest ? `
          <div class="wall-spotlight">
            <div style="min-width:0">
              <span class="badge badge-cobalt" style="margin-bottom:4px">${latest.isPinned ? '📌 Pinned Highlight' : '✦ Latest Live Input'}</span>
              <div style="font-family:var(--font-display);font-size:20px;font-weight:800;line-height:1.25">“${escapeHtml(latest.text)}”</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <span class="badge badge-live">${escapeHtml(latest.stateUt || 'Delegate')}</span>
              ${cards.length > visibleCards.length ? `<small style="display:block;margin-top:4px;font-weight:700;color:var(--ink-soft)" class="num">Showing ${visibleCards.length} of ${results.totalAccepted}</small>` : ''}
            </div>
          </div>
        ` : ''}
        <div class="response-wall ${large ? 'auditorium' : ''}">
          ${visibleCards.map((c, idx) => `
            <div class="response-card tint-${idx % 4} ${c.isPinned ? 'pinned' : ''}">
              <p style="margin:0 0 6px;font-weight:600;line-height:1.35">“${escapeHtml(c.text)}”</p>
              <small style="color:var(--ink-mut);font-weight:800">${c.isPinned ? '📌 Pinned · ' : ''}${escapeHtml(c.stateUt || 'Delegate')}</small>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  return '';
}
