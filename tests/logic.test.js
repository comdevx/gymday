import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as L from '../logic.js';
import * as B from '../timer.js';
import { PLAN } from '../data.js';
import { buildAssets } from '../scripts/gen-sw-assets.mjs';

const root = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const D = (s) => new Date(s); // local-time strings without zone

test('mondayOf: Mon/Wed/Sun and boundaries', () => {
  assert.equal(L.mondayOf(D('2026-12-07T09:00:00')), '2026-12-07'); // Monday
  assert.equal(L.mondayOf(D('2026-12-09T12:00:00')), '2026-12-07'); // Wednesday
  assert.equal(L.mondayOf(D('2026-12-13T12:00:00')), '2026-12-07'); // Sunday
  assert.equal(L.mondayOf(D('2026-12-13T23:59:00')), '2026-12-07'); // Sunday 23:59
  assert.equal(L.mondayOf(D('2026-12-14T00:01:00')), '2026-12-14'); // Monday 00:01
  assert.equal(L.mondayOf(D('2027-01-01T10:00:00')), '2026-12-28'); // across year
});

test('normalize: fresh, same week, rollover keeps swap/setCount/restSec only', () => {
  const now = D('2026-12-07T09:00:00');
  assert.deepEqual(L.normalize(null, now), { week: '2026-12-07', done: {}, last: null, swap: {}, setCount: 3, restSec: 90, time: {} });
  const s = { week: '2026-12-07', done: { 'mon-chest': 2 }, last: { key: 'mon-chest', at: 5 }, swap: { 'fri-cardio': 1 }, setCount: 4, restSec: 120, time: { 1: { start: 1, end: 2 } } };
  assert.deepEqual(L.normalize(s, D('2026-12-13T20:00:00')), s);
  const next = L.normalize(s, D('2026-12-14T00:01:00'));
  assert.deepEqual(next, { week: '2026-12-14', done: {}, last: null, swap: { 'fri-cardio': 1 }, setCount: 4, restSec: 120, time: {} });
  assert.equal(s.done['mon-chest'], 2, 'input not mutated');
});

test('normalize: corrupt state never throws and becomes valid', () => {
  const now = D('2026-12-07T09:00:00');
  for (const bad of [undefined, 'x', 42, [], { week: 5 }, { week: '2026-12-07', done: 'no', last: 7, swap: [] },
    { week: '2026-12-07', done: { a: -1, b: 'x', c: 1.5, d: 2 }, last: { key: 3, at: 'x' }, swap: { a: 'z', b: 1 } }]) {
    const n = L.normalize(bad, now);
    assert.equal(n.week, '2026-12-07');
    assert.ok(n.done && typeof n.done === 'object' && !Array.isArray(n.done));
    assert.ok(n.last === null || typeof n.last.key === 'string');
  }
  const n = L.normalize({ week: '2026-12-07', done: { a: -1, b: 'x', c: 1.5, d: 2 }, last: { key: 3, at: 'x' }, swap: { a: 'z', b: 1 } }, now);
  assert.deepEqual(n.done, { d: 2 });
  assert.equal(n.last, null);
  assert.deepEqual(n.swap, {}, 'swap for unknown keys is dropped');
});

test('tapDot: fill, cap, undo, any-dot rule, last tracking', () => {
  const t0 = D('2026-12-07T09:00:00');
  let s = L.freshState(t0);
  s = L.tapDot(s, 'mon-chest', 3, 0, t0);
  assert.equal(s.done['mon-chest'], 1);
  assert.deepEqual(s.last, { key: 'mon-chest', at: t0.getTime() });
  s = L.tapDot(s, 'mon-chest', 3, 2, t0); // tapping the 3rd (empty) dot fills only the next one
  assert.equal(s.done['mon-chest'], 2);
  s = L.tapDot(s, 'mon-chest', 3, 2, t0);
  assert.equal(s.done['mon-chest'], 3);
  s = L.tapDot(s, 'mon-chest', 3, 2, t0); // full: tapping a filled dot undoes one
  assert.equal(s.done['mon-chest'], 2);
  s = L.tapDot(s, 'mon-chest', 3, 0, t0); // any filled dot, still removes the last one
  assert.equal(s.done['mon-chest'], 1);
  s = L.tapDot(s, 'mon-chest', 3, 0, t0);
  assert.equal(s.done['mon-chest'], 0);
  assert.equal(s.last, null, 'last cleared when undoing own key');
});

