// Exam dates, easy days, daily quests, mistakes, and sending or receiving a deck.
import { h, api, act, S, APP, icon, dialog, toast, plural, field, dayDate } from './lib.js';
import { mascot, buddyOn, burst } from './mascot.js';

/* ---- Exams ---- */
export function examDialog(k, done) {
  const t = dayDate(S.streak.today + 1).toISOString().slice(0, 10); const d = h('input', { type: 'date', min: t, value: k.plan?.date || '', required: true });
  dialog('Exam date', (close) => h('form', { onsubmit: act(async (e) => { e.preventDefault(); await api(`/decks/${k.id}/exam`, { method: 'PUT', body: { date: d.value } }); close(); toast('Exam date saved'); done(); }) }, field(`When is your ${k.name.split('::').pop()} exam?`, d), h('p.muted', {}, 'Stoke will give you enough new cards each day to finish in time, and bring every card back once in the last week.'), h('div.actions', {}, k.plan ? h('button.btn.danger', { type: 'button', onclick: act(async () => { await api(`/decks/${k.id}/exam`, { method: 'PUT', body: { date: null } }); close(); toast('Exam removed'); done(); }) }, 'Remove') : h('button.btn', { type: 'button', onclick: close }, 'Cancel'), h('button.btn.primary', {}, 'Save'))));
}
export function examPanel(decks, done) {
  const l = decks.filter((k) => k.plan && k.total).sort((a, b) => a.plan.days - b.plan.days); if (!l.length) return ''; const when = (p) => (p.days === 0 ? 'Today. Good luck!' : p.days === 1 ? 'Tomorrow' : `In ${p.days} days`);
  const line = (k) => { const p = k.plan; const n = k.new + k.learn + k.review; if (p.days === 0) return 'Take a breath. You’ve done the work.'; if (!n) return p.left ? 'Done for today. You’re on track.' : 'Every card is learned. Keep up the reviews.'; return `${plural(n, 'card')} waiting today.${p.need && p.left ? ` You’ll finish in time with ${plural(p.need, 'new card')} a day.` : ''}`; };
  return h('section.exams', {}, l.slice(0, 3).map((k) => { const p = k.plan; const pct = Math.round((p.total - p.left) / p.total * 100); return h('div.panel.exam', {}, h('div.exam-top', {}, h('a', { href: `#/study/${k.id}` }, `${k.name.split('::').pop()} exam`), h('b', {}, when(p)), h('button.icon.sm', { 'aria-label': `Change the ${k.name.split('::').pop()} exam date`, onclick: () => examDialog(k, done) }, icon('gear'))), h('div.goal', { role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Cards learned' }, h('i', { style: { width: `${pct}%` } }), h('span', {}, `${p.total - p.left} of ${p.total} learned`)), h('p.muted.small', {}, line(k))); }));
}

/* ---- Easy days ---- */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; const LEVEL = ['Normal', 'Light', 'Off'];
export function easyPanel() {
  let v = [...(S.settings.easyDays || [0, 0, 0, 0, 0, 0, 0])]; let saved = String(v); const grid = h('div.easy'); const save = h('button.btn.primary', { hidden: true, onclick: act(async () => { S.settings = await api('/settings', { method: 'PUT', body: { easyDays: v } }); saved = String(v); draw(); toast('Saved. Your reviews now go around those days.'); }) }, 'Save');
  const draw = () => { grid.replaceChildren(...DAYS.map((d, i) => h('button.easyd', { type: 'button', class: `e${v[i]}`, 'aria-label': `${d}: ${LEVEL[v[i]]}. Tap to change`, onclick: () => { v[i] = (v[i] + 1) % 3; if (v.every((x) => x === 2)) { v[i] = 0; toast('Keep at least one day for studying'); } draw(); grid.children[i].focus(); } }, h('b', {}, d.slice(0, 3)), h('span', {}, LEVEL[v[i]])))); save.hidden = String(v) === saved; }; draw();
  return h('section.panel', { id: 'easy' }, h('h2', {}, 'Easy days'), h('p.muted', {}, 'Tap a day to make it lighter. Stoke moves reviews to the days around it.'), grid, h('p.muted.small', {}, 'Cards you’re still learning, and very short gaps, can land on any day. Your streak still needs your daily goal.'), h('div.row', {}, save));
}

/* ---- Mistakes and quests ---- */
export const startMistakes = act(async () => { const r = await api('/mistakes', { method: 'POST' }); location.hash = `#/study/${r.id}`; });
export function questPanel(q) {
  if (!q) return ''; const all = q.done === q.list.length; const el = h('section.panel.quests', {}, h('div.quest-top', {}, h('h2', {}, 'Today’s quests'), h('span.muted', {}, `${q.done} of ${q.list.length}`), buddyOn() ? mascot(all ? 'party' : q.done ? 'cheer' : 'hope', 54) : ''), h('ul', {}, q.list.map((x) => { const ok = x.n >= x.of; const go = x.to === 'mistakes' ? h('button.quest', { type: 'button', onclick: startMistakes }, x.text) : h('a.quest', { href: x.to }, x.text); return h('li', { class: ok ? 'met' : '' }, h('span.dot', {}, ok ? icon('check') : ''), h('div', {}, ok || x.to === '#/' ? h('span.quest', {}, x.text) : go, h('div.goal', {}, h('i', { style: { width: `${x.n / x.of * 100}%` } }), h('span', {}, `${x.n} of ${x.of}`)))); })), all && h('p', {}, 'All done. New ones tomorrow.'));
  if (all && localStorage.getItem('quests') !== String(q.day)) { localStorage.setItem('quests', q.day); setTimeout(() => { if (el.isConnected) { burst(document.body, 44, ['dot', 'bar', 'star']); toast('All three quests done!'); } }, 500); } return el;
}

/* ---- Decks to and from friends ---- */
export const sendDeck = async (k) => {
  if (APP) { await api('/phone/share-deck', { body: { id: k.id } }); return; } const r = await fetch(`/api/export/deck/${k.id}`); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That deck couldn’t be sent'); const name = /filename="?([^";]+)/.exec(r.headers.get('content-disposition') || '')?.[1] || 'deck.apkg'; const f = new File([await r.blob()], name, { type: 'application/octet-stream' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: k.name.split('::').pop() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', { href: URL.createObjectURL(f), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); dialog('Send this file', (close) => [h('p', {}, h('b', {}, name), ' is in your downloads. Send it to your friend by email or chat.'), h('p.muted', {}, 'On Android they open it with Stoke. On a computer they choose Import in Stoke. It works in Anki too.'), h('div.actions', {}, h('button.btn.primary', { onclick: close }, 'Done'))]);
};
export async function receivedView(root) {
  const d = await api('/phone/incoming'); root.replaceChildren(h('div.done', {}, buddyOn() ? mascot('wave', 130) : '', h('h1', {}, d.name ? `Add “${d.name}”?` : 'Add this deck?'), h('p', {}, d.cards ? `${plural(d.cards, 'card')}, with no study history. They start as new for you.` : 'It’s an Anki deck. Its cards start as new for you.'), h('p.muted.small', {}, 'Only add decks from people you trust.'), h('div.row.center', {}, h('button.btn', { onclick: act(async () => { await api('/phone/incoming', { method: 'DELETE' }); location.hash = '#/'; }) }, 'No, thanks'), h('button.btn.primary', { onclick: act(async () => { const r = await api('/phone/incoming', { method: 'POST' }); location.hash = '#/'; setTimeout(() => toast(r.cards ? `${plural(r.cards, 'card')} added` : 'You already have these cards'), 500); }) }, 'Add the deck'))));
}
