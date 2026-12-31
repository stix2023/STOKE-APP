// How big the words on cards are. Kept on this device, because a phone and a laptop need different sizes.
import { h, dialog } from './lib.js';
import { drawCard } from './card.js';
export const size = () => { let n = 0; try { n = +localStorage.getItem('cardsize'); } catch { /* storage off */ } return n >= 80 && n <= 200 ? n : 100; };
/** A slider with a sample card. `on()` runs after each change. */
export function sizer(on = () => {}) {
  const out = h('output', {}, `${size()}%`); const pv = h('div.pv.sizepv', { 'aria-hidden': 'true' }); const draw = () => pv.replaceChildren(drawCard({ question: 'What is an offer?<hr>A clear promise to be bound', css: '.card{font-family:arial,sans-serif;font-size:22px;line-height:1.5;text-align:center}' }, 'question').el); draw();
  const r = h('input', { type: 'range', min: 80, max: 200, step: 10, value: size(), 'aria-label': 'Card text size', oninput: () => { try { localStorage.setItem('cardsize', r.value); } catch { /* storage off */ } out.value = `${r.value}%`; draw(); on(); } });
  return h('div.sizer', {}, h('label.field', {}, h('span', {}, 'Card text size: ', out), r), pv);
}
export const sizeDialog = (on) => dialog('Card text size', (close) => [sizer(on), h('p.muted.small', {}, 'Only changes this device.'), h('div.actions', {}, h('button.btn.primary', { onclick: close }, 'Done'))]);
