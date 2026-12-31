// Swiping a card. What each direction does is up to the person (Settings, Swiping).
import { h } from './lib.js';
export const ACTIONS = { again: ['Again', 'See it again soon', 'r1'], hard: ['Hard', 'It was a struggle', 'r2'], good: ['Good', 'I knew it', 'r3'], easy: ['Easy', 'Too easy', 'r4'], skip: ['Next question', 'Come back to this one later', 'plain'], question: ['Question', 'Flip back to the question', 'plain'], answer: ['Answer', 'Show the answer', 'plain'], none: ['Nothing', '', ''] };
export const DIRS = { left: 'Left', right: 'Right', up: 'Up', down: 'Down' };
/** Lets go of `el` as if a spring held it, starting `from` pixels away at `speed` pixels a second. Worked out here because
 *  older Android viewers don't know CSS linear(). The feel follows skydoves' compose-animations, examples 9 and 13. */
const STIFFNESS = 300; const DAMPING = 0.6;
function spring(el, from, speed, at) {
  const w = Math.sqrt(STIFFNESS); const wd = w * Math.sqrt(1 - DAMPING ** 2); const b = (speed + DAMPING * w * from) / wd; const frames = []; const secs = 0.7;
  for (let i = 0; i <= 42; i++) { const t = secs * i / 42; frames.push({ transform: at(i === 42 ? 0 : Math.exp(-DAMPING * w * t) * (from * Math.cos(wd * t) + b * Math.sin(wd * t))) }); } return el.animate(frames, secs * 1000);
}
const EDGE = 24; // leave the edges to the phone's own back gesture
/** `what(dir)` gives the action for a direction, or null; `done(action, dir)` carries it out. */
export function swipe(stage, { what, done, find = (n) => n.classList?.contains('card-host') }) {
  let el = null; let id = null; let x0 = 0, y0 = 0, t0 = 0, d = 0; let dir = null; let held = null; let moves = []; const at = (across) => (v) => (across ? `translateX(${v}px) rotate(${v / 45}deg)` : `translateY(${v}px)`); const tag = h('span.swipe-tag', { 'aria-hidden': 'true' }); const size = () => (dir === 'left' || dir === 'right' ? stage.clientWidth * 0.28 : 110);
  const clear = () => { tag.remove(); stage.classList.remove('swiping'); id = null; dir = null; d = 0; }; const back = () => { if (el) { el.style.transform = ''; const [a, z] = [moves[0], moves[moves.length - 1]]; if (dir && z && !matchMedia('(prefers-reduced-motion: reduce)').matches) held = spring(el, z.v, z.t > a.t && performance.now() - z.t < 80 ? Math.max(-3000, Math.min(3000, (z.v - a.v) / (z.t - a.t) * 1000)) : 0, at(dir === 'left' || dir === 'right')); } clear(); };
  stage.addEventListener('pointerdown', (e) => {
    if (id !== null) { back(); return; } moves = []; if (e.pointerType === 'mouse' || !e.isPrimary || !Object.keys(DIRS).some(what) || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return; const path = e.composedPath(); const host = path.find(find); if (!host) return;
    for (const n of path) { if (n === host) break; if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return; if (/^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(n.tagName)) return; } el = host; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return; const dx = e.clientX - x0, dy = e.clientY - y0; const side = Math.abs(dx) >= Math.abs(dy);
    if (!dir) { if (Math.hypot(dx, dy) < 10) return; const first = side ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; if (String(getSelection() || '') || (!what(first) && !(side ? what('left') || what('right') : what('up') || what('down')))) { id = null; return; } dir = first; if (held) { const m = new DOMMatrix(getComputedStyle(el).transform); held.cancel(); held = null; if (side) x0 -= m.m41; else y0 -= m.m42; } /* caught while springing back */ stage.classList.add('swiping'); stage.append(tag); try { stage.setPointerCapture(id); } catch { /* already gone */ } }
    const across = dir === 'left' || dir === 'right'; const v = across ? dx : dy; dir = across ? (v > 0 ? 'right' : 'left') : v > 0 ? 'down' : 'up'; const a = what(dir); d = a ? Math.abs(v) : 0; const pull = a ? v : v / 6; el.style.transform = at(across)(pull); moves = [...moves.filter((m) => e.timeStamp - m.t < 80), { v: pull, t: e.timeStamp }];
    if (a) { tag.className = `swipe-tag ${ACTIONS[a][2]} from-${dir}`; tag.textContent = ACTIONS[a][0]; tag.style.opacity = Math.min(1, d / size()); } else tag.style.opacity = 0;
  });
  stage.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return; if (!dir) { id = null; return; } const a = what(dir); const speed = d / Math.max(1, e.timeStamp - t0); if (!a || (d < size() && !(speed > 0.6 && d > 50))) return back(); if (a === 'answer' || a === 'question') { back(); done(a, dir); return; }
    const host = el; const go = dir; const across = go === 'left' || go === 'right'; const sign = go === 'right' || go === 'down' ? 1 : -1; const still = matchMedia('(prefers-reduced-motion: reduce)').matches; host.style.transition = still ? '' : 'transform .18s ease-in, opacity .18s'; host.style.transform = across ? `translateX(${sign * 120}%) rotate(${sign * 12}deg)` : `translateY(${sign * 70}%)`; host.style.opacity = 0; if (!still) host.classList.add('leaving'); clear();
    Promise.resolve(done(a, go)).finally(() => { if (host.isConnected && !host.inert && host.style.opacity === '0') { host.classList.remove('leaving'); host.style.transform = ''; host.style.opacity = ''; } });
  });
  stage.addEventListener('pointercancel', (e) => { if (e.pointerId === id) back(); });
}
