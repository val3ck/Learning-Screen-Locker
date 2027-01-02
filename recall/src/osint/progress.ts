import type {LunaRequest,LunaResponse} from './luna-context';
import {webById} from './web-index';
import type {TraceBook,TraceResult} from './traces';
import {validBoard,type Board} from './board';
import type {Day} from './types';
import {rankedDifficulties} from '../core/adaptive-practice';
import {osintDifficulty} from '../core/difficulty';
import {dayKey,validRecallDate} from '../core/calendar';

export type Notebook={
  visited?:string[];
  trace?:{draft:string;solved:boolean;misses:number;hinted:boolean};
  field?:{won:boolean;misses:number;hinted:boolean};
  pins:string[]; answers:Record<number,string[]>; solved:number[]; attempts:number;
  report:string; notes:string; finished?:string;
};
export type Review={due:string; streak:number; attempts:number; correct:number};
export type Progress={version:1; board?:Board; active:number; cases:Record<number,Notebook>; reviews:Record<string,Review>};
export type Summary={active:number; title:string; done:number; total:number; due:number; attempts:number; correct:number};
export type SiteRequest={day:number;id:string;compare?:string};
export type OsintApi={
  site(request:SiteRequest):Promise<{url:string;home:string}>;
  openSite(request:SiteRequest,home:boolean):Promise<void>;
  openDisk(day?:number):Promise<string>;
  openTrace(day:number,terminal:boolean):Promise<string>;
  checkTrace(day:number,answer:string):Promise<TraceResult>;
  load():Promise<{progress:Progress;review:boolean|'board';briefings:TraceBook}>;
  save(state:Progress,draft?:boolean):Promise<void>;
  ask(input:LunaRequest):Promise<LunaResponse>;
  mentor(day:number,report:string,pins:string[]):Promise<string>;
  onReview(cb:(target:boolean|'board')=>void):void;
};
export const fresh=():Progress=>({version:1,active:1,cases:{},reviews:{}});
export const notebook=():Notebook=>({pins:[],answers:{},solved:[],attempts:0,report:'',notes:''});
const count=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0;
const dict=(x:unknown)=>!!x&&typeof x==='object'&&!Array.isArray(x);
const strings=(x:unknown)=>Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.length<=1800);
const unique=(a:unknown[])=>new Set(a).size===a.length;

export function validProgress(value:unknown,days:Day[]):value is Progress{
  const p=value as Progress;
  if(!p||(p.board!==undefined&&!validBoard(p.board))||p.version!==1||!Number.isInteger(p.active)||!days.some(d=>d.id===p.active)||!dict(p.cases)||!dict(p.reviews))return false;
  for(const [id,n] of Object.entries(p.cases)){
    const day=days.find(d=>String(d.id)===id);
    if(n?.trace!==undefined&&(!n.trace||typeof n.trace.draft!=='string'||n.trace.draft.length>120||
      typeof n.trace.solved!=='boolean'||typeof n.trace.hinted!=='boolean'||!count(n.trace.misses)))return false;
    if(n?.field!==undefined&&(!n.field||typeof n.field.won!=='boolean'||typeof n.field.hinted!=='boolean'||!count(n.field.misses)))return false;
    if(!day||!n||!strings(n.pins)||!unique(n.pins)||!n.pins.every(id=>webById.has(id))||
      (n.visited!==undefined&&(!strings(n.visited)||!unique(n.visited)||!n.visited.every(id=>webById.has(id))))||
      !dict(n.answers)||!Array.isArray(n.solved)||!unique(n.solved)||!n.solved.every(i=>count(i)&&day.checks[i])||
      !Object.entries(n.answers).every(([i,v])=>/^\d+$/.test(i)&&day.checks[+i]&&strings(v))||
      !count(n.attempts)||typeof n.report!=='string'||n.report.length>3200||typeof n.notes!=='string'||n.notes.length>6000||
      (n.finished!==undefined&&!validRecallDate(n.finished)))return false;
  }
  return Object.entries(p.reviews).every(([key,r])=>{
    const [id,i]=key.split('.');
    return /^\d+\.\d+$/.test(key)&&days.find(d=>String(d.id)===id)?.cards[+i]&&r&&
      validRecallDate(r.due)&&count(r.streak)&&count(r.attempts)&&count(r.correct)&&r.correct<=r.attempts;
  });
}

