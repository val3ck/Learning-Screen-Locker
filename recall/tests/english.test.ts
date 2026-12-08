import {speakWithLuna} from '../electron/english-dialogue';
import {isSpeakingDialogue} from '../src/modules/english/dialogue';
import {renderAIBlock} from '../src/modules/english/ai-view';
import {renderEnglishScreen} from '../src/modules/english/lesson-view';
import {englishStudyTime} from '../src/core/study-statistics';
import * as Learning from '../src/modules/english/vendor/learning';
import P from '../integration/english-ai-prompts.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EnglishController,newEnglishDocument,validateEnglishDocument,importEnglishCourse,ENGLISH_TARGET_MS} from '../src/modules/english/controller';
import * as Course from '../src/modules/english/vendor/course';
import {FocusClock} from '../src/core/learning';
import {kyivDayKey} from '../src/core/calendar';
import {eveningSchedule,tickEvening,snoozeEvening} from '../src/core/evening';
import {hasFinishedToday} from '../src/core/scheduler';
import type {SessionRecord} from '../src/core/contracts';
import type {EnglishLesson,EnglishPractice} from '../src/modules/english/types';
const at=(hour=19,minute=0)=>new Date(Date.UTC(2026,10,14,hour-2,minute));
function fixture(){let date=at();const c=new EnglishController(newEnglishDocument(date),()=>new Date(date));c.start();return {c,nextDay(){date=new Date(date.getTime()+86400000);}};}
function answer(c:EnglishController,key:string,value:string){c.dispatch({type:'answer',key,value});}
function self(c:EnglishController,key:string){c.dispatch({type:'self',key,flag:true});}
function assess(c:EnglishController,area:string){const s=c.document.course.activeSession!,b=P.context(s.lesson,area,c.assessmentBundle(area).answers),raw={answers:b.answers.map((a:any)=>({key:a.key,relevance:'on_task',scores:{task:3,grammar:3,vocabulary:3,clarity:3,coherence:3},summary:'Test estimate.',strengths:[],corrections:[],nextStep:'Give another reason.'}))},assessment:any={...P.validateGrade(raw,b),provider:'mock',model:'test'};assessment.answers=assessment.answers.map((row:any)=>({...row,systemPrompt:'Mock system prompt used by the test grader.'}));c.acceptAI(assessment);}

