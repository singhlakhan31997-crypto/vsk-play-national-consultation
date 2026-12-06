import { topBar, mascotImg } from '../components.js';
import { escapeHtml } from '../fx.js';

/**
 * Landing portal: Enter Room Code to join, OR launch Moderator Control Centre.
 * Intentionally avoids independent solo game tiles to preserve synchronized event flow.
 */
export function renderLanding({ content, soundEnabled }) {
  return `
    ${topBar({ content, soundEnabled, rightSlot: `<a class="btn btn-ghost btn-sm" href="/?view=host">Moderator Desk</a>` })}
    <main class="landing-wrap">
      <section class="landing-hero pop-in">
        <div>
          <img src="/assets/vsk_play_logo.webp" class="hero-logo" alt="VSK PLAY — National Intelligence Challenge">
          <h1>Small Steps.<br>Big Futures.</h1>
          <p>Join your mixed State/UT mascot squad for <strong>VSK Arcade Rush</strong> — scan the auditorium QR code or enter your 6-character room PIN below to begin together.</p>
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            <a class="btn btn-sun" href="#join-card">Join Live Room</a>
            <a class="btn btn-ghost" href="/?view=host">Host a Session →</a>
          </div>
        </div>
        <div class="landing-art">
          <img src="/assets/env/meet_friends.webp" alt="VSK PLAY mascots in Vidya Valley">
        </div>
      </section>

      <section class="landing-grid" id="join-card">
        <div class="card">
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">Participant Entrance</span>
          <h2 style="font-size:28px;margin:4px 0 8px">Join with Room Code</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px">Enter the 6-character room code shown on the auditorium screen.</p>
          <form id="join-code-form">
            <label class="field-label">
              Room PIN
              <input id="pin-input" class="input input-pin" maxlength="6" placeholder="A4F91C" autocomplete="off" required>
            </label>
            <button type="submit" class="btn btn-lg">Enter Room →</button>
          </form>
        </div>

        <div class="card" style="background:var(--ivory)">
          <span style="font-size:12px;font-weight:800;color:var(--terracotta-dark);text-transform:uppercase;letter-spacing:.08em">Organisers &amp; Presenters</span>
          <h2 style="font-size:28px;margin:4px 0 8px">Control &amp; Big Screen</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px">Open the Moderator Control Centre to create a live room, launch the 16:9 LED Presentation, and monitor the Live Analytics Dashboard.</p>
          <div style="display:grid;gap:10px">
            <a class="btn btn-mint" href="/?view=host">Open Moderator Control Centre →</a>
            <div style="font-size:13px;color:var(--ink-soft);font-weight:600">
              Tip: Every session links 4 real-time views: Mobile Controller, Auditorium LED, Moderator Desk, and Live Analytics.
            </div>
          </div>
        </div>
      </section>

      <section class="mascot-parade">
        ${content.teams.map((t) => `
          <div class="mascot-chip" style="border-color:${t.color};background:linear-gradient(180deg, ${t.soft} 0%, #FFFFFF 55%)">
            ${mascotImg(t, 'idle', 70, 'mascot-bob')}
            <b>${escapeHtml(t.mascot)}</b>
            <small>${escapeHtml(t.pillar)}</small>
          </div>
        `).join('')}
      </section>
    </main>
  `;
}

export function bindLanding(root) {
  const form = root.querySelector('#join-code-form');
  if (form) {
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const code = root.querySelector('#pin-input').value.trim().toUpperCase();
      if (!/^[A-F0-9]{6}$/.test(code)) {
        alert('Enter the 6-character hex room code (e.g. A4F91C).');
        return;
      }
      location.href = `/?room=${encodeURIComponent(code)}`;
    });
  }
}
