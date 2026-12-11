import './style.css';
import { drawMat, drawPiece, esc, type PieceMeta } from './draw';
import { convert, fmt, fmtArea, fmtSize } from './format';
import { fitsAlone, pack, smallestOption, type Cut, type PackResult } from './pack';
import { foldSteps } from './steps';
import { giftIsValid, rulerStep, surfaceArea, wrapOptions, type Gift, type GiftKind, type Unit, type WrapOption } from './wrap';

interface State {
  unit: Unit;
  paper: { length: number; width: number; roll: boolean };
  overlap: number;
  endExtra: number;
  sameOrientation: boolean;
  gifts: Gift[];
}

const STORAGE_KEY = 'gift-wrap-planner:v1';
const COLORS = ['#F2A99A', '#F4CF6B', '#9CC8E3', '#C4B3E6', '#A9D6A0', '#F1B98A', '#E8A3C6', '#8FD3CB'];

let nextId = 1;
const newId = () => `g${Date.now().toString(36)}${nextId++}`;

function defaults(): State {
  return {
    unit: 'cm',
    paper: { length: 300, width: 76, roll: true },
    overlap: 2.5,
    endExtra: 1,
    sameOrientation: false,
    gifts: [
      { id: newId(), name: 'Shoebox', kind: 'box', l: 33, w: 20, h: 12 },
      { id: newId(), name: 'Book', kind: 'box', l: 24, w: 16, h: 3 },
      { id: newId(), name: 'Candle', kind: 'cylinder', d: 9, h: 10 },
    ],
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...defaults(), ...JSON.parse(raw) };
  } catch { /* fall back to defaults */ }
  return defaults();
}

let state = load();
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

// Common gifts, in centimetres.
const PRESETS: { name: string; make: () => Omit<Gift, 'id'> }[] = [
  { name: 'Shoebox', make: () => ({ name: 'Shoebox', kind: 'box', l: 33, w: 20, h: 12 }) },
  { name: 'Book', make: () => ({ name: 'Book', kind: 'box', l: 24, w: 16, h: 3 }) },
  { name: 'Board game', make: () => ({ name: 'Board game', kind: 'box', l: 30, w: 30, h: 8 }) },
  { name: 'Mug box', make: () => ({ name: 'Mug box', kind: 'box', l: 12, w: 12, h: 11 }) },
  { name: 'Wine bottle', make: () => ({ name: 'Wine bottle', kind: 'bottle', d: 7.5, h: 30 }) },
  { name: 'Mini bottle', make: () => ({ name: 'Mini bottle', kind: 'bottle', d: 5.5, h: 19 }) },
  { name: 'Candle jar', make: () => ({ name: 'Candle jar', kind: 'cylinder', d: 9, h: 10 }) },
  { name: 'Ball', make: () => ({ name: 'Ball', kind: 'ball', d: 22 }) },
];

const DIM_FIELDS: Record<GiftKind, { key: string; label: string }[]> = {
  box: [{ key: 'l', label: 'Length' }, { key: 'w', label: 'Width' }, { key: 'h', label: 'Height' }],
  cylinder: [{ key: 'd', label: 'Diameter' }, { key: 'h', label: 'Length' }],
  ball: [{ key: 'd', label: 'Diameter' }],
  bottle: [{ key: 'd', label: 'Widest diameter' }, { key: 'h', label: 'Height' }],
};

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const round1 = (v: number) => Math.round(v * 100) / 100;

function keyFor(i: number) {
  return String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');
}

// ---------- form ----------

function numberInput(field: string, value: number, label: string, attrs = '') {
  return `<label class="num"><span>${label}</span>
    <input type="number" inputmode="decimal" min="0" step="any" data-field="${field}" value="${Number.isFinite(value) ? round1(value) : ''}" ${attrs}/>
    <em>${state.unit}</em></label>`;
}

