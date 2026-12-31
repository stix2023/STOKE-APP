// One sitting with a deck: what was answered, how far along it is, and the summary at the end.
import { h, api, act, S, plural, duration } from './lib.js';
import { figure } from './mascot.js'; import { gained } from './awards.js';

let cur = null; const GAP = 30 * 60000;
const fresh = (did) => ({ did, at: Date.now(), log: [], skip: [], peak: 0, ended: false });
/** Leaving for a few minutes, say to edit a card, doesn't start over. */
export function session(did) { if (cur?.did !== did || Date.now() - cur.at > GAP) cur = fresh(did); return cur; }
export function answered(s, card, rating, ms) { s.at = Date.now(); s.log.push({ cid: card.id, label: card.label, rating, ms: Math.min(ms, (card.maxAnswerSecs || 60) * 1000), preview: !!card.preview }); }
export function undone(s, cid) { const i = s.log.findLastIndex ? s.log.findLastIndex((x) => x.cid === cid) : s.log.map((x) => x.cid).lastIndexOf(cid); if (i >= 0) s.log.splice(i, 1); s.ended = false; }
/** Share of the sitting that is done, 0 to 1. Cards still being learned come back, so they count as half done. */
export function progress(s, left) { if (s.ended) { Object.assign(s, fresh(s.did)); } s.peak = Math.max(s.peak, left); return s.peak ? 1 - left / s.peak : 0; }

export const buzz = (kind) => { if (S.settings?.haptics === false) return; try { navigator.vibrate?.({ tick: 12, again: [18, 40, 18], win: [20, 60, 20, 60, 70] }[kind]); } catch { /* not supported */ } };

function verdict(pct, n) {
  if (pct === null) return ['Practice done', 'These answers don’t change when your cards come back.'];
  if (n < 5) return ['Finished for now', 'Short sessions count too.'];
  if (pct === 100) return ['Perfect session', 'You remembered every single one.'];
  if (pct >= 80) return ['Nicely done', 'Most of it stuck. That’s right where you want to be.'];
  if (pct >= 60) return ['Good work', 'The ones you missed will come back sooner.'];
  return ['That was a tough one', 'Forgetting is how Stoke learns what to show you. Tomorrow will be easier.'];
}
export function summarise(log) {
  const real = log.filter((x) => !x.preview); const ok = real.filter((x) => x.rating > 1).length; const missed = new Map();
  for (const x of log) if (x.rating === 1) { const m = missed.get(x.cid) || { cid: x.cid, label: x.label, n: 0 }; m.n++; missed.set(x.cid, m); }
  return { cards: new Set(log.map((x) => x.cid)).size, answers: log.length, pct: real.length ? Math.round(ok / real.length * 100) : null, ms: log.reduce((a, x) => a + x.ms, 0), missed: [...missed.values()].sort((a, b) => b.n - a.n) };
}
export function summary(s, { did, filtered, note, dueTomorrow, streak }) {
  const r = summarise(s.log); const [title, line] = verdict(r.pct, r.answers); const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const seen = s.ended; s.ended = !note;
  const count = (v, unit = '') => { const el = h('strong', {}, `${v}${unit}`); if (!calm && !seen && v > 0) { const t0 = performance.now(); const step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 700)); el.textContent = `${Math.round(v * (1 - (1 - k) ** 3))}${unit}`; if (k < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = `${v}${unit}`; }; el.textContent = `0${unit}`; requestAnimationFrame(() => requestAnimationFrame(step)); } return el; };
  const practise = act(async () => { const x = await api(`/custom/${did}`, { body: { kind: 'forgotten', amount: 1 } }); location.hash = `#/study/${x.id}`; });
  return h('div.wrapup', {}, h('div.wrapup-top', {}, figure(true, 124, r.pct === 100 ? 'party' : r.pct !== null && r.pct < 60 ? 'hope' : 'cheer'), h('h1', {}, title), h('p', {}, note || line), gained(r.answers * 10)),
    h('ul.trio', {}, h('li', {}, count(r.cards), h('span', {}, r.cards === 1 ? 'card' : 'cards')), r.pct !== null && h('li', {}, count(r.pct, '%'), h('span', {}, 'remembered')), h('li', {}, h('strong', {}, duration(r.ms)), h('span', {}, 'answering'))),
    r.missed.length ? h('section.hardest', {}, h('h2', {}, r.missed.length === 1 ? 'The one to watch' : 'Hardest this time'), h('ol', {}, r.missed.slice(0, 3).map((m) => h('li', {}, h('span', {}, m.label || 'Card'), h('small', {}, m.n === 1 ? 'missed once' : `missed ${m.n} times`)))), !filtered && h('button.btn.sm', { onclick: practise }, 'Practise what I missed')) : '',
    h('p.ahead', {}, dueTomorrow ? `${plural(dueTomorrow, 'card')} to review tomorrow.` : 'No reviews due tomorrow so far.', streak?.current ? ` Your streak is at ${plural(streak.current, 'day')}.` : ''), h('p.center-link', {}, h('a', { href: '#/recap?p=day' }, 'See today’s review')));
}
