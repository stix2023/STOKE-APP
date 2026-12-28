import { $, el, api, when, plural, sampleTag } from './lib.js';

const EFFECT = { helps: 'Helps your position', hurts: 'Hurts your position', mixed: 'Cuts both ways', unclear: 'Effect depends on your side' };
const EXAMPLE = 'We act for a landowning group in Western Province. A logging company has a felling licence and started cutting trees on their customary land last month. The company says one man signed an agreement for the group, but our clients say he belongs to a different line and had no right to sign. Our clients want the work stopped and payment for the trees already taken.';
const out = $('out'); let busy = false;

api('GET', '/api/info').then((i) => {
  for (const c of i.courts) $('court').append(el('option', {}, c));
  if (i.count) { $('from').placeholder = i.from; $('to').placeholder = i.to; }
  $('about').textContent = !i.count ? 'No judgments have been added yet.' : i.samples ? `Searching ${plural(i.count, 'made-up sample judgment')}. They disappear from searches once a real judgment is added.` : `Searching ${plural(i.count, 'judgment')}, ${i.from === i.to ? i.from : `${i.from} to ${i.to}`}.`;
  $('privacy').textContent += i.ai ? ' This site does not keep what you paste. It is sent to an AI service (Claude, by Anthropic), which may hold it for a limited time.' : ' This site does not keep what you paste.';
}).catch(() => {});

function result(m, i, ai) {
  const p = m.passage; const text = p.text; const at = m.quote ? text.indexOf(m.quote) : -1;
  return el('article', { class: i ? 'case' : 'case first' },
    el('div', { class: 'tags' }, i === 0 && ai && el('span', { class: 'tag' }, 'Closest case'), ai && el('span', { class: `tag ${m.effect}` }, EFFECT[m.effect]), ai && m.fit === 'partial' && el('span', { class: 'tag' }, 'Partly similar'), m.sample && sampleTag()),
    el('h2', {}, m.name), el('p', { class: 'cite' }, `${m.citation} · ${m.court} · ${when(m.date)}`),
    ai && el('dl', {}, el('div', {}, el('dt', {}, 'Why it relates'), el('dd', {}, m.why)), el('div', {}, el('dt', {}, 'How it differs'), el('dd', {}, m.differs)), el('div', {}, el('dt', {}, 'What the court decided'), el('dd', {}, m.holding))),
    el('blockquote', {}, el('span', { class: 'num', title: p.para ? `Paragraph ${p.para}` : 'This passage has no printed paragraph number' }, p.para ? `[${p.para}]` : '–'), el('p', {}, at < 0 ? text : [text.slice(0, at), el('mark', {}, m.quote), text.slice(at + m.quote.length)])),
    el('p', { class: 'links' }, el('a', { href: `/case?id=${m.id}#p${p.seq}`, target: '_blank', rel: 'noopener' }, 'Read the full judgment'), el('span', {}, p.para ? `Quoted from paragraph ${p.para}` : 'Quoted from an unnumbered passage')),
    m.partial && el('p', { class: 'hint' }, 'This judgment is long, so the AI read its opening, ending and matching parts, not every page.'));
}
function show(r) {
  const ai = r.mode === 'ai';
  out.replaceChildren(
    ...(ai && r.issues?.length ? [el('p', { class: 'issues' }, el('b', {}, 'Legal questions found: '), r.issues.join('; '))] : []),
    ...(!ai ? [el('p', { class: 'warn' }, 'AI matching is not set up, so these judgments only share words with your description. They may not be relevant.')] : []),
    ...(r.matches.length ? r.matches.map((m, i) => result(m, i, ai)) : [el('div', { class: 'none' }, el('h2', {}, 'No close case found'), el('p', {}, r.reason), el('p', {}, 'Try adding the key facts and what your client wants, or remove the court and year filters.'))]),
    ...(ai && r.matches.length ? [el('p', { class: 'hint' }, `The AI read ${plural(r.read, 'judgment')} for this search. The explanations are its own words; the quoted passages are taken from the judgments.`)] : []));
}
function wait() { const t = el('p', { class: 'wait' }, 'Starting…'); out.replaceChildren(t, el('div', { class: 'pulse', 'aria-hidden': 'true' })); return (l) => { t.textContent = l.stage === 'understand' ? 'Working out the legal questions…' : `Reading ${plural(l.n, 'judgment')} closely. This can take a minute…`; }; }

$('form').onsubmit = async (e) => {
  e.preventDefault(); if (busy) return; busy = true; $('go').disabled = true; $('go').textContent = 'Searching…'; const step = wait(); out.scrollIntoView({ block: 'nearest' });
  try {
    const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ situation: $('situation').value, filters: { court: $('court').value, from: $('from').value.trim(), to: $('to').value.trim() } }) }).catch(() => { throw new Error('Can’t reach the site. Check your connection and try again.'); });
    const rd = res.body.getReader(); const dec = new TextDecoder(); let buf = ''; let done = false;
    const line = (s) => { if (!s.trim()) return; let l; try { l = JSON.parse(s); } catch { throw new Error('Something went wrong. Please try again.'); } if (l.error) throw new Error(l.error); if (l.stage) step(l); if (l.result) { done = true; show(l.result); } };
    for (;;) { const { value, done: end } = await rd.read().catch(() => { throw new Error('The connection dropped before the search finished. Please try again.'); }); buf += dec.decode(value, { stream: !end }); const ls = buf.split('\n'); buf = ls.pop(); ls.forEach(line); if (end) { line(buf); break; } }
    if (!done) throw new Error('The connection dropped before the search finished. Please try again.');
    out.scrollIntoView({ block: 'start' }); out.focus({ preventScroll: true });
  } catch (err) { out.replaceChildren(el('p', { class: 'warn', role: 'alert' }, err.message)); out.scrollIntoView({ block: 'nearest' }); }
  busy = false; $('go').disabled = false; $('go').textContent = 'Find cases';
};
$('example').onclick = () => { if ($('situation').value.trim() && !confirm('Replace what you have written with the example?')) return; $('situation').value = EXAMPLE; $('situation').focus(); };
