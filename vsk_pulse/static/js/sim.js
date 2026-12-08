import { escapeHtml, toast } from './api.js';
import { renderHeader } from './landing.js';

export function renderSimLab({ modKey, meta, simState }) {
  if (!meta?.simEnabled) {
    return `
      ${renderHeader({ rightHtml: `<a class="btn btn-ghost btn-sm" href="/">← Platform Home</a>` })}
      <main class="container" style="max-width:600px;padding-top:48px">
        <div class="panel">
          <h1 style="font-family:var(--font-display);margin:0 0 8px">Simulation Lab Disabled</h1>
          <p style="margin:0;color:var(--ink-soft)">Set <code>VSK_SIM_ENABLED=1</code> in development to run load simulations.</p>
        </div>
      </main>
    `;
  }

  const m = simState.metrics;
  return `
    ${renderHeader({ simEnabled: true, rightHtml: `<a class="btn btn-ghost btn-sm" href="/">← Platform Home</a>` })}
    <main class="container">
      <div style="display:grid;grid-template-columns:1fr 1.3fr;gap:20px;align-items:start">
        <section class="panel">
          <span class="badge badge-amber" style="margin-bottom:8px">Development Only · Isolated Session</span>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0 0 8px">VSK Pulse Load &amp; Stress Lab</h1>
          <p style="font-size:14px;color:var(--ink-soft);margin:0 0 14px">
            Spawns independent concurrent WebSocket + HTTP clients, measures actual join latency, submission throughput, polling accuracy, duplicate guard, and AI synthesis timing without touching production sessions.
          </p>
          ${!modKey ? `
            <form id="sim-login-form">
              <label class="field-label">
                Moderator Key
                <input id="sim-mod-key" type="password" autocomplete="new-password" class="input" required>
              </label>
              <button type="submit" class="btn btn-primary" style="width:100%">Unlock Simulation Lab</button>
            </form>
          ` : `
            <div style="display:grid;gap:10px">
              <strong style="font-size:13px">Select Virtual Participant Load:</strong>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                ${[10, 50, 100, 230, 300, 500, 1000].map((n) => `
                  <button type="button" class="btn ${n === 230 ? 'btn-primary' : 'btn-ghost'} btn-sm" data-sim-run="${n}" ${simState.running ? 'disabled' : ''}>${n} Clients</button>
                `).join('')}
              </div>
              <button type="button" class="btn btn-crimson btn-sm" id="sim-purge-btn" ${simState.running ? 'disabled' : ''}>Purge Isolated Simulation Sessions</button>
              ${simState.running ? `<p style="font-weight:700;color:var(--cobalt);margin:6px 0 0">Running live WebSocket + HTTP load simulation…</p>` : ''}
            </div>
          `}
        </section>

        <section class="panel">
          <div class="panel-title"><span>Measured Performance Telemetry</span></div>
          ${m ? `
            <div class="kpi-row">
              <div class="kpi-box"><small>Clients</small><strong class="num">${m.participants}</strong></div>
              <div class="kpi-box"><small>Join Time</small><strong class="num">${m.joinTotalMs} ms</strong></div>
              <div class="kpi-box"><small>Submit Time</small><strong class="num">${m.submitTotalMs} ms</strong></div>
              <div class="kpi-box"><small>Throughput</small><strong class="num">${m.submissionsPerSec}/s</strong></div>
            </div>
            <pre style="background:var(--surface-subtle);border:1px solid var(--line);border-radius:10px;padding:12px;font-size:12px;overflow:auto;margin:0">${escapeHtml(JSON.stringify(m, null, 2))}</pre>
          ` : `<p style="color:var(--ink-mut);margin:0">Run a simulation preset on the left to measure real server response latency and WebSocket throughput.</p>`}
        </section>
      </div>
    </main>
  `;
}

export function bindSimLab(root, ctx) {
  root.querySelector('#sim-login-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    ctx.setModKey(root.querySelector('#sim-mod-key').value.trim());
  });
  root.querySelectorAll('[data-sim-run]').forEach((b) => {
    b.addEventListener('click', async () => {
      const n = Number(b.dataset.simRun);
      ctx.simState.running = true;
      ctx.rerender();
      try {
        const res = await fetch('/api/pulse/sim/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': ctx.modKey },
          body: JSON.stringify({ participants: n }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        ctx.simState.metrics = data.metrics;
        toast(`Completed ${n}-client simulation cleanly.`);
      } catch (err) {
        toast(err.message);
      } finally {
        ctx.simState.running = false;
        ctx.rerender();
      }
    });
  });
  root.querySelector('#sim-purge-btn')?.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/pulse/admin/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Moderator-Key': ctx.modKey },
        body: JSON.stringify({ simulationsOnly: true }),
      });
      if (!res.ok) throw new Error(await res.text());
      const out = await res.json();
      toast(`Purged ${out.deletedSessions} simulation session(s).`);
    } catch (err) {
      toast(err.message);
    }
  });
}
