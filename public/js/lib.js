/** A search for exactly this deck, even if its name has characters that mean something in a search. */
export const deckQuery = (name) => `deck:"${name.replace(/[\\*_]/g, '\\$&')}"`;
export function h(spec, props, ...kids) {
  if (props === null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = {}; }
  const [tag, ...cls] = spec.split('.'); const el = document.createElement(tag || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className += ` ${v}`; else if (k === 'html') el.innerHTML = v; // only for our own markup
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (['value', 'checked', 'selected', 'disabled', 'indeterminate'].includes(k)) el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false && c !== '') el.append(c);
  if (tag === 'select' && props.value != null) el.value = String(props.value);
  return el;
}
/** True inside the Android app, where Android looks after notifications and signing in. */
export const APP = /StokeApp\//.test(navigator.userAgent);
export const $app = document.getElementById('app');
export const S = { settings: null, streak: null, undo: null };

export async function api(path, { method, body, raw } = {}) {
  let r; try { r = await fetch(`/api${path}`, { method: method || (body !== undefined || raw ? 'POST' : 'GET'), headers: raw ? { 'Content-Type': 'application/octet-stream' } : body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: raw || (body !== undefined ? JSON.stringify(body) : undefined) }); } catch { throw new Error('Can’t reach the server. Check your connection and try again.'); }
  const d = await r.json().catch(() => ({})); if (r.status === 401 && path !== '/login') { dispatchEvent(new Event('signed-out')); } if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong'), { status: r.status }); return d;
}
export function toast(msg, { error = false, action } = {}) {
  const box = document.getElementById('toasts'); const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body; if (box.parentNode !== host) host.append(box);
  const t = h('div.toast', { class: `${error ? 'err' : ''}${action ? ' act' : ''}` }, h('span', {}, msg), action && h('button.link', { onclick: () => { t.remove(); action[1](); } }, action[0])); box.replaceChildren(t); setTimeout(() => t.remove(), error ? 7000 : 4500);
}
/** Wrap an async handler so failures are always shown. */
export const act = (fn) => async (e) => { const b = e?.currentTarget; const lock = b?.tagName === 'BUTTON'; if (lock) { if (b.dataset.busy) return; b.dataset.busy = '1'; } try { return await fn(e); } catch (x) { if (x.message !== 'cancel') toast(x.message, { error: true }); } finally { if (lock) delete b.dataset.busy; } };
export async function undo() { const r = await api('/undo', { method: 'POST' }); S.undo = r.undo; S.streak = await api('/streak'); dispatchEvent(new Event('streak-changed')); toast(`Undid: ${r.label.toLowerCase()}`); return r; }
export const undoToast = (msg, after) => toast(msg, { action: ['Undo', act(async () => { await undo(); after?.(); })] });

