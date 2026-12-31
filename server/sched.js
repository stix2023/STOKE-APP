// Scheduling: Anki-style learning steps around the FSRS memory model.
import { fsrs, generatorParameters, default_w } from 'ts-fsrs';
import { hash } from './db.js';

export const NEW = 0, LEARN = 1, REVIEW = 2, RELEARN = 3;
const engines = new Map();
export function engine(cfg) {
  const w = [17, 19, 21].includes(cfg.params?.length) ? cfg.params : default_w;
  const key = JSON.stringify([w, cfg.retention, cfg.maxInterval]);
  if (!engines.has(key)) {
    if (engines.size > 50) engines.clear();
    engines.set(key, fsrs(generatorParameters({ w: [...w], request_retention: cfg.retention, maximum_interval: cfg.maxInterval, enable_fuzz: false, enable_short_term: true })));
  }
  return engines.get(key);
}
export function parseSteps(s) {
  return String(s || '').trim().split(/[\s,]+/).filter(Boolean).map((x) => {
    const m = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(x);
    if (!m || !+m[1]) throw Object.assign(new Error(`“${x}” isn't a valid step. Use values like 30s, 10m, 1h or 1d.`), { status: 400 });
    return Math.round(+m[1] * { s: 1, m: 60, h: 3600, d: 86400, '': 60 }[m[2]]);
  });
}
/** A person's own list of days between reviews, like "1 3 7 14 30". */
export function parseGaps(s) {
  const l = String(s || '').trim().split(/[\s,]+/).filter(Boolean).map((x) => { const m = /^(\d{1,4})d?$/.exec(x); if (!m || !+m[1] || +m[1] > 3650) throw Object.assign(new Error(`“${x}” isn’t a number of days. Use a list like 1 3 7 14 30.`), { status: 400 }); return +m[1]; });
  const no = !l.length ? 'Enter at least one gap, like 1 3 7 14 30' : l.length > 20 ? 'Use at most 20 gaps' : l.some((x, i) => i && x <= l[i - 1]) ? 'Each gap has to be longer than the one before' : ''; if (no) throw Object.assign(new Error(no), { status: 400 }); return l;
}
/** Small random spread so cards added together drift apart. Same range as Anki. */
export function fuzz(ivl, seed, max) {
  if (ivl < 2.5) return Math.max(1, Math.round(ivl));
  let d = 1;
  for (const [a, b, f] of [[2.5, 7, 0.15], [7, 20, 0.1], [20, Infinity, 0.05]]) d += f * Math.max(0, Math.min(ivl, b) - a);
  const lo = Math.max(2, Math.round(ivl - d)); const hi = Math.min(max, Math.round(ivl + d));
  return Math.min(max, lo + (hash(String(seed)) % (Math.max(0, hi - lo) + 1)));
}
/**
 * All four possible outcomes for a card.
 * @returns {1..4: {state, step, secs|null, ivl, stability, difficulty, lapse}}
 */
