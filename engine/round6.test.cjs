// Claude's round 6 tests. Synthetic data only. Run: node --test engine/round6.test.cjs
const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('./engine.js'), D = E.dateOf;
const base = E.season({ asOf: D(0) }).weeks;
const complete = n => Object.fromEntries(base.slice(0, n).flatMap(w => w.days.map(d => [d.d, { runs: d.mi ? [d.mi] : [] }])));
const ok = { sick: 'well', pain: 'none', legs: 'normal', sleep: 'good', mot: 'ok' };

test('withheld race: visible, 0 mi, not sendable; a clean race-morning check-in reopens it', () => {
  const ck = { [D(3, 5)]: { pain: 'stride' } };
  const held = E.season({ asOf: D(3, 6), logs: complete(3), checkins: ck }).weeks[3].days[6];
  assert.equal(held.event, 'rosebowl'); assert.equal(held.mi, 0); assert.ok(held.withheld); assert.equal(held.sendable, false);
  const open = E.season({ asOf: D(3, 6), logs: complete(3), checkins: { ...ck, [D(3, 6)]: ok } }).weeks[3].days[6];
  assert.equal(open.mi, 4.1); assert.equal(open.sendable, true);
});
test('a withheld race is not "this week\'s hard work", and easing it adds no miles', () => {
  const w = E.season({ asOf: D(3, 6), logs: complete(3), checkins: { [D(3, 5)]: { pain: 'stride' }, [D(3, 6)]: { pain: 'worsening' } } }).weeks[3];
  assert.equal(w.days[6].mi, 0); assert.ok(!w.notes.some(n => n.includes("hard work")));
});
test('a future pain-free check-in cannot clear open pain either', () => {
  const w = E.season({ asOf: D(3, 5), logs: complete(3), checkins: { [D(3, 5)]: { pain: 'stride' }, [D(3, 6)]: ok } }).weeks[3];
  assert.equal(w.days[6].mi, 0, 'the race stays withheld'); assert.equal(w.sendable, false); assert.ok(w.whatIf);
});
test('fever Monday, well Tuesday: prorated budget this week and one 7-day window across Monday', () => {
  const w = E.season({ asOf: D(0, 1), checkins: { [D(0)]: { sick: 'fever' }, [D(0, 1)]: { sick: 'well' } } }).weeks;
  const first7 = [...w[0].days.slice(1), w[1].days[0]].reduce((a, d) => a + d.mi, 0);
  assert.ok(w[0].days.slice(1).reduce((a, d) => a + d.mi, 0) <= 6); assert.ok(first7 <= w[1].allow, `first 7 days ${first7}`);
  assert.ok(w[0].days.every(d => d.mi <= 3));
});
test('two incomplete weeks hold and name the missing days', () => {
  const logs = complete(2); delete logs[D(0)]; delete logs[D(1)];
  const w = E.season({ asOf: D(2), logs }).weeks[2];
  assert.equal(w.mode, 'hold'); assert.ok(w.why.includes(D(0)) && w.why.includes(D(1)));
});
test('gated day: preview yes, sendable only after that morning\'s check-in', () => {
  const ev = { cherry: { entry: 'won', effort: 'hard' } };
  assert.equal(E.season({ asOf: D(0), events: ev }).weeks[19].days[6].sendable, false);
  assert.equal(E.season({ asOf: D(19, 6), events: ev, checkins: { [D(19, 6)]: ok } }).weeks[19].days[6].sendable, true);
});
test('more invalid inputs warn and block without throwing', () => {
  for (const input of [{ paces: 'fast' }, { paces: [{ from: '2027-01-01', e: 4.4, t: 5.6, tCap: 158, eCap: 145 }] }, { paces: [{ from: E.START, e: 5.6, t: 5.5, tCap: 158, eCap: 145 }] },
    { rules: 'easy' }, { asOf: '2027-02-29' }, { checkins: { '2027-02-30': ok } }]) {
    const s = E.season({ asOf: D(0), ...input });
    assert.ok(s.warnings.length, JSON.stringify(input)); assert.ok(s.weeks.every(w => !w.sendable && w.days.every(d => !d.sendable)));
  }
});
