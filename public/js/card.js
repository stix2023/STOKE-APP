// Draws a card inside its own shadow root, so note-type CSS and imported HTML can't touch the app.
import DOMPurify from '/vendor/dompurify/purify.es.mjs';
import renderMath from '/vendor/katex/contrib/auto-render.mjs';
import { h, api, icon, toast, APP } from './lib.js';
import { tint, inkOn } from './colors.js'; import { size } from './cardsize.js';

const remote = (s) => /^(https?:|data:|blob:|\/)/i.test(s);
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
export const mediaUrl = (n) => (remote(n) ? n : `/media/${encodeURIComponent(dec(n))}`);
const purifier = DOMPurify(window);
purifier.addHook('afterSanitizeAttributes', (n) => {
  if (n.hasAttribute?.('src')) n.setAttribute('src', mediaUrl(n.getAttribute('src'))); if (n.hasAttribute?.('srcset')) n.removeAttribute('srcset');
  if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
});
const OPT = { FORBID_TAGS: ['form', 'input', 'textarea', 'select', 'iframe', 'object', 'embed', 'link', 'meta'], FORCE_BODY: true, ADD_ATTR: ['data-type-answer'] };
export const cleanHtml = (s) => purifier.sanitize(s, OPT);
const cleanCss = (s) => s.replace(/@import[^;]+;?/gi, '').replace(/<\/?style/gi, '').replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (m, q, u) => `url("${mediaUrl(u.trim())}")`);
export const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
export function math(el) { renderMath(el, { throwOnError: false, trust: false, delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }, { left: '[$$]', right: '[/$$]', display: true }, { left: '[$]', right: '[/$]', display: false }] }); }

let player = null; let run = 0;
export function stopSound() { run++; player?.pause(); player = null; window.speechSynthesis?.cancel(); if (talking) { talking = false; hush = api('/phone/speak', { body: { stop: true } }).catch(() => {}); } }
/* Android's page can't talk by itself, so the app does it. */ let talking = false; let hush = null;
async function tell(b, id, loud) { await hush; if (id !== run) return; talking = true; const r = await api('/phone/speak', { body: { text: b.dataset.tts, lang: b.dataset.lang || '' } }).catch(() => null); if (id !== run) return; talking = false; if (loud && !r?.ok) toast('Your phone couldn’t read this aloud. Check Text-to-speech in your phone’s settings.', { error: true }); }
const speak = (b) => new Promise((res) => { if (!window.speechSynthesis) return res(); const u = new SpeechSynthesisUtterance(b.dataset.tts); if (b.dataset.lang) u.lang = b.dataset.lang; u.onend = u.onerror = res; speechSynthesis.speak(u); });
const playOne = (b, id, loud) => { if (b.dataset.tts) return APP ? tell(b, id, loud) : speak(b); return new Promise((res) => { const a = player = new Audio(mediaUrl(b.dataset.src)); a.onended = res; a.onpause = res; a.onerror = () => { if (loud) toast(`Couldn’t play “${b.dataset.src}”. The file may be missing.`, { error: true }); res(); }; a.play().catch(res); }); };
export async function playAll(btns, loud) { stopSound(); const id = run; for (const b of btns) { if (id !== run) return; b.classList.add('on'); await playOne(b, id, loud); b.classList.remove('on'); } }

const BASE = `:host{display:block;contain:paint;border-radius:inherit}*{box-sizing:border-box}.wrap{min-height:inherit;display:flex;border-radius:inherit}.card{flex:1;min-width:0;padding:28px 22px;overflow-wrap:anywhere;color:var(--ink);background:var(--surface);border-radius:inherit}
img,video{max-width:100%;height:auto}hr{border:0;border-top:2px solid var(--line);margin:22px 0}a{color:var(--link)}pre{white-space:pre-wrap;text-align:left}table{margin:auto;border-collapse:collapse}td,th{border:1px solid var(--line);padding:.25em .6em}
.snd{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;width:44px;height:44px;margin:4px;border:0;border-radius:50%;background:var(--tint);color:var(--ink);cursor:pointer}.snd.on{background:var(--flame);color:#2b0f02}.snd:focus-visible{outline:3px solid var(--focus);outline-offset:2px}.snd svg{width:20px;height:20px;fill:currentColor}
.hint summary{cursor:pointer;color:var(--link)}.tpl-error{color:var(--again-ink);font:15px var(--text)}
.type-in{font:inherit;width:min(100%,24em);padding:.45em .7em;text-align:center;color:var(--ink);background:var(--surface);border:2px solid var(--control);border-radius:12px;margin:14px auto;display:block}.type-in:focus{outline:3px solid var(--focus);outline-offset:1px}
.cmp{display:inline-block;margin:10px 0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em;line-height:1.8}.cmp span{padding:.1em 0}.cmp .ok{background:var(--good-tint);color:var(--good-ink)}.cmp .no{background:var(--again-tint);color:var(--again-ink);text-decoration:line-through}.cmp .miss{background:var(--again-tint);color:var(--again-ink);text-decoration:underline}.cmp .lbl{font:13px var(--text);display:block;color:var(--muted)}
.io-box{position:relative;display:inline-block;line-height:0;max-width:100%}.io-shape{position:absolute;background:#ffe08a;border:1.500px solid #4a3a08;line-height:1.200}.io-shape.io-active{background:#ff8a70;border-color:#6b1b07}.io-shape.io-reveal{background:none;border:2px dashed #e2502e}.io-text{background:#fff;color:#111;border:0;padding:2px 4px;font-size:14px}.masks-off .io-inactive{opacity:0}
.io-toggle{font:600 15px var(--text);margin-top:12px;padding:10px 16px;border-radius:99px;border:1px solid var(--control);background:var(--surface);color:var(--ink);cursor:pointer}`;

