'use strict';
/*
 * Training engine v2: one schedule for any host (Claude page, ChatGPT, a script).
 * Pure functions only: no DOM, no clock, no network, no storage.
 * The host passes in everything (asOf date, logs, check-ins, event statuses) and gets back a season.
 * Same inputs, same output, on any host.
 */

/* ---------- dates (UTC, so no host time zone can shift a day) ---------- */
const START = '2026-12-21', WEEKS = 22;
const pad = n => String(n).padStart(2, '0');
const P = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const iso = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const add = (s, n) => iso(P(s) + n * 864e5);
const diff = (a, b) => Math.round((P(b) - P(a)) / 864e5);
const dateOf = (w, i = 0) => add(START, w * 7 + i);
const weekOf = d => Math.floor(diff(START, d) / 7);
const r2 = x => Math.round(x * 100) / 100;
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/* ---------- Daniels ---------- */
const vo2 = v => -4.60 + 0.182258 * v + 0.000104 * v * v;            // v in m/min
const vdotFromT = mph => vo2(mph * 1609.344 / 60) / 0.88;              // threshold ≈ 88% VO2max
const speedAtVO2 = V => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (4.6 + V))) / 0.000208 * 60 / 1609.344;
const iSpeed = tMph => Math.round(speedAtVO2(vdotFromT(tMph)) * 0.97 * 10) / 10; // I ≈ 97% of vVO2max (Daniels tables)

/* ---------- calendar (Bradley's list, Dec 20 2026) ----------
 * entry:  registered | lottery (pending) | won | lost | declined
 * effort: hard | tempo | steady | finish | null (undecided: counted as hard for recovery, flagged)
 * Only registered or won events are prescribed. A pending lottery is shown, never prescribed. */
const EVENTS = [
  { id: 'rosebowl', name: 'Rose Bowl 5K', date: '2027-01-17', dist: 3.1, entry: 'registered', effort: 'hard', verified: true },
  { id: 'corona', name: 'Corona 5000', date: '2027-02-27', dist: 3.1, entry: 'registered', effort: 'hard', A: true, verified: true },
  { id: 'la5k', name: 'LA 5K', date: '2027-03-06', dist: 3.1, entry: 'registered', effort: 'tempo', verified: true },
  { id: 'vhalf', name: 'Virtual NYC Half', date: '2027-03-21', window: ['2027-03-13', '2027-03-21'], dist: 13.1, entry: 'registered', effort: 'finish', verified: false },
  { id: 'cherry', name: 'Cherry Blossom 10 Mile', date: '2027-04-04', dist: 10, entry: 'lottery', effort: null, verified: true },
  { id: 'oc5k', name: 'OC 5K', date: '2027-05-01', dist: 3.1, entry: 'registered', effort: null, verified: false },
  { id: 'brooklyn', name: 'Brooklyn Half', date: '2027-05-22', dist: 13.1, entry: 'lottery', effort: 'hard', A: true, verified: false },
  { id: 'nycm', name: 'NYC Marathon', date: '2027-11-07', dist: 26.2, entry: 'lottery', effort: null, verified: false },
];

/* ---------- block template: goals, not prescriptions ----------
 * goal = weekly miles Bradley is aiming for; long = whole-mile long-run goal.
 * q1 = Tuesday session, q2 = Friday intervals, [reps, minutes on, minutes off, T|I]. */
