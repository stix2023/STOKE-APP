// The Pomodoro timer as seen from every page: header chip, study screen, and the Focus page.
import { h, api, act, S, icon, toast, menu, plural, duration } from './lib.js';
export const T = { state: null, at: 0 }; const subs = new Set(); let tick = null; let audio = null; let asking = null;
export const left = () => (!T.state ? 0 : Math.max(0, T.state.running ? T.state.left - (Date.now() - T.at) : T.state.left));
export const clockText = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function onTimer(fn) { subs.add(fn); fn(); return () => subs.delete(fn); }
const notify = () => { for (const f of subs) f(); const s = T.state; document.title = s?.running ? `${clockText(left())} ${s.label} · Stoke` : 'Stoke'; };
function set(s) { T.state = s; T.at = Date.now(); clearInterval(tick); if (s.running) tick = setInterval(() => { notify(); if (left() <= 0) refresh(); }, 250); notify(); }
/** Everyone who asks while an answer is on its way waits for that same answer. */
export const refresh = () => (asking ||= fetchState().finally(() => { asking = null; }));
async function fetchState() {
  const was = T.state;
  try { const s = await api('/timer'); set(s); if (was?.running && was.phase !== s.phase) { chime(was.phase === 'focus'); toast(was.phase === 'focus' ? `Focus session done. ${s.running ? `Your ${Math.round(s.planned / 60000)}-minute break has started.` : 'Time for a break.'}` : s.running ? 'Break’s over. Your next session has started.' : 'Break’s over. Ready for the next session?', { action: ['Open timer', () => { location.hash = '#/focus'; }] }); dispatchEvent(new Event('timer-ended')); } } catch { clearInterval(tick); setTimeout(() => refresh(), 5000); }
}
/** Browsers only allow sound after a tap, so this is prepared when the timer is started. */
const unlock = () => { try { audio ??= new AudioContext(); audio.resume(); } catch { /* no audio */ } };
function chime(up) { if (!audio || !S.settings?.focusSound) return; (up ? [523, 659, 784] : [784, 587]).forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(); const t = audio.currentTime + i * 0.2; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.75); }); }
export async function timerOp(op, body = {}) {
  if (op === 'start') unlock(); const s = await api(`/timer/${op}`, { body }); set(s); if (op === 'stop' && s.saved) toast(`${duration(s.saved)} of focus saved`); return s;
}
export const breakNow = () => T.state && T.state.phase !== 'focus';
/** Small button for the study screen: starts, pauses, or opens a menu. */
export function timerButton(did) {
  const b = h('button.pomo', { onclick: (e) => { const s = T.state; if (!s) return; if (!s.started) return act(async () => { await timerOp('start', s.phase === 'focus' ? { did } : {}); toast(`${s.label} started: ${plural(Math.round(s.planned / 60000), 'minute')}`); })(e); menu(e.currentTarget, items()); } });
  const draw = () => { const s = T.state; if (!s) return; b.classList.toggle('run', s.running); b.classList.toggle('idle', !s.started); b.classList.toggle('brk', s.phase !== 'focus'); b.replaceChildren(icon('clock'), s.started ? h('span', {}, clockText(left())) : ''); const l = s.started ? `${s.label} timer, ${s.running ? 'running' : 'paused'}` : s.phase === 'focus' ? 'Start a focus session' : 'Start your break'; if (b.title !== l) { b.title = l; b.setAttribute('aria-label', l); } }; return { el: b, off: onTimer(draw) };
}
export const items = () => { const s = T.state; return [s.running ? ['Pause', () => timerOp('pause')] : ['Resume', () => timerOp('start')], [s.phase === 'focus' ? 'Finish early' : 'Skip break', () => timerOp('stop')], ['Open timer', () => { location.hash = '#/focus'; }]]; };
document.addEventListener('visibilitychange', () => { if (!document.hidden && T.state) refresh(); });
