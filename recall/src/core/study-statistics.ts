import type {SessionRecord} from './contracts';
import type {EnglishAttempt,EnglishDocument} from '../modules/english/types';
import type {TrackId} from './tracks';

export type StudyCourseId=TrackId|`folder:${string}`;
export interface StudySubject {
  id:StudyCourseId;
  title:string;
  activeMs:number;
  progress:string;
  highlights?:string[];
  difficulty?:import('./difficulty').DifficultyItem[];
}
export interface StudyStatistics {
  activeMs:number;
  subjects:StudySubject[];
}

const measured=(ms:number)=>Number.isFinite(ms)&&ms>0;

export function sqlStudyTime(sessions:SessionRecord[],includeDemo=false):number {
  const times=new Map<string,number>();
  for(const session of sessions){
    if(session.moduleId!=='postgresql'||!measured(session.activeMs)||!includeDemo&&session.mode==='demo')continue;
    times.set(session.id,Math.max(times.get(session.id)??0,session.activeMs));
  }
  return [...times.values()].reduce((total,ms)=>total+ms,0);
}

type TimedEnglish={lessonId:string;startedAt:string;endedAt?:string;activeMs:number;mode?:unknown};

export function englishStudyTime(document:EnglishDocument,now=new Date(),includeDemo=false):number {
  const {course}=document;
  const runs=new Map<string,EnglishDocument['runs'][number]>();
  for(const run of document.runs){
    if(!runs.has(run.id)||run.activeMs>runs.get(run.id)!.activeMs)runs.set(run.id,run);
  }
  const archives=(course.migration as {manualAdvances?:{attempt:EnglishAttempt}[]}|null)?.manualAdvances??[];
  const attempts=new Map<string,EnglishAttempt>();
  for(const attempt of [...course.sessions,...archives.map(entry=>entry.attempt),...(document.parkedAttempts??[]),course.activeSession]){
    if(attempt&&(!attempts.has(attempt.id)||attempt.activeMs>attempts.get(attempt.id)!.activeMs))attempts.set(attempt.id,attempt);
  }

  const entries=[
    ...[...runs.values()].map(run=>({item:{...run,lessonId:run.payload.lessonId},run:true})),
    ...[...attempts.values()].map(item=>({item,run:false})),
  ];
  const byLesson=new Map<string,{start:number;end:number;activeMs:number;run:boolean}[]>();
  for(const {item,run} of entries as {item:TimedEnglish;run:boolean}[]){
    if(!measured(item.activeMs)||!includeDemo&&item.mode==='demo')continue;
    const start=Date.parse(item.startedAt);
    const end=item.endedAt?Date.parse(item.endedAt):now.getTime();
    if(!Number.isFinite(start)||!Number.isFinite(end))continue;
    if(!byLesson.has(item.lessonId))byLesson.set(item.lessonId,[]);
    byLesson.get(item.lessonId)!.push({start,end:Math.max(start,end),activeMs:item.activeMs,run});
  }

  let total=0;
  // Desktop records run time and also credits the lesson attempt. Count overlapping
  // records once, keeping older standalone evidence when it is the only record.
  for(const entries of byLesson.values()){
    entries.sort((a,b)=>a.start-b.start);
    let end=-Infinity,runTime=0,attemptTime=0;
    for(const entry of entries){
      if(entry.start>end){
        total+=Math.max(runTime,attemptTime);
        runTime=0;attemptTime=0;
      }
      end=Math.max(end,entry.end);
      if(entry.run)runTime+=entry.activeMs;
      else attemptTime+=entry.activeMs;
    }
    total+=Math.max(runTime,attemptTime);
  }
  return total;
}
