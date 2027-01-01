import assert from 'node:assert/strict';
import test from 'node:test';
import type {SessionRecord} from '../src/core/contracts';
import type {EnglishGradeJournalEntry} from '../src/modules/english/types';
import type {FolderCourseView} from '../src/core/folder-courses';
import type {Day} from '../src/osint/types';
import {fresh,notebook} from '../src/osint/progress';
import {ticketProjects,type TicketState} from '../src/core/daily-tickets';
import {recordCheck} from '../src/core/check-history';
import type {DockerProgress} from '../src/core/docker-course';
import {sqlDifficulty,englishDifficulty,folderDifficulty,osintDifficulty,dockerDifficulty,ticketDifficulty} from '../src/core/difficulty';

test('SQL counts graded work once per session, excludes runs and technical errors, and sums cumulative hints only once',()=>{
  const check={taskId:'task',check:true,answer:'PRIVATE',hints:1,at:'2026-11-11',status:'incorrect'};
  const session={id:'same',moduleId:'postgresql',mode:'daily',tasks:[{id:'task',templateId:'write',title:'Каталог'}],
    taskElapsedMs:[3500],hintLevels:[2],attempts:[check,{...check,technical:true},{...check,check:false},
      {...check,status:'correct',hints:2}]} as SessionRecord;
  const [result]=sqlDifficulty([session,session,{...session,id:'new'},{...session,id:'demo',mode:'demo'}]);
  assert.equal(result.checks,4);
  assert.equal(result.misses,2);
  assert.equal(result.hints,4);
  assert.equal(result.elapsedMs,7000);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
});

test('English preserves real retries and ignores duplicate journal records, ungraded work and self-assessments',()=>{
  const entry={id:'first',checkedAt:'2026-11-11',lessonId:'lesson',lessonTitle:'History',block:'Grammar',
    taskId:'3',checkedAnswer:'PRIVATE',source:'ai',result:{score:55,passed:false}} as EnglishGradeJournalEntry;
  const rows=englishDifficulty([entry,entry,{...entry,id:'skip',criterion:'self-report'},
    {...entry,id:'none',result:{ungraded:true,passed:false,score:0}},
    {...entry,id:'second',checkedAt:'2026-11-12',result:{score:86,passed:true,assisted:true}},
    {...entry,id:'third',source:'local',taskId:'4',result:{correct:true}}]);
  assert.equal(rows.length,2);
  assert.equal(rows[0].checks,2);
  assert.equal(rows[0].misses,1);
  assert.equal(rows[0].hints,1);
  assert.equal(rows[0].latestScore,86);
  assert.equal(rows[1].misses,0);
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
});

test('folder courses and OSINT distinguish unattempted exercises, misses, hints and later successes',()=>{
  const course={lessons:[{id:'a',title:'Lesson',activities:[
    {id:'a',misses:0,passed:false},{id:'b',misses:2,passed:true}]}]} as FolderCourseView;
  assert.deepEqual(folderDifficulty(course).map(row=>[row.checks,row.misses]),[[3,2]]);
  const p=fresh();
  p.cases[1]={...notebook(),notes:'PRIVATE',attempts:4,solved:[0,1],field:{won:true,misses:2,hinted:true},
    trace:{draft:'PRIVATE',solved:false,misses:1,hinted:false}};
  p.reviews['1.0']={attempts:2,correct:1,due:'2026-11-10',streak:1};
  const rows=osintDifficulty(p,[{id:1,title:'Case',cards:[{}]} as Day]);
  assert.deepEqual(rows.map(r=>[r.checks,r.misses,r.hints]),[[4,2,0],[3,2,1],[1,1,0],[2,1,0]]);
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
});

test('Legacy Docker and tickets expose only the latest observation and never the report body',()=>{
  const report={checkedAt:'2026-11-10',passed:false,checks:[{detail:'PRIVATE'},{detail:'PRIVATE'}]};
  const docker=dockerDifficulty({reports:{1:report}} as DockerProgress);
  const id=ticketProjects[0].tickets[0].id;
  const tickets=ticketDifficulty({results:{[id]:{report,assisted:true,at:report.checkedAt}}} as unknown as TicketState);
  for(const rows of [docker,tickets]){
    assert.deepEqual(rows.map(r=>[r.checks,r.misses,r.basis]),[[1,1,'latest']]);
    assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
  }
  assert.equal(tickets[0].hints,1);
});

test('Docker and Tickets retain failures across retries, upgrades and later success without storing answers',()=>{
  const first={passed:false,checkedAt:'2026-11-09',checks:[{label:'test',passed:false,detail:'PRIVATE'}]};
  const retry={...first,history:recordCheck(first,false,'2026-11-10')};
  const report={...first,passed:true,checkedAt:'2026-11-11',history:recordCheck(retry,true,'2026-11-11')};
  const docker=dockerDifficulty({reports:{1:report}} as DockerProgress);
  const id=ticketProjects[0].tickets[0].id;
  const tickets=ticketDifficulty({results:{[id]:{report,at:report.checkedAt}},
    live:{repo:ticketProjects[0].repo,number:42,report}} as unknown as TicketState);
  assert.equal(tickets.length,2);
  for(const row of [...docker,...tickets]){
    assert.deepEqual([row.checks,row.misses,row.lastAt,row.basis],[3,2,'2026-11-11','history']);
    assert.doesNotMatch(JSON.stringify(row),/PRIVATE/);
  }
  assert.deepEqual(recordCheck(undefined,true,'today'),{checks:1,misses:0,lastAt:'today'});
  assert.deepEqual(recordCheck(report,false,'next'),{checks:4,misses:3,lastAt:'next'});
  assert.equal(report.passed,true);
});
