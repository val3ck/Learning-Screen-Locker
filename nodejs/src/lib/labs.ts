import { zipSync, strToU8 } from 'fflate';
import type { Lesson } from '../content/schema';
import { labGuide, labReadme } from './lab-guide';
export { learnerWritesTests, labTestCases } from './lab-guide';

const pinnedLabDependencies: Record<string, string> = {
  '@electric-sql/pglite': '0.3.16',
  '@nestjs/common': '11.2.9',
  '@nestjs/core': '11.2.9',
  '@nestjs/platform-express': '11.2.9',
  '@nestjs/testing': '11.2.9',
  'class-transformer': '0.5.1',
  'class-validator': '0.15.1',
  express: '5.3.0',
  jose: '6.2.17',
  'react-dom': '19.2.0',
  react: '19.2.0',
  'reflect-metadata': '0.2.2',
  rxjs: '7.8.2',
  supertest: '7.3.2',
  zod: '4.6.7',
};

function labDependencies(lesson: Lesson) {
  return Object.fromEntries(Object.keys(lesson.lab.dependencies ?? {}).map(name => {
    const version = pinnedLabDependencies[name];
    if (!version) throw new Error(`No pinned lab version for ${name}`);
    return [name, version];
  }));
}

const testRunner = `import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', process.argv[2]], { encoding: 'utf8' });
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
if (result.error) throw result.error;
if (result.status !== 0) process.exitCode = result.status ?? 1;
else if (Number((result.stdout ?? '').match(/^# pass (\\d+)$/m)?.[1] ?? 0) < 2) {
  console.error('Напиши й запусти щонайменше два власні тести. Порожній файл і TODO не зараховуються.');
  process.exitCode = 1;
}
`;

export function labFiles(lesson: Lesson, mode: 'download' | 'check-starter' | 'check-reference' = 'download'): Record<string, string> {
  const { source, test, typed: ts, testPath, importPath, ownTests: writeTests } = labGuide(lesson);
  const ownTests = mode === 'download' && writeTests;
  const testBody = ownTests ? '// Напиши власні імпорти та тести. Сценарії є в README.\n' :
    `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport * as subject from '${importPath}';\n\n${lesson.lab.tests}\n`;
  const reactTypes = lesson.lab.language === 'tsx' ? { '@types/react': '19.3.0', '@types/react-dom': '19.3.0' } : {};
  return {
    ...lesson.lab.files,
    [source]: mode === 'check-reference' ? lesson.lab.solution : lesson.lab.starter,
    [test]: testBody,
    ...(ownTests ? { 'run-tests.js': testRunner } : {}),
    'package.json': JSON.stringify({ name: lesson.id, private: true, type: 'module', engines: { node: '>=24' }, scripts: { test: `${ts ? 'tsc && ' : ''}${ownTests ? 'node run-tests.js' : 'node --test'} ${testPath}` }, dependencies: labDependencies(lesson), ...(ts ? { devDependencies: { typescript: '5.9.3', '@types/node': '24.19.2', ...reactTypes } } : {}) }, null, 2),
    ...(ts ? { 'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', outDir: 'build', skipLibCheck: true, strict: true, experimentalDecorators: true, emitDecoratorMetadata: true, jsx: 'react-jsx', esModuleInterop: true }, include: ['*.ts', '*.tsx'] }, null, 2) } : {}),
    '.gitignore': 'node_modules/\nbuild/\n.env\n',
    'README.md': labReadme(lesson),
  };
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function labArchive(lesson: Lesson) {
  const files = Object.fromEntries(Object.entries(labFiles(lesson)).map(([name, body]) => [`${lesson.id}/${name}`, strToU8(body)]));
  return zipSync(files);
}

export function downloadLab(lesson: Lesson) {
  downloadBlob(new Blob([labArchive(lesson) as BlobPart], { type: 'application/zip' }), `${lesson.id}.zip`);
}
