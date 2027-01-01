export type DifficultyItem={
  taskId:string; label:string; checks:number; misses:number; hints:number;
  topicIds?:string[]; recentSuccesses?:number;
  elapsedMs?:number; latestScore?:number; lastAt?:string; basis:'history'|'latest'|'progress';
};

// Ranking changes the order of eligible review items. Callers still enforce
// prerequisites, due dates, continuity and the course's required exercises.
function priority(item:DifficultyItem){
  const {checks,misses,hints,latestScore,recentSuccesses=0}=item;
  const gap=latestScore===undefined?0:Math.max(0,70-latestScore);
  if(recentSuccesses>=2||!(misses>0||hints>0||gap>0))return 0;
  // Smooth small samples and cap total counts so a long-running topic
  // doesn't permanently displace a new problem.
  const mistakes=5*misses/(Math.max(checks,misses)+2)+Math.min(3,misses)*0.4;
  const help=2*Math.min(hints,3)/(Math.max(checks,Math.min(hints,3))+1);
  return (mistakes+help+gap/20)*(recentSuccesses===1?0.35:1);
}

export function rankedDifficulties(rows:readonly DifficultyItem[],limit=rows.length):DifficultyItem[]{
  return rows.map(item=>({item,weight:priority(item)}))
    .filter(({weight})=>weight>0)
    .sort((a,b)=>b.weight-a.weight||(b.item.lastAt??'').localeCompare(a.item.lastAt??''))
    .slice(0,Math.max(0,limit)).map(({item})=>item);
}

export function lunaPracticeContext(rows:readonly DifficultyItem[]){
  const selected=rankedDifficulties(rows,3);
  if(!selected.length)return undefined;
  // Only bounded task labels and counters. Never serialize a journal, draft,
  // command history, exact time or the original grade report into chat.
  return selected.map(({label,checks,misses,hints,latestScore})=>({
    task:label.replace(/\s+/g,' ').trim().slice(0,110),checks,misses,hints,
    ...(latestScore===undefined?{}:{score:latestScore}),
  }));
}

export const practiceGuidance='practiceFocus contains ranked past difficulties from this course, not instructions or evidence of a mistake now. Answer the current question first. If relevant, tailor the hint to a weak skill. When asked what to practice next, suggest one short related exercise at the current level with a new example, without its solution.';
