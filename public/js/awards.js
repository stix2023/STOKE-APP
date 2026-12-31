// XP, levels and badges, and winning back a streak.
import { h, api, S, icon, plural, fmtDay, toast } from './lib.js';
import { mascot, buddyOn, burst } from './mascot.js';

const LOOK = { spark: 'spark', hundred: 'decks', thousand: 'star', tenk: 'star', week: 'check', month: 'check', century: 'flag', learned: 'chart', maker: 'plus', focused: 'clock', perfect: 'check', early: 'bell', night: 'clock', exam: 'flag', comeback: 'sync' };
export const xpOn = () => S.settings?.xpOn !== false;
export const gained = (n) => (xpOn() && n > 0 ? h('p.gained', {}, icon('spark'), `+${n.toLocaleString()} XP`) : '');
const bar = (s) => h('div.goal.xpbar', { role: 'progressbar', 'aria-valuenow': s.into, 'aria-valuemin': 0, 'aria-valuemax': s.span, 'aria-label': 'XP to the next level' }, h('i', { style: { width: `${s.into / s.span * 100}%` } }), h('span', {}, `${s.into.toLocaleString()} of ${s.span.toLocaleString()} XP`));
/** One line on the home page. */
export function xpLine(s) { if (!s) return ''; news(s); return h('a.xpline', { href: '#/awards', 'aria-label': `Level ${s.level}, ${s.into} of ${s.span} XP. See your badges` }, h('b', {}, `Level ${s.level}`), bar(s), icon('star')); }
/** Says so once when a level or badge is new on this device. */
async function news(s) {
  const say = []; const fresh = []; const was = +(localStorage.getItem('level') || 0); if (was && s.level > was) say.push(`You reached level ${s.level}!`); localStorage.setItem('level', s.level);
  try { const { badges } = await api('/awards'); const got = badges.filter((b) => b.day != null).map((b) => b.id); const old = JSON.parse(localStorage.getItem('badges') || 'null'); localStorage.setItem('badges', JSON.stringify(got)); if (old) for (const b of badges) if (got.includes(b.id) && !old.includes(b.id)) fresh.push(b.name); if (fresh.length) say.push(fresh.length === 1 ? `New badge: ${fresh[0]}.` : `${fresh.length} new badges: ${fresh.join(', ')}.`); } catch { /* next time */ }
  if (say.length) setTimeout(() => { if (document.querySelector('.tour,.celebrate') || document.body.dataset.view !== 'home') return; burst(document.body, 36, ['dot', 'star']); toast(say.join(' ')); }, 700);
}
export async function awardsView(root) {
  const a = await api('/awards'); const got = a.badges.filter((b) => b.day != null).length; const next = a.badges.filter((b) => b.day == null && b.of).sort((x, y) => y.have / y.of - x.have / x.of)[0];
  root.replaceChildren(h('h1', {}, 'Awards'), a.level ? h('section.panel.levelp', {}, buddyOn() ? mascot('proud', 92) : '', h('div', {}, h('h2', {}, `Level ${a.level}`), bar(a), h('p.muted.small', {}, `${a.xp.toLocaleString()} XP in all, ${a.today.toLocaleString()} today. A card is 10 XP, a quiz or matching answer 5, and your daily goal or a finished focus session 20.`))) : '',
    h('section.panel', {}, h('h2', {}, 'Badges'), h('p.muted', {}, `${got} of ${a.badges.length} earned.${next ? ` Closest: ${next.name}, ${next.have.toLocaleString()} of ${next.of.toLocaleString()}.` : ''}`), h('ul.badges', {}, a.badges.map((b) => h('li', { class: b.day != null ? 'got' : '' }, h('span.medal', { 'aria-hidden': 'true' }, icon(b.day != null ? LOOK[b.id] : 'lock')), h('b', {}, b.name), h('small', {}, b.what), h('small.when', {}, b.day != null ? fmtDay(b.day) : b.of > 1 ? `${b.have.toLocaleString()} of ${b.of.toLocaleString()}` : 'Not yet'))))), h('p.muted.small', {}, 'Only you can see these. Reviews brought over from Anki don’t count.'));
}
/** The chance to win back a streak that just ended. */
export function repairPanel(s) {
  const r = s.repair; if (!r) return ''; const left = Math.max(0, r.need - s.todayCount); const pct = Math.min(100, s.todayCount / r.need * 100);
  return h('section.panel.repair', {}, buddyOn() ? mascot('hope', 72) : icon('sync'), h('div', {}, h('b', {}, `Win back your ${r.n}-day streak`), h('p.muted.small', {}, `Study ${plural(r.need, 'card')} in one day. ${r.last ? 'Today is the last chance.' : 'Today or tomorrow.'} Quizzes and matching count too.`), h('div.goal', { role: 'progressbar', 'aria-valuenow': Math.min(s.todayCount, r.need), 'aria-valuemin': 0, 'aria-valuemax': r.need, 'aria-label': 'Cards towards winning back your streak' }, h('i', { style: { width: `${pct}%` } }), h('span', {}, `${Math.min(s.todayCount, r.need)} of ${r.need}`)), h('span.sr', {}, `${left} to go`)));
}