const TPL = [
  { goal: 17, long: 4, q1: [3, 6, 2, 'T'] },
  { goal: 20, long: 5, q1: [3, 6, 2, 'T'] },
  { goal: 23, long: 5, q1: [3, 7, 2, 'T'] },
  { goal: 20, long: null, q1: [2, 6, 2, 'T'] },              // Rose Bowl Sunday
  { goal: 26, long: 6, q1: [3, 7, 2, 'T'] },
  { goal: 30, long: 6, q1: [3, 7, 2, 'T'] },
  { goal: 30, long: 7, q1: [3, 8, 2, 'T'], q2: [4, 3, 2, 'I'] },
  { goal: 24, long: 5, q1: [3, 6, 2, 'T'], cut: true },
  { goal: 28, long: 8, q1: [2, 10, 3, 'T'], q2: [4, 3, 2, 'I'] },
  { goal: 19, long: null, sunEasy: 3, q1: [3, 2, 2, 'I'] },   // Corona Saturday
  { goal: 26, long: 8, q1: [2, 6, 2, 'T'] },                 // LA 5K Saturday
  { goal: 29, long: 9, q1: [3, 8, 2, 'T'], q2: [5, 3, 2, 'I'] },
  { goal: 30, long: 10, q1: [2, 10, 3, 'T'] },                // virtual half window ends Sunday
  { goal: 25, long: 7, q1: [3, 6, 2, 'T'], cut: true },
  { goal: 31, long: 11, q1: [3, 9, 2, 'T'], q2: [5, 3, 2, 'I'] },  // Cherry Blossom Sunday, if won
  { goal: 32, long: 12, q1: [3, 10, 2, 'T'] },
  { goal: 30, long: 10, q1: [2, 10, 3, 'T'] },                // ordinary week (Santa Ana removed)
  { goal: 33, long: 13, q1: [3, 8, 2, 'T'] },                // Apr 25: the 13
  { goal: 27, long: 8, q1: [3, 6, 2, 'T'] },                 // OC 5K Saturday evening
  { goal: 34, long: 12, q1: [2, 12, 3, 'T'] },
  { goal: 26, long: 9, q1: [2, 8, 2, 'T'] },
  { goal: 20, long: null, q1: [2, 3, 2, 'T'] },              // Brooklyn Saturday, if won
];
/* Template changes driven by lottery outcomes. */
function template(w, ev) {
  const t = { ...TPL[w] };
  const won = id => ['registered', 'won'].includes(ev[id]?.entry);
  if (w === 14 && won('cherry')) { delete t.q2; t.long = null; }                  // the race is Sunday's run
  if (w === 15 && won('cherry')) t.long = 11;
  if (w === 16 && won('cherry')) t.long = 12;
  if (!won('brooklyn')) {                                                      // no race-specific taper
    if (w === 20) Object.assign(t, { goal: 30, long: 10, q1: [3, 8, 2, 'T'] });
    if (w === 21) Object.assign(t, { goal: 26, long: 9, q1: [2, 8, 2, 'T'], cut: true });
  }
  return t;
}

/* ---------- defaults ---------- */
const DEFAULTS = {
  paces: [{ from: START, e: 4.4, t: 5.5, tCap: 158, eCap: 145 }],
  rules: 'athlete',                 // 'athlete' = Bradley's stated rules; 'strict' = Longview v1's
  baseline: { longest30: 3.5, weeks: [7.5, 13.8, 14.15] }, // COROS, Nov 30 – Dec 19
  events: {},                        // overrides by id: { entry, effort, date }
  logs: {},                          // 'YYYY-MM-DD': { runs: [mi, ...], lift: true|false } ; runs: [] = confirmed no run
  checkins: {},                      // 'YYYY-MM-DD': { sick: well|head|fever, pain: none|mild|worsening|stride, legs, sleep, mot }
};
const paceOn = (st, d) => st.paces.filter(p => p.from <= d).sort((a, b) => a.from < b.from ? -1 : 1).at(-1);
const eventsOf = st => Object.fromEntries(EVENTS.map(e => [e.id, { ...e, ...(st.events[e.id] || {}) }]));
const prescribed = e => ['registered', 'won'].includes(e.entry);

/* ---------- sessions ---------- */
function quality(spec, pc) {
  const [n, on, off, k] = spec, sp = k === 'I' ? iSpeed(pc.t) : pc.t, segs = [['Warm up', 12, pc.e]];
  for (let j = 0; j < n; j++) { if (j) segs.push(['Jog', off, pc.e]); segs.push([k === 'T' ? 'Threshold' : 'Interval', on, sp]); }
  segs.push(['Cool down', 10, pc.e]);
  return { type: k === 'T' ? 'Threshold' : 'Intervals', title: `${n} × ${on} min ${k === 'T' ? 'threshold' : 'intervals'} at ${sp} mph`, spec, segs, mi: r2(segs.reduce((a, s) => a + s[1] * s[2] / 60, 0)), cap: k === 'T' ? pc.tCap : null };
}

/* ---------- daily rules ----------
 * Returns how a planned day changes given that morning's check-in. */
