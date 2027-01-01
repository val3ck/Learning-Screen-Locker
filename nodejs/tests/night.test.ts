import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lessons } from '../src/content/catalog';
import { freshProgress, updateLesson, completeLesson } from '../src/lib/progress';
import { mergeProgress, ProgressConflict } from '../src/lib/progress-merge';
import { nightPlan } from '../src/lib/night-plan';
import { createCourseBridge } from '../scripts/course-bridge';
import { activeNodeDraft, nodeChatAttachment, nodeChatFields, NODE_OUTPUT_LIMIT } from '../../shared/node-chat-context';
import { applyIndependentReview, isCodeAssessment, makeCodeReviewPrompt, readCodeAssessment } from '../../shared/node-code-review';

test('review deducts only grounded defects and scores independently of the number of notes', () => {
  const code = 'const x = 1;\r\nreturn x + x;';
  const findings = [
    { severity: 'minor', line: 1, fragment: 'const x', explanation: 'Точний недолік.' },
    { severity: 'error', line: 2, fragment: 'x', explanation: 'Два збіги.' },
    { severity: 'error', line: 2, fragment: 'return y', explanation: 'Відсутній фрагмент.' },
  ];
  const assessment = readCodeAssessment({ assessable: true, summary: 'Є коментарі.', findings }, code, []);
  assert.deepEqual(assessment.findings.map(item => item.location), [{ line: 1, start: 0, end: 7 }, undefined, undefined]);
  assert.deepEqual(assessment.findings.map(item => item.deduction), [4, 0, 0]);
  assert.equal(assessment.score, 96);
  const blocked = readCodeAssessment({ assessable: true, summary: 'Вимога.', findings: [
    { severity: 'blocking', line: 2, fragment: 'return x + x', explanation: 'Ключову вимогу порушено.' },
    { severity: 'error', line: 2, fragment: 'x + x', explanation: 'Дублікат.' },
  ] }, code, []);
  assert.equal(blocked.score, 65);
  const secondReview={...assessment,reviewAdjustment:{previousScore:96,proposedScore:65,model:'openrouter/free',reason:'The first finding missed the main behavior.',applied:false,summary:blocked.summary,findings:blocked.findings}};
  assert.equal(isCodeAssessment(secondReview),true);
  assert.equal(isCodeAssessment({...secondReview,reviewAdjustment:{...secondReview.reviewAdjustment,proposedScore:200}}),false);
  const applied=applyIndependentReview(assessment,blocked,'openrouter/free','Другий перегляд знайшов порушення вимоги.',true);
  const pending=applyIndependentReview(assessment,blocked,'openrouter/free','Другий перегляд знайшов порушення вимоги.',false);
  assert.equal(applied.score,65);assert.equal(applied.reviewAdjustment?.previousScore,96);assert.equal(isCodeAssessment(applied),true);
  assert.equal(pending.score,96);assert.equal(pending.reviewAdjustment?.proposedScore,65);assert.equal(isCodeAssessment(pending),true);
  assert.equal(readCodeAssessment({ assessable: false, summary: 'Потрібна функція.', findings: [] }, code, []).score, null);
  assert.throws(() => readCodeAssessment({ score: 100, summary: 'Стара рубрика.', findings }, code, []));
  const prompt=makeCodeReviewPrompt(code,lessons[0],[],[{summary:'Learner disputed a previous note.',findings:[{severity:'minor',line:1,explanation:'Earlier note.'}]}]);
  assert.match(prompt.system,/audit signal, not as requirements/);
  assert.deepEqual(JSON.parse(prompt.user).historicalDisputes,[{summary:'Learner disputed a previous note.',findings:[{severity:'minor',line:1,explanation:'Earlier note.'}]}]);
});

