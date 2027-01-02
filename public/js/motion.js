// How things move. Three levels, chosen in Settings and kept on this device: full, gentle (soft fades) and off.
// A device that's set to remove animations always wins. Until someone chooses, a phone that can't keep up gets gentle. Nothing here waits: every page and button works straight away.
const still = matchMedia('(prefers-reduced-motion: reduce)'); const root = document.documentElement;
const saved = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const tooSlow = () => !saved('motion') && saved('motion-slow') === '1';
export const chosen = () => { const v = saved('motion'); return ['gentle', 'off', 'full'].includes(v) ? v : tooSlow() ? 'gentle' : 'full'; };
export const deviceStill = () => still.matches;
export const level = () => (still.matches ? 'off' : chosen());
/** True when nothing should fly about: gentle or off. */
export const calm = () => level() !== 'full';
export function setMotion(v) { try { localStorage.setItem('motion', v); } catch { /* storage off */ } show(v); }
function show(v) { if (v === 'full') delete root.dataset.motion; else root.dataset.motion = v; }

const OUT = 'cubic-bezier(.2,.8,.3,1)';
const onScreen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };

/* ---- Can this phone keep up? ---- */
// Counts the pictures drawn in the second after a page opens. Three slow pages in a row settle it; six good ones end the checking.
let poor = 0, good = 0, timing = false;
function time() {
  if (timing || good >= 6 || saved('motion') || document.hidden) return; timing = true; let n = 0; const t0 = performance.now();
  const f = (t) => { if (document.hidden) { timing = false; return; } n++; if (t - t0 < 1000) { requestAnimationFrame(f); return; } timing = false; if (n / (t - t0) * 1000 >= 24) { poor = 0; good++; return; } if (++poor < 3) return; try { localStorage.setItem('motion-slow', '1'); } catch { /* only for now */ } show('gentle'); }; requestAnimationFrame(f);
}
/** The buddies on the page that's leaving hold still, so that the next one opens sooner. */
export const hold = (page) => { for (const m of page.querySelectorAll('.mascot')) m.classList.add('rest'); };

