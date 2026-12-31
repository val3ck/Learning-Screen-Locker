import {forLunaModel,lunaModel} from '../../shared/luna-chat';
import Coaching from '../integration/english-coaching.cjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import AI from '../integration/english-ai.cjs';import P from '../integration/english-ai-prompts.cjs';import * as C from '../src/modules/english/vendor/course';import * as L from '../src/modules/english/vendor/learning';import {EnglishController,newEnglishDocument} from '../src/modules/english/controller';
const fixture=()=>new AI.EnglishAI({statisticsPath:fs.mkdtempSync(path.join(os.tmpdir(),'recall-ai-test-')),env:{}});
const bundle=()=>P.context((C as any).lessons[0],'writing',[{key:'writing',task:'Explain your own view about project introductions, with a reason.',text:'I prefer to introduce the users first because their needs shape the project.'}]);
const reply=(b:any,off=false)=>({answers:b.answers.map((a:any)=>({key:a.key,relevance:off?'off_task':'on_task',scores:{task:off?0:3,grammar:3,vocabulary:3,clarity:3,coherence:3},summary:'Your reasoning is clear for this task.',strengths:['A reason is given.'],conclusion:{skill:'maintain',focus:'Закріпи зрозумілу відповідь.',rule:'Збережи головну думку та додай причину за потреби.',example:'This tool helps our team.',practice:'Name one helpful tool.',solution:'Any relevant tool is acceptable.'},corrections:[],nextStep:'Explain one limitation.'}))});

test('Lesson 8 Writing sends the latest draft to the provider even on a brief follow-up, without a stale grade',async()=>{
  const ai=fixture();
  ai.save({provider:'openai',key:'mock'});
  const controller=new EnglishController();
  controller.start('demo');
  const s:any=controller.document.course.activeSession!;
  s.lesson=structuredClone(C.getLesson('daily-008'));
  s.lessonId=s.lesson.id;
  s.blockIndex=6;
  const checked='Greetings team, please run the test.';
  s.aiAssessments={writing:{snapshot:JSON.stringify([['writing',checked]]),answers:[
    {key:'writing',score:60,passed:false,scores:{task:2},summary:'Earlier check.',corrections:[]}
  ]}};
  const sent:any[]=[];
  ai.fetch=async(_url:string,options:RequestInit)=>{
    const request=JSON.parse(String(options.body));
    sent.push({input:JSON.parse(request.input),system:request.instructions});
    const response={clarification:'Перевір умову перед оновленням.',hint:'',nextStep:''};
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response)}]}]});
  };
  function context(text:string,minimal=true){
    controller.dispatch({type:'answer',key:'writing',value:text});
    const items=L.areaItems(s,'writing').map((item:any)=>({...item,text:s.answers[item.key]}));
    const b=Coaching.tutorContext(P.context(s.lesson,'writing',items),s,'writing');
    b.lunaMinimal=minimal;
    b.conversation=[{role:'assistant',text:'I cannot see your previous message.'}];
    return b;
  }
  const first='The calendar opened with the unlabeled appointment.';
  const edited=first+'\nSupport, please load it in the test system before switching releases.';
  const ask='Ну а тепер?';
  await ai.hint(context(first),ask);
  await ai.hint(context(edited),ask);
  await ai.hint(context(edited),ask);
  assert.deepEqual(sent.map(r=>r.input.coaching.currentDraft),[first,edited]);
  assert.match(sent[1].system,/latest text in the active field/);
  assert.equal(sent[1].input.coaching.feedback,undefined);
  assert.equal(sent[1].input.coaching.lastCheckedDraft,undefined);
  for(const question of ['Глянь мій текст','Is my message ready?','Ти бачиш, що я написав?']){
    await ai.hint(context(edited,false),question);
    assert.equal(sent.at(-1).input.coaching.currentDraft,edited);
  }
  const grade=JSON.parse(P.helpPrompt(context(edited),'Чому така оцінка?').user).coaching;
  assert.equal(grade.currentDraft,edited);
  assert.equal(grade.lastCheckedDraft,checked);
  assert.equal(grade.feedback.appliesToCurrentDraft,false);
  const side=JSON.parse(P.helpPrompt({...context(edited),lunaBtw:true},'Що таке Git?').user);
  assert.equal(side.coaching.currentDraft,undefined);
  assert.deepEqual(side.conversation,[]);
});