function completeLesson(c:EnglishController){
  let v=c.view();for(let i=0;i<v.attempt!.reviews.length;i++)answer(c,'review-'+i,'I explain this idea using a situation from my own work.');assess(c,'review');c.dispatch({type:'advance'});
  for(const [i,word]of v.lesson.vocabulary.entries())answer(c,'vocab-'+i,word.example);assess(c,'vocabulary');c.dispatch({type:'advance'});
  if(v.lesson.reading.version===2){
    for(const step of v.lesson.reading.steps??[])answer(c,step.answerKey,step.requiredFacts?.join(' ')||step.text);
  }else{
    for(const [i,q] of v.lesson.reading.questions.entries()){
      answer(c,'reading-'+i,String(q.correct));c.dispatch({type:'check',key:'reading-'+i});
    }
    answer(c,'retell','I would explain the problem and its proposed change.');
  }
  assess(c,'reading');c.dispatch({type:'advance'});
  c.dispatch({type:'audio-unavailable'});
  for(const [i,q] of v.lesson.listening.questions.entries())answer(c,'listening-'+i,q.options[q.correct]);
  assess(c,'listening');
  assess(c,'listening');
  c.dispatch({type:'advance'});
  c.dispatch({type:'skip-break'});for(const [i,q]of v.lesson.grammar.exercises.entries()){answer(c,'grammar-'+i,String(q.correct));c.dispatch({type:'check',key:'grammar-'+i});}c.dispatch({type:'advance'});
  for(const key of ['monologue','turn-0','turn-1','turn-2','retry'])answer(c,key,'My view is that understanding the users helps us choose a useful next step.');assess(c,'speaking');c.dispatch({type:'advance'});
  answer(c,'writing','I prefer a clear explanation of the user problem because it gives the work a purpose.');assess(c,'writing');c.dispatch({type:'advance'});
  assert.equal(c.view().canCompleteLesson,true);c.dispatch({type:'complete-lesson'});
}
function credit(c:EnglishController,ms:number,active=true){for(let left=ms;left>0;left-=5000)c.tick(Math.min(left,5000),{active});}
test('English: усі 84 уроки проходять контролер і закріплення без SQL або API',()=>{
  assert.equal(Course.lessons.length,84);
   for(const lesson of Course.lessons as unknown as EnglishLesson[]){const {c}=fixture();const s=c.document.course.activeSession!;s.lesson=structuredClone(lesson);s.lessonId=s.lesson.id;s.readingStepId=s.lesson.reading.steps?.[0]?.id;c.snapshot()!.payload.lessonId=s.lessonId;
     const hydrated=new EnglishController(c.document,()=>at());completeLesson(hydrated);assert.equal(hydrated.document.course.sessions.length,1);assert.equal(hydrated.document.course.xp,100);assert.equal(hydrated.snapshot()!.payload.phase,'reinforcement');assert.equal(hydrated.document.course.sessions[0].listeningUnavailable,true);
     const journal=hydrated.document.course.gradeJournal.entries,aiAreas=new Set(journal.filter(entry=>entry.source==='ai').map(entry=>entry.block)),localAreas=new Set(journal.filter(entry=>entry.source==='local').map(entry=>entry.block));
     for(const area of ['review','vocabulary','reading','listening','speaking','writing'])assert.ok(aiAreas.has(area),`${lesson.id} missing AI ${area} journal records`);
     assert.ok(localAreas.has('grammar'),lesson.id+' missing local grammar journal records');
    hydrated.finish('completed');assert.equal(hydrated.snapshot()!.status,'completed');validateEnglishDocument(hydrated.document);
  }
});
test('Listening opens detail cards only after the saved gist earns 3/4 for understanding',()=>{
  const {c}=fixture();
  const session=c.document.course.activeSession!;
  session.blockIndex=3;
  assert.throws(()=>c.assessmentBundle('listening'),/Listen to the dialogue/);
  c.dispatch({type:'listen-complete'});
  answer(c,'listening-0','They find a problem and make plan.');
  for(const task of session.lesson.listening.questions.slice(1))assert.ok(task.requiredFacts?.[0]);
  function gradeGist(task:number){
    const bundle=P.context(session.lesson,'listening',c.assessmentBundle('listening').answers);
    assert.deepEqual(bundle.answers.map((a:any)=>a.key),['listening-0']);
    const assessment={...P.validateGrade({answers:[{
      key:'listening-0',relevance:'on_task',scores:{task,grammar:0,vocabulary:1,clarity:1,coherence:1},
      summary:'Feedback on the main idea.',nextStep:'Review the decision.',strengths:[],corrections:[]
    }]},bundle),provider:'mock',model:'test'};
    assert.ok(assessment.score<50);
    assert.equal(assessment.passed,task>=3);
    c.acceptAI(assessment);
  }
  gradeGist(2);
  assert.equal(Learning.listeningGistPassed(session),false);
  gradeGist(3);
  assert.equal(Learning.listeningGistPassed(session),true);
  assert.equal(c.view().canAdvance,false);
  const restored=new EnglishController(c.document,()=>at());
  assert.equal(Learning.listeningGistPassed(restored.document.course.activeSession!),true);
  for(let i=1;i<session.lesson.listening.questions.length;i++)answer(c,'listening-'+i,'A specific detail from the dialogue.');
  assert.equal(c.assessmentBundle('listening').answers.length,4);
  answer(c,'listening-0','Edited summary.');
  assert.equal(Learning.listeningGistPassed(session),false);
  assert.equal(c.assessmentBundle('listening').answers.length,1);
  assert.equal(session.answers['listening-1'],'A specific detail from the dialogue.');
});
test('Connected stories keep the saved version of active Listening even before playback',()=>{
  for(const listened of [false,true]){
    const {c}=fixture();
    const session=c.document.course.activeSession!;
    session.lesson.version='2.2.0';
    delete session.lesson.connectedPilot;
    delete session.lesson.listening.version;
    session.lesson.listening.dialogue=[{speaker:'Old',text:'Saved legacy dialogue.'}];
    session.listens=listened?1:0;
    session.answers['reading-0']='Saved reading draft.';
    const restored=new EnglishController(c.document,()=>at()).document.course.activeSession!;
    assert.equal(restored.answers['reading-0'],'Saved reading draft.');
    assert.equal(restored.lesson.listening.version,undefined);
    assert.equal(restored.lesson.listening.dialogue[0].text,'Saved legacy dialogue.');
    assert.equal(restored.lesson.connectedPilot,undefined);
  }
});
test('Saved Tasks and blockers questions stay within what its original dialogue says',()=>{
  const {c}=fixture();
  const session=c.document.course.activeSession!;
  session.lesson=structuredClone(Course.lessons[4]) as unknown as EnglishLesson;
  session.lessonId=session.lesson.id;
  session.readingStepId=session.lesson.reading.steps?.[0]?.id;
  c.snapshot()!.payload.lessonId=session.lessonId;
  session.blockIndex=3;
  session.listens=1;
  const listening=session.lesson.listening;
  delete listening.version;
  listening.questions=listening.questions.slice(1);
  listening.dialogue=[
    {speaker:'Developer',text:'There was a clear mismatch between what our local setup assumed about access and what actually happens during peak clinic hours.'},
    {speaker:'Developer',text:'We updated our tasks and blockers workflow.'},
  ];
  listening.questions[0].targetForm='Explain the precise root cause.';
  const draft='Access worked differently at peak times, and that slowed down booking.';
  answer(c,'listening-0',draft);
  answer(c,'listening-1','They updated the workflow.');
  answer(c,'listening-2','Monitor production. One fix cannot cover every case.');
  assess(c,'listening');
  const priorAssessment=JSON.stringify(session.aiAssessments);
  const restored=new EnglishController(c.document,()=>at());
  const saved=restored.document.course.activeSession!;
  assert.deepEqual(saved.lesson.listening.dialogue,listening.dialogue);
  assert.equal(JSON.stringify(saved.aiAssessments),priorAssessment);
  assert.equal(saved.answers['listening-0'],draft);
  assert.equal(saved.lesson.listening.questions[0].targetForm,undefined);
  assert.match(saved.lesson.listening.questions[0].hint!,/turns 4–6/);
  const bundle=P.context(saved.lesson,'listening',restored.assessmentBundle('listening').answers);
  assert.equal(bundle.listeningFormat,'transcript-only');
  assert.equal(bundle.conceptBrief,undefined);
  assert.equal(bundle.answers[0].requiredFacts.length,2);
  assert.match(P.gradePrompt(bundle).system,/Never require those details, exact keywords/);
  assert.deepEqual(new EnglishController(restored.document,()=>at()).document.course.activeSession,saved);
});
function pilotFixture(){
  const {c,nextDay}=fixture(),session=c.document.course.activeSession!;
  session.lesson=structuredClone(Course.getLesson('daily-006')) as EnglishLesson;
  session.lessonId=session.lesson.id;
  session.readingStepId=session.lesson.reading.steps?.[0]?.id;
  c.snapshot()!.payload.lessonId=session.lessonId;
  return {c,session,nextDay};
}

