const E = require('./engine.js');
const fresh = () => { E.db = E.defaults(); };
const sum = ps => Math.round(ps.reduce((a, p) => a + p.mi, 0) * 100) / 100;
const show = (w, tag = '') => { const ps = E.plan(w); console.log(`  wk${w + 1} ${E.date(w)} ${tag} total ${sum(ps)} | ` + ps.map(p => `${p.type[0]}${p.mi}${p.lift ? '+' + p.lift : ''}`).join(' ')); return ps; };
// log a week exactly as planned (or via a per-day override)
function logWeek(w, f = p => ({ mi: p.mi })) {
  for (const p of E.plan(w)) {
    const o = f(p); if (o === null) continue;
    const l = { mi: o.mi, long: o.long ?? o.mi, notes: '' };
    if (p.lift) l.lift = 'Yes';
    if (p.seg || p.type === 'Race') l.execution = o.execution || 'Yes';
    E.db.logs[p.d] = l;
  }
}
function applyReview(w, state = 'Recovered') { const v = E.review(w, state); if (v.mode !== 'pending') E.db.reviews[w + 1] = v; return v; }

console.log('A. All green: every session logged as planned, "Recovered" every Sunday');
fresh();
for (let w = 0; w < 22; w++) {
  const ps = show(w, E.db.reviews[w] ? `[${E.db.reviews[w].mode} limit ${E.db.reviews[w].limit} long ${E.db.reviews[w].long}]` : '[projection]');
  const easyMax = Math.max(0, ...ps.filter(p => p.type === 'Easy').map(p => p.mi)), lg = ps.find(p => p.type === 'Long');
  if (lg && easyMax > lg.mi) console.log(`     !! an easy day (${easyMax}) is longer than the long run (${lg.mi})`);
  if (w < 21) { logWeek(w); applyReview(w); }
}

console.log('\nB. Missed week logged honestly as zero (week 3), then recovered');
fresh(); for (let w = 0; w < 2; w++) { logWeek(w); applyReview(w); }
logWeek(2, p => ({ mi: 0, execution: 'No' })); console.log('  review of wk3:', JSON.stringify(applyReview(2)));
show(3, '(Rose Bowl week)'); logWeek(3); console.log('  review of wk4:', JSON.stringify(E.review(3, 'Recovered')));

console.log('\nC. Same missed week, but never logged');
fresh(); for (let w = 0; w < 2; w++) { logWeek(w); applyReview(w); }
console.log('  review of wk3:', JSON.stringify(E.review(2, 'Recovered'))); show(3, '(no review: projection)');

console.log('\nD. Head cold on one Monday (week 5), rest of week done as planned');
fresh(); for (let w = 0; w < 4; w++) { logWeek(w); applyReview(w); }
E.db.checks[E.date(4, 0)] = { action: 'ease', reason: 'head cold' };
logWeek(4, p => ({ mi: p.mi })); console.log('  review of wk5:', JSON.stringify(applyReview(4))); show(5, '(the 30-mile week)');
console.log('  decide(head cold):', JSON.stringify(E.decide({ type: 'Easy', mi: 5, d: E.date(5, 0) }, { sick: 'Head cold', pain: 'None', legs: 'Normal', sleep: 'Good', mot: 'OK' })));
console.log('  decide(mild pain):', JSON.stringify(E.decide({ type: 'Easy', mi: 5, d: E.date(5, 0) }, { sick: 'Well', pain: 'Mild', legs: 'Normal', sleep: 'Good', mot: 'OK' })));

console.log('\nE. Fever on Saturday of week 5');
fresh(); for (let w = 0; w < 4; w++) { logWeek(w); applyReview(w); }
E.db.checks[E.date(4, 5)] = { sick: 'Fever or chest symptoms', action: 'rest', reason: 'fever' };
logWeek(4); console.log('  review of wk5:', JSON.stringify(applyReview(4))); show(5);
console.log('  review of the zero week:', JSON.stringify(E.review(5, 'Recovered')));

console.log('\nF. Long run capped by review but weekly total kept (week 6)');
fresh(); E.db.reviews[5] = { mode: 'build', limit: 30, long: 4.5, why: '' }; show(5, '[limit 30, long 4.5]');
E.db.reviews[5] = { mode: 'build', limit: 30, long: 5, why: '' }; show(5, '[limit 30, long 5]');

console.log('\nG. Split runs: 6 mi logged as 3 + 3 on the Sunday of week 1');
fresh(); logWeek(0, p => p.type === 'Long' ? { mi: 4, long: 2 } : { mi: p.mi }); console.log('  wk2 long cap:', E.review(0, 'Recovered').long);

console.log('\nH. No ballot');
fresh(); E.db.ballot = 'out'; for (const w of [19, 20, 21]) show(w);

console.log('\nI. Race weeks: Saturday race, Sunday long');
fresh(); for (const w of [3, 9, 10, 16, 18]) show(w);

console.log('\nJ. Opening weeks as projected');
fresh(); for (const w of [0, 1, 2, 3, 4, 5]) show(w);
console.log('  wk1 Tue quality:', JSON.stringify(E.plan(0)[1].seg));
