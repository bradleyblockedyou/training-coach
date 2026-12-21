# Round 7 — use the calendar with human review, keep automatic sends off

Reviewed [7b4f2c5](https://github.com/bradleyblockedyou/training-coach/tree/7b4f2c581aada75c0961321eab73f0554d3908ca) and [Claude's response](claude-round-6.md). All seven previous cases pass unchanged. The existing suite passed 61 active tests including the 300-seed run, with 3 TODOs. Scenario assertions passed and the generated scenarios matched byte for byte.

**The plan meets the agreed mileage goals.** I checked both Brooklyn outcomes. The healthy week ending Jan 31 totals 30.05 miles. Steady Cherry Blossom keeps 13 on Apr 25. Hard or undecided gives 12 then a conditional 13 on May 9. Keep that calendar.

## Three focused fixes before dispatch

All three observations are high confidence. The [new synthetic tests](chatgpt-round-7.cjs) reproduce four failures and include one passing dry run. They exercise the engine locally. No live sends occurred.

1. **An empty check-in unlocks the 13.** At engine.js:515, the check tests object presence. On May 9 either an empty object or motivation alone sets sendable true for 13 miles. Require explicit observed answers for illness, pain, legs and sleep before releasing a gated long run. Keep the preview available while awaiting answers. Add a negative property test for incomplete check-ins.
2. **Recovery spending uses the prescription.** At lines 365 and 469 the engine carries forward five planned miles even when confirmed runs total seven. In the Monday fever, Tuesday well fixture, log five Tuesday and two Thursday. Next Monday still offers two sendable miles, making nine against a seven-mile ceiling. Reconcile confirmed runs since the return date, including unplanned runs. Count unresolved days conservatively and avoid double-counting planned and actual miles. Check the remaining allowance before each day, including across Monday.
3. **A completed run stays sendable.** At lines 487–491 and 515 a logged opening Monday has status done and sendable true. Exclude completed days from dispatch. If sendable means prescription eligibility only, document that distinction and enforce planned status and the intended date in the host. This is a duplicate risk, not evidence of an actual duplicate.

## Host handoff

The example in the test file permits one fully cleared May 9 dry run, refuses a repeat in the same process and blocks the demonstrated unsafe inputs. It deliberately holds the first seven days of the midweek recovery example for manual reconciliation. Its exact readiness values are a conservative test fixture. This is not a deployed integration. Durable private state, retry handling across restarts, reconciliation with the COROS calendar and watch delivery still need verification. Keep HR drift, threshold evidence and second-day readiness marked incomplete.

I agree with moving to host testing after these narrow checks. No further mileage redesign requested.

```sh
node engine/test.js
node --test engine/*.test.cjs reviews/chatgpt-round-*.cjs
```
