import { escapeHtml } from '../fx.js';

/**
 * Starter templates when Moderator creates a brand-new custom game from any mechanic.
 */
export function buildStarterGame(type, teams = []) {
  const base = {
    id: '',
    title: 'New Custom Game',
    type,
    category: type === 'catcher' || type === 'runner' || type === 'whack' ? 'Arcade Action' : 'DPDP & Security',
    pillar: 'DPDP & VSK',
    duration: 35,
    teamIndex: 0,
    prompt: 'Complete this mission carefully!',
    subtitle: 'Created by Moderator.',
    insight: 'Data protection and verified insights build lasting trust in school governance.',
  };

  if (type === 'catcher') {
    return {
      ...base,
      title: 'Custom DPDP Catcher',
      prompt: 'Catch safe aggregated data — dodge personal PII!',
      items: [
        { text: 'Block Attendance %', target: 'GOOD', why: 'Block aggregate hides child identity.' },
        { text: 'Student Aadhaar CSV', target: 'BAD', why: 'Aadhaar leaks violate DPDP.' },
        { text: 'Parent Consent Token', target: 'GOOD', why: 'Validates verifiable parental consent.' },
      ],
    };
  }
  if (type === 'runner') {
    return {
      ...base,
      title: 'Custom 3-Lane Dash',
      prompt: 'Swipe or tap the right lane gate!',
      waves: [
        { q: 'Before collecting student health data, what comes first?', lanes: ['Open portal', 'Parent consent & notice', 'Public PDF'], correct: 1, why: 'DPDP requires notice and parental consent.' },
        { q: 'After scholarship verification ends, what happens to PII?', lanes: ['Erase / anonymise', 'Keep forever', 'Forward on chat'], correct: 0, why: 'Delete personal data once purpose ends.' },
      ],
    };
  }
  if (type === 'whack') {
    return {
      ...base,
      title: 'Custom Breach Buster',
      prompt: 'Smash security threats — leave safe VSK queries alone!',
      items: [
        { text: 'Fake OTP Reset Link', target: 'THREAT', why: 'Phishing link!' },
        { text: 'State Avg Attendance', target: 'SAFE', why: 'Safe macro aggregate.' },
        { text: 'Unmasked Child Phone', target: 'THREAT', why: 'Direct PII exposure!' },
      ],
    };
  }
  if (type === 'sort2') {
    return {
      ...base,
      title: 'Custom Data Vault',
      prompt: 'Sort cards into Locked Vault or Open Share!',
      zones: [
        { key: 'L', label: 'Locked Vault', sub: 'Private / DPDP PII', bg: '#FFE7E2', border: '#BD4533' },
        { key: 'S', label: 'Open Share', sub: 'Safe aggregate', bg: '#DCF8EF', border: '#137D5F' },
      ],
      items: [
        { text: 'Student Name + Phone', target: 'L', why: 'Direct child PII stays locked.' },
        { text: 'District Pass %', target: 'S', why: 'Safe district aggregate.' },
        { text: 'Individual Health Note', target: 'L', why: 'Sensitive child health data stays private.' },
      ],
    };
  }
  if (type === 'sort3') {
    return {
      ...base,
      title: 'Custom 3-Zone Triage',
      prompt: 'Route each request to the right role or block!',
      zones: [
        { key: 'T', label: 'Teacher', sub: 'Class view', bg: '#FFF2CE', border: '#B87A08' },
        { key: 'N', label: 'Nodal Officer', sub: 'Ops review', bg: '#DFF2FE', border: '#196FA8' },
        { key: 'B', label: 'Block / Report', sub: 'Threat / DPDP violation', bg: '#FFE7E2', border: '#BD4533' },
      ],
      items: [
        { text: 'Own class register', target: 'T', why: 'Classroom scope.' },
        { text: 'Verify AI dropout alert', target: 'N', why: 'Human review required.' },
        { text: 'Click unknown OTP link', target: 'B', why: 'Classic phishing!' },
      ],
    };
  }
  if (type === 'wire') {
    return {
      ...base,
      title: 'Custom Hub Wiring',
      prompt: 'Connect each concept to its match!',
      nodes: [
        { id: 0, pillar: 'Data Minimisation', question: 'Collect only what is needed', color: teams[0]?.color || '#FFBE45' },
        { id: 1, pillar: 'Purpose Limit', question: 'Use data only for stated goal', color: teams[1]?.color || '#26B88F' },
        { id: 2, pillar: 'Parental Consent', question: 'Verify guardian before child intake', color: teams[2]?.color || '#8A6EE8' },
      ],
    };
  }
  if (type === 'order') {
    return {
      ...base,
      title: 'Custom Process Sequence',
      prompt: 'Arrange these steps in the right order!',
      steps: [
        { id: 0, label: 'Step 1: Verify input at school' },
        { id: 1, label: 'Step 2: Validate at block level' },
        { id: 2, label: 'Step 3: Publish anonymised summary' },
      ],
    };
  }
  return {
    ...base,
    type: 'lasso',
    title: 'Custom Radar Cluster',
    prompt: 'Draw a loop around the clustered flagged schools!',
    radarTitle: 'Custom Survey Radar',
    targetHint: 'flagged school pocket',
    clusterCount: 8,
    decoyCount: 3,
  };
}

