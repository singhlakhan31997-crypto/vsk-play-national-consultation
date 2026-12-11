import { topBar, mascotImg, corpIcon, arcadeHref } from '../components.js';
import { escapeHtml, toast } from '../fx.js';
import { buildStarterGame, collectEditorFormIntoGame, renderGameEditorModal } from './host_editor.js';
import { initMiniGameState, renderMiniGameBody, bindInteractiveMission } from './mobile.js';

/**
 * 3. Dynamic Moderator Control Centre (`view=host`).
 * Includes:
 *  - Session Plan Builder (select preset, add/remove/reorder games, edit per-game timing)
 *  - Dynamic Game Library (search, filter, create custom games, edit questions/options)
 *  - Live Room Control (QR, LED/Analytics links, timer control, Lobby live playlist edit)
 */

function mechBadge(mechanics, type) {
  const m = (mechanics || []).find((x) => x.type === type);
  return m ? `${m.icon} ${m.label}` : type.toUpperCase();
}

function itemSummary(g) {
  if (g.type === 'runner') return `${(g.waves || []).length} checkpoints`;
  if (g.type === 'wire') return `${(g.nodes || []).length} wire pairs`;
  if (g.type === 'order') return `${(g.steps || []).length} steps`;
  if (g.type === 'lasso') return `${g.clusterCount || 8} cluster pts`;
  return `${(g.items || []).length} items`;
}

function sortPlans(plans = []) {
  return [...plans].sort((a, b) => (a.id === 'plan-classic-5' ? -1 : b.id === 'plan-classic-5' ? 1 : 0));
}

function ensureHostLocal(local, content, hostKey = '') {
  if (!local.host) {
    const games = content?.games || [];
    const plans = sortPlans(content?.plans || []);
    const firstPlan = plans.find((p) => p.id === 'plan-classic-5') || plans[0];
    const gMap = Object.fromEntries(games.map((g) => [g.id, g]));
    const playlist = (firstPlan?.items || []).map((it) => {
      const base = gMap[it.gameId];
      return base ? { ...JSON.parse(JSON.stringify(base)), duration: it.duration || base.duration || 35 } : null;
    }).filter(Boolean);

    local.host = {
      tab: 'launch',
      key: hostKey || '',
      loaded: false,
      loading: false,
      syncAttempted: false,
      games,
      plans,
      mechanics: content?.mechanics || [],
      activePlanId: firstPlan?.id || 'plan-classic-5',
      playlist,
      planName: firstPlan?.name || 'Custom Session Plan',
      startRound: 1,
      r2Cases: [0, 6, 7],
      pastRooms: [],
      pastRoomsLoaded: false,
      preview: null,
      filter: 'ALL',
      search: '',
      editing: null,
      roomDrawerOpen: false,
      dur: '0',
      auto: '1',
      teamMode: 'mixed',
      threshold: '100',
    };
  }
  return local.host;
}

function resolvePlanToPlaylist(planId, plans, games) {
  const plan = plans.find((p) => p.id === planId) || plans[0];
  if (!plan) return [];
  const gMap = Object.fromEntries(games.map((g) => [g.id, g]));
  return (plan.items || []).map((it) => {
    const gid = typeof it === 'string' ? it : it.gameId;
    const base = gMap[gid];
    if (!base) return null;
    const copy = JSON.parse(JSON.stringify(base));
    if (it.duration) copy.duration = Number(it.duration);
    return copy;
  }).filter(Boolean);
}

function renderSoloPreviewModal(preview, content) {
  if (!preview || !preview.game) return '';
  const g = preview.game;
  const fakeSnap = {
    code: 'TEST',
    config: { q_duration: Number(g.duration || 35) },
    stats: { submittedCurrent: 1, totalPlayers: 1 },
  };
  return `
    <div class="modal-backdrop" id="solo-preview-backdrop">
      <div class="modal-card solo-preview-card pop-in">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <div>
            <span class="pill" style="background:var(--mint-soft,#E5FBF3);border-color:var(--mint-dark);color:var(--mint-dark);font-size:11px">Solo Interactive Preview</span>
            <h3 style="margin:4px 0 0;font-size:18px">${escapeHtml(g.title)}</h3>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="solo-preview-close">✕ Close</button>
        </div>
        ${preview.submitted ? `
          <div class="card" style="text-align:center;background:#E8FBF4;border-color:var(--mint-dark)">
            <h2>✓ Test Complete!</h2>
            <p style="font-weight:700;color:var(--ink-soft)">Mistakes: ${preview.submitted.mistakes} · Ready to play live!</p>
            <button type="button" class="btn btn-sun btn-sm" id="solo-preview-retry">↻ Play Again</button>
          </div>
        ` : `<div id="solo-preview-stage" class="mobile-shell" style="padding:0;min-height:auto">${renderMiniGameBody({ ...g, index: 0 }, preview.mg, fakeSnap, Number(g.duration || 35))}</div>`}
      </div>
    </div>
  `;
}

