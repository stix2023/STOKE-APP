import test from 'node:test'; import assert from 'node:assert/strict';
import { fresh, land, job } from './helpers.js'; import * as D from '../server/db.js'; import { runSearch, excerpt } from '../server/search.js'; import { createAi } from '../server/ai.js';

const m = (o) => ({ case_id: 0, fit: 'close', effect: 'helps', why: 'Both concern land.', differs: 'Here it is a road.', holding: 'Granted.', passage: 0, quote: 'the defendant entered customary land', ...o });
const fake = (matches, seen = {}) => ({ understand: async (s) => { seen.s = s; return { issues: ['Trespass'], searches: ['customary land trespass'] }; }, compare: async (x) => { seen.x = x; return { matches: typeof matches === 'function' ? matches(x) : matches, none_reason: 'Nothing on point.' }; } });

test('shows the matching case with a checked quote and the printed paragraph number', async () => {
  fresh(); const a = D.addCase(land); const r = await runSearch({ situation: 'logging', ai: fake([m({ case_id: a })]) });
  assert.equal(r.mode, 'ai'); assert.equal(r.matches.length, 1); const x = r.matches[0];
  assert.deepEqual([x.name, x.citation, x.court, x.passage.para, x.quote, x.effect], ['Test v Boundary', 'T 1', 'High Court', 1, 'the defendant entered customary land', 'helps']); assert.ok(x.passage.text.includes(x.quote));
});
test('invented cases, invented quotes and repeats never reach the page', async () => {
  fresh(); const a = D.addCase(land); const b = D.addCase(job);
  const r = await runSearch({ situation: 'x', ai: fake([m({ case_id: 999 }), m({ case_id: b, quote: 'the worker must always be reinstated' }), m({ case_id: a }), m({ case_id: a })]) }); assert.deepEqual(r.matches.map((x) => x.id), [a]);
});
test('a right quote with the wrong passage number is put under the right one', async () => { fresh(); const a = D.addCase(land); const r = await runSearch({ situation: 'x', ai: fake([m({ case_id: a, passage: 77, quote: 'The injunction is granted until the chiefs decide.' })]) }); assert.equal(r.matches[0].passage.para, 3); });
test('no more than five cases', async () => { fresh(); for (let i = 0; i < 8; i++) D.addCase({ ...land, citation: `L ${i}` }); const r = await runSearch({ situation: 'land', ai: fake((x) => x.cases.map((c) => m({ case_id: c.id }))) }); assert.equal(r.matches.length, 5); });
test('says so when nothing fits', async () => { fresh(); D.addCase(land); const r = await runSearch({ situation: 'x', ai: fake([]) }); assert.deepEqual([r.matches.length, r.reason], [0, 'Nothing on point.']); });
test('in a small collection every case is read even if no words match', async () => { fresh(); D.addCase(land); D.addCase(job); const seen = {}; await runSearch({ situation: 'zzz', ai: fake([], seen) }); assert.equal(seen.x.cases.length, 2); });
test('filters hold in a small collection too', async () => { fresh(); D.addCase(land); D.addCase(job); const seen = {}; await runSearch({ situation: 'zzz', filters: { court: 'High Court' }, ai: fake([], seen) }); assert.deepEqual(seen.x.cases.map((c) => c.name), ['Test v Boundary']); });
test('without an AI key it matches words and says so', async () => { fresh(); D.addCase(land); D.addCase(job); const r = await runSearch({ situation: 'My client was dismissed without notice', ai: null }); assert.equal(r.mode, 'words'); assert.equal(r.matches[0].name, 'Test v Employer'); assert.equal(r.matches[0].why, undefined); assert.ok(r.matches[0].passage.text); });
test('very long judgments are cut to the opening, the ending and the matching parts', () => {
  const passages = Array.from({ length: 300 }, (_, i) => ({ seq: i, para: i + 1, text: `P${i}. ${'word '.repeat(100)}` })); const t = excerpt({ passages }, [150]);
  assert.equal(t.partial, true); assert.ok(t.text.length < 26000); for (const s of ['P0.', 'P150.', 'P299.', 'left out']) assert.ok(t.text.includes(s), s); assert.ok(!t.text.includes('P60.'));
});

const client = (final) => ({ beta: { messages: { stream: (p) => { client.p = p; return { finalMessage: async () => { if (final instanceof Error) throw final; return final; } }; } } } });
const reply = (o, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o) }] });
test('AI replies are read, and refusals, cut-off and broken replies become plain errors', async () => {
  assert.deepEqual(await createAi(client(reply({ issues: ['a'], searches: ['b'] }))).understand('s'), { issues: ['a'], searches: ['b'] });
  for (const [r, msg] of [[reply('', 'refusal'), /declined/], [reply('{"iss', 'max_tokens'), /try again/i], [reply({}, 'schema_enforcement_failed'), /try again/i], [reply('nope'), /try again/i], [Object.assign(new Error('secret'), { status: 500 }), /try again/i]]) await assert.rejects(createAi(client(r)).understand('s'), (e) => msg.test(e.message) && !/secret/.test(e.message) && e.expose);
});
test('text pasted before a fallback model took over is ignored', async () => { const r = reply({ issues: ['z'], searches: ['z'] }); r.content.unshift({ type: 'text', text: '{"iss' }, { type: 'fallback' }); assert.deepEqual((await createAi(client(r)).understand('s')).issues, ['z']); });