/** `guard` is asked before the window is put away by the X, Escape, Back or a click outside. */
export function dialog(title, content, { wide = false, onclose, guard } = {}) {
  const d = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title }); const close = () => d.close(); const leave = d.leave = async () => { if (!guard || await guard()) close(); };
  d.append(h('header', {}, h('h2', {}, title), h('button.icon', { onclick: leave, 'aria-label': 'Close' }, icon('x'))), h('div.body', {}, typeof content === 'function' ? content(close) : content));
  d.addEventListener('close', () => { const t = document.getElementById('toasts'); if (d.contains(t)) document.body.append(t); d.remove(); onclose?.(); }); d.addEventListener('mousedown', (e) => { if (e.target === d) leave(); }); d.addEventListener('cancel', (e) => { if (guard && e.target === d) { e.preventDefault(); leave(); } }); document.body.append(d); d.showModal(); return { el: d, close };
}
export function confirmBox(title, text, yes, danger = true) {
  return new Promise((res) => { let ok = false; dialog(title, (close) => [h('p', {}, text), h('div.actions', {}, h('button.btn', { onclick: close }, 'Cancel'), h('button.btn', { class: danger ? 'danger' : 'primary', onclick: () => { ok = true; close(); } }, yes))], { onclose: () => res(ok) }); });
}
export function prompt(title, { label, value = '', yes = 'Save', hint, list } = {}) {
  return new Promise((res) => { let out = null; const i = h('input', { value, id: 'pr', list: list ? 'pr-list' : null, autocomplete: 'off' });
    dialog(title, (close) => h('form', { onsubmit: (e) => { e.preventDefault(); out = i.value.trim(); close(); } }, h('label.field', { for: 'pr' }, h('span', {}, label), i, hint && h('small', {}, hint)), list && h('datalist', { id: 'pr-list' }, list.map((x) => h('option', { value: x }))), h('div.actions', {}, h('button.btn.primary', {}, yes))), { onclose: () => res(out) }); i.select(); });
}
export function menu(btn, items) {
  document.querySelector('.menu')?.remove(); const m = h('div.menu', { role: 'menu', popover: 'auto' }); const host = btn.closest('dialog') || document.body;
  for (const it of items) { if (!it) continue; if (it === '-') { m.append(h('hr')); continue; } if (it instanceof Node) { m.append(it); continue; } const [label, fn, o = {}] = it; m.append(h('button', { role: 'menuitem', class: o.danger ? 'danger' : '', onclick: act(async () => { m.hidePopover(); await fn(); }) }, h('span', {}, label), o.key && h('kbd', {}, o.key))); }
  host.append(m); m.addEventListener('toggle', (e) => { if (e.newState === 'closed') m.remove(); });
  if (m.showPopover) m.showPopover(); else { // phones with an older built-in browser
    const off = (e) => { if (e.type === 'keydown' ? e.key !== 'Escape' : m.contains(e.target)) return; m.hidePopover(); }; m.removeAttribute('popover'); m.classList.add('plain'); m.hidePopover = () => { m.remove(); for (const t of ['pointerdown', 'keydown']) removeEventListener(t, off, true); }; for (const t of ['pointerdown', 'keydown']) addEventListener(t, off, true);
  } const r = btn.getBoundingClientRect(); const w = m.offsetWidth, ht = m.offsetHeight; m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`; m.style.top = `${r.bottom + ht + 8 > innerHeight ? Math.max(8, r.top - ht - 4) : r.bottom + 4}px`; m.querySelector('button')?.focus();
  m.addEventListener('keydown', (e) => { const b = [...m.querySelectorAll('button')]; const i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } e.stopPropagation(); });
}
export const plural = (n, w, p = `${w}s`) => `${n.toLocaleString()} ${n === 1 ? w : p}`;
export const duration = (ms) => { const m = ms / 60000; return m < 1 ? `${Math.round(ms / 1000)} sec` : m < 90 ? `${Math.round(m)} min` : `${+(m / 60).toFixed(1)} h`; };
export const dayDate = (d) => new Date(d * 86400000);
export const fmtDay = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => dayDate(d).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' });

const P = {
  x: 'M6 6l12 12M18 6L6 18', lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5zM12 14.5v2', share: 'M12 15V4M8 7.500L12 3.500l4 4M6 12H5v8h14v-8h-1', decks: 'M4 8h12v12H4zM8 8V4h12v12h-4', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', chart: 'M5 20V11M12 20V4M19 20v-6', clock: 'M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 10.5V14l2 1.500M9.500 3h5', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5', more: 'M5 12h.01M12 12h.01M19 12h.01', undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', back: 'M15 5l-7 7 7 7', play: 'M7 5l12 7-12 7z', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9h.01', mic: 'M12 4a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0v-5A2.5 2.5 0 0 0 12 4zM6 11a6 6 0 0 0 12 0M12 17v3', clip: 'M19 11l-7.5 7.5a4.5 4.5 0 0 1-6.4-6.4L13 4.3a3 3 0 0 1 4.3 4.3l-7.8 7.7a1.5 1.5 0 0 1-2.1-2.1l7-7', spark: 'M11 4l1.800 5.200L18 11l-5.200 1.800L11 18l-1.800-5.200L4 11l5.200-1.800zM19 16v5M16.500 18.500h5', cloud: 'M7 18a4.500 4.500 0 0 1-.4-9A6 6 0 0 1 18 10.500a3.800 3.800 0 0 1-.5 7.500z', mail: 'M4 6h16v12H4zM4 7l8 6 8-6', sync: 'M19 9a7.500 7.500 0 0 0-13.500-1.500L4 10M4 5v5h5M5 15a7.500 7.500 0 0 0 13.500 1.500L20 14M20 19v-5h-5', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4', star: 'M12 4l2.5 5.2 5.7.8-4.1 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z', flag: 'M6 21V4h11l-2 4 2 4H6', down: 'M6 9l6 6 6-6', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5', snow: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9' , check: 'M5 13l4 4L19 7' };
export function icon(n) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', P[n]); s.append(p); return s; }
/** Cinder, the ember: awake when today is done, dozing when it isn't. */
export function ember(lit, size = 96) {
  const id = `g${Math.random().toString(36).slice(2, 8)}`; const face = lit
    ? '<circle cx="39" cy="74" r="4.500"/><circle cx="61" cy="74" r="4.500"/><path d="M41 84q9 9 18 0" fill="none" stroke="#3a1505" stroke-width="4" stroke-linecap="round"/>'
    : '<g fill="none" stroke="#28324a" stroke-width="4" stroke-linecap="round"><path d="M33 75q5 4 10 0M57 75q5 4 10 0M46 87h8"/></g>';
  return h('span.ember', { class: lit ? 'lit' : 'out', 'aria-hidden': 'true', style: { width: `${size}px`, height: `${size * 1.15}px` }, html: `<svg viewBox="0 0 100 115"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lit ? '#ff4f2e' : '#b9c2d6'}"/><stop offset="1" stop-color="${lit ? '#ff9a1f' : '#94a0ba'}"/></linearGradient></defs><path class="outer" fill="url(#${id})" d="M54 4c4 18 30 30 34 58 3 27-15 47-38 47S9 91 12 65c1-13 8-21 14-30 3 7 6 11 11 13 0-18 5-33 17-44z"/><path class="inner" fill="${lit ? '#ffd257' : '#ccd4e4'}" d="M52 45c3 11 20 17 20 36 0 14-10 23-22 23s-22-9-22-22c0-10 6-15 10-21 2 4 4 6 7 7 0-9 2-17 7-23z"/><g fill="#3a1505">${face}</g></svg>` });
}
export function weekStrip(s) {
  const frozen = new Set(s.frozen); const won = new Set(s.repaired); const done = new Set(s.days); const row = h('ol.week');
  for (let d = s.today - 6; d <= s.today; d++) { const st = done.has(d) ? 'done' : frozen.has(d) ? 'frozen' : won.has(d) ? 'frozen won' : d === s.today ? 'today' : 'missed'; const name = fmtDay(d, { weekday: 'long' }); row.append(h('li', { class: st, title: `${name}: ${{ done: 'done', frozen: 'covered by a freeze', 'frozen won': 'won back', today: 'not done yet', missed: 'no reviews' }[st]}` }, h('span.dot', {}, st === 'done' ? icon('check') : st === 'frozen' ? icon('snow') : st === 'frozen won' ? icon('sync') : ''), h('span', { 'aria-hidden': 'true' }, fmtDay(d, { weekday: 'narrow' })), h('span.sr', {}, `${name}: ${st === 'frozen won' ? 'won back' : st}`))); }
  return row;
}
export const deckOptions = (decks, sel, { filtered = false } = {}) => decks.filter((d) => filtered || !d.filtered).map((d) => h('option', { value: d.id, selected: d.id === sel }, '\u2003'.repeat(d.name.split('::').length - 1) + d.name.split('::').pop()));
export const field = (label, input, hint) => h('label.field', {}, h('span', {}, label), input, hint && h('small', {}, hint));
/** Picks a deck, or names a new one. With no decks yet, it just asks for a name. `value()` resolves to the deck's id. */
export function deckPick(decks, sel, { name = '' } = {}) {
  const l = decks.filter((d) => !d.filtered); const own = h('input', { placeholder: 'Name your deck', value: name || (l.length ? '' : 'My cards'), 'aria-label': 'New deck name' }); const s = h('select', { 'aria-label': 'Deck' }, deckOptions(l, sel), h('option', { value: 'new' }, '+ New deck…')); s.value = !l.length || (name && sel == null) ? 'new' : String(l.find((d) => d.id === sel)?.id ?? l[0].id);
  const sync = () => { own.hidden = s.value !== 'new'; }; s.hidden = !l.length; s.addEventListener('change', () => { sync(); if (!own.hidden) own.focus(); else localStorage.setItem('deck', s.value); }); sync(); const el = h('div.deckpick', {}, s, own);
  return { el, value: async () => { if (s.value !== 'new') return +s.value; const n = own.value.trim(); if (!n) { own.focus(); throw new Error('Give the deck a name'); } const have = l.find((d) => d.name.toLowerCase() === n.toLowerCase()); const id = have?.id ?? (await api('/decks', { body: { name: n } })).id; if (!have) { l.push({ id, name: n }); s.prepend(h('option', { value: id }, n)); } s.hidden = false; s.value = id; sync(); localStorage.setItem('deck', id); return id; } };
}
