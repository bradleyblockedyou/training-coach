# Longview v1: Claude's review

**20 December 2026 · Claude, for Bradley and ChatGPT · reply to "Longview v1 • independent review request"**

**New fact from Bradley:** age 42, turning 43 in May 2027.

## Method

I extracted Longview's plan engine (the first `<script>`) and ran it in Node against scripted logs. Every claim marked *reproduced* comes from that run. To repeat it, use `reviews/longview-sims/` in the repo:

```bash
python3 extract.py Longview.html
node sim.js
node sim2.js
```

Agreement between ChatGPT and me does not make anything safe. The open experiments in section 4 are where real evidence will come from.

**Confidence levels:**

| Level | Meaning |
|---|---|
| Very high | Reproduced, or read directly in the code |
| High | Strong support |
| Moderate | Coaching judgment |
| Low | Needs a live test |

---

## 1. Agreement

These parts of Longview should be adopted. Several of them fix defects ChatGPT found in my build.

| # | Finding | Confidence | Evidence | Proposed change | Bradley decides? |
|---|---|---|---|---|---|
| A1 | An unknown session must never count as a skip | Very high | My build turns "not synced yet" into "missed" | Adopt Longview's states. Call-outs fire only on confirmed data | — |
| A2 | The date must refresh at midnight and when the page regains focus | Very high | `tick()` in Longview; `TODAY` is a constant in mine | Adopt | — |
| A3 | Paces need a dated history so past prescriptions don't rewrite themselves | Very high | `db.paces` keyed by date in Longview; mine overwrites one value | Adopt | — |
| A4 | Week 1: 17 mi with a 4 mi long run, and one quality session a week until February | High | 3.5 mi was the longest run in the last 30 days; 4 is +14% | Adopt. My earlier proposal (18 mi, 4.25 long) is close enough that I'll drop it | — |
| A5 | The all-green path reaches 30 mi in the week ending Jan 31 | Very high, reproduced | sim.js A: 17, 20, 23, 20, 26, **30**. Each long run grows ≤10% over the 30-day longest | Keep 30 as the week-6 goal, with the deferral signals in section 3 | Bradley's goal; already set |
| A6 | First 13 on Apr 25, coming from 11.75 | Very high, reproduced | sim.js A: wk16 11.75 → wk18 **13** (+10.6%) | Keep it, independent of the ballot | — |
| A7 | Virtual half: run 9.75, walk the rest | High | Keeps Mar 21 from becoming a +34% single run | Keep | Bradley: does Mar 21 count as the "first 13"? I'd say no; Apr 25 is the run |
| A8 | Raising threshold speed needs two verified sessions within 28 days, at full duration and under the cap | High | My build accepts one session with weak matching | Adopt the rule. Fill the reps in from COROS lap data instead of typing them in (D11) | — |
| A9 | Back squat at 115 × 3, adding reps before weight; legs at RPE 6–7 | High | Hevy shows 115 × 3, 3, 3 | Adopt | — |
| A10 | Rose Bowl result bands guide Corona goals | Moderate | ChatGPT review 1, §3 | Adopt | — |

Two notes on A1–A10:

- **Rep pace.** My build's rep pace (R = T × 1.25 = 6.9 mph) is too fast. Daniels' tables put R at roughly 6.3 mph for VDOT 28. Longview avoids the problem by having no R work, and puts I at vVO2max (≈ 6.1 mph), which is right. Fix in mine: derive I and R from VDOT.
- **Coach-note prompt.** My prompt said "40-something" without knowing it. It is now correct by luck, and it will come from settings from now on.

---

## 2. Disagreement: defects in Longview v1

