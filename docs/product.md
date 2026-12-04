# GymDay — product

**Job:** for one beginner at the gym on an iPhone: open the app, see today's exercises with a photo each, and tap off every set so no set is forgotten.

**Hero flow:**
1. Tap the home-screen icon; today's workout is showing, on the current card (last-tapped unfinished card, else the next unfinished one). Coming back from another app never moves the page.
2. After each set, tap the next dot on that card; the rest countdown starts under the dots and beeps 3-2-1 over the music.
3. The last dot dims the card and scrolls the next card in; the last card turns the header into "เสร็จ N ท่า · M นาที ✓" and puts a ✓ under the day in the strip.

**Primary surface budget:** one screen. Control types: day strip, set dots, "หรือ …" swap line (cardio card only), and two hide-until-needed toggles: "ⓘ วิธีทำ" (how-to) and the prescription line's "✎" (set-count stepper). Per card: 1 photo, 1 name (+ a small "ท่าเสริม" label on the six added exercises), 1 prescription line, 0–1 swap line (only the cardio card has one), 1 dot row, 0–1 rest countdown row (only on the current card; − + adjust it, hidden when the rest is over or while editing sets). The "✎" set-count editor is on the current card only. Header: day name + focus until the first tap, then the day summary (N/total ท่า · M นาที; finished: เสร็จ N ท่า · M นาที ✓), one line. Rest days: strip, title, one rest line, one muted tip.

**Not doing** (2026-12-04, define + mockup reviews):
- Weight/rep logging, history, streaks, stats — the job is "don't forget sets". Later, if the owner asks what they lifted last week.
- Editing the plan — fixed plan for v1; revisit when the plan changes (usually after 4–8 weeks).
- Reminders / push notifications — owner confirmed "active button" means tapping sets.
- Accounts, sync, sharing; settings screens, menus, onboarding, install banner. (Keep-screen-awake reopened 2026-12-04: only while a rest countdown runs.)
- Plank/cardio stopwatch — the rest countdown covers waiting between sets; plank is timed with the phone clock.
- Sound on/off toggle — the iPhone ring/silent switch already mutes the beeps (audio session 'ambient').
- Push notifications for rest end while the phone is locked — a PWA cannot do it reliably; the screen stays awake during a countdown instead.
- Reset button — progress clears automatically every Monday (local time).
- Reordering finished cards — they dim in place.
- Moon illustration on rest days; ✓ beside finished card names; two-column layout on wide screens.

**Decisions:**
- 2026-12-04 owner: "active button" = tap-to-count sets during the workout (not reminders).
- 2026-12-04 owner: Thai UI text, English exercise names.
- 2026-12-04 owner: "add whatever should be added, plus advice before training" — so v1 adds, beyond the define review's cut list: a warm-up card (1 dot) on workout days, a per-exercise how-to (start/end photos + 2–3 Thai form cues, hidden until tapped), a passive rest timer line after a set (60–90 s guidance), a short tips section at the bottom of workout days, and a rest-day sleep tip. These override the reviewer's "form tips" and "rest timer" cuts.
- 2026-12-04 owner: Claude decides everything else and deploys to Vercel.
- 2026-12-04 owner: sets per exercise must be adjustable ("some people do 3 or 4"). Per-exercise count 1–6, remembered forever, edited from the prescription line (✎ → − N +); the week's progress is capped to the new count.
- Photos: free-exercise-db (public domain). Assisted Pull-up uses the regular pull-up photo (the band-assisted photo is portrait and crops badly).
- 2026-12-04 ship review round 1 (Not yet) — accepted by Claude under the owner's delegation: stepper becomes an inline "− N +" on the prescription line (no label/hint); no set-count editing on cardio; how-to start/end photos replace the main photo with a "✕ ปิด" chip, chip hidden on finished cards; rest line shows only on its card and moves to the next unfinished card after a card is finished; light-mode finished cards dim the photo, not the whole card; tips cut from 6 to 3 (rest-time and water/stretch tips removed).
- 2026-12-04 owner: every exercise named in the plan is its own card ("แตกออก ไม่ใช่ตามหัวข้อ"); 'A หรือ B' items are no longer alternatives. Only cardio keeps a machine choice (one machine, 15–20 min). Monday 8, Wednesday 8, Friday 8 + cardio; six research-based additions marked ท่าเสริม: Lateral Raise, Calf Raise, Face Pull, Leg Curl, Hammer Curl, Overhead Triceps Extension (gaps: side/rear delts, calves, hamstrings, arms only once a week).
- 2026-12-04 owner, after real use (intake review: yes to all, net 7 fewer controls):
  - Bug: returning to the app jumped to the top (it scrolled on every visibility change, and to the warm-up card when the warm-up dot was not tapped). Now: a return from the background never moves the page; a cold start lands on the current card (last-tapped card if unfinished, else the next unfinished after it, wrapping to skipped cards).
  - One global set count (default 3, 1–5 since round 3) for every strength exercise, including Friday's 2-set extras. Edited only on the current card: "✎" → "− N + เซ็ต ทุกท่า ✓". Replaces the per-exercise counts.
  - Settable rest countdown (default 90 s, 30–300 s, ±15 s) on the rest line of the current card: "− พัก 1:23 +"; beeps at 3-2-1 and a final tone; the audio session is 'ambient' so music keeps playing (muted by the silent switch). The screen stays awake while it counts.
  - Summary in the header: in progress "N/total ท่า · M นาที", finished "เสร็จ total ท่า · M นาที ✓" (time = first to last dot tap of that day). Claude override of the reviewer, who wanted it only once the day is finished: a day where some exercises are skipped would otherwise never show a summary.
- 2026-12-04 mockup review round 3 (Rework, small) — applied directly in the build under the owner's delegation, judged at the ship review: rest − + hidden while the set editor is open and drawn without a fill; ready text "ไปเซ็ต N ได้เลย" in the countdown's position (no jump); finished header "เสร็จ N ท่า · M นาที ✓"; focus text stays until the first tap; set count capped at 5 (5 dots fit one row at 320 px); finishing a card scrolls the next card, which now carries the countdown, into view.
- 2026-12-04 ship review (Ship, with notes) — applied: the current card rings its next dot even before its first set (also after the countdown moves to it); audio unlocks on any tap anywhere and stays armed until the AudioContext runs (cold start mid-rest, iOS interruptions); the finished summary uses the primary text colour; under one minute shows "<1 นาที". Future cuts proposed, not taken: merge the triple "done" signal (เสร็จ / ✓ / strip ✓); drop "ทุกท่า" from the editor after a week of use.
