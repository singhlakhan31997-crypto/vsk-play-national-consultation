import { topBar, mascotImg, arcadeHref } from '../components.js';
import { escapeHtml } from '../fx.js';
import { i18n } from '../i18n.js';

/**
 * Landing portal: Enter Room Code to join, OR launch Moderator Control Centre.
 * Intentionally avoids independent solo game tiles to preserve synchronized event flow.
 */
export function renderLanding({ content, soundEnabled }) {
  return `
    ${topBar({ content, soundEnabled, rightSlot: `<a class="btn btn-ghost btn-sm" href="${arcadeHref('?view=host')}">${i18n.t('moderatorDesk')}</a>` })}
    <main class="landing-wrap">
      <section class="landing-hero pop-in">
        <div>
          <span class="kicker-pill">🏛️ Rashtriya Vidya Samiksha Kendra</span>
          <h1>${i18n.t('heroTitle')}</h1>
          <p>${i18n.t('heroSub')}</p>
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            <a class="btn btn-sun" href="#join-card">${i18n.t('joinLiveRoom')}</a>
            <a class="btn btn-ghost" href="${arcadeHref('?view=host')}">${i18n.t('hostSession')}</a>
          </div>
        </div>
        <div class="landing-art">
          <img src="/assets/env/meet_friends.webp" alt="VSK PLAY 6A Pillars in Vidya Valley">
        </div>
      </section>

      <section class="landing-grid" id="join-card">
        <div class="card">
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">${i18n.t('participantEntrance')}</span>
          <h2 style="font-size:28px;margin:4px 0 8px">${i18n.t('joinWithCode')}</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px">Enter the 6-character room code shown on the auditorium screen.</p>
          <form id="join-code-form">
            <label class="field-label">
              Room PIN
              <input id="pin-input" class="input input-pin" maxlength="6" placeholder="A4F91C" autocomplete="off" required>
            </label>
            <button type="submit" class="btn btn-lg">${i18n.t('enterRoom')}</button>
          </form>
        </div>

        <div class="card" style="background:var(--ivory)">
          <span style="font-size:12px;font-weight:800;color:var(--terracotta-dark);text-transform:uppercase;letter-spacing:.08em">Organisers &amp; Presenters</span>
          <h2 style="font-size:28px;margin:4px 0 8px">Control &amp; Big Screen</h2>
          <p style="color:var(--ink-soft);margin:0 0 16px">Open the Moderator Control Centre to create a live room, launch the 16:9 LED Presentation, and monitor the Live Analytics Dashboard.</p>
          <div style="display:grid;gap:10px">
            <a class="btn btn-mint" href="${arcadeHref('?view=host')}">Open Moderator Control Centre →</a>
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
            <b>${escapeHtml(t.name)}</b>
            <small>${escapeHtml(t.tagline)}</small>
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
      location.href = arcadeHref(`?room=${encodeURIComponent(code)}`);
    });
  }
}
