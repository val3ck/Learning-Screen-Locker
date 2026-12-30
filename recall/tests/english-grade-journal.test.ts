import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import AI from '../integration/english-ai.cjs';
import {EnglishHost} from '../electron/english-host';
import {EnglishAssessmentJournal} from '../electron/english-assessment-journal';
import {EnglishController,newEnglishDocument,validateEnglishDocument} from '../src/modules/english/controller';
import * as Course from '../src/modules/english/vendor/course';
import P from '../integration/english-ai-prompts.cjs';
import {speakWithLuna} from '../electron/english-dialogue';
import Bridge from '../integration/english-bridge.cjs';
import {renderAIBlock} from '../src/modules/english/ai-view';

test('Reading shows one stable excerpt-question pair and restores its step and draft after reopening',()=>{
  const controller=new EnglishController(newEnglishDocument());
  controller.start();
  const attempt=controller.document.course.activeSession!;
  attempt.blockIndex=2;
  const first=attempt.lesson.reading.steps![0],second=attempt.lesson.reading.steps![1];
  let html=renderAIBlock(controller.view(),'');
  assert.match(html,/Reading · 1 of/);
  assert.ok(html.includes(first.text));
  assert.ok(!html.includes(second.text));
  assert.match(html,new RegExp(attempt.lesson.reading.questions[0].openPrompt!.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.doesNotMatch(html,/data-en-answer="reading-1"/);
  assert.throws(()=>controller.dispatch({type:'reading-next'}),/Answer this question/);
  controller.dispatch({type:'answer',key:first.answerKey,value:'The developer is missing test service access.'});
  controller.dispatch({type:'reading-next'});
  assert.equal(controller.view().attempt!.readingStepId,second.id);
  controller.dispatch({type:'answer',key:second.answerKey,value:'The general idea has a repeated cycle.'});

  const reopened=new EnglishController(validateEnglishDocument(controller.document));
  assert.equal(reopened.view().attempt!.readingStepId,second.id);
  assert.equal(reopened.view().attempt!.answers[first.answerKey],'The developer is missing test service access.');
  assert.equal(reopened.view().attempt!.answers[second.answerKey],'The general idea has a repeated cycle.');
});

test('Local grades are contextual, deduplicated, and survive reopening the saved English document',()=>{
  const controller=new EnglishController(newEnglishDocument(new Date('2026-11-28T19:00:00Z')));
  controller.start();
  const attempt=controller.document.course.activeSession!;
  attempt.blockIndex=4;
  const question=attempt.lesson.grammar.exercises[0];
  controller.dispatch({type:'answer',key:'grammar-0',value:String(question.correct)});
  controller.dispatch({type:'check',key:'grammar-0'});
  const first=controller.document.course.gradeJournal.entries[0];
  assert.equal(first.block,'grammar');
  assert.equal(first.task,question.openPrompt||question.prompt);
  assert.equal(first.checkedAnswer,question.options[question.correct]);
  assert.equal(first.result.correct,true);
  assert.equal(first.criterion,'multiple-choice-key');

  controller.dispatch({type:'check',key:'grammar-0'});
  assert.equal(controller.document.course.gradeJournal.entries.length,1,'a repeated click is the same check');
  const wrong=(question.correct+1)%question.options.length;
  controller.dispatch({type:'answer',key:'grammar-0',value:String(wrong)});
  controller.dispatch({type:'check',key:'grammar-0'});
  assert.equal(controller.document.course.gradeJournal.entries.length,2,'a changed answer is a separate check');

  const reopened=new EnglishController(validateEnglishDocument(controller.document));
  assert.equal(reopened.document.course.gradeJournal.entries.length,2);
  assert.deepEqual(reopened.document.course.gradeJournal.entries.map(entry=>entry.checkedAnswer),[
    question.options[question.correct],question.options[wrong],
  ]);

  const sameText=new EnglishController(newEnglishDocument());
  sameText.start();
  const answer='I would ask the teammate for one useful example.';
  sameText.dispatch({type:'answer',key:'review-0',value:answer});
  sameText.dispatch({type:'answer',key:'review-1',value:answer});
  sameText.dispatch({type:'check',key:'review-0'});
  sameText.dispatch({type:'check',key:'review-1'});
  const repeated=sameText.document.course.gradeJournal.entries;
  assert.equal(repeated.length,2,'identical text in two tasks is two distinct checks');
  assert.equal(repeated[0].checkedAnswer,repeated[1].checkedAnswer);
  assert.notEqual(repeated[0].taskId,repeated[1].taskId);
});

test('Accepted AI scores keep the task, checked draft, rubric, explanation, model and actual prompt without credentials',()=>{
  const controller=new EnglishController(newEnglishDocument());
  controller.start();
  const attempt=controller.document.course.activeSession!;
  attempt.blockIndex=6;
  const text='I prefer a clear project introduction because it explains the user problem.';
  controller.dispatch({type:'answer',key:'writing',value:text});
  const items=controller.assessmentBundle('writing').answers;
  const bundle=P.context(attempt.lesson,'writing',items);
  const raw={answers:bundle.answers.map((answer:any)=>({
    key:answer.key,relevance:'on_task',scores:{task:4,grammar:3,vocabulary:3,clarity:4,coherence:3},
    summary:'The response gives a clear reason.',strengths:['The reason is connected to the view.'],
    corrections:[],nextStep:'Add one concrete example.',
  }))};
  const assessment:any={...P.validateGrade(raw,bundle),provider:'mock-provider',model:'mock-model'};
  assessment.answers=assessment.answers.map((row:any)=>({...row,systemPrompt:'You assess the learner’s response against the exact task. Do not store credentials.'}));
  controller.acceptAI(assessment);

  const entry=controller.document.course.gradeJournal.entries[0];
  const acceptedRow=(controller.view().attempt as any).aiAssessments.writing.answers[0];
  assert.equal(acceptedRow.auditId,entry.id);
  const rendered=renderAIBlock(controller.view(),'');
  assert.ok(rendered.includes(`data-grade-audit="${entry.id}"`));
  assert.ok(rendered.includes('data-en-action="grade-second-review"'));
  assert.equal(entry.block,'writing');
  assert.equal(entry.task,items[0].task);
  assert.equal(entry.context,items[0].context);
  assert.equal(entry.checkedAnswer,text);
  assert.equal(entry.result.score,85);
  assert.equal(entry.rubric!.task,4);
  assert.match(entry.explanation.summary,/clear reason/);
  assert.equal((controller.view().attempt as any).aiAssessments.writing.answers[0].score,entry.result.score);
  assert.equal(entry.ai!.model,'mock-model');
  assert.match(controller.document.course.gradeJournal.prompts[entry.ai!.systemPromptId!],/exact task/);
  assert.doesNotMatch(JSON.stringify(controller.document.course.gradeJournal),/mock-api-key|Authorization:\s*Bearer/i);
  assert.equal((controller.view().attempt as any).aiAssessments.writing.answers[0].systemPrompt,undefined);
  const reopened=new EnglishController(validateEnglishDocument(controller.document));
  assert.equal((reopened.view().attempt as any).aiAssessments.writing.answers[0].auditId,entry.id);

  const cached=structuredClone(assessment);
  cached.cache={checked:0,reused:1,total:1};
  cached.answers=cached.answers.map((row:any)=>({...row,cached:true}));
  controller.acceptAI(cached);
  assert.equal(controller.document.course.gradeJournal.entries.length,1,'cached acceptance must not duplicate a check');
});

test('An Electron audit ID survives English acceptance, renderer output, journal lookup and both review actions',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'recall-grade-id-e2e-'));
  t.after(()=>{try{fs.rmSync(root,{recursive:true,force:true});}catch{}});
  const host=new EnglishHost(root),externalId='d4a7c813-3b9e-4f42-8a51-77ec23915ab6';
  host.start();
  host.action({type:'select-block',value:'6'});
  const text='The team should compare attendance before and after the reminder test.';
  host.action({type:'answer',key:'writing',value:text});
  const attempt=host.controller.document.course.activeSession!;
  const items=host.controller.assessmentBundle('writing').answers;
  const bundle=P.context(attempt.lesson,'writing',items);
  const raw={answers:bundle.answers.map((answer:any)=>({key:answer.key,relevance:'on_task',
    scores:{task:4,grammar:3,vocabulary:3,clarity:4,coherence:3},summary:'The answer gives a concrete comparison.',
    strengths:['It names an outcome to compare.'],corrections:[],nextStep:'Keep the measure consistent.'}))};
  const assessment:any={...P.validateGrade(raw,bundle),provider:'mock-provider',model:'mock-model'};
  assessment.answers=assessment.answers.map((row:any)=>({...row,auditId:externalId}));
  const journal=new EnglishAssessmentJournal(path.join(root,'modules','english'));
  await journal.append({id:externalId,attemptId:attempt.id,lessonId:attempt.lessonId,lessonTitle:attempt.lesson.title,lessonVersion:String(attempt.lesson.version),
    block:'writing',taskId:'writing',task:items[0].task,context:items[0].context,checkedAnswer:text,checkedAt:assessment.checkedAt,source:'ai',
    criterion:'ai-rubric-5x0-4',result:{score:assessment.answers[0].score},rubric:assessment.answers[0].scores,
    explanation:{summary:assessment.answers[0].summary},ai:{provider:'mock-provider',model:'mock-model'}});
  host.aiChange(controller=>controller.acceptAI(assessment),true);
  const view=host.view(),rendered=renderAIBlock(view,'');
  assert.ok(rendered.includes('data-grade-audit=\"'+externalId+'\"'));
  assert.equal((view.attempt as any).aiAssessments.writing.answers[0].auditId,externalId);

  const stored=await journal.findById(externalId);
  assert.equal(stored?.checkedAnswer,text);
  const review=await journal.recordSecondReview({recordId:externalId,model:'second-pass',prompt:'Check the same answer and task.',criteria:'Task fulfilment and clarity.',confirmed:true,revisedVerdict:'The score is supported.',revisedScore:82,explanation:'The answer identifies a measurable comparison.'});
  const fairness=await journal.recordFairness(externalId,'fair','The score matches the response.');
  assert.equal(review.recordId,externalId);
  assert.equal(fairness.recordId,externalId);
  assert.equal((await journal.findById(externalId))?.secondReview?.revisedScore,82);
  host.release();
});