function renderForm() {
  const u = state.unit;
  $('#unit-cm').setAttribute('aria-pressed', String(u === 'cm'));
  $('#unit-in').setAttribute('aria-pressed', String(u === 'in'));

  $('#paper-fields').innerHTML = `
    <div class="row">
      ${numberInput('paper.width', state.paper.width, 'Width')}
      ${numberInput('paper.length', state.paper.length, 'Length')}
    </div>
    <label class="check"><input type="checkbox" data-field="paper.roll" ${state.paper.roll ? 'checked' : ''}/>
      It’s a roll (cut what you need off the end)</label>
    <label class="check"><input type="checkbox" data-field="sameOrientation" ${state.sameOrientation ? 'checked' : ''}/>
      The pattern has a right way up (keep every piece facing the same way)</label>
  `;

  $('#allowance-fields').innerHTML = `
    <div class="row">
      ${numberInput('overlap', state.overlap, 'Seam overlap')}
      ${numberInput('endExtra', state.endExtra, 'Extra on each end')}
    </div>`;

  $('#gift-list').innerHTML = state.gifts.map((g, i) => `
    <li class="gift" data-id="${g.id}">
      <div class="gift-head">
        <span class="key" style="background:${COLORS[i % COLORS.length]}" aria-hidden="true">${keyFor(i)}</span>
        <input class="name" aria-label="Gift name" data-gift="name" value="${esc(g.name)}" placeholder="Gift name"/>
        <select aria-label="Shape" data-gift="kind">
          <option value="box" ${g.kind === 'box' ? 'selected' : ''}>Box</option>
          <option value="cylinder" ${g.kind === 'cylinder' ? 'selected' : ''}>Tube / cylinder</option>
          <option value="ball" ${g.kind === 'ball' ? 'selected' : ''}>Ball</option>
          <option value="bottle" ${g.kind === 'bottle' ? 'selected' : ''}>Bottle</option>
        </select>
        <button type="button" class="remove" data-remove aria-label="Remove ${esc(g.name || 'gift')}">✕</button>
      </div>
      <div class="row dims">
        ${DIM_FIELDS[g.kind].map((f) => `<label class="num"><span>${f.label}</span>
          <input type="number" inputmode="decimal" min="0" step="any" data-gift="${f.key}"
            value="${round1((g as unknown as Record<string, number>)[f.key])}"/><em>${u}</em></label>`).join('')}
      </div>
    </li>`).join('');

  $('#presets').innerHTML = PRESETS.map((p, i) =>
    `<button type="button" class="chip" data-preset="${i}">${esc(p.name)}</button>`).join('');
}

function setField(path: string, el: HTMLInputElement) {
  const value = el.type === 'checkbox' ? el.checked : parseFloat(el.value);
  if (path.startsWith('paper.')) {
    (state.paper as Record<string, number | boolean>)[path.slice(6)] = value;
  } else {
    (state as unknown as Record<string, number | boolean>)[path] = value;
  }
}

function setUnit(u: Unit) {
  if (u === state.unit) return;
  const c = (v: number) => Math.round(convert(v, state.unit, u) * 10) / 10;
  state.paper.length = c(state.paper.length);
  state.paper.width = c(state.paper.width);
  state.overlap = c(state.overlap);
  state.endExtra = c(state.endExtra);
  state.gifts = state.gifts.map((g) => {
    const out = { ...g } as Record<string, unknown>;
    for (const f of DIM_FIELDS[g.kind]) out[f.key] = c(out[f.key] as number);
    return out as unknown as Gift;
  });
  state.unit = u;
}

function changeKind(g: Gift, kind: GiftKind): Gift {
  const dims = g.kind === 'box' ? [g.l, g.w, g.h] : g.kind === 'ball' ? [g.d] : [g.d, g.h];
  const big = Math.max(...dims), small = Math.min(...dims);
  switch (kind) {
    case 'box': return { id: g.id, name: g.name, kind, l: big, w: small, h: small };
    case 'cylinder': return { id: g.id, name: g.name, kind, d: small, h: big };
    case 'ball': return { id: g.id, name: g.name, kind, d: big };
    case 'bottle': return { id: g.id, name: g.name, kind, d: small, h: big };
  }
}

