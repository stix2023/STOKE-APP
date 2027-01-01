// Things the study buddy brings up on the home page, taken from the person's own cards.
import crypto from 'node:crypto';
import { all, getRaw, setRaw, settings, today } from './db.js';
import { clock } from './time.js';
import { asked } from './quiz.js';
import { words } from './docs.js';
import { BUDDIES, buddyOf } from '../public/js/buddies.js';
import * as I from './ai.js';

const MATHS = /\\[([]/; const mark = (it, me) => crypto.createHash('sha1').update(`${me}|${it.q}|${it.a}`).digest('hex').slice(0, 12);
/** Cards already learned and not due soon come first, so a review is never given away. */
export function pick(n = 12) {
  const t = today(); const ids = all('SELECT id FROM cards WHERE suspended=0 AND NOT (state IN (1,3)) AND NOT (state=2 AND due<=?) ORDER BY state=0, random() LIMIT 60', t + 1).map((r) => r.id); const out = [];
  for (const id of ids) { if (out.length >= n) break; const it = asked(id); if (!it || !it.q || it.a.length > 170 || it.q.length > 170 || MATHS.test(it.a + it.q)) continue; out.push(it.cloze ? { cid: id, q: '', a: it.q.replace(/\[[^\]]*\]/, it.a), src: `${it.q} | ${it.a}` } : { cid: id, q: it.q, a: it.a, src: `${it.q} | ${it.a}` }); }
  return out;
}
let busy = false;
export function facts() {
  const s = settings(); if (s.factsOn === false || s.buddyOn === false) return []; const me = buddyOf(s); const l = pick(); const c = getRaw('facts') || {}; const out = l.map((x) => { const k = s.factsAi !== false && c.said?.[mark(x, me)]; return { cid: x.cid, q: x.q, a: x.a, ...(k && { text: k }) }; });
  if (l.length && s.factsAi !== false && I.view().ready && !busy && clock.now() - (c.at || 0) > 6 * 3600000 && out.some((x) => !x.text)) { busy = true; learn(l.filter((_, i) => !out[i].text), me).catch((e) => console.error('Buddy facts:', e.message)).finally(() => { busy = false; }); } return out;
}
/** Has the assistant put cards into the buddy's own words. Anything that lost the answer on the way is thrown out. */
export async function learn(l, me) {
  setRaw('facts', { ...(getRaw('facts') || {}), at: clock.now() }); const said = await I.retell(l.map((x) => x.src), BUDDIES[me]); const c = getRaw('facts') || {}; const keep = { ...c.said };
  l.forEach((x, i) => { const t = String(said[i] || '').replace(/\s+/g, ' ').trim(); const need = words(x.src.split(' | ').pop()).sort((a, b) => b.length - a.length)[0]; if (t && t.length <= 240 && (!need || words(t).includes(need))) keep[mark(x, me)] = t; }); setRaw('facts', { at: c.at, said: Object.fromEntries(Object.entries(keep).slice(-300)) });
}
/** Forgets a line the person reported, so the buddy never says it again. */
export function unsay(text) {
  const c = getRaw('facts'); const hit = Object.entries(c?.said || {}).filter(([, t]) => t === text); if (!hit.length) return;
  const gone = new Set(hit.map(([k]) => k)); setRaw('facts', { ...c, said: Object.fromEntries(Object.entries(c.said).filter(([k]) => !gone.has(k))) });
}