function occlusions(root) {
  const shapes = [...root.querySelectorAll('.io-shape')]; const img = root.querySelector('#image-occlusion-container img'); if (!shapes.length || !img) return;
  const box = h('div.io-box'); img.replaceWith(box); box.append(img); let hidden = 0;
  for (const s of shapes) {
    const d = s.dataset; if (s.classList.contains('io-inactive') && d.oi !== '1') { s.remove(); continue; } const pc = (v) => `${v * 100}%`;
    if (d.shape === 'polygon') { const p = d.points.trim().split(/\s+/).map((x) => x.split(',').map(Number)); if (p.length < 3 || p.flat().some((x) => !Number.isFinite(x))) { s.remove(); continue; } const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); const l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l, ht = Math.max(...ys) - t; Object.assign(s.style, { left: pc(l), top: pc(t), width: pc(w), height: pc(ht), clipPath: s.classList.contains('io-reveal') ? '' : `polygon(${p.map(([x, y]) => `${pc((x - l) / w)} ${pc((y - t) / ht)}`)})` }); } else Object.assign(s.style, { left: pc(d.left), top: pc(d.top), width: d.shape === 'text' ? '' : pc(d.width), height: d.shape === 'text' ? '' : pc(d.height), borderRadius: d.shape === 'ellipse' ? '50%' : '3px', transform: +d.angle ? `rotate(${+d.angle}deg)` : '', transformOrigin: '0 0' });
    if (d.shape === 'text') { s.className = 'io-text io-shape'; s.textContent = d.text; } else if (s.classList.contains('io-inactive')) hidden++; box.append(s);
  }
  if (hidden) box.after(h('br'), h('button.io-toggle', { onclick: () => box.classList.toggle('masks-off') }, 'Show or hide other boxes'));
}
/** Character comparison for typed answers. */
export function compare(typed, want) {
  const a = [...typed.normalize('NFC').trim()], b = [...want.normalize('NFC').trim()]; const wrap = h('div.cmp'); if (!a.length) { wrap.append(h('span', {}, want)); return wrap; } if (a.join('') === b.join('')) { wrap.append(h('span.ok', {}, `✓ ${want}`)); return wrap; }
  const L = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)); for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const t = [], w = []; let i = 0, j = 0; while (i < a.length || j < b.length) { if (i < a.length && j < b.length && a[i] === b[j]) { t.push(['ok', a[i++]]); w.push(['ok', b[j++]]); } else if (j >= b.length || (i < a.length && L[i + 1][j] >= L[i][j + 1])) t.push(['no', a[i++]]); else w.push(['miss', b[j++]]); }
  const line = (l, xs) => h('div', {}, h('span.lbl', {}, l), xs.map(([c, x]) => h(`span.${c}`, {}, x))); wrap.append(line('You typed', t), line('Answer', w)); return wrap;
}
/** @returns {el, sounds(), input} */
export function drawCard(view, side, { typed = '', onEnter } = {}) {
  const host = h('div.card-host'); const root = host.attachShadow({ mode: 'open' }); const dark = isDark(); const wrap = h('div.wrap', { class: dark ? 'nightMode night_mode' : '' }); const card = h('div.card', { class: `card${(view.ord ?? 0) + 1}${dark ? ' nightMode night_mode' : ''}` });
  if (size() !== 100) card.style.setProperty('zoom', `${size()}%`);
  card.append(purifier.sanitize(view[side], { ...OPT, RETURN_DOM_FRAGMENT: true })); const css = document.createElement('style'); css.textContent = BASE; const own = document.createElement('style'); own.textContent = cleanCss(view.css || ''); wrap.append(card); root.append(h('link', { rel: 'stylesheet', href: '/vendor/katex/katex.min.css' }), css, own, wrap);
  if (view.color) { tint(host, view.color); card.style.setProperty('background', view.color, 'important'); card.style.setProperty('color', inkOn(view.color), 'important'); }
  let input = null; const slot = card.querySelector('[data-type-answer]');
  if (slot) { if (side === 'question') { input = h('input.type-in', { 'aria-label': 'Type the answer', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', value: typed, onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); onEnter?.(); } } }); slot.replaceWith(input); } else slot.replaceWith(compare(typed, view.typeExpected || '')); }
  const snds = [...card.querySelectorAll('.snd')]; for (const b of snds) { b.setAttribute('aria-label', b.dataset.tts ? 'Read aloud' : 'Play sound'); b.append(icon('play')); b.addEventListener('click', () => playAll([b], true)); }
  occlusions(card); math(card);
  return { el: host, input, sounds: () => snds };
}
