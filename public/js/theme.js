// Runs before first paint so a chosen theme doesn't flash.
try { const t = localStorage.getItem('theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; const m = localStorage.getItem('motion') || (localStorage.getItem('motion-slow') === '1' ? 'gentle' : ''); if (m === 'gentle' || m === 'off') document.documentElement.dataset.motion = m; } catch { /* storage off */ }

// Small gaps in older built-in browsers, back to the oldest one the Android app accepts.
globalThis.structuredClone ??= (x) => JSON.parse(JSON.stringify(x));
for (const P of [Array.prototype, String.prototype]) P.at ??= function at(i) { return this[i < 0 ? this.length + i : i]; };
Array.prototype.findLastIndex ??= function findLastIndex(f) { for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return i; return -1; };