test('A connected lesson queues its own new transfer situation for the following lesson',()=>{
  const {c,session,nextDay}=pilotFixture();
  assert.equal(Course.lessons.filter((lesson:any)=>lesson.connectedPilot?.kind==='workplace-story').length,84);
  assert.equal(session.lesson.type,'simulation');
  assert.match(session.lesson.reading.text,/cannot create an appointment/);
  assert.match(session.lesson.listening.dialogue[0].text,/returned 200/);
  assert.match(session.lesson.grammar.exercises[0].targetForm!,/might/);
  assert.match(session.lesson.connectedPilot!.goal,/what you would ask them to compare/);
  completeLesson(c);
  assert.equal(c.document.course.sessions.length,1);
  assert.equal(c.document.course.sessions[0].lessonId,'daily-006');
  c.finish('completed');
  nextDay();
  const legacy='2026-11-01';
  const review=c.document.course.reviews['story-transfer-daily-006'];
  for(let i=0;i<10;i++)c.document.course.reviews['old-'+i]={...review,id:'old-'+i,kind:'coaching',prompt:'Explain old example '+i,unresolved:true,dueDay:legacy,lastDay:legacy};
  c.start('daily');
  const fresh=c.document.course.activeSession!;
  assert.equal(fresh.lessonId,'daily-001');
  assert.equal(fresh.reviews[0].id,'story-transfer-daily-006');
  assert.match(fresh.reviews[0].prompt,/export might be refused/);
  assert.match(fresh.reviews[0].context!,/support dashboard/);
  assert.equal((fresh.reviews[0] as any).sourceReference,undefined);
});

