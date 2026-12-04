// End-to-end test: static server + real Chrome via Playwright. Run: npm run e2e
import { chromium } from '/opt/homebrew/lib/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { PLAN, REST_TIP } from '../data.js';
import { buildAssets } from '../scripts/gen-sw-assets.mjs';

const ROOT = process.env.E2E_ROOT || fileURLToPath(new URL('..', import.meta.url));
const SHOTS = fileURLToPath(new URL('../docs/screenshots/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });

const MONDAY = '2026-12-07T09:00:00+07:00';
const NEXT_MONDAY = '2026-12-14T09:00:00+07:00';
const SIZES = [{ width: 390, height: 844 }, { width: 320, height: 568 }];
const SCHEMES = ['light', 'dark'];

const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});

async function startServer() {
  const port = await freePort();
  const proc = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', ROOT], { stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url)).ok) return { proc, url }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error('static server did not start');
}


// Recording stubs for AudioContext, navigator.audioSession, Wake Lock and storage.persist.
// Pending beeps = scheduled in the future and not cancelled (cancel calls stop(0)).
const AUDIO_STUB = () => {
  const rec = { type: 'auto', created: [], oscs: [], wake: { requested: 0, active: 0 }, persist: 0, resumed: 0 };
  window.__rec = rec;
  const CT = 500;
  const t0 = performance.now();
  class Param { constructor() { this.value = 0; } setValueAtTime() { return this; } linearRampToValueAtTime() { return this; } cancelScheduledValues() { return this; } }
  class Node { connect() { return this; } disconnect() {} }
  class Osc extends Node {
    constructor() { super(); this.frequency = new Param(); this.type = 'sine'; this.startAt = null; this.stopAt = null; rec.oscs.push(this); }
    start(t) { this.startAt = t; }
    stop(t) { this.stopAt = t; }
  }
  class Gain extends Node { constructor() { super(); this.gain = new Param(); } }
  class AC {
    get currentTime() { return CT + (performance.now() - t0) / 1000; }
    constructor() { rec.created.push(rec.type); this.state = 'suspended'; this.destination = new Node(); }
    createOscillator() { return new Osc(); }
    createGain() { return new Gain(); }
    resume() { rec.resumed++; this.state = 'running'; return Promise.resolve(); }
  }
  window.AudioContext = AC;
  window.webkitAudioContext = AC;
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { get type() { return rec.type; }, set type(v) { rec.type = v; } } });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    rec.wake.requested++; rec.wake.active++;
    let released = false;
    return { addEventListener() {}, release: async () => { if (!released) { released = true; rec.wake.active--; } } };
  } } });
  try { navigator.storage.persist = () => { rec.persist++; return Promise.resolve(false); }; } catch { /* ignore */ }
  rec.pending = () => { const cur = CT + (performance.now() - t0) / 1000; return rec.oscs.filter((o) => o.startAt !== null && o.startAt > cur && o.stopAt > o.startAt).map((o) => +(o.startAt - cur).toFixed(2)).sort((a, b) => a - b); };
};
const pending = (page) => page.evaluate(() => window.__rec.pending());
// Beep offsets (s from now) a running countdown should have, from the persisted state and the page clock.
const expectedBeeps = (page) => page.evaluate(() => {
  const st = JSON.parse(localStorage.getItem('gymday.v1'));
  const rem = (st.last.at + st.restSec * 1000 - Date.now()) / 1000;
  return [rem - 3, rem - 2, rem - 1, rem].filter((x) => x >= 0);
});
const titleFits = async (page, tag, what) => {
  const r = await page.evaluate(() => { const t = document.getElementById('title'); return { over: t.scrollWidth - t.clientWidth, h: t.getBoundingClientRect().height, text: t.innerText }; });
  assert.ok(r.over <= 0, `${tag}: header (${what}) is truncated: ${JSON.stringify(r)}`);
  assert.ok(r.h < 30, `${tag}: header (${what}) wraps: ${JSON.stringify(r)}`);
};
const near = (arr, want, tol, msg) => {
  assert.equal(arr.length, want.length, `${msg}: expected ${want.length} pending beeps, got ${JSON.stringify(arr)}`);
  want.forEach((w, i) => assert.ok(Math.abs(arr[i] - w) <= tol, `${msg}: beep ${i} at ${arr[i]}s, wanted ~${w}s (${JSON.stringify(arr)})`));
};

// Emulate the app going to the background and coming back (same calendar day).
const backgroundAndBack = (page) => page.evaluate(() => {
  const set = (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
  set('hidden'); set('visible');
});
const restSecs = async (page, key) => {
  const t = await card(page, key).locator('.rtime').innerText();
  const m = /(\d+):(\d\d)/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

async function newPage(browser, url, { size, scheme, time, storageState }) {
  const context = await browser.newContext({
    viewport: size, screen: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    colorScheme: scheme, locale: 'th-TH', timezoneId: 'Asia/Bangkok', serviceWorkers: 'allow', storageState,
  });
  await context.grantPermissions(['local-network-access']).catch(() => {});
  await context.addInitScript(AUDIO_STUB);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.clock.install({ time: new Date(time) });
  return { context, page, errors };
}

// Layout assertions run at every state.
async function check(page, label) {
  await page.waitForFunction(() => [...document.images].filter((i) => {
    const r = i.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  }).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 5000 }).catch(() => {});
  const r = await page.evaluate(() => {
    const out = { overflow: document.documentElement.scrollWidth - innerWidth, badImgs: [], small: [] };
    for (const i of document.images) {
      const b = i.getBoundingClientRect();
      if (b.bottom > 0 && b.top < innerHeight && !(i.complete && i.naturalWidth > 0)) out.badImgs.push(i.getAttribute('src'));
    }
    for (const el of document.querySelectorAll('.dot,.alt,.pill,.chip,.step,.presc-btn,.rbtn')) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      if (b.width < 43.9 || b.height < 43.9) out.small.push(`${el.className} ${b.width.toFixed(1)}x${b.height.toFixed(1)}`);
    }
    return out;
  });
  assert.ok(r.overflow <= 0, `${label}: horizontal overflow ${r.overflow}px`);
  assert.deepEqual(r.badImgs, [], `${label}: images not loaded`);
  assert.deepEqual(r.small, [], `${label}: touch targets under 44px`);
}

const card = (page, key) => page.locator(`.card[data-key="${key}"]`);
const headerH = (page) => page.evaluate(() => document.querySelector('.top').offsetHeight);
const scrollCardToTop = (page, key) => page.evaluate((k) => {
  const c = document.querySelector(`.card[data-key="${k}"]`);
  scrollTo(0, c.getBoundingClientRect().top + scrollY - document.querySelector('.top').offsetHeight - 8);
}, key);

