# Training coach: brief for a second opinion

Please review this project and catch what we missed. It is a one-page web app. Each morning the athlete answers a short check-in, and the page sets that day's run and lift from a 22-week plan. It also tracks progress toward the goal races.

I want two kinds of review. Both matter.

1. **Coaching:** is the plan safe and well built, and is it ambitious enough?
2. **Code:** bugs, wrong maths, logic holes, and edge cases that would put a wrong workout on screen.

Be blunt. Please don't just restate the design back. For each finding, say how sure you are, and point to the file and function.

---

## The files

| File | What it is |
|---|---|
| `index.html` | The page: layout, styles and forms. |
| `app.js` | All the logic: plan lookup, check-in rules, call-outs, VDOT maths, Strava/COROS calls, rendering. |
| `plan.json` | The 22-week plan. `gen_plan.py` generates it. |
| `gen_plan.py` | Builds `plan.json`. This is the place to read the plan's structure: weeks, long runs, quality sessions, lifts. |
| `test/mock.js` | Fake runtime with an in-memory database and fake Strava, COROS and AI, so the page runs outside Claude. |
| `test/run.js` | Playwright script. It loads the page on two fixed dates, fills in a check-in and prints what the page shows. |

### How it runs

The page is a Claude artifact. At runtime it calls `window.claude.use(...)` for three things:

- **`db`:** a Firestore-like store. Documents are `coach/settings`, `checkins/{date}` and `days/{date}`.
- **`mcp`:** the athlete's connected accounts:
  - Strava `list_activities`, which also brings in Hevy lifts that sync to Strava as `WeightTraining` activities with sets in the description.
  - COROS `queryTrainingSchedule`, `createScheduledWorkout`, `querySportRecords` and `queryActivityLapData`.
- **`sample`:** a model call that writes a 3–5 sentence coach note. It is told not to change the workout.

### Running it yourself

You need Playwright and Chromium, then:

```bash
python3 -m http.server 8765
cd test && node run.js
```

`run.js` injects `mock.js` before the page loads and fixes the clock.

---

## The athlete

Running again after a rough autumn; in the athlete's own words, "a shell of what I was 3 months ago". Sex and age are not stated here; ask if they matter to your answer. Most runs are on a treadmill. There is a heel issue that is now mostly fine.

### Recent fitness

| Measure | Value |
|---|---|
| Easy pace | 4.4 mph on the treadmill |
| Threshold, Dec 15 | Tried at 6.0 mph and too hard: stopped at 28.5 min, HR up to 173 |
| Threshold, new start | 5.5 mph with an HR cap of 158 (≈ VDOT 28) |
| Week of Dec 14–19 | About 13 miles over 5 runs, with one rest day |

### Personal records

| Distance | PR | VDOT |
|---|---|---|
| Mile | 9:04 | ≈ 30.4 |
| 5K | 28:52 | ≈ 32.3 |
| Half marathon | 2:44:10 | ≈ 24.9 |

The athlete's time on the Corona 5000 course last year (Mar 2026) was 30:24.

### Lifting and weight

- **Lifts now:** bench 115×5, squat 115×3, RDL 75×6. The athlete has never benched more than 135.
- **Weight:** about 198 lb. The target line runs to 177.4 by late April, about 1 lb a week, then holds. The page tracks it; food is out of scope.
- **Data sources:**
  - Apple Watch for overnight resting HR.
  - COROS watch for runs.
  - Hevy for lifts.

---

## Goals

### Corona 5000, Sat Feb 27, 2027 (A race)

| Tier | Goal |
|---|---|
| A | PR, under 28:52 |
| B | Under 30:00 |
| C | Beat 30:24 |

### Brooklyn Half, about Sat May 22, 2027 (A race)

Only if the athlete wins the ballot; the date is not confirmed.

| Tier | Goal |
|---|---|
| A | Under 2:05 |
| B | Under 2:15 |
| Push | Go for under 2:00 if the prediction ever gets there |

Without a ballot place, there is no spring half.

### C races

These are hard efforts with no taper:

- Rose Bowl 5K, Jan 17. This is the first real benchmark.
- LA 5K, Mar 6 (date not confirmed).
- Santa Ana 5K, Apr 17.
- OC Fair 5K, May 1 (date not confirmed).

### Not goals

- **Virtual half, finish by Mar 21:** finish only. Walking is fine; the athlete has said plainly it is not a goal.
- **Bench 225:** no deadline; review after the Brooklyn block.
- **10 strict pull-ups:** by the end of 2027.

---

## Decisions made on purpose

You may disagree with these. If you do, say why.

### Plan system

- Jack Daniels VDOT. Training speeds come from the threshold speed:
  - I = T × 1.09.
  - R = T × 1.25.
  - VDOT is computed with threshold set at 88% of VDOT.
  - Goal 5K pace is 6.5 mph; goal half pace is 6.3 mph.

