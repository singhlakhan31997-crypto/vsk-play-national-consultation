import { spriteAnim, mascotImg, countdownOverlay, raceTrack, corpIcon } from '../components.js';
import { boom, escapeHtml, vibrate } from '../fx.js';
import { sfx } from '../audio.js';
import { renderArcadeBody, bindArcadeGame } from '../arcade_engines.js';
import { i18n } from '../i18n.js';

/**
 * 1. Participant Mobile Game View (`view=play`).
 * Supports 8 distinct tactile & playable arcade mechanics:
 *  - catcher / runner / whack: Real-time 60fps playable arcade challenges
 *  - sort2 / sort3: Pointer drag-and-drop card deck (+ tap fallback)
 *  - lasso: Canvas finger-loop drawing with ray-casted cluster detection
 *  - wire: Live SVG rubber-band node wiring (+ tap-to-link fallback)
 *  - order: Drag-and-drop pipeline / drill sequence slots (+ tap fallback)
 */

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function initMiniGameState(q) {
  if (!q) return {};
  if (q.type === 'sort2' || q.type === 'sort3') {
    return {
      qIdx: q.index,
      type: q.type,
      order: shuffle(q.items.map((_, i) => i)),
      cursor: 0,
      placedByZone: {},
      answersMap: {},
      mistakes: 0,
      feedback: 'Drag the card into a box — or tap a box below.',
      feedbackKind: '',
      submitting: false,
    };
  }
  if (q.type === 'lasso') {
    return {
      qIdx: q.index,
      type: 'lasso',
      path: [],
      closed: false,
      caughtLow: 0,
      caughtHealthy: 0,
      mistakes: 0,
      feedback: `Draw a loop around the tight ${q.targetHint || 'school cluster'}.`,
      feedbackKind: '',
      submitting: false,
    };
  }
  if (q.type === 'catcher') {
    return {
      qIdx: q.index,
      type: 'catcher',
      resolved: 0,
      caughtGood: 0,
      dodgedBad: 0,
      combo: 1,
      mistakes: 0,
      feedback: 'Slide left/right to catch SAFE aggregates — dodge raw DPDP leaks!',
      feedbackKind: '',
      submitting: false,
    };
  }
  if (q.type === 'runner') {
    return {
      qIdx: q.index,
      type: 'runner',
      waveIdx: 0,
      correctCount: 0,
      mistakes: 0,
      feedback: 'Swipe or tap Left / Center / Right to pass through the compliant gate!',
      feedbackKind: '',
      submitting: false,
    };
  }
  if (q.type === 'whack') {
    return {
      qIdx: q.index,
      type: 'whack',
      blocked: 0,
      combo: 1,
      mistakes: 0,
      feedback: 'Tap threats & DPDP leaks fast — leave safe VSK queries alone!',
      feedbackKind: '',
      submitting: false,
    };
  }
  if (q.type === 'wire') {
    return {
      qIdx: q.index,
      type: 'wire',
      leftOrder: shuffle(q.nodes.map((n) => n.id)),
      rightOrder: shuffle(q.nodes.map((n) => n.id)),
      matched: {},
      selectedLeft: null,
      mistakes: 0,
      feedback: 'Drag a wire from a pillar on the left to its question on the right.',
      feedbackKind: '',
      submitting: false,
    };
  }
  if (q.type === 'order') {
    return {
      qIdx: q.index,
      type: 'order',
      remaining: shuffle(q.steps.map((s) => s.id)),
      placed: new Array(q.steps.length).fill(null),
      mistakes: 0,
      feedback: 'Drag each step into its numbered pipeline slot (1 → 5).',
      feedbackKind: '',
      submitting: false,
    };
  }
  return { qIdx: q.index };
}

