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
 * entry:  registered | lottery (pending) | won | lost | declined | optional (not registered, shown as an option)
 * effort: hard | tempo | steady | finish | null (undecided: counted as hard for recovery, flagged)
 * Only registered or won events are prescribed. A pending lottery is shown, never prescribed. */
const EVENTS = [
  { id: 'rosebowl', name: 'Rose Bowl 5K', date: '2027-01-17', dist: 3.1, entry: 'registered', effort: 'hard', verified: true },
  { id: 'corona', name: 'Corona 5000', date: '2027-02-27', dist: 3.1, entry: 'registered', effort: 'hard', A: true, verified: true },
  { id: 'la5k', name: 'LA 5K', date: '2027-03-06', dist: 3.1, entry: 'registered', effort: 'tempo', verified: true },
  { id: 'vhalf', name: 'Virtual NYC Half', date: '2027-03-21', window: ['2027-03-13', '2027-03-21'], dist: 13.1, entry: 'registered', effort: 'finish', verified: false },
  { id: 'cherry', name: 'Cherry Blossom 10 Mile', date: '2027-04-04', dist: 10, entry: 'lottery', effort: null, verified: true },  // effort follows Brooklyn: see eventsOf
  { id: 'santaana', name: 'Santa Ana 5K', date: '2027-04-17', dist: 3.1, entry: 'optional', effort: null, verified: false },  // optional, not registered: shown only
  { id: 'oc5k', name: 'OC 5K', date: '2027-05-01', dist: 3.1, entry: 'registered', effort: 'hard', verified: false },   // hard if recovered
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
  { goal: 30, long: 10, q1: [2, 10, 3, 'T'] },                // ordinary week (Santa Ana Sat Apr 17 shown as an option)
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
  if (w === 19 && won('cherry') && ['hard', null].includes(ev.cherry.effort)) Object.assign(t, { long: 13, deferred: true });      // the 13 moves to May 9, if recovered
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
  baseline: { longest30: 3.5, weeks: [7.5, 13.8, 14.15], through: '2026-12-19' }, // COROS, Nov 30 – Dec 19
  events: {},                        // overrides by id: { entry, effort, date }
  logs: {},                          // 'YYYY-MM-DD': { runs: [mi, ...], lift: true|false } ; runs: [] = confirmed no run
  checkins: {},                      // 'YYYY-MM-DD': { sick: well|head|fever, pain: none|mild|worsening|stride, legs, sleep, mot }
};
const paceOn = (st, d) => st.paces.filter(p => p.from <= d).sort((a, b) => a.from < b.from ? -1 : 1).at(-1);
const prescribed = e => ['registered', 'won'].includes(e.entry);
/* Cherry Blossom effort, unless the host sets one: steady if Brooklyn is in, undecided while Brooklyn is pending,
 * undecided with racing hard on the table if Brooklyn is out (decided after reviewing recovery and travel). */
function eventsOf(st) {
  const o = Object.fromEntries(EVENTS.map(e => [e.id, { ...e, ...(st.events[e.id] || {}) }]));
  if (!('effort' in (st.events.cherry || {}))) {
    o.cherry.effort = prescribed(o.brooklyn) ? 'steady' : null;
    o.cherry.considerHard = ['lost', 'declined'].includes(o.brooklyn.entry);
  }
  return o;
}

