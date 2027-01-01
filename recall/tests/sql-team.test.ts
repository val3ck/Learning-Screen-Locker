import assert from 'node:assert/strict';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {SQLChat} from '../electron/sql-chat';
import type {Task,SessionRecord} from '../src/core/contracts';
import {recordAttempt,taskCheckEvidence} from '../src/core/session';
import {compileAIRecord} from '../src/modules/postgresql/ai-plan';
import {topicIds} from '../src/modules/postgresql/catalog';
import {makeTask} from '../src/modules/postgresql/templates';
import {executeSQL} from '../src/modules/postgresql/engine';
import {prepareReview,requirements,visibleBrief,sharedBrief,wantsWordingEdit,replacePhrase} from '../src/modules/postgresql/review-session';

function club(){
  const task=compileAIRecord({
    intent:{key:'club',topicId:'ordering',seed:15,domainId:'library',difficulty:2},
    provider:'mock',model:'test',generatedAt:'2026-01-01',
    draft:{key:'club',title:'Реєстр учасників',context:'Команда бібліотеки хоче бачити імена й номери учасників для переклички.',plan:{
      from:'members',select:[{expr:'members.id'},{expr:'members.name'}],
      orderBy:[{column:'id',direction:'ASC'}],
    }}},topicIds);
  return task;
}
function history(n:number){
  return {ordering:{topicId:'ordering',intervalIndex:2,lastReviewedAt:'2026-01-02',dueAt:'2026-02-02',independent:n-2,assisted:2,missed:5}};
}
function session(task:Task):SessionRecord{
  return {version:1,id:'club-review',moduleId:'postgresql',contentVersion:task.contentVersion,dayKey:new Date().toISOString().slice(0,10),mode:'daily',
    startedAt:new Date().toISOString(),activeMs:0,currentIndex:0,tasks:[task,makeTask(0,0,3),makeTask(1,1,4)],
    answers:['','',''],hintLevels:[0,0,0],solved:[false,false,false],taskElapsedMs:[0,0,0],attempts:[]};
}

test('switch only after ten successful reviews of the primary topic, leaving learning and originals intact',()=>{
  const original=club();
  assert.match(original.brief,/Команда книжкового клубу/);
  assert.match(original.brief,/Вимоги до результату/);
  for(const mode of ['daily','practice'] as const){
    assert.equal(prepareReview(original,mode,history(10)),original);
    const review=prepareReview(original,mode,history(11));
    assert.equal(review.review?.completed,11);
    assert.equal(review.brief,original.brief);
    assert.doesNotMatch(visibleBrief(review),/Вимоги до результату|members\.|бібліотеки/);
    assert.equal(review.payload,original.payload);
    assert.equal(prepareReview({...original,learning:{topicId:'ordering',title:'Нова',explanation:''}},mode,history(30)).review,undefined);
  }
  assert.equal(prepareReview(original,'demo',history(11)),original);
  assert.equal(prepareReview(makeTask(2,0,3),'practice',history(20)).review,undefined);
});

