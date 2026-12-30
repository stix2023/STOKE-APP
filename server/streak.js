// The streak is a pure function of which days met the goal, so undoing or restoring always stays consistent.
export const FREEZE_EVERY = 7;
/** Big milestones give one more freeze on top, and room to keep more of them. */
export const REWARDS = [30, 50, 100, 200, 365];
export const maxFreezes = (best) => 2 + (best >= 30) + (best >= 100) + (best >= 365);
export const freezesFor = (n) => (n > 0 && n % FREEZE_EVERY === 0 ? 1 : 0) + (REWARDS.includes(n) ? 1 : 0);
export const isMilestone = (n) => [3, 7, 14, 30, 50, 75, 100, 150, 200, 250, 300, 365].includes(n) || (n > 365 && (n % 100 === 0 || n % 365 === 0));
export function nextMilestone(n) { let i = n + 1; while (!isMilestone(i)) i++; return i; }

export function computeStreak(doneDays, today) {
  const done = new Set(doneDays); const frozen = [];
  let current = 0, best = 0, freezes = 0, lastBroken = 0, earned = 0;
  if (done.size) {
    for (let d = Math.min(...done); d <= today; d++) {
      if (done.has(d)) {
        current++; best = Math.max(best, current);
        const had = freezes; freezes = Math.min(maxFreezes(best), freezes + freezesFor(current)); if (d === today) earned = freezes - had;
      } else if (d < today) { // today isn't over yet, so it can't break anything
        if (current > 0 && freezes > 0) { freezes--; frozen.push(d); }
        else { if (current) lastBroken = current; current = 0; freezes = 0; }
      }
    }
  }
  return { current, best, freezes, frozen, doneToday: done.has(today), lastBroken: current ? 0 : lastBroken, lastDone: done.size ? Math.max(...done) : null,
    maxFreezes: maxFreezes(best), earned, nextFreezeIn: nextFreeze(current) - current, rewards: REWARDS, nextMilestone: nextMilestone(current) };
}
function nextFreeze(n) { let i = n + 1; while (!freezesFor(i)) i++; return i; }
