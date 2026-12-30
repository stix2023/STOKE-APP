// Adding the home screen widget, once.
import { h, api, act, icon, toast } from './lib.js';
export function widgetPanel() {
  const row = h('div.row'); let had = null; const draw = async () => { const { widgets } = await api('/phone'); if (had === 0 && widgets > 0) toast('Widget added to your home screen'); had = widgets; row.replaceChildren(widgets > 0 ? h('button.btn.added', { disabled: true }, icon('check'), 'Widget added') : h('button.btn', { onclick: act(async () => { if ((await api('/phone')).widgets > 0) return draw(); await api('/phone/widget', { method: 'POST' }); poll(); }) }, icon('plus'), 'Add the widget')); };
  let left = 0; const poll = () => { left = 40; const go = async () => { if (!row.isConnected || left-- <= 0) return; await draw().catch(() => {}); if (!had) setTimeout(go, 1500); }; setTimeout(go, 1500); }; const back = () => { if (!document.hidden) { if (row.isConnected) draw().catch(() => {}); else document.removeEventListener('visibilitychange', back); } }; document.addEventListener('visibilitychange', back); draw().catch(() => {});
  return h('section.panel', { id: 'widget' }, h('h2', {}, 'Home screen widget'), h('p.muted', {}, 'Your streak and your buddy’s mood, without opening Stoke.'), row);
}
