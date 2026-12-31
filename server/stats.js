import { all, get, run, today, tz, dayOf, undoable } from './db.js';
import { localHM, dayToISO, clock } from './time.js';
import { subtree, inList, bad, chunk } from './notes.js';
import { preset, streakInfo } from './queue.js';
import { retrievability, replay } from './sched.js';

const ANKI = 13149; // 1 January 2006. Anything dated before Anki existed is a made-up date from an import.
export function stats(did, days) {
  const t = today(); const ids = did ? inList(subtree(did).map((d) => d.id)) : null; const cw = ids ? `(did IN (${ids}) OR odid IN (${ids}))` : '1'; const rw = ids ? `cid IN (SELECT id FROM cards WHERE ${cw})` : '1'; const from = days ? t - days + 1 : ANKI;
  const revs = all(`SELECT id,rating,prev,kind,last_ivl li,time_ms ms,day FROM revlog WHERE ${rw} AND day>=?`, from); const daily = new Map(); const hours = Array.from({ length: 24 }, () => [0, 0]); const buttons = { learning: [0, 0, 0, 0], young: [0, 0, 0, 0], mature: [0, 0, 0, 0] };
  for (const r of revs) {
    const kind = r.kind > 3 ? 'practice' : r.prev === 2 ? (r.li >= 21 ? 'mature' : 'young') : 'learning';
    if (!daily.has(r.day)) daily.set(r.day, { learning: 0, young: 0, mature: 0, practice: 0, ms: 0 }); const d = daily.get(r.day); d[kind]++; d.ms += r.ms; if (kind === 'practice') continue; /* quizzes and practice say nothing about the schedule */ buttons[kind][r.rating - 1]++;
    const h = hours[Math.floor(localHM(r.id, tz()) / 60)]; if (kind !== 'learning') { h[0]++; if (r.rating > 1) h[1]++; }
  }
  const ret = (a, b) => { const r = get(`SELECT sum(last_ivl<21) y, sum(last_ivl<21 AND rating>1) yp, sum(last_ivl>=21) m, sum(last_ivl>=21 AND rating>1) mp FROM revlog WHERE ${rw} AND prev=2 AND kind<4 AND day BETWEEN ? AND ?`, a, b); return { young: [r.yp || 0, r.y || 0], mature: [r.mp || 0, r.m || 0] }; };
  const cards = all(`SELECT state,due,ivl,stability s,difficulty d,suspended,last_review lr,CASE WHEN odid THEN odid ELSE did END home FROM cards WHERE ${cw}`); const states = { new: 0, learning: 0, young: 0, mature: 0, suspended: 0 }; const forecast = {}; const ivls = []; const diff = Array(10).fill(0); let known = 0; const cfgs = new Map(); const cfgOf = (id) => { if (!cfgs.has(id)) cfgs.set(id, preset(get('SELECT preset p FROM decks WHERE id=?', id)?.p ?? 1).config); return cfgs.get(id); };
  for (const c of cards) {
    if (c.suspended) { states.suspended++; continue; }
    states[c.state === 0 ? 'new' : c.state === 2 ? (c.ivl >= 21 ? 'mature' : 'young') : 'learning']++;
    if (c.state === 2) { const k = Math.max(0, c.due - t); (forecast[k] ??= { young: 0, mature: 0 })[c.ivl >= 21 ? 'mature' : 'young']++; ivls.push(c.ivl); }
    if (c.s) { diff[Math.min(9, Math.max(0, Math.floor((c.d - 1) / 9 * 10 + 1e-9)))]++; known += Math.min(1, retrievability(c.s, c.lr ? Math.max(0, t - dayOf(c.lr)) : 0, cfgOf(c.home))); }
  }
  const td = get(`SELECT count(*) c, coalesce(sum(time_ms),0) ms, sum(rating=1) again, coalesce(sum(kind>3),0) pr FROM revlog WHERE ${rw} AND day=? AND imported=0`, t); const added = {}; for (const c of all(`SELECT id FROM cards WHERE ${cw}`)) { const d = dayOf(c.id); if (d >= from) added[d] = (added[d] || 0) + 1; }
  return { today: t, todayISO: dayToISO(t), from: days ? from : Math.min(t, ...[...daily.keys()], ...Object.keys(added).map(Number)), reviewedToday: td.c, practiceToday: td.pr, msToday: td.ms, againToday: td.again || 0, daily: Object.fromEntries(daily), forecast, states, total: cards.length, ivls: histogram(ivls), difficulty: diff, buttons, hours, added, known: Math.round(known), avgIvl: ivls.length ? ivls.reduce((a, b) => a + b, 0) / ivls.length : 0,
    retention: { today: ret(t, t), yesterday: ret(t - 1, t - 1), week: ret(t - 6, t), month: ret(t - 29, t), year: ret(t - 364, t) }, calendar: Object.fromEntries(all(`SELECT day,count(*) c FROM revlog WHERE ${rw} AND day>? GROUP BY day`, t - 371).map((r) => [r.day, r.c])), streak: streakInfo() };
}
function histogram(v) { const b = [[1, 1], [2, 3], [4, 7], [8, 14], [15, 30], [31, 60], [61, 120], [121, 240], [241, 365], [366, Infinity]]; return b.map(([a, z]) => ({ label: z === Infinity ? '1y+' : a === z ? `${a}d` : `${a}–${z}d`, count: v.filter((x) => x >= a && x <= z).length })); }