export function dueCards(p:Progress,days:Day[],today=dayKey(new Date())){
  const pending=days.flatMap(day=>!p.cases[day.id]?.finished&&day.id!==p.active?[]:day.cards.flatMap((card,index)=>{
    const key=day.id+'.'+index;
    const due=p.reviews[key]?.due??today;
    return due<=today?[{key,day,card,due}]:[];
  }));
  if(pending.length<2)return pending;
  const ranked=rankedDifficulties(osintDifficulty(p,days));
  const byCard=new Map<string,number>(),byCase=new Map<string,number>();
  ranked.forEach(({taskId},i)=>{
    const [day,part,index]=taskId.split(':');
    if(part==='card')byCard.set(day+'.'+index,i);
    else if(!byCase.has(day))byCase.set(day,i);
  });
  const rank=(key:string)=>byCard.get(key)??(p.reviews[key]?.streak?Infinity:byCase.get(key.split('.')[0])??Infinity);
  // Keep overdue cards first and only personalize cards that are actually due.
  return pending.sort((a,b)=>a.due.localeCompare(b.due)||rank(a.key)-rank(b.key)||a.day.id-b.day.id);
}
export function recordReview(p:Progress,key:string,correct:boolean,today=dayKey(new Date())){
  const prev=p.reviews[key];
  const streak=correct?(prev?.streak??0)+1:0;
  const date=new Date(today+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+[1,1,3,7,14,30][Math.min(streak,5)]);
  p.reviews[key]={streak,due:date.toISOString().slice(0,10),attempts:(prev?.attempts??0)+1,correct:(prev?.correct??0)+Number(correct)};
}
export function summary(p:Progress,days:Day[],scheduled:boolean):Summary {
  const reviews=Object.values(p.reviews);
  return {active:p.active,title:days.find(d=>d.id===p.active)!.title,done:days.filter(d=>p.cases[d.id]?.finished).length,
    total:days.length,due:scheduled?dueCards(p,days).length:0,
    attempts:reviews.reduce((v,r)=>v+r.attempts,0),correct:reviews.reduce((v,r)=>v+r.correct,0)};
}

export function proves(day:Day,expected:string,id:string){
  return expected===id||!!day.evidenceAlternatives?.[expected]?.includes(id);
}
export function evidenceFeedback(day:Day,n:Notebook){
  const remaining=new Set(n.pins);
  const missing=day.evidence.filter(expected=>{
    const used=[...remaining].find(id=>proves(day,expected,id));
    return !used||!remaining.delete(used);
  });
  if(remaining.size)return 'У добірці є зайві матеріали. Звір видавця, дату, місце й номер документа з умовою. Для кожного доказу залиш одну відповідну публікацію.';
  if(missing.length)return 'Ще потрібно джерел — '+missing.length+'. Зверни увагу на формат «'+day.sources.find(s=>s.id===missing[0])?.kind+'».';
  return '';
}
export function finish(day:Day,n:Notebook,attested:boolean,today=dayKey(new Date())){
  if(!day.checks.every((_,i)=>n.solved.includes(i)))return 'Спершу пройди всі перевірки.';
  if(!n.finished&&!n.field?.won)return 'Розгадай польове завдання на дошці цієї справи.';
  if(!n.finished&&!n.trace?.solved)return 'Знайди доказ у файлах закритої теки й перевір його.';
  const gap=evidenceFeedback(day,n);
  if(gap)return gap;
  if(day.report&&(!attested||n.report.trim().length<40))return 'Напиши висновок і звір його з кожним пунктом.';
  n.finished??=today;
  return '';
}
