// What Stoke needs the device's permission for, and asking for it.
import { h, api, act, APP, icon, toast, confirmBox } from './lib.js';
import { pushState, enablePush, WHY } from './settings.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Asks Android, then waits for the person to answer or come back. */
async function askPhone(what) { const was = (await api('/phone')).answered; await api('/phone/ask', { body: { what } }); for (let i = 0; i < 600; i++) { await wait(400); const s = await api('/phone').catch(() => null); if (s && s.answered !== was) return s; } return api('/phone'); }
/** Makes sure Android lets Stoke record before the page tries to. */
export const askMic = async () => (await api('/phone')).perms.mic || (await askPhone('mic')).perms.mic;
const LIST = [
  { key: 'notifications', icon: 'bell', name: 'Notifications', why: 'Streak reminders, even when Stoke is closed', on: (p) => p.allowed },
  { key: 'alarm', icon: 'clock', name: 'Alarms and reminders', why: 'So reminders arrive on time', on: (p) => p.perms.alarm, app: true },
  { key: 'battery', icon: 'play', name: 'Run in the background', why: 'So battery saving doesn’t block reminders. You choose this in your phone’s settings', on: (p) => p.perms.battery, app: true },
  { key: 'mic', icon: 'mic', name: 'Microphone', why: 'To record sound on a card. Only while you’re recording', on: (p) => p.perms.mic },
];
/** Why this browser can't be asked at all, if it can't. */
const stuck = (x, p) => (x.key === 'notifications' && WHY[p.push]) || '';
async function state() {
  if (APP) return api('/phone'); const push = await pushState(); let mic = false; try { mic = (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { /* the browser doesn't say */ } return { allowed: push === 'on', push, perms: { mic } };
}
async function ask(key) {
  if (APP) { if (key === 'battery' && !await confirmBox('Run in the background', 'Your phone’s settings for Stoke will open next. Tap Battery, which may be called App battery usage, then choose Unrestricted. Then come back here.', 'Open settings', false)) return; await askPhone(key); if (key === 'notifications') await api('/phone/notify', { body: { on: true } }).catch(() => {}); return; }
  if (key === 'notifications') await enablePush(); else { if (!navigator.mediaDevices) throw new Error('This browser can’t record sound'); const s = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => { throw new Error('The microphone wasn’t allowed. You can change that in your browser’s settings for this site.'); }); s.getTracks().forEach((t) => t.stop()); }
}
export const missing = async () => { const p = await state(); return LIST.filter((x) => (APP || !x.app) && !x.on(p)).map((x) => x.key); };
/** The list with a button for each. `on(missingKeys)` runs after every change. */
export function permList(on = () => {}) {
  const box = h('ul.perms'); const list = LIST.filter((x) => APP || !x.app); let busy = false;
  const draw = async () => { const p = await state(); box.replaceChildren(...list.map((x) => { const ok = x.on(p); return h('li', {}, h('span.permi', { class: ok ? 'ok2' : '' }, icon(ok ? 'check' : x.icon)), h('div', {}, h('b', {}, x.name), h('span', {}, stuck(x, p) || x.why)), stuck(x, p) ? '' : ok ? h('span.muted', {}, 'Allowed') : h('button.btn.sm', { type: 'button', 'aria-label': `Allow ${x.name.toLowerCase()}`, onclick: act(async () => { if (busy) return; busy = true; try { await ask(x.key); } finally { busy = false; await draw(); } }) }, 'Allow')); })); on(list.filter((x) => !x.on(p) && !stuck(x, p)).map((x) => x.key)); };
  draw().catch((e) => toast(e.message, { error: true })); const back = () => { if (!box.isConnected && box.dataset.shown) { document.removeEventListener('visibilitychange', back); return; } if (box.isConnected) box.dataset.shown = '1'; if (!document.hidden && !busy) draw().catch(() => {}); }; document.addEventListener('visibilitychange', back);
  /** One after another. Saying no to one doesn't stop the rest. */
  const all = async () => { if (busy) return; busy = true; try { for (const x of list) { const p = await state(); if (x.on(p) || stuck(x, p)) continue; try { await ask(x.key); } catch (e) { toast(e.message, { error: true }); } await draw(); } } finally { busy = false; await draw(); } };
  return { el: box, all };
}
/** For people who set Stoke up before it asked for all of these. */
export function permCard() {
  if (!APP || localStorage.getItem('perms') === '1') return ''; const el = h('section.panel.ready', { hidden: true }, h('div', {}, h('b', {}, 'Help reminders get through'), h('p.muted.small', {}, 'Your phone may be holding them back.')), h('a.btn.sm.primary', { href: '#/permissions' }, 'Fix it'), h('button.icon.sm', { 'aria-label': 'Put away', onclick: () => { localStorage.setItem('perms', '1'); el.remove(); } }, icon('x'))); missing().then((m) => { if (m.some((k) => k !== 'mic')) el.hidden = false; else el.remove(); }, () => el.remove()); return el;
}
export async function permsView(root) {
  const all = h('button.btn.primary', { hidden: true }, 'Allow all'); const l = permList((m) => { all.hidden = m.length < 2; }); all.onclick = act(l.all);
  root.replaceChildren(h('h1', {}, 'Permissions'), h('section.panel', {}, h('p.muted', {}, 'Stoke asks only for what a feature needs. You can say no and change your mind here later.'), l.el, h('div.row', {}, all)), APP ? h('section.panel', {}, h('h2', {}, 'Still no reminders?'), h('p.muted', {}, 'Some phones, such as Tecno, Infinix, Xiaomi, Oppo, Vivo and Samsung, have their own battery saver as well. In your phone’s Settings, open Apps, then Stoke, then Battery, and choose “Unrestricted” or “No restrictions”. If there’s an “Autostart” switch, turn it on. Using “Force stop” on Stoke stops reminders until you open it again.')) : '');
}
