// AI answers the person reported. They stay on this device unless the person emails one.
import { getRaw, setRaw } from './db.js';
import { clock } from './time.js';
import { unsay } from './facts.js';

export const REASONS = ['Offensive or hateful', 'Sexual', 'Dangerous or harmful', 'Wrong or misleading', 'Something else'];
const cut = (s, n) => String(s ?? '').trim().slice(0, n);
export const list = () => getRaw('reports') || [];
export function add({ reason, note, question, answer }) {
  if (!REASONS.includes(reason)) throw Object.assign(new Error('Choose what’s wrong'), { status: 400 });
  if (!cut(answer, 1)) throw Object.assign(new Error('There’s no answer to report'), { status: 400 });
  const r = { at: clock.now(), reason, note: cut(note, 1000), question: cut(question, 1000), answer: cut(answer, 6000) };
  setRaw('reports', [...list(), r].slice(-50)); unsay(r.answer); return r;
}
export const clear = () => setRaw('reports', []);