export function cardInfo(cid) {
  const c = get('SELECT * FROM cards WHERE id=?', cid); if (!c) throw bad('That card no longer exists', 404);
  const cfg = preset(get('SELECT preset p FROM decks WHERE id=?', c.odid || c.did)?.p ?? 1); const r = get('SELECT count(*) n, sum(time_ms) ms FROM revlog WHERE cid=?', cid); const t = today();
  return { ...c, deck: get('SELECT name FROM decks WHERE id=?', c.odid || c.did)?.name, notetype: get('SELECT t.name n FROM notetypes t JOIN notes n ON n.ntid=t.id WHERE n.id=?', c.nid).n, preset: cfg.name, today: t, dueISO: c.state === 2 ? dayToISO(c.due) : null, reviews: r.n, totalMs: r.ms || 0, retrievability: c.stability ? retrievability(c.stability, c.last_review ? t - dayOf(c.last_review) : 0, cfg.config) : null, log: all('SELECT * FROM revlog WHERE cid=? ORDER BY id DESC LIMIT 200', cid) };
}

/** Fit FSRS parameters to the review history of every deck using this preset. */
export async function optimize(presetId) {
  let B; try { B = await import('@open-spaced-repetition/binding'); } catch { throw bad('The optimiser isn’t available on this server’s type of processor'); }
  const w = `cid IN (SELECT c.id FROM cards c JOIN decks d ON d.id=(CASE WHEN c.odid THEN c.odid ELSE c.did END) WHERE d.preset=${Number(presetId)})`; const rows = all(`SELECT cid,rating,prev,day FROM revlog WHERE ${w} AND kind<4 ORDER BY cid,id`); const items = []; const hist = new Map();
  for (const r of rows) { if (r.prev === 0 || !hist.has(r.cid)) hist.set(r.cid, { ok: r.prev === 0, rows: [] }); hist.get(r.cid).rows.push(r); }
  for (const { ok, rows: h } of hist.values()) { if (!ok) continue; const rv = h.map((r, i) => new B.FSRSBindingReview(r.rating, i ? Math.max(0, r.day - h[i - 1].day) : 0)); for (let i = 1; i < h.length; i++) if (h[i].day > h[i - 1].day) items.push(new B.FSRSBindingItem(rv.slice(0, i + 1))); }
  if (items.length < 400) throw bad(`Personalising needs about 400 reviews on later days; you have ${items.length} so far. The defaults work well until then.`);
  const params = (await B.computeParameters(items, { enableShortTerm: true })).map((x) => +x.toFixed(4)); if (!params.length) throw bad('There isn’t enough varied history to personalise yet');
  return { params, reviews: items.length };
}
/** After parameters change, recompute every card's memory from its history. */
export function recomputeMemory(presetId) {
  const cfg = preset(presetId).config;
  undoable('Update memory estimates', () => {
    const cards = all('SELECT c.id FROM cards c JOIN decks d ON d.id=(CASE WHEN c.odid THEN c.odid ELSE c.did END) WHERE d.preset=? AND c.state>0', presetId).map((c) => c.id);
    for (const ch of chunk(cards)) for (const id of ch) { const h = all('SELECT rating,day,prev FROM revlog WHERE cid=? AND kind<4 ORDER BY id', id); const s = h.findLastIndex((r) => r.prev === 0); if (s < 0) continue; const m = replay(h.slice(s), cfg); if (m) run('UPDATE cards SET stability=?,difficulty=? WHERE id=?', m.stability, m.difficulty, id); }
  });
}
export { clock };
