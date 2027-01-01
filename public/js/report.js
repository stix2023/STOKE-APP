// Reporting something the AI wrote.
import { h, api, act, toast, dialog, field } from './lib.js';
import { CONTACT } from './build.js';
const body = (r) => `What’s wrong: ${r.reason}\n${r.note ? `Note: ${r.note}\n` : ''}${r.question ? `\nI asked:\n${r.question.slice(0, 400)}\n` : ''}\nThe AI wrote:\n${r.answer.slice(0, 1200)}\n`;
/** Asks what's wrong, keeps the report and runs `done`, which should take the answer away. */
export async function report({ question = '', answer, done }) {
  const { reasons } = await api('/ai/reports');
  dialog('Report this answer', (close) => {
    const note = h('textarea', { rows: 3, maxlength: 1000 }); const picks = reasons.map((r) => h('label.check', {}, h('input', { type: 'radio', name: 'why', value: r, required: true }), r));
    const form = h('form', { onsubmit: act(async (e) => {
      e.preventDefault(); const r = await api('/ai/reports', { body: { reason: form.querySelector(':checked').value, note: note.value, question, answer } }); done?.();
      if (!CONTACT) { close(); toast('Thank you. The answer is hidden'); return; }
      form.replaceWith(h('div', {}, h('p', {}, 'Thank you. The answer is hidden, and the report is saved on this device.'), h('p', {}, 'Email it to the people who make Stoke, so they can look into it?'), h('p.muted.small', {}, 'Your email app opens with the report filled in, including what you asked. Nothing is sent until you press send there.'), h('div.actions', {}, h('button.btn', { type: 'button', onclick: close }, 'Not now'), h('a.btn.primary', { href: `mailto:${CONTACT}?subject=${encodeURIComponent('Stoke: reported AI answer')}&body=${encodeURIComponent(body(r))}`, target: '_blank', rel: 'noopener', onclick: () => setTimeout(close, 300) }, 'Email it'))));
    }) }, h('p', {}, 'What’s wrong with it?'), h('div', { role: 'radiogroup', 'aria-label': 'What’s wrong' }, picks), field('Anything to add? (optional)', note), h('div.actions', {}, h('button.btn', { type: 'button', onclick: close }, 'Cancel'), h('button.btn.primary', {}, 'Report')));
    return form;
  });
}