function wire() {
  const form = $('#inputs');
  form.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.dataset.field) setField(el.dataset.field, el);
    const li = el.closest<HTMLElement>('.gift');
    if (li && el.dataset.gift && el.dataset.gift !== 'kind') {
      const g = state.gifts.find((x) => x.id === li.dataset.id)!;
      (g as unknown as Record<string, unknown>)[el.dataset.gift] = el.dataset.gift === 'name' ? el.value : parseFloat(el.value);
    }
    save();
    update();
  });
  form.addEventListener('change', (ev) => {
    const el = ev.target as HTMLSelectElement;
    const li = el.closest<HTMLElement>('.gift');
    if (li && el.dataset.gift === 'kind') {
      state.gifts = state.gifts.map((g) => (g.id === li.dataset.id ? changeKind(g, el.value as GiftKind) : g));
      save(); renderForm(); update();
      $<HTMLSelectElement>(`.gift[data-id="${li.dataset.id}"] select`).focus();
    }
  });
  form.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    if (btn.dataset.remove !== undefined) {
      const id = btn.closest<HTMLElement>('.gift')!.dataset.id;
      state.gifts = state.gifts.filter((g) => g.id !== id);
    } else if (btn.dataset.preset !== undefined) {
      const p = PRESETS[+btn.dataset.preset].make() as Record<string, unknown>;
      for (const f of DIM_FIELDS[p.kind as GiftKind]) p[f.key] = round1(convert(p[f.key] as number, 'cm', state.unit));
      state.gifts.push({ ...(p as Omit<Gift, 'id'>), id: newId() } as Gift);
    } else if (btn.id === 'add-gift') {
      const one = state.unit === 'cm' ? 20 : 8;
      state.gifts.push({ id: newId(), name: `Gift ${state.gifts.length + 1}`, kind: 'box', l: one, w: one * 0.75, h: one / 2 });
    } else if (btn.id === 'unit-cm' || btn.id === 'unit-in') {
      setUnit(btn.id === 'unit-cm' ? 'cm' : 'in');
    } else if (btn.id === 'reset') {
      const unit = state.unit;
      state = defaults();
      setUnit(unit);
    } else return;
    save(); renderForm(); update();
    if (btn.dataset.preset !== undefined || btn.id === 'add-gift') {
      const items = document.querySelectorAll<HTMLInputElement>('#gift-list .gift .name');
      items[items.length - 1]?.select();
    }
  });
}

// ---------- results ----------

function describeCut(c: Cut, i: number, u: Unit, roll: boolean, usedLength: number): string {
  const f = (v: number) => fmt(v, u);
  if (i === 0 && c.x1 === usedLength && c.y1 === 0 && c.x1 === c.x2) {
    return `Cut straight across the paper ${fmt(c.x1, u, true)} from the left end${roll ? ' to take your piece off the roll' : ''}.`;
  }
  if (c.x1 === c.x2) {
    return `Cut across at ${f(c.x1)} from the left end, from ${f(c.y1)} to ${f(c.y2)} down from the top edge.`;
  }
  return `Cut along at ${f(c.y1)} down from the top edge, from ${f(c.x1)} to ${f(c.x2)} from the left end.`;
}

function update() {
  const u = state.unit;
  const { length, width, roll } = state.paper;
  const al = { overlap: Math.max(0, state.overlap || 0), endExtra: Math.max(0, state.endExtra || 0) };
  const out = $('#results');

  const meta = new Map<string, PieceMeta>();
  state.gifts.forEach((g, i) => meta.set(g.id, { key: keyFor(i), name: g.name || `Gift ${i + 1}`, color: COLORS[i % COLORS.length] }));

  const valid = state.gifts.filter(giftIsValid);
  if (!(length > 0 && width > 0)) {
    out.innerHTML = `<p class="empty">Enter the width and length of your paper to see where to cut.</p>`;
    $('#folding').hidden = true;
    return;
  }
  if (!valid.length) {
    out.innerHTML = `<p class="empty">Add a gift and its measurements to see where to cut.</p>`;
    $('#folding').hidden = true;
    return;
  }

  const items = valid.map((g) => ({ giftId: g.id, options: wrapOptions(g, al, rulerStep(u)) }));
  const r: PackResult = pack(items, length, width, { sameOrientation: state.sameOrientation });
  const placedArea = r.placements.reduce((s, p) => s + p.w * p.h, 0);
  const giftArea = r.placements.reduce((s, p) => s + surfaceArea(valid.find((g) => g.id === p.giftId)!), 0);

  const headline = r.placements.length === 0
    ? `None of your gifts fit on this paper.`
    : roll && r.usedLength < length - 1e-6
      ? `Cut ${fmt(r.usedLength, u, true)} off the roll.`
      : `Use ${fmt(r.usedLength, u, true)} of your ${fmt(length, u)} of paper.`;
  const sub = r.placements.length
    ? `${r.placements.length} ${r.placements.length === 1 ? 'piece' : 'pieces'}, ${r.cuts.length} ${r.cuts.length === 1 ? 'cut' : 'cuts'}.${length - r.usedLength > 1e-6 ? ` ${fmtSize(length - r.usedLength, width, u)} left over.` : ''} The pieces use ${fmtArea(placedArea, u)} of paper to cover ${fmtArea(giftArea, u)} of gift.`
    : '';

  const cutList = r.cuts.length
    ? `<ol class="cuts">${r.cuts.map((c, i) => `<li>${esc(describeCut(c, i, u, roll, r.usedLength))}</li>`).join('')}</ol>`
    : '';

  const notes = state.gifts.map((g) => {
    const m = meta.get(g.id)!;
    if (!giftIsValid(g)) {
      return `<article class="card muted-card"><h3><span class="key" style="background:${m.color}">${m.key}</span>${esc(m.name)}</h3>
        <p>Enter every measurement to plan this one.</p></article>`;
    }
    if (r.placements.some((x) => x.giftId === g.id)) return '';
    const opts = wrapOptions(g, al, rulerStep(u));
    const small = smallestOption(opts);
    const alone = opts.some((o) => fitsAlone(o, length, width));
    const why = alone
      ? `It fits on its own, but not next to the others. Use a second sheet, or wrap it first and plan the rest with what is left.`
      : `It needs a piece at least ${fmtSize(Math.min(small.around, small.along), Math.max(small.around, small.along), u, true)}, which is bigger than your paper. ${g.kind === 'ball' ? 'Use a bigger sheet of tissue paper or fabric, or a gift bag.' : 'Tape two pieces together where they will meet at the seam, or use a gift bag.'}`;
    return `<article class="card warn-card"><h3><span class="key" style="background:${m.color}">${m.key}</span>${esc(m.name)}</h3>
      <p>${esc(why)}</p></article>`;
  }).join('');

  out.innerHTML = `
    <section class="plan" aria-labelledby="plan-title">
      <h2 id="plan-title">${esc(headline)}</h2>
      ${sub ? `<p class="sub">${esc(sub)}</p>` : ''}
      <div class="mat-wrap">${r.placements.length ? drawMat(r, length, width, u, meta) : ''}</div>
      ${r.placements.length ? `<p class="hint">Measured from the top-left corner of the paper, pattern side down. Red lines are cuts, in the order numbered.</p>` : ''}
      ${cutList}
    </section>
    ${notes ? `<div class="cards">${notes}</div>` : ''}`;

  renderFolding(r, meta);
}