test('Only distinct low gist results reveal the pilot clue; a fresh summary earns 3/4 independently of grammar',()=>{
  const {c,session}=pilotFixture();
  const issue='The servers are down.';
  session.blockIndex=3;
  c.dispatch({type:'listen-complete'});
  assert.throws(()=>c.dispatch({type:'pilot-listening-help'}),/unavailable/);
  function grade(task:number){
    const bundle=P.context(session.lesson,'listening',c.assessmentBundle('listening').answers);
    assert.equal(bundle.answers.length,1);
    c.acceptAI({...P.validateGrade({answers:[{
      key:'listening-0',relevance:'on_task',scores:{task,grammar:0,vocabulary:1,clarity:1,coherence:1},
      summary:'Review the speakers’ decision.',nextStep:'Listen again.',strengths:[],corrections:[],
    }]},bundle),provider:'fixture',model:'test'});
  }
  answer(c,'listening-0',issue);
  // Constructing a request that fails at the provider leaves the draft and count intact.
  c.assessmentBundle('listening');
  assert.equal(session.answers['listening-0'],issue);
  assert.equal(Boolean(session.pilotListening),false);
  grade(2);
  answer(c,'listening-0','THE SERVERS ARE DOWN!');
  grade(2);
  assert.equal(session.pilotListening?.failedDrafts.length,1);
  answer(c,'listening-0','The service crashed after the update.');
  grade(2);
  assert.equal(session.pilotListening?.helpOpen,true);
  assert.match(renderAIBlock(c.view(),''),/Try on my own/);
  assert.doesNotMatch(renderAIBlock(c.view(),''),/data-en-answer="listening-1"/);
  assert.throws(()=>c.assessmentBundle('listening'),/Close the clue/);
  const restored=new EnglishController(c.document,()=>at());
  assert.equal(restored.document.course.activeSession!.pilotListening?.helpOpen,true);
  c.dispatch({type:'pilot-listening-retry'});
  assert.throws(()=>c.assessmentBundle('listening'),/fresh summary/);
  assert.doesNotMatch(renderAIBlock(c.view(),''),/Try on my own/);
  answer(c,'listening-0','The test booking was refused. They will check what the account can do.');
  grade(3);
  assert.equal(Learning.listeningGistPassed(session),true);
  assert.match(renderAIBlock(c.view(),''),/data-en-answer="listening-1"/);
  assert.equal(c.view().canAdvance,false);
});

test('A started lesson six keeps its stored content even when its old Listening was untouched',()=>{
  const {c,session}=pilotFixture();
  delete session.lesson.connectedPilot;
  delete session.lesson.listening.version;
  session.lesson.listening.dialogue=[{speaker:'Developer',text:'An earlier saved dialogue.'}];
  answer(c,'reading-0','Saved response.');
  const reopened=new EnglishController(c.document,()=>at()).document.course.activeSession!;
  assert.equal(reopened.lesson.connectedPilot,undefined);
  assert.equal(reopened.lesson.listening.dialogue[0].text,'An earlier saved dialogue.');
  assert.equal(reopened.answers['reading-0'],'Saved response.');
});

test('The pilot asks one follow-up and closes after the second reply, including when clarification was needed',async()=>{
  for(const good of [true,false]){
    const {c,session}=pilotFixture();
    session.blockIndex=5;
    const prompts:any[]=[];
    const ai={
      config:()=>({}),
      requestConfig:()=>({}),
      chain:(run:any)=>run('fixture',{models:{fixture:'test'}}),
      generate:(_provider:string,prompt:any)=>{
        prompts.push(prompt);
        return {status:prompts.length===1?(good?'continue':'clarify'):(good?'ready':'continue'),
          reply:'What would you ask the service owner to check?',feedback:'You have feedback on this handover.',hint:'Give one next check.',
          review:{scores:{relevance:3,clarity:3,language:2},reason:'The request is understandable.',corrections:[]},
        };
      },
    };
    for(const text of ['The test account could not book.','I would ask the owner to check permissions.']){
      const next=await speakWithLuna(ai,session.lesson,text,session.liveSpeaking);
      assert.ok(isSpeakingDialogue(next));
      c.acceptSpeakingDialogue(next);
    }
    assert.equal(JSON.parse(prompts[0].user).finalReply,false);
    assert.equal(JSON.parse(prompts[1].user).finalReply,true);
    assert.equal(session.liveSpeaking?.turn,2);
    assert.equal(session.liveSpeaking?.status,good?'ready':'wrapped');
    assert.doesNotMatch(session.liveSpeaking!.messages.at(-1)!.text,/\?/);
    assert.equal(c.view().canAdvance,true);
  }
});
test('English: own answers require AI assessment; self-report cannot bypass it',()=>{const {c}=fixture();c.document.course.activeSession!.blockIndex=6;answer(c,'writing','My own reasoned opinion.');assert.throws(()=>c.dispatch({type:'advance'}));assert.throws(()=>self(c,'writing-check-0'));assess(c,'writing');assert.equal(c.view().canAdvance,true);answer(c,'writing','Edited opinion.');assert.equal(c.view().canAdvance,false);});

