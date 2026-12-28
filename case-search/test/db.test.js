import test from 'node:test'; import assert from 'node:assert/strict';
import { fresh, land, job } from './helpers.js'; import * as D from '../server/db.js';

test('finds the case that fits, best first, with the matching passages', () => {
  fresh(); const a = D.addCase(land); D.addCase(job);
  const r = D.retrieve(['company felled trees on tribal land', 'trespass'], {}); assert.equal(r[0].id, a); assert.ok(r[0].hits.length);
});
test('topics help find a case whose text uses other words', () => { fresh(); D.addCase(land); const b = D.addCase({ ...job, topics: 'redundancy' }); assert.equal(D.retrieve(['redundancy'], {})[0].id, b); });
test('court and year filters', () => {
  fresh(); const a = D.addCase(land); const b = D.addCase(job); const q = ['land', 'dismissed'];
  assert.deepEqual(D.retrieve(q, { court: 'Court of Appeal' }).map((r) => r.id), [b]); assert.deepEqual(D.retrieve(q, { to: 2015 }).map((r) => r.id), [a]); assert.deepEqual(D.retrieve(q, { from: 2019, to: 2019 }).map((r) => r.id), [b]);
});
test('search operators and punctuation can’t break a search', () => { fresh(); D.addCase(land); for (const q of ['"land', 'land AND (', 'NEAR(* ^', "it's -- land;", '', '???', 'AND OR NOT']) D.retrieve([q], {}); assert.equal(D.retrieve(["owner's land ("], {}).length, 1); });
test('samples disappear once there is a real judgment', () => { fresh(); D.addCase({ ...land, sample: 1 }); assert.equal(D.retrieve(['land'], {}).length, 1); assert.equal(D.info().samples, true); D.addCase(job); assert.equal(D.retrieve(['land'], {}).length, 0); assert.equal(D.info().samples, false); assert.equal(D.info().count, 1); });
test('the same citation can’t be added twice, and bad details are refused', () => {
  fresh(); D.addCase(land); assert.throws(() => D.addCase({ ...land, citation: 't 1 ' }), /already/);
  for (const [k, v, m] of [['name', '', /name/], ['citation', '', /citation/], ['court', '', /court/], ['date', '4 March', /date/], ['date', '2011-13-40', /date/], ['text', '', /text/], ['source', 'javascript:alert(1)', /link/]]) assert.throws(() => D.addCase({ ...land, citation: 'X', [k]: v }), m);
});
test('deleting a case removes it from search', () => { fresh(); const a = D.addCase(land); D.deleteCase(a); assert.equal(D.getCase(a), null); assert.deepEqual(D.retrieve(['land', 'trespass'], {}), []); });
