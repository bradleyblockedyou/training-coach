// Seeded property checks over random synthetic inputs. Run: node --test engine/fuzz.test.cjs  (FUZZ_N=2000 for more)
// No real data: logs, check-ins and event outcomes are generated from a fixed seed.
const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('./engine.js'), D = E.dateOf;
const N = +process.env.FUZZ_N || 300;

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];

function randomInput(seed) {
  const r = rng(seed), asOf = D(Math.floor(r() * 22), Math.floor(r() * 7));
  const green = E.season({ asOf: D(0) }).weeks.flatMap(w => w.days);
  const logs = {}, checkins = {};
  for (const d of green) {
    if (d.d > asOf) break;
    const x = r();
    if (x < 0.6) logs[d.d] = { runs: d.mi ? [d.mi] : [] };
    else if (x < 0.7) logs[d.d] = { runs: [] };
    else if (x < 0.75) logs[d.d] = { runs: [Math.round(r() * 14 * 10) / 10, ...(r() < 0.3 ? [2] : [])] };
    else if (x < 0.8) logs[d.d] = { lift: true };
    if (r() < 0.15) checkins[d.d] = {
      sick: pick(r, ['well', 'well', 'well', 'head', 'fever']), pain: pick(r, ['none', 'none', 'none', 'mild', 'worsening', 'stride']),
      legs: pick(r, ['normal', 'normal', 'heavy', 'sore']), sleep: pick(r, ['good', 'ok', 'bad']), mot: pick(r, ['low', 'ok', 'high']),
    };
  }
  const events = {
    cherry: { entry: pick(r, ['lottery', 'won', 'lost']) }, brooklyn: { entry: pick(r, ['lottery', 'won', 'lost']) },
    santaana: { entry: pick(r, ['optional', 'registered']) }, la5k: { effort: pick(r, ['tempo', 'hard']) },
    vhalf: { date: pick(r, ['2027-03-13', '2027-03-14', '2027-03-16', '2027-03-17', '2027-03-19', '2027-03-20', '2027-03-21']) },
  };
  if (r() < 0.3) events.cherry.effort = pick(r, ['hard', 'steady', null]);
  if (r() < 0.25) checkins[E.add(asOf, 1 + Math.floor(r() * 10))] = { sick: pick(r, ['well', 'fever']), pain: pick(r, ['none', 'stride']) };   // a what-if
  const paces = [{ from: E.START, e: 4.4, t: 5.5, tCap: 158, eCap: 145 }];
  if (r() < 0.5) paces.push({ from: D(Math.floor(r() * 22), Math.floor(r() * 7)), e: 4.5, t: pick(r, [5.6, 5.7]), tCap: 160, eCap: 146 });
  return { asOf, logs, checkins, events, paces, rules: r() < 0.2 ? 'strict' : 'athlete' };
}