test('English Luna receives the selected sentence, keeps points through the cache, and drops ungrounded targets',async()=>{
  const ai=fixture();
  ai.save({provider:'openai',key:'mock'});
  const sentence='As the tester, report what you saved for the next check yesterday.';
  const context={area:'grammar',sourceFacts:[],selectedLessonText:'report',selectionContext:sentence,selectionHelp:true,
    answers:[{key:'grammar-0',task:'Other exercise',text:''},{key:'grammar-2',task:sentence,text:'My draft'}],
    coaching:{targetKey:'grammar-2',targetExplicit:true,currentDraft:'My draft'}};
  const question='Що означає виділений фрагмент у цьому контексті та як він має звучати англійською?';
  const response={clarification:'Тут report /rɪˈpɔːt/ означає «повідом».',hint:'',nextStep:'',point:{quote:'report'}};
  let calls=0;
  ai.generate=async(_id:string,prompt:any)=>{
    const data=JSON.parse(prompt.user);
    calls++;
    assert.equal(data.selectedLessonText,'report');
    assert.equal(data.selectionContext,sentence);
    assert.equal(data.coaching.currentDraft,undefined);
    assert.deepEqual(data.instructions.map((item:any)=>item.key),['grammar-2']);
    assert.match(prompt.system,/IPA/);
    assert.match(prompt.system,/optional point/);
    return response;
  };
  for(let i=0;i<2;i++){
    const answer=await ai.hint(context,question);
    assert.equal(answer.hint.clarification,response.clarification);
    assert.deepEqual(answer.hint.point,{quote:'report'});
  }
  assert.equal(calls,1);
  for(const quote of ['Other exercise','invented text','',42,'x'.repeat(200)]){
    assert.equal(P.validateHint({...response,point:{quote}},context,question).point,undefined);
  }
  const regular={...context,selectionContext:undefined,selectionHelp:false,selectedLessonText:undefined};
  assert.equal(P.validateHint({...response,point:{quote:'saved'}},regular,'Where is the verb?').point.quote,'saved');
  assert.equal(P.validateHint({...response,point:{quote:'My draft'}},regular,'Check my answer').point.quote,'My draft');
  for(const question of ['Покажи, де тут помилка', 'Highlight my mistake','І зараз як?']){
    assert.equal(JSON.parse(P.helpPrompt(regular,question).user).coaching.currentDraft,'My draft');
  }
  assert.equal(JSON.parse(P.helpPrompt(regular,'Where is the verb?').user).coaching.currentDraft,undefined);
});

test('A grading complaint reaches Luna with the assessed text, actual feedback and current Grammar rules',()=>{
  const checked='The team did not change the loader, perhaps to avoid masking the bug.';
  const criteria=['A possible reason is optional. Use perhaps to mark a guess.'];
  const feedback={score:65,taskFeedback:'State the reason as uncertainty.',appliesToCurrentDraft:false};
  const bundle={area:'grammar',coaching:{targetKey:'grammar-3',currentDraft:'Edited draft',lastCheckedDraft:checked,feedback},
    answers:[{key:'grammar-3',text:'Edited draft',gradingCriteria:criteria}]};
  const prompt=P.helpPrompt(bundle,'Воно каже що не обовязково було написати. І занизило оцінку');
  const data=JSON.parse(prompt.user);
  assert.equal(data.coaching.lastCheckedDraft,checked);
  assert.equal(data.coaching.currentDraft,'Edited draft');
  assert.deepEqual(data.coaching.feedback,feedback);
  assert.deepEqual(data.instructions[0].gradingCriteria,criteria);
  assert.match(P.gradePrompt(bundle).system,/perhaps.*already signals uncertainty/);
});