/* ---------- sessions ---------- */
function quality(spec, pc, cdExtra = 0) {
  const [n, on, off, k] = spec, sp = k === 'I' ? iSpeed(pc.t) : pc.t, segs = [['Warm up', 12, pc.e]];
  for (let j = 0; j < n; j++) { if (j) segs.push(['Jog', off, pc.e]); segs.push([k === 'T' ? 'Threshold' : 'Interval', on, sp]); }
  segs.push(['Cool down', 10 + cdExtra, pc.e]);
  return { type: k === 'T' ? 'Threshold' : 'Intervals', title: `${n} × ${on} min ${k === 'T' ? 'threshold' : 'intervals'} at ${sp} mph`, spec, segs, cdExtra, mi: r2(segs.reduce((a, s) => a + s[1] * s[2] / 60, 0)), cap: k === 'T' ? pc.tCap : null };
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
  if (day.gate && (['sore', 'heavy'].includes(c.legs) || c.pain === 'mild' || c.sleep === 'bad')) return { mode: 'gate', notes: ['The morning after the race says not yet: an easy run instead of the long run. It is not made up later.'] };
  if (day.type === 'Race' && day.effort === 'hard' && (c.legs === 'sore' || c.pain === 'mild')) out.notes.push('Not fully recovered: run it controlled, not all out.');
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
const HARD = e => ['hard', null].includes(e.effort);
const isLongEvent = e => e.effort === 'finish' || e.dist >= 10;        // the event is that week's long run

/* Fever pause: from a fever check-in until a check-in that says well. The calendar alone never clears it.
 * Days after asOf's week are projected as if the well check-in arrives; the page says so. */
function pausedOn(st, d) {
  const seen = x => !st.asOf || x <= st.asOf;                                  // a future "well" is a what-if: it cannot clear a pause
  const k = Object.keys(st.checkins).filter(x => x <= d && (st.checkins[x]?.sick === 'fever' || (st.checkins[x]?.sick === 'well' && seen(x)))).sort().at(-1);
  if (!k || st.checkins[k].sick !== 'fever') return false;
  return d <= dateOf(weekOf(st.asOf && add(st.asOf, 1) > k ? add(st.asOf, 1) : k), 6);
}

/* Pain that changed the stride or got worse stays open until a check-in reports pain none or mild. Returns the report date. */
function painOpen(st, d) {
  const k = Object.keys(st.checkins).filter(x => x < d && st.checkins[x]?.pain && (['stride', 'worsening'].includes(st.checkins[x].pain) || !st.asOf || x <= st.asOf)).sort().at(-1);
  return k && ['stride', 'worsening'].includes(st.checkins[k].pain) ? k : null;
}

function buildWeek(w, st, ctx) {
  const ev = ctx.ev, t = template(w, ev), pcOn = i => paceOn(st, days[i].d);   // each workout uses the pace in force on its own date
  const days = DAY.map((n, i) => ({ d: dateOf(w, i), dow: n, type: i === 2 ? 'Rest' : 'Easy', mi: 0 }));
  const notes = [];
  const allow = ctx.allow, longCap = ctx.longCap, easyCap = ctx.easyCap, lim = allow + 0.6;
  const races = Object.values(ev).filter(e => weekOf(e.date) === w);
  const live = Object.values(ev).filter(e => prescribed(e));                 // events that shape spacing, in any week

  // events: placed on their own date, whatever day of the week that is
  for (const e of races) {
    const i = diff(dateOf(w), e.date);
    if (!prescribed(e)) {
      days[i].option = e.id;
if (e.id === 'cherry' && e.entry === 'lottery') notes.push('If you get into Cherry Blossom: steady keeps the 13 on Apr 25; racing it hard moves the 13 to May 9.');
      notes.push(e.entry === 'optional' ? `${e.name} (optional, not registered): shown on ${DAY[i]} as an option. The training week stands unless you register.` : `${e.name} (${e.entry === 'lottery' ? 'lottery pending' : e.entry}): shown, not prescribed.`);
      continue;
    }
    if (ctx.mode === 'return') { days[i].option = e.id; notes.push(`${e.name}: inside a return week. Decide with the coach whether to start; the plan does not prescribe it.`); continue; }
    const pe = painOpen(st, add(e.date, 1)), painBlock = pe && (ctx.painFrom || weekOf(pe) === w) ? pe : null;
    const withhold = ctx.mode === 'history' ? 'recent runs are unconfirmed' : painBlock ? `pain on ${painBlock} has had no all-clear` : null;
    if (withhold) {
      Object.assign(days[i], { type: e.effort === 'finish' ? 'Event' : 'Race', event: e.id, effort: e.effort, mi: 0, optional: true, withheld: withhold, title: `${e.name}: start withheld (${withhold})` });
      notes.push(`${e.name} stays on the calendar, but the start is withheld: ${withhold}. A clean check-in that morning reopens it.`);
      continue;
    }
    if (e.effort === 'finish') {
      const run = Math.min(t.long || 10, ctx.capOn ? ctx.capOn(e.date) : longCap);
      Object.assign(days[i], { type: 'Event', title: `${e.name}: run ${run} mi, walk ${r2(e.dist - run)} mi`, mi: run, event: e.id, walk: r2(e.dist - run) });
      if (!e.verified) notes.push(`${e.name}: completion window ${e.window?.join(' to ')} not verified with the organiser.`);
      if (e.window && (e.date < e.window[0] || e.date > e.window[1])) notes.push(`${e.name}: ${e.date} is outside the window ${e.window.join(' to ')}.`);
    } else {
      const wu = e.dist <= 3.2 ? 1 : 0;
      Object.assign(days[i], { type: 'Race', title: `${e.name} (${e.effort || 'effort undecided'})`, mi: r2(e.dist + wu), event: e.id, effort: e.effort, wu });
      if (!e.verified) notes.push(`${e.name}: date not verified with the organiser.`);
      if (e.id === 'cherry') notes.push(HARD(e) ? 'Cherry Blossom tradeoff: raced hard or left undecided, Apr 25 becomes a 12 and the 13 moves to May 9 if you have recovered. Steady keeps the 13 on Apr 25.' : 'Cherry Blossom run steady: the 13 stays on Apr 25.');
      if (e.id === 'cherry' && e.effort === null) notes.push(e.considerHard ? 'Cherry Blossom: Brooklyn is out, so racing it hard is on the table. Decide after reviewing recovery and travel; until then it counts as hard for recovery.' : 'Cherry Blossom: effort waits on the Brooklyn lottery (steady if Brooklyn is in). Counted as hard for recovery until then.');
      else if (e.effort === null) notes.push(`${e.name}: effort undecided, counted as hard for recovery.`);
      if (e.id === 'oc5k' && e.effort === 'hard') notes.push('OC 5K: race it hard if the morning check-in says recovered.');
    }
    if (i === 2) { days[3] = { ...days[3], type: 'Rest', mi: 0 }; notes.push(`${e.name} lands on the rest day: Thursday rests instead.`); }
  }
  const raceIdx = days.findIndex(x => x.type === 'Race' && !x.optional);
  const evIdx = days.findIndex(x => x.event);
  const raceDay = raceIdx >= 0 ? days[raceIdx] : null, aWeek = raceDay && ev[raceDay.event].A;
  const longHere = days.find(x => x.event && isLongEvent(ev[x.event]));

  // the day after a long event is a short recovery run, also across a week boundary
  for (let i = 0; i < 7; i++) {
    const before = live.find(e => isLongEvent(e) && ctx.mode !== 'return' && diff(e.date, days[i].d) === 1);
    if (before && days[i].type === 'Easy') { days[i].fixed = Math.min(3, easyCap); days[i].recovery = before.id; }
  }

  // quality: not within 2 days before a race (1 before a run/walk event), not the day after any event, 5 days after a hard one
  const qFits = i => days[i].type === 'Easy' && !days[i].recovery && live.every(e => {
    const g = diff(days[i].d, e.date);                                       // > 0: the event is g days later
    if (g >= 0) return g >= (e.effort === 'finish' ? 2 : 3);
    return -g >= (HARD(e) ? 5 : 2);
  });
  let q1i = -1, q2i = -1;
  if (!ctx.noQuality && t.q1) {
    q1i = qFits(1) ? 1 : [3, 4].find(qFits) ?? -1;
    if (q1i >= 0) { Object.assign(days[q1i], quality(t.q1, pcOn(q1i))); days[1].lift = 'A'; if (q1i !== 1) notes.push(`Quality moved to ${DAY[q1i]}: spacing around a race. Lift A stays Tuesday.`); }
    else { days[1].lift = 'A'; notes.push(raceDay ? `No separate quality: ${raceDay.title.split(' (')[0]} is this week's hard work.` : 'No quality slot this week.'); }
    if (aWeek) days[1].lift = 'Light';
  }
  if (!ctx.noQuality && t.q2 && !raceDay && ctx.mode === 'normal' && q1i === 1 && qFits(4)) { Object.assign(days[4], quality(t.q2, pcOn(4))); q2i = 4; }
  else if (t.q2 && q1i !== 1 && !ctx.noQuality) notes.push('Friday intervals dropped: the week\'s session moved off Tuesday.');

  // lift B on Friday, unless an event is Saturday, a hard or long event is Sunday, it's an A-race week, or a return week
  const evSoon = evIdx === 5 || (evIdx === 6 && (HARD(ev[days[6].event]) || isLongEvent(ev[days[6].event])));
  if (ctx.mode !== 'return' && !aWeek && !evSoon) { const fi = days[4].type === 'Rest' ? 3 : 4; days[fi].lift = days[fi].lift || 'B'; }
  if (ctx.mode === 'return') days[1].lift = 'Light';
  const liftBlocked = i => days[i].event || live.some(e => (isLongEvent(e) || HARD(e)) && ctx.mode !== 'return' && diff(days[i].d, e.date) === 1);
  for (let i = 0; i < 7; i++) if (['A', 'B'].includes(days[i].lift) && liftBlocked(i)) {
    const L = days[i].lift, why = days[i].event ? `${ev[days[i].event].name} is that day` : 'the day before an event';
    delete days[i].lift; notes.push(`Lift ${L} skipped on ${DAY[i]}: ${why}.`);
  }

  // A-race shakeout and the day after
  if (aWeek && raceIdx === 5) { Object.assign(days[4], { type: 'Shakeout', title: 'Shakeout 2 mi + 4 strides', mi: 2 }); if (ev[raceDay.event].id === 'brooklyn') Object.assign(days[6], { type: 'Rest', mi: 0 }); }
  if (t.sunEasy && days[6].type === 'Easy') days[6].fixed = Math.min(t.sunEasy, easyCap);

  // long run: whole miles, never past the cap. A long event this week (or the next morning) is the long run.
  const longTomorrow = live.find(e => isLongEvent(e) && ctx.mode !== 'return' && diff(days[6].d, e.date) === 1);
  if (t.long && (longHere || longTomorrow)) notes.push(`${(longHere ? ev[longHere.event] : longTomorrow).name} is this week's long run: no separate Sunday long run.`);
  else if (t.long && days[6].type === 'Easy' && !days[6].recovery && ctx.mode !== 'return') {
    const L40 = ctx.mode === 'normal' ? Infinity : Math.max(3, Math.floor(allow * 0.4));
    let L = Math.min(t.long, longCap, L40);
    const whyL = L === L40 && L40 < Math.min(t.long, longCap) ? `in a ${ctx.mode} week of ${allow} mi the long run is at most 40% of it` : ctx.longWhy;
    if (ctx.mode === 'history') L = 0;
    if (L < 3) { notes.push(ctx.mode === 'history' ? 'No long run until recent runs are confirmed.' : `No long run: the tolerated distance (${ctx.longest30} mi) is under 3 mi.`); L = 0; }
    else if (L < t.long) notes.push(`Long run ${L} mi instead of ${t.long}: ${whyL}.`);
    // no new longest the day after a hard race, or within a week of a hard race of 10 mi or more; the morning check-in decides
    const after = live.filter(e => HARD(e) && e.date < days[6].d && (diff(e.date, days[6].d) <= 1 || (e.dist >= 10 && diff(e.date, days[6].d) <= 7)));
    if (after.length) {
      const keep = Math.floor(ctx.longest30), e = after.at(-1);
      if (L > keep) { notes.push(`Long run held at ${keep} mi: no new longest within ${e.dist >= 10 ? 'a week' : 'a day'} of a hard ${e.name}.`); L = keep; }
      days[6].gate = e.id;
      notes.push(`Sunday's long run waits on that morning's check-in after ${e.name}: soreness, pain or a bad night makes it an easy run.`);
    }
    if (L >= 3) Object.assign(days[6], { type: 'Long', mi: L }); else delete days[6].gate;
    if (L >= 3 && t.deferred) { days[6].gate = days[6].gate || 'deferred'; notes.push(`This is the ${t.long} that Cherry Blossom moved. It waits on that morning's check-in: soreness, pain or a bad night makes it an easy run.`); }
  }
  if (ctx.painFrom) notes.push(`Pain on ${ctx.painFrom} changed your stride and has had no all-clear: easy running only, no quality, no new longest. A pain-free check-in unlocks the next week.`);

  // fit the fixed sessions inside the allowance: quality goes first, then the long run shrinks, then the event is flagged
  const fixedMi = () => days.reduce((a, x) => a + (x.type === 'Easy' ? (x.fixed || 0) : x.mi), 0);
  const plain = i => { const lift = days[i].lift; days[i] = { d: days[i].d, dow: days[i].dow, type: 'Easy', mi: 0, lift }; };
  for (const i of [q2i, q1i]) if (i >= 0 && fixedMi() > lim) { notes.push(`${days[i].title.replace(/ at [\d.]+ mph/, '')} dropped: it does not fit inside ${allow} mi.`); plain(i); }
  if (days[6].type === 'Long' && fixedMi() > lim) {
    const L = Math.floor(lim - (fixedMi() - days[6].mi));
    if (L >= 3) { notes.push(`Long run cut to ${L} mi to fit inside ${allow} mi.`); days[6].mi = L; }
    else { notes.push(`No long run: ${allow} mi does not leave room for one.`); days[6] = { ...days[6], type: 'Easy', mi: 0, gate: undefined }; }
  }
  for (const x of days.filter(x => x.type === 'Shakeout' || (x.type === 'Easy' && x.fixed))) if (fixedMi() > lim) {
    notes.push(`${x.dow} ${x.type === 'Shakeout' ? 'shakeout' : 'fixed easy run'} released: it does not fit inside ${allow} mi.`);
    Object.assign(x, { type: 'Easy', mi: 0, fixed: undefined, recovery: undefined, title: undefined });
  }
  for (const x of days.filter(x => x.event)) {
    if (fixedMi() <= lim) break;
    const e = ev[x.event], other = fixedMi() - x.mi;
    if (x.type === 'Race' && x.wu && other + e.dist <= lim) { x.mi = e.dist; x.wu = 0; notes.push(`${e.name}: no warm-up mile this week.`); continue; }
    if (x.type === 'Event' && Math.floor(lim - other) >= 1) { const run = Math.floor(lim - other); Object.assign(x, { mi: run, walk: r2(e.dist - run), title: `${e.name}: run ${run} mi, walk ${r2(e.dist - run)} mi` }); notes.push(`${e.name}: run portion cut to ${run} mi to fit inside ${allow} mi.`); continue; }
    Object.assign(x, { mi: 0, optional: true, title: `${e.name}: not in this week's ${allow} mi` });
    notes.push(`${e.name} stays on the calendar but is outside this week's allowance. Start only after a clean check-in, and jog it. Logged miles count.`);
  }

  // easy days: whole miles, each ≤ easy cap and < long run; removed miles are dropped, never moved
  if (days[6].type === 'Long') days.forEach((x, i) => { if (i < 6 && x.type === 'Easy' && x.fixed) x.fixed = Math.max(1, Math.min(x.fixed, days[6].mi - 1)); });
  const fixed = fixedMi();
  let idx = [0, 3, 4, 5, 1, 6].filter(i => days[i].type === 'Easy' && !days[i].fixed);
  const lg = days[6].type === 'Long' ? days[6].mi : longHere ? longHere.mi : Infinity, cap = Math.max(2, Math.min(easyCap, lg - 1));
  let R = allow - fixed;
  while (idx.length && R / idx.length < 2) { const drop = idx.includes(5) ? 5 : idx.at(-1); Object.assign(days[drop], { type: 'Rest', mi: 0 }); idx = idx.filter(i => i !== drop); }
  const base = idx.length ? Math.min(cap, Math.floor(R / idx.length)) : 0;
  idx.forEach(i => days[i].mi = base); let left = R - base * idx.length;
  for (const i of idx) if (left >= 0.5 && days[i].mi < cap) { days[i].mi++; left--; }
  if (left >= 1) notes.push(idx.length ? `${Math.round(left)} mi left off: easy runs are capped at ${cap} mi this week (no run longer than the tolerated distance).` : `${r2(left)} mi unused: too little for a 2 mi easy run.`);
  days.forEach(x => { if (x.type === 'Easy' && x.fixed) x.mi = x.fixed; if (x.type === 'Easy') x.title = `Easy ${x.mi} mi${x.recovery ? ' (recovery)' : ''}`; if (x.type === 'Long') x.title = `Long ${x.mi} mi`; });

  // the days of a return week still inside the first seven days back share what is left of that budget
  if (ctx.window) {
    let left = ctx.window.left;
    for (let i = 0; i <= ctx.window.until && i < 7; i++) if (days[i].mi > 0) {
      if (days[i].mi <= left) { left -= days[i].mi; continue; }
      const m = Math.floor(left);
      if (m >= 2) { Object.assign(days[i], { type: 'Easy', mi: m, title: `Easy ${m} mi` }); left -= m; } else Object.assign(days[i], { type: 'Rest', mi: 0, title: 'Rest (first seven days back from the fever)' });
    }
    notes.push(`Through ${DAY[Math.min(6, ctx.window.until)]}, the first seven days back from the fever stay inside ${ctx.window.budget} mi.`);
  }

  // a week just short of its allowance can borrow up to 3 minutes of Tuesday cool-down (Jan 26: 13 min, 29.83 → 30.05).
  // Planned in advance only: never an end-of-week catch-up, and only actual distance counts.
  const gap = allow - days.reduce((a, x) => a + x.mi, 0), k = Math.ceil(gap / (pcOn(1).e / 60));
  if (ctx.mode === 'normal' && q1i === 1 && gap > 0.05 && k <= 3) Object.assign(days[1], quality(t.q1, pcOn(1), k));

  // one easy run a week outdoors from January (replaces a treadmill run, adds nothing)
  if (dateOf(w, 6) >= '2027-01-01') {
    const oi = [5, 3, 0].find(i => days[i].type === 'Easy' && days[i].mi > 0 && !days[i].recovery);
    if (oi !== undefined) { days[oi].outdoor = true; days[oi].title += ' (outdoor)'; }
  }

  const planned = r2(days.reduce((a, x) => a + x.mi, 0));
  days.forEach(x => { x.plan = x.mi; });

  // daily check-ins: swaps, downgrades, rest, cross-training, post-race gates
  let wasPaused = false, backNote = false, budget = 0, returnStart = null;
  for (let i = 0; i < 7; i++) {
    const day = days[i], pc = pcOn(i);
    const below = m => days[6].type === 'Long' && i !== 6 ? Math.min(m, days[6].mi - 1) : m;   // an easy run stays shorter than the long run; never adds miles
    let c = st.checkins[day.d];
    if (pausedOn(st, day.d)) { c = { ...(c || {}), sick: 'fever', carried: c?.sick !== 'fever' }; wasPaused = true; }
    else if (wasPaused) {                                                         // back from the fever this week: easy only until Monday's return week
      if (!backNote) {
        budget = Math.floor(ctx.returnBudget * (7 - i) / 7); returnStart = day.d;
        notes.push(`Back from the fever on ${day.dow}: easy runs only, 3 mi at most, ${budget} mi at most through Sunday, light lifting. The first seven days back stay inside ${ctx.returnBudget} mi; the return week starts Monday.`); backNote = true;
      }
      if (day.event) Object.assign(day, { mi: 0, optional: true, title: `${ev[day.event].name}: not prescribed straight after a fever` });
      else if (day.mi > 0) {
        const m = below(Math.min(3, Math.floor(day.mi), budget));
        if (m >= 2) { budget -= m; Object.assign(day, { type: 'Easy', mi: m, title: `Easy ${m} mi (back from fever)`, segs: undefined, spec: undefined, gate: undefined }); }
        else Object.assign(day, { type: 'Rest', mi: 0, title: 'Rest (return budget used)', segs: undefined, spec: undefined, gate: undefined });
      }
      if (['A', 'B'].includes(day.lift)) day.lift = 'Light';
    }
    const pk = painOpen(st, day.d);
    if (pk && weekOf(pk) === w && day.segs) { const m = below(Math.max(1, Math.floor(day.mi))); Object.assign(day, { type: 'Easy', mi: m, title: `Easy ${m} mi (session off: pain on ${pk})`, segs: undefined, spec: undefined }); }
    if (pk && weekOf(pk) === w && day.type === 'Long') day.gate = 'pain';
    if (!c) continue;
    const worse = [1, 2].some(k => st.checkins[add(day.d, -k)]?.pain === 'worsening') && c.pain === 'worsening';
    const dec = decide(day, c, { rules: st.rules, nextIsRest: days[i + 1]?.type === 'Rest', worseningRecent: worse, runMin: Math.round((day.segs ? day.segs.reduce((a, s) => a + s[1], 0) : day.mi * 60 / pc.e)) });
    day.decision = dec;
    if (day.mi === 0 && ['ease', 'downgrade', 'gate'].includes(dec.mode)) continue;            // nothing planned: nothing to ease
    if (dec.mode === 'swap') {
      const moved = { ...day, d: days[i + 1].d, dow: days[i + 1].dow, moved: true, decision: undefined };
      if (moved.spec) Object.assign(moved, quality(moved.spec, pcOn(i + 1), moved.cdExtra));     // re-paced for the day it is run
      days[i + 1] = moved; days[i] = { d: day.d, dow: day.dow, type: 'Rest', mi: 0, plan: day.plan, decision: dec, title: 'Rest (session moved to tomorrow)' };
      moved.plan = 0;
      if (days[4].type === 'Intervals' && i + 1 < 4) { const m = Math.max(1, Math.min(Math.floor(days[4].mi), days[6].type === 'Long' ? days[6].mi - 1 : Infinity)); Object.assign(days[4], { type: 'Easy', mi: m, title: `Easy ${m} mi + 6 strides`, segs: undefined }); notes.push('Friday intervals became easy + strides: the moved session already sits mid-week.'); }
    } else if (dec.mode === 'downgrade') { const m = below(Math.max(1, Math.floor(day.mi))); Object.assign(day, { type: 'Easy', mi: m, title: `Easy ${m} mi (session dropped)`, segs: undefined }); }
    else if (dec.mode === 'gate') { const m = Math.max(2, Math.min(easyCap, Math.round(day.mi / 2))); Object.assign(day, { type: 'Easy', mi: m, title: `Easy ${m} mi (long run off after the race)` }); }
    else if (dec.mode === 'ease') { const m = below(Math.min(3, Math.floor(day.mi))); Object.assign(day, { type: 'Easy', mi: m, title: `Easy ${m} mi`, segs: undefined, lift: undefined }); }
    else if (dec.mode === 'xt') Object.assign(day, { type: 'Cross-train', mi: 0, title: day.decision.notes[0], segs: undefined });
    else if (dec.mode === 'rest') Object.assign(day, { type: 'Rest', mi: 0, title: dec.pause ? 'Rest (fever pause until a check-in says well)' : 'Rest (symptoms)', segs: undefined, lift: undefined });
  }
  const total = r2(days.reduce((a, x) => a + x.mi, 0));
  const back = returnStart ? { start: returnStart, used: r2(days.filter(x => x.d >= returnStart).reduce((a, x) => a + x.mi, 0)) } : undefined;
  return { w, start: dateOf(w), goal: t.goal, allow, mode: ctx.mode, why: ctx.why, planned, total, days, notes, back };
}

/* ---------- input checks: an unknown value is dropped with a warning, never guessed ----------
 * A dropped sick value cannot end a fever pause, and a malformed runs list leaves the day unknown. */
const ENUMS = { sick: ['well', 'head', 'fever'], pain: ['none', 'mild', 'worsening', 'stride'], legs: ['normal', 'heavy', 'sore'], sleep: ['good', 'ok', 'bad'], mot: ['low', 'ok', 'high'] };
const ISO = { test: s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(P(s)) === s };   // a real calendar date, so no Feb 30
function clean(input, warn) {
  const checkins = {}, logs = {}, events = {};
  if (input.asOf !== undefined && !ISO.test(input.asOf)) warn.push(`asOf ${input.asOf} is not YYYY-MM-DD.`);
  for (const [d, c] of Object.entries(input.checkins || {})) {
    if (!ISO.test(d)) { warn.push(`Check-in date ${d} is not YYYY-MM-DD: ignored.`); continue; }
    checkins[d] = {};
    for (const [k, v] of Object.entries(c || {})) {
      if (ENUMS[k] && !ENUMS[k].includes(v)) warn.push(`Check-in ${d}: ${k} "${v}" is not one of ${ENUMS[k].join(', ')}. Ignored.`);
      else checkins[d][k] = v;
    }
  }
  for (const [d, l] of Object.entries(input.logs || {})) {
    if (!ISO.test(d)) { warn.push(`Log date ${d} is not YYYY-MM-DD: ignored.`); continue; }
    logs[d] = { ...l };
    if ('runs' in (l || {}) && !(Array.isArray(l.runs) && l.runs.every(x => Number.isFinite(x) && x >= 0))) { warn.push(`Log ${d}: runs must be a list of miles. The day stays unknown.`); delete logs[d].runs; }
  }
  for (const [id, o] of Object.entries(input.events || {})) {
    if (!EVENTS.some(e => e.id === id)) { warn.push(`Event ${id} is not on the calendar: ignored.`); continue; }
    events[id] = { ...o };
    if ('entry' in o && !['registered', 'lottery', 'won', 'lost', 'declined', 'optional'].includes(o.entry)) { warn.push(`Event ${id}: entry "${o.entry}" ignored.`); delete events[id].entry; }
    if ('effort' in o && !['hard', 'tempo', 'steady', 'finish', null].includes(o.effort)) { warn.push(`Event ${id}: effort "${o.effort}" ignored.`); delete events[id].effort; }
    if ('date' in o && !ISO.test(o.date)) { warn.push(`Event ${id}: date "${o.date}" ignored.`); delete events[id].date; }
  }
  const out = { checkins, logs, events };
  if (input.rules !== undefined && !['athlete', 'strict'].includes(input.rules)) { warn.push(`rules "${input.rules}" is not athlete or strict: using athlete.`); out.rules = 'athlete'; }
  if (input.paces !== undefined) {
    const pos = v => Number.isFinite(v) && v > 0;
    const ok = (Array.isArray(input.paces) ? input.paces : []).filter(p => {
      const good = p && ISO.test(p.from) && pos(p.e) && pos(p.t) && pos(p.tCap) && pos(p.eCap) && p.t > p.e && p.t < 15;
      if (!good) warn.push(`Pace ${JSON.stringify(p)} needs a real from date, easy and threshold speeds above zero with threshold faster than easy, and HR caps. Ignored.`);
      return good;
    });
    if (!Array.isArray(input.paces)) warn.push('paces must be a list.');
    if (!ok.some(p => p.from <= START)) { warn.push(`No valid pace covers ${START}: the default paces fill in until this is fixed.`); ok.unshift(DEFAULTS.paces[0]); }
    out.paces = ok;
  }
  return out;
}

/* ---------- the season: week by week, each week built from what is known about the ones before ----------
 * Three volumes per week: planned (as first built), total (after check-ins), done (confirmed logs only).
 * A day counts as done only with a runs array logged on or before asOf; runs: [] confirms zero.
 * A week is final once no planned run is still ahead of asOf. Until then it is a projection and nothing in it counts as done. */
function season(input) {
  const warnings = [];
  const st = { ...DEFAULTS, ...input, ...clean(input, warnings) };
  const ev = eventsOf(st), asOf = st.asOf, out = [];
  let hist = st.baseline.weeks.map(mi => ({ done: mi, planned: mi, basis: mi, kind: 'pre' }));     // completed weeks, newest last
  const single = (wk, x) => x.status === 'done' ? x.longest : x.status === 'unknown' && wk.final ? 0 : x.mi;
  const longest = d => {                                                       // longest single run in the 30 days before d
    let m = diff(START, d) <= 30 ? st.baseline.longest30 : 0;
    for (const wk of out) for (const x of wk.days) if (x.d < d && diff(x.d, d) <= 30) m = Math.max(m, single(wk, x));
    return m;
  };
  const lastRun = d => {                                                       // the latest confirmed run before d (the baseline ends on its own date)
    let m = st.baseline.through || START;
    for (const wk of out) for (const x of wk.days) if (x.d < d && x.status === 'done' && x.done > 0 && x.d > m) m = x.d;
    return m;
  };
  const hypo = asOf ? Object.keys(st.checkins).filter(x => x > asOf).sort()[0] : null;   // check-ins dated after today are what-ifs
  let pause = null;                                                            // { pre } while rebuilding after illness or a gap
  for (let w = 0; w < WEEKS; w++) {
    const t = template(w, ev), L30 = longest(dateOf(w)), prev = hist.at(-1);
    let mode = 'normal', allow, why, longCap, longWhy;
    const peak3 = hist.slice(-3).filter(h => h.kind !== 'gap' && h.kind !== 'sick').map(h => h.basis);
    if (w === 0) { allow = t.goal; why = 'Opening week from a 14.15 mi base.'; }
    else if (prev.kind === 'unknown' && diff(lastRun(dateOf(w)), dateOf(w)) > 14) {
      const lr = lastRun(dateOf(w));
      mode = 'history'; allow = Math.min(t.goal, out[w - 1].allow);
      why = `No run confirmed for ${diff(lr, dateOf(w))} days (the last was ${lr}). Sync or log recent running before the plan progresses: easy running only, no races, until then.`;
    }
    else if (prev.kind === 'unknown') {
      const miss = out.slice(-3).flatMap(wk => wk.days.filter(x => x.status === 'unknown').map(x => x.d));
      mode = 'hold'; allow = Math.min(t.goal, out[w - 1].allow);
      why = `Unconfirmed: ${miss.slice(-6).join(', ')}${miss.length > 6 ? ` and ${miss.length - 6} more` : ''}. Confirm those days; until then volume holds and nothing counts as skipped. Every logged run still counts.`;
    }
    else if (prev.kind === 'sick') { mode = 'return'; pause = { pre: prev.pre, sick: true, weeks: 0 }; allow = Math.max(6, Math.round(prev.pre * 0.5)); why = `Return week after illness: easy runs only, half of the ${prev.pre} mi before it.`; }
    else if (prev.kind === 'gap') { pause = { pre: prev.pre }; mode = 'rebuild'; allow = Math.min(t.goal, Math.max(6, Math.round(prev.pre * 0.75))); why = `Last week was ${prev.done ? `a near-zero ${prev.done} mi` : 'a confirmed zero'}. What happened? If it was travel or a busy week and you feel ready, this restart at 75% of the ${prev.pre} mi before it stands as a ceiling. If it was illness or pain, say so at the check-in: that changes the plan.`; }
    else if (pause && prev.done < pause.pre * 0.95) { mode = 'rebuild'; allow = Math.min(t.goal, Math.max(6, Math.round(prev.done * 1.25)), pause.pre); why = `Rebuilding: +25% a week toward the ${pause.pre} mi before the break.`; }
    else if (prev.kind === 'hold') { mode = 'hold'; allow = Math.min(t.goal, Math.floor(Math.min(prev.done, prev.planned))); why = prev.holdWhy; }
    else { pause = null; allow = Math.min(t.goal, Math.round(Math.max(...peak3) * 1.16)); why = allow < t.goal ? `Limited to 16% over the recent peak (${Math.max(...peak3)} mi).` : 'On plan.'; }
    if (mode !== 'rebuild' && mode !== 'return') pause = mode === 'normal' ? null : pause;
    const flat = mode === 'hold' || mode === 'rebuild' || mode === 'history';
    // long runs and events are capped against the 30 days before their own date, not before Monday
    const Ls = longest(dateOf(w, 6));
    longCap = flat ? Math.floor(Ls) : Math.floor(Ls) + 1;
    longWhy = flat ? `repeat of the ${Math.floor(Ls)} mi already tolerated (${mode})` : `one whole mile past the ${Ls} mi longest in 30 days`;
    const easyCap = Math.max(2, Math.floor(L30));
    // open pain applies to this week and the next one after the report, and to asOf's week; later weeks are previews that assume an all-clear
    const pk = painOpen(st, dateOf(w)), painLim = pk && [dateOf(weekOf(pk) + 1, 6), asOf ? dateOf(weekOf(add(asOf, 1)), 6) : ''].sort().at(-1);
    const painFrom = pk && dateOf(w) <= painLim ? pk : null;
    if (painFrom) longCap = Math.min(longCap, Math.floor(Ls));
    const capOn = d => { const m = longest(d); return flat || painFrom ? Math.floor(m) : Math.floor(m) + 1; };
    const noQuality = mode === 'return' || mode === 'history' || !!painFrom || (pause?.sick && pause.weeks < 2);
    if (pause) pause.weeks = (pause.weeks || 0) + 1;
    const pre0 = Math.max(...hist.slice(-3).map(h => h.basis), 0), returnBudget = mode === 'return' ? allow : Math.max(6, Math.round(pre0 * 0.5));
    const pb = out[w - 1]?.back, window = mode === 'return' && pb && diff(dateOf(w), add(pb.start, 6)) >= 0 ? { until: diff(dateOf(w), add(pb.start, 6)), left: Math.max(0, allow - pb.used), budget: allow } : null;
    const wk = buildWeek(w, st, { ev, allow, mode, why, longCap, longWhy, easyCap, longest30: Ls, capOn, noQuality, painFrom, returnBudget, window });
    const assumes = [];
    if (asOf && dateOf(w) > dateOf(weekOf(add(asOf, 1)), 6)) {
      if (pausedOn(st, asOf)) assumes.push('a check-in that says well');
      if (pk && !painFrom) assumes.push('a pain-free check-in');
    }
    if (assumes.length) { wk.assumes = assumes; wk.notes.unshift(`Preview only: assumes ${assumes.join(' and ')} before this week. Not for the watch until then.`); }
    if (hypo && dateOf(w, 6) >= hypo) { wk.whatIf = true; wk.notes.unshift(`What-if: uses check-ins dated after ${asOf}. Not for the watch.`); }
    wk.sendable = !assumes.length && !wk.whatIf;

    // what happened that week
    let unknown = 0, eased = 0, missed = 0, ahead = 0, sick = false, pain = null, done = 0, proj = 0;
    for (const x of wk.days) {
      const l = st.logs[x.d], c = st.checkins[x.d], seen = asOf && x.d <= asOf;
      if (x.decision?.pause) sick = true;
      if (seen && ['stride', 'worsening'].includes(c?.pain)) pain = c.pain;
      if (x.decision && ['ease', 'xt', 'rest', 'downgrade', 'gate'].includes(x.decision.mode) && !x.decision.pause) eased++;
      if (seen && l && Array.isArray(l.runs)) {                                // a lift-only record says nothing about running
        x.status = 'done'; x.done = r2(l.runs.reduce((a, b) => a + b, 0)); x.longest = Math.max(0, ...l.runs);
        done += x.done; proj += x.done; if (x.mi > 0 && x.done === 0) missed++;
      } else if (x.mi > 0 && asOf && x.d < asOf) { x.status = 'unknown'; unknown++; proj += x.mi; }
      else if (x.mi > 0) { x.status = 'planned'; ahead++; proj += x.mi; }
      else x.status = 'rest';
    }
    const final = !!asOf && ahead === 0;
    wk.final = final; wk.done = r2(done); wk.projected = r2(proj);
    const pre = Math.max(...hist.slice(-3).map(h => h.basis), 0);
    let kind = 'ok', holdWhy = '';
    if (sick) kind = 'sick';
    else if (!final) kind = 'projection';
    else if (unknown) kind = 'unknown';
    else if (done < wk.planned * 0.25) kind = 'gap';
    else if (pain) { kind = 'hold'; holdWhy = `Pain ${pain === 'stride' ? 'changed your stride' : 'got worse'} last week: no build until a week runs clean.`; }
    else if (eased + missed >= 2 || done < wk.planned * 0.85) { kind = 'hold'; holdWhy = eased + missed >= 2 ? `${eased + missed} days changed or missed last week: holding.` : `Last week reached ${r2(done)} of ${wk.planned} mi planned: holding at what was done.`; }
    wk.kind = kind;
    if (final && done > wk.planned * 1.15 && done - wk.planned >= 2) wk.notes.push(`Ran ${r2(done)} mi against ${wk.planned} planned. Extra miles don't raise next week's allowance.`);
    const big = Math.max(0, ...wk.days.filter(x => x.status === 'done').map(x => x.longest));
    if (big > L30 * 1.1 && big >= Math.floor(L30) + 2) wk.notes.push(`A single run of ${big} mi is more than 10% past the ${L30} mi longest in the previous 30 days. That is the spike the BJSM data links to overuse injury; the next long runs still go up one mile at a time.`);
    // the allowance is credited only when the week was not held and what was done matches what the engine asked for
    const vol = final ? r2(done) : r2(proj);
    hist.push({ done: vol, planned: wk.planned, basis: kind !== 'hold' && vol >= wk.total * 0.97 ? allow : vol, kind: kind === 'projection' ? 'ok' : kind, pre, holdWhy });
    out.push(wk);
  }
  if (warnings.length) for (const wk of out) wk.sendable = false;                  // fix the inputs before anything goes to the watch
  for (const wk of out) for (const x of wk.days)
    x.sendable = wk.sendable && x.mi > 0 && !x.optional && !(x.gate && !(asOf && x.d <= asOf && st.checkins[x.d]));
  return { weeks: out, events: ev, warnings };
}

module.exports = { season, buildWeek, eventsOf, template, decide, quality, iSpeed, vdotFromT, EVENTS, TPL, DEFAULTS, dateOf, add, diff, weekOf, START, WEEKS };