/* ---- Pages ---- */
const TABS = ['', 'add', 'browse', 'focus', 'stats', 'settings']; const BUSY = ['study', 'quiz', 'match'];
let at = -1, step = 0, was = null, deep = 0, fresh = false;
const depth = (k) => (TABS.includes(k) ? 0 : BUSY.includes(k) ? 2 : 1);
/** Which way a page should come in: left, right, up or back. Empty when it's the same page again. */
export function heading(k, path) {
  const n = history.state?.n; const back = Number.isInteger(n) && n < step; fresh = !Number.isInteger(n); step = fresh ? step + 1 : n;
  const d = depth(k), t = TABS.indexOf(k); const from = was; const dir = from === null ? 'first' : from === path ? '' : back || d < deep ? 'back' : !d && !deep ? (t > at ? 'left' : t < at ? 'right' : 'up') : 'up'; was = path; deep = d; at = t; return dir;
}
/** Brings a page in: the page glides, its panels follow one after another, and numbers move on from where they were. */
export function enter(box, k, dir) {
  if (fresh) { fresh = false; history.replaceState({ ...history.state, n: step }, ''); } const kind = level(); if (kind !== 'off' && dir) { const c = `go-${dir}`; box.classList.add(c); box.addEventListener('animationend', (e) => { if (e.target === box) box.classList.remove(c); }); }
  if (kind === 'full' && dir) time(); if (kind === 'full') requestAnimationFrame(() => { if (box.isConnected) fill(box, k, dir); }); // before it's first drawn, but after it can be used
}
function fill(box, k, dir) {
  const study = BUSY.includes(k);
  if (dir && !study) { const all = [...box.querySelectorAll('.hero,.panel,.xpline,.tile,.exam,.viz')].filter((e) => !e.parentElement.closest('.hero,.panel,.viz') && onScreen(e)).slice(0, 8); all.forEach((e, i) => i && e.animate([{ transform: 'translateY(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, delay: i * 28, easing: OUT, fill: 'backwards' })); }
  if (!study) moveOn(box, k); if (k === '' && !hopped) { const m = box.querySelector('.hero .mascot'); if (m) { hopped = true; hopIn(m); } }
}
let hopped = false;
function hopIn(m) {
  m.animate([{ transform: 'translate(-90px,0) scale(1.1,.9)', opacity: 0 }, { transform: 'translate(-60px,-34px) scale(.94,1.08)', opacity: 1, offset: 0.25 }, { transform: 'translate(-36px,0) scale(1.16,.82)', offset: 0.48 }, { transform: 'translate(-12px,-20px) scale(.95,1.07)', offset: 0.7 }, { transform: 'scale(1.14,.84)', offset: 0.88 }, { transform: 'none' }], { duration: 820, easing: 'ease-in-out', fill: 'backwards' });
}

/* ---- Numbers and bars carry on from what was last shown ---- */
const seen = new Map();
const number = (s) => { const n = Number(s.replace(/\D/g, '')); if (/\d/.test(s) && n.toLocaleString() === s) return [n, (v) => Math.round(v).toLocaleString()]; const p = /^(\d+(?:\.\d)?)%$/.exec(s); return p ? [+p[1], (v) => `${v.toFixed(p[1].includes('.') ? 1 : 0)}%`] : null; };
export function countTo(el, from, [to, show]) {
  const end = el.textContent; const t0 = performance.now(); el.textContent = show(from); const tick = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 550)); if (k >= 1 || !el.isConnected) { el.textContent = end; return; } el.textContent = show(from + (to - from) * (1 - (1 - k) ** 3)); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}
function moveOn(box, k) {
  const day = new Date().toDateString(); const old = (key, v) => { const i = `${day}|${k}|${key}`; const o = seen.get(i); seen.set(i, v); return o; };
  box.querySelectorAll('.count strong,.tile>b').forEach((e) => { const n = number(e.textContent); if (!n) return; const o = old(e.nextElementSibling?.textContent || 'n', n[0]) ?? 0; if (o !== n[0] && onScreen(e)) countTo(e, o, n); });
  box.querySelectorAll('.goal>i').forEach((e) => { const w = parseFloat(e.style.width) || 0; const name = e.parentElement.getAttribute('aria-label') || e.closest('li,.exam')?.querySelector('.quest,a')?.textContent || ''; const o = old(`bar ${name}`, w) ?? 0; if (w && o !== w && onScreen(e)) e.animate([{ transform: `scaleX(${o / w})` }, { transform: 'none' }], { duration: 650, delay: 120, easing: OUT, fill: 'backwards' }); });
  box.querySelectorAll('.quests li').forEach((e) => { const met = e.classList.contains('met'); const o = old(`quest ${e.querySelector('.quest')?.textContent}`, met); if (met && o === false && onScreen(e)) setTimeout(() => sparks(e.querySelector('.dot'), 10), 450); });
}

/* ---- The marker behind the menu button you're on ---- */
export function marker(nav) {
  const m = document.createElement('span'); m.className = 'navmark'; m.setAttribute('aria-hidden', 'true'); nav.prepend(m); nav.classList.add('marked'); let now = null; let spots = new Map(); // measured once, and again only if the menu changes size
  const put = (slide) => {
    const a = nav.querySelector('[aria-current]'); const r = spots.get(a); if (!r) { if (!a) { m.style.opacity = 0; now = null; } return; }
    if (now && now.x === r.x && now.w === r.w && now.y === r.y && now.h === r.h) return; const o = now; now = r; Object.assign(m.style, { width: `${r.w}px`, height: `${r.h}px`, transform: `translate(${r.x}px,${r.y}px)`, opacity: 1 });
    if (!slide || calm()) return; if (o) { const l = Math.min(o.x, r.x), w = Math.max(o.x + o.w, r.x + r.w) - l; const at2 = (x, sx, sy = 1) => `translate(${x}px,${r.y + (1 - sy) * r.h / 2}px) scale(${sx},${sy})`; m.animate([{ transform: at2(o.x, o.w / r.w) }, { transform: at2(l + w * 0.14, w * 0.72 / r.w, 0.86), offset: 0.45 }, { transform: at2(r.x, 1) }], { duration: 300, easing: 'cubic-bezier(.4,0,.2,1)' }); }
    a.querySelector('.ic')?.animate([{ transform: 'none' }, { transform: 'translateY(-5px) scale(.94,1.1)', offset: 0.35 }, { transform: 'scale(1.14,.86)', offset: 0.7 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  };
  new ResizeObserver(() => { spots = new Map(nav.offsetWidth ? [...nav.querySelectorAll('a')].map((a) => [a, { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight }]) : []); now = null; put(false); }).observe(nav); return () => put(true);
}

/* ---- Sparks ---- */
let px = 0, py = 0, tapped = 0;
const HOT = ['#ff6a2b', '#ffc23d', '#ff9a1f', '#3f7cf0'];
/** A few sparks from an element, or from where the finger last was. */
export function sparks(from, n = 8) {
  if (calm()) return; let x = px, y = py; if (from instanceof Element) { const r = from.getBoundingClientRect(); x = r.x + r.width / 2; y = r.y + r.height / 2; } else if (Date.now() - tapped > 1500) return;
  const box = document.createElement('div'); box.className = 'sparkle'; box.setAttribute('aria-hidden', 'true'); box.style.transform = `translate(${x}px,${y}px)`; ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(box);
  for (let i = 0; i < n; i++) { const s = document.createElement('i'); const a = 360 / n * i + Math.random() * 16; const d = 26 + Math.random() * 16; s.style.background = HOT[i % HOT.length]; box.append(s); s.animate([{ transform: `rotate(${a}deg) translateX(8px) scaleX(.4)`, opacity: 1 }, { transform: `rotate(${a}deg) translateX(${d * 0.8}px) scaleX(1.3)`, opacity: 1, offset: 0.45 }, { transform: `rotate(${a}deg) translateX(${d}px) scaleX(0)`, opacity: 0 }], { duration: 430, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' }); } setTimeout(() => box.remove(), 480);
}

/* ---- The buddies notice you, and fidget ---- */
// Ones that can't be seen hold still, which saves battery.
const view = typeof IntersectionObserver === 'function' ? new IntersectionObserver((l) => l.forEach((x) => x.target.classList.toggle('rest', !x.isIntersecting))) : null;
export const watch = (el) => { view?.observe(el); return el; };
const around = () => [...document.querySelectorAll('.mascot:not(.rest)')].filter((m) => m.offsetWidth >= 48 && m.isConnected);
const all = (m) => m.querySelector('.all'); const play = (e, k, duration, easing = 'ease-in-out') => e?.animate(k.map((t) => (typeof t === 'string' ? { transform: t } : t)), { duration, easing });
const shoulder = (r, a) => `${r ? 'translate(140px,0) scale(-1,1) ' : ''}translate(28px,98px) rotate(${a}deg) translate(-28px,-98px)`;
/** What each one does when nothing is happening. */
export const HABIT = {
  cinder: (m) => { play(m.querySelector('.e.r'), ['none', 'scaleY(.24)', 'scaleY(.24)', 'none'], 620); play(all(m), ['none', 'rotate(5deg)', 'rotate(5deg)', 'none'], 620); },
  blaze: (m) => { for (const r of [false, true]) play(m.querySelector(r ? '.arm.r' : '.arm.l'), [shoulder(r, 0), shoulder(r, 62), shoulder(r, 44), shoulder(r, 62), shoulder(r, 0)], 1100); play(all(m), ['none', 'scale(1.07,1.04)', 'scale(1.03,1)', 'scale(1.07,1.04)', 'none'], 1100); },
  ember: (m) => play(all(m), ['none', 'rotate(-7deg)', 'rotate(7deg)', 'rotate(-4deg)', 'none'], 1800),
  ash: (m) => play(all(m), ['none', 'translate(-9px,-4px) rotate(-3deg)', 'translate(9px,-7px) rotate(3deg)', 'none'], 2200),
  flint: (m) => play(all(m), ['none', 'translateY(-13px) scale(.96,1.05)', 'scale(1.15,.82)', 'translateY(-8px) scale(.98,1.03)', 'scale(1.1,.88)', 'none'], 900),
  fiamma: (m) => play(all(m), ['none', 'translateY(-10px) scaleX(.1)', 'translateY(-12px) scaleX(-1)', 'translateY(-10px) scaleX(-.1)', 'none'], 950),
};
const RESTFUL = /\bm-(idle|hope|happy|wave|proud)\b/;
function fidget() {
  setTimeout(fidget, 5000 + Math.random() * 5000); if (document.hidden || calm()) return; const l = around().filter((m) => RESTFUL.test(m.firstElementChild?.getAttribute('class')) && onScreen(m)); const m = l[Math.floor(Math.random() * l.length)]; const id = /bd-(\w+)/.exec(m?.firstElementChild.getAttribute('class'))?.[1]; if (id) HABIT[id]?.(m);
}
/** A wobble, for when one is tapped. */
export const jiggle = (m) => play(all(m), ['none', 'scale(1.18,.8)', 'scale(.88,1.14) rotate(-5deg)', 'scale(1.08,.93) rotate(4deg)', 'scale(.97,1.03) rotate(-2deg)', 'none'], 620, 'ease-out');
/** One mood turns into the next with a squash, instead of a jump. */
export const morph = (m) => { if (!calm()) m.animate([{ transform: 'scale(1.14,.82)' }, { transform: 'scale(.95,1.06)', offset: 0.5 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); return m; };
let due = 0, rest = null;
function look() { due = 0; for (const m of around()) { const e = m.querySelector('.look'); if (!e) continue; const r = m.getBoundingClientRect(); const dx = px - (r.x + r.width / 2), dy = py - (r.y + r.height * 0.6); const d = Math.hypot(dx, dy); e.style.transform = d > 320 || d < 1 ? '' : `translate(${(dx / d * 3.4).toFixed(1)}px,${(dy / d * 3).toFixed(1)}px)`; } clearTimeout(rest); rest = setTimeout(() => document.querySelectorAll('.look').forEach((e) => { e.style.transform = ''; }), 1100); }
const point = (e) => { px = e.clientX; py = e.clientY; if (!due && !calm()) due = requestAnimationFrame(look); };
addEventListener('pointerdown', (e) => { tapped = Date.now(); point(e); }, { passive: true, capture: true }); addEventListener('pointermove', point, { passive: true });
addEventListener('click', (e) => { const m = e.target.closest?.('.mascot'); if (!m || m.offsetWidth < 48 || calm()) return; jiggle(m); sparks(null, 7); }, true);
document.addEventListener('visibilitychange', () => root.classList.toggle('away', document.hidden)); setTimeout(fidget, 6000);

/* ---- Windows and menus ---- */
/** Lets something that has just been put away shrink out of sight. It can no longer be touched or found. */
export function shrink(el, gone) { if (calm()) { gone(); return; } for (const e of el.querySelectorAll('[id]')) if (e instanceof HTMLElement) e.removeAttribute('id'); el.setAttribute('aria-hidden', 'true'); el.classList.add('closing'); setTimeout(gone, 130); }