test('one discrepancy at a time, no duplicate or leaked hidden samples, real PGlite',async()=>{
  const db=new PGlite();
  try{
    const task=prepareReview(club(),'practice',history(11));
    const s=session(task);
    const draft='SELECT name,id FROM members ORDER BY id DESC';
    const sample=await executeSQL(db,task,'','sample');
    assert.deepEqual(sample.output?.expected?.columns,['id','name']);
    assert.equal(sample.output?.expected?.rows.length,3);
    const run=await executeSQL(db,task,draft,false);
    assert.equal(run.requirement,undefined);
    const result=await executeSQL(db,task,draft,true);
    assert.match(result.requirement!,/«id» була першою/);
    assert.deepEqual(result.output?.actual?.columns,['name','id']);
    assert.deepEqual(result.output?.expected,sample.output?.expected);
    assert.equal((await executeSQL(db,club(),draft,true)).requirement,undefined);
    recordAttempt(s,result,true);
    assert.equal(taskCheckEvidence(s,0).failures,0);
    recordAttempt(s,result,true);
    assert.equal(taskCheckEvidence(s,0).failures,1);
    assert.equal(requirements(s,task).length,1);
    const sorted=await executeSQL(db,task,'SELECT id,name FROM members ORDER BY id DESC',true);
    assert.match(sorted.requirement!,/порядок рядків.*«id» за зростанням/);
    recordAttempt(s,sorted,true);
    assert.equal(requirements(JSON.parse(JSON.stringify(s)),task).length,2);
    assert.equal(requirements(s,s.tasks[1]).length,0);
    assert.match(sharedBrief(s,task),/«id» була першою/);
    const limit=sample.output!.expected!.count;
    const hidden=await executeSQL(db,task,'SELECT id,name FROM members ORDER BY id LIMIT '+limit,true);
    assert.equal(hidden.output?.otherData,true);
    assert.deepEqual(hidden.output?.actual,sample.output?.expected);
    assert.deepEqual(hidden.output?.expected,sample.output?.expected);
    const pass=await executeSQL(db,task,'SELECT id,name FROM members ORDER BY id',true);
    assert.equal(pass.status,'correct');
    assert.equal(pass.requirement,undefined);

    const exercise=(topic:string,v=0)=>prepareReview(makeTask(topicIds.indexOf(topic),v,15,1,'library'),'daily',{[topic]:history(11).ordering});
    const twoKeys=await executeSQL(db,exercise('ordering'),'SELECT name,price FROM books ORDER BY price,name',true);
    assert.match(twoKeys.requirement!,/«price» за спаданням.*«name» за зростанням/);
    const notes=await executeSQL(db,exercise('create-table'),'CREATE TABLE notes(id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,body text NOT NULL)',true);
    assert.match(notes.requirement!,/однаковим значенням «body»/);
    const stock=await executeSQL(db,exercise('transactions',1),'BEGIN; UPDATE books SET stock=stock+2 WHERE id=1; ROLLBACK;',true);
    assert.match(stock.requirement!,/до завершення транзакції.*5/);
    const secret=await executeSQL(db,task,`SELECT id,name FROM members WHERE CASE WHEN (SELECT count(*) FROM members)=${limit} THEN true ELSE ('hidden-'||id)::integer=0 END ORDER BY id`,true);
    assert.equal(secret.output?.otherData,true);
    assert.doesNotMatch(secret.message,/hidden-/);
  }finally{await db.close();}
});

test('Luna separates assignment edits from questions about a SQL condition',()=>{
  assert.equal(wantsWordingEdit('Як змінити умову WHERE?'),false);
  assert.equal(wantsWordingEdit('У запиті треба замінити "name" на "id"?'),false);
  assert.equal(wantsWordingEdit('Не переписуй умову вправи'),false);
  assert.equal(wantsWordingEdit('Зміни текст завдання про JOIN'),true);
  const task=club();
  const question="Заміни 'Команда книжкового клубу' на 'Команда клубу'";
  assert.equal(wantsWordingEdit(question),true);
  assert.equal(replacePhrase(task,question)?.wording,task.brief.replace('Команда книжкового клубу','Команда клубу'));
});

test('Luna sees the output, clarifies the current issue and can edit prose without a SQL solution',async()=>{
  const task=prepareReview(club(),'daily',history(15)),s=session(task);
  const prompts:string[]=[];
  const chat=new SQLChat({
    async generate(provider,prompt){
      prompts.push(prompt.user);
      return {answer:'Команді потрібні номери та імена учасників для переклички.'};
    },
    async chain(work,providers,_kind,config){return work(providers[0],config);},
  },()=>({keys:{openai:'test-token'},models:{openai:'test'}}),()=>true);
  const output={expected:{columns:['id','name'],count:5,rows:[['1','A'],['2','B'],['3','C'],['4','skip-me']]},
    actual:{columns:['name','id'],count:5,rows:[['test-token','1']]}};
  const input={sessionId:s.id,taskId:task.id,output};
  recordAttempt(s,{status:'incorrect',message:'Колонки',requirement:'Першим потрібен номер.'},true);
  await chat.ask(s,{...input,question:'Який має бути результат?'});
  assert.equal(JSON.parse(prompts[0]).output.expected.rows.length,3);
  assert.deepEqual(JSON.parse(prompts[0]).output.actual.columns,['name','id']);
  assert.deepEqual(JSON.parse(prompts[0]).exercise.clarifications,['Першим потрібен номер.']);
  assert.ok(await chat.review(s,{...input,attemptIndex:0}));
  assert.equal(await chat.review(s,{...input,attemptIndex:100}),null);
  assert.equal(prompts.length,2);
  for(const prompt of prompts)assert.doesNotMatch(prompt,/skip-me|test-token|SELECT |solution/i);
  const result=await chat.ask(s,{...input,question:'Переформулюй умову простіше'});
  assert.match(result.wording!,/переклички/);
  const before=task.brief;
  const edited=await chat.ask(s,{...input,question:'спробуй змінити "Команда книжкового клубу" на "Координатор клубу"'});
  assert.match(edited.wording!,/Координатор клубу/);
  assert.equal(prompts.length,3);
  assert.equal(task.brief,before);
  const already=await chat.ask(s,{...input,question:'спробуй змінити "Команда бібліотеки" на "Команда книжкового клубу"'});
  assert.match(already.answer,/вже написано/);
});
