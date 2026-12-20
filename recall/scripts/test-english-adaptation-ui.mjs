import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {tsImport} from 'tsx/esm/api';

const dataDir=await mkdtemp(path.join(tmpdir(),'recall-adaptation-ui-'));
const {EnglishController}=await tsImport('../src/modules/english/controller.ts',import.meta.url);
const {getLesson}=await tsImport('../src/modules/english/vendor/course.ts',import.meta.url);
const controller=new EnglishController();
controller.start('demo');
const attempt=controller.document.course.activeSession;
attempt.lesson=structuredClone(getLesson('daily-007'));
attempt.lessonId=attempt.lesson.id;
attempt.readingStepId=attempt.lesson.reading.steps[0].id;
attempt.blockIndex=4;
const answers=[
  'The form skips the phone field for daytime pickups.',
  'Does the form ask for a phone number for late pickups?',
  'The form asks for a phone number for late pickups.',
  'The form does not ask for a phone number during the day.',
];
for(let i=0;i<answers.length;i++)attempt.answers['grammar-'+i]=answers[i];
const gradedAt=new Date().toISOString();
const rows=answers.map((_,index)=>({
  key:'grammar-'+index,relevance:index===0?'off_task':'on_task',passed:index!==0,score:index===0?25:90,
  scores:{task:index===0?0:4,grammar:4,vocabulary:4,clarity:3,coherence:3},
  summary:'Original review.',nextStep:'Keep the same subject.',strengths:[],corrections:[],
}));
controller.acceptAI({version:1,source:'ai',area:'grammar',snapshot:JSON.stringify(rows.map((row,index)=>[row.key,answers[index]])),
  model:'initial',provider:'openrouter',checkedAt:gradedAt,passed:false,score:74,answers:rows});
attempt.paused=true;
controller.document.runs=[];
controller.document.activeRunId=null;
await mkdir(path.join(dataDir,'modules','english'),{recursive:true});
await mkdir(path.join(dataDir,'private'),{recursive:true});
await writeFile(path.join(dataDir,'modules','english','state.json'),JSON.stringify(controller.document));
await writeFile(path.join(dataDir,'private','english-ai.json'),JSON.stringify({keys:{openrouter:'fixture-adaptation'}}));
const env={...process.env,RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const executablePath=createRequire(import.meta.url)('electron');
const app=await electron.launch({executablePath,args:['.','--demo'],env,timeout:60000});
try{
  await app.evaluate(()=>{
    const original=globalThis.fetch;
    globalThis.recallRevisionCalls=[];
    globalThis.fetch=async(url,options)=>{
      if(!String(url).startsWith('https://openrouter.ai/'))return original(url,options);
      const body=JSON.parse(options.body);
      const isRevision=body.messages[0].content.includes('You adapt an English exercise');
      globalThis.recallRevisionCalls.push(isRevision?'adaptation':'reassessment');
      const response=isRevision?{
        question:'What does the new form do with the phone field for a daytime pickup?',
        instruction:'Use one sentence in the Present Simple.',
        clarification:'Daytime pickup is when the shopper collects the order during the day.',
        sameTask:true,
        future:[{area:'speaking',question:'What would you verify in a trial of the new order form?',
          context:'Only late pickups need the number so staff can call about a delay.'}],
      }:{
        answers:[{key:'grammar-0',relevance:'on_task',scores:{task:4,grammar:4,vocabulary:4,clarity:3,coherence:3},
          summary:'The answer explains the daytime rule.',nextStep:'Keep using the Present Simple.',
          strengths:['It names the field and the context.'],corrections:[],
          conclusion:{skill:'maintain',focus:'Present Simple',rule:'Use a singular verb after the form.',example:'The app sends a receipt.',
            practice:'Describe when the lamp turns on.',solution:'The lamp turns on at dusk.'}}],
      };
      return Response.json({model:'fixture:free',choices:[{message:{content:JSON.stringify(response)}}]});
    };
  });
  const page=await app.firstWindow();
  await page.locator('#nav-english').click();
  const initial=await page.evaluate(()=>window.recall.bootstrap());
  assert.equal(initial.english.readonly,false,initial.english.message??JSON.stringify(initial.recoveryMessages));
  await page.locator('[data-en-action="start"]').click();
  await page.locator('.en-route').waitFor();
  await page.locator('[data-en-action="select-block"][data-index="4"]').click();
  const result=await page.evaluate(()=>window.recall.englishAI({
    action:'hint',area:'grammar',targetKey:'grammar-0',question:'Перепиши умову цієї вправи простіше.',
  }));
  assert.equal(result.adaptation,true);
  assert.deepEqual(await app.evaluate(()=>globalThis.recallRevisionCalls),['adaptation','reassessment']);
  assert.match(result.view.lesson.grammar.exercises[0].openPrompt,/new form/);
  assert.match(result.view.lesson.connectedPilot.goal,/verify in a trial/);
  assert.equal(result.view.attempt.answers['grammar-0'],answers[0]);
  assert.equal(result.view.attempt.revisedGrades['grammar-0'].old,25);
  assert.equal(result.view.attempt.revisedGrades['grammar-0'].next,90);
  assert.equal(result.view.attempt.attempts.filter(row=>row.key==='grammar-0'&&row.scope==='ai').length,1);
  assert.equal(result.view.canAdvance,true);
  const reverted=await page.evaluate(()=>window.recall.englishAI({action:'rollback-task',area:'grammar'}));
  assert.equal(reverted.view.lesson.grammar.exercises[0].openPrompt,attempt.lesson.grammar.exercises[0].openPrompt);
  assert.equal(reverted.view.attempt.answers['grammar-0'],answers[0]);
  console.log('PASS English adapted the visible question, regraded the original answer once, and rolled back. API replies simulated.');
}catch(error){
  console.error(error);
  throw error;
}finally{
  await app.evaluate(({app})=>{setTimeout(()=>app.exit(0),20);}).catch(()=>{});
  await app.close().catch(()=>{});
}
