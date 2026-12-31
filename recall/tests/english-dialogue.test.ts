import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AI from '../integration/english-ai.cjs';
import {EnglishController, newEnglishDocument, validateEnglishDocument} from '../src/modules/english/controller';
import {creditedSpeaking, dialogueKey, isSpeakingDialogue, speakingBrief, topicConnection, type SpeakingDialogue} from '../src/modules/english/dialogue';
import {renderLiveSpeaking} from '../src/modules/english/live-speaking-view';
import {asksForSpeakingClarification,speakWithLuna} from '../electron/english-dialogue';
import * as Course from '../src/modules/english/vendor/course';
import type {EnglishLesson} from '../src/modules/english/types';

test('Luna asks for clarity and follows the learner’s reply in an older exercise',async()=>{
  const lesson=structuredClone(Course.getLesson('daily-030') as EnglishLesson);
  assert.match(speakingBrief(lesson).facts,/partial search this week/);
  assert.match(speakingBrief(lesson).opening,/pick a priority/i);
  delete lesson.connectedPilot;
  assert.match(topicConnection(lesson),/filtered rows/);
  assert.ok((Course.lessons as EnglishLesson[]).every(l=>topicConnection(l)));
  const pagination=Course.getLesson('daily-033') as EnglishLesson;
  assert.match(speakingBrief(pagination).facts,/Finance expects a fixed report/);
  assert.match(speakingBrief(pagination).facts,/reception prefers the newest records/);
  const grade={scores:{relevance:3,clarity:4,language:3},reason:'Your next step is understandable.',corrections:[]};
  let next:any={status:'clarify',reply:'Which search are you referring to?',feedback:'I could not tell which search you meant.'};
  let sent:any;
  const config={};
  const ai={config:()=>config,requestConfig:()=>config,chain:(work:any)=>work('openai',config),generate:async(_id:string,prompt:any)=>{
    sent=JSON.parse(prompt.user);
    return {hint:'Focus on the observed evidence.',recap:{},review:grade,...next};
  }};
  let state=await speakWithLuna(ai,lesson,'Random unrelated words.');
  assert.equal(state.clearReplies,0);
  assert.equal(state.status,'clarify');
  next={status:'ready',reply:'Done.',feedback:'Looks good.'};
  const early=await speakWithLuna(ai,lesson,'I would check the plan.',state);
  assert.equal(early.status,'continue');
  assert.match(early.messages.at(-1)!.text,/\?$/);
  next={status:'continue',reply:'',feedback:'The model did not return a reply.'};
  await assert.rejects(()=>speakWithLuna(ai,lesson,'I would check the plan.',state),/incomplete/);
  next={status:'continue',reply:'What would you look for in that plan?',feedback:'Checking the plan is a relevant first step.',
    recap:{action:'check the plan',reason:'The production server times out'},
    review:{...grade,corrections:[{original:'would checks',replacement:'would check',explanation:'Use the base verb after would.'},
      {original:'the server',replacement:'the database',explanation:'The learner did not write this.'}]}};
  state=await speakWithLuna(ai,lesson,'I would checks the plan.',state);
  assert.equal(sent.reply,'I would checks the plan.');
  assert.equal(sent.question,'Which search are you referring to?');
  assert.equal(sent.readyAllowed,false);
  assert.deepEqual(state.recap,{}); // A plausible line that was never said does not become context.
  const reviewed=state.messages.at(-2)!;
  assert.equal(reviewed.review?.score,84);
  assert.equal(reviewed.review?.corrections.length,1);
  const fix=reviewed.review!.corrections[0];
  assert.equal(reviewed.text.slice(fix.start,fix.end),'checks');
  assert.equal(fix.replacement,'check');
  next={status:'ready',reply:'Thanks, let’s compare the results.',feedback:'You named a signal and a comparable measurement.',
    recap:{verification:'compare timings with the same data'}};
  state=await speakWithLuna(ai,lesson,'I would check whether it scans the table and compare timings with the same data.',state);
  assert.equal(sent.readyAllowed,true);
  assert.equal(state.status,'ready');
  assert.equal(state.clearReplies,2);
  assert.deepEqual(state.recap,{verification:'compare timings with the same data'});
  assert.equal(state.messages.length,7);
  assert.equal('messages' in sent,false);
  assert.doesNotMatch(JSON.stringify(sent),/Random unrelated words|I would checks the plan/);
  assert.ok(isSpeakingDialogue(state));
  assert.equal(Object.hasOwn(state,'score'),false);
});