test('Sentence feedback preserves wording, separates task requirements and accepts contractions',()=>{
 const b=bundle();
 const sentence='The component is basically an easy version of prepared algorithm that everybody understands easily and knows.';
 b.answers[0].text=sentence+" It doesn't manage the whole project. The test results improves.";
 const raw=reply(b);
 const row=raw.answers[0];
 row.taskFeedback='The task asks for one sentence.';
 row.corrections=[
  {original:sentence,replacement:'The component is basically a simple version of a prepared algorithm that everybody understands easily.',explanation:'A rewrite.',kind:'error'},
  {original:"doesn't manage",replacement:'does not manage',explanation:'Expand the contraction.',kind:'error'},
  {original:'The test results improves.',replacement:'The test results improve.',explanation:'Use the base verb with a plural subject.',kind:'error'},
 ];
 const checked=P.validateGrade(raw,b).answers[0];
 assert.equal(checked.taskFeedback,'The task asks for one sentence.');
 assert.deepEqual(checked.corrections.map((c:any)=>[c.original,c.replacement]),[
  ['prepared algorithm','a prepared algorithm'],['improves.','improve.'],
 ]);
 assert.match(P.gradePrompt(b).system,/Accept them for the target construction/);
});

test('A 413 causes smaller grading requests and a later failure preserves already checked answers',async()=>{
 const ai=fixture();ai.save({provider:'groq',key:'mock'});
 const base=bundle();base.answers=Array.from({length:4},(_,i)=>({
  key:'review-'+i,task:'State one reason for your own opinion.',text:`I prefer option ${i} because it saves time.`,
  learningContext:Array.from({length:8},()=>({skill:'linking',rule:'r'.repeat(600)})),
 }));
 let failLast=true;const sizes:number[]=[],requested:string[]=[];
 ai.fetch=async(_url:string,options:RequestInit)=>{
  const input=JSON.parse(String(options.body)),work=JSON.parse(input.messages[1].content);sizes.push(work.answers.length);
  assert.equal(work.blockContext,undefined);
  assert.ok(work.answers.every((answer:any)=>answer.learningContext.length===2&&answer.learningContext[0].rule.length<=180));
  assert.equal(input.max_completion_tokens,1600*work.answers.length);
  if(work.answers.length>1)return new Response('{}',{status:413});
  requested.push(work.answers[0].key);
  if(failLast&&work.answers[0].key==='review-3')return new Response('{}',{status:503});
  return Response.json({choices:[{message:{content:JSON.stringify(reply(work))}}]});
 };
 await assert.rejects(ai.grade(base),/Saved feedback for 3 of 4/);
 assert.deepEqual(sizes,[2,1,1,2,1,1]);
 failLast=false;requested.length=0;
 const result=await ai.grade(base);
 assert.deepEqual(requested,['review-3']);assert.deepEqual(result.assessment.cache,{reused:3,checked:1,total:4});
 assert.equal(result.assessment.passed,true);
});

test('Failure messages distinguish malformed model output, payload limits and a busy provider',async()=>{
 const ai=fixture();for(const provider of ['openai','groq','gemini'])ai.save({provider,key:'mock'});
 ai.fetch=async(url:string)=>url.includes('groq')?new Response('{}',{status:413}):url.includes('googleapis')?
  new Response('{}',{status:503}):Response.json({output:[{type:'message',content:[{type:'output_text',text:'{truncated'}]}]});
 await assert.rejects(ai.grade(bundle()),(error:Error)=>/invalid JSON/.test(error.message)&&/payload limit/.test(error.message)&&/gemini: API temporarily unavailable/.test(error.message));
});

