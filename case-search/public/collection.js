import { $, el, api, when, plural, sampleTag } from './lib.js';

let queue = []; let total = 0; const FIELDS = { name: 'name', citation: 'citation', courtname: 'court', date: 'date', source: 'source', topics: 'topics', text: 'text' };
const view = (inside) => { $('login').hidden = inside; $('manage').hidden = !inside; $('out-btn').hidden = !inside; if (!inside) $('pw').focus(); };
async function load() {
  try { const { cases } = await api('GET', '/api/admin/cases'); view(true); const real = cases.filter((c) => !c.sample).length;
    $('count').textContent = real ? plural(real, 'judgment') : 'No real judgments yet';
    $('list').replaceChildren(...cases.map((c) => el('li', {}, el('div', {}, el('a', { href: `/case?id=${c.id}` }, c.name), el('span', { class: 'cite' }, `${c.citation} · ${c.court} · ${when(c.date)}`), c.sample ? sampleTag() : null), el('button', { type: 'button', 'aria-label': `Remove ${c.name}`, onclick: () => remove(c) }, 'Remove'))));
  } catch (e) { if (e.status === 401) view(false); else { view(true); $('status').textContent = e.message; } }
}
async function remove(c) { if (!confirm(`Remove ${c.name} (${c.citation}) from the collection? You would need to add it again to get it back.`)) return; try { await api('DELETE', `/api/admin/cases/${c.id}`); } catch (e) { $('status').textContent = e.message; } load(); }
function form(title, note, d) { $('edit').hidden = false; $('pick').hidden = true; $('edit-title').textContent = title; $('note').textContent = note; $('edit-err').textContent = ''; for (const [i, k] of Object.entries(FIELDS)) $(i).value = d[k] || ''; $('name').focus(); $('edit').scrollIntoView({ block: 'start' }); }
const problems = [];
async function next() {
  $('edit').hidden = true; $('pick').hidden = false;
  while (queue.length) {
    const f = queue.shift(); $('status').textContent = `Reading ${f.name}…`;
    try { const r = await api('POST', `/api/admin/read?name=${encodeURIComponent(f.name)}`, f); $('status').textContent = ''; form(total > 1 ? `${f.name} (${total - queue.length} of ${total})` : f.name, r.note || 'Check these details against the judgment, then add it.', { ...r.draft, text: r.text }); return; } catch (e) { if (e.status === 401) { queue = []; view(false); return; } problems.push(`${f.name}: ${e.message}`); }
  }
  $('status').textContent = problems.join(' ') || $('status').textContent.replace(/^Reading.*/, ''); problems.length = 0;
}
$('files').onchange = (e) => { queue = [...e.target.files]; total = queue.length; e.target.value = ''; if (queue.length) next(); };
$('paste').onclick = () => { total = 0; form('Paste a judgment', 'Keep the paragraph numbers, so quotes can point to them.', {}); };
$('skip').onclick = () => next();
$('edit').onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; if (b) b.disabled = true; try { await api('POST', '/api/admin/cases', Object.fromEntries(Object.entries(FIELDS).map(([i, k]) => [k, $(i).value]))); $('status').textContent = `Added ${$('name').value}.`; await load(); next(); } catch (x) { $('edit-err').textContent = x.status === 401 ? 'You have been signed out. Copy anything you need, then reload the page and sign in.' : x.message; } if (b) b.disabled = false; };
$('login').onsubmit = async (e) => { e.preventDefault(); $('login-err').textContent = ''; try { await api('POST', '/api/login', { password: $('pw').value }); $('pw').value = ''; load(); } catch (x) { $('login-err').textContent = x.message; } };
$('out-btn').onclick = async () => { await api('POST', '/api/logout').catch(() => {}); location.reload(); };
load();
