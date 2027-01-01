import assert from 'node:assert/strict';
import test from 'node:test';
import {syntaxFor,syntaxEdit} from '../src/modules/postgresql/learning-examples';
import {SQLChat} from '../electron/sql-chat';
import {validSession} from '../electron/store';
import type {SessionRecord, Task} from '../src/core/contracts';
import {isStaleSessionUpdate,recordAttempt,updateHistory} from '../src/core/session';
import AI from '../integration/english-ai.cjs';

const task:Task={
  moduleId:'postgresql',contentVersion:'1',id:'a',templateId:'a',topicIds:['select'],seed:1,difficulty:1,
  title:'Report',brief:'Return the item names',hints:['local hint'],starter:'',payload:{solution:'answer key'},
  tables:[{name:'items',columns:[{name:'name',type:'text'}],rows:[{name:'test row'}]}],
};

function createSession():SessionRecord {
  return {version:1,id:'chat-session',moduleId:'postgresql',contentVersion:'1',dayKey:'2026-11-18',mode:'practice',startedAt:'2026-11-18T10:00:00Z',currentIndex:0,
    activeMs:0,tasks:[task,{...task,id:'b'},{...task,id:'c'}],answers:['select id from items','',''],attempts:[],hintLevels:[0,0,0],solved:[false,false,false],taskElapsedMs:[0,0,0]};
}

test('A request about syntax edits an ordinary exercise without sending the draft or changing criteria',async()=>{
  const session=createSession();
  session.tasks[0]={...task,templateId:'delete:1',topicIds:['delete'],brief:'Видали запис та залежні рядки.'};
  const before=structuredClone(session);
  const chat=new SQLChat({
    async generate(){throw Error('Unexpected provider call');},
    async chain(){throw Error('Unexpected provider call');}
  },()=>({keys:{},models:{}}),()=>true);
  const ask=(question:string)=>chat.ask(session,{sessionId:session.id,taskId:task.id,question});
  for(const question of ['Можеш в завдання додати цей синтакс','Маю на увазі в умову додати, щоб я бачив','Замінити тіпа пусте поле на синтаксис під умовою','Я мав на увазі синтаксис DELETE FROM назва_таблиці WHERE умова;']){
    const edit=await ask(question);
    assert.ok(edit.syntaxTopic);
    assert.equal(syntaxFor(session.tasks[0],edit.syntaxTopic),'DELETE FROM назва_таблиці WHERE умова;');
    assert.equal(edit.wording,undefined);
  }
  assert.equal((await ask('Сховай синтаксис')).syntaxTopic,null);
  assert.deepEqual(before,session);
  for(const q of ['Я не помню syntax','Покажи синтаксис','Не додавай синтаксис в умову','Як змінити умову WHERE у запиті?','Поясни цей приклад'])assert.equal(syntaxEdit(q,[]),undefined);
  assert.equal(syntaxEdit('Встав цей синтаксис у завдання',[{text:'UPDATE t SET city=... WHERE id=...'}]),'update');
});

test('Luna pins and removes one lesson example locally, including after a chat-only example',async()=>{
  const session=createSession();
  session.tasks[0]={...task,learning:{topicId:'upsert',title:'Upsert',explanation:'Handle a conflicting key.'}};
  const before=structuredClone(session);
  const chat=new SQLChat({
    async generate(){throw Error('Unexpected provider call');},
    async chain(){throw Error('Unexpected provider call');}
  },()=>({keys:{},models:{}}),()=>true);
  const ask=(question:string,luna?:unknown)=>chat.ask(session,{sessionId:session.id,taskId:task.id,question,luna});
  const direct=await ask('зміни текст так, щоб пілся пояснення йшов один приклад синтаксису');
  assert.equal(direct.showLearningExample,true);
  assert.equal(direct.wording,undefined);
  assert.equal(direct.provider,'local');
  assert.equal((await ask('Так - поміняй це у навчальній вправі')).showLearningExample,true);
  assert.equal((await ask('Так - поміняй це у навчальній вправі',{history:[
    {role:'user',text:'Покажи приклад синтаксису'},
    {role:'assistant',text:'INSERT INTO tasks ...'},
  ]})).showLearningExample,true);
  assert.equal((await ask('Прибери приклад з уроку')).showLearningExample,false);
  assert.deepEqual(session,before);
});

test('SQL help stays conversational and uses the currently displayed lesson example',async()=>{
  const session=createSession();
  session.tasks[0]={...task,learning:{topicId:'upsert',title:'Upsert',explanation:'Handle a conflicting key.',showExample:true}};
  const prompts:string[]=[];
  const chat=new SQLChat({
    async generate(_provider,prompt){prompts.push(prompt.user);return {answer:'Look at the key.'};},
    async chain(work,providers,_kind,config){return work(providers[0],config);}
  },()=>({keys:{openai:'fake-key'},models:{openai:'configured-model'}}),()=>true);
  for(const question of ['Поясни приклад','Не додавай приклад','Як змінити умову WHERE у запиті?','/btw додай приклад синтаксису']){
    const reply=await chat.ask(session,{sessionId:session.id,taskId:task.id,question});
    assert.equal(reply.showLearningExample,undefined);
    assert.equal(reply.wording,undefined);
  }
  assert.equal(prompts.length,4);
  const {lesson}=JSON.parse(prompts[0]).exercise;
  assert.equal(lesson.explanation,session.tasks[0].learning!.explanation);
  assert.match(lesson.exampleOnOtherTable,/ON CONFLICT/);
  session.currentIndex=1;
  const reply=await chat.ask(session,{sessionId:session.id,taskId:'b',question:'Додай приклад'});
  assert.equal(reply.showLearningExample,undefined);
  assert.equal(JSON.parse(prompts.at(-1)!).exercise.lesson,undefined);
});