export function renderHostDesk({ content, hostKey, lanInfo, soundEnabled, local = {} }) {
  const h = ensureHostLocal(local, content, hostKey);
  if (hostKey && !h.key && !h.syncAttempted) h.key = hostKey;
  const casesList = content?.cases || [];
  const totalSec = h.playlist.reduce((acc, g) => acc + Number(g.duration || 35), 0);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;

  const filteredGames = h.games.filter((g) => {
    if (h.filter !== 'ALL' && g.category !== h.filter) return false;
    if (h.search) {
      const q = h.search.toLowerCase();
      return `${g.title} ${g.pillar} ${g.prompt} ${g.type}`.toLowerCase().includes(q);
    }
    return true;
  });

  return `
    ${topBar({ content, soundEnabled, rightSlot: `<a class="btn btn-ghost btn-sm" href="/">← Back</a>` })}
    <main class="console-wrap">
      <section class="card" style="padding:14px 18px;margin-bottom:16px">
        <div class="host-auth-bar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:1">
            <span class="pill" style="background:var(--ivory)">${corpIcon('key', 14)} Moderator Access</span>
            <input id="host-key-input" name="vsk_mod_key" autocomplete="new-password" type="password" class="input" style="max-width:220px;min-height:42px;padding:8px 12px" value="${escapeHtml(h.key)}" placeholder="Enter Moderator Key">
            <button type="button" class="btn btn-sm ${h.loaded ? 'btn-mint' : 'btn-sun'}" id="host-unlock-btn">${h.loaded ? `${corpIcon('check', 14)} Library Synced` : `${corpIcon('unlock', 14)} Unlock & Sync`}</button>
          </div>
          <form id="host-recover-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <input id="host-recover-code" class="input" maxlength="6" placeholder="Room PIN (e.g. A4F91C)" style="width:185px;min-height:42px;padding:8px 12px;text-transform:uppercase">
            <button type="submit" class="btn btn-ghost btn-sm">Open Room →</button>
          </form>
        </div>
      </section>

      <div class="host-tabs">
        <button type="button" class="host-tab ${h.tab === 'launch' ? 'active' : ''}" data-host-tab="launch">${corpIcon('rocket', 15)} Launch Session</button>
        <button type="button" class="host-tab ${h.tab === 'zone' ? 'active' : ''}" data-host-tab="zone">${corpIcon('sliders', 15)} Custom Game Zone (${h.playlist.length})</button>
        <button type="button" class="host-tab ${h.tab === 'library' ? 'active' : ''}" data-host-tab="library">${corpIcon('bolt', 15)} Game Library (${h.games.length} Games)</button>
      </div>

      ${h.tab === 'launch' ? `
        <div class="console-grid">
          <section class="card pop-in">
            <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">Moderator Control Centre</span>
            <h1 style="font-size:32px;margin:4px 0 8px">Launch a National Session</h1>
            <p style="color:var(--ink-soft);margin:0 0 16px">Start Round 1 Arcade Rush (holds on Round 1 Winners until you launch Round 2), OR start straight at Round 2: The Suryapur Mystery.</p>

            <form id="host-create-form">
              <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:12px">
                <label class="field-label">
                  Session Plan / Game Mode
                  <select id="host-plan" class="select">
                    ${h.plans.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === h.activePlanId ? 'selected' : ''}>${escapeHtml(p.name)} (${p.items.length})</option>`).join('')}
                    ${h.activePlanId === '__custom__' ? `<option value="__custom__" selected>* Custom Game Zone Lineup (${h.playlist.length})</option>` : ''}
                  </select>
                </label>
                <label class="field-label">
                  Start Flow At
                  <select id="host-start-round" class="select">
                    <option value="1" ${Number(h.startRound) !== 2 ? 'selected' : ''}>Round 1 Full Show (Arcade → Winners → Round 2)</option>
                    <option value="2" ${Number(h.startRound) === 2 ? 'selected' : ''}>Direct Round 2: The Suryapur Mystery</option>
                  </select>
                </label>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                <label class="field-label">
                  Mission Timing Mode
                  <select id="host-dur" class="select">
                    <option value="0" ${h.dur === '0' ? 'selected' : ''}>Use Plan's Timing (${mins}m ${secs}s total)</option>
                    <option value="25" ${h.dur === '25' ? 'selected' : ''}>25 seconds (Fast Arcade)</option>
                    <option value="35" ${h.dur === '35' ? 'selected' : ''}>35 seconds (Recommended)</option>
                    <option value="45" ${h.dur === '45' ? 'selected' : ''}>45 seconds (Conclave Pace)</option>
                    <option value="60" ${h.dur === '60' ? 'selected' : ''}>60 seconds (Relaxed)</option>
                  </select>
                </label>
                <label class="field-label">
                  Auto-Advance Phases
                  <select id="host-auto" class="select">
                    <option value="1" ${h.auto !== '0' ? 'selected' : ''}>ON (Auto-transition steps)</option>
                    <option value="0" ${h.auto === '0' ? 'selected' : ''}>OFF (Manual pacing)</option>
                  </select>
                </label>
                <label class="field-label">
                  Team Allocation Mode
                  <select id="host-team-mode" class="select">
                    <option value="mixed" ${h.teamMode !== 'state_cluster' ? 'selected' : ''}>Mixed State/UT Squads (Recommended)</option>
                    <option value="state_cluster" ${h.teamMode === 'state_cluster' ? 'selected' : ''}>Same State Together (Clustered)</option>
                  </select>
                </label>
                <label class="field-label">
                  Early Auto-Reveal Threshold
                  <select id="host-threshold" class="select">
                    <option value="100" ${h.threshold === '100' ? 'selected' : ''}>Wait for 100% Active or Timer</option>
                    <option value="85" ${h.threshold === '85' ? 'selected' : ''}>85% Done (Best for 200+ Hall)</option>
                    <option value="0" ${h.threshold === '0' ? 'selected' : ''}>Full Timer / Manual Reveal Only</option>
                  </select>
                </label>
              </div>
              ${casesList.length ? `
                <div style="background:var(--bg);border:2px solid var(--line);border-radius:14px;padding:10px 12px;margin-bottom:12px">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                    <b style="font-size:12px;text-transform:uppercase;color:var(--indigo)">${corpIcon('search', 13)} Round 2 District Cases (${h.r2Cases.length} selected)</b>
                    <small style="color:var(--ink-soft);font-weight:700">1–6 cases</small>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:6px">
                    ${casesList.map((c) => {
                      const on = h.r2Cases.includes(c.index);
                      return `
                        <label style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:99px;border:1.5px solid ${on ? 'var(--indigo)' : 'var(--line)'};background:${on ? '#EEF2FF' : '#FFF'};font-size:12px;font-weight:700;cursor:pointer">
                          <input type="checkbox" data-r2-case-pick="${c.index}" ${on ? 'checked' : ''}>
                          <span>${c.index + 1}. ${escapeHtml(c.title)}</span>
                        </label>
                      `;
                    }).join('')}
                  </div>
                </div>
              ` : ''}
              <button type="submit" class="btn btn-sun btn-lg" style="width:100%">${corpIcon('rocket', 18)} Create Live Room →</button>
            </form>
          </section>

          <aside class="card" style="background:var(--ivory);display:flex;flex-direction:column;gap:12px">
            <img src="/assets/env/arrival_plaza.webp" alt="Arrival Plaza" style="border-radius:16px;border:2px solid var(--line)">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                <b style="font-size:16px">Queued Games (${h.playlist.length})</b>
                <span class="pill num" style="padding:2px 9px;font-size:12px">${corpIcon('clock', 13)} ${mins}m ${secs}s</span>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${h.playlist.map((g, idx) => `<span class="tag-chip">${idx + 1}. ${escapeHtml(g.title)} · ${g.duration}s</span>`).join('')}
              </div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-host-tab="zone">${corpIcon('sliders', 14)} Customize Games in Game Zone →</button>
            ${lanInfo?.lanIps?.length ? `<div style="background:#FFF;border:2px solid var(--line);border-radius:12px;padding:10px;font-size:12px"><b>LAN Venue Host URL:</b><br><code>http://${escapeHtml(lanInfo.lanIps[0])}:${lanInfo.port}/?view=host</code></div>` : ''}
          </aside>
        </div>

        <section class="card" style="margin-top:18px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
            <div>
              <span style="font-size:11px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.06em">Resume From Anywhere · No Restart Needed</span>
              <h2 style="font-size:22px;margin:2px 0">Past Sessions &amp; Live Round 2 Launcher</h2>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="host-refresh-rooms">↻ Refresh Sessions</button>
          </div>
          ${h.pastRooms.length ? `
            <div class="past-rooms-list">
              ${h.pastRooms.map((rm) => {
                const statusTxt = rm.round === 0
                  ? 'Lobby'
                  : rm.round === 1
                    ? (rm.phase === 'podium' ? 'R1 Winners Held' : `R1 · ${rm.phase}`)
                    : `R2 · ${rm.phase}`;
                return `
                  <div class="past-room-row">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                      <span class="led-code-big num" style="font-size:20px;padding:3px 10px">${escapeHtml(rm.code)}</span>
                      <span class="pill" style="font-size:12px;padding:4px 10px">${escapeHtml(statusTxt)}</span>
                      <span style="font-size:13px;font-weight:700;color:var(--ink-soft)">${rm.playersCount} players · ${rm.uniqueStates} states${rm.topTeam ? ` · Top: <b style="color:var(--indigo)">${escapeHtml(rm.topTeam)}</b>` : ''}</span>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      <a class="btn btn-ghost btn-sm" href="${arcadeHref(`?view=host&room=${encodeURIComponent(rm.code)}`)}">Resume Room →</a>
                      ${rm.round <= 1 ? `<button type="button" class="btn btn-mint btn-sm" data-past-r2="${escapeHtml(rm.code)}">${corpIcon('search', 14)} Resume at Round 2 →</button>` : ''}
                      <button type="button" class="btn btn-coral btn-sm" data-del-room="${escapeHtml(rm.code)}" title="Delete Room">${corpIcon('trash', 14)}</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<p style="font-size:13px;color:var(--ink-soft);margin:0">${h.key ? 'No past rooms saved on this server yet.' : 'Enter Moderator Key & click Unlock to browse & resume past sessions.'}</p>`}
        </section>
      ` : h.tab === 'zone' ? `
        <div class="console-grid">
          <section class="card pop-in">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px">
              <div>
                <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">Custom Session Builder</span>
                <h1 style="font-size:28px;margin:2px 0">Custom Game Zone</h1>
              </div>
              <span class="pill num" style="background:#EEF2FF;border-color:var(--indigo);color:var(--indigo)">⏱ ${h.playlist.length} Games · ${mins}m ${secs}s</span>
            </div>

            <div class="plan-picker-bar">
              <label class="field-label" style="margin:0;flex:1;min-width:210px">
                Load Plan into Game Zone
                <select id="host-plan" class="select">
                  ${h.plans.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === h.activePlanId ? 'selected' : ''}>${escapeHtml(p.name)} (${p.items.length})</option>`).join('')}
                  ${h.activePlanId === '__custom__' ? `<option value="__custom__" selected>* Custom Unsaved Lineup (${h.playlist.length})</option>` : ''}
                </select>
              </label>
              <button type="button" class="btn btn-sm btn-ghost" id="plan-save-as-btn" title="Save current lineup & timings as reusable Plan">💾 Save Plan</button>
              <button type="button" class="btn btn-sm btn-ghost" id="plan-export-btn" title="Export Session Plan as JSON">⬇ Export</button>
              <button type="button" class="btn btn-sm btn-ghost" id="plan-import-btn" title="Import Session Plan JSON">⬆ Import</button>
              <input type="file" id="plan-import-file" accept=".json" hidden>
              <button type="button" class="btn btn-sm btn-coral" id="plan-delete-btn" ${h.plans.length <= 1 || h.activePlanId === '__custom__' ? 'disabled' : ''}>🗑</button>
            </div>

            <div class="playlist-box">
              ${h.playlist.length ? h.playlist.map((g, i) => `
                <div class="playlist-row" data-pl-idx="${i}">
                  <span class="pl-num num">${i + 1}</span>
                  <div style="min-width:0;flex:1">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                      <b style="font-size:15px">${escapeHtml(g.title)}</b>
                      <span class="tag-chip">${escapeHtml(mechBadge(h.mechanics, g.type))}</span>
                    </div>
                    <small style="color:var(--ink-soft);font-weight:600">${escapeHtml(g.pillar || g.category)} · ${escapeHtml(itemSummary(g))}</small>
                  </div>
                  <div class="pl-actions">
                    <label class="pl-dur-wrap" title="Seconds for this game">
                      <span>⏱</span>
                      <input type="number" min="15" max="180" step="5" class="pl-dur-input num" data-pl-dur="${i}" value="${Number(g.duration || 35)}">
                      <span>s</span>
                    </label>
                    <button type="button" class="btn btn-ghost btn-xs" data-pl-edit="${i}" title="Edit questions & options">✎ Edit</button>
                    <button type="button" class="btn btn-ghost btn-xs" data-pl-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="btn btn-ghost btn-xs" data-pl-down="${i}" ${i === h.playlist.length - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" class="btn btn-coral btn-xs" data-pl-del="${i}" ${h.playlist.length <= 1 ? 'disabled' : ''}>✕</button>
                  </div>
                </div>
              `).join('') : `<p style="text-align:center;color:var(--ink-soft)">Add at least one game from the Game Library.</p>`}
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px">
              <button type="button" class="btn btn-mint btn-sm" data-host-tab="library">+ Add Games from Library</button>
              <button type="button" class="btn btn-ghost btn-sm" id="host-create-inline-game">+ Create Brand-New Game</button>
            </div>
          </section>

          <aside class="card" style="background:var(--ivory)">
            <span style="font-size:12px;font-weight:800;color:var(--terracotta-dark);text-transform:uppercase;letter-spacing:.08em">Ready to Go Live?</span>
            <h2 style="font-size:24px;margin:2px 0 12px">Launch Custom Plan</h2>
            <form id="host-create-form">
              <label class="field-label">
                Mission Timing Mode
                <select id="host-dur" class="select">
                  <option value="0" ${h.dur === '0' ? 'selected' : ''}>Use Each Game's Custom Time (${mins}m ${secs}s total)</option>
                  <option value="25" ${h.dur === '25' ? 'selected' : ''}>Override All: 25s</option>
                  <option value="35" ${h.dur === '35' ? 'selected' : ''}>Override All: 35s</option>
                  <option value="45" ${h.dur === '45' ? 'selected' : ''}>Override All: 45s</option>
                  <option value="60" ${h.dur === '60' ? 'selected' : ''}>Override All: 60s</option>
                </select>
              </label>
              <label class="field-label">
                Auto-Advance Phases
                <select id="host-auto" class="select">
                  <option value="1" ${h.auto !== '0' ? 'selected' : ''}>ON (Auto-transition rounds)</option>
                  <option value="0" ${h.auto === '0' ? 'selected' : ''}>OFF (Manual pacing)</option>
                </select>
              </label>
              <label class="field-label">
                Team Allocation Mode
                <select id="host-team-mode" class="select">
                  <option value="mixed" ${h.teamMode !== 'state_cluster' ? 'selected' : ''}>Mixed State/UT Squads</option>
                  <option value="state_cluster" ${h.teamMode === 'state_cluster' ? 'selected' : ''}>Same State Together</option>
                </select>
              </label>
              <label class="field-label">
                Early Auto-Reveal Threshold
                <select id="host-threshold" class="select">
                  <option value="100" ${h.threshold === '100' ? 'selected' : ''}>Wait for 100% Active or Timer</option>
                  <option value="85" ${h.threshold === '85' ? 'selected' : ''}>85% Done (Large Hall)</option>
                  <option value="0" ${h.threshold === '0' ? 'selected' : ''}>Full Timer Only</option>
                </select>
              </label>
              <button type="submit" class="btn btn-sun btn-lg" style="width:100%">🚀 Create Custom Room →</button>
            </form>
          </aside>
        </div>
      ` : `
        <section class="card pop-in">
          <div class="lib-toolbar">
            <div>
              <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">Custom &amp; Arcade Mini-Game Catalog</span>
              <h1 style="font-size:28px;margin:2px 0">VSK &amp; DPDP Game Library</h1>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-sun btn-sm" id="lib-new-game">+ Create New Custom Game</button>
              <button type="button" class="btn btn-ghost btn-sm" id="lib-reset-btn" title="Restore built-in VSK & DPDP games">↺ Restore Defaults</button>
              <button type="button" class="btn btn-mint btn-sm" data-host-tab="zone">← Custom Game Zone (${h.playlist.length})</button>
            </div>
          </div>

          <div class="lib-filters">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${['ALL', 'Arcade Action', 'DPDP & Security', 'Analytics & Spatial', 'VSK Architecture'].map((cat) => `
                <button type="button" class="btn btn-xs ${h.filter === cat ? '' : 'btn-ghost'}" data-lib-filter="${cat}">${cat === 'ALL' ? 'All Games' : cat}</button>
              `).join('')}
            </div>
            <input id="lib-search" class="input" style="max-width:250px;min-height:38px;padding:6px 12px;font-size:13px" value="${escapeHtml(h.search)}" placeholder="Search game or DPDP topic…">
          </div>

          <div class="lib-grid">
            ${filteredGames.map((g) => {
              const inPlanCount = h.playlist.filter((p) => p.id === g.id).length;
              const mascot = content.teams[g.teamIndex] || content.teams[0];
              return `
                <article class="lib-card">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                    <div style="display:flex;align-items:center;gap:8px">
                      ${mascotImg(mascot, 'idle', 40)}
                      <div>
                        <span class="tag-chip">${escapeHtml(mechBadge(h.mechanics, g.type))}</span>
                        <h3 style="font-size:18px;margin:3px 0 0">${escapeHtml(g.title)}</h3>
                      </div>
                    </div>
                    <span class="pill num" style="padding:3px 9px;font-size:12px">⏱ ${Number(g.duration || 35)}s</span>
                  </div>
                  <p style="font-size:13px;color:var(--ink-soft);margin:8px 0">${escapeHtml(g.prompt)}</p>
                  <div style="font-size:12px;font-weight:700;color:var(--indigo);margin-bottom:10px">
                    ${escapeHtml(g.category)} · ${escapeHtml(g.pillar || '')} · ${escapeHtml(itemSummary(g))}
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto">
                    <button type="button" class="btn btn-sm ${inPlanCount ? 'btn-mint' : 'btn-sun'}" data-lib-add="${escapeHtml(g.id)}">${inPlanCount ? `+ Add Again (${inPlanCount})` : '+ Add to Zone'}</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-lib-preview="${escapeHtml(g.id)}" title="Test-play this mini-game solo">▶ Test</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-lib-clone="${escapeHtml(g.id)}" title="Duplicate as custom template">📋 Clone</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-lib-edit="${escapeHtml(g.id)}">✎ Edit</button>
                    <button type="button" class="btn btn-sm btn-coral" data-lib-del="${escapeHtml(g.id)}" ${h.games.length <= 1 ? 'disabled' : ''}>🗑</button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </section>
      `}

      ${renderSoloPreviewModal(h.preview, content)}
      ${renderGameEditorModal(h.editing, { mechanics: h.mechanics, teams: content.teams })}
    </main>
  `;
}

export function renderHostRoom({ snap, content, timeLeft, connected, soundEnabled, lanInfo, local = {} }) {
  const h = ensureHostLocal(local, content);
  const cfg = snap.config;
  const q = snap.question;
  const roundMeta = content.rounds[cfg.round] || content.rounds[0];
  const joinUrl = `${location.origin}${arcadeHref(`?room=${encodeURIComponent(snap.code)}`)}`;
  const ledUrl = arcadeHref(`?view=led&room=${encodeURIComponent(snap.code)}`);
  const analyticsUrl = arcadeHref(`?view=analytics&room=${encodeURIComponent(snap.code)}`);
  const mobileUrl = arcadeHref(`?room=${encodeURIComponent(snap.code)}`);
  const roomPlaylist = snap.playlist || [];

  const r2 = snap.round2 || {};
  const phaseLabel = cfg.round === 0
    ? `Live Lobby (${roomPlaylist.length} Games Queued)`
    : cfg.round === 1
      ? `${q.title} · Mission ${cfg.q_idx + 1}/${snap.totalQuestions} (${cfg.phase.toUpperCase()})`
      : cfg.round === 2
        ? (cfg.phase === 'briefing'
            ? `Round 2 Briefing (${r2.totalCases || 3} Cases Ready)`
            : cfg.phase === 'finale'
              ? 'Round 2 Grand National Finale!'
              : `Case ${(r2.casePos ?? 0) + 1}/${r2.totalCases || 3} · ${r2.case?.title || 'Suryapur Mystery'} (${cfg.phase.toUpperCase()})`)
        : 'Grand Championship Finale';

  return `
    ${topBar({ content, code: snap.code, connected, soundEnabled, rightSlot: `<a class="btn btn-ghost btn-sm" href="${arcadeHref('?view=host')}">← Game Library</a><span class="pill" style="background:var(--ivory)">Moderator Desk</span>` })}
    <main class="console-wrap">
      <div class="kpi-strip">
        <div class="kpi-card"><small>Participants</small><b class="num">${snap.stats.totalPlayers}</b></div>
        <div class="kpi-card"><small>States / UTs</small><b class="num">${snap.stats.uniqueStates} / 36</b></div>
        <div class="kpi-card"><small>Completed Mission</small><b class="num">${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers}</b></div>
        <div class="kpi-card"><small>Stage Clock</small><b class="num" id="host-timer">${cfg.paused ? 'PAUSED' : cfg.phase_end ? `${Math.ceil(Math.max(0, timeLeft))}s` : 'READY'}</b></div>
      </div>

      <div class="console-grid">
        <section class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
            <div>
              <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">${escapeHtml(roundMeta.title)}</span>
              <h2 style="font-size:26px">${escapeHtml(phaseLabel)}</h2>
            </div>
            <button type="button" class="btn btn-sm ${cfg.auto_advance ? 'btn-mint' : 'btn-ghost'}" data-host-act="toggle_auto">
              Auto-Advance: ${cfg.auto_advance ? 'ON' : 'OFF'}
            </button>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px">
            ${cfg.round === 0 ? `
              <button type="button" class="btn btn-sun" data-host-act="start">🚀 Launch Arcade Rush (3-2-1 Sync)</button>
              <button type="button" class="btn btn-ghost" data-host-act="start_round2">🕵️ Start Directly at Round 2</button>
            ` : cfg.round === 1 && cfg.phase === 'podium' ? `
              <button type="button" class="btn btn-sun" id="host-launch-r2-btn" data-host-act="start_round2">🕵️ Start Round 2: The Suryapur Mystery →</button>
              <button type="button" class="btn btn-ghost" data-host-act="back">← Back to Last Reveal</button>
            ` : `
              <button type="button" class="btn ${cfg.paused ? 'btn-mint' : 'btn-ghost'}" data-host-act="${cfg.paused ? 'resume' : 'pause'}">${cfg.paused ? '▶ Resume Timer' : '⏸ Pause Timer'}</button>
              <button type="button" class="btn btn-ghost" data-host-act="extend">+15s Extend</button>
              ${(cfg.phase === 'question' || cfg.phase === 'investigate') ? `<button type="button" class="btn btn-coral" data-host-act="reveal">👁 Reveal Now</button>` : ''}
              <button type="button" class="btn" data-host-act="next">${cfg.round === 2 && cfg.phase === 'briefing' ? '🔍 Open Case 1' : cfg.round === 2 && cfg.phase === 'r2_reveal' && (r2.casePos ?? 0) + 1 >= (r2.totalCases || 1) ? '🏆 Open Finale Podium' : '⏭ Next Step'}</button>
              <button type="button" class="btn btn-ghost" data-host-act="back">← Back</button>
            `}
          </div>

          ${cfg.round === 1 && cfg.phase === 'podium' ? `
            <div style="background:linear-gradient(160deg, #FFF5D2 0%, #FFFFFF 80%);border:2.5px solid var(--marigold-dark);border-radius:16px;padding:14px;margin-bottom:16px">
              <b style="font-size:16px;color:var(--marigold-dark)">🏆 Holding on Round 1 Winners</b>
              <p style="font-size:13px;color:var(--ink-soft);margin:4px 0 8px">
                Auditorium LED &amp; delegate phones are celebrating the Round 1 Winners Podium right now. When you're ready (now or later from Past Sessions), launch Round 2:
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-sun btn-sm" id="host-r2-brief-btn" data-host-act="start_round2">🕵️ Open Round 2 Briefing →</button>
              </div>
            </div>
          ` : ''}

          ${cfg.round === 2 && r2.case ? `
            <div style="background:#F4F7FF;border:2px solid var(--indigo);border-radius:16px;padding:14px;margin-bottom:16px">
              <span style="font-size:11px;font-weight:800;text-transform:uppercase;color:var(--indigo)">Active District Case · Case ${(r2.casePos ?? 0) + 1} / ${r2.totalCases || 3}</span>
              <h3 style="font-size:19px;margin:4px 0">${escapeHtml(r2.case.title)}</h3>
              <p style="margin:0 0 6px;font-size:13px;color:var(--ink-soft)">${escapeHtml(r2.case.prompt)}</p>
              <b style="font-size:12px;color:var(--mint-dark)">Field Clues Shared: ${r2.sharedCount || 0} / ${r2.case.cluesCount || 5}</b>
            </div>
          ` : ''}

          <div style="background:var(--ivory);border:2px solid var(--line);border-radius:16px;padding:14px;margin-bottom:16px;display:grid;gap:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <b style="display:block;font-size:15px">Room Rules &amp; Situation Config</b>
                <small style="color:var(--ink-soft)">Team Score = Squad Average (with Timeout Partial Credit) + 50 Full-Squad Synergy.</small>
              </div>
              <button type="button" class="btn btn-sm btn-ghost" data-host-act="simulate_bots">🤖 Add 12 Sim Players</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
              <label class="field-label" style="margin:0;font-size:12px">
                Team Allocation
                <select id="cfg-team-mode" class="select" style="min-height:38px;padding:6px 10px;font-size:13px">
                  <option value="mixed" ${cfg.team_mode !== 'state_cluster' ? 'selected' : ''}>Mixed States</option>
                  <option value="state_cluster" ${cfg.team_mode === 'state_cluster' ? 'selected' : ''}>Same State Together</option>
                </select>
              </label>
              <label class="field-label" style="margin:0;font-size:12px">
                Mission Timer
                <select id="cfg-q-dur" class="select" style="min-height:38px;padding:6px 10px;font-size:13px">
                  <option value="0" ${cfg.timing_mode !== 'uniform' ? 'selected' : ''}>Per-Game Custom</option>
                  ${[20, 25, 35, 45, 60].map((s) => `<option value="${s}" ${cfg.timing_mode === 'uniform' && cfg.uniform_duration === s ? 'selected' : ''}>All ${s}s</option>`).join('')}
                </select>
              </label>
              <label class="field-label" style="margin:0;font-size:12px">
                Reveal Rule
                <select id="cfg-thresh" class="select" style="min-height:38px;padding:6px 10px;font-size:13px">
                  <option value="100" ${cfg.reveal_threshold === 100 ? 'selected' : ''}>100% / Timer</option>
                  <option value="85" ${cfg.reveal_threshold === 85 ? 'selected' : ''}>85% (Large Hall)</option>
                  <option value="0" ${cfg.reveal_threshold === 0 ? 'selected' : ''}>Full Timer Only</option>
                </select>
              </label>
            </div>
          </div>

          ${cfg.round === 0 ? `
            <div style="background:#F4F7FF;border:2px solid var(--line);border-radius:16px;padding:14px;margin-bottom:16px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
                <b style="font-size:15px">🎮 Room Game Queue (${roomPlaylist.length} Games)</b>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                  <select id="room-add-game-sel" class="select" style="min-height:34px;padding:4px 8px;font-size:12px;width:auto">
                    ${h.games.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.title)} (${g.duration}s)</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-xs btn-mint" id="room-add-game-btn">+ Add Game</button>
                </div>
              </div>
              <div class="playlist-box" style="max-height:240px;overflow:auto">
                ${roomPlaylist.map((qm, qi) => `
                  <div class="playlist-row" style="padding:7px 10px">
                    <span class="pl-num num">${qi + 1}</span>
                    <div style="flex:1;min-width:0">
                      <b style="font-size:14px">${escapeHtml(qm.title)}</b>
                      <span class="tag-chip" style="margin-left:6px">${escapeHtml(mechBadge(h.mechanics, qm.type))}</span>
                    </div>
                    <div class="pl-actions">
                      <span class="pill num" style="padding:2px 8px;font-size:11px">${qm.duration}s</span>
                      <button type="button" class="btn btn-ghost btn-xs" data-rpl-edit="${qi}">✎</button>
                      <button type="button" class="btn btn-ghost btn-xs" data-rpl-up="${qi}" ${qi === 0 ? 'disabled' : ''}>↑</button>
                      <button type="button" class="btn btn-coral btn-xs" data-rpl-del="${qi}" ${roomPlaylist.length <= 1 ? 'disabled' : ''}>✕</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          ${cfg.round === 1 ? `
            <div style="background:#F4F7FF;border:2px solid var(--line);border-radius:16px;padding:14px;margin-bottom:16px">
              <span style="font-size:11px;font-weight:800;text-transform:uppercase;color:var(--indigo)">Active Mission · ${escapeHtml(q.type.toUpperCase())}</span>
              <h3 style="font-size:19px;margin:4px 0">${escapeHtml(q.title)} — ${escapeHtml(q.prompt)}</h3>
              <p style="margin:0;font-size:14px;font-weight:700;color:var(--mint-dark)">Key Insight: ${escapeHtml(q.insight)}</p>
            </div>
          ` : ''}

          <h3 style="font-size:18px;margin-bottom:8px">Live Squad Standings</h3>
          <table class="data-table">
            <thead>
              <tr><th>Rank</th><th>Squad</th><th>Members</th><th>States</th><th>Progress</th><th>Score</th></tr>
            </thead>
            <tbody>
              ${snap.leaderboard.map((t) => {
                const meta = content.teams[t.teamIndex];
                return `
                  <tr>
                    <td class="num"><b>#${t.rank}</b></td>
                    <td><span style="display:inline-flex;align-items:center;gap:8px">${mascotImg(meta, 'idle', 28)} <b>${escapeHtml(meta.name)}</b></span></td>
                    <td class="num">${t.memberCount}</td>
                    <td class="num">${t.uniqueStates}</td>
                    <td class="num">${t.submittedNow}/${t.memberCount} (${t.liveProgressPct}%)</td>
                    <td class="num"><b>${t.score.toLocaleString()}</b></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>

          <div style="margin-top:18px;padding-top:14px;border-top:2px solid var(--line);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${['json', 'csv', 'xlsx', 'pdf'].map((f) => `<button type="button" class="btn btn-ghost btn-sm" data-export="${f}">⬇ ${f.toUpperCase()}</button>`).join('')}
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <input id="reset-confirm" class="input" style="width:130px;min-height:38px;padding:6px 10px" placeholder="Code ${escapeHtml(snap.code)}">
              <button type="button" class="btn btn-coral btn-sm" id="reset-room-btn">Reset Room</button>
            </div>
          </div>
        </section>

        <aside class="card" style="text-align:center">
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase">Connected Interfaces</span>
          <div style="width:170px;margin:12px auto;padding:8px;background:#FFF;border:2.5px solid var(--ink);border-radius:16px">
            <img src="/api/${encodeURIComponent(snap.code)}/qr" alt="Room QR">
          </div>
          <div class="led-code-big num" style="font-size:32px;display:inline-block;margin-bottom:8px">${escapeHtml(snap.code)}</div>
          <p style="font-size:12px;color:var(--ink-soft);word-break:break-all;margin:0 0 14px">${escapeHtml(joinUrl)}</p>

          <div style="display:grid;gap:10px">
            <a class="btn btn-sun" target="_blank" rel="noopener" href="${ledUrl}">📺 Auditorium LED ↗</a>
            <a class="btn btn-mint" target="_blank" rel="noopener" href="${analyticsUrl}">📊 Analytics ↗</a>
            <a class="btn btn-ghost" target="_blank" rel="noopener" href="${mobileUrl}">📱 Player Join ↗</a>
          </div>

          ${lanInfo?.lanIps?.length ? `<p style="font-size:12px;color:var(--ink-soft);margin-top:12px">LAN Wi-Fi URL: <code>http://${escapeHtml(lanInfo.lanIps[0])}:${lanInfo.port}${arcadeHref(`?room=${escapeHtml(snap.code)}`)}</code></p>` : ''}
        </aside>
      </div>
      ${renderGameEditorModal(h.editing, { mechanics: h.mechanics, teams: content.teams })}
    </main>
  `;
}

export function bindHost(root, ctx) {
  const h = ensureHostLocal(ctx.local, ctx.content, ctx.hostKey);

  const getKey = () => {
    const val = root.querySelector('#host-key-input')?.value.trim() || h.key || ctx.hostKey || sessionStorage.getItem('vsk-host-key') || '';
    if (val) {
      h.key = val;
      sessionStorage.setItem('vsk-host-key', val);
    }
    return val;
  };

  const loadPastRooms = async () => {
    const k = getKey();
    if (!k) return;
    try {
      const res = await fetch('/api/host/rooms', { headers: { 'X-Host': k } });
      if (!res.ok) return;
      const data = await res.json();
      h.pastRooms = data.rooms || [];
      h.pastRoomsLoaded = true;
      ctx.rerender();
    } catch {
      /* optional past rooms fetch */
    }
  };

  const syncLibraryFromServer = async (silent = false) => {
    const k = getKey();
    if (!k || h.loading) return;
    h.loading = true;
    try {
      const res = await fetch('/api/host/library', { headers: { 'X-Host': k } });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      h.games = data.games || h.games;
      h.plans = sortPlans(data.plans || h.plans);
      h.mechanics = data.mechanics || h.mechanics;
      h.loaded = true;
      if (h.activePlanId !== '__custom__') {
        h.playlist = resolvePlanToPlaylist(h.activePlanId, h.plans, h.games);
      }
      ctx.rerender();
      loadPastRooms();
    } catch (err) {
      if (!silent) toast(err.message);
    } finally {
      h.loading = false;
    }
  };

  if (h.key && !h.loaded && !h.loading && !h.syncAttempted && !ctx.snap) {
    h.syncAttempted = true;
    syncLibraryFromServer(true);
  } else if (ctx.hostKey && !h.loaded && !h.loading && !h.syncAttempted && ctx.snap) {
    h.syncAttempted = true;
    syncLibraryFromServer(true);
  }

  root.querySelector('#host-key-input')?.addEventListener('input', (ev) => {
    h.key = ev.target.value.trim();
    h.syncAttempted = false;
  });
  root.querySelector('#host-dur')?.addEventListener('change', (ev) => { h.dur = ev.target.value; });
  root.querySelector('#host-auto')?.addEventListener('change', (ev) => { h.auto = ev.target.value; });
  root.querySelector('#host-team-mode')?.addEventListener('change', (ev) => { h.teamMode = ev.target.value; });
  root.querySelector('#host-threshold')?.addEventListener('change', (ev) => { h.threshold = ev.target.value; });

  root.querySelector('#host-unlock-btn')?.addEventListener('click', async () => {
    await syncLibraryFromServer(false);
    const urlRoom = new URLSearchParams(location.search).get('room');
    if (h.loaded && urlRoom && !ctx.snap && ctx.connectHostRoom) {
      await ctx.connectHostRoom(getKey());
    }
  });

  root.querySelectorAll('[data-host-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      h.tab = btn.dataset.hostTab;
      ctx.rerender();
    });
  });

  // Plan selector & playlist row controls
  const planSel = root.querySelector('#host-plan');
  if (planSel) {
    planSel.addEventListener('change', () => {
      const pid = planSel.value;
      if (pid === '__custom__') return;
      h.activePlanId = pid;
      h.playlist = resolvePlanToPlaylist(pid, h.plans, h.games);
      const p = h.plans.find((x) => x.id === pid);
      if (p) h.planName = p.name;
      ctx.rerender();
    });
  }

  root.querySelectorAll('[data-pl-dur]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const i = Number(inp.dataset.plDur);
      const val = Math.max(15, Math.min(180, Number(inp.value || 35)));
      if (h.playlist[i]) {
        h.playlist[i].duration = val;
        h.activePlanId = '__custom__';
        ctx.rerender();
      }
    });
  });
  root.querySelectorAll('[data-pl-up]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.plUp);
      if (i > 0) {
        [h.playlist[i - 1], h.playlist[i]] = [h.playlist[i], h.playlist[i - 1]];
        h.activePlanId = '__custom__';
        ctx.rerender();
      }
    });
  });
  root.querySelectorAll('[data-pl-down]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.plDown);
      if (i < h.playlist.length - 1) {
        [h.playlist[i], h.playlist[i + 1]] = [h.playlist[i + 1], h.playlist[i]];
        h.activePlanId = '__custom__';
        ctx.rerender();
      }
    });
  });
  root.querySelectorAll('[data-pl-del]').forEach((b) => {
    b.addEventListener('click', () => {
      if (h.playlist.length <= 1) return;
      h.playlist.splice(Number(b.dataset.plDel), 1);
      h.activePlanId = '__custom__';
      ctx.rerender();
    });
  });
  root.querySelectorAll('[data-pl-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.plEdit);
      h.editing = {
        game: JSON.parse(JSON.stringify(h.playlist[i])),
        isNew: false,
        targetContext: 'plan',
        planIdx: i,
      };
      ctx.rerender();
    });
  });

  // Save / Delete Plan
  root.querySelector('#plan-save-as-btn')?.addEventListener('click', async () => {
    const k = getKey();
    if (!k) { toast('Enter your Moderator Key first.'); return; }
    const name = prompt('Enter a name for this Session Plan:', h.activePlanId !== '__custom__' ? h.planName : 'My Custom VSK Plan');
    if (!name || name.trim().length < 2) return;
    try {
      const res = await fetch('/api/host/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Host': k },
        body: JSON.stringify({
          name: name.trim(),
          description: `${h.playlist.length} custom games`,
          items: h.playlist.map((g) => ({ gameId: g.id, duration: Number(g.duration || 35) })),
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const out = await res.json();
      h.activePlanId = out.plan.id;
      h.planName = out.plan.name;
      await syncLibraryFromServer(false);
      toast(`Saved plan "${out.plan.name}"!`);
    } catch (err) {
      toast(err.message);
    }
  });

  root.querySelector('#plan-delete-btn')?.addEventListener('click', async () => {
    const k = getKey();
    if (!k || h.activePlanId === '__custom__') return;
    try {
      const res = await fetch(`/api/host/plans/${encodeURIComponent(h.activePlanId)}`, {
        method: 'DELETE',
        headers: { 'X-Host': k },
      });
      if (!res.ok) throw new Error(await res.text());
      h.activePlanId = h.plans.find((p) => p.id !== h.activePlanId)?.id || '';
      await syncLibraryFromServer(false);
      toast('Plan deleted.');
    } catch (err) {
      toast(err.message);
    }
  });

  root.querySelector('#plan-export-btn')?.addEventListener('click', () => {
    const payload = {
      name: h.planName || 'VSK Custom Plan',
      items: h.playlist.map((g) => ({ gameId: g.id, duration: Number(g.duration || 35), game: g })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vsk-plan-${Date.now()}.json`;
    a.click();
    toast('Exported Session Plan JSON!');
  });

  root.querySelector('#plan-import-btn')?.addEventListener('click', () => {
    root.querySelector('#plan-import-file')?.click();
  });

  root.querySelector('#plan-import-file')?.addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const imported = (parsed.items || []).map((it) => {
        if (it.game) return { ...it.game, duration: Number(it.duration || it.game.duration || 35) };
        const base = h.games.find((g) => g.id === it.gameId);
        return base ? { ...JSON.parse(JSON.stringify(base)), duration: Number(it.duration || base.duration || 35) } : null;
      }).filter(Boolean);
      if (!imported.length) throw new Error('No matching games in imported plan.');
      h.playlist = imported;
      h.activePlanId = '__custom__';
      h.planName = parsed.name || 'Imported Plan';
      toast(`Imported "${h.planName}" (${imported.length} games)!`);
      ctx.rerender();
    } catch (err) {
      toast(`Import failed: ${err.message}`);
    }
  });

  root.querySelector('#host-start-round')?.addEventListener('change', (ev) => {
    h.startRound = Number(ev.target.value || 1);
  });

  root.querySelectorAll('[data-r2-case-pick]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const picked = [...root.querySelectorAll('[data-r2-case-pick]:checked')].map((el) => Number(el.dataset.r2CasePick));
      h.r2Cases = picked.length ? picked.slice(0, 6) : [0];
      ctx.rerender();
    });
  });

  root.querySelector('#host-refresh-rooms')?.addEventListener('click', () => loadPastRooms());
  root.querySelectorAll('[data-past-r2]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.dataset.pastR2;
      const k = getKey();
      if (!k) { toast('Enter your Moderator Key first.'); return; }
      try {
        const res = await fetch(`/api/${encodeURIComponent(code)}/host`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Host': k },
          body: JSON.stringify({ act: 'start_round2', r2Cases: h.r2Cases }),
        });
        if (!res.ok) throw new Error(await res.text());
        sessionStorage.setItem('vsk-host-key', k);
        location.href = arcadeHref(`?view=host&room=${encodeURIComponent(code)}`);
      } catch (err) {
        toast(err.message);
      }
    });
  });

  root.querySelectorAll('[data-del-room]').forEach((b) => {
    b.addEventListener('click', async () => {
      const code = b.dataset.delRoom;
      const k = getKey();
      if (!k) { toast('Enter your Moderator Key first.'); return; }
      if (!confirm(`Delete Arcade room ${code} permanently?`)) return;
      try {
        const res = await fetch(`/api/host/rooms/${encodeURIComponent(code)}`, {
          method: 'DELETE',
          headers: { 'X-Host': k },
        });
        if (!res.ok) throw new Error(await res.text());
        toast(`Deleted room ${code}`);
        await refreshPastRooms();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  // Game Library filters, search, add, preview, clone, edit, create, delete, reset
  root.querySelectorAll('[data-lib-filter]').forEach((b) => {
    b.addEventListener('click', () => { h.filter = b.dataset.libFilter; ctx.rerender(); });
  });
  const searchInp = root.querySelector('#lib-search');
  if (searchInp) {
    searchInp.addEventListener('input', () => {
      h.search = searchInp.value;
      ctx.rerender();
      const el = document.getElementById('lib-search');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  }
  root.querySelectorAll('[data-lib-add]').forEach((b) => {
    b.addEventListener('click', () => {
      const g = h.games.find((x) => x.id === b.dataset.libAdd);
      if (!g) return;
      h.playlist.push(JSON.parse(JSON.stringify(g)));
      h.activePlanId = '__custom__';
      toast(`Added "${g.title}" to Session Plan!`);
      ctx.rerender();
    });
  });
  root.querySelectorAll('[data-lib-preview]').forEach((b) => {
    b.addEventListener('click', () => {
      const g = h.games.find((x) => x.id === b.dataset.libPreview);
      if (!g) return;
      const copy = JSON.parse(JSON.stringify(g));
      copy.index = 0;
      h.preview = {
        game: copy,
        mg: initMiniGameState(copy),
        submitted: null,
      };
      ctx.rerender();
    });
  });
  root.querySelectorAll('[data-lib-clone]').forEach((b) => {
    b.addEventListener('click', () => {
      const g = h.games.find((x) => x.id === b.dataset.libClone);
      if (!g) return;
      const clone = JSON.parse(JSON.stringify(g));
      clone.id = `custom-${Date.now().toString(36)}`;
      clone.title = `${g.title} (Copy)`;
      h.editing = {
        game: clone,
        isNew: true,
        targetContext: 'library',
      };
      ctx.rerender();
    });
  });
  root.querySelectorAll('[data-lib-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const g = h.games.find((x) => x.id === b.dataset.libEdit);
      if (!g) return;
      h.editing = {
        game: JSON.parse(JSON.stringify(g)),
        isNew: false,
        targetContext: 'library',
      };
      ctx.rerender();
    });
  });
  root.querySelectorAll('[data-lib-del]').forEach((b) => {
    b.addEventListener('click', async () => {
      const k = getKey();
      if (!k) { toast('Enter your Moderator Key first.'); return; }
      try {
        const res = await fetch(`/api/host/library/${encodeURIComponent(b.dataset.libDel)}`, {
          method: 'DELETE',
          headers: { 'X-Host': k },
        });
        if (!res.ok) throw new Error(await res.text());
        h.playlist = h.playlist.filter((g) => g.id !== b.dataset.libDel);
        await syncLibraryFromServer(false);
        toast('Removed from Game Library.');
      } catch (err) {
        toast(err.message);
      }
    });
  });

  root.querySelectorAll('[data-del-room]').forEach((b) => {
    b.addEventListener('click', async () => {
      const code = b.dataset.delRoom;
      const k = getKey();
      if (!k) { toast('Enter your Moderator Key first.'); return; }
      if (!confirm(`Delete Arcade room ${code} permanently?`)) return;
      try {
        const res = await fetch(`/api/host/rooms/${encodeURIComponent(code)}`, {
          method: 'DELETE',
          headers: { 'X-Host': k },
        });
        if (!res.ok) throw new Error(await res.text());
        toast(`Deleted room ${code}`);
        await refreshPastRooms();
      } catch (err) {
        toast(err.message);
      }
    });
  });
  root.querySelector('#lib-reset-btn')?.addEventListener('click', async () => {
    const k = getKey();
    if (!k) { toast('Enter your Moderator Key first.'); return; }
    try {
      const res = await fetch('/api/host/library/reset', { method: 'POST', headers: { 'X-Host': k } });
      if (!res.ok) throw new Error(await res.text());
      await syncLibraryFromServer(false);
      toast('Built-in VSK & DPDP games restored!');
    } catch (err) {
      toast(err.message);
    }
  });

  const openNewGame = () => {
    h.editing = {
      game: buildStarterGame('catcher', ctx.content?.teams || []),
      isNew: true,
      targetContext: 'plan',
      planIdx: -1,
    };
    ctx.rerender();
  };
  root.querySelector('#lib-new-game')?.addEventListener('click', openNewGame);
  root.querySelector('#host-create-inline-game')?.addEventListener('click', openNewGame);

  // Bind Solo Test Play Preview Modal
  if (h.preview?.cleanup) {
    h.preview.cleanup();
    h.preview.cleanup = null;
  }
  if (h.preview) {
    const closePrev = () => {
      h.preview?.cleanup?.();
      h.preview = null;
      ctx.rerender();
    };
    root.querySelector('#solo-preview-close')?.addEventListener('click', closePrev);
    root.querySelector('#solo-preview-retry')?.addEventListener('click', () => {
      const g = h.preview.game;
      h.preview = { game: g, mg: initMiniGameState(g), submitted: null };
      ctx.rerender();
    });
    const stage = root.querySelector('#solo-preview-stage');
    if (stage && !h.preview.submitted) {
      const g = h.preview.game;
      const soloCtx = {
        rerender: () => ctx.rerender(),
        sendProgress: () => {},
        submitMission: async (_qIdx, _payload, mistakes = 0) => {
          h.preview.submitted = { mistakes };
          ctx.rerender();
        },
      };
      const teamMeta = ctx.content?.teams?.[g.teamIndex || 0];
      h.preview.cleanup = bindInteractiveMission(stage, g, h.preview.mg, soloCtx, teamMeta);
    }
  }

  // Bind Game Editor Modal
  if (h.editing) {
    const g = h.editing.game;
    const syncForm = () => collectEditorFormIntoGame(root, g);
    const closeEd = () => { h.editing = null; ctx.rerender(); };
    root.querySelector('#ed-close')?.addEventListener('click', closeEd);
    root.querySelector('#ed-cancel')?.addEventListener('click', closeEd);
    root.querySelector('#ed-type')?.addEventListener('change', (ev) => {
      const fresh = buildStarterGame(ev.target.value, ctx.content?.teams || []);
      fresh.title = root.querySelector('#ed-title')?.value.trim() || fresh.title;
      fresh.duration = Number(root.querySelector('#ed-dur')?.value || 35);
      h.editing.game = fresh;
      ctx.rerender();
    });

    root.querySelector('#ed-add-item')?.addEventListener('click', () => {
      syncForm();
      const tgt = g.type === 'catcher' ? 'GOOD' : g.type === 'whack' ? 'THREAT' : g.zones?.[0]?.key || 'L';
      g.items = g.items || [];
      g.items.push({ text: '', target: tgt, why: '' });
      ctx.rerender();
    });
    root.querySelectorAll('[data-ed-del]').forEach((b) => {
      b.addEventListener('click', () => { syncForm(); g.items.splice(Number(b.dataset.edDel), 1); ctx.rerender(); });
    });

    root.querySelector('#ed-add-wave')?.addEventListener('click', () => {
      syncForm();
      g.waves = g.waves || [];
      g.waves.push({ q: '', lanes: ['Option A', 'Option B', 'Option C'], correct: 1, why: '' });
      ctx.rerender();
    });
    root.querySelectorAll('[data-ed-del-wave]').forEach((b) => {
      b.addEventListener('click', () => { syncForm(); g.waves.splice(Number(b.dataset.edDelWave), 1); ctx.rerender(); });
    });

    root.querySelector('#ed-add-wire')?.addEventListener('click', () => {
      syncForm();
      g.nodes = g.nodes || [];
      g.nodes.push({ id: g.nodes.length, pillar: 'New Pillar', question: 'Matching answer', color: '#4057D6' });
      ctx.rerender();
    });
    root.querySelectorAll('[data-ed-del-wire]').forEach((b) => {
      b.addEventListener('click', () => { syncForm(); g.nodes.splice(Number(b.dataset.edDelWire), 1); ctx.rerender(); });
    });

    root.querySelector('#ed-add-step')?.addEventListener('click', () => {
      syncForm();
      g.steps = g.steps || [];
      g.steps.push({ id: g.steps.length, label: `Step ${g.steps.length + 1}` });
      ctx.rerender();
    });
    root.querySelectorAll('[data-ed-del-step]').forEach((b) => {
      b.addEventListener('click', () => { syncForm(); g.steps.splice(Number(b.dataset.edDelStep), 1); ctx.rerender(); });
    });

    root.querySelector('#ed-save-lib')?.addEventListener('click', async () => {
      const k = getKey();
      if (!k) { toast('Enter your Moderator Key first.'); return; }
      syncForm();
      try {
        const res = await fetch('/api/host/library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Host': k },
          body: JSON.stringify(g),
        });
        if (!res.ok) throw new Error(await res.text());
        const saved = (await res.json()).game;
        if (h.editing.targetContext === 'plan') {
          if (h.editing.planIdx >= 0) h.playlist[h.editing.planIdx] = saved;
          else h.playlist.push(saved);
          h.activePlanId = '__custom__';
        } else if (h.editing.targetContext === 'room' && ctx.snap) {
          const updatedQ = [...(ctx.snap.config.questions || [])];
          updatedQ[h.editing.roomIdx] = saved;
          await ctx.hostAction('set_playlist', { questions: updatedQ });
        }
        h.editing = null;
        await syncLibraryFromServer(false);
        toast(`Saved "${saved.title}" to Game Library!`);
      } catch (err) {
        toast(err.message);
      }
    });

    root.querySelector('#ed-save-plan')?.addEventListener('click', async () => {
      syncForm();
      const copy = JSON.parse(JSON.stringify(g));
      if (h.editing.targetContext === 'room' && ctx.snap) {
        const updatedQ = [...(ctx.snap.config.questions || [])];
        updatedQ[h.editing.roomIdx] = copy;
        await ctx.hostAction('set_playlist', { questions: updatedQ });
        h.editing = null;
        ctx.rerender();
        toast(`Updated "${copy.title}" for this Room!`);
        return;
      }
      if (h.editing.planIdx >= 0) h.playlist[h.editing.planIdx] = copy;
      else h.playlist.push(copy);
      h.activePlanId = '__custom__';
      h.editing = null;
      ctx.rerender();
      toast(`Applied "${copy.title}" to Session Plan!`);
    });
  }

  // Create Live Room
  const createForm = root.querySelector('#host-create-form');
  if (createForm) {
    createForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const k = getKey();
      const qDuration = Number(root.querySelector('#host-dur').value);
      const autoAdvance = root.querySelector('#host-auto').value === '1';
      const teamMode = root.querySelector('#host-team-mode')?.value || 'mixed';
      const revealThreshold = Number(root.querySelector('#host-threshold')?.value ?? 100);
      const startRound = Number(root.querySelector('#host-start-round')?.value || h.startRound || 1);
      await ctx.createRoom({
        hostKey: k,
        qDuration,
        autoAdvance,
        teamMode,
        revealThreshold,
        startRound,
        r2Cases: h.r2Cases,
        planId: h.activePlanId !== '__custom__' ? h.activePlanId : undefined,
        questions: h.playlist,
      });
    });
  }

  // Active Room live lobby queue edit controls
  if (ctx.snap && ctx.snap.config.round === 0) {
    const qs = ctx.snap.config.questions || [];
    root.querySelector('#room-add-game-btn')?.addEventListener('click', () => {
      const gid = root.querySelector('#room-add-game-sel')?.value;
      const g = h.games.find((x) => x.id === gid);
      if (g) ctx.hostAction('set_playlist', { questions: [...qs, JSON.parse(JSON.stringify(g))] });
    });
    root.querySelectorAll('[data-rpl-up]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = Number(b.dataset.rplUp);
        if (i <= 0) return;
        const copy = [...qs];
        [copy[i - 1], copy[i]] = [copy[i], copy[i - 1]];
        ctx.hostAction('set_playlist', { questions: copy });
      });
    });
    root.querySelectorAll('[data-rpl-del]').forEach((b) => {
      b.addEventListener('click', () => {
        if (qs.length <= 1) return;
        const copy = qs.filter((_, idx) => idx !== Number(b.dataset.rplDel));
        ctx.hostAction('set_playlist', { questions: copy });
      });
    });
    root.querySelectorAll('[data-rpl-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = Number(b.dataset.rplEdit);
        h.editing = {
          game: JSON.parse(JSON.stringify(qs[i])),
          isNew: false,
          targetContext: 'room',
          roomIdx: i,
        };
        ctx.rerender();
      });
    });
  }

  const applyCfg = () => {
    const teamMode = root.querySelector('#cfg-team-mode')?.value;
    const qDuration = Number(root.querySelector('#cfg-q-dur')?.value);
    const revealThreshold = Number(root.querySelector('#cfg-thresh')?.value);
    if (teamMode) ctx.hostAction('set_config', { teamMode, qDuration, revealThreshold });
  };
  ['#cfg-team-mode', '#cfg-q-dur', '#cfg-thresh'].forEach((sel) => {
    root.querySelector(sel)?.addEventListener('change', applyCfg);
  });

  const recForm = root.querySelector('#host-recover-form');
  if (recForm) {
    recForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const k = getKey();
      const code = root.querySelector('#host-recover-code').value.trim().toUpperCase();
      if (!/^[A-F0-9]{6}$/.test(code)) {
        alert('Enter the 6-character room code.');
        return;
      }
      sessionStorage.setItem('vsk-host-key', k);
      location.href = arcadeHref(`?view=host&room=${encodeURIComponent(code)}`);
    });
  }
  root.querySelectorAll('[data-host-act]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.hostAction(btn.dataset.hostAct));
  });
  root.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.exportFile(btn.dataset.export));
  });
  const resetBtn = root.querySelector('#reset-room-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const confirm = root.querySelector('#reset-confirm').value.trim().toUpperCase();
      ctx.hostAction('reset', { confirm });
    });
  }
}