test('tapDot: undo of another key keeps last; cap at sets; rollover on tap', () => {
  const t0 = D('2026-12-07T09:00:00');
  let s = L.freshState(t0);
  s = L.tapDot(s, 'a', 2, 0, t0);
  s = L.tapDot(s, 'b', 2, 0, t0);
  s = L.tapDot(s, 'a', 2, 0, t0); // undo a; last was b
  assert.equal(s.last.key, 'b');
  s = L.tapDot(s, 'a', 1, 0, t0);
  assert.equal(s.done.a, 1);
  s = L.tapDot(s, 'a', 1, 5, t0); // empty-dot tap on a full card is capped, never exceeds sets
  assert.equal(s.done.a, 1);
  s = L.tapDot(s, 'a', 1, 0, t0); // single-set key: tapping the filled dot undoes
  assert.equal(s.done.a, 0);
  s = L.tapDot(s, 'x', 1, 0, t0);
  const next = L.tapDot(s, 'y', 1, 0, D('2026-12-14T08:00:00'));
  assert.deepEqual(next.done, { y: 1 });
  assert.equal(next.week, '2026-12-14');
});

test('isExerciseDone / isDayDone incl. warm-up and rest days', () => {
  const now = D('2026-12-07T09:00:00');
  let s = L.freshState(now);
  assert.equal(L.isDayDone(s, 1), false);
  const all = Object.fromEntries(PLAN[1].exercises.map((e) => [e.key, e.sets]));
  s = { ...s, done: { ...all } };
  assert.equal(L.isDayDone(s, 1), false, 'warm-up still missing');
  s = { ...s, done: { ...all, 'warmup-1': 1 } };
  assert.equal(L.isDayDone(s, 1), true);
  s = { ...s, done: { ...s.done, 'mon-legs': 2 } };
  assert.equal(L.isDayDone(s, 1), false);
  assert.equal(L.isExerciseDone(s, 'mon-legs', 3), false);
  assert.equal(L.isExerciseDone(s, 'mon-chest', 3), true);
  for (const rest of [2, 4, 6, 0]) {
    assert.ok(!PLAN[rest].exercises);
    assert.equal(L.isDayDone(s, rest), false);
    assert.equal(L.resumeKey(s, rest), null);
  }
});

test('first unfinished card (via resumeKey with no last): warm-up first, then exercises', () => {
  let s = L.freshState(D('2026-12-07T09:00:00'));
  assert.equal(L.resumeKey(s, 1), 'warmup-1');
  s = { ...s, done: { 'warmup-1': 1 } };
  assert.equal(L.resumeKey(s, 1), 'mon-chest');
  s = { ...s, done: { 'warmup-1': 1, 'mon-chest': 3, 'mon-dbbench': 3, 'mon-shoulder': 2 } };
  assert.equal(L.resumeKey(s, 1), 'mon-shoulder');
  s = { ...s, done: { 'warmup-1': 1, 'mon-chest': 3, 'mon-dbbench': 3, 'mon-shoulder': 3, 'mon-lateral': 3, 'mon-legs': 3, 'mon-squat': 3, 'mon-calf': 3, 'mon-plank': 3 } };
  assert.equal(L.resumeKey(s, 1), null);
  assert.equal(L.dayItems(1).length, PLAN[1].exercises.length + 1);
});

test('setSwap persists choice without mutating', () => {
  const s = L.freshState(D('2026-12-07T09:00:00'));
  const s2 = L.setSwap(s, 'fri-cardio', 1);
  assert.equal(s2.swap['fri-cardio'], 1);
  assert.deepEqual(s.swap, {});
});

test('normalize: stale swap indexes (out of range, unknown key) are dropped, valid ones kept', () => {
  const now = D('2026-12-07T09:00:00');
  const stale = { week: '2026-12-07', swap: { 'mon-chest': 1, 'mon-legs': 1, 'wed-row': 1, 'fri-cardio': 2, 'fri-legs': 1, gone: 0, 'fri-pull': 0 } };
  // single-option exercises have only index 0; cardio has 3 options (0..2)
  assert.deepEqual(L.normalize(stale, now).swap, { 'fri-cardio': 2, 'fri-pull': 0 });
  assert.deepEqual(L.normalize(stale, D('2026-12-14T08:00:00')).swap, { 'fri-cardio': 2, 'fri-pull': 0 }, 'also on week rollover');
  assert.deepEqual(L.normalize({ week: '2026-12-07', swap: { 'fri-cardio': 3 } }, now).swap, {});
});

