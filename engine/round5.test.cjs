// Claude's round 5 tests. Synthetic data only. Run: node --test engine/round5.test.cjs
// Complements reviews/chatgpt-round-5.cjs and engine/fuzz.test.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('./engine.js'), D = E.dateOf;
const green = E.season({ asOf: D(0) }).weeks;
const full = n => { const logs = {}; for (const w of green.slice(0, n)) for (const d of w.days) logs[d.d] = { runs: d.mi ? [d.mi] : [] }; return logs; };

/* ---------- fever ---------- */
test('fever Monday, well Tuesday: easy only through Sunday, return week Monday, no lift A or B', () => {
  const w = E.season({ asOf: D(0, 1), checkins: { [D(0)]: { sick: 'fever' }, [D(0, 1)]: { sick: 'well' } } }).weeks;
  assert.ok(w[0].days.slice(1).every(d => !d.segs && d.type !== 'Long' && d.mi <= 3 && !['A', 'B'].includes(d.lift)));
  assert.equal(w[1].mode, 'return'); assert.ok(!w[1].days.some(d => d.segs || ['A', 'B'].includes(d.lift)));
});
test('fever with no well check-in: later weeks are labelled previews and not sendable', () => {
  const w = E.season({ asOf: D(0, 2), checkins: { [D(0)]: { sick: 'fever' } } }).weeks;
  assert.ok(w[0].days.every(d => d.mi === 0));
  assert.deepEqual(w[1].assumes, ['a check-in that says well']); assert.equal(w[1].sendable, false);
  assert.ok(w[1].notes[0].startsWith('Preview only'));
  assert.equal(w[0].sendable, true, 'the current week is facts, not a preview');
});
test('a check-in that misspells well does not end a fever pause, and is reported', () => {
  const s = E.season({ asOf: D(0, 3), checkins: { [D(0)]: { sick: 'fever' }, [D(0, 2)]: { sick: 'Well' } } });
  assert.equal(s.weeks[0].days[3].mi, 0); assert.ok(s.warnings.some(x => x.includes('"Well"')));
});

/* ---------- pain ---------- */
test('stride pain on a week with unknown days still blocks quality next week', () => {
  const logs = full(4); for (const d of green[4].days.slice(0, 3)) logs[d.d] = { runs: d.mi ? [d.mi] : [] };
  const w = E.season({ asOf: D(5), logs, checkins: { [D(4, 4)]: { pain: 'stride' } } }).weeks;
  assert.equal(w[4].kind, 'unknown'); assert.ok(!w[5].days.some(d => d.segs));
});
test('stride pain midweek drops the later session that week; a pain-free check-in unlocks the next week', () => {
  const w = E.season({ asOf: D(6), checkins: { [D(6, 0)]: { pain: 'stride' } } }).weeks;
  assert.ok(!w[6].days.slice(1).some(d => d.segs));
  const ok = E.season({ asOf: D(6, 3), checkins: { [D(6, 0)]: { pain: 'stride' }, [D(6, 3)]: { pain: 'none' } } }).weeks;
  assert.ok(ok[7].days.some(d => d.segs), 'next week has quality again');
});
test('open pain past the current horizon: later weeks are previews that assume an all-clear', () => {
  const w = E.season({ asOf: D(3, 2), checkins: { [D(3, 1)]: { pain: 'stride' } } }).weeks;
  assert.ok(!w[4].days.some(d => d.segs), 'the week after the report has no quality');
  assert.deepEqual(w[5].assumes, ['a pain-free check-in']);
});

/* ---------- missing history ---------- */
test('one unconfirmed week holds; over 14 days without a confirmed run stops progression', () => {
  const one = E.season({ asOf: D(5), logs: full(4) }).weeks[5];
  assert.equal(one.mode, 'hold');
  const two = E.season({ asOf: D(5), logs: full(3) }).weeks[5];
  assert.equal(two.mode, 'history'); assert.ok(!two.days.some(d => d.segs || d.type === 'Long'));
  assert.ok(two.why.includes('No run confirmed for 15 days'), two.why);
});

