import assert from 'node:assert/strict';
import test from 'node:test';
import AI from '../integration/english-ai.cjs';
import {askOsint} from '../electron/osint-mentor';

const example={
  question:'Як зіставити дві дати?',
  context:{scope:'case-1',title:'Маяк',task:'Звір дату оголошення',details:'Два видання',
    query:'"маяк" вересень',draft:'Моя робоча версія',notes:'Bearer fake-credential',hint:'Порівняй джерела'},
  sources:[{title:'Розклад',url:'bereh.example/archive',date:'2026-09-14',body:'Поглянь у журнал demo-key-1'}],
  history:[{role:'assistant',text:'Звідки дата?'},{role:'user',text:'З оголошення'}],
  practiceFocus:'Перевірка походження фото',
};
const context=JSON.stringify(example);

test('Luna routes a case question with the current draft, sources and history, then retries malformed output',async()=>{
  const calls:{body:any;signal:AbortSignal|null|undefined}[]=[];
  const client=new AI.EnglishAI({statisticsPath:'.',env:{},fetchImpl:async(_url:string,options:RequestInit)=>{
    calls.push({body:JSON.parse(String(options.body)),signal:options.signal});
    const answer=calls.length===1?'  ':'Звір дату на сторінці та час події. demo-key-2';
    return Response.json({choices:[{message:{content:JSON.stringify({answer})}}]});
  }});
  client.config=()=>({keys:{openai:'demo-key-1',groq:'demo-key-2'},models:{openai:'gpt-6-luna',groq:'demo'},
    order:['openai','groq'],automaticFallback:true});
  assert.equal(await askOsint(client,context),'Звір дату на сторінці та час події. [secret removed]');
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>c.signal instanceof AbortSignal));
  assert.notEqual(calls[0].signal,calls[1].signal);
  assert.match(calls[0].body.instructions,/closed fictional training archive/);
  assert.doesNotMatch(calls[0].body.instructions,/Розклад/);
  const json=calls[1].body.messages.find((m:{role:string})=>m.role==='user').content;
  assert.doesNotMatch(json,/demo-key|fake-credential/);
  const data=JSON.parse(json);
  assert.equal(data.question,example.question);
  assert.equal(data.context.notes,'[secret removed]');
  assert.equal(data.context.draft,example.context.draft);
  assert.equal(data.context.query,example.context.query);
  assert.equal(data.sources[0].url,example.sources[0].url);
  assert.equal(data.sources[0].body,'Поглянь у журнал [secret removed]');
  assert.deepEqual(data.history,example.history);
  assert.equal(data.practiceFocus,example.practiceFocus);
});

test('Case chat keeps the provider session separate by investigation and rejects empty or oversized questions before routing',async()=>{
  const seen:string[]=[];
  const client=new AI.EnglishAI({statisticsPath:'.',env:{},fetchImpl:async()=>{throw Error('Unexpected network request');}});
  client.config=()=>({keys:{groq:'demo-key-2'},models:{groq:'demo'},order:['groq']});
  client.generate=async(_provider:string,_prompt:unknown,config:{sessionScope:string})=>{
    seen.push(config.sessionScope);
    return {answer:'Звір дату.'};
  };
  await askOsint(client,context);
  await askOsint(client,context.replace('case-1','press-draft'));
  await assert.rejects(askOsint(client,'{"question":" "}'));
  await assert.rejects(askOsint(client,JSON.stringify({question:'а'.repeat(32001)})));
  assert.deepEqual(seen,['osint-chat:case-1','osint-chat:press-draft']);
});
