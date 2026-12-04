// Pure beep scheduling for the rest timer (no DOM, no audio).
export const BEEP_LEAD = [3000, 2000, 1000];

// Beeps at 3, 2, 1 seconds before the end and a final tone at the end. `at` = ms from now; only at >= 0.
export function beepPlan(remainingMs) {
  const plan = BEEP_LEAD.map((lead) => ({ at: remainingMs - lead, freq: 880, dur: 0.12 }));
  plan.push({ at: remainingMs, freq: 1320, dur: 0.4 });
  return plan.filter((b) => b.at >= 0);
}