test('Local wording checks save their criterion and outcome without turning them into a meaning grade',()=>{
  const controller=new EnglishController(newEnglishDocument());
  controller.start();
  controller.document.course.activeSession!.blockIndex=6;
  const text='The team checks the reminder in a test account.';
  controller.dispatch({type:'answer',key:'writing',value:text});
  controller.acceptLanguageCheck('writing',{version:1,source:'local-rules',engine:'test',text,matches:[],checkedAt:new Date().toISOString(),reviewed:true,ignored:false});
  const entry=controller.document.course.gradeJournal.entries[0];
  assert.equal(entry.block,'writing');
  assert.equal(entry.checkedAnswer,text);
  assert.equal(entry.criterion,'local-language-rules-v1');
  assert.equal(entry.result.ungraded,true);
  assert.match(entry.explanation.summary,/Local grammar and spelling/);
});

test('Each accepted Speaking reply records its own score, rubric, model and system prompt',async()=>{
  const controller=new EnglishController(newEnglishDocument());
  controller.start();
  const attempt=controller.document.course.activeSession!;
  attempt.blockIndex=5;
  const config={};
  const ai={
    config:()=>config,requestConfig:()=>config,
    chain:async(work:any)=>({...await work('mock-provider',{models:{'mock-provider':'mock-model'}}),routing:{selected:{provider:'mock-provider',model:'mock-model'}}}),
    generate:async()=>({status:'continue',reply:'What would you check next?',feedback:'Your next step is clear.',hint:'Name one result you can compare.',recap:{},review:{scores:{relevance:3,clarity:4,language:3},reason:'Your answer names a concrete next step.',corrections:[]}}),
  };
  const dialogue=await speakWithLuna(ai as any,attempt.lesson,'We can compare the same test before and after.',undefined,false,undefined,attempt.id);
  controller.acceptSpeakingDialogue(dialogue);
  const entry=controller.document.course.gradeJournal.entries[0];
  assert.equal(entry.block,'speaking');
  assert.equal(entry.checkedAnswer,'We can compare the same test before and after.');
  assert.equal(entry.result.score,84);
  assert.equal(entry.rubric!.relevance,3);
  assert.equal(entry.ai!.provider,'mock-provider');
  assert.match(controller.document.course.gradeJournal.prompts[entry.ai!.systemPromptId!],/Return JSON only/);
  assert.equal((controller.view().attempt as any).liveSpeaking.messages.at(-2).review.grading.systemPrompt,undefined);
});

