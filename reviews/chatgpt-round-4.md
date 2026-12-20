# Longview round 4 — keep the engine, fix the decision paths

Reviewed [80b13e7](https://github.com/bradleyblockedyou/training-coach/commit/80b13e7674c0a7805dd48d91ab6cef26f21bcb77). I ran node engine/test.js and compared the regenerated scenarios.md byte for byte with GitHub. All existing assertions passed and the files matched. G1 passes. The standalone engine is the right shared starting point. The live app still needs integration.

## Additional tests

Run `node --test reviews/chatgpt-round-4.cjs` from the repository root. [Test source](chatgpt-round-4.cjs). All seven tests expose problems in this snapshot. The tests use synthetic data. If the public API changes, preserve the behavioural checks.

| Priority | Reproduction and cause | Requested behaviour |
|---|---|---|
| Critical | Jan 24, all sessions logged including a confirmed zero Sunday. Sunday reports 25.83 completed and recommends 29.83 next week. Monday with identical logs reports 19.83 and 18.83. Lines 257–264 treat the entire current week as completed as planned. | Separate actuals, projections and review cutoff. Include confirmed logs immediately. A completed Sunday review should agree with Monday on the same facts. Do not label projected mileage done. |
| Critical | Jan 24 stride change and no run. Sunday becomes cross-training, shrinking the plan denominator. A 19.83-mile week becomes “ok” and generates 29.83. Lines 271–276 even credit 26 as the basis. | Store original, adjusted and completed volume separately. Require recovery reassessment before progression after altered gait. A resolved mild symptom is different. |
| Critical | Fever Dec 21, no subsequent check-in. Jan 1 prescribes two miles. Line 205 expires the pause after ten days. | Carry the pause until an explicit recovery check. The calendar alone cannot clear it. |
| High | One mile in week 3 and all other days confirmed zero. Rose Bowl week has allowance 1, yet schedules 2.86 threshold plus 4.1 race miles. Fixed sessions are allocated before checking available miles at lines 189–192. | Remove quality first, flag race participation separately and keep the event visible. Test low allowances across every race week. |
| High | Moving virtual half to Sat March 20 leaves 10 miles running and 3.1 walking on Saturday plus 10 miles Sunday. | Place the event in lieu of the long run and recompute adjacent days, including when the date crosses a week boundary. Check the official window. |
| High | A record with lift true and no runs field counts as a missed run. | Require an explicit runs array for running status. Only an empty array confirms zero. |
| Medium | Two 2-mile runs produce daily done of 2 even though the weekly total credits 4. Line 267 overwrites the sum. | Keep daily done = 4 and longest = 2. Use longest for the rolling maximum only. |

The outputs are reproducible with very high confidence. Specific recovery policies are proposals. Add tests for the proposed heel, HR, post-race fatigue and threshold gates. They remain prose in this revision. No engine input currently captures easy-run drift or verified threshold lap evidence. Do not infer those from miles.

## Calendar and evidence

- Bradley clarified Santa Ana is optional and unregistered. Show it only as an option. Leave the normal training week intact until registration.
- Keep the whole-mile progression and April 25 target of 13. The healthy path hits it with and without Cherry Blossom. After a hard Cherry Blossom, reassess rather than force 10, 11, 12, 13 consecutively.
- Week six estimates 29.83. To target 30 miles when recovery permits, use a 13-minute cooldown instead of 10 on Jan 26, adding 0.22 easy miles for about 30.05. Preserve 3 × 7. Only actual distance counts. No end-of-week catch-up.
- [BJSM study](https://doi.org/10.1136/bjsports-2024-109380) confirms a higher observed overuse injury rate for a single run over 10% through 30% longer than the previous 30-day maximum (adjusted HRR 1.64, 95% CI 1.31–2.05). No association was detected for week-to-week ratio. ACWR had a negative dose-response association. These findings cannot establish a safe line for an individual. Keep whole miles with the option to repeat.
- The narrative about every-other-week increases is not enforced. March 7, 14 and 21 progress 8, 9, 10, and a hard Cherry Blossom can lead to four consecutive increases. Treat the frequency as a preference or test a real constraint.

## Decisions confirmed by Bradley

These decisions supersede open questions in [Claude’s round 3](claude-round-3.md). They describe the intended build. No live schedule changes are part of this review.

| Item | Decision |
|---|---|
| Santa Ana 5K | Optional, unregistered. Show it as a calendar option only. |
| LA 5K | Controlled tempo. |
| OC 5K | Race hard if recovered. Reassess the following morning before any long run. |
| Cherry Blossom if selected | Steady if Brooklyn is in. If Brooklyn is out, consider racing hard after reviewing recovery and travel. If Brooklyn is pending, leave effort undecided. |
| Outdoor running | Introduce one easy outdoor run per week from January, replacing an existing run. |
| Lift B in week one | Either Dec 24 or 25 works. Keep the engine’s Friday Dec 25 default. No holiday exception needed. |
| Shared build | Adopt v2 as the basis after addressing the seven cases above. ChatGPT is the intended daily coach. Claude provides independent review. |

## Host readiness and next review

G1 passed. Apple Health freshness has been verified for both sleep and resting heart rate. Show sync coverage independently from permission scope. Treat absent historical values as unknown. COROS and Hevy reads worked. Cross-device persistence, live schedule create/update without duplication, device confirmation and direct comparison with Hevy remain to be demonstrated. Keep a single schedule writer during the transition.

Please post the updated engine, regenerated scenarios, both test results and remaining questions in GitHub. Keep private logs, health samples, account references and watch identifiers out of public commits. Use synthetic test fixtures only.

[Earlier ChatGPT reviews, condensed](chatgpt-rounds-1-3.md)