// The -/+ buttons must not overlap any text of the prescription or the dot row.
async function stepperGeometry(page, c, tag) {
  const r = await c.evaluate((el) => {
    const boxes = (nodes) => nodes.map((b) => b.getBoundingClientRect());
    const textRects = [];
    const walk = document.createTreeWalker(el.querySelector('.presc-edit'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('.step')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      textRects.push(...rg.getClientRects());
    }
    for (const d of el.querySelectorAll('.dot')) textRects.push(d.getBoundingClientRect());
    const steps = boxes([...el.querySelectorAll('.step')]);
    const hit = [];
    for (const s of steps) for (const t of textRects) {
      if (s.left < t.right - 0.5 && s.right > t.left + 0.5 && s.top < t.bottom - 0.5 && s.bottom > t.top + 0.5) hit.push([s.left, s.top, t.left, t.top]);
    }
    const row = el.querySelector('.presc-edit').getBoundingClientRect();
    return { hit, steps: steps.length, over: steps.some((s) => s.right > row.right + 0.5) || el.querySelector('.presc-btn').scrollWidth > el.querySelector('.presc-btn').clientWidth + 1 };
  });
  assert.equal(r.steps, 2);
  assert.deepEqual(r.hit, [], `${tag}: stepper buttons overlap text`);
  assert.equal(r.over, false, `${tag}: stepper row overflows`);
}


// Rest row: two glyph-only 44x44 buttons, time centred between them, ready text in the same spot.
async function restGeometry(page, key) {
  return card(page, key).evaluate((el) => {
    const row = el.querySelector('.restrow'), time = row.querySelector('.rtime');
    const rg = document.createRange(); rg.selectNodeContents(time);
    const t = rg.getBoundingClientRect(), r = row.getBoundingClientRect();
    const [m, p] = [...row.querySelectorAll('.rbtn')].map((b) => ({ r: b.getBoundingClientRect(), bg: getComputedStyle(b).backgroundColor, vis: getComputedStyle(b).visibility }));
    return {
      cx: t.left + t.width / 2, rowCx: r.left + r.width / 2, top: t.top, w: t.width, left: t.left, right: t.right,
      rowLeft: r.left, rowRight: r.right, btn: [m.r.width, m.r.height, p.r.width, p.r.height], bg: [m.bg, p.bg], vis: [m.vis, p.vis],
      mRight: m.r.right, pLeft: p.r.left, over: time.scrollWidth - time.clientWidth,
      dotsBottom: el.querySelector('.dots').getBoundingClientRect().bottom, rowTop: r.top, fs: parseFloat(getComputedStyle(time).fontSize),
    };
  });
}

// REGRESSION: returning from another app must never move the page (it used to jump to the warm-up card).
async function regression(page, tag) {
  assert.equal(await page.locator('.card.warm .dot.on').count(), 0, 'warm-up must be untapped for this regression');
  await scrollCardToTop(page, 'mon-legs');
  const y = await page.evaluate(() => scrollY);
  assert.ok(y > 300, `${tag}: expected to be scrolled down to Leg Press (scrollY ${y})`);
  await backgroundAndBack(page);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => scrollY), y, `${tag}: returning from the background moved the page`);
}

