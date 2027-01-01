import type {EnglishDocument,EnglishGradeJournalEntry as Check} from '../modules/english/types';
import {englishDifficulty} from './difficulty';
import {kyivDayKey} from './calendar';
import {englishStudyTime} from './study-statistics';

export const rubricKeys=['task','grammar','vocabulary','clarity','coherence'] as const;
export type RubricKey=typeof rubricKeys[number];
const sections=['review','vocabulary','reading','listening','grammar','speaking','writing','reinforcement'] as const;
export type Section=typeof sections[number];

interface Bucket {
  count:number;
  passed:number;
  average:number;
}
interface Sample {total:number;count:number}
interface Grades extends Bucket {
  checks:number;
  passedFirst:number;
  changed:number;
  recovered:number;
  gain:number;
  local:number;
  localCorrect:number;
  sections:({id:Section}&Bucket)[];
  skills:({id:RubricKey;count:number;average:number})[];
  recent:{count:number;average:number;previous:number} | null;
}

export interface EnglishInsights extends Grades {
  activeMs:number;
  timer:{day:string;ms:number}[];
  lesson:Bucket;
}

function average(total:number,count:number){
  return count ? Math.round(total/count*10)/10 : 0;
}
const empty=():Bucket=>({count:0,passed:0,average:0});
function add(bucket:Bucket,check:Check){
  bucket.count++;
  bucket.passed+=Number(check.result.passed??check.result.correct??false);
  bucket.average+=check.result.score!;
}
function finish(bucket:Bucket){
  return {...bucket,average:average(bucket.average,bucket.count)};
}
function scored(entry:Check){
  const {score,passed,correct,ungraded}=entry.result;
  return entry.source==='ai'&&!ungraded&&typeof score==='number'&&Number.isFinite(score)&&score>=0&&score<=100&&
    (typeof passed==='boolean'||typeof correct==='boolean');
}

// A journal is append-only. Keep repeated submissions of the same task together,
// and compare drafts only while the exercise version and grading rules agree.
export function summarizeEnglishGrades(entries:readonly Check[]){
  const tasks=new Map<string,{first:Check;latest:Check;index:number}>();
  const seen=new Set<string>();
  let checks=0,local=0,localCorrect=0;
  for(const entry of entries){
    if(seen.has(entry.id))continue;
    seen.add(entry.id);
    if(entry.source==='local'){
      if(!entry.result.ungraded&&entry.criterion!=='self-report'&&typeof entry.result.correct==='boolean'){
        local++;
        if(entry.result.correct)localCorrect++;
      }
      continue;
    }
    if(!scored(entry))continue;
    const key=JSON.stringify([entry.attemptId,entry.lessonId,entry.block,entry.taskId]);
    const first=tasks.get(key)?.first;
    const same=first&&first.lessonVersion===entry.lessonVersion&&first.criterion===entry.criterion;
    tasks.set(key,{first:same?first:entry,latest:entry,index:++checks});
  }
  const totals=empty();
  const byLesson=new Map<string,Bucket>();
  const bySection=new Map<string,Bucket>();
  const components=new Map<RubricKey,Sample>();
  let passedFirst=0,changed=0,recovered=0,gain=0;
  const scores:number[]=[];
  for(const {first,latest} of [...tasks.values()].sort((a,b)=>a.index-b.index)){
    const {lessonId,block,rubric,result}=latest;
    const lesson=byLesson.get(lessonId)??empty(),section=bySection.get(block)??empty();
    add(totals,latest);
    add(lesson,latest);
    add(section,latest);
    byLesson.set(lessonId,lesson);
    bySection.set(block,section);
    scores.push(result.score!);
    const initialPass=first.result.passed??first.result.correct;
    if(initialPass)passedFirst++;
    if(first.checkedAnswer.trim()!==latest.checkedAnswer.trim()){
      changed++;
      gain+=result.score!-first.result.score!;
      if(!initialPass&&(result.passed??result.correct))recovered++;
    }
    for(const key of rubricKeys){
      const value=rubric?.[key];
      if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>4)continue;
      const sample=components.get(key)??{total:0,count:0};
      sample.total+=value;
      sample.count++;
      components.set(key,sample);
    }
  }
  const count=Math.min(10,Math.floor(scores.length/2));
  const mean=(values:number[])=>average(values.reduce((a,b)=>a+b,0),values.length);
  const grades:Grades={
    ...finish(totals),checks,passedFirst,changed,recovered,gain:average(gain,changed),local,localCorrect,
    sections:sections.filter(id=>bySection.has(id)).map(id=>({id,...finish(bySection.get(id)!)})),
    skills:rubricKeys.flatMap(id=>{
      const item=components.get(id);
      return item?[{id,count:item.count,average:average(item.total,item.count)}]:[];
    }),
    recent:count>=3?{count,average:mean(scores.slice(-count)),previous:mean(scores.slice(-count*2,-count))}:null,
  };
  return {grades,byLesson,difficulty:englishDifficulty(entries)};
}

export type EnglishGradeSummary=ReturnType<typeof summarizeEnglishGrades>;
const gradeCache=new WeakMap<Check[],{length:number;last?:Check;value:EnglishGradeSummary}>();

function currentGrades(entries:Check[]){
  let cached=gradeCache.get(entries);
  if(!cached||cached.length!==entries.length||cached.last!==entries.at(-1)){
    cached={length:entries.length,last:entries.at(-1),value:summarizeEnglishGrades(entries)};
    gradeCache.set(entries,cached);
  }
  return cached.value;
}

export function buildEnglishInsights(document:EnglishDocument,now=new Date(),recorded?:EnglishGradeSummary):EnglishInsights{
  const {grades,byLesson}=recorded??currentGrades(document.course.gradeJournal?.entries??[]);
  const today=Date.parse(kyivDayKey(now));
  const timer=Array.from({length:14},(_,index)=>{
    const day=new Date(today-(13-index)*86400000).toISOString().slice(0,10);
    return {day,ms:document.days[day]?.activeMs??0};
  });
  const lesson=byLesson.get(document.course.activeSession?.lessonId??'');
  const demo=document.runs.length>0&&document.runs.every(run=>run.mode==='demo');
  return {...grades,activeMs:englishStudyTime(document,now,demo),timer,lesson:lesson?finish(lesson):empty()};
}
