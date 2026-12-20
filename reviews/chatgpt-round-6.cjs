// Synthetic cases for e073580. Run with node --test reviews/chatgpt-round-6.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {season, dateOf:D} = require('../engine/engine.js');
const base = season({asOf:D(0)}).weeks;
function complete(n) {
  return Object.fromEntries(base.slice(0,n).flatMap(w =>
    w.days.map(d => [d.d, {runs:d.mi ? [d.mi] : []}])));
}
function noHardStart(w) {
  const d = w.days[6];
  assert.ok(!w.sendable || d.optional || !d.mi || d.effort !== 'hard', d.title);
}
test('History mode says easy only and must not prescribe a hard Rose Bowl', () => {
  const w = season({asOf:D(3)}).weeks[3];
  assert.equal(w.mode,'history');
  noHardStart(w);
});
test('Unresolved Saturday stride pain must block Sunday hard racing', () => {
  const checkins = {[D(3,5)]:{pain:'stride'}};
  noHardStart(season({asOf:D(3,6),logs:complete(3),checkins}).weeks[3]);
});
test('Two incomplete weeks with confirmed runs are not two empty weeks', () => {
  const logs=complete(2);
  for (const i of [0,1]) delete logs[D(i)];
  const w=season({asOf:D(2),logs}).weeks[2];
  assert.doesNotMatch(w.why,/No runs confirmed/i);
});
test('A future well check-in cannot lift an active fever pause today for watch scheduling', () => {
  const checkins = {[D(0)]:{sick:'fever'},[D(0,1)]:{sick:'well'}};
  const w=season({asOf:D(0),checkins}).weeks[0];
  assert.ok(!w.sendable || !w.days.some(d=>d.mi>0));
});
for (const [name,input] of [
  ['impossible race date',{events:{vhalf:{date:'2027-02-30'}}}],
  ['zero threshold speed',{paces:[{from:D(0),e:4.4,t:0,eCap:145,tCap:158}]}],
  ['empty pace timeline',{paces:[]}]
]) test(name+' should give a warning and block sends without throwing', () => {
  const s=season({asOf:D(0),...input});
  assert.ok(s.warnings.length && s.weeks.every(w=>!w.sendable));
});
