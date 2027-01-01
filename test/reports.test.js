import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import crypto from 'node:crypto'; import * as D from '../server/db.js'; import * as R from '../server/reports.js'; import { createApp } from '../server/app.js'; import { fresh } from './helpers.js';
test('a reported answer is kept on the device, and the buddy stops saying it', () => {
  fresh(); D.setRaw('facts', { at: 1, said: { a: 'Bad line', b: 'Good line' } }); R.add({ reason: R.REASONS[0], note: ' rude ', answer: 'Bad line' });
  assert.deepEqual(R.list().map((r) => [r.reason, r.note, r.answer]), [[R.REASONS[0], 'rude', 'Bad line']]); assert.deepEqual(D.getRaw('facts').said, { b: 'Good line' });
  assert.throws(() => R.add({ reason: 'nonsense', answer: 'x' }), /Choose/); assert.throws(() => R.add({ reason: R.REASONS[1], answer: ' ' }), /no answer/);
  for (let i = 0; i < 60; i++) R.add({ reason: R.REASONS[1], answer: 'x'.repeat(9000) }); assert.equal(R.list().length, 50); assert.equal(R.list()[0].answer.length, 6000); R.clear(); assert.equal(R.list().length, 0);
});
test('reports stay out of backups and go through the server', async () => {
  fresh(); D.run('INSERT INTO sessions(token,created) VALUES(?,?)', crypto.createHash('sha256').update('t').digest('hex'), Date.now()); const headers = { cookie: 'stoke=t', 'content-type': 'application/json' }; const s = createApp().listen(0); const u = `http://127.0.0.1:${s.address().port}/api/ai/reports`;
  try { const r = await fetch(u, { method: 'POST', headers, body: JSON.stringify({ reason: R.REASONS[2], question: 'Q', answer: 'A' }) }); assert.equal(r.status, 200); const g = await (await fetch(u, { headers })).json(); assert.equal(g.reports.length, 1); assert.equal(g.reasons.length, R.REASONS.length); } finally { s.close(); }
  assert.match(fs.readFileSync(new URL('../server/app.js', import.meta.url), 'utf8'), /PRIVATE = \[.*'reports'/);
});
test('the app asks Google for nothing it isn’t allowed, and the repository holds no address', () => {
  const m = fs.readFileSync(new URL('../android/AndroidManifest.xml', import.meta.url), 'utf8'); assert.doesNotMatch(m, /IGNORE_BATTERY|USE_EXACT_ALARM|INSTALL_PACKAGES|EXTERNAL_STORAGE|QUERY_ALL/); assert.match(m, /targetSdkVersion="36"/);
  assert.match(fs.readFileSync(new URL('../public/js/build.js', import.meta.url), 'utf8'), /CONTACT = '';/);
});
