import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { makeCodeReviewPrompt } from '../../shared/node-code-review';
import { lessons } from '../src/content/catalog';
import { labGuide } from '../src/lib/lab-guide';
import { labArchive, labFiles } from '../src/lib/labs';

const backend = lessons.filter(lesson => lesson.moduleId !== 'react');

test('each backend lab has its own scenarios and Luna receives the same contract', () => {
  const seen = new Set<string>();
  for (const lesson of backend) {
    const examples = lesson.lab.testCases;
    assert.ok(examples && examples.length >= 2, lesson.id);
    assert.equal(new Set(examples).size, examples.length, lesson.id);
    assert.ok(examples.every(example => example.trim()), lesson.id);
    const key = JSON.stringify(examples);
    assert.ok(!seen.has(key), lesson.id);
    seen.add(key);
    const request = makeCodeReviewPrompt('const result = 1;', lesson, []);
    const context = JSON.parse(JSON.parse(request.user).lesson);
    assert.equal(context.task, lesson.task, lesson.id);
    assert.deepEqual(context.criteria, lesson.criteria, lesson.id);
    assert.deepEqual(context.steps, lesson.steps, lesson.id);
    assert.deepEqual(context.examples, examples, lesson.id);
    assert.equal(context.instructions, lesson.lab.instructions, lesson.id);
    assert.equal(context.solution, undefined);
  }
});

test('the downloadable ZIP matches practice, including its filenames and testing instructions', () => {
  for (const lesson of backend) {
    const id = lesson.id;
    const { source, test, commands, testPath, importPath, ownTests } = labGuide(lesson);
    const files = unzipSync(labArchive(lesson));
    const read = (name: string) => {
      const bytes = files[id + '/' + name];
      assert.ok(bytes, id + '/' + name);
      return strFromU8(bytes);
    };
    const readme = read('README.md');
    assert.equal(read(source), lesson.lab.starter, id);
    for (const [name, content] of Object.entries(lesson.lab.files ?? {})) {
      assert.equal(read(name), content, id);
      assert.ok(readme.includes(name), id);
    }
    for (const item of [source, test, commands, lesson.task, ...lesson.steps, ...lesson.criteria, ...lesson.lab.testCases!]) {
      assert.ok(readme.includes(item), id + ' missing ' + item);
    }
    const pkg = JSON.parse(read('package.json'));
    assert.ok(pkg.scripts.test.endsWith(' ' + testPath), id);
    const needsInstall = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length > 0;
    assert.equal(commands, needsInstall ? 'npm install\nnpm test' : 'npm test', id);
    assert.equal(ownTests, lesson.moduleId !== 'setup', id);
    const reference = labFiles(lesson, 'check-reference');
    assert.ok(reference[test].includes("from '" + importPath + "'"), id);
    assert.equal(reference[source], lesson.lab.solution, id);
    if (ownTests) {
      assert.match(read(test), /^\/\/[^\n]+\n?$/, id);
      assert.ok(readme.includes(importPath), id);
      assert.ok(read('run-tests.js').length);
      assert.ok(!readme.includes(lesson.lab.tests), id);
    } else {
      assert.equal(source, 'exercise.mjs');
      assert.equal(test, 'exercise.test.mjs');
      assert.equal(read(test), reference[test], id);
    }
  }
});