export function outcomes(card, cfg, elapsedDays) {
  const f = engine(cfg);
  const mem = card.state !== NEW && card.stability ? { stability: card.stability, difficulty: card.difficulty } : null;
  const out = {};
  const m = {}; for (const g of [1, 2, 3, 4]) m[g] = f.next_state(mem, mem ? Math.max(0, elapsedDays) : 0, g);
  const max = cfg.maxInterval; const seed = `${card.id}:${card.reps}`;
  const raw = (g) => f.next_interval(m[g].stability, 0);
  const fz = (g) => Math.min(max, fuzz(raw(g), seed, max));
  const rev = (g, ivl) => ({ state: REVIEW, step: 0, secs: null, ivl: Math.min(max, ivl), ...m[g] });
  const learning = (g, state, step, secs) => ({ state, step, secs, ivl: 0, ...m[g] });

  if (cfg.spacing === 'gaps') { // the person's own gaps; the memory model keeps watching, so switching back works
    const G = parseGaps(cfg.gaps); const g = (i) => G[Math.min(i, G.length - 1)]; const to = (r, i) => ({ state: REVIEW, step: 0, secs: null, ivl: g(i), ...m[r] });
    if (card.state === REVIEW) { let at = 0; G.forEach((x, i) => { if (Math.abs(x - card.ivl) <= Math.abs(G[at] - card.ivl)) at = i; }); const re = parseSteps(cfg.relearnSteps); out[1] = { ...(re.length ? learning(1, RELEARN, 0, re[0]) : to(1, 0)), lapse: true }; out[2] = to(2, at); out[3] = to(3, at + 1); out[4] = to(4, at + 2); return out; }
    const o = outcomes(card, { ...cfg, spacing: 'auto' }, elapsedDays); for (const [r, i] of [[1, 0], [2, 0], [3, 0], [4, 1]]) if (o[r].state === REVIEW) o[r].ivl = g(i); return o;
  }
  if (card.state === REVIEW) {
    const re = parseSteps(cfg.relearnSteps);
    out[1] = { ...(re.length ? learning(1, RELEARN, 0, re[0]) : rev(1, fz(1))), lapse: true };
    const h = fz(2); const g = Math.max(h + 1, fz(3)); const e = Math.max(g + 1, fz(4));
    out[2] = rev(2, Math.max(1, h)); out[3] = rev(3, g); out[4] = rev(4, e);
    return out;
  }
  const relearning = card.state === RELEARN;
  const st = relearning ? RELEARN : LEARN;
  const steps = parseSteps(relearning ? cfg.relearnSteps : cfg.learnSteps);
  const cur = card.state === NEW ? 0 : Math.min(card.step, Math.max(0, steps.length - 1));
  const goodIvl = Math.max(1, fz(3));
  if (!steps.length) {
    const a = Math.max(1, fz(1)); const h = Math.max(a, fz(2)); const g = Math.max(h, goodIvl);
    out[1] = rev(1, a); out[2] = rev(2, h); out[3] = rev(3, g); out[4] = rev(4, Math.max(g + 1, fz(4)));
    return out;
  }
  out[1] = learning(1, st, 0, steps[0]);
  const hard = cur === 0 ? (steps.length > 1 ? Math.round((steps[0] + steps[1]) / 2) : Math.min(Math.round(steps[0] * 1.5), steps[0] + 86400)) : steps[cur];
  out[2] = learning(2, st, cur, hard);
  out[3] = cur + 1 < steps.length ? learning(3, st, cur + 1, steps[cur + 1]) : rev(3, goodIvl);
  out[4] = rev(4, Math.max(goodIvl + 1, fz(4)));
  return out;
}
/** FSRS memory for a card that only has old-style ease/interval data (Anki's formula). */
export function memoryFromSm2(ease, ivl, retention = 0.9) {
  const w = default_w; const decay = -w[20]; const factor = 0.9 ** (1 / decay) - 1;
  const stability = Math.max(0.1, Math.max(ivl, 1) * factor / (retention ** (1 / decay) - 1));
  const d = 11 - (ease - 1) / (Math.exp(w[8]) * stability ** -w[9] * Math.expm1((1 - retention) * w[10]));
  return { stability, difficulty: Math.min(10, Math.max(1, d)) };
}
/** Replay a review history. rows: [{rating, day}] oldest first. */
export function replay(rows, cfg) {
  const f = engine(cfg); let s = null; let last = null;
  for (const r of rows) { s = f.next_state(s, last === null ? 0 : Math.max(0, r.day - last), r.rating); last = r.day; }
  return s;
}
/** Probability of recall now. */
export function retrievability(stability, elapsed, cfg) {
  const w = [17, 19].includes(cfg?.params?.length) ? null : (cfg?.params?.length ? cfg.params : default_w);
  const decay = w ? -w[20] : -0.5; const factor = 0.9 ** (1 / decay) - 1;
  return (1 + factor * elapsed / stability) ** decay;
}
