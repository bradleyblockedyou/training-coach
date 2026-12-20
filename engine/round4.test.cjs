// Claude's round 4 tests. Synthetic data only. Run: node --test engine/round4.test.cjs
// Complements reviews/chatgpt-round-4.cjs (ChatGPT's seven cases), which must also pass unchanged.
const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('./engine.js'), D = E.dateOf;
const green = E.season({ asOf: D(0) }).weeks;
const full = n => { const logs = {}; for (const w of green.slice(0, n)) for (const d of w.days) if (d.mi) logs[d.d] = { runs: [d.mi] }; return logs; };
const ck = (o = {}) => ({ sick: 'well', pain: 'none', legs: 'normal', sleep: 'ok', mot: 'ok', ...o });

/* ---------- volume bookkeeping ---------- */
test('every day of a week: done counts only confirmed logs on or before asOf', () => {
  const logs = full(6);
  for (let i = 0; i < 7; i++) {
    const asOf = D(5, i), wk = E.season({ asOf, logs }).weeks[5];
    const want = Math.round(wk.days.filter(d => d.d <= asOf && logs[d.d]).reduce((a, d) => a + logs[d.d].runs[0], 0) * 100) / 100;
    assert.equal(wk.done, want, `asOf ${asOf}`);
    assert.ok(wk.days.every(d => d.d <= asOf || d.done === undefined), 'a future day is never labelled done');
  }
});
test('planned, adjusted and completed volume are kept apart', () => {
  const logs = full(5); logs[D(4, 6)] = { runs: [] };
  const wk = E.season({ asOf: D(5), logs, checkins: { [D(4, 6)]: ck({ pain: 'stride' }) } }).weeks[4];
  assert.equal(wk.planned, 25.83); assert.equal(wk.total, 19.83); assert.equal(wk.done, 19.83);
  assert.equal(wk.days[6].plan, 6); assert.equal(wk.days[6].type, 'Cross-train');
});
test('a near-zero week (under 25% of plan) restarts like a confirmed zero', () => {
  const logs = full(3); for (const d of green[2].days) logs[d.d] = { runs: d.dow === 'Mon' ? [1] : [] };
  const s = E.season({ asOf: D(3), logs }).weeks;
  assert.equal(s[2].kind, 'gap'); assert.equal(s[3].mode, 'rebuild'); assert.equal(s[3].allow, 15);
});

/* ---------- fitting inside a low allowance, every race week ---------- */
test('low allowance in every race week: quality goes first, total fits, the event stays visible', () => {
  const st = { ...E.DEFAULTS, logs: {}, checkins: {}, events: { cherry: { entry: 'won' }, brooklyn: { entry: 'won' }, santaana: { entry: 'registered' } } };
  const ev = E.eventsOf(st);
  const raceWeeks = [...new Set(Object.values(ev).filter(e => E.weekOf(e.date) < E.WEEKS).map(e => E.weekOf(e.date)))];
  for (const w of raceWeeks) for (const mode of ['normal', 'hold', 'rebuild', 'return']) for (let allow = 1; allow <= E.TPL[w].goal; allow++) {
    const L30 = 8, flat = mode !== 'normal';
    const wk = E.buildWeek(w, st, { ev, allow, mode, why: '', longCap: flat ? 8 : 9, longWhy: 'test', easyCap: 8, longest30: L30, noQuality: mode === 'return' });
    const tag = `wk${w + 1} ${mode} allow ${allow}`;
    assert.ok(wk.total <= allow + 0.6, `${tag}: total ${wk.total}`);
    for (const e of Object.values(ev).filter(e => E.weekOf(e.date) === w)) assert.ok(wk.days.some(d => d.event === e.id || d.option === e.id), `${tag}: ${e.id} not visible`);
    const q = wk.days.some(d => d.segs), raceMi = wk.days.filter(d => d.event).reduce((a, d) => a + d.mi, 0);
    if (q) assert.ok(raceMi === wk.days.filter(d => d.event).reduce((a, d) => a + (d.optional ? 0 : d.mi), 0) && !wk.days.some(d => d.optional), `${tag}: quality kept while the event was flagged`);
  }
});

/* ---------- events on their own dates ---------- */
test('virtual half on Sat Mar 13 (previous week): that week has no Sunday long run, Sunday is recovery', () => {
  const w = E.season({ asOf: D(0), events: { vhalf: { date: '2027-03-13' } } }).weeks;
  assert.equal(w[11].days[5].event, 'vhalf'); assert.notEqual(w[11].days[6].type, 'Long'); assert.equal(w[11].days[6].recovery, 'vhalf');
  assert.equal(w[12].days[6].type, 'Long', 'the next week has its long run back');
});
test('virtual half on Mon Mar 15: the Sunday before is not a long run', () => {
  const w = E.season({ asOf: D(0), events: { vhalf: { date: '2027-03-15' } } }).weeks;
  assert.equal(w[12].days[0].event, 'vhalf'); assert.notEqual(w[11].days[6].type, 'Long'); assert.ok(!w[12].days[1].segs, 'no quality the day after');
});
test('an event date outside its window is flagged', () => {
  const w = E.season({ asOf: D(0), events: { vhalf: { date: '2027-03-23' } } }).weeks[13];
  assert.ok(w.notes.some(n => n.includes('outside the window')));
});

