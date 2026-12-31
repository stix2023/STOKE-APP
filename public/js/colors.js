// Colours for decks and cards.
import { h, api, act, dialog, toast } from './lib.js';
export const SWATCHES = [['#ffd9d6', 'Rose'], ['#ffe3c7', 'Peach'], ['#fff1b8', 'Butter'], ['#d5f2dc', 'Mint'], ['#cfeef2', 'Aqua'], ['#d6e4ff', 'Sky'], ['#e6dbff', 'Lilac'], ['#e5484d', 'Red'], ['#f2762e', 'Orange'], ['#1f9d63', 'Green'], ['#2f6fe0', 'Blue'], ['#7b46d1', 'Purple'], ['#22304f', 'Midnight'], ['#111318', 'Black']];
const lum = (c) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** Writing that can be read on this colour. */
export const inkOn = (c) => ((lum(c) + 0.05) / (lum('#16213a') + 0.05) >= 1.05 / (lum(c) + 0.05) ? '#16213a' : '#ffffff');
/** Colours for everything drawn on a tinted card. */
export function tint(el, c) { if (!c) return; const ink = inkOn(c); for (const [k, v] of Object.entries({ '--surface': c, '--ink': ink, '--line': ink === '#ffffff' ? 'rgb(255 255 255/.35)' : 'rgb(22 33 58/.25)', '--link': ink, '--muted': ink, '--tint': ink === '#ffffff' ? 'rgb(255 255 255/.2)' : 'rgb(22 33 58/.1)' })) el.style.setProperty(k, v); }
function choose(label, value, on) {
  const own = h('input', { type: 'color', value: value || '#ffd9d6', 'aria-label': `${label}: your own colour`, oninput: () => pick(own.value) }); const mine = h('label.sw.own', { title: 'Your own colour' }, own); const box = h('div.swatches', { role: 'group', 'aria-label': label }); const pick = (c) => { value = c; on(c); mark(); };
  /* The buttons stay put: taking the colour field out of the page would close its picker. */ const mark = () => { for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String((b.dataset.c || null) === value)); mine.classList.toggle('on', !!value && !SWATCHES.some(([c]) => c === value)); }; value ||= null;
  box.append(h('button.sw.off', { type: 'button', title: 'Normal', 'aria-label': 'Normal', onclick: () => pick(null) }), ...SWATCHES.map(([c, n]) => h('button.sw', { type: 'button', style: { background: c }, 'data-c': c, title: n, 'aria-label': n, onclick: () => pick(c) })), mine); mark(); return h('div.colour', {}, h('b', {}, label), box);
}
const sample = () => { const el = h('div.sample', {}, h('p', {}, 'What is an offer?'), h('hr'), h('p', {}, 'A clear promise to be bound')); return el; };
const paint = (el, c) => { el.removeAttribute('style'); tint(el, c); };
export function deckColours(k, done) {
  const look = { ...k.look }; const s = sample(); const tag = h('span.deckdot'); const name = h('p.sample-name', {}, tag, k.name.split('::').pop()); const show = () => { paint(s, look.card); tag.style.background = look.deck || 'transparent'; tag.hidden = !look.deck; }; show();
  dialog('Colours', (close) => [name, s, choose('Deck', look.deck, (c) => { look.deck = c; show(); }), choose('Cards in this deck', look.card, (c) => { look.card = c; show(); }), h('p.muted.small', {}, 'Decks inside this one use the same colours unless you give them their own.'), h('div.actions', {}, h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.primary', { onclick: act(async () => { await api(`/decks/${k.id}`, { method: 'PATCH', body: { look } }); close(); toast('Colours saved'); done(); }) }, 'Save'))]);
}
export function cardColour(card, done) {
  let c = card.ownColor || null; const s = sample(); paint(s, c || card.color); dialog('Colour of this card', (close) => [s, choose('This card', c, (v) => { c = v; paint(s, v); }), h('p.muted.small', {}, 'To colour every card in a deck, use Colours in the deck’s menu.'), h('div.actions', {}, h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.primary', { onclick: act(async () => { await api('/cards/op', { body: { ids: [card.id], op: 'color', arg: c } }); close(); done(); }) }, 'Save'))]);
}