test('Grammar retries a review that overlooks an explicit perhaps instead of silently adjusting points',async()=>{
 const ai=fixture();ai.save({provider:'openai',key:'mock'});
 const request={area:'grammar',lessonId:'daily-008',answers:[{key:'grammar-3',
   text:'The team did not change the loader, perhaps to avoid masking a bug.',gradingCriteria:['A possible reason is optional.']}]};
 let calls=0;
 ai.generate=async(_id:string,prompt:any)=>{
  const raw=reply(JSON.parse(prompt.user));
  if(++calls===1)raw.answers[0].summary='The reason you suggested is not given in the case, so present it as uncertainty rather than as an established fact.';
  else assert.match(prompt.system,/overlooked “perhaps”/);
  return raw;
 };
 const result=await ai.grade(request);
 assert.equal(calls,2);
 assert.equal(result.assessment.answers[0].summary,'Your reasoning is clear for this task.');
 await ai.grade(request);
 assert.equal(calls,2);
});

test('Luna gets one repair attempt for a rejected grading rubric before fallback',async()=>{
 const ai=fixture();ai.save({provider:'openai',key:'mock'});ai.save({provider:'groq',key:'mock',order:['openai','groq','gemini','openrouter']});
 const called:string[]=[];
 ai.generate=async (id:string,prompt:any)=>{
  called.push(id);
  const raw=reply(JSON.parse(prompt.user));
  if(called.length===1)raw.answers[0].corrections=[{original:'Unwritten quote',replacement:'word',explanation:'Example',kind:'error'}] as any;
  else assert.match(prompt.system,/prior assessment failed validation/);
  return raw;
 };
 const result=await ai.grade(bundle());
 assert.deepEqual(called,['openai','openai']);assert.equal(result.assessment.provider,'openai');assert.equal(result.assessment.passed,true);
});
test('Provider failover handles quota, malformed JSON and missing providers without exposing credentials',async()=>{const a=fixture(),calls:string[]=[];a.save({provider:'groq',key:'secret-groq'});a.save({provider:'gemini',key:'secret-gemini',order:['groq','gemini','openrouter']});a.fetch=async(url:string,o:any)=>{calls.push(url);if(url.includes('groq'))return new Response('{}',{status:429});const user=JSON.parse(o.body).contents[0].parts[0].text;return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(reply(JSON.parse(user)))}]}}]});};const r=await a.grade(bundle());assert.equal(r.assessment.provider,'gemini');assert.equal(r.assessment.passed,true);assert.equal(calls.length,2);assert.ok(!JSON.stringify(a.settings()).includes('secret-'));await a.grade(bundle());assert.equal(calls.filter(u=>u.includes('groq')).length,1);});
test('Grading accepts a reasonable original opinion, rejects irrelevant fluency and fabricated quotes',()=>{const b=bundle(),r=P.validateGrade(reply(b),b);assert.equal(r.passed,true);const irrelevant=P.validateGrade(reply(b,true),b);assert.equal(irrelevant.passed,false);assert.ok(irrelevant.score<=25);const fake=reply(b);fake.answers[0].corrections=[{original:'This was never written',replacement:'x',explanation:'x',kind:'error'}] as any;assert.throws(()=>P.validateGrade(fake,b));const uncertain=reply(b);uncertain.answers[0].relevance='uncertain';assert.throws(()=>P.validateGrade(uncertain,b));});
test('Tutor prompt does not contain reference answers; solution leaks and long output are rejected',()=>{const b=bundle(),p=P.helpPrompt(b,'Can you write the answer for me?');assert.ok(!p.user.includes(b.sourceFacts[0]));assert.ok(/NEVER write a sample answer/.test(p.system));assert.throws(()=>P.validateHint({clarification:'Here is the answer: '+b.sourceFacts[0],hint:'x',nextStep:'x'},b));assert.ok(P.validateHint({clarification:'Choose the point you want to defend.',hint:'Who benefits from your proposal?',nextStep:'Give one reason in your own words.'},b));});
test('AI scores apply only to the current complete block; editing and hint use are tracked',()=>{const c=new EnglishController(newEnglishDocument());c.start();const s=c.document.course.activeSession!;s.blockIndex=6;c.dispatch({type:'answer',key:'writing',value:bundle().answers[0].text});const b=P.context(s.lesson,'writing',c.assessmentBundle('writing').answers),a={...P.validateGrade(reply(b),b),provider:'mock',model:'test'};c.acceptAI(a);assert.equal(c.view().canAdvance,true);c.dispatch({type:'answer',key:'writing',value:'The banana is on the table.'});assert.equal(c.view().canAdvance,false);assert.throws(()=>c.acceptAI(a));assert.equal(c.view().attempt!.answers.writing,'The banana is on the table.');});
test('All 84 topics have own-answer tasks and no compulsory chunk reconstruction; legacy drafts survive',()=>{for(const l of (C as any).lessons){assert.equal(l.productionMode,'ai-opinion-v1');assert.equal(l.guidedTasks,undefined);const s={lesson:l,reviews:[],answers:{}};for(const area of ['vocabulary','reading','speaking','writing'])assert.ok((L as any).areaItems(s,area).length>0);}const c=new EnglishController(newEnglishDocument());c.start();const doc=structuredClone(c.document);(doc.course.activeSession!.lesson as any).learningLanguageVersion=3;doc.course.activeSession!.lesson.guidedTasks=(L as any).buildGuidedTasks(doc.course.activeSession!.lesson);doc.course.activeSession!.answers['review-0']='Keep my own draft.';const next=new EnglishController(doc);assert.equal(next.view().attempt!.answers['review-0'],'Keep my own draft.');assert.equal(next.view().attempt!.reviews[0].kind,'open');});
test('ASR falls back to Gemini; cloud TTS is cached and free-router settings cannot choose paid models',async()=>{const a=fixture();a.save({provider:'groq',key:'fake'});a.save({provider:'gemini',key:'fake'});let count=0;a.fetch=async(url:string)=>{count++;if(url.includes('groq'))return new Response('{}',{status:503});if(url.endsWith('interactions'))return Response.json({steps:[{type:'model_output',content:[{type:'audio',data:AI.wav(Buffer.alloc(48)).toString('base64')}]}]});return Response.json({candidates:[{content:{parts:[{text:'This is my uncorrected transcript.'}]}}]});};const t=await a.transcribe({audio:'AAAA',mimeType:'audio/webm'});assert.equal(t.transcript.provider,'gemini');const audio=await a.voice([{speaker:'A',text:'What do you think?'},{speaker:'B',text:'I prefer a clear explanation.'}]);assert.equal(audio.provider,'gemini');const before=count;assert.equal((await a.voice([{speaker:'A',text:'What do you think?'},{speaker:'B',text:'I prefer a clear explanation.'}])).cached,true);assert.equal(count,before);assert.throws(()=>a.save({provider:'openrouter',model:'paid/model'}));});