test('English: at most three short reviews, even if the last crosses 55 minutes',()=>{
  const {c}=fixture();credit(c,35*60000);completeLesson(c);
  credit(c,10*60000,false);assert.equal(c.day().activeMs,35*60000);
  credit(c,20*60000);assert.equal(c.snapshot()!.status,'active');
  const ids=new Set();
  for(let i=0;i<3;i++){
    const p=c.snapshot()!.payload.practice!;ids.add(p.id);
    c.dispatch({type:'answer',key:'practice',value:p.kind==='choice'?String(p.correct):p.answer});
    c.dispatch({type:'check',key:'practice'});c.dispatch({type:'practice-next'});
  }
  assert.equal(ids.size,3);assert.equal(c.snapshot()!.status,'completed');assert.equal(c.day().fulfilled,true);
  assert.equal(c.document.course.xp,100);assert.equal(c.snapshot()!.payload.practice,null);
  const paused=fixture().c;paused.snapshot()!.payload.phase='break';paused.snapshot()!.payload.breakRemainingMs=300000;credit(paused,300000);assert.equal(paused.day().activeMs,0);assert.equal(paused.snapshot()!.payload.phase,'lesson');
});
test('English: a passing grade at the time limit stays visible until Finish for today',()=>{
  const first=fixture();answer(first.c,'review-0','Saved answer');credit(first.c,15*60000-1);assert.throws(()=>first.c.finish('surrendered'));credit(first.c,1);first.c.finish('surrendered');assert.equal(first.c.day().dismissed,true);first.nextDay();first.c.start();assert.equal(first.c.day().activeMs,0);assert.equal(first.c.view().attempt!.answers['review-0'],'Saved answer');
  let now=at();const c=new EnglishController(newEnglishDocument(now),()=>now,()=>25);
  c.start();
  for(let i=0;i<c.view().attempt!.reviews.length;i++)answer(c,'review-'+i,'I use this idea in a situation at work.');
  assess(c,'review');c.dispatch({type:'advance'});
  for(const [i,word] of c.view().lesson.vocabulary.entries())answer(c,'vocab-'+i,word.example);
  credit(c,25*60000);assert.equal(c.snapshot()!.payload.overtimeBlock,1);
  assert.throws(()=>c.dispatch({type:'select-block',value:'2'}));
  assess(c,'vocabulary');
  credit(c,60000);
  assert.equal(c.snapshot()!.status,'active');assert.equal(c.view().attempt!.blockIndex,1);
  assert.equal(c.view().canFinish,true);assert.equal(c.view().canAdvance,true);
  const screen=renderEnglishScreen(c.view(),'',new Map());
  assert.match(screen,/25:00 \/ 25:00/);
  assert.match(screen,/Test estimate\.[\s\S]*data-en-action="save-and-exit"[^>]*>Finish for today/);
  assert.doesNotMatch(screen,/data-en-action="advance"/);
  assert.throws(()=>c.dispatch({type:'advance'}),/Finish for today/);
  c.dispatch({type:'save-and-exit'});
  assert.equal(c.snapshot()!.status,'partial');assert.equal(c.day().fulfilled,true);
  assert.equal(c.view().attempt!.blockIndex,2);
  now=new Date(now.getTime()+86400000);c.start('daily');
  assert.equal(c.view().attempt!.blockIndex,2);assert.equal(c.day().activeMs,0);
  assert.equal(c.view().attempt!.answers['vocab-0'],c.view().lesson.vocabulary[0].example);
});
test('English: an already checked block stays on screen at the limit and completed reinforcement can finish early',()=>{
  const {c}=fixture();
  for(let i=0;i<c.view().attempt!.reviews.length;i++)answer(c,'review-'+i,'I use this idea in a situation at work.');
  assess(c,'review');credit(c,ENGLISH_TARGET_MS);
  assert.equal(c.snapshot()!.status,'active');assert.equal(c.view().attempt!.blockIndex,0);
  c.dispatch({type:'save-and-exit'});
  assert.equal(c.snapshot()!.status,'partial');assert.equal(c.view().attempt!.blockIndex,1);
  const early=fixture().c;completeLesson(early);early.dispatch({type:'save-and-exit'});
  assert.equal(early.snapshot()!.status,'completed');assert.equal(early.day().fulfilled,true);
});
test('English: resuming an older attempt parks the course bookmark and preserves both drafts',()=>{
  const {c}=fixture(),original=c.view().attempt!;
  answer(c,'review-0','This stays in lesson one.');
  c.pause();(c as any).engine.advanceByRequest();c.snapshot()!.endedAt=at().toISOString();c.start();
  const next=c.view().attempt!;assert.notEqual(next.lessonId,original.lessonId);
  answer(c,'review-0','This stays in lesson two.');c.pause();c.startSavedLesson(original.lessonId,'practice');
  assert.equal(c.view().attempt!.id,original.id);assert.equal(c.view().attempt!.answers['review-0'],'This stays in lesson one.');
  answer(c,'review-0','New draft for lesson one.');
  assert.throws(()=>c.dispatch({type:'save-and-exit'}),/15 active minutes/);
  credit(c,15*60000);c.dispatch({type:'save-and-exit'});
  assert.equal(c.view().attempt!.id,next.id);assert.equal(c.view().attempt!.answers['review-0'],'This stays in lesson two.');
  const restored=new EnglishController(validateEnglishDocument(c.document),()=>at());
  assert.equal(restored.view().savedWork?.find(a=>a.id===original.id)?.answers['review-0'],'New draft for lesson one.');
});
test('English: календар Києва 05:00 і монотонний годинник не зараховують сон',()=>{
  assert.equal(kyivDayKey(new Date('2026-11-15T02:59:00Z')),'2026-11-14');assert.equal(kyivDayKey(new Date('2026-11-15T03:00:00Z')),'2026-11-15');
  const clock=new FocusClock();assert.equal(clock.sample(1000,true),0);assert.equal(clock.sample(2000,true),1000);assert.equal(clock.sample(9999999,true),0);assert.equal(clock.sample(10000999,false),0);assert.equal(clock.sample(10001999,true),1000);
});
test('English: о 05:00 поточна сесія завершується частково, без нової примусової години',()=>{
  let now=new Date('2026-11-15T02:59:00Z');const c=new EnglishController(newEnglishDocument(now),()=>new Date(now));c.start();credit(c,30000);now=new Date('2026-11-15T03:00:00Z');c.tick(1000,{active:true});assert.equal(c.snapshot()!.status,'partial');assert.equal(c.document.days['2026-11-14'].activeMs,30000);assert.equal(c.day().activeMs,0);assert.equal(c.document.course.activeSession!.paused,true);
});
test('English: запрошення о 19:00, 30 хв відкладення, після 23:00 автоматичного старту немає',()=>{
  const input={active:true,busy:false,enabledAfterDay:'2026-11-13',done:false,warningVisible:false};let state=eveningSchedule(at(18,59));
  assert.equal(tickEvening(state,{...input,now:at(18,59)}).action,'none');let result=tickEvening(state,{...input,now:at(19)});assert.equal(result.action,'warn');state=result.state;
  for(let i=1;i<=120;i++){result=tickEvening(state,{...input,now:new Date(at(19).getTime()+i*1000),warningVisible:true});state=result.state;}assert.equal(result.action,'start');
  state=snoozeEvening(eveningSchedule(at(22,50)),at(22,50));result=tickEvening(state,{...input,now:at(23,20)});assert.equal(result.action,'warn');assert.equal(result.optional,true);state=result.state;
  for(let i=1;i<150;i++){result=tickEvening(state,{...input,now:new Date(at(23,20).getTime()+i*1000),warningVisible:true});state=result.state;assert.notEqual(result.action,'start');}
  assert.equal(tickEvening(eveningSchedule(at(19)),{...input,now:at(19),busy:true}).action,'none');assert.equal(tickEvening(eveningSchedule(at(19)),{...input,now:at(19),done:true}).action,'none');
});
test('English не скасовує SQL; однаковий день обліковується за moduleId',()=>{
  const now=new Date(2026,10,14,19),session={moduleId:'english',mode:'practice',outcome:'completed',dayKey:'2026-11-14',endedAt:now.toISOString()} as SessionRecord;
  assert.equal(hasFinishedToday([session],now,'postgresql'),false);assert.equal(hasFinishedToday([session],now,'english'),true);
});
test('English: імпорт активного уроку зараховує вже відпрацьований час цього дня',()=>{const {c}=fixture();credit(c,10*60000);const imported=importEnglishCourse({format:'english-daily-progress',state:c.document.course},at());assert.equal(imported.days[kyivDayKey(at())].activeMs,10*60000);assert.ok(imported.course.activeSession);});
test('English: останні символи на межі бюджету зберігаються без додаткового часу',()=>{const {c}=fixture();credit(c,ENGLISH_TARGET_MS);answer(c,'review-0','Last input before the summary.');assert.equal(c.document.course.activeSession!.answers['review-0'],'Last input before the summary.');assert.equal(c.day().activeMs,ENGLISH_TARGET_MS);assert.equal(c.document.course.sessions.length,0);});
test('English: старі слова не перетворюються на пройдені уроки або API-ключі',()=>{const doc=importEnglishCourse({xp:300,learnedWords:{old:{mastery:5}},apiKey:'must-not-copy'},at());assert.equal(doc.course.familiarWords.length,1);assert.equal(doc.course.sessions.length,0);assert.ok(!JSON.stringify(doc).includes('must-not-copy'));});

