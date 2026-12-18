import { ico, esc, toast, api, connectWs } from './rt2_icons.js';
import { renderRoundtableRing } from './rt_visuals.js';

const APP = document.getElementById('rt2-app');

function lsGet(k) {
  try { return localStorage.getItem(k) || ''; } catch { return ''; }
}
function lsSet(k, v) {
  try { localStorage.setItem(k, v); } catch { /* private / in-app webview */ }
}

function parseRoute() {
  const parts = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  // /rt2, /rt2/moderator, /rt2/moderator/{code}, /rt2/play/{code}, /rt2/coordinator/{code}/{group}, /rt2/display/{code}, /rt2/presenter/{code}
  if (parts[1] === 'moderator') return { role: 'moderator', code: (parts[2] || '').toUpperCase() };
  if (parts[1] === 'play') return { role: 'participant', code: (parts[2] || '').toUpperCase() };
  if (parts[1] === 'coordinator') return { role: 'coordinator', code: (parts[2] || '').toUpperCase(), group: Number(parts[3] || 1) };
  if (parts[1] === 'display') return { role: 'display', code: (parts[2] || '').toUpperCase() };
  if (parts[1] === 'presenter') return { role: 'presenter', code: (parts[2] || '').toUpperCase() };
  return { role: 'hub', code: '' };
}

function topbar(title, rightHtml = '', backHref = '', backLabel = '') {
  const brandHtml = `
    <span>VSK PLAY · Knowledge Exchange Lab</span>
    ${title ? `<span class="pill pill-blue">${esc(title)}</span>` : ''}
  `;
  const logoHtml = `<img src="/static/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:68px;width:auto;max-width:100%;object-fit:contain;border-radius:99px;border:1px solid var(--line-soft);background:#FFF;padding:4px 16px">`;
  return `
    <header class="rt2-topbar">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        ${backHref ? `<a class="btn btn-ghost btn-sm" href="${esc(backHref)}">${ico('chevronLeft', 14)} ${esc(backLabel)}</a>` : ''}
        ${backHref ? `<a class="rt2-brand" href="/rt2" style="font-size:18px">${brandHtml}</a>` : `<div class="rt2-brand" style="font-size:18px">${brandHtml}</div>`}
      </div>
      <div style="flex:1;display:flex;justify-content:center;align-items:center">
        ${backHref ? `<a href="/" title="VSK PLAY Home" style="display:inline-flex;align-items:center">${logoHtml}</a>` : `<div style="display:inline-flex;align-items:center">${logoHtml}</div>`}
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${rightHtml}</div>
    </header>
  `;
}

// ── 0. Hub / Entry Landing ────────────────────────────────────────────────────
function renderHub() {
  APP.innerHTML = `
    ${topbar('National Consultation', '', '/', 'VSK PLAY Home')}
    <main class="rt2-wrap" style="max-width:780px">
      <section class="card" style="padding:26px">
        <span class="pill pill-blue" style="margin-bottom:10px">Collaborative Knowledge Exchange &amp; Live Presentation Platform</span>
        <h1 style="font-size:32px;margin-bottom:8px">VSK PLAY — Knowledge Exchange Lab</h1>
        <p style="color:var(--ink-soft);margin:0 0 20px">Five synchronised interfaces connected to one live database: Moderator Console, Participant Mobile, RVSK Coordinator Workspace, Auditorium Display, and Presenter Remote.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
          <a class="btn btn-sun btn-lg" href="/rt2/moderator">${ico('sliders', 17)} Open Moderator Console</a>
          <button type="button" class="btn btn-ghost btn-lg" id="hub-join-btn">${ico('users', 17)} Join as Participant</button>
        </div>
        <div id="hub-code-box" style="display:none;margin-top:16px;padding-top:16px;border-top:1px solid var(--line-soft)">
          <form id="hub-code-form" style="display:flex;gap:8px;flex-wrap:wrap">
            <input class="input" id="hub-code-in" maxlength="6" placeholder="Enter 6-character Session Code" style="max-width:260px;text-transform:uppercase" required>
            <select class="select" id="hub-role-in" style="max-width:200px">
              <option value="play">Participant View</option>
              <option value="display">Auditorium Display</option>
              <option value="presenter">Presenter View</option>
              <option value="moderator">Moderator Console</option>
            </select>
            <button type="submit" class="btn">Open →</button>
          </form>
        </div>
      </section>
    </main>
  `;
  document.getElementById('hub-join-btn').onclick = () => {
    document.getElementById('hub-code-box').style.display = 'block';
  };
  document.getElementById('hub-code-form').onsubmit = (e) => {
    e.preventDefault();
    const c = document.getElementById('hub-code-in').value.trim().toUpperCase();
    const r = document.getElementById('hub-role-in').value;
    if (c) location.href = `/rt2/${r}/${c}`;
  };
}

