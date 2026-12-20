const E=require('./engine.js');const sum=ps=>Math.round(ps.reduce((a,p)=>a+p.mi,0)*100)/100;
const show=(w,t='')=>{const ps=E.plan(w);console.log(`  wk${w+1} ${t} total ${sum(ps)} | `+ps.map(p=>`${p.type[0]}${p.mi}${p.lift?'+'+p.lift:''}`).join(' '));};
function logWeek(w,f=p=>({mi:p.mi})){for(const p of E.plan(w)){const o=f(p);const l={mi:o.mi,long:o.long??o.mi,notes:''};if(p.lift)l.lift='Yes';if(p.seg||p.type==='Race')l.execution='Yes';E.db.logs[p.d]=l;}}
const ap=(w,s='Recovered')=>{const v=E.review(w,s);if(v.mode!=='pending')E.db.reviews[w+1]=v;return v;};
E.db=E.defaults();for(let w=0;w<5;w++){logWeek(w);ap(w);}
console.log('Post-pause rebound: wk5 done (26), fever Saturday -> wk6 paused (0), wk7 return week of 10 easy');
E.db.checks[E.date(4,5)]={sick:'Fever or chest symptoms',action:'rest',reason:'fever'};logWeek(4);ap(4);
logWeek(5,p=>({mi:0}));E.db.reviews[6]={mode:'reduce',limit:10,long:0,why:'Return week'};show(6,'(return)');logWeek(6);
console.log('  review of return week:',JSON.stringify(ap(6)));show(7,'(week after return)');
console.log('\nSwap in a week with Friday intervals (wk7): bad sleep + sore legs on Tuesday');
E.db=E.defaults();E.db.checks[E.date(6,1)]={action:'swap',reason:''};show(6,'(swapped)');
console.log('\nSwap in week 1 (Thursday Lift B):');E.db.checks[E.date(0,1)]={action:'swap',reason:''};show(0,'(swapped)');