test('Speaking with its shared provider client accepts a plain-text hint on a saved pilot turn',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'recall-speaking-route-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const calls:string[]=[];
  const result={status:'continue',reply:'Whose access rules would you compare?',feedback:'You identified a possible cause.',
    hint:'Compare the two roles on the same booking request.',recap:{},
    review:{scores:{relevance:4,clarity:3,language:3},reason:'You distinguish the booking request from the health check.',corrections:[]}};
  const ai=new AI.EnglishAI({statisticsPath:root,env:{OPENCODE_API_KEY:'test-opencode-key',OPENAI_API_KEY:'test-openai-key'},
    fetchImpl:async (url:string)=>{
      calls.push(url);
      return Response.json({status:'completed',model:'gpt-6-luna',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]});
    }});
  const lesson=structuredClone(Course.getLesson('daily-006') as EnglishLesson);
  lesson.connectedPilot={...lesson.connectedPilot!,kind:'booking-handover',facts:'The booking returned 403. The health check returned 200.'};
  const reply=await speakWithLuna(ai,lesson,'The role might be missing a booking permission. I would compare the roles.');
  assert.equal(calls.length,1);
  assert.match(calls[0],/opencode\.ai/);
  assert.equal(reply.status,'continue');
  assert.equal(reply.messages.at(-1)?.text,result.reply);
  assert.equal(reply.hint,result.hint);
  assert.equal(reply.messages.at(-2)?.review?.grading?.provider,'opencode-go');
});

test('Speaking keeps a usable reply when optional coaching fields are missing',async()=>{
  const lesson=Course.getLesson('daily-030') as EnglishLesson;
  const config={models:{openai:'gpt-6-luna'}};
  const ai={config:()=>config,requestConfig:()=>config,chain:(work:any)=>work('openai',config),generate:async()=>({
    status:'continue',reply:'What would you check next?',review:{scores:{language:'not a score'}},
  })};
  const state=await speakWithLuna(ai,lesson,'I would look at the query plan.');
  assert.equal(state.messages.at(-1)?.text,'What would you check next?');
  assert.equal(state.messages.at(-2)?.review,undefined);
  assert.ok(isSpeakingDialogue(state));
});

test('Speaking recap carries only confirmed excerpts and the view highlights the exact reply fragment',async()=>{
  const c=new EnglishController(newEnglishDocument());c.start();
  const attempt=c.document.course.activeSession!;attempt.blockIndex=5;
  const config={};
  const prompts:any[]=[];
  let routed='claude-fable-5';
  const ai={config:()=>config,requestConfig:()=>config,chain:(work:any)=>work('test',{models:{test:routed}}),generate:async(_id:string,prompt:any)=>{
    prompts.push(JSON.parse(prompt.user));
    return {status:'continue',reply:'How would you verify that change?',feedback:'The next step is clear.',
      hint:'Name a measurement you could compare before and after the change.',
      recap:{action:'change the reminder time',verification:'the service is faster'},
      review:{scores:{relevance:4,clarity:3,language:2},reason:'Your proposal is specific. Use a plural subject with the base verb.',
        corrections:[{original:'we changes',replacement:'we change',explanation:'Use change after we.'}]}};
  }};
  const first=await speakWithLuna(ai,attempt.lesson,'We should change the reminder time.');
  c.acceptSpeakingDialogue(first);
  routed='gpt-6-luna';
  const second=await speakWithLuna(ai,attempt.lesson,'First we changes the schedule.',first);
  c.acceptSpeakingDialogue(second);
  assert.deepEqual(prompts[1].recap,{action:'change the reminder time'});
  assert.doesNotMatch(JSON.stringify(prompts[1]),/We should change the reminder time|the service is faster/);
  const html=renderLiveSpeaking(c.view(),'');
  assert.match(html,/Speaking summary/);
  assert.match(html,/<h2>Talk it through with .*Luna<\/strong><\/h2>/);
  assert.match(html,/❧<\/span>Fable<\/strong>/);
  assert.equal(second.messages.at(-1)?.model,'gpt-6-luna');
  assert.match(html,/Tutor’s hint/);
  assert.match(html,/79\/100/);
  assert.match(html,/<mark class="en-speaking-error"[^>]*>changes<\/mark>/);
  assert.match(html,/Use change after we/);
  assert.doesNotMatch(html,/the service is faster/);
  assert.deepEqual(new EnglishController(validateEnglishDocument(c.document)).view().attempt?.liveSpeaking,second);
});

