import type {SessionRecord} from './contracts';
import type {FolderCourseView} from './folder-courses';
import type {EnglishGradeJournalEntry} from '../modules/english/types';
import type {Progress} from '../osint/progress';
import type {Day} from '../osint/types';
import {dockerDays,type DockerDay,type DockerProgress} from './docker-course';
import {checkEvidence} from './check-history';
import {ticketProjects,type TicketState} from './daily-tickets';

// Only these counters and public task labels may leave the course store.
import type {DifficultyItem} from './adaptive-practice';
export type {DifficultyItem} from './adaptive-practice';

function add(rows:Map<string,DifficultyItem>,item:DifficultyItem){
  const current=rows.get(item.taskId);
  if(!current){rows.set(item.taskId,item);return;}
  current.checks+=item.checks;
  current.misses+=item.misses;
  current.hints+=item.hints;
  if(item.elapsedMs!==undefined)current.elapsedMs=(current.elapsedMs??0)+item.elapsedMs;
  // Inputs are chronological. A retry only counts as mastered once the
  // learner succeeds again independently on a later attempt.
  if(item.recentSuccesses!==undefined)current.recentSuccesses=item.recentSuccesses
    ?Math.min(2,(current.recentSuccesses??0)+item.recentSuccesses):0;
  if(item.lastAt&&(!current.lastAt||current.lastAt<=item.lastAt)){
    current.label=item.label;
    current.topicIds=item.topicIds;
    current.lastAt=item.lastAt;
    current.latestScore=item.latestScore;
  }
}

export function sqlDifficulty(sessions:SessionRecord[],includeDemo=false,byTopic=false):DifficultyItem[]{
  const rows=new Map<string,DifficultyItem>();
  // The active session can also be present in history. It is supplied last.
  const ordered=[...new Map(sessions.map(s=>[s.id,s])).values()].sort((a,b)=>(a.startedAt??'').localeCompare(b.startedAt??''));
  for(const session of ordered){
    if(session.moduleId!=='postgresql'||(!includeDemo&&session.mode==='demo'))continue;
    session.tasks.forEach((task,i)=>{
      const checks=session.attempts.filter(a=>a.taskId===task.id&&a.check&&!a.technical&&a.status!=='ran');
      if(!checks.length)return;
      // Both time and hints are cumulative within an exercise.
      const last=checks[checks.length-1];
      const hints=Math.max(session.hintLevels[i]??0,last.hints??0);
      const misses=checks.filter(a=>a.status!=='correct').length;
      const topic=byTopic?task.topicIds?.[0]:undefined;
      add(rows,{taskId:topic||task.templateId||task.id,topicIds:task.topicIds,label:task.title,checks:checks.length,
        misses,hints,recentSuccesses:Number(!misses&&!hints),
        elapsedMs:Math.max(session.taskElapsedMs[i]??0,last.elapsedMs??0),lastAt:last.at,basis:'history'});
    });
  }
  return [...rows.values()];
}

export function englishDifficulty(entries:readonly EnglishGradeJournalEntry[]):DifficultyItem[]{
  const rows=new Map<string,DifficultyItem>();
  const seen=new Set<string>();
  for(const entry of [...entries].sort((a,b)=>(a.checkedAt??'').localeCompare(b.checkedAt??''))){
    if(seen.has(entry.id)||entry.criterion==='self-report'||entry.result.ungraded)continue;
    const {score,passed,correct,assisted}=entry.result;
    const validScore=typeof score==='number'&&Number.isFinite(score)&&score>=0&&score<=100;
    const scoreOnly=entry.criterion==='speaking-reply-relevance-clarity-language'&&validScore;
    if((typeof (passed??correct)!=='boolean'&&!scoreOnly)||(entry.source==='ai'&&!validScore))continue;
    seen.add(entry.id);
    const {lessonId,lessonTitle,block,taskId,checkedAt}=entry;
    add(rows,{taskId:[lessonId,block,taskId].join(':'),label:[lessonTitle,block,taskId].join(' · '),
      checks:1,misses:Number((passed??correct)===false),hints:Number(!!assisted),lastAt:checkedAt,
      recentSuccesses:Number((passed??correct??scoreOnly)&&!assisted&&(!validScore||score>=70)),
      latestScore:validScore?score:undefined,basis:'history'});
  }
  return [...rows.values()];
}

export function folderDifficulty(course:FolderCourseView):DifficultyItem[]{
  const rows:DifficultyItem[]=[];
  for(const lesson of course.lessons){
    lesson.activities.forEach((activity,i)=>{
      const checks=activity.misses+Number(activity.passed);
      if(checks)rows.push({taskId:lesson.id+':'+activity.id,label:lesson.title+' · вправа '+(i+1),
        checks,misses:activity.misses,hints:0,recentSuccesses:activity.recentSuccesses,basis:'progress'});
    });
  }
  return rows;
}

export function osintDifficulty(progress:Progress,days:Day[]):DifficultyItem[]{
  const rows:DifficultyItem[]=[];
  for(const day of days){
    const entry=progress.cases[day.id];
    const record=(part:string,label:string,checks:number,misses:number,hinted=false,recentSuccesses=0)=>{
      if(checks||hinted)rows.push({taskId:day.id+':'+part,label:day.title+' · '+label,checks,
        misses:Math.max(0,misses),hints:Number(hinted),recentSuccesses,basis:'progress'});
    };
    if(entry){
      const {field,trace,attempts,solved}=entry;
      record('case','перевірки',attempts,attempts-solved.length);
      if(field)record('field','пошук',field.misses+Number(field.won),field.misses,field.hinted);
      if(trace)record('trace','доказ у файлах',trace.misses+Number(trace.solved),trace.misses,trace.hinted);
    }
    day.cards.forEach((_,i)=>{
      const review=progress.reviews[day.id+'.'+i];
      if(review)record('card:'+i,'повторення '+(i+1),review.attempts,review.attempts-review.correct,false,review.streak);
    });
  }
  return rows;
}

// These stores overwrite each report. A failed check is one observation,
// even if the test runner lists several failing assertions.
export function dockerDifficulty(progress:DockerProgress):DifficultyItem[]{
  const rows:DifficultyItem[]=[];
  dockerDays.forEach((day,i)=>{
    const report=progress.reports[(i+1) as DockerDay];
    if(report)rows.push({taskId:'day-'+(i+1),label:day.title,hints:0,
      ...checkEvidence(report,report.checkedAt)});
  });
  return rows;
}

export function ticketDifficulty(state:TicketState):DifficultyItem[]{
  const rows:DifficultyItem[]=[];
  for(const ticket of ticketProjects.flatMap(project=>project.tickets)){
    const result=state.results[ticket.id];
    if(result?.report)rows.push({taskId:ticket.id,label:ticket.title,hints:Number(!!result.assisted),
      ...checkEvidence(result.report,result.at)});
  }
  const live=state.live;
  if(live?.report){
    const ref=live.repo+'#'+live.number;
    rows.push({taskId:ref,label:ref,hints:0,...checkEvidence(live.report)});
  }
  return rows;
}
