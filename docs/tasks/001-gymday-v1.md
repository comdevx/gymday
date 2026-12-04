# 001 GymDay v1

Source: owner's screenshots of a beginner weekly gym plan (Mon chest/shoulders/legs, Wed back/arms/glutes, Fri full body + cardio; Tue/Thu/Sat/Sun rest).

## Acceptance criteria
- [x] Opens on today's plan; day strip switches days; scrolls to first unfinished card on open/return/day switch.
- [x] Each exercise card: photo, name, prescription, swap for "or" alternatives (remembered), set dots (tap any empty = fill next, tap any filled = undo last).
- [x] Adjustable sets per exercise (1–6, persists, from the prescription line).
- [x] Warm-up card, how-to (start/end photos + cues), rest timer line, tips section, rest-day tip.
- [x] Day completion: header "เสร็จแล้ว ✓", ✓ in strip; progress auto-clears each Monday; swaps persist.
- [x] Light/dark, 320–1280 px wide, no horizontal overflow, tap targets >= 44 px.
- [x] Installable PWA, works offline after first load.
- [x] Unit tests (logic) and e2e (Playwright, real browser) green.
- [x] Ship review (jobs-review checkpoint 4) on the real app.
- [x] Deployed to Vercel (production URL works on mobile).

Deployed: https://gymday-six.vercel.app (Vercel project comdevxs-projects/gymday, SW cache gymday-v3). Verified 2026-12-04: npm test 14/14, npm run e2e 4/4 (390/320 x light/dark), mutation check 6/6 caught, production smoke test (mobile Chrome, reload persistence, offline) clean. Ship review round 2: Ship, with notes (all notes applied). Not committed (owner did not ask).

2026-12-04 update: every named exercise is its own card (owner feedback) + six research-based extras marked ท่าเสริม (Mon 8, Wed 8, Fri 8 + cardio). npm test 17/17, npm run e2e 4/4, production redeployed (SW gymday-v4) and smoke-tested (10 cards on Friday, reload persistence, offline OK).