test('code review uses the starter and criteria, caches across bridge instances, and rejects credentials', async t => {
  const lesson = lessons[0];
  const code = '  const amount = 1;';
  let calls = 0;
  const dir = await mkdtemp(join(tmpdir(), 'backend-path-assessment-'));
  const newBridge = () => createCourseBridge(process.cwd(), dir, async prompt => {
    calls++;
    const input = JSON.parse(prompt.user);
    const context = JSON.parse(input.lesson);
    assert.deepEqual(context.criteria, lesson.criteria);
    assert.deepEqual(context.examples, lesson.lab.testCases);
    assert.equal(context.task, lesson.task);
    assert.equal(context.starter, lesson.lab.starter);
    assert.equal(input.source, '1 | ' + code);
    assert.match(prompt.system, /Do not run code/);
    assert.match(prompt.system, /diagnostic calls/);
    return { assessment: { assessable: true, summary: 'Потрібне уточнення.', findings: [
      { severity: 'error', line: 1, fragment: 'amount = 1', explanation: 'Значення має приходити з аргументу.', replacement: 'amount = input' },
    ] } };
  });
  let bridge = newBridge();
  const server = createServer((req, res) => bridge(req, res, () => res.writeHead(404).end()));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = 'http://127.0.0.1:' + address.port;
  const route = origin + '/api/backend-path/';
  const submit = (code: string, id = lesson.id, source = origin) => fetch(route + 'code-review', {
    method: 'POST', headers: { origin: source, 'Content-Type': 'application/json', 'X-Backend-Path': '1' },
    body: JSON.stringify({ lesson: id, code }),
  });
  const response = await submit(code);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.score, 88);
  assert.deepEqual(result.findings[0].location, { line: 1, start: 8, end: 18 });
  bridge = newBridge();
  const cached = await submit(code).then(response => response.json());
  assert.deepEqual(cached, { ...result, cached: true });
  assert.equal((await submit('const token = "sk-example_only_for_tests";')).status, 400);
  assert.equal((await submit(code, 'no-lesson')).status, 400);
  assert.equal((await submit(code, lesson.id, 'https://elsewhere.example')).status, 403);
  assert.equal((await fetch(route + 'progress').then(response => response.json())).revision, 0);
  assert.equal(calls, 1);
});

test('the browser tutor uses the chosen OpenCode Go model and keeps the provider fallback order',async t=>{
  const root=await mkdtemp(join(tmpdir(),'backend-path-go-'));
  const appData=join(root,'app-data');
  const settingsDir=join(appData,'SQL Recall','statistics');
  const configPath=join(root,'ai-config.json');
  const dataDir=join(root,'course-data');
  await mkdir(settingsDir,{recursive:true});
  await writeFile(configPath,JSON.stringify({
    keys:{'opencode-go':'fixture-opencode-key',openai:'fixture-openai-key'},
    models:{'opencode-go':'gpt-6-luna'},order:['openai','opencode-go'],automaticFallback:true,
  }));
  await writeFile(join(settingsDir,'settings.json'),JSON.stringify({
    lunaModels:{nodejs:{provider:'opencode-go',model:'gpt-6-luna',effort:'high',maxOutputTokens:4800}},
  }));
  const oldAppData=process.env.LOCALAPPDATA,oldConfig=process.env.BACKEND_PATH_AI_CONFIG;
  process.env.LOCALAPPDATA=appData;
  process.env.BACKEND_PATH_AI_CONFIG=configPath;
  t.after(()=>{
    if(oldAppData===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=oldAppData;
    if(oldConfig===undefined)delete process.env.BACKEND_PATH_AI_CONFIG;else process.env.BACKEND_PATH_AI_CONFIG=oldConfig;
  });
  const request=globalThis.fetch, sent:{url:string;body:any}[]=[];
  let goUnavailable=false;
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,options?:RequestInit)=>{
    const url=String(input);
    if(url.startsWith('http://127.0.0.1:'))return request(input,options);
    sent.push({url,body:JSON.parse(String(options?.body))});
    assert.equal(new Headers(options?.headers).get('authorization'),
      url.includes('opencode.ai')?'Bearer fixture-opencode-key':'Bearer fixture-openai-key');
    if(goUnavailable&&url.includes('opencode.ai'))return Response.json({}, {status:503});
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"answer":"Check the first branch."}'}]}]});
  });
  const bridge=createCourseBridge(join(root,'nodejs'),dataDir);
  const server=createServer((req,res)=>bridge(req,res,()=>res.writeHead(404).end()));
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const address=server.address();
  assert.ok(address&&typeof address==='object');
  const origin='http://127.0.0.1:'+address.port;
  const ask=async()=>request(origin+'/api/backend-path/chat',{
    method:'POST',headers:{origin,'Content-Type':'application/json','X-Backend-Path':'1'},
    body:JSON.stringify({lesson:lessons[0].id,question:'What should I check first?',section:'practice'}),
  }).then(async response=>{assert.equal(response.status,200);return response.json();});
  assert.equal((await ask()).provider,'opencode-go');
  assert.equal(sent[0].url,'https://opencode.ai/inference/go/openai/v1/responses');
  assert.equal(sent[0].body.model,'gpt-6-luna');
  assert.deepEqual(sent[0].body.reasoning,{effort:'high'});
  assert.equal(sent[0].body.max_output_tokens,4800);
  goUnavailable=true;
  assert.equal((await ask()).provider,'openai');
  assert.deepEqual(sent.slice(1).map(row=>new URL(row.url).hostname),['opencode.ai','api.openai.com']);
});
 
