// Rich note editor: fields, media, blanks, tags, and drawing boxes over images.
import { h, api, act, toast, icon, dialog, deckOptions, field, confirmBox, APP } from './lib.js';
import { cleanHtml, mediaUrl, drawCard, math } from './card.js';

export async function upload(file) { const ext = /\.\w+$/.test(file.name || '') ? '' : `.${(file.type.split('/')[1] || 'bin').split(';')[0].replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`; const name = !file.name || file.name === 'image.png' ? `paste-${Date.now()}${ext || '.png'}` : file.name + ext; return (await api(`/media?name=${encodeURIComponent(name)}`, { raw: file })).name; }
export const pickFile = (accept, multiple = false) => new Promise((res) => { const i = h('input', { type: 'file', accept, multiple, hidden: true }); i.onchange = () => { res(multiple ? [...i.files] : i.files[0]); i.remove(); }; i.oncancel = () => { res(null); i.remove(); }; document.body.append(i); i.click(); });
const inert = document.implementation.createHTMLDocument(); // images in here never load
function serialize(el) {
  const c = inert.importNode(el, true); for (const m of c.querySelectorAll('[src^="/media/"]')) m.setAttribute('src', decodeURIComponent(m.getAttribute('src').slice(7))); let s = c.innerHTML;
  if (s === '<br>' || s === '<div><br></div>') s = ''; return s;
}
const mediaTag = (n, type) => (type.startsWith('image/') ? `<img src="${mediaUrl(n)}">` : `[sound:${n}]`);
const bareTag = (n, type) => (type.startsWith('image/') ? `<img src="${n.replace(/&/g, '&amp;')}">` : mediaTag(n, type)); // as notes store it

