import test from 'node:test';
import assert from 'node:assert/strict';
import {EnglishController} from '../src/modules/english/controller';
import {getLesson} from '../src/modules/english/vendor/course';
import {adaptEnglishExercise,allowOptionalReason,readAdaptationProposal,rollbackEnglishExercise} from '../src/modules/english/lesson-adaptation';
import * as Learning from '../src/modules/english/vendor/learning';

test('An optional reason carries over only into a direct follow-up for this card',()=>{
  const card=getLesson('daily-008').grammar.exercises[3];
  const earlier=['Можна видумати детальніше причину?'];
  const proposal=allowOptionalReason(card,'Поміняй промпт',earlier);
  assert.equal(proposal?.question,card.openPrompt);
  assert.match(proposal?.requirements?.[0]??'',/perhaps/);
  assert.equal(allowOptionalReason(card,'Поміняй промпт, хочу інший приклад',earlier),undefined);
  assert.equal(allowOptionalReason(card,'Зміни критерії, зроби причину обов’язковою',earlier),undefined);
});

test('A revised card stays in the active lesson, invalidates the old grade, and can roll back',()=>{
  const controller=new EnglishController();
  controller.start('demo');
  const attempt=controller.document.course.activeSession!;
  attempt.lesson=structuredClone(getLesson('daily-007'));
  attempt.lessonId=attempt.lesson.id;
  attempt.blockIndex=4;
  const before=attempt.lesson.grammar.exercises[0].openPrompt;
  const speakingBefore=attempt.lesson.connectedPilot;
  const opening=attempt.lesson.speaking.prompt;
  attempt.answers['grammar-0']='The daytime form skips the phone field.';
  attempt.answers.writing='This saved draft should remain.';
  const used=controller.snapshot()!.activeMs;
  controller.changeLesson(active=>adaptEnglishExercise(active,'grammar','grammar-0','versionone',readAdaptationProposal({
    question:'What happens to the phone field when the pickup is during the day?',
    instruction:'Write one sentence in the Present Simple.',
    clarification:'A daytime pickup is the time the shopper comes to get the order.',
    sameTask:true,
    future:[
      {area:'speaking',question:'Which trial would you run on the shorter form?',context:'Staff need to call if a late order is delayed.'},
      {area:'writing',question:'Write a new note.',context:'The current form no longer has the field.'},
    ],
  })));
  const item=Learning.areaItems(attempt,'grammar').find((row:any)=>row.key==='grammar-0');
  assert.match(item.task,/What happens to the phone field/);
  assert.match(item.context,/time the shopper comes/);
  assert.equal(attempt.taskRevisions?.grammar,'versionone');
  assert.equal(attempt.taskRevisions?.speaking,'versionone');
  assert.equal(attempt.taskRevisions?.writing,undefined);
  assert.equal(attempt.answers.writing,'This saved draft should remain.');
  assert.equal(attempt.answers['grammar-0'],'The daytime form skips the phone field.');
  assert.equal(controller.snapshot()!.activeMs,used);
  controller.changeLesson(active=>rollbackEnglishExercise(active,'versiontwo'));
  assert.equal(attempt.lesson.grammar.exercises[0].openPrompt,before);
  assert.equal(attempt.lesson.speaking.prompt,opening);
  assert.deepEqual(attempt.lesson.connectedPilot,speakingBefore);
  assert.equal(attempt.taskRevisions?.grammar,'versiontwo');
});

test('Malformed future tasks are rejected atomically',()=>{
  assert.throws(()=>readAdaptationProposal({
    question:'What should we do after the release?',instruction:'Use the past simple.',
    clarification:'The release happened yesterday.',sameTask:false,
    future:[{area:'not-a-block',question:'Replace everything.',context:'New facts.'}],
  }),/kept consistent/);
});


test('All 84 connected lessons have a case-specific Speaking goal',()=>{
  const goals=Array.from({length:84},(_,index)=>getLesson('daily-'+String(index+1).padStart(3,'0'))?.connectedPilot?.goal);
  assert.ok(goals.every((goal:any)=>typeof goal==='string'&&goal.trim()));
  assert.equal(new Set(goals).size,84);
  assert.match(getLesson('daily-003').connectedPilot.goal,/change.*result.*plan/i);
  assert.match(getLesson('daily-007').connectedPilot.facts,/For late pickups, staff need a contact number/);
});

test('Rollback restores the checked draft grade without deleting a later edit',()=>{
  const c=new EnglishController();
  c.start('demo');
  const a=c.document.course.activeSession!;
  a.blockIndex=4;
  a.answers['grammar-0']='Original';
  a.aiAssessments={grammar:{score:64,snapshot:'[["grammar-0","Original"]]'}};
  a.aiLastScores={grammar:64};
  c.changeLesson(s=>adaptEnglishExercise(s,'grammar','grammar-0','rev-1',{
    question:'What happens first?',instruction:'Write a short sentence.',clarification:'Explain the sequence.',sameTask:true,future:[]
  }));
  a.aiAssessments={grammar:{score:88}};
  a.aiLastScores={grammar:88};
  a.answers['grammar-0']='New text';
  c.changeLesson(s=>rollbackEnglishExercise(s,'rev-2'));
  assert.equal(a.answers['grammar-0'],'New text');
  assert.equal((a.aiAssessments as any).grammar.score,64);
  assert.equal((a.aiAssessments as any).grammar.taskRevision,'rev-2');
  assert.equal((a.aiLastScores as any).grammar,64);
});
