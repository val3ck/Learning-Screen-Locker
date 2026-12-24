import type {LiveContext} from './live-help';

export const shapes=['pointer','arrow','underline','box','note','diagram'] as const;
export type Shape=typeof shapes[number];
export function annotation(raw:string){
  const match=/^\s*\[(pointer|arrow|underline|box|note|diagram)\]\s*/i.exec(raw);
  return {shape:(match?.[1].toLowerCase()??'note') as Shape,text:raw.slice(match?.[0].length??0).trim()};
}
export function visualHint(raw:string){
  const match=/^HINT\s*\|\s*(pointer|arrow|underline|box|note|diagram)\s*\|\s*([^|\n]{2,90})\|\s*([^|]{5,300})$/i.exec(raw.trim());
  if(!match||/SILENT|https?:|\x60|<\/?\w+>/i.test(raw))return;
  return {shape:match[1].toLowerCase() as Shape,quote:match[2].trim(),text:match[3].trim()};
}
export const taskKey=(ctx:LiveContext)=>JSON.stringify([ctx.scope,ctx.key]);
export class LessonMemory {
  private cards=new Map<string,string[]>();
  private summary=new Map<string,string>();
  turns(ctx:LiveContext){return (this.cards.get(taskKey(ctx))??[]).slice()}
  record(ctx:LiveContext,q:string,a:string){
    const id=taskKey(ctx);
    this.cards.set(id,[...this.turns(ctx),q.slice(0,480),a.slice(0,480)].slice(-6));
    this.summary.delete(id);
    this.summary.set(id,ctx.key.slice(0,48)+' · '+a.slice(0,160));
    if(this.cards.size>64)this.cards.delete(this.cards.keys().next().value!);
    if(this.summary.size>5)this.summary.delete(this.summary.keys().next().value!);
  }
  recall(ctx:LiveContext){return [...this.summary].filter(([k])=>k!==taskKey(ctx)).map(([,v])=>v).join('\n')}
  clear(){this.cards.clear();this.summary.clear()}
}

// A pause, cursor movement or a change outside the faulty expression is not another attempt.
export class HintProgress {
  private seen=new Map<string,{fragment:string;level:number}>();
  level(key:string,fragment:string,requested=false){
    const last=this.seen.get(key);
    if(last&&!requested&&(last.fragment===fragment||last.level>=2))return 0;
    const level=last?2:1;
    this.seen.set(key,{fragment,level});
    if(this.seen.size>64)this.seen.delete(this.seen.keys().next().value!);
    return level;
  }
  clear(){this.seen.clear()}
}

export class SpeechGate {
  private frames=0;
  check(rms:number){
    this.frames=rms>.012?this.frames+1:0;
    return this.frames>=2;
  }
}
export function safeProfile(value:unknown){
  return typeof value==='string'?value.replace(/[\x00-\x1f]/g,' ').trim().slice(0,420):'';
}
export function metrics(ms:number[]){
  const sorted=ms.slice().sort((x,y)=>x-y);
  const percentile=(p:number)=>sorted[Math.ceil(sorted.length*p)-1]??null;
  return {samples:ms.length,p50:percentile(.5),p95:percentile(.95)};
}