// ---------- folding player ----------

type PlayerT = import('./wrap3d').WrapPlayer;
let player: PlayerT | null = null;
let playerLoading: Promise<PlayerT> | null = null;
let selectedId = '';
let view: '3d' | 'flat' = '3d';
let current: { option: WrapOption; color: string; key: string; cut: import('./wrap3d').CutSides } | null = null;

function setHTML(el: HTMLElement, html: string) {
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}

function ensurePlayer(): Promise<PlayerT> {
  playerLoading ??= import('./wrap3d').then(({ WrapPlayer }) => {
    player = new WrapPlayer($('#viewer3d'), { onChange: syncControls });
    $('#viewer3d').classList.add('ready');
    return player;
  }).catch((err) => {
    $('#viewer3d').innerHTML = `<p class="viewer-error">The 3D view couldn’t start in this browser (${esc(String(err.message ?? err))}). The flat plan still shows every fold.</p>`;
    throw err;
  });
  return playerLoading;
}

let stepTexts: string[] = [];
let checklist: string[] = [];
let giftName = '';

function renderFolding(r: PackResult, meta: Map<string, PieceMeta>) {
  const section = $('#folding');
  section.hidden = r.placements.length === 0;
  if (section.hidden) return;
  // Gifts in list order.
  const placed = state.gifts.map((g) => r.placements.find((p) => p.giftId === g.id)).filter((p) => p !== undefined);
  if (!placed.some((p) => p.giftId === selectedId)) selectedId = placed[0].giftId;
  const sel = placed.find((p) => p.giftId === selectedId)!;
  const m = meta.get(selectedId)!;
  const gift = state.gifts.find((g) => g.id === selectedId)!;
  const u = state.unit;
  const size = fmtSize(sel.option.around, sel.option.along, u, true);

  setHTML($('#gift-tabs'), placed.map((p) => {
    const pm = meta.get(p.giftId)!;
    const on = p.giftId === selectedId;
    return `<button type="button" role="tab" aria-selected="${on}" data-tab="${p.giftId}" tabindex="${on ? 0 : -1}">
      <span class="key" style="background:${pm.color}">${pm.key}</span>${esc(pm.name)}</button>`;
  }).join(''));

  stepTexts = foldSteps(sel.option, u);
  giftName = m.name;
  checklist = [
    `Your paper, with room for a ${size} piece`,
    'Scissors',
    'Clear tape',
    ...(gift.kind === 'cylinder' ? ['A sticker for each end (or more tape)'] : []),
    ...(gift.kind === 'ball' || gift.kind === 'bottle' ? ['Ribbon'] : []),
    'A clear, flat table',
  ];
  setHTML($('#sel-title'), `<span class="key" style="background:${m.color}">${m.key}</span>${esc(m.name)}`);
  setHTML($('#sel-size'), `Piece ${esc(size)}`);
  setHTML($('#sel-steps'), stepTexts.map((t, i) =>
    `<li><button type="button" data-step="${i + 1}">${esc(t)}</button></li>`).join(''));
  setHTML($('#flatplan'), drawPiece(sel.option, u, m.color));

  $('#viewer3d').hidden = view !== '3d';
  $('#flatplan').hidden = view !== 'flat';
  $('#caption').hidden = view !== '3d';
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));

  // How much paper lies beyond each edge of this piece, in the piece's own
  // directions (around = x, along = z), so the animation can cut it away.
  const { length, width } = state.paper;
  const sp = { l: sel.x, r: length - sel.x - sel.w, t: sel.y, b: width - sel.y - sel.h };
  const cut = sel.rotated
    ? { xMinus: sp.t, xPlus: sp.b, zMinus: sp.l, zPlus: sp.r }
    : { xMinus: sp.l, xPlus: sp.r, zMinus: sp.t, zPlus: sp.b };

  const key = JSON.stringify([sel.option, m.color, u, cut]);
  current = { option: sel.option, color: m.color, key, cut };
  if (player) {
    player.load(sel.option, m.color, u, key, cut);
    syncControls(player.currentStep, player.isPlaying);
  } else {
    syncControls(0, false);
    if (view === '3d') ensurePlayer().then((p) => { if (current) p.load(current.option, current.color, u, current.key, current.cut); }).catch(() => {});
  }
}

