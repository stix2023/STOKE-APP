// The home screen widget: which face the buddy pulls, and when it changes. Worked out ahead of time, because the
// phone draws the widget while Stoke itself is closed.
import { settings, tz } from './db.js';
import { clock, dayStart, parseHM } from './time.js';
import { computeStreak, isMilestone, repairOf } from './streak.js';
import { streakInfo } from './queue.js';
import { remindAt } from './usage.js';
import { BUDDIES, buddyOf } from '../public/js/buddies.js';

const cards = (n) => `${n} card${n === 1 ? '' : 's'}`;
export function timeline(days = 5) {
  const s = { ...settings(), reminderTime: remindAt() }; const info = streakInfo(); const now = clock.now(); const out = []; const me = buddyOf(s);
  for (let d = info.today; d < info.today + days; d++) {
    const k = d === info.today ? info : { ...info, ...computeStreak(info.days, d, info.repaired), repair: repairOf(info.days, d, info.repaired, s.goal), todayCount: 0 }; const start = dayStart(d, tz(), s.rollover); const at = (hm) => start + ((parseHM(hm) - s.rollover * 60 + 1440) % 1440) * 60000; const n = k.current; const left = Math.max(1, s.goal - k.todayCount); const add = (when, mood, text) => out.push({ at: when, mood, n, text });
    if (k.doneToday) { add(start, isMilestone(n) ? 'party' : 'happy', isMilestone(n) ? `${n} days! What a milestone` : 'Done for today. See you tomorrow'); continue; }
    if (k.repair) { add(start, 'hope', `${cards(Math.max(1, k.repair.need - k.todayCount))} win${k.repair.need - k.todayCount === 1 ? 's' : ''} back your ${k.repair.n} days`); continue; }
    if (n > 0) {
      const saved = k.frozen.includes(d - 1); add(start, saved ? 'cold' : 'idle', saved ? 'A freeze saved your streak' : `${cards(left)} to make it ${n + 1}`); if (at(s.reminderTime) < at(s.warnTime)) add(at(s.reminderTime), 'hope', `Got a minute? ${cards(left)} to go`); add(at(s.warnTime), k.freezes ? 'worried' : 'scared', k.freezes ? 'Study tonight, or a freeze goes' : 'Your streak ends tonight!');
    } else if (k.lastBroken && d - k.lastDone <= 4) add(start, 'sad', `Your ${k.lastBroken}-day streak ended. Start again?`); else add(start, 'sleepy', `Wake me up with ${cards(left)}`);
  }
  out.sort((a, b) => a.at - b.at); const cur = out.findLastIndex((x) => x.at <= now); return { buddy: me, name: BUDDIES[me].name, states: out.slice(Math.max(0, cur)) };
}