function decide(day, c, ctx) {
  const out = { mode: 'plan', notes: [] };
  if (!c) return out;
  const strict = ctx.rules === 'strict';
  if (c.sick === 'fever') return { mode: 'rest', pause: true, notes: ['Fever or chest symptoms: no running, no lifting. Running resumes after a check-in that says well, with a return week.'] };
  if (c.pain === 'worsening' && ctx.worseningRecent) return { mode: 'rest', notes: ['Heel worse than the day before, twice in three days: rest today and get it assessed.'] };
  if (day.type === 'Rest') return out;
  if (c.pain === 'stride') return { mode: 'xt', notes: [`Pain that changes your stride: no running. ${ctx.runMin} min on the bike or Arc Trainer. Lift only what doesn't hurt.`] };
  if (c.pain === 'worsening' || (strict && (c.pain === 'mild' || c.sick === 'head'))) return { mode: 'ease', notes: ['Easy only today, 3 mi at most, no quality. Tell the check-in tomorrow how first steps feel.'] };
  if (day.type === 'Threshold' || day.type === 'Intervals') {
    if (c.legs === 'sore' || (c.legs === 'heavy' && c.sleep === 'bad')) {
      if (!day.moved && ctx.nextIsRest) return { mode: 'swap', notes: ['Sore or heavy legs after a bad night: today rests, the session and its lift move to tomorrow.'] };
      return { mode: 'downgrade', notes: ['Legs say no to the session. Run it as an easy run of the same length. It is not made up later.'] };
    }
  }
  if (c.sick === 'head') out.notes.push('Head cold only: run as planned. If it moves to your chest, the next check-in rests you.');
  if (c.pain === 'mild') out.notes.push('Run with it. If it starts changing your stride, stop and finish the time on the bike.');
  if (c.mot === 'low' && c.legs !== 'sore' && c.pain === 'none' && c.sick === 'well') out.notes.push('Motivation is low and the body is fine. The session stands. Start the first 10 minutes.');
  return out;
}

