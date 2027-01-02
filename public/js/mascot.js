// The study buddy on screen: standing by while you study, cheering, and the picker.
import { h, api, act, S, ember, toast } from './lib.js';
import { BUDDIES, buddyOf, buddySvg, say } from './buddies.js';
import { calm, watch, morph } from './motion.js';
export { BUDDIES, say };

export const buddyId = () => buddyOf(S.settings); export const buddyOn = () => S.settings?.buddyOn !== false; export const buddyName = () => BUDDIES[buddyId()].name;
export { calm };
export function mascot(mood, size = 96, id = buddyId()) { return watch(h('span.mascot', { 'aria-hidden': 'true', style: { width: `${size}px`, height: `${Math.round(size * 1.07)}px` }, html: buddySvg(id, mood) })); }
/** The buddy, or the plain flame if it is switched off. */
export const figure = (lit, size, mood = lit ? 'happy' : 'sleepy') => (buddyOn() ? mascot(mood, size) : ember(lit, size));

const COLORS = ['#ff6a2b', '#ffc23d', '#3f7cf0', '#18a877', '#e25bc0'];
/** Bits of confetti flying out of `host`. */
export function burst(host, n, shapes = ['dot', 'bar']) {
  if (calm()) return; const box = h('div.burst', { 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => { const a = Math.random() * Math.PI * 2; const d = 60 + Math.random() * (n > 20 ? 240 : 90); return h(`i.${shapes[i % shapes.length]}`, { style: { '--x': `${Math.cos(a) * d}px`, '--y': `${Math.sin(a) * d - (n > 20 ? 90 : 30)}px`, '--r': `${Math.random() * 720 - 360}deg`, '--c': COLORS[i % COLORS.length], '--t': `${0.7 + Math.random() * 0.7}s` } }); })); host.append(box); setTimeout(() => box.remove(), 1600);
}
/** Stands under the card. Says something now and then, and reacts to every answer. */
export function companion() {
  if (!buddyOn()) return { el: '', ask() {}, react() {}, back() {}, later() {}, show() {} };
  let turn = Math.floor(Math.random() * 9); let timer = null; let until = 0; let now = ''; const who = h('button.mate-who', { type: 'button', 'aria-label': `${buddyName()}, your study buddy`, onclick: () => { until = 0; set('wave', say(buddyId(), 'ask', turn++), 3200); } }); const bubble = h('p.mate-say', { hidden: true }); const el = h('div.mate', {}, who, bubble);
  const set = (mood, text, ms = 0) => { clearTimeout(timer); const m = mascot(mood, 62); who.replaceChildren(m); if (el.isConnected && mood !== now) morph(m); now = mood; bubble.hidden = !text; if (text) { bubble.textContent = text; bubble.classList.remove('pop-in'); void bubble.offsetWidth; bubble.classList.add('pop-in'); } if (ms) { until = Date.now() + ms; timer = setTimeout(() => { if (el.isConnected || el.parentNode) set('idle', ''); }, ms); } };
  set('idle', '');
  return { el, show: (yes) => { el.hidden = !yes; },
    ask: () => { if (Date.now() < until) return; if (turn++ % 3 === 0) set('hope', say(buddyId(), 'ask', turn), 4500); },
    back: (n) => { if (Date.now() < until) { clearTimeout(timer); } set('hope', say(buddyId(), 'repeat', turn++, { n }), 5000); },
    later: () => set('think', 'We’ll come back to that one.', 2200),
    react: (rating) => { const kind = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' }[rating]; set({ 1: 'hope', 2: 'proud', 3: 'cheer', 4: 'party' }[rating], say(buddyId(), kind, turn++), rating === 4 ? 2800 : 2100); if (rating === 3) burst(who, 9); if (rating === 4) { burst(who, 14); burst(document.body, 44, ['dot', 'bar', 'star']); } } };
}
const PARTY = { cinder: ['spark', 60], blaze: ['star', 34], ember: ['heart', 34], ash: ['ring', 14], flint: ['bolt', 40], fiamma: ['rose', 34] };
/** Only ever seen after sharing the app: each buddy has their own number. */
export function thankForSharing() {
  if (document.querySelector('.thanks')) return; const id = buddyId(); if (!buddyOn()) { toast('Thank you for sharing Stoke'); return; } const [shape, n] = PARTY[id]; const before = document.activeElement; const close = () => { el.remove(); removeEventListener('keydown', key, true); before?.focus?.(); }; const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') { e.preventDefault(); go.focus(); } }; const go = h('button.btn.primary', { onclick: close }, 'Back to Stoke');
  const el = h('div.thanks', { class: `t-${id}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Thank you for sharing Stoke' }, !calm() && h('div.show', { 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => h(`i.${shape}`, { style: { '--i': i, '--x': `${Math.random() * 100}%`, '--y': `${Math.random() * 70}%`, '--a': `${(i * 137) % 360}deg`, '--t': `${1.6 + Math.random() * 1.8}s`, '--w': `${Math.random() * 2.4}s`, '--c': COLORS[i % COLORS.length] } }))), id === 'fiamma' && h('div.beam', { 'aria-hidden': 'true' }), h('div.thanks-in', {}, h('div.dance', {}, mascot('share', 190)), h('h1', {}, 'Thank you!'), h('p', {}, say(id, 'share')), go)); addEventListener('keydown', key, true); document.body.append(el); go.focus();
}
/** Six buddies to choose from. `on(id)` runs with each choice. */
export function picker(value, on) {
  const show = h('div.pick-show'); const draw = () => show.replaceChildren(mascot('wave', 128, value), h('div', {}, h('h2', {}, BUDDIES[value].name, ' ', h('small', {}, BUDDIES[value].who)), h('p.bubble', {}, say(value, 'hi')), h('p.muted.small', {}, BUDDIES[value].bio))); draw();
  return h('div.buddies', {}, show, h('div.buddy-grid', { role: 'radiogroup', 'aria-label': 'Study buddy' }, Object.entries(BUDDIES).map(([id, b]) => h('label.buddy', {}, h('input', { type: 'radio', name: 'buddy', value: id, checked: id === value, onchange: () => { value = id; draw(); on(id); } }), mascot('idle', 64, id), h('b', {}, b.name), h('span', {}, b.trait)))));
}
export async function buddyView(root) {
  const save = (o) => api('/settings', { method: 'PUT', body: o }).then((s) => { S.settings = s; }); S.settings = (await api('/home')).settings; const sw = h('input', { type: 'checkbox', checked: buddyOn(), onchange: act(async () => { await save({ buddyOn: sw.checked }); toast(sw.checked ? `${buddyName()} is back` : 'Study buddy switched off'); dispatchEvent(new Event('streak-changed')); }) });
  root.replaceChildren(h('h1', {}, 'Study buddy'), h('section.panel', {}, picker(buddyId(), act(async (id) => { await save({ buddy: id, buddyOn: true }); sw.checked = true; dispatchEvent(new Event('streak-changed')); }))), h('section.panel', {}, h('label.check', {}, sw, 'Show my study buddy'), h('p.muted.small', {}, 'Your buddy stands by while you study, cheers you on, and signs your reminders.'), h('div.row', {}, h('button.btn', { onclick: act(async () => { if (!buddyOn()) await save({ buddyOn: true }); location.hash = '#/'; const { tour } = await import('./guide.js'); setTimeout(() => tour(), 700); }) }, 'Show me around again'))));
}
