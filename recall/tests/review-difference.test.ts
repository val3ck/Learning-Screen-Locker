import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewDifferences} from '../src/modules/postgresql/review-difference';

const output = (fields: string[], ...rows: unknown[][]) => ({ fields, rows: rows.map(r => JSON.stringify(r)) });
const ids = (...values: number[]) => output(['id'], ...values.map(value => [value]));

test('a field swap requests the first misplaced column once', () => {
  const want = output(['id','name'], [1,'Іра']);
  const got = output(['name','id'], ['Іра',1]);
  const requirements = reviewDifferences(want, got, false);
  assert.equal(requirements.length, 1);
  assert.match(requirements[0], /«id».*першою/);
  const next = reviewDifferences(output(['id','name','city']), output(['id','city','name']), true);
  assert.match(next[0], /«name».*позиції 2/);
});

test('missing, misnamed and extra columns do not cause spurious ordering requests', () => {
  const target = output(['id','name']);
  const missing = reviewDifferences(target, output(['name']), false);
  assert.equal(missing.length, 1);
  assert.match(missing[0], /бракує.*«id»/);
  const alias = reviewDifferences(target, output(['uid','name']), false);
  assert.equal(alias.length, 2);
  assert.match(alias[0], /«id»/);
  assert.match(alias[1], /«uid»/);
  assert.match(reviewDifferences(target, output(['id','name','name']), false)[0], /«name».*повтор/);
  const extra = reviewDifferences(target, output(['id','SELECT secret FROM data','name']), false);
  assert.equal(extra.length, 1);
  assert.doesNotMatch(extra[0], /secret|SELECT/);
});

test('row order only matters for ordered tasks and matching data returns no suggestion', () => {
  assert.deepEqual(reviewDifferences(ids(1,2), ids(1,2), true), []);
  assert.deepEqual(reviewDifferences(ids(1,2), ids(2,1), false), []);
  assert.deepEqual(reviewDifferences(ids(), ids(), true), []);
  assert.match(reviewDifferences(ids(1,2), ids(2,1), true)[0], /порядок.*№1.*«id».*1/);
});

test('row counts, missing copies and extra copies remain distinguishable', () => {
  assert.match(reviewDifferences(ids(1,2), ids(1), false)[0], /2 рядки.*1 рядок/);
  assert.match(reviewDifferences(ids(1,1,2), ids(1,2), true)[0], /бракує повторів/);
  assert.match(reviewDifferences(ids(1,2), ids(1,1), false)[0], /зайві копії/);
  assert.match(reviewDifferences(ids(1,2), ids(1,1,2), false)[0], /зайві копії/);
});

test('value hints refer to the public expected row, including nulls, without echoing input', () => {
  const expected = output(['id','phone'], [7, null]);
  const given = output(['id','phone'], [7, 'learner-value']);
  const [hint] = reviewDifferences(expected, given, true);
  assert.match(hint, /«id» = 7.*«phone» = NULL/);
  assert.doesNotMatch(hint, /learner-value|порядок/);
});

test('no private values, counts, positions or learner aliases from alternate datasets', () => {
  const cases = [
    [ids(123),ids(321)],
    [ids(123,321),ids(321,123)],
    [ids(123,123),ids(123)],
    [ids(123),ids(123,321)],
    [ids(123),output(['private_value'], [321])],
  ];
  for (const [want, got] of cases) {
    const requirements = reviewDifferences(want, got, true, true);
    assert.ok(requirements.length);
    assert.doesNotMatch(requirements.join(' '), /private_value|\d|№/);
  }
});