/* ---------- one week ---------- */
function buildWeek(w, st, ctx) {
  const ev = ctx.ev, t = template(w, ev), pc = paceOn(st, dateOf(w));
  const days = DAY.map((n, i) => ({ d: dateOf(w, i), dow: n, type: i === 2 ? 'Rest' : 'Easy', mi: 0 }));
  const notes = [];
  const allow = ctx.allow, longCap = ctx.longCap, easyCap = ctx.easyCap;
  const races = Object.values(ev).filter(e => weekOf(e.date) === w && e.date <= dateOf(w, 6));
  const hardBefore = Object.values(ev).filter(e => prescribed(e) && ['hard', null].includes(e.effort) && e.date < dateOf(w) && diff(e.date, dateOf(w)) <= 6);

  // events
  for (const e of races) {
    const i = diff(dateOf(w), e.date);
    if (!prescribed(e)) { notes.push(`${e.name} (${e.entry === 'lottery' ? 'lottery pending' : e.entry}): shown, not prescribed.`); continue; }
    if (ctx.mode === 'return') { notes.push(`${e.name}: inside a return week. Decide with the coach whether to start; the plan does not prescribe it.`); continue; }
    if (e.effort === 'finish') {
      const run = Math.min(t.long || 10, Math.floor(ctx.longest30) + 1, longCap);
      Object.assign(days[i], { type: 'Event', title: `${e.name}: run ${run} mi, walk ${r2(e.dist - run)} mi`, mi: run, event: e.id, walk: r2(e.dist - run) });
      if (!e.verified) notes.push(`${e.name}: completion window ${e.window?.join(' to ')} not verified with the organiser.`);
    } else {
      const wu = e.dist <= 3.2 ? 1 : 0;
      Object.assign(days[i], { type: 'Race', title: `${e.name} (${e.effort || 'effort undecided'})`, mi: r2(e.dist + wu), event: e.id, effort: e.effort });
      if (!e.verified) notes.push(`${e.name}: date not verified with the organiser.`);
      if (e.effort === null) notes.push(`${e.name}: effort undecided, counted as hard for recovery.`);
    }
  }
  const raceIdx = days.findIndex(x => x.type === 'Race');
  const raceDay = raceIdx >= 0 ? days[raceIdx] : null, aWeek = raceDay && ev[raceDay.event].A;

  // quality: none in a return week; one session only while rebuilding or in weeks 1-6 (one regular quality per week through January)
  const qOK = !ctx.noQuality;
  if (qOK && t.q1) {
    let qi = 1;
    const ok = i => days[i].type === 'Easy' &&
      hardBefore.every(e => diff(e.date, days[i].d) >= 5) &&
      (!raceDay || raceIdx - i >= 3 || raceIdx < i);
    if (!ok(1)) qi = [3, 4].find(ok) ?? -1;
    if (qi >= 0) { Object.assign(days[qi], quality(t.q1, pc)); days[1].lift = 'A'; if (qi !== 1) notes.push(`Quality moved to ${DAY[qi]}: 5 days after a hard race. Lift A stays Tuesday.`); }
    else { days[1].lift = 'A'; notes.push(raceDay ? `No separate quality: ${raceDay.title.split(' (')[0]} is this week's hard work.` : 'No quality slot this week.'); }
    if (aWeek) days[1].lift = 'Light';
  }
  const q1Tue = days[1].segs !== undefined;
  if (qOK && t.q2 && !raceDay && ctx.mode === 'normal' && q1Tue && days[4].type === 'Easy') Object.assign(days[4], quality(t.q2, pc));
  else if (t.q2 && !q1Tue && qOK) notes.push('Friday intervals dropped: the week\'s session moved off Tuesday.');

  // lift B on Friday, unless a race is the next day, it's an A-race week, or a return week
  if (ctx.mode !== 'return' && !aWeek && !(raceIdx >= 5 && ['hard', null].includes(raceDay.effort)) && !(raceIdx === 5)) { const fi = days[4].type === 'Rest' ? 3 : 4; days[fi].lift = days[fi].lift || 'B'; }
  if (ctx.mode === 'return') days[1].lift = 'Light';

  // A-race shakeout and the day after
  if (aWeek && raceIdx === 5) { Object.assign(days[4], { type: 'Shakeout', title: 'Shakeout 2 mi + 4 strides', mi: 2 }); if (ev[raceDay.event].id === 'brooklyn') Object.assign(days[6], { type: 'Rest', mi: 0 }); }
  if (t.sunEasy && days[6].type === 'Easy') days[6].fixed = Math.min(t.sunEasy, easyCap);

  // long run: whole miles, never past the cap, and no new longest the day after a hard race
  if (t.long && days[6].type === 'Easy' && ctx.mode !== 'return') {
    let L = Math.min(t.long, longCap, ctx.mode === 'normal' ? Infinity : Math.max(3, Math.floor(allow * 0.4)));
    const hardSat = raceDay && raceIdx === 5 && ['hard', null].includes(raceDay.effort);
    if (hardSat) { const keep = Math.floor(ctx.longest30); if (L > keep) { notes.push(`Sunday long run held at ${keep} mi: no new longest the day after a hard race.`); L = keep; } }
    if (L < t.long) notes.push(`Long run ${L} mi instead of ${t.long}: ${ctx.longWhy}.`);
    Object.assign(days[6], { type: 'Long', mi: L });
  }

  // easy days: whole miles, each ≤ easy cap and < long run; removed miles are dropped, never moved
  const fixed = days.reduce((a, x) => a + (x.type === 'Easy' ? (x.fixed || 0) : x.mi), 0);
  let idx = [0, 3, 4, 5, 1, 6].filter(i => days[i].type === 'Easy' && !days[i].fixed);
  const lg = days[6].type === 'Long' ? days[6].mi : Infinity, cap = Math.max(2, Math.min(easyCap, lg - 1));
  let R = allow - fixed;
  while (idx.length && R / idx.length < 2) { const drop = idx.includes(5) ? 5 : idx.at(-1); Object.assign(days[drop], { type: 'Rest', mi: 0 }); idx = idx.filter(i => i !== drop); }
  const base = idx.length ? Math.min(cap, Math.floor(R / idx.length)) : 0;
  idx.forEach(i => days[i].mi = base); let left = R - base * idx.length;
  for (const i of idx) if (left >= 0.5 && days[i].mi < cap) { days[i].mi++; left--; }
  if (left >= 1) notes.push(`${Math.round(left)} mi left off: easy runs are capped at ${cap} mi this week (no run longer than the tolerated distance).`);
  days.forEach(x => { if (x.type === 'Easy' && x.fixed) x.mi = x.fixed; if (x.type === 'Easy') x.title = `Easy ${x.mi} mi`; if (x.type === 'Long') x.title = `Long ${x.mi} mi`; });

  // daily check-ins: swaps, downgrades, rest, cross-training
  for (let i = 0; i < 7; i++) {
    const day = days[i];
    let c = st.checkins[day.d];
    if (!c) {                                                                  // a fever pause carries forward until a check-in says well
      const last = Object.keys(st.checkins).filter(k => k < day.d && diff(k, day.d) <= 10).sort().at(-1);
      if (last && st.checkins[last].sick === 'fever') c = { sick: 'fever', carried: true };
    }
    if (!c) continue;
    const worse = [1, 2].some(k => st.checkins[add(day.d, -k)]?.pain === 'worsening') && c.pain === 'worsening';
    const dec = decide(day, c, { rules: st.rules, nextIsRest: days[i + 1]?.type === 'Rest', worseningRecent: worse, runMin: Math.round((day.segs ? day.segs.reduce((a, s) => a + s[1], 0) : day.mi * 60 / pc.e)) });
    day.decision = dec;
    if (dec.mode === 'swap') {
      const moved = { ...day, d: days[i + 1].d, dow: days[i + 1].dow, moved: true, decision: undefined };
      days[i + 1] = moved; days[i] = { d: day.d, dow: day.dow, type: 'Rest', mi: 0, decision: dec, title: 'Rest (session moved to tomorrow)' };
      if (days[4].type === 'Intervals' && i + 1 < 4) { Object.assign(days[4], { type: 'Easy', mi: Math.round(days[4].mi), title: `Easy ${Math.round(days[4].mi)} mi + 6 strides`, segs: undefined }); notes.push('Friday intervals became easy + strides: the moved session already sits mid-week.'); }
    } else if (dec.mode === 'downgrade') Object.assign(day, { type: 'Easy', mi: Math.round(day.mi), title: `Easy ${Math.round(day.mi)} mi (session dropped)`, segs: undefined });
    else if (dec.mode === 'ease') Object.assign(day, { type: 'Easy', mi: Math.min(3, Math.round(day.mi)), title: `Easy ${Math.min(3, Math.round(day.mi))} mi`, segs: undefined, lift: undefined });
    else if (dec.mode === 'xt') Object.assign(day, { type: 'Cross-train', mi: 0, title: day.decision.notes[0], segs: undefined });
    else if (dec.mode === 'rest') Object.assign(day, { type: 'Rest', mi: 0, title: 'Rest (symptoms)', segs: undefined, lift: undefined });
  }
  const total = r2(days.reduce((a, x) => a + x.mi, 0));
  return { w, start: dateOf(w), goal: t.goal, allow, mode: ctx.mode, why: ctx.why, total, days, notes };
}

