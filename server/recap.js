// The daily, weekly and monthly review: what was studied, and which cards needed the most tries.
import { all, get, today } from './db.js';
import { plainLabel } from './queue.js';
import { bad } from './notes.js';

const iso = (d) => new Date(d * 864e5); const first = (y, m) => Math.round(Date.UTC(y, m, 1) / 864e5);
/** First and last day of a period, `back` periods ago. Weeks start on Monday. */
export function span(period, back = 0, t = today()) {
  if (period === 'day') return [t - back, t - back]; if (period === 'week') { const mon = t - (iso(t).getUTCDay() + 6) % 7 - back * 7; return [mon, mon + 6]; }
  if (period === 'month') { const d = iso(t); return [first(d.getUTCFullYear(), d.getUTCMonth() - back), first(d.getUTCFullYear(), d.getUTCMonth() - back + 1) - 1]; } throw bad('Choose day, week or month');
}
const sums = (a, b) => { const r = get('SELECT count(*) n, count(DISTINCT cid) cards, count(DISTINCT day) days, sum(rating>1 AND kind<>4) ok, sum(kind<>4) graded, sum(time_ms) ms FROM revlog WHERE imported=0 AND day BETWEEN ? AND ?', a, b); return { reviews: r.n, cards: r.cards, days: r.days, remembered: r.graded ? Math.round(r.ok / r.graded * 100) : null, ms: r.ms || 0 }; };
export function recap(period, back = 0) {
  back = Math.max(0, Math.min(600, back | 0)); const [from, to] = span(period, back); const [pf, pt] = span(period, back + 1);
  // Most repeated first; between equals, the one forgotten more often.
  const top = all('SELECT r.cid, count(*) times, sum(r.rating=1) missed, n.sfld label, n.first, c.did, d.name deck, c.color, c.suspended FROM revlog r JOIN cards c ON c.id=r.cid JOIN notes n ON n.id=c.nid LEFT JOIN decks d ON d.id=CASE WHEN c.odid THEN c.odid ELSE c.did END WHERE r.imported=0 AND r.day BETWEEN ? AND ? GROUP BY r.cid HAVING count(*)>1 ORDER BY times DESC, missed DESC, r.cid LIMIT 5', from, to)
    .map((r) => ({ cid: r.cid, times: r.times, missed: r.missed, label: plainLabel(r.label || r.first) || 'Card', deck: r.deck?.split('::').pop() || '' }));
  return { period, back, from, to, today: today(), ...sums(from, to), before: sums(pf, pt), top, streakDays: get('SELECT count(*) c FROM streak_days WHERE day BETWEEN ? AND ?', from, to).c };
}