test('Saved Speaking conversations resume and only a completed dialogue opens Writing',()=>{
  const now=new Date('2026-11-20T19:00:00+02:00');
  const c=new EnglishController(newEnglishDocument(now),()=>now);
  c.start();
  const attempt=c.document.course.activeSession!;
  attempt.blockIndex=5;
  assert.equal(attempt.lesson.blocks[attempt.blockIndex].id,'speaking');
  const partial:SpeakingDialogue={pilot:true,turn:1,status:'continue',clearReplies:1,messages:[{role:'assistant',text:'What would you check?'}],feedback:'Name a specific signal.'};
  attempt.liveSpeaking=partial;
  assert.equal(c.view().canAdvance,false);
  const restored=new EnglishController(validateEnglishDocument(c.document),()=>now);
  assert.deepEqual(restored.view().attempt?.liveSpeaking,partial);
  restored.acceptSpeakingDialogue({...partial,turn:2,clearReplies:2,status:'ready'});
  assert.equal(restored.view().canAdvance,true);
  restored.dispatch({type:'advance'});
  assert.equal(restored.view().lesson.blocks[restored.view().attempt!.blockIndex].id,'writing');
});

test('Restarting Speaking reserves fresh reply keys and preserves credit across reloads and optional retries',()=>{
  const now=new Date('2026-11-20T19:00:00+02:00');
  const c=new EnglishController(newEnglishDocument(now),()=>now);
  c.start();
  const s=c.document.course.activeSession!;
  s.blockIndex=5;
  const partial:SpeakingDialogue={pilot:true,turn:1,status:'continue',clearReplies:1,messages:[{role:'assistant',text:'What would you check?'}],feedback:'Name a signal.'};
  const ready:SpeakingDialogue={...partial,turn:2,clearReplies:2,status:'ready',feedback:'First dialogue complete.'};
  assert.throws(()=>c.dispatch({type:'restart-speaking'}),/Complete the Speaking/);
  c.dispatch({type:'answer',key:'live-speaking-0',value:'My original reply.'});
  c.acceptSpeakingDialogue(partial);
  assert.throws(()=>c.dispatch({type:'restart-speaking'}),/Complete the Speaking/);
  assert.equal(c.view().canAdvance,false);
  c.acceptSpeakingDialogue(ready);
  const original=speakingBrief(s.lesson).opening;
  c.dispatch({type:'restart-speaking'});
  assert.equal(s.liveSpeaking,undefined);
  assert.deepEqual(creditedSpeaking(s),ready);
  assert.equal(speakingBrief(s.lesson).opening,original);
  assert.equal(c.view().canAdvance,true);
  const key=dialogueKey(s.liveSpeaking,s.speakingTurnOffset);
  assert.equal(key,'live-speaking-3');
  assert.equal(s.answers[key],undefined);
  c.dispatch({type:'answer',key,value:'A different reply.'});
  c.acceptSpeakingDialogue(partial);
  const reloaded=new EnglishController(validateEnglishDocument(structuredClone(c.document)),()=>now);
  const retry=reloaded.view().attempt!;
  assert.equal(retry.answers['live-speaking-0'],'My original reply.');
  assert.equal(retry.answers[key],'A different reply.');
  assert.deepEqual(retry.liveSpeaking,partial);
  assert.deepEqual(creditedSpeaking(retry),ready);
  assert.equal(reloaded.view().canAdvance,true);
  reloaded.dispatch({type:'advance'});
  assert.equal(reloaded.view().attempt!.blockIndex,6);
  assert.throws(()=>reloaded.dispatch({type:'restart-speaking'}),/Complete the Speaking/);
  reloaded.dispatch({type:'previous'});
  reloaded.acceptSpeakingDialogue({...ready,status:'wrapped',feedback:'Second dialogue complete.'});
  reloaded.dispatch({type:'restart-speaking'});
  assert.equal(reloaded.view().attempt!.completedSpeaking?.feedback,'Second dialogue complete.');
  assert.equal(reloaded.view().attempt!.speakingTurnOffset,6);
  reloaded.dispatch({type:'advance'});
  assert.equal(reloaded.view().attempt!.blockIndex,6);
});

