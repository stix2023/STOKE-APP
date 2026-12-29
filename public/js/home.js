import { h, api, act, S, icon, ember, weekStrip, plural, menu, prompt, confirmBox, dialog, toast, undoToast, field, undo } from './lib.js';
import { deckOptionsDialog } from './options.js';
import { sampleList } from './welcome.js';

export async function loadHome() { const d = await api('/home'); S.settings = d.settings; S.streak = d.streak; S.undo = d.undo; S.decks = d.decks; return d; }
const collapsed = new Set(JSON.parse(localStorage.getItem('collapsed') || '[]'));

export function streakLine(s) {
  const left = Math.max(0, s.goal - s.todayCount);
  if (s.doneToday) return s.current === 1 ? 'Your streak has started. Come back tomorrow for day two.' : `Today counts. ${plural(s.nextMilestone - s.current, 'day')} to your ${s.nextMilestone}-day milestone.`;
  if (s.current) return s.todayCount ? `${plural(left, 'more card')} and today counts.` : `Review ${plural(s.goal, 'card')} today to make it ${s.current + 1}.`;
  return s.lastBroken ? `Your ${s.lastBroken}-day streak ended. Review ${plural(s.goal, 'card')} to start a new one.` : `Review ${plural(s.goal, 'card')} today to start a streak.`;
}
export function streakHero(s, link = true) {
  const pct = Math.min(100, s.doneToday ? 100 : (s.todayCount / s.goal) * 100);
  return h('section.hero', { class: s.doneToday ? 'lit' : '' }, ember(s.doneToday, 92), h('div.hero-main', {}, h('p.count', {}, h('strong', {}, s.current), h('span', {}, s.current === 1 ? 'day streak' : 'day streak')), h('p.line', {}, streakLine(s)), s.goal > 1 && h('div.goal', { role: 'progressbar', 'aria-valuenow': Math.min(s.goal, s.todayCount), 'aria-valuemin': 0, 'aria-valuemax': s.goal, 'aria-label': 'Daily goal' }, h('i', { style: { width: `${pct}%` } }), h('span', {}, `${Math.min(s.todayCount, s.goal)} of ${s.goal}`))),
    h('div.hero-side', {}, weekStrip(s), link && h('a.small', { href: '#/streak' }, s.freezes ? `${plural(s.freezes, 'freeze')} in reserve` : 'See your streak')));
}
export async function home(root) {
  const d = await loadHome(); const reload = () => home(root); const kids = new Map(); for (const k of d.decks) { if (!kids.has(k.parent)) kids.set(k.parent, []); kids.get(k.parent).push(k); }
  const rows = []; const walk = (id, depth) => { for (const k of kids.get(id) || []) { rows.push(row(k, depth)); if (!collapsed.has(k.id)) walk(k.id, depth + 1); } };
  const num = (n, c, l) => h('td.n', { class: n ? c : 'zero' }, h('span', { 'aria-label': `${n} ${l}` }, n));
  const row = (k, depth) => {
    const has = kids.has(k.id); const name = k.name.split('::').pop();
    return h('tr', {}, h('th', { scope: 'row', style: { '--d': depth } }, h('span.deckname', {}, has ? h('button.icon.sm.tw', { 'aria-label': collapsed.has(k.id) ? `Show decks inside ${name}` : `Hide decks inside ${name}`, 'aria-expanded': String(!collapsed.has(k.id)), onclick: () => { collapsed.has(k.id) ? collapsed.delete(k.id) : collapsed.add(k.id); localStorage.setItem('collapsed', JSON.stringify([...collapsed])); reload(); } }, icon('down')) : h('span.tw'), h('a', { href: `#/study/${k.id}`, class: k.filtered ? 'filtered' : '' }, name))),
      num(k.new, 'new', 'new'), num(k.learn, 'learn', 'learning'), num(k.review, 'rev', 'to review'), h('td.g', {}, h('button.icon', { 'aria-label': `Options for ${name}`, onclick: (e) => deckMenu(e.currentTarget, k, reload) }, icon('more'))));
  };
  walk(null, 0); const empty = d.decks.every((k) => !k.total); const due = d.decks.filter((k) => !k.parent).reduce((a, k) => a + k.new + k.learn + k.review, 0);
  root.replaceChildren(streakHero(d.streak), h('section', {}, h('div.head', {}, h('h1', {}, 'Decks'), h('span.sp'), S.undo && h('button.btn', { onclick: act(async () => { await undo(); reload(); }), title: `Undo ${S.undo.toLowerCase()}` }, icon('undo'), 'Undo'), h('button.btn', { onclick: act(async () => { const n = await prompt('New deck', { label: 'Deck name', yes: 'Create deck', hint: 'Use :: to put a deck inside another, like Law::Contract' }); if (n) { await api('/decks', { body: { name: n } }); reload(); } }) }, icon('plus'), 'New deck'), h('button.icon.box', { 'aria-label': 'More', onclick: (e) => menu(e.currentTarget, [['Import cards', () => { location.hash = '#/import'; }], ['Export or back up', () => { location.hash = '#/import'; }], ['Custom study from a search', () => filteredDialog(null, reload)], ['Note types', () => { location.hash = '#/types'; }]]) }, icon('more'))),
    empty ? h('div.panel.empty-state', {}, h('h2', {}, 'Add your first cards'), h('p', {}, 'Write your own, or bring your decks over from Anki with their review history.'), h('div.row', {}, h('a.btn.primary', { href: '#/add' }, 'Add a card'), h('a.btn', { href: '#/import' }, 'Import from Anki'), h('button.btn', { onclick: () => dialog('Try a ready-made deck', (close) => { const box = h('div'); sampleList((to) => { close(); location.hash = to; }).then((l) => box.replaceChildren(l), (e) => toast(e.message, { error: true })); return box; }) }, 'Try a ready-made deck'))) : '',
    h('div.panel.flush', {}, h('table.decks', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Deck'), h('th.n', { scope: 'col' }, 'New'), h('th.n', { scope: 'col' }, 'Learning'), h('th.n', { scope: 'col' }, 'Review'), h('td'))), h('tbody', {}, rows))), !empty && h('p.muted.small', {}, due ? `${plural(due, 'card')} waiting. You’ve reviewed ${d.streak.todayCount} today.` : `Nothing waiting. You’ve reviewed ${plural(d.streak.todayCount, 'card')} today.`)));
}
function deckMenu(btn, k, reload) {
  const name = k.name.split('::').pop(); const f = k.filtered; const go = (x) => { location.hash = x; };
  menu(btn, [
    f && ['Rebuild', async () => { const r = await api(`/filtered/${k.id}/rebuild`, { method: 'POST' }); toast(`${plural(r.count, 'card')} added`); reload(); }], f && ['Return cards to their decks', async () => { await api(`/filtered/${k.id}/empty`, { method: 'POST' }); reload(); }], f && ['Change search', () => filteredDialog(k, reload)],
    !f && ['Options', () => deckOptionsDialog(k, reload)], !f && ['Custom study', () => customStudy(k)], !f && ['Add cards', () => { localStorage.setItem('deck', k.id); go('#/add'); }], ['Browse cards', () => go(`#/browse?q=${encodeURIComponent(`deck:"${k.name}"`)}`)], '-',
    ['Rename or move', async () => { const n = await prompt('Rename deck', { label: 'Deck name', value: k.name, hint: 'Use :: to put it inside another deck' }); if (n) { await api(`/decks/${k.id}`, { method: 'PATCH', body: { name: n } }); reload(); } }], !f && ['Description', async () => { const n = await prompt('Deck description', { label: 'Shown when you open the deck', value: k.description }); if (n !== null) { await api(`/decks/${k.id}`, { method: 'PATCH', body: { description: n } }); reload(); } }], !f && ['Export', () => go(`#/import?deck=${k.id}`)], '-',
    ['Delete', async () => { if (f || !k.total || await confirmBox(`Delete “${name}”?`, `This deletes ${plural(k.total, 'card')}, including any decks inside it. You can undo it right after.`, 'Delete deck')) { await api(`/decks/${k.id}`, { method: 'DELETE' }); reload(); undoToast('Deck deleted', reload); } }, { danger: true }]]);
}
export function customStudy(k) {
  dialog('Custom study', (close) => {
    const kind = h('select', {}, [['moreNew', 'Learn more new cards today'], ['moreReviews', 'Do more reviews today'], ['forgotten', 'Go over cards I forgot recently'], ['ahead', 'Review ahead of schedule'], ['preview', 'Preview recently added cards'], ['cram', 'Cram a random set']].map(([v, l]) => h('option', { value: v }, l)));
    const n = h('input', { type: 'number', min: 1, max: 9999, value: 10, required: true }); const lab = h('span'); const note = h('small'); const tags = h('input', { placeholder: 'Any tag' }); const tg = field('Only these tags', tags, 'Separate with spaces');
    const sync = () => { const v = kind.value; [lab.textContent, note.textContent, n.value] = { moreNew: ['Extra new cards', 'Raises today’s limit only.', 10], moreReviews: ['Extra reviews', 'Raises today’s limit only.', 50], forgotten: ['Forgotten in the last … days', 'Doesn’t change when cards come back.', 1], ahead: ['Due in the next … days', 'Schedules cards again from today.', 3], preview: ['Added in the last … days', 'Doesn’t change when cards come back.', 1], cram: ['Number of cards', 'Doesn’t change when cards come back.', 50] }[v]; tg.hidden = v !== 'cram'; }; kind.onchange = sync; sync();
    return h('form', { onsubmit: act(async (e) => { e.preventDefault(); const r = await api(`/custom/${k.id}`, { body: { kind: kind.value, amount: +n.value, tags: tags.value.split(/\s+/).filter(Boolean) } }); close(); const to = `#/study/${r.id}`; if (location.hash === to) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = to; }) }, field('What would you like to do?', kind), h('label.field', {}, lab, n, note), tg, h('p.muted.small', {}, 'Every card you review here counts toward your streak.'), h('div.actions', {}, h('button.btn', { type: 'button', onclick: close }, 'Cancel'), h('button.btn.primary', {}, 'Start')));
  });
}
export function filteredDialog(k, reload) {
  const f = k?.filtered || {}; dialog(k ? 'Change custom study deck' : 'Custom study from a search', (close) => {
    const name = h('input', { value: k?.name || 'Custom study', disabled: !!k, required: true }); const s = h('input', { value: f.search ?? 'is:due', placeholder: 'tag:exam prop:lapses>2' }); const lim = h('input', { type: 'number', min: 1, max: 9999, value: f.limit || 100 }); const ord = h('select', { value: f.order || 'random' }, [['random', 'Random'], ['due', 'Most overdue first'], ['oldest', 'Not seen for longest'], ['added', 'Order added'], ['latestAdded', 'Newest first'], ['lapses', 'Most forgotten first'], ['short', 'Shortest interval first']].map(([v, l]) => h('option', { value: v }, l))); ord.value = f.order || 'random'; const re = h('input', { type: 'checkbox', checked: f.reschedule !== false });
    return h('form', { onsubmit: act(async (e) => { e.preventDefault(); const r = await api('/filtered', { body: { name: name.value, search: s.value, limit: +lim.value, order: ord.value, reschedule: re.checked } }); close(); toast(`${plural(r.count, 'card')} ready`); reload(); }) }, field('Name', name), field('Cards matching', s, 'Same search as the Browse page'), h('div.cols', {}, field('At most', lim), field('Order', ord)), h('label.check', {}, re, 'Answers change when cards come back'), h('div.actions', {}, h('button.btn', { type: 'button', onclick: close }, 'Cancel'), h('button.btn.primary', {}, k ? 'Save and rebuild' : 'Create')));
  });
}