function syncControls(step: number, playing: boolean) {
  const total = stepTexts.length;
  document.querySelectorAll<HTMLElement>('#sel-steps li').forEach((li, i) => {
    if (i + 1 === step) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  const done = step >= total;
  if (step === 0) {
    setHTML($('#caption-label'), 'Before you start');
    setHTML($('#caption-text'), `<span class="need-title">You’ll need:</span><ul class="needs">${checklist.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`);
  } else {
    setHTML($('#caption-label'), `Step ${step} of ${total}`);
    setHTML($('#caption-text'), `<p>${esc(stepTexts[step - 1] ?? '')}</p>${done && !playing ? `<p class="done">That’s it: ${esc(giftName)} is wrapped.</p>` : ''}`);
  }
  $<HTMLButtonElement>('#prev').disabled = step <= 0;
  $<HTMLButtonElement>('#replay').disabled = step <= 0;
  $('#next').textContent = step === 0 ? 'Start' : done ? 'Watch again' : 'Next step';
  $('#playpause').textContent = playing ? 'Pause' : 'Play all';
  const bar = $('#progress');
  bar.style.setProperty('--done', String(total ? step / total : 0));
  bar.setAttribute('aria-valuenow', String(step));
  bar.setAttribute('aria-valuemax', String(total));
}

function wireFolding() {
  $('#gift-tabs').addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
    if (!b || b.dataset.tab === selectedId) return;
    selectedId = b.dataset.tab!;
    update();
    $<HTMLButtonElement>(`[data-tab="${selectedId}"]`).focus();
  });
  $('#gift-tabs').addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-tab]')];
    const i = tabs.findIndex((t) => t.dataset.tab === selectedId);
    const next = tabs[(i + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    next?.click();
  });
  const show3d = () => { if (view !== '3d') { view = '3d'; update(); } };
  $('#sel-steps').addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-step]');
    if (!b) return;
    show3d();
    ensurePlayer().then((p) => { p.stop(); p.go(+b.dataset.step!); }).catch(() => {});
  });
  $('#prev').addEventListener('click', () => { if (player) { player.stop(); player.go(player.currentStep - 1); } });
  $('#replay').addEventListener('click', () => { if (player) { player.stop(); player.go(player.currentStep); } });
  $('#next').addEventListener('click', () => {
    if (!player) return;
    player.stop();
    player.go(player.currentStep >= player.stepCount ? 1 : player.currentStep + 1);
  });
  $('#playpause').addEventListener('click', () => { if (player) { if (player.isPlaying) player.stop(); else player.play(); } });
  $<HTMLInputElement>('#slow').addEventListener('change', (ev) => {
    const on = (ev.target as HTMLInputElement).checked;
    ensurePlayer().then((p) => p.setSpeed(on ? 0.5 : 1)).catch(() => {});
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
    b.addEventListener('click', () => { view = b.dataset.view as '3d' | 'flat'; update(); });
  }
}

renderForm();
wire();
wireFolding();
update();
