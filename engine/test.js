'use strict';
// Scenario tests for engine.js. Synthetic data only. Run: node engine/test.js  (writes engine/out/scenarios.md)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const E = require('./engine.js');

/* Log weeks [0, upTo) exactly as planned, recomputing the plan after each week (the plan depends on the past).
 * edit(w, day) may return: undefined (as planned), null (unknown: no log), or runs [] / [mi, ...]. */
function simulate(upTo, edit = () => undefined, extra = {}) {
  const st = { logs: {}, checkins: {}, events: {}, ...extra };
  for (let w = 0; w < upTo; w++) {
    const s = E.season({ ...st, asOf: E.dateOf(w) });
    for (const d of s.weeks[w].days) {
      const e = edit(w, d);
      if (e === null) continue;
      const runs = e !== undefined ? e : d.mi > 0 ? [d.mi] : [];
      if (d.mi > 0 || e !== undefined) st.logs[d.d] = { runs };
    }
  }
  return { st, s: E.season({ ...st, asOf: E.dateOf(upTo) }) };
}
const T = (w, d) => w.days.map(x => x.title || x.type);
const longOf = wk => { const x = wk.days.find(d => ['Long', 'Race', 'Event'].includes(d.type) && d.dow === 'Sun') || wk.days.find(d => d.type === 'Race'); return x ? (x.type === 'Long' ? `${x.mi}` : x.title) : '—'; };
const qOf = wk => wk.days.filter(d => d.segs).map(d => `${d.dow} ${d.title.replace(/ at [\d.]+ mph/, '')}`).join('; ') || '—';
const row = wk => `| ${wk.w + 1} | ${E.dateOf(wk.w, 6).slice(5)} | ${wk.goal} | ${wk.total} | ${longOf(wk)} | ${qOf(wk)} | ${wk.mode}${wk.notes.length ? ': ' + wk.notes.join(' ') : ''} |`;
const HEAD = '| Wk | Ends | Goal | Est. mi | Sunday / event | Quality | Mode and notes |\n|---:|---|---:|---:|---|---|---|';
const out = [];
const table = (title, weeks) => out.push(`### ${title}\n\n${HEAD}\n${weeks.map(row).join('\n')}\n`);

/* ---------- invariants checked on every season produced ---------- */
function invariants(s, label) {
  for (const wk of s.weeks) {
    const lg = wk.days.find(d => d.type === 'Long');
    for (const d of wk.days) {
      if (['Easy', 'Long'].includes(d.type)) assert(Number.isInteger(d.mi), `${label} wk${wk.w + 1} ${d.dow}: ${d.mi} is not a whole mile`);
      if (d.type === 'Easy' && lg) assert(d.mi < lg.mi, `${label} wk${wk.w + 1} ${d.dow}: easy ${d.mi} ≥ long ${lg.mi}`);
      if (d.event) assert(E.EVENTS.find(e => e.id === d.event) && ['registered', 'won'].includes((s.events[d.event]).entry), `${label}: unentered event prescribed`);
    }
    assert(wk.total <= wk.allow + 0.6, `${label} wk${wk.w + 1}: total ${wk.total} exceeds allowance ${wk.allow}`);
    const qs = wk.days.map((d, i) => d.segs || d.type === 'Race' ? i : -1).filter(i => i >= 0);
    for (let k = 1; k < qs.length; k++) assert(qs[k] - qs[k - 1] >= 2, `${label} wk${wk.w + 1}: hard days back to back`);
  }
}

/* 1. Healthy path, lotteries pending */
const H = E.season({ asOf: '2026-12-20' }); invariants(H, 'healthy');
table('Healthy path (lotteries pending: neither Cherry Blossom nor Brooklyn prescribed)', H.weeks);
assert.strictEqual(H.weeks[5].allow, 30); assert(Math.abs(H.weeks[5].total - 30) <= 0.5);
assert.strictEqual(H.weeks[17].days[6].mi, 13);