test('A reminder channel and a plain before-and-after count end the dialogue without another metric question',async()=>{
  const lesson=structuredClone(Course.getLesson('daily-004') as EnglishLesson);
  delete lesson.connectedPilot;
  const config={};
  let sent:any;
  const ai={config:()=>config,requestConfig:()=>config,chain:(work:any)=>work('openai',config),generate:async(_id:string,prompt:any)=>{
    sent=JSON.parse(prompt.user);
    assert.match(prompt.system,/A count or a rate is fine/);
    return {status:'continue',reply:'What exact attendance measure would you check?',feedback:'You chose a reminder and a comparison.',
      hint:'Think about who showed up.',recap:{verification:'how many patients came before and after'},
      review:{scores:{relevance:4,clarity:3,language:3},reason:'A clear comparison.',corrections:[]}};
  }};
  const old:SpeakingDialogue={turn:1,status:'continue',clearReplies:1,recap:{action:'test SMS reminders'},
    messages:[{role:'assistant',text:'What would you count?'}],feedback:'You picked SMS.'};
  const next=await speakWithLuna(ai,lesson,'I would compare how many patients came before and after.',old);
  assert.equal(sent.recap.action,'test SMS reminders');
  assert.equal(next.status,'ready');
  assert.doesNotMatch(next.messages.at(-1)!.text,/attendance measure/);
  assert.ok(isSpeakingDialogue(next));
});

test('An unfinished conversation stops after four replies and an existing loop can be closed without an API request',async()=>{
  const controller=new EnglishController(newEnglishDocument());controller.start();
  const attempt=controller.document.course.activeSession!;attempt.blockIndex=5;
  delete attempt.lesson.connectedPilot;
  const config={};
  let sent:any;
  const ai={config:()=>config,requestConfig:()=>config,chain:(work:any)=>work('openai',config),generate:async(_id:string,prompt:any)=>{
    sent=JSON.parse(prompt.user);
    return {status:'clarify',reply:'Can you clarify?',feedback:'Work on one concrete detail.',
      hint:'Name one thing to check.',review:{scores:{relevance:1,clarity:1,language:2},reason:'The idea needs more detail.',corrections:[]}};
  }};
  assert.throws(()=>controller.dispatch({type:'finish-speaking'}),/few Speaking/);
  const long='I was trying to explain the next step. '.repeat(36).trim();
  for(let index=0;index<4;index++){
    const next=await speakWithLuna(ai,attempt.lesson,long,attempt.liveSpeaking);
    controller.acceptSpeakingDialogue(next);
    assert.equal(sent.reply,long);
  }
  assert.equal(sent.finalReply,true);
  assert.equal(attempt.liveSpeaking?.status,'wrapped');
  assert.equal(attempt.liveSpeaking?.clearReplies,0);
  assert.equal(controller.view().canAdvance,true);
  assert.ok(isSpeakingDialogue(attempt.liveSpeaking));
  await assert.rejects(()=>speakWithLuna(ai,attempt.lesson,long,attempt.liveSpeaking),/complete/);

  const saved:SpeakingDialogue={turn:11,status:'continue',clearReplies:11,
    messages:[{role:'assistant',text:'What exact attendance measure would you check?'}],feedback:'You chose SMS.'};
  attempt.liveSpeaking=saved;
  const reopened=new EnglishController(validateEnglishDocument(controller.document));
  const html=renderLiveSpeaking(reopened.view(),'');
  assert.match(html,/Finish Speaking/);
  assert.doesNotMatch(html,/Send reply/);
  reopened.dispatch({type:'finish-speaking'});
  assert.deepEqual(reopened.view().attempt?.liveSpeaking,{...saved,status:'wrapped'});
  assert.equal(reopened.view().canAdvance,true);
  reopened.dispatch({type:'advance'});
  assert.equal(reopened.view().lesson.blocks[reopened.view().attempt!.blockIndex].id,'writing');
});


