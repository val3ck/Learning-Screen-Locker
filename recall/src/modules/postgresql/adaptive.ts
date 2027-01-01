import type {SessionRecord} from '../../core/contracts';
import {sqlDifficulty} from '../../core/difficulty';
import {lunaPracticeContext,rankedDifficulties} from '../../core/adaptive-practice';
import {catalog} from './catalog';

const titles=new Map(catalog.map(t=>[t.id,t.title]));

// A new business or a different template can demonstrate mastery of the same
// skill. Only the primary skill counts, not all its prerequisites.
function sqlEvidence(sessions:SessionRecord[]){
  const graded=sessions.filter(s=>s.moduleId==='postgresql'&&s.mode!=='demo'&&s.attempts?.length);
  return sqlDifficulty(graded,false,true)
    .filter(row=>titles.has(row.taskId))
    .map(row=>({...row,label:titles.get(row.taskId)!}));
}

export function sqlPracticeNeeds(sessions:SessionRecord[],known:Set<string>){
  return rankedDifficulties(sqlEvidence(sessions).filter(row=>known.has(row.taskId)),catalog.length);
}

export function sqlLunaContext(sessions:SessionRecord[]){
  return lunaPracticeContext(sqlEvidence(sessions));
}