/* ---------- the season: week by week, each week built from what is known about the ones before ---------- */
function season(input) {
  const st = { ...DEFAULTS, ...input, logs: input.logs || {}, checkins: input.checkins || {}, events: input.events || {} };
  const ev = eventsOf(st), asOf = st.asOf, out = [];
  let hist = st.baseline.weeks.map(mi => ({ done: mi, planned: mi, basis: mi, kind: 'pre' }));     // completed weeks, newest last
  let longest = d => {                                                         // longest single run in the 30 days before d
    let m = diff(START, d) <= 30 ? st.baseline.longest30 : 0;
    for (const wk of out) for (const x of wk.days) if (x.d < d && diff(x.d, d) <= 30) m = Math.max(m, x.done ?? 0);
    return m;
  };
  let pause = null;                                                            // { pre } while rebuilding after illness or a gap
  for (let w = 0; w < WEEKS; w++) {
    const t = template(w, ev), L30 = longest(dateOf(w)), prev = hist.at(-1);
    let mode = 'normal', allow, why, longCap, longWhy;
    const peak3 = hist.slice(-3).filter(h => h.kind !== 'gap' && h.kind !== 'sick').map(h => h.basis);
    if (w === 0) { allow = t.goal; why = 'Opening week from a 14.15 mi base.'; }
    else if (prev.kind === 'unknown') { mode = 'hold'; allow = Math.min(t.goal, out[w - 1].allow); why = 'Last week has unconfirmed days. Holding volume until they are confirmed; nothing counts as skipped.'; }
    else if (prev.kind === 'sick') { mode = 'return'; pause = { pre: prev.pre, sick: true, weeks: 0 }; allow = Math.max(6, Math.round(prev.pre * 0.5)); why = `Return week after illness: easy runs only, half of the ${prev.pre} mi before it.`; }
    else if (prev.kind === 'gap') { pause = { pre: prev.pre }; mode = 'rebuild'; allow = Math.min(t.goal, Math.round(prev.pre * 0.75)); why = `Last week was a confirmed zero. Back at 75% of the ${prev.pre} mi before it.`; }
    else if (pause && prev.done < pause.pre * 0.95) { mode = 'rebuild'; allow = Math.min(t.goal, Math.max(6, Math.round(prev.done * 1.25)), pause.pre); why = `Rebuilding: +25% a week toward the ${pause.pre} mi before the break.`; }
    else if (prev.kind === 'hold') { mode = 'hold'; allow = Math.min(t.goal, Math.floor(Math.min(prev.done, prev.planned))); why = prev.holdWhy; }
    else { pause = null; allow = Math.min(t.goal, Math.round(Math.max(...peak3) * 1.16)); why = allow < t.goal ? `Limited to 16% over the recent peak (${Math.max(...peak3)} mi).` : 'On plan.'; }
    if (mode !== 'rebuild' && mode !== 'return') pause = mode === 'normal' ? null : pause;
    const flat = mode === 'hold' || mode === 'rebuild';
    longCap = flat ? Math.floor(L30) : Math.floor(L30) + 1;
    longWhy = flat ? `repeat of the ${Math.floor(L30)} mi already tolerated (${mode})` : `one whole mile past the ${L30} mi longest in 30 days`;
    const easyCap = Math.max(2, Math.floor(L30));
    const noQuality = mode === 'return' || (pause?.sick && pause.weeks < 2);
    if (pause) pause.weeks = (pause.weeks || 0) + 1;
    const wk = buildWeek(w, st, { ev, allow, mode, why, longCap, longWhy, easyCap, longest30: L30, noQuality });

    // what happened that week (projection = as planned)
    const past = asOf && dateOf(w, 6) < asOf;
    let unknown = 0, eased = 0, missed = 0, sick = false, done = 0;
    for (const x of wk.days) {
      const l = st.logs[x.d], c = st.checkins[x.d];
      if (c?.sick === 'fever') sick = true;
      if (x.decision && ['ease', 'xt', 'rest', 'downgrade'].includes(x.decision.mode) && !x.decision.pause) eased++;
      if (!past) { x.done = x.mi; done += x.mi; continue; }
      if (l) { x.done = r2((l.runs || []).reduce((a, b) => a + b, 0)); x.longest = Math.max(0, ...(l.runs || [])); done += x.done; if (x.mi > 0 && x.done === 0) missed++; }
      else if (x.mi > 0) unknown++;
    }
    for (const x of wk.days) if (x.longest !== undefined) x.done = x.longest;           // longest single run, for the 30-day window
    wk.done = r2(done);
    const pre = Math.max(...hist.slice(-3).map(h => h.basis), 0);
    let kind = 'ok', holdWhy = '';
    if (sick) kind = 'sick';
    else if (past && unknown) kind = 'unknown';
    else if (past && done === 0) kind = 'gap';
    else if (past && (eased + missed >= 2 || done < wk.total * 0.85)) { kind = 'hold'; holdWhy = eased + missed >= 2 ? `${eased + missed} days changed or missed last week: holding.` : `Last week reached ${r2(done)} of ${wk.total} mi: holding at what was done.`; }
    wk.kind = past ? kind : 'projection';
    hist.push({ done: wk.done, planned: wk.total, basis: wk.done >= wk.total * 0.97 ? allow : wk.done, kind: kind === 'ok' && !past ? 'ok' : kind, pre, holdWhy });
    out.push(wk);
  }
  return { weeks: out, events: ev };
}

module.exports = { season, decide, quality, iSpeed, vdotFromT, EVENTS, TPL, DEFAULTS, dateOf, add, diff, weekOf, START, WEEKS };
