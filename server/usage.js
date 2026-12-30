// When this person tends to study, worked out from their own reviews and from when the app is open. Stays on the device.
import { all, getRaw, setRaw, settings, tz, today } from './db.js';
import { clock, localHM, parseHM } from './time.js';

const HALF = 30; const DAYS = 28; const here = { on: false, at: 0 };
/** The page says it's open, once a minute, and when it goes away. */
export function seen(on) {
  here.on = !!on; here.at = clock.now(); if (!on || !settings().tz) return; const t = today(); const slot = Math.floor(localHM(clock.now(), tz()) / HALF); const u = getRaw('usage') || {}; const l = u[t] || []; if (l.includes(slot)) return;
  u[t] = [...l, slot]; for (const d of Object.keys(u)) if (+d < t - DAYS) delete u[d]; setRaw('usage', u);
}
export const inApp = () => here.on && clock.now() - here.at < 100000;
/** In the app now, or only just left it. */
export const justHere = () => here.at > 0 && (inApp() || clock.now() - here.at < 10 * 60000);
export const reset = () => { here.on = false; here.at = 0; };
const quiet = (m, s) => { const a = parseHM(s.quietFrom), b = parseHM(s.quietTo); return a === b ? false : a < b ? m >= a && m < b : m >= a || m < b; };
let memo = null;
/** Start of the hour they're most often here, like "19:30", or null until there are three days to go on. */
export function usual() {
  const s = settings(); if (!s.tz) return null; const t = today(); const key = `${t}|${s.tz}|${s.quietFrom}|${s.quietTo}`; if (memo?.key === key) return memo.v;
  const days = new Map(); const put = (d, slot) => { if (d >= t || d < t - DAYS) return; if (!days.has(d)) days.set(d, new Set()); days.get(d).add(slot); };
  for (const r of all('SELECT id,day FROM revlog WHERE imported=0 AND day>=? AND day<?', t - DAYS, t)) put(r.day, Math.floor(localHM(r.id, tz()) / HALF)); for (const [d, l] of Object.entries(getRaw('usage') || {})) for (const x of l) put(+d, x);
  let best = null; for (let i = 0; i < 48; i++) { if (quiet(i * HALF, s)) continue; let n = 0; for (const set of days.values()) if (set.has(i) || set.has((i + 1) % 48)) n += set.has(i) ? 1 : 0.9; if (n >= 2.5 && (!best || n > best.n)) best = { n, i }; }
  const v = best && best.n >= days.size * 0.3 ? `${String(Math.floor(best.i / 2)).padStart(2, '0')}:${best.i % 2 ? '30' : '00'}` : null; memo = { key, v }; return v;
}
export const forgetMemo = () => { memo = null; };
/** When the daily reminder goes out. */
export const remindAt = () => { const s = settings(); return (s.smartTime && usual()) || s.reminderTime; };
