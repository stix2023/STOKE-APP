// Swiping a card once its answer is showing: right for Good, left for Again.
import { h } from './lib.js';
const EDGE = 24; // leave the edges to the phone's own back gesture
/** `can()` says whether an answer is wanted now; `done(right)` gives it. */
export function swipe(stage, { can, done }) {
  let el = null; let id = null; let x0 = 0; let y0 = 0; let t0 = 0; let dx = 0; let on = false; const yes = h('span.swipe-tag.yes', { 'aria-hidden': 'true' }, 'Good'); const no = h('span.swipe-tag.no', { 'aria-hidden': 'true' }, 'Again');
  const clear = () => { yes.remove(); no.remove(); stage.classList.remove('swiping'); on = false; id = null; dx = 0; };
  const back = () => { if (el) { el.style.transition = 'transform .2s'; el.style.transform = ''; const e = el; setTimeout(() => { e.style.transition = ''; }, 220); } clear(); };
  stage.addEventListener('pointerdown', (e) => {
    if (id !== null) { back(); return; } if (e.pointerType === 'mouse' || !e.isPrimary || !can() || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return; const path = e.composedPath(); const host = path.find((n) => n.classList?.contains('card-host')); if (!host) return;
    for (const n of path) { if (n === host) break; if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return; if (/^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(n.tagName)) return; } el = host; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return; dx = e.clientX - x0; if (!on) { if (Math.abs(dx) < 10) return; if (Math.abs(e.clientY - y0) > Math.abs(dx) || String(getSelection() || '')) { id = null; return; } on = true; stage.classList.add('swiping'); stage.append(yes, no); try { stage.setPointerCapture(id); } catch { /* already gone */ } }
    el.style.transform = `translateX(${dx}px) rotate(${dx / 45}deg)`; const k = Math.min(1, Math.abs(dx) / (stage.clientWidth * 0.28)); yes.style.opacity = dx > 0 ? k : 0; no.style.opacity = dx < 0 ? k : 0;
  });
  stage.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return; if (!on) { id = null; return; } const speed = Math.abs(dx) / Math.max(1, e.timeStamp - t0); if (!can() || (Math.abs(dx) < stage.clientWidth * 0.28 && !(speed > 0.6 && Math.abs(dx) > 50))) return back();
    const right = dx > 0; const host = el; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; host.style.transition = calm ? '' : 'transform .18s ease-in, opacity .18s'; host.style.transform = `translateX(${right ? 120 : -120}%) rotate(${right ? 12 : -12}deg)`; host.style.opacity = 0; clear(); done(right).finally(() => { if (host.isConnected && host.style.opacity === '0') { host.style.transform = ''; host.style.opacity = ''; } });
  });
  stage.addEventListener('pointercancel', (e) => { if (e.pointerId === id) back(); });
}