class RichField {
  constructor(name, html, ed) {
    this.name = name; this.ed = ed; this.original = html; this.loaded = null; const id = `f-${Math.random().toString(36).slice(2)}`;
    this.box = h('div.rich', { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': id, onfocus: () => { ed.active = this; }, oninput: () => ed.changed(this), onpaste: act((e) => this.paste(e)), ondragover: (e) => e.preventDefault(), ondrop: act((e) => { if (e.dataTransfer.files.length) { e.preventDefault(); return this.files([...e.dataTransfer.files]); } }) });
    this.code = h('textarea.code', { hidden: true, 'aria-label': `${name} as HTML`, oninput: () => ed.changed(this), onfocus: () => { ed.active = this; }, spellcheck: 'false' });
    this.pin = h('button.icon.sm', { type: 'button', title: 'Keep this field’s content after adding', 'aria-label': `Keep ${name} after adding`, 'aria-pressed': 'false', onclick: () => this.pin.setAttribute('aria-pressed', String(this.pin.ariaPressed !== 'true')) }, icon('pin'));
    this.el = h('div.rfield', {}, h('div.rhead', {}, h('span', { id }, name), h('span.sp'), ed.pins && this.pin, h('button.icon.sm', { type: 'button', title: 'Edit as HTML', 'aria-label': `Edit ${name} as HTML`, onclick: () => this.toggle() }, icon('code'))), this.box, this.code); this.set(html);
  }
  set(html) { this.original = html; this.box.innerHTML = cleanHtml(html); this.code.value = html; this.loaded = serialize(this.box); }
  /** Untouched content is returned byte-for-byte, so opening a note never alters it. */
  get() { if (!this.code.hidden) return this.code.value; const s = serialize(this.box); return s === this.loaded ? this.original : s; }
  toggle() { const v = this.get(); if (this.code.hidden) { this.code.value = v; this.code.hidden = false; this.box.hidden = true; this.code.focus(); } else { this.box.innerHTML = cleanHtml(v); this.original = v; this.loaded = serialize(this.box); this.code.hidden = true; this.box.hidden = false; this.box.focus(); } }
  insert(html) { if (!this.code.hidden) { this.code.setRangeText(html, this.code.selectionStart, this.code.selectionEnd, 'end'); } else { this.box.focus(); document.execCommand('insertHTML', false, html); } this.ed.changed(this); }
  async files(list) { for (const f of list) { if (!/^(image|audio|video)\//.test(f.type)) { toast('Only images, audio and video can be added', { error: true }); continue; } const n = await upload(f); this.insert((this.code.hidden ? mediaTag : bareTag)(n, f.type)); } }
  async paste(e) { const fs = [...(e.clipboardData?.files || [])]; const html = e.clipboardData.getData('text/html'); if (fs.length && !html) { e.preventDefault(); return this.files(fs); } if (html) { e.preventDefault(); const d = h('div'); d.innerHTML = cleanHtml(html); d.querySelectorAll('style,script,meta,title').forEach((x) => x.remove()); d.querySelectorAll('*').forEach((x) => { x.removeAttribute('class'); x.removeAttribute('id'); if (!e.shiftKey) x.removeAttribute('style'); }); this.insert(d.innerHTML); } }
}
export class NoteEditor {
  constructor({ pins = false, onchange } = {}) { this.pins = pins; this.onchange = onchange; this.fields = []; this.el = h('div.editor'); }
  load(nt, values = {}) {
    const keep = this.nt ? this.values() : {}; this.nt = nt; this.active = null; this.io = null; if (nt.name.startsWith('Image Occlusion') && nt.fields[0].name === 'Occlusion') this.io = new Occluder(values.Image || '', values.Occlusion || '', () => this.onchange?.());
    this.fields = nt.fields.map((f) => new RichField(f.name, values[f.name] ?? keep[f.name] ?? '', this)); const shown = this.io ? this.fields.filter((f) => !['Occlusion', 'Image'].includes(f.name)) : this.fields; this.active = shown[0]; this.el.replaceChildren(this.toolbar(), this.io ? this.io.el : '', ...shown.map((f) => f.el));
  }
  toolbar() {
    const cmd = (c, label, txt, arg) => h('button', { type: 'button', title: label, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: () => { this.active?.box.focus(); document.execCommand(c, false, arg); this.changed(this.active); } }, txt);
    const col = h('input', { type: 'color', value: '#d9480f', title: 'Text colour', 'aria-label': 'Text colour', oninput: () => document.execCommand('foreColor', false, col.value) }); const b = (label, ic, fn) => h('button', { type: 'button', title: label, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: act(fn) }, ic);
    return h('div.toolbar', { role: 'toolbar', 'aria-label': 'Formatting' }, cmd('bold', 'Bold', h('b', {}, 'B')), cmd('italic', 'Italic', h('i', {}, 'I')), cmd('underline', 'Underline', h('u', {}, 'U')), cmd('superscript', 'Superscript', 'x²'), cmd('subscript', 'Subscript', 'x₂'), col, cmd('insertUnorderedList', 'Bulleted list', '•'), cmd('insertOrderedList', 'Numbered list', '1.'), cmd('removeFormat', 'Clear formatting', 'Tx'),
      b('Add image, audio or video', icon('clip'), async () => { const f = this.active; const fs = await pickFile('image/*,audio/*,video/*', true); if (fs?.length) await f.files(fs); }), b('Record audio', icon('mic'), () => this.record()), b('Insert maths', '∑', () => this.wrap('\\(', '\\)', 'x^2')),
      !!this.nt.cloze && !this.io && b('Make a blank from the selection (Ctrl+Shift+C)', '[…]', () => this.cloze()), !!this.nt.cloze && !this.io && b('Blank on the same card (Ctrl+Shift+Alt+C)', '[…]₌', () => this.cloze(true)));
  }
  wrap(a, z, dflt) { const f = this.active; if (!f) return; if (!f.code.hidden) { const c = f.code; const s = c.value.slice(c.selectionStart, c.selectionEnd) || dflt; f.insert(a + s + z); return; } const sel = getSelection(); let html = ''; if (sel.rangeCount && f.box.contains(sel.anchorNode) && !sel.isCollapsed) { const d = h('div'); d.append(sel.getRangeAt(0).cloneContents()); html = serialize(d).replace(/src="(?!https?:|data:|\/)([^"]+)"/g, (m, n) => `src="${mediaUrl(n)}"`); } f.insert(a + (html || dflt) + z); }
  cloze(same = false) { const nums = this.fields.flatMap((f) => [...f.get().matchAll(/\{\{c(\d+)::/g)].map((m) => +m[1])); const top = Math.max(0, ...nums); this.wrap(`{{c${same ? Math.max(1, top) : top + 1}::`, '}}', 'answer'); }
  async record() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Recording needs a secure (https) connection and a microphone'); const f = this.active; if (APP) { const { askMic } = await import('./perms.js'); if (!await askMic()) throw new Error('Stoke isn’t allowed to use your microphone. You can change that in Settings, under Permissions.'); } let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Stoke isn’t allowed to use your microphone' : 'The microphone couldn’t be used. Another app may be using it.'); }
    const r = new MediaRecorder(st); const parts = []; let save = false; r.ondataavailable = (e) => parts.push(e.data); const done = new Promise((res) => { r.onstop = res; }); r.start(); dialog('Recording…', (close) => h('div.actions', {}, h('button.btn', { onclick: close }, 'Discard'), h('button.btn.primary', { onclick: () => { save = true; close(); } }, 'Stop and save')), { onclose: () => r.stop() }); await done; st.getTracks().forEach((t) => t.stop());
    if (save) { const b = new Blob(parts, { type: r.mimeType }); const ext = r.mimeType.includes('mp4') ? 'm4a' : r.mimeType.includes('ogg') ? 'ogg' : 'webm'; f.insert(`[sound:${await upload(new File([b], `recording-${Date.now()}.${ext}`, { type: b.type }))}]`); }
  }
  changed(f) { this.onchange?.(f); }
  values() { const v = Object.fromEntries(this.fields.map((f) => [f.name, f.get()])); if (this.io) { v.Image = this.io.image; v.Occlusion = this.io.text(); } return v; }
  reset() { for (const f of this.fields) if (f.pin.ariaPressed !== 'true') f.set(''); this.io?.reset(); (this.io ? this.io.el.querySelector('button') : this.fields[0].box).focus(); }
  key(e) { if (e.ctrlKey && e.shiftKey && e.code === 'KeyC' && this.nt?.cloze && !this.io) { e.preventDefault(); this.cloze(e.altKey); } }
}
/** Draw boxes on an image; each becomes one card. Stored in Anki's own image-occlusion format. */
class Occluder {
  constructor(image, text, onchange) {
    this.image = image; this.onchange = onchange; this.boxes = []; this.extra = '';
    const kept = []; for (const m of text.matchAll(/\{\{c(\d+)::image-occlusion:(\w+):([^}]*)\}\}/g)) { const a = Object.fromEntries(m[3].split(':').map((x) => x.split('='))); if (m[2] === 'rect' && !+a.angle) this.boxes.push({ n: +m[1], x: +a.left, y: +a.top, w: +a.width, h: +a.height }); else kept.push(m[0]); this.all = a.oi === '1'; } this.extra = kept.join('<br>'); if (!text) this.all = true;
    this.stage = h('div.io-stage'); this.mode = h('select', { value: this.all ? '1' : '0', onchange: () => { this.all = this.mode.value === '1'; onchange(); } }, h('option', { value: '1' }, 'Hide everything, ask about one'), h('option', { value: '0' }, 'Hide only the one being asked')); this.mode.value = this.all ? '1' : '0';
    this.el = h('div.occluder', {}, h('div.row', {}, h('button.btn', { type: 'button', onclick: act(async () => { const f = await pickFile('image/*'); if (f) await this.setFile(f); }) }, icon('image'), 'Choose image'), h('label.inline', {}, 'Mode ', this.mode)), h('p.muted.small', {}, 'Drag on the image to draw a box over each part you want to be asked about. Click a box to select it, then press Delete.'), this.stage);
    this.el.addEventListener('paste', act(async (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); await this.setFile(f); } })); this.draw();
  }
  async setFile(f) { const n = await upload(f); this.image = `<img src="${n.replace(/"/g, '&quot;')}">`; this.boxes = []; this.extra = ''; this.draw(); this.onchange(); }
  reset() { this.image = ''; this.boxes = []; this.extra = ''; this.draw(); }
  text() { const f = (v) => String(+v.toFixed(4)).replace(/^0\./, '.'); return [this.extra, ...this.boxes.map((b) => `{{c${b.n}::image-occlusion:rect:left=${f(b.x)}:top=${f(b.y)}:width=${f(b.w)}:height=${f(b.h)}${this.all ? ':oi=1' : ''}}}`)].filter(Boolean).join('<br>'); }
  draw() {
    this.stage.replaceChildren(); if (!this.image) { this.stage.append(h('p.empty', {}, 'No image yet')); return; } const holder = h('div.io-holder'); holder.innerHTML = cleanHtml(this.image); const img = holder.querySelector('img'); if (img) img.draggable = false; this.stage.append(holder);
    const paint = () => { holder.querySelectorAll('.io-draw').forEach((x) => x.remove()); for (const b of this.boxes) { const e = h('button.io-draw', { type: 'button', 'aria-label': `Box ${b.n}. Press Delete to remove.`, style: { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }, onpointerdown: (ev) => ev.stopPropagation(), onkeydown: (ev) => { if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); this.boxes = this.boxes.filter((x) => x !== b); paint(); this.onchange(); } } }, h('span', {}, b.n), h('span.del', { onclick: () => { this.boxes = this.boxes.filter((x) => x !== b); paint(); this.onchange(); } }, '×')); holder.append(e); } }; paint();
    holder.onpointerdown = (e) => {
      if (e.button) return; e.preventDefault(); const r = holder.getBoundingClientRect(); const at = (ev) => [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))]; const [x0, y0] = at(e); const n = Math.max(0, ...this.boxes.map((b) => b.n), ...[...this.extra.matchAll(/\{\{c(\d+)/g)].map((m) => +m[1])) + 1; const b = { n, x: x0, y: y0, w: 0, h: 0 }; this.boxes.push(b); holder.setPointerCapture(e.pointerId);
      holder.onpointermove = (ev) => { const [x, y] = at(ev); Object.assign(b, { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }); paint(); }; holder.onpointerup = holder.onpointercancel = () => { holder.onpointermove = holder.onpointerup = holder.onpointercancel = null; if (b.w < 0.01 || b.h < 0.01) this.boxes.pop(); paint(); this.onchange(); };
    };
  }
}
export function tagInput(value = '') { const list = h('datalist', { id: `tags-${Math.random().toString(36).slice(2)}` }); const i = h('input', { value, placeholder: 'e.g. contract week3', autocomplete: 'off', list: list.id }); let all = null; const sync = async () => { all ??= api('/tags').catch(() => []); const cut = i.value.lastIndexOf(' ') + 1; const pre = i.value.slice(0, cut); list.replaceChildren(...(await all).slice(0, 300).map((t) => h('option', { value: pre + t.name }))); }; i.addEventListener('focus', sync); i.addEventListener('input', sync); const el = field('Tags', h('span', {}, i, list), 'Separate with spaces. Use :: for a tag inside another tag.'); return { el, get value() { return i.value; }, set value(v) { i.value = v; } }; }

