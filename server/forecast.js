// What a deck's settings would mean day by day. It plays the scheduler forward on a copy of the cards; nothing is saved.
import { all, get, today, dayOf } from './db.js';
import { inList, chunk } from './notes.js';
import { outcomes, retrievability, NEW, REVIEW } from './sched.js';

const MOST = 700; // more cards than this are sampled, so it stays quick on a phone
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Cards studied on each of the coming days, for one deck and those inside it. */
export function simulate(cards, cfg, days, t = today()) {
  const fresh = cards.filter((c) => c.state === NEW).slice(0, Math.min(cards.length, cfg.newPerDay * days)); const met = cards.filter((c) => c.state !== NEW); const total = fresh.length + met.length; const k = Math.max(1, total / MOST); const every = (l) => (k === 1 ? l : l.filter((_, i) => Math.floor(i / k) !== Math.floor((i - 1) / k)));
  const queue = every(fresh).map((c) => ({ ...c })); const live = every(met).map((c) => ({ ...c, due: c.state === REVIEW ? c.due : t, last: c.last_review ? dayOf(c.last_review) : t })); const rnd = dice(20260101); const out = []; let owedNew = 0; let owedRev = 0; let answers = 0;
  const step = (c, day) => { // one sitting with one card: again and again until it leaves today
    for (let i = 0; i < 12; i++) {
      const p = c.state === REVIEW && c.stability ? retrievability(c.stability, Math.max(0, day - c.last), cfg) : c.state === NEW ? 0.75 : 0.92; const o = outcomes(c, cfg, Math.max(0, day - c.last))[rnd() < p ? 3 : 1]; answers++;
      c.state = o.state; c.step = o.step; c.stability = o.stability; c.difficulty = o.difficulty; c.last = day; c.reps++; if (o.state === REVIEW) { c.ivl = o.ivl; c.due = day + o.ivl; return; } if (o.secs >= 86400) { c.due = day + Math.round(o.secs / 86400); return; }
    } c.due = day + 1;
  };
  for (let d = 0; d < days; d++) {
    const day = t + d; owedRev = Math.min(owedRev, 1) + cfg.reviewsPerDay / k; owedNew = Math.min(owedNew, 1) + cfg.newPerDay / k; let n = 0; const due = live.filter((c) => c.due <= day).sort((a, b) => a.due - b.due);
    for (const c of due) { if (c.state === REVIEW) { if (owedRev < 1) continue; owedRev--; } step(c, day); n++; }
    while (owedNew >= 1 && queue.length) { owedNew--; const c = queue.shift(); c.last = day; step(c, day); live.push(c); n++; } out.push(n * k);
  }
  return { daily: out, answers: answers * k };
}
/** `dids`: every deck that would use these settings. */
export function forecast(dids, cfg, days = 90) {
  const decks = dids.map((id) => get('SELECT id,name FROM decks WHERE id=? AND filtered IS NULL', id)).filter(Boolean).sort((a, b) => a.name.length - b.name.length); const trees = [];
  for (const d of decks) { const up = trees.find((x) => d.name.toLowerCase().startsWith(`${x.name.toLowerCase()}::`)); if (up) up.ids.push(d.id); else trees.push({ name: d.name, ids: [d.id] }); }
  const daily = Array(days).fill(0); let answers = 0; for (const tr of trees) { const cards = chunk(tr.ids).flatMap((c) => all(`SELECT id,state,step,due,ivl,stability,difficulty,reps,last_review FROM cards WHERE suspended=0 AND (CASE WHEN odid THEN odid ELSE did END) IN (${inList(c)}) ORDER BY state=0, due, id`)); const s = simulate(cards, cfg, days); s.daily.forEach((x, i) => { daily[i] += x; }); answers += s.answers; }
  const pace = get('SELECT avg(time_ms) ms, count(*) c FROM (SELECT time_ms FROM revlog WHERE imported=0 AND kind<4 ORDER BY id DESC LIMIT 1000)'); const ms = pace.c >= 20 ? pace.ms : 8000; const sum = daily.reduce((a, b) => a + b, 0); const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length; const month = mean(daily.slice(0, 30));
  return { daily: daily.map((x) => Math.round(x * 10) / 10), perDay: Math.round(month), later: Math.round(mean(daily.slice(60))), minutes: sum ? month * (answers / sum) * ms / 60000 : 0, decks: decks.filter((d) => d.id !== 1 || get('SELECT 1 x FROM cards WHERE did=1')).length };
}