/* 2. Lottery outcomes */
const CBno = E.season({ asOf: '2026-12-20', events: { cherry: { entry: 'won', effort: 'hard' }, brooklyn: { entry: 'lost' } } }); invariants(CBno, 'cherry+noBrooklyn');
table('Cherry Blossom won (raced hard), Brooklyn lost: weeks 13–22', CBno.weeks.slice(12));
// Round 4: a hard 10-miler is not followed by a new longest within a week, and that long run waits on a morning check-in.
assert.strictEqual(CBno.weeks[15].days[6].mi, 10, 'Apr 11 repeats the 10 after a hard Cherry Blossom'); assert.strictEqual(CBno.weeks[15].days[6].gate, 'cherry');
assert.strictEqual(CBno.weeks[17].days[6].mi, 12, 'the 13 is not forced after a hard Cherry Blossom');
const CBsteady = E.season({ asOf: '2026-12-20', events: { cherry: { entry: 'won', effort: 'steady' }, brooklyn: { entry: 'lost' } } }); invariants(CBsteady, 'cherry steady');
table('Cherry Blossom won (run steady), Brooklyn lost: weeks 15–16', CBsteady.weeks.slice(14, 16));
const BK = E.season({ asOf: '2026-12-20', events: { cherry: { entry: 'lost' }, brooklyn: { entry: 'won' } } }); invariants(BK, 'brooklyn');
table('Cherry Blossom lost, Brooklyn won: weeks 19–22', BK.weeks.slice(18));

/* 3. Unlogged week 5 (Jan 18–24), then the sync arrives */
const U = simulate(5, w => w === 4 ? null : undefined); invariants(U.s, 'unlogged');
assert.strictEqual(U.s.weeks[5].mode, 'hold'); assert(U.s.weeks[5].allow <= U.s.weeks[4].allow); assert(!U.s.weeks[5].days.some(d => d.type === 'Intervals'));
const Ufix = simulate(5); // same weeks, logs present
table('Week 5 unlogged → week 6 holds (nothing counts as skipped)', U.s.weeks.slice(4, 7));
table('Same week once the sync arrives → week 6 back to 30', Ufix.s.weeks.slice(4, 7));
assert.strictEqual(Ufix.s.weeks[5].allow, 30);

/* 4. Confirmed zero (travel) in week 5 */
const Z = simulate(5, w => w === 4 ? [] : undefined); invariants(Z.s, 'zero');
table('Week 5 confirmed zero (non-medical) → 75% restart, +25% a week back', Z.s.weeks.slice(4, 10));
assert(Z.s.weeks[5].allow > 0 && Z.s.weeks[5].allow >= Math.round(23 * 0.75));

/* 5. Fever Saturday Jan 23, then return */
const F = simulate(5, () => undefined, { checkins: { '2027-01-23': { sick: 'fever', pain: 'none', legs: 'normal', sleep: 'ok', mot: 'ok' }, '2027-01-25': { sick: 'well', pain: 'none', legs: 'normal', sleep: 'ok', mot: 'ok' } } }); invariants(F.s, 'fever');
table('Fever on Sat Jan 23 (rests Sat and Sun), well again Mon Jan 25 → return week, rebuild without rebound', F.s.weeks.slice(4, 11));
for (let w = 6; w < 10; w++) assert(F.s.weeks[w].allow <= Math.round(F.s.weeks[w - 1].total * 1.25) + 1, `fever rebound in wk${w + 1}`);
assert.strictEqual(F.s.weeks[5].mode, 'return'); assert(!F.s.weeks[5].days.some(d => d.segs));
assert(!F.s.weeks[6].days.some(d => d.segs), 'no quality in the first rebuild week after illness');

/* 6. Capped run: long runs cut to 3 in weeks 1–2 */
const C = simulate(2, (w, d) => d.type === 'Long' ? [3] : undefined); invariants(C.s, 'capped');
table('Long runs cut to 3 mi in weeks 1–2 → week 3: long capped at 4, easy runs capped at 3, volume follows what was actually done', C.s.weeks.slice(2, 3));
assert(C.s.weeks[2].days[6].mi === 4); assert(C.s.weeks[2].days.every(d => d.type !== 'Easy' || d.mi <= 3), 'easy runs capped at 3');

