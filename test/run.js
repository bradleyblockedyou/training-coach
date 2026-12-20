const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch(); 
 for (const [label,when,w] of [['dec20','2026-12-20T08:00:00',1280],['jan5','2027-01-05T07:30:00',420]]){
  const ctx=await b.newContext({viewport:{width:w,height:1000}});
  const pg=await ctx.newPage(); const errs=[];
  pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await pg.clock.setFixedTime(new Date(when));
  await pg.addInitScript({path:__dirname+'/mock.js'});
  await pg.goto('http://127.0.0.1:8765/index.html'); await pg.waitForTimeout(1500);
  await pg.screenshot({path:`${label}-a.png`,fullPage:false});
  // fill check-in
  await pg.fill('#ci-rhr','61'); await pg.fill('#ci-weight','196.4'); await pg.fill('#ci-sleeph','7');
  for (const id of ['sq-ok','lg-normal','pn-none','sk-no','mt-2']) await pg.click(`label:has(#${id})`);
  await pg.click('#ci-save'); await pg.waitForTimeout(800);
  await pg.screenshot({path:`${label}-b.png`,fullPage:true});
  if(await pg.$('#send-watch')) throw new Error('Send to COROS button is back');
  const txt=await pg.innerText('#today'); console.log('=== '+label+'\n'+txt.slice(0,1500));
  console.log('ASK:',await pg.innerText('#ci-ask'));
  console.log('GOALS:',(await pg.innerText('#goals')).slice(0,900));
  console.log('ERRORS',errs);
  const calls=await pg.evaluate(()=>window.__calls.map(c=>c[1]));
  if(calls.some(c=>/^(create|update|schedule|save|upload|delete)/i.test(c))) throw new Error('COROS write attempted: '+calls.join(','));
  console.log('CALLS (read only)',JSON.stringify(calls));
  await ctx.close();
 }
 await b.close();
})();
