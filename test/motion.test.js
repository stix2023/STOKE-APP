import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { BUDDIES, buddySvg } from '../public/js/buddies.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('every buddy has parts that can move, in every mood', () => {
  for (const id of Object.keys(BUDDIES)) for (const mood of ['idle', 'wave', 'happy', 'cheer', 'party', 'proud', 'hope', 'think', 'worried', 'scared', 'sad', 'sleepy', 'cold', 'share']) { const s = buddySvg(id, mood); for (const c of ['class="all"', 'class="look"', 'class="e l"', 'class="e r"', 'class="arm l"', 'class="arm r"', 'class="shade"']) assert.equal(s.split(c).length, 2, `${id} ${mood} ${c}`); assert.equal((s.match(/<g[ >]/g) || []).length, (s.match(/<\/g>/g) || []).length, `${id} ${mood}`); }
});
test('every buddy has a habit of its own', () => { const s = read('public/js/motion.js'); const habits = s.slice(s.indexOf('const HABIT'), s.indexOf('const RESTFUL')); for (const id of Object.keys(BUDDIES)) assert.match(habits, new RegExp(`\\n  ${id}: \\(m\\)`)); });
test('animations can be switched off, and every loop respects the device', () => {
  const css = read('public/style.css'); assert.match(css, /\[data-motion\] \*[^{]*\{animation:none!important;transition:none!important\}/); let at = 0; const inside = (i) => { let d = 0; for (let k = i; k >= 0; k--) { if (css[k] === '}') d++; else if (css[k] === '{') { if (d) d--; else { const head = css.slice(Math.max(css.lastIndexOf('}', k), css.lastIndexOf('{', k - 1), css.lastIndexOf('/', k)) + 1, k); if (/reduced-motion:no-preference/.test(head)) return true; } } } return false; };
  while ((at = css.indexOf(' infinite', at + 1)) > 0) assert.ok(inside(at), css.slice(at - 80, at + 10));
});
