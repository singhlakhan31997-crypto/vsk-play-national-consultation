import { toast } from './api.js';

export function renderHeader({ rightHtml = '', showHomeLink = false, simEnabled = false } = {}) {
  return `
    <header class="topbar">
      <div style="flex:1;display:flex;justify-content:center;align-items:center">
        <a href="/" style="display:inline-flex;align-items:center">
          <img src="/static/assets/official_logos_pill.webp" alt="Ministry of Education · NCERT · Government of Assam" style="height:78px;width:auto;max-width:100%;object-fit:contain;border-radius:99px;border:1px solid #E2E8F0;background:#FFF;padding:5px 18px;box-shadow:0 3px 12px rgba(15,23,42,0.08)">
        </a>
      </div>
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
  const arcadeUrl = '/arcade';

  return `
    ${renderHeader({ simEnabled })}
    <main class="container">
      <section class="hero-section" aria-labelledby="hero-heading">
        <img class="hero-bg-art" src="/static/assets/env/arrival_plaza.webp" alt="">
        <div style="position:relative;z-index:2">
          <div style="margin-bottom:14px">
            <img src="/static/assets/national_consultation_2026.webp" alt="National Consultation 2026" style="height:86px;width:auto;object-fit:contain;display:block">
          </div>
          <h1 id="hero-heading">One Platform. Four Interactive Experiences.</h1>
          <p>
            Built for 200–300 education officials participating together — choose your module below to launch a Moderator Studio or join live from your mobile.
          </p>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:16px">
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
          </div>
        </div>

        <div class="modules-grid">
          <article class="module-card">
            <div style="display:flex;justify-content:flex-start;align-items:center">
              <img src="/static/assets/icon_pulse.webp" alt="VSK Pulse" style="width:84px;height:84px;object-fit:contain">
            </div>
            <h3>VSK Pulse</h3>
            <p>Live polling across 7 formats, Unicode word clouds, response walls, and moderator-approved AI synthesis.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" href="/pulse/studio">Moderator Studio</a>
              <a class="btn btn-ghost" href="/pulse/join">Join Pulse</a>
            </div>
          </article>

          <article class="module-card">
            <div style="display:flex;justify-content:flex-start;align-items:center">
              <img src="/static/assets/icon_roundtable.webp" alt="Knowledge Exchange Lab" style="width:84px;height:84px;object-fit:contain">
            </div>
            <h3>Knowledge Exchange Lab</h3>
            <p>Collaborative 6-group consultation across 36 States/UTs with live suggestions, coordinator review, and synchronised presentations.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" href="/rt2/moderator">Moderator Console</a>
              <a class="btn btn-ghost" href="/rt2">Open Lab</a>
            </div>
          </article>

          <article class="module-card">
            <div style="display:flex;justify-content:flex-start;align-items:center">
              <img src="/static/assets/icon_action_wall.webp" alt="VSK Action Wall" style="width:84px;height:84px;object-fit:contain">
            </div>
            <h3>VSK Action Wall</h3>
            <p>Collective commitments from 41 States, UTs &amp; autonomous bodies showcased live on an Adaptive Living Mosaic.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" href="/pledge/moderator">Moderator Panel</a>
              <a class="btn btn-ghost" href="/pledge">Open Action Wall</a>
            </div>
          </article>

          <article class="module-card">
            <div style="display:flex;justify-content:flex-start;align-items:center">
              <img src="/static/assets/icon_arcade.webp" alt="VSK Arcade" style="width:84px;height:84px;object-fit:contain">
            </div>
            <h3>VSK Arcade</h3>
            <p>Gamified 6A team challenges, interactive mini-games, and Suryapur district investigation rounds.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <a class="btn btn-sun" href="${arcadeUrl}?view=host">Moderator Desk</a>
              <a class="btn btn-ghost" href="#landing-code-input" onclick="const el=document.getElementById('landing-code-input');if(el){el.scrollIntoView({behavior:'smooth',block:'center'});el.focus();}return false;">Join Game</a>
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
