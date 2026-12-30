import type { Lesson } from '../content/schema';

export function learnerWritesTests(lesson: Lesson) {
  return lesson.moduleId !== 'setup';
}

export function labTestCases(lesson: Lesson) {
  return lesson.lab.testCases ?? ['Перевір один звичайний випадок з умови.', 'Додай один граничний випадок або помилку з критеріїв.'];
}

export function labGuide(lesson: Lesson) {
  const { language, dependencies, files } = lesson.lab;
  const ownTests = learnerWritesTests(lesson);
  const typed = language !== 'js';
  const ext = ownTests ? language : 'mjs';
  const source = `exercise.${ext}`;
  const test = `exercise.test.${typed ? 'ts' : ext}`;
  const needsInstall = typed || Object.keys(dependencies ?? {}).length > 0;
  return {
    source, test, ownTests, typed, needsInstall,
    testPath: typed ? 'build/exercise.test.js' : test,
    importPath: typed ? './exercise.js' : './' + source,
    extraFiles: Object.keys(files ?? {}),
    commands: needsInstall ? 'npm install\nnpm test' : 'npm test',
    examples: labTestCases(lesson),
  };
}

export function labReadme(lesson: Lesson) {
  const guide = labGuide(lesson);
  const { source, test, ownTests, typed, extraFiles, commands, examples, importPath } = guide;
  const tick = (s: string) => '`' + s + '`';
  const blocks = [
    '# ' + lesson.title,
    lesson.task,
    '## Що перевірити',
    examples.map(item => '- ' + item).join('\n'),
    '## Як почати',
    'Розпакуй архів і відкрий термінал у папці, де є `package.json`. Потрібен Node.js 24 або новіший. Перевір версію командою `node --version`.',
    `Пиши реалізацію у ${tick(source)}. ` + (ownTests
      ? `Власні тести додай у ${tick(test)}.`
      : `Готові перевірки є у ${tick(test)}. Спочатку запусти їх на заготовці й прочитай першу помилку.`),
    extraFiles.length ? 'Додаткові файли в архіві — ' + extraFiles.map(tick).join(', ') + '.' : '',
    '## План роботи',
    lesson.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
    ...(ownTests ? [
      '## Власні тести',
      `Імпортуй ${tick('test')} з ${tick('node:test')}, ${tick('assert')} з ${tick('node:assert/strict')} і потрібні експорти з ${tick(importPath)}.`,
      typed ? `Шлях імпорту в ${tick(test)} має закінчуватися на ` + tick('.js') + '. Перед запуском TypeScript компілює обидва файли у `build/`.' : '',
      'Напиши щонайменше два тести. Почни зі звичайного випадку й перевір межу, повтор або помилку. Спершу переконайся, що тест виявляє потрібну проблему. Помилка імпорту ще нічого не каже про поведінку функції.',
      'Для об’єктів і масивів використовуй `assert.deepEqual`, для синхронної помилки `assert.throws`, для відхиленого промісу `await assert.rejects`.',
    ] : []),
    '## Запуск перевірки',
    '```sh\n' + commands + '\n```',
    guide.needsInstall ? 'Залежності встанови один раз. Після кожної зміни запускай `npm test`.' : '',
    ownTests ? 'Команда запускає твої тести й вимагає хоча б два успішні. Перевір решту правил за критеріями нижче.' : '',
    lesson.lab.instructions,
    '## Критерії',
    lesson.criteria.map(s => '- [ ] ' + s).join('\n'),
    ...(lesson.lab.refactor ? ['## Рефакторинг', tick(lesson.lab.refactor.file) + '. ' + lesson.lab.refactor.goal] : []),
    '## За бажанням',
    lesson.extensions.map(s => '- ' + s).join('\n'),
    '## Джерела',
    lesson.sources.map(s => `- [${s.title}](${s.url})`).join('\n'),
  ];
  return blocks.filter(Boolean).join('\n\n') + '\n';
}