test('English extra practice inherits daily history, preserves a legacy draft and finishes when the deck ends',()=>{
 const {c}=fixture();completeLesson(c);
 const complete=(controller:EnglishController)=>{
  const p=controller.snapshot()!.payload.practice!;
  answer(controller,'practice',p.kind==='choice'?String(p.correct):p.answer);
  controller.dispatch({type:'check',key:'practice'});controller.dispatch({type:'practice-next'});
 };
 for(let i=0;i<3;i++)complete(c);
 const daily=c.snapshot()!;
 assert.equal(daily.status,'completed');assert.equal(daily.payload.practiceHistory?.length,3);
 c.startExtension();
 const extra=c.snapshot()!;
 assert.notEqual(extra.id,daily.id);
 extra.payload.practice!.presentationVersion=2;
 answer(c,'practice','A draft from before the update');
 c.pause();
 const reopened=new EnglishController(validateEnglishDocument(c.document),()=>at());
 reopened.startExtension();
 assert.equal(reopened.snapshot()!.payload.practice?.value,'A draft from before the update');
 for(let i=0;i<10&&reopened.snapshot()!.status==='active';i++)complete(reopened);
 const finished=reopened.snapshot()!;
 assert.equal(finished.status,'completed');
 assert.equal(finished.payload.practice,null);
 assert.equal(reopened.day().activeMs,c.day().activeMs);
 assert.equal(reopened.document.course.sessions.length,1);
 assert.equal(reopened.document.course.xp,c.document.course.xp);
 assert.equal(reopened.canExtend(),false);
 const context=(p:EnglishPractice)=>p.kind==='choice'?p.prompt.replace(/_{3,}/,()=>p.answer):p.answer;
 const contexts=[...daily.payload.practiceHistory!,...finished.payload.practiceHistory!].map(context);
 assert.equal(contexts.length,10);
 assert.equal(new Set(contexts).size,contexts.length);
 validateEnglishDocument(reopened.document);
});

test('English statistics count native run time once and keep standalone or older saved work',()=>{
  const {c}=fixture(),doc=c.document,run=c.snapshot()!,attempt=doc.course.activeSession!;
  const now=new Date(Date.parse(run.startedAt)+5_000);
  const later=new Date(now.getTime()+10_000).toISOString();
  c.tick(1_000,{active:true});
  assert.equal(englishStudyTime(doc,now),1_000);
  doc.runs.push({...run});
  assert.equal(englishStudyTime(doc,now),1_000);
  attempt.activeMs=1_200;
  doc.course.sessions.push({...attempt,id:'earlier-import',startedAt:new Date(+now-10_000).toISOString(),endedAt:new Date(+now-8_000).toISOString(),activeMs:800});
  doc.parkedAttempts=[{...attempt,id:'standalone',startedAt:later,endedAt:new Date(Date.parse(later)+5_000).toISOString(),activeMs:2_000}];
  assert.equal(englishStudyTime(doc,now),4_000);
});
