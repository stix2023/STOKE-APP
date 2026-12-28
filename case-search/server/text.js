// Turns judgment files into numbered passages, and checks quotes against them.
import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';

export const bad = (msg, status = 400) => Object.assign(new Error(msg), { status, expose: true });
const MAX = 1500; const squash = (s) => s.replace(/\s+/g, ' ').trim();
const FURNITURE = /^(?:-\s*)?\d{1,3}(?:\s*-)?$|^page\s+\d+(\s+of\s+\d+)?$/i;

const NUMBER = /^(?:\[(\d{1,3})\]|(\d{1,3})[.)])(?:\s+(.*))?$/;

/** Long passages are cut between sentences so a match points somewhere readable. */
function split(text) {
  const out = []; let cur = '';
  for (const s of text.split(/(?<=[.;:?!]["”’')\]]?)\s+/).flatMap((x) => x.length > MAX ? x.match(new RegExp(`.{1,${MAX}}(?:\\s|$)|.{1,${MAX}}`, 'g')).map((y) => y.trim()) : [x])) {
    if (cur && cur.length + s.length + 1 > MAX * 0.8) { out.push(cur); cur = s; } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur); return out;
}

/** `para` is the number printed in the judgment, or null when there isn’t one. Numbers must run 1, 2, 3… so sections and years aren’t mistaken for them. */
export function toPassages(text) {
  const out = []; let cur = []; let para = null; let last = 0; let prev = '';
  const flush = () => { const t = squash(cur.join(' ')); if (t) for (const s of split(t)) out.push({ para, text: s }); cur = []; };
  const lines = String(text).replace(/\r\n?|\f/g, '\n').split('\n').map((l) => l.trim()); const at = new Map(); lines.forEach((l, i) => { const m = NUMBER.exec(l); if (m) at.set(Number(m[1] || m[2]), i); }); // last line each number appears on
  for (const [i, line] of lines.entries()) {
    if (!line) { flush(); prev = ''; continue; }
    if (FURNITURE.test(line)) continue;
    const m = NUMBER.exec(line); const n = m && Number(m[1] || m[2]);
    // A line ending mid-sentence means the number belongs to the sentence (“section / 2. of the Act”).
    // A number can be lost in a PDF. Skip ahead only if the missing one never turns up and the next one does.
    const skipped = n > last + 1 && n <= last + 5 && !(at.get(last + 1) > i) && at.get(n + 1) > i;
    if ((n === last + 1 || skipped) && (!prev || /[.:;?!"”’')\]]$/.test(prev) || prev === prev.toUpperCase())) { flush(); if (skipped) out.filter((p) => p.para === para).slice(1).forEach((p) => { p.para = null; }); para = last = n; cur = m[3] ? [m[3]] : []; } else cur.push(line);
    prev = line;
  }
  flush(); return out;
}

const plain = (c) => /\s/.test(c) ? ' ' : /[“”„«»]/.test(c) ? '"' : /[‘’‚`]/.test(c) ? "'" : /[‐-―−]/.test(c) ? '-' : c === '\u00ad' ? '' : c.toLowerCase();
function normal(s) { let n = ''; const at = []; let i = 0; for (const c of s) { const p = plain(c); if (p && !(p === ' ' && n.endsWith(' '))) for (const x of p) { n += x; at.push([i, i + c.length]); } i += c.length; } return { n, at }; }

/** The judgment’s own words where they match the quote, or null. */
export function findQuote(text, quote) {
  const q = normal(squash(String(quote || ''))).n.trim(); if (q.length < 15) return null;
  const t = normal(text); const i = t.n.indexOf(q); return i < 0 ? null : text.slice(t.at[i][0], t.at[i + q.length - 1][1]);
}

export async function readFile(name, buf) {
  const ext = String(name).toLowerCase().split('.').pop(); let text;
  if (ext === 'doc') throw bad('Old Word files (.doc) can’t be read. Save it as .docx or PDF first.');
  if (!['pdf', 'docx', 'txt'].includes(ext)) throw bad('Use a PDF, Word (.docx) or text file, or paste the judgment.');
  try {
    if (ext === 'txt') text = buf.toString('utf8').replace(/^\uFEFF/, '');
    else if (ext === 'docx') text = (await mammoth.extractRawText({ buffer: buf })).value;
    else text = (await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: false })).text.join('\n');
  } catch { throw bad('That file couldn’t be opened. It may be damaged or locked with a password.'); }
  if (text.replace(/\s/g, '').length < 40) throw bad('No text was found in that file. If it is a scan, convert it to searchable text (OCR) first, or paste the text.');
  return text.trim();
}
