/** VSK Pledge — Moderator Control Panel */

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderPledgeModerator(ctx) {
  const { code, modKey, sessions, snap, entities, local } = ctx;

  if (!modKey) {
    return `
      <main class="pl-mod-shell" style="max-width:520px;margin-top:40px">
        <div class="pl-mod-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="pl-badge pl-badge-teal">VSK Action Wall · Moderator</span>
            <a class="pl-btn pl-btn-ghost pl-btn-sm" href="/">← Home</a>
          </div>
          <h1 style="margin:0;font-family:var(--font-display);font-size:26px;color:var(--pl-navy)">Moderator Sign In</h1>
          <p style="margin:0;font-size:14px;color:var(--pl-ink-soft)">Enter the Moderator Key to create or manage a VSK Action Wall session.</p>
          <form id="pl-mod-login" style="display:grid;gap:12px">
            <input id="pl-mod-key-input" type="password" class="pl-input" placeholder="Moderator Key" required>
            <button type="submit" class="pl-btn pl-btn-teal">Unlock Moderator Panel →</button>
          </form>
        </div>
      </main>
    `;
  }

  if (!code || !snap) {
    return `
      <main class="pl-mod-shell">
        <header class="pl-mod-top">
          <div style="display:flex;align-items:center;gap:12px">
            <img src="/static/assets/icon_action_wall.webp" alt="VSK Action Wall" style="width:36px;height:36px;object-fit:contain">
            <div>
              <strong style="font-family:var(--font-display);font-size:19px;color:var(--pl-navy)">VSK Action Wall — Moderator Console</strong>
              <div style="font-size:12px;color:var(--pl-ink-soft)">National Consultation · Living Wall</div>
            </div>
          </div>
          <a class="pl-btn pl-btn-ghost pl-btn-sm" href="/">← VSK PLAY Home</a>
        </header>

        <div class="pl-mod-grid">
          <section class="pl-mod-card">
            <h2 style="margin:0;font-family:var(--font-display);font-size:20px;color:var(--pl-navy)">Create Action Wall Session</h2>
            <form id="pl-create-form" style="display:grid;gap:12px">
              <label style="font-size:13px;font-weight:700">Session Title
                <input id="pl-new-title" class="pl-input" value="National Consultation — VSK Action Wall" required>
              </label>
              <label style="font-size:13px;font-weight:700">Max Characters per Entry
                <input id="pl-new-chars" type="number" min="200" max="3000" class="pl-input" value="1500">
              </label>
              <label style="font-size:13px;font-weight:700">Reading Speed (WPM)
                <input id="pl-new-wpm" type="number" min="80" max="300" class="pl-input" value="150">
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer">
                <input id="pl-new-auto" type="checkbox" checked> Auto-approve incoming entries
              </label>
              <button type="submit" class="pl-btn pl-btn-teal">Create &amp; Launch Session →</button>
            </form>
          </section>

          <section class="pl-mod-card">
            <h2 style="margin:0;font-family:var(--font-display);font-size:20px;color:var(--pl-navy)">Recent Action Wall Sessions</h2>
            ${sessions.length ? `
              <div style="display:grid;gap:10px">
                ${sessions.map((s) => `
                  <div class="pl-pledge-row" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
                    <div>
                      <strong style="font-size:15px">${esc(s.title)}</strong>
                      <div style="font-size:12px;color:var(--pl-ink-soft)">Code: <b class="num">${esc(s.code)}</b> · ${s.totalPledges} entries · ${s.entityCount} entities</div>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      <a class="pl-btn pl-btn-sm pl-btn-teal" href="/pledge/moderator/${esc(s.code)}">Manage</a>
                      <a class="pl-btn pl-btn-sm pl-btn-ghost" target="_blank" href="/pledge/display/${esc(s.code)}">Auditorium ↗</a>
                      <button type="button" class="pl-btn pl-btn-sm pl-btn-ghost" data-pl-sess-rename="${esc(s.code)}" data-title="${esc(s.title)}">✎ Rename</button>
                      <button type="button" class="pl-btn pl-btn-sm" style="background:#B91C1C;border-color:#991B1B" data-pl-sess-del="${esc(s.code)}">Delete</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : `<p style="margin:0;color:var(--pl-ink-soft);font-size:14px">No Action Wall sessions yet. Create one on the left.</p>`}
          </section>
        </div>
      </main>
    `;
  }

  const st = snap.stats || {};
  const allPledges = snap.allPledges || [];
  const filterEntity = local.modFilterEntity || '';
  const filterStatus = local.modFilterStatus || 'all';
  const searchTxt = (local.modSearch || '').trim().toLowerCase();

  const visiblePledges = allPledges.filter((p) => {
    if (filterEntity && p.entityId !== filterEntity) return false;
    if (filterStatus !== 'all' && p.moderationStatus !== filterStatus) return false;
    if (searchTxt && !p.pledgeText.toLowerCase().includes(searchTxt) && !p.entityName.toLowerCase().includes(searchTxt)) return false;
    return true;
  });

  const coveragePct = st.approvedPledges ? Math.round((st.displayedPledges / st.approvedPledges) * 100) : 0;
  const displayUrl = `/pledge/display/${encodeURIComponent(code)}`;
  const playUrl = `${location.origin}/pledge/play/${encodeURIComponent(code)}`;

  return `
    <main class="pl-mod-shell">
      <header class="pl-mod-top">
        <div style="display:flex;align-items:center;gap:12px">
          <img src="/static/assets/icon_action_wall.webp" alt="VSK Pledge" style="width:36px;height:36px;object-fit:contain">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-family:var(--font-display);font-size:18px;color:var(--pl-navy)">${esc(snap.title)}</strong>
              <button type="button" class="pl-btn pl-btn-ghost pl-btn-sm" style="padding:3px 8px;font-size:11px" data-pl-sess-rename="${esc(code)}" data-title="${esc(snap.title)}">✏️ Rename</button>
            </div>
            <div style="font-size:12px;color:var(--pl-ink-soft)">Session <b class="num">${esc(code)}</b> · Status: <b>${snap.status.toUpperCase()}</b></div>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="pl-btn pl-btn-mustard pl-btn-sm" target="_blank" rel="noopener" href="${displayUrl}">📺 Open Action Wall ↗</a>
          <button type="button" class="pl-btn pl-btn-ghost pl-btn-sm" data-pl-cmd="fullscreen">⛶ Fullscreen Display</button>
          <a class="pl-btn pl-btn-ghost pl-btn-sm" href="/pledge/moderator">All Sessions</a>
        </div>
      </header>

      <section class="pl-mod-kpis">
        <div class="pl-mod-kpi"><small>Total Entries</small><b class="num">${st.totalPledges || 0}</b></div>
        <div class="pl-mod-kpi"><small>Approved</small><b class="num" style="color:var(--pl-teal)">${st.approvedPledges || 0}</b></div>
        <div class="pl-mod-kpi"><small>Pending Review</small><b class="num" style="color:#B45309">${st.pendingPledges || 0}</b></div>
        <div class="pl-mod-kpi"><small>Displayed</small><b class="num">${st.displayedPledges || 0} (${coveragePct}%)</b></div>
        <div class="pl-mod-kpi"><small>Entities Active</small><b class="num">${st.participatingEntities || 0} / ${st.totalEntities || 41}</b></div>
      </section>

      <div class="pl-mod-grid">
        <aside style="display:grid;gap:14px;min-width:0">
          <section class="pl-mod-card" style="text-align:center">
            <strong style="font-family:var(--font-display);font-size:15px;color:var(--pl-navy)">Participant QR Code</strong>
            <div style="width:148px;margin:0 auto;padding:6px;background:#FFF;border:2px solid var(--pl-navy);border-radius:12px">
              <img src="/api/pledge/sessions/${encodeURIComponent(code)}/qr" alt="Pledge QR" style="width:100%;height:auto;display:block">
            </div>
            <div class="num" style="font-family:var(--font-display);font-size:24px;font-weight:800;letter-spacing:0.14em;color:var(--pl-navy)">${esc(code)}</div>
            <div style="font-size:11px;color:var(--pl-ink-soft);word-break:break-all">${esc(playUrl)}</div>
          </section>

          <section class="pl-mod-card">
            <strong style="font-family:var(--font-display);font-size:15px;color:var(--pl-navy)">Session Settings &amp; Export</strong>
            <form id="pl-settings-form" style="display:grid;gap:8px">
              <label style="font-size:12px;font-weight:700">Submissions
                <select id="pl-set-status" class="pl-select">
                  <option value="open" ${snap.status === 'open' ? 'selected' : ''}>Open (Accepting Entries)</option>
                  <option value="closed" ${snap.status === 'closed' ? 'selected' : ''}>Closed</option>
                </select>
              </label>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                <label style="font-size:12px;font-weight:700">WPM
                  <input id="pl-set-wpm" type="number" min="80" max="300" class="pl-input" value="${snap.readingWpm}">
                </label>
                <label style="font-size:12px;font-weight:700">Max Chars
                  <input id="pl-set-chars" type="number" min="200" max="3000" class="pl-input" value="${snap.maxChars}">
                </label>
              </div>
              <label style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;cursor:pointer">
                <input id="pl-set-auto" type="checkbox" ${snap.autoApprove ? 'checked' : ''}> Auto-approve submissions
              </label>
              <button type="submit" class="pl-btn pl-btn-teal pl-btn-sm">Save Settings</button>
            </form>
            <div style="display:flex;gap:8px;border-top:1px solid var(--pl-line);padding-top:10px">
              <a class="pl-btn pl-btn-ghost pl-btn-sm" style="flex:1" href="/api/pledge/sessions/${encodeURIComponent(code)}/export?format=csv&mod_key=${encodeURIComponent(modKey)}">⬇ CSV</a>
              <a class="pl-btn pl-btn-ghost pl-btn-sm" style="flex:1" href="/api/pledge/sessions/${encodeURIComponent(code)}/export?format=json&mod_key=${encodeURIComponent(modKey)}">⬇ JSON</a>
            </div>
          </section>
        </aside>

        <div style="display:grid;gap:14px;min-width:0">
          <section class="pl-mod-card" id="pl-wall-controls">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
              <strong style="font-family:var(--font-display);font-size:16px;color:var(--pl-navy)">Action Wall Controls (Live Sync)</strong>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                <div style="display:inline-flex;border-radius:10px;overflow:hidden;border:1px solid rgba(23,62,85,.18);background:#fff">
                  <button type="button" class="pl-btn pl-btn-sm ${(snap.wallConfig?.displayMode || 'qr') === 'qr' ? 'pl-btn-teal' : 'pl-btn-ghost'}" id="pl-wc-mode-qr" style="border-radius:0;border:none" title="Show giant Joining QR on Auditorium Screen">
                    📱 Show QR
                  </button>
                  <button type="button" class="pl-btn pl-btn-sm ${snap.wallConfig?.displayMode === 'pledges' ? 'pl-btn-mustard' : 'pl-btn-ghost'}" id="pl-wc-mode-pledges" style="border-radius:0;border:none" title="Show Infinite Living Action Wall on Auditorium Screen">
                    🧱 Show Action Wall
                  </button>
                </div>
                <button type="button" class="pl-btn pl-btn-sm ${snap.wallConfig?.collectName ? 'pl-btn-mustard' : 'pl-btn-ghost'}" id="pl-wc-collect-name" title="Show or hide Name field on participant mobile form">
                  ${snap.wallConfig?.collectName ? '👤 Collect Name: ON' : '👤 Collect Name: OFF'}
                </button>
                <button type="button" class="pl-btn pl-btn-sm ${snap.wallConfig?.consentEnabled !== false ? 'pl-btn-teal' : 'pl-btn-ghost'}" id="pl-wc-consent" title="Require DPDP Consent when collecting participant Name">
                  ${snap.wallConfig?.consentEnabled !== false ? '🛡️ DPDP Consent: ON' : '🛡️ DPDP Consent: OFF'}
                </button>
                <button type="button" class="pl-btn pl-btn-sm ${snap.paused ? 'pl-btn-teal' : 'pl-btn-ghost'}" data-pl-cmd="${snap.paused ? 'resume' : 'pause'}">
                  ${snap.paused ? '▶ Resume Wall' : '⏸ Pause Wall'}
                </button>
                <button type="button" class="pl-btn pl-btn-sm pl-btn-mustard" data-pl-cmd="next_arrangement">⇄ Flip Lanes</button>
                <button type="button" id="pl-wc-apply" class="pl-btn pl-btn-teal pl-btn-sm">Sync Wall</button>
              </div>
            </div>
            ${(() => {
              const wc = snap.wallConfig || {};
              const dirs = wc.laneDirections || [1, -1, 1];
              return `
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;align-items:end">
                  <label style="font-size:12px;font-weight:700">Speed: <span id="pl-wc-gspeed-val" class="num">${wc.baseSpeed ?? 25} px/s</span>
                    <input id="pl-wc-gspeed" type="range" min="8" max="65" step="1" value="${wc.baseSpeed ?? 25}" style="width:100%">
                  </label>
                  <label style="font-size:12px;font-weight:700">Layout Lanes
                    <select id="pl-wc-layout" class="pl-select">
                      <option value="auto" ${(wc.layoutMode || 'auto') === 'auto' ? 'selected' : ''}>Auto (Adaptive)</option>
                      <option value="lanes_1" ${wc.layoutMode === 'lanes_1' ? 'selected' : ''}>1 Lane</option>
                      <option value="lanes_2" ${wc.layoutMode === 'lanes_2' ? 'selected' : ''}>2 Lanes</option>
                      <option value="lanes_3" ${wc.layoutMode === 'lanes_3' ? 'selected' : ''}>3 Lanes</option>
                    </select>
                  </label>
                  <label style="font-size:12px;font-weight:700">Typography: <span id="pl-wc-tscale-val" class="num">${(wc.typographyScale ?? 1.0).toFixed(2)}x</span>
                    <input id="pl-wc-tscale" type="range" min="0.75" max="1.45" step="0.05" value="${wc.typographyScale ?? 1.0}" style="width:100%">
                  </label>
                  <div style="display:flex;gap:4px;align-items:center">
                    ${[0, 1, 2].map((i) => `
                      <button type="button" class="pl-btn pl-btn-ghost pl-btn-sm" style="flex:1;padding:6px 4px;font-size:11px" data-wc-dir="${i}" data-dir="${dirs[i] ?? (i % 2 === 0 ? 1 : -1)}" title="Flip Lane ${i + 1}">
                        L${i + 1}: ${(dirs[i] ?? (i % 2 === 0 ? 1 : -1)) > 0 ? 'R←L' : 'L→R'}
                      </button>
                    `).join('')}
                  </div>
                </div>
                <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;font-weight:600;padding-top:4px;border-top:1px solid var(--pl-line)">
                  <label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input id="pl-wc-author" type="checkbox" ${wc.showAuthor !== false ? 'checked' : ''}> Author</label>
                  <label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input id="pl-wc-state" type="checkbox" ${wc.showState !== false ? 'checked' : ''}> State/UT</label>
                  <label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input id="pl-wc-qr" type="checkbox" ${wc.showQrOverlay !== false ? 'checked' : ''}> QR Overlay</label>
                  <label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input id="pl-wc-long" type="checkbox" ${wc.longPledgeSpotlight !== false ? 'checked' : ''}> Long Spotlight</label>
                </div>
                ${wc.collectName ? `
                  <div style="padding-top:8px;border-top:1px solid var(--pl-line);display:grid;gap:6px">
                    <label style="font-size:12px;font-weight:700;color:var(--pl-navy)">DPDP Consent Notice (Shown to Participants when Name is ON)
                      <textarea id="pl-wc-consent-text" class="pl-textarea" rows="2" maxlength="600" style="margin-top:4px;font-size:12px;min-height:54px">${esc(wc.consentText || 'Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and live display of my name for this National Consultation session.')}</textarea>
                    </label>
                    <div>
                      <button type="button" id="pl-wc-save-consent" class="pl-btn pl-btn-teal pl-btn-sm">Save Consent Text</button>
                    </div>
                  </div>
                ` : ''}
              `;
            })()}
          </section>

          <section class="pl-mod-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
            <h2 style="margin:0;font-family:var(--font-display);font-size:20px;color:var(--pl-navy)">Incoming Entries (${visiblePledges.length})</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input id="pl-mod-search" class="pl-input" style="width:180px;padding:7px 10px;font-size:13px" placeholder="Search text or State…" value="${esc(local.modSearch || '')}">
              <select id="pl-mod-entity-filter" class="pl-select" style="width:180px;padding:7px 10px;font-size:13px">
                <option value="">All 41 Entities</option>
                ${entities.map((e) => `<option value="${esc(e.id)}" ${filterEntity === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
              </select>
              <select id="pl-mod-status-filter" class="pl-select" style="width:130px;padding:7px 10px;font-size:13px">
                <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>All Status</option>
                <option value="approved" ${filterStatus === 'approved' ? 'selected' : ''}>Approved</option>
                <option value="pending" ${filterStatus === 'pending' ? 'selected' : ''}>Pending</option>
                <option value="hidden" ${filterStatus === 'hidden' ? 'selected' : ''}>Hidden</option>
              </select>
            </div>
          </div>

          <div style="display:grid;gap:10px;max-height:680px;overflow-y:auto">
            ${visiblePledges.length ? visiblePledges.map((p) => `
              <article class="pl-pledge-row">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:8px">
                    <strong style="color:var(--pl-navy)">${esc(p.entityName)}</strong>
                    <span class="pl-badge ${p.moderationStatus === 'approved' ? 'pl-badge-teal' : p.moderationStatus === 'pending' ? 'pl-badge-amber' : 'pl-badge-red'}">${esc(p.moderationStatus)}</span>
                    <span style="font-size:11px;color:var(--pl-ink-soft)">Shown ${p.displayCount}×</span>
                  </div>
                  <div style="display:flex;gap:6px">
                    ${p.moderationStatus !== 'approved' ? `<button type="button" class="pl-btn pl-btn-teal pl-btn-sm" data-pl-mod="${esc(p.id)}:approve">Approve</button>` : ''}
                    ${p.moderationStatus !== 'hidden' ? `<button type="button" class="pl-btn pl-btn-ghost pl-btn-sm" data-pl-mod="${esc(p.id)}:hide">Hide</button>` : ''}
                    ${p.moderationStatus !== 'rejected' ? `<button type="button" class="pl-btn pl-btn-ghost pl-btn-sm" data-pl-mod="${esc(p.id)}:reject">Reject</button>` : ''}
                  </div>
                </div>
                <p style="margin:0;font-size:14px;line-height:1.48;white-space:pre-wrap;overflow-wrap:anywhere">${esc(p.pledgeText)}</p>
              </article>
            `).join('') : `<p style="margin:0;color:var(--pl-ink-soft);font-size:14px">No pledges match the current filter.</p>`}
          </div>
        </section>
        </div>
      </div>
    </main>
  `;
}

export function bindPledgeModerator(root, ctx) {
  const { code, modKey, local, rerender, refreshState, toast } = ctx;

  const loginForm = root.querySelector('#pl-mod-login');
  if (loginForm) {
    loginForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const k = root.querySelector('#pl-mod-key-input').value.trim();
      if (!k) return;
      ctx.setModKey(k);
    });
    return;
  }

  root.querySelectorAll('[data-pl-sess-rename]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const scode = btn.dataset.plSessRename;
      const nextTitle = prompt('Rename Action Wall Session:', btn.dataset.title || '')?.trim();
      if (!nextTitle) return;
      const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(scode)}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': modKey },
        body: JSON.stringify({ title: nextTitle }),
      });
      if (res.ok) {
        const s = ctx.sessions.find((x) => x.code === scode);
        if (s) s.title = nextTitle;
        if (ctx.snap && ctx.snap.code === scode) ctx.snap.title = nextTitle;
        toast('Session renamed');
        if (code) await refreshState();
        else rerender();
      } else {
        toast('Could not rename session');
      }
    });
  });

  const createForm = root.querySelector('#pl-create-form');
  if (createForm) {

    root.querySelectorAll('[data-pl-sess-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const scode = btn.dataset.plSessDel;
        if (!confirm(`Delete Action Wall session ${scode} permanently?`)) return;
        const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(scode)}`, {
          method: 'DELETE',
          headers: { 'X-Moderator-Key': modKey },
        });
        if (res.ok) {
          ctx.sessions = ctx.sessions.filter((x) => x.code !== scode);
          toast(`Deleted session ${scode}`);
          rerender();
        } else {
          toast('Could not delete session');
        }
      });
    });
    createForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        const res = await fetch('/api/pledge/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': modKey },
          body: JSON.stringify({
            title: root.querySelector('#pl-new-title').value.trim(),
            maxChars: Number(root.querySelector('#pl-new-chars').value || 1500),
            readingWpm: Number(root.querySelector('#pl-new-wpm').value || 150),
            autoApprove: root.querySelector('#pl-new-auto').checked,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not create session.');
        location.href = `/pledge/moderator/${encodeURIComponent(data.code)}`;
      } catch (err) {
        toast(err.message);
      }
    });
    return;
  }

  const pushWallConfig = async (overrides = {}) => {
    const dirs = [0, 1, 2].map((i) => {
      const b = root.querySelector(`[data-wc-dir="${i}"]`);
      return Number(b?.dataset.dir || (i % 2 === 0 ? 1 : -1));
    });
    const laneCountMap = { auto: 3, lanes_1: 1, lanes_2: 2, lanes_3: 3 };
    const layoutMode = root.querySelector('#pl-wc-layout')?.value || 'auto';
    const wallConfig = {
      baseSpeed: Number(root.querySelector('#pl-wc-gspeed')?.value || 25),
      globalSpeed: Number(root.querySelector('#pl-wc-gspeed')?.value || 25) / 25,
      laneSpeeds: [0, 1, 2].map((i) => Number(root.querySelector(`#pl-wc-lspeed-${i}`)?.value || 25)),
      laneDirections: dirs,
      layoutMode,
      laneCount: laneCountMap[layoutMode] || 3,
      density: root.querySelector('#pl-wc-density')?.value || 'balanced',
      typographyScale: Number(root.querySelector('#pl-wc-tscale')?.value || 1.0),
      showAuthor: Boolean(root.querySelector('#pl-wc-author')?.checked),
      showState: Boolean(root.querySelector('#pl-wc-state')?.checked),
      collectName: Boolean(ctx.snap?.wallConfig?.collectName),
      consentEnabled: ctx.snap?.wallConfig?.consentEnabled !== false,
      consentText: root.querySelector('#pl-wc-consent-text')?.value ?? ctx.snap?.wallConfig?.consentText ?? '',
      displayMode: ctx.snap?.wallConfig?.displayMode === 'pledges' ? 'pledges' : 'qr',
      showQrOverlay: Boolean(root.querySelector('#pl-wc-qr')?.checked),
      longPledgeSpotlight: Boolean(root.querySelector('#pl-wc-long')?.checked),
      ...overrides,
    };
    try {
      const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(code)}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': modKey },
        body: JSON.stringify({ wallConfig }),
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Failed to sync wall controls.');
      toast('Wall controls synced live!');
      await refreshState();
    } catch (err) {
      toast(err.message);
    }
  };

  const gsIn = root.querySelector('#pl-wc-gspeed');
  const gsVal = root.querySelector('#pl-wc-gspeed-val');
  if (gsIn && gsVal) {
    gsIn.addEventListener('input', () => { gsVal.textContent = `${Number(gsIn.value)} px/s`; });
  }
  const tsIn = root.querySelector('#pl-wc-tscale');
  const tsVal = root.querySelector('#pl-wc-tscale-val');
  if (tsIn && tsVal) {
    tsIn.addEventListener('input', () => { tsVal.textContent = `${Number(tsIn.value).toFixed(2)}x`; });
  }
  root.querySelectorAll('[data-wc-dir]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cur = Number(btn.dataset.dir || 1);
      const nxt = -cur;
      btn.dataset.dir = String(nxt);
      btn.textContent = `L${Number(btn.dataset.wcDir) + 1}: ${nxt > 0 ? 'R←L' : 'L→R'}`;
      pushWallConfig();
    });
  });
  const wcApplyBtn = root.querySelector('#pl-wc-apply');
  if (wcApplyBtn) wcApplyBtn.addEventListener('click', () => pushWallConfig());
  const wcModeQrBtn = root.querySelector('#pl-wc-mode-qr');
  if (wcModeQrBtn) {
    wcModeQrBtn.addEventListener('click', () => pushWallConfig({ displayMode: 'qr' }));
  }
  const wcModePledgesBtn = root.querySelector('#pl-wc-mode-pledges');
  if (wcModePledgesBtn) {
    wcModePledgesBtn.addEventListener('click', () => pushWallConfig({ displayMode: 'pledges' }));
  }
  const wcCollectNameBtn = root.querySelector('#pl-wc-collect-name');
  if (wcCollectNameBtn) {
    wcCollectNameBtn.addEventListener('click', () => {
      const nextCollect = !Boolean(ctx.snap?.wallConfig?.collectName);
      pushWallConfig({ collectName: nextCollect, ...(nextCollect ? { consentEnabled: true } : {}) });
    });
  }
  const wcConsentBtn = root.querySelector('#pl-wc-consent');
  if (wcConsentBtn) {
    wcConsentBtn.addEventListener('click', () => pushWallConfig({ consentEnabled: ctx.snap?.wallConfig?.consentEnabled === false }));
  }
  const wcSaveConsentBtn = root.querySelector('#pl-wc-save-consent');
  if (wcSaveConsentBtn) {
    wcSaveConsentBtn.addEventListener('click', () => pushWallConfig());
  }

  const settingsForm = root.querySelector('#pl-settings-form');
  if (settingsForm) {
    settingsForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(code)}/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': modKey },
          body: JSON.stringify({
            status: root.querySelector('#pl-set-status').value,
            readingWpm: Number(root.querySelector('#pl-set-wpm').value || 150),
            maxChars: Number(root.querySelector('#pl-set-chars').value || 1500),
            autoApprove: root.querySelector('#pl-set-auto').checked,
          }),
        });
        if (!res.ok) throw new Error((await res.json()).error || 'Failed to save settings.');
        toast('Settings updated');
        await refreshState();
      } catch (err) {
        toast(err.message);
      }
    });
  }

  root.querySelectorAll('[data-pl-cmd]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const command = btn.dataset.plCmd;
      try {
        const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(code)}/control`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': modKey },
          body: JSON.stringify({ command }),
        });
        if (!res.ok) throw new Error((await res.json()).error || 'Command failed.');
        toast(`Display: ${command.replace('_', ' ')}`);
        await refreshState();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  root.querySelectorAll('[data-pl-mod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [pid, action] = btn.dataset.plMod.split(':');
      try {
        const res = await fetch(`/api/pledge/sessions/${encodeURIComponent(code)}/moderate/${encodeURIComponent(pid)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': modKey },
          body: JSON.stringify({ action }),
        });
        if (!res.ok) throw new Error((await res.json()).error || 'Moderation failed.');
        await refreshState();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  const searchEl = root.querySelector('#pl-mod-search');
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      local.modSearch = searchEl.value;
      rerender();
    });
  }
  const entEl = root.querySelector('#pl-mod-entity-filter');
  if (entEl) {
    entEl.addEventListener('change', () => {
      local.modFilterEntity = entEl.value;
      rerender();
    });
  }
  const stEl = root.querySelector('#pl-mod-status-filter');
  if (stEl) {
    stEl.addEventListener('change', () => {
      local.modFilterStatus = stEl.value;
      rerender();
    });
  }
}
