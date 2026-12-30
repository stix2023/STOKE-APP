// Three small goals a day. Which ones is decided once a day; how far along they are is worked out from what was done.
import { all, get, getRaw, setRaw, settings, today, tz, hash } from './db.js';
import { dayStart } from './time.js';
import { mistakes } from './queue.js';

const one = (sql, ...p) => get(sql, ...p).c || 0; const log = 'FROM revlog WHERE imported=0 AND day=?';
const QUESTS = {
  reviews: { text: (n) => `Review ${n} cards`, target: () => Math.max(5, Math.min(60, Math.ceil(settings().goal * 1.5))), at: (t) => one(`SELECT count(*) c ${log}`, t), to: '#/' },
  mistakes: { text: (n) => (n === 1 ? 'Fix a mistake' : `Fix ${n} mistakes`), target: () => Math.min(3, mistakes().length), at: (t) => one('SELECT count(DISTINCT r.cid) c FROM revlog r WHERE r.day=? AND r.kind>=4 AND r.rating>1 AND EXISTS(SELECT 1 FROM revlog b WHERE b.cid=r.cid AND b.rating=1 AND b.id<r.id AND b.day>=r.day-7)', t), to: 'mistakes' },
  quiz: { text: (n) => `Answer ${n} quiz questions`, target: () => (one('SELECT count(*) c FROM cards WHERE suspended=0') >= 4 ? 5 : 0), at: (t) => one(`SELECT count(*) c ${log} AND kind=5`, t), to: '#/quiz' },
  minutes: { text: (n) => `Study for ${n} minutes`, target: () => 5, at: (t) => Math.floor(one(`SELECT sum(time_ms) c ${log}`, t) / 60000), to: '#/' },
  row: { text: (n) => `Remember ${n} in a row`, target: () => 7, at: (t) => { let best = 0, run = 0; for (const r of all(`SELECT rating ${log} ORDER BY id`, t)) { run = r.rating > 1 ? run + 1 : 0; best = Math.max(best, run); } return best; }, to: '#/' },
  add: { text: (n) => `Add ${n} new cards`, target: () => 2, at: (t) => one('SELECT count(*) c FROM notes WHERE id>=? AND id<?', dayStart(t, tz(), settings().rollover), dayStart(t + 1, tz(), settings().rollover)), to: '#/add' },
  focus: { text: () => 'Finish a focus session', target: () => 1, at: (t) => one('SELECT count(*) c FROM focus WHERE day=? AND completed=1', t), to: '#/focus' },
};
export function quests() {
  if (settings().questsOn === false || !get('SELECT 1 x FROM cards')) return null; const t = today(); let q = getRaw('quests');
  if (q?.day !== t || !Array.isArray(q.list)) { const rest = Object.keys(QUESTS).filter((k) => k !== 'reviews').sort((a, b) => hash(`${t}:${a}`) - hash(`${t}:${b}`)); const list = [['reviews', QUESTS.reviews.target()]]; for (const k of rest) { if (list.length === 3) break; const n = QUESTS[k].target(); if (n > 0) list.push([k, n]); } q = { day: t, list }; setRaw('quests', q); }
  const l = q.list.filter(([k]) => Object.hasOwn(QUESTS, k)).map(([k, n]) => ({ key: k, text: QUESTS[k].text(n), n: Math.min(n, QUESTS[k].at(t)), of: n, to: QUESTS[k].to })); return { day: t, list: l, done: l.filter((x) => x.n >= x.of).length };
}