test('plan shape: one option per strength exercise, expected counts, unique keys', () => {
  const count = (d) => PLAN[d].exercises.length;
  assert.equal(count(1), 8);
  assert.equal(count(3), 8);
  assert.equal(count(5), 9, 'Friday: 8 strength + cardio');
  assert.deepEqual(PLAN[1].exercises.map((e) => e.key), ['mon-chest', 'mon-dbbench', 'mon-shoulder', 'mon-lateral', 'mon-legs', 'mon-squat', 'mon-calf', 'mon-plank']);
  assert.deepEqual(PLAN[3].exercises.map((e) => e.key), ['wed-lat', 'wed-row', 'wed-dbrow', 'wed-facepull', 'wed-hinge', 'wed-glute', 'wed-bicep', 'wed-tricep']);
  assert.deepEqual(PLAN[5].exercises.map((e) => e.key), ['fri-legs', 'fri-lunge', 'fri-legcurl', 'fri-incline', 'fri-pull', 'fri-pullup', 'fri-hammer', 'fri-overhead', 'fri-cardio']);
  const all = Object.values(PLAN).flatMap((p) => p.exercises || []);
  assert.equal(new Set(all.map((e) => e.key)).size, all.length, 'keys unique across the plan');
  for (const e of all) {
    if (e.key === 'fri-cardio') { assert.equal(e.options.length, 3); continue; }
    assert.equal(e.options.length, 1, `${e.key} has exactly one option`);
    assert.ok(e.target && e.options[0].target === undefined, `${e.key} target lives on the exercise`);
  }
  assert.equal(PLAN[3].exercises.find((e) => e.key === 'wed-dbrow').target, '10–12 ครั้ง/ข้าง');
  assert.equal(PLAN[5].exercises.find((e) => e.key === 'fri-lunge').target, '12 ครั้ง/ข้าง');
});

test('extra exercises: the six research-based additions have tips and existing photos', () => {
  const extras = Object.values(PLAN).flatMap((p) => p.exercises || []).filter((e) => e.extra);
  assert.deepEqual(extras.map((e) => e.key).sort(),
    ['fri-hammer', 'fri-legcurl', 'fri-overhead', 'mon-calf', 'mon-lateral', 'wed-facepull']);
  for (const e of extras) {
    assert.equal(e.options.length, 1, `${e.key} single option`);
    const o = e.options[0];
    assert.ok(o.tips.length >= 3 && o.tips.every((t) => t.trim()), `${e.key} has tips`);
    for (const p of [o.img, ...o.frames]) assert.ok(existsSync(root(p)), `${e.key}: ${p} exists`);
  }
  const chest = PLAN[1].exercises.find((e) => e.key === 'mon-chest');
  assert.ok(!chest.extra, 'plan exercises are not marked extra');
});

test('data.js: every image exists, is precached by the SW, every option has tips', () => {
  const imgs = new Set();
  for (const [day, plan] of Object.entries(PLAN)) {
    for (const ex of plan.exercises || []) {
      assert.ok(ex.options.length >= 1, `${ex.key} has options`);
      for (const o of ex.options) {
        assert.ok(Array.isArray(o.tips) && o.tips.length > 0, `${ex.key}/${o.name} has tips`);
        assert.equal(o.frames.length, 2, `${ex.key}/${o.name} has 2 frames`);
        [o.img, ...o.frames].forEach((p) => imgs.add(p));
      }
    }
    assert.ok(plan.exercises || plan.rest, `day ${day} has exercises or rest`);
  }
  const keys = Object.values(PLAN).flatMap((p) => (p.exercises || []).map((e) => e.key));
  assert.equal(new Set(keys).size, keys.length, 'exercise keys unique');

  const ctx = { self: {} };
  vm.runInNewContext(readFileSync(root('assets.js'), 'utf8'), ctx);
  const list = ctx.self.ASSETS;
  for (const p of imgs) {
    assert.ok(existsSync(root(p)), `${p} exists on disk`);
    assert.ok(list.includes(p), `${p} in SW precache list`);
  }
  assert.deepEqual([...list].sort(), buildAssets().sort(), 'assets.js is up to date (run npm run gen)');
  for (const p of list) if (p !== './') assert.ok(existsSync(root(p)), `${p} exists`);
});

