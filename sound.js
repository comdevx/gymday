// Rest-countdown beeps and screen wake lock. Everything fails silently where the APIs are missing.
import { beepPlan } from './timer.js';

let ctx = null;
let scheduled = []; // { osc, gain } of beeps not yet cancelled
let scheduledEnd = null; // end timestamp (ms) the current beeps were planned for
let wake = null;
let wakeWanted = false;
let latest = null; // last { info, state } so beeps can start once audio is unlocked

// Create (once) and resume the AudioContext. Must run inside a user gesture the first time.
function ensureCtx() {
  try {
    if (!ctx) {
      // 'ambient' mixes with other audio (music keeps playing) and follows the ring/silent switch.
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume()?.catch?.(() => {});
  } catch { /* no audio available */ }
  return ctx;
}

export function resumeAudio() { ensureCtx(); }

// Unlock audio on any tap anywhere (not only a dot): click/touchend/pointerup are user activations on
// iOS, pointerdown from a touch is not. Stays armed while the context is not running, so a cold start
// mid-rest or an iOS audio interruption is recovered by the next tap, and the beeps are re-planned.
export function initSound() {
  const unlock = () => {
    if (ctx && ctx.state === 'running') return;
    ensureCtx();
    if (!ctx) return;
    const resync = () => { if (latest) syncBeeps(latest.info, latest.state, true); };
    if (ctx.state === 'running') resync();
    else ctx.resume?.()?.then?.(resync)?.catch?.(() => {});
  };
  for (const ev of ['click', 'touchend', 'pointerup']) addEventListener(ev, unlock, { capture: true, passive: true });
}

function cancelBeeps() {
  for (const { osc, gain } of scheduled) {
    try { osc.stop(0); } catch { /* never started */ }
    try { gain.gain.cancelScheduledValues(0); gain.gain.value = 0; } catch { /* ignore */ }
    try { osc.disconnect(); gain.disconnect(); } catch { /* ignore */ }
  }
  scheduled = [];
  scheduledEnd = null;
}

function scheduleBeeps(remainingMs) {
  for (const b of beepPlan(remainingMs)) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + b.at / 1000;
      osc.type = 'sine';
      osc.frequency.value = b.freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.3, t + 0.005);
      gain.gain.linearRampToValueAtTime(0, t + b.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + b.dur + 0.02);
      const entry = { osc, gain };
      osc.onended = () => { scheduled = scheduled.filter((s) => s !== entry); };
      scheduled.push(entry);
    } catch { /* ignore a single failed beep */ }
  }
}

function syncWake(running) {
  wakeWanted = running;
  if (!running) {
    const w = wake; wake = null;
    try { w?.release?.().catch?.(() => {}); } catch { /* ignore */ }
    return;
  }
  if (wake || !navigator.wakeLock?.request) return;
  wake = 'pending';
  navigator.wakeLock.request('screen').then((lock) => {
    if (!wakeWanted) { lock.release().catch(() => {}); wake = null; return; }
    wake = lock;
    lock.addEventListener?.('release', () => { if (wake === lock) wake = null; });
  }).catch(() => { wake = null; });
}

// Called whenever rest state may have changed. Idempotent: beeps are rescheduled only when the end
// timestamp changed or `force` is set (e.g. returning from the background).
export function syncBeeps(info, state, force = false) {
  latest = { info, state };
  const endAt = state?.last ? state.last.at + state.restSec * 1000 : null;
  const remainingMs = endAt === null ? 0 : endAt - Date.now();
  const running = !!info && info.remaining > 0 && remainingMs > 0;
  syncWake(running);
  if (!running) { cancelBeeps(); return; }
  if (!ctx) return; // not unlocked yet; the first tap re-syncs
  if (!force && scheduledEnd === endAt && scheduled.length) return;
  cancelBeeps();
  scheduledEnd = endAt;
  scheduleBeeps(remainingMs);
}
