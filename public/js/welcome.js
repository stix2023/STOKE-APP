// The first few moments: a daily goal, a reminder time and something to study.
import { h, api, act, S, ember, icon, toast } from './lib.js';
import { pushState, enablePush } from './settings.js';

export const isNew = (d) => !d.settings.welcomed && !d.streak.best && !d.streak.todayCount && d.decks.every((k) => !k.total);
export async function sampleList(onadd) {
  const l = await api('/samples'); return h('ul.samples', {}, l.map((s) => h('li', {}, h('button', { type: 'button', onclick: act(async () => { const r = await api(`/samples/${s.key}`, { method: 'POST' }); onadd(`#/study/${r.did}`); }) }, h('b', {}, s.name), h('span', {}, `${s.about}. ${s.count} cards.`)))));
}
/** Fills `root`, and resolves with where to go next. */
export function welcome(root) {
  return new Promise((res) => {
    let step = 0; let goal = 10; let time = S.settings.reminderTime; const save = async (o) => { S.settings = await api('/settings', { method: 'PUT', body: o }); };
    const leave = async (to) => { await save({ welcomed: true }); try { localStorage.setItem('asked', '1'); } catch { /* storage off */ } res(to); };
    const go = (n) => { step = n; draw(); }; const foot = (...b) => h('div.w-foot', {}, b);
    const pick = (name, list, value, on) => h('div.picks', { role: 'radiogroup', 'aria-label': name }, list.map(([v, t, s]) => h('label.pick', {}, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => on(v) }), h('b', {}, t), s && h('span', {}, s))));
    const steps = [
      () => [ember(true, 120), h('h1', { tabindex: '-1' }, 'Hi, I’m Cinder'), h('p', {}, 'Study a little every day and I’ll stay lit. How much sounds right?'), pick('Daily goal', [[5, '5 cards', 'A minute or two'], [10, '10 cards', 'A coffee break'], [20, '20 cards', 'Serious study']], goal, (v) => { goal = v; }), h('p.muted.small', {}, 'You can change this any time. Finishing everything due counts too.'),
        foot(h('button.btn.primary', { onclick: act(async () => { await save({ goal }); go(1); }) }, 'Continue')), h('div.w-links', {}, h('button.link', { onclick: act(() => leave('#/google')) }, 'I already use Stoke on another device'), h('button.link', { onclick: act(() => leave('#/')) }, 'Skip'))],
      () => {
        const own = h('input', { type: 'time', value: time, required: true, 'aria-label': 'Reminder time', onchange: () => { if (own.value) { time = own.value; root.querySelectorAll('.pick input').forEach((i) => { i.checked = i.value === time; }); } } }); const next = act(async () => { await save({ reminderTime: time, reminderOn: true }); go(2); }); const row = foot(); const warn = h('p.warn', { hidden: true });
        pushState().then((st) => { const can = st === 'off'; row.replaceChildren(h('button.btn.primary', { onclick: act(async () => { await save({ reminderTime: time, reminderOn: true }); if (can) { try { await enablePush(); toast('Reminders are on'); } catch (e) { warn.textContent = `${e.message} You can carry on without them.`; warn.hidden = false; row.replaceChildren(h('button.btn.primary', { onclick: next }, 'Continue')); return; } } go(2); }) }, can && icon('bell'), can ? 'Turn on reminders' : 'Continue'), can && h('button.btn', { onclick: next }, 'Not now')); if (st === 'ios') { warn.textContent = 'To get reminders on this device, add Stoke to your Home Screen first. Settings shows how.'; warn.hidden = false; } });
        return [ember(true, 96), h('h1', { tabindex: '-1' }, 'When should I nudge you?'), h('p', {}, 'Pick a time you’re usually free. I’ll stay quiet once you’ve studied.'), pick('Reminder time', [['07:30', 'Morning', '7:30 am'], ['12:30', 'Lunch', '12:30 pm'], ['18:00', 'Evening', '6 pm']], time, (v) => { time = v; own.value = v; }), h('label.ownt', {}, 'Or choose a time', own), warn, row, h('div.w-links', {}, h('button.link', { onclick: () => go(0) }, 'Back'))];
      },
      () => { const box = h('div'); sampleList((to) => leave(to)).then((l) => box.replaceChildren(l), (e) => toast(e.message, { error: true })); const way = (i, t, s, to) => h('button.way', { type: 'button', onclick: act(() => leave(to)) }, icon(i), h('span', {}, h('b', {}, t), h('small', {}, s)));
        return [ember(true, 84), h('h1', { tabindex: '-1' }, 'Let’s get your first cards'), h('div.ways', {}, way('spark', 'Make cards from my notes', 'Paste notes or add photos, with the AI assistant', '#/assistant?tab=cards'), way('plus', 'Write my own', 'One card at a time', '#/add'), way('decks', 'Bring my Anki decks', 'With their review history', '#/import')), h('h2', {}, 'Or try a ready-made deck'), box, h('div.w-links', {}, h('button.link', { onclick: () => go(1) }, 'Back'), h('button.link', { onclick: act(() => leave('#/')) }, 'Look around first'))]; },
    ];
    const draw = () => { root.replaceChildren(h('main.welcome', {}, h('div.dots', { role: 'img', 'aria-label': `Step ${step + 1} of 3` }, [0, 1, 2].map((i) => h('i', { class: i <= step ? 'on' : '' }))), steps[step]())); scrollTo(0, 0); root.querySelector('h1').focus({ preventScroll: true }); }; draw();
  });
}