test('Word pronunciation makes one cloud request and returns independent clips in card order',async()=>{
  const words=['enormous','track down','bottleneck'];
  const turns=words.map(text=>({speaker:'Narrator',text}));
  const samples=words.map((_,index)=>{
    const pcm=Buffer.alloc(24000/2);
    for(let offset=0;offset<pcm.length;offset+=2)pcm.writeInt16LE((index+1)*1000,offset);
    return pcm;
  });
  const silence=Buffer.alloc(48000);
  const combined=AI.wav(Buffer.concat([samples[0],silence,samples[1],silence,samples[2]]));
  for(const provider of ['gemini','groq']){
    const a=fixture();a.save({provider,key:'fake'});
    let calls=0;
    a.remote=async(_url:string,options:any)=>{
      calls++;
      const body=JSON.parse(options.body);
      if(provider==='gemini'){
        assert.equal(body.input[0].content[0].text,words.join(' <long pause> '));
        return {output_audio:{data:combined.toString('base64')}};
      }
      assert.equal(body.input,words.join('...\n\n'));
      return combined;
    };
    const result=await a.voice(turns,true);
    assert.equal(calls,1);
    assert.equal(result.provider,provider);
    assert.equal(result.base64,undefined);
    assert.equal(result.clips.length,words.length);
    for(let index=0;index<words.length;index++){
      const clip=Buffer.from(result.clips[index],'base64');
      assert.equal(clip.toString('ascii',0,4),'RIFF');
      const heard=new Set();
      for(let offset=44;offset<clip.length;offset+=2){const sample=clip.readInt16LE(offset);if(sample)heard.add(sample);}
      assert.deepEqual([...heard],[(index+1)*1000]);
    }
  }
  const ambiguous=fixture();ambiguous.save({provider:'gemini',key:'fake'});
  ambiguous.remote=async()=>({output_audio:{data:AI.wav(Buffer.concat(samples)).toString('base64')}});
  await assert.rejects(ambiguous.voice(turns,true),/All configured providers failed/);
});