test('Local reinforcement checks are logged and imported journals merge without duplicates',()=>{
  const controller=new EnglishController(newEnglishDocument());
  controller.start();
  const run=controller.snapshot()!;
  run.payload.phase='reinforcement';
  run.payload.practice={id:'practice-journal-test',kind:'choice',prompt:'Which option keeps the same meaning?',answer:'Yes',explanation:'Choose the matching response.',options:['No','Yes'],correct:1,value:'',revealed:false,attempts:0};
  controller.dispatch({type:'answer',key:'practice',value:'1'});
  controller.dispatch({type:'check',key:'practice'});
  const entry=controller.document.course.gradeJournal.entries[0];
  assert.equal(entry.block,'reinforcement');
  assert.equal(entry.task,'Which option keeps the same meaning?');
  assert.equal(entry.taskId,'practice-journal-test-0');
  assert.equal(entry.checkedAnswer,'Yes');
  assert.equal(entry.result.correct,true);
  assert.equal(entry.criterion,'practice-choice-index');

  const base=structuredClone(controller.document.course),incoming=structuredClone(base);
  const merged=Bridge.mergeCourse(base,incoming);
  assert.equal(merged.gradeJournal.entries.length,1);
  assert.deepEqual(validateEnglishDocument({...controller.document,course:merged}).course.gradeJournal,controller.document.course.gradeJournal);
  assert.equal(entry.lessonVersion,(Course as any).VERSION);
});

