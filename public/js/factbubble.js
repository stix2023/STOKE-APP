// The buddy, on the home page, bringing up things from the person's own cards.
import { h, api, S } from './lib.js';
import { buddyOn, buddyId, say } from './mascot.js';
export function factBubble() {
  if (!buddyOn() || S.settings.factsOn === false) return ''; let list = []; let at = -1; let timer = null; const txt = h('span'); const el = h('button.factb', { type: 'button', hidden: true, title: 'Another one', onclick: () => next() }, txt);
  const next = () => { clearTimeout(timer); if (!el.isConnected && at >= 0) return; at = (at + 1) % list.length; const f = list[at]; txt.replaceChildren(...(f.text ? [f.text] : [h('small', {}, say(buddyId(), 'fact', at + Math.floor(Math.random() * 4))), f.q && h('span', {}, f.q), h('b', {}, f.a)].filter(Boolean))); txt.classList.remove('pop-in'); void txt.offsetWidth; txt.classList.add('pop-in'); if (list.length > 1) timer = setTimeout(() => (document.hidden ? (timer = setTimeout(next, 20000)) : next()), 20000); };
  api('/facts').then((l) => { if (!l.length) return; list = l; el.hidden = false; at = -1; next(); }).catch(() => {}); return el;
}
