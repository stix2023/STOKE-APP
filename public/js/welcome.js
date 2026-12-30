// The first few moments: a daily goal, a reminder time and something to study.
import { h, api, act, S, icon } from './lib.js';
import { figure, picker, buddyId, buddyName, buddyOn } from './mascot.js';
import { permList } from './perms.js';
import { legalLine } from './legal.js';

export const isNew = (d) => !d.settings.welcomed && !d.streak.best && !d.streak.todayCount && d.decks.every((k) => !k.total);
/** Fills `root`, and resolves with where to go next. */
export function welcome(root) {
  return new Promise((res) => {
    let step = 0; let goal = 10; let time = S.settings.reminderTime; const save = async (o) => { S.settings = await api('/settings', { method: 'PUT', body: o }); };
    const leave = async (to, o) => { await save({ welcomed: true, ...o }); try { localStorage.setItem('asked', '1'); } catch { /* storage off */ } res(to); };
    const go = (n) => { step = n; draw(); }; const foot = (...b) => h('div.w-foot', {}, b);
    const pick = (name, list, value, on) => h('div.picks', { role: 'radiogroup', 'aria-label': name }, list.map(([v, t, s]) => h('label.pick', {}, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => on(v) }), h('b', {}, t), s && h('span', {}, s))));
    // With a buddy, the tour takes over from here and ends with the first cards. Without one, show them now.
    const after = act(() => (buddyOn() ? leave('#/') : go(4))); const count = () => (step > 0 && !buddyOn() ? 5 : 4);
    const steps = [
      () => { let id = buddyId(); return [h('h1', { tabindex: '-1' }, 'Choose your study buddy'), h('p', {}, 'They’ll stand by while you study and cheer you on.'), picker(id, (x) => { id = x; }), foot(h('button.btn.primary', { onclick: act(async () => { await save({ buddy: id, buddyOn: true }); go(1); }) }, 'Continue')),
        h('div.w-links', {}, h('button.link', { onclick: act(async () => { await save({ buddyOn: false }); go(1); }) }, 'No buddy, thanks'), h('button.link', { onclick: act(() => leave('#/google')) }, 'I already use Stoke on another device'), h('button.link', { onclick: act(() => leave('#/', { toured: true })) }, 'Skip')), legalLine('By continuing, you agree to the ')]; },
      () => [figure(true, 128, 'wave'), h('h1', { tabindex: '-1' }, 'How much each day?'), h('p', {}, buddyOn() ? `Study this many cards a day and ${buddyName()} stays lit.` : 'Study this many cards a day to keep your streak.'), pick('Daily goal', [[5, '5 cards', 'A minute or two'], [10, '10 cards', 'A coffee break'], [20, '20 cards', 'Serious study']], goal, (v) => { goal = v; }), h('p.muted.small', {}, 'You can change this any time. Finishing everything due counts too.'),
        foot(h('button.btn.primary', { onclick: act(async () => { await save({ goal }); go(2); }) }, 'Continue')), h('div.w-links', {}, h('button.link', { onclick: () => go(0) }, 'Back'))],
      () => {
        const own = h('input', { type: 'time', value: time, required: true, 'aria-label': 'Reminder time', onchange: () => { if (own.value) { time = own.value; root.querySelectorAll('.pick input').forEach((i) => { i.checked = i.value === time; }); } } });
        return [figure(true, 104, 'hope'), h('h1', { tabindex: '-1' }, 'When should I nudge you?'), h('p', {}, 'Pick a time to start with. After a few days I’ll learn when you usually study.'), pick('Reminder time', [['07:30', 'Morning', '7:30 am'], ['12:30', 'Lunch', '12:30 pm'], ['18:00', 'Evening', '6 pm']], time, (v) => { time = v; own.value = v; }), h('label.ownt', {}, 'Or choose a time', own), foot(h('button.btn.primary', { onclick: act(async () => { await save({ reminderTime: time, reminderOn: true }); go(3); }) }, 'Continue')), h('div.w-links', {}, h('button.link', { onclick: () => go(1) }, 'Back'))];
      },
      () => {
        const all = h('button.btn.primary'); const later = h('button.btn', { onclick: after }, 'Not now'); const l = permList((m) => { all.textContent = m.length ? 'Allow all' : 'Continue'; all.onclick = act(m.length ? async () => { await l.all(); } : after); later.textContent = m.length ? 'Continue without the rest' : ''; later.hidden = !m.length; });
        return [figure(true, 64, 'wave'), h('h1', { tabindex: '-1' }, 'A few permissions'), h('p', {}, 'These let Stoke remind you and record sound. Your phone will ask about each one.'), h('div.permbox', {}, l.el), foot(all, later), h('div.w-links', {}, h('button.link', { onclick: () => go(2) }, 'Back'))];
      },
      () => { const way = (i, t, s, to) => h('button.way', { type: 'button', onclick: act(() => leave(to)) }, icon(i), h('span', {}, h('b', {}, t), h('small', {}, s)));
        return [figure(true, 84), h('h1', { tabindex: '-1' }, 'Let’s get your first cards'), h('div.ways', {}, way('spark', 'Make cards from my notes', 'Paste notes or add photos, with the AI assistant', '#/assistant?tab=cards'), way('plus', 'Write my own', 'One card at a time', '#/add'), way('decks', 'Import cards I already have', 'From Anki, NotebookLM, a spreadsheet or a friend', '#/import')), h('div.w-links', {}, h('button.link', { onclick: () => go(3) }, 'Back'), h('button.link', { onclick: act(() => leave('#/')) }, 'Look around first'))]; },
    ];
    const draw = () => { root.replaceChildren(h('main.welcome', {}, h('div.dots', { role: 'img', 'aria-label': `Step ${step + 1} of ${count()}` }, Array.from({ length: count() }, (_, i) => h('i', { class: i <= step ? 'on' : '' }))), steps[step]())); scrollTo(0, 0); root.querySelector('h1').focus({ preventScroll: true }); }; draw();
  });
}