test('The journal records the successful repair request and reuses that exact provenance from cache',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'recall-journal-ai-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const ai=new AI.EnglishAI({statisticsPath:root,env:{}});
  const mockKey='sk-fixture-only-abcdef0123456';
  ai.save({provider:'openai',key:mockKey});
  const controller=new EnglishController(newEnglishDocument());
  controller.start();
  const attempt=controller.document.course.activeSession!;
  attempt.blockIndex=6;
  controller.dispatch({type:'answer',key:'writing',value:'I would introduce the project by explaining what it helps users do.'});
  const bundle=P.context(attempt.lesson,'writing',controller.assessmentBundle('writing').answers);
  bundle.sampleRedaction=mockKey;
  let requests=0;
  const acceptedRequests:{system:string;user:string}[]=[];
  ai.fetch=async(_url:string,options:RequestInit)=>{
    requests++;
    const body=JSON.parse(String(options.body)),key=JSON.parse(body.input).answers[0].key;
    const answers=requests===1?[]:[{key,relevance:'on_task',scores:{task:4,grammar:4,vocabulary:3,clarity:4,coherence:4},
      summary:'Clear explanation.',strengths:[],corrections:[],nextStep:'Keep going.',
      conclusion:{skill:'maintain',focus:'Give a simple reason.',rule:'Connect your action to its purpose.',example:'I check the floor because it may be wet.',practice:'Explain why you check a form.',solution:'Say what the check prevents.'}}];
    if(answers.length)acceptedRequests.push({system:body.instructions,user:body.input});
    return Response.json({model:'gpt-6-luna-2026-11-28',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({answers})}]}]});
  };
  const first=await ai.grade(bundle),cached=await ai.grade(bundle);
  assert.equal(requests,2);
  const [used]=acceptedRequests;
  assert.ok(used);
  assert.equal(first.assessment.answers[0].systemPrompt,used.system);
  assert.match(used.system,/prior assessment failed validation/);
  assert.equal(first.assessment.answers[0].gradingInput,used.user.replaceAll(mockKey,'[redacted]'));
  assert.equal(cached.assessment.answers[0].systemPrompt,used.system);
  assert.equal(cached.assessment.answers[0].gradingInput,first.assessment.answers[0].gradingInput);
  controller.acceptAI(first.assessment);
  controller.acceptAI(cached.assessment);
  const journal=controller.document.course.gradeJournal,entry=journal.entries[0];
  assert.equal(journal.entries.length,1);
  assert.equal(journal.prompts[entry.ai!.systemPromptId!],used.system);
  assert.equal(JSON.parse(journal.inputs[entry.ai!.inputId!]).sampleRedaction,'[redacted]');
  assert.equal(JSON.parse(journal.inputs[entry.ai!.inputId!]).responseFormat,'json');
  assert.equal(entry.ai!.model,'gpt-6-luna-2026-11-28');
  assert.doesNotMatch(JSON.stringify(journal),/sk-fixture-only/);
  assert.equal((attempt as any).aiAssessments.writing.answers[0].gradingInput,undefined);
  // Once the outbox has been consumed, history still comes from disk.
  const persisted=new EnglishAssessmentJournal(path.join(root,'modules','english'));
  persisted.publish(journal);
  const host=new EnglishHost(root);
  assert.equal(host.view().insights?.checks,1);
  assert.equal(host.view().insights?.average,95);
  assert.equal(host.controller.document.course.gradeJournal.entries.length,0);
  host.start();
  host.release();
  assert.equal(new EnglishHost(root).view().insights?.count,1);
});

