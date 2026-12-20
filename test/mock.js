window.__calls=[];
(function(){
 const store={}; const subs=[];
 const snapDoc=(p)=>({id:p.split('/').pop(),exists:p in store,data:()=>store[p],metadata:{fromCache:false,hasPendingWrites:false}});
 const notify=()=>subs.forEach(s=>s());
 const db={doc:(p)=>({get:async()=>snapDoc(p),set:async(d)=>{store[p]=JSON.parse(JSON.stringify(d));notify()},update:async(d)=>{store[p]={...store[p],...d};notify()},delete:async()=>{delete store[p];notify()},
   onSnapshot:(n)=>{const f=()=>n(snapDoc(p));subs.push(f);setTimeout(f,50);return()=>{}}}),
  collection:(c)=>({onSnapshot:(n)=>{const f=()=>{const docs=Object.keys(store).filter(k=>k.startsWith(c+'/')&&k.split('/').length===2).map(snapDoc);n({docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false}})};subs.push(f);setTimeout(f,50);return()=>{}}})};
 window.__store=store;
 const day=(d,mi,extra={})=>({start_local:d+'T17:00:00',sport_type:'Run',name:'Run',summary:{distance:mi},...extra});
 const acts=[day('2026-12-21',2.8),day('2026-12-22',2.0),{start_local:'2026-12-22T18:30:00',sport_type:'WeightTraining',name:'Lift 1',description:'Logged with hevyapp.com\r\n\r\nBench Press (Barbell)\r\nSet 1: 45 lbs x 10 [Warm-up]\r\nSet 2: 120 lbs x 5 \r\nPull Up\r\nSet 1: 1 reps\r\n'},
   day('2026-12-24',3.3),day('2026-12-26',3.3),day('2026-12-27',5.6),day('2026-12-29',4.2),day('2026-12-31',3.0),day('2027-01-01',3.8),day('2027-01-03',6.6)];
 const mcp={callTool:async(server,tool,input)=>{window.__calls.push([server,tool,input]);
   if(tool==='list_activities'){const a=acts.filter(x=>x.start_local.slice(0,10)<=input.range_end.slice(0,10));return {payload:{activities:a,has_next_page:false}}}
   if(tool==='queryTrainingSchedule') return {payload:'Training Schedule\n====\nnone'};
   if(tool==='createScheduledWorkout') return {payload:'Created'};
   if(tool==='querySportRecords') return {payload:'1. Indoor Run\n   LabelId: 123 | SportType: 101'};
   if(tool==='queryActivityLapData') return {payload:{lapGroups:[{laps:[{mode:4,time:720,maxHr:140},{mode:2,time:720,maxHr:156},{mode:3,time:180,maxHr:150},{mode:2,time:720,maxHr:157},{mode:5,time:600,maxHr:140}]}]}};
   throw {code:'tool_error',message:'unknown'}}};
 const sample=async(p)=>({text:'Test note: three reps at 5.5, keep the HR under 158.'});
 window.claude={use:async(n)=>({db,mcp,sample}[n]??null)};
})();