export async function editNote(nid, { cid, onsave } = {}) {
  const [note, nts] = await Promise.all([api(`/notes/${nid}`), api('/notetypes')]); const nt = nts.find((n) => n.id === note.ntid); const ed = new NoteEditor(); ed.load(nt, note.fields); const tags = tagInput(note.tags.join(' ')); const now = () => JSON.stringify([ed.values(), tags.value]); const was = now();
  const dlg = dialog('Edit note', (close) => { const save = act(async () => { await api(`/notes/${nid}`, { method: 'PUT', body: { fields: ed.values(), tags: tags.value } }); close(); toast('Saved'); onsave?.(); }); return h('div', { onkeydown: (e) => { ed.key(e); if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); } } }, h('p.muted.small', {}, nt.name), ed.el, tags.el, h('div.actions', {}, h('button.btn', { onclick: act(() => previewNote(nt, ed.values(), note.cards.find((c) => c.id === cid)?.ord ?? note.cards[0]?.ord ?? 0)) }, 'Preview'), h('span.sp'), h('button.btn', { onclick: close }, 'Cancel'), h('button.btn.primary', { onclick: save }, 'Save'))); }, { wide: true, guard: () => now() === was || confirmBox('Leave without saving?', 'Your changes to this note will be lost.', 'Leave') }); return dlg;
}
export async function previewNote(nt, fields, ord = 0) { const v = await api('/preview', { body: { nt, fields, ord } }); v.ord = ord; dialog('Preview', () => [h('h3', {}, 'Front'), h('div.pv', {}, drawCard(v, 'question').el), h('h3', {}, 'Back'), h('div.pv', {}, drawCard(v, 'answer').el)], { wide: true }); }
export { deckOptions, math };
