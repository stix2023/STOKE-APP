import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import * as D from '../server/db.js'; import * as T from '../server/timer.js'; import * as N from '../server/notes.js'; import * as Q from '../server/queue.js'; import { fresh, mins, nt, days } from './helpers.js'; import { sender } from '../server/notify.js';
beforeEach(() => fresh()); const M = 60000; const rows = () => D.all('SELECT ms,completed FROM focus ORDER BY id').map((r) => [r.ms / M, r.completed]);
test('a full cycle: focus, short breaks, then a long break', () => {
  for (let i = 1; i <= 4; i++) { T.act('start'); mins(25); T.sync(); const v = T.view(); assert.equal(v.phase, i < 4 ? 'short' : 'long'); assert.equal(v.running, true); mins(i < 4 ? 5 : 15); T.sync(); assert.equal(T.view().phase, 'focus'); assert.equal(T.view().running, false); assert.equal(T.view().round, i % 4); }
  assert.deepEqual(rows(), Array(4).fill([25, 1])); assert.equal(T.studyTime(7).sessionsToday, 4);
});
test('pausing, finishing early, and ignoring very short sessions', () => {
  T.act('start'); mins(10); T.act('pause'); mins(30); assert.equal(T.view().left, 15 * M); T.act('start'); mins(2); assert.equal(T.act('stop').saved, 12 * M); assert.deepEqual(rows(), [[12, 0]]);
  T.act('start'); mins(0.5); assert.equal(T.act('stop').saved, 0); assert.equal(rows().length, 1); assert.equal(T.view().started, false);
});
test('left running while the server is off: records one session, then waits', () => { D.setRaw('app', { tz: 'UTC', autoFocus: true }); T.act('start'); days(2); T.sync(); assert.deepEqual(rows(), [[25, 1]]); assert.equal(T.view().running, false); });
test('with everything automatic it still stops after one cycle', () => { D.setRaw('app', { tz: 'UTC', autoFocus: true }); T.act('start'); for (let i = 0; i < 600; i++) { mins(1); T.sync(); } assert.equal(rows().length, 4); assert.equal(T.view().running, false); });
test('study time never counts the same minutes twice', () => {
  for (const f of ['a', 'b', 'c']) N.addNote({ ntid: nt('Basic'), did: 1, fields: { Front: f, Back: 'x' } }); const go = () => Q.answer(Q.next(1).card.id, 4, 30000);
  go(); mins(1); T.act('start', { did: 1 }); mins(5); go(); mins(5); T.act('pause'); mins(1); go(); mins(1); T.act('stop'); const s = T.studyTime(7); assert.equal(s.todayMs, 11 * M); assert.deepEqual(s.subjects, [{ name: 'Default', ms: 11 * M }]); assert.equal(s.hours.reduce((a, b) => a + b), 11 * M); assert.equal(s.recent.length, 1);
  T.deleteSession(s.recent[0].id); assert.equal(T.studyTime(7).todayMs, 1.5 * M); D.undo(); assert.equal(T.studyTime(7).todayMs, 11 * M);
});
test('notifies when a session ends, unless turned off', async () => { D.run("INSERT INTO push_subs VALUES('e','{}','x',0)"); const got = []; const o = sender.send; sender.send = async (s, b) => got.push(JSON.parse(b).title); try { T.act('start'); mins(25); T.sync(); T.sync(); mins(5); T.sync(); assert.deepEqual(got, ['Focus session done', 'Break’s over']); D.setRaw('app', { tz: 'UTC', focusNotify: false }); T.act('start'); mins(25); T.sync(); assert.equal(got.length, 2); } finally { sender.send = o; } });
test('bad input is refused', () => { assert.throws(() => T.act('nope'), { status: 400 }); assert.throws(() => T.act('start', { did: 999 }), { status: 404 }); });
