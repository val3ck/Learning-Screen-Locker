import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {EnglishHost} from '../electron/english-host';
import {EnglishAssessmentJournal} from '../electron/english-assessment-journal';
import {lunaPracticeContext} from '../src/core/adaptive-practice';
import assert from 'node:assert/strict';
import {EnglishController,newEnglishDocument} from '../src/modules/english/controller';
import {renderAIBlock} from '../src/modules/english/ai-view';
import type {EnglishGradeJournalEntry,EnglishLesson} from '../src/modules/english/types';
import {personalizeReview} from '../src/modules/english/adaptive-review';
import {areaItems} from '../src/modules/english/vendor/learning';
import * as Course from '../src/modules/english/vendor/course';

const now=()=>new Date('2026-11-13T12:00:00Z');

function priorLesson(){
  const day1=()=>new Date('2026-11-12T12:00:00Z');
  const previous=new EnglishController(newEnglishDocument(day1()),day1);
  previous.start();
  const document=newEnglishDocument(now()),course=document.course;
  const attempt=previous.document.course.activeSession!;
  course.sessions.push({...attempt,status:'completed',endedAt:day1().toISOString()});
  const grade=(block:string,taskId:string,score=35)=>{
    const id=course.gradeJournal.entries.length;
    const entry:EnglishGradeJournalEntry={
      id:'grade-weak'+id,attemptId:attempt.id,lessonId:attempt.lessonId,lessonTitle:attempt.lesson.title,
      lessonVersion:attempt.lesson.version,block,taskId,task:'OLD TASK',context:'PRIVATE CONTEXT',
      checkedAnswer:'PRIVATE ANSWER',checkedAt:new Date(+day1()+id).toISOString(),source:'ai',criterion:'ai-rubric-5x0-4',
      result:{passed:score>=60,score},explanation:{summary:'PRIVATE SUMMARY'}
    };
    course.gradeJournal.entries.push(entry);
  };
  const start=()=>{const c=new EnglishController(document,now);c.start();return c;};
  return {course,attempt,grade,start};
}

test('desktop Review and Luna keep the same two misses after the host drains the saved journal and reopens',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'recall-focus-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const home=path.join(root,'modules','english');
  fs.mkdirSync(home,{recursive:true});
  const {course,grade}=priorLesson();
  grade('grammar','grammar-1');
  grade('grammar','grammar-1');
  const journal=new EnglishAssessmentJournal(home);
  journal.publish(course.gradeJournal);
  course.gradeJournal.entries=[];
  fs.writeFileSync(path.join(home,'state.json'),JSON.stringify({...newEnglishDocument(now()),course}));
  const host=new EnglishHost(root,now);
  host.start();
  assert.ok(host.view().attempt!.reviews.some((r:any)=>r.focusSkill==='grammar'));
  assert.equal(host.controller.document.course.gradeJournal.entries.length,0);
  const focus=lunaPracticeContext(host.controller.practiceDifficulty);
  assert.equal(focus?.[0].misses,2);
  assert.doesNotMatch(JSON.stringify(focus),/PRIVATE/);
  host.release();
  assert.deepEqual(lunaPracticeContext(new EnglishHost(root,now).controller.practiceDifficulty),focus);
});

test('English starts the next lesson on schedule and inserts a weak grammar task with its real assessment context',()=>{
  const {course,attempt,grade,start}=priorLesson();
  grade('grammar','grammar-1');
  grade('grammar','grammar-1');
  course.reviews.transfer={id:'transfer',kind:'coaching',prompt:'What would you do?',answer:'Check',explanation:'Check',pilotTransfer:true,unresolved:true,intervalIndex:0,dueDay:'2026-11-13',lastDay:'2026-11-12'} as any;
  const c=start(),session=c.view().attempt!;
  assert.equal(session.lessonId,'daily-002');
  assert.deepEqual(session.reviews.map(card=>card.id),['transfer','focus-1-grammar-1']);
  assert.equal(session.reviews[1].prompt,attempt.lesson.grammar.exercises[1].openPrompt);
  assert.equal(session.reviews[1].context,attempt.lesson.grammar.context);
  assert.match(renderAIBlock(c.view(),''),/Luna · Extra grammar practice/);
  assert.doesNotMatch(JSON.stringify(session.reviews),/PRIVATE|OLD TASK/);
  c.dispatch({type:'answer',key:'review-0',value:'I would check the test results.'});
  c.dispatch({type:'answer',key:'review-1',value:'How does the patient get a confirmation?'});
  const item=c.assessmentBundle('review').answers.find((row:any)=>row.key==='review-1');
  assert.ok(item.task.includes(attempt.lesson.grammar.exercises[1].targetForm));
  const restored=new EnglishController(c.document,now);
  restored.start();
  assert.deepEqual(restored.view().attempt!.reviews,JSON.parse(JSON.stringify(session.reviews)));
  assert.equal(restored.view().attempt!.answers['review-1'],'How does the patient get a confirmation?');
});

test('English keeps normal review length and reuses due words instead of duplicating them',()=>{
  const {course,attempt,grade,start}=priorLesson();
  grade('vocabulary','vocab-2');
  grade('grammar','grammar-1');
  grade('grammar','grammar-1',85);
  grade('grammar','grammar-1',95);
  attempt.lesson.vocabulary.slice(0,3).forEach((v,i)=>{
    const id='word-'+i;
    course.reviews[id]={id,kind:'vocabulary',prompt:'Explain',answer:v.en,explanation:v.example,
      lessonId:attempt.lessonId,sourceKey:'vocab-'+i,intervalIndex:0,dueDay:'2026-11-13',lastDay:'2026-11-12'} as any;
  });
  const c=start();
  assert.deepEqual(c.view().attempt!.reviews.map(r=>r.id),['word-2','word-0','word-1']);
  assert.equal(c.document.course.reviews['word-2'].dueDay,'2026-11-13');
});

test('English targets weak reading and writing with real excerpts, preserving the warm-up limit and prompt privacy',()=>{
  const {attempt,grade,start}=priorLesson();
  grade('writing','writing',62);
  grade('reading',attempt.lesson.reading.steps![0].id);
  const reviews=start().view().attempt!.reviews;
  assert.equal(reviews.length,3);
  assert.equal(reviews[0].context,attempt.lesson.reading.steps![0].text);
  assert.equal(reviews[1].context,attempt.lesson.writing.brief?.situation);
  assert.doesNotMatch(JSON.stringify(reviews),/PRIVATE/);
});

test('Every lesson maps real assessment IDs to practice without copying private journal data',()=>{
  const {grade,course,attempt}=priorLesson();
  for(const lesson of Course.lessons as unknown as EnglishLesson[]){
    const source={...attempt,lesson,lessonId:lesson.id};
    for(const area of ['grammar','reading','listening','writing','vocabulary','speaking']){
      const tasks=area==='speaking'?[{taskId:'live-speaking-1'}]:areaItems(source,area);
      for(const task of tasks){
        course.gradeJournal.entries=[];
        grade(area,task.taskId);
        const entry=course.gradeJournal.entries[0];
        entry.lessonId=lesson.id;
        if(area==='speaking'){
          entry.criterion='speaking-reply-relevance-clarity-language';
          entry.result={correct:null,score:50};
        }
        const fresh={...attempt};
        personalizeReview(course,fresh);
        assert.match(fresh.reviews[0].id,new RegExp('^focus-'+lesson.number+'-'+area+'-'),task.taskId);
        assert.doesNotMatch(JSON.stringify(fresh.reviews),/PRIVATE/);
      }
    }
  }
});
