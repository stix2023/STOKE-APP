import { $, el, api, when, sampleTag } from './lib.js';

const out = $('out'); const id = new URLSearchParams(location.search).get('id');
try {
  const c = await api('GET', `/api/cases/${encodeURIComponent(id || '')}`); document.title = c.name; let last = null;
  out.replaceChildren(...[c.sample && el('p', { class: 'warn' }, 'This is a made-up sample, not a real case. Do not cite it.'), el('h1', {}, c.name), el('p', { class: 'cite' }, `${c.citation} · ${c.court} · ${when(c.date)}`, c.sample && ' ', c.sample && sampleTag()), c.source && el('p', {}, el('a', { href: c.source, rel: 'noopener noreferrer', target: '_blank' }, 'Open the original')), el('p', { class: 'hint' }, 'Text taken from the uploaded file. Check quotations against the original before filing.'),
    el('div', { class: 'judgment' }, c.passages.map((p) => { const n = p.para !== null && p.para !== last ? `[${p.para}]` : ''; last = p.para; return el('div', { class: 'para', id: `p${p.seq}` }, el('span', { class: 'num' }, n), el('p', {}, p.text)); }))].filter(Boolean));
  const t = document.getElementById(location.hash.slice(1)); if (t) { t.classList.add('hit'); t.scrollIntoView({ block: 'center' }); }
} catch (e) { out.replaceChildren(el('h1', {}, 'Judgment not found'), el('p', {}, e.message), el('p', {}, el('a', { href: '/' }, 'Back to search'))); }
