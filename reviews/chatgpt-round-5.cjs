// Run from the repository root with node --test reviews/chatgpt-round-5.cjs
// Proposed acceptance criteria. Synthetic inputs only.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {season, dateOf: D} = require('../engine/engine.js');
const baseline = season({asOf: D(0)}).weeks;
function complete(n) {
  return Object.fromEntries(baseline.slice(0, n).flatMap(w =>
    w.days.map(d => [d.d, {runs: d.mi ? [d.mi] : []}])));
}
test('The first well day after fever cannot immediately prescribe threshold', () => {
  const checkins = {[D(0)]: {sick:'fever'}, [D(0,1)]: {sick:'well'}};
  const d = season({asOf:D(0,1),checkins}).weeks[0].days[1];
  assert.ok(['Rest','Easy'].includes(d.type), d.title);
});
test('A zero week ending in stride-changing pain needs reassessment before a rebuild', () => {
  const logs = complete(4);
  for (const d of baseline[4].days) logs[d.d] = {runs:[]};
  const checkins = {[D(4,6)]:{pain:'stride'}};
  const next = season({asOf:D(5),logs,checkins}).weeks[5];
  assert.ok(!next.days.some(d => d.segs), JSON.stringify([next.mode,next.total]));
});
test('Repeated missing logs must not generate zero-mile long runs', () => {
  const w = season({asOf:D(5)}).weeks[5];
  assert.ok(!w.days.some(d => d.type === 'Long' && d.mi <= 0), w.days[6].title);
});
test('A Tuesday pace update applies on Tuesday and leaves Monday unchanged', () => {
  const paces = [5.5,5.6].map((t,i)=>({from:D(0,i),e:4.4,t,tCap:158,eCap:145}));
  const w = season({asOf:D(0,1),paces}).weeks[0];
  assert.equal(w.days[0].mi,baseline[0].days[0].mi);
  assert.equal(w.days[1].segs.find(s=>s[0]==='Threshold')[2],5.6);
});
for (const date of ['2027-03-16','2027-03-19']) {
  test('A moved virtual half should not carry a full lift on '+date, () => {
    const events = {vhalf:{date}};
    const d = season({asOf:D(0),events}).weeks[12].days.find(d=>d.d===date);
    assert.equal(d.event,'vhalf');
    assert.ok(!['A','B'].includes(d.lift), 'Event plus lift '+d.lift);
  });
}
