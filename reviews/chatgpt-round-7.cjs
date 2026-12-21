// Synthetic review only. No connector or device calls.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {season,dateOf:D} = require('../engine/engine.js');
const events = {cherry:{entry:'won',effort:'hard'}};
const healthy = season({asOf:D(0),events}).weeks;
const logs = Object.fromEntries(healthy.slice(0,19).flatMap(w =>
  w.days.map(d => [d.d,{runs:d.mi ? [d.mi] : []}])));
const may = D(19,6);
const ready = {sick:'well',pain:'none',legs:'normal',sleep:'good'};
const gated = c => ({asOf:may,events,logs,checkins:{[may]:c}});
const done = {asOf:D(0),logs:{[D(0)]:{runs:[3]}}};
const recovery = {asOf:D(1),checkins:{[D(0)]:{sick:'fever'},[D(0,1)]:{sick:'well'}},
  logs:Object.fromEntries([0,5,0,2,0,0,0].map((m,i)=>[D(0,i),{runs:m?[m]:[]}]))};
function today(s,date) {return s.weeks.flatMap(w=>w.days).find(d=>d.d===date);}
for(const c of [{},{mot:'ok'}]) test('Gated 13 needs actual readiness answers '+JSON.stringify(c),()=>{
  const d=today(season(gated(c)),may);
  assert.equal(d.gate,'deferred');
  assert.equal(d.sendable,false);
});
test('A logged run is no longer available for dispatch',()=>{
  const d=today(season(done),done.asOf);
  assert.equal(d.status,'done');
  assert.equal(d.sendable,false);
});
test('Actual miles used up the seven-day return allowance by Sunday',()=>{
  const s=season(recovery), monday=today(s,recovery.asOf);
  assert.equal(s.weeks[0].done,7);
  assert.ok(!monday.sendable || s.weeks[0].done+monday.mi<=s.weeks[1].allow,
    JSON.stringify({logged:s.weeks[0].done,extra:monday.mi,budget:s.weeks[1].allow}));
});

// Illustrative conservative host filter for today's run only. Reconcile the
// first week back manually. In-memory deduplication lasts only for this test.
function dryRun(input,reserved) {
  const s=season(input), d=today(s,input.asOf);
  if(s.warnings.length || !d?.sendable || d.status!=='planned' || reserved.has(d.d)) return false;
  if(d.gate && !Object.keys(ready).every(k=>input.checkins?.[d.d]?.[k]===ready[k])) return false;
  if(s.weeks.some(w=>w.back && w.back.start<=d.d &&
      Date.parse(d.d)-Date.parse(w.back.start)<7*86400000)) return false;
  reserved.add(d.d);
  return true;
}
test('Synthetic dry run blocks unsafe cases and a same-process duplicate',()=>{
  const reserved=new Set();
  for(const input of [done,recovery,gated({}),gated({mot:'ok'}),{asOf:D(0),paces:[]},
    {asOf:D(0),checkins:{[D(0,1)]:ready}},{asOf:D(3,6)}])
    assert.equal(dryRun(input,reserved),false);
  assert.equal(reserved.size,0);
  assert.equal(dryRun(gated(ready),reserved),true);
  assert.equal(dryRun(gated(ready),reserved),false);
});