test('Luna sends only the active editor or the manual snippet, never side-question drafts', () => {
  const draft = { lesson: 'one', code: 'function current() {}', testOutput: 'test failed' };
  assert.equal(activeNodeDraft(draft, 'two', 'check'), null);
  assert.equal(activeNodeDraft(draft, 'one', 'lecture'), null);
  assert.equal(activeNodeDraft(null, 'one', 'check'), null);
  const source = activeNodeDraft(draft, 'one', 'check');
  assert.deepEqual(nodeChatAttachment(source, '', true, false), {code: draft.code, testOutput: draft.testOutput});
  assert.deepEqual(nodeChatAttachment(activeNodeDraft(draft, 'one', 'practice'), '', true, false),
    {code: draft.code, testOutput: undefined});
  assert.deepEqual(nodeChatAttachment(source, 'manual', true, false), {code: 'manual', testOutput: undefined});
  assert.deepEqual(nodeChatAttachment(source, 'manual', true, true), {code: ''});
  assert.deepEqual(nodeChatAttachment(source, '', false, false), {code: ''});
  const masked = nodeChatFields('const apiKey = "private value";', 'Bearer password123\npostgres://me:private@db example-key', ['example-key']);
  assert.doesNotMatch(JSON.stringify(masked), /private|password123|example-key/);
  assert.deepEqual(nodeChatFields(masked.code, masked.testOutput), masked);
  assert.equal(nodeChatFields('', 'x'.repeat(5000)).testOutput?.length, NODE_OUTPUT_LIMIT);
});

test('Node course bridge forwards current code and visible test output to the provider', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'backend-path-drafts-'));
  const progress=updateLesson(freshProgress(),lessons[0].id,{
    codeReview:{score:45,checkedAt:'2026-11-05T01:00:00Z'},notes:'DO_NOT_SEND_NOTES',
  });
  await writeFile(join(dir,'progress-v1.json'),JSON.stringify({version:1,revision:1,progress}));
  let prompt: { code?: string; testOutput?: string; practiceFocus?:unknown } = {};
  const bridge = createCourseBridge(process.cwd(), dir, async ({ user }) => {
    prompt = JSON.parse(user);
    return { answer: 'Перевір вхідні дані.' };
  });
  const server = createServer((req, res) => bridge(req, res, () => res.writeHead(404).end()));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = 'http://127.0.0.1:' + address.port;
  const ask = (section: string, btw = false, lesson = lessons[0].id) => fetch(origin + '/api/backend-path/chat', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'X-Backend-Path': '1' },
    body: JSON.stringify({ lesson, section, btw, question: 'А зараз?', code: 'x'.repeat(3000) + 'latest',
      testOutput: 'Failed: password=private' }),
  });
  assert.equal((await ask('check')).status, 200);
  assert.deepEqual(prompt.practiceFocus,[{task:lessons[0].title,checks:1,misses:1,hints:0,score:45}]);
  assert.doesNotMatch(JSON.stringify(prompt),/DO_NOT_SEND_NOTES/);
  assert.ok(prompt.code?.endsWith('latest'));
  assert.equal(prompt.testOutput, 'Failed: password=[secret removed]');
  assert.equal((await ask('practice')).status, 200);
  assert.equal(prompt.testOutput, undefined);
  assert.equal((await ask('check', true)).status, 200);
  assert.equal(prompt.practiceFocus, undefined);
  assert.equal(prompt.code, undefined);
  assert.equal(prompt.testOutput, undefined);
  assert.equal((await ask('check', false, 'unknown-lesson')).status, 400);
});