// ── 1. Moderator Console (Create + Live Control Centre) ───────────────────────
async function runModerator(initialCode) {
  let modKey = localStorage.getItem('rt2_mod_key') || '';
  let seed = await api('/api/rt2/seed');
  let masterData = await api('/api/rt2/master-groups');
  let masterGroups = masterData.groups || [];
  let code = initialCode;
  let state = null;
  let selectedGroup = 1;
  let createCfg = {
    title: 'National Consultation',
    collectName: false,
    collectDesignation: false,
    voiceEnabled: true,
    allowEdit: true,
  };

  let lastCtrlAt = 0;
  let wsRefreshTimer = null;
  let pptUploading = false;

  async function refresh() {
    if (!code) {
      renderCreate();
      return;
    }
    try {
      state = await api(`/api/rt2/sessions/${code}/state?role=moderator`, { headers: { 'X-Mod-Key': modKey } });
      renderControl();
    } catch (err) {
      APP.innerHTML = `
        ${topbar('Moderator Console')}
        <main class="rt2-wrap" style="max-width:520px">
          <section class="card">
            <h2>Moderator Authentication</h2>
            <p style="color:var(--ink-soft)">${esc(err.message)}</p>
            <form id="mod-auth-form">
              <label class="field-label">Moderator Key<input class="input" type="password" id="mod-key-in" value="${esc(modKey)}" required></label>
              <button class="btn btn-lg" type="submit">Unlock Session ${esc(code)}</button>
            </form>
          </section>
        </main>
      `;
      document.getElementById('mod-auth-form').onsubmit = (e) => {
        e.preventDefault();
        modKey = document.getElementById('mod-key-in').value;
        localStorage.setItem('rt2_mod_key', modKey);
        refresh();
      };
    }
  }

  function renderCreate() {
    APP.innerHTML = `
      ${topbar('Moderator · Create Lab', '', '/rt2', 'Back to Lab Hub')}
      <main class="rt2-wrap">
        <div class="grid-2">
          <section class="card">
            <span class="pill pill-blue" style="margin-bottom:8px">Phase 01 · Session Setup</span>
            <h1 style="font-size:26px;margin-bottom:14px">Create Knowledge Exchange Lab</h1>
            <form id="rt2-create-form">
              <label class="field-label">Session Name
                <input class="input" id="cr-title" value="${esc(createCfg.title)}" required>
              </label>
              <label class="field-label">Moderator Key
                <input class="input" type="password" id="cr-key" value="${esc(modKey)}" required>
              </label>

              <div class="toggle-row">
                <div><b>State / UT / CAB</b><br><small style="color:var(--ink-soft)">Mandatory for automatic 6-group allocation</small></div>
                <span class="pill pill-live">Required</span>
              </div>
              <label class="toggle-row" style="cursor:pointer">
                <div><b>Collect participant name</b><br><small style="color:var(--ink-soft)">Show Name field during joining</small></div>
                <span class="switch"><input type="checkbox" id="cr-name" ${createCfg.collectName ? 'checked' : ''}><span class="slider"></span></span>
              </label>
              <label class="toggle-row" style="cursor:pointer">
                <div><b>Collect participant designation</b><br><small style="color:var(--ink-soft)">Show Designation field during joining</small></div>
                <span class="switch"><input type="checkbox" id="cr-desig" ${createCfg.collectDesignation ? 'checked' : ''}><span class="slider"></span></span>
              </label>
              <label class="toggle-row" style="cursor:pointer">
                <div><b>Enable voice input</b><br><small style="color:var(--ink-soft)">Allow participants to dictate suggestions</small></div>
                <span class="switch"><input type="checkbox" id="cr-voice" ${createCfg.voiceEnabled ? 'checked' : ''}><span class="slider"></span></span>
              </label>
              <label class="toggle-row" style="cursor:pointer">
                <div><b>Allow participants to edit responses</b><br><small style="color:var(--ink-soft)">Edit or delete own suggestion cards</small></div>
                <span class="switch"><input type="checkbox" id="cr-edit" ${createCfg.allowEdit ? 'checked' : ''}><span class="slider"></span></span>
              </label>
              <div class="toggle-row">
                <div><b>Group allocation</b><br><small style="color:var(--ink-soft)">Official approved State/UT/CAB mapping</small></div>
                <span class="pill pill-blue">Pre-mapped · 6 Groups</span>
              </div>
              <div class="toggle-row">
                <div><b>Question timer</b><br><small style="color:var(--ink-soft)">Moderator controls when collection closes</small></div>
                <span class="pill">Disabled</span>
              </div>

              <button type="submit" class="btn btn-sun btn-lg" style="margin-top:10px">Launch Knowledge Exchange Lab →</button>
            </form>
          </section>

          <aside style="display:grid;gap:14px">
            <section class="card" style="background:var(--subtle)">
              <span class="pill" style="margin-bottom:8px">${ico('eye', 14)} Live Preview · Participant Joining Screen</span>
              <div class="card-flat" style="margin-top:6px">
                <h3 style="font-size:18px;margin-bottom:10px" id="prev-title">${esc(createCfg.title)}</h3>
                <label class="field-label">State / UT / CAB *
                  <select class="select" disabled><option>Select State / UT / CAB</option></select>
                </label>
                <label class="field-label" id="prev-name-wrap" style="display:${createCfg.collectName ? 'grid' : 'none'}">
                  Participant Name *
                  <input class="input" disabled placeholder="Enter your full name">
                </label>
                <label class="field-label" id="prev-desig-wrap" style="display:${createCfg.collectDesignation ? 'grid' : 'none'}">
                  Designation *
                  <input class="input" disabled placeholder="e.g. State MIS Lead / Director">
                </label>
                <button type="button" class="btn btn-lg" disabled>Join Knowledge Exchange Lab</button>
              </div>
            </section>

            <section class="card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
                <div>
                  <h3 style="font-size:16px">Pre-Session Master Question Bank (6 Groups)</h3>
                  <small style="color:var(--ink-soft)">Edit or import questions before launching — saved automatically for all new sessions.</small>
                </div>
                <label class="btn btn-sm btn-ghost" style="cursor:pointer;margin:0">${ico('upload', 13)} Import .docx / .txt<input type="file" id="mg-doc-in" accept=".docx,.txt" style="display:none"></label>
              </div>
              <div id="mg-ed-panel" style="display:none;margin-bottom:10px"></div>
              <div style="display:grid;gap:8px">
                ${(masterGroups.length ? masterGroups : seed.groups).map((g) => {
                  const gn = g.group_num || g.groupNumber;
                  const lead = g.lead_entity || g.leadEntity;
                  const supp = g.supporting_body || g.supportingBody;
                  return `
                    <div class="card-flat" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;border-left:4px solid ${g.color}">
                      <div><b>Group 0${gn} · ${esc(g.name)}</b><br><small style="color:var(--ink-soft)">Lead: ${esc(lead)} · Supporting: ${esc(supp)}</small></div>
                      <div style="display:flex;gap:6px;align-items:center">
                        <span class="pill">${(g.questions || []).length} Qs</span>
                        <button type="button" class="btn btn-sm btn-ghost" data-mg-edit="${gn}">${ico('edit', 13)}</button>
                        <button type="button" class="btn btn-sm btn-ghost" data-mg-ver="${gn}">${ico('history', 13)}</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </section>
            <section class="card" id="rt2-past-box">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <h3 style="font-size:16px">Existing Knowledge Exchange Lab Sessions</h3>
                <button type="button" class="btn btn-sm btn-ghost" id="rt2-ref-sess">↻ Refresh</button>
              </div>
              <div id="rt2-past-list" style="display:grid;gap:6px"><small style="color:var(--ink-mut)">Loading...</small></div>
            </section>
          </aside>
        </div>
      </main>
    `;

    const mgPanel = document.getElementById('mg-ed-panel');
    const mgDocIn = document.getElementById('mg-doc-in');
    if (mgDocIn) {
      mgDocIn.onchange = async () => {
        const f = mgDocIn.files[0];
        if (!f) return;
        const fd = new FormData();
        fd.append('file', f);
        try {
          const res = await api('/api/rt2/master-import-doc', { method: 'POST', headers: { 'X-Mod-Key': modKey }, body: fd });
          masterGroups = (await api('/api/rt2/master-groups')).groups;
          toast(`Pre-session Question Bank updated for Groups: ${res.updatedGroups.join(', ')}`);
          renderCreate();
        } catch (err) { toast(err.message); }
      };
    }
    APP.querySelectorAll('[data-mg-edit]').forEach((b) => {
      b.onclick = () => {
        const gn = Number(b.dataset.mgEdit);
        const grp = masterGroups.find((x) => (x.group_num || x.groupNumber) === gn);
        if (!grp || !mgPanel) return;
        let draftQs = JSON.parse(JSON.stringify(grp.questions || []));
        mgPanel.style.display = 'block';
        const draw = () => {
          mgPanel.innerHTML = `
            <div class="card-flat" style="background:var(--subtle)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <b>Edit Master Questions — Group 0${gn}</b>
                <button type="button" class="btn btn-sm btn-ghost" id="mg-close">Close</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
                <label class="field-label">Lead<input class="input" id="mg-lead" value="${esc(grp.lead_entity || grp.leadEntity)}"></label>
                <label class="field-label">Supporting<input class="input" id="mg-supp" value="${esc(grp.supporting_body || grp.supportingBody)}"></label>
              </div>
              ${draftQs.map((q, i) => `
                <div class="card-flat" style="margin-bottom:6px;background:#FFF">
                  <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                    <b>Q${i + 1}</b>
                    <button type="button" class="btn btn-sm btn-ghost" data-mg-qdel="${i}">${ico('trash', 12)}</button>
                  </div>
                  <input class="input" data-mg-qp="${i}" value="${esc(q.prompt)}" style="margin-bottom:4px">
                  <input class="input" data-mg-qs="${i}" value="${esc((q.subquestions || []).join(' | '))}" placeholder="Sub-pointers separated by |">
                </div>
              `).join('')}
              <div style="display:flex;gap:8px;margin-top:8px">
                <button type="button" class="btn btn-sm btn-ghost" id="mg-add">${ico('plus', 13)} Add Q</button>
                <button type="button" class="btn btn-sm btn-green" id="mg-save">${ico('check', 13)} Save to Master Bank</button>
              </div>
            </div>
          `;
          mgPanel.querySelector('#mg-close').onclick = () => { mgPanel.style.display = 'none'; };
          mgPanel.querySelectorAll('[data-mg-qdel]').forEach((d) => { d.onclick = () => { draftQs.splice(Number(d.dataset.mgQdel), 1); draw(); }; });
          mgPanel.querySelector('#mg-add').onclick = () => { draftQs.push({ id: `g${gn}_q${draftQs.length + 1}`, order: draftQs.length + 1, prompt: '', subquestions: [] }); draw(); };
          mgPanel.querySelector('#mg-save').onclick = async () => {
            const updated = draftQs.map((q, i) => ({
              id: q.id || `g${gn}_q${i + 1}`,
              order: i + 1,
              prompt: mgPanel.querySelector(`[data-mg-qp="${i}"]`).value.trim(),
              subquestions: mgPanel.querySelector(`[data-mg-qs="${i}"]`).value.split('|').map((x) => x.trim()).filter(Boolean),
            })).filter((q) => q.prompt);
            await api(`/api/rt2/master-groups/${gn}`, {
              method: 'POST',
              headers: { 'X-Mod-Key': modKey },
              body: JSON.stringify({
                leadEntity: mgPanel.querySelector('#mg-lead').value,
                supportingBody: mgPanel.querySelector('#mg-supp').value,
                questions: updated,
              }),
            });
            masterGroups = (await api('/api/rt2/master-groups')).groups;
            toast(`Master Bank saved for Group 0${gn}!`);
            mgPanel.style.display = 'none';
            renderCreate();
          };
        };
        draw();
      };
    });
    APP.querySelectorAll('[data-mg-ver]').forEach((b) => {
      b.onclick = async () => {
        const gn = Number(b.dataset.mgVer);
        try {
          const res = await api(`/api/rt2/master-groups/${gn}/versions`, { headers: { 'X-Mod-Key': modKey } });
          mgPanel.style.display = 'block';
          mgPanel.innerHTML = `
            <div class="card-flat" style="background:var(--subtle)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <b>Master Bank History — Group 0${gn}</b>
                <button type="button" class="btn btn-sm btn-ghost" id="mgv-close">Close</button>
              </div>
              ${res.versions.map((v) => `
                <div class="card-flat" style="margin-bottom:6px;background:#FFF;display:flex;justify-content:space-between;align-items:center">
                  <div><b>v${v.version_num}</b> <span class="pill">${esc(v.source)}</span> <small>${esc(v.note)} · ${v.questions.length} Qs</small></div>
                  <button type="button" class="btn btn-sm btn-ghost" data-mg-rest="${v.id}">Restore</button>
                </div>
              `).join('')}
            </div>
          `;
          mgPanel.querySelector('#mgv-close').onclick = () => { mgPanel.style.display = 'none'; };
          mgPanel.querySelectorAll('[data-mg-rest]').forEach((rb) => {
            rb.onclick = async () => {
              await api(`/api/rt2/master-groups/${gn}/restore/${rb.dataset.mgRest}`, { method: 'POST', headers: { 'X-Mod-Key': modKey }, body: JSON.stringify({}) });
              masterGroups = (await api('/api/rt2/master-groups')).groups;
              toast('Restored Master Bank version!');
              mgPanel.style.display = 'none';
              renderCreate();
            };
          });
        } catch (err) { toast(err.message); }
      };
    });

    document.getElementById('cr-title').oninput = (e) => {
      createCfg.title = e.target.value;
      document.getElementById('prev-title').textContent = createCfg.title || 'Knowledge Exchange Lab';
    };
    document.getElementById('cr-name').onchange = (e) => {
      createCfg.collectName = e.target.checked;
      document.getElementById('prev-name-wrap').style.display = createCfg.collectName ? 'grid' : 'none';
    };
    document.getElementById('cr-desig').onchange = (e) => {
      createCfg.collectDesignation = e.target.checked;
      document.getElementById('prev-desig-wrap').style.display = createCfg.collectDesignation ? 'grid' : 'none';
    };
    document.getElementById('cr-voice').onchange = (e) => { createCfg.voiceEnabled = e.target.checked; };
    document.getElementById('cr-edit').onchange = (e) => { createCfg.allowEdit = e.target.checked; };

    const loadPast = async () => {
      const box = document.getElementById('rt2-past-list');
      if (!box) return;
      if (!modKey) {
        box.innerHTML = '<small style="color:var(--ink-mut)">Enter Moderator Key above to view saved sessions.</small>';
        return;
      }
      try {
        const res = await api('/api/rt2/sessions', { headers: { 'X-Mod-Key': modKey } });
        box.innerHTML = res.sessions.length ? res.sessions.map((ss) => `
          <div class="card-flat" style="padding:8px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px">
            <div><b class="num">${esc(ss.code)}</b> · <small>${esc(ss.title)}</small></div>
            <div style="display:flex;gap:6px">
              <a class="btn btn-sm btn-ghost" href="/rt2/moderator/${esc(ss.code)}">Open</a>
              <button type="button" class="btn btn-sm btn-red" data-del-rt2="${esc(ss.code)}">${ico('trash', 13)}</button>
            </div>
          </div>
        `).join('') : '<small style="color:var(--ink-mut)">No saved sessions yet.</small>';
        box.querySelectorAll('[data-del-rt2]').forEach((b) => {
          b.onclick = async () => {
            const c = b.dataset.delRt2;
            if (!confirm(`Delete Knowledge Exchange Lab session ${c}?`)) return;
            await api(`/api/rt2/sessions/${c}`, { method: 'DELETE', headers: { 'X-Mod-Key': modKey } });
            toast(`Deleted ${c}`);
            loadPast();
          };
        });
      } catch {
        box.innerHTML = '<small style="color:var(--ink-mut)">Enter valid Moderator Key to manage past sessions.</small>';
      }
    };
    document.getElementById('rt2-ref-sess').onclick = loadPast;
    loadPast();

    document.getElementById('rt2-create-form').onsubmit = async (e) => {
      e.preventDefault();
      modKey = document.getElementById('cr-key').value;
      localStorage.setItem('rt2_mod_key', modKey);
      try {
        const res = await api('/api/rt2/sessions', {
          method: 'POST',
          body: JSON.stringify({
            ...createCfg,
            title: (document.getElementById('cr-title')?.value || createCfg.title).trim(),
            modKey,
          }),
        });
        code = res.code;
        history.replaceState(null, '', `/rt2/moderator/${code}`);
        connectWs(code, 'moderator', 0, () => refresh());
        toast(`Knowledge Exchange Lab ${code} created!`);
        refresh();
      } catch (err) {
        toast(err.message);
      }
    };
  }

  function renderControl() {
    const s = state.session;
    const st = state.stats;
    const groups = state.groups;
    const grp = groups.find((g) => g.groupNumber === selectedGroup) || groups[0];
    const origin = location.origin;

    APP.innerHTML = `
      ${topbar(`Moderator · ${s.code}`, `
        <span class="pill pill-live"><span class="dot-live"></span> ${esc(s.status.toUpperCase())}</span>
        <a class="btn btn-ghost btn-sm" target="_blank" href="/rt2/display/${s.code}">${ico('monitor', 14)} Auditorium Display</a>
        <a class="btn btn-ghost btn-sm" target="_blank" href="/rt2/presenter/${s.code}">${ico('sliders', 14)} Presenter View</a>
        <a class="btn btn-ghost btn-sm" target="_blank" href="/rt2/play/${s.code}">${ico('users', 14)} Participant Link</a>
      `, '/rt2/moderator', 'Back to All Sessions')}
      <main class="rt2-wrap">
        <div class="kpi-grid-4">
          <div class="kpi-card"><small>Participants</small><b class="num">${st.totalParticipants}</b></div>
          <div class="kpi-card"><small>Total Suggestions</small><b class="num">${st.totalSuggestions}</b></div>
          <div class="kpi-card"><small>Active Groups</small><b class="num">${st.activeGroups}</b></div>
          <div class="kpi-card"><small>Responded</small><b class="num">${st.totalResponded}</b></div>
        </div>

        <section class="card" style="margin-bottom:16px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:14px;margin-bottom:12px">
            <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
              <div style="background:#FFF;padding:6px;border-radius:12px;border:2px solid var(--ink);text-align:center;flex-shrink:0">
                <img src="/api/rt2/sessions/${s.code}/qr.svg" alt="Join QR" style="width:84px;height:84px;display:block">
                <div class="num" style="font-size:11px;font-weight:800;letter-spacing:.08em;margin-top:2px">${s.code}</div>
              </div>
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
                  <h2 style="font-size:20px;margin:0">${esc(s.title)} — Command Centre</h2>
                  <button type="button" class="btn btn-ghost btn-sm" id="mc-rename-sess" style="padding:3px 8px;font-size:11px">✏️ Rename</button>
                </div>
                <div style="font-size:12px;color:var(--ink-soft);margin-bottom:4px">
                  Join URL: <b style="color:var(--indigo)">${esc(location.origin)}/rt2/play/${s.code}</b>
                  <button type="button" class="btn btn-ghost btn-sm" id="mc-copy-join" style="padding:2px 8px;font-size:11px;margin-left:4px">Copy Link</button>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <small style="color:var(--ink-soft)">Presenter Code: <b class="num" style="color:var(--blue);font-size:14px">${esc(s.presenterCode)}</b></small>
                  <button class="btn btn-sm btn-ghost" id="mc-regen-pres" style="padding:2px 8px;font-size:11px">New Code</button>
                </div>
              </div>
            </div>
            <button class="btn btn-sm btn-red" id="mc-end-btn">End &amp; Archive</button>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;padding:10px 0;border-top:1px solid var(--line-soft)">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              <b style="font-size:11px;text-transform:uppercase;color:var(--ink-soft);margin-right:2px">Access:</b>
              <button class="btn btn-sm ${s.showQr ? 'btn-green' : 'btn-ghost'}" id="mc-qr">${ico('qr', 14)} ${s.showQr ? 'QR Visible' : 'QR Hidden'}</button>
              <button class="btn btn-sm ${s.joiningOpen ? 'btn-green' : 'btn-gold'}" id="mc-join">${s.joiningOpen ? 'Joining Open' : 'Joining Closed'}</button>
              <button class="btn btn-sm ${s.submissionsOpen ? 'btn-green' : 'btn-red'}" id="mc-sub">${s.submissionsOpen ? 'Collection Open' : 'Collection Paused'}</button>
              <button class="btn btn-sm ${s.questionsLocked ? 'btn-gold' : 'btn-ghost'}" id="mc-lock-q" title="Lock finalized questions so they cannot be edited or overwritten">${ico('lock', 14)} ${s.questionsLocked ? 'Questions Locked' : 'Lock Questions'}</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:flex-end">
              <b style="font-size:11px;text-transform:uppercase;color:var(--ink-soft);margin-right:2px">Fields &amp; Slides:</b>
              <button class="btn btn-sm ${s.collectName ? 'btn-gold' : 'btn-ghost'}" id="mc-collect-name" title="Show or hide Participant Name on join screen">Name: ${s.collectName ? 'ON' : 'OFF'}</button>
              <button class="btn btn-sm ${s.collectDesignation ? 'btn-gold' : 'btn-ghost'}" id="mc-collect-desig" title="Show or hide Designation on join screen">Designation: ${s.collectDesignation ? 'ON' : 'OFF'}</button>
              <button class="btn btn-sm ${s.consentEnabled !== false ? 'btn-green' : 'btn-ghost'}" id="mc-consent" title="Require DPDP Consent when collecting Name or Designation">DPDP Consent: ${s.consentEnabled !== false ? 'ON' : 'OFF'}</button>
              <button class="btn btn-sm ${s.leadCanPresent ? 'btn-green' : 'btn-ghost'}" id="mc-lead-pres" title="Allow Lead State delegates to control slides directly from their screen">Lead Slides: ${s.leadCanPresent ? 'ON' : 'OFF'}</button>
              <button class="btn btn-sm ${s.fullPresView ? 'btn-green' : 'btn-ghost'}" id="mc-full-pres" title="Hide auditorium headers/margins during presentation so only the full PPT slide is shown">Full PPT: ${s.fullPresView ? 'ON' : 'OFF'}</button>
            </div>
          </div>
          ${(s.collectName || s.collectDesignation) ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;padding-top:10px;border-top:1px solid var(--line-soft)">
              <label style="flex:1;min-width:260px;font-size:12px;font-weight:700;color:var(--ink)">DPDP Consent Notice (Shown when Name/Designation is ON)
                <input class="input" id="mc-consent-text" maxlength="600" style="margin-top:4px;font-size:12px" value="${esc(s.consentText || 'Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this Knowledge Exchange Lab session.')}">
              </label>
              <button type="button" class="btn btn-sm btn-sun" id="mc-save-consent">Save Consent</button>
            </div>
          ` : ''}

          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:10px;border-top:1px solid var(--line-soft)">
            <b style="font-size:11px;text-transform:uppercase;color:var(--ink-soft)">Auditorium Mode:</b>
            <button class="btn btn-sm ${s.displayMode === 'joining' ? '' : 'btn-ghost'}" data-dmode="joining">01 · Joining QR</button>
            <button class="btn btn-sm ${s.displayMode === 'progress' ? '' : 'btn-ghost'}" data-dmode="progress">02 · Live Progress</button>
            <button class="btn btn-sm ${s.displayMode === 'presentation' ? '' : 'btn-ghost'}" data-dmode="presentation">03 · Presentation</button>
            <button class="btn btn-sm ${s.displayMode === 'banner' ? '' : 'btn-ghost'}" data-dmode="banner">04 · Event Banner</button>
            <span style="flex:1"></span>
            <label class="btn btn-sm btn-ghost" style="cursor:${s.questionsLocked ? 'not-allowed' : 'pointer'};margin:0;${s.questionsLocked ? 'opacity:0.5;pointer-events:none' : ''}">${ico('upload', 14)} Import (.docx/.txt)<input type="file" id="mc-doc-in" accept=".docx,.txt" style="display:none" ${s.questionsLocked ? 'disabled' : ''}></label>
            <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${s.code}/export/xlsx?modKey=${encodeURIComponent(modKey)}">${ico('download', 14)} Excel</a>
            <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${s.code}/export/docx?modKey=${encodeURIComponent(modKey)}">${ico('download', 14)} Word</a>
            <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${s.code}/export/txt?modKey=${encodeURIComponent(modKey)}">${ico('download', 14)} AI (.txt)</a>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:10px;border-top:1px solid var(--line-soft);margin-top:8px">
            <b style="font-size:12px;text-transform:uppercase;color:var(--ink-soft)">Table Spotlight (Auditorium):</b>
            <button class="btn btn-sm ${!s.spotlightAuto && !s.spotlightGroup ? '' : 'btn-ghost'}" data-spot="0">All 6 Tables</button>
            ${[1, 2, 3, 4, 5, 6].map((n) => `<button class="btn btn-sm ${!s.spotlightAuto && s.spotlightGroup === n ? '' : 'btn-ghost'}" data-spot="${n}">G${n}</button>`).join('')}
            <button class="btn btn-sm ${s.spotlightAuto ? 'btn-green' : 'btn-ghost'}" id="mc-spot-auto">${s.spotlightAuto ? 'Auto-Cycle: ON' : 'Auto-Cycle: OFF'}</button>
            <select class="select" id="mc-spot-sec" style="width:auto;padding:4px 10px;font-size:12px;height:32px">
              ${[8, 10, 12, 15, 20, 30].map((sec) => `<option value="${sec}" ${(s.spotlightSeconds || 12) === sec ? 'selected' : ''}>${sec}s / view</option>`).join('')}
            </select>
          </div>
        </section>

        ${(() => {
          const apGrp = groups.find((g) => g.groupNumber === s.activePresGroup);
          const apSlides = apGrp?.presentation?.slides || [];
          const showSlideCtrl = apSlides.length > 0;
          const evs = state.events || [];
          return `
            ${showSlideCtrl ? `
              <section class="card" style="margin-bottom:16px;background:var(--blue-soft);border-color:var(--blue)">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
                  <div>
                    <small style="font-weight:800;color:var(--indigo);text-transform:uppercase">Moderator Direct Presenter Control</small>
                    <h3 style="font-size:18px">Group 0${apGrp.groupNumber}: ${esc(apGrp.name)} — Slide ${s.activeSlideIdx + 1} of ${apSlides.length}</h3>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center">
                    <button type="button" class="btn btn-ghost btn-sm" id="mc-slide-prev" ${s.activeSlideIdx <= 0 ? 'disabled' : ''}>${ico('chevronLeft', 15)} Prev Slide</button>
                    <button type="button" class="btn btn-primary btn-sm" id="mc-slide-next" ${s.activeSlideIdx >= apSlides.length - 1 ? 'disabled' : ''}>Next Slide ${ico('chevronRight', 15)}</button>
                  </div>
                </div>
              </section>
            ` : ''}
            ${evs.length ? `
              <section class="card" style="margin-bottom:16px;border-left:5px solid var(--marigold)">
                <b style="font-size:13px;text-transform:uppercase;color:var(--marigold-dark)">Moderator Activity &amp; State-Switch Alerts</b>
                <div style="display:grid;gap:4px;margin-top:6px">
                  ${evs.slice(0, 5).map((ev) => `<div style="font-size:13px;color:var(--ink)">• ${esc(ev.message)}</div>`).join('')}
                </div>
              </section>
            ` : ''}
          `;
        })()}

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;margin-bottom:-2px;position:relative;z-index:2;padding:0 4px">
          ${groups.map((g) => {
            const isSel = g.groupNumber === selectedGroup;
            return `
            <button type="button" data-pick-group="${g.groupNumber}" style="text-align:left;cursor:pointer;padding:9px 11px;border-radius:12px 12px 0 0;border:2px solid ${isSel ? g.color : '#E2E8F0'};border-bottom:${isSel ? `2px solid ${g.color}18` : '2px solid transparent'};border-top:4px solid ${g.color};background:${isSel ? `${g.color}1A` : '#F8FAFC'};transition:all 0.15s ease">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:2px">
                <small style="font-weight:800;font-size:11px;color:${g.color}">G0${g.groupNumber}${isSel ? ' · ACTIVE' : ''}</small>
                <span style="width:7px;height:7px;border-radius:50%;background:${g.coordinatorOnline ? '#10B981' : '#CBD5E1'}" title="${g.coordinatorOnline ? 'Coordinator Online' : 'Coordinator Offline'}"></span>
              </div>
              <div style="font-weight:800;font-size:13px;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</div>
              <div style="font-size:11px;color:var(--ink-soft);margin-top:2px" class="num">${g.participantsJoined} joined · ${g.suggestionsCount} sugg</div>
            </button>
          `;
          }).join('')}
        </div>

        ${grp ? `
          <section class="card" style="background:linear-gradient(180deg, ${grp.color}18 0%, #FFFFFF 130px);border:2px solid ${grp.color};border-radius:0 14px 14px 14px">
            <div style="display:flex;justify-content:space-between;align-items:start;flex-wrap:wrap;gap:12px;margin-bottom:14px">
              <div>
                <span class="pill" style="background:${grp.color}22;color:${grp.color};border:1px solid ${grp.color}55;font-weight:800;margin-bottom:6px">ACTIVE WORKSPACE · GROUP 0${grp.groupNumber} (${esc(grp.name)})</span>
                <h2 style="font-size:22px">Group 0${grp.groupNumber}: ${esc(grp.name)} — Details &amp; Presentation</h2>
                <small style="color:var(--ink-soft)">Lead: <b>${esc(grp.leadEntity)}</b> · Supporting: <b>${esc(grp.supportingBody)}</b></small><br>
                <small style="color:var(--ink-mut)">Coordinator Link: <code>${esc(origin)}/rt2/coordinator/${s.code}/${grp.groupNumber}?token=${esc(grp.coordinatorToken)}</code></small>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-sm" id="grp-edit-q-btn" ${s.questionsLocked ? 'disabled' : ''}>${ico('edit', 14)} Edit Questions &amp; Pointers</button>
                <button type="button" class="btn btn-sm btn-ghost" id="grp-ver-btn">${ico('history', 14)} Version History</button>
                <a class="btn btn-sm btn-ghost" target="_blank" href="/rt2/coordinator/${s.code}/${grp.groupNumber}?token=${encodeURIComponent(grp.coordinatorToken)}">Open Coordinator Console →</a>
                <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${s.code}/export/xlsx?group=${grp.groupNumber}&modKey=${encodeURIComponent(modKey)}">${ico('download', 14)} Group Excel</a>
                <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${s.code}/export/txt?group=${grp.groupNumber}&modKey=${encodeURIComponent(modKey)}">${ico('download', 14)} Group AI (.txt)</a>
              </div>
            </div>
            <div id="grp-q-panel" style="display:none;margin-bottom:14px"></div>

            <div class="kpi-grid-4">
              <div class="kpi-card"><small>Participants Joined</small><b class="num">${grp.participantsJoined}</b></div>
              <div class="kpi-card"><small>Participants Responded</small><b class="num">${grp.participantsResponded}</b></div>
              <div class="kpi-card"><small>Suggestions Received</small><b class="num">${grp.suggestionsCount}</b></div>
              <div class="kpi-card"><small>Yet to Respond</small><b class="num">${grp.yetToRespond}</b></div>
            </div>

            <div class="grid-2" style="margin-bottom:14px">
              <div class="card-flat" style="background:#FFF;border:1px solid var(--line-soft)">
                <h4 style="font-size:14px;margin-bottom:8px">State / Organisation Participation (Group 0${grp.groupNumber})</h4>
                <div style="display:grid;gap:6px">
                  ${(() => {
                    const sc = grp.stateCounts || {};
                    const raw = (grp.entities && grp.entities.length) ? grp.entities : [grp.leadEntity, ...(grp.statesUts || []), grp.supportingBody].filter(Boolean);
                    const ents = [...new Set(raw)];
                    return ents.map((ent) => {
                      const cnt = Number(sc[ent] || 0);
                      const isLead = ent.toLowerCase() === (grp.leadEntity || '').toLowerCase();
                      return `
                        <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:8px;background:${cnt > 0 ? '#f0fdf4' : '#f8fafc'};font-size:13px">
                          <span style="font-weight:${cnt > 0 ? '700' : '500'};color:${cnt > 0 ? 'var(--ink)' : 'var(--ink-mut)'}">
                            ${isLead ? '★ ' : ''}${esc(ent)}
                            ${isLead ? `<span class="pill pill-warn" style="font-size:10px;padding:1px 5px;margin-left:4px">Lead</span>` : ''}
                          </span>
                          <b class="num" style="color:${cnt > 0 ? '#15803d' : 'var(--ink-mut)'}">${cnt}</b>
                        </div>
                      `;
                    }).join('');
                  })()}
                </div>
              </div>
              <div class="card-flat" style="background:#FFF;border:1px solid var(--line-soft)">
                <h4 style="font-size:14px;margin-bottom:8px">Joined Participants (${(grp.participants || []).length})</h4>
                <div style="max-height:230px;overflow-y:auto;display:grid;gap:6px">
                  ${(grp.participants || []).length ? grp.participants.map((p) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;background:#f8fafc;font-size:13px">
                      <div>
                        <b>${esc(p.entityName)}</b>
                        ${p.displayName ? ` · <span>${esc(p.displayName)}</span>` : ''}
                        ${p.organisation ? ` <small style="color:var(--ink-soft)">(${esc(p.organisation)})</small>` : ''}
                        <div style="font-size:11px;color:var(--ink-mut)" class="num">${esc(p.id)}</div>
                      </div>
                      <span class="pill ${p.submittedAll ? 'pill-live' : (p.answeredCount > 0 ? 'pill-blue' : '')}" style="font-size:11px;white-space:nowrap">
                        ${p.submittedAll ? 'Submitted' : (p.answeredCount > 0 ? `${p.answeredCount} answered` : 'Joined')}
                      </span>
                    </div>
                  `).join('') : `<p style="color:var(--ink-mut);font-size:13px;margin:0">No participants have joined Group 0${grp.groupNumber} yet.</p>`}
                </div>
              </div>
            </div>

            <div class="card-flat" style="background:${grp.color}14;border:1.5px solid ${grp.color}66">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
                <div>
                  <span class="pill" style="background:${grp.color};color:#FFF;font-size:11px;font-weight:800;margin-bottom:4px">PPT UPLOAD TARGET · GROUP 0${grp.groupNumber} (${esc(grp.name)})</span>
                  <h4 style="font-size:16px">Group 0${grp.groupNumber} Presentation (${esc(grp.presentation.status.toUpperCase())})</h4>
                  <small style="color:var(--ink-soft)">${grp.presentation.slideCount ? `${grp.presentation.slideCount} slides ready (${esc(grp.presentation.filename)})` : 'No PPTX or PDF uploaded yet.'} · Tip: Upload <b>.pdf</b> for 100% exact charts/layout.</small>
                </div>
                <form id="ppt-upload-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                  <input type="file" id="ppt-file-in" accept=".pdf,.pptx,.ppt" required style="font-size:13px">
                  <button type="submit" id="ppt-upload-btn" class="btn btn-sm">${ico('upload', 14)} Upload PPT / PDF</button>
                  ${grp.presentation.slideCount ? `
                    <button type="button" class="btn btn-sm btn-green" id="ppt-publish-btn">${ico('check', 14)} Publish &amp; Present on Stage</button>
                    <button type="button" class="btn btn-sm btn-red" id="ppt-delete-btn">${ico('trash', 14)} Delete PPT</button>
                  ` : ''}
                </form>
              </div>
              <div id="ppt-upload-progress" style="display:none;margin-top:12px;padding:10px 12px;border-radius:10px;background:#FFF;border:1px solid var(--line)">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;margin-bottom:6px">
                  <span id="ppt-prog-label">Uploading presentation...</span>
                  <span id="ppt-prog-pct" class="num" style="color:var(--indigo)">0%</span>
                </div>
                <div style="height:8px;border-radius:99px;background:#E2E8F0;overflow:hidden">
                  <div id="ppt-prog-bar" style="height:100%;width:0%;background:var(--indigo);transition:width 0.2s ease"></div>
                </div>
              </div>
              ${grp.presentation.slides?.length ? `
                <div style="display:flex;gap:8px;overflow-x:auto;margin-top:12px;padding-bottom:4px">
                  ${grp.presentation.slides.map((u, idx) => `<img src="${u}" alt="Slide ${idx + 1}" style="height:84px;border-radius:6px;border:1px solid var(--line)">`).join('')}
                </div>
              ` : ''}
            </div>
          </section>
        ` : ''}
      </main>
    `;

    const ctrl = async (patch) => {
      const prevSession = { ...state.session };
      Object.assign(state.session, patch);
      lastCtrlAt = Date.now();
      renderControl();
      try {
        await api(`/api/rt2/sessions/${s.code}/control`, {
          method: 'POST',
          headers: { 'X-Mod-Key': modKey },
          body: JSON.stringify(patch),
        });
        if (patch.displayMode === 'presentation' || patch.regeneratePresenterCode) {
          clearTimeout(wsRefreshTimer);
          wsRefreshTimer = setTimeout(() => refresh(), 120);
        }
      } catch (err) {
        state.session = prevSession;
        renderControl();
        toast(err.message || 'Action failed');
      }
    };
    document.getElementById('mc-qr').onclick = () => ctrl({ showQr: !s.showQr });
    const copyJoinBtn = document.getElementById('mc-copy-join');
    if (copyJoinBtn) {
      copyJoinBtn.onclick = () => {
        navigator.clipboard?.writeText(`${location.origin}/rt2/play/${s.code}`);
        toast('Participant join link copied!');
      };
    }
    const renameSessBtn = document.getElementById('mc-rename-sess');
    if (renameSessBtn) {
      renameSessBtn.onclick = () => {
        const nextTitle = prompt('Rename Knowledge Exchange Lab Session:', s.title || '')?.trim();
        if (nextTitle) ctrl({ title: nextTitle });
      };
    }
    document.getElementById('mc-join').onclick = () => ctrl({ joiningOpen: !s.joiningOpen });
    document.getElementById('mc-sub').onclick = () => ctrl({ submissionsOpen: !s.submissionsOpen });
    document.getElementById('mc-lead-pres').onclick = () => ctrl({ leadCanPresent: !s.leadCanPresent });
    const fullPresBtn = document.getElementById('mc-full-pres');
    if (fullPresBtn) fullPresBtn.onclick = () => ctrl({ fullPresView: !s.fullPresView });
    const lockQBtn = document.getElementById('mc-lock-q');
    if (lockQBtn) lockQBtn.onclick = () => ctrl({ questionsLocked: !s.questionsLocked });
    const collectNameBtn = document.getElementById('mc-collect-name');
    if (collectNameBtn) collectNameBtn.onclick = () => ctrl({ collectName: !s.collectName, ...(!s.collectName ? { consentEnabled: true } : {}) });
    const collectDesigBtn = document.getElementById('mc-collect-desig');
    if (collectDesigBtn) collectDesigBtn.onclick = () => ctrl({ collectDesignation: !s.collectDesignation, ...(!s.collectDesignation ? { consentEnabled: true } : {}) });
    const consentBtn = document.getElementById('mc-consent');
    if (consentBtn) consentBtn.onclick = () => ctrl({ consentEnabled: s.consentEnabled === false });
    const saveConsentBtn = document.getElementById('mc-save-consent');
    if (saveConsentBtn) saveConsentBtn.onclick = () => ctrl({ consentText: document.getElementById('mc-consent-text')?.value || '' });
    document.getElementById('mc-regen-pres').onclick = () => ctrl({ regeneratePresenterCode: true });
    const spPrev = document.getElementById('mc-slide-prev');
    const spNext = document.getElementById('mc-slide-next');
    const modSlide = async (idx) => {
      await api(`/api/rt2/sessions/${s.code}/slide`, {
        method: 'POST',
        headers: { 'X-Mod-Key': modKey },
        body: JSON.stringify({ group: s.activePresGroup, slideIdx: idx }),
      });
      refresh();
    };
    if (spPrev) spPrev.onclick = () => modSlide(s.activeSlideIdx - 1);
    if (spNext) spNext.onclick = () => modSlide(s.activeSlideIdx + 1);
    document.getElementById('mc-end-btn').onclick = () => {
      if (confirm('End Knowledge Exchange Lab session and archive all responses?')) {
        ctrl({ status: 'completed', joiningOpen: false, submissionsOpen: false });
      }
    };
    const docIn = document.getElementById('mc-doc-in');
    if (docIn) {
      docIn.onchange = async () => {
        const f = docIn.files[0];
        if (!f) return;
        const fd = new FormData();
        fd.append('file', f);
        try {
          const res = await api(`/api/rt2/sessions/${s.code}/import-doc`, {
            method: 'POST',
            headers: { 'X-Mod-Key': modKey },
            body: fd,
          });
          toast(`Imported questions for Groups: ${res.updatedGroups.join(', ')}`);
          refresh();
        } catch (err) { toast(err.message); }
      };
    }
    const qPanel = document.getElementById('grp-q-panel');
    const editQBtn = document.getElementById('grp-edit-q-btn');
    if (editQBtn && qPanel) {
      editQBtn.onclick = () => {
        qPanel.style.display = 'block';
        let draftQs = JSON.parse(JSON.stringify(grp.questions || []));
        const drawEd = () => {
          qPanel.innerHTML = `
            <div class="card-flat" style="background:var(--subtle)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                <b>Edit Group 0${grp.groupNumber} Questions &amp; Sub-pointers</b>
                <button type="button" class="btn btn-sm btn-ghost" id="qed-close">Close</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
                <label class="field-label">Lead State<input class="input" id="qed-lead" value="${esc(grp.leadEntity)}"></label>
                <label class="field-label">Supporting Body<input class="input" id="qed-supp" value="${esc(grp.supportingBody)}"></label>
              </div>
              ${draftQs.map((q, i) => `
                <div class="card-flat" style="margin-bottom:8px;background:#FFF">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                    <b>Question ${i + 1}</b>
                    <button type="button" class="btn btn-sm btn-ghost" data-qdel="${i}">${ico('trash', 13)}</button>
                  </div>
                  <input class="input" data-qprompt="${i}" value="${esc(q.prompt)}" style="margin-bottom:6px" placeholder="Question prompt">
                  <input class="input" data-qsubs="${i}" value="${esc((q.subquestions || []).join(' | '))}" placeholder="Optional sub-pointers separated by |">
                </div>
              `).join('')}
              <div style="display:flex;gap:8px;margin-top:8px">
                <button type="button" class="btn btn-sm btn-ghost" id="qed-add">${ico('plus', 14)} Add Question</button>
                <button type="button" class="btn btn-sm btn-green" id="qed-save">${ico('check', 14)} Save New Version</button>
              </div>
            </div>
          `;
          qPanel.querySelector('#qed-close').onclick = () => { qPanel.style.display = 'none'; };
          qPanel.querySelectorAll('[data-qdel]').forEach((b) => {
            b.onclick = () => { draftQs.splice(Number(b.dataset.qdel), 1); drawEd(); };
          });
          qPanel.querySelector('#qed-add').onclick = () => {
            draftQs.push({ id: `g${grp.groupNumber}_q${draftQs.length + 1}`, order: draftQs.length + 1, prompt: '', subquestions: [] });
            drawEd();
          };
          qPanel.querySelector('#qed-save').onclick = async () => {
            const updated = draftQs.map((q, i) => ({
              id: q.id || `g${grp.groupNumber}_q${i + 1}`,
              order: i + 1,
              prompt: qPanel.querySelector(`[data-qprompt="${i}"]`).value.trim(),
              subquestions: qPanel.querySelector(`[data-qsubs="${i}"]`).value.split('|').map((x) => x.trim()).filter(Boolean),
            })).filter((q) => q.prompt);
            await api(`/api/rt2/sessions/${s.code}/groups/${grp.groupNumber}/config`, {
              method: 'POST',
              headers: { 'X-Mod-Key': modKey },
              body: JSON.stringify({
                leadEntity: qPanel.querySelector('#qed-lead').value,
                supportingBody: qPanel.querySelector('#qed-supp').value,
                questions: updated,
              }),
            });
            toast(`Saved new question version for Group 0${grp.groupNumber}!`);
            qPanel.style.display = 'none';
            refresh();
          };
        };
        drawEd();
      };
    }
    const verBtn = document.getElementById('grp-ver-btn');
    if (verBtn && qPanel) {
      verBtn.onclick = async () => {
        const res = await api(`/api/rt2/sessions/${s.code}/groups/${grp.groupNumber}/versions`, { headers: { 'X-Mod-Key': modKey } });
        qPanel.style.display = 'block';
        qPanel.innerHTML = `
          <div class="card-flat" style="background:var(--subtle)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <b>Question Version History — Group 0${grp.groupNumber}</b>
              <button type="button" class="btn btn-sm btn-ghost" id="qver-close">Close</button>
            </div>
            ${res.versions.map((v) => `
              <div class="card-flat" style="margin-bottom:6px;background:#FFF;display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div>
                  <b>v${v.version_num}</b> <span class="pill">${esc(v.source)}</span>
                  <small style="color:var(--ink-soft);margin-left:6px">${esc(v.note)} · ${v.questions.length} Qs</small>
                </div>
                <button type="button" class="btn btn-sm btn-ghost" data-qrest="${v.id}">Restore</button>
              </div>
            `).join('')}
          </div>
        `;
        qPanel.querySelector('#qver-close').onclick = () => { qPanel.style.display = 'none'; };
        qPanel.querySelectorAll('[data-qrest]').forEach((b) => {
          b.onclick = async () => {
            await api(`/api/rt2/sessions/${s.code}/groups/${grp.groupNumber}/restore/${b.dataset.qrest}`, {
              method: 'POST',
              headers: { 'X-Mod-Key': modKey },
              body: JSON.stringify({}),
            });
            toast('Restored question version!');
            qPanel.style.display = 'none';
            refresh();
          };
        });
      };
    }
    APP.querySelectorAll('[data-dmode]').forEach((b) => {
      b.onclick = () => {
        const dm = b.dataset.dmode;
        if (dm === 'presentation' && grp?.presentation?.slideCount > 0) {
          ctrl({ displayMode: dm, activePresGroup: grp.groupNumber });
        } else {
          ctrl({ displayMode: dm });
        }
      };
    });
    APP.querySelectorAll('[data-spot]').forEach((b) => {
      b.onclick = () => ctrl({ displayMode: 'progress', spotlightGroup: Number(b.dataset.spot), spotlightAuto: false });
    });
    const spotAutoBtn = document.getElementById('mc-spot-auto');
    if (spotAutoBtn) {
      spotAutoBtn.onclick = () => ctrl({
        displayMode: 'progress',
        spotlightAuto: !s.spotlightAuto,
        spotlightSeconds: Number(document.getElementById('mc-spot-sec')?.value || 12),
      });
    }
    const spotSecSel = document.getElementById('mc-spot-sec');
    if (spotSecSel) {
      spotSecSel.onchange = () => ctrl({
        spotlightSeconds: Number(spotSecSel.value),
        ...(s.spotlightAuto ? { spotlightAuto: true } : {}),
      });
    }
    APP.querySelectorAll('[data-pick-group]').forEach((b) => {
      b.onclick = () => { selectedGroup = Number(b.dataset.pickGroup); renderControl(); };
    });
    const upForm = document.getElementById('ppt-upload-form');
    if (upForm) {
      upForm.onsubmit = (e) => {
        e.preventDefault();
        const f = document.getElementById('ppt-file-in').files[0];
        if (!f || pptUploading) return;
        const fd = new FormData();
        fd.append('file', f);

        const progBox = document.getElementById('ppt-upload-progress');
        const progLbl = document.getElementById('ppt-prog-label');
        const progPct = document.getElementById('ppt-prog-pct');
        const progBar = document.getElementById('ppt-prog-bar');
        const upBtn = document.getElementById('ppt-upload-btn');

        const setProg = (pct, label, color = 'var(--indigo)') => {
          const p = Math.max(0, Math.min(100, Math.round(pct)));
          if (progBox) progBox.style.display = 'block';
          if (progLbl) progLbl.textContent = label;
          if (progPct) { progPct.textContent = `${p}%`; progPct.style.color = color; }
          if (progBar) { progBar.style.width = `${p}%`; progBar.style.background = color; }
          if (upBtn) upBtn.textContent = `Processing ${p}%…`;
        };

        pptUploading = true;
        if (upBtn) upBtn.disabled = true;
        setProg(2, `Uploading ${f.name}…`);

        let convTimer = null;
        let convPct = 55;
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/api/rt2/sessions/${s.code}/presentations/${grp.groupNumber}`);
        xhr.setRequestHeader('X-Mod-Key', modKey);

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const pct = Math.max(5, Math.min(55, (ev.loaded / ev.total) * 55));
            setProg(pct, `Uploading ${f.name}…`);
          }
        };
        xhr.upload.onload = () => {
          convPct = 56;
          setProg(convPct, 'Converting slides & saving to cloud…');
          convTimer = setInterval(() => {
            if (convPct < 93) {
              convPct += convPct < 75 ? 4 : 1.5;
              setProg(convPct, 'Converting slides & saving to cloud…');
            }
          }, 350);
        };
        xhr.onload = () => {
          clearInterval(convTimer);
          let res = {};
          try { res = JSON.parse(xhr.responseText || '{}'); } catch {}
          if (xhr.status >= 200 && xhr.status < 300) {
            setProg(100, `Ready! ${res.slideCount || ''} slides converted.`, '#15803d');
            toast('Presentation slides ready!');
            setTimeout(() => {
              pptUploading = false;
              refresh();
            }, 500);
          } else {
            pptUploading = false;
            if (upBtn) { upBtn.disabled = false; upBtn.textContent = 'Upload PPT / PDF'; }
            setProg(100, `Upload failed: ${res.error || `HTTP ${xhr.status}`}`, '#dc2626');
          }
        };
        xhr.onerror = () => {
          clearInterval(convTimer);
          pptUploading = false;
          if (upBtn) { upBtn.disabled = false; upBtn.textContent = 'Upload PPT / PDF'; }
          setProg(100, 'Network error while uploading presentation. Please retry.', '#dc2626');
        };
        xhr.send(fd);
      };
    }
    const delBtn = document.getElementById('ppt-delete-btn');
    if (delBtn) {
      delBtn.onclick = async () => {
        if (!confirm(`Delete presentation for Group 0${grp.groupNumber}?`)) return;
        await api(`/api/rt2/sessions/${s.code}/presentations/${grp.groupNumber}`, {
          method: 'DELETE',
          headers: { 'X-Mod-Key': modKey },
        });
        toast('Presentation deleted.');
        refresh();
      };
    }
    const pubBtn = document.getElementById('ppt-publish-btn');
    if (pubBtn) {
      pubBtn.onclick = async () => {
        await api(`/api/rt2/sessions/${s.code}/presentations/${grp.groupNumber}/publish`, {
          method: 'POST',
          headers: { 'X-Mod-Key': modKey },
          body: JSON.stringify({ status: 'published', activateOnStage: true }),
        });
        toast(`Group ${grp.groupNumber} presentation is LIVE on Auditorium!`);
        refresh();
      };
    }
  }

  if (code) {
    connectWs(code, 'moderator', 0, (msg) => {
      if (msg.type === 'rt2_slide' && state?.session) {
        state.session.activePresGroup = msg.group;
        state.session.activeSlideIdx = msg.slideIdx;
        renderControl();
        return;
      }
      if (pptUploading) return;
      const qPanel = document.getElementById('grp-q-panel');
      if (qPanel && qPanel.style.display !== 'none') return;
      if (Date.now() - lastCtrlAt < 700) return;
      clearTimeout(wsRefreshTimer);
      wsRefreshTimer = setTimeout(() => refresh(), 180);
    });
  }
  refresh();
}

