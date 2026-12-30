// Swiping a card. What each direction does is up to the person (Settings, Swiping).
import { h } from './lib.js';
export const ACTIONS = { again: ['Again', 'See it again soon', 'r1'], hard: ['Hard', 'It was a struggle', 'r2'], good: ['Good', 'I knew it', 'r3'], easy: ['Easy', 'Too easy', 'r4'], skip: ['Next question', 'Come back to this one later', 'plain'], question: ['Question', 'Flip back to the question', 'plain'], answer: ['Answer', 'Show the answer', 'plain'], none: ['Nothing', '', ''] };
export const DIRS = { left: 'Left', right: 'Right', up: 'Up', down: 'Down' };
const EDGE = 24; // leave the edges to the phone's own back gesture
/** `what(dir)` gives the action for a direction, or null; `done(action, dir)` carries it out. */
export function swipe(stage, { what, done, find = (n) => n.classList?.contains('card-host') }) {
  let el = null; let id = null; let x0 = 0, y0 = 0, t0 = 0, d = 0; let dir = null; const tag = h('span.swipe-tag', { 'aria-hidden': 'true' }); const size = () => (dir === 'left' || dir === 'right' ? stage.clientWidth * 0.28 : 110);
  const clear = () => { tag.remove(); stage.classList.remove('swiping'); id = null; dir = null; d = 0; }; const back = () => { if (el) { const e = el; e.style.transition = 'transform .2s'; e.style.transform = ''; setTimeout(() => { e.style.transition = ''; }, 220); } clear(); };
  stage.addEventListener('pointerdown', (e) => {
    if (id !== null) { back(); return; } if (e.pointerType === 'mouse' || !e.isPrimary || !Object.keys(DIRS).some(what) || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return; const path = e.composedPath(); const host = path.find(find); if (!host) return;
    for (const n of path) { if (n === host) break; if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return; if (/^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(n.tagName)) return; } el = host; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return; const dx = e.clientX - x0, dy = e.clientY - y0; const side = Math.abs(dx) >= Math.abs(dy);
    if (!dir) { if (Math.hypot(dx, dy) < 10) return; const first = side ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; if (String(getSelection() || '') || (!what(first) && !(side ? what('left') || what('right') : what('up') || what('down')))) { id = null; return; } dir = first; stage.classList.add('swiping'); stage.append(tag); try { stage.setPointerCapture(id); } catch { /* already gone */ } }
    const across = dir === 'left' || dir === 'right'; const v = across ? dx : dy; dir = across ? (v > 0 ? 'right' : 'left') : v > 0 ? 'down' : 'up'; const a = what(dir); d = a ? Math.abs(v) : 0; const pull = a ? v : v / 6; el.style.transform = across ? `translateX(${pull}px) rotate(${pull / 45}deg)` : `translateY(${pull}px)`;
    if (a) { tag.className = `swipe-tag ${ACTIONS[a][2]} from-${dir}`; tag.textContent = ACTIONS[a][0]; tag.style.opacity = Math.min(1, d / size()); } else tag.style.opacity = 0;
  });
  stage.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return; if (!dir) { id = null; return; } const a = what(dir); const speed = d / Math.max(1, e.timeStamp - t0); if (!a || (d < size() && !(speed > 0.6 && d > 50))) return back(); if (a === 'answer' || a === 'question') { back(); done(a, dir); return; }
    const host = el; const go = dir; const across = go === 'left' || go === 'right'; const sign = go === 'right' || go === 'down' ? 1 : -1; const still = matchMedia('(prefers-reduced-motion: reduce)').matches; host.style.transition = still ? '' : 'transform .18s ease-in, opacity .18s'; host.style.transform = across ? `translateX(${sign * 120}%) rotate(${sign * 12}deg)` : `translateY(${sign * 70}%)`; host.style.opacity = 0; clear();
    Promise.resolve(done(a, go)).finally(() => { if (host.isConnected && host.style.opacity === '0') { host.style.transform = ''; host.style.opacity = ''; } });
  });
  stage.addEventListener('pointercancel', (e) => { if (e.pointerId === id) back(); });
}
