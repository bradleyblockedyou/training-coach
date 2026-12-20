{
/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const add = (s, n) => { const d = parse(s); d.setDate(d.getDate()+n); return iso(d); };
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const TODAY = iso(new Date());
const ymd = s => s.replace(/-/g, '');
const fmtD = (s, o = {weekday:'short', month:'short', day:'numeric'}) => parse(s).toLocaleDateString('en-US', o);
const r1 = x => Math.round(x*10)/10;
const fmtT = sec => { sec = Math.round(sec); const h = Math.floor(sec/3600), m = Math.floor(sec%3600/60), s = sec%60; return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; };
const paceOf = mph => fmtT(3600/mph) + '/mi';
const parseTime = t => { const p = String(t).trim().split(':').map(Number); if (p.some(isNaN) || p.length < 2) return null; return p.length === 3 ? p[0]*3600+p[1]*60+p[2] : p[0]*60+p[1]; };

/* ---------- Daniels VDOT ---------- */
const vo2 = v => -4.60 + 0.182258*v + 0.000104*v*v;
const pct = t => 0.8 + 0.1894393*Math.exp(-0.012778*t) + 0.2989558*Math.exp(-0.1932605*t);
const vdotOf = (m, sec) => { const t = sec/60; return vo2(m/t)/pct(t); };
const predict = (V, m) => { let lo = 5, hi = 600; for (let i = 0; i < 60; i++) { const mid = (lo+hi)/2; if (vdotOf(m, mid*60) > V) lo = mid; else hi = mid; } return lo*60; };
const speedAt = (V, frac) => { const c = -4.60 - V*frac, v = (-0.182258 + Math.sqrt(0.182258**2 - 4*0.000104*c)) / (2*0.000104); return v*60/1609.34; };
const vdotFromT = mph => { let lo = 15, hi = 85; for (let i = 0; i < 60; i++) { const mid = (lo+hi)/2; if (speedAt(mid, 0.88) < mph) lo = mid; else hi = mid; } return r1(lo); };

/* ---------- state ---------- */
const DEF = {tMph:5.5, eMph:4.4, tCap:158, eCap:145, brooklyn:'pending', races:[], vdotHist:[], tChecks:{}, sent:{}};
const S = {plan:null, byDate:{}, set:{...DEF}, setLoaded:false, setVer:0, ci:{}, days:{}, acts:{}, actsAt:null, stravaErr:null, db:null, mcp:null, sample:null, lifts:[], coros:null, busy:{}};
const st = () => S.set;
const hist = () => { const h = (st().vdotHist || []).slice(); if (!h.length) h.push({date:S.plan?.start || TODAY, v:vdotFromT(DEF.tMph), src:`threshold ${DEF.tMph} mph`}); return h.sort((a,b)=>a.date<b.date?-1:1); };
const curV = () => hist().at(-1).v;
const sp = k => { const t = st().tMph; return {E:st().eMph, T:t, I:r1(t*1.09), R:r1(t*1.25), P5:r1(3.10686/((28*60+52)/3600)), PH:r1(13.1094/(7500/3600))}[k]; };
const KEYNAME = {E:'easy', T:'threshold', I:'interval', R:'reps', P5:'5K goal pace', PH:'half goal pace'};

/* ---------- plan lookups ---------- */
const dayOf = d => S.byDate[d] || null;
const planFor = d => {
  const prev = add(d, -1);
  if (S.ci[prev]?.dec?.swap && dayOf(prev)) return {...dayOf(prev), date:d, swapped:'from yesterday'};
  if (S.ci[d]?.dec?.swap && dayOf(add(d,1))) return {...dayOf(add(d,1)), date:d, swapped:'to tomorrow'};
  return dayOf(d);
};
const runMins = p => (p?.segs || []).reduce((a,s)=>a+s.min,0);

/* ---------- activity status ---------- */
const RUN = /^(Run|TrailRun|VirtualRun)$/;
function statusOf(d) {
  const p = planFor(d); if (!p) return null;
  const a = S.acts[d] || {mi:0, lifts:[], other:[]};
  const ans = S.days[d] || {};
  const dec = S.ci[d]?.dec;
  const out = {run:'future', lift:null, mi:a.mi, need:null};
  const past = d < TODAY;
  if (p.type === 'rest') out.run = a.mi > 0.3 ? 'done' : 'rest';
  else if (dec?.mode === 'rest') out.run = 'excused';
  else if (dec?.mode === 'xt') out.run = (a.mi > 0 || a.other.length || ans.run === 'nosync') ? 'done' : ans.run === 'skipped' ? 'missed' : past ? 'excused' : 'future';
  else {
    const pm = p.type === 'race' ? (p.raceDist || 3.1) : p.mi;
    if (a.mi >= pm*0.75) out.run = 'done';
    else if (a.mi >= pm*0.25) { out.run = 'partial'; if (past && !ans.reason) out.need = 'partial'; }
    else if (ans.run === 'nosync') out.run = 'done';
    else if (ans.run === 'rest' || ans.run === 'skipped') out.run = 'missed';
    else if (past) { out.run = 'missed'; out.need = 'run'; }
    else if (d === TODAY && a.mi > 0) out.run = 'partial';
  }
  if (p.lift) {
    if (a.lifts.length || ans.lift === 'nosync') out.lift = 'done';
    else if (ans.lift === 'skipped' || dec?.mode === 'rest') out.lift = dec?.mode === 'rest' ? 'excused' : 'missed';
    else if (past) { out.lift = 'missed'; out.need = out.need || 'lift'; }
    else out.lift = 'future';
  }
  return out;
}
function compliance(from, to) {
  let n = 0, got = 0;
  for (let d = from; d <= to; d = add(d,1)) {
    const s = statusOf(d); if (!s) continue;
    if (['done','partial','missed'].includes(s.run) && planFor(d).type !== 'rest') { n++; got += s.run === 'done' ? 1 : s.run === 'partial' ? .5 : 0; }
    if (s.lift === 'done' || s.lift === 'missed') { n++; got += s.lift === 'done' ? 1 : 0; }
  }
  return n ? got/n : null;
}

/* ---------- the rules ---------- */
function decide(c, d) {
  const p = S.ci[add(d,-1)]?.dec?.swap ? planFor(d) : dayOf(d), dec = {mode:'plan', swap:false, calls:[], stretch:null};
  if (!c || !p) return dec;
  const green = c.sleepQ !== 'bad' && c.legs !== 'sore' && c.pain === 'none' && c.sick === 'no';
  const isRun = !['rest'].includes(p.type);
  if (c.sick === 'below') {
    dec.mode = 'rest';
    dec.calls.push(['stop', 'Below the neck or a fever: rest today. The session is dropped, not moved, and the lift waits too.']);
  } else if (c.pain === 'stride' && isRun) {
    dec.mode = 'xt';
    dec.calls.push(['stop', `Pain that changes your stride: no running. Do ${runMins(p) || 30} minutes easy on an uphill treadmill walk (10–15%), the bike or the Arc Trainer. Lift only what doesn't hurt.${c.painWhere ? ' Watch the ' + c.painWhere + '.' : ''}`]);
  } else {
    if (p.type === 'quality' && !p.swapped && (c.legs === 'heavy' || c.legs === 'sore') && c.sleepQ === 'bad') {
      const nxt = dayOf(add(d,1));
      if (nxt && ['easy','rest'].includes(nxt.type)) { dec.swap = true; dec.mode = 'swap'; dec.calls.push(['info', `Heavy legs and a bad night: today's ${p.title.toLowerCase()} swaps with tomorrow's ${nxt.type === 'rest' ? 'rest day' : 'easy run'}. It's moved, not deleted.`]); }
    }
    if (c.sick === 'above') dec.calls.push(['info', 'Head cold only: you run as planned. If it moves into your chest, stop and tell the page tomorrow.']);
    if (c.pain === 'normal' && isRun) dec.calls.push(['warn', `Run with it${c.painWhere ? ' (' + c.painWhere + ')' : ''}. If it starts changing your stride mid-run, stop running and finish the time on the bike or an uphill walk.`]);
    if (+c.mot <= 2 && green && isRun) dec.calls.push(['warn', 'Motivation is low and your body is fine. That is a head problem, not a body problem. The workout stays as written. Start the first 10 minutes and decide after that.']);
    const c14 = compliance(add(d,-14), add(d,-1));
    if (green && !dec.swap && c14 !== null && c14 >= .9 && ['quality','long','easy'].includes(p.type)) {
      const g = p.group;
      if (p.type === 'quality' && g && g.reps > 1) dec.stretch = `Stretch option: one more rep (${g.reps+1} × ${g.on} min). Only if the last planned rep was under control.`;
      else if (p.type === 'long' && !/Virtual/.test(p.title)) dec.stretch = `Stretch option: +1 mile (${p.mi+1} total), easy.`;
      else if (p.type === 'easy') dec.stretch = 'Stretch option: 6 × 20 s strides at the end.';
      else if (p.type === 'quality') dec.stretch = 'Stretch option: 4 × 20 s strides after the cool-down.';
    }
  }
  return dec;
}

/* ---------- callouts that don't depend on today's answers ---------- */
function standingCalls(d) {
  const out = [];
  const y = add(d, -1), sy = statusOf(y), py = planFor(y), ay = S.days[y] || {};
  if (sy && py) {
    if (sy.run === 'missed' && ay.run === 'skipped') out.push(['warn', `Yesterday's ${py.title.toLowerCase()} didn't happen. It's dropped, not doubled. Today is as written.`]);
    if (sy.run === 'missed' && ay.run === 'rest' && py.type !== 'rest') out.push(['warn', `Yesterday turned into an extra rest day. You already have Wednesday. Two rest days in a week is a choice, so make sure it was the right one.`]);
    if (sy.run === 'partial' && ay.reason === 'motivation') out.push(['warn', `Yesterday stopped at ${r1(sy.mi)} of ${py.mi} mi because you didn't feel like it. That one counts against you.`]);
    if (sy.lift === 'missed' && ay.lift === 'skipped') out.push(['warn', `Yesterday's ${S.plan.lifts[py.lift].name} was skipped. Lifting is the thing that keeps slipping; it's dropped, not made up.`]);
  }
  let lm = 0; for (let i = 1; i <= 14; i++) { const s = statusOf(add(d,-i)); if (s?.lift === 'missed') lm++; }
  if (lm >= 2) out.push(['warn', `${lm} lifts missed in the last 2 weeks. The bench and the pull-ups only move if both lifts happen.`]);
  const c7 = compliance(add(d,-7), add(d,-1));
  if (c7 !== null && c7 < .75) out.push(['stop', `Last 7 days: ${Math.round(c7*100)}% of the plan done. Below 75%, next week's miles stay flat instead of going up.`]);
  const wb = weightBehind(d); if (wb) out.push(['warn', wb]);
  return out;
}

/* ---------- weight ---------- */
const WT = [['2026-12-01',198.8],['2026-12-31',193.8],['2027-04-24',177.4],['2027-05-22',177.4]];
function targetW(d) { if (d <= WT[0][0]) return WT[0][1]; for (let i = 1; i < WT.length; i++) if (d <= WT[i][0]) { const [a,wa] = WT[i-1], [b,wb] = WT[i]; return wa + (wb-wa)*diff(a,d)/diff(a,b); } return WT.at(-1)[1]; }
function avg7(d) { const v = []; for (let i = 0; i < 7; i++) { const w = +S.ci[add(d,-i)]?.weight; if (w) v.push(w); } return v.length >= 3 ? v.reduce((a,b)=>a+b,0)/v.length : null; }
function weightBehind(d) { let n = 0; for (let i = 0; i < 14; i++) { const x = add(d,-i), a = avg7(x); if (a === null) return null; if (a > targetW(x) + .5) n++; } return n === 14 ? `Your 7-day weight average has been above the target line for 2 weeks (${r1(avg7(d))} vs. ${r1(targetW(d))}). Look at the food, not the miles.` : null; }

/* ---------- strength from Strava descriptions (Hevy) ---------- */
function liftStats() {
  let bench = {e1:0, best:null}, pull = 0; const hit = {b135:false, b185:false, b225:false};
  for (const L of S.lifts) {
    let ex = '';
    for (const line of String(L.desc || '').split(/\r?\n/)) {
      const m = line.match(/^Set \d+:\s*(?:([\d.]+)\s*lbs?\s*x\s*)?(\d+)(?:\s*reps)?(.*)$/i);
      if (!m) { if (line.trim() && !/^Logged with/i.test(line)) ex = line.trim(); continue; }
      if (/warm/i.test(m[3] || '')) continue;
      const w = +m[1] || 0, r = +m[2];
      if (/^Bench Press \(Barbell\)/i.test(ex) && w) {
        const e = w*(1 + r/30); if (e > bench.e1) { bench.e1 = e; bench.best = `${w} × ${r}`; }
        if (w >= 135 && r >= 5) hit.b135 = true; if (w >= 185) hit.b185 = true; if (w >= 225) hit.b225 = true;
      }
      if (/^(Pull Up|Pull-up|Pullup)\b/i.test(ex) && !/assist|negative|band|machine/i.test(ex) && !w) pull = Math.max(pull, r);
    }
  }
  return {bench, pull, hit};
}

/* ---------- rendering: today ---------- */
function segRows(p) {
  const segs = p.segs || []; if (!segs.length) return '';
  const tot = segs.reduce((a,s)=>a+s.min,0);
  const strip = segs.map(s => `<div class="${s.p}${s.p==='E'?' lo':''}" style="flex:${s.min} 1 0" title="${esc(s.l)} ${s.min} min at ${sp(s.p)} mph">${s.min/tot > .12 ? `<span>${esc(s.l)}</span><span>${sp(s.p)} mph</span>` : ''}</div>`).join('');
  const g = p.group, lines = [];
  const wu = segs[0];
  if (p.type === 'quality') {
    lines.push([`${wu.min} min`, `Warm-up, easy`, `${sp('E')} mph`]);
    if (g.reps > 1) { lines.push([`${g.reps} × ${g.on} min`, `${KEYNAME[g.key]}, ${paceOf(sp(g.key))}${g.key==='T' ? `, HR under ${st().tCap}` : ''}`, `${sp(g.key)} mph`]); lines.push([`${g.off} min`, 'Jog between reps', `${sp('E')} mph`]); }
    else lines.push([`${g.on} min`, `${KEYNAME[g.key]}, ${paceOf(sp(g.key))}${g.key==='T' ? `, HR under ${st().tCap}` : ''}`, `${sp(g.key)} mph`]);
    lines.push([`${segs.at(-1).min} min`, 'Cool-down, easy', `${sp('E')} mph`]);
  } else lines.push([`${tot} min`, `Easy, HR ≤ ${st().eCap}${p.type==='long' ? ', walk breaks fine' : ''}`, `${sp('E')} mph`]);
  if (p.strides) lines.push([`${p.strides} × 20 s`, 'Strides at the end: smooth and fast, walk back', '']);
  return `<div class="strip" aria-hidden="true">${strip}</div><div class="axis"><span>0</span><span>${tot} min · about ${p.mi} mi</span></div>
  <ul class="segs">${lines.map(l => `<li><b>${esc(l[0])}</b><span>${esc(l[1])}</span><span>${esc(l[2])}</span></li>`).join('')}</ul>`;
}
function liftBlock(p, dec) {
  if (!p.lift || dec?.mode === 'rest') return '';
  const L = S.plan.lifts[p.lift];
  return `<div class="lift"><h3>${esc(L.name)} after the run</h3>${p.liftNote ? `<p>${esc(p.liftNote)}</p>` : ''}
  <table>${L.items.map(i => `<tr><td>${esc(i[0])}</td><td>${esc(i[1])}</td><td class="mute" style="color:#dbe4ff">${esc(i[2])}</td></tr>`).join('')}</table>
  <p style="margin:8px 0 0;font-size:14px;color:#dbe4ff">RPE 7–8. Hit the top of the reps on every set, then add weight next time. Log it in Hevy.</p></div>`;
}
function renderToday() {
  const el = $('#today'); if (!S.plan) return;
  let d = TODAY, pre = '';
  if (TODAY < S.plan.start) { d = S.plan.start; pre = `Today is before the plan starts. Your December plan's run still stands today. Here's tomorrow:`; }
  const p = planFor(d), c = S.ci[TODAY], dec = c?.dec || null;
  if (!p) { el.innerHTML = `<p class="when">${esc(fmtD(TODAY,{weekday:'long',month:'long',day:'numeric'}))}</p><div class="wt">Plan complete</div><p class="sub">Brooklyn is done. The next block gets written at a Sunday check-in.</p>`; return; }
  let title = p.title, sub = p.type === 'quality' ? p.why : p.type === 'rest' ? (p.note || 'Planned rest. Walk if you like; no running, no lifting.') : (p.note || ''), body = '';
  if (dec?.mode === 'rest') { title = 'Rest'; sub = 'Sick below the neck or a fever. No run, no lift.'; }
  else if (dec?.mode === 'xt') { title = `Cross-train ${runMins(p) || 30} min`; sub = 'Uphill treadmill walk, bike or Arc Trainer, at easy effort. Same time as the planned run.'; }
  else if (p.swapped === 'to tomorrow') { sub = `Swapped: ${dayOf(d).title.toLowerCase()} moves to tomorrow, with its lift.`; body = p.type === 'rest' ? '' : segRows(p); }
  else body = p.type === 'rest' ? '' : segRows(p);
  if (p.type === 'race' && !dec?.mode?.match(/rest|xt/)) { sub = p.note; body = `<p class="sub">Warm up 15 min easy with 4 strides. Cool down 10 min. Log the result below in Settings and results.</p>`; }
  if (p.swapped === 'from yesterday') sub = 'Moved here from yesterday. ' + sub;
  const raceDays = S.plan.races.filter(r => r.date >= d && r.cls === 'A' && !(r.ballot && st().brooklyn === 'out'));
  const next = raceDays[0];
  const when = `${pre ? esc(pre) + '<br>' : ''}${esc(fmtD(d,{weekday:'long',month:'long',day:'numeric'}))} · week ${p.week} of 22 · ${esc(p.block)}${next ? ` · ${diff(d,next.date)} days to ${esc(next.name)}` : ''}`;
  const calls = [...(dec?.calls || []), ...(d === TODAY ? standingCalls(d) : [])];
  const note = c?.note ? `<div class="note"><div class="who">Coach</div>${c.note.split(/\n+/).map(x => `<p>${esc(x)}</p>`).join('')}${calls.length ? `<ul class="calls">${calls.map(k => `<li><span class="tag t-${k[0]}">${{stop:'Stop',warn:'Call-out',info:'Change',good:'Good'}[k[0]]}</span><span>${esc(k[1])}</span></li>`).join('')}</ul>` : ''}</div>`
    : (c ? `<div class="note"><div class="who">Coach</div>${calls.length ? `<ul class="calls">${calls.map(k => `<li><span class="tag t-${k[0]}">${{stop:'Stop',warn:'Call-out',info:'Change',good:'Good'}[k[0]]}</span><span>${esc(k[1])}</span></li>`).join('')}</ul>` : '<p>Nothing to flag. Do the work as written.</p>'}${S.busy.note ? '<p class="mute">Writing the note…</p>' : ''}</div>`
    : `<div class="note"><div class="who">Coach</div><p>Check in first. The workout below is the plan; your answers decide whether it stands.</p>${calls.length ? `<ul class="calls">${calls.map(k => `<li><span class="tag t-${k[0]}">Call-out</span><span>${esc(k[1])}</span></li>`).join('')}</ul>` : ''}</div>`);
  const stretch = dec?.stretch ? `<p class="sub" style="margin-top:14px"><b>${esc(dec.stretch)}</b></p>` : '';
  const canSend = p.type === 'quality' && !dec?.mode?.match(/rest|xt/) && d >= TODAY;
  const sent = st().sent?.[d];
  const acts = canSend ? `<div class="acts"><button type="button" class="pri" id="send-watch" data-d="${d}" ${sent ? 'disabled' : ''}>${sent ? 'On your watch' : 'Send to COROS'}</button><span id="send-msg" style="align-self:center;font-size:15px">${esc(S.sendMsg?.[d] || '')}</span></div>` : '';
  el.innerHTML = `<p class="when">${when}</p><div class="wt">${esc(title)}</div>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${body}${stretch}${acts}${liftBlock(p, dec)}${note}${tCheckHtml()}`;
}
function tCheckHtml() {
  const t = S.tOffer; if (!t) return '';
  return `<div class="note"><div class="who">Threshold check</div><p>${esc(t.text)}</p>${t.up ? `<div class="acts" style="margin-top:8px"><button type="button" class="pri" id="t-up" style="color:#fff">Raise threshold to ${r1(st().tMph+.1)} mph</button></div>` : ''}</div>`;
}

/* ---------- check-in card ---------- */
const FIELDS = {sleepQ:'sq', legs:'legs', pain:'pain', sick:'sick', mot:'mot'};
function readForm() {
  const g = n => document.querySelector(`input[name="${n}"]:checked`)?.value || null;
  return {rhr:+$('#ci-rhr').value || null, weight:+$('#ci-weight').value || null, sleepH:+$('#ci-sleeph').value || null,
    sleepQ:g('sq'), legs:g('legs'), pain:g('pain'), painWhere:$('#ci-painwhere').value.trim(), sick:g('sick'), mot:g('mot')};
}
function fillForm(c) {
  $('#ci-rhr').value = c.rhr ?? ''; $('#ci-weight').value = c.weight ?? ''; $('#ci-sleeph').value = c.sleepH ?? ''; $('#ci-painwhere').value = c.painWhere || '';
  for (const [k,n] of Object.entries(FIELDS)) { const i = document.querySelector(`input[name="${n}"][value="${c[k]}"]`); if (i) i.checked = true; }
  $('#ci-painwhere').hidden = !(c.pain && c.pain !== 'none');
}
let editing = false;
function renderCI() {
  const c = S.ci[TODAY];
  $('#ci-form').hidden = !!c && !editing;
  $('#ci-cancel').hidden = !c;
  const sum = $('#ci-sum');
  if (c && !editing) {
    const L = {bad:'Bad sleep',ok:'OK sleep',good:'Good sleep'}, P = {none:'No pain',normal:'Some pain, stride normal',stride:'Pain changes stride'}, K = {no:'Not sick',above:'Head cold',below:'Sick below the neck'};
    sum.hidden = false;
    sum.innerHTML = `<h3>Checked in</h3><div class="sum">${[c.rhr && `RHR ${c.rhr}`, c.weight && `${c.weight} lb`, c.sleepH && `${c.sleepH} h`, L[c.sleepQ], c.legs && `Legs ${c.legs}`, P[c.pain] + (c.painWhere ? ` (${c.painWhere})` : ''), K[c.sick], c.mot && `Motivation ${c.mot}/5`].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div><button type="button" id="ci-edit">Change answers</button>`;
  } else sum.hidden = true;
  // questions about missing days (last 7 days)
  const asks = [];
  if (S.actsAt) for (let i = 7; i >= 1; i--) {
    const d = add(TODAY, -i); if (d < S.plan.start) continue;
    const s = statusOf(d), p = planFor(d); if (!s?.need) continue;
    if (s.need === 'run') asks.push(`<div class="ask" data-d="${d}"><b>${esc(fmtD(d))}: ${esc(p.title)}</b>. Nothing recorded in Strava.<div class="btns"><button type="button" data-a="run:skipped">Skipped</button><button type="button" data-a="run:rest">Took it as rest</button><button type="button" data-a="run:nosync">Did it, didn't sync</button></div></div>`);
    else if (s.need === 'partial') asks.push(`<div class="ask" data-d="${d}"><b>${esc(fmtD(d))}: ${esc(p.title)}</b>. You ran ${r1(s.mi)} of ${p.type==='race'?p.raceDist:p.mi} mi. Why did it stop short?<div class="btns"><button type="button" data-a="reason:too-hard">Too hard</button><button type="button" data-a="reason:pain">Pain</button><button type="button" data-a="reason:time">Ran out of time</button><button type="button" data-a="reason:motivation">Didn't feel like it</button><button type="button" data-a="reason:sync">Watch or sync issue</button></div></div>`);
    else if (s.need === 'lift') asks.push(`<div class="ask" data-d="${d}"><b>${esc(fmtD(d))}: ${esc(S.plan.lifts[p.lift].name)}</b>. No lift in Strava or Hevy.<div class="btns"><button type="button" data-a="lift:skipped">Skipped</button><button type="button" data-a="lift:nosync">Did it, didn't sync</button></div></div>`);
  }
  $('#ci-ask').innerHTML = asks.join('');
}

/* ---------- goals ---------- */
function ladder(lo, hi, marks, pred) {
  const x = t => Math.max(0, Math.min(100, (t-lo)/(hi-lo)*100));
  const cl = v => Math.max(7, Math.min(93, v));
  return `<div class="ladder"><div class="rail"></div>${marks.map(m => `<div class="mk" style="left:${x(m[1])}%"><span>${esc(m[0].slice(0,1))}</span><i></i></div>`).join('')}${pred ? `<div class="mk p" style="left:${cl(x(pred))}%"><b></b><em>Now ${fmtT(pred)}</em></div>` : ''}</div><div class="axis" style="color:var(--mute)"><span>${fmtT(lo)}</span><span>${fmtT(hi)}</span></div>
  <p style="margin:8px 0 0;font-size:15px">${marks.map(m => `<b>${esc(m[0])}</b> ${fmtT(m[1])}`).join(' · ')}</p>`;
}
function renderGoals() {
  const V = curV(), p5 = predict(V, 5000), ph = predict(V, 21097);
  const cor = S.plan.races.find(r => r.name === 'Corona 5000'), bk = S.plan.races.find(r => r.name === 'Brooklyn Half');
  const ref = TODAY < S.plan.start ? S.plan.start : TODAY;
  const g = cor.goals, on = g.find(x => p5 <= x[2]);
  const corHtml = `<div class="card goal"><h3>Corona 5000 · Sat Feb 27 <span class="chip a">A race</span></h3>
    <div class="big"><span class="num">${fmtT(p5)}</span><span class="mute">predicted today · VDOT ${V} · ${diff(ref, cor.date)} days to go</span></div>
    ${ladder(27*60, 33*60, g.map(x => [x[0], x[2]]), p5)}
    <p style="margin-top:10px">${on ? `On track for the ${on[0]} goal: ${esc(on[1])}.` : `${fmtT(p5 - g[2][2])} slower than the C goal. A needs ${fmtT(p5 - g[0][2])} more, about +${r1(vdotOf(5000, g[0][2]) - V)} VDOT.`} The prediction updates with every threshold step and every race.</p></div>`;
  const bkOut = st().brooklyn === 'out';
  const bg = bk.goals, push = ph <= 7200;
  const bkHtml = `<div class="card goal"><h3>Brooklyn Half · Sat May 22 <span class="chip${bkOut ? '' : ' a'}">${bkOut ? 'Not in' : st().brooklyn === 'in' ? 'A race · in' : 'A race · ballot pending'}</span></h3>
    ${bkOut ? `<p>No spring half. The block after Corona gets rewritten at the next Sunday check-in.</p>` : `<div class="big"><span class="num">${fmtT(ph)}</span><span class="mute">predicted from VDOT ${V}, if the long runs reach 12–13 mi</span></div>
    ${ladder(110*60, 155*60, bg.map(x => [x[0], x[2]]), ph)}
    <p style="margin-top:10px">${push ? '<b>Sub-2 is in range. The plan goes for it.</b>' : `B is sub-2:15, A is sub-2:05. Your half PR is 2:44:10; endurance is the gap, not speed.`} Date to confirm with NYRR.</p>`}</div>`;
  const ls = liftStats(), b = ls.bench, bp = Math.min(100, b.e1/225*100);
  const tick = (v, label, ok) => `<i class="${ok ? 'ok' : ''}" style="left:${v/225*100}%"><span>${label}${ok ? ' ✓' : ''}</span></i>`;
  const strHtml = `<div class="card goal"><h3>Strength</h3>
    <div class="big"><span class="num">${b.best ? esc(b.best) : '—'}</span><span class="mute">best bench set${b.e1 ? `, about ${Math.round(b.e1)} lb max` : ''}. Goal 225 × 1, no deadline.</span></div>
    <div class="meter" aria-label="Bench progress"><b style="width:${bp}%"></b>${tick(135,'135×5',ls.hit.b135)}${tick(185,'185',ls.hit.b185)}${tick(225,'225',ls.hit.b225)}</div>
    <div class="big"><span class="num">${ls.pull}</span><span class="mute">strict pull-ups in one set. Goal 10 by Dec 31, 2027.</span></div>
    <div class="meter" aria-label="Pull-up progress"><b style="width:${ls.pull*10}%"></b>${[1,5,10].map(v => `<i class="${ls.pull>=v?'ok':''}" style="left:${v*10}%"><span>${v}${ls.pull>=v?' ✓':''}</span></i>`).join('')}</div>
    <p class="mute" style="font-size:14px">Read from your Hevy lifts in Strava. Review the bench after Brooklyn.</p></div>`;
  const a7 = avg7(TODAY), tw = targetW(TODAY);
  const wHtml = `<div class="card goal"><h3>Weight</h3><div class="big"><span class="num">${a7 ? r1(a7) : '—'}</span><span class="mute">7-day average${a7 ? ` · target today ${r1(tw)} (${a7 - tw > 0 ? '+' : ''}${r1(a7 - tw)})` : ' · needs 3 check-ins with weight'}</span></div><p>About −1 lb a week to late April, then steady for Brooklyn. December's deal: 193.8 on Dec 31.</p></div>`;
  $('#goals').innerHTML = corHtml + bkHtml + strHtml + wHtml;
}

/* ---------- plan list ---------- */
function stLabel(s, p) {
  if (!s) return '';
  if (p.type === 'rest') return s.run === 'done' ? '<span class="st done">Ran anyway</span>' : '<span class="st rest">Rest</span>';
  const m = {done:'Done', partial:`Partial ${r1(s.mi)} mi`, missed:'Missed', excused:'Excused', future:''}[s.run] || '';
  const cls = s.run === 'excused' ? 'rest' : s.run;
  const lift = s.lift ? ` <span class="st ${s.lift==='excused'?'rest':s.lift}">${{done:'Lift done',missed:'Lift missed',excused:'',future:''}[s.lift]}</span>` : '';
  return `<span class="st ${cls}">${m}${s.run==='done' && s.mi ? ` ${r1(s.mi)} mi` : ''}</span>${lift}`;
}
function renderPlan() {
  const wks = S.plan.weeks;
  const cur = wks.findLast(w => w.start <= TODAY) || wks[0];
  $('#plan-list').innerHTML = wks.map(w => {
    const ds = S.plan.days.filter(x => x.week === w.n), sts = ds.map(x => statusOf(x.date));
    const run = ds.reduce((a,x) => a + (S.acts[x.date]?.mi || 0), 0), plan = ds.reduce((a,x) => a + x.mi, 0);
    const dots = ds.map((x,i) => `<i class="${x.type==='rest' ? 'rest' : ['done','partial','missed'].includes(sts[i]?.run) ? sts[i].run : ''}${x.date===TODAY?' today':''}" title="${esc(fmtD(x.date))}: ${esc(x.title)}"></i>`).join('');
    const rows = ds.map(x => { const p = planFor(x.date); return `<tr class="${x.date===TODAY?'is-today':''}${p.type==='race'?' race-row':''}"><td class="d">${esc(fmtD(x.date))}</td><td>${esc(p.title)}${p.type==='quality' && p.group ? `<br><small>${p.group.reps>1?`${p.group.reps} × ${p.group.on} min`:`${p.group.on} min`} at ${sp(p.group.key)} mph · ${runMins(p)} min total</small>` : p.type==='easy'||p.type==='long' ? `<br><small>${runMins(p)} min at ${sp('E')} mph${p.strides?` + ${p.strides} strides`:''}</small>` : ''}${p.swapped ? `<br><small>Swapped ${esc(p.swapped)}</small>` : ''}</td><td>${p.lift ? esc(S.plan.lifts[p.lift].name) : ''}</td><td>${stLabel(statusOf(x.date), p)}</td></tr>`; }).join('');
    const open = w.n === cur.n;
    return `<details class="wk" ${open ? 'open' : ''}><summary><div><h3>Week ${w.n} · ${esc(fmtD(w.start,{month:'short',day:'numeric'}))} · ${esc(w.block)}</h3><span class="wm">${r1(plan)} mi planned${w.start <= TODAY ? ` · ${r1(run)} run` : ''}</span></div><div class="dots">${dots}</div><div class="mbar"><b style="width:${Math.min(100, run/plan*100)}%"></b></div></summary>
    <div class="scroll"><table class="days stack"><thead><tr><th>Day</th><th>Session</th><th>Lift</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
  }).join('');
}

/* ---------- trends ---------- */
function renderMiles() {
  const wks = S.plan.weeks.filter(w => w.start <= add(TODAY, 21));
  const mx = Math.max(...S.plan.weeks.map(w => w.target)) * 1.05;
  $('#t-miles').innerHTML = wks.map(w => { const ds = S.plan.days.filter(x => x.week === w.n), run = ds.reduce((a,x) => a + (S.acts[x.date]?.mi || 0), 0), pl = ds.reduce((a,x)=>a+x.mi,0); const cur = w.start <= TODAY && TODAY <= add(w.start,6);
    return `<div class="r${cur?' cur':''}"><span>Wk ${w.n}</span><div class="t"><div class="pl" style="width:${pl/mx*100}%"></div><div class="ac" style="width:${Math.min(run,mx)/mx*100}%"></div></div><span>${w.start <= TODAY ? r1(run) : '—'} / ${r1(pl)}</span></div>`; }).join('') + '<p class="mute" style="font-size:13px;margin-top:6px">Dashed: planned. Filled: run (orange is this week).</p>';
}
function line(svg, series, o = {}) {
  const W = svg.clientWidth || 400, H = 190, L = 44, R = 10, T = 10, B = 26;
  const pts = series.flatMap(s => s.pts); if (!pts.length) { svg.innerHTML = `<text x="0" y="40" fill="currentColor" font-size="14">${esc(o.empty || 'No data yet.')}</text>`; return; }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x1 === x0) x1 = x0 + 1;
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const padY = (y1-y0)*.15 || 1; y0 -= padY; y1 += padY;
  const X = x => L + (x-x0)/(x1-x0)*(W-L-R), Y = y => T + (o.invert ? (y-y0)/(y1-y0) : (y1-y)/(y1-y0))*(H-T-B);
  const ticks = [y0+padY, (y0+y1)/2, y1-padY];
  let h = ticks.map(t => `<line x1="${L}" x2="${W-R}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${L-6}" y="${Y(t)+4}" text-anchor="end" font-size="12" fill="var(--mute)">${esc(o.fy ? o.fy(t) : r1(t))}</text>`).join('');
  const dl = [x0, x1]; h += dl.map((d,i) => `<text x="${X(d)}" y="${H-6}" text-anchor="${i?'end':'start'}" font-size="12" fill="var(--mute)">${esc(fmtD(add(S.plan.start, d),{month:'short',day:'numeric'}))}</text>`).join('');
  for (const s of series) { if (!s.pts.length) continue; const dpath = s.pts.map((p,i) => `${i?'L':'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(''); h += `<path d="${dpath}" fill="none" stroke="${s.c}" stroke-width="${s.w||2.5}" ${s.dash?'stroke-dasharray="5 4"':''}/>`; if (s.dots) h += s.pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="3" fill="${s.c}"/>`).join(''); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = h;
}
function renderCharts() {
  const s0 = S.plan.start, dates = Object.keys(S.ci).filter(d => d >= add(s0,-14)).sort();
  const end = TODAY > s0 ? TODAY : s0;
  const wpts = dates.map(d => [diff(s0,d), avg7(d)]).filter(p => p[1]);
  const tpts = wpts.length ? [[wpts[0][0], targetW(add(s0,wpts[0][0]))], [diff(s0,end)+7, targetW(add(end,7))]] : [];
  line($('#t-weight'), [{pts:tpts, c:'var(--bib)', dash:true, w:2}, {pts:wpts, c:'var(--blue)', dots:true}], {empty:'Add weight to your check-ins to see the trend.'});
  const hs = hist(), ppts = hs.map(h => [Math.max(0,diff(s0,h.date)), predict(h.v,5000)/60]); if (ppts.length === 1) ppts.push([Math.max(1,diff(s0,end)), ppts[0][1]]);
  const goalLine = [[ppts[0][0], 28+52/60], [Math.max(ppts.at(-1)[0], diff(s0,'2027-02-27')), 28+52/60]];
  line($('#t-pred'), [{pts:goalLine, c:'var(--bib)', dash:true, w:2}, {pts:ppts, c:'var(--blue)', dots:true}], {invert:true, fy:m => fmtT(m*60)});
  const rpts = dates.map(d => [diff(s0,d), +S.ci[d].rhr]).filter(p => p[1]);
  line($('#t-rhr'), [{pts:rpts, c:'var(--blue)', dots:true}], {empty:'Add resting HR to your check-ins to see the trend.'});
}
let ro = null;

/* ---------- settings ---------- */
function renderSettings() {
  const s = st();
  if (!document.activeElement?.closest('#set-form')) { $('#s-t').value = s.tMph; $('#s-cap').value = s.tCap; $('#s-e').value = s.eMph; $('#s-ecap').value = s.eCap; $('#s-bk').value = s.brooklyn; }
  const sel = $('#r-name'); if (!sel.options.length) { sel.innerHTML = S.plan.races.map(r => `<option value="${esc(r.name)}" data-d="${r.date}" data-m="${r.dist}">${esc(r.name)} (${esc(fmtD(r.date,{month:'short',day:'numeric'}))})</option>`).join('') + '<option value="Other">Other race or time trial</option>'; syncRaceForm(); }
  $('#race-list').innerHTML = (s.races || []).length ? `<h3 style="margin-top:6px">Results</h3><table class="days"><tbody>${s.races.slice().reverse().map(r => `<tr><td>${esc(fmtD(r.date))}</td><td>${esc(r.name)}</td><td>${esc(fmtT(r.sec))}</td><td>VDOT ${esc(r.v)}</td></tr>`).join('')}</tbody></table>` : '';
  const ago = S.actsAt ? Math.round((Date.now() - S.actsAt)/60000) : null;
  $('#sources').innerHTML = `<p>Runs and lifts: Strava (your COROS runs and Hevy lifts sync there). ${S.stravaErr ? `<b style="color:var(--stop)">${esc(S.stravaErr)}</b>` : ago === null ? 'Not loaded yet.' : `Updated ${ago < 1 ? 'just now' : ago + ' min ago'}.`}</p>
  <p>Workouts to the watch and threshold heart rate: COROS${S.mcp ? '' : ' (not available in this view)'}.</p><p>Check-ins, answers and settings are saved with this page${S.db ? '' : ' (<b>storage not available in this view</b>)'}. Coach note: Claude${S.sample ? '' : ' (not available, using the rules text)'}.</p>
  <p>Fitness now: VDOT ${curV()} (${esc(hist().at(-1).src)}). Threshold ${s.tMph} mph = ${paceOf(s.tMph)}.</p>`;
}
function syncRaceForm() { const o = $('#r-name').selectedOptions[0]; if (o?.dataset.d) { $('#r-date').value = o.dataset.d; $('#r-dist').value = o.dataset.m; } }

function render() {
  if (!S.plan) return;
  try { renderToday(); } catch (e) { console.error(e); }
  try { renderCI(); } catch (e) { console.error(e); }
  try { renderGoals(); } catch (e) { console.error(e); }
  try { renderPlan(); } catch (e) { console.error(e); }
  try { renderMiles(); renderCharts(); } catch (e) { console.error(e); }
  try { renderSettings(); } catch (e) { console.error(e); }
  const s = $('#sync'); s.textContent = S.stravaErr ? 'Strava not loaded' : S.actsAt ? `Synced with Strava ${new Date(S.actsAt).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}` : 'Syncing with Strava…';
}

/* ---------- storage ---------- */
async function saveSettings(patch) {
  if (!S.db || !S.setLoaded) throw new Error('Settings are still loading. Try again in a moment.');
  const next = {...DEF, ...S.set, ...patch, vdotHist: patch.vdotHist || hist()};
  await S.db.doc('coach/settings').set(next); S.set = next; render();
}
async function saveCI(c) { if (!S.db) throw new Error('Storage is not available in this view, so the check-in can’t be saved.'); await S.db.doc('checkins/' + TODAY).set(c); S.ci[TODAY] = c; }
async function answer(d, patch) { const cur = {...(S.days[d] || {}), ...patch, at: new Date().toISOString()}; S.days[d] = cur; render(); if (S.db) await S.db.doc('days/' + d).set(cur); }

/* ---------- connectors ---------- */
async function loadStrava(refresh) {
  if (!S.mcp) return;
  try {
    const acts = {}, lifts = []; let after, n = 0;
    do {
      const inp = {range_start: add(S.plan.start, -7) + 'T00:00:00', range_end: TODAY + 'T23:59:59', use_preferred_units: true, first: 100, ordering: 'StartDateLocalAsc'}; if (after) inp.after = after;
      const r = await S.mcp.callTool('Strava', 'list_activities', inp, {cache: {staleTime: refresh ? 0 : 600000, gcTime: 3600000, refresh: !!refresh}});
      const pl = r.payload || {};
      for (const a of pl.activities || []) {
        const d = String(a.start_local || '').slice(0, 10); if (!d) continue;
        const o = acts[d] || (acts[d] = {mi:0, lifts:[], other:[]});
        if (RUN.test(a.sport_type)) o.mi += +a.summary?.distance || 0;
        else if (a.sport_type === 'WeightTraining') { o.lifts.push(a.name); lifts.push({date:d, name:a.name, desc:a.description}); }
        else o.other.push(a.sport_type);
      }
      after = pl.has_next_page ? pl.end_cursor : null;
    } while (after && ++n < 6);
    S.acts = acts; S.lifts = lifts; S.actsAt = Date.now(); S.stravaErr = null;
  } catch (e) { S.stravaErr = e?.code === 'needs_reauth' || e?.code === 'server_not_connected' ? 'Strava needs reconnecting in your Claude connectors.' : 'Couldn’t reach Strava just now.'; console.warn(e); }
  render(); checkThreshold();
}
function courseFor(p) {
  const g = p.group, segs = p.segs, wu = segs[0].min, cd = segs.at(-1).min;
  const secs = [{sectionType:1, targetType:2, targetValue:wu*60}];
  if (g.reps > 1) secs.push({intervalGroup:true, repeats:g.reps, sets:[{sectionType:2, targetType:2, targetValue:g.on*60}, {sectionType:3, targetType:2, targetValue:g.off*60}]});
  else secs.push({sectionType:2, targetType:2, targetValue:g.on*60});
  secs.push({sectionType:4, targetType:2, targetValue:Math.max(5, cd - (g.reps > 1 ? g.off : 0))*60});
  const desc = `Treadmill at 1%, timed sections with no targets. Belt speeds: warm-up, jogs and cool-down ${sp('E')} mph; ${g.reps > 1 ? g.reps + ' x ' + g.on + ' min' : g.on + ' min'} at ${sp(g.key)} mph (${KEYNAME[g.key]}).${g.key === 'T' ? ' Keep HR under ' + st().tCap + '.' : ''}`;
  return {sportType:1, courseName:(p.title + ' (treadmill)').slice(0, 100), courseDescription:desc, sections:secs};
}
async function sendWatch(d) {
  S.sendMsg = S.sendMsg || {};
  const say = t => { S.sendMsg[d] = t; const m = $('#send-msg'); if (m) m.textContent = t; };
  const btn = $('#send-watch'); if (!S.mcp) { say('COROS isn’t available in this view.'); return; }
  const p = planFor(d), course = courseFor(p);
  if (btn) btn.disabled = true; say('Checking your COROS calendar…');
  try {
    const ex = await S.mcp.callTool('Coros', 'queryTrainingSchedule', {startDate: ymd(d), endDate: ymd(d)}, {cache:false});
    const txt = JSON.stringify(ex.payload ?? ex.content);
    if (txt.includes(course.courseName)) { say('Already on your watch for that day.'); await saveSettings({sent: {...(st().sent || {}), [d]: true}}); return; }
    say('Sending…');
    await S.mcp.callTool('Coros', 'createScheduledWorkout', {date: ymd(d), course}, {cache:false});
    say('Sent. Sync the COROS app, then start it as an Indoor Run. If the laps lock to the belt speed again, tell me at the check-in.');
    await saveSettings({sent: {...(st().sent || {}), [d]: true}});
  } catch (e) { say('COROS refused it: ' + String(e?.message || 'unknown error').slice(0, 160)); render(); }
}
async function checkThreshold() {
  if (!S.mcp || !S.setLoaded || S.tChecking) return;
  S.tChecking = true;
  try { await checkThreshold1(); } finally { S.tChecking = false; }
}
async function checkThreshold1() {
  for (let i = 1; i <= 6; i++) {
    const d = add(TODAY, -i), p = planFor(d);
    if (!p || p.type !== 'quality' || p.group?.key !== 'T' || (S.acts[d]?.mi || 0) < p.mi*0.75) continue;
    const prev = st().tChecks?.[d];
    if (prev) { if (prev.ok && !prev.used) S.tOffer = {up:true, d, text: prev.text}; renderToday(); return; }
    try {
      const rec = await S.mcp.callTool('Coros', 'querySportRecords', {startDate: ymd(d), endDate: ymd(d), sportTypeCodes: [100,101]}, {cache:{staleTime:3600000, gcTime:3600000}});
      const txt = typeof rec.payload === 'string' ? rec.payload : (rec.content || []).map(b => b.text || '').join('\n');
      const ids = [...txt.matchAll(/LabelId:\s*(\d+)\s*\|\s*SportType:\s*(\d+)/g)]; if (!ids.length) return;
      const [_, labelId, sportType] = ids[0];
      const lap = await S.mcp.callTool('Coros', 'queryActivityLapData', {labelId, sportType: +sportType}, {cache:{staleTime:86400000, gcTime:86400000}});
      const pl = typeof lap.payload === 'string' ? JSON.parse(lap.payload) : lap.payload;
      const work = (pl?.lapGroups?.[0]?.laps || []).filter(l => l.mode === 2 && l.time >= 60);
      if (!work.length) return;
      const maxes = work.map(l => l.maxHr), full = work.length >= (p.group.reps || 1), ok = full && maxes.every(h => h <= st().tCap);
      const text = ok ? `${fmtD(d)}: every threshold rep stayed under ${st().tCap} (max ${Math.max(...maxes)}). You've earned 0.1 mph.` : `${fmtD(d)}: rep max HR ${maxes.join(', ')} against a cap of ${st().tCap}${full ? '' : `, and only ${work.length} of ${p.group.reps} reps recorded`}. Threshold stays at ${st().tMph} mph.`;
      await saveSettings({tChecks: {...(st().tChecks || {}), [d]: {ok, maxes, text}}});
      if (ok) S.tOffer = {up:true, d, text}; else S.tOffer = {up:false, d, text};
      renderToday(); return;
    } catch (e) { console.warn('threshold check', e); return; }
  }
}
async function coachNote(c) {
  if (!S.sample) return null;
  const d = TODAY < S.plan.start ? S.plan.start : TODAY, p = planFor(d), dec = c.dec;
  const shown = p;
  const wk = S.plan.days.filter(x => x.week === p.week), wkRun = wk.reduce((a,x) => a + (S.acts[x.date]?.mi || 0), 0);
  const y = add(d,-1), sy = statusOf(y), py = planFor(y);
  const facts = {
    date: fmtD(d, {weekday:'long', month:'long', day:'numeric'}), week: `${p.week} of 22, ${p.block}`,
    planned_today: dayOf(d).title, final_today: dec.mode === 'rest' ? 'Rest (sick)' : dec.mode === 'xt' ? `Cross-train ${runMins(p) || 30} min` : shown.title,
    segments: (shown.segs || []).map(s => `${s.min} min ${s.l} at ${sp(s.p)} mph`).join('; '), lift: p.lift && dec.mode !== 'rest' ? S.plan.lifts[p.lift].name : 'none',
    decision: dec.mode, rule_calls: [...dec.calls, ...standingCalls(d)].map(x => x[1]), stretch: dec.stretch,
    checkin: c, yesterday: py ? {planned: py.title, status: sy?.run, miles: r1(sy?.mi || 0), answer: S.days[y] || null} : null,
    last7_done_pct: (v => v === null ? null : Math.round(v*100))(compliance(add(d,-7), add(d,-1))),
    week_miles: `${r1(wkRun)} of ${r1(wk.reduce((a,x)=>a+x.mi,0))} planned`,
    next_A_race: 'Corona 5000, Feb 27: A sub-28:52, B sub-30, C beat 30:24', predicted_5k: fmtT(predict(curV(),5000)), vdot: curV(),
    weight_7d_avg: avg7(d) && r1(avg7(d)), weight_target: r1(targetW(d))};
  const prompt = `You are this runner's coach, writing the short note on his training page this morning. He is a 40-something recreational runner rebuilding after illness, training for a 5K in February and a half in May, lifting twice a week.

Voice: a coach, not a cheerleader and not a jerk. Direct, plain, specific. No greetings, no "great job", no exclamation marks, no emoji, no motivational slogans. Never coddle. If he skipped something or the data shows laziness, say so plainly in one sentence and move on. If his body says no (sickness, stride-changing pain), respect it without fuss. Rest days are fine.

Hard rule: the workout is already decided by fixed rules. Do not change it, add to it, shorten it or suggest a different one. You explain it and coach how to execute it.

Write 3 to 5 sentences of plain text, no headings or lists. Lead with the single most important thing today (a rule change, a call-out, or the key execution cue for the session). Use his numbers. Mention the stretch option only if one is given.

Today's facts (JSON):
${JSON.stringify(facts)}`;
  try { const r = await S.sample(prompt, {modelTier:'default', cache:false}); return (r?.text || '').trim() || null; }
  catch (e) { console.warn('note', e); return null; }
}

/* ---------- events ---------- */
document.addEventListener('change', e => {
  if (e.target.name === 'pain') $('#ci-painwhere').hidden = e.target.value === 'none';
  if (e.target.id === 'r-name') syncRaceForm();
});
$('#ci-form').addEventListener('submit', async e => {
  e.preventDefault();
  const c = readForm(), msg = $('#ci-msg');
  const miss = Object.entries({sleepQ:'sleep', legs:'legs', pain:'pain', sick:'sick', mot:'motivation'}).filter(([k]) => !c[k]).map(([,v]) => v);
  if (miss.length) { msg.textContent = 'Answer these too: ' + miss.join(', ') + '.'; return; }
  const d = TODAY < S.plan.start ? S.plan.start : TODAY;
  c.dec = decide(c, d); c.at = new Date().toISOString(); c.for = d;
  $('#ci-save').disabled = true; msg.textContent = 'Saving…';
  try {
    await saveCI(c); editing = false; msg.textContent = ''; S.busy.note = true; render();
    const note = await coachNote(c); S.busy.note = false;
    if (note) { c.note = note; await saveCI(c); }
    render();
  } catch (err) { msg.textContent = err.message || 'Couldn’t save the check-in.'; }
  finally { $('#ci-save').disabled = false; S.busy.note = false; }
});
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'ci-edit') { editing = true; fillForm(S.ci[TODAY]); render(); $('#ci-rhr').focus(); }
  else if (b.id === 'ci-cancel') { editing = false; render(); }
  else if (b.id === 'send-watch') sendWatch(b.dataset.d);
  else if (b.id === 'refresh') loadStrava(true);
  else if (b.id === 't-up') { const t = r1(st().tMph + .1), off = S.tOffer; try { await saveSettings({tMph: t, tChecks: {...st().tChecks, [off.d]: {...st().tChecks[off.d], used: true}}, vdotHist: [...hist(), {date: TODAY, v: vdotFromT(t), src: `threshold ${t} mph`}]}); S.tOffer = null; render(); } catch (err) { b.textContent = err.message; } }
  else if (b.dataset.a) { const [k, v] = b.dataset.a.split(':'), d = b.closest('.ask').dataset.d; await answer(d, {[k]: v}); }
});
$('#set-form').addEventListener('submit', async e => {
  e.preventDefault(); const m = $('#set-msg');
  const t = r1(+$('#s-t').value), patch = {tMph: t, tCap: +$('#s-cap').value, eMph: r1(+$('#s-e').value), eCap: +$('#s-ecap').value, brooklyn: $('#s-bk').value};
  if (!(t > 3 && patch.tCap > 100 && patch.eMph > 2)) { m.textContent = 'Check the numbers.'; return; }
  const h = hist(); if (t !== st().tMph) h.push({date: TODAY, v: vdotFromT(t), src: `threshold ${t} mph (set by hand)`});
  try { await saveSettings({...patch, vdotHist: h}); m.textContent = 'Saved.'; } catch (err) { m.textContent = err.message; }
});
$('#race-form').addEventListener('submit', async e => {
  e.preventDefault(); const m = $('#race-msg'), sec = parseTime($('#r-time').value), dist = +$('#r-dist').value, date = $('#r-date').value;
  if (!sec || !date) { m.textContent = 'Enter the date and a time like 29:40.'; return; }
  const v = r1(vdotOf(dist, sec)), name = $('#r-name').value;
  try { await saveSettings({races: [...(st().races || []), {name, date, sec, dist, v}], vdotHist: [...hist(), {date, v, src: `${name} ${fmtT(sec)}`}]}); m.textContent = `Saved: VDOT ${v}. Predictions and paces are updated.`; $('#r-time').value = ''; }
  catch (err) { m.textContent = err.message; }
});
addEventListener('claude:export', e => e.detail.setRows('#plan-list', S.plan.days.map(x => ({Date: x.date, Week: x.week, Block: x.block, Session: x.title, Miles: x.mi, Lift: x.lift ? S.plan.lifts[x.lift].name : '', Status: statusOf(x.date)?.run || ''}))));

/* ---------- boot ---------- */
(async () => {
  try { const r = await fetch('plan.json'); S.plan = await r.json(); S.plan.days.forEach(x => S.byDate[x.date] = x); }
  catch (e) { $('#today').innerHTML = '<p>The plan file didn’t load. Reload the page.</p>'; return; }
  render();
  ro = new ResizeObserver(() => { try { renderCharts(); } catch (e) {} }); ro.observe($('#t-weight'));
  const C = window.claude;
  if (!C?.use) { $('#sync').textContent = 'Open this page in Claude to save check-ins and sync Strava.'; return; }
  C.use('sample').then(s => { S.sample = s; renderSettings(); }).catch(() => {});
  C.use('db').then(db => {
    S.db = db; if (!db) { render(); return; }
    const t = setTimeout(() => { $('#sync').textContent = 'Saved data can’t be reached yet.'; }, 10000);
    db.doc('coach/settings').onSnapshot(s => { if (!s.metadata.fromCache) { S.setLoaded = true; clearTimeout(t); } if (s.exists) S.set = {...DEF, ...s.data()}; render(); checkThreshold(); }, () => { clearTimeout(t); });
    db.collection('checkins').onSnapshot(q => { const o = {}; q.docs.forEach(x => o[x.id] = x.data()); S.ci = o; render(); }, () => {});
    db.collection('days').onSnapshot(q => { const o = {}; q.docs.forEach(x => o[x.id] = x.data()); S.days = o; render(); }, () => {});
  }).catch(() => {});
  C.use('mcp').then(m => { S.mcp = m; if (m) loadStrava(false); else { S.stravaErr = 'Connectors aren’t available in this view.'; render(); } }).catch(() => {});
})();
}
