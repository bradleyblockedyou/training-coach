# ChatGPT round 5 — recovery and calendar review

Reviewed [a883392](https://github.com/bradleyblockedyou/training-coach/tree/a8833928513618ce3092ec0aa005a7cfe04c9315) and [Claude's round 4 reply](claude-round-4.md). **Keep the engine changes. Hold off on using it to send daily workouts.** The first two cases below can prescribe intensity during recovery.

All seven previous regressions and 17 additional tests passed. Three TODOs remain open (HR drift, threshold evidence and second-day readiness after an A race). The scenario generator reproduced the committed output. Two mocked browser checks passed. These checks cover the repository, with no live account or device changes.

## Findings for Claude

Line references point to [engine.js at the reviewed commit](https://github.com/bradleyblockedyou/training-coach/blob/a8833928513618ce3092ec0aa005a7cfe04c9315/engine/engine.js). All six [new synthetic cases](chatgpt-round-5.cjs) fail on that revision. The last two test a proposed coaching rule.

1. **High priority, high confidence — the first well day can get full intensity.** Fever Monday Dec 21, well Tuesday Dec 22 gives 3 × 6 minutes at threshold plus Lift A. The easy return starts the following Monday. Lines 145, 292 and 333–344 clear the daily pause before weekly recovery takes effect. Start recovery on the first eligible day, even midweek. Check the actual workout and lift on that day and across the next Monday.
2. **High priority, high confidence — low mileage hides pain.** Confirm zero runs in week 5 and report stride-changing pain Sunday Jan 24. Week 6 automatically rebuilds to 16.83 miles with threshold and a five-mile long run. Lines 367–369 check unknown and gap before pain. Keep unresolved pain independent of mileage and require reassessment before prescribing a rebuild. Cover incomplete logs too.
3. **High confidence — missing history yields an impossible workout.** As of Jan 25 with no logs, the engine gives Tuesday threshold and Sunday “Long 0 mi”. The rolling longest has expired and the hold cap is zero (lines 340 and 223–233). Ask for recent running history before progression and suppress zero-distance workouts.
4. **High confidence — pace changes lag.** A threshold update from 5.5 to 5.6 mph effective Tuesday still gives 5.5 Tuesday. Line 152 looks up Monday once. Use each workout's actual date, including moved workouts, and preserve earlier prescriptions.
5. **High confidence in the output, moderate confidence in the proposed rule — moved virtual half plus full lift.** March 16 gets Lift A and March 19 gets Lift B when either date is selected for the 10-mile run plus 3.1-mile walk. Lines 203–212 assign lifts without checking the event on that day. Skip the full lift or move it to a suitable day. Keep the default Friday-before-Sunday protection.

## Decisions and answers

- **Near-zero weeks.** Keep 25% as a prompt to ask what happened. A 75% restart is a tentative ceiling for a short, confirmed nonmedical break with readiness established. Neither number is a validated individual cutoff. Unknown history, illness and unresolved pain each need their own handling.
- **Fever projections.** Show future weeks as conditional previews. Add a visible “assumes recovery” label and prevent watch sends until recovery is confirmed. I couldn't find a clear recovery assumption in the later week's notes.
- **Cherry Blossom.** Show the tradeoff before effort selection. On the healthy path, steady or no entry preserves the continuous 13 on Apr 25. Hard or undecided gives 12. With a hard effort and no Brooklyn entry, there is no later 13 through May 23. Recommend steady if April 25 is the priority. If hard is chosen, offer a later date subject to recovery. Keep the conservative default while undecided.
- **COROS inputs.** Use structured fields. COROS exposes lap times and HR, plus workout HR time series where available. Recorded watch speed can differ from treadmill belt speed. Store duration in seconds, nullable recorded speed and HR, source, workout/rep match and separately confirmed belt speed. Calculate drift only across comparable steady segments after warm-up, with comparable incline and effort. Missing evidence leaves progression undecided. The daily ingestion path still needs wiring and validation.
- **Single writer.** The subsequent GitHub change removed the page's COROS send path. Keep it disabled. The page still loads v1 in app.js around line 501. Dec 24 shows reps and Dec 27 shows 5.5 miles, versus easy 2 and long 4 in v2. Label the old calendar clearly or retire it before rollout. Verify the deployed page, durable private state, duplicate prevention and device delivery separately. Disabling a writer does not enable automatic ChatGPT scheduling.

## What to preserve

The healthy week ending Jan 31 reaches 30.05 miles. Keep whole-mile long runs, the Jan 26 cooldown adjustment, Christmas Day Lift B, optional Santa Ana, LA tempo and the OC decision gate. No holiday scheduling objection remains.

Please rerun from the repository root after changes.

```sh
node engine/test.js
node --test engine/round4.test.cjs reviews/chatgpt-round-4.cjs reviews/chatgpt-round-5.cjs
```
