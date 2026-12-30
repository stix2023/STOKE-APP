// What to study next, and what happens when you answer.
import { all, get, run, today, dayOf, settings, tz, undoable, DEFAULT_PRESET, newId, setRaw, hooks } from './db.js';
import { clock, dayStart, DAY } from './time.js';
import { outcomes, NEW, LEARN, REVIEW, RELEARN } from './sched.js';
import { renderCard } from './render.js';
import { notetype, fieldMap, bad, inList, packTags, subtree, emptyFiltered, ensureDeck, nextPos, cleanDeckName, deckByName } from './notes.js';
import { findCards, deckQuery } from './search.js';
import { computeStreak, isMilestone, repairOf } from './streak.js';
import { examOf, dayOfDate, pace, settle, shareOf } from './planner.js';

export const preset = (id) => { const r = get('SELECT * FROM presets WHERE id=?', id) || get('SELECT * FROM presets WHERE id=1'); return { id: r.id, name: r.name, config: { ...DEFAULT_PRESET, ...JSON.parse(r.config) } }; };
let skipped = ''; // cards put aside for later in this sitting
const live = (t) => `c.suspended=0 AND c.buried<${t}`;
/** A card's question on one line, without the marks that only matter to the maths renderer. */
export const plainLabel = (s) => String(s || '').replace(/\\[()[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
/** A deck's colours, or those of the nearest deck above it. */
export function lookOf(name) { const parts = String(name || '').split('::'); const out = {}; for (; parts.length; parts.pop()) { const l = get('SELECT look FROM decks WHERE name=?', parts.join('::'))?.look; if (l) for (const [k, v] of Object.entries(JSON.parse(l))) out[k] ??= v; } return out; }
const tomorrow = () => dayStart(today() + 1, tz(), settings().rollover);

/** All decks with today's counts, limits applied the way Anki does (a parent caps its children). */
export function deckTree() {
  const t = today(); const now = clock.now(); const byId = new Map();
  const decks = all('SELECT * FROM decks').map((d) => ({ ...d, filtered: d.filtered && JSON.parse(d.filtered), extra: d.extra && JSON.parse(d.extra) }));
  decks.sort((a, b) => { const x = a.name.toLowerCase().split('::'), y = b.name.toLowerCase().split('::'); for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = x[i].localeCompare(y[i], undefined, { numeric: true }); if (c) return c; } return x.length - y.length; });
  const presets = new Map(all('SELECT id FROM presets').map((p) => [p.id, preset(p.id)])); const names = new Map(); const quiet = shareOf(t);
  for (const d of decks) {
    const p = (presets.get(d.preset) || presets.get(1)).config; const ex = d.extra?.day === t ? d.extra : { new: 0, review: 0 };
    d.cfg = p; d.own = { new: 0, learn: 0, review: 0, total: 0, learnNow: 0 }; d.kids = [];
    d.limNew = d.filtered ? Infinity : Math.ceil(p.newPerDay * quiet) + ex.new; d.limRev = d.filtered ? Infinity : p.reviewsPerDay + ex.review; d.doneNew = d.doneRev = 0;
    byId.set(d.id, d); names.set(d.name.toLowerCase(), d);
    const cut = d.name.lastIndexOf('::'); d.parent = cut > 0 ? names.get(d.name.slice(0, cut).toLowerCase()) ?? null : null; d.parent?.kids.push(d);
  }
  for (const r of all(`SELECT did,
      sum(state=0 AND ${live(t)}) n, sum(state IN (1,3) AND due<? AND ${live(t)}) l, sum(state IN (1,3) AND due<=? AND ${live(t)}) ln,
      sum(state=2 AND (due<=? OR odid<>0) AND ${live(t)}) r, count(*) total FROM cards c GROUP BY did`, tomorrow(), now + settings().learnAhead * 60000, t)) {
    const d = byId.get(r.did); if (d) d.own = { new: r.n, learn: r.l, learnNow: r.ln, review: r.r, total: r.total };
  }
  for (const r of all('SELECT did, sum(prev=0) n, sum(prev=2) r FROM revlog WHERE day=? AND imported=0 AND kind<4 GROUP BY did', t)) {
    for (let d = byId.get(r.did); d; d = d.parent) { d.doneNew += r.n; d.doneRev += r.r; }
  }
  // An exam raises the number of new cards just enough to get through them all in time.
  const under = (d, f) => d.own[f] + d.kids.reduce((a, k) => a + (k.filtered ? 0 : under(k, f)), 0);
  for (const d of decks) if (d.exam && !d.filtered && dayOfDate(d.exam) >= t) {
    const left = under(d, 'new'); const need = pace(dayOfDate(d.exam), left, d.doneNew, t); d.plan = { date: d.exam, days: dayOfDate(d.exam) - t, left, need, total: under(d, 'total') };
    (function lift(x) { x.limNew = Math.max(x.limNew, need); x.kids.forEach(lift); })(d); for (let p = d.parent; p; p = p.parent) p.limNew = Math.max(p.limNew, need + p.doneNew - d.doneNew);
  }
  const visit = (d) => {
    const s = { ...d.own }; for (const k of d.kids) { visit(k); if (k.filtered && !d.filtered) { /* counts of nested custom study decks still roll up */ } for (const f of Object.keys(s)) s[f] += k.counts[f]; }
    d.leftNew = Math.max(0, d.limNew - d.doneNew); d.leftRev = Math.max(0, d.limRev - d.doneRev);
    d.counts = { ...s, new: Math.min(s.new, d.leftNew), review: Math.min(s.review, d.leftRev) };
  };
  decks.filter((d) => !d.parent).forEach(visit);
  return { decks, byId };
}
export function totals(tree = deckTree()) {
  const o = { new: 0, learn: 0, review: 0 }; for (const d of tree.decks) if (!d.parent) for (const k of Object.keys(o)) o[k] += d.counts[k]; return o;
}
const REV_ORDER = { due: "c.due, mix_hash(c.id,?)", random: 'mix_hash(c.id,?)', short: 'c.ivl, mix_hash(c.id,?)', long: 'c.ivl DESC, mix_hash(c.id,?)', overdue: '(? * 0 + ? - c.due + 0.0)/max(c.ivl,1) DESC', hard: 'c.difficulty DESC, mix_hash(c.id,?)', added: 'c.nid, mix_hash(c.id,?)' };

/** The next card id for a deck (or null). Stateless, so several devices can be open at once. */
export function pick(did, tree = deckTree()) {
  const root = tree.byId.get(did); if (!root) throw bad('That deck no longer exists', 404);
  const t = today(); const now = clock.now(); const sub = []; const newIds = []; const revIds = [];
  (function walk(d, nOk, rOk) { nOk &&= d.leftNew > 0; rOk &&= d.leftRev > 0; sub.push(d.id); if (nOk) newIds.push(d.id); if (rOk) revIds.push(d.id); d.kids.forEach((k) => walk(k, nOk, rOk)); })(root, true, true);
  const learn = (until) => get(`SELECT c.id FROM cards c WHERE c.did IN (${sub})${skipped} AND c.state IN (1,3) AND c.due<=? AND ${live(t)} ORDER BY c.due LIMIT 1`, until)?.id;
  const l = learn(now); if (l) return l;
  if (root.filtered) { const f = get(`SELECT c.id FROM cards c WHERE c.did=?${skipped} AND c.state IN (0,2) AND ${live(t)} ORDER BY c.fpos LIMIT 1`, did); return f?.id ?? learn(now + settings().learnAhead * 60000) ?? null; }
  const { new: n, review: r } = root.counts; const cfg = root.cfg;
  const getNew = () => n > 0 && newIds.length && get(`SELECT c.id FROM cards c WHERE c.did IN (${newIds})${skipped} AND c.state=0 AND ${live(t)} ORDER BY ${cfg.newOrder === 'random' ? `mix_hash(c.nid,${t}),c.ord` : cfg.newOrder === 'newest' ? 'c.nid DESC,c.ord' : 'c.due,c.nid,c.ord'} LIMIT 1`)?.id;
  const getRev = () => {
    if (!(r > 0 && revIds.length)) return null;
    const ord = cfg.reviewOrder in REV_ORDER ? cfg.reviewOrder : 'due';
    return get(`SELECT c.id FROM cards c WHERE c.did IN (${revIds})${skipped} AND c.state=2 AND (c.due<=${t} OR c.odid<>0) AND ${live(t)} ORDER BY ${REV_ORDER[ord]} LIMIT 1`, ...(ord === 'overdue' ? [t, t] : [t]))?.id;
  };
  let newFirst = cfg.newMix === 'first';
  if (cfg.newMix === 'mix' && n > 0 && r > 0) {
    // Spread the remaining new cards evenly through the remaining reviews.
    const every = Math.max(2, Math.ceil((n + r) / n)); newFirst = (root.doneNew + root.doneRev) % every === every - 1;
  }
  return (newFirst ? getNew() || getRev() : getRev() || getNew()) || learn(now + settings().learnAhead * 60000) || null;
}
const human = (o) => { if (o.secs == null) { const d = o.ivl; return d < 31 ? `${d}d` : d < 365 ? `${+(d / 30.4).toFixed(1)}mo` : `${+(d / 365).toFixed(1)}y`; } const s = o.secs; return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${+(s / 3600).toFixed(1)}h` : `${Math.round(s / 86400)}d`; };
const homeCfg = (c) => preset(get('SELECT preset p FROM decks WHERE id=?', c.odid || c.did)?.p ?? 1).config;
/** The four outcomes, settled on real days: around easy days, and back before an exam. */
function outlook(c, cfg) { const o = outcomes(c, cfg, elapsedOf(c)); const exam = examOf(get('SELECT name FROM decks WHERE id=?', c.odid || c.did)?.name); for (const g of [1, 2, 3, 4]) if (o[g].state === REVIEW) o[g].ivl = settle(o[g].ivl, c, exam); return o; }
const elapsedOf = (c) => (c.last_review ? Math.max(0, today() - dayOf(c.last_review)) : 0);
const previewOnly = (c) => { if (!c.odid) return false; const f = get('SELECT filtered f FROM decks WHERE id=?', c.did)?.f; return !!f && JSON.parse(f).reschedule === false; };

export function cardView(cid) {
  const c = get('SELECT * FROM cards WHERE id=?', cid); if (!c) throw bad('That card no longer exists', 404);
  const n = get('SELECT * FROM notes WHERE id=?', c.nid); const nt = notetype(n.ntid); const deck = get('SELECT name FROM decks WHERE id=?', c.odid || c.did)?.name ?? '';
  const tpl = nt.templates[nt.cloze ? 0 : c.ord] ?? nt.templates[0]; const cfg = homeCfg(c); const o = outlook(c, cfg); const pv = previewOnly(c);
  const r = renderCard({ nt, tpl, ord: c.ord, fields: fieldMap(nt, n.flds), special: { Tags: n.tags.trim(), Deck: deck, Subdeck: deck.split('::').pop(), Card: tpl.name, Type: nt.name, CardFlag: c.flag ? `flag${c.flag}` : '' } });
  return { id: c.id, nid: c.nid, state: c.state, flag: c.flag, marked: / marked /i.test(n.tags), color: c.color || lookOf(deck).card || null, ownColor: c.color, label: plainLabel(n.sfld || n.first), deck, css: nt.css, ord: c.ord, ...r,
    preview: pv, intervals: pv ? { 1: 'again', 2: '', 3: '', 4: 'done' } : { 1: human(o[1]), 2: human(o[2]), 3: human(o[3]), 4: human(o[4]) },
    autoplay: cfg.autoplay, showTimer: cfg.showTimer, maxAnswerSecs: cfg.maxAnswerSecs };
}
export function next(did, forceCard = null, skip = []) {
  const tree = deckTree(); const root = tree.byId.get(did); if (!root) throw bad('That deck no longer exists', 404);
  let cid = forceCard && get('SELECT id FROM cards WHERE id=?', forceCard)?.id; if (!cid && skip.length) { skipped = ` AND c.id NOT IN (${inList(skip)})`; try { cid = pick(did, tree); } finally { skipped = ''; } } const again = !cid && skip.length > 0; cid ||= pick(did, tree);
  const res = { deck: { id: root.id, name: root.name, filtered: root.filtered, description: root.description, look: lookOf(root.name) }, skipsUsedUp: again, counts: root.counts, card: cid ? cardView(cid) : null };
  if (!cid) {
    const ids = subtree(did).map((d) => d.id); const t = today();
    const x = get(`SELECT sum(state IN (1,3) AND ${live(t)}) l, min(CASE WHEN state IN (1,3) AND ${live(t)} THEN due END) at, sum(state=0 AND ${live(t)}) n, sum(state=2 AND due<=${t} AND ${live(t)}) r, sum(buried>=${t} AND suspended=0) b, sum(state=2 AND due<=${t + 1} AND suspended=0) tm, count(*) total FROM cards c WHERE did IN (${ids})`);
    res.finished = { nextLearnAt: x.l ? x.at : null, moreNew: x.n || 0, moreReviews: x.r || 0, buried: x.b || 0, dueTomorrow: x.tm || 0, total: x.total };
  }
  return res;
}
/** When the goal unlocks, or 0 if it can be changed now. */
export const goalLocked = () => { const u = settings().goalLock || 0; return u > clock.now() ? u : 0; };
export function lockGoal(days) { if (goalLocked()) throw bad('Your goal is already locked'); if (![7, 14, 30, 60, 90].includes(days)) throw bad('Choose how long to lock it'); setRaw('app', { ...settings(), goalLock: clock.now() + days * DAY }); return goalLocked(); }
export function streakInfo() {
  const t = today(); const days = all('SELECT day FROM streak_days').map((r) => r.day);
  const repaired = all('SELECT day FROM streak_repairs').map((r) => r.day);
  return { ...computeStreak(days, t, repaired), repaired, repair: repairOf(days, t, repaired, settings().goal), today: t, goal: settings().goal, goalAny: settings().goalAny, goalLock: goalLocked(), todayCount: get('SELECT count(*) c FROM revlog WHERE day=? AND imported=0', t).c, days };
}
/** Marks today done once the goal is met (or there is nothing left to study). Returns streak info if it just happened. */
export function updateToday() {
  const t = today(); const done = get('SELECT 1 x FROM streak_days WHERE day=?', t);
  const n = get('SELECT count(*) c FROM revlog WHERE day=? AND imported=0', t).c; if (!n) return null;
  const won = n >= settings().goal * 2 ? streakInfo().repair : null; if (won) for (const d of won.missed) run('INSERT OR IGNORE INTO streak_repairs VALUES(?)', d); else if (done) return null;
  if (!won && n < settings().goal) { if (!settings().goalAny) return null; const k = totals(); if (k.new + k.learn + k.review > 0) return null; }
  if (!done) run('INSERT INTO streak_days VALUES(?)', t); const s = streakInfo(); return { ...s, ...(won && { mended: won.n }), milestone: isMilestone(s.current) };
}
hooks.changed = updateToday; // burying, suspending or deleting the last card due finishes the day too
export const counted = () => !!get('SELECT 1 x FROM streak_days WHERE day=?', today());
export function answer(cid, rating, timeMs) {
  if (![1, 2, 3, 4].includes(rating)) throw bad('Bad rating');
  const c = get('SELECT * FROM cards WHERE id=?', cid); if (!c) throw bad('That card no longer exists', 404);
  return undoable('Review', () => {
    const now = clock.now(); const t = today(); const cfg = homeCfg(c); const home = c.odid || c.did; const time = Math.max(0, Math.min(cfg.maxAnswerSecs * 1000, Math.round(timeMs) || 0)); let leech = false;
    const log = (kind, ivl, s, d) => run('INSERT INTO revlog(id,cid,did,rating,prev,kind,ivl,last_ivl,stability,difficulty,time_ms,day) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', newId('revlog'), cid, home, rating, c.state, kind, ivl, c.ivl, s, d, time, t);
    if (previewOnly(c)) {
      if (rating === 1) run('UPDATE cards SET fpos=(SELECT max(fpos)+1 FROM cards WHERE did=?) WHERE id=?', c.did, cid); else run('UPDATE cards SET did=odid,odid=0,fpos=0 WHERE id=?', cid);
      log(4, c.ivl, c.stability, c.difficulty);
    } else {
      const o = outlook(c, cfg)[rating]; const early = c.odid && c.state === REVIEW && c.due > t;
      const due = o.state === REVIEW ? t + o.ivl : o.secs >= 86400 ? dayStart(t + Math.round(o.secs / 86400), tz(), settings().rollover) : now + o.secs * 1000;
      const lapses = c.lapses + (o.lapse ? 1 : 0); const back = c.odid && o.state === REVIEW;
      run('UPDATE cards SET state=?,step=?,due=?,ivl=?,stability=?,difficulty=?,reps=reps+1,lapses=?,last_review=?,did=?,odid=? WHERE id=?', o.state, o.step, due, o.state === REVIEW ? o.ivl : c.state === REVIEW || c.state === RELEARN ? c.ivl : 0, o.stability, o.difficulty, lapses, now, back ? c.odid : c.did, back ? 0 : c.odid, cid);
      if (o.lapse && cfg.leechThreshold > 0 && lapses >= cfg.leechThreshold && (lapses - cfg.leechThreshold) % Math.max(1, Math.ceil(cfg.leechThreshold / 2)) === 0) {
        leech = true; run('UPDATE notes SET tags=? WHERE id=?', packTags(get('SELECT tags t FROM notes WHERE id=?', c.nid).t + ' leech'), c.nid); if (cfg.leechAction === 'suspend') run('UPDATE cards SET suspended=1 WHERE id=?', cid);
      }
      log(early ? 3 : { [NEW]: 0, [LEARN]: 0, [REVIEW]: 1, [RELEARN]: 2 }[c.state], o.state === REVIEW ? o.ivl : -o.secs, o.stability, o.difficulty);
      if (cfg.buryNew) run('UPDATE cards SET buried=? WHERE nid=? AND id<>? AND state=0', t, c.nid, cid);
      if (cfg.buryReview) run('UPDATE cards SET buried=? WHERE nid=? AND id<>? AND state=2 AND due<=?', t, c.nid, cid, t);
    }
    return { leech, streak: updateToday() };
  }, { cid });
}

/* ---- Custom study ---- */
const F_ORDER = { random: 'random()', due: 'c.state DESC,c.due', oldest: 'c.last_review', added: 'c.nid', latestAdded: 'c.nid DESC', lapses: 'c.lapses DESC', short: 'c.ivl' };
export function rebuildFiltered(id) {
  const d = get('SELECT * FROM decks WHERE id=?', id); if (!d?.filtered) throw bad('That isn’t a custom study deck'); const f = JSON.parse(d.filtered);
  return undoable('Build custom study deck', () => {
    emptyFiltered(id);
    const ids = findCards(f.search, { order: F_ORDER[f.order] || F_ORDER.random, limit: Math.min(9999, Math.max(1, f.limit | 0)), extra: `c.odid=0 AND c.suspended=0 AND c.buried<${today()} AND c.state IN (0,2)` });
    ids.forEach((c, i) => run('UPDATE cards SET odid=did,did=?,fpos=? WHERE id=?', id, i + 1, c)); return ids.length;
  });
}
export function createFiltered(name, f) {
  return undoable('Create custom study deck', () => {
    const base = cleanDeckName(name || 'Custom study'); let nm = base; const e = deckByName(nm);
    let id; if (e?.filtered) id = e.id; else { for (let i = 2; deckByName(nm); i++) nm = `${base} ${i}`; id = ensureDeck(nm); }
    run('UPDATE decks SET filtered=? WHERE id=?', JSON.stringify({ search: f.search || '', limit: f.limit || 100, order: f.order || 'random', reschedule: f.reschedule !== false, ...(f.auto && { auto: true }) }), id);
    const n = rebuildFiltered(id); if (!n) throw bad('No cards match, so there’s nothing to study there'); return { id, count: n };
  });
}
/** Cards missed in the last week that haven't been put right since. */
export const mistakes = () => findCards('mistake:7', { extra: "c.suspended=0 AND c.state IN (0,2) AND (c.odid=0 OR c.did IN (SELECT id FROM decks WHERE filtered LIKE '%\"auto\":true%'))" });
export function studyMistakes() { letGo(); if (!mistakes().length) throw bad('No mistakes to go over. Nice.'); return createFiltered('My mistakes', { search: 'mistake:7', limit: 50, order: 'lapses', reschedule: false, auto: true }); }
/** Sends cards from a mistakes session back to their own decks, so a session left halfway doesn't hold on to them. */
export function letGo() { for (const d of all("SELECT id FROM decks WHERE filtered LIKE '%\"auto\":true%'")) if (get('SELECT 1 x FROM cards WHERE did=?', d.id)) emptyFiltered(d.id); }
export function customStudy(did, { kind, amount, tags }) {
  const d = get('SELECT * FROM decks WHERE id=?', did); if (!d) throw bad('That deck no longer exists', 404); const n = Math.max(1, Math.min(9999, amount | 0)); const q = deckQuery(d.name);
  if (kind === 'moreNew' || kind === 'moreReviews') {
    return undoable('Increase today’s limit', () => {
      const t = today();
      // Raise the ancestors and children too, otherwise their own limits would still block the cards.
      const parts = d.name.split('::'); const anc = parts.slice(0, -1).map((_, i) => get('SELECT * FROM decks WHERE name=?', parts.slice(0, i + 1).join('::'))).filter(Boolean);
      for (const x of [...anc, ...subtree(did)]) {
        const e = x.extra ? JSON.parse(x.extra) : null; const cur = e?.day === t ? e : { day: t, new: 0, review: 0 }; cur[kind === 'moreNew' ? 'new' : 'review'] += n; run('UPDATE decks SET extra=? WHERE id=?', JSON.stringify(cur), x.id);
      }
      return { id: did };
    });
  }
  const tagQ = tags?.length ? ` (${tags.map((x) => `"tag:${x}"`).join(' or ')})` : '';
  const k = { forgotten: { search: `${q} rated:${n}:1`, limit: 9999, order: 'random', reschedule: false }, ahead: { search: `${q} is:review prop:due<=${n}`, limit: 9999, order: 'due' }, preview: { search: `${q} is:new added:${n}`, limit: 9999, order: 'added', reschedule: false }, cram: { search: `${q}${tagQ}`, limit: n, order: 'random', reschedule: false } }[kind];
  if (!k) throw bad('Unknown custom study type'); return createFiltered('Custom study', k);
}
export { setRaw, DAY, nextPos };