// ── 2. Participant Mobile View ────────────────────────────────────────────────
async function runParticipant(code) {
  APP.innerHTML = `<main class="rt2-wrap" style="max-width:480px;text-align:center;padding-top:40px"><div class="card"><b>Connecting to Session ${esc(code)}…</b><p style="color:var(--ink-soft);margin:8px 0 0">Please wait a moment.</p></div></main>`;
  const tokKey = `rt2_ptok_${code}`;
  const getCookie = (k) => document.cookie.split('; ').find((r) => r.startsWith(k + '='))?.split('=')[1] || '';
  let token = lsGet(tokKey) || decodeURIComponent(getCookie(tokKey)) || '';
  if (token) lsSet(tokKey, token);
  let seed = null;
  try {
    seed = await api('/api/rt2/seed');
  } catch (err) {
    APP.innerHTML = `<main class="rt2-wrap" style="max-width:480px;text-align:center;padding-top:40px"><div class="card"><h3>Unable to reach server</h3><p style="color:var(--ink-soft)">${esc(err?.message || 'Network error')}</p><button class="btn" onclick="location.reload()">Retry</button></div></main>`;
    return;
  }
  let state = null;
  let qIdx = 0;
  let reviewMode = false;
  let browseMode = false;
  let localSlideIdx = 0;
  let switchBoxOpen = false;
  let presFull = false;
  let presZoom = 1;
  let viewMode = 'auto'; // auto | questions | presentation
  let draftsByQ = {};
  let slideBusy = false;

  async function flushOfflineQueue() {
    const qKey = `rt2_q_${code}`;
    let queue = [];
    try { queue = JSON.parse(lsGet(qKey) || '[]'); } catch { queue = []; }
    if (!queue.length || !token) return;
    const rem = [];
    for (const item of queue) {
      try {
        await api(`/api/rt2/sessions/${code}/suggestions`, {
          method: 'POST',
          headers: { 'X-Part-Token': token },
          body: JSON.stringify(item),
        });
      } catch {
        rem.push(item);
      }
    }
    lsSet(qKey, JSON.stringify(rem));
  }

  let lastActivePresGroup = 0;
  let lastDisplayMode = '';
  let lastJoinSig = '';

  let lastCtrlAt = 0;
  let wsRefreshTimer = null;
  let pptUploading = false;

  async function refresh() {
    try {
      await flushOfflineQueue();
      state = await api(`/api/rt2/sessions/${code}/state?role=participant&token=${encodeURIComponent(token)}`);
    } catch (err) {
      if (!state) {
        APP.innerHTML = `<main class="rt2-wrap" style="max-width:480px;text-align:center;padding-top:40px"><div class="card"><h3>Session Unavailable</h3><p style="color:var(--ink-soft)">${esc(err?.message || 'Could not load session')}</p><button class="btn" onclick="location.reload()">Retry</button></div></main>`;
      }
      return;
    }
    const curPresGroup = state?.session?.activePresGroup || 0;
    const curDisplayMode = state?.session?.displayMode || '';
    if (curDisplayMode === 'presentation' && (lastDisplayMode !== 'presentation' || curPresGroup !== lastActivePresGroup)) {
      viewMode = 'auto';
      browseMode = false;
    } else if (lastDisplayMode === 'presentation' && curDisplayMode !== 'presentation') {
      viewMode = 'auto';
      presFull = false;
    }
    lastActivePresGroup = curPresGroup;
    lastDisplayMode = curDisplayMode;

    const hasPubPres = Boolean(state.publishedPresentations?.[curPresGroup] || Object.keys(state.publishedPresentations || {}).length);
    const activeEl = document.activeElement;
    const isTypingJoin = activeEl && (activeEl.id === 'pt-entity' || activeEl.id === 'pt-org' || activeEl.id === 'pt-name');
    const isTypingSugg = activeEl && activeEl.id === 'pt-sugg-in';

    if (!state.participant) {
      const s = state.session || {};
      const joinSig = JSON.stringify([s.title, s.collectName, s.collectDesignation, s.consentEnabled, s.consentText]);
      if (!document.getElementById('pt-join-form') || joinSig !== lastJoinSig) {
        lastJoinSig = joinSig;
        renderJoin();
      }
    } else if (viewMode === 'presentation' && hasPubPres) {
      renderPresentation();
    } else if (viewMode === 'auto' && curDisplayMode === 'presentation' && hasPubPres) {
      renderPresentation();
    } else if (state.participant.submittedAll && viewMode !== 'questions') {
      renderWaitingPresentation();
    } else {
      if (!isTypingSugg) renderQuestions();
    }
  }

  function renderWaitingPresentation() {
    const s = state.session;
    const g = state.group;
    const hasPubPres = Boolean(state.publishedPresentations?.[s.activePresGroup] || Object.keys(state.publishedPresentations || {}).length);
    APP.innerHTML = `
      ${topbar(`GROUP 0${g.groupNumber}`, `
        <span class="pill">${esc(state.participant.entityName)}</span>
        <span class="pill num" title="Use this ID to resume on another device">ID: ${esc(state.participant.id)}</span>
      `)}
      <main class="rt2-mobile-wrap">
        <section class="card" style="text-align:center;padding:28px 20px;border-top:5px solid ${g.color}">
          <div style="width:58px;height:58px;border-radius:50%;background:var(--green-soft,#dcfce7);color:var(--green,#15803d);display:flex;align-items:center;justify-content:center;margin:0 auto 14px">
            ${ico('check', 28)}
          </div>
          <span class="pill pill-live" style="margin-bottom:10px">Responses Submitted</span>
          <h1 style="font-size:24px;margin:0 0 8px">Waiting for Presentation...</h1>
          <p style="color:var(--ink-soft);font-size:15px;line-height:1.5;margin:0 0 16px">
            Thank you! Your answers for <b>Group 0${g.groupNumber} · ${esc(g.name)}</b> have been submitted.
            As each group presents in the auditorium, their slides will automatically appear here.
          </p>
          ${state.participant.isLead ? `
            <div class="card-flat" style="background:var(--blue-soft);border:1px solid var(--blue);text-align:left;margin-bottom:16px">
              <b style="font-size:13px;color:var(--indigo);display:block;margin-bottom:4px">Lead State Presenter Access</b>
              <span style="font-size:13px;color:var(--ink-soft)">You represent the Lead State (<b>${esc(g.leadEntity)}</b>). When Group 0${g.groupNumber}'s presentation starts, Next / Previous slide controls will appear automatically on your screen.</span>
            </div>
          ` : ''}
          ${hasPubPres ? `
            <button type="button" class="btn btn-primary btn-lg" id="wait-view-pres">${ico('monitor', 16)} View Published Presentation</button>
          ` : `
            <div style="font-size:13px;color:var(--ink-mut);font-weight:600">Live connected · Waiting for Moderator to start group presentations</div>
          `}
        </section>
      </main>
    `;
    const btn = document.getElementById('wait-view-pres');
    if (btn) btn.onclick = () => { viewMode = 'presentation'; renderPresentation(); };
  }

  function renderJoin() {
    const s = state.session;
    APP.innerHTML = `
      ${topbar('Knowledge Exchange Lab')}
      <main class="rt2-mobile-wrap">
        <section class="card">
          <span class="pill pill-blue" style="margin-bottom:8px">Join Knowledge Exchange Lab</span>
          <h1 style="font-size:24px;margin-bottom:6px">${esc(s.title)}</h1>
          <p style="color:var(--ink-soft);font-size:14px;margin:0 0 14px">Select your State / UT / CAB. You will be automatically allocated to your approved working group.</p>
          <form id="pt-join-form">
            <label class="field-label">State / UT / CAB *
              <select class="select" id="pt-entity" required>
                <option value="">Select State / UT / CAB</option>
                ${seed.entities.map((e) => `<option value="${esc(e.name)}">${esc(e.name)}</option>`).join('')}
              </select>
            </label>
            ${s.collectName ? `
              <label class="field-label">Participant Name *
                <input class="input" id="pt-name" required placeholder="Enter your full name">
              </label>
            ` : ''}
            ${s.collectDesignation ? `
              <label class="field-label">Designation *
                <input class="input" id="pt-org" required placeholder="e.g. State MIS Lead / Director">
              </label>
            ` : ''}
            ${((s.collectName || s.collectDesignation) && s.consentEnabled !== false) ? `
              <label style="display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border-radius:12px;background:#EFF6FF;border:1.5px solid #BFDBFE;cursor:pointer;font-size:12.5px;line-height:1.45;margin-bottom:10px;color:var(--ink)">
                <input id="pt-consent-check" type="checkbox" required style="margin-top:3px;width:17px;height:17px;flex-shrink:0">
                <span>
                  <strong style="display:block;margin-bottom:2px;color:#1E40AF">DPDP Act, 2023 — Participant Consent *</strong>
                  ${esc(s.consentText || 'Under the Digital Personal Data Protection (DPDP) Act, 2023, I voluntarily consent to the collection and use of my name/designation for this Knowledge Exchange Lab session.')}
                </span>
              </label>
            ` : ''}
            <button type="submit" class="btn btn-lg" ${s.joiningOpen ? '' : 'disabled'}>${s.joiningOpen ? 'Join Knowledge Exchange Lab →' : 'Joining Closed'}</button>
          </form>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line-soft)">
            <button type="button" class="btn btn-ghost btn-sm" id="pt-resume-toggle">Already joined? Resume with Participant ID</button>
            <form id="pt-resume-form" style="display:none;margin-top:10px;gap:8px">
              <input class="input" id="pt-resume-id" placeholder="Enter Participant ID (e.g. P-A1B2C3D4)" style="text-transform:uppercase" required>
              <button type="submit" class="btn btn-sm" style="margin-top:6px">Resume Session →</button>
            </form>
          </div>
        </section>
      </main>
    `;
    document.getElementById('pt-resume-toggle').onclick = () => {
      const rf = document.getElementById('pt-resume-form');
      rf.style.display = rf.style.display === 'none' ? 'block' : 'none';
    };
    document.getElementById('pt-resume-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api(`/api/rt2/sessions/${code}/resume`, {
          method: 'POST',
          body: JSON.stringify({ participantId: document.getElementById('pt-resume-id').value }),
        });
        token = res.token;
        lsSet(tokKey, token);
        toast('Session resumed!');
        refresh();
      } catch (err) { toast(err.message); }
    };
    let joinBusy = false;
    document.getElementById('pt-join-form').onsubmit = async (e) => {
      e.preventDefault();
      if (joinBusy) return;
      joinBusy = true;
      const btn = document.querySelector('#pt-join-form button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Joining…'; }
      try {
        const res = await api(`/api/rt2/sessions/${code}/join`, {
          method: 'POST',
          body: JSON.stringify({
            entityName: document.getElementById('pt-entity').value,
            designation: s.collectDesignation ? (document.getElementById('pt-org')?.value || '') : '',
            displayName: s.collectName ? (document.getElementById('pt-name')?.value || '') : '',
            consentAccepted: Boolean(document.getElementById('pt-consent-check')?.checked),
          }),
        });
        token = res.token;
        lsSet(tokKey, token);
        try { document.activeElement?.blur?.(); } catch { /* ignore */ }
        await refresh();
      } catch (err) {
        toast(err.message || 'Could not join. Please try again.');
        if (btn) { btn.disabled = false; btn.textContent = 'Join Knowledge Exchange Lab →'; }
      } finally {
        joinBusy = false;
      }
    };
  }

  function renderQuestions() {
    const s = state.session;
    const g = state.group;
    const qs = (g && g.questions) || [];
    const q = qs[qIdx] || qs[0];
    if (!q) {
      APP.innerHTML = `${topbar(`GROUP 0${g?.groupNumber || 1}`, `<span class="pill pill-live">${esc(state.participant.entityName)}</span>`)}<main class="rt2-mobile-wrap"><div class="card" style="text-align:center"><h3>Waiting for Questions</h3><p style="color:var(--ink-soft)">Questions for this working group are being prepared.</p></div></main>`;
      return;
    }
    const mySuggs = state.suggestions || [];
    const qSuggs = mySuggs.filter((x) => x.question_id === q.id);
    const existingAns = qSuggs[0] || null;
    const answeredCount = new Set(mySuggs.map((x) => x.question_id)).size;
    const qDraft = draftsByQ[q.id] !== undefined ? draftsByQ[q.id] : (existingAns ? existingAns.original_text : '');
    const isLastQ = qIdx >= qs.length - 1;

    if (reviewMode) {
      APP.innerHTML = `
        ${topbar(`GROUP 0${g.groupNumber}`, `<span class="pill pill-live">${esc(state.participant.entityName)}</span>`)}
        <main class="rt2-mobile-wrap">
          <section class="card">
            <h2 style="font-size:22px;margin-bottom:4px">Review All Responses</h2>
            <p style="color:var(--ink-soft);font-size:13px;margin:0 0 14px">All added suggestions are auto-saved on the server. Confirm final submission when ready.</p>
            ${qs.map((qq) => {
              const list = mySuggs.filter((x) => x.question_id === qq.id);
              return `
                <div class="card-flat" style="margin-bottom:10px">
                  <b style="font-size:13px;color:var(--blue)">Q${qq.order}. ${esc(qq.prompt)}</b>
                  ${list.length ? list.map((item) => `<div style="margin-top:6px;font-size:14px">• ${esc(item.original_text)} <span class="pill" style="font-size:10px">${item.is_submitted ? 'Submitted' : 'Saved Draft'}</span></div>`).join('') : `<div style="color:var(--ink-mut);font-size:13px;margin-top:4px">No suggestions added</div>`}
                </div>
              `;
            }).join('')}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px">
              <button type="button" class="btn btn-ghost" id="rev-back">← Back to Edit</button>
              <button type="button" class="btn btn-green" id="rev-submit">${ico('check', 16)} Submit All</button>
            </div>
          </section>
        </main>
      `;
      document.getElementById('rev-back').onclick = () => { reviewMode = false; renderQuestions(); };
      document.getElementById('rev-submit').onclick = async () => {
        await api(`/api/rt2/sessions/${code}/submit-all`, { method: 'POST', headers: { 'X-Part-Token': token }, body: JSON.stringify({}) });
        toast('All answers officially submitted!');
        reviewMode = false;
        viewMode = 'auto';
        refresh();
      };
      return;
    }

    const hasPubPres = Boolean(state.publishedPresentations?.[state.session.activePresGroup] || Object.keys(state.publishedPresentations || {}).length);
    APP.innerHTML = `
      ${topbar(`GROUP 0${g.groupNumber}`, `
        <span class="pill">${esc(state.participant.entityName)}</span>
        <span class="pill num" title="Use this ID to resume on another device">ID: ${esc(state.participant.id)}</span>
        ${hasPubPres ? `<button type="button" class="btn btn-primary btn-sm" id="pt-go-pres">${ico('monitor', 14)} View Presentation</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" id="pt-switch-btn">Switch State?</button>
      `)}
      <main class="rt2-mobile-wrap">
        <div id="pt-switch-box" class="card" style="display:${switchBoxOpen ? 'block' : 'none'};margin-bottom:12px">
          <h3 style="font-size:16px;margin-bottom:8px">Picked the wrong State / Group?</h3>
          <form id="pt-switch-form">
            <select class="select" id="pt-sw-entity" required style="margin-bottom:8px">
              <option value="">Select correct State / UT / CAB</option>
              ${seed.entities.map((e) => `<option value="${esc(e.name)}">${esc(e.name)}</option>`).join('')}
            </select>
            <div style="display:flex;gap:8px">
              <button type="submit" class="btn btn-sm">Confirm Switch</button>
              <button type="button" class="btn btn-ghost btn-sm" id="pt-sw-cancel">Cancel</button>
            </div>
          </form>
        </div>
        <section class="card" style="margin-bottom:12px;border-top:4px solid ${g.color}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div>
              <small style="font-weight:800;color:var(--ink-soft)">GROUP 0${g.groupNumber}</small>
              <h1 style="font-size:24px">${esc(g.name)}</h1>
            </div>
            <div style="text-align:right;font-size:12px;color:var(--ink-soft)">
              <div>Lead: <b>${esc(g.leadEntity)}</b></div>
              <div>Supporting: <b>${esc(g.supportingBody)}</b></div>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--ink-soft);margin-top:10px">
            <span>Question ${qIdx + 1} of ${qs.length}</span>
            <span>${answeredCount}/${qs.length} answered</span>
          </div>
          <div class="q-pills">
            ${qs.map((qq, i) => {
              const has = mySuggs.some((x) => x.question_id === qq.id);
              return `<button type="button" class="q-pill ${i === qIdx ? 'active' : (has ? 'done' : '')}" data-q="${i}">Q${qq.order}</button>`;
            }).join('')}
          </div>
          <h2 style="font-size:19px;line-height:1.35;margin-bottom:${q.subquestions?.length ? '8px' : '12px'}">${esc(q.prompt)}</h2>
          ${q.subquestions?.length ? `
            <ul style="margin:0 0 12px;padding:10px 14px 10px 28px;background:var(--subtle);border:1px solid var(--line-soft);border-radius:10px;color:var(--ink-soft);font-size:13px;font-weight:600;display:grid;gap:4px">
              ${q.subquestions.map((sub) => `<li>${esc(sub)}</li>`).join('')}
            </ul>
          ` : ''}

          <textarea class="textarea" id="pt-sugg-in" placeholder="Type your answer in English or Hindi..." ${s.submissionsOpen ? '' : 'disabled'}>${esc(qDraft)}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;margin:8px 0 10px;gap:8px;flex-wrap:wrap">
            <span style="font-size:12px;color:var(--ink-mut)" id="pt-char">${qDraft.length}/2000 characters</span>
            ${s.voiceEnabled ? `<button type="button" class="btn btn-ghost btn-sm" id="pt-voice-btn" ${s.submissionsOpen ? '' : 'disabled'}>${ico('mic', 14)} Voice Record</button>` : ''}
          </div>
          <div id="pt-voice-panel" class="voice-panel" style="display:none">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
              <div style="display:flex;align-items:center;gap:8px">
                <span class="voice-dot" id="v-dot"></span>
                <b id="v-status" style="font-size:13px;color:var(--ink)">Listening...</b>
                <span class="pill num" id="v-timer" style="font-size:12px;padding:2px 8px">00:00</span>
              </div>
              <select class="select" id="v-lang" style="width:auto;padding:4px 8px;font-size:12px;height:30px">
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi (हिन्दी)</option>
              </select>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
              <button type="button" class="btn btn-gold btn-sm" id="v-pause-btn">⏸ Pause</button>
              <button type="button" class="btn btn-red btn-sm" id="v-remove-btn">🗑 Remove</button>
              <button type="button" class="btn btn-green btn-sm" id="v-done-btn">✓ Done</button>
            </div>
          </div>
          <button type="button" class="btn btn-sun btn-lg" id="pt-add-btn" ${s.submissionsOpen ? '' : 'disabled'}>${ico('check', 16)} ${existingAns ? `Update Answer for Q${q.order}` : `Save Answer for Q${q.order}`}</button>
          <p style="text-align:center;font-size:12px;color:var(--ink-mut);margin:8px 0 0">One answer per question · ${existingAns ? `Saved for Q${q.order}` : `Not answered yet`}</p>
        </section>

        ${existingAns ? `
          <div class="sugg-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span class="pill ${existingAns.is_submitted ? 'pill-live' : ''}" style="font-size:11px">${existingAns.is_submitted ? 'Submitted' : 'Saved Answer'}</span>
              ${s.allowEdit && s.submissionsOpen ? `
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn btn-ghost btn-sm" data-edit-sugg="${existingAns.id}">${ico('edit', 13)} Edit</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-del-sugg="${existingAns.id}">${ico('trash', 13)}</button>
                </div>
              ` : ''}
            </div>
            <div style="font-size:14px">${esc(existingAns.original_text)}</div>
          </div>
        ` : ''}

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px">
          <button type="button" class="btn btn-ghost" id="pt-prev" ${qIdx === 0 ? 'disabled' : ''}>${ico('chevronLeft', 15)} Previous</button>
          ${isLastQ
            ? `<button type="button" class="btn btn-green" id="pt-review">${ico('check', 15)} Save &amp; Submit All (${answeredCount}/${qs.length})</button>`
            : `<button type="button" class="btn btn-primary" id="pt-next">Next Question ${ico('chevronRight', 15)}</button>`}
        </div>
      </main>
    `;

    const goPresBtn = document.getElementById('pt-go-pres');
    if (goPresBtn) goPresBtn.onclick = () => { viewMode = 'presentation'; renderPresentation(); };

    const swBtn = document.getElementById('pt-switch-btn');
    const swBox = document.getElementById('pt-switch-box');
    if (swBtn && swBox) {
      swBtn.onclick = () => { switchBoxOpen = !switchBoxOpen; swBox.style.display = switchBoxOpen ? 'block' : 'none'; };
      document.getElementById('pt-sw-cancel').onclick = () => { switchBoxOpen = false; swBox.style.display = 'none'; };
      document.getElementById('pt-switch-form').onsubmit = async (e) => {
        e.preventDefault();
        const targetEnt = document.getElementById('pt-sw-entity').value;
        if (!confirm(`Warning: Switching State/Group to "${targetEnt}" will move your session & saved suggestions to that group, and the Moderator will be notified. Continue?`)) return;
        try {
          const res = await api(`/api/rt2/sessions/${code}/switch-group`, {
            method: 'POST',
            headers: { 'X-Part-Token': token },
            body: JSON.stringify({ entityName: targetEnt }),
          });
          toast(`Switched to Group 0${res.groupNumber} (${res.entityName})!`);
          switchBoxOpen = false;
          qIdx = 0;
          refresh();
        } catch (err) { toast(err.message); }
      };
    }

    const ta = document.getElementById('pt-sugg-in');
    ta.oninput = () => {
      draftsByQ[q.id] = ta.value;
      document.getElementById('pt-char').textContent = `${ta.value.length}/2000 characters`;
    };

    const voiceBtn = document.getElementById('pt-voice-btn');
    const vPanel = document.getElementById('pt-voice-panel');
    if (voiceBtn && vPanel) {
      let vState = 'idle'; // idle | recording | paused
      let vRec = null;
      let vBaseText = '';
      let vCommitted = '';
      let vSecs = 0;
      let vTick = null;

      const fmtSec = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
      const updateVUi = () => {
        const dot = document.getElementById('v-dot');
        const stEl = document.getElementById('v-status');
        const pBtn = document.getElementById('v-pause-btn');
        const tEl = document.getElementById('v-timer');
        if (tEl) tEl.textContent = fmtSec(vSecs);
        if (vState === 'recording') {
          dot?.classList.remove('paused');
          if (stEl) stEl.textContent = 'Listening live...';
          if (pBtn) pBtn.textContent = '⏸ Pause';
        } else if (vState === 'paused') {
          dot?.classList.add('paused');
          if (stEl) stEl.textContent = 'Paused';
          if (pBtn) pBtn.textContent = '▶ Resume';
        }
      };

      const startRec = () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
          toast('Live voice typing is supported on Chrome/Edge. Please use keyboard on this browser.');
          vPanel.style.display = 'none';
          return;
        }
        vState = 'recording';
        vPanel.style.display = 'block';
        updateVUi();
        if (!vTick) {
          vTick = setInterval(() => {
            if (vState === 'recording') {
              vSecs++;
              const tEl = document.getElementById('v-timer');
              if (tEl) tEl.textContent = fmtSec(vSecs);
            }
          }, 1000);
        }
        const rec = new SR();
        vRec = rec;
        rec.lang = document.getElementById('v-lang')?.value || 'en-IN';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (ev) => {
          let finalPart = '';
          let interimPart = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const tr = ev.results[i][0].transcript;
            if (ev.results[i].isFinal) finalPart += tr + ' ';
            else interimPart += tr;
          }
          if (finalPart) vCommitted = (vCommitted + ' ' + finalPart).trim();
          const combined = [vBaseText, vCommitted, interimPart.trim()].filter(Boolean).join(' ').slice(0, 2000);
          ta.value = combined;
          draftsByQ[q.id] = combined;
          document.getElementById('pt-char').textContent = `${combined.length}/2000 characters`;
        };
        rec.onerror = (ev) => {
          if (ev.error === 'not-allowed') {
            toast('Microphone permission denied.');
            stopAll(false);
          }
        };
        rec.onend = () => {
          if (vState === 'recording') {
            try { startRec(); } catch {}
          }
        };
        try { rec.start(); } catch {}
      };

      const stopAll = (clearDictated) => {
        vState = 'idle';
        clearInterval(vTick);
        vTick = null;
        if (vRec) { try { vRec.onend = null; vRec.stop(); } catch {} vRec = null; }
        if (clearDictated) {
          ta.value = vBaseText;
          draftsByQ[q.id] = vBaseText;
          document.getElementById('pt-char').textContent = `${vBaseText.length}/2000 characters`;
          vCommitted = '';
        }
        vSecs = 0;
        vPanel.style.display = 'none';
      };

      voiceBtn.onclick = () => {
        if (vState !== 'idle') return;
        vBaseText = ta.value.trim();
        vCommitted = '';
        vSecs = 0;
        startRec();
      };
      document.getElementById('v-pause-btn').onclick = () => {
        if (vState === 'recording') {
          vState = 'paused';
          if (vRec) { try { vRec.onend = null; vRec.stop(); } catch {} vRec = null; }
          updateVUi();
        } else if (vState === 'paused') {
          startRec();
        }
      };
      document.getElementById('v-remove-btn').onclick = () => {
        stopAll(true);
        toast('Recorded voice text removed.');
      };
      document.getElementById('v-done-btn').onclick = () => {
        stopAll(false);
        toast('Voice input added to answer.');
      };
      document.getElementById('v-lang').onchange = () => {
        if (vState === 'recording') {
          if (vRec) { try { vRec.onend = null; vRec.stop(); } catch {} vRec = null; }
          startRec();
        }
      };
    }

    document.getElementById('pt-add-btn').onclick = async () => {
      const txt = ta.value.trim();
      if (!txt) return toast('Please enter your answer first.');
      const payload = {
        questionId: q.id,
        questionOrder: q.order,
        text: txt,
        clientUuid: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      };
      delete draftsByQ[q.id];
      try {
        await api(`/api/rt2/sessions/${code}/suggestions`, {
          method: 'POST',
          headers: { 'X-Part-Token': token },
          body: JSON.stringify(payload),
        });
        toast(existingAns ? 'Answer updated!' : 'Answer saved!');
        refresh();
      } catch (err) {
        if (err && err.message && /submitted|disabled|403/i.test(err.message)) {
          toast(err.message);
          return;
        }
        const qKey = `rt2_q_${code}`;
        let queue = [];
        try { queue = JSON.parse(lsGet(qKey) || '[]'); } catch { queue = []; }
        queue.push(payload);
        lsSet(qKey, JSON.stringify(queue));
        toast('Offline: saved locally & will sync on reconnect');
      }
    };

    APP.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { qIdx = Number(b.dataset.q); renderQuestions(); }; });
    document.getElementById('pt-prev').onclick = () => { if (qIdx > 0) { qIdx--; renderQuestions(); } };
    const nextBtn = document.getElementById('pt-next');
    if (nextBtn) nextBtn.onclick = () => { if (qIdx < qs.length - 1) { qIdx++; renderQuestions(); } };
    const revBtn = document.getElementById('pt-review');
    if (revBtn) revBtn.onclick = () => { reviewMode = true; renderQuestions(); };

    APP.querySelectorAll('[data-edit-sugg]').forEach((b) => {
      b.onclick = async () => {
        const cur = mySuggs.find((x) => x.id === b.dataset.editSugg);
        const nxt = prompt('Edit your suggestion:', cur?.original_text || '');
        if (nxt && nxt.trim()) {
          await api(`/api/rt2/sessions/${code}/suggestions/${cur.id}`, {
            method: 'PATCH',
            headers: { 'X-Part-Token': token },
            body: JSON.stringify({ text: nxt.trim() }),
          });
          refresh();
        }
      };
    });
    APP.querySelectorAll('[data-del-sugg]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('Delete this suggestion?')) return;
        await api(`/api/rt2/sessions/${code}/suggestions/${b.dataset.delSugg}`, {
          method: 'DELETE',
          headers: { 'X-Part-Token': token },
        });
        refresh();
      };
    });
  }

  function renderPresentation() {
    const s = state.session;
    const pres = state.publishedPresentations[s.activePresGroup] || Object.values(state.publishedPresentations || {})[0];
    if (!pres || !pres.slides?.length) {
      if (state.participant?.submittedAll) { viewMode = 'auto'; renderWaitingPresentation(); }
      else { viewMode = 'questions'; renderQuestions(); }
      return;
    }
    const maxIdx = pres.slides.length - 1;
    const idx = browseMode
      ? Math.max(0, Math.min(localSlideIdx, maxIdx))
      : Math.max(0, Math.min(Number(s.activeSlideIdx || 0), maxIdx));
    const canLeadCtrl = Boolean(state.participant?.canPresent);
    const zoomPct = Math.round(presZoom * 100);
    APP.innerHTML = `
      ${topbar(`Live Presentation · Group 0${pres.groupNum || s.activePresGroup}`, `
        <button class="btn btn-ghost btn-sm" id="pt-back-q">${ico('chevronLeft', 14)} ${state.participant?.submittedAll ? 'Status' : 'Questions'}</button>
        <button class="btn btn-sm ${browseMode ? 'btn-ghost' : 'btn-green'}" id="pt-follow">${browseMode ? 'Follow Live' : 'Synced Live'}</button>
      `, '', '')}
      <main class="rt2-mobile-wrap">
        <section class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <b>Slide ${idx + 1} of ${pres.slides.length}</b>
            <div style="display:flex;gap:6px;align-items:center">
              <button type="button" class="btn btn-ghost btn-sm" id="pt-z-out" title="Zoom Out">−</button>
              <span class="pill num" id="pt-z-val">${zoomPct}%</span>
              <button type="button" class="btn btn-ghost btn-sm" id="pt-z-in" title="Zoom In">+</button>
              <button type="button" class="btn btn-primary btn-sm" id="pt-full-btn">${ico('eye', 14)} Full View</button>
            </div>
          </div>
          <div style="overflow:auto;border-radius:10px;border:1px solid var(--line);background:#0B1220;max-height:60vh">
            <img src="${pres.slides[idx]}" alt="Slide ${idx + 1}" style="width:${zoomPct}%;min-width:100%;display:block;transition:width 0.15s ease">
          </div>
          ${canLeadCtrl && !browseMode ? `
            <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
              <small style="display:block;font-weight:800;color:var(--indigo);margin-bottom:8px;text-transform:uppercase">Lead State Stage Control (Live on Auditorium)</small>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                <button class="btn btn-ghost btn-lg" id="lead-prev" style="min-height:64px;font-size:18px;font-weight:800;padding:16px 14px;border-radius:14px" ${idx <= 0 ? 'disabled' : ''}>${ico('chevronLeft', 22)} Prev Slide</button>
                <button class="btn btn-primary btn-lg" id="lead-next" style="min-height:64px;font-size:18px;font-weight:800;padding:16px 14px;border-radius:14px" ${idx >= pres.slides.length - 1 ? 'disabled' : ''}>Next Slide ${ico('chevronRight', 22)}</button>
              </div>
            </div>
          ` : ''}
          ${browseMode ? `
            <div style="display:flex;justify-content:space-between;margin-top:12px">
              <button class="btn btn-ghost" id="br-prev" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
              <button class="btn btn-ghost" id="br-next" ${idx >= pres.slides.length - 1 ? 'disabled' : ''}>Next →</button>
            </div>
          ` : ''}
        </section>
      </main>
      ${presFull ? (() => {
        const isPortrait = window.innerHeight > window.innerWidth;
        const rotStyle = isPortrait
          ? 'position:fixed;top:50%;left:50%;width:100dvh;height:100dvw;transform:translate(-50%,-50%) rotate(90deg);'
          : 'position:fixed;inset:0;';
        return `
          <div style="${rotStyle}z-index:85;background:#0B1220;color:#FFF;display:flex;flex-direction:column;padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <span class="pill pill-live num">Slide ${idx + 1} / ${pres.slides.length} · ${zoomPct}% (Horizontal)</span>
              <div style="display:flex;gap:6px;align-items:center">
                <button type="button" class="btn btn-ghost btn-sm" id="pf-z-out">−</button>
                <button type="button" class="btn btn-ghost btn-sm" id="pf-z-rst">100%</button>
                <button type="button" class="btn btn-ghost btn-sm" id="pf-z-in">+</button>
                <button type="button" class="btn btn-coral btn-sm" id="pf-close">✕ Close</button>
              </div>
            </div>
            <div style="flex:1;overflow:auto;display:flex;align-items:center;justify-content:center;border-radius:12px;background:#000">
              <img src="${pres.slides[idx]}" alt="Slide ${idx + 1}" style="width:${zoomPct}%;height:${presZoom === 1 ? '100%' : 'auto'};object-fit:contain">
            </div>
            ${canLeadCtrl && !browseMode ? `
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px">
                <button class="btn btn-ghost" id="pf-lead-prev" style="min-height:54px;font-size:17px;font-weight:800;padding:12px 14px;border-radius:12px" ${idx <= 0 ? 'disabled' : ''}>${ico('chevronLeft', 20)} Prev Slide</button>
                <button class="btn btn-primary" id="pf-lead-next" style="min-height:54px;font-size:17px;font-weight:800;padding:12px 14px;border-radius:12px" ${idx >= pres.slides.length - 1 ? 'disabled' : ''}>Next Slide ${ico('chevronRight', 20)}</button>
              </div>
            ` : ''}
          </div>
        `;
      })() : ''}
    `;
    document.getElementById('pt-back-q').onclick = () => {
      presFull = false;
      presZoom = 1;
      if (state.participant?.submittedAll) {
        viewMode = 'auto';
        renderWaitingPresentation();
      } else {
        viewMode = 'questions';
        renderQuestions();
      }
    };
    document.getElementById('pt-follow').onclick = () => { browseMode = !browseMode; localSlideIdx = s.activeSlideIdx; renderPresentation(); };
    document.getElementById('pt-z-in').onclick = () => { presZoom = Math.min(2.5, +(presZoom + 0.25).toFixed(2)); renderPresentation(); };
    document.getElementById('pt-z-out').onclick = () => { presZoom = Math.max(1, +(presZoom - 0.25).toFixed(2)); renderPresentation(); };
    document.getElementById('pt-full-btn').onclick = () => { presFull = true; renderPresentation(); };
    if (presFull) {
      document.getElementById('pf-close').onclick = () => { presFull = false; presZoom = 1; renderPresentation(); };
      document.getElementById('pf-z-in').onclick = () => { presZoom = Math.min(2.5, +(presZoom + 0.25).toFixed(2)); renderPresentation(); };
      document.getElementById('pf-z-out').onclick = () => { presZoom = Math.max(1, +(presZoom - 0.25).toFixed(2)); renderPresentation(); };
      document.getElementById('pf-z-rst').onclick = () => { presZoom = 1; renderPresentation(); };
    }
    const leadGo = async (nxt) => {
      if (slideBusy) return;
      const targetIdx = Math.max(0, Math.min(pres.slides.length - 1, nxt));
      if (targetIdx === idx) return;
      slideBusy = true;
      ['lead-prev', 'lead-next', 'pf-lead-prev', 'pf-lead-next'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.disabled = true;
      });
      try {
        const res = await api(`/api/rt2/sessions/${code}/slide`, {
          method: 'POST',
          headers: { 'X-Part-Token': token },
          body: JSON.stringify({ group: pres.groupNum || s.activePresGroup, slideIdx: targetIdx }),
        });
        state.session.activePresGroup = res.group;
        state.session.activeSlideIdx = res.slideIdx;
        renderPresentation();
      } catch (err) {
        toast(err.message || 'Slide change failed');
        renderPresentation();
      } finally {
        slideBusy = false;
      }
    };
    if (canLeadCtrl && !browseMode) {
      document.getElementById('lead-prev').onclick = () => leadGo(idx - 1);
      document.getElementById('lead-next').onclick = () => leadGo(idx + 1);
      if (presFull) {
        document.getElementById('pf-lead-prev').onclick = () => leadGo(idx - 1);
        document.getElementById('pf-lead-next').onclick = () => leadGo(idx + 1);
      }
    }
    if (browseMode) {
      document.getElementById('br-prev').onclick = () => { if (localSlideIdx > 0) { localSlideIdx--; renderPresentation(); } };
      document.getElementById('br-next').onclick = () => { if (localSlideIdx < pres.slides.length - 1) { localSlideIdx++; renderPresentation(); } };
    }
  }

  connectWs(code, 'participant', 0, (msg) => {
    if (msg.type === 'rt2_slide' && state?.session) {
      const groupChanged = state.session.activePresGroup !== msg.group;
      state.session.activePresGroup = msg.group;
      state.session.activeSlideIdx = msg.slideIdx;
      state.session.displayMode = 'presentation';
      if (groupChanged) {
        browseMode = false;
        refresh();
      } else if (!browseMode) {
        renderPresentation();
      }
    } else {
      refresh();
    }
  });
  refresh();
}

// ── 3. RVSK Coordinator Workspace (Group-Isolated, 4 Views, Revision History) ─
async function runCoordinator(code, groupNum) {
  const qs = new URLSearchParams(location.search);
  const coordToken = qs.get('token') || localStorage.getItem(`rt2_ctok_${code}_${groupNum}`) || '';
  if (qs.get('token')) localStorage.setItem(`rt2_ctok_${code}_${groupNum}`, coordToken);

  let viewTab = 'overview'; // overview | question | state | participant
  let filterOrg = 'all';
  let filterQ = 'all';
  let searchQ = '';
  let state = null;

  let lastCtrlAt = 0;
  let wsRefreshTimer = null;
  let pptUploading = false;

  async function refresh() {
    try {
      state = await api(`/api/rt2/sessions/${code}/state?role=coordinator&group=${groupNum}&token=${encodeURIComponent(coordToken)}`);
      render();
    } catch (err) {
      APP.innerHTML = `${topbar('Coordinator Workspace')}<main class="rt2-wrap"><section class="card"><h2>Access Denied</h2><p>${esc(err.message)}</p></section></main>`;
    }
  }

  function render() {
    const g = state.group;
    const st = state.stats;
    const partsMap = Object.fromEntries(state.participants.map((p) => [p.id, p]));
    let suggs = state.suggestions.filter((s) => {
      if (filterOrg !== 'all' && partsMap[s.participant_id]?.entity_name !== filterOrg) return false;
      if (filterQ !== 'all' && s.question_id !== filterQ) return false;
      if (searchQ && !(s.original_text + ' ' + s.refined_text).toLowerCase().includes(searchQ.toLowerCase())) return false;
      return true;
    });

    APP.innerHTML = `
      ${topbar(`Coordinator · 0${g.group_num} ${g.name}`, `
        <span class="pill pill-live"><span class="dot-live"></span> Live</span>
        <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${code}/export/xlsx?group=${g.group_num}&token=${encodeURIComponent(coordToken)}">${ico('download', 14)} Excel</a>
        <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${code}/export/docx?group=${g.group_num}&token=${encodeURIComponent(coordToken)}">${ico('download', 14)} Word</a>
        <a class="btn btn-sm btn-ghost" href="/api/rt2/sessions/${code}/export/txt?group=${g.group_num}&token=${encodeURIComponent(coordToken)}">${ico('download', 14)} AI (.txt)</a>
      `)}
      <main class="rt2-wrap">
        <div style="margin-bottom:14px">
          <h1 style="font-size:28px">0${g.group_num} · ${esc(g.name)}</h1>
          <small style="color:var(--ink-soft)">Lead: <b>${esc(g.lead_entity)}</b> · Supporting: <b>${esc(g.supporting_body)}</b></small>
        </div>

        <div class="kpi-grid-4">
          <div class="kpi-card"><small>Participants Joined</small><b class="num">${st.participantsJoined}</b></div>
          <div class="kpi-card"><small>Organisations Joined</small><b class="num">${st.orgsJoined}/${st.totalOrgs}</b></div>
          <div class="kpi-card"><small>Suggestions Received</small><b class="num">${st.totalSuggestions}</b></div>
          <div class="kpi-card"><small>Participants Responded</small><b class="num">${st.participantsResponded}/${st.participantsJoined}</b></div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${viewTab === 'overview' ? 'active' : ''}" data-ctab="overview">Overview</button>
          <button class="tab-btn ${viewTab === 'question' ? 'active' : ''}" data-ctab="question">Question-wise</button>
          <button class="tab-btn ${viewTab === 'state' ? 'active' : ''}" data-ctab="state">State-wise</button>
          <button class="tab-btn ${viewTab === 'participant' ? 'active' : ''}" data-ctab="participant">Participant-wise</button>
        </div>

        <div class="grid-2">
          <section class="card">
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
              <input class="input" id="cd-search" value="${esc(searchQ)}" placeholder="Search suggestions..." style="max-width:220px">
              <select class="select" id="cd-org" style="max-width:190px">
                <option value="all">All organisations</option>
                ${st.orgBreakdown.map((o) => `<option value="${esc(o.name)}" ${filterOrg === o.name ? 'selected' : ''}>${esc(o.name)} (${o.count})</option>`).join('')}
              </select>
              <select class="select" id="cd-q" style="max-width:170px">
                <option value="all">All questions</option>
                ${g.questions.map((q) => `<option value="${esc(q.id)}" ${filterQ === q.id ? 'selected' : ''}>Q${q.order}</option>`).join('')}
              </select>
              <button class="btn btn-sm btn-ghost" id="cd-copy-rev">${ico('copy', 14)} Copy Reviewed</button>
            </div>

            ${suggs.length ? suggs.map((s) => {
              const p = partsMap[s.participant_id] || {};
              const activeTxt = s.refined_text || s.original_text;
              return `
                <div class="sugg-card ${s.is_pinned ? 'pinned' : ''} ${s.status === 'excluded' ? 'excluded' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
                    <div>
                      <b>${esc(p.entity_name || 'State')}</b>
                      <span class="pill" style="margin-left:6px">${esc(s.status)}</span>
                      ${s.is_pinned ? `<span class="pill pill-warn" style="margin-left:4px">${ico('pin', 11)} Pinned</span>` : ''}
                      <small style="color:var(--ink-mut);margin-left:6px">${esc(s.participant_id)} · Q${s.question_order}</small>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button class="btn btn-sm btn-ghost" data-c-edit="${s.id}">${ico('edit', 13)} Refine</button>
                      <button class="btn btn-sm ${s.status === 'reviewed' ? 'btn-green' : 'btn-ghost'}" data-c-rev="${s.id}">${ico('check', 13)} Reviewed</button>
                      <button class="btn btn-sm ${s.is_pinned ? 'btn-gold' : 'btn-ghost'}" data-c-pin="${s.id}">${ico('pin', 13)}</button>
                      <button class="btn btn-sm btn-ghost" data-c-exc="${s.id}">${ico('ban', 13)} ${s.status === 'excluded' ? 'Restore' : 'Exclude'}</button>
                    </div>
                  </div>
                  <div style="font-size:14px;font-weight:600">${esc(activeTxt)}</div>
                  ${s.refined_text ? `<div style="margin-top:6px;font-size:12px;color:var(--ink-soft);background:#FFF;padding:6px 8px;border-radius:6px;border:1px solid var(--line-soft)">${ico('history', 12)} <b>Original:</b> ${esc(s.original_text)}</div>` : ''}
                </div>
              `;
            }).join('') : `<p style="color:var(--ink-mut)">No suggestions match the current filter.</p>`}
          </section>

          <aside class="card">
            <h3 style="font-size:17px;margin-bottom:10px">Organisation-wise Participation</h3>
            ${st.orgBreakdown.map((o) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--line-soft);font-size:14px">
                <span style="color:${o.count > 0 ? 'var(--ink)' : 'var(--ink-mut)'};font-weight:${o.count > 0 ? '600' : '500'}">
                  ${esc(o.name)}
                  ${o.isLead ? `<span class="pill pill-blue" style="font-size:10px;padding:1px 6px;margin-left:4px">Lead</span>` : ''}
                </span>
                <b class="num" style="color:${o.count > 0 ? 'var(--green,#15803d)' : 'var(--ink-mut)'};font-size:15px">${o.count}</b>
              </div>
            `).join('') || '<p style="color:var(--ink-mut);font-size:13px">No organisations configured for this group.</p>'}
          </aside>
        </div>
      </main>
    `;

    APP.querySelectorAll('[data-ctab]').forEach((b) => { b.onclick = () => { viewTab = b.dataset.ctab; render(); }; });
    document.getElementById('cd-search').oninput = (e) => { searchQ = e.target.value; render(); };
    document.getElementById('cd-org').onchange = (e) => { filterOrg = e.target.value; render(); };
    document.getElementById('cd-q').onchange = (e) => { filterQ = e.target.value; render(); };
    document.getElementById('cd-copy-rev').onclick = () => {
      const txt = state.suggestions.filter((s) => s.status === 'reviewed').map((s) => `- ${s.refined_text || s.original_text}`).join('\n');
      navigator.clipboard?.writeText(txt);
      toast('Reviewed responses copied to clipboard!');
    };

    const patch = async (sid, body) => {
      await api(`/api/rt2/sessions/${code}/suggestions/${sid}`, {
        method: 'PATCH',
        headers: { 'X-Coord-Token': coordToken },
        body: JSON.stringify({ actor: 'coordinator', ...body }),
      });
      refresh();
    };
    APP.querySelectorAll('[data-c-edit]').forEach((b) => {
      b.onclick = () => {
        const cur = state.suggestions.find((x) => x.id === b.dataset.cEdit);
        const nxt = prompt('Refine response (original is preserved in revision history):', cur.refined_text || cur.original_text);
        if (nxt !== null && nxt.trim()) patch(cur.id, { refinedText: nxt.trim(), status: 'reviewed' });
      };
    });
    APP.querySelectorAll('[data-c-rev]').forEach((b) => { b.onclick = () => patch(b.dataset.cRev, { status: 'reviewed' }); });
    APP.querySelectorAll('[data-c-pin]').forEach((b) => {
      b.onclick = () => {
        const cur = state.suggestions.find((x) => x.id === b.dataset.cPin);
        patch(cur.id, { isPinned: !cur.is_pinned });
      };
    });
    APP.querySelectorAll('[data-c-exc]').forEach((b) => {
      b.onclick = () => {
        const cur = state.suggestions.find((x) => x.id === b.dataset.cExc);
        patch(cur.id, { status: cur.status === 'excluded' ? 'new' : 'excluded' });
      };
    });
  }

  connectWs(code, 'coordinator', groupNum, () => refresh());
  refresh();
}

