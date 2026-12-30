import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {EnglishController} from '../src/modules/english/controller';
import * as Course from '../src/modules/english/vendor/course';
import * as Learning from '../src/modules/english/vendor/learning';
import {adaptEnglishExercise,rollbackEnglishExercise,guidedWriting,asksToAdaptExercise,simpleRewrite} from '../src/modules/english/lesson-adaptation';
const getLesson=Course.getLesson, lessons=Course.lessons as any[];
const prompts=createRequire(import.meta.url)('../integration/english-ai-prompts.cjs');

function fixture(){
  const controller=new EnglishController();
  controller.start('demo');
  const s=controller.document.course.activeSession!;
  s.lesson=structuredClone(getLesson('daily-008'));
  s.lessonId=s.lesson.id;
  s.blockIndex=6;
  return s;
}

test('Every English case connects the learner-facing card to the evidence and scoring tasks',()=>{
  const unique={reading:new Set(),listening:new Set(),grammar:new Set(),transfer:new Set(),speaking:new Set()};
  for(const lesson of lessons){
    const session={lesson,answers:{}};
    const items=(area:string)=>Learning.areaItems(session,area);
    assert.equal(lesson.caseVersion,2,lesson.id);
    assert.doesNotMatch(lesson.concept.steps.join(' '),/Pinpoint the technical bottleneck/);
    const transfer=lesson.connectedPilot.transfer;
    unique.transfer.add(transfer.prompt);
    assert.ok(transfer.context&&transfer.instruction&&transfer.prompt);
    assert.equal(lesson.vocabulary.length,6);
    assert.equal(new Set(lesson.vocabulary.map((v:any)=>v.idea)).size,6);
    for(const [i,a] of items('vocabulary').entries()){
      const w=lesson.vocabulary[i];
      assert.equal(a.requiredWord,w.en);
      assert.ok(a.context.includes(w.idea)&&a.task.includes(w.en));
    }
    for(const area of ['reading','listening','grammar','writing']){
      const rows=items(area);
      const bundle=prompts.context(lesson,area,rows);
      assert.equal(bundle.conceptBrief,undefined,lesson.id);
      assert.equal(bundle.vocabulary.length,0);
      const system=prompts.gradePrompt(bundle).system;
      assert.match(system,/missing from the source/);
      for(const [i,a] of rows.entries()){
        if(area==='writing'){
          const b=lesson.writing.brief;
          assert.equal(a.context,b.situation);
          assert.ok(a.task.includes(lesson.writing.prompt));
          assert.deepEqual(b.requirements,lesson.writing.checklist);
          assert.ok(b.requirements.length>=2&&b.requirements.length<=3);
          for(const point of b.requirements)assert.ok(a.task.includes(point));
          assert.doesNotMatch(a.task,/Include the relevant outcome|under the hood/i);
        }else if(area==='grammar'){
          const q=lesson.grammar.exercises[i];
          unique.grammar.add(q.openPrompt);
          assert.ok(a.context.includes(lesson.grammar.context)&&a.task.includes(q.openPrompt));
          assert.equal(a.targetForm,q.targetForm);
        }else{
          const q=lesson[area].questions[i];
          unique[area as 'reading'|'listening'].add(a.task);
          assert.equal(a.task,q.openPrompt);
          assert.equal(a.instruction,q.instruction);
          if(area==='reading')assert.equal(a.context,lesson.reading.steps[i].text);
          else if(i)assert.equal(a.context,lesson.listening.dialogue[q.evidenceTurn-1].text);
        }
      }
    }
    const scenario=lesson.speaking.scenario;
    assert.equal(lesson.connectedPilot.facts,scenario.context);
    assert.equal(scenario.pointsToCover.length,2);
    scenario.pointsToCover.forEach((q:string)=>unique.speaking.add(q));
  }
  assert.deepEqual(Object.values(unique).map(set=>set.size),[336,336,333,84,168]);
});

test('Git history specifies the test and pre-release check, including in the Luna prompt',()=>{
  const s=fixture();
  const item=Learning.areaItems(s,'writing')[0];
  const prompt=prompts.helpPrompt(prompts.context(s.lesson,'writing',[item]),'Which test passed?');
  assert.match(item.context,/calendar test for missing labels passed/);
  assert.match(item.task,/load an unlabeled appointment in the test system before switching/);
  assert.equal(JSON.parse(prompt.user).writingBrief.situation,item.context);
  assert.match(s.lesson.connectedPilot?.kind==='workplace-story'?s.lesson.connectedPilot.transfer.prompt:'',/Yesterday.*owner.*crashed/);
});

