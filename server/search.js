// Anki-style search → SQL over cards c JOIN notes n.
import { get, all, today, tz, settings } from './db.js';
import { bad } from './notes.js';
import { dayStart } from './time.js';

const like = (s) => s.replace(/\\\\/g, '\x04').replace(/\\\*/g, '\x01').replace(/\\_/g, '\x02').replace(/[\\%]/g, '\\$&').replace(/\*/g, '%').replace(/\x01/g, '*').replace(/\x02/g, '\\_').replace(/\x04/g, '\\\\');
/** Finds exactly this deck and what's inside it, even if its name has characters that mean something in a search. */
export const deckQuery = (name) => `deck:"${name.replace(/[\\*_]/g, '\\$&')}"`;

function tokenize(q) {
  const out = []; let i = 0;
  while (i < q.length) {
    if (/\s/.test(q[i])) { i++; continue; }
    if (q[i] === '(' || q[i] === ')') { out.push({ t: q[i++] }); continue; }
    if (q[i] === '-' && i + 1 < q.length && !/\s/.test(q[i + 1])) { out.push({ t: '-' }); i++; continue; }
    let s = ''; let quoted = false; let inQ = false;
    while (i < q.length && (inQ || !/[\s()]/.test(q[i]))) {
      if (q[i] === '\\' && i + 1 < q.length) { s += q[i + 1] === '"' ? '"' : q[i] + q[i + 1]; i += 2; continue; }
      if (q[i] === '"') { inQ = !inQ; quoted = true; i++; continue; }
      s += q[i++];
    }
    if (inQ) throw bad('There’s an unclosed quote in your search');
    if (!quoted && /^or$/i.test(s)) out.push({ t: 'or' }); else if (!quoted && /^and$/i.test(s)) continue; else out.push({ t: 'w', s });
  }
  return out;
}
export function compile(q) {
  const toks = tokenize(q || ''); let i = 0; const params = [];
  const orExpr = () => { const p = [andExpr()]; while (toks[i]?.t === 'or') { i++; p.push(andExpr()); } return p.length > 1 ? `(${p.join(' OR ')})` : p[0]; };
  const andExpr = () => { const p = []; while (toks[i] && toks[i].t !== ')' && toks[i].t !== 'or') p.push(unary()); if (!p.length) { if (toks.length) throw bad('That search is missing something around “or” or brackets'); return '1'; } return `(${p.join(' AND ')})`; };
  const unary = () => {
    const t = toks[i++]; if (!t) throw bad('Incomplete search');
    if (t.t === '-') return `NOT ${unary()}`;
    if (t.t === '(') { const e = orExpr(); if (toks[i]?.t !== ')') throw bad('There’s an unclosed bracket in your search'); i++; return e; }
    if (t.t !== 'w') throw bad('That search couldn’t be read');
    return term(t.s, params);
  };
  if (!toks.length) return { where: '1', params };
  const where = orExpr(); if (i < toks.length) throw bad('There’s an extra bracket in your search');
  return { where, params };
}
const cutoffMs = (n) => dayStart(today() - Math.max(1, n) + 1, tz(), settings().rollover);
const num = (s) => { const n = Number(s); if (s === '' || !Number.isFinite(n)) throw bad(`“${s}” should be a number`); return n; };
const FLAGS = { none: 0, red: 1, orange: 2, green: 3, blue: 4, pink: 5, turquoise: 6, purple: 7 };

