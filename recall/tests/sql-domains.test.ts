import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLAI,domainOrder,scenarioPicks} from '../electron/sql-ai';
import type {Store} from '../electron/store';
import type {SessionRecord,Settings,Task} from '../src/core/contracts';
import {compileAIRecord,generationPrompt,type AIRecord,type ScenarioMenu} from '../src/modules/postgresql/ai-plan';
import {domains} from '../src/modules/postgresql/fixtures';
import {topicIds} from '../src/modules/postgresql/catalog';
import {makeTask,scenarioTask} from '../src/modules/postgresql/templates';
import type {SQLPayload} from '../src/modules/postgresql/types';

const known=['select','columns','where'];
const sql=(t:Task)=>t.payload as SQLPayload;
const record=(from:string,domainId?:string):AIRecord=>({
  intent:{key:'task-0',topicId:'where',seed:55,domainId:'shop',allowedDomainIds:['shop','library'],difficulty:1},
  draft:{key:'task-0',domainId,title:'Робочий список',context:'Команді потрібен невеликий звіт про ціни.',
    plan:{from,select:[{expr:'name'},{expr:'price'}],where:{left:'price',op:'>=',value:50}}},
  provider:'mock',model:'test',generatedAt:new Date().toISOString(),
});

test('AI can select a different offered business, but only its own real tables',()=>{
  const r=record('books','library');
  const data=JSON.parse(generationPrompt([r.intent],known,[]).user);
  assert.deepEqual(data.domainCatalog.map((d:any)=>d.domainId).sort(),['library','shop']);
  assert.equal(data.domainCatalog.find((d:any)=>d.domainId==='library').items,'books');
  const task=compileAIRecord(r,known);
  assert.equal(sql(task).domainId,'library');
  assert.match(task.title,/Книжковий клуб/);
  assert.match(sql(task).solution,/books/);
  assert.throws(()=>compileAIRecord(record('products','library'),known));
  const other=domains.find(d=>!r.intent.allowedDomainIds!.includes(d.id))!;
  assert.throws(()=>compileAIRecord(record(other.items,other.id),known));
  assert.throws(()=>compileAIRecord(record('products','unlisted'),known));
  const old=record('products');
  delete old.intent.allowedDomainIds;
  assert.equal(sql(compileAIRecord(old,known)).domainId,'shop');
  assert.throws(()=>compileAIRecord({...r,intent:old.intent},known));
});

test('Domain suggestions prefer unseen businesses, then least recent, and ignore demo sessions',()=>{
  const session=(id:string,day:string,mode='practice')=>({
    moduleId:'postgresql',mode,startedAt:day,tasks:[makeTask(4,0,1,1,id)],
  } as SessionRecord);
  const order=domainOrder([session('shop','2026-01-02'),session('library','2026-01-01'),
    session('library','2026-01-03','demo')],123);
  assert.deepEqual(order.slice(-2),['library','shop']);
  assert.equal(new Set(order).size,domains.length);
});

test('One regular batch can choose a different set of tables without another API request',async()=>{
  let calls=0,selected='';
  const store={write:async()=>{}} as unknown as Store;
  const ai={
    config:()=>({keys:{openai:'test'},order:['openai'],models:{openai:'test'}}),
    chain:async(run:any)=>({...await run('openai',ai.config()),routing:{selected:{model:'test'}}}),
    generate:async(_:string,prompt:any)=>{
      calls++;
      const data=JSON.parse(prompt.user);
      const i=data.intents.find((i:any)=>i.topicId==='where');
      const d=data.domainCatalog.find((d:any)=>d.domainId!==i.domainId);
      selected=d.domainId;
      return {tasks:[{...(record(d.items,selected).draft as object),key:i.key}]};
    },
  };
  const manager=new SQLAI(store,ai,()=>({sqlLearningBonus:false} as Settings),async tasks=>tasks.map(t=>t.id));
  await manager.prepare({version:1,moduleId:'postgresql',history:{},progress:{confirmedTopicIds:known}} as any,[],true);
  assert.equal(calls,1);
  const base=makeTask(4,0,99);
  assert.equal(manager.take(base,known,[],[makeTask(0,0,7,1,selected)]),base);
  const chosen=manager.take(base,known,[]);
  assert.equal(sql(chosen).domainId,selected);
  assert.equal(sql(chosen).ai?.provider,'openai');
});

test('Scenario choices are bounded by the menu and preserve primary skill and function practice',async()=>{
  const make=(variant:number,id:string)=>scenarioTask('joins',variant,99,new Set(topicIds),id)!;
  const base=make(0,'shop'),target=make(1,'library'),wrongFocus=make(2,'library');
  const menu:ScenarioMenu={key:'mix-0',topicId:'joins',allowedDomainIds:['library'],
    templates:[target,wrongFocus].map((t,i)=>({templateKey:sql(t).scenario!.key,title:t.title,variant:i+1}))};
  const choice={key:menu.key,templateKey:menu.templates[0].templateKey,domainId:'library'};
  const data=JSON.parse(generationPrompt([record('products').intent],topicIds,[],[menu]).user);
  assert.deepEqual(data.scenarios,[menu]);
  for(const patch of [{key:'unknown'},{templateKey:'unknown'},{domainId:'shop'}])
    assert.deepEqual(scenarioPicks([{...choice,...patch}],[menu]),[]);
  const picks=[...scenarioPicks([{...choice,templateKey:menu.templates[1].templateKey}],[menu]),
    ...scenarioPicks([choice],[menu])];
  const store={read:async()=>({records:[],picks,used:[]}),write:async()=>{}} as unknown as Store;
  const manager=new SQLAI(store,{config:()=>({keys:{}})},()=>({} as Settings));
  await manager.load();
  assert.equal(manager.take(base,topicIds,[],[makeTask(0,0,7,1,'library')]),base);
  const chosen=manager.take(base,topicIds,[]);
  assert.equal(sql(chosen).domainId,'library');
  assert.equal(sql(chosen).solution,sql(target).solution);
  assert.equal(chosen.topicIds[0],'joins');
  assert.equal(manager.take(base,topicIds,[]),base);
});