test('Legacy cases upgrade once while keeping drafts, grades, custom tasks and historical records',()=>{
  const current=getLesson('daily-008');
  function old(){
    const s=fixture();
    delete s.lesson.caseVersion;
    s.lesson.grammar.context='Vague situation.';
    s.lesson.writing.prompt='Which test passed?';
    s.lesson.writing.brief!.requirements=['Include the relevant outcome from the situation.'];
    delete s.lesson.writing.brief!.version;
    s.answers.writing='My existing text.';
    s.aiAssessments={writing:{score:65,answers:[],snapshot:'[]'}};
    return s;
  }
  const s=old();
  assert.equal(Learning.refreshCases(s,current,lessons),true);
  assert.equal(Learning.refreshCases(s,current,lessons),false);
  assert.equal(s.answers.writing,'My existing text.');
  assert.deepEqual(s.lesson.writing,current.writing);
  assert.equal(s.lesson.grammar.context,current.grammar.context);
  assert.equal(s.taskRevisions?.writing,'writing-brief-v2');
  assert.equal((s.aiAssessments as any).writing.score,65);
  assert.equal(Learning.aiPassed(s,'writing'),false);
  const custom=old();custom.taskRevisions={grammar:'personal',writing:'personal'};
  Learning.refreshCases(custom,current,lessons);
  assert.equal(custom.lesson.writing.prompt,'Which test passed?');
  assert.equal(custom.lesson.grammar.context,'Vague situation.');
  const finished=old();finished.status='completed';
  assert.equal(Learning.refreshCases(finished,current,lessons),false);
  const passed=old();
  (passed.aiAssessments as any).writing={passed:true,snapshot:JSON.stringify([['writing',passed.answers.writing]])};
  Learning.refreshCases(passed,current,lessons);
  assert.equal(passed.lesson.writing.prompt,'Which test passed?');
});

test('Explicit prompt changes, local clarification and rollback leave the learner’s answer alone',()=>{
  for(const q of ['Поміняй промпт','зміни промт','Можеш поміняти умову?','please rewrite this prompt']){
    assert.ok(asksToAdaptExercise(q),q);assert.ok(simpleRewrite(q),q);
  }
  for(const q of ['Зміни критерії оцінювання','Поміняй умову і критерії','Rewrite the grading criteria','А можеш поміняти промпт ші-шкі яка перевіряє, дійсно хочу спробувати написати, що вони "не змінювали тому-що не хтіли, щоб цей баг перекрився іншим"','Поміняй промпт для перевірки, щоб написати, що вони не змінювали loader','Change the grading prompt so I can write "they did not change the loader"']){
    assert.ok(asksToAdaptExercise(q),q);assert.ok(!simpleRewrite(q),q);
  }
  for(const q of ['Поясни критерії оцінювання','Не змінюй критерії','Поясни умову','Не міняй промпт','Не треба змінювати критерії','Ти вже змінив промпт?','Як мені змінити приклад?','Do not edit this prompt'])assert.ok(!asksToAdaptExercise(q),q);
  const s=fixture(),before=s.lesson.writing;
  s.answers.writing='My draft.';
  adaptEnglishExercise(s,'writing','writing','rev1',guidedWriting(s.lesson)!);
  assert.notEqual(s.lesson.writing.prompt,before.prompt);
  assert.deepEqual(s.lesson.writing.checklist,before.checklist);
  assert.equal(s.answers.writing,'My draft.');
  s.answers.writing='Updated.';
  rollbackEnglishExercise(s,'rev2');
  assert.deepEqual(s.lesson.writing,before);
  assert.equal(s.answers.writing,'Updated.');
  s.blockIndex=0;
  const first=s.reviews[0];
  adaptEnglishExercise(s,'review','review-0','rev3',{question:'Ask about the queue.',instruction:'Write a question.',clarification:'A job is waiting.',sameTask:false,future:[]});
  assert.match(Learning.areaItems(s,'review')[0].task,/Ask about the queue/);
  rollbackEnglishExercise(s,'rev4');
  assert.deepEqual(s.reviews[0],first);
});
