# 002 Real-use fixes (owner feedback after the first gym session)

## Acceptance criteria
- [x] Returning from the background never moves the page; a cold start lands on the current card (regression test fails on the old code).
- [x] Today's dots, set count, rest time and summary survive reload and a force-quit (persisted in localStorage).
- [x] One global set count (1–6, default 3) for all strength exercises, edited only on the current card; lowering caps the week's progress.
- [x] Rest countdown (default 90 s, 30–300 s, ±15 s) on the current card; beeps at 3-2-1 + final tone, audio session 'ambient' (mixes with music); screen awake while counting.
- [x] Header summary: exercises done and minutes from first to last tap; finished form with ✓.
- [x] Unit + e2e green at 390/320 light/dark; mockup reviewed; ship review on the real app.
- [x] Deployed to Vercel and smoke-tested on production.

## Verification (2026-12-04)
- npm test 26/26; npm run e2e 4/4 (390x844, 320x568 x light, dark).
- Regression: the background round trip check fails on the old app.js (scrollY 1581 -> 6) and passes now; the "peek another day cancels beeps" check failed before its fix and passes now.
- Mutation check on the UI: 5/5 deliberate breaks caught (scroll on return, ring on the current card, finished colour, tap-anywhere audio unlock, beeps following the viewed day). Logic: 6/6 caught.
- Reviews: intake (yes to all), mockup round 3 (Rework, small; applied in the build), ship (Ship, with notes; all applied).
- Production https://gymday-six.vercel.app (SW gymday-v5): new files served, an old v1 save migrates (per-exercise sets dropped, setCount 3, restSec 90, progress kept, lands on Chest Press), countdown shows, background round trip keeps scrollY, reload keeps dots, offline works, no console errors.
- Not verifiable here: real-iPhone audio mixing with music, the silent switch, and wake lock in a home-screen app.