// ── 4. Auditorium Display (Matches Pulse & Arcade Screen Shell) ───────────────
async function runDisplay(code) {
  let state = null;
  let serverOffsetMs = 0;

  let lastCtrlAt = 0;
  let wsRefreshTimer = null;
  let pptUploading = false;

  async function refresh() {
    state = await api(`/api/rt2/sessions/${code}/state?role=display`);
    if (state?.session?.serverNow) {
      serverOffsetMs = state.session.serverNow * 1000 - Date.now();
    }
    render();
  }

  function render() {
    if (!state) return;
    const s = state.session;
    const st = state.stats;
    const ap = state.activePresentation;
    let bodyHtml = '';

    if (s.displayMode === 'banner') {
      APP.innerHTML = `
        <div style="position:fixed;inset:0;background:#090B24;display:flex;align-items:center;justify-content:center;overflow:hidden;margin:0;padding:0">
          <img src="/static/assets/rt/event_banner.webp" alt="Event Banner" style="width:100vw;height:100dvh;object-fit:contain;display:block">
        </div>
      `;
      return;
    }

    if (s.displayMode === 'presentation' && ap?.slides?.length) {
      const idx = Math.min(s.activeSlideIdx, ap.slides.length - 1);
      if (ap.slides[idx + 1]) { const img = new Image(); img.src = ap.slides[idx + 1]; }
      if (s.fullPresView) {
        APP.innerHTML = `
          <div style="position:fixed;inset:0;background:#0B1220;display:flex;align-items:center;justify-content:center;overflow:hidden;margin:0;padding:0">
            <img src="${ap.slides[idx]}" alt="Presentation Slide ${idx + 1}" style="width:100vw;height:100dvh;object-fit:contain;display:block">
          </div>
        `;
        return;
      }
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">
          <div>
            <span class="pill pill-warn" style="margin-right:8px">GROUP 0${ap.groupNumber}</span>
            <b style="font-size:24px;color:var(--ink)">${esc(ap.groupName)} · Lab Recommendations</b>
            <div style="color:var(--ink-soft);font-size:14px;font-weight:700;margin-top:2px">Lead: ${esc(ap.leadEntity)} · Supporting: ${esc(ap.supportingBody)}</div>
          </div>
          <span class="pill pill-blue num" style="font-size:18px;padding:6px 14px">${String(idx + 1).padStart(2, '0')} / ${String(ap.slides.length).padStart(2, '0')}</span>
        </div>
        <div style="flex:1;display:flex;align-items:center;justify-content:center;background:#0B1220;border-radius:18px;padding:10px;border:2px solid var(--line)">
          <img src="${ap.slides[idx]}" class="slide-frame" alt="Presentation Slide" style="border:none">
        </div>
      `;
    } else if (s.displayMode === 'progress') {
      const nowSec = (Date.now() + serverOffsetMs) / 1000;
      const dur = Math.max(5, s.spotlightSeconds || 12);
      let activeSpot = s.spotlightGroup || 0;
      let secsLeft = 0;
      if (s.spotlightAuto) {
        const cycle = [0, 1, 2, 3, 4, 5, 6];
        const elapsed = Math.max(0, nowSec - (s.spotlightStartedAt || nowSec));
        activeSpot = cycle[Math.floor(elapsed / dur) % cycle.length];
        secsLeft = Math.max(1, Math.ceil(dur - (elapsed % dur)));
      }
      const spotGrp = activeSpot >= 1 ? state.groups.find((g) => g.groupNumber === activeSpot) : null;

      if (spotGrp) {
        const sc = spotGrp.stateCounts || {};
        const rawEnts = (spotGrp.entities && spotGrp.entities.length)
          ? spotGrp.entities
          : [spotGrp.leadEntity, ...(spotGrp.statesUts || []), spotGrp.supportingBody].filter(Boolean);
        const ents = [...new Set(rawEnts)];
        bodyHtml = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;flex-shrink:0">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <span class="pill" style="background:${spotGrp.color};color:#FFFFFF;text-shadow:0 1px 2px rgba(0,0,0,0.28);font-size:15px;padding:5px 14px;font-weight:800">GROUP 0${spotGrp.groupNumber} SPOTLIGHT</span>
              <h1 style="font-size:clamp(24px,2.8vw,38px);color:var(--ink);margin:0">${esc(spotGrp.name)}</h1>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              ${s.spotlightAuto ? `<span class="pill pill-warn num" style="font-size:15px;padding:6px 12px">Next in ${secsLeft}s</span>` : ''}
              <span class="pill pill-blue num" style="font-size:15px;padding:6px 14px"><b>${spotGrp.participantCount}</b> Joined</span>
              <span class="pill pill-live num" style="font-size:15px;padding:6px 14px"><b>${spotGrp.suggestionsCount}</b> Answers</span>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1.45fr 0.75fr;gap:18px;align-items:stretch;flex:1;min-height:0;overflow:hidden">
            <div class="card rt-spotlight-table" style="padding:10px 14px;border-top:6px solid ${spotGrp.color};background:#FFFFFF">
              ${renderRoundtableRing(spotGrp, { stateCounts: sc, largeFonts: true })}
            </div>
            <div class="card" style="padding:14px 18px;border-top:6px solid ${spotGrp.color};background:#FFFFFF;display:flex;flex-direction:column;justify-content:space-between;min-height:0;overflow:hidden">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:8px;border-bottom:2px solid var(--line-soft);flex-shrink:0">
                <b style="font-size:clamp(15px,1.4vw,20px);color:var(--ink)">States &amp; Organisations</b>
                <span style="font-size:12px;font-weight:700;color:var(--ink-soft)">Supporting: ${esc(spotGrp.supportingBody)}</span>
              </div>
              <div style="display:grid;gap:clamp(5px,0.75vh,9px);flex:1;align-content:center;min-height:0">
                ${ents.map((ent) => {
                  const cnt = Number(sc[ent] || 0);
                  const isLead = ent.toLowerCase() === (spotGrp.leadEntity || '').toLowerCase();
                  return `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:clamp(6px,0.9vh,11px) 12px;border-radius:10px;background:${isLead ? '#fff8e6' : (cnt > 0 ? '#f0fdf4' : '#f8fafc')};border:1.5px solid ${isLead ? spotGrp.color : (cnt > 0 ? '#bbf7d0' : '#e2e8f0')}">
                      <span style="font-size:clamp(14px,1.25vw,19px);font-weight:800;color:var(--ink);line-height:1.2">
                        ${isLead ? '★ ' : ''}${esc(ent)}
                        ${isLead ? `<span class="pill pill-warn" style="font-size:10px;padding:1px 6px;margin-left:6px;vertical-align:middle">Lead</span>` : ''}
                      </span>
                      <b class="num" style="font-size:clamp(18px,1.65vw,26px);color:${cnt > 0 ? '#15803d' : '#64748b'};min-width:32px;text-align:right">${cnt}</b>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        `;
      } else {
        bodyHtml = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:12px">
            <div>
              <h1 style="font-size:clamp(28px,3.2vw,42px);color:var(--ink)">Knowledge Exchange Lab in Progress</h1>
            </div>
            <div style="display:flex;gap:10px;align-items:center">
              ${s.spotlightAuto ? `<span class="pill pill-warn num" style="font-size:16px;padding:7px 14px">Spotlight in ${secsLeft}s</span>` : ''}
              <span class="pill pill-blue num" style="font-size:17px;padding:7px 16px"><b>${st.totalParticipants}</b> Participants</span>
              <span class="pill pill-live num" style="font-size:17px;padding:7px 16px"><b>${st.totalSuggestions}</b> Answers</span>
            </div>
          </div>
          <div class="grid-6" style="flex:1;align-items:stretch;min-height:0;overflow:hidden">
            ${state.groups.map((g) => `
              <div class="card" style="padding:8px 12px;border-top:5px solid ${g.color};background:#FFFFFF;display:flex;flex-direction:column;align-items:center;justify-content:space-between;min-height:0;overflow:hidden">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;margin-bottom:2px;flex-shrink:0">
                  <b style="color:var(--ink);font-size:14px;font-weight:800">GROUP 0${g.groupNumber}</b>
                  <span class="pill pill-live num" style="font-size:12px;font-weight:800;padding:3px 9px">${g.suggestionsCount} answers</span>
                </div>
                <div style="width:100%;flex:1;display:flex;align-items:center;justify-content:center;min-height:0;overflow:hidden">
                  ${renderRoundtableRing(g, { stateCounts: g.stateCounts || {} })}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }
    } else {
      bodyHtml = `
        <div style="display:grid;grid-template-columns:1.15fr 0.85fr;gap:32px;align-items:center;flex:1">
          <div>
            <h1 style="font-size:clamp(34px,4vw,52px);line-height:1.08;margin-bottom:10px;color:var(--ink)">Join the Knowledge Exchange Lab</h1>
            <p style="color:var(--ink-soft);font-size:20px;font-weight:600;margin:0 0 22px">Scan the QR code · Select State / UT / CAB · Participate live</p>
            <div class="kpi-card" style="display:inline-block;min-width:220px">
              <small>Participants Onboarded</small>
              <b class="num" style="font-size:46px;color:var(--indigo)">${st.totalParticipants}</b>
            </div>
            <p style="color:var(--ink-soft);font-size:16px;font-weight:700;margin-top:16px">Short URL: <b style="color:var(--indigo)">${esc(location.origin)}/rt2/play/${s.code}</b></p>
          </div>
          ${s.showQr ? `
            <div style="background:#FFF;padding:22px 26px;border-radius:26px;border:3px solid var(--ink);box-shadow:0 10px 0 var(--indigo);text-align:center;width:fit-content;max-width:100%;justify-self:center">
              <img src="/api/rt2/sessions/${s.code}/qr.svg" alt="Join QR" style="width:clamp(280px,26vw,420px);max-width:100%;height:auto;display:block;margin:0 auto">
              <div class="num" style="color:var(--ink);font-weight:800;font-size:28px;letter-spacing:.12em;margin-top:10px">${s.code}</div>
            </div>
          ` : `<div style="text-align:center;color:var(--ink-soft);font-weight:700">QR Hidden by Moderator</div>`}
        </div>
      `;
    }

    APP.innerHTML = `
      <div class="screen-shell" style="height:100dvh;overflow:hidden">
        <header class="screen-header">
          <div style="display:flex;align-items:center;gap:14px">
            <img src="/static/assets/national_consultation_2026.webp" alt="National Consultation 2026" style="height:56px;width:auto;object-fit:contain">
            <span class="badge" style="background:rgba(255,255,255,0.14);color:#E8EEFF;border-color:rgba(255,255,255,0.22)">Knowledge Exchange Lab</span>
          </div>
          <div style="flex:1;display:flex;justify-content:center;align-items:center">
            <img src="/static/assets/official_logos_pill.webp" alt="MoE · NCERT · Govt of Assam" style="height:64px;width:auto;object-fit:contain;border-radius:99px;background:#FFF;padding:4px 16px">
          </div>
          <span class="badge badge-live"><span class="dot-live"></span> LIVE · ${s.code}</span>
        </header>
        <main class="screen-main" style="min-height:0;overflow:hidden">
          <img class="screen-watermark" src="/static/assets/env/grand_finale.webp" alt="">
          <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0;overflow:hidden">${bodyHtml}</div>
        </main>
      </div>
    `;
  }

  connectWs(code, 'display', 0, (msg) => {
    if (msg.type === 'rt2_slide' && state?.session) {
      state.session.activePresGroup = msg.group;
      state.session.activeSlideIdx = msg.slideIdx;
      render();
    } else {
      refresh();
    }
  });
  setInterval(() => {
    if (state?.session?.displayMode === 'progress' && state?.session?.spotlightAuto) {
      render();
    }
  }, 1000);
  refresh();
}

