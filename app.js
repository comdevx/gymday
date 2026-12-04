import { PLAN, WARMUP, TIPS, REST_TIP, WEEK, SHORT } from './data.js';
import * as L from './logic.js';
import { initSound, resumeAudio, syncBeeps } from './sound.js';

const $ = (id) => document.getElementById(id);

// Build DOM with textContent only; data is never parsed as HTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
  return el;
}

// ---- storage (falls back to memory when localStorage throws) ----
function load(now) {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(L.STORAGE_KEY)); } catch { raw = null; }
  return L.normalize(raw, now);
}
function save() {
  try { localStorage.setItem(L.STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode: memory only */ }
}

let state = load(new Date());
let sel = new Date().getDay();
let renderedDate = null;
let openKey = null; // exercise key whose how-to panel is open
let editing = false; // set-count editor open on the card L.editKey()

const dayName = (d) => PLAN[d].name;

// ---- header ----
function renderStrip(now) {
  const today = now.getDay();
  $('days').replaceChildren(...WEEK.map((d) => {
    const cls = ['pill', d === sel && 'sel', d === today && d !== sel && 'today'].filter(Boolean).join(' ');
    const done = L.isDayDone(state, d);
    return h('button', { type: 'button', class: cls, 'data-day': d, 'aria-label': dayName(d) + (done ? ' เสร็จแล้ว' : ''), 'aria-pressed': d === sel },
      h('span', { text: SHORT[d] }), h('i', { class: 'mark' + (done ? '' : ' off'), text: '✓' }));
  }));
}

function renderTitle() {
  const plan = PLAN[sel];
  $('title').replaceChildren(h('b', { text: plan.name }), h('span', { class: L.daySummary(state, sel)?.finished ? 'muted finished' : 'muted', text: ` · ${L.headerTail(state, sel)}` }));
}

// ---- cards ----
const optIndex = (e) => {
  const i = state.swap[e.key];
  return Number.isInteger(i) && e.options[i] ? i : 0;
};

function dotEl(on, next, single, i, label) {
  return h('button', { type: 'button', 'data-i': i, 'aria-label': label,
    class: ['dot', on ? 'on' : next ? 'next' : '', single && 'single'].filter(Boolean).join(' '),
    text: on ? '✓' : single ? '' : String(i + 1) });
}

function warmCard(day) {
  const key = L.warmupKey(day);
  const on = L.isExerciseDone(state, key, 1);
  return h('article', { class: 'card warm' + (on ? ' fin' : ''), 'data-key': key, 'data-sets': 1 },
    h('div', { class: 'wbody' },
      h('div', { class: 'wtext' }, h('h2', { text: WARMUP.name }), h('p', { class: 'presc', text: WARMUP.text })),
      h('div', { class: 'dots', style: 'margin-top:0' }, dotEl(on, false, true, 0, 'วอร์มอัพ'))));
}

function frames(o) {
  return h('div', { class: 'pair' }, ['เริ่ม', 'จบ'].map((lab, i) =>
    h('figure', {},
      h('img', { src: o.frames[i], alt: `${o.name} ${lab}`, style: o.pos ? `object-position:${o.pos}` : null }),
      h('figcaption', { text: lab }))));
}

function presc(e, sets, target) {
  const plain = () => h('p', { class: 'presc', text: !L.isAdjustable(e) && sets <= 1 ? target : `${sets} เซ็ต × ${target}` });
  if (!L.isAdjustable(e) || L.editKey(state, sel) !== e.key) return plain();
  if (!editing) {
    return h('button', { type: 'button', class: 'presc-btn', 'aria-expanded': 'false', 'aria-label': `${sets} เซ็ต × ${target} แก้จำนวนเซ็ต` },
      h('span', {}, `${sets} เซ็ต × ${target}`, h('span', { class: 'pen', 'aria-hidden': 'true', text: ' ✎' })));
  }
  return h('div', { class: 'presc-edit' },
    h('button', { type: 'button', class: 'step', 'data-d': -1, 'aria-label': 'ลดหนึ่งเซ็ต', disabled: sets <= L.MIN_SETS, text: '−' }),
    h('span', { class: 'snum', text: String(sets) }),
    h('button', { type: 'button', class: 'step', 'data-d': 1, 'aria-label': 'เพิ่มหนึ่งเซ็ต', disabled: sets >= L.MAX_SETS, text: '+' }),
    h('button', { type: 'button', class: 'presc-btn', 'aria-expanded': 'true', 'aria-label': 'ปิดการแก้จำนวนเซ็ต' },
      h('span', {}, 'เซ็ต ทุกท่า', h('span', { class: 'pen', 'aria-hidden': 'true', text: ' ✓' }))));
}

function exCard(e) {
  const oi = optIndex(e), o = e.options[oi];
  const sets = L.effectiveSets(state, e);
  const n = Math.min(state.done[e.key] || 0, sets);
  const fin = n >= sets;
  const target = e.target;
  const others = e.options.map((x, i) => ({ x, i })).filter(({ i }) => i !== oi);
  let alts = null;
  if (!fin && others.length) {
    const parts = [h('span', { text: 'หรือ' })];
    others.forEach((it, k) => {
      if (k) parts.push(h('span', { 'aria-hidden': 'true', text: '·' }));
      parts.push(h('button', { type: 'button', class: 'alt', 'data-opt': it.i, text: it.x.name }));
    });
    alts = h('div', { class: 'alts' }, parts);
  }
  const open = openKey === e.key && !fin;
  const photo = open ? frames(o) : h('img', { src: o.img, alt: o.name, style: o.pos ? `object-position:${o.pos}` : null });
  const chip = !fin && h('button', { type: 'button', class: 'chip', 'aria-expanded': open, text: open ? '✕ ปิด' : 'ⓘ วิธีทำ' });
  return h('article', { class: 'card' + (fin ? ' fin' : ''), 'data-key': e.key, 'data-sets': sets },
    h('div', { class: 'ph' + (open ? ' open' : '') }, photo, chip),
    open && h('ul', { class: 'cues' }, o.tips.map((t) => h('li', { text: t }))),
    h('div', { class: 'body' },
      h('h2', { text: o.name }, e.extra && h('span', { class: 'extra', text: 'ท่าเสริม' })),
      alts,
      presc(e, sets, target),
      h('div', { class: 'dots' + (sets >= 5 ? ' many' : '') }, Array.from({ length: sets }, (_, i) =>
        // The next dot is ringed once the card is started, or from the start on the current card.
        dotEl(i < n, !fin && i === n && (n > 0 || e.key === L.editKey(state, sel)), sets === 1, i, `เซ็ต ${i + 1}`)))));
}

function renderMain() {
  const plan = PLAN[sel];
  const main = $('main');
  if (!plan.exercises) {
    main.replaceChildren(h('section', { class: 'rest' }, h('p', { text: plan.rest }), h('p', { class: 'rest-tip', text: REST_TIP })));
    return;
  }
  main.replaceChildren(
    h('div', { class: 'list' }, warmCard(sel), plan.exercises.map(exCard)),
    h('section', { class: 'tips' }, h('h3', { text: 'เคล็ดลับ' }), h('ul', {}, TIPS.map((t) => h('li', { text: t })))));
  updateRest();
}

// Replace one card in place, keeping its loaded photo node when the photo is unchanged.
function refreshCard(key) {
  const old = document.querySelector(`.card[data-key="${key}"]`);
  const e = PLAN[sel].exercises?.find((x) => x.key === key);
  if (!old || !e) return;
  const fresh = exCard(e);
  const oldImg = old.querySelector('.ph > img'), newImg = fresh.querySelector('.ph > img');
  if (oldImg && newImg && oldImg.getAttribute('src') === newImg.getAttribute('src')) newImg.replaceWith(oldImg);
  old.replaceWith(fresh);
}

function refreshWarm() {
  const old = document.querySelector('.card.warm');
  if (old) old.replaceWith(warmCard(sel));
}

// Every card of the day (set count, editor placement and dot rows can change on any of them).
function refreshCards() {
  refreshWarm();
  for (const e of PLAN[sel].exercises || []) refreshCard(e.key);
}

const mkRestRow = (key) => h('div', { class: 'restrow', 'data-key': key },
  h('button', { type: 'button', class: 'rbtn', 'data-d': -1, 'aria-label': 'ลดเวลาพัก 15 วินาที', text: '−' }),
  h('span', { class: 'rtime' }),
  h('button', { type: 'button', class: 'rbtn', 'data-d': 1, 'aria-label': 'เพิ่มเวลาพัก 15 วินาที', text: '+' }));

// The rest row lives on exactly one card (L.restInfo().key), under its dots, only while there is a text to show.
function updateRest(now = new Date(), force = false) {
  const info = L.restInfo(state, sel, now);
  document.querySelectorAll('.restrow').forEach((el) => { if (!info || el.dataset.key !== info.key) el.remove(); });
  let target = null;
  if (info) {
    const cardEl = document.querySelector(`.card[data-key="${info.key}"]`);
    const body = cardEl?.querySelector('.body');
    if (body) {
      let row = body.querySelector('.restrow');
      if (!row) { row = mkRestRow(info.key); body.append(row); }
      const time = row.querySelector('.rtime');
      if (time.textContent !== info.text) time.textContent = info.text;
      row.classList.toggle('ready', info.ready);
      row.classList.toggle('editing', editing && L.editKey(state, sel) === info.key);
      time.classList.toggle('warn', info.remaining >= 1 && info.remaining <= 3);
      const [minus, plus] = row.querySelectorAll('.rbtn');
      minus.disabled = state.restSec <= L.MIN_REST;
      plus.disabled = state.restSec >= L.MAX_REST;
      if (info.ready) target = cardEl.querySelector('.dot:not(.on)');
    }
  }
  document.querySelectorAll('.dot.pulse').forEach((d) => { if (d !== target) d.classList.remove('pulse'); });
  target?.classList.add('pulse');
  // Beeps and the wake lock follow the day of the last tap, not the day being viewed.
  const restDay = state.last ? L.dayOfKey(state.last.key) : null;
  const beepInfo = restDay === null ? null : restDay === sel ? info : L.restInfo(state, restDay, now);
  syncBeeps(beepInfo, state, force);
}

// ---- scrolling ----
const headerH = () => document.querySelector('.top').offsetHeight;

function scrollToCard(key, smooth) {
  const card = key ? document.querySelector(`.card[data-key="${key}"]`) : null;
  const top = card ? Math.max(0, card.getBoundingClientRect().top + scrollY - headerH() - 8) : 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollTo({ top, left: 0, behavior: smooth && !reduced ? 'smooth' : 'auto' });
}

// Cold start and day switch: the resume card just below the header; top when all done / rest day.
const scrollToResume = () => scrollToCard(L.resumeKey(state, sel), false);

function renderAll(now = new Date()) {
  renderedDate = L.localDate(now);
  renderStrip(now);
  renderTitle();
  renderMain();
}

function refreshChrome(now = new Date()) {
  renderStrip(now);
  renderTitle();
}

// Cold start.
function enter(now = new Date()) {
  state = L.normalize(state, now);
  save();
  renderAll(now);
  scrollToResume();
}

// Returning from the background: never moves the page unless the calendar day changed.
function onVisible() {
  const now = new Date();
  state = L.normalize(state, now);
  save();
  if (L.localDate(now) !== renderedDate) {
    sel = now.getDay();
    editing = false;
    renderAll(now);
    scrollToResume();
    return;
  }
  refreshChrome(now);
  updateRest(now, true);
}

// ---- events ----
function onDotTap(card, i) {
  const now = new Date();
  resumeAudio();
  editing = false;
  const before = state.week;
  const key = card.dataset.key;
  const sets = Number(card.dataset.sets);
  const was = Math.min(state.done[key] || 0, sets);
  state = L.tapDot(state, key, sets, i, now);
  save();
  if (state.week !== before) { renderAll(now); return; }
  const finished = i >= was && (state.done[key] || 0) >= sets;
  refreshCards();
  refreshChrome(now);
  updateRest(now);
  if (finished && !L.isDayDone(state, sel)) scrollToCard(L.resumeKey(state, sel), true);
}

function onSwap(card, opt) {
  state = L.setSwap(L.normalize(state, new Date()), card.dataset.key, opt);
  save();
  refreshCard(card.dataset.key);
  updateRest();
}

function onEditToggle() {
  editing = !editing;
  refreshCards();
  updateRest();
}

function onStep(d) {
  const now = new Date();
  state = L.normalize(state, now);
  state = L.setSetCount(state, state.setCount + d);
  save();
  refreshCards();
  refreshChrome(now);
  updateRest(now);
}

function onRestStep(d) {
  resumeAudio();
  state = L.setRestSec(state, state.restSec + d * L.REST_STEP);
  save();
  updateRest();
}

function onPhoto(card) {
  const key = card.dataset.key;
  if (card.classList.contains('fin')) return;
  const prev = openKey;
  openKey = prev === key ? null : key;
  if (prev && prev !== key) refreshCard(prev);
  refreshCard(key);
  updateRest();
}

$('main').addEventListener('click', (ev) => {
  const rbtn = ev.target.closest('.rbtn');
  if (rbtn) return onRestStep(Number(rbtn.dataset.d));
  const card = ev.target.closest('.card');
  if (!card) return;
  const dot = ev.target.closest('.dot');
  if (dot) return onDotTap(card, Number(dot.dataset.i));
  const step = ev.target.closest('.step');
  if (step) return onStep(Number(step.dataset.d));
  if (ev.target.closest('.presc-btn')) return onEditToggle();
  const alt = ev.target.closest('.alt');
  if (alt) return onSwap(card, Number(alt.dataset.opt));
  if (ev.target.closest('.ph')) onPhoto(card);
});

$('days').addEventListener('click', (ev) => {
  const pill = ev.target.closest('.pill');
  if (!pill) return;
  sel = Number(pill.dataset.day);
  openKey = null;
  editing = false;
  renderAll();
  scrollToResume();
});

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onVisible(); });
setInterval(() => { if (document.visibilityState === 'visible') updateRest(); }, 1000);

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
initSound();
try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* ignore */ }
enter();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
