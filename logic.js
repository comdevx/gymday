// Pure state functions (no DOM, no storage). Every time-dependent function takes `now` (a Date).
import { PLAN } from './data.js';

export const STORAGE_KEY = 'gymday.v1';
const pad = (n) => String(n).padStart(2, '0');

export function localDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Monday of the week containing `date`, in local time. Sunday belongs to the week that started the previous Monday.
export function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDate(d);
}

export const warmupKey = (dayIndex) => `warmup-${dayIndex}`;

export const MIN_SETS = 1;
export const MAX_SETS = 5; // 5 dots still fit one row at 320 px
export const DEFAULT_SETS = 3;
export const DEFAULT_REST = 90;
export const MIN_REST = 30;
export const MAX_REST = 300;
export const REST_STEP = 15;

export function freshState(now) {
  return { week: mondayOf(now), done: {}, last: null, swap: {}, setCount: DEFAULT_SETS, restSec: DEFAULT_REST, time: {} };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanSetCount = (v) => (Number.isInteger(v) && v >= MIN_SETS && v <= MAX_SETS ? v : DEFAULT_SETS);
const cleanRest = (v) => (Number.isFinite(v) ? Math.min(MAX_REST, Math.max(MIN_REST, Math.round(v))) : DEFAULT_REST);
// Keep only { start, end } pairs of finite timestamps (end >= start) for days that have exercises.
const cleanTime = (m) => {
  const out = {};
  if (!isObj(m)) return out;
  for (const [k, v] of Object.entries(m)) {
    if (!PLAN[k]?.exercises || !isObj(v)) continue;
    if (Number.isFinite(v.start) && Number.isFinite(v.end) && v.end >= v.start) out[k] = { start: v.start, end: v.end };
  }
  return out;
};
const cleanMap = (m) => {
  const out = {};
  if (!isObj(m)) return out;
  for (const [k, v] of Object.entries(m)) {
    if (Number.isInteger(v) && v >= 0) out[k] = v;
  }
  return out;
};

// Keep only swap indexes that point at an existing option of a known exercise (stale saves never break rendering).
const cleanSwap = (m) => {
  const out = {};
  for (const [k, v] of Object.entries(cleanMap(m))) {
    const ex = findExercise(k);
    if (ex && v < ex.options.length) out[k] = v;
  }
  return out;
};

// Returns a new, valid state: fresh when corrupt, rolled over (done/last/time cleared; swap, setCount,
// restSec kept) on a new week. Legacy per-exercise `sets` is dropped.
export function normalize(state, now) {
  if (!isObj(state)) return freshState(now);
  const week = mondayOf(now);
  const swap = cleanSwap(state.swap);
  const setCount = cleanSetCount(state.setCount);
  const restSec = cleanRest(state.restSec);
  if (state.week !== week) return { week, done: {}, last: null, swap, setCount, restSec, time: {} };
  const last = isObj(state.last) && typeof state.last.key === 'string' && Number.isFinite(state.last.at)
    ? { key: state.last.key, at: state.last.at } : null;
  return { week, done: cleanMap(state.done), last, swap, setCount, restSec, time: cleanTime(state.time) };
}

// Day index that owns a card key (warm-up keys `warmup-N` own day N), or null.
export function dayOfKey(key) {
  const m = /^warmup-(\d+)$/.exec(key);
  if (m) return PLAN[m[1]]?.exercises ? Number(m[1]) : null;
  for (const [d, day] of Object.entries(PLAN)) {
    if (day.exercises?.some((e) => e.key === key)) return Number(d);
  }
  return null;
}

// Tapping any empty dot fills the next one; tapping any filled dot empties the last one.
// A fill records the day's start/end time; undoing the day's last filled set drops the time.
export function tapDot(state, key, sets, index, now) {
  const s = normalize(state, now);
  const n = Math.min(s.done[key] || 0, sets);
  const day = dayOfKey(key);
  if (index >= n) {
    const t = now.getTime();
    const time = day === null || n >= sets ? s.time
      : { ...s.time, [day]: { start: s.time[day]?.start ?? t, end: t } };
    return { ...s, done: { ...s.done, [key]: Math.min(n + 1, sets) }, last: { key, at: t }, time };
  }
  const done = { ...s.done, [key]: n - 1 };
  let time = s.time;
  if (day !== null && time[day] && dayItems(day).every((it) => !(done[it.key] > 0))) {
    time = { ...time };
    delete time[day];
  }
  return { ...s, done, last: s.last && s.last.key === key ? null : s.last, time };
}

// Sets for an exercise: the global count when adjustable, else the plan value.
export const effectiveSets = (state, exercise) => (isAdjustable(exercise) ? state.setCount : exercise.sets);

// Exercises opt out of set-count editing with `adjustable: false` (e.g. cardio).
export const isAdjustable = (exercise) => exercise.adjustable !== false;

const findExercise = (key) => {
  for (const day of Object.values(PLAN)) {
    const e = day.exercises?.find((x) => x.key === key);
    if (e) return e;
  }
  return null;
};

const clampSets = (n) => Math.min(MAX_SETS, Math.max(MIN_SETS, Math.round(Number(n)) || MIN_SETS));

// Global set count (clamped 1-6); progress above the new count is dropped on adjustable exercises.
export function setSetCount(state, n) {
  const count = clampSets(n);
  const done = { ...state.done };
  for (const day of Object.values(PLAN)) {
    for (const e of day.exercises || []) {
      if (isAdjustable(e) && (done[e.key] || 0) > count) done[e.key] = count;
    }
  }
  return { ...state, setCount: count, done };
}

export const setRestSec = (state, sec) => ({
  ...state,
  restSec: Math.min(MAX_REST, Math.max(MIN_REST, Math.round(Number(sec)) || MIN_REST)),
});

export const isExerciseDone = (state, key, sets) => (state.done[key] || 0) >= sets;

// Cards of a day in display order: warm-up first, then the exercises. Rest days have none.
export function dayItems(dayIndex, state = null) {
  const plan = PLAN[dayIndex];
  if (!plan || !plan.exercises) return [];
  return [{ key: warmupKey(dayIndex), sets: 1 },
    ...plan.exercises.map((e) => ({ key: e.key, sets: state ? effectiveSets(state, e) : e.sets }))];
}

export const isDayDone = (state, dayIndex) => {
  const items = dayItems(dayIndex, state);
  return items.length > 0 && items.every((it) => isExerciseDone(state, it.key, it.sets));
};

export const setSwap = (state, key, optionIndex) => ({ ...state, swap: { ...state.swap, [key]: optionIndex } });

// Key of the card that shows the rest line: the last-tapped card if still unfinished, else the next
// unfinished exercise after it in plan order. null when there is none, when the last tap was the
// warm-up, or when the target is a single-set / non-adjustable card (cardio).
export function restCardKey(state, dayIndex) {
  const last = state.last;
  const exercises = PLAN[dayIndex]?.exercises;
  if (!last || !exercises) return null;
  const start = exercises.findIndex((e) => e.key === last.key);
  if (start < 0) return null;
  for (let i = start; i < exercises.length; i++) {
    const e = exercises[i];
    const sets = effectiveSets(state, e);
    if (isExerciseDone(state, e.key, sets)) continue;
    return isAdjustable(e) && sets > 1 ? e.key : null;
  }
  return null;
}

const unfinished = (state, it) => !isExerciseDone(state, it.key, it.sets);

// Card to land on when the app opens: the last-tapped card if unfinished, else the next unfinished one
// after it, else the first unfinished from the start (wraps to skipped cards). null when all done / rest day.
export function resumeKey(state, dayIndex) {
  const items = dayItems(dayIndex, state);
  const from = state.last ? items.findIndex((it) => it.key === state.last.key) : -1;
  if (from >= 0 && unfinished(state, items[from])) return items[from].key;
  const after = items.slice(from + 1).find((it) => unfinished(state, it));
  const found = after || items.find((it) => unfinished(state, it));
  return found ? found.key : null;
}

// The one exercise card that shows the set-count editor: first adjustable unfinished exercise at or after
// resumeKey, else the first such from the start. null when none.
export function editKey(state, dayIndex) {
  const rk = resumeKey(state, dayIndex);
  const exercises = PLAN[dayIndex]?.exercises;
  if (rk === null || !exercises) return null;
  const items = dayItems(dayIndex, state);
  const from = items.findIndex((it) => it.key === rk);
  const ok = (e) => isAdjustable(e) && !isExerciseDone(state, e.key, effectiveSets(state, e));
  const pick = items.slice(from).map((it) => exercises.find((e) => e.key === it.key)).find((e) => e && ok(e))
    || exercises.find(ok);
  return pick ? pick.key : null;
}

export const REST_HIDE_AFTER = 120; // seconds past ready before the rest line disappears

// Rest countdown for the card that shows it. null when not resting / hidden.
export function restInfo(state, dayIndex, now) {
  if (!state.last) return null;
  const key = restCardKey(state, dayIndex);
  if (key === null || isDayDone(state, dayIndex)) return null;
  const remaining = state.restSec - Math.floor((now.getTime() - state.last.at) / 1000);
  if (remaining < -REST_HIDE_AFTER) return null;
  const ready = remaining <= 0;
  const text = ready ? `ไปเซ็ต ${(state.done[key] || 0) + 1} ได้เลย`
    : `พัก ${Math.floor(remaining / 60)}:${pad(remaining % 60)}`;
  return { key, remaining, ready, text };
}

export function daySummary(state, dayIndex) {
  const plan = PLAN[dayIndex];
  const t = state.time?.[dayIndex];
  if (!plan?.exercises || !t) return null;
  return {
    done: plan.exercises.filter((e) => isExerciseDone(state, e.key, effectiveSets(state, e))).length,
    total: plan.exercises.length,
    minutes: Math.round((t.end - t.start) / 60000),
    finished: isDayDone(state, dayIndex),
  };
}

export function formatMinutes(m) {
  if (m < 1) return '<1 นาที';
  if (m < 60) return `${m} นาที`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} ชม. ${r} นาที` : `${h} ชม.`;
}

// Text after the day name in the header.
export function headerTail(state, dayIndex) {
  const sum = daySummary(state, dayIndex);
  if (!sum) return PLAN[dayIndex].focus;
  const dur = formatMinutes(sum.minutes);
  return sum.finished ? `เสร็จ ${sum.total} ท่า · ${dur} ✓` : `${sum.done}/${sum.total} ท่า · ${dur}`;
}