/* ---------- 30-day window, dates and paces ---------- */
test('the long-run cap is measured from the run date, not from Monday', () => {
  const logs = full(4); logs[D(4, 0)] = { runs: [10] };                    // a 10 on Mon Jan 18, 34 days before Sun Feb 21
  const s = E.season({ asOf: D(5), logs }).weeks;
  for (const wk of s) for (const d of wk.days.filter(d => d.type === 'Long')) {
    let m = 0; for (const x of s.flatMap(w => w.days)) if (x.d < d.d && E.diff(x.d, d.d) <= 30) m = Math.max(m, x.status === 'done' ? x.longest : x.mi);
    if (E.diff(E.START, d.d) > 30) assert.ok(d.mi <= Math.floor(m) + 1, `${d.d}: ${d.mi} after ${m}`);
  }
});
test('a moved session is re-paced for the day it is run', () => {
  const paces = [{ from: E.START, e: 4.4, t: 5.5, tCap: 158, eCap: 145 }, { from: D(6, 2), e: 4.4, t: 5.6, tCap: 158, eCap: 145 }];
  const d = E.season({ asOf: D(0), paces, checkins: { [D(6, 1)]: { sick: 'well', pain: 'none', legs: 'sore', sleep: 'bad', mot: 'ok' } } }).weeks[6].days[2];
  assert.ok(d.moved); assert.ok(d.segs.filter(s => s[0] === 'Threshold').every(s => s[2] === 5.6));
});
test('converted sessions never add miles or reach the long run', () => {
  const ck = { sick: 'well', pain: 'none', legs: 'heavy', sleep: 'bad', mot: 'ok' };
  for (let w = 0; w < E.WEEKS; w++) {
    const wk = E.season({ asOf: D(0), checkins: { [D(w, 1)]: ck, [D(w, 2)]: ck, [D(w, 4)]: ck } }).weeks[w];
    assert.ok(wk.total <= wk.planned + 0.01, `wk${w + 1}`);
    const lg = wk.days.find(d => d.type === 'Long'); if (lg) assert.ok(wk.days.every(d => d.type !== 'Easy' || d.mi < lg.mi), `wk${w + 1}`);
  }
});

/* ---------- lifts ---------- */
test('no full lift on an event day or the day before a long event, wherever it falls in the window', () => {
  for (const date of ['2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16', '2027-03-17', '2027-03-18', '2027-03-19', '2027-03-20', '2027-03-21']) {
    const days = E.season({ asOf: D(0), events: { vhalf: { date } } }).weeks.slice(11, 13).flatMap(w => w.days);
    const i = days.findIndex(d => d.d === date);
    assert.ok(!['A', 'B'].includes(days[i].lift) && !['A', 'B'].includes(days[i - 1]?.lift), date);
  }
});

/* ---------- Cherry Blossom ---------- */
test('hard Cherry Blossom moves the 13 to May 9, gated on that morning', () => {
  for (const brooklyn of ['lost', 'won']) {
    const w = E.season({ asOf: D(0), events: { cherry: { entry: 'won', effort: 'hard' }, brooklyn: { entry: brooklyn } } }).weeks;
    assert.equal(w[17].days[6].mi, 12); assert.equal(w[19].days[6].mi, 13); assert.equal(w[19].days[6].gate, 'deferred');
  }
  const steady = E.season({ asOf: D(0), events: { cherry: { entry: 'won', effort: 'steady' } } }).weeks;
  assert.equal(steady[17].days[6].mi, 13); assert.notEqual(steady[19].days[6].mi, 13);
});

/* ---------- review notes ---------- */
test('a big overrun and a single-run spike are called out', () => {
  const logs = full(3); for (const d of green[3].days) logs[d.d] = { runs: d.mi ? [d.mi + 2] : [] }; logs[D(3, 5)] = { runs: [9] };
  const n = E.season({ asOf: D(4), logs }).weeks[3].notes.join(' ');
  assert.ok(n.includes('Extra miles')); assert.ok(n.includes('BJSM'));
});
test('malformed inputs are reported, not guessed', () => {
  const s = E.season({ asOf: D(1), logs: { [D(0)]: { runs: '3' }, 'Dec 22': { runs: [3] } }, checkins: { [D(0, 1)]: { legs: 'tired' } }, events: { foo: {}, la5k: { effort: 'fast' } } });
  assert.equal(s.warnings.length, 5); assert.equal(s.weeks[0].days[0].status, 'unknown');
  assert.ok(s.weeks.every(w => w.sendable === false), 'nothing is sendable until the inputs are fixed');
});
