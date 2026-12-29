// The privacy policy and terms, kept with the app (PRIVACY.md and TERMS.md) so they open without internet.
import { h, act, dialog } from './lib.js';
const inline = (s) => s.split(/(\*\*[^*]+\*\*|`[^`]+`|https:\/\/[^\s]+[^\s.,)])/).filter(Boolean).map((p) => (p.startsWith('**') ? h('b', {}, p.slice(2, -2)) : p.startsWith('`') ? h('code', {}, p.slice(1, -1)) : p.startsWith('https://') ? h('a', { href: p, target: '_blank', rel: 'noopener' }, p) : p));
async function text(which) {
  const r = await fetch(`/legal/${which}.md`); if (!r.ok) throw new Error('That page couldn’t be opened'); const [title, ...rest] = (await r.text()).trim().split(/\n\s*\n/);
  return { title: title.replace(/^#\s*/, ''), body: rest.map((b) => (b.startsWith('## ') ? h('h2', {}, b.slice(3)) : b.startsWith('- ') ? h('ul', {}, b.split('\n').map((l) => h('li', {}, inline(l.slice(2))))) : h('p', { class: b.startsWith('Last updated') ? 'muted' : '' }, inline(b)))) };
}
export const legalView = (which) => async (root) => { const t = await text(which); root.replaceChildren(h('h1', {}, t.title), h('section.panel.legal', {}, t.body)); };
const open = (which) => act(async () => { const t = await text(which); dialog(t.title, (close) => [h('div.legal', {}, t.body), h('div.actions', {}, h('button.btn.primary', { type: 'button', onclick: close }, 'Close'))], { wide: true }); });
/** One quiet line with both links. They open on top, so nothing being filled in is lost. */
export const legalLine = (start = '') => h('p.legalline', {}, start, h('button.link', { type: 'button', onclick: open('terms') }, 'Terms of service'), start ? ' and ' : ' · ', h('button.link', { type: 'button', onclick: open('privacy') }, 'Privacy policy'), start ? '.' : '');