test('PWA files: manifest and sw cache name', () => {
  const m = JSON.parse(readFileSync(root('manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.purpose.includes('maskable')));
  assert.match(readFileSync(root('sw.js'), 'utf8'), /gymday-v5/);
});

test('effectiveSets / setSetCount: global, clamp, done capping, persistence, day completion', () => {
  const now = D('2026-12-07T09:00:00');
  const shoulder = PLAN[1].exercises.find((e) => e.key === 'mon-shoulder');
  let s = L.freshState(now);
  assert.equal(L.DEFAULT_SETS, 3);
  assert.equal(L.effectiveSets(s, shoulder), 3, 'default');
  s = L.setSetCount(s, 4);
  assert.equal(L.effectiveSets(s, shoulder), 4);
  assert.equal(L.effectiveSets(s, PLAN[1].exercises.find((e) => e.key === 'mon-chest')), 4, 'global');
  assert.equal(L.setSetCount(s, 0).setCount, 1, 'clamped to 1');
  assert.equal(L.setSetCount(s, -3).setCount, 1);
  assert.equal(L.setSetCount(s, 99).setCount, 5, 'clamped to 5');
  assert.equal(L.setSetCount(s, 6).setCount, 5, '6 is out of range');
  assert.equal(L.setSetCount(s, NaN).setCount, 1);
  assert.equal(L.setSetCount(s, 'x').setCount, 1);

  // done is capped across exercises of several days when the count drops
  s = { ...s, setCount: 5, done: { 'mon-shoulder': 5, 'mon-chest': 2, 'wed-lat': 4, 'fri-legs': 5, 'warmup-1': 1 } };
  const lower = L.setSetCount(s, 3);
  assert.equal(lower.done['mon-shoulder'], 3);
  assert.equal(lower.done['wed-lat'], 3);
  assert.equal(lower.done['fri-legs'], 3);
  assert.equal(lower.done['mon-chest'], 2, 'below the new count: untouched');
  assert.equal(lower.done['warmup-1'], 1, 'warm-up unaffected');
  assert.equal(L.setSetCount(s, 5).done['mon-shoulder'], 5);
  assert.equal(s.done['mon-shoulder'], 5, 'input not mutated');

  // isDayDone / resumeKey / tapDot respect the raised count
  const all = Object.fromEntries(PLAN[1].exercises.map((e) => [e.key, e.sets]));
  let d = { ...L.freshState(now), done: { ...all, 'warmup-1': 1 } };
  assert.equal(L.isDayDone(d, 1), true);
  d = L.setSetCount(d, 4);
  assert.equal(L.isDayDone(d, 1), false);
  assert.equal(L.resumeKey(d, 1), 'mon-chest');
  d = L.tapDot(d, 'mon-chest', 4, 3, now);
  assert.equal(d.done['mon-chest'], 4);
  d = L.setSetCount(d, 3);
  assert.equal(L.isDayDone(d, 1), true, 'lowering back keeps it finished');

  // setCount/restSec/swap persist across week rollover; done resets
  const rolled = L.normalize(L.setSwap(L.setRestSec(L.setSetCount(s, 4), 120), 'fri-cardio', 1), D('2026-12-14T08:00:00'));
  assert.equal(rolled.setCount, 4);
  assert.equal(rolled.restSec, 120);
  assert.deepEqual(rolled.swap, { 'fri-cardio': 1 });
  assert.deepEqual(rolled.done, {});
  // corrupt values default
  for (const bad of [0, 6, 7, 'x', 2.5, null]) {
    assert.equal(L.normalize({ week: '2026-12-07', setCount: bad }, now).setCount, 3);
  }
  assert.equal(L.normalize({ week: '2026-12-07', setCount: 5 }, now).setCount, 5);
});

test('setCount does not affect warm-up or cardio', () => {
  const now = D('2026-12-07T09:00:00');
  const cardio = PLAN[5].exercises.find((e) => e.key === 'fri-cardio');
  assert.equal(cardio.adjustable, false);
  const s = L.setSetCount(L.freshState(now), 5);
  assert.equal(L.effectiveSets(s, cardio), 1);
  assert.equal(L.isAdjustable(cardio), false);
  assert.equal(L.dayItems(5, s)[0].sets, 1, 'warm-up stays 1');
  assert.equal(L.dayItems(5, s).find((i) => i.key === 'fri-cardio').sets, 1);
  assert.equal(L.dayItems(5, s).find((i) => i.key === 'fri-legs').sets, 5);
  // cardio done count is not capped to a smaller global count either (1 <= any count)
  const capped = L.setSetCount({ ...s, done: { 'fri-cardio': 1, 'warmup-5': 1 } }, 1);
  assert.equal(capped.done['fri-cardio'], 1);
  assert.equal(capped.done['warmup-5'], 1);
});

test('normalize: legacy save with per-exercise sets map migrates', () => {
  const now = D('2026-12-07T09:00:00');
  const n = L.normalize({ week: '2026-12-07', done: { 'mon-chest': 1 }, last: null, swap: {}, sets: { 'mon-chest': 4 } }, now);
  assert.equal('sets' in n, false);
  assert.equal(n.setCount, 3);
  assert.equal(n.restSec, 90);
  assert.deepEqual(n.time, {});
  assert.deepEqual(n.done, { 'mon-chest': 1 });
  assert.equal('sets' in L.normalize({ week: '2026-11-30', sets: { a: 1 } }, now), false, 'also on rollover');
});

test('setRestSec: clamp 30-300 and round', () => {
  const s = L.freshState(D('2026-12-07T09:00:00'));
  assert.equal(L.setRestSec(s, 120).restSec, 120);
  assert.equal(L.setRestSec(s, 10).restSec, 30);
  assert.equal(L.setRestSec(s, 9999).restSec, 300);
  assert.equal(L.setRestSec(s, 100.6).restSec, 101);
  assert.equal(L.setRestSec(s, NaN).restSec, 30);
  assert.equal(L.REST_STEP, 15);
  assert.equal(L.normalize({ week: '2026-12-07', restSec: 5 }, D('2026-12-07T09:00:00')).restSec, 30);
  assert.equal(L.normalize({ week: '2026-12-07', restSec: 'x' }, D('2026-12-07T09:00:00')).restSec, 90);
  assert.equal(L.normalize({ week: '2026-12-07', restSec: 1000 }, D('2026-12-07T09:00:00')).restSec, 300);
});

test('time: recorded on first fill, end advances, survives normalize, cleared on rollover', () => {
  const t0 = D('2026-12-07T09:00:00');
  const t1 = D('2026-12-07T09:10:00');
  const t2 = D('2026-12-07T09:25:00');
  let s = L.freshState(t0);
  s = L.setRestSec(L.setSetCount(s, 4), 120);
  s = L.tapDot(s, 'warmup-1', 1, 0, t0); // warm-up owns day 1
  assert.deepEqual(s.time, { 1: { start: t0.getTime(), end: t0.getTime() } });
  s = L.tapDot(s, 'mon-chest', 4, 0, t1);
  assert.deepEqual(s.time[1], { start: t0.getTime(), end: t1.getTime() });
  s = L.tapDot(s, 'wed-lat', 4, 0, t2); // other day gets its own entry
  assert.deepEqual(s.time[3], { start: t2.getTime(), end: t2.getTime() });
  assert.equal(s.time[1].end, t1.getTime());
  // survives reload (JSON round trip + normalize) in the same week
  const reloaded = L.normalize(JSON.parse(JSON.stringify(s)), D('2026-12-08T09:00:00'));
  assert.deepEqual(reloaded.time, s.time);
  // unknown key records nothing
  assert.deepEqual(L.tapDot(L.freshState(t0), 'zzz', 1, 0, t0).time, {});
  // rollover clears time but keeps setCount / restSec
  const next = L.normalize(s, D('2026-12-14T08:00:00'));
  assert.deepEqual(next.time, {});
  assert.equal(next.setCount, 4);
  assert.equal(next.restSec, 120);
  // corrupt time entries are dropped
  const bad = L.normalize({ week: '2026-12-07', time: { 1: { start: 'x', end: 2 }, 3: { start: 5, end: 9 }, 2: { start: 1, end: 2 }, 5: { start: 9, end: 5 }, 9: 'no' } }, t0);
  assert.deepEqual(bad.time, { 3: { start: 5, end: 9 } });
  assert.deepEqual(L.normalize({ week: '2026-12-07', time: 'no' }, t0).time, {});
});

test('time: undo to zero deletes it, partial undo keeps it', () => {
  const t0 = D('2026-12-07T09:00:00');
  const t1 = D('2026-12-07T09:05:00');
  let s = L.tapDot(L.freshState(t0), 'mon-chest', 3, 0, t0);
  s = L.tapDot(s, 'mon-chest', 3, 1, t1);
  s = L.tapDot(s, 'mon-chest', 3, 0, t1); // undo one, one remains
  assert.equal(s.done['mon-chest'], 1);
  assert.deepEqual(s.time[1], { start: t0.getTime(), end: t1.getTime() }, 'time unchanged on undo');
  s = L.tapDot(s, 'mon-dbbench', 3, 0, t1);
  s = L.tapDot(s, 'mon-chest', 3, 0, t1); // chest to 0, dbbench still has one
  assert.ok(s.time[1]);
  s = L.tapDot(s, 'mon-dbbench', 3, 0, t1); // everything at zero
  assert.equal(s.time[1], undefined);
  assert.deepEqual(s.time, {});
});

test('resumeKey cases', () => {
  const now = D('2026-12-07T09:00:00');
  const base = L.freshState(now);
  const at = now.getTime();
  assert.equal(L.resumeKey(base, 1), 'warmup-1', 'nothing tapped');
  assert.equal(L.resumeKey(base, 2), null, 'rest day');
  // last tapped, unfinished -> itself
  let s = L.tapDot(L.tapDot(base, 'warmup-1', 1, 0, now), 'mon-chest', 3, 0, now);
  assert.equal(L.resumeKey(s, 1), 'mon-chest');
  // last finished -> next unfinished after it
  s = L.tapDot(L.tapDot(s, 'mon-chest', 3, 1, now), 'mon-chest', 3, 2, now);
  assert.equal(L.resumeKey(s, 1), 'mon-dbbench');
  // last on another day -> first unfinished
  assert.equal(L.resumeKey({ ...base, last: { key: 'wed-lat', at } }, 1), 'warmup-1');
  assert.equal(L.resumeKey({ ...base, last: { key: 'nope', at } }, 1), 'warmup-1');
  // skipped card earlier, everything after done -> wraps to the skipped card
  const all = Object.fromEntries(PLAN[1].exercises.map((e) => [e.key, e.sets]));
  s = { ...base, done: { ...all, 'warmup-1': 1, 'mon-dbbench': 1 }, last: { key: 'mon-plank', at } };
  assert.equal(L.resumeKey(s, 1), 'mon-dbbench');
  // all done -> null
  s = { ...base, done: { ...all, 'warmup-1': 1 }, last: { key: 'mon-plank', at } };
  assert.equal(L.resumeKey(s, 1), null);
  // last tapped is warm-up and finished -> first exercise
  assert.equal(L.resumeKey({ ...base, done: { 'warmup-1': 1 }, last: { key: 'warmup-1', at } }, 1), 'mon-chest');
});

test('editKey: skips warm-up and cardio, at/after resumeKey, wraps', () => {
  const now = D('2026-12-07T09:00:00');
  const at = now.getTime();
  const base = L.freshState(now);
  assert.equal(L.editKey(base, 1), 'mon-chest', 'resume is warm-up, editor goes to first exercise');
  assert.equal(L.editKey(base, 2), null);
  assert.equal(L.editKey({ ...base, done: { 'warmup-1': 1 }, last: { key: 'warmup-1', at } }, 1), 'mon-chest');
  assert.equal(L.editKey({ ...base, last: { key: 'mon-squat', at } }, 1), 'mon-squat');
  // Friday: only cardio left unfinished after resume, earlier skipped exercise -> wraps to it
  const fri = Object.fromEntries(PLAN[5].exercises.map((e) => [e.key, L.effectiveSets(base, e)]));
  let s = { ...base, done: { ...fri, 'warmup-5': 1, 'fri-lunge': 0, 'fri-cardio': 0 }, last: { key: 'fri-overhead', at } };
  assert.equal(L.resumeKey(s, 5), 'fri-cardio', 'resume lands on the next unfinished after last');
  assert.equal(L.editKey(s, 5), 'fri-lunge', 'cardio is not adjustable -> wrap to first adjustable unfinished');
  // only cardio left -> null
  s = { ...base, done: { ...fri, 'warmup-5': 1, 'fri-cardio': 0 }, last: null };
  assert.equal(L.resumeKey(s, 5), 'fri-cardio');
  assert.equal(L.editKey(s, 5), null);
  // all done -> null
  assert.equal(L.editKey({ ...base, done: { ...fri, 'warmup-5': 1 } }, 5), null);
});

test('restInfo: countdown text, ready, cutoff, restSec change, undo', () => {
  const t0 = D('2026-12-07T09:00:00');
  const at = t0.getTime();
  const base = L.freshState(t0);
  const s = L.tapDot(base, 'mon-chest', 3, 0, t0);
  const secs = (st, n) => L.restInfo(st, 1, new Date(at + n * 1000));
  assert.deepEqual(secs(s, 0), { key: 'mon-chest', remaining: 90, ready: false, text: 'พัก 1:30' });
  assert.deepEqual(secs(s, 89), { key: 'mon-chest', remaining: 1, ready: false, text: 'พัก 0:01' });
  assert.deepEqual(secs(s, 90), { key: 'mon-chest', remaining: 0, ready: true, text: 'ไปเซ็ต 2 ได้เลย' });
  assert.equal(secs(s, 210).ready, true);
  assert.equal(secs(s, 210).remaining, -120, 'still shown exactly at the limit');
  assert.equal(secs(s, 211), null, 'hidden 2 min after ready');
  assert.equal(secs(s, 45).text, 'พัก 0:45');
  // changing restSec mid-rest applies immediately
  assert.equal(secs(L.setRestSec(s, 120), 45).text, 'พัก 1:15');
  assert.equal(secs(L.setRestSec(s, 30), 45).ready, true);
  // null cases: no last, undo, warm-up tap, rest day, day done
  assert.equal(L.restInfo(base, 1, t0), null);
  assert.equal(secs(L.tapDot(s, 'mon-chest', 3, 0, t0), 5), null, 'after undo');
  assert.equal(secs(L.tapDot(base, 'warmup-1', 1, 0, t0), 5), null);
  assert.equal(L.restInfo(s, 2, t0), null);
  const all = Object.fromEntries(PLAN[1].exercises.map((e) => [e.key, e.sets]));
  assert.equal(secs({ ...s, done: { ...all, 'warmup-1': 1 } }, 5), null, 'day finished');
  // last card finished -> rest moves to the next unfinished exercise
  const fin = { ...s, done: { 'mon-chest': 3 } };
  assert.equal(secs(fin, 5).key, 'mon-dbbench');
});

test('formatMinutes / daySummary / headerTail', () => {
  const t0 = D('2026-12-07T09:00:00').getTime();
  const base = L.freshState(D('2026-12-07T09:00:00'));
  assert.equal(L.formatMinutes(0), '<1 นาที');
  assert.equal(L.formatMinutes(25), '25 นาที');
  assert.equal(L.formatMinutes(59), '59 นาที');
  assert.equal(L.formatMinutes(60), '1 ชม.');
  assert.equal(L.formatMinutes(65), '1 ชม. 5 นาที');
  assert.equal(L.formatMinutes(120), '2 ชม.');
  // no summary yet / rest day
  assert.equal(L.daySummary(base, 1), null);
  assert.equal(L.daySummary({ ...base, time: { 2: { start: 1, end: 2 } } }, 2), null);
  assert.equal(L.headerTail(base, 1), PLAN[1].focus);
  assert.equal(L.headerTail(base, 2), PLAN[2].focus);
  // started, not finished
  const three = { 'mon-chest': 3, 'mon-dbbench': 3, 'mon-shoulder': 3, 'mon-lateral': 1, 'warmup-1': 1 };
  let s = { ...base, done: three, time: { 1: { start: t0, end: t0 + 25 * 60000 } } };
  assert.deepEqual(L.daySummary(s, 1), { done: 3, total: 8, minutes: 25, finished: false });
  assert.equal(L.headerTail(s, 1), '3/8 ท่า · 25 นาที');
  // rounding of minutes
  assert.equal(L.daySummary({ ...s, time: { 1: { start: t0, end: t0 + 89 * 1000 } } }, 1).minutes, 1);
  // setCount change is reflected in done count
  assert.equal(L.daySummary(L.setSetCount(s, 4), 1).done, 0, 'raising the count un-finishes 3-set cards');
  assert.equal(L.daySummary(L.setSetCount(s, 1), 1).done, 4, 'lowering to 1 completes the 1-set card too');
  // finished
  const all = Object.fromEntries(PLAN[1].exercises.map((e) => [e.key, e.sets]));
  s = { ...base, done: { ...all, 'warmup-1': 1 }, time: { 1: { start: t0, end: t0 + 65 * 60000 } } };
  assert.deepEqual(L.daySummary(s, 1), { done: 8, total: 8, minutes: 65, finished: true });
  assert.equal(L.headerTail(s, 1), 'เสร็จ 8 ท่า · 1 ชม. 5 นาที ✓');
  // warm-up missing -> exercises all done but not finished
  const nw = { ...s, done: all };
  assert.equal(L.daySummary(nw, 1).finished, false);
  assert.equal(L.headerTail(nw, 1), '8/8 ท่า · 1 ชม. 5 นาที');
});

test('restCardKey: last card, next unfinished, none, cardio, no last', () => {
  const now = D('2026-12-07T09:00:00');
  const at = now.getTime();
  const base = L.freshState(now);
  // no last
  assert.equal(L.restCardKey(base, 1), null);
  // last card still unfinished -> itself
  let s = L.tapDot(base, 'mon-chest', 3, 0, now);
  assert.equal(L.restCardKey(s, 1), 'mon-chest');
  // last card finished -> next unfinished in plan order
  s = L.tapDot(L.tapDot(s, 'mon-chest', 3, 1, now), 'mon-chest', 3, 2, now);
  assert.equal(L.restCardKey(s, 1), 'mon-dbbench');
  // skips an already finished next card
  s = { ...s, done: { ...s.done, 'mon-dbbench': 3 } };
  assert.equal(L.restCardKey(s, 1), 'mon-shoulder');
  // everything after is finished -> null
  s = { ...s, done: { ...s.done, 'mon-shoulder': 3, 'mon-lateral': 3, 'mon-legs': 3, 'mon-squat': 3, 'mon-calf': 3, 'mon-plank': 3 } };
  assert.equal(L.restCardKey(s, 1), null);
  // respects a raised set count: 3 of 4 is still unfinished
  s = L.setSetCount({ ...base, done: { 'mon-chest': 3 }, last: { key: 'mon-chest', at } }, 4);
  assert.equal(L.restCardKey(s, 1), 'mon-chest');
  // next unfinished is cardio -> null
  s = { ...base, done: { 'fri-overhead': 3 }, last: { key: 'fri-overhead', at } }; // global 3 sets (was plan 2)
  assert.equal(L.restCardKey(s, 5), null);
  // warm-up tap, unknown key, rest day -> null
  assert.equal(L.restCardKey({ ...base, last: { key: 'warmup-1', at } }, 1), null);
  assert.equal(L.restCardKey({ ...base, last: { key: 'zzz', at } }, 1), null);
  assert.equal(L.restCardKey({ ...base, last: { key: 'mon-chest', at } }, 2), null);
  // single-set card never shows the line
  s = L.setSetCount({ ...base, last: { key: 'mon-plank', at } }, 1);
  assert.equal(L.restCardKey(s, 1), null);
});

test('beepPlan: 3-2-1 beeps plus final tone, only non-negative offsets', () => {
  const ats = (ms) => B.beepPlan(ms).map((b) => b.at);
  assert.deepEqual(ats(10000), [7000, 8000, 9000, 10000]);
  assert.deepEqual(ats(2500), [500, 1500, 2500]);
  assert.deepEqual(ats(3000), [0, 1000, 2000, 3000], 'a beep exactly now is allowed');
  assert.deepEqual(ats(500), [500]);
  assert.deepEqual(ats(-1), []);
  assert.deepEqual(B.beepPlan(10000).map((b) => [b.freq, b.dur]), [[880, 0.12], [880, 0.12], [880, 0.12], [1320, 0.4]]);
});

test('dayOfKey: owning plan day of a card key', () => {
  assert.equal(L.dayOfKey('mon-chest'), 1);
  assert.equal(L.dayOfKey('fri-cardio'), 5);
  assert.equal(L.dayOfKey('warmup-3'), 3);
  assert.equal(L.dayOfKey('warmup-2'), null, 'rest day has no warm-up');
  assert.equal(L.dayOfKey('nope'), null);
});