test('Malformed provider responses fall through to OpenRouter Free; disconnect does not resurrect a legacy key',async()=>{const a=fixture();for(const id of ['groq','gemini','openrouter'])a.save({provider:id,key:'fake-'+id});a.save({order:['groq','gemini','openrouter']});a.fetch=async(url:string)=>url.includes('openrouter')?Response.json({choices:[{message:{content:JSON.stringify(reply(bundle()))}}]}):Response.json({choices:[{message:{content:'not-json'}}],candidates:[]});const r=await a.grade(bundle());assert.equal(r.assessment.provider,'openrouter');assert.equal(r.assessment.model,'openrouter/free');assert.equal(r.attempts.length,2);const old=path.join(path.dirname(a.file),'legacy.json');fs.writeFileSync(old,JSON.stringify({keys:{gemini:'old-key'},models:{}}));a.legacy=old;a.save({provider:'gemini',remove:true});assert.equal(a.settings().providers.find((p:any)=>p.id==='gemini').configured,false);assert.equal(JSON.parse(fs.readFileSync(old,'utf8')).keys.gemini,undefined);});

test('OpenCode Go is first when connected and sends per-course reasoning and token limits',async t=>{
 const ai=fixture();
 t.after(()=>fs.rmSync(ai.root,{recursive:true,force:true}));
 const key='oc_sk_mock_transport';
 const settings=ai.save({provider:'opencode-go',key,model:'opencode-go/gpt-6-luna'});
 assert.equal(settings.providers.find((p:any)=>p.id==='opencode-go').configured,true);
 assert.equal(JSON.stringify(settings).includes(key),false);
 assert.equal(ai.config().order[0],'opencode-go');
 assert.equal(ai.config(false).models['opencode-go'],'gpt-6-luna');
 ai.env={OPENCODE_API_KEY:'env-override'};
 assert.equal(ai.config().keys['opencode-go'],key);
 ai.env={};

 const requests:any[]=[];
 ai.fetch=async(url:string,options:RequestInit)=>{
  requests.push({url,options});
  return Response.json({status:'completed',output:[{type:'reasoning',content:[]},
   {type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]});
 };
 const choice=lunaModel({provider:'opencode-go',model:'opencode-go/gpt-6-luna',effort:'high',maxOutputTokens:6200});
 const config=forLunaModel(ai.config(),choice);
 assert.deepEqual(config.order,['opencode-go','openai','gemini','openrouter','xai','groq']);
 assert.notEqual(config.automaticFallback,false);
 assert.equal(lunaModel({...choice,effort:'huge'}),undefined);
 const prompt={system:'Return JSON.',user:'Check the transport.',sessionScope:'git'};
 const run=()=>ai.chain(async(id:string,c:any)=>({result:await ai.generate(id,prompt,c)}),undefined,'text',config);
 assert.deepEqual((await run()).result,{ok:true});
 await run();
 await ai.generate('opencode-go',{...prompt,sessionScope:'vim'},config);
 const {url,options}=requests[0];
 assert.equal(url,'https://opencode.ai/inference/go/openai/v1/responses');
 assert.ok(options.headers.Authorization==='Bearer '+key);
 assert.match(options.headers['x-opencode-session'],/^ses_[a-f0-9]{32}$/);
 assert.equal(requests[1].options.headers['x-opencode-session'],options.headers['x-opencode-session']);
 assert.notEqual(requests[2].options.headers['x-opencode-session'],options.headers['x-opencode-session']);
 const payload=JSON.parse(options.body);
 assert.equal(payload.model,'gpt-6-luna');
 assert.deepEqual(payload.reasoning,{effort:'high'});
 assert.deepEqual(payload.text.format,{type:'json_object'});
 assert.equal(payload.max_output_tokens,6200);
 assert.equal(payload.store,false);
 await ai.generate('opencode-go',prompt,forLunaModel(ai.config(),lunaModel({provider:'opencode-go',model:'kimi-k3'})));
 const other=JSON.parse(requests.at(-1).options.body);
 assert.equal(other.model,'kimi-k3');
 assert.equal(other.reasoning,undefined);
 assert.equal(other.text,undefined);
});

test('OpenCode Go lists chat models and reads subscription meters',async t=>{
 const ai=fixture();
 t.after(()=>fs.rmSync(ai.root,{recursive:true,force:true}));
 ai.save({provider:'opencode-go',key:'oc_sk_mock_catalog'});
 ai.fetch=async(url:string)=>{
  if(url.endsWith('/models'))return Response.json({data:[
   {id:'gpt-6-luna',type:'chat',capabilities:{reasoning:{supported:true,effort:['low','high','bogus']}},limit:{output:8192}},
   {id:'text-embedding-3-small',type:'embedding'},
   {id:'plain-chat',type:'chat',capabilities:{reasoning:{supported:false}}},
  ]});
  assert.equal(url,'https://opencode.ai/inference/go/v1/usage');
  return Response.json({usage:{weekly:{percent:32,resetsAt:'2026-11-29T21:00:00.000Z'},monthly:{percent:-4}}});
 };
 assert.deepEqual(await ai.goCatalog(),[
  {id:'gpt-6-luna',name:'gpt-6-luna',efforts:['low','high'],maxOutputTokens:8192},
  {id:'plain-chat',name:'plain-chat',efforts:[]},
 ]);
 assert.deepEqual(await ai.goUsage(),{weekly:{percent:32,resetsAt:'2026-11-29T21:00:00.000Z'}});
});


test('Shared routing sends each provider its own effort in the configured fallback order',async t=>{
 const ai=fixture();
 t.after(()=>fs.rmSync(ai.root,{recursive:true,force:true}));
 const order=['opencode-go','openai','gemini','openrouter','xai','groq'];
 const efforts=['high','low','medium','high','medium','low'];
 for(const [i,provider] of order.entries())ai.save({provider,key:'fixture-key-'+i,effort:efforts[i]});
 const observed:{provider:string;body:any}[]=[];
 ai.fetch=async(url:string,options:RequestInit)=>{
  const provider=url.includes('opencode.ai')?'opencode-go':url.includes('openai.com')?'openai':url.includes('googleapis')?'gemini':url.includes('openrouter')?'openrouter':url.includes('api.x.ai')?'xai':'groq';
  observed.push({provider,body:JSON.parse(String(options.body))});
  if(provider==='groq')return Response.json({choices:[{message:{content:'{"ok":true}'}}]});
  return new Response('{}',{status:503});
 };
 const config=ai.requestConfig({area:'reading'},ai.config());
 const prompt={system:'Return JSON only.',user:'Confirm this test.',maxOutputTokens:450};
 const result=await ai.chain(async(id:string,c:any)=>({value:await ai.generate(id,prompt,c)}),undefined,'text',config);
 assert.deepEqual(observed.map(call=>call.provider),order);
 assert.equal(result.routing.selected.provider,'groq');
 assert.deepEqual(observed[0].body.reasoning,{effort:'high'});
 assert.deepEqual(observed[1].body.reasoning,{effort:'low'});
 assert.equal(observed[2].body.generationConfig.thinkingConfig.thinkingLevel,'MEDIUM');
 assert.deepEqual(observed[3].body.reasoning,{effort:'high',exclude:true});
 assert.deepEqual(observed[4].body.reasoning,{effort:'medium'});
 assert.equal(observed[5].body.reasoning_effort,'low');
 const changed=['gemini',...order.filter(id=>id!=='gemini')];
 ai.save({order:changed});
 assert.deepEqual(ai.requestConfig({area:'reading'},{...ai.config(),hybridRouting:true}).order,changed);
 const course=forLunaModel(ai.config(),lunaModel({provider:'opencode-go',model:'gpt-6-luna',effort:'low'}));
 assert.deepEqual(course.order,['opencode-go','gemini','openai','openrouter','xai','groq']);
 assert.equal(course.efforts['opencode-go'],'low');
 assert.equal(course.efforts.openai,'low');
 assert.equal(ai.config().efforts['opencode-go'],'high');
});

test('Provider ranks keep each chosen model and effort; exhausted Go starts the next configured route',async t=>{
 const ai=fixture();
 t.after(()=>fs.rmSync(ai.root,{recursive:true,force:true}));
 ai.autoGoCheck=true;
 ai.save({provider:'opencode-go',key:'oc_sk_fixture_go'});
 ai.save({provider:'gemini',key:'fixture_gemini'});
 ai.save({order:['opencode-go','xai','gemini','openai','openrouter','groq'],routes:{
  'opencode-go':{model:'opencode-go/gpt-6-luna',effort:'xhigh'},
  gemini:{model:'gemini-3-pro',effort:'medium'},
 }});
 assert.equal(ai.config().models.gemini,'gemini-3-pro');
 assert.equal(ai.config().efforts.gemini,undefined);
 assert.equal(ai.config().efforts['opencode-go'],'xhigh');
 let status='rate-limited';
 const calls:string[]=[];
 ai.fetch=async(url:string,request:RequestInit)=>{
  if(url.endsWith('/usage'))return Response.json({usage:{weekly:{status,percent:status==='ok'?20:100}}});
  if(url.endsWith('/models'))return Response.json({data:[
   {id:'gpt-6-luna',type:'chat',capabilities:{reasoning:{effort:['low','xhigh']}}},
   {id:'free-chat',type:'chat',cost:{text:{input:{price:0},output:{price:0}}},capabilities:{reasoning:{supported:false}}},
  ]});
  calls.push(url);
  if(url.includes('opencode.ai')){
   const payload=JSON.parse(String(request.body));
   assert.equal(payload.reasoning,undefined);
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]});
  }
  assert.match(url,/gemini-3-pro/);
  const payload=JSON.parse(String(request.body));
  assert.equal(payload.generationConfig.thinkingConfig,undefined);
  return Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]});
 };
 const run=()=>ai.chain(async(id:string,c:any)=>({data:await ai.generate(id,{system:'Return JSON only.',user:'Test.'},c)}));
 const first=await run();
 assert.deepEqual(first.routing.attempts.map((attempt:any)=>attempt.reason),['quota']);
 assert.equal(first.routing.selected.provider,'gemini');
 assert.equal(calls.length,1);
 ai.save({routes:{'opencode-go':{model:'free-chat',effort:'high'}}});
 assert.equal((await run()).routing.selected.provider,'opencode-go');
 assert.equal(calls.length,2);
 status='ok';
 await ai.goAccess(undefined,true);
 assert.equal((await ai.goAccess()).status,'available');
});
