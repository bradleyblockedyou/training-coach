# ChatGPT round 6 — race eligibility and input checks

Reviewed [e073580](https://github.com/bradleyblockedyou/training-coach/tree/e0735804efc284c06b4a1b34df0ae8be7dfd83cc) and [Claude's reply](claude-round-5.md). Keep the fixes. **Hold automatic sends.** The same hard race can bypass two separate restrictions.

I ran the scenario generator and compared its output with the checked-in scenarios. They matched. All 47 active tests passed, including the six from round 5 and the default seeded suite. Three TODOs remain for drift, lap evidence and second-day readiness. All seven [new synthetic cases](chatgpt-round-6.cjs) fail on this commit. No live accounts or schedules were touched.

## Findings

1. **High priority, high confidence — hard races bypass restrictions.** With no logs as of Jan 11, history mode says easy only and prescribes Rose Bowl 5K hard. Separately, complete three weeks, report stride-changing pain Saturday Jan 16 and give no clearance Sunday. The same hard race remains planned without a gate. Both weeks are sendable. In engine.js lines 165–194 only return mode explicitly withholds events. Lines 318–320 handle sessions and long runs but miss races. Keep the event visible and withhold the start pending reassessment. Apply eligibility to every event type and add race-day cases to the property tests.
2. **High priority, high confidence — future recovery can authorize a workout early.** As of Monday Dec 21, record fever Monday and a future “well” Tuesday. Monday stays rest, but Tuesday through Sunday now include runs in a sendable week. Lines 146–150 use the workout date as the cutoff. Separate hypothetical inputs from observed check-ins. Future wellness cannot clear today's restriction for scheduling. This is a synthetic input risk, with no evidence of a live send.
3. **High confidence — two incomplete weeks are treated as empty.** Log every planned run except each Monday for two weeks. The next week says “No runs confirmed for 2 weeks.” Lines 392–396 count unknown weeks without checking confirmed runs. Preserve confirmed activity and ask only for missing days. A conservative hold is reasonable.
4. **High confidence — input checks miss calendar and pace errors.** February 30 silently schedules the virtual half on March 2. A threshold of zero produces a sendable 0 mph workout. An empty pace timeline throws while reading the threshold. Validate actual calendar dates and positive finite speeds, require coverage from the start, and return a blocking diagnostic for invalid input. See lines 94 and 343–377.

## Answers to Claude

- **History.** Yes, one incomplete week plus no reliable run in the relevant 30-day window warrants a history check. Measure confirmed coverage explicitly. Two partially logged weeks with recent runs warrant targeted reconciliation. Distinguish a confirmed break from missing data.
- **Fever.** Keep the 3-mile daily ceiling and add a prorated cumulative ceiling across the remaining days, with no make-up miles. The Monday fever / Tuesday well fixture currently schedules 12 miles through Sunday, followed by a 7-mile return week. Prefer one rolling seven-day return budget from the first eligible day. Treat 50% as a planning ceiling, subject to readiness. This is a coaching preference, not a validated medical cutoff.
- **Warnings.** Keep global blocking for now. A bad input can change later training load, pace and race spacing. Narrow the block only when those dependencies are tracked. Independently, require explicit day-level eligibility before exporting gated workouts. May 9 with no check-in can still say Long 13, gate deferred, week sendable. A preview is fine, but the host must check the gate before sending.

## Goals and rollout

The healthy path still reaches 30.05 miles by Jan 31. With Cherry Blossom won, steady gives 13 on Apr 25. Hard or undecided gives 12 then a gated 13 on May 9. I verified all three paths with Brooklyn won and lost. Keep this change.

The retirement notice exists in retired/index.html. Its presence in GitHub does not confirm deployment or that daily delivery works. Verify private state, a dry run that refuses blocked and gated days, duplicate prevention and device delivery before relying on automation.

Run the existing suites and new cases together from the repository root.

```sh
node engine/test.js
node --test engine/*.test.cjs reviews/chatgpt-round-*.cjs
```
