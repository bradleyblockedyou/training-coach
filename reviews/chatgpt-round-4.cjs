// From the repository root run node --test reviews/chatgpt-round-4.cjs
// Synthetic data. Behavioural expectations for review, no external dependencies.
const {test}=require('node:test'), assert=require('node:assert/strict')
const {season,dateOf:D}=require('../engine/engine.js')
const green=season({asOf:D(0)}).weeks
function full(n) {
 const logs={}
 for(const w of green.slice(0,n))for(const d of w.days)if(d.mi)logs[d.d]={runs:[d.mi]}
 return logs
}
test('Jan 24 final logs must affect the Sunday review before midnight',()=>{
 const logs=full(5); logs[D(4,6)]={runs:[]}
 const sunday=season({asOf:D(4,6),logs}).weeks
 const monday=season({asOf:D(5),logs}).weeks
 assert.equal(sunday[4].done,19.83)
 assert.equal(sunday[5].total,monday[5].total)
})
test('No build after a stride-changing Sunday, pending reassessment',()=>{
 const logs=full(5);logs[D(4,6)]={runs:[]}
 const w=season({asOf:D(5),logs,checkins:{[D(4,6)]:{pain:'stride'}}}).weeks
 assert.ok(w[5].total<=w[4].total,'got '+w[5].total+' after '+w[4].total)
})
test('Fever pause cannot expire without a well check',()=>{
 const w=season({asOf:'2027-01-01',logs:{},checkins:{[D(0)]:{sick:'fever'}}}).weeks
 assert.equal(w[1].days[4].mi,0)
})
test('Fixed workouts must respect reduced allowance before Rose Bowl',()=>{
 const logs=full(3)
 for(const d of green[2].days)logs[d.d]={runs:d.dow==='Mon'?[1]:[]}
 const w=season({asOf:D(3),logs}).weeks[3]
 assert.ok(w.total<=w.allow+0.6,'got '+w.total+' with allowance '+w.allow)
})
test('Moving the virtual half within its week replaces Sunday long run',()=>{
 const w=season({asOf:D(0),events:{vhalf:{date:'2027-03-20'}}}).weeks[12]
 assert.equal(w.days[5].event,'vhalf')
 assert.notEqual(w.days[6].type,'Long')
})
test('Lift only is unknown running, not confirmed zero',()=>{
 const logs=full(5);logs[D(4,1)]={lift:true}
 assert.equal(season({asOf:D(5),logs}).weeks[4].kind,'unknown')
})
test('Daily total and longest single run remain distinct',()=>{
 const logs=full(1);logs[D(0,6)]={runs:[2,2]}
 const d=season({asOf:D(1),logs}).weeks[0].days[6]
 assert.equal(d.longest,2);assert.equal(d.done,4)
})