function check(input, s) {
  const tag = JSON.stringify({ asOf: input.asOf }), days = s.weeks.flatMap(w => w.days.map(d => ({ ...d, wk: w })));
  const single = d => d.status === 'done' ? d.longest : d.status === 'unknown' && d.wk.final ? 0 : d.mi;
  const hard = d => !!d.segs || (d.type === 'Race' && !d.optional && d.mi > 0);
  for (const wk of s.weeks) {
    assert.ok(wk.total <= wk.allow + 0.6, `${tag} wk${wk.w + 1}: total ${wk.total} > allow ${wk.allow}`);
    const lg = wk.days.find(d => d.type === 'Long');
    if (['return', 'history'].includes(wk.mode)) assert.ok(!wk.days.some(d => d.segs), `${tag} wk${wk.w + 1}: quality in a ${wk.mode} week`);
    for (const d of wk.days) {
      assert.ok(d.mi >= 0, `${tag} ${d.d}: negative miles`);
      if (['Easy', 'Long'].includes(d.type)) assert.ok(Number.isInteger(d.mi), `${tag} ${d.d}: ${d.mi} not whole`);
      if (d.type === 'Long') assert.ok(d.mi >= 3, `${tag} ${d.d}: Long ${d.mi}`);
      if (d.type === 'Easy' && lg) assert.ok(d.mi < lg.mi, `${tag} ${d.d}: easy ${d.mi} ≥ long ${lg.mi}`);
      if (d.event) assert.ok(!['A', 'B'].includes(d.lift), `${tag} ${d.d}: full lift on an event day`);
      const pace = input.paces.filter(p => p.from <= d.d).at(-1);
      if (d.type === 'Threshold') assert.ok(d.segs.filter(x => x[0] === 'Threshold').every(x => x[2] === pace.t), `${tag} ${d.d}: threshold pace is not the one in force that day`);
      // stride-changing or worsening pain with no all-clear: no quality that week or the next (inside the current horizon)
      const open = Object.keys(input.checkins).filter(x => x < d.d && input.checkins[x].pain).sort().at(-1);
      if (open && ['stride', 'worsening'].includes(input.checkins[open].pain) && E.weekOf(d.d) <= Math.max(E.weekOf(open) + 1, E.weekOf(E.add(input.asOf, 1))))
        assert.ok(!d.segs, `${tag} ${d.d}: quality while pain from ${open} is open`);
      if (d.decision?.pause) assert.equal(d.mi, 0, `${tag} ${d.d}: running during a fever pause`);
      if (d.done !== undefined) assert.ok(d.d <= input.asOf, `${tag} ${d.d}: done after asOf`);
    }
    if (wk.assumes) assert.equal(wk.sendable, false);
    // a check-in dated after asOf is a what-if: its week and every later one are not sendable
    const fut = Object.keys(input.checkins).filter(x => x > input.asOf).sort()[0];
    if (fut && E.dateOf(wk.w, 6) >= fut) assert.equal(wk.sendable, false, `${tag} wk${wk.w + 1}: sendable with a future check-in`);
    for (const d of wk.days) {
      // race-day eligibility: no start in history mode, or while observed stride/worsening pain is open that week
      if (d.event && (d.type === 'Race' || d.type === 'Event') && d.mi > 0) {
        assert.notEqual(wk.mode, 'history', `${tag} ${d.d}: event started in history mode`);
        const seen = Object.keys(input.checkins).filter(x => x <= d.d && x <= input.asOf && input.checkins[x].pain).sort().at(-1);
        if (seen && ['stride', 'worsening'].includes(input.checkins[seen].pain) && E.weekOf(seen) === wk.w) assert.fail(`${tag} ${d.d}: event started with pain open from ${seen}`);
      }
      // a gated day is sendable only with that morning's observed check-in
      if (d.gate && d.sendable) assert.ok(d.d <= input.asOf && input.checkins[d.d], `${tag} ${d.d}: gated day sendable without a check-in`);
      if (d.sendable) assert.ok(wk.sendable && d.mi > 0 && !d.optional, `${tag} ${d.d}: day sendable in an unsendable week`);
    }
  }
  for (let i = 0; i + 1 < days.length; i++) if (days[i + 1].event && ['A', 'B'].includes(days[i].lift)) {
    const e = s.events[days[i + 1].event]; assert.ok(!(e.effort === 'finish' || e.dist >= 10 || ['hard', null].includes(e.effort)), `${tag} ${days[i].d}: full lift the day before ${e.id}`);
  }
  for (let i = 1; i < days.length; i++) assert.ok(!(hard(days[i]) && hard(days[i - 1])), `${tag} ${days[i].d}: hard days back to back`);
  for (const [i, d] of days.entries()) {
    // a planned long run never more than one whole mile past the longest single run in the 30 days before it
    if (d.type === 'Long' || d.type === 'Event') {
      let m = E.diff(E.START, d.d) <= 30 ? E.DEFAULTS.baseline.longest30 : 0;
      for (const x of days.slice(0, i)) if (E.diff(x.d, d.d) <= 30) m = Math.max(m, single(x));
      assert.ok(d.mi <= Math.floor(m) + 1, `${tag} ${d.d}: ${d.type} ${d.mi} after a 30-day longest of ${m}`);
    }
    // the day after a fever pause, inside the same week, never carries quality
    if (i && days[i - 1].decision?.pause && !d.decision?.pause && days[i - 1].wk === d.wk) assert.ok(!d.segs, `${tag} ${d.d}: quality straight after a fever`);
  }
  for (const e of Object.values(s.events)) if (E.weekOf(e.date) < E.WEEKS && ['registered', 'won', 'optional'].includes(e.entry)) {
    const d = days.find(x => x.d === e.date); assert.ok(d.event === e.id || d.option === e.id, `${tag}: ${e.id} not visible on ${e.date}`);
  }
}

test(`${N} random synthetic seasons keep the safety invariants`, () => {
  for (let seed = 1; seed <= N; seed++) { const input = randomInput(seed); check(input, E.season(input)); }
});
test('same input, same output', () => {
  for (let seed = 1; seed <= 50; seed++) { const input = randomInput(seed); assert.equal(JSON.stringify(E.season(input)), JSON.stringify(E.season(structuredClone(input)))); }
});
test('a week reviewed on Sunday with every day logged plans the next week as Monday does', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const input = randomInput(seed), k = E.weekOf(input.asOf); if (k >= E.WEEKS - 1) continue;
    const logs = { ...input.logs }; for (let i = 0; i < 7; i++) logs[D(k, i)] = logs[D(k, i)]?.runs ? logs[D(k, i)] : { runs: [] };
    for (const x of Object.keys(logs)) if (x > D(k, 6)) delete logs[x];
    const cks = Object.fromEntries(Object.entries(input.checkins).filter(([x]) => x <= D(k, 6)));
    const sun = E.season({ ...input, logs, checkins: cks, asOf: D(k, 6) }).weeks[k + 1], mon = E.season({ ...input, logs, checkins: cks, asOf: D(k + 1) }).weeks[k + 1];
    assert.equal(sun.total, mon.total, `seed ${seed} week ${k + 1}`); assert.equal(sun.mode, mon.mode);
  }
});
