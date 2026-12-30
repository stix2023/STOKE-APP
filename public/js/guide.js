// A short tour by the study buddy, shown once.
import { h, api, act, S } from './lib.js';
import { mascot, buddyId, buddyName, say, burst } from './mascot.js';

export const NOTEBOOK_STEPS = ['Open your flashcards in NotebookLM, now called Gemini Notebook. A computer is easiest.', 'Choose Download. It saves them as a CSV file.', 'In Stoke, open Import and pick that file.'];
const nav = (k) => () => document.querySelector(`nav a[data-k="${k}"]`);
export function tour() {
  if (document.querySelector('.tour') || !document.querySelector('nav')) return; document.querySelector('.meet')?.remove(); const id = buddyId(); const goal = S.settings.goal; let at = 0; const before = document.activeElement;
  const demo = () => { const c = h('div.demo', {}, h('div.demo-card', {}, h('p', {}, 'Capital of Solomon Islands?'), h('p.demo-a', {}, 'Honiara')), h('div.demo-ans', {}, h('span.r1', {}, 'Again'), h('span.r2', {}, 'Hard'), h('span.r3', {}, 'Good'), h('span.r4', {}, 'Easy'))); return c; };
  const go = (to) => act(async () => { await end(); location.hash = to; });
  const STEPS = [
    { mood: 'wave', text: [say(id, 'hi'), 'Want a quick look around? It takes about a minute.'], next: 'Show me around' },
    { mood: 'idle', target: nav('add'), text: ['This is where you make cards. A question goes on the front, the answer on the back.'] },
    { mood: 'happy', target: nav(''), text: ['Your decks live here. Open one to study it.'] },
    { mood: 'think', extra: demo, text: ['Think of the answer, flip the card, then say how well you knew it. Tricky cards come back sooner.', S.settings.swipe !== false && navigator.maxTouchPoints > 0 && 'You can also swipe the card. Settings lets you choose what each swipe does.'] },
    { mood: 'hope', extra: () => h('ol.steps.small-steps', {}, NOTEBOOK_STEPS.map((x) => h('li', {}, h('p', {}, x)))), text: ['Already have flashcards in NotebookLM? You can bring them here.'] },
    { mood: 'proud', target: () => document.querySelector('.streakchip'), text: [`Study ${goal} card${goal === 1 ? '' : 's'} a day and your streak stays lit. If you miss a day, a freeze can save it.`] },
    { mood: 'cheer', target: nav('stats'), text: ['See what’s sticking here, with a daily, weekly and monthly review.'] },
    { mood: 'party', text: ['That’s everything! You can change me or switch me off in Settings.'], last: true, extra: () => h('div.ways', {}, [['Write my first card', '#/add'], ['Bring cards from NotebookLM', '#/import?from=notebooklm'], ['Make cards from my notes', '#/assistant?tab=cards'], ['Bring my Anki decks', '#/import']].map(([t, to]) => h('button.way', { type: 'button', onclick: go(to) }, h('span', {}, h('b', {}, t))))) },
  ];
  const hole = h('div.hole'); const card = h('div.tour-card'); const el = h('div.tour', { role: 'dialog', 'aria-modal': 'true', 'aria-label': `A tour with ${buddyName()}` }, hole, card);
  const end = async () => { el.remove(); removeEventListener('resize', draw); removeEventListener('keydown', key, true); before?.focus?.(); if (!S.settings.toured) S.settings = await api('/settings', { method: 'PUT', body: { toured: true } }); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); act(end)(); } else if (e.key === 'Tab') { const b = [...card.querySelectorAll('button')]; const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length]?.focus(); } e.stopPropagation(); };
  const draw = () => {
    const s = STEPS[at]; const t = s.target?.(); const r = t?.getBoundingClientRect(); hole.hidden = !r?.width; if (r?.width) Object.assign(hole.style, { left: `${r.x - 6}px`, top: `${r.y - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` }); el.classList.toggle('dim', !r?.width); card.classList.toggle('low', !!r?.width && r.y < innerHeight / 2); card.classList.toggle('high', !!r?.width && r.y >= innerHeight / 2);
    const fwd = h('button.btn.primary', { type: 'button', onclick: act(async () => { if (s.last) return end(); at++; draw(); }) }, s.next || (s.last ? 'Start exploring' : 'Next')); card.replaceChildren(h('div.tour-top', {}, mascot(s.mood, 92), h('div.bubble', { 'aria-live': 'polite' }, s.text.filter(Boolean).map((x) => h('p', {}, x)))), s.extra?.() || '', h('div.tour-foot', {}, s.last ? '' : h('button.link', { type: 'button', onclick: act(end) }, 'Skip'), h('span.tour-n', {}, `${at + 1} of ${STEPS.length}`), at > 0 && h('button.btn', { type: 'button', onclick: () => { at--; draw(); } }, 'Back'), fwd)); fwd.focus({ preventScroll: true }); if (s.last) burst(card, 40, ['dot', 'bar', 'star']);
  };
  addEventListener('resize', draw); addEventListener('keydown', key, true); document.body.append(el); draw();
}
