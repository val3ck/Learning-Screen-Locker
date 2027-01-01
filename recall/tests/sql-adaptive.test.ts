import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLChat} from '../electron/sql-chat';
import type {SessionRecord} from '../src/core/contracts';
import {recordAttempt} from '../src/core/session';
import {topicIds,expandSkills} from '../src/modules/postgresql/catalog';
import {sqlLunaContext} from '../src/modules/postgresql/adaptive';
import {reviewQueue} from '../src/modules/postgresql/bug-scenarios';
import {generateTasks,makeTask,family} from '../src/modules/postgresql/templates';
import {generationPrompt} from '../src/modules/postgresql/ai-plan';

function practice(topic:string,day:number,misses=0,hints=0):SessionRecord{
  const task=makeTask(topicIds.indexOf(topic),day%4,day);
  task.title='PRIVATE_TITLE';
  const date=new Date(Date.UTC(2026,0,day));
  const s:SessionRecord={version:1,id:topic+day,moduleId:'postgresql',contentVersion:'1',dayKey:date.toISOString().slice(0,10),
    mode:'practice',startedAt:date.toISOString(),currentIndex:0,activeMs:0,tasks:[task],answers:['PRIVATE_ANSWER'],
    attempts:[],hintLevels:[hints],solved:[false],taskElapsedMs:[0]};
  for(let i=0;i<misses;i++)recordAttempt(s,{status:'incorrect',message:'try again'},true,date);
  recordAttempt(s,{status:'correct',message:'ok'},true,date);
  return s;
}
const next=(sessions:SessionRecord[],confirmedTopicIds=topicIds,seed=10)=>generateTasks({
  confirmedTopicIds,sessions,seed,history:{},now:'2026-01-08T00:00:00Z',
});

test('SQL reserves one eligible slot and switches to a different version of a difficult primary skill',()=>{
  for(const [i,topic] of ['where','joins','delete','arrays'].entries()){
    const previous=practice(topic,i+2,3);
    const tasks=next([previous]);
    assert.equal(tasks.length,3);
    const focused=tasks.filter(t=>t.selectionReason);
    assert.equal(focused.length,1);
    assert.equal(focused[0].topicIds[0],topic);
    assert.notEqual(family(focused[0].templateId),family(previous.tasks[0].templateId));
    assert.ok(!focused[0].learning);
    assert.match(focused[0].selectionReason!,/3/);
    assert.doesNotMatch(focused[0].selectionReason!,/PRIVATE/);
  }
  const previous=practice('where',3,0,1);
  const closed=practice('arrays',5,10);
  const known=expandSkills(['where']);
  const tasks=next([closed,previous],known);
  assert.equal(tasks.find(t=>t.selectionReason)?.topicIds[0],'where');
  assert.ok(tasks.every(t=>t.topicIds.every(id=>known.includes(id))));
  assert.ok(next([closed],known).every(t=>!t.selectionReason));
});

test('Clean SQL answers on other versions retire the focus, and demo attempts are ignored',()=>{
  const prior=practice('where',3,2);
  const first=practice('where',4);
  const second=practice('where',5);
  const demo=practice('where',6,8);
  demo.mode='demo';
  assert.equal(sqlLunaContext([first,prior])?.[0].misses,2);
  assert.equal(sqlLunaContext([first,second,prior,demo]),undefined);
  assert.ok(next([first,second,prior,demo]).every(t=>!t.selectionReason));
  const review=reviewQueue(new Set(topicIds),[prior],14);
  assert.equal(review[0].topicIds[0],'where');
  assert.ok(!review[0].selectionReason?.includes('Фільтрація'));
});

test('Luna SQL help and task generation receive topic totals without prior drafts, side questions remain isolated',async()=>{
  const prior=practice('where',3,2,1);
  const current=practice('columns',5);
  current.answers[0]='SELECT id FROM items';
  current.tasks[0].title='Current task';
  const prompts:string[]=[];
  const chat=new SQLChat({
    async generate(_,prompt){prompts.push(prompt.user);return {answer:'Check the column.'};},
    async chain(work,providers,_kind,config){return work(providers[0],config);},
  },()=>({keys:{openai:'test'},models:{openai:'test'}}),()=>true);
  for(const question of ['Що мені варто повторити?','/btw Інше питання']){
    await chat.ask(current,{sessionId:current.id,taskId:current.tasks[0].id,question},[prior]);
  }
  const memory=sqlLunaContext([prior]);
  assert.deepEqual(memory,[{task:'Фільтрація рядків',checks:3,misses:2,hints:1}]);
  assert.deepEqual(JSON.parse(prompts[0]).practiceFocus,memory);
  assert.equal(JSON.parse(prompts[1]).practiceFocus,undefined);
  const batch=generationPrompt([],topicIds,[],[],memory);
  assert.deepEqual(JSON.parse(batch.user).practiceFocus,memory);
  assert.doesNotMatch(prompts.join('')+batch.user,/PRIVATE/);
});