// ── 5. Presenter Remote View (Authorised Representative) ─────────────────────
async function runPresenter(code) {
  let pcode = localStorage.getItem(`rt2_pcode_${code}`) || '';
  let state = null;

  let lastCtrlAt = 0;
  let wsRefreshTimer = null;
  let pptUploading = false;

  async function refresh() {
    if (!pcode) {
      renderLogin();
      return;
    }
    try {
      state = await api(`/api/rt2/sessions/${code}/state?role=presenter&presenterCode=${encodeURIComponent(pcode)}`);
      renderRemote();
    } catch (err) {
      renderLogin(err.message);
    }
  }

  function renderLogin(err = '') {
    APP.innerHTML = `
      ${topbar(`Presenter · ${code}`)}
      <main class="rt2-mobile-wrap">
        <section class="card">
          <h2 style="font-size:22px;margin-bottom:6px">Presenter Access</h2>
          <p style="color:var(--ink-soft);font-size:14px">${err ? esc(err) : 'Enter the Presenter Access Code provided by the Moderator.'}</p>
          <form id="pr-auth">
            <label class="field-label">Presenter Access Code
              <input class="input" id="pr-code" maxlength="6" style="text-transform:uppercase" required>
            </label>
            <button class="btn btn-lg" type="submit">${ico('lock', 15)} Unlock Slide Control</button>
          </form>
        </section>
      </main>
    `;
    document.getElementById('pr-auth').onsubmit = (e) => {
      e.preventDefault();
      pcode = document.getElementById('pr-code').value.trim().toUpperCase();
      localStorage.setItem(`rt2_pcode_${code}`, pcode);
      refresh();
    };
  }

  function renderRemote() {
    const s = state.session;
    const g = state.group;
    const pres = state.presentation;
    const slides = pres?.slides || [];
    const idx = Math.min(s.activeSlideIdx, Math.max(0, slides.length - 1));

    APP.innerHTML = `
      ${topbar(`Presenter · ${g?.name || ''}`, `<span class="pill pill-live">Synced</span>`)}
      <main class="rt2-mobile-wrap">
        <section class="card">
          <small style="font-weight:800;color:var(--ink-soft)">PRESENTATION CONTROL</small>
          <h1 style="font-size:24px;margin-bottom:4px">${esc(g?.name || 'Group Presentation')}</h1>
          <p style="color:var(--ink-soft);font-size:13px;margin:0 0 12px">Slide ${slides.length ? idx + 1 : 0} of ${slides.length}</p>
          ${slides.length ? `<img src="${slides[idx]}" alt="Slide ${idx + 1}" style="width:100%;border-radius:10px;border:1px solid var(--line);margin-bottom:14px">` : `<p style="color:var(--ink-mut)">No presentation active on stage yet.</p>`}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
            <button class="btn btn-ghost btn-lg" id="pr-prev" style="min-height:70px;font-size:19px;font-weight:800;padding:18px 14px;border-radius:14px" ${idx <= 0 ? 'disabled' : ''}>${ico('chevronLeft', 22)} Prev Slide</button>
            <button class="btn btn-primary btn-lg" id="pr-next" style="min-height:70px;font-size:19px;font-weight:800;padding:18px 14px;border-radius:14px" ${idx >= slides.length - 1 ? 'disabled' : ''}>Next Slide ${ico('chevronRight', 22)}</button>
          </div>
        </section>
      </main>
    `;
    let prBusy = false;
    const go = async (nextIdx) => {
      if (prBusy || !slides.length) return;
      const target = Math.max(0, Math.min(slides.length - 1, nextIdx));
      if (target === idx) return;
      prBusy = true;
      document.getElementById('pr-prev').disabled = true;
      document.getElementById('pr-next').disabled = true;
      try {
        const res = await api(`/api/rt2/sessions/${code}/slide`, {
          method: 'POST',
          headers: { 'X-Presenter-Code': pcode },
          body: JSON.stringify({ group: s.activePresGroup, slideIdx: target }),
        });
        state.session.activeSlideIdx = res.slideIdx;
        renderRemote();
      } catch (err) {
        toast(err.message || 'Slide change failed');
        renderRemote();
      } finally {
        prBusy = false;
      }
    };
    document.getElementById('pr-prev').onclick = () => go(idx - 1);
    document.getElementById('pr-next').onclick = () => go(idx + 1);
  }

  connectWs(code, 'presenter', 0, (msg) => {
    if (msg.type === 'rt2_slide' && state?.session) {
      state.session.activeSlideIdx = msg.slideIdx;
      renderRemote();
    } else {
      refresh();
    }
  });
  refresh();
}

const route = parseRoute();
if (route.role === 'moderator') runModerator(route.code);
else if (route.role === 'participant') runParticipant(route.code);
else if (route.role === 'coordinator') runCoordinator(route.code, route.group);
else if (route.role === 'display') runDisplay(route.code);
else if (route.role === 'presenter') runPresenter(route.code);
else renderHub();
