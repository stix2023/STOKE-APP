// A reminder for one deck, on chosen days.
import { h, api, act, S, APP, dialog, field, toast } from './lib.js';
import { pushState, enablePush, WHY } from './settings.js';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export async function remindDialog(k, done) {
  const now = k.remind || { days: [0, 1, 2, 3, 4], time: '19:00' }; const st = await pushState(); const name = k.name.split('::').pop(); const time = h('input', { type: 'time', value: now.time, required: true }); const boxes = DAYS.map((d, i) => h('input', { type: 'checkbox', value: i, checked: now.days.includes(i), 'aria-label': d }));
  dialog('Remind me', (close) => {
    const put = (body) => api(`/decks/${k.id}/reminder`, { method: 'PUT', body }); const off = h('div', {}, st === 'on' ? '' : WHY[st] ? h('p.warn', {}, WHY[st]) : h('p.warn', {}, 'Notifications are off on this device. Saving turns them on.'));
    return h('form', { onsubmit: act(async (e) => { e.preventDefault(); const days = boxes.filter((b) => b.checked).map((b) => +b.value); await put({ days, time: time.value }); let note = 'Reminder saved'; if (st === 'off') { try { await enablePush(); } catch (x) { note = `Saved, but it can’t ring yet. ${x.message}`; } } close(); toast(note, { error: note.length > 20 }); done(); }) }, h('p', {}, 'For ', h('b', {}, name), '. It stays quiet if no cards are waiting.'), h('fieldset.wdays', {}, h('legend', {}, 'Days'), h('div', {}, DAYS.map((d, i) => h('label', {}, boxes[i], h('span', {}, d.slice(0, 3)))))), field('Time', time), off,
      h('p.muted.small', {}, APP ? 'Rings on this phone only, on top of your streak reminder.' : 'Rings on this copy of Stoke only, while it’s running. It’s on top of your streak reminder.'), h('div.actions', {}, k.remind ? h('button.btn.danger', { type: 'button', onclick: act(async () => { await put({}); close(); toast('Reminder removed'); done(); }) }, 'Remove') : h('button.btn', { type: 'button', onclick: close }, 'Cancel'), h('button.btn.primary', {}, 'Save')));
  });
}
