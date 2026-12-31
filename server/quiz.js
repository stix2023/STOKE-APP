// Quick quizzes made from the cards themselves. They're practice: answers count for today's goal, but never change when
// a card comes back, because picking an answer is easier than remembering it.
import { all, get, run, tx, newId, today, stripHtml } from './db.js';
import { clock } from './time.js';
import { bad, subtree, inList, notetype, fieldMap } from './notes.js';
import { clozeAnswer } from './render.js';
import { cardView, updateToday } from './queue.js';

export const KINDS = ['choice', 'truefalse', 'blank']; const MATHS = /\\[([]/;
const norm = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LITTLE = new Set('about above after again also because been before being below between both cannot could does doing down during each from further have having here into itself more most must only other ought over same shall should some such than that their them then there these they this those through under until very what when where which while whom will with would your usually always never often'.split(' '));

/** What a card asks and its answer, as plain text, or null if it can't be asked in words. */
export function asked(cid) {
  const c = get('SELECT * FROM cards WHERE id=?', cid); const n = get('SELECT * FROM notes WHERE id=?', c.nid); const nt = notetype(n.ntid); if (nt.name.startsWith('Image Occlusion')) return null; const v = cardView(cid); let a;
  if (nt.cloze) a = Object.values(fieldMap(nt, n.flds)).map((f) => clozeAnswer(f, c.ord + 1)).find(Boolean) || ''; else { const p = v.answer.split(/<hr[^>]*id=["']?answer["']?[^>]*>/i); a = p.length > 1 ? p.slice(1).join(' ') : ''; }
  a = stripHtml(a.replace(/<(img|audio|video)\b[^>]*>|<button class="snd"[^>]*><\/button>/gi, ' ').replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, ' ')).replace(/\s+/g, ' ').trim(); const q = stripHtml(v.question).trim(); if (!a || a.length > 260 || (!q && !/<img/i.test(v.question))) return null; return { cid, view: v, q, a, cloze: !!nt.cloze };
}
const alike = (a, b) => { const num = (s) => /^[\d\s.,%$£€-]+$/.test(s); return Math.abs(Math.log((a.length + 4) / (b.length + 4))) + (num(a) === num(b) ? 0 : 2) + Math.abs(a.split(' ').length - b.split(' ').length) * 0.05; };
function wrongOnes(it, pool) { const seen = new Set([norm(it.a)]); const out = []; for (const x of shuffle([...pool])) { const k = norm(x.a); if (!k || seen.has(k) || MATHS.test(x.a) !== MATHS.test(it.a) || (norm(x.q) === norm(it.q) && x.q)) continue; seen.add(k); out.push(x.a); } return out.sort((a, b) => alike(it.a, a) - alike(it.a, b)).slice(0, 8); }
function gap(it) {
  if (MATHS.test(it.a)) return null; if (it.a.length <= 32 && it.a.split(' ').length <= 4) return { text: '', answer: it.a }; const q = norm(it.q);
  const w = [...it.a.matchAll(/[\p{L}\p{M}][\p{L}\p{M}'’-]{3,}/gu)].filter((m) => !LITTLE.has(m[0].toLowerCase()) && !` ${q} `.includes(` ${norm(m[0])} `)); if (!w.length) return null; const top = Math.max(...w.map((m) => m[0].length)); const long = w.filter((m) => m[0].length >= top - 3); const m = long[Math.floor(Math.random() * long.length)];
  return { text: `${it.a.slice(0, m.index)}_____${it.a.slice(m.index + m[0].length)}`, answer: m[0] };
}
export function make(did, { count = 10, kinds = KINDS } = {}) {
  count = Math.max(1, Math.min(50, count | 0)); kinds = KINDS.filter((k) => kinds.includes(k)); if (!kinds.length) throw bad('Choose at least one kind of question'); const w = did ? (() => { const l = inList(subtree(did).map((d) => d.id)); return `(did IN (${l}) OR odid IN (${l}))`; })() : '1';
  // Cards already met come first: a quiz on cards never seen is just guessing.
  const ids = all(`SELECT id FROM cards WHERE suspended=0 AND ${w} ORDER BY state=0, random() LIMIT ?`, Math.max(60, count * 4)).map((r) => r.id); const pool = ids.map(asked).filter(Boolean); if (!pool.length) throw bad('There’s nothing to quiz you on here yet. Add a few cards with written answers first.');
  const out = []; let k = Math.floor(Math.random() * kinds.length);
  for (const it of pool) {
    if (out.length >= count) break; const wrong = wrongOnes(it, pool); const q = { cid: it.cid, view: { id: it.cid, question: it.view.question.replace(/<span data-type-answer><\/span>/g, ''), css: it.view.css, ord: it.view.ord, color: it.view.color }, answer: it.a, label: it.view.label }; let made = null;
    for (let i = 0; i < kinds.length && !made; i++) { const kind = kinds[(k + i) % kinds.length];
      if (kind === 'choice' && wrong.length) { const l = shuffle([it.a, ...shuffle(wrong).slice(0, 3)]); made = { kind, options: l, right: l.indexOf(it.a) }; } else if (kind === 'truefalse' && wrong.length) { const yes = Math.random() < 0.5; made = { kind, shown: yes ? it.a : wrong[Math.floor(Math.random() * Math.min(4, wrong.length))], right: yes }; } else if (kind === 'blank') { const g = gap(it); if (g) made = { kind, text: g.text, right: g.answer }; } }
    if (made) { out.push({ ...q, ...made }); k++; }
  }
  if (!out.length) throw bad(kinds.includes('blank') ? 'These cards don’t have answers a quiz can use.' : 'A quiz like this needs at least two cards with different answers.'); return { questions: shuffle(out) };
}
/** Rounds of the matching game: short questions and answers that can't be mixed up with each other. */
export function pairs(did, { rounds = 3, size = 6 } = {}) {
  const w = did ? (() => { const l = inList(subtree(did).map((d) => d.id)); return `(did IN (${l}) OR odid IN (${l}))`; })() : '1'; const out = []; const seen = new Set();
  for (const { id } of all(`SELECT id FROM cards WHERE suspended=0 AND ${w} ORDER BY state=0, random() LIMIT 150`)) { if (out.length >= rounds * size) break; const it = asked(id); if (!it?.q || it.q.length > 90 || it.a.length > 70 || /<img/i.test(it.view.question)) continue; const k = [`q${norm(it.q)}`, `a${norm(it.a)}`]; if (!norm(it.a) || k.some((x) => seen.has(x))) continue; k.forEach((x) => seen.add(x)); out.push({ cid: id, q: it.q, a: it.a }); }
  if (out.length < 3) throw bad('Matching needs at least three cards with short written answers. Add a few more, or choose another deck.'); const n = Math.ceil(out.length / size); return { rounds: Array.from({ length: n }, (_, i) => out.filter((_x, j) => j % n === i)) }; // shared out evenly, so none is left over
}
export function answer(cid, right, ms) {
  const c = get('SELECT * FROM cards WHERE id=?', cid); if (!c) throw bad('That card no longer exists', 404);
  return tx(() => { run('INSERT INTO revlog(id,cid,did,rating,prev,kind,ivl,last_ivl,stability,difficulty,time_ms,day) VALUES(?,?,?,?,1,5,?,?,NULL,NULL,?,?)', newId('revlog'), cid, c.odid || c.did, right ? 3 : 1, c.ivl, c.ivl, Math.max(0, Math.min(60000, Math.round(ms) || 0)), today()); return { streak: updateToday() }; });
}
export { clock };
