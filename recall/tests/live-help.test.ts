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
    assert.deepEqual(events.filter(e=>e.type==='partial').map(e=>e.value),['Після','Після may']);
    assert.equal(events.filter(e=>e.type==='answer').length,1);
    const next=new GeminiConnection('dummy',emit);
    input({error:{code:429}});
    assert.equal(events.at(-1).value.reason,'quota');
    assert.equal(next.text('late'),false);
    const translator=new GeminiConnection('dummy',emit,undefined,'uk');
    ws.onopen();
    const setup=packets.at(-1).setup;
    assert.equal(setup.model,'models/gemini-4-live-translate');
    assert.equal(setup.generationConfig.translationConfig.targetLanguageCode,'uk');
    assert.equal(setup.systemInstruction,undefined);
    assert.equal(translator.text('no lessons'),false);
    assert.equal(translator.image(Buffer.from('no frames')),false);
    assert.equal(translator.activity(true),false);
    input({serverContent:{outputTranscription:{text:'Переклад.'}}});
    assert.deepEqual(events.at(-1),{type:'caption',value:'Переклад.'});
    assert.equal(translator.endAudio(),true);
    translator.close();
  }finally{globalThis.WebSocket=old}
});

import {editRequested,quickCheck,watchRequest,livePrompt} from '../src/core/live-help';
test('Live keeps the pointed word inside a long draft or includes its latest ending',()=>{
  const answer='x'.repeat(5700)+' target '+'y'.repeat(6100)+' final-edit';
  const point={word:'target',offset:answer.indexOf('target')};
  assert.match(livePrompt({...ctx,answer,point},'Why?'),/⟦target⟧/);
  assert.match(livePrompt({...ctx,answer},'Why?'),/final-edit/);
});

test('Live respects selection and opt-in requests without mixing in a draft',()=>{
  const payload=livePrompt({...ctx,selection:'Share the result',answer:'solutions was'},'Поясни');
  assert.match(payload,/Share the result/);assert.doesNotMatch(payload,/solutions was/);
  assert.ok(editRequested('Назви може умову відредагуй типу'));
  assert.ok(editRequested('Поміняй це завдання'));
  assert.ok(!editRequested('Не змінюй умову'));
  assert.ok(!editRequested('Поясни умову'));
  assert.equal(watchRequest('Можеш прослідкувати за мною?'),'on');
  assert.equal(watchRequest('Не стеж за мною'),'off');
  assert.equal(quickCheck('relevant solutions was',false)?.word,'was');
  assert.equal(quickCheck('relevant solutions were',false),undefined);
  assert.equal(quickCheck('SELECT * FROM orders WHERE amount = NULL',true)?.word,'= NULL');
});

test('Pointer context follows the exact occurrence and yields to selected lesson text',()=>{
  const point=wordNear(answer,answer.lastIndexOf('getting'));
  assert.match(livePrompt({...ctx,point},'Why?'),/модального дієслова/);
  assert.doesNotMatch(livePrompt({...ctx,point:wordNear(answer,answer.indexOf('getting'))},'Why?'),/pointedIssue/);
  assert.doesNotMatch(livePrompt({...ctx,point,selection:'the source'},'Why?'),/pointedIssue|getting/);
});

import {LessonMemory,HintProgress,SpeechGate,metrics,visualHint,annotation,safeProfile} from '../src/core/live-coach';
test('Live separates exercises and forgets the lesson on reset',()=>{
  const m=new LessonMemory();
  const b={...ctx,key:'writing'};
  m.record(ctx,'question','answer');
  assert.deepEqual(m.turns(b),[]);
  assert.match(m.recall(b),/answer/);
  assert.deepEqual(m.turns({...ctx,answer:'x'}),['question','answer']);
  for(let i=0;i<10;i++)m.record(ctx,String(i),'a');
  assert.equal(m.turns(ctx).length,6);
  m.clear();
  assert.equal(m.recall(b),'');
  assert.equal(m.turns(ctx).length,0);
  assert.equal(safeProfile('x'.repeat(999)).length,420);
});
test('Live limits hints to two stages per actual problem',()=>{
  const h=new HintProgress();
  assert.equal(h.level('price','= NULL'),1);
  assert.equal(h.level('price','= NULL'),0);
  assert.equal(h.level('price','== NULL'),2);
  assert.equal(h.level('price','= NULL'),0);
  assert.equal(h.level('another','= NULL'),1);
  assert.equal(h.level('another','= NULL',true),2);
  assert.equal(quickCheck('SELECT * FROM t WHERE price == NULL',true)?.word,'== NULL');
  assert.equal(quickCheck('SELECT * FROM t WHERE price IS NULL',true),undefined);
});
test('Live ignores unsolicited chatter and rejects untrusted drawing instructions',()=>{
  assert.equal(visualHint('SILENT'),undefined);
  assert.equal(visualHint('Maybe you should edit that.'),undefined);
  assert.equal(visualHint('HINT|click|price|Send the form'),undefined);
  assert.equal(visualHint('HINT|box|price|<script>'),undefined);
  assert.equal(visualHint('HINT|arrow|price|What type is this?')?.quote,'price');
  assert.equal(annotation('[diagram] first → second').shape,'diagram');
  assert.deepEqual(metrics([]),{samples:0,p50:null,p95:null});
  assert.deepEqual(metrics([4,1,3]),{samples:3,p50:3,p95:4});
  const vad=new SpeechGate();
  assert.deepEqual([.08,0,.04,.06].map(v=>vad.check(v)),[false,false,false,true]);
});
