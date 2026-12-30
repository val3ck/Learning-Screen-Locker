import {appendFileSync,closeSync,existsSync,fsyncSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import Bridge from '../integration/english-bridge.cjs';
import {validGradeJournal} from '../src/modules/english/vendor/engine';
import type {EnglishGradeJournal,EnglishGradeJournalEntry} from '../src/modules/english/types';

export interface AssessmentRecord extends EnglishGradeJournalEntry {}
export interface AssessmentSecondReview {
  recordId:string;at:string;model:string;prompt:string;criteria:string;confirmed:boolean;
  revisedVerdict:string;revisedScore?:number|null;explanation:string;
}
export interface AssessmentFairnessMark {recordId:string;at:string;verdict:'fair'|'unfair';note?:string}
export interface EnrichedAssessmentRecord extends AssessmentRecord {
  criteria?:string;modelPrompt?:string;secondReview?:AssessmentSecondReview;fairness?:AssessmentFairnessMark;
}
type ReviewEvent=({type:'second-review'}&AssessmentSecondReview)|({type:'fairness'}&AssessmentFairnessMark);
const validScore=(n:unknown)=>n===undefined||n===null||typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100;
const safe=(value:string,max:number)=>value.replace(/(?:sk-[A-Za-z0-9_-]{16,}|oc_[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{12,})/gi,'[redacted]').slice(0,max);

export class EnglishAssessmentJournal {
  readonly file:string;
  readonly reviewsFile:string;
  constructor(private readonly root:string){this.file=path.join(root,'assessment-journal.json');this.reviewsFile=path.join(root,'english-assessment-reviews.jsonl');}

  readEntries():readonly EnglishGradeJournalEntry[]{return this.readJournal().entries;}

  publish(pending:EnglishGradeJournal):readonly EnglishGradeJournalEntry[]{
    if(!pending.entries.length)return [];
    const existing=this.readJournal();
    const merged:EnglishGradeJournal=Bridge.mergeGradeJournal(existing,pending);
    if(merged.entries.length===existing.entries.length)return existing.entries;
    mkdirSync(this.root,{recursive:true});const temporary=path.join(this.root,'assessment-journal-'+randomUUID()+'.tmp');
    try{const handle=openSync(temporary,'wx',0o600);try{writeFileSync(handle,JSON.stringify(merged,null,2),'utf8');fsyncSync(handle);}finally{closeSync(handle);}renameSync(temporary,this.file);}
    finally{try{unlinkSync(temporary);}catch{}}
    // Reuse the validated entries already in memory, avoiding a second disk read.
    return merged.entries;
  }

  append(entry:EnglishGradeJournalEntry):Promise<void>{
    const pending:EnglishGradeJournal={version:1,entries:[entry],prompts:{},inputs:{}};
    this.publish(pending);return Promise.resolve();
  }
  async recent(limit=30):Promise<EnglishGradeJournalEntry[]>{
    const journal=this.readJournal();return journal.entries.slice(-boundedLimit(limit)).reverse();
  }
  private readJournal():EnglishGradeJournal{
    try{return validGradeJournal(JSON.parse(readFileSync(this.file,'utf8'))) as EnglishGradeJournal;}
    catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return {version:1,entries:[],prompts:{},inputs:{}};throw error;}
  }
  private events():ReviewEvent[]{
    if(!existsSync(this.reviewsFile))return [];
    const output:ReviewEvent[]=[];
    for(const line of readFileSync(this.reviewsFile,'utf8').split(/\r?\n/).filter(Boolean).slice(-20000)){
      try{
        const e=JSON.parse(line) as ReviewEvent;
        if(typeof e.recordId!=='string'||!e.recordId||typeof e.at!=='string'||Number.isNaN(Date.parse(e.at)))continue;
        if(e.type==='second-review'&&typeof e.model==='string'&&typeof e.prompt==='string'&&typeof e.criteria==='string'&&typeof e.confirmed==='boolean'&&typeof e.revisedVerdict==='string'&&validScore(e.revisedScore)&&typeof e.explanation==='string')output.push(e);
        else if(e.type==='fairness'&&(e.verdict==='fair'||e.verdict==='unfair')&&(e.note===undefined||typeof e.note==='string'))output.push(e);
      }catch{}
    }
    return output;
  }  private writeEvent(event:ReviewEvent){
    mkdirSync(this.root,{recursive:true});const handle=openSync(this.reviewsFile,'a',0o600);
    try{appendFileSync(handle,JSON.stringify(event)+'\n','utf8');fsyncSync(handle);}finally{closeSync(handle);}
  }
  async recordSecondReview(input:Omit<AssessmentSecondReview,'at'>&{at?:string}):Promise<AssessmentSecondReview>{
    if(!(await this.findById(input.recordId)))throw Error('Оцінювання вже не знайдено в журналі.');
    if(typeof input.model!=='string'||typeof input.prompt!=='string'||typeof input.criteria!=='string'||typeof input.confirmed!=='boolean'||
      typeof input.revisedVerdict!=='string'||!validScore(input.revisedScore)||typeof input.explanation!=='string')throw Error('Некоректний повторний перегляд.');
    const entry:AssessmentSecondReview={recordId:input.recordId,at:input.at&& !Number.isNaN(Date.parse(input.at))?input.at:new Date().toISOString(),
      model:safe(input.model,140),prompt:safe(input.prompt,12000),criteria:safe(input.criteria,12000),confirmed:input.confirmed,
      revisedVerdict:safe(input.revisedVerdict,1200),...(input.revisedScore===undefined?{}:{revisedScore:input.revisedScore}),explanation:safe(input.explanation,3000)};
    this.writeEvent({type:'second-review',...entry});return entry;
  }
  async recordFairness(recordId:string,verdict:'fair'|'unfair',note?:string):Promise<AssessmentFairnessMark>{
    if(!(await this.findById(recordId)))throw Error('Оцінювання вже не знайдено в журналі.');
    if(verdict!=='fair'&&verdict!=='unfair')throw Error('Некоректна позначка справедливості.');
    const mark:AssessmentFairnessMark={recordId,verdict,at:new Date().toISOString(),...(note?{note:safe(note,1000)}:{})};
    this.writeEvent({type:'fairness',...mark});return mark;
  }
  async findById(id:string):Promise<EnrichedAssessmentRecord|undefined>{
    if(typeof id!=='string'||id.length>100)return undefined;
    const entry=this.readJournal().entries.find(e=>e.id===id);if(!entry)return undefined;
    return this.enrich(entry);
  }
  async recentWithAudit(limit=30):Promise<EnrichedAssessmentRecord[]>{
    return this.readJournal().entries.slice(-boundedLimit(limit)).reverse().map(entry=>this.enrich(entry));
  }
  private enrich(entry:AssessmentRecord):EnrichedAssessmentRecord{
    const events=this.events().filter(e=>e.recordId===entry.id),review=[...events].reverse().find((e):e is ReviewEvent&AssessmentSecondReview=>e.type==='second-review'),
      fairness=[...events].reverse().find((e):e is ReviewEvent&AssessmentFairnessMark=>e.type==='fairness');
    const prompts=this.readJournal().prompts,modelPrompt=entry.ai?.systemPromptId?prompts[entry.ai.systemPromptId]:undefined;
    return {...entry,criteria:entry.criterion,modelPrompt,...(review?{secondReview:review}:{}),...(fairness?{fairness}:{})};
  }
}
function boundedLimit(limit:number){return Number.isInteger(limit)?Math.max(1,Math.min(100,limit)):30;}