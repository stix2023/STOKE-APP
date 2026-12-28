// The streak is a pure function of which days met the goal, so undoing or restoring always stays consistent.
export const MAX_FREEZES = 2;
export const FREEZE_EVERY = 7;
export const isMilestone = (n) => [3, 7, 14, 30, 50, 75, 100, 150, 200, 250, 300, 365].includes(n) || (n > 365 && (n % 100 === 0 || n % 365 === 0));
export function nextMilestone(n) { let i = n + 1; while (!isMilestone(i)) i++; return i; }

export function computeStreak(doneDays, today) {
  const done = new Set(doneDays); const frozen = [];
  let current = 0, best = 0, freezes = 0, lastBroken = 0;
  if (done.size) {
    for (let d = Math.min(...done); d <= today; d++) {
      if (done.has(d)) {
        current++; best = Math.max(best, current);
        if (current % FREEZE_EVERY === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
      } else if (d < today) { // today isn't over yet, so it can't break anything
        if (current > 0 && freezes > 0) { freezes--; frozen.push(d); }
        else { if (current) lastBroken = current; current = 0; freezes = 0; }
      }
    }
  }
  return { current, best, freezes, frozen, doneToday: done.has(today), lastBroken: current ? 0 : lastBroken, lastDone: done.size ? Math.max(...done) : null,
    nextFreezeIn: FREEZE_EVERY - (current % FREEZE_EVERY), nextMilestone: nextMilestone(current) };
}
