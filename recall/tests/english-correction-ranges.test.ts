import test from 'node:test';
import assert from 'node:assert/strict';
import {remapCorrections} from '../src/modules/english/correction-ranges';

test('an edit removes intersecting spans and shifts later ones without mutating the source', () => {
  const first = {start:0, end:2, id:'first'};
  const last = Object.freeze({start:8, end:11, id:'last'});
  const ranges = [first, {start:3, end:7, id:'verb'}, {start:0, end:7, id:'phrase'}, last] as const;

  assert.deepEqual(remapCorrections('We goes out', 'We go out', ranges), [
    first, {start:6, end:9, id:'last'},
  ]);
  assert.deepEqual(remapCorrections('We goes out', '', ranges), []);
  assert.deepEqual(remapCorrections('We goes out', 'We goes out', ranges), ranges);
});

test('changing the case, extending a word or joining neighbors invalidates the underline', () => {
  const ranges = [{start:0, end:2}];
  for (const after of ['Go', 'going', 'ago', 'go2', 'go\u0301']) {
    assert.deepEqual(remapCorrections('go', after, ranges), [], after);
  }
  assert.deepEqual(remapCorrections('go on', 'goon', [...ranges, {start:3, end:5}]), []);
});

test('whole words survive adjacent punctuation and separate insertions with shared letters', () => {
  const ranges = [{start:0, end:2}];
  assert.deepEqual(remapCorrections('go', 'go!', ranges), ranges);
  assert.deepEqual(remapCorrections('go', 'go ago', ranges), ranges);
  assert.deepEqual(remapCorrections('go', 'going go', ranges), [{start:6, end:8}]);
  assert.deepEqual(remapCorrections('go', '🙂\ngo', ranges), [{start:3, end:5}]);
});

test('editing one occurrence keeps the other annotations on their own occurrences', () => {
  const ranges = [0, 3, 6].map((start, id) => ({start, end:start + 2, id}));
  assert.deepEqual(remapCorrections('go go go', 'go went go', ranges), [
    ranges[0], {start:8, end:10, id:2},
  ]);
  assert.deepEqual(remapCorrections('go go go', 'go go', ranges), ranges.slice(0, 2));
});

test('a paste changing both ends keeps only a unique standalone word in the middle', () => {
  const range = {start:3, end:5, id:'verb'};
  assert.deepEqual(remapCorrections('We go early', 'They go later', [range]), [
    {start:5, end:7, id:'verb'},
  ]);
  for (const after of ['They go go later', 'They forgot', 'They Go later']) {
    assert.deepEqual(remapCorrections('We go early', after, [range]), [], after);
  }
  assert.deepEqual(remapCorrections('We go go early', 'They go later', [range]), []);
  assert.deepEqual(remapCorrections('We goes early', 'They go later', [range]), []);
});
