import {randomUUID} from 'node:crypto';
import {diffAssistContent,emptyAssistVersions,makeAssistRevision,validAssistVersions,type AssistRevision,type AssistVersionContent,type AssistVersionsState} from '../src/core/assist-versions';
import type {Store} from './store';
const FILE='modules/ai-helper/versions.json';
export class AssistVersionsService{
 private queue:Promise<unknown>=Promise.resolve();
 private serialize<T>(work:()=>Promise<T>):Promise<T>{
  const next=this.queue.catch(()=>{}).then(work);
  this.queue=next;
  return next;
 }
 constructor(private store:Store,private limit:()=>number){}
 private read():Promise<AssistVersionsState>{return this.store.read(FILE,emptyAssistVersions(),validAssistVersions);}
 async list(scope?:string){const s=await this.read();return s.entries.filter(e=>!scope||e.scope===scope).sort((a,b)=>a.scope.localeCompare(b.scope)||a.version-b.version);}
 async commit(scope:string,content:AssistVersionContent,source:AssistRevision['source']='user',parentId?:string){return this.serialize(async()=>{const r=makeAssistRevision(await this.read(),{...content,scope,source,...(parentId?{parentId}:{})},randomUUID(),new Date(),this.limit());await this.store.write(FILE,r.state);return r.revision;});}
 async diff(scope:string,fromId:string,toId:string){const a=await this.list(scope),from=a.find(e=>e.id===fromId),to=a.find(e=>e.id===toId);if(!from||!to)throw Error('Одну з версій не знайдено.');return {from,to,lines:diffAssistContent(from,to)};}
 async rollback(scope:string,id:string){const old=(await this.list(scope)).find(e=>e.id===id);if(!old)throw Error('Версію для відкату не знайдено.');return this.commit(scope,{course:old.course,lessonId:old.lessonId,taskId:old.taskId,title:old.title,prompt:old.prompt,systemPrompt:old.systemPrompt,guidance:old.guidance,changeNote:'Відкат до v'+old.version},'rollback',old.id);}
 async syncLimit(limit:number){return this.serialize(async()=>{if(!Number.isInteger(limit)||limit<1||limit>20)throw Error('Ліміт версій має бути від 1 до 20.');const s=await this.read(),groups=new Map<string,AssistRevision[]>();for(const e of s.entries)groups.set(e.scope,[...(groups.get(e.scope)??[]),e]);const entries=[...groups.values()].flatMap(v=>v.sort((a,b)=>b.version-a.version).slice(0,limit));if(entries.length!==s.entries.length)await this.store.write(FILE,{version:1,entries} satisfies AssistVersionsState);return entries.length;});}
}
