/** VSK Roundtable SPA Controller */
import { escapeHtml, toast } from './api.js';
import { RtClient, createVoiceController } from './rt_api.js';
import { renderRtParticipant } from './rt_participant.js';
import { renderRtDesk } from './rt_desk.js';
import { renderRtScreen } from './rt_screen.js';

export async function initRoundtableApp(appEl, route, codeParam) {
  let code = (codeParam || '').toUpperCase();
  const state = {
    modKey: sessionStorage.getItem('vsk-pulse-mod-key') || '',
    sessions: [],
    seed: null,
    entities: [],
    snap: null,
    client: null,
    connected: false,
    participantId: code ? localStorage.getItem(`vsk-rt-pid:${code}`) || '' : '',
    local: {
      deskGroup: 1,
      selectedEntity: '',
      joinName: '',
      draftText: code ? localStorage.getItem(`vsk-rt-draft:${code}`) || '' : '',
      recording: false,
      voiceLang: 'en-IN',
      filterEntity: 'all',
      filterScope: 'all',
      pendingQueue: code ? JSON.parse(localStorage.getItem(`vsk-rt-queue:${code}`) || '[]') : [],
      editingSlide: null,
    },
  };

  let voiceCtrl = null;

  function getTimeLeft() {
    const st = state.snap?.state;
    if (!st) return 0;
    if (st.paused) return Number(st.pausedLeft || 0);
    if (!st.timerEnd) return 0;
    const nowSec = state.client ? state.client.nowSec() : Date.now() / 1000;
    return Math.max(0, Number(st.timerEnd) - nowSec);
  }

  function updateTimers() {
    const st = state.snap?.state;
    if (!st || st.paused || !st.timerEnd) return;
    const left = Math.ceil(getTimeLeft());
    const pt = document.getElementById('rt-p-timer');
    if (pt && state.snap?.myGroup?.activeQuestion?.status === 'active') pt.textContent = `⏱ ${left}s`;
    const dt = document.getElementById('rt-desk-timer');
    if (dt) dt.textContent = `${left}s`;
    const srt = document.getElementById('rt-screen-timer');
    if (srt) srt.textContent = `${left}s`;
  }
  setInterval(updateTimers, 500);

  async function flushPendingQueue() {
    if (!state.local.pendingQueue.length || !state.client || !state.participantId) return;
    const rem = [];
    for (const item of state.local.pendingQueue) {
      try {
        const res = await state.client.req('POST', `/api/rt/sessions/${code}/contribute`, item);
        if (res.snapshot) state.snap = res.snapshot;
      } catch {
        rem.push(item);
      }
    }
    state.local.pendingQueue = rem;
    localStorage.setItem(`vsk-rt-queue:${code}`, JSON.stringify(rem));
    if (!rem.length) {
      toast('Pending contributions synchronized!');
      render();
    }
  }

  function bindEvents() {
    appEl.querySelector('#rt-code-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const c = appEl.querySelector('#rt-code-input').value.trim().toUpperCase();
      if (c) location.href = `/rt/join/${encodeURIComponent(c)}`;
    });

    appEl.querySelector('#rt-mod-login')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const k = appEl.querySelector('#rt-mod-key').value.trim();
      state.modKey = k;
      sessionStorage.setItem('vsk-pulse-mod-key', k);
      try {
        await refreshSessions();
        if (code) await connectRt();
        render();
      } catch (err) {
        state.modKey = '';
        sessionStorage.removeItem('vsk-pulse-mod-key');
        toast(err.message);
        render();
      }
    });

    appEl.querySelector('#rt-create-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = appEl.querySelector('#rt-new-title').value.trim();
      const roundSec = Number(appEl.querySelector('#rt-new-roundsec').value || 300);
      const presentationSec = Number(appEl.querySelector('#rt-new-pressec').value || 600);
      const cl = new RtClient('', { modKey: state.modKey });
      const res = await cl.req('POST', '/api/rt/sessions', { title, roundSec, presentationSec });
      history.replaceState({}, '', `/rt/desk/${res.code}`);
      code = res.code;
      state.snap = res.snapshot;
      await connectRt();
      render();
    });

    appEl.querySelector('#rt-j-entity')?.addEventListener('change', (e) => {
      state.local.selectedEntity = e.target.value;
      state.local.joinName = appEl.querySelector('#rt-j-name')?.value || '';
      render();
    });

    appEl.querySelector('#rt-join-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const entityName = appEl.querySelector('#rt-j-entity').value;
      const name = appEl.querySelector('#rt-j-name')?.value.trim() || '';
      const leadCode = appEl.querySelector('#rt-j-leadcode')?.value.trim() || '';
      try {
        const res = await state.client.req('POST', `/api/rt/sessions/${code}/join`, {
          entityName, name, leadCode, participantId: state.participantId,
        });
        state.participantId = res.participant.id;
        localStorage.setItem(`vsk-rt-pid:${code}`, state.participantId);
        state.snap = res.snapshot;
        state.client.pid = state.participantId;
        state.client.group = res.participant.groupNumber;
        state.client.view = res.participant.leadAuthorized ? 'lead' : 'participant';
        state.client.close();
        state.client.closed = false;
        state.client.connect();
        render();
      } catch (err) {
        toast(err.message);
      }
    });

    // Participant / Lead Contribution Submit
    const cInput = appEl.querySelector('#rt-c-input');
    if (cInput) {
      cInput.addEventListener('input', () => {
        state.local.draftText = cInput.value;
        localStorage.setItem(`vsk-rt-draft:${code}`, state.local.draftText);
      });
    }

    appEl.querySelector('#rt-voice-lang')?.addEventListener('change', (e) => {
      state.local.voiceLang = e.target.value;
    });

    appEl.querySelector('#rt-voice-btn')?.addEventListener('click', () => {
      if (!voiceCtrl) {
        voiceCtrl = createVoiceController({
          lang: state.local.voiceLang,
          onText: (txt) => {
            state.local.draftText = txt;
            localStorage.setItem(`vsk-rt-draft:${code}`, txt);
            const inp = appEl.querySelector('#rt-c-input');
            if (inp) inp.value = txt;
          },
          onState: (rec) => {
            state.local.recording = rec;
            render();
          },
        });
      }
      if (voiceCtrl.isActive?.()) voiceCtrl.stop();
      else voiceCtrl.start(state.local.voiceLang);
    });

    appEl.querySelector('#rt-contrib-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = state.snap?.myGroup?.activeQuestion;
      if (!q) return;
      const text = (appEl.querySelector('#rt-c-input')?.value || '').trim();
      if (text.length < 3) { toast('Please enter at least 3 characters.'); return; }
      const payload = { questionId: q.id, text, clientSubId: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` };
      try {
        const res = await state.client.req('POST', `/api/rt/sessions/${code}/contribute`, payload);
        state.snap = res.snapshot;
        state.local.draftText = '';
        localStorage.removeItem(`vsk-rt-draft:${code}`);
        toast('Pointer recorded!');
        render();
      } catch (err) {
        if (!navigator.onLine || String(err.message).includes('Failed to fetch')) {
          state.local.pendingQueue.push(payload);
          localStorage.setItem(`vsk-rt-queue:${code}`, JSON.stringify(state.local.pendingQueue));
          state.local.draftText = '';
          toast('Offline — pointer queued for automatic sync.');
          render();
        } else {
          toast(err.message);
        }
      }
    });

    appEl.querySelectorAll('[data-rt-edit]').forEach((b) => b.addEventListener('click', async () => {
      const next = prompt('Edit your pointer:', b.dataset.rtText || '');
      if (next && next.trim().length >= 3) {
        try {
          await state.client.req('PUT', `/api/rt/sessions/${code}/contributions/${b.dataset.rtEdit}`, { text: next.trim() });
          toast('Pointer updated');
        } catch (err) { toast(err.message); }
      }
    }));

    appEl.querySelectorAll('[data-rt-withdraw]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await state.client.req('PUT', `/api/rt/sessions/${code}/contributions/${b.dataset.rtWithdraw}`, { withdraw: true });
        toast('Pointer withdrawn');
      } catch (err) { toast(err.message); }
    }));

    // Lead Team Controls
    appEl.querySelector('#rt-lead-filter-entity')?.addEventListener('change', (e) => { state.local.filterEntity = e.target.value; render(); });
    appEl.querySelector('#rt-lead-filter-scope')?.addEventListener('change', (e) => { state.local.filterScope = e.target.value; render(); });
    appEl.querySelectorAll('[data-rt-pin]').forEach((b) => b.addEventListener('click', async () => {
      try { await state.client.req('POST', `/api/rt/sessions/${code}/contributions/${b.dataset.rtPin}/pin`, {}); }
      catch (err) { toast(err.message); }
    }));
    appEl.querySelector('#rt-approve-summary-btn')?.addEventListener('click', async () => {
      const gn = state.snap?.myGroup?.groupNumber;
      await state.client.req('POST', `/api/rt/sessions/${code}/groups/${gn}/summary/approve`, {});
      toast('Group summary approved!');
    });
    appEl.querySelector('#rt-approve-pres-btn')?.addEventListener('click', async () => {
      const gn = state.snap?.myGroup?.groupNumber;
      await state.client.req('POST', `/api/rt/sessions/${code}/groups/${gn}/presentation/approve`, {});
      toast('Presentation deck approved!');
    });
    appEl.querySelectorAll('[data-rt-edit-slide]').forEach((b) => b.addEventListener('click', () => {
      const gn = state.snap?.myGroup?.groupNumber;
      const pres = (state.snap?.presentations || {})[gn];
      const idx = Number(b.dataset.rtEditSlide);
      const sl = pres?.slides?.[idx];
      if (!sl) return;
      const newTitle = prompt('Slide Title:', sl.title);
      if (newTitle === null) return;
      const newBullets = prompt('Bullets (separate lines with ||):', (sl.bullets || []).join(' || '));
      if (newBullets === null) return;
      const updated = pres.slides.map((s, i) => i === idx ? { ...s, title: newTitle.trim(), bullets: newBullets.split('||').map((x) => x.trim()).filter(Boolean) } : s);
      state.client.req('PUT', `/api/rt/sessions/${code}/groups/${gn}/presentation`, { slides: updated, version: pres.version })
        .then(() => toast('Slide saved!'))
        .catch((err) => toast(err.message));
    }));
    appEl.querySelector('#rt-remote-prev')?.addEventListener('click', () => state.client.req('POST', `/api/rt/sessions/${code}/pres-remote`, { dir: 'prev' }));
    appEl.querySelector('#rt-remote-next')?.addEventListener('click', () => state.client.req('POST', `/api/rt/sessions/${code}/pres-remote`, { dir: 'next' }));

    // Moderator Desk Controls
    appEl.querySelectorAll('[data-rt-stage]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: 'set_stage', stage: b.dataset.rtStage });
      state.snap = res.snapshot;
      render();
    }));
    appEl.querySelector('#rt-cfg-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/config`, {
        eventName: appEl.querySelector('#rt-cfg-event').value,
        roundSec: Number(appEl.querySelector('#rt-cfg-round').value),
        presentationSec: Number(appEl.querySelector('#rt-cfg-pres').value),
      });
      state.snap = res.snapshot;
      toast('Configuration saved');
      render();
    });
    appEl.querySelectorAll('[data-rt-desk-grp]').forEach((b) => b.addEventListener('click', () => {
      state.local.deskGroup = Number(b.dataset.rtDeskGrp);
      render();
    }));
    appEl.querySelectorAll('[data-rt-toggle-q]').forEach((b) => b.addEventListener('click', async () => {
      const en = b.dataset.rtEnabled !== '1';
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/questions/${b.dataset.rtToggleQ}`, { enabled: en });
      state.snap = res.snapshot;
      render();
    }));
    appEl.querySelectorAll('[data-rt-make-coord]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/groups/${b.dataset.rtGrp}/assign-coordinator`, { primaryCoordinatorId: b.dataset.rtMakeCoord });
      state.snap = res.snapshot;
      toast('Coordinator assigned!');
      render();
    }));
    appEl.querySelectorAll('[data-rt-ctrl]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: b.dataset.rtCtrl, seconds: Number(b.dataset.rtSec || 0) });
      state.snap = res.snapshot;
      render();
    }));
    appEl.querySelectorAll('[data-rt-skip]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: 'skip_group_q', groupNumber: Number(b.dataset.rtSkip) });
      state.snap = res.snapshot;
      render();
    }));
    appEl.querySelectorAll('[data-rt-spotlight]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: 'screen_mode', mode: 'spotlight', spotlightGroup: Number(b.dataset.rtSpotlight) });
      state.snap = res.snapshot;
      toast(`Spotlighted Group ${b.dataset.rtSpotlight}`);
    }));
    appEl.querySelectorAll('[data-rt-ai-run]').forEach((b) => b.addEventListener('click', async () => {
      const val = b.dataset.rtAiRun;
      const groups = val === 'all' ? [1, 2, 3, 4, 5, 6] : [Number(val)];
      await state.client.req('POST', `/api/rt/sessions/${code}/ai/run`, { groups });
      toast('AI Consolidation queued!');
    }));
    appEl.querySelectorAll('[data-rt-mod-approve]').forEach((b) => b.addEventListener('click', async () => {
      await state.client.req('POST', `/api/rt/sessions/${code}/groups/${b.dataset.rtModApprove}/presentation/approve`, {});
      toast('Presentation approved!');
    }));
    appEl.querySelectorAll('[data-rt-launch-pres]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: 'launch_presentation', groupNumber: Number(b.dataset.rtLaunchPres) });
      state.snap = res.snapshot;
      render();
    }));
    appEl.querySelectorAll('[data-rt-pres-nav]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: 'pres_nav', dir: b.dataset.rtPresNav });
      state.snap = res.snapshot;
      render();
    }));
    appEl.querySelectorAll('[data-rt-transfer-remote]').forEach((b) => b.addEventListener('click', async () => {
      await state.client.req('POST', `/api/rt/sessions/${code}/control`, { act: 'transfer_remote', groupNumber: Number(b.dataset.rtTransferRemote) });
      toast('Slide remote transferred to Lead Team!');
    }));
    appEl.querySelectorAll('[data-rt-launch-pulse]').forEach((b) => b.addEventListener('click', async () => {
      const res = await state.client.req('POST', `/api/rt/sessions/${code}/groups/${b.dataset.rtLaunchPulse}/launch-pulse`, {});
      toast(`VSK Pulse Poll ${res.pulseCode} launched!`);
      window.open(`/pulse/studio/${res.pulseCode}`, '_blank');
    }));
    appEl.querySelector('#rt-screen-fs')?.addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    });
  }

  function render() {
    // Preserve draft typing if user is actively typing
    const activeId = document.activeElement?.id;
    const tl = getTimeLeft();
    if (route === 'desk') {
      appEl.innerHTML = renderRtDesk({
        modKey: state.modKey, sessions: state.sessions, code, snap: state.snap, seed: state.seed,
        connected: state.connected, timeLeft: tl, local: state.local,
      });
    } else if (route === 'screen') {
      appEl.innerHTML = renderRtScreen({ snap: state.snap, connected: state.connected, timeLeft: tl });
    } else {
      appEl.innerHTML = renderRtParticipant({
        code, snap: state.snap, seed: state.seed, entities: state.entities,
        connected: state.connected, timeLeft: tl, local: state.local,
      });
    }
    bindEvents();
    if (activeId === 'rt-c-input') {
      const el = document.getElementById('rt-c-input');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
  }

  async function refreshSessions() {
    if (!state.modKey) return;
    const cl = new RtClient('', { modKey: state.modKey });
    const data = await cl.req('GET', '/api/rt/sessions');
    state.sessions = data.sessions || [];
  }

  async function connectRt() {
    if (!code) return;
    const view = route === 'desk' ? 'desk' : route === 'screen' ? 'screen' : route === 'lead' ? 'lead' : 'participant';
    state.client = new RtClient(code, { view, pid: state.participantId, modKey: state.modKey });
    state.client.onConn = (ok) => {
      state.connected = ok;
      if (ok) flushPendingQueue();
      render();
    };
    state.client.onState = (snap) => {
      state.snap = snap;
      if (document.activeElement?.id !== 'rt-c-input') render();
    };
    try {
      const res = await state.client.req('GET', `/api/rt/sessions/${code}/state?view=${view}`);
      state.snap = res.snapshot;
      if (state.snap?.me?.leadAuthorized && view === 'participant') {
        state.client.view = 'lead';
      }
      state.client.connect();
    } catch (err) {
      toast(err.message);
    }
  }

  // Bootstrap
  const seedData = await new RtClient('').req('GET', '/api/rt/seed').catch(() => ({}));
  state.seed = seedData.seed || null;
  state.entities = seedData.entities || [];
  if (route === 'desk' && state.modKey) {
    await refreshSessions().catch(() => { state.modKey = ''; sessionStorage.removeItem('vsk-pulse-mod-key'); });
  }
  await connectRt();
  render();
}
