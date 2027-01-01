import { lessonById, lessons } from '../content/catalog';
import type { Progress } from './progress';
import { NODE_REVIEW_PASS } from '../../../shared/node-code-review';
import { rankedDifficulties, type DifficultyItem } from '../../../recall/src/core/adaptive-practice';

// Desktop and browser may have seen the same review. The richer record
// wins, rather than summing the two sources and double-counting retries.
export function nodeDifficulties(progress?: Progress, journal: Record<string, unknown>[] = []): DifficultyItem[] {
  const rows = new Map<string,DifficultyItem>();
  for (const entry of journal.slice(-100)) {
    const id=entry?.lessonId, score=entry?.finalScore, at=entry?.checkedAt;
    if (typeof id!=='string' || typeof score!=='number' || !Number.isFinite(score) || score<0 || score>100 ||
        typeof at!=='string' || !Number.isFinite(Date.parse(at))) continue;
    const lesson=lessonById.get(id);
    const prior=rows.get(id);
    if (!lesson || (prior && (entry.primary as {cached?:boolean}|undefined)?.cached)) continue;
    const failed=score<NODE_REVIEW_PASS;
    rows.set(id,{taskId:id,label:lesson.title,checks:(prior?.checks??0)+1,
      misses:(prior?.misses??0)+Number(failed),hints:0,latestScore:score,lastAt:at,
      recentSuccesses:failed?0:(prior?.recentSuccesses??0)+1,basis:'history'});
  }
  for (const [id,lesson] of Object.entries(progress?.lessons??{})) {
    const meta=lessonById.get(id);
    if (!meta) continue;
    const prev=rows.get(id), review=lesson.codeReview;
    const fromCourse=lesson.reviewStats;
    const useCourse=fromCourse && (!prev || fromCourse.checks>prev.checks);
    let row=prev;
    if (useCourse || (!prev && review && review.score!==null)) {
      const score=review?.score??undefined;
      row={taskId:id,label:meta.title,hints:0,latestScore:score,lastAt:review?.checkedAt,
        checks:fromCourse?.checks??1,misses:fromCourse?.misses??Number((score??100)<NODE_REVIEW_PASS),
        recentSuccesses:fromCourse?.successes??Number((score??0)>=NODE_REVIEW_PASS),basis:fromCourse?'history':'latest'};
    }
    if (row) {
      row.recentSuccesses=(row.recentSuccesses??0)+lesson.reviewCount;
      rows.set(id,row);
    }
  }
  return [...rows.values()];
}

export function plannedReviews(progress:Progress, now:Date, priority?:readonly string[]) {
  const due=lessons.filter(l=>{
    const p=progress.lessons[l.id];
    return p?.completedAt && p.nextReviewAt && Date.parse(p.nextReviewAt)<=now.getTime();
  });
  const ids=priority??rankedDifficulties(nodeDifficulties(progress)).map(row=>row.taskId);
  const byId=new Map(due.map(l=>[l.id,l]));
  const focused=ids.flatMap(id=>{
    const lesson=byId.get(id);
    if (!lesson || progress.lessons[id].reviewCount>=2) return [];
    byId.delete(id);
    return [lesson];
  });
  return {queue:[...focused,...byId.values()],warmup:focused[0]};
}