function term(s, P) {
  s = s.replace(/\\:/g, '\x03');
  const colon = /^([^:]+?):([\s\S]*)$/.exec(s); const unesc = (x) => x.replaceAll('\x03', ':');
  const m = colon && colon.map(unesc); s = unesc(s);
  if (!m) { P.push(`%${like(s)}%`); return "strip_html(replace(n.flds,char(31),' ')) LIKE ? ESCAPE '\\'"; }
  const key = m[1].toLowerCase(); const v = m[2]; const t = today();
  switch (key) {
    case 'deck': {
      if (v === '*') return '1'; if (v === 'filtered') return 'c.odid<>0';
      const l = like(v); P.push(l, `${l}::%`);
      return "EXISTS(SELECT 1 FROM decks d WHERE d.id IN (c.did,c.odid) AND (d.name LIKE ? ESCAPE '\\' OR d.name LIKE ? ESCAPE '\\'))";
    }
    case 'tag': if (v === 'none') return "trim(n.tags)=''"; { const l = like(v); P.push(`% ${l} %`, `% ${l}::%`); return "(n.tags LIKE ? ESCAPE '\\' OR n.tags LIKE ? ESCAPE '\\')"; }
    case 'note': P.push(like(v)); return "EXISTS(SELECT 1 FROM notetypes t WHERE t.id=n.ntid AND t.name LIKE ? ESCAPE '\\')";
    case 'card':
      if (/^\d+$/.test(v)) { P.push(+v - 1); return 'c.ord=?'; }
      P.push(like(v)); return "(SELECT json_extract(t.templates,'$['||(CASE WHEN t.cloze THEN 0 ELSE c.ord END)||'].name') FROM notetypes t WHERE t.id=n.ntid) LIKE ? ESCAPE '\\'";
    case 'is': {
      const o = { new: 'c.state=0', learn: 'c.state IN (1,3)', review: 'c.state IN (2,3)', suspended: 'c.suspended=1', buried: `c.buried>=${t}`,
        due: `(c.suspended=0 AND c.buried<${t} AND ((c.state=2 AND c.due<=${t}) OR (c.state IN (1,3) AND c.due<${dayStart(t + 1, tz(), settings().rollover)})))` };
      if (!Object.hasOwn(o, v)) throw bad(`“is:${v}” isn’t a search I know. Try new, learn, review, due, suspended or buried.`); return o[v];
    }
    case 'flag': { const f = FLAGS[v.toLowerCase()] ?? num(v); P.push(f); return 'c.flag=?'; }
    case 'nid': case 'cid': { const ids = v.split(',').map(num); P.push(...ids); return `${key === 'nid' ? 'n' : 'c'}.id IN (${ids.map(() => '?').join(',')})`; }
    case 'did': P.push(num(v)); return 'c.did=?';
    case 'added': P.push(cutoffMs(num(v))); return 'c.id>=?';
    case 'edited': P.push(cutoffMs(num(v))); return 'n.mod>=?';
    case 'introduced': P.push(t - Math.max(1, num(v)) + 1); return '(SELECT min(day) FROM revlog r WHERE r.cid=c.id)>=?';
    case 'rated': { const [d, e] = v.split(':'); P.push(t - Math.max(1, num(d)) + 1); if (e) P.push(num(e)); return `EXISTS(SELECT 1 FROM revlog r WHERE r.cid=c.id AND r.day>=?${e ? ' AND r.rating=?' : ''})`; }
    // Missed in the last few days, and not yet put right in practice or a quiz.
    case 'mistake': P.push(t - Math.max(1, num(v)) + 1); return 'EXISTS(SELECT 1 FROM revlog r WHERE r.cid=c.id AND r.rating=1 AND r.imported=0 AND r.day>=?) AND NOT EXISTS(SELECT 1 FROM revlog g WHERE g.cid=c.id AND g.kind>=4 AND g.rating>1 AND g.id>(SELECT max(id) FROM revlog b WHERE b.cid=c.id AND b.rating=1))';
    case 'resched': P.push(t - Math.max(1, num(v)) + 1); return 'EXISTS(SELECT 1 FROM revlog r WHERE r.cid=c.id AND r.day>=?)';
    case 'prop': {
      const p = /^(ivl|due|reps|lapses|s|d|pos)(<=|>=|!=|=|<|>)(-?[\d.]+)$/.exec(v); if (!p) throw bad('Use prop: like prop:ivl>=21, prop:lapses>3, prop:due=1, prop:s<10 or prop:d>7');
      P.push(num(p[3]));
      const col = { ivl: 'c.ivl', reps: 'c.reps', lapses: 'c.lapses', s: 'c.stability', d: 'c.difficulty', due: `(c.due-${t})`, pos: 'c.due' }[p[1]];
      const guard = p[1] === 'due' ? 'c.state=2 AND ' : p[1] === 'pos' ? 'c.state=0 AND ' : ''; return `(${guard}${col}${p[2]}?)`;
    }
    case 're': P.push(v.replace(/\\\\/g, '\\')); return "re_match(?,replace(n.flds,char(31),char(10)))";
    case 'dupe': { const c = v.indexOf(','); P.push(num(v.slice(0, c)), v.slice(c + 1)); return '(n.ntid=? AND n.first=?)'; }
    case 'w': P.push(`\\b${v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '\\S*')}\\b`); return "re_match(?,strip_html(replace(n.flds,char(31),' ')))";
    default: {
      const cond = []; const seen = new Set();
      for (const nt of all('SELECT id,fields FROM notetypes')) {
        JSON.parse(nt.fields).forEach((f, i) => {
          if (f.name.toLowerCase() !== key) return; seen.add(nt.id);
          if (v.startsWith('re:')) { P.push(v.slice(3).replace(/\\\\/g, '\\')); cond.push(`(n.ntid=${nt.id} AND re_match(?,nth_field(n.flds,${i})))`); } else { P.push(like(v)); cond.push(`(n.ntid=${nt.id} AND strip_html(nth_field(n.flds,${i})) LIKE ? ESCAPE '\\')`); }
        });
      }
      if (!seen.size) throw bad(`No field or filter is called “${m[1]}”. To search for the text itself, put a backslash before the colon or search the words separately.`);
      return `(${cond.join(' OR ')})`;
    }
  }
}
export function findCards(q, { order = 'n.sfld COLLATE NOCASE, c.ord', limit = -1, extra = '1' } = {}) {
  const { where, params } = compile(q);
  return all(`SELECT c.id FROM cards c JOIN notes n ON n.id=c.nid WHERE ${where} AND ${extra} ORDER BY ${order} LIMIT ${Number(limit)}`, ...params).map((r) => r.id);
}
