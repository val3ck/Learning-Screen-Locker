import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildEnglishInsights} from '../src/core/english-insights';
import {renderEnglishInsights} from '../src/modules/english/insights';
import type {EnglishDocument,EnglishGradeJournalEntry} from '../src/modules/english/types';

const now=new Date('2026-02-01T01:30:00Z'); // 03:30 Kyiv, still the previous learning day
function journal(id:string,taskId:string,score:number,extra:Partial<EnglishGradeJournalEntry>={}):EnglishGradeJournalEntry{
  return {
    id,taskId,attemptId:'attempt-1',lessonId:'lesson-1',lessonTitle:'Test lesson',lessonVersion:'v1',
    checkedAt:now.toISOString(),checkedAnswer:'private draft '+id,source:'ai',criterion:'ai-rubric-5x0-4',
    task:'Describe the issue.',context:'Private context',explanation:{summary:'Feedback'},block:'writing',
    result:{passed:score>=50,score},rubric:{task:3,clarity:2},...extra,
  };
}
function setup(entries:EnglishGradeJournalEntry[]=[]){
  return {
    course:{sessions:[],gradeJournal:{entries},activeSession:{id:'attempt-1',lessonId:'lesson-1',startedAt:'2026-01-31T15:00:00Z',activeMs:120000}},
    runs:[{id:'run-1',dayKey:'2026-01-31',mode:'daily',startedAt:'2026-01-31T15:00:00Z',activeMs:120000,payload:{lessonId:'lesson-1'}}],
    days:{'2026-01-31':{activeMs:120000},'2026-01-16':{activeMs:600000}},
  } as unknown as EnglishDocument;
}
const render=(doc:EnglishDocument,compact=false)=>renderEnglishInsights({insights:buildEnglishInsights(doc,now),completedLessons:1,totalLessons:84},compact);

test('English progress counts current scores once and keeps an honest comparison of revised drafts',()=>{
  const revised=journal('2','writing',85,{rubric:{task:4,clarity:4}});
  const doc=setup([
    journal('1','writing',40),revised,revised,
    journal('3','reading-0',70,{block:'reading',result:{passed:false,score:70}}),
    journal('4','writing',65,{lessonId:'lesson-2',attemptId:'attempt-2'}),
    journal('5','guided',0,{source:'local',result:{correct:true}}),
    journal('6','rules',0,{source:'local',result:{correct:true,ungraded:true}}),
    journal('7','self',0,{source:'local',criterion:'self-report',result:{correct:true}}),
  ]);
  const summary=buildEnglishInsights(doc,now);
  assert.equal(summary.count,3);
  assert.equal(summary.checks,4);
  assert.equal(summary.passed,2);
  assert.equal(summary.passedFirst,1);
  assert.equal(summary.recovered,1);
  assert.equal(summary.gain,45);
  assert.equal(summary.average,73.3);
  assert.equal(summary.local,1);
  assert.equal(summary.localCorrect,1);
  assert.deepEqual(summary.lesson,{average:77.5,passed:1,count:2});
  assert.deepEqual(summary.sections[0],{id:'reading',count:1,passed:0,average:70});
  assert.deepEqual(summary.skills[0],{id:'task',count:3,average:3.3});
  assert.equal(summary.recent,null);
  assert.doesNotMatch(JSON.stringify(summary),/private|feedback/i);
  const output=render(doc,true);
  assert.match(output,/This lesson · 1\/2 passed/);
  assert.match(output,/Practise clarity/);
  assert.doesNotMatch(output,/private|NaN|undefined/i);
  assert.doesNotMatch(output,/<details[^>]* open>/);
});

test('Changing a task or regrading unchanged text cannot manufacture progress from editing',()=>{
  const doc=setup([journal('1','test',25),journal('2','test',50,{lessonVersion:'v2'})]);
  const stats=buildEnglishInsights(doc,now);
  assert.equal(stats.changed,0);
  assert.equal(stats.recovered,0);
  doc.course.gradeJournal.entries.push(journal('3','test',90,{lessonVersion:'v2',checkedAnswer:'private draft 2'}));
  const updated=buildEnglishInsights(doc,now);
  assert.equal(updated.changed,0);
  assert.equal(updated.average,90);
  assert.equal(updated.checks,3);
});

test('Study time excludes overlapping counters and the two weeks use the Kyiv learning day',()=>{
  const doc=setup();
  const s=buildEnglishInsights(doc,now);
  assert.equal(s.activeMs,120000);
  assert.equal(s.timer.length,14);
  assert.deepEqual(s.timer.at(-1),{day:'2026-01-31',ms:120000});
  assert.equal(s.timer.filter(day=>day.ms).length,1);
  assert.equal(s.count,0);
  const output=render(doc);
  assert.match(output,/<details[^>]* open>/);
  assert.match(output,/No graded answers yet/);
  assert.doesNotMatch(output,/Practise clarity|NaN|undefined|0% passed/);
  assert.equal(renderEnglishInsights({completedLessons:0,totalLessons:84}),'');
});

test('Recent task trend compares equally sized samples, ignoring superseded estimates',()=>{
  const doc=setup([10,20,30,60,70,80,90].map((score,index)=>journal(String(index),'task-'+index,score)));
  assert.deepEqual(buildEnglishInsights(doc,now).recent,{count:3,average:80,previous:36.7});
  doc.course.gradeJournal.entries.push(journal('new','task-6',60));
  assert.deepEqual(buildEnglishInsights(doc,now).recent,{count:3,average:70,previous:36.7});
});
