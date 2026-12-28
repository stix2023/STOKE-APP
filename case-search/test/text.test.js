import test from 'node:test'; import assert from 'node:assert/strict';
import { toPassages, findQuote, readFile } from '../server/text.js';

test('numbered paragraphs keep the numbers printed in the judgment', () => {
  const p = toPassages('HIGH COURT\n\n1. First point.\n\n[2] Second point.\nIt carries on.\n\n3) Third.');
  assert.deepEqual(p.map((x) => [x.para, x.text]), [[null, 'HIGH COURT'], [1, 'First point.'], [2, 'Second point. It carries on.'], [3, 'Third.']]);
});
test('PDF text with no blank lines still splits at paragraph numbers', () => {
  assert.deepEqual(toPassages('1. The claim fails.\n2. Costs follow.').map((x) => x.para), [1, 2]);
});
test('a section number or year at a line start is not a paragraph number', () => {
  const p = toPassages('1. The power arises under section\n2. of the Act passed in\n1978. It was used here.\n2. The next point.');
  assert.deepEqual(p.map((x) => x.para), [1, 2]);
  assert.match(p[0].text, /section 2\. of the Act passed in 1978\./);
});
test('page numbers are dropped', () => { assert.equal(toPassages('The claim\n12\nPage 3 of 9\nfails.')[0].text, 'The claim fails.'); });
test('long text is broken into readable passages without losing words', () => {
  const s = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} about the land.`).join(' '); const p = toPassages(s);
  assert.ok(p.length > 3); assert.ok(p.every((x) => x.para === null && x.text.length <= 1500)); assert.equal(p.map((x) => x.text).join(' '), s);
});
test('quotes match despite curly quotes, dashes and spacing, and come back in the judgment’s own characters', () => {
  const t = 'The Court said the “custom owners” – not the company – decide.';
  assert.equal(findQuote(t, 'the "custom owners" -  not the company'), 'the “custom owners” – not the company');
  assert.equal(findQuote(t, 'the custom owners always decide'), null);
  assert.equal(findQuote(t, 'the'), null);
});
test('a changed word in a quote is caught', () => { assert.equal(findQuote('The injunction is not granted in this case.', 'The injunction is granted in this case.'), null); });
test('text files are read; unknown, empty and damaged files are explained', async () => {
  assert.equal(await readFile('a.txt', Buffer.from('Hello there, this is the judgment of the court in full.')), 'Hello there, this is the judgment of the court in full.');
  await assert.rejects(readFile('a.xls', Buffer.from('x')), /PDF, Word/); await assert.rejects(readFile('a.txt', Buffer.from(' ')), /scan/); await assert.rejects(readFile('a.pdf', Buffer.from('junk')), /couldn’t be opened/); await assert.rejects(readFile('a.doc', Buffer.from('x')), /\.docx/);
});
test('one unreadable paragraph number doesn’t give later passages a wrong number', () => {
  const p = toPassages('1. One.\n\n2. Two.\n\nThree, whose number was lost.\n\n4. Four.\n\n5. Five.');
  assert.deepEqual(p.map((x) => [x.para, x.text]), [[1, 'One.'], [2, 'Two.'], [null, 'Three, whose number was lost.'], [4, 'Four.'], [5, 'Five.']]);
});
test('a numbered section quoted inside a paragraph doesn’t derail the numbering', () => {
  assert.deepEqual(toPassages('1. One.\n\n2. The Act says:\n\n4. A person must ask.\n\n3. Three.\n\n4. Four.').map((x) => x.para), [1, 2, 2, 3, 4]);
});
