// The user's study files. Text is taken out once and kept as a single compressed file per document (in media/, so it
// is backed up and synced like pictures are). Questions are matched to passages here, on this device, with BM25.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { unzipSync, strFromU8 } from 'fflate';
import { all, get, run, mediaDir, newId, undoable } from './db.js';
import { clock } from './time.js';
import { bad } from './notes.js';

const MAX_CHARS = 6e6; export const PREFIX = '_doc-';
const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => { try { return String.fromCodePoint(parseInt(n, x ? 16 : 10)); } catch { return ''; } }).replace(/&amp;/g, '&');
const tidy = (s) => s.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f]/g, ' ').replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/* ---- Reading files. Each reader returns [{ at: 'Page 3', text }] ---- */
async function readPdf(buf) {
  const { extractText, getDocumentProxy } = await import('unpdf'); let doc;
  try { doc = await getDocumentProxy(new Uint8Array(buf), { verbosity: 0 }); } catch (e) { throw bad(e.name === 'PasswordException' ? 'That PDF is locked with a password. Save an unlocked copy and try again.' : 'That PDF is damaged and couldn’t be opened'); }
  try { const { text } = await extractText(doc, { mergePages: false }); return text.map((t, i) => ({ at: `Page ${i + 1}`, text: tidy(t) })); } finally { await doc.destroy?.(); }
}
const unzip = (buf, want) => { let total = 0; try { return unzipSync(new Uint8Array(buf), { filter: (f) => want.test(f.name) && (total += f.originalSize) < 200e6 }); } catch { throw bad('That file is damaged and couldn’t be opened'); } };
const runs = (xml, t) => ent(xml.replace(new RegExp(`<${t}:(tab|br|cr)\\b[^>]*/>`, 'g'), ' ').replace(new RegExp(`<${t}:t\\b[^>]*/>`, 'g'), '').replace(new RegExp(`<${t}:t\\b[^>]*>([\\s\\S]*?)</${t}:t>|<[^>]+>`, 'g'), (_, x) => x ?? ''));
function readDocx(buf) {
  const z = unzip(buf, /^word\/(document|footnotes)\.xml$/); if (!z['word/document.xml']) throw bad('That Word file is damaged and couldn’t be opened'); const parts = [{ at: '', text: '' }];
  for (const [p] of strFromU8(z['word/document.xml']).matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) { const t = runs(p.replace(/<w:(instrText|delText)\b[\s\S]*?<\/w:\1>/g, ''), 'w').trim(); if (!t) continue; if (/<w:pStyle w:val="(Heading|Title)/i.test(p)) parts.push({ at: t.slice(0, 80), text: t }); else parts.at(-1).text += `\n${t}`; }
  if (z['word/footnotes.xml']) parts.push({ at: 'Footnotes', text: [...strFromU8(z['word/footnotes.xml']).matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([p]) => runs(p, 'w').trim()).filter(Boolean).join('\n') }); return parts.map((p) => ({ ...p, text: tidy(p.text) }));
}
function readPptx(buf) {
  const z = unzip(buf, /^ppt\/(slides|notesSlides)\/(slide|notesSlide)\d+\.xml$|^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/); const lines = (x) => [...strFromU8(x).matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map(([p]) => runs(p, 'a').trim()).filter(Boolean).join('\n');
  const n = Object.keys(z).map((k) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(k)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b); if (!n.length) throw bad('That presentation is damaged and couldn’t be opened');
  return n.map((i) => { const rel = z[`ppt/slides/_rels/slide${i}.xml.rels`]; const note = rel && /notesSlides\/(notesSlide\d+\.xml)/.exec(strFromU8(rel))?.[1]; return { at: `Slide ${i}`, text: tidy(`${lines(z[`ppt/slides/slide${i}.xml`])}${note && z[`ppt/notesSlides/${note}`] ? `\n${lines(z[`ppt/notesSlides/${note}`])}` : ''}`) }; });
}
function readText(buf, ext) {
  let s = buf[0] === 0xff && buf[1] === 0xfe ? new TextDecoder('utf-16le').decode(buf) : new TextDecoder().decode(buf); if (s.includes('\0')) throw bad('That doesn’t look like a text file'); if (/^html?$/.test(ext)) s = ent(s.replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|li|h\d|tr)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, ''));
  const parts = [{ at: '', text: '' }]; for (const l of s.split('\n')) { const h = /^#{1,4}\s+(.+)/.exec(l); if (h) parts.push({ at: h[1].trim().slice(0, 80), text: h[1] }); else parts.at(-1).text += `\n${l}`; } return parts.map((p) => ({ ...p, text: tidy(p.text) }));
}
/** Returns { doc } when saved, or { scan } with the page count when it is only pictures of pages. */
export async function addFile(name, buf) {
  if (!buf?.length) throw bad('That file is empty'); const ext = path.extname(name).slice(1).toLowerCase(); let pages;
  if (buf.subarray(0, 1024).includes('%PDF-')) pages = await readPdf(buf); else if (ext === 'docx') pages = readDocx(buf); else if (ext === 'pptx') pages = readPptx(buf); else if (['txt', 'md', 'markdown', 'csv', 'htm', 'html'].includes(ext)) pages = readText(buf, ext);
  else throw bad(['doc', 'ppt', 'rtf', 'odt', 'pages'].includes(ext) ? `Save this as a PDF${ext === 'ppt' ? ' or .pptx' : ' or .docx'} first, then add it` : 'Stoke can read PDF, Word (.docx), PowerPoint (.pptx) and text files');
  if (ext === 'pdf' || pages[0]?.at === 'Page 1') { const blank = pages.filter((p) => p.text.length < 25).length; if (blank > pages.length / 2) return { scan: startScan(name, { pdf: buf, pages: pages.length }) }; }
  return { doc: save(name, pages) };
}
export function save(name, pages) {
  pages = pages.filter((p) => p.text); const chars = pages.reduce((a, p) => a + p.text.length, 0); if (chars < 20) throw bad('No text was found in that file'); if (chars > MAX_CHARS) throw bad('That file is too long. Split it into smaller files and add the ones you need.');
  const body = JSON.stringify(pages); const file = `${PREFIX}${crypto.createHash('sha256').update(body).digest('hex').slice(0, 24)}.gz`; const old = get('SELECT * FROM docs WHERE file=?', file); if (old) throw bad(`You’ve already added this file, as “${old.name}”`);
  fs.writeFileSync(path.join(mediaDir(), file), gzipSync(body)); const id = newId('docs'); undoable('Add file', () => run('INSERT INTO docs(id,name,pages,chars,file,active,added) VALUES(?,?,?,?,?,1,?)', id, clean(name), pages.length, chars, file, clock.now())); return view(get('SELECT * FROM docs WHERE id=?', id));
}
const clean = (n) => String(n || '').replace(/[\x00-\x1f]/g, '').trim().slice(0, 150) || 'Untitled';
const view = (d) => ({ id: d.id, name: d.name, pages: d.pages, chars: d.chars, active: !!d.active, added: d.added, ready: fs.existsSync(path.join(mediaDir(), d.file)) });
export const list = () => all('SELECT * FROM docs ORDER BY added DESC').map(view);
const one = (id) => { const d = get('SELECT * FROM docs WHERE id=?', id); if (!d) throw bad('That file is no longer here', 404); return d; };
export function edit(id, { name, active }) { one(id); undoable('Edit file', () => { if (name !== undefined) run('UPDATE docs SET name=? WHERE id=?', clean(name), id); if (active !== undefined) run('UPDATE docs SET active=? WHERE id=?', active ? 1 : 0, id); }); return view(one(id)); }
/** The text file itself stays until "Check media" clears unused files, so this can be undone. */
export function remove(id) { one(id); undoable('Remove file', () => run('DELETE FROM docs WHERE id=?', id)); }
const texts = new Map();
function pagesOf(d) {
  if (texts.has(d.file)) return texts.get(d.file); let p; try { p = JSON.parse(gunzipSync(fs.readFileSync(path.join(mediaDir(), d.file)))); } catch { return null; } if (texts.size > 60) texts.clear(); texts.set(d.file, p); return p;
}
export function read(id, from = 1, to = Infinity) { const d = one(id); const p = pagesOf(d); if (!p) throw bad('This file hasn’t arrived from your other device yet. Sync, then try again.'); return { name: d.name, total: p.length, text: p.slice(Math.max(0, from - 1), to).map((x) => x.text).join('\n\n') }; }

/* ---- Scans and photos: read a few pages at a time by the assistant ---- */
const scans = new Map();
function startScan(name, src) { const token = crypto.randomBytes(9).toString('base64url'); for (const [k, s] of scans) if (Date.now() - s.t > 3600000) scans.delete(k); if (scans.size >= 3) scans.delete(scans.keys().next().value); const s = { t: Date.now(), name, ...src, out: [] }; scans.set(token, s); return { token, pages: s.pages, name }; }
export const addPhotos = (name, images) => startScan(name, { images, pages: images.length });
/** Reads the next few pages. Call until `doc` appears; safe to call again after an error. */
export async function scanStep(token, transcribe) {
  const s = scans.get(token); if (!s) throw bad('That upload has expired. Add the file again.', 404); s.t = Date.now(); const from = s.out.length + 1; const to = Math.min(s.pages, from + (s.pdf ? 4 : 2));
  if (from <= s.pages) { if (s.pdf && s.pdf.length > 14e6) throw bad('That scan is too big to read. Split it into parts under 14 MB.'); const got = await transcribe(s.pdf ? { pdf: s.pdf, from, to } : { images: s.images.slice(from - 1, to), from, to }); if (s.out.length === from - 1) for (let i = from; i <= to; i++) s.out.push({ at: `Page ${i}`, text: tidy(got[i - from] || '') }); }
  if (s.out.length < s.pages) return { done: s.out.length, pages: s.pages }; const doc = save(s.name, s.out); scans.delete(token); return { done: s.pages, pages: s.pages, doc };
}

/* ---- Finding passages ---- */
const STOP = new Set('a an and are as at be been but by can could did do does for from had has have how i if in into is it its me my of on or our please shall should so such tell than that the their them then there these they this those to us was we were what when where which who why will with would you your about explain give show mean means according file files notes document'.split(' '));
const stem = (w) => (w.length < 4 || /\d/.test(w) ? w : w.replace(/ies$/, 'y').replace(/(ss|us|is)$|s$/, '$1').replace(/(?<=.{3})(ing|ed)$/, '').replace(/(.)\1$/, '$1').replace(/(?<=.{3})e$/, ''));
export const words = (s) => (s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !STOP.has(w)).map(stem);
/** Passages of roughly 1,200 characters, split at paragraph or sentence ends and never across pages. */
export function passages(pages) {
  const out = []; for (const p of pages) { let buf = ''; const flush = () => { if (buf.trim()) out.push({ at: p.at, text: buf.trim() }); buf = ''; };
    for (const para of p.text.split('\n')) for (const s of para.length > 1200 ? para.match(/[\s\S]{1,1000}(?:[.!?;]\s|\s|$)|[\s\S]{1,1000}/g) : [para]) { if (buf.length + s.length > 1200) { const tail = buf.slice(-180).replace(/^\S*\s/, ''); flush(); buf = `${tail}\n`; } buf += `${s}\n`; } flush(); } return out;
}
const indexes = new Map();
function indexOf(d) {
  if (indexes.has(d.file)) return indexes.get(d.file); const p = pagesOf(d); if (!p) return null;
  const parts = passages(p).map((x) => { const tf = new Map(); const w = words(`${x.at} ${x.text}`); for (const t of w) tf.set(t, (tf.get(t) || 0) + 1); return { ...x, tf, len: w.length }; }); if (indexes.size > 60) indexes.clear(); indexes.set(d.file, parts); return parts;
}
/** `queries`: [[text, weight]]. Small libraries are given whole; larger ones are searched. */
export function find(queries, { ids = null, budget = 24000 } = {}) {
  const docs = (ids ? ids.map((i) => one(i)) : all('SELECT * FROM docs WHERE active=1 ORDER BY added')); const parts = []; for (const d of docs) for (const [i, p] of (indexOf(d) || []).entries()) parts.push({ ...p, i, id: d.id, name: d.name });
  const strip = (p) => ({ id: p.id, name: p.name, at: p.at, text: p.text, i: p.i }); const total = parts.reduce((a, p) => a + p.text.length, 0); if (total <= budget) return { whole: true, parts: parts.map(strip) };
  const q = new Map(); for (const [t, w] of queries) for (const x of new Set(words(t || ''))) q.set(x, Math.max(q.get(x) || 0, w)); const avg = parts.reduce((a, p) => a + p.len, 0) / parts.length; const df = new Map(); for (const t of q.keys()) df.set(t, parts.reduce((a, p) => a + (p.tf.has(t) ? 1 : 0), 0));
  for (const p of parts) { p.s = 0; for (const [t, w] of q) { const f = p.tf.get(t); if (f) p.s += w * Math.log(1 + (parts.length - df.get(t) + 0.5) / (df.get(t) + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * p.len / avg)); } }
  let hits = parts.filter((p) => p.s > 0).sort((a, b) => b.s - a.s);
  // "Summarise this": nothing to match on, so take an even spread instead.
  if (!hits.length) { const step = Math.max(1, Math.ceil(total / budget)); hits = parts.filter((_, i) => i % step === 0); }
  const top = []; let used = 0; for (const p of hits) { if (used + p.text.length > budget || top.length >= 24) break; if (p.s && p.s < hits[0].s * 0.2) break; top.push(p); used += p.text.length; }
  const order = new Map(docs.map((d, i) => [d.id, i])); return { whole: false, parts: top.sort((a, b) => order.get(a.id) - order.get(b.id) || a.i - b.i).map(strip) };
}
export const count = () => get('SELECT count(*) c FROM docs WHERE active=1').c;
export const files = () => all('SELECT file FROM docs').map((r) => r.file);
