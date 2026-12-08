import { toast } from './api.js';

export function renderHeader({ rightHtml = '', showHomeLink = false, simEnabled = false } = {}) {
  return `
    <header class="topbar">
      <a class="brand" href="/">
        <img src="/static/assets/vsk_play_logo.webp" class="brand-logo" alt="VSK PLAY">
        <div class="brand-text">
          <strong>VSK PLAY</strong>
          <small>National Consultation 2026 · Guwahati, Assam</small>
        </div>
      </a>
      <nav class="nav-actions" aria-label="Platform navigation">
        ${showHomeLink ? `<a class="btn btn-ghost btn-sm" href="/">← VSK PLAY Home</a>` : ''}
        ${rightHtml}
        ${simEnabled && !showHomeLink ? `<a class="btn btn-ghost btn-sm" href="/pulse/sim" title="Dev Load & Stress Lab">Sim Lab</a>` : ''}
      </nav>
    </header>
  `;
}

export function renderLanding(meta) {
  const simEnabled = Boolean(meta?.simEnabled);
  const mascots = ['attu', 'assi', 'admi', 'accu', 'adap', 'aivi'];
  const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  const arcadeUrl = isLocal ? `http://${location.hostname}:8080` : 'https://vskplay.onrender.com';

  return `
    ${renderHeader({ simEnabled })}
    <main class="container">
      <section class="hero-section" aria-labelledby="hero-heading">
        <img class="hero-bg-art" src="/static/assets/env/arrival_plaza.webp" alt="">
        <div style="position:relative;z-index:2">
          <span class="hero-kicker">National Consultation 2026 · Guwahati, Assam</span>
          <h1 id="hero-heading">One Platform. Three Interactive Experiences.</h1>
          <p>
            Built for 200–300 education officials participating together — choose your module below to launch a Moderator Studio or join live from your mobile.
          </p>
          <div class="hero-mascots-row" aria-label="VSK Companions">
            ${mascots.map((m) => `<img src="/static/assets/mascots/${m}_idle.webp" alt="${m}">`).join('')}
          </div>
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            <a class="btn btn-sun btn-lg" href="#modules">Choose Module Below ↓</a>
          </div>
        </div>

        <div class="hero-join-box">
          <h2>Join a Live Session</h2>
          <p style="color:var(--ink-soft);font-size:14px;margin:0 0 14px">
            Enter your 6-character PIN from the auditorium screen — automatically routes you to VSK Arcade or VSK Pulse.
          </p>
          <form id="landing-join-form" style="display:grid;gap:10px">
            <label class="field-label" style="margin:0">
              Session Code
              <input id="landing-code-input" class="input num" maxlength="6" placeholder="e.g. A4F91C" style="text-transform:uppercase;font-weight:800;letter-spacing:0.14em;text-align:center" required>
            </label>
            <button type="submit" class="btn btn-primary btn-lg">Join Session →</button>
          </form>
        </div>
      </section>

      <section id="modules" aria-labelledby="modules-heading">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:16px;flex-wrap:wrap;gap:8px">
          <div>
            <h2 id="modules-heading" style="font-size:26px;margin:0">Select a VSK PLAY Module</h2>
            <p style="margin:4px 0 0;color:var(--ink-soft);font-size:14px">Each module opens its own dedicated Moderator Studio and Participant flow.</p>
          </div>
        </div>

        <div class="modules-grid">
          <article class="module-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div class="module-icon" aria-hidden="true">
                <img src="/static/assets/icons/mod_arcade.webp" alt="VSK Arcade" style="width:80px;height:80px;object-fit:contain">
              </div>
              <span class="badge badge-live"><span class="dot-live"></span> Active</span>
            </div>
            <h3>VSK Arcade</h3>
            <p>Gamified 6A team challenges, interactive mini-games, and Suryapur district investigation rounds.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" target="_blank" rel="noopener" href="${arcadeUrl}/?view=host">Moderator Desk</a>
              <a class="btn btn-ghost" target="_blank" rel="noopener" href="${arcadeUrl}/">Join Game</a>
            </div>
          </article>

          <article class="module-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div class="module-icon" aria-hidden="true">
                <img src="/static/assets/icons/mod_pulse.webp" alt="VSK Pulse" style="width:80px;height:80px;object-fit:contain">
              </div>
              <span class="badge badge-live"><span class="dot-live"></span> Active</span>
            </div>
            <h3>VSK Pulse</h3>
            <p>Live polling across 7 formats, Unicode word clouds, response walls, and moderator-approved AI synthesis.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" href="/pulse/studio">Moderator Studio</a>
              <a class="btn btn-ghost" href="/pulse/join">Join Pulse</a>
            </div>
          </article>

          <article class="module-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div class="module-icon" aria-hidden="true">
                <img src="/static/assets/icons/mod_roundtable.webp" alt="VSK Roundtable" style="width:80px;height:80px;object-fit:contain">
              </div>
              <span class="badge badge-live"><span class="dot-live"></span> Active</span>
            </div>
            <h3>VSK Roundtable</h3>
            <p>Collaborative 6A working group discussions across 36 States/UTs with live contributions, AI-powered recommendations and presentation synthesis.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" href="/rt/desk">Moderator Desk</a>
              <a class="btn btn-ghost" href="/rt/join">Join Roundtable</a>
            </div>
          </article>
        </div>
      </section>
    </main>
  `;
}

export function bindLanding(root) {
  const form = root.querySelector('#landing-join-form');
  if (form) {
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const code = root.querySelector('#landing-code-input').value.trim().toUpperCase();
      if (code.length < 4) return;
      try {
        const res = await fetch(`/api/resolve/${encodeURIComponent(code)}`);
        const data = await res.json();
        if (res.ok && data.found && data.url) {
          location.href = data.url;
        } else {
          toast(data.error || `Session "${code}" not found in VSK Arcade or VSK Pulse.`);
        }
      } catch {
        location.href = `/pulse/join/${encodeURIComponent(code)}`;
      }
    });
  }
}