test('SQL chat asks Luna with five messages and resets context for the next exercise',async()=>{
  const session=createSession();
  recordAttempt(session,{status:'incorrect',message:'Wrong column'},true);
  session.answers[0]='select name from items';
  const prompts:string[]=[];
  const chat=new SQLChat({
    async generate(provider,prompt,config){assert.equal(provider,'openai');assert.equal(config.models.openai,'configured-model');assert.equal(prompt.maxOutputTokens,450);prompts.push(prompt.user);return {answer:'Check the selected columns.'};},
    async chain(work,providers,_kind,config){assert.deepEqual(providers,['openai','groq']);return work(providers[0],config);},
  },()=>({keys:{openai:'fake-config-key',groq:'fake-fallback-key'},models:{openai:'configured-model'}}),()=>true);
  for(let index=1;index<=4;index++){
    await chat.ask(session,{sessionId:session.id,taskId:task.id,question:`Question ${index} fake-config-key`,feedback:'Wrong column'});
  }
  const prompt=JSON.parse(prompts.at(-1)!);
  assert.equal(prompt.draft,'select name from items');
  assert.deepEqual(prompt.lastExecution,{status:'incorrect',checked:true,draftChanged:true,message:'Wrong column'});
  assert.equal(prompt.messages.length,5);
  assert.match(prompt.messages[0].text,/Question 2/);
  assert.match(prompt.messages[4].text,/Question 4/);
  assert.doesNotMatch(prompts.at(-1)!,/fake-config-key|test row|answer key|local hint/);
  assert.match(prompts.at(-1)!,/items/);
  session.answers[0]='SELECT name /* '+ 'x'.repeat(5000)+' fake-config-key */ FROM items ORDER BY name';
  await chat.ask(session,{sessionId:session.id,taskId:task.id,question:'Глянь тепер'});
  const latest=JSON.parse(prompts.at(-1)!);
  assert.equal(latest.lastExecution.draftChanged,true);
  assert.ok(latest.draft.length<=4500);
  assert.match(latest.draft,/^SELECT name[\s\S]+omitted[\s\S]+ORDER BY name$/);
  assert.doesNotMatch(latest.draft,/fake-config-key/);
  session.currentIndex=1;
  await assert.rejects(chat.ask(session,{sessionId:session.id,taskId:'a',question:'Stale task'}),/поточну SQL-вправу/);
  await chat.ask(session,{sessionId:session.id,taskId:'b',question:'New exercise'});
  assert.deepEqual(JSON.parse(prompts.at(-1)!).messages,[{role:'user',text:'New exercise'}]);
});

test('Every submitted hint counts, with legacy assisted attempts still recognized',()=>{
  const session=createSession();
  session.hintLevels[0]=4;
  recordAttempt(session,{status:'correct',message:'OK'},true,new Date('2026-11-18T10:01:00Z'));
  const state={version:1 as const,moduleId:'postgresql',progress:null,history:{}};
  const stats=updateHistory(state,session);
  assert.equal(stats.history.select.assisted,1);
  assert.equal(stats.history.select.independent,0);
  assert.equal(session.attempts[0].hints,4);
  assert.equal(validSession(session),true);
  const legacy={...session,hintLevels:[0,0,0],attempts:[{...session.attempts[0],hints:1}]};
  assert.equal(updateHistory(state,legacy).history.select.assisted,1);
  assert.equal(isStaleSessionUpdate(session,legacy),true);
});

test('One SQL slip keeps an independent pass; two checked failures indicate difficulty',()=>{
  const session=createSession();
  const state={version:1 as const,moduleId:'postgresql',progress:null,history:{}};
  recordAttempt(session,{status:'error',message:'An error while running the draft'},false);
  recordAttempt(session,{status:'error',technical:true,message:'Technical error'},true);
  recordAttempt(session,{status:'incorrect',message:'Misread the column'},true);
  assert.equal(updateHistory(state,session).history.select.missed,0);

  const repeated=structuredClone(session);
  recordAttempt(repeated,{status:'incorrect',message:'Still wrong'},true);
  assert.equal(updateHistory(state,repeated).history.select.missed,1);
  recordAttempt(session,{status:'correct',message:'Corrected independently'},true);
  recordAttempt(repeated,{status:'correct',message:'Corrected after repeated checks'},true);
  assert.equal(updateHistory(state,session).history.select.independent,1);
  assert.equal(updateHistory(state,repeated).history.select.assisted,1);
});

test('All providers honor the compact chat output limit',async()=>{
  const keys={openai:'fake',groq:'fake',gemini:'fake',openrouter:'fake'};
  const models={openai:'gpt-6-luna',groq:'fake',gemini:'fake',openrouter:'fake'};
  const limits:number[]=[];
  const client=new AI.EnglishAI({statisticsPath:'.',env:{},fetchImpl:async (_url:string,options:RequestInit)=>{
    const body=JSON.parse(String(options.body));
    limits.push(body.max_output_tokens??body.max_completion_tokens??body.max_tokens??body.generationConfig?.maxOutputTokens);
    const answer='{"answer":"Short hint."}';
    return Response.json({output:[{type:'message',content:[{type:'output_text',text:answer}]}],choices:[{message:{content:answer}}],candidates:[{content:{parts:[{text:answer}]}}]});
  }});
  for(const provider of Object.keys(keys))await client.generate(provider,{system:'Return JSON.',user:'{}',maxOutputTokens:450},{keys,models});
  assert.deepEqual(limits,[450,450,450,450]);
});