export function renderMiniGameBody(q, mg, snap, timeLeft) {
  const totalDur = Math.max(1, snap.config.q_duration);
  const pct = Math.max(0, Math.min(100, (timeLeft / totalDur) * 100));
  const urgent = timeLeft <= 5;
  const header = `
    <div class="mg-head">
      <span style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--indigo)">M${q.index + 1}/${snap.totalQuestions} · ${escapeHtml(q.title)}</span>
      <span class="pill num" id="m-q-pill" style="padding:4px 10px;${urgent ? 'background:#FFE3DF;border-color:var(--terracotta-dark);color:var(--terracotta-dark)' : ''}">⏱ ${Math.ceil(timeLeft)}s</span>
    </div>
    <div class="rush-timer-bar" style="margin-bottom:10px"><div class="rush-timer-fill ${urgent ? 'urgent' : ''}" style="width:${pct}%"></div></div>
    <h2 style="font-size:20px;line-height:1.2;margin-bottom:4px">${escapeHtml(q.prompt)}</h2>
  `;

  if (q.type === 'catcher' || q.type === 'runner' || q.type === 'whack') {
    return renderArcadeBody(q, mg, snap, timeLeft, header);
  }

  if (q.type === 'sort2' || q.type === 'sort3') {
    const total = q.items.length;
    const done = mg.cursor;
    const curOrigIdx = mg.order[mg.cursor];
    const curItem = curOrigIdx !== undefined ? q.items[curOrigIdx] : null;
    const colsCls = q.zones.length === 3 ? 'cols-3' : 'cols-2';

    return `
      <section class="card pop-in" style="padding:16px">
        ${header}
        <div class="mg-status">
          <span>Card ${Math.min(done + 1, total)} of ${total}</span>
          <span>Mistakes: <b class="num" id="mg-mistakes">${mg.mistakes}</b></span>
        </div>

        <div class="mg-deck">
          ${done + 1 < total ? '<div class="mg-card-under"></div>' : ''}
          ${curItem ? `
            <div class="drag-card" id="active-drag-card" data-orig-idx="${curOrigIdx}">
              <small>⋮⋮ Drag to box or tap box</small>
              <span>${escapeHtml(curItem.text)}</span>
            </div>
          ` : `<div class="drag-card" style="border-color:var(--mint-dark);background:#DCF8EF"><span>All sorted! Locking…</span></div>`}
        </div>

        <div class="drop-zones ${colsCls}">
          ${q.zones.map((z) => {
            const pills = mg.placedByZone[z.key] || [];
            return `
              <div class="drop-zone" data-drop-zone="${z.key}" style="background:${z.bg};border-color:${z.border}">
                <b>${escapeHtml(z.label)}</b>
                <small>${escapeHtml(z.sub)}</small>
                <div class="drop-pills">
                  ${pills.map((txt) => `<span class="drop-pill">${escapeHtml(txt.slice(0, 18))}${txt.length > 18 ? '…' : ''}</span>`).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback)}</p>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  if (q.type === 'lasso') {
    return `
      <section class="card pop-in" style="padding:16px">
        ${header}
        <p style="font-size:13px;color:var(--ink-soft);margin:0 0 8px;font-weight:600">${escapeHtml(q.radarTitle || 'Survey Radar')} · Coral = flagged, Mint = healthy. Circle the dense cluster!</p>
        <canvas id="gap-canvas" class="lasso-canvas" width="640" height="380"></canvas>
        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback)}</p>
        <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:8px;margin-top:10px">
          <button type="button" class="btn btn-ghost btn-sm" id="lasso-clear">↺ Clear</button>
          <button type="button" class="btn btn-sun" id="lasso-lock" ${mg.closed ? '' : 'disabled'}>${corpIcon('lock', 15)} Lock Cluster!</button>
        </div>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  if (q.type === 'wire') {
    const doneCount = Object.keys(mg.matched).length;
    return `
      <section class="card pop-in" style="padding:16px">
        ${header}
        <div class="mg-status">
          <span>Wired: <b class="num">${doneCount} / ${q.nodes.length}</b></span>
          <span>Mistakes: <b class="num" id="mg-mistakes">${mg.mistakes}</b></span>
        </div>

        <div class="wire-board" id="wire-board">
          <svg class="wire-svg" id="wire-svg"></svg>
          <div class="wire-col">
            ${mg.leftOrder.map((id) => {
              const node = q.nodes[id];
              const isDone = mg.matched[id] !== undefined;
              const isSel = mg.selectedLeft === id;
              return `
                <div class="wire-node ${isDone ? 'done' : ''} ${isSel ? 'selected' : ''}" data-node-id="${id}" style="border-left:5px solid ${node.color}">
                  <span>${escapeHtml(node.pillar)}</span>
                  <span class="pin-dot" style="background:${isDone ? node.color : '#FFF'}"></span>
                </div>
              `;
            }).join('')}
          </div>
          <div class="wire-col">
            ${mg.rightOrder.map((id) => {
              const node = q.nodes[id];
              const isDone = mg.matched[id] !== undefined;
              return `
                <div class="wire-socket ${isDone ? 'done' : ''}" data-socket-id="${id}">
                  <span class="pin-dot" style="background:${isDone ? node.color : '#FFF'}"></span>
                  <span style="flex:1;text-align:right">${escapeHtml(node.question)}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback)}</p>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  if (q.type === 'order') {
    const doneCount = mg.placed.filter((x) => x !== null).length;
    return `
      <section class="card pop-in" style="padding:16px">
        ${header}
        <div class="mg-status">
          <span>Placed: <b class="num">${doneCount} / ${q.steps.length}</b></span>
          <span>Mistakes: <b class="num" id="mg-mistakes">${mg.mistakes}</b></span>
        </div>

        <div class="pipe-slots">
          ${q.steps.map((_, idx) => {
            const placedId = mg.placed[idx];
            const filled = placedId !== null;
            return `
              <div class="pipe-slot ${filled ? 'filled' : ''}" data-slot-idx="${idx}">
                <i>${idx + 1}</i>
                <span>${filled ? escapeHtml(q.steps[placedId].label) : 'Drop step here…'}</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="pipe-tray">
          ${mg.remaining.map((stepId) => `
            <div class="pipe-tile" data-tile-id="${stepId}">${escapeHtml(q.steps[stepId].label)}</div>
          `).join('')}
        </div>

        <p class="mg-feedback ${mg.feedbackKind}" id="mg-fb">${escapeHtml(mg.feedback)}</p>
        <p style="text-align:center;font-size:11px;color:var(--ink-mut);margin:6px 0 0;font-weight:700" id="mg-room-progress">
          ${snap.stats.submittedCurrent} / ${snap.stats.totalPlayers} squadmates finished
        </p>
      </section>
    `;
  }

  return '';
}

export function renderMobile({ snap, content, local, timeLeft, connected, soundEnabled }) {
  const cfg = snap.config;
  const me = snap.me;

  if (!me) {
    return `
      <main class="mobile-shell">
        <div class="m-hud">
          <div class="m-hud-team">
            <img src="/assets/vsk_play_logo.webp" style="height:44px;width:auto;object-fit:contain" alt="VSK PLAY">
            <div class="m-hud-meta">
              <small>Room ${escapeHtml(snap.code)}</small>
            </div>
          </div>
          <div class="m-hud-right">
            <span class="dot-live ${connected ? '' : 'off'}"></span>
            <button type="button" class="btn btn-ghost btn-sm" style="min-height:34px;padding:4px 8px;font-size:12px" data-action="toggle-lang">${i18n.label()}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sound">${corpIcon(soundEnabled ? 'volumeOn' : 'volumeOff', 15)}</button>
          </div>
        </div>

        <section class="card pop-in" style="padding:18px">
          <div style="border-radius:16px;overflow:hidden;margin-bottom:14px;border:2px solid var(--line)">
            <img src="/assets/env/arrival_plaza.webp" alt="Arrival Plaza" style="aspect-ratio:2.1;width:100%;object-fit:cover">
          </div>
          <span style="font-size:12px;font-weight:800;color:var(--indigo);text-transform:uppercase;letter-spacing:.08em">${escapeHtml(i18n.t('helloIndia'))} · ${snap.stats.totalPlayers} ${escapeHtml(i18n.t('live'))}</span>
          <h1 style="font-size:28px;margin:4px 0 8px">${escapeHtml(i18n.t('joinSquadTitle'))}</h1>
          <p style="color:var(--ink-soft);margin:0 0 14px;font-size:15px">${escapeHtml(i18n.t('joinSquadSub'))}</p>

          <form id="player-join-form">
            <label class="field-label">
              ${escapeHtml(i18n.t('stateUtLabel'))}
              <input id="join-state-filter" class="input state-filter-box" type="search" placeholder="${escapeHtml(i18n.t('searchState'))}" autocomplete="off">
              <select id="join-state" class="select" required>
                <option value="">Choose your State / UT</option>
                ${content.states.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Role
              <select id="join-role" class="select">
                ${content.roles.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Display Name / Callsign (optional)
              <input id="join-name" class="input" maxlength="28" placeholder="e.g. Asha · DIET Mentor">
            </label>
            <button type="submit" class="btn btn-sun btn-lg">${escapeHtml(i18n.t('enterPlaza'))}</button>
          </form>
        </section>
      </main>
    `;
  }

  const team = content.teams[me.teamIndex];
  const hud = `
    <div class="m-hud">
      <div class="m-hud-team">
        <div class="m-hud-avatar" style="background:${team.soft}">
          <img id="m-hud-mascot" src="${team.idle}" alt="${escapeHtml(team.mascot)}" style="width:100%;height:100%;object-fit:contain">
        </div>
        <div class="m-hud-meta">
          <b>${escapeHtml(team.name)}</b>
          <small>${escapeHtml(me.state)} · ${escapeHtml(me.name)}</small>
        </div>
      </div>
      <div class="m-hud-right">
        <div class="score-badge num">${me.totalScore.toLocaleString()} pts</div>
        <span class="dot-live ${connected ? '' : 'off'}" title="${connected ? 'Connected live' : 'Reconnecting'}"></span>
        <button type="button" class="btn btn-ghost btn-sm" style="min-height:34px;padding:4px 8px;font-size:11px" data-action="toggle-lang">${i18n.label()}</button>
        <button type="button" class="btn btn-ghost btn-sm" style="min-height:34px;padding:4px 9px" data-action="toggle-sound">${corpIcon(soundEnabled ? 'volumeOn' : 'volumeOff', 15)}</button>
      </div>
    </div>
  `;

  if (cfg.round === 1 && cfg.phase === 'countdown') {
    return `${countdownOverlay(timeLeft, [team])}`;
  }

  let bodyHtml = '';

  if (cfg.round === 0 || cfg.phase === 'lobby') {
    const teamData = snap.teams[me.teamIndex];
    bodyHtml = `
      <section class="squad-banner pop-in" style="background:linear-gradient(160deg, ${team.soft} 0%, #FFFFFF 80%);border-color:${team.dark};box-shadow:0 7px 0 ${team.dark}">
        <span style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:${team.dark}">Your 6A Pillar Squad</span>
        <div style="display:flex;justify-content:center;margin:8px 0">
          ${spriteAnim(team, 112)}
        </div>
        <h2>${escapeHtml(team.name)}</h2>
        <p style="margin:4px 0 0;font-weight:700;color:var(--ink-soft)">${escapeHtml(team.tagline)} · ${escapeHtml(team.pillar)}</p>
        <div class="pill-state">${escapeHtml(me.state)} · ${teamData.memberCount} Squadmates · ${teamData.uniqueStates} States</div>
      </section>

      <section class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <h3 style="font-size:19px">Send Live Stickers to Stage</h3>
          <span style="font-size:12px;font-weight:700;color:var(--mint-dark)">${snap.stats.totalPlayers} Live</span>
        </div>
        <p style="margin:4px 0 8px;font-size:13px;color:var(--ink-soft)">Tap a reaction while the room fills up — watch it pop on the Auditorium LED!</p>
        <div class="sticker-grid">
          ${content.stickers.map((s) => `
            <button type="button" class="sticker-btn" data-action="sticker" data-id="${s.id}">
              <img src="${s.img}" alt="${escapeHtml(s.label)}">
              <span>${escapeHtml(s.label)}</span>
            </button>
          `).join('')}
        </div>
      </section>

      <section class="card" style="background:var(--ivory);padding:14px 16px">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <b style="font-size:14px">Waiting for Moderator to launch Arcade Rush…</b>
          <span class="num" style="font-weight:800;color:var(--indigo)">${snap.stats.uniqueStates}/36 States</span>
        </div>
      </section>
    `;
  } else if (cfg.round === 1 && cfg.phase === 'question') {
    const q = snap.question;
    const locked = me.currentAnswer;
    const totalDur = Math.max(1, cfg.q_duration);
    const pct = Math.max(0, Math.min(100, (timeLeft / totalDur) * 100));
    const urgent = timeLeft <= 5;

    if (locked) {
      const teamStatus = snap.teams[me.teamIndex];
      bodyHtml = `
        <section class="card pop-in" style="text-align:center;background:linear-gradient(180deg, #E8FBF4 0%, #FFFFFF 65%);border-color:var(--mint-dark);box-shadow:0 7px 0 var(--mint-dark)">
          <div style="display:flex;justify-content:center;margin-bottom:8px">${mascotImg(team, 'celebrate', 96, 'mascot-bob')}</div>
          <span style="font-size:12px;font-weight:800;color:var(--mint-dark);text-transform:uppercase;letter-spacing:.08em">Mission Completed!</span>
          <h2 style="font-size:32px;margin:6px 0">+${locked.totalPts} pts</h2>
          <p style="color:var(--ink-soft);font-size:14px;margin:0 0 12px">
            Solved in <b>${(locked.elapsedMs / 1000).toFixed(1)}s</b> · ${locked.mistakes} mistake${locked.mistakes === 1 ? '' : 's'}
            ${locked.streakPts ? ' · ★ Clean Sweep +150!' : ''}
          </p>
          <div class="rush-timer-bar" style="margin-bottom:10px"><div class="rush-timer-fill ${urgent ? 'urgent' : ''}" style="width:${pct}%"></div></div>
          <div style="display:flex;justify-content:space-between;font-weight:700;font-size:13px;color:var(--ink-soft);margin-bottom:10px">
            <span>Squad: ${teamStatus.submittedNow}/${teamStatus.memberCount} done · Room: ${snap.stats.submittedCurrent}/${snap.stats.totalPlayers}</span>
            <span class="num">${Math.ceil(timeLeft)}s left</span>
          </div>
          ${teamStatus.rosterSample?.length ? `
            <div style="display:flex;flex-wrap:wrap;gap:5px;justify-content:center">
              ${teamStatus.rosterSample.map((m) => `
                <span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:99px;background:#FFF;border:1.5px solid ${m.finished ? 'var(--mint-dark)' : 'var(--line)'}">
                  ${m.finished ? '✓' : m.done ? `⏳${m.done}/${m.total}` : '•'} ${escapeHtml(m.name.split(' ')[0])}
                </span>
              `).join('')}
            </div>
          ` : ''}
        </section>
      `;
    } else if (cfg.paused) {
      bodyHtml = `
        <section class="card" style="text-align:center;background:var(--ivory)">
          ${mascotImg(team, 'think', 90)}
          <h2 style="font-size:26px;margin:8px 0">Session Paused</h2>
          <p style="color:var(--ink-soft)">Hold tight — the Moderator paused the timer briefly.</p>
        </section>
      `;
    } else {
      if (!local.mg || local.mg.qIdx !== q.index || local.mg.type !== q.type) {
        local.mg = initMiniGameState(q);
      }
      bodyHtml = renderMiniGameBody(q, local.mg, snap, timeLeft);
    }
  } else if (cfg.round === 1 && cfg.phase === 'reveal') {
    const q = snap.question;
    const ans = me.currentAnswer;
    const badge = ans
      ? (ans.streakPts ? '★ CLEAN SWEEP!' : ans.totalPts > 0 && !ans.speedPts && ans.mistakes === 0 ? '⏱ PARTIAL PROGRESS SAVED!' : '✨ MISSION COMPLETE!')
      : '⏱ TIME EXPIRED';

    bodyHtml = `
      <section class="card pop-in" style="border-color:${team.dark};background:linear-gradient(180deg, ${team.soft} 0%, #FFFFFF 45%)">
        <div style="display:flex;align-items:center;gap:14px">
          ${mascotImg(team, ans ? 'celebrate' : 'happy', 76)}
          <div>
            <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:${team.dark}">${badge}</span>
            <h2 style="font-size:28px">${ans ? `+${ans.totalPts} pts` : '0 pts'}</h2>
            ${ans ? `<small style="font-weight:700;color:var(--ink-soft)">Accuracy +${ans.accuracyPts} · Speed +${ans.speedPts}${ans.streakPts ? ` · Clean +${ans.streakPts}` : ''}</small>` : ''}
          </div>
        </div>
        <div style="margin:12px 0 0;padding:12px;border-radius:16px;background:#F4F7FF;border:2px solid var(--line);font-size:13px;font-weight:600;color:var(--ink)">
          ${escapeHtml(q.insight)}
        </div>
      </section>

      ${raceTrack(content.teams, snap.leaderboard, { compact: true, highlightTeam: me.teamIndex })}
      ${cfg.auto_advance ? `<div style="text-align:center;font-weight:700;font-size:13px;color:var(--ink-soft)">Next mission in <span class="num">${Math.max(1, Math.ceil(timeLeft))}s</span>…</div>` : ''}
    `;
  } else if (cfg.round === 1 && cfg.phase === 'podium') {
    const myStanding = snap.leaderboard.find((x) => x.teamIndex === me.teamIndex);
    bodyHtml = `
      <section class="squad-banner pop-in" style="background:linear-gradient(160deg, #FFF5D2 0%, #FFFFFF 80%);border-color:var(--marigold-dark);box-shadow:0 7px 0 var(--marigold-dark)">
        <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:var(--marigold-dark)">${escapeHtml(i18n.t('r1WinnersTitle'))}</span>
        <div style="display:flex;justify-content:center;margin:8px 0">${mascotImg(team, 'celebrate', 108, 'mascot-bob')}</div>
        <h2>${escapeHtml(team.name)} finished #${myStanding?.rank || '–'}!</h2>
        <p style="font-weight:700;color:var(--ink-soft);margin:6px 0 0">Your contribution: <b style="color:var(--indigo)">${me.totalScore.toLocaleString()} pts</b> across ${me.answeredCount} missions</p>
        <div class="pill-state">🕵️ ${escapeHtml(i18n.t('r1HoldingSub'))}</div>
      </section>
      ${raceTrack(content.teams, snap.leaderboard, { compact: true, highlightTeam: me.teamIndex })}
      <section class="card" style="padding:14px">
        <b style="font-size:13px;display:block;margin-bottom:8px">Send Victory Cheers to Auditorium Stage 🎉</b>
        <div class="sticker-grid">
          ${content.stickers.slice(0, 4).map((s) => `
            <button type="button" class="sticker-btn" data-action="sticker" data-id="${s.id}">
              <img src="${s.img}" alt="${escapeHtml(s.label)}">
              <span>${escapeHtml(s.label)}</span>
            </button>
          `).join('')}
        </div>
      </section>
    `;
  } else if (cfg.round === 2 && cfg.phase === 'briefing') {
    const sp = content.suryapurPreview;
    const r2 = snap.round2 || {};
    bodyHtml = `
      <section class="card pop-in" style="padding:18px;border-color:var(--indigo)">
        <div style="border-radius:16px;overflow:hidden;border:2px solid var(--line);margin-bottom:14px">
          <img src="/assets/env/suryapur_mystery.webp" alt="Suryapur District" style="aspect-ratio:1.9;width:100%;object-fit:cover">
        </div>
        <span style="font-size:12px;font-weight:800;color:var(--terracotta-dark);text-transform:uppercase;letter-spacing:.08em">Round 2 · ${r2.totalCases || 3} District Cases</span>
        <h2 style="font-size:26px;margin:4px 0 6px">${escapeHtml(sp.title)}</h2>
        <p style="font-weight:700;color:var(--indigo);margin:0 0 8px">${escapeHtml(sp.headline)}</p>
        <p style="color:var(--ink-soft);font-size:14px;margin:0 0 14px">Each squadmate holds <b>1 Secret Field Clue</b>. Share yours onto the Squad Evidence Board before choosing the District Root Cause!</p>
        <div style="display:flex;align-items:center;gap:12px;padding:12px;background:${team.soft};border-radius:16px;border:2px solid ${team.dark}">
          ${spriteAnim(team, 58)}
          <div>
            <b>${escapeHtml(team.name)} Investigation Circle Ready</b>
            <div style="font-size:13px;color:var(--ink-soft)">Wait for the Moderator to open Case 1 on stage.</div>
          </div>
        </div>
      </section>
    `;
  } else if (cfg.round === 2 && cfg.phase === 'investigate') {
    const r2 = snap.round2 || {};
    const c = r2.case;
    const totalDur = Math.max(1, cfg.q_duration || c?.duration || 75);
    const pct = Math.max(0, Math.min(100, (timeLeft / totalDur) * 100));
    const urgent = timeLeft <= 10;
    const locked = me.currentAnswer;
    const shared = r2.sharedClues || [];
    const myShared = shared.some((sc) => sc.clue_idx === r2.myClueIdx);

    if (!c) {
      bodyHtml = `<section class="card"><h2>Loading Case…</h2></section>`;
    } else if (cfg.paused) {
      bodyHtml = `
        <section class="card" style="text-align:center;background:var(--ivory)">
          ${mascotImg(team, 'think', 90)}
          <h2 style="font-size:26px;margin:8px 0">Investigation Paused</h2>
          <p style="color:var(--ink-soft)">Hold tight — the Moderator paused the timer briefly.</p>
        </section>
      `;
    } else {
      bodyHtml = `
        <section class="card pop-in" style="padding:16px">
          <div class="mg-header">
            <div>
              <small>Case ${r2.casePos + 1} / ${r2.totalCases} · ${escapeHtml(c.topic)}</small>
              <h3>${escapeHtml(c.title)}</h3>
            </div>
            <div style="text-align:right">
              <div class="rush-timer-num num ${urgent ? 'urgent' : ''}">${Math.ceil(timeLeft)}s</div>
            </div>
          </div>
          <div class="rush-timer-bar" style="margin-bottom:12px"><div class="rush-timer-fill ${urgent ? 'urgent' : ''}" style="width:${pct}%"></div></div>
          <p style="margin:0 0 12px;font-size:14px;font-weight:700;color:var(--ink);line-height:1.45">${escapeHtml(c.prompt)}</p>

          <div class="r2-clue-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
              <span style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--indigo)">${corpIcon('search', 13)} Your Secret Field Clue (#${(r2.myClueIdx ?? 0) + 1})</span>
              <span class="num" style="font-size:11px;font-weight:800;color:var(--ink-mut)">${shared.length}/${c.cluesCount} shared</span>
            </div>
            <p style="margin:0 0 10px;font-size:13px;font-weight:600;color:var(--ink)">${escapeHtml(r2.myClueText || '')}</p>
            <button type="button" class="btn ${myShared ? 'btn-mint' : 'btn-primary'} btn-sm" id="r2-share-clue-btn" data-my-clue="${r2.myClueIdx ?? 0}" data-shared="${myShared ? '1' : '0'}" ${shared.length >= c.cluesCount && myShared ? 'disabled' : ''}>
              ${myShared ? (shared.length >= c.cluesCount ? `${corpIcon('check', 14)} All Field Clues Uncovered` : `${corpIcon('unlock', 14)} Unlock Extra Squad Clue`) : `${corpIcon('megaphone', 14)} Share My Clue to Squad`}
            </button>
          </div>

          <div class="r2-board">
            <b style="font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink-soft)">Squad Evidence Board (${shared.length}/${c.cluesCount})</b>
            ${shared.length ? shared.map((sc) => `
              <div class="r2-clue-item">
                <b>Clue #${sc.clue_idx + 1} · ${escapeHtml(sc.name)} (${escapeHtml(sc.state)})</b>
                <span>${escapeHtml(sc.text)}</span>
              </div>
            `).join('') : `<p style="font-size:12px;color:var(--ink-mut);margin:6px 0 0">Tap "Share My Clue" so teammates see what your district found!</p>`}
          </div>

          ${locked ? `
            <div style="margin-top:12px;padding:14px;border-radius:16px;background:linear-gradient(180deg, #E8FBF4 0%, #FFFFFF 75%);border:2.5px solid var(--mint-dark);text-align:center">
              <span style="font-size:11px;font-weight:800;text-transform:uppercase;color:var(--mint-dark)">✓ Diagnosis Locked!</span>
              <div style="font-weight:800;font-size:14px;margin:4px 0;color:var(--ink)">${escapeHtml(c.options[locked.choice] || '')}</div>
              <small style="color:var(--ink-soft);font-weight:700">Room: ${snap.stats.submittedCurrent}/${snap.stats.totalPlayers} diagnosed</small>
            </div>
          ` : `
            <div style="margin-top:12px">
              <b style="font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink-soft);display:block;margin-bottom:8px">Choose Root Cause (Lock Diagnosis):</b>
              <div class="r2-options">
                ${c.options.map((opt, idx) => `
                  <button type="button" class="r2-option-btn" data-r2-choice="${idx}">
                    <i>${['A', 'B', 'C'][idx]}</i>
                    <span>${escapeHtml(opt)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          `}
        </section>
      `;
    }
  } else if (cfg.round === 2 && cfg.phase === 'r2_reveal') {
    const r2 = snap.round2 || {};
    const c = r2.case;
    const ans = me.currentAnswer;
    const badge = ans ? (ans.correct ? 'CASE CRACKED!' : 'ALMOST THERE!') : 'TIME EXPIRED';
    bodyHtml = `
      <section class="card pop-in" style="border-color:${team.dark};background:linear-gradient(180deg, ${team.soft} 0%, #FFFFFF 45%)">
        <div style="display:flex;align-items:center;gap:14px">
          ${mascotImg(team, ans?.correct ? 'celebrate' : 'happy', 78)}
          <div>
            <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:${team.dark}">${badge}</span>
            <h2 style="font-size:28px">${ans ? `+${ans.totalPts} pts` : '0 pts'}</h2>
            <small style="font-weight:700;color:var(--ink-soft)">Verified Answer: Option ${['A', 'B', 'C'][c?.correct ?? 0]}</small>
          </div>
        </div>
        ${c ? `
          <div style="margin:12px 0 0;padding:12px;border-radius:16px;background:#E8FBF4;border:2px solid var(--mint-dark);font-size:13px;font-weight:700;color:var(--ink)">
            ✓ ${escapeHtml(c.options[c.correct] || '')}
          </div>
          <div style="margin:8px 0 0;padding:12px;border-radius:16px;background:#F4F7FF;border:2px solid var(--line);font-size:13px;font-weight:600;color:var(--ink)">
            ${escapeHtml(c.insight || '')}
          </div>
        ` : ''}
      </section>
      ${raceTrack(content.teams, snap.leaderboard, { compact: true, highlightTeam: me.teamIndex })}
    `;
  } else {
    const myStanding = snap.leaderboard.find((x) => x.teamIndex === me.teamIndex);
    bodyHtml = `
      <section class="squad-banner pop-in" style="background:linear-gradient(160deg, #FEF3C7 0%, #FFFFFF 80%);border-color:var(--marigold-dark);box-shadow:0 7px 0 var(--marigold-dark)">
        <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:var(--marigold-dark)">${corpIcon('trophy', 14)} National Intelligence Finale</span>
        <div style="display:flex;justify-content:center;margin:8px 0">${mascotImg(team, 'celebrate', 112, 'mascot-bob')}</div>
        <h2>${escapeHtml(team.name)} · #${myStanding?.rank || '–'} in India!</h2>
        <p style="font-weight:700;color:var(--ink-soft);margin:6px 0 0">Your Total Score: <b style="color:var(--indigo)">${me.totalScore.toLocaleString()} pts</b></p>
      </section>
      ${raceTrack(content.teams, snap.leaderboard, { compact: true, highlightTeam: me.teamIndex })}
      <section class="card" style="padding:14px">
        <div class="sticker-grid">
          ${content.stickers.slice(0, 4).map((s) => `
            <button type="button" class="sticker-btn" data-action="sticker" data-id="${s.id}">
              <img src="${s.img}" alt="${escapeHtml(s.label)}">
              <span>${escapeHtml(s.label)}</span>
            </button>
          `).join('')}
        </div>
      </section>
    `;
  }

  return `<main class="mobile-shell">${hud}${bodyHtml}</main>`;
}

function pointInPoly(x, y, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i];
    const [c, d] = poly[j];
    if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / ((d - b) || 1e-9) + a) hit = !hit;
  }
  return hit;
}

let _moodTimer = null;
function setHudMood(root, teamMeta, mood = 'idle') {
  const img = root?.querySelector('#m-hud-mascot') || document.querySelector('#m-hud-mascot');
  if (!img || !teamMeta) return;
  const src = teamMeta[mood] || teamMeta.idle;
  if (src) img.src = src;
  clearTimeout(_moodTimer);
  if (mood !== 'idle' && teamMeta.idle) {
    _moodTimer = setTimeout(() => {
      const cur = document.querySelector('#m-hud-mascot');
      if (cur && teamMeta.idle) cur.src = teamMeta.idle;
    }, 900);
  }
}

export function bindInteractiveMission(root, q, mg, ctx, teamMeta) {
  const withMood = {
    ...ctx,
    onMood: (mood) => {
      ctx.onMood?.(mood);
      setHudMood(root, teamMeta, mood);
    },
  };

  if (q.type === 'catcher' || q.type === 'runner' || q.type === 'whack') {
    return bindArcadeGame(root, q, mg, withMood, teamMeta);
  }

  // ---- 1. Sort2 / Sort3 Card Deck Drag + Tap ----
  if (q.type === 'sort2' || q.type === 'sort3') {
    const card = root.querySelector('#active-drag-card');
    const attemptDrop = async (zKey, clientX, clientY) => {
      if (mg.submitting || mg.cursor >= mg.order.length) return false;
      const origIdx = mg.order[mg.cursor];
      const item = q.items[origIdx];
      if (zKey !== item.target) {
        mg.mistakes++;
        mg.feedback = `Not there — ${item.why}`;
        mg.feedbackKind = 'bad';
        vibrate([12, 20, 12]);
        sfx.playTick(true);
        withMood.onMood('think');
        const fb = root.querySelector('#mg-fb');
        const mk = root.querySelector('#mg-mistakes');
        if (fb) { fb.textContent = mg.feedback; fb.className = 'mg-feedback bad'; }
        if (mk) mk.textContent = String(mg.mistakes);
        return false;
      }
      mg.answersMap[origIdx] = zKey;
      mg.placedByZone[zKey] = (mg.placedByZone[zKey] || []).concat(item.text);
      mg.cursor++;
      mg.feedback = item.why;
      mg.feedbackKind = 'ok';
      vibrate(18);
      sfx.playLock();
      withMood.onMood('happy');
      boom(clientX, clientY, 20);
      ctx.sendProgress(mg.cursor, q.items.length);

      if (mg.cursor >= q.items.length) {
        mg.submitting = true;
        withMood.onMood('celebrate');
        const payload = q.items.map((_, i) => mg.answersMap[i]);
        ctx.rerender();
        await ctx.submitMission(q.index, payload, mg.mistakes);
      } else {
        ctx.rerender();
      }
      return true;
    };

    root.querySelectorAll('[data-drop-zone]').forEach((zone) => {
      zone.addEventListener('click', (ev) => attemptDrop(zone.dataset.dropZone, ev.clientX, ev.clientY));
    });

    if (card) {
      let sx = 0, sy = 0, active = false;
      card.onpointerdown = (ev) => {
        if (mg.submitting) return;
        active = true;
        sx = ev.clientX;
        sy = ev.clientY;
        card.setPointerCapture(ev.pointerId);
        card.style.transition = 'none';
        card.classList.add('lifting');
        card.classList.remove('wobble');
      };
      card.onpointermove = (ev) => {
        if (!active) return;
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 30}deg)`;
        card.style.pointerEvents = 'none';
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-drop-zone]');
        card.style.pointerEvents = '';
        root.querySelectorAll('[data-drop-zone]').forEach((z) => z.classList.toggle('hover', z === under));
      };
      card.onpointerup = async (ev) => {
        if (!active) return;
        active = false;
        card.classList.remove('lifting');
        root.querySelectorAll('[data-drop-zone]').forEach((z) => z.classList.remove('hover'));
        card.style.pointerEvents = 'none';
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-drop-zone]');
        card.style.pointerEvents = '';
        if (under) {
          const ok = await attemptDrop(under.dataset.dropZone, ev.clientX, ev.clientY);
          if (ok) return;
        }
        card.style.transition = 'transform 0.35s cubic-bezier(.3,1.6,.5,1)';
        card.style.transform = '';
        if (under) {
          void card.offsetWidth;
          card.classList.add('wobble');
        }
      };
    }
    return null;
  }

  // ---- 2. Spot the Gap Canvas Lasso ----
  if (q.type === 'lasso' && q.map) {
    const cv = root.querySelector('#gap-canvas');
    const clearBtn = root.querySelector('#lasso-clear');
    const lockBtn = root.querySelector('#lasso-lock');
    if (!cv) return null;
    const ctx2d = cv.getContext('2d');
    const W = q.map.width;
    const H = q.map.height;
    const pts = q.map.points;
    let drawing = false;

    const toCanvasPt = (ev) => {
      const r = cv.getBoundingClientRect();
      return [(ev.clientX - r.left) * (W / r.width), (ev.clientY - r.top) * (H / r.height)];
    };

    const drawMap = () => {
      ctx2d.clearRect(0, 0, W, H);
      ctx2d.strokeStyle = '#E4EAF8';
      ctx2d.lineWidth = 1;
      for (let x = 40; x < W; x += 40) { ctx2d.beginPath(); ctx2d.moveTo(x, 0); ctx2d.lineTo(x, H); ctx2d.stroke(); }
      for (let y = 40; y < H; y += 40) { ctx2d.beginPath(); ctx2d.moveTo(0, y); ctx2d.lineTo(W, y); ctx2d.stroke(); }

      pts.forEach((p) => {
        const hit = mg.closed && pointInPoly(p.x, p.y, mg.path);
        ctx2d.beginPath();
        ctx2d.arc(p.x, p.y, p.low ? 9 : 7, 0, Math.PI * 2);
        ctx2d.fillStyle = p.low ? '#F47C68' : '#26B88F';
        ctx2d.fill();
        ctx2d.lineWidth = hit ? 4 : 2;
        ctx2d.strokeStyle = hit ? '#243047' : '#FFFFFF';
        ctx2d.stroke();
      });

      if (mg.path.length > 1) {
        ctx2d.beginPath();
        mg.path.forEach(([x, y], i) => (i ? ctx2d.lineTo(x, y) : ctx2d.moveTo(x, y)));
        if (mg.closed) ctx2d.closePath();
        ctx2d.strokeStyle = '#4057D6';
        ctx2d.lineWidth = 5;
        ctx2d.lineCap = 'round';
        ctx2d.lineJoin = 'round';
        ctx2d.stroke();
        if (mg.closed) {
          ctx2d.fillStyle = 'rgba(64, 87, 214, 0.14)';
          ctx2d.fill();
        }
      }
    };

    cv.onpointerdown = (ev) => {
      if (mg.submitting) return;
      drawing = true;
      mg.closed = false;
      mg.path = [toCanvasPt(ev)];
      if (lockBtn) lockBtn.disabled = true;
      cv.setPointerCapture(ev.pointerId);
      drawMap();
    };
    cv.onpointermove = (ev) => {
      if (!drawing) return;
      mg.path.push(toCanvasPt(ev));
      drawMap();
    };
    cv.onpointerup = () => {
      if (!drawing) return;
      drawing = false;
      if (mg.path.length < 10) {
        mg.path = [];
        drawMap();
        return;
      }
      const d = Math.hypot(mg.path[0][0] - mg.path.at(-1)[0], mg.path[0][1] - mg.path.at(-1)[1]);
      if (d > 140) {
        mg.feedback = 'Close the loop near where you started!';
        mg.feedbackKind = 'bad';
        withMood.onMood('think');
        const fb = root.querySelector('#mg-fb');
        if (fb) { fb.textContent = mg.feedback; fb.className = 'mg-feedback bad'; }
        drawMap();
        return;
      }
      mg.closed = true;
      let lows = 0, healthy = 0;
      pts.forEach((p) => {
        if (pointInPoly(p.x, p.y, mg.path)) {
          if (p.low) lows++;
          else healthy++;
        }
      });
      mg.caughtLow = lows;
      mg.caughtHealthy = healthy;
      const targetReq = Math.max(2, Math.ceil((q.clusterCount || 8) * 0.7));
      mg.feedback = `Looped ${lows} flagged & ${healthy} healthy schools. Tap Lock Cluster!`;
      mg.feedbackKind = lows >= targetReq ? 'ok' : '';
      if (lows >= targetReq) withMood.onMood('happy');
      const fb = root.querySelector('#mg-fb');
      if (fb) { fb.textContent = mg.feedback; fb.className = `mg-feedback ${mg.feedbackKind}`; }
      if (lockBtn) lockBtn.disabled = false;
      ctx.sendProgress(Math.min((q.clusterCount || 8) - 1, lows), q.clusterCount || 8);
      drawMap();
    };

    if (clearBtn) {
      clearBtn.onclick = () => {
        mg.path = [];
        mg.closed = false;
        mg.feedback = 'Draw a loop around the tight coral cluster.';
        mg.feedbackKind = '';
        if (lockBtn) lockBtn.disabled = true;
        drawMap();
      };
    }

    if (lockBtn) {
      lockBtn.onclick = async () => {
        if (!mg.closed || mg.submitting) return;
        mg.submitting = true;
        lockBtn.disabled = true;
        try {
          const r = lockBtn.getBoundingClientRect();
          withMood.onMood('celebrate');
          await ctx.submitMission(q.index, { poly: mg.path }, mg.mistakes);
          boom(r.left + r.width / 2, r.top + r.height / 2, 26);
        } catch (err) {
          mg.submitting = false;
          mg.mistakes++;
          mg.feedback = err.message;
          mg.feedbackKind = 'bad';
          withMood.onMood('think');
          lockBtn.disabled = false;
          const fb = root.querySelector('#mg-fb');
          if (fb) { fb.textContent = mg.feedback; fb.className = 'mg-feedback bad'; }
        }
      };
    }

    drawMap();
    return null;
  }

  // ---- 3. Wire the 6A Hub ----
  if (q.type === 'wire') {
    const board = root.querySelector('#wire-board');
    const svg = root.querySelector('#wire-svg');

    const drawWires = (liveLine = null) => {
      if (!board || !svg) return;
      const br = board.getBoundingClientRect();
      let html = '';
      Object.entries(mg.matched).forEach(([nodeIdStr]) => {
        const nid = Number(nodeIdStr);
        const leftDot = board.querySelector(`[data-node-id="${nid}"] .pin-dot`);
        const rightDot = board.querySelector(`[data-socket-id="${nid}"] .pin-dot`);
        if (!leftDot || !rightDot) return;
        const lr = leftDot.getBoundingClientRect();
        const rr = rightDot.getBoundingClientRect();
        const x1 = lr.left + lr.width / 2 - br.left;
        const y1 = lr.top + lr.height / 2 - br.top;
        const x2 = rr.left + rr.width / 2 - br.left;
        const y2 = rr.top + rr.height / 2 - br.top;
        const cx = (x1 + x2) / 2;
        const col = q.nodes[nid].color;
        html += `<path d="M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round"/>`;
      });
      if (liveLine) {
        const { x1, y1, x2, y2, color } = liveLine;
        const cx = (x1 + x2) / 2;
        html += `<path d="M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}" fill="none" stroke="${color}" stroke-width="5" stroke-dasharray="7 6" stroke-linecap="round"/>`;
      }
      svg.innerHTML = html;
    };

    const tryConnect = async (nodeId, socketId, cx, cy) => {
      if (mg.submitting || mg.matched[nodeId] !== undefined || mg.matched[socketId] !== undefined) return;
      if (nodeId !== socketId) {
        mg.mistakes++;
        mg.selectedLeft = null;
        mg.feedback = `${q.nodes[nodeId].pillar} answers a different school question!`;
        mg.feedbackKind = 'bad';
        vibrate([12, 20, 12]);
        sfx.playTick(true);
        withMood.onMood('think');
        ctx.rerender();
        return;
      }
      mg.matched[nodeId] = socketId;
      mg.selectedLeft = null;
      mg.feedback = `${q.nodes[nodeId].pillar} connected to the Hub!`;
      mg.feedbackKind = 'ok';
      vibrate(18);
      sfx.playLock();
      withMood.onMood('happy');
      boom(cx, cy, 20);
      const done = Object.keys(mg.matched).length;
      ctx.sendProgress(done, q.nodes.length);

      if (done >= q.nodes.length) {
        mg.submitting = true;
        withMood.onMood('celebrate');
        ctx.rerender();
        await ctx.submitMission(q.index, q.nodes.map((_, i) => i), mg.mistakes);
      } else {
        ctx.rerender();
      }
    };

    root.querySelectorAll('.wire-node:not(.done)').forEach((nodeEl) => {
      const nid = Number(nodeEl.dataset.nodeId);
      let dragging = false, moved = false, sx = 0, sy = 0;

      nodeEl.onpointerdown = (ev) => {
        if (mg.submitting) return;
        dragging = true;
        moved = false;
        sx = ev.clientX;
        sy = ev.clientY;
        nodeEl.setPointerCapture(ev.pointerId);
      };
      nodeEl.onpointermove = (ev) => {
        if (!dragging) return;
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) moved = true;
        if (!moved) return;
        const br = board.getBoundingClientRect();
        const dot = nodeEl.querySelector('.pin-dot').getBoundingClientRect();
        drawWires({
          x1: dot.left + dot.width / 2 - br.left,
          y1: dot.top + dot.height / 2 - br.top,
          x2: ev.clientX - br.left,
          y2: ev.clientY - br.top,
          color: q.nodes[nid].color,
        });
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.wire-socket:not(.done)');
        root.querySelectorAll('.wire-socket').forEach((s) => s.classList.toggle('hover', s === under));
      };
      nodeEl.onpointerup = async (ev) => {
        if (!dragging) return;
        dragging = false;
        root.querySelectorAll('.wire-socket').forEach((s) => s.classList.remove('hover'));
        drawWires();
        if (!moved) {
          mg.selectedLeft = mg.selectedLeft === nid ? null : nid;
          ctx.rerender();
          return;
        }
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.wire-socket:not(.done)');
        if (under) await tryConnect(nid, Number(under.dataset.socketId), ev.clientX, ev.clientY);
      };
    });

    root.querySelectorAll('.wire-socket:not(.done)').forEach((sockEl) => {
      sockEl.addEventListener('click', (ev) => {
        if (mg.selectedLeft !== null) {
          tryConnect(mg.selectedLeft, Number(sockEl.dataset.socketId), ev.clientX, ev.clientY);
        }
      });
    });

    requestAnimationFrame(() => drawWires());
    return null;
  }

  // ---- 4. Data Pipeline Sequence Drag + Tap ----
  if (q.type === 'order') {
    const placeTile = async (tileId, slotIdx, cx, cy) => {
      if (mg.submitting || mg.placed[slotIdx] !== null) return false;
      if (tileId !== slotIdx) {
        mg.mistakes++;
        mg.feedback = `Step ${slotIdx + 1} needs a different stage — fix quality closest to schools first!`;
        mg.feedbackKind = 'bad';
        vibrate([12, 20, 12]);
        sfx.playTick(true);
        withMood.onMood('think');
        const fb = root.querySelector('#mg-fb');
        const mk = root.querySelector('#mg-mistakes');
        if (fb) { fb.textContent = mg.feedback; fb.className = 'mg-feedback bad'; }
        if (mk) mk.textContent = String(mg.mistakes);
        return false;
      }
      mg.placed[slotIdx] = tileId;
      mg.remaining = mg.remaining.filter((x) => x !== tileId);
      mg.feedback = `Step ${slotIdx + 1} locked in sequence!`;
      mg.feedbackKind = 'ok';
      vibrate(18);
      sfx.playLock();
      withMood.onMood('happy');
      boom(cx, cy, 18);
      const done = mg.placed.filter((x) => x !== null).length;
      ctx.sendProgress(done, q.steps.length);

      if (done >= q.steps.length) {
        mg.submitting = true;
        withMood.onMood('celebrate');
        ctx.rerender();
        await ctx.submitMission(q.index, q.steps.map((_, i) => i), mg.mistakes);
      } else {
        ctx.rerender();
      }
      return true;
    };

    root.querySelectorAll('.pipe-tile').forEach((tile) => {
      const tid = Number(tile.dataset.tileId);
      let active = false, moved = false, sx = 0, sy = 0;

      tile.onpointerdown = (ev) => {
        if (mg.submitting) return;
        active = true;
        moved = false;
        sx = ev.clientX;
        sy = ev.clientY;
        tile.setPointerCapture(ev.pointerId);
        tile.style.transition = 'none';
        tile.classList.add('lifting');
        tile.classList.remove('wobble');
      };
      tile.onpointermove = (ev) => {
        if (!active) return;
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (Math.hypot(dx, dy) > 8) moved = true;
        tile.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 45}deg)`;
        tile.style.pointerEvents = 'none';
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.pipe-slot:not(.filled)');
        tile.style.pointerEvents = '';
        root.querySelectorAll('.pipe-slot').forEach((s) => s.classList.toggle('hover', s === under));
      };
      tile.onpointerup = async (ev) => {
        if (!active) return;
        active = false;
        tile.classList.remove('lifting');
        root.querySelectorAll('.pipe-slot').forEach((s) => s.classList.remove('hover'));
        if (!moved) {
          tile.style.transform = '';
          const nextSlot = mg.placed.findIndex((x) => x === null);
          if (nextSlot >= 0) await placeTile(tid, nextSlot, ev.clientX, ev.clientY);
          return;
        }
        tile.style.pointerEvents = 'none';
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.pipe-slot:not(.filled)');
        tile.style.pointerEvents = '';
        if (under) {
          const ok = await placeTile(tid, Number(under.dataset.slotIdx), ev.clientX, ev.clientY);
          if (ok) return;
        }
        tile.style.transition = 'transform 0.35s cubic-bezier(.3,1.6,.5,1)';
        tile.style.transform = '';
        if (under) {
          void tile.offsetWidth;
          tile.classList.add('wobble');
        }
      };
    });
    return null;
  }
  return null;
}

export function bindMobile(root, ctx) {
  const joinForm = root.querySelector('#player-join-form');
  if (joinForm) {
    const filterInput = root.querySelector('#join-state-filter');
    const stateSelect = root.querySelector('#join-state');
    if (filterInput && stateSelect && ctx.content?.states) {
      filterInput.addEventListener('input', () => {
        const needle = filterInput.value.trim().toLowerCase();
        const prev = stateSelect.value;
        const matches = ctx.content.states.filter((s) => !needle || s.toLowerCase().includes(needle));
        stateSelect.innerHTML = `<option value="">Choose your State / UT</option>${matches.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}`;
        if (matches.length === 1) stateSelect.value = matches[0];
        else if (matches.includes(prev)) stateSelect.value = prev;
      });
    }
    joinForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const state = root.querySelector('#join-state').value;
      const role = root.querySelector('#join-role').value;
      const name = root.querySelector('#join-name').value.trim();
      await ctx.join({ state, role, name });
    });
    return;
  }

  ctx.local.cleanupArcade?.();
  ctx.local.cleanupArcade = null;

  const snap = ctx.snap;
  if (!snap) return;

  if (snap.config.round === 2 && snap.config.phase === 'investigate') {
    const shareBtn = root.querySelector('#r2-share-clue-btn');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        shareBtn.disabled = true;
        const alreadyShared = shareBtn.dataset.shared === '1';
        const r = shareBtn.getBoundingClientRect();
        await ctx.shareR2Clue(alreadyShared ? null : Number(shareBtn.dataset.myClue));
        sfx.playLock();
        boom(r.left + r.width / 2, r.top + r.height / 2, 18);
      });
    }
    root.querySelectorAll('[data-r2-choice]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (snap.me?.currentAnswer) return;
        const choice = Number(btn.dataset.r2Choice);
        const r = btn.getBoundingClientRect();
        root.querySelectorAll('[data-r2-choice]').forEach((b) => { b.disabled = true; });
        sfx.playLock();
        boom(r.left + r.width / 2, r.top + r.height / 2, 22);
        await ctx.submitR2Answer(choice, (snap.round2?.sharedClues || []).length);
      });
    });
    return;
  }

  if (snap.config.round !== 1 || snap.config.phase !== 'question' || snap.me?.currentAnswer) return;
  const q = snap.question;
  const mg = ctx.local.mg;
  if (!mg) return;

  const teamMeta = ctx.content?.teams?.[snap.me.teamIndex];
  ctx.local.cleanupArcade = bindInteractiveMission(root, q, mg, ctx, teamMeta);
}
