// Text or a picture sent to Stoke from another app on the phone. The Android app leaves it in a file; the Add page takes it once.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dir } from './db.js';
import { bad } from './notes.js';
import { saveMedia } from './anki.js';

export const MOST = 20000; const file = (n) => path.join(dir(), n);
const KIND = [[/^\x89PNG/, 'png'], [/^\xff\xd8\xff/, 'jpg'], [/^GIF8/, 'gif'], [/^RIFF[\s\S]{4}WEBP/, 'webp']];
/** Plain text only: anything that looks like web code is shown as it was written. */
export function clean(text) {
  let s = String(text ?? '').normalize('NFC').replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f\u200b\ufeff]/g, (c) => (c === '\t' ? ' ' : '')).replace(/[ \u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); const cut = s.length > MOST; if (cut) s = s.slice(0, MOST).replace(/[\ud800-\udbff]$/, '');
  return { html: s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>'), cut };
}
export function takeClip() {
  const t = file('clip.json'), p = file('clip.img');
  if (fs.existsSync(p)) { const b = fs.readFileSync(p); fs.rmSync(p); fs.rmSync(t, { force: true }); const ext = KIND.find(([re]) => re.test(b.subarray(0, 16).toString('latin1')))?.[1]; if (!ext) throw bad('Stoke can’t use that kind of picture. Try a screenshot of it instead.'); const n = saveMedia(`shared-${crypto.createHash('sha256').update(b).digest('hex').slice(0, 12)}.${ext}`, b); return { html: `<img src="${n}">`, cut: false }; }
  if (!fs.existsSync(t)) return null; let x; try { x = JSON.parse(fs.readFileSync(t, 'utf8')); } catch { x = null; } fs.rmSync(t); const r = clean(x?.text); return r.html ? r : null;
}