### Ambition

The athlete would rather "ride on the edge of possibility" than play it safe, but wants a low chance of injury.

### Mileage

- No weekly cap until 30 miles a week. Week totals: 21, 23, 25, 20, 26, 28, 30, 24, 28, 19, 26, 29, 31, 24, 31, 33, 33, 34, 27, 34, 27, 20.
- **Week 1 is about 21 miles, coming from about 13 the week before.** This was chosen on purpose, but it is the biggest jump in the plan. Is it too much?
- The long run grows about 1 mile a week (a jump to 5 miles is fine), and by about 15% once it is longer, with cutback weeks.
  - It peaks at 13 miles in week 18.
  - The virtual half (13.1 miles) falls in week 13, after an 11-mile long run, and walking is allowed.

### Week shape

| Day | Session |
|---|---|
| Mon | Easy |
| Tue | Quality session 1 + Lift 1 |
| Wed | Rest |
| Thu | Easy + strides |
| Fri | Quality session 2 + Lift 2 |
| Sat | Easy + strides |
| Sun | Long run |

Exceptions:

- In week 1 the second quality session moves to Thu Dec 24.
- In C-race weeks, Lift 2 is dropped.
- In A-race taper weeks, the lift is light upper body only and Friday is a shakeout.

### Lifts

Two full-body sessions a week.

**Lift 1:**

| Exercise | Sets × reps |
|---|---|
| Back squat | 3×5 |
| Bench | 3×5 |
| Barbell row | 3×8 |
| Pull-up negatives | 3×3 |
| Calf raise | 3×12 |

**Lift 2:**

| Exercise | Sets × reps |
|---|---|
| RDL | 3×5 |
| Paused bench | 3×5 |
| DB overhead press | 3×6 |
| Assisted pull-ups | 3×5 |
| Bulgarian split squat | 2×8 |
| Tib raises + band eversion | — |
| Plank | — |

Effort is RPE 7–8, with double progression.

### Check-in rules (`decide()` in app.js)

| Check-in answer | What the page does |
|---|---|
| Sick below the neck, or fever | Rest |
| Head cold only | Run |
| Pain that changes the stride | Cross-train for the same minutes: uphill walk, bike or Arc Trainer |
| Pain with a normal stride | Run, with a warning |
| Quality day + heavy or sore legs + bad sleep, and tomorrow is easy or rest | Swap today and tomorrow |
| Low motivation with no body warning signs | Call it out; the workout stands |
| 14-day compliance ≥ 90% and body is fine | Offer a stretch option |

Resting HR is only tracked in this block, to build a baseline for the next one.

### Call-outs (`standingCalls()`)

The page calls out:

- A skipped day.
- An extra rest day.
- A short run blamed on motivation.
- Skipped lifts.
- Weekly compliance under 75%.
- A 7-day weight average above the target line for 14 days.

On tone, the athlete's words: "be a coach, not a dick, but not a coddling mother either." No cheerleading.

### Threshold progression

If every work lap of a completed threshold session stayed at or under the HR cap, the page offers +0.1 mph. It checks this with COROS lap data.

### Sending workouts to the watch

Workouts go to COROS as **timed sections with no pace or HR targets**. On Dec 15 and Dec 18, structured treadmill workouts "pegged" each lap's pace to the speed typed in instead of measuring it. Sending no targets is our best guess at a fix, and it has not been tested yet.

### Day status

- Done: at least 75% of planned miles.
- Partial: at least 25%.
- Missed: anything less.

---

## Questions I most want answered

### Coaching

1. **Safety:** Is week 1 (≈21 mi from ≈13) or the ramp to 34 miles a week a real injury risk for a returning, heavier runner with a recent heel issue? What would you change, and by how much?
2. **The maths:** Are the Daniels formulas and multipliers in `app.js` right? Check `vo2`, `pct`, the threshold-to-VDOT step, and the I and R multipliers. Does VDOT 28 → about a 32:35 5K hold up?
3. **The goals:** Is a sub-28:52 5K by Feb 27 realistic from VDOT ≈28, 10 weeks out? Is sub-2:05 for the half realistic by May? Are the quality sessions in `gen_plan.py` the right ones to get there?
4. **Lifting:** Does lifting twice a week, on the quality days, fit well with this running load?
5. **Weight:** Is about −1 lb a week a sensible target alongside this training?

### Code

6. **Logic:** Are there bugs in date handling (local vs UTC, the day rolling over), in the swap logic (`planFor`, `decide`), or in day status (`statusOf`)?
7. **Edge cases:** missing check-ins, a check-in edited after a swap, a Strava activity just after midnight, two runs in one day, a race-day morning.
8. **COROS:** Is the `createScheduledWorkout` payload built correctly in `courseFor` / `sendWatch`?
9. **Anything else** that would show the wrong workout or a wrong call-out.
