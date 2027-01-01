import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/content/catalog';
import { nodeDifficulties,plannedReviews } from '../src/lib/adaptive-review';
import { completeLesson,finishWarmup,freshProgress,parseProgress,recordCodeReview,updateLesson } from '../src/lib/progress';
import { buildSession } from '../src/lib/session';
import { mergeProgress } from '../src/lib/progress-merge';

const day=(n:number)=>new Date(Date.UTC(2026,11,n));
const evidence=(n:number,score:number)=>({checkedAt:day(n).toISOString(),score});
const [first,hard,active]=lessons;
function profile(){
  let p=freshProgress();
  for(const lesson of [first,hard]){
    p=updateLesson(p,lesson.id,{read:true,checks:[0,1]});
    if(lesson===hard)p=recordCodeReview(p,lesson.id,evidence(1,33));
    p=recordCodeReview(p,lesson.id,evidence(2,90));
    p=completeLesson(p,lesson,day(2));
  }
  return updateLesson(p,active.id,{read:true,checks:[0],notes:'unchanged'});
}

test('Node warm-up prioritizes only due, completed difficulties, then yields to the main lesson',()=>{
  const p=parseProgress(JSON.parse(JSON.stringify(profile())));
  assert.equal(plannedReviews(p,day(2)).warmup,undefined);
  assert.equal(plannedReviews(p,day(3)).warmup,hard);
  const plan=buildSession(p,60,day(3));
  assert.equal(plan[0].lessonId,hard.id);
  assert.equal(plan[1].lessonId,active.id);
  const next=finishWarmup(p,hard.id,true,day(3));
  assert.equal(next.lastLessonId,active.id);
  assert.deepEqual(next.lessons[active.id],p.lessons[active.id]);
  assert.equal(next.lessons[hard.id].completedAt,p.lessons[hard.id].completedAt);
  assert.equal(plannedReviews(next,day(12)).warmup,undefined);
  assert.equal(plannedReviews(finishWarmup(p,hard.id,false,day(3)),day(4)).warmup,hard);
  assert.equal(plannedReviews(p,day(3),[active.id,first.id]).warmup,first);
});

test('Node copies counters through sync without counting duplicate, cached, revised or mirrored code grades twice',()=>{
  const p=profile();
  const entry=(n:number,score:number)=>({lessonId:hard.id,finalScore:score,checkedAt:day(n).toISOString()});
  const rows=nodeDifficulties(p,[entry(1,33),{...entry(1,33),primary:{cached:true}},entry(2,90)]);
  const task=rows.find(row=>row.taskId===hard.id)!;
  assert.deepEqual([task.checks,task.misses,task.recentSuccesses],[2,1,1]);
  const failed=recordCodeReview(p,active.id,evidence(3,32));
  const cached=recordCodeReview(failed,active.id,evidence(3,32),'cached');
  const fixed=recordCodeReview(cached,active.id,evidence(4,84),'revised');
  const synced=mergeProgress(p,p,fixed);
  assert.deepEqual(synced.lessons[active.id].reviewStats,{checks:1,misses:0,successes:1});
});
