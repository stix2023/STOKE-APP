// Study-day arithmetic. A "study day" is a civil date (as days since 1970-01-01) in the
// user's time zone, rolling over at a configurable hour (4am by default) instead of midnight.
export const DAY = 86400000;
export const clock = { now: () => Date.now() };

const fmts = new Map();
function parts(ms, tz) {
  if (!fmts.has(tz)) {
    fmts.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  const o = {};
  for (const p of fmts.get(tz).formatToParts(ms)) if (p.type !== 'literal') o[p.type] = +p.value;
  return o;
}
export function validTz(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return typeof tz === 'string' && !!tz; } catch { return false; }
}
/** Wall-clock time in tz, expressed as if it were UTC. */
function wall(ms, tz) {
  const p = parts(ms, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
export const studyDay = (ms, tz, rollover) => Math.floor((wall(ms, tz) - rollover * 3600000) / DAY);
export function dayStart(day, tz, rollover) {
  const target = day * DAY + rollover * 3600000;
  let t = target;
  for (let i = 0; i < 3; i++) t += target - wall(t, tz);
  return t;
}
export function localHM(ms, tz) { const p = parts(ms, tz); return p.hour * 60 + p.minute; }
export const dayToISO = (day) => new Date(day * DAY).toISOString().slice(0, 10);
export const parseHM = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
