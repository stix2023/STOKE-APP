// XP, levels and badges. Worked out from the study history, so undoing, syncing and restoring stay right by themselves.
// Only what the history can't show later (a perfect quiz, say) is written down, with the day each badge was first earned.
import { all, get, getRaw, setRaw, settings, today, tz } from './db.js';
import { localHM } from './time.js';
import { bad } from './notes.js';
import { streakInfo, deckTree } from './queue.js';

export const XP = { review: 10, quiz: 5, focus: 20, goal: 20 };
const n = (sql, ...p) => get(sql, ...p).c || 0;
const points = (from = -1e9) => { const r = get('SELECT coalesce(sum(kind<5),0) a, coalesce(sum(kind=5),0) b FROM revlog WHERE imported=0 AND day>=?', from); return r.a * XP.review + r.b * XP.quiz + n('SELECT count(*) c FROM focus WHERE completed=1 AND day>=?', from) * XP.focus + n('SELECT count(*) c FROM streak_days WHERE day>=?', from) * XP.goal; };
const start = (level) => 50 * level * (level - 1); // 0, 100, 300, 600, 1000…
export function level(xp) { let l = 1; while (start(l + 1) <= xp) l++; return { level: l, into: xp - start(l), span: start(l + 1) - start(l) }; }
export function score() { if (settings().xpOn === false) return null; const xp = points(); return { xp, today: points(today()), ...level(xp) }; }

const count = (of, have) => ({ of, have });
const BADGES = {
  spark: ['First spark', 'Review your first card', (h) => count(1, h.reviews)], hundred: ['Warming up', 'Answer 100 cards', (h) => count(100, h.reviews)], thousand: ['On fire', 'Answer 1,000 cards', (h) => count(1000, h.reviews)], tenk: ['Unstoppable', 'Answer 10,000 cards', (h) => count(10000, h.reviews)],
  week: ['One week', 'Reach a 7-day streak', (h) => count(7, h.best)], month: ['One month', 'Reach a 30-day streak', (h) => count(30, h.best)], century: ['Triple digits', 'Reach a 100-day streak', (h) => count(100, h.best)],
  learned: ['It’s sticking', 'Have 100 learned cards', (h) => count(100, h.learned)], maker: ['Card maker', 'Have 50 cards', (h) => count(50, h.cards)], focused: ['Deep focus', 'Finish 10 focus sessions', (h) => count(10, h.focus)],
  perfect: ['Full marks', 'Get every question right in a quiz', () => null], early: ['Early bird', 'Study before 7 in the morning', () => null], night: ['Night owl', 'Study after 10 at night', () => null], exam: ['Exam ready', 'Learn every card in a deck before its exam', () => null], comeback: ['Comeback', 'Repair a broken streak', (h) => count(1, h.repairs)],
};
const NOTED = ['perfect'];
/** Badges, with the day each was earned. Once earned, a badge stays. */
export function awards() {
  const t = today(); const was = getRaw('awards') || {}; const got = { ...was.got }; const earn = (id) => { got[id] ??= t; };
  if (!got.early || !got.night) for (const r of all('SELECT id FROM revlog WHERE imported=0 AND id>? ORDER BY id', was.seen || 0)) { const m = localHM(r.id, tz()); if (m >= 240 && m < 420) earn('early'); if (m >= 1320 || m < 240) earn('night'); if (got.early && got.night) break; }
  const seen = get('SELECT coalesce(max(id),0) m FROM revlog WHERE imported=0').m; if (!got.exam && deckTree().decks.some((d) => d.plan && d.plan.total >= 5 && !d.plan.left)) earn('exam');
  const h = { reviews: n('SELECT count(*) c FROM revlog WHERE imported=0'), best: streakInfo().best, learned: n('SELECT count(*) c FROM cards WHERE state=2'), cards: n('SELECT count(*) c FROM cards'), focus: n('SELECT count(*) c FROM focus WHERE completed=1'), repairs: n('SELECT count(*) c FROM streak_repairs') };
  const list = Object.entries(BADGES).map(([id, [name, what, f]]) => { const p = f(h); if (p && p.have >= p.of) earn(id); return { id, name, what, day: got[id] ?? null, ...(p && { of: p.of, have: Math.min(p.of, p.have) }) }; });
  if (seen !== was.seen || Object.keys(got).length !== Object.keys(was.got || {}).length) setRaw('awards', { seen, got }); return { ...score(), badges: list };
}
export function note(id) { if (!NOTED.includes(id)) throw bad('Unknown badge'); const was = getRaw('awards') || {}; if (!was.got?.[id]) setRaw('awards', { ...was, got: { ...was.got, [id]: today() } }); }
