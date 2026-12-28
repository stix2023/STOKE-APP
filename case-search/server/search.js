// Situation → legal questions → candidate judgments → AI reads them → quotes checked against the collection.
import * as D from './db.js';
import { findQuote } from './text.js';

const READ = 8; const SHOW = 5; const BUDGET = 24000; const EDGE = 3000;

/** The whole judgment if it fits, otherwise its opening, its ending and the parts that matched. */
export function excerpt({ passages }, hits) {
  const keep = new Set(); let size = 0; const total = passages.reduce((n, p) => n + p.text.length + 30, 0);
  const add = (i, cap) => { const p = passages[i]; if (p && !keep.has(i) && size + p.text.length + 30 <= cap) { keep.add(i); size += p.text.length + 30; return true; } return false; };
  if (total <= BUDGET) passages.forEach((_, i) => keep.add(i));
  else {
    for (let i = 0; add(i, EDGE); i++);
    for (let i = passages.length - 1; add(i, EDGE * 2); i--);
    for (const h of hits) for (const i of [h, h + 1, h - 1]) add(i, BUDGET);
  }
  let prev = -1; const out = [];
  for (const i of [...keep].sort((a, b) => a - b)) { if (i !== prev + 1) out.push('[part left out]'); out.push(`[passage ${i}] ${passages[i].text}`); prev = i; }
  return { text: out.join('\n'), partial: keep.size < passages.length };
}
const card = (c, seq) => ({ id: c.id, name: c.name, citation: c.citation, court: c.court, date: c.date, sample: c.sample, passage: c.passages[seq] });

export async function runSearch({ situation, filters = {}, ai, onStage = () => {} }) {
  if (!ai) {
    const matches = D.retrieve([situation], filters).slice(0, SHOW).map((r) => card(D.getCase(r.id), r.hits[0] ?? 0));
    return { mode: 'words', matches, read: 0, reason: matches.length ? '' : 'No judgment in the collection shares the key words in your description.' };
  }
  onStage('understand'); const { issues, searches } = await ai.understand(situation);
  let found = D.retrieve([...searches.slice(0, 15), ...issues.slice(0, 5), situation], filters);
  const every = D.caseIds(filters); if (every.length <= READ) found = [...found, ...every.filter((id) => !found.some((f) => f.id === id)).map((id) => ({ id, hits: [] }))];
  const cases = new Map(found.slice(0, READ).map((f) => { const c = D.getCase(f.id); return [f.id, { ...c, ...excerpt(c, f.hits) }]; }));
  if (!cases.size) return { mode: 'ai', issues, matches: [], read: 0, reason: 'No judgment in the collection matches these filters and legal questions.' };
  onStage('compare', cases.size);
  const res = await ai.compare({ situation, issues, cases: [...cases.values()] }); const matches = []; let dropped = 0;
  for (const m of res.matches) {
    const c = cases.get(m.case_id); if (!c || matches.some((x) => x.id === c.id)) continue;
    const order = [c.passages[m.passage], ...c.passages].filter(Boolean); let quote = null; const p = order.find((x) => (quote = findQuote(x.text, m.quote)));
    if (!p) { dropped++; continue; } // a quote that isn't in the judgment means the match can't be trusted
    matches.push({ ...card(c, p.seq), quote, fit: m.fit, effect: m.effect, why: m.why, differs: m.differs, holding: m.holding, partial: c.partial });
  }
  return { mode: 'ai', issues, matches: matches.slice(0, SHOW), read: cases.size, dropped, reason: matches.length ? '' : dropped ? 'The AI suggested a judgment, but its quote could not be found in the text, so it is not shown. Try searching again.' : res.none_reason || 'None of the judgments read is close enough to be useful.' };
}