test('backend lectures keep the worked example, self-check and current assignment in both Luna contexts', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'backend-path-lecture-'));
  let promptLesson: { lecture: string; task: string } | undefined;
  const bridge = createCourseBridge(process.cwd(), dir, async ({ user }) => {
    promptLesson = JSON.parse(user).lesson;
    return { answer: 'Звір приклад із завданням.' };
  });
  const server = createServer((req, res) => bridge(req, res, () => res.writeHead(404).end()));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = 'http://127.0.0.1:' + address.port;
  for (const lesson of lessons.filter(item => item.moduleId !== 'react')) {
    const file = await readFile(join('src', 'content', 'lessons', lesson.id + '.mdx'), 'utf8');
    assert.match(file, /```\w+/, lesson.id);
    assert.match(file, /<details>\s*<summary>[\s\S]+?<\/summary>\s*\S[\s\S]+?<\/details>/, lesson.id);
    const response = await fetch(origin + '/api/backend-path/context?section=lecture&lesson=' + lesson.id);
    assert.equal(response.status, 200);
    const context = await response.json();
    assert.equal(context.lecture, file, lesson.id);
    assert.equal(context.task, lesson.task, lesson.id);
    assert.equal(context.examples, undefined);
    const practice = await fetch(origin + '/api/backend-path/context?section=practice&lesson=' + lesson.id);
    assert.equal(practice.status, 200);
    const data = await practice.json();
    assert.deepEqual(data.examples, lesson.lab.testCases, lesson.id);
    assert.deepEqual(data.criteria, lesson.criteria, lesson.id);
    assert.deepEqual(data.steps, lesson.steps, lesson.id);
    assert.deepEqual(data.workspace.extraFiles, Object.keys(lesson.lab.files ?? {}), lesson.id);
    assert.equal(data.starter, lesson.lab.starter, lesson.id);
    assert.equal(data.solution, undefined);
    assert.ok(JSON.stringify(data).length < 10000, lesson.id);
    if (lesson.id !== 'nest-lifecycle') continue;
    const chat = await fetch(origin + '/api/backend-path/chat', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'X-Backend-Path': '1' },
      body: JSON.stringify({lesson: lesson.id, question: 'Поясни останній приклад', section: 'lecture'}),
    });
    assert.equal(chat.status, 200);
    assert.equal(promptLesson?.task, lesson.task);
    assert.ok(promptLesson?.lecture.includes('</details>'));
  }
});

test('night stages use read, actual practice criteria, and the regular lesson completion', () => {
  const first = lessons[0];
  let state = freshProgress();
  assert.equal(nightPlan(state).candidate?.id, first.id + '/lecture');
  state = updateLesson(state, first.id, {read:true});
  assert.equal(nightPlan(state).candidate?.id, first.id + '/practice');
  assert.equal(nightPlan(state).candidate?.criteriaRequired,2);
  state = updateLesson(state, first.id, {checks:[0,1]});
  assert.equal(nightPlan(state).candidate?.section,'check');
  assert.equal(nightPlan(state).completed.includes(first.id + '/check'),false);
  assert.equal(completeLesson(state, first), state);
  state = updateLesson(state, first.id, {codeReview:{score:70,checkedAt:'2026-11-24T10:00:00.000Z'}});
  state = completeLesson(state, first);
  assert.equal(nightPlan(state).candidate?.lessonId, lessons[1].id);
  assert.equal(nightPlan(state).completed.includes(first.id + '/check'),true);
});

test('other windows can save independent fields and a conflicting note is not overwritten', () => {
  const id = lessons[0].id;
  const base = freshProgress();
  const browser = updateLesson(base,id,{notes:'Browser note',checks:[0],codeReview:{score:92,checkedAt:'2026-11-24T16:00:00.000Z'}});
  const recall = updateLesson(base,id,{read:true,checks:[1],codeReview:{score:64,checkedAt:'2026-11-24T15:00:00.000Z'}});
  const merged = mergeProgress(base,browser,recall);
  assert.equal(merged.lessons[id].notes,'Browser note');
  assert.equal(merged.lessons[id].read,true);
  assert.deepEqual(merged.lessons[id].checks,[0,1]);
  assert.equal(merged.lessons[id].codeReview?.score,92);
  assert.throws(()=>mergeProgress(base,browser,updateLesson(base,id,{notes:'Recall note'})),ProgressConflict);
});

test('loopback bridge imports only once, merges stale updates, and recovers a damaged file', async t => {
  const dir = await mkdtemp(join(tmpdir(),'backend-path-night-'));
  const bridge = createCourseBridge(process.cwd(),dir);
  const server = createServer((req,res)=>bridge(req,res,()=>res.writeHead(404).end()));
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = 'http://127.0.0.1:' + address.port;
  const endpoint = url + '/api/backend-path/';
  const base = freshProgress(), id = lessons[0].id;
  const post = (progress: typeof base, baseRevision = 0, initialize = false, origin = url) => fetch(endpoint+'progress',{
    method:'POST',headers:{origin,'Content-Type':'application/json','X-Backend-Path':'1'},
    body:JSON.stringify({base,baseRevision,progress,initialize}),
  });
  assert.equal((await fetch(endpoint+'health').then(r=>r.json())).ready,false);
  assert.equal((await post(base)).status,409);
  assert.equal((await post(base,0,true,'https://elsewhere.example')).status,403);
  assert.equal((await post(updateLesson(base,id,{read:true}),0,true)).status,200);
  assert.equal((await post(updateLesson(base,id,{checks:[0]}))).status,200);
  const p = await fetch(endpoint+'progress').then(r=>r.json());
  assert.equal(p.revision,2);
  assert.equal(p.progress.lessons[id].read,true);
  assert.deepEqual(p.progress.lessons[id].checks,[0]);
  const file = join(dir,'progress-v1.json');
  assert.ok((await readFile(file+'.bak','utf8')).includes('"revision":1'));
  await writeFile(file,'broken');
  assert.equal((await fetch(endpoint+'progress').then(r=>r.json())).revision,1);
});