test('Clarifying the checkout phone number twice keeps the question open',async()=>{
  const module=await import('../src/modules/english/vendor/course');
  const lesson=module.getLesson('daily-007');
  const requests:any[]=[];
  const ai={
    config:()=>({}),
    requestConfig:()=>({}),
    chain:(run:any)=>run('fixture',{models:{fixture:'test'}}),
    generate:(_provider:string,prompt:any)=>{
      requests.push(JSON.parse(prompt.user));
      return {status:'clarify',asksForContext:true,reply:'The store needs a number for late pickups so staff can call if an order is delayed.'};
    },
  };
  assert.ok(asksForSpeakingClarification('Why do we need their phone number?'));
  let state=await speakWithLuna(ai,lesson,'Why do we need their phone number?');
  state=await speakWithLuna(ai,lesson,'А чому це важливо?',state);
  assert.equal(state.answerReplies,0);
  assert.equal(state.status,'clarify');
  assert.match(state.messages.at(-1)!.text,/late pickups/);
  assert.match(requests[1].case.facts,/does not know why/);
  assert.ok(requests[1].recent.some((turn:any)=>/phone number/.test(turn.text)));
});

test('Every connected Speaking case carries its own visible follow-up into the dialogue', async()=>{
  const questions=new Set<string>();
  for(const lesson of Course.lessons as EnglishLesson[]){
    const brief=speakingBrief(lesson);
    assert.ok('followUp' in brief&&brief.followUp,lesson.id);
    assert.equal(brief.facts,lesson.speaking.scenario?.context,lesson.id);
    assert.deepEqual([brief.opening,brief.followUp],lesson.speaking.scenario?.pointsToCover,lesson.id);
    for(const question of [brief.opening,brief.followUp]){
      assert.ok(!questions.has(question),lesson.id);
      questions.add(question);
    }
    const first=await speakWithLuna(null,lesson,'I would test the suggested change.',undefined,true);
    assert.equal(first.messages.at(-1)?.text,brief.followUp,lesson.id);
  }
  assert.equal(questions.size,168);
});

test('Repeated requests for context stay visible and do not consume the Speaking budget',async()=>{
  const c=new EnglishController(newEnglishDocument());c.start();
  const attempt=c.document.course.activeSession!;
  const lesson=structuredClone(Course.getLesson('daily-007') as EnglishLesson);
  attempt.lesson=lesson;attempt.lessonId=lesson.id;attempt.blockIndex=5;
  const sent:any[]=[];
  let response:any={status:'continue',reply:'Which part of checkout would you track?'};
  const ai={config:()=>({}),requestConfig:()=>({}),chain:(run:any)=>run('test',{}),
    generate:(_provider:string,prompt:any)=>{sent.push(JSON.parse(prompt.user));return response;}};
  const send=async(text:string)=>c.acceptSpeakingDialogue(await speakWithLuna(ai,lesson,text,attempt.liveSpeaking));
  await send('I would ask only for late pickups.');
  response={status:'ready',reply:'Thanks for your feedback.',feedback:'Speaking is over.'};
  for(const text of ['А яка різниця?', 'Can you please explain why?', 'Я не поняв як це працює', 'I don’t get it.']){
    await send(text);
    assert.equal(sent.at(-1).learnerAsksForContext,true,text);
    assert.equal(sent.at(-1).finalReply,false,text);
    assert.equal(attempt.liveSpeaking?.status,'clarify');
    assert.equal(attempt.liveSpeaking?.answerReplies,1);
    assert.equal(c.view().canAdvance,false);
  }
  response={status:'clarify',reply:'Staff can call if a late order is delayed.',asksForContext:true};
  await send('What is the problem with the number?');
  const html=renderLiveSpeaking(c.view(),'');
  assert.match(html,/Clarification · no attempt used/);
  assert.match(html,/Staff can call if a late order is delayed/);
  assert.match(html,/Which part of checkout would you track/);
  assert.match(html,/Send reply/);
  assert.doesNotMatch(html,/Finish Speaking|Thanks for your feedback|Speaking is over/);
  response={status:'ready',reply:'You explained how to compare completion rates.'};
  await send('I would compare the number of shoppers who finish checkout.');
  assert.equal(attempt.liveSpeaking?.answerReplies,2);
  assert.equal(c.view().canAdvance,true);
});
