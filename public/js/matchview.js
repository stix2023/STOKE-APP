// Match the pairs: tap a question and the answer that belongs to it.
import { h, api, act, S, icon } from './lib.js';
import { math } from './card.js';
import { companion, figure, burst } from './mascot.js';
import { celebrate } from './study.js';
import { buzz } from './session.js';
import { gained } from './awards.js';
import { sparks } from './motion.js';

const mix = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clock = (ms) => { const s = ms / 1000; return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
export async function matchView(root, id) {
  const did = Number(id) || null; let gone = false; let tick = null; const { decks } = await api('/home'); const deck = did && decks.find((d) => d.id === did); const name = deck ? deck.name.split('::').pop() : 'All decks'; const stop = () => { clearInterval(tick); document.body.classList.remove('quizzing'); };
  const play = async () => {
    const { rounds } = await api('/match', { body: { did } }); if (gone) return; document.body.classList.add('quizzing'); const total = rounds.flat().length; const slips = new Map(); let at = 0; let done = 0; let t0 = Date.now(); let last = t0; const mate = companion(); const time = h('b'); const fill = h('i', { style: { width: '0%' } }); const stage = h('div.match-stage'); const say = h('p.sr', { 'aria-live': 'polite' });
    root.replaceChildren(h('div.quiz', {}, h('header.study-top', {}, h('a.icon', { href: '#/', 'aria-label': 'Leave the game' }, icon('back')), h('span.deck-title', {}, name), h('div.prog', {}, h('span.track2', {}, fill), time)), h('p.muted.match-how', {}, 'Tap a question, then its answer.'), stage, say, mate.el)); scrollTo(0, 0); clearInterval(tick); const show = () => { time.textContent = clock(Date.now() - t0); }; show(); tick = setInterval(show, 100);
    const round = () => {
      let pick = null; let left = rounds[at].length; const tile = (c, side) => { const b = h(`button.mt.${side}`, { type: 'button', 'aria-pressed': 'false', onclick: () => tap(b) }, h('span', {}, side === 'q' ? c.q : c.a)); math(b); b.card = c; b.side = side; return b; };
      const un = () => { pick?.setAttribute('aria-pressed', 'false'); pick = null; };
      const tap = (b) => {
        if (b.disabled) return; if (pick === b) return un(); if (!pick || pick.side === b.side) { un(); pick = b; b.setAttribute('aria-pressed', 'true'); return; } const a = pick; un(); const q = a.side === 'q' ? a : b;
        if (a.card.cid !== b.card.cid) { slips.set(q.card.cid, q.card); buzz('again'); mate.react(1); say.textContent = 'Not a pair'; for (const x of [a, b]) { x.classList.remove('off'); void x.offsetWidth; x.classList.add('off'); setTimeout(() => x.classList.remove('off'), 450); } return; }
        buzz('tick'); sparks(); say.textContent = 'A pair'; for (const x of [a, b]) { x.disabled = true; x.classList.add('gone'); } left--; done++; fill.style.width = `${done / total * 100}%`; if (done % 3 === 0) mate.react(3); const now = Date.now(); const ms = now - last; last = now; answer(q.card.cid, !slips.has(q.card.cid), ms, !left);
        if (!left && at + 1 < rounds.length) { at++; setTimeout(() => { if (!gone) round(); }, 450); }
      };
      stage.replaceChildren(h('div', {}, mix(rounds[at]).map((c) => tile(c, 'q'))), h('div', {}, mix(rounds[at]).map((c) => tile(c, 'a'))));
    };
    const answer = (cid, right, ms, end) => act(async () => { const over = done === total; const spent = Date.now() - t0; if (over) clearInterval(tick); const x = await api('/quiz/answer', { body: { cid, right, ms } }); if (gone) return; if (x.streak) { S.streak = x.streak; dispatchEvent(new Event('streak-changed')); buzz('win'); const p = Date.now(); clearInterval(tick); await celebrate(x.streak); if (gone) return; t0 += Date.now() - p; last = Date.now(); if (!over) { clearInterval(tick); tick = setInterval(show, 100); } } if (over) setTimeout(() => { if (!gone) finish(spent, total, slips); }, end ? 350 : 0); })();
    round();
  };
  const finish = (ms, total, slips) => {
    stop(); const key = `match:${did || 0}:${total}`; const best = +(localStorage.getItem(key) || 0); const record = !best || ms < best; if (record) localStorage.setItem(key, ms); const clean = !slips.size;
    root.replaceChildren(h('div.ended', {}, h('div.wrapup', {}, h('div.wrapup-top', {}, figure(true, 130, clean ? 'party' : 'cheer'), h('h1', {}, record && best ? 'New best time!' : clean ? 'Not one slip!' : 'All matched'), h('p', {}, `${total} pairs in ${clock(ms)}.${best && !record ? ` Your best is ${clock(best)}.` : ''}`), gained(total * 5)), slips.size ? h('section.hardest', {}, h('h2', {}, 'Worth another look'), h('ul.nb', {}, [...slips.values()].map((c) => { const li = h('li', {}, h('b', {}, c.q), h('span', {}, c.a)); math(li); return li; }))) : ''), h('div.row.center', {}, h('button.btn.primary', { onclick: act(play) }, 'Play again'), h('a.btn', { href: '#/' }, 'Back to decks')))); scrollTo(0, 0); if (clean || (record && best)) burst(document.body, 44, ['dot', 'bar', 'star']);
  };
  try { await play(); } catch (e) { stop(); if (e.status !== 400) throw e; root.replaceChildren(h('div.done', {}, figure(true, 110, 'think'), h('h1', {}, 'Not enough to match yet'), h('p', {}, e.message), h('div.row.center', {}, h('a.btn.primary', { href: '#/' }, 'Back to decks')))); }
  return () => { gone = true; stop(); };
}