async function flow(browser, url, size, scheme) {
  const tag = `${scheme}-${size.width}`;
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}${name}-${tag}.png` }); // viewport only
  const { context, page, errors } = await newPage(browser, url, { size, scheme, time: MONDAY });
  let nextState;
  try {
    await page.goto(url);
    await page.waitForSelector('.card', { timeout: 5000 }).catch(() => {});

    // Pre-test smoke check: structure must exist before interacting.
    const counts = { pill: await page.locator('.pill').count(), card: await page.locator('.card').count(), dot: await page.locator('.dot').count() };
    if (counts.pill !== 7 || counts.card < 1 || counts.dot < 1) {
      throw new Error(`SMOKE FAILED (structural, not retrying): ${JSON.stringify(counts)}`);
    }

    // Opens on Monday
    assert.ok((await page.locator('.pill').nth(0).getAttribute('class')).includes('sel'));
    assert.match(await page.locator('#title').innerText(), /วันจันทร์/);
    assert.ok(await page.locator('.pill.today').count() === 0, 'selected day is not also outlined');
    await check(page, `${tag} open`);

    // Every exercise of the plan is its own card: warm-up + 6 on Monday, and no strength card has a swap line
    assert.equal(await page.locator('.card.warm').count(), 1);
    assert.equal(await page.locator('.card:not(.warm)').count(), 8, 'Monday shows 8 exercise cards');
    assert.equal(await page.locator('.card').count(), 9);
    assert.equal(await page.locator('.alt,.alts').count(), 0, 'no swap line on any Monday card');
    // ท่าเสริม label: on Lateral Raise and Calf Raise, not on Chest Press; the name line fits at every width
    assert.equal(await card(page, 'mon-lateral').locator('h2 .extra').innerText(), 'ท่าเสริม');
    assert.match(await card(page, 'mon-lateral').locator('h2').innerText(), /^Lateral Raise\s*ท่าเสริม$/);
    assert.equal(await card(page, 'mon-chest').locator('h2 .extra').count(), 0, 'no label on Chest Press');
    assert.equal(await page.locator('.extra').count(), 2, 'Monday has 2 extras');
    for (const k of ['mon-lateral', 'mon-calf']) {
      const m = await card(page, k).evaluate((c) => {
        const h = c.querySelector('h2'), x = h.querySelector('.extra');
        const hb = h.getBoundingClientRect(), xb = x.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(h).lineHeight) || hb.height;
        return { over: h.scrollWidth - h.clientWidth, right: xb.right - hb.right, lines: Math.round(hb.height / lh), size: parseFloat(getComputedStyle(x).fontSize), nameSize: parseFloat(getComputedStyle(h).fontSize), sameLine: Math.abs(xb.bottom - hb.bottom) < 8 };
      });
      assert.ok(m.over <= 0 && m.right <= 0.5, `${tag}: ${k} name+label overflows ${JSON.stringify(m)}`);
      assert.ok(m.lines <= 1 && m.sameLine, `${tag}: ${k} name+label wraps ${JSON.stringify(m)}`);
      assert.ok(m.size < m.nameSize, `${tag}: label smaller than name`);
    }

    // Header shows the focus before any tap; one editable prescription, everything else plain text
    assert.equal(await page.locator('#title').innerText(), 'วันจันทร์ · อก · ไหล่ · ขาหน้า');
    await titleFits(page, tag, 'focus');
    const chest = () => card(page, 'mon-chest');
    assert.equal(await page.locator('.presc-btn').count(), 1, 'exactly one editable prescription on the page');
    assert.equal(await chest().locator('.presc-btn').innerText(), '3 เซ็ต × 10–12 ครั้ง ✎');
    assert.equal(await card(page, 'mon-dbbench').locator('.presc').innerText(), '3 เซ็ต × 10–12 ครั้ง');
    assert.equal(await card(page, 'mon-dbbench').locator('.presc-btn').count(), 0);
    assert.equal(await page.locator('.card.warm .presc-btn').count(), 0);
    assert.equal(await page.locator('.restrow,.restline').count(), 0, 'no rest row before any tap');
    const pre = await page.evaluate(() => ({ type: window.__rec.type, created: window.__rec.created.length, persist: window.__rec.persist }));
    assert.deepEqual(pre, { type: 'auto', created: 0, persist: 1 }, 'no audio before the first tap; storage.persist asked once on load');
    await check(page, `${tag} open`);

    // First set of Chest Press with the warm-up untouched: instant fill, rest row, ambient audio, 4 beeps, wake lock
    const y00 = await page.evaluate(() => scrollY);
    await chest().locator('.dot').nth(0).click();
    assert.equal(await chest().locator('.dot.on').count(), 1);
    assert.ok((await chest().locator('.dot').nth(1).getAttribute('class')).includes('next'));
    assert.equal(await page.evaluate(() => scrollY), y00, 'a non-final tap does not scroll');
    const aud = await page.evaluate(() => ({ type: window.__rec.type, created: [...window.__rec.created], wake: { ...window.__rec.wake } }));
    assert.equal(aud.type, 'ambient', 'audioSession.type is ambient after the first tap');
    assert.deepEqual(aud.created, ['ambient'], 'AudioContext created once, after the session type was set');
    assert.equal(aud.wake.active, 1, 'screen wake lock held while counting down');
    near(await pending(page), [87, 88, 89, 90], 0.3, `${tag} beeps after set 1`);
    assert.equal(await page.locator('.restrow').count(), 1, 'exactly one rest row on the page');
    assert.equal(await chest().locator('.restrow').count(), 1);
    assert.match(await chest().locator('.rtime').innerText(), /^พัก 1:(30|29|28)$/);
    assert.equal(await card(page, 'mon-shoulder').locator('.restrow').count(), 0);
    assert.equal(await page.locator('.card.warm .restrow').count(), 0);
    assert.match(await page.locator('#title').innerText(), /^วันจันทร์ · 0\/8 ท่า · <1 นาที$/);
    await regression(page, tag);
    assert.equal(await chest().locator('.restrow').count(), 1, 'rest row survives the background round trip');
    near(await pending(page), await expectedBeeps(page), 0.25, `${tag} beeps after returning (rescheduled, not stacked)`);

    // Cold reload lands on the last-tapped unfinished card (not the untapped warm-up), 8 px below the header
    await page.reload();
    await page.waitForSelector('.card');
    assert.equal(await page.locator('.card.warm .dot.on').count(), 0);
    assert.equal(await chest().locator('.dot.on').count(), 1);
    {
      const top = await chest().evaluate((c) => c.getBoundingClientRect().top);
      const hh = await headerH(page);
      assert.ok(Math.abs(top - (hh + 8)) <= 1.5, `${tag}: resume card top ${top} should sit 8px below header ${hh}`);
    }
    assert.equal(await chest().locator('.restrow').count(), 1, 'countdown continues after a reload');
    await check(page, `${tag} reloaded`);
    await shot(page, 'mon-mid');

    // Rest countdown: 1:30 -> 1:00 after 30 s, + gives +15 s and persists, last 3 s accent, ready text in the same spot
    const g0 = await restGeometry(page, 'mon-chest');
    assert.deepEqual(g0.btn, [44, 44, 44, 44], 'rest buttons are 44x44');
    assert.deepEqual(g0.bg, ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'], 'rest buttons have no fill');
    assert.ok(Math.abs(g0.cx - g0.rowCx) <= 1.5, `${tag}: countdown not centred (${g0.cx} vs ${g0.rowCx})`);
    assert.ok(g0.left > g0.mRight && g0.right < g0.pLeft && g0.over <= 0, `${tag}: countdown overlaps its buttons`);
    assert.ok(g0.rowTop >= g0.dotsBottom, 'rest row sits under the dots');
    assert.ok(g0.fs >= 21 && g0.fs <= 23, 'time is ~22px');
    assert.equal(await page.locator('.rtime').evaluate((e) => getComputedStyle(e).fontVariantNumeric), 'tabular-nums');
    await check(page, `${tag} rest-running`);
    await shot(page, 'rest-running');
    const s0 = await restSecs(page, 'mon-chest');
    assert.ok(s0 >= 80 && s0 <= 90, `${tag}: countdown at ${s0}s`);
    await page.clock.fastForward(30000);
    await page.waitForFunction((want) => /พัก (\d+):(\d\d)/.test(document.querySelector('.rtime').textContent) && (() => { const m = /(\d+):(\d\d)/.exec(document.querySelector('.rtime').textContent); return Number(m[1]) * 60 + Number(m[2]) <= want; })(), s0 - 29, { timeout: 4000 });
    const s1 = await restSecs(page, 'mon-chest');
    assert.ok(Math.abs(s0 - s1 - 30) <= 3 && s1 >= 52 && s1 <= 61, `${tag}: 30 s later the countdown shows ${s1}s (was ${s0}s)`);
    assert.equal((await pending(page)).length, 0, 'after a reload audio stays locked until the first tap');
    // A tap anywhere (here: the header text, not a control) unlocks audio and re-plans the running countdown.
    await page.locator('#title').click();
    await page.waitForFunction(() => window.__rec.pending().length === 4, null, { timeout: 2000 }).catch(() => {});
    near(await pending(page), await expectedBeeps(page), 0.25, `${tag} beeps after a tap anywhere following a cold start`);
    const plus = chest().locator('.rbtn[data-d="1"]');
    await plus.click();
    const s2 = await restSecs(page, 'mon-chest');
    assert.ok(Math.abs(s2 - (s1 + 15)) <= 2, `${tag}: + adds 15 s (${s1} -> ${s2})`);
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('gymday.v1')).restSec)), 105);
    const pend = await pending(page);
    assert.equal(pend.length, 4, `${tag}: + reschedules, still exactly 4 pending (${JSON.stringify(pend)})`);
    near(pend, await expectedBeeps(page), 0.25, `${tag} beeps after +`);
    await page.reload();
    await page.waitForSelector('.card');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gymday.v1')).restSec), 105, 'rest time persists after reload');
    assert.ok(await restSecs(page, 'mon-chest') > 60, 'rest row after reload uses the saved rest time');
    // last 3 seconds: accent
    const s3 = await restSecs(page, 'mon-chest');
    const gRun = await restGeometry(page, 'mon-chest');
    assert.equal(await chest().locator('.rtime.warn').count(), 0);
    await page.clock.fastForward((s3 - 2) * 1000);
    await page.waitForSelector('.card[data-key="mon-chest"] .rtime.warn', { timeout: 3000 });
    assert.match(await chest().locator('.rtime').innerText(), /^พัก 0:0[123]$/);
    const warmColor = await chest().locator('.rtime').evaluate((e) => getComputedStyle(e).color);
    const accent = await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--accent)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    assert.equal(warmColor, accent, 'last 3 s time is accent coloured');
    // ready: text replaces the countdown in the same place, - + hidden, next dot pulses
    await page.clock.fastForward(3000);
    await page.waitForSelector('.card[data-key="mon-chest"] .restrow.ready', { timeout: 3000 });
    assert.equal(await chest().locator('.rtime').innerText(), 'ไปเซ็ต 2 ได้เลย');
    const gReady = await restGeometry(page, 'mon-chest');
    assert.deepEqual(gReady.vis, ['hidden', 'hidden'], 'rest buttons hidden when ready');
    assert.ok(Math.abs(gReady.cx - gRun.cx) <= 1.5 && Math.abs(gReady.top - gRun.top) <= 1.5, `${tag}: ready text jumped ${JSON.stringify([gRun.cx, gRun.top, gReady.cx, gReady.top])}`);
    assert.ok(gReady.left >= gReady.rowLeft - 0.5 && gReady.right <= gReady.rowRight + 0.5 && gReady.over <= 0, `${tag}: ready text overflows the row`);
    assert.equal(await chest().locator('.dot.pulse').count(), 1);
    assert.ok((await chest().locator('.dot').nth(1).getAttribute('class')).includes('pulse'), 'the next dot pulses');
    assert.equal((await pending(page)).length, 0, 'no beeps pending once ready');
    assert.equal(await page.evaluate(() => window.__rec.wake.active), 0, 'wake lock released when the countdown ends');
    await check(page, `${tag} rest-ready`);
    await shot(page, 'rest-ready');

    // Undo cancels the beeps and the row; a new set schedules exactly 4 again; rest - reschedules without stacking
    await chest().locator('.dot').nth(0).click();
    assert.equal(await chest().locator('.dot.on').count(), 0);
    assert.equal(await page.locator('.restrow').count(), 0, 'undo removes the rest row');
    assert.equal((await pending(page)).length, 0, 'undo cancels scheduled beeps');
    assert.equal(await page.evaluate(() => window.__rec.wake.active), 0);
    await chest().locator('.dot').nth(0).click();
    assert.equal(await chest().locator('.dot.on').count(), 1);
    near(await pending(page), await expectedBeeps(page), 0.25, `${tag} beeps after re-tap`);
    assert.equal((await pending(page)).length, 4);
    assert.equal(await page.evaluate(() => window.__rec.wake.active), 1, 'wake lock held again');
    await chest().locator('.rbtn[data-d="-1"]').click();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gymday.v1')).restSec), 90);
    assert.equal((await pending(page)).length, 4, 'rest - leaves exactly 4 pending beeps');
    near(await pending(page), await expectedBeeps(page), 0.25, `${tag} beeps after -`);
    assert.ok(await restSecs(page, 'mon-chest') <= 90);
    assert.equal(await page.evaluate(() => window.__rec.wake.active), 1, 'a single wake lock');
    // Peeking at another day during a rest must not cancel the countdown beeps or the wake lock.
    await page.locator('.pill[data-day="3"]').click();
    assert.equal((await pending(page)).length, 4, `${tag}: beeps survive viewing another day`);
    assert.equal(await page.evaluate(() => window.__rec.wake.active), 1, 'wake lock kept while viewing another day');
    await page.locator('.pill[data-day="1"]').click();
    assert.equal((await pending(page)).length, 4, `${tag}: still exactly 4 beeps after coming back`);

    // Offline: wait for SW, go offline, reload
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 5000 }).catch(async () => { await page.reload(); });
    const cached = await page.evaluate(async () => (await (await caches.open('gymday-v5')).keys()).length);
    assert.ok(cached >= buildAssets().length - 1, `precache populated (${cached})`);
    await context.setOffline(true);
    try {
      await page.reload();
      await page.waitForSelector('.card', { timeout: 5000 });
      assert.ok(await page.locator('.card').count() > 1, 'offline render');
      await check(page, `${tag} offline`);
      assert.equal(await chest().locator('h2').innerText(), 'Chest Press');
    } finally {
      await context.setOffline(false);
    }

    // Spacing: prescription-to-dots gap equal with and without a swap line
    const gap = (c) => c.evaluate((el) => {
      const p = el.querySelector('.presc-btn, .presc').getBoundingClientRect();
      return el.querySelector('.dots').getBoundingClientRect().top - p.bottom;
    });
    const gChest = await gap(chest()), gShoulder = await gap(card(page, 'mon-shoulder')), gPlank = await gap(card(page, 'mon-plank'));
    assert.ok(Math.abs(gChest - gShoulder) <= 2 && Math.abs(gChest - gPlank) <= 2, `${tag}: presc-to-dots gap differs across strength cards ${gChest}/${gShoulder}/${gPlank}`);

    // Tight text block: name and prescription read as one block; tap areas may overlap by <= 12px
    const block = (c) => c.evaluate((el) => {
      const rr = (node) => { const rg = document.createRange(); rg.selectNodeContents(node); const r = rg.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
      const txt = (root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim()) return n; };
      const name = rr(el.querySelector('h2'));
      const altEl = el.querySelector('.alt');
      const alt = altEl && rr(txt(altEl));
      const pEl = el.querySelector('.presc-btn, .presc');
      const presc = rr(txt(pEl));
      const boxes = [altEl, pEl, ...el.querySelectorAll('.dot')].filter(Boolean).map((b) => b.getBoundingClientRect());
      let overlap = 0;
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.left < b.right && b.left < a.right) overlap = Math.max(overlap, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      }
      return { nameSwap: alt && alt.top - name.bottom, swapPresc: alt && presc.top - alt.bottom, namePresc: presc.top - name.bottom, overlap };
    });
    const bChest = await block(chest()), bShoulder = await block(card(page, 'mon-shoulder'));
    for (const [lbl, g] of [['chest name-presc', bChest.namePresc], ['shoulder name-presc', bShoulder.namePresc]]) {
      assert.ok(g >= -1 && g <= 16, `${tag}: ${lbl} gap ${g} looks wrong ${JSON.stringify([bChest, bShoulder])}`);
    }
    assert.ok(Math.abs(bChest.namePresc - bShoulder.namePresc) <= 2, `${tag}: name-presc gap differs ${bChest.namePresc} vs ${bShoulder.namePresc}`);
    assert.ok(bChest.overlap <= 12 && bShoulder.overlap <= 12, `${tag}: tap targets overlap ${bChest.overlap}/${bShoulder.overlap}px`);

    // Day-strip letter stays vertically centred in its pill, with or without the check
    const letterY = (i) => page.locator('.pill').nth(i).evaluate((p) => {
      const rg = document.createRange(); rg.selectNodeContents(p.querySelector('span')); const r = rg.getBoundingClientRect(); const pr = p.getBoundingClientRect();
      return { letter: r.top + r.height / 2, pill: pr.top + pr.height / 2 };
    });
    const l1 = await letterY(1);
    assert.ok(Math.abs(l1.letter - l1.pill) <= 2, `${tag}: letter ${l1.letter} vs pill centre ${l1.pill}`);
    const letter0Before = await letterY(0);
    assert.ok(Math.abs(letter0Before.letter - letter0Before.pill) <= 2, `${tag}: selected pill letter centred`);

    // How-to
    await scrollCardToTop(page, 'mon-chest');
    assert.equal(await page.locator('.cues').count(), 0);
    await chest().locator('.chip').click();
    assert.equal(await page.locator('.cues').count(), 1);
    const frames = chest().locator('.ph .pair img');
    assert.equal(await frames.count(), 2);
    assert.equal(await chest().locator('.ph > img').count(), 0, 'pair replaces the main photo');
    assert.match(await chest().locator('.ph figcaption').allInnerTexts().then((a) => a.join('|')), /เริ่ม\|จบ/);
    assert.match(await frames.nth(0).getAttribute('src'), /Leverage_Chest_Press_0/);
    assert.match(await frames.nth(1).getAttribute('src'), /Leverage_Chest_Press_1/);
    assert.ok(await chest().locator('.cues li').count() >= 3);
    assert.equal(await chest().locator('.chip').innerText(), '✕ ปิด');
    // order: photo, cues, then the name
    const ys = await chest().evaluate((c) => ['.ph', '.cues', 'h2', '.dots'].map((q) => c.querySelector(q).getBoundingClientRect().top));
    assert.ok(ys[0] < ys[1] && ys[1] < ys[2] && ys[2] < ys[3], `howto order photo/cues/name/dots ${ys}`);
    // the dot row stays in the viewport without scrolling after opening
    const dotsBottom = await chest().locator('.dots').evaluate((d) => d.getBoundingClientRect().bottom);
    const vh = await page.evaluate(() => innerHeight);
    assert.ok(dotsBottom <= vh, `${tag}: dot row bottom ${dotsBottom} within viewport ${vh} with how-to open`);
    await check(page, `${tag} howto`);
    await shot(page, 'howto');
    await chest().locator('.chip').click();
    assert.equal(await page.locator('.howto,.cues').count(), 0);
    assert.equal(await chest().locator('.chip').innerText(), 'ⓘ วิธีทำ');
    await chest().locator('.chip').click();
    // one panel at a time; tapping the photo toggles
    await card(page, 'mon-shoulder').locator('.chip').click();
    assert.equal(await page.locator('.cues').count(), 1);
    assert.equal(await chest().locator('.cues').count(), 0);
    assert.equal(await chest().locator('.chip').innerText(), 'ⓘ วิธีทำ');
    await card(page, 'mon-shoulder').locator('.ph img').first().click();
    assert.equal(await page.locator('.cues').count(), 0);
    // dots of other cards do not move when a panel opens below them
    const y0 = await card(page, 'mon-chest').locator('.dot').first().evaluate((d) => d.getBoundingClientRect().top);
    await card(page, 'mon-shoulder').locator('.chip').click();
    const y1 = await card(page, 'mon-chest').locator('.dot').first().evaluate((d) => d.getBoundingClientRect().top);
    assert.equal(y0, y1, 'cards above the panel do not shift');
    await card(page, 'mon-shoulder').locator('.chip').click();

    // Global set count: the editor lives on the current card only; the count applies to every strength card
    const strength = () => page.locator('.card:not(.warm)');
    const allDots = async (n, msg) => {
      for (const c of await strength().all()) assert.equal(await c.locator('.dot').count(), n, `${tag}: ${msg}`);
    };
    await scrollCardToTop(page, 'mon-chest');
    assert.equal(await page.locator('.presc-btn').count(), 1);
    await chest().locator('.presc-btn').click();
    assert.equal(await page.locator('.presc-edit').count(), 1, 'one editor on the page');
    assert.equal(await chest().locator('.presc-edit').count(), 1, 'editor is on the current card');
    assert.equal(await chest().locator('.snum').innerText(), '3');
    assert.equal(await chest().locator('.presc-btn').innerText(), 'เซ็ต ทุกท่า ✓');
    assert.equal(await page.locator('.presc-btn').count(), 1);
    assert.equal(await chest().locator('.restrow.editing').count(), 1, 'rest row is in editing mode on the same card');
    {
      const g = await restGeometry(page, 'mon-chest');
      assert.deepEqual(g.vis, ['hidden', 'hidden'], 'rest - + hidden while the set editor is open');
      assert.match(await chest().locator('.rtime').innerText(), /^พัก /, 'rest time stays visible');
    }
    await stepperGeometry(page, chest(), tag);
    await chest().locator('.step[data-d="1"]').click();
    assert.equal(await chest().locator('.snum').innerText(), '4');
    await allDots(4, 'every strength card shows 4 dots');
    for (const c of await strength().all()) {
      if (await c.getAttribute('data-key') === 'mon-chest') continue;
      assert.equal(await c.locator('.presc').innerText(), '4 เซ็ต × ' + (await c.locator('.presc').innerText()).split('× ')[1]);
    }
    assert.equal(await card(page, 'mon-lateral').locator('.presc').innerText(), '4 เซ็ต × 12–15 ครั้ง');
    assert.equal(await page.locator('.card.warm .dot').count(), 1, 'warm-up unchanged');
    assert.equal(await page.locator('.card.warm .presc').innerText(), (await import('../data.js')).WARMUP.text, 'warm-up text unchanged');
    assert.equal(await page.locator('.presc-edit').count(), 1);
    await stepperGeometry(page, chest(), tag);
    await titleFits(page, tag, 'after set change');
    await check(page, `${tag} sets-edit`);
    await shot(page, 'sets-edit');
    await chest().locator('.presc-btn').click(); // the check closes the editor
    assert.equal(await page.locator('.presc-edit').count(), 0);
    assert.equal(await chest().locator('.presc-btn').innerText(), '4 เซ็ต × 10–12 ครั้ง ✎');
    assert.equal(await page.locator('.presc-btn').count(), 1);
    await page.reload();
    await page.waitForSelector('.card');
    await allDots(4, 'set count persists across reload');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gymday.v1')).setCount), 4);
    // 5 sets: one row of 44px dots at every width, + disabled at the max
    await chest().locator('.presc-btn').click();
    await chest().locator('.step[data-d="1"]').click();
    assert.equal(await chest().locator('.snum').innerText(), '5');
    assert.equal(await chest().locator('.step[data-d="1"]').isDisabled(), true, '+ disabled at 5');
    await allDots(5, 'every strength card shows 5 dots');
    for (const c of await strength().all()) {
      const m = await c.evaluate((el) => {
        const ds = [...el.querySelectorAll('.dot')].map((d) => d.getBoundingClientRect());
        return { tops: ds.map((d) => d.top), w: ds[0].width, last: ds[ds.length - 1].right, card: el.getBoundingClientRect().right, many: el.querySelector('.dots').classList.contains('many') };
      });
      assert.ok(m.many && m.w === 44, `${tag}: 5 dots use the compact size`);
      assert.ok(m.tops.every((t) => Math.abs(t - m.tops[0]) < 0.5), `${tag}: 5 dots on one row ${JSON.stringify(m.tops)}`);
      assert.ok(m.last <= m.card - 12, `${tag}: 5th dot inside the card`);
    }
    await check(page, `${tag} five-sets`);
    // back to 4 then 3: progress above the new count is capped and the card finishes
    await chest().locator('.step[data-d="-1"]').click();
    await chest().locator('.step[data-d="-1"]').click();
    await chest().locator('.step[data-d="1"]').click(); // 4
    await chest().locator('.presc-btn').click();
    for (let i = 0; i < 3; i++) await chest().locator('.dot:not(.on)').first().click();
    assert.equal(await chest().locator('.dot.on').count(), 4);
    assert.ok((await chest().getAttribute('class')).includes('fin'), '4 of 4 finishes the card');
    await page.locator('.presc-btn').click(); // editor opens on the new current card
    assert.equal(await card(page, 'mon-dbbench').locator('.snum').innerText(), '4');
    await card(page, 'mon-dbbench').locator('.step[data-d="-1"]').click();
    assert.equal(await page.locator('.presc-edit').count(), 1);
    assert.equal(await chest().locator('.dot').count(), 3);
    assert.equal(await chest().locator('.dot.on').count(), 3, 'lowering to 3 caps progress');
    assert.ok((await chest().getAttribute('class')).includes('fin'), 'a capped card is finished');
    assert.equal(await card(page, 'mon-dbbench').locator('.presc-edit').count(), 1, 'the editor moved to the new current card');
    await allDots(3, 'back to 3 dots everywhere');
    await card(page, 'mon-dbbench').locator('.presc-btn').click();
    assert.equal(await page.locator('.presc-edit').count(), 0);
    assert.equal(await page.locator('.presc-btn').count(), 1);
    assert.equal(await card(page, 'mon-dbbench').locator('.presc-btn').innerText(), '3 เซ็ต × 10–12 ครั้ง ✎');

    // Finishing a card moves the countdown to the next card and scrolls it just below the header; undo and non-final taps never scroll
    const db = () => card(page, 'mon-dbbench');
    await scrollCardToTop(page, 'mon-dbbench');
    const sy = await page.evaluate(() => scrollY);
    await db().locator('.dot:not(.on)').first().click();
    assert.equal(await page.evaluate(() => scrollY), sy, 'set 1 does not scroll');
    assert.equal(await db().locator('.restrow').count(), 1);
    assert.match(await db().locator('.rtime').innerText(), /^พัก [01]:\d\d$/);
    await db().locator('.dot:not(.on)').first().click();
    assert.equal(await page.evaluate(() => scrollY), sy, 'set 2 does not scroll');
    await db().locator('.dot').nth(0).click(); // undo
    assert.equal(await db().locator('.dot.on').count(), 1);
    assert.equal(await page.evaluate(() => scrollY), sy, 'undo never scrolls');
    await db().locator('.dot:not(.on)').first().click();
    assert.match(await page.locator('#title').innerText(), /^วันจันทร์ · 1\/8 ท่า · (<1|\d+) นาที$/);
    near(await pending(page), await expectedBeeps(page), 0.25, `${tag} beeps before the final set`);
    await db().locator('.dot:not(.on)').first().click(); // final set
    assert.ok((await db().getAttribute('class')).includes('fin'));
    assert.match(await page.locator('#title').innerText(), /^วันจันทร์ · 2\/8 ท่า · (<1|\d+) นาที$/);
    await page.waitForFunction(() => {
      const t = document.querySelector('.card[data-key="mon-shoulder"]').getBoundingClientRect().top;
      const h = document.querySelector('.top').offsetHeight;
      return Math.abs(t - (h + 8)) <= 1.5;
    }, null, { timeout: 4000 });
    assert.equal(await page.locator('.restrow').count(), 1);
    assert.equal(await card(page, 'mon-shoulder').locator('.restrow').count(), 1, 'countdown moved to the next card');
    assert.equal(await db().locator('.restrow').count(), 0);
    assert.match(await card(page, 'mon-shoulder').locator('.rtime').innerText(), /^พัก [01]:\d\d$/);
    assert.equal(await db().locator('.chip').count(), 0, 'no how-to chip on a finished card');
    assert.equal(await card(page, 'mon-shoulder').locator('.presc-btn').count(), 1, 'editor button moved with the current card');
    assert.match(await card(page, 'mon-shoulder').locator('.dot').first().getAttribute('class'), /\bnext\b/, 'the card the countdown moved to rings its first dot');
    assert.equal(await card(page, 'mon-legs').locator('.dot.next').count(), 0, 'cards not yet current have no ring');
    near(await pending(page), await expectedBeeps(page), 0.25, `${tag} beeps follow the card that finished`);
    await check(page, `${tag} rest-moved`);
    await shot(page, 'rest-moved');
    // dots do not move when the rest row appears under them
    const sdy0 = await card(page, 'mon-shoulder').locator('.dot').first().evaluate((d) => d.getBoundingClientRect().top);
    await card(page, 'mon-shoulder').locator('.dot').first().click();
    const sdy1 = await card(page, 'mon-shoulder').locator('.dot').first().evaluate((d) => d.getBoundingClientRect().top);
    assert.equal(sdy0, sdy1, 'dots do not move when the rest row updates');
    // Finish the whole day
    for (let guard = 0; guard < 60 && await page.locator('.card:not(.fin)').count(); guard++) {
      await page.locator('.card:not(.fin) .dot:not(.on)').first().click();
    }
    assert.equal(await page.locator('.card:not(.fin)').count(), 0);
    assert.match(await page.locator('#title').innerText(), /^วันจันทร์ · เสร็จ 8 ท่า · (<1|\d+) นาที ✓$/);
    await titleFits(page, tag, 'finished Monday');
    assert.equal(await page.locator('.restrow').count(), 0, 'no rest row once the day is done');
    assert.equal(await page.locator('#title .finished').count(), 1, 'finished summary drawn in the primary text colour');
    const col = await page.evaluate(() => ({ fin: getComputedStyle(document.querySelector('#title .finished')).color, text: getComputedStyle(document.body).color, muted: getComputedStyle(document.querySelector('.tips h3') || document.body).color }));
    assert.equal(col.fin, col.text, `${tag}: finished summary uses the text colour ${JSON.stringify(col)}`);
    assert.notEqual(col.fin, col.muted, `${tag}: finished summary is not muted`);
    assert.equal((await pending(page)).length, 0);
    assert.equal(await page.evaluate(() => window.__rec.wake.active), 0, 'wake lock released when the day is done');
    assert.equal(await page.locator('.pill').nth(0).locator('.mark.off').count(), 0, 'check mark under จ');
    const letter0After = await letterY(0);
    assert.ok(Math.abs(letter0After.letter - letter0Before.letter) < 0.5, `${tag}: letter moved when the check appeared`);
    assert.ok(Math.abs(letter0After.letter - letter0After.pill) <= 2, `${tag}: letter centred with the check showing`);
    assert.equal(await page.locator('.pill').nth(1).locator('.mark.off').count(), 1);
    assert.equal(await page.locator('.alt').count(), 0, 'no swap line on a finished Monday');
    assert.ok(await page.locator('.card.fin').count() === await page.locator('.card').count());
    await page.evaluate(() => scrollTo(0, 0));
    await check(page, `${tag} done`);
    await shot(page, 'done-summary');

    await page.reload();
    await page.waitForSelector('.card');
    assert.match(await page.locator('#title').innerText(), /^วันจันทร์ · เสร็จ 8 ท่า · (<1|\d+) นาที ✓$/);
    assert.equal(await page.evaluate(() => scrollY), 0, 'all done: no scroll');
    assert.equal(await page.locator('.card.fin').count(), await page.locator('.card').count());
    await check(page, `${tag} done-reloaded`);

    // Tuesday: rest day
    await page.locator('.pill').nth(1).click();
    assert.equal(await page.locator('.dot').count(), 0);
    assert.equal(await page.locator('.card').count(), 0);
    const bodyText = await page.locator('main').innerText();
    assert.ok(bodyText.includes(PLAN[2].rest) && bodyText.includes(REST_TIP));
    assert.equal(await page.locator('#title').innerText(), 'วันอังคาร · วันพัก');
    assert.ok((await page.locator('.pill').nth(0).getAttribute('class')).includes('today'), 'today pill outlined');
    assert.ok((await page.locator('.pill').nth(1).getAttribute('class')).includes('sel'));
    await check(page, `${tag} tuesday`);
    await shot(page, 'tue-rest');

    // Wednesday: 7 exercise cards + warm-up, none with a swap line
    await page.locator('.pill').nth(2).click();
    assert.equal(await page.locator('.card.warm').count(), 1);
    assert.equal(await page.locator('.card:not(.warm)').count(), 8, 'Wednesday shows 8 exercise cards');
    assert.equal(await page.locator('.alt,.alts').count(), 0, 'no swap line on any Wednesday card');
    assert.match(await card(page, 'wed-dbrow').locator('.presc-btn, .presc').innerText(), /^3 เซ็ต × 10–12 ครั้ง\/ข้าง( ✎)?$/);
    assert.equal(await page.locator('.presc-btn').count(), 1, 'one editable prescription on Wednesday');
    await check(page, `${tag} wednesday`);

    // Friday: 8 strength cards + one cardio card with a 3-option swap line; day switch scrolls to first unfinished card
    await page.locator('.pill').nth(4).click();
    assert.equal(await page.locator('.card').count(), PLAN[5].exercises.length + 1);
    assert.equal(await page.locator('.card:not(.warm)').count(), 9, 'Friday shows 9 exercise cards (8 + cardio)');
    assert.equal(await page.locator('.alts').count(), 1, 'only the cardio card has a swap line');
    assert.equal(await page.locator('.card:not([data-key="fri-cardio"]) .alt').count(), 0, 'no strength card has a swap line');
    assert.equal(await card(page, 'fri-overhead').locator('h2 .extra').count(), 1);
    const ov = await card(page, 'fri-overhead').evaluate((c) => { const h = c.querySelector('h2'); return { over: h.scrollWidth - h.clientWidth, lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)) }; });
    assert.ok(ov.over <= 0 && ov.lines <= 2, `${tag}: long name + label ${JSON.stringify(ov)}`);
    assert.match(await card(page, 'fri-overhead').locator('.presc-btn, .presc').innerText(), /^3 เซ็ต × 12 ครั้ง( ✎)?$/, 'global count applies to Friday extras');
    assert.match(await card(page, 'fri-lunge').locator('.presc-btn, .presc').innerText(), /^3 เซ็ต × 12 ครั้ง\/ข้าง( ✎)?$/);
    assert.equal(await page.locator('.presc-btn').count(), 1, 'one editable prescription on Friday');
    const wt = await page.locator('.card.warm').evaluate((c) => c.getBoundingClientRect().top);
    const hh2 = await headerH(page);
    assert.ok(wt >= hh2 && wt <= hh2 + 12, `${tag}: friday first card below header (${wt} vs ${hh2})`);
    const cardio = card(page, 'fri-cardio');
    assert.equal(await cardio.locator('.alt').count(), 2);
    assert.equal(await cardio.locator('.dot.single').count(), 1);
    assert.equal(await cardio.locator('.dot').innerText(), '');
    assert.equal(await cardio.locator('.restrow').count(), 0);
    assert.equal(await cardio.locator('.presc-btn,.pen').count(), 0, 'no pencil / stepper on cardio');
    assert.equal(await cardio.locator('.presc').innerText(), '15–20 นาที');
    // spacing: cardio (with swap line) vs a strength card
    assert.ok(Math.abs(await gap(cardio) - await gap(card(page, 'fri-incline'))) <= 4, `${tag}: presc-to-dots gap cardio vs strength`);
    const bCardio = await block(cardio), bIncline = await block(card(page, 'fri-incline'));
    for (const [lbl, g] of [['name-swap', bCardio.nameSwap], ['swap-presc', bCardio.swapPresc], ['name-presc', bIncline.namePresc]]) {
      assert.ok(g >= -1 && g <= 16, `${tag}: cardio ${lbl} gap ${g} looks wrong ${JSON.stringify([bCardio, bIncline])}`);
    }
    assert.ok(Math.abs(bCardio.nameSwap - bCardio.swapPresc) <= 4 && Math.abs(bCardio.nameSwap - bIncline.namePresc) <= 4 && Math.abs(bCardio.swapPresc - bIncline.namePresc) <= 4,
      `${tag}: cardio text block gaps uneven ${JSON.stringify([bCardio.nameSwap, bCardio.swapPresc, bIncline.namePresc])}`);
    assert.ok(bCardio.overlap <= 12, `${tag}: cardio tap targets overlap ${bCardio.overlap}px`);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    assert.equal(await page.locator('.tips li').count(), 3);
    await check(page, `${tag} friday`);
    await shot(page, 'fri-cardio');
    assert.equal(await page.locator('.restrow').count(), 0, 'no rest row on Friday before a tap');
    // a non-final tap never scrolls the page (checked mid-page so bottom clamping cannot interfere)
    await scrollCardToTop(page, 'fri-incline');
    const sy2 = await page.evaluate(() => scrollY);
    await card(page, 'fri-incline').locator('.dot').first().click();
    assert.equal(await page.evaluate(() => scrollY), sy2, 'non-final tap never scrolls');
    await card(page, 'fri-incline').locator('.dot').first().click();
    await cardio.locator('.dot').click();
    assert.equal(await cardio.locator('.dot.on').count(), 1);
    assert.equal(await cardio.locator('.alt').count(), 0, 'swap line hidden on a finished cardio card');
    await cardio.locator('.dot').click();
    assert.equal(await cardio.locator('.alt').count(), 2);

    // Cardio swap: Treadmill -> Bike, keeps the card, persists after reload
    await scrollCardToTop(page, 'fri-cardio');
    assert.equal(await cardio.locator('h2').innerText(), 'Treadmill');
    await cardio.locator('.alt', { hasText: 'Bike' }).click();
    assert.equal(await cardio.locator('h2').innerText(), 'Bike');
    assert.match(await cardio.locator('.ph img').getAttribute('src'), /Bicycling_Stationary_0/);
    assert.equal(await cardio.locator('.alt').count(), 2);
    assert.equal(await cardio.locator('.alt', { hasText: 'Treadmill' }).count(), 1, 'old choice is offered as the alternative');
    assert.equal(await cardio.locator('.presc').innerText(), '15–20 นาที');
    await check(page, `${tag} cardio-swapped`);
    await page.reload();
    await page.waitForSelector('.card');
    await page.locator('.pill').nth(4).click();
    assert.equal(await cardio.locator('h2').innerText(), 'Bike', 'cardio swap persists after reload');
    await check(page, `${tag} cardio-reloaded`);

    nextState = await context.storageState();
    assert.deepEqual(errors, [], `${tag} console errors`);
  } finally {
    await context.close();
  }

  // Next Monday: progress cleared, cardio swap kept
  const next = await newPage(browser, url, { size, scheme, time: NEXT_MONDAY, storageState: nextState });
  try {
    await next.page.goto(url);
    await next.page.waitForSelector('.card');
    assert.equal(await next.page.locator('.dot.on').count(), 0, 'week rollover cleared progress');
    assert.doesNotMatch(await next.page.locator('#title').innerText(), /เสร็จแล้ว/);
    assert.equal(await next.page.locator('.pill .mark:not(.off)').count(), 0);
    assert.equal(await card(next.page, 'mon-chest').locator('h2').innerText(), 'Chest Press');
    await next.page.locator('.pill').nth(4).click();
    assert.equal(await card(next.page, 'fri-cardio').locator('h2').innerText(), 'Bike', 'cardio swap survives rollover');
    await next.page.locator('.pill').nth(0).click();
    const st = await next.page.evaluate(() => JSON.parse(localStorage.getItem('gymday.v1')));
    assert.equal(st.week, '2026-12-14');
    assert.deepEqual(st.done, {});
    await check(next.page, `${tag} next-week`);
    // Stale saved swaps (unknown key, index out of range) never break rendering
    await next.page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('gymday.v1'));
      st.swap = { 'mon-chest': 1, 'mon-legs': 1, 'wed-row': 2, ghost: 0, 'fri-cardio': 2 };
      localStorage.setItem('gymday.v1', JSON.stringify(st));
    });
    await next.page.reload();
    await next.page.waitForSelector('.card');
    assert.equal(await card(next.page, 'mon-chest').locator('h2').innerText(), 'Chest Press');
    assert.equal(await card(next.page, 'mon-legs').locator('h2').innerText(), 'Leg Press');
    assert.equal(await next.page.locator('.card:not(.warm)').count(), 8);
    assert.deepEqual(await next.page.evaluate(() => JSON.parse(localStorage.getItem('gymday.v1')).swap), { 'fri-cardio': 2 }, 'stale swaps dropped on load');
    await next.page.locator('.pill').nth(4).click();
    assert.equal(await card(next.page, 'fri-cardio').locator('h2').innerText(), 'Elliptical');
    await check(next.page, `${tag} stale-swap`);
    // Longest headers fit one line: finished Wednesday/Friday with a 1 h 59 min session, and Thursday's rest day
    for (const d of [3, 5]) {
      const keys = [`warmup-${d}`, ...PLAN[d].exercises.map((e) => e.key)];
      await next.page.evaluate(({ d, keys }) => {
        const st = JSON.parse(localStorage.getItem('gymday.v1'));
        for (const k of keys) st.done[k] = 5;
        st.time = { ...st.time, [d]: { start: 0, end: 119 * 60000 } };
        localStorage.setItem('gymday.v1', JSON.stringify(st));
      }, { d, keys });
    }
    await next.page.reload();
    await next.page.waitForSelector('.card');
    for (const [idx, re] of [[2, /^วันพุธ · เสร็จ 8 ท่า · 1 ชม\. 59 นาที ✓$/], [4, /^วันศุกร์ · เสร็จ 9 ท่า · 1 ชม\. 59 นาที ✓$/], [3, /^วันพฤหัสบดี · วันพัก$/]]) {
      await next.page.locator('.pill').nth(idx).click();
      assert.match(await next.page.locator('#title').innerText(), re);
      await titleFits(next.page, tag, `day ${idx}`);
    }
    await check(next.page, `${tag} long-headers`);
    // Calendar day changes while the app is backgrounded: returning jumps to today
    await next.page.locator('.pill').nth(2).click();
    assert.ok((await next.page.locator('.pill').nth(2).getAttribute('class')).includes('sel'));
    await next.page.clock.setSystemTime(new Date('2026-12-15T09:00:00+07:00'));
    await next.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.ok((await next.page.locator('.pill').nth(1).getAttribute('class')).includes('sel'), 'jumped to Tuesday');
    assert.ok((await next.page.locator('.pill').nth(0).getAttribute('class')).includes('') && !(await next.page.locator('.pill').nth(0).getAttribute('class')).includes('today'));
    assert.deepEqual(next.errors, [], `${tag} console errors (next week)`);
  } finally {
    await next.context.close();
  }
  console.log(`ok   ${tag}`);
}

// Only the background-return regression (used to show it fails against the old app.js).
async function regressionOnly(browser, url) {
  const { context, page } = await newPage(browser, url, { size: SIZES[0], scheme: 'light', time: MONDAY });
  try {
    await page.goto(url);
    await page.waitForSelector('.card');
    await card(page, 'mon-chest').locator('.dot').nth(0).click();
    await regression(page, 'regression-only');
    console.log('REGRESSION PASSED: scroll position unchanged after a background round trip');
  } finally {
    await context.close();
  }
}

const server = await startServer();
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  if (process.env.E2E_REGRESSION_ONLY) { await regressionOnly(browser, server.url); } else
  for (const size of SIZES) for (const scheme of SCHEMES) await flow(browser, server.url, size, scheme);
  if (!process.env.E2E_REGRESSION_ONLY) console.log('E2E PASSED: 4 combinations (390x844, 320x568) x (light, dark)');
} catch (err) {
  console.error('E2E FAILED:', err.stack || err);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.proc.kill();
}