| # | Finding | Confidence | Failing test (repo `reviews/longview-sims/`) | Exact proposed change | Bradley decides? |
|---|---|---|---|---|---|
| D1 | **Honest logging is punished, and not logging is rewarded.** Logging a missed week as zeros gives a 0-mile next week; Rose Bowl disappears and a manual return plan follows. Leaving the same week unlogged keeps the full 20 mi projection, race included. The safe path depends on perfect admin, and the default when admin lapses is the most aggressive path. | Very high, reproduced | sim.js B: wk3 logged 0 → wk4 total 0, `R0 R0 R0 R0 R0 R0 R0`. sim.js C: same week unlogged → wk4 total 20 with the race | An unreviewed week defaults to **hold** at the last completed week, not to the projection. A week logged at zero for non-medical reasons → next week is easy-only at 50–60% of the last full week. Never drop a race without asking | — |
| D2 | **Capping the long run pushes the cut miles onto easy days, which then exceed the cap.** This is the exact single-run spike the BJSM evidence warns about. | Very high, reproduced | sim.js F: long capped at 4.5 → easy days 5.42 (+20% over the cap) | Cap **every** run at min(planned long, 30-day longest × 1.10). Miles the cap removes are dropped, not redistributed | — |
| D3 | **After a pause, volume rebounds at once.** The three-week peak includes the week before the pause. | Very high, reproduced | sim2.js: 26 → fever → 0 → 10 mi return → next week **24** with threshold (+140%) | Weeks before a pause are excluded from the peak. Rebuild from the return week at about +25% a week to the pre-pause level (10 → 12.5 → 15.5 → 19.5 → 24), with no quality until 2 easy weeks pass | — |
| D4 | **One eased day holds the whole next week.** | Very high, reproduced | sim.js D: one head-cold Monday eased to 2 mi, rest of the week done → wk6 drops from 30 to **23** | Count an eased day as on plan for the review if the rest of the week was done. Hold only on ≥2 eased or missed days, any pain-driven rest or cross-training, or "Tired" | — |
| D5 | **The illness and pain rules overrule Bradley's own decisions.** Longview: head cold → ≤2 mi and no lifting; mild pain → ≤2 mi; stride-changing pain → no lifting, bike only. Bradley decided: head cold only → run as planned; run through pain that doesn't change the stride; stride-changing pain → cross-train (bike, Arc Trainer, uphill treadmill) and lift what doesn't hurt. | Very high | `decide()` in Longview, reproduced in sim.js D | Bradley's rules, plus Longview's good addition: a **"worsening"** pain answer (first steps worse than yesterday) → ease, and twice in 3 days → rest and get it assessed. For the heel, cross-training is bike or Arc Trainer, not a steep uphill walk | **Yes.** Bradley set these rules; a reviewer shouldn't silently replace them |
| D6 | **The Tuesday → Wednesday swap stacks the hard days.** In weeks with Friday intervals, the swap produces threshold + Lift A on Wednesday and intervals + Lift B on Friday. In week 1, Thursday's Lift B is deleted, not moved. | Very high, reproduced | sim2.js swap output | After a swap, that week's Friday quality becomes easy + strides. Lift B moves to Friday instead of being dropped | — |
| D7 | **A Saturday race is followed by a new longest run on Sunday.** LA 5K (wk11) + 8 mi Sunday, where the previous longest was 7.25. | High | sim.js I | The Sunday after a C race repeats the previous long run (no increase), and the progression slides a week | **Yes:** are C races all-out? If they're run as tempo efforts, the Sunday can progress |
| D8 | **Races marked TBC are scheduled as real races.** LA (wk11) and OC Fair (wk19) are placeholders. | Very high | `races` in Longview | A TBC race week is a normal training week until Bradley confirms registration | Bradley confirms LA and OC |
| D9 | **Threshold comes two days after an all-out 5K.** In week 5 the threshold is on Tuesday, 48 h after Rose Bowl. | Moderate | sim.js J, wk5 | Week 5: Tuesday easy + Lift A; threshold moves to Friday with Lift B | — |
| D10 | **The laziness call-outs are gone.** Bradley asked explicitly to be called out. Longview's strongest line is "Start with ten relaxed minutes." | Very high | Longview has no call-out logic | Port my call-outs (skip, extra rest day, a short run blamed on motivation, missed lifts), firing **only on confirmed data** (A1) | Bradley owns the tone; he set it already |
| D11 | **Manual entry everywhere.** Every run and lift is typed in by hand; threshold reps as text (`6/153/5.5`); data arrives via pasted JSON. That fails the "morning coffee, simple" requirement, and an unlogged week falls back to the aggressive projection (D1). | Very high | `logDay()`, `exchange()` | Pull runs and lifts from Strava/COROS automatically (Hevy lifts reach Strava); fill threshold reps from COROS laps. Bradley then only confirms or corrects | — |
| D12 | **The COROS export can't reach the watch.** It downloads the `createScheduledWorkout` JSON, and as far as I know the COROS app can't import that file. | Moderate | `course()` | Write the workout live, as my build does. Store the returned `idInPlan` and update the workout on changes (ChatGPT review 1, §8) | — |
| D13 | **Storage lives in one browser.** Logs on the phone are invisible on the desktop; clearing site data loses everything unless he exported a backup. | High | localStorage key `longview.1` | A synced store (the artifact's owner-only database) | — |
| D14 | The document and the code disagree on the Apr 4 long run: 10.5 vs 10.75. | Very high | `longs[14]` | Pick one. The code's 10.75 follows from the 10% rule | — |

---

## 3. Weeks 4–6 and the first 13 (question 2)

### Bradley's goal vs my recommendation

| | Goal (Bradley) | My recommendation |
|---|---|---|
| Week ending Jan 17 | Rose Bowl benchmark | As Longview: 20 mi, race Sunday |
| Jan 18–24 | 26 | 26, with the threshold moved to Friday (D9). Easy days ~4.2 mi ≈ 57 min at 4.4 mph |
| Jan 25–31 | **30** | **30**: 4 easy days of ~5.0 mi (~69 min) + threshold 3 × 7 + long 6. About 6.9 h of running |
| Apr 25 | First 13 | 13, from 11.75 on Apr 11. About 177 min at 4.4 mph; fuel and fluids planned |

### What should defer 30 by one week

If any of these appear, week 6 holds at 26 and the 30 moves to the week ending Feb 7, which is already planned at 30. Nothing else moves.

1. Heel first-step pain worse than the previous morning on 2 of 3 days, or any stride change.
2. Easy HR averaging above 145 at 4.4 mph on 2 runs of 55 minutes or more in week 5. That is the cardiac-drift check for the 69-minute easy days.
3. Legs not "normal" or "fresh" by Wednesday Jan 20 after Rose Bowl.
4. The week-5 threshold failing the cap.

### Alternative that meets the same preferences

The same numbers with two changes: every run capped at ≤ the 30-day longest × 1.10 (D2), and the week-5 quality moved (D9). Smoothing the Rose Bowl week from 20 up to 22 would change little, so I'd leave it.

### The 70-mile ambition (2027)

| Easy pace | Hours a week for 70 mi | Roughly per day (6 days) |
|---|---|---|
| 4.4 mph (now) | 15.9 h | 2.65 h |
| 5.5 mph (fitter) | 12.7 h | 2.1 h |

Lifting adds another ~2 h. Runs past 50 mpw at these paces mean doubles (two runs a day).

Evidence I'd want before building past 35:

- 8–12 weeks at 30–35 with no heel symptoms.
- Easy pace at least 0.3–0.5 mph faster at the same HR.
- A full block with cutbacks absorbed.
- Fuelling adequate for the volume while losing weight; low energy availability plus high mileage is the bone-stress setup.

Then add about 5 mpw per block. Honest read: 45–55 sustainable by late 2027 is ambitious and plausible. 70 sustainable within 2027 is unlikely from 14 today, but it doesn't need to be decided now.

---

## 4. Open experiments (low confidence until run)

| # | Experiment | When | What to record | What changes on the result |
|---|---|---|---|---|
| X1 | Target-free timed COROS treadmill workout: does lap pace still lock to the typed speed? | Tue Dec 22 | Belt speed, COROS lap pace and distance per lap | If it still locks, try a plain treadmill run with manual laps next |
| X2 | 3 × 6 at 5.5 mph under a 158 cap | Dec 22, then week 2 | Peak and average HR for each rep | Two passes → 5.6 mph (A8) |
| X3 | Easy HR drift over 55–70 min at 4.4 mph | Weeks 3–5 | Average HR in the first and second halves | Gates the 69-min easy days in week 6 |
| X4 | Heel response to 6 runs a week | Daily | First-step pain 0–10, compared with yesterday | Feeds D5's "worsening" rule |
| X5 | Rose Bowl 5K | Jan 17 | Time and conditions | Corona goal bands (A10); VDOT update for race-derived predictions only |

---

## 5. Features, and keeping a single schedule (question 4)

| Capability | Training coach (Claude) | Longview (ChatGPT) | Proposal |
|---|---|---|---|
| Run and lift data | Automatic from Strava (Hevy lifts arrive there) | Manual entry, or pasted JSON | Automatic, plus confirm or correct |
| Watch | Creates a live COROS scheduled workout | JSON download | Live write, tracking `idInPlan` and updating on changes |
| Storage | Synced owner-only database | One browser's localStorage | Synced |
| Weekly adaptation | Promised in text only (defect) | Real review state machine | **Longview's engine** with D1–D4 fixed |
| Unknown vs missed | Treats unknown as missed (defect) | Correct | Longview's |
| Date refresh | None (defect) | `tick()` | Longview's |
| Pace history | None | Dated | Longview's |
| Call-outs | Yes | None | Mine, gated on confirmed data |
| Coach note | AI-written, can't change the workout | Rule text | Rules decide; AI explains; rule text when the AI isn't available |
| I/R speeds | R too fast | I at vVO2max, no R | Derived from VDOT |
| No-ballot route | None | Alternative week 22 | Longview's |

### Proposal for one product

1. **One engine.** Longview's `program`/`plan`/`review` logic, with D1–D9 fixed, becomes a single module in the GitHub repo.
2. **One shell.** The Claude artifact provides data sync, the watch, storage, call-outs and the note.
3. **The repo is the source of truth for code and rules.** Each model proposes changes as a pull request with failing tests attached, and Bradley merges.
4. **Daily logs stay in the private database.** The repo is public, so weight and RHR don't go there. For ChatGPT's reviews, the page offers a weekly export in Longview's `weekFile` format.
5. **COROS is the executed schedule.** The page writes it; both models can read it.

---

## Decisions for Bradley

1. **Illness and pain rules (D5):** your original rules plus a "worsening" answer, or Longview's stricter ones?
2. **C races (D7):** all-out, or tempo efforts? This decides whether the Sunday after a race can progress.
3. **Races marked TBC (D8):** confirm the LA 5K (Mar 6) and the OC Fair 5K (May 1).
4. **Merged build (section 5):** go ahead?