/* ---------- confirmed decisions ---------- */
test('Santa Ana is an option only: shown, not prescribed, week intact', () => {
  const w = E.season({ asOf: D(0) }).weeks[16];
  assert.equal(w.days[5].option, 'santaana'); assert.ok(!w.days.some(d => d.event === 'santaana'));
  assert.equal(w.days[6].type, 'Long'); assert.equal(w.days[6].mi, 10);
});
test('Cherry Blossom effort follows Brooklyn unless set', () => {
  const eff = b => E.eventsOf({ ...E.DEFAULTS, events: { cherry: { entry: 'won' }, brooklyn: { entry: b } } }).cherry;
  assert.equal(eff('won').effort, 'steady'); assert.equal(eff('lottery').effort, null); assert.equal(eff('lottery').considerHard, false);
  assert.equal(eff('lost').effort, null); assert.equal(eff('lost').considerHard, true);
  assert.equal(E.eventsOf({ ...E.DEFAULTS, events: { cherry: { entry: 'won', effort: 'hard' }, brooklyn: { entry: 'won' } } }).cherry.effort, 'hard');
});
test('LA 5K is a controlled tempo; OC 5K is hard and gates the next morning\'s long run', () => {
  const s = E.season({ asOf: D(0) });
  assert.equal(s.events.la5k.effort, 'tempo'); assert.equal(s.events.oc5k.effort, 'hard');
  assert.equal(s.weeks[18].days[6].gate, 'oc5k');
  const sore = E.season({ asOf: D(0), checkins: { '2027-05-02': ck({ legs: 'sore' }) } }).weeks[18].days[6];
  assert.equal(sore.type, 'Easy'); assert.equal(sore.mi, 4); assert.equal(sore.decision.mode, 'gate');
  const fine = E.season({ asOf: D(0), checkins: { '2027-05-02': ck() } }).weeks[18].days[6];
  assert.equal(fine.type, 'Long');
});
test('one easy run a week is outdoors from January, replacing a run (no added miles)', () => {
  const s = E.season({ asOf: D(0) }).weeks;
  assert.ok(!s[0].days.some(d => d.outdoor));
  for (const wk of s.slice(1)) {
    const o = wk.days.filter(d => d.outdoor);
    assert.ok(o.length <= 1, `wk${wk.w + 1}`); for (const d of o) assert.equal(d.type, 'Easy');
  }
  assert.ok(s.slice(1).filter(wk => wk.days.some(d => d.outdoor)).length >= 18);
});
test('Lift B stays on Friday Dec 25 in week one', () => assert.equal(green[0].days[4].lift, 'B'));
test('Jan 26 cool-down is 13 minutes and week 6 reaches about 30', () => {
  const tue = green[5].days[1];
  assert.equal(tue.segs.at(-1)[1], 13); assert.equal(green[5].total, 30.05);
});

/* ---------- heel gates (inputs exist: the pain field of the check-in) ---------- */
test('heel: mild pain runs as planned with a note (athlete rules)', () => {
  const d = E.season({ asOf: D(0), checkins: { [D(5, 1)]: ck({ pain: 'mild' }) } }).weeks[5].days[1];
  assert.equal(d.type, 'Threshold'); assert.ok(d.decision.notes.some(n => n.includes('stride')));
});
test('heel: pain that changes stride means no running that day and no build next week', () => {
  const logs = full(6); logs[D(5, 3)] = { runs: [] };
  const s = E.season({ asOf: D(6), logs, checkins: { [D(5, 3)]: ck({ pain: 'stride' }) } }).weeks;
  assert.equal(s[5].days[3].type, 'Cross-train'); assert.equal(s[5].kind, 'hold'); assert.ok(s[6].allow <= s[5].done);
});
test('heel: worse two days running means rest', () => {
  const c = { [D(5, 0)]: ck({ pain: 'worsening' }), [D(5, 1)]: ck({ pain: 'worsening' }) };
  const d = E.season({ asOf: D(0), checkins: c }).weeks[5].days[1];
  assert.equal(d.type, 'Rest');
});

/* ---------- fever pause ---------- */
test('fever: a head-cold check-in does not end the pause; only "well" does', () => {
  const c = { [D(1, 0)]: ck({ sick: 'fever' }), [D(1, 2)]: ck({ sick: 'head' }) };
  const w = E.season({ asOf: D(1, 3), checkins: c }).weeks[1];
  assert.ok(w.days.every(d => d.mi === 0));
  const c2 = { ...c, [D(1, 3)]: ck() };
  const w2 = E.season({ asOf: D(1, 3), checkins: c2 }).weeks;
  assert.equal(w2[1].days[3].decision.mode, 'plan', 'running resumes on the well day'); assert.ok(w2[1].days[3].mi > 0);
  assert.equal(w2[2].mode, 'return');
});

/* ---------- gates still without engine inputs: recorded, not inferred from miles ---------- */
test.todo('HR: easy-run drift above a set threshold holds the next quality session (needs an easy-run drift input per log)');
test.todo('threshold: pace or cap progression only after verified lap evidence from the watch (needs a laps input per session)');
test.todo('post-race fatigue beyond the next morning: a second-day check-in after an A race (needs a decision on what to ask)');
