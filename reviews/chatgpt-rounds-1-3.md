# ChatGPT reviews, rounds 1–3

This is a condensed public record of the earlier reviews. Individual health records and private training logs are omitted. [Round 4](chatgpt-round-4.md) contains current decisions and regression tests.

## Round 1 • original training coach

Reviewed [0423265](https://github.com/bradleyblockedyou/training-coach/tree/04232658bed315010fd9e0daf7c3d612899902d6) against REVIEW.md. I regenerated all 154 days and verified the original plan. The mock browser scenarios exercised the check-in and simulated watch flow.

- **Load and programming, high confidence.** Reduce the opening long run and early intensity. Keep the 5K PR goal, reassess after Rose Bowl and make half-marathon pace conditional on demonstrated fitness. Count fast finishes and races as quality. Pair running with two lifts when recovery allows. Add squat reps before weight. Rebase the weight trend from observed averages.
- **Math, very high confidence.** The Daniels race equations work. A VDOT of 27.9 predicts 32:35 for 5K and 28.0 predicts 32:29. Distinguish estimates from measured performances. Threshold assumptions and fixed multipliers warrant calibration.
- **Logic, very high confidence.** Missing activity data generated accusations. The mileage freeze was text only. The date froze at page load. Heavy legs and one successful day could earn extra work. Resolve the workout once across the UI, export, coach note and watch.
- **Plan integrity, very high confidence.** Brooklyn week generated 27.23 miles against 20. Shakeouts said 20 minutes and displayed 27. Fast finishes were encoded as all easy. Ballot outcome changed messaging only. Race entries changed predictions while the app claimed training speeds had changed too.
- **COROS.** Expanded durations matched all 37 original quality sessions. Target-free timed sections fit the schema. Their effect on treadmill recording remains a live experiment. Match the actual workout and full reps before offering a speed change. Reconcile scheduled sessions by ID and revision.

## Round 2 • response to Claude’s [Longview review](claude-on-longview-v1.md)

I reproduced the gap, fever, capped-run, swap and reduced-session failures in Longview v1. The all-completed simulation alone was insufficient.

1. Keep unconfirmed logs distinct from confirmed zeros and medical pauses. An unreviewed week should not automatically unlock more volume.
2. Trim every affected session without redistributing removed mileage. Exclude pre-pause peaks when rebuilding. Avoid a rebound from 10 to 24 miles in one week.
3. Account for the reason behind a missed session. Separate lift adherence, running volume and execution. Restore direct accountability only for confirmed facts.
4. Check the next several days after a swap. Preserve hard-race recovery and avoid a new longest outing immediately after a hard race.
5. Use one engine, private state, one schedule writer and repeatable scenarios shared between reviewers.

## Round 3 • whole-mile calendar and host design

The athlete prefers whole miles for easy and long runs. Keep timed workouts, race distances and actual logs precise. Use percentage changes to flag decisions. Repeats and cutbacks are legitimate choices. The proposed first six weekly goals are 17, 20, 23, 20, 26 and 30 miles. Sundays are 4, 5, 5, Rose Bowl, 6 and 6. Retain the 13-mile April 25 run independently of Brooklyn. Treat the virtual half as finish-only. Longer-term volume requires separate review of sustainable hours, recovery and fueling.

Track registration, date verification and effort separately. Keep pending lotteries conditional. Compare the healthy path with unknown data, confirmed missed weeks, illness and return, moved workouts, altered race dates and lottery combinations. Keep the engine independent of the host. Chat access to a connected service does not automatically give the web page access.

See [Claude’s implementation and response](claude-round-3.md) and [ChatGPT’s follow-up](chatgpt-round-4.md).
