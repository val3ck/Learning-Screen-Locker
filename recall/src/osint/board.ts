import {documents} from './dossier';
import {pages} from './press';

export const subjects=['editor','artist','unknown'] as const;
export type Subject=typeof subjects[number];
export const labels:Record<Subject,string>={editor:'Редакторка',artist:'Ілюстраторка',unknown:'Не доведено'};
export const claims=['Хто намалював схему Т7?', 'Хто відредагував текст до схеми?', 'Хто поширив макет до публікації?'];
const verdict:Subject[]=['artist','editor','unknown'];
const proof:Record<string,Subject>={
  draft:'editor', log:'editor', stamp:'artist', poster:'artist', copy:'unknown', rumor:'unknown',
};
export type Position=[number,number];
export type Board={
  compare?:string[];
  pins:string[]; links:Record<string,Subject>; layout:Record<string,Position>; notes:string;
  hints:string[]; attempts:number; solved:boolean; best:number;
};
export const newBoard=(best=0):Board=>({
  pins:['rumor'],links:{},layout:{},notes:'',hints:[],attempts:0,solved:false,best,
});
export function missingLink(g:Board){
  return g.pins.find(id=>!g.links[id]);
}
export function score(g:Board){
  return Math.max(1,3-Number(g.hints.length>0)-Number(g.attempts>0));
}
export function inspectBoard(g:Board,answers:(Subject|undefined)[]){
  if(g.pins.length!==documents.length)return {message:'Збери всі шість матеріалів. Шукай позначки із самих документів.'};
  const missing=missingLink(g);
  if(missing)return {message:'Для цього матеріалу ще немає нитки.',focus:missing};
  if(answers.length!==claims.length||claims.some((_,i)=>!answers[i]))return {message:'Дай відповідь на кожне запитання редакції.'};
  const conflict=g.pins.find(id=>g.links[id]!==proof[id]);
  if(conflict)return {message:'Одна з ниток не підкріплена джерелами. Перевір виділену картку.',focus:conflict};
  const index=verdict.findIndex((answer,i)=>answers[i]!==answer);
  if(index!==-1)return {message:'Дошка зібрана правильно. Перевір висновок №'+(index+1)+' за документами на ній.'};
  return {message:''};
}
export function validBoard(value:unknown):value is Board{
  const b=value as Board;
  const object=(x:unknown)=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const keys=(a:unknown)=>Array.isArray(a)&&a.length<=documents.length&&new Set(a).size===a.length&&a.every(id=>documents.some(d=>d.id===id));
  if(!b||!keys(b.pins)||!b.pins.includes('rumor')||!keys(b.hints)||!object(b.layout)||!object(b.links)||
    typeof b.notes!=='string'||b.notes.length>1200||!Number.isSafeInteger(b.attempts)||b.attempts<0||
    typeof b.solved!=='boolean'||!Number.isInteger(b.best)||b.best<0||b.best>3)return false;

  if(b.compare!==undefined&&(!Array.isArray(b.compare)||b.compare.length>2||new Set(b.compare).size!==b.compare.length||
    !b.compare.every(id=>pages.some(p=>p.id===id))))return false;
  return Object.entries(b.links).every(([id,to])=>b.pins.includes(id)&&subjects.includes(to))&&
    Object.entries(b.layout).every(([id,xy])=>b.pins.includes(id)&&Array.isArray(xy)&&xy.length===2&&xy.every(x=>Number.isFinite(x)&&x>=0&&x<=1))&&
    (!b.solved||(b.best>0&&!inspectBoard(b,verdict).message));
}
