import test from 'node:test'; import assert from 'node:assert/strict';
import { studyDay, dayStart, dayToISO } from '../server/time.js';
import { computeStreak } from '../server/streak.js'; import { dueReminder } from '../server/notify.js';
import { renderCard, renderCloze, clozeNumbers, cardOrds } from '../server/render.js';
import { outcomes, fuzz, parseSteps } from '../server/sched.js'; import { DEFAULT_PRESET, DEFAULT_SETTINGS } from '../server/db.js';

test('study days roll over at 4am local time, including across DST', () => {
  const tz = 'Pacific/Guadalcanal'; // UTC+11
  assert.equal(dayToISO(studyDay(Date.UTC(2026, 0, 9, 16, 59), tz, 4)), '2026-01-09'); assert.equal(dayToISO(studyDay(Date.UTC(2026, 0, 9, 17, 0), tz, 4)), '2026-01-10');
  for (const z of [tz, 'America/New_York', 'Europe/London']) for (let d = 20500; d < 20900; d++) { const s = dayStart(d, z, 4); assert.equal(studyDay(s, z, 4), d); assert.equal(studyDay(s - 1000, z, 4), d - 1); }
});
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
test('streak counts, survives an unfinished today, and breaks after a miss', () => {
  assert.equal(computeStreak([], 10).current, 0); assert.equal(computeStreak([8, 9], 10).current, 2); assert.equal(computeStreak([8, 9, 10], 10).current, 3);
  const b = computeStreak([7, 8], 10); assert.equal(b.current, 0); assert.equal(b.best, 2); assert.equal(b.lastBroken, 2);
});
test('freezes: earned every 7 days, up to 2 at first, spent automatically', () => {
  assert.equal(computeStreak(range(1, 7), 7).freezes, 1); assert.equal(computeStreak(range(1, 29), 29).freezes, 2);
  const s = computeStreak([...range(1, 7), 9], 9); assert.equal(s.current, 8); assert.deepEqual(s.frozen, [8]); assert.equal(s.freezes, 0);
  assert.equal(computeStreak(range(1, 7), 10).current, 0); assert.equal(computeStreak(range(1, 14), 17).current, 14);
});
test('reminders', () => {
  const base = { rollover: 4, settings: DEFAULT_SETTINGS, sent: new Set(), waiting: 5 }; const st = (o) => ({ current: 3, doneToday: false, goal: 1, todayCount: 0, freezes: 0, frozen: [], today: 100, ...o }); const at = (h, m = 0) => h * 60 + m; const k = (minute, s = {}, o = {}) => dueReminder({ ...base, minute, streak: st(s), ...o })?.kind;
  assert.equal(k(at(17, 59)), undefined); assert.equal(k(at(18)), 'reminder'); assert.equal(k(at(18), { doneToday: true }), undefined); assert.equal(k(at(18, 5), {}, { sent: new Set(['reminder']) }), undefined);
  assert.equal(k(at(21)), 'warn'); assert.equal(k(at(21), { current: 0 }), undefined); assert.equal(k(at(22, 30)), undefined); assert.equal(k(at(2)), undefined);
  assert.equal(k(at(1), {}, { settings: { ...DEFAULT_SETTINGS, warnTime: '01:00', quietFrom: '03:00', quietTo: '07:00' } }), 'warn'); // after midnight, same study day
  assert.equal(k(at(9), {}, { settings: { ...DEFAULT_SETTINGS, warnTime: '01:00' } }), undefined);
});
test('cloze parsing: hints, nesting, literals', () => {
  assert.equal(renderCloze('{{c1::Honiara::city}} is in {{c2::Guadalcanal}}', 1, false), '<span class="cloze" data-ordinal="1">[city]</span> is in <span class="cloze-inactive" data-ordinal="2">Guadalcanal</span>');
  assert.match(renderCloze('{{c1::a {{c2::b}} c}}', 2, false), /a <span class="cloze" data-ordinal="2">\[\.\.\.\]<\/span> c/); assert.deepEqual(clozeNumbers('{{c3::x}} {{c1,2::y}} {{c9::open'), [1, 2, 3]);
  assert.match(renderCloze('{{c1::image-occlusion:rect:left=.1:top=.2:width=.3:height=.4:oi=1}}', 1, false), /io-active.*data-left="0.1"/);
});
test('templates: conditionals, FrontSide, type-in, escaping of tts, card generation', () => {
  const n = { cloze: 0, name: 'T', fields: [{ name: 'F' }, { name: 'B' }], templates: [{ name: 'a', qfmt: '{{F}}{{type:B}}', afmt: '{{FrontSide}}|{{#B}}{{hint:B}}{{/B}}{{^B}}none{{/B}}' }, { name: 'b', qfmt: '{{#B}}{{B}}{{/B}}', afmt: '{{F}}' }] };
  const r = renderCard({ nt: n, tpl: n.templates[0], ord: 0, fields: { F: 'x [sound:a.mp3]', B: 'y' }, special: {} }); assert.equal(r.typeExpected, 'y'); assert.match(r.question, /data-src="a.mp3".*data-type-answer/); assert.match(r.answer, /details/);
  assert.deepEqual(cardOrds(n, { F: 'x', B: '' }), [0]); assert.deepEqual(cardOrds(n, { F: 'x', B: 'y' }), [0, 1]);
});
test('scheduler: learning steps, graduation, lapse, ordering', () => {
  const cfg = DEFAULT_PRESET; let o = outcomes({ id: 1, reps: 0, state: 0 }, cfg, 0); assert.deepEqual([o[1].secs, o[2].secs, o[3].secs], [60, 330, 600]); assert.equal(o[4].state, 2);
  const g = outcomes({ id: 1, reps: 1, state: 1, step: 1, stability: o[3].stability, difficulty: o[3].difficulty }, cfg, 0)[3]; assert.equal(g.state, 2); assert.ok(g.ivl >= 1);
  o = outcomes({ id: 1, reps: 5, state: 2, stability: 20, difficulty: 5 }, cfg, 20); assert.equal(o[1].state, 3); assert.equal(o[1].secs, 600); assert.ok(o[1].lapse && o[2].ivl < o[3].ivl && o[3].ivl < o[4].ivl && o[1].stability < 20);
  assert.ok(outcomes({ id: 1, reps: 5, state: 2, stability: 1e5, difficulty: 2 }, { ...cfg, maxInterval: 100 }, 90)[4].ivl <= 100); assert.throws(() => parseSteps('1x')); for (let i = 0; i < 200; i++) { const f = fuzz(100, i, 36500); assert.ok(f >= 93 && f <= 107); }
});