/* 7. Moved workout: Tue Feb 2 sore legs + bad sleep; Wed still bad */
const mk = (legs, sleep) => ({ sick: 'well', pain: 'none', legs, sleep, mot: 'ok' });
const M1 = E.season({ asOf: '2026-12-20', checkins: { '2027-02-02': mk('sore', 'bad') } }); invariants(M1, 'swap');
const M2 = E.season({ asOf: '2026-12-20', checkins: { '2027-02-02': mk('sore', 'bad'), '2027-02-03': mk('sore', 'bad') } }); invariants(M2, 'swap twice');
const M3 = E.season({ asOf: '2026-12-20', checkins: { '2027-01-22': mk('heavy', 'bad') } }); invariants(M3, 'friday');
out.push(`### Moved workouts\n\n| Case | Mon → Sun |\n|---|---|\n| Week 7 as planned | ${T(H.weeks[6]).join(' · ')} |\n| Tue Feb 2 sore legs, bad sleep | ${T(M1.weeks[6]).join(' · ')} |\n| …and Wed still sore | ${T(M2.weeks[6]).join(' · ')} |\n| Fri Jan 22 (moved threshold) heavy legs, bad sleep | ${T(M3.weeks[4]).join(' · ')} |\n`);
assert.strictEqual(M1.weeks[6].days[2].type, 'Threshold'); assert.notStrictEqual(M1.weeks[6].days[4].type, 'Intervals');
assert.strictEqual(M2.weeks[6].days[2].type, 'Easy'); assert.strictEqual(M3.weeks[4].days[4].type, 'Easy');

/* 8. Hard Saturday race: LA 5K raced hard after a long run cut to 7 */
const RH = simulate(10, (w, d) => w === 8 && d.type === 'Long' ? [7] : undefined, { events: { la5k: { effort: 'hard' } } }); invariants(RH.s, 'hard sat');
const RT = simulate(10, (w, d) => w === 8 && d.type === 'Long' ? [7] : undefined); invariants(RT.s, 'tempo sat');
table('LA 5K raced hard (previous long 7) → Sunday held at 7; next quality moves', RH.s.weeks.slice(10, 12));
table('LA 5K as tempo (same history) → Sunday may step to 8', RT.s.weeks.slice(10, 11));
assert.strictEqual(RH.s.weeks[10].days[6].mi, 7); assert.strictEqual(RT.s.weeks[10].days[6].mi, 8);

/* 9. One head cold day: athlete rules vs strict rules; one changed day does not hold the week */
const hc = { '2027-01-18': { sick: 'head', pain: 'none', legs: 'normal', sleep: 'ok', mot: 'ok' } };
const A1 = simulate(5, () => undefined, { checkins: hc }), S1 = simulate(5, (w, d) => w === 4 && d.d === '2027-01-18' ? [3] : undefined, { checkins: hc, rules: 'strict' });
out.push(`### One head-cold day on Mon Jan 18\n\n| Rule set | Jan 18 | Week 6 allowance | Week 6 mode |\n|---|---|---:|---|\n| Athlete (Bradley's rules) | ${A1.s.weeks[4].days[0].title} | ${A1.s.weeks[5].allow} | ${A1.s.weeks[5].mode} |\n| Strict (Longview v1) | ${S1.s.weeks[4].days[0].title} | ${S1.s.weeks[5].allow} | ${S1.s.weeks[5].mode} |\n`);
assert.strictEqual(A1.s.weeks[5].allow, 30); assert.strictEqual(S1.s.weeks[5].allow, 30, 'one eased day must not hold the week');

/* 10. Round 4: the event sits on its own date and is that week's long run */
const VH = E.season({ asOf: '2026-12-20', events: { vhalf: { date: '2027-03-20' } } }); invariants(VH, 'vhalf moved');
out.push(`### Virtual NYC Half moved to Sat Mar 20\n\n| Week | Mon → Sun |\n|---|---|\n| 13 | ${T(VH.weeks[12]).join(' · ')} |\n| 14 | ${T(VH.weeks[13]).join(' · ')} |\n`);
assert.strictEqual(VH.weeks[12].days[5].event, 'vhalf'); assert.notStrictEqual(VH.weeks[12].days[6].type, 'Long');

/* 11. Round 4: a 6 mi week before Rose Bowl → held at 6: quality goes, the race stays */
const LO = simulate(3, (w, d) => w === 2 ? (d.dow === 'Mon' ? [6] : []) : undefined); invariants(LO.s, 'low allowance');
out.push(`### Week 3 run at 6 mi → Rose Bowl week held at ${LO.s.weeks[3].allow} mi\n\n| Mon → Sun | Notes |\n|---|---|\n| ${T(LO.s.weeks[3]).join(' · ')} | ${LO.s.weeks[3].notes.join(' ')} |\n`);
assert(LO.s.weeks[3].days.some(d => d.event === 'rosebowl' && d.mi > 0)); assert(!LO.s.weeks[3].days.some(d => d.segs));

fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', 'scenarios.md'), `# Engine scenarios (generated by engine/test.js; do not edit by hand)\n\n${out.join('\n')}`);
console.log('All scenario assertions passed. Wrote engine/out/scenarios.md');