function renderTypeSpecificFields(g) {
  if (g.type === 'catcher' || g.type === 'whack') {
    const isCatch = g.type === 'catcher';
    const goodVal = isCatch ? 'GOOD' : 'SAFE';
    const badVal = isCatch ? 'BAD' : 'THREAT';
    const goodLbl = isCatch ? 'Safe Data (Catch ✓)' : 'Safe Query (Leave Alone ✓)';
    const badLbl = isCatch ? 'DPDP Leak (Dodge ✕)' : 'Threat / Breach (Tap 🚨)';
    return `
      <div class="ed-section">
        <div class="ed-sec-head">
          <b>${isCatch ? 'Falling Packets' : 'Live Terminal Alerts'} (${(g.items || []).length})</b>
          <button type="button" class="btn btn-sm btn-mint" id="ed-add-item">+ Add ${isCatch ? 'Packet' : 'Alert'}</button>
        </div>
        <div class="ed-rows">
          ${(g.items || []).map((it, i) => `
            <div class="ed-row-card" data-ed-item="${i}">
              <input class="input ed-sm" data-f="text" value="${escapeHtml(it.text)}" placeholder="Label shown to players">
              <select class="select ed-sm" data-f="target">
                <option value="${goodVal}" ${it.target === goodVal ? 'selected' : ''}>${goodLbl}</option>
                <option value="${badVal}" ${it.target === badVal ? 'selected' : ''}>${badLbl}</option>
              </select>
              <input class="input ed-sm" data-f="why" value="${escapeHtml(it.why || '')}" placeholder="Short why / explanation">
              <button type="button" class="btn btn-sm btn-coral" data-ed-del="${i}">✕</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  if (g.type === 'runner') {
    return `
      <div class="ed-section">
        <div class="ed-sec-head">
          <b>Highway Checkpoints (${(g.waves || []).length} Waves)</b>
          <button type="button" class="btn btn-sm btn-mint" id="ed-add-wave">+ Add Checkpoint</button>
        </div>
        <div class="ed-rows">
          ${(g.waves || []).map((w, i) => `
            <div class="ed-wave-card" data-ed-wave="${i}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <b style="font-size:13px;color:var(--indigo)">Wave #${i + 1}</b>
                <button type="button" class="btn btn-sm btn-coral" data-ed-del-wave="${i}">Remove</button>
              </div>
              <input class="input ed-sm" data-f="q" value="${escapeHtml(w.q)}" placeholder="Checkpoint question">
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
                <input class="input ed-sm" data-f="lane0" value="${escapeHtml(w.lanes?.[0] || '')}" placeholder="Left Gate">
                <input class="input ed-sm" data-f="lane1" value="${escapeHtml(w.lanes?.[1] || '')}" placeholder="Center Gate">
                <input class="input ed-sm" data-f="lane2" value="${escapeHtml(w.lanes?.[2] || '')}" placeholder="Right Gate">
              </div>
              <div style="display:grid;grid-template-columns:170px 1fr;gap:8px">
                <select class="select ed-sm" data-f="correct">
                  <option value="0" ${Number(w.correct) === 0 ? 'selected' : ''}>Correct: Left</option>
                  <option value="1" ${Number(w.correct) === 1 ? 'selected' : ''}>Correct: Center</option>
                  <option value="2" ${Number(w.correct) === 2 ? 'selected' : ''}>Correct: Right</option>
                </select>
                <input class="input ed-sm" data-f="why" value="${escapeHtml(w.why || '')}" placeholder="Feedback why">
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  if (g.type === 'sort2' || g.type === 'sort3') {
    const zones = g.zones || [];
    return `
      <div class="ed-section">
        <b style="display:block;margin-bottom:6px;font-size:13px">Drop Boxes (${zones.length} Zones)</b>
        <div style="display:grid;grid-template-columns:repeat(${zones.length},1fr);gap:8px;margin-bottom:12px">
          ${zones.map((z, zi) => `
            <div style="background:${z.bg};border:2px solid ${z.border};border-radius:12px;padding:8px" data-ed-zone="${zi}">
              <input class="input ed-sm" data-f="label" value="${escapeHtml(z.label)}" placeholder="Box title" style="margin-bottom:4px">
              <input class="input ed-sm" data-f="sub" value="${escapeHtml(z.sub || '')}" placeholder="Sub-hint">
            </div>
          `).join('')}
        </div>
        <div class="ed-sec-head">
          <b>Cards to Sort (${(g.items || []).length})</b>
          <button type="button" class="btn btn-sm btn-mint" id="ed-add-item">+ Add Card</button>
        </div>
        <div class="ed-rows">
          ${(g.items || []).map((it, i) => `
            <div class="ed-row-card" data-ed-item="${i}">
              <input class="input ed-sm" data-f="text" value="${escapeHtml(it.text)}" placeholder="Card prompt text">
              <select class="select ed-sm" data-f="target">
                ${zones.map((z) => `<option value="${escapeHtml(z.key)}" ${it.target === z.key ? 'selected' : ''}>${escapeHtml(z.label)}</option>`).join('')}
              </select>
              <input class="input ed-sm" data-f="why" value="${escapeHtml(it.why || '')}" placeholder="Why explanation">
              <button type="button" class="btn btn-sm btn-coral" data-ed-del="${i}">✕</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  if (g.type === 'wire') {
    return `
      <div class="ed-section">
        <div class="ed-sec-head">
          <b>Wire Pairs (${(g.nodes || []).length})</b>
          <button type="button" class="btn btn-sm btn-mint" id="ed-add-wire">+ Add Pair</button>
        </div>
        <div class="ed-rows">
          ${(g.nodes || []).map((n, i) => `
            <div class="ed-row-card wire-ed" data-ed-wire="${i}">
              <input class="input ed-sm" data-f="pillar" value="${escapeHtml(n.pillar)}" placeholder="Left node">
              <input class="input ed-sm" data-f="question" value="${escapeHtml(n.question)}" placeholder="Right matching socket">
              <button type="button" class="btn btn-sm btn-coral" data-ed-del-wire="${i}">✕</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  if (g.type === 'order') {
    return `
      <div class="ed-section">
        <div class="ed-sec-head">
          <b>Correct Order Steps (${(g.steps || []).length})</b>
          <button type="button" class="btn btn-sm btn-mint" id="ed-add-step">+ Add Step</button>
        </div>
        <div class="ed-rows">
          ${(g.steps || []).map((s, i) => `
            <div class="ed-row-card order-ed" data-ed-step="${i}">
              <b class="num" style="text-align:center">#${i + 1}</b>
              <input class="input ed-sm" data-f="label" value="${escapeHtml(s.label)}" placeholder="Step description">
              <button type="button" class="btn btn-sm btn-coral" data-ed-del-step="${i}">✕</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  return `
    <div class="ed-section" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <label class="field-label" style="margin:0;font-size:12px">
        Radar Title
        <input id="ed-radar-title" class="input ed-sm" value="${escapeHtml(g.radarTitle || 'District Survey Radar')}">
      </label>
      <label class="field-label" style="margin:0;font-size:12px">
        Target Cluster Hint
        <input id="ed-target-hint" class="input ed-sm" value="${escapeHtml(g.targetHint || 'flagged cluster schools')}">
      </label>
      <label class="field-label" style="margin:0;font-size:12px">
        Cluster Schools (4–12)
        <input id="ed-cluster-cnt" type="number" min="4" max="12" class="input ed-sm" value="${Number(g.clusterCount || 8)}">
      </label>
      <label class="field-label" style="margin:0;font-size:12px">
        Lone Decoys (1–8)
        <input id="ed-decoy-cnt" type="number" min="1" max="8" class="input ed-sm" value="${Number(g.decoyCount || 3)}">
      </label>
    </div>
  `;
}

export function renderGameEditorModal(editState, { mechanics = [], teams = [] } = {}) {
  if (!editState) return '';
  const { game: g, isNew, targetContext } = editState;
  return `
    <div class="modal-backdrop" id="ed-backdrop">
      <div class="modal-card pop-in">
        <div class="modal-head">
          <div>
            <span style="font-size:11px;font-weight:800;color:var(--indigo);text-transform:uppercase">${isNew ? 'Create Custom Game' : 'Edit Game & Questions'}</span>
            <h2 style="font-size:24px;margin:2px 0 0">${escapeHtml(g.title || 'New Game')}</h2>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="ed-close">✕ Close</button>
        </div>

        <div class="modal-body">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:10px">
            <label class="field-label" style="margin:0;font-size:12px">
              Game Title *
              <input id="ed-title" class="input ed-sm" value="${escapeHtml(g.title)}">
            </label>
            <label class="field-label" style="margin:0;font-size:12px">
              Playable Mechanic
              <select id="ed-type" class="select ed-sm" ${isNew ? '' : 'disabled'}>
                ${mechanics.map((m) => `<option value="${m.type}" ${g.type === m.type ? 'selected' : ''}>${m.icon} ${escapeHtml(m.label)}</option>`).join('')}
              </select>
            </label>
            <label class="field-label" style="margin:0;font-size:12px">
              Timing (Seconds, 15–180)
              <input id="ed-dur" type="number" min="15" max="180" class="input ed-sm" value="${Number(g.duration || 35)}">
            </label>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:10px">
            <label class="field-label" style="margin:0;font-size:12px">
              Category Tag
              <select id="ed-cat" class="select ed-sm">
                ${['Arcade Action', 'DPDP & Security', 'Analytics & Spatial', 'VSK Architecture'].map((c) => `<option value="${c}" ${g.category === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </label>
            <label class="field-label" style="margin:0;font-size:12px">
              Pillar / Topic Label
              <input id="ed-pillar" class="input ed-sm" value="${escapeHtml(g.pillar || '')}">
            </label>
            <label class="field-label" style="margin:0;font-size:12px">
              Pillar Group
              <select id="ed-team" class="select ed-sm">
                ${teams.map((t) => `<option value="${t.index}" ${Number(g.teamIndex) === t.index ? 'selected' : ''}>${escapeHtml(t.mascot)} (${escapeHtml(t.pillar)})</option>`).join('')}
              </select>
            </label>
          </div>

          <label class="field-label" style="margin:0 0 8px;font-size:12px">
            Main Question / Mission Instruction *
            <input id="ed-prompt" class="input ed-sm" value="${escapeHtml(g.prompt || '')}">
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
            <label class="field-label" style="margin:0;font-size:12px">
              Subtitle / Help Hint
              <input id="ed-sub" class="input ed-sm" value="${escapeHtml(g.subtitle || '')}">
            </label>
            <label class="field-label" style="margin:0;font-size:12px">
              Learning Insight (Reveal Screen)
              <input id="ed-insight" class="input ed-sm" value="${escapeHtml(g.insight || '')}">
            </label>
          </div>

          ${renderTypeSpecificFields(g)}
        </div>

        <div class="modal-foot">
          <button type="button" class="btn btn-ghost btn-sm" id="ed-cancel">Cancel</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${targetContext === 'plan' || targetContext === 'room' ? `<button type="button" class="btn btn-sun" id="ed-save-plan">✓ Apply to ${targetContext === 'room' ? 'Room' : 'Plan'}</button>` : ''}
            <button type="button" class="btn btn-mint" id="ed-save-lib">💾 Save to Game Library</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function collectEditorFormIntoGame(root, g) {
  g.title = root.querySelector('#ed-title')?.value.trim() || g.title;
  g.duration = Math.max(15, Math.min(180, Number(root.querySelector('#ed-dur')?.value || 35)));
  g.category = root.querySelector('#ed-cat')?.value || g.category;
  g.pillar = root.querySelector('#ed-pillar')?.value.trim() || 'VSK & DPDP';
  g.teamIndex = Number(root.querySelector('#ed-team')?.value || 0);
  g.prompt = root.querySelector('#ed-prompt')?.value.trim() || g.prompt;
  g.subtitle = root.querySelector('#ed-sub')?.value.trim() || '';
  g.insight = root.querySelector('#ed-insight')?.value.trim() || g.insight;

  if (g.type === 'catcher' || g.type === 'whack' || g.type === 'sort2' || g.type === 'sort3') {
    if (g.zones) {
      root.querySelectorAll('[data-ed-zone]').forEach((el) => {
        const zi = Number(el.dataset.edZone);
        if (g.zones[zi]) {
          g.zones[zi].label = el.querySelector('[data-f="label"]')?.value.trim() || g.zones[zi].label;
          g.zones[zi].sub = el.querySelector('[data-f="sub"]')?.value.trim() || '';
        }
      });
    }
    const items = [];
    root.querySelectorAll('[data-ed-item]').forEach((el) => {
      const txt = el.querySelector('[data-f="text"]')?.value.trim();
      const tgt = el.querySelector('[data-f="target"]')?.value;
      const why = el.querySelector('[data-f="why"]')?.value.trim() || '';
      if (txt) items.push({ text: txt, target: tgt, why });
    });
    g.items = items;
  } else if (g.type === 'runner') {
    const waves = [];
    root.querySelectorAll('[data-ed-wave]').forEach((el) => {
      const q = el.querySelector('[data-f="q"]')?.value.trim();
      const l0 = el.querySelector('[data-f="lane0"]')?.value.trim() || '';
      const l1 = el.querySelector('[data-f="lane1"]')?.value.trim() || '';
      const l2 = el.querySelector('[data-f="lane2"]')?.value.trim() || '';
      const correct = Number(el.querySelector('[data-f="correct"]')?.value || 0);
      const why = el.querySelector('[data-f="why"]')?.value.trim() || '';
      if (q && l0 && l1 && l2) waves.push({ q, lanes: [l0, l1, l2], correct, why });
    });
    g.waves = waves;
  } else if (g.type === 'wire') {
    const nodes = [];
    root.querySelectorAll('[data-ed-wire]').forEach((el, idx) => {
      const pil = el.querySelector('[data-f="pillar"]')?.value.trim();
      const que = el.querySelector('[data-f="question"]')?.value.trim();
      if (pil && que) nodes.push({ id: idx, pillar: pil, question: que, color: g.nodes?.[idx]?.color });
    });
    g.nodes = nodes;
  } else if (g.type === 'order') {
    const steps = [];
    root.querySelectorAll('[data-ed-step]').forEach((el, idx) => {
      const lbl = el.querySelector('[data-f="label"]')?.value.trim();
      if (lbl) steps.push({ id: idx, label: lbl });
    });
    g.steps = steps;
  } else if (g.type === 'lasso') {
    g.radarTitle = root.querySelector('#ed-radar-title')?.value.trim() || 'District Survey Radar';
    g.targetHint = root.querySelector('#ed-target-hint')?.value.trim() || 'flagged school cluster';
    g.clusterCount = Math.max(4, Math.min(12, Number(root.querySelector('#ed-cluster-cnt')?.value || 8)));
    g.decoyCount = Math.max(1, Math.min(8, Number(root.querySelector('#ed-decoy-cnt')?.value || 3)));
  }
  return g;
}
