import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FrameClock,responseQuote,wordNear,findQuote,sameDraft,tagWord} from '../src/core/live-help';

const answer='I’m getting better. We may work longer and getting fewer results.';
const ctx={scope:'demo',task:'Explain',answer,key:'grammar-0'};
test('Live: do not guess a repeated word, preserve the second occurrence',()=>{
  assert.equal(findQuote(ctx,'getting'),undefined);
  assert.equal(wordNear(answer,answer.indexOf('getting')+7),undefined);
  assert.equal(findQuote(ctx,'getting','після work longer and')?.offset,answer.lastIndexOf('getting'));
  assert.equal(findQuote(ctx,'getting','Why the second getting?')?.offset,answer.lastIndexOf('getting'));
  const point=wordNear(answer,answer.lastIndexOf('getting')+2);
  assert.equal(findQuote({...ctx,point},'getting')?.offset,answer.lastIndexOf('getting'));
  assert.equal(responseQuote({...ctx,point},'Після «may» потрібне «get» замість «getting».'),'getting');
  assert.match(tagWord({...ctx,point}),/and ⟦getting⟧ fewer/);
  assert.equal(sameDraft(ctx,{...ctx,point}),true);
  for(const key of ['answer','key','scope','task'])assert.equal(sameDraft(ctx,{...ctx,[key]:'other'}),false);
});
test('Live: unchanged frames are skipped, speech preserves pointing and obeys 1 FPS',()=>{
  const clock=new FrameClock();
  assert.equal(clock.accept(0,false,true),true);
  assert.equal(clock.accept(500,true,true),false);
  assert.equal(clock.accept(1000,true,false),true);
  assert.equal(clock.accept(11999,false,true),false);
  assert.equal(clock.accept(13000,false,false),false);
  assert.equal(clock.accept(25000,false,true),true);
  assert.equal(clock.accept(25001,true,true),false);
});

import {changeIntent,liveReserve} from '../src/core/live-help';
test('Live: distinguish rewriting, repeated confusion and conversational clarification',()=>{
  assert.equal(changeIntent('покажи ще раз, я про друге getting'),'help');
  assert.equal(changeIntent('що означає notice?'),'help');
  assert.equal(changeIntent('Я не розумію що від мене хочуть у завданні'),'confused');
  assert.equal(changeIntent('Спрости, будь ласка, умову'),'change');
});
test('Live reserve respects opt-in, model capabilities, free pricing and user order',()=>{
  const config={keys:{openrouter:'demo',openai:'demo',groq:'demo'},models:{openrouter:'paid-route',openai:'gpt-4o',groq:'text-only'},order:['groq','openai','xai','openrouter','openrouter']};
  const allowed=['groq','openai','xai','openrouter'];
  assert.deepEqual(liveReserve(config,[]),[]);
  assert.deepEqual(liveReserve(config,['openrouter']).map(r=>r.model),['openrouter/free']);
  assert.deepEqual(liveReserve(config,allowed).map(r=>r.id),['openai','openrouter']);
  assert.deepEqual(liveReserve({...config,automaticFallback:false},allowed),[]);
});

test('Adaptive cadence for a static minute, a typing minute, then 10 s of speech',()=>{
  const clock=new FrameClock();
  const sent:number[]=[];
  for(let ms=0;ms<120000;ms+=500){
    if(clock.accept(ms,false,ms===0||ms>=60000))sent.push(ms);
  }
  assert.deepEqual(sent,[0,60000,72000,84000,96000,108000]);
  for(let ms=120000;ms<130000;ms+=1450)if(clock.accept(ms,true,false))sent.push(ms);
  assert.equal(sent.length,13);
  assert.equal(clock.due(130000,false),false);
  assert.equal(clock.due(141000,false),true);
});

import {GeminiConnection} from '../electron/gemini-connection';
test('Live handles partial transcripts, ignores late events, classifies quota and keeps audio opt-in',()=>{
  const old=globalThis.WebSocket;
  const packets:any[]=[];
  const events:any[]=[];
  let ws:any;
  class Fake{
    readyState=1;bufferedAmount=0;
    constructor(){ws=this}
    send(msg:string){packets.push(JSON.parse(msg))}
    close(){this.readyState=3}
  }
  globalThis.WebSocket=Fake as any;
  const emit=(type:string,value:any)=>events.push({type,value});
  const input=(content:any)=>ws.onmessage({data:JSON.stringify(content)});
  try{
    const c=new GeminiConnection('dummy',emit);
    ws.onopen();
    assert.equal(packets[0].setup.realtimeInputConfig.automaticActivityDetection.disabled,true);
    input({setupComplete:{}});
    c.activity(true);c.audio(new Uint8Array([1,2]));c.activity(false);
    assert.deepEqual(packets.slice(1).map(p=>Object.keys(p.realtimeInput)[0]),['activityStart','audio','activityEnd']);
    input({serverContent:{inputTranscription:{text:'Чому?'},outputTranscription:{text:'Після '}}});
    input({serverContent:{outputTranscription:{text:'may'},turnComplete:true}});
    assert.deepEqual(events.filter(e=>e.type==='answer').map(e=>e.value),['Після may']);
    c.close();
    input({serverContent:{turnComplete:true}});
    assert.equal(events.length,3);
    const next=new GeminiConnection('dummy',emit);
    input({error:{code:429}});
    assert.equal(events.at(-1).value.reason,'quota');
    assert.equal(next.text('late'),false);
  }finally{globalThis.WebSocket=old}
});