test('Desktop checkpoints recover a pending grade, publish it once and clear the outbox on the next state save',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'recall-journal-host-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const host=new EnglishHost(root);
  const journal=path.join(root,'modules','english','assessment-journal.json');
  host.start();
  const lesson=host.view().attempt!.lesson;
  host.action({type:'select-block',value:'4'});
  fs.mkdirSync(journal);
  host.action({type:'answer',key:'grammar-0',value:String(lesson.grammar.exercises[0].correct)});
  const view=host.action({type:'check',key:'grammar-0'});
  assert.equal(view.attempt!.results['grammar-0'].correct,true);
  assert.match(view.message||'',/retry writing the journal/);
  assert.equal(view.insights?.localCorrect,1);
  assert.equal(host.repository.read().course.gradeJournal.entries.length,1);
  host.release();
  fs.rmdirSync(journal);

  const recovered=new EnglishHost(root);
  assert.equal(JSON.parse(fs.readFileSync(journal,'utf8')).entries.length,1);
  assert.equal(recovered.controller.document.course.gradeJournal.entries.length,0);
  assert.equal(recovered.view().insights?.localCorrect,1);
  const reopened=new EnglishHost(root);
  reopened.start();
  reopened.action({type:'check',key:'grammar-0'});
  assert.equal(JSON.parse(fs.readFileSync(journal,'utf8')).entries.length,1);
  assert.equal(reopened.repository.read().course.gradeJournal.entries.length,0);
  assert.equal(reopened.view().insights?.localCorrect,1);
  reopened.release();
  assert.equal(new EnglishHost(root).view().insights?.local,1);
});

test('English second reviews and fairness votes append events without rewriting the original assessment',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'recall-assessment-audit-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const journal=new EnglishAssessmentJournal(root);
  const entry:any={
    id:'grade-review1',attemptId:'attempt-1',lessonId:'lesson-1',lessonTitle:'Tasks and blockers',lessonVersion:'1',
    block:'writing',taskId:'writing-0',task:'Explain the technical issue.',context:'The email reminder lacks test credentials.',
    checkedAnswer:'The team cannot test the reminder without credentials.',checkedAt:'2026-12-01T12:00:00.000Z',source:'ai',criterion:'writing-rubric-v1',
    result:{score:62},rubric:{task:2,grammar:3,vocabulary:3,clarity:3,coherence:2},
    explanation:{summary:'The answer identifies the missing credentials.',taskFeedback:'Explain why this blocks testing.'},
    ai:{provider:'openai',model:'gpt-test-model',systemPromptId:'prompt-test'},
  };
  const base={version:1 as const,entries:[entry],prompts:{'prompt-test':'Assess only the supplied task and answer.'},inputs:{}};
  journal.publish(base);
  const original=fs.readFileSync(journal.file,'utf8');
  const review=await journal.recordSecondReview({recordId:entry.id,model:'senior-review-model',prompt:'Independent second-review prompt.',criteria:'Task fulfilment and clarity.',confirmed:false,revisedVerdict:'Mostly correct; the task was over-penalized.',revisedScore:78,explanation:'The answer states the actual blocker and its impact.'});
  const fairness=await journal.recordFairness(entry.id,'unfair','The score missed the core fact in my answer.');
  const enriched=await journal.findById(entry.id);
  assert.equal(review.model,'senior-review-model');
  assert.equal(review.revisedScore,78);
  assert.equal(fairness.verdict,'unfair');
  assert.equal(enriched?.result.score,62,'the original score remains available as submitted');
  assert.equal(enriched?.secondReview?.revisedScore,78);
  assert.equal(enriched?.secondReview?.confirmed,false);
  assert.match(enriched?.secondReview?.prompt||'',/Independent second-review prompt/);
  assert.match(enriched?.secondReview?.criteria||'',/Task fulfilment/);
  assert.match(enriched?.secondReview?.explanation||'',/actual blocker/);
  assert.equal(enriched?.modelPrompt,base.prompts['prompt-test']);
  assert.equal(enriched?.fairness?.verdict,'unfair');
  assert.equal(enriched?.fairness?.note,'The score missed the core fact in my answer.');
  assert.equal(fs.readFileSync(journal.file,'utf8'),original,'review events must not rewrite the original grade journal');
  assert.equal(fs.readFileSync(journal.reviewsFile,'utf8').trim().split(/\r?\n/).length,2);
  const recent=await journal.recentWithAudit(10);
  assert.equal(recent.length,1);
  assert.equal(recent[0].secondReview?.model,'senior-review-model');
});
