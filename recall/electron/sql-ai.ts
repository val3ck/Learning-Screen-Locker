import path from 'node:path';
import {forLunaModel,LUNA_PROVIDERS,lunaModel} from '../../shared/luna-chat';
import {Worker} from 'node:worker_threads';
import type {ModuleState,SessionRecord,Settings,SQLAIStatus,Task} from '../src/core/contracts';
import {dayKey} from '../src/core/calendar';
import {availableTopicIds,createSession} from '../src/core/session';
import {getModule} from '../src/modules/registry';
import {extraTask} from '../src/modules/postgresql/continuation';
import {practiceProfile} from '../src/modules/postgresql/practice-profile';
import {sqlLunaContext} from '../src/modules/postgresql/adaptive';
import {AI_TOPICS,compileAIRecord,generationPrompt,type AIIntent,type AIRecord,type ScenarioMenu} from '../src/modules/postgresql/ai-plan';
import {domains} from '../src/modules/postgresql/fixtures';
import {scenarioTask,VARIANTS_PER_TOPIC} from '../src/modules/postgresql/templates';
import type {SQLPayload} from '../src/modules/postgresql/types';
import {Store} from './store';

type ScenarioPick={topicId:string;variant:number;templateKey:string;domainId:string};
interface Bank {version:1;day:string;requests:number;records:AIRecord[];used:string[];picks?:ScenarioPick[]}
const sql=(task:Task)=>task.payload as SQLPayload;
const isBug=(task:Task)=>task.templateId.includes(':bug:');
const recordDomain=(r:AIRecord)=>(r?.draft as {domainId?:string})?.domainId??r?.intent?.domainId;

// Unseen domains first, then least recently practised. Break ties by rotating the catalog.
export function domainOrder(sessions:SessionRecord[],seed:number,reserved:string[]=[]){
  const last=new Map<string,number>();
  for(const s of sessions){
    if(s.moduleId!=='postgresql'||s.mode==='demo')continue;
    const at=Date.parse(s.startedAt)||0;
    for(const t of s.tasks){
      const id=sql(t)?.domainId;
      if(id)last.set(id,Math.max(at,last.get(id)??0));
    }
  }
  for(const id of reserved)last.set(id,Infinity);
  const ids=domains.map(d=>d.id),offset=seed%ids.length;
  return [...ids.slice(offset),...ids.slice(0,offset)].sort((a,b)=>(last.get(a)??-1)-(last.get(b)??-1));
}

function scenarioMenus(requested:Task[],known:string[],seed:number,allowedDomainIds:string[]):ScenarioMenu[]{
  const skills=new Set(known),menus:ScenarioMenu[]=[];
  const add=(topicId:string)=>{
    if(menus.some(m=>m.topicId===topicId))return;
    const templates:ScenarioMenu['templates']=[];
    for(let variant=0;variant<VARIANTS_PER_TOPIC;variant++){
      const task=scenarioTask(topicId,variant,seed,skills,allowedDomainIds[0]);
      const templateKey=task&&sql(task).scenario?.key;
      if(task&&templateKey&&!templates.some(t=>t.templateKey===templateKey))
        templates.push({templateKey,title:task.title.split(' · ').slice(1).join(' · '),variant});
    }
    if(templates.length)menus.push({key:'mix-'+menus.length,topicId,allowedDomainIds,templates});
  };
  for(const task of requested)if(!isBug(task)&&sql(task).scenario)add(task.topicIds[0]);
  // Include one extra proposal for a later lesson without an extra API request.
  const count=menus.length;
  for(let i=0;i<known.length&&menus.length===count;i++)add(known[(seed+i)%known.length]);
  return menus;
}
function isPick(p:ScenarioPick):boolean{
  return !!p&&typeof p.topicId==='string'&&Number.isInteger(p.variant)&&p.variant>=0&&p.variant<VARIANTS_PER_TOPIC&&
    typeof p.templateKey==='string'&&domains.some(d=>d.id===p.domainId);
}
export function scenarioPicks(raw:unknown,menus:ScenarioMenu[]):ScenarioPick[]{
  if(!Array.isArray(raw))return [];
  const picks:ScenarioPick[]=[];
  for(const menu of menus){
    const choice=raw.find(c=>c?.key===menu.key);
    const template=menu.templates.find(t=>t.templateKey===choice?.templateKey);
    if(template&&menu.allowedDomainIds.includes(choice.domainId))
      picks.push({topicId:menu.topicId,variant:template.variant,templateKey:template.templateKey,domainId:choice.domainId});
  }
  return picks.filter(isPick);
}
const file='modules/postgresql/ai-bank.json';
export function workerValidator(tasks:Task[]):Promise<string[]>{return new Promise(resolve=>{
  const worker=new Worker(path.join(__dirname,'sql-validator.cjs'),{workerData:{tasks}});let done=false;
  const finish=(ids:string[])=>{if(done)return;done=true;clearTimeout(timer);void worker.terminate();resolve(ids);};
  const timer=setTimeout(()=>finish([]),20000);
  worker.once('message',m=>finish(Array.isArray(m?.ids)?m.ids:[]));worker.once('error',()=>finish([]));worker.once('exit',()=>finish([]));
});}

/** Background-only generation: a protected session never depends on an API reply. */
export class SQLAI {
  private bank:Bank={version:1,day:'',requests:0,records:[],used:[]};
  private pending:Promise<void>|null=null;private lastRequest=0;private message='Задачі готуються у фоні. Перевірка SQL — локальна.';
  constructor(private store:Store,private ai:any,private settings:()=>Settings,private validate=workerValidator){}
  async load(){this.bank=await this.store.read(file,this.bank,(b:any)=>b?.version===1&&typeof b.day==='string'&&Number.isInteger(b.requests)&&b.requests>=0&&Array.isArray(b.records)&&b.records.length<=24&&Array.isArray(b.used)&&b.used.length<=100);
    this.bank.picks=Array.isArray(this.bank.picks)?this.bank.picks.filter(isPick).slice(-24):[];
  }
  private routing(){
    const c=this.ai.config(),s=this.settings();
    return forLunaModel({...c,order:c.order??[...LUNA_PROVIDERS],sessionScope:'sql-generation',automaticFallback:s.sqlAIFallback!==false&&c.automaticFallback!==false},lunaModel(s.lunaModels?.postgresql));
  }
  status():SQLAIStatus{
    const c=this.routing(),s=this.settings(),configured=c.order.filter((id:string)=>c.keys[id]);
    return {enabled:s.sqlAIEnabled!==false,lunaConfigured:configured.length>0,
      fallbackEnabled:c.automaticFallback!==false,fallbackConfigured:configured.length>1,
      cached:this.bank.records.length,busy:!!this.pending,message:this.message};
  }
  async save(input:any){if(!input||typeof input!=='object')throw Error('Невірні налаштування.');const s=this.settings();for(const key of ['enabled','fallbackEnabled','learningBonus','reviewAI'])if(input[key]!==undefined&&typeof input[key]!=='boolean')throw Error('Невірне значення перемикача.');if(input.key!==undefined){if(typeof input.key!=='string'||input.key.length>500)throw Error('Невірний ключ.');if(input.key.trim())this.ai.save({provider:'openai',key:input.key});}if(input.remove)this.ai.save({provider:'openai',remove:true});if(typeof input.enabled==='boolean')s.sqlAIEnabled=input.enabled;if(typeof input.fallbackEnabled==='boolean')s.sqlAIFallback=input.fallbackEnabled;if(typeof input.learningBonus==='boolean')s.sqlLearningBonus=input.learningBonus;if(typeof input.reviewAI==='boolean')s.sqlReviewAI=input.reviewAI;await this.store.write('settings.json',s);this.lastRequest=0;this.message='Налаштування SQL збережено.';return this.status();}
  async test(){
    const config=this.routing(),provider=config.order.find((id:string)=>config.keys[id]);
    if(!provider){this.message='Додай ключ у Налаштуваннях ШІ.';return this.status();}
    const model=config.models[provider];
    try{
      const raw=await this.ai.generate(provider,{system:'Return JSON only: {"ok":true}.',user:'Confirm this API connection.'},config);
      this.message=raw.ok===true?model+' відповіла. Підключення працює.':'Модель повернула неочікувану відповідь.';
    }catch(e){this.message=model+': '+String((e as Error).message);}
    return this.status();
  }
  private persistTaken(){
    void this.store.write(file,this.bank).catch(()=>{this.message='Не вдалося зберегти SQL-вправи з кешу.';});
  }
  take(base:Task,known:string[],sessions:SessionRecord[],otherTasks:Task[]=[]):Task{
    if(!this.status().enabled||isBug(base))return base;
    const recent=new Set(sessions.filter(s=>Date.now()-Date.parse(s.startedAt)<7*86400000).flatMap(s=>s.tasks.map(t=>t.templateId)));
    const plannedFocus=practiceProfile(base).focus.join(',');
    const otherShapes=new Set(otherTasks.map(t=>practiceProfile(t).shape));
    const otherDomains=new Set(otherTasks.map(t=>sql(t)?.domainId));
    const order=domainOrder(sessions,base.seed);
    const rank=(id:string)=>order.indexOf(id);
    const mixed=sql(base)?.scenario;
    if(mixed){
      const picks=this.bank.picks??[];
      const skills=new Set(known);
      for(const p of [...picks].sort((a,b)=>rank(a.domainId)-rank(b.domainId))){
        if(p.topicId!==base.topicIds[0]||otherDomains.has(p.domainId))continue;
        // Rebuild only a local template, using today's skills and seed, never provider SQL.
        const task=scenarioTask(p.topicId,p.variant,base.seed,skills,p.domainId);
        if(!task||sql(task).scenario?.key!==p.templateKey||sql(task).scenario?.kind!==mixed.kind)continue;
        const profile=practiceProfile(task);
        if(profile.focus.join(',')!==plannedFocus||otherShapes.has(profile.shape))continue;
        this.bank.picks=picks.filter(item=>item!==p);
        this.persistTaken();
        task.selectionReason=[base.selectionReason,'ШІ підібрав сценарій і навчальні таблиці.'].filter(Boolean).join(' ');
        return task;
      }
      return base;
    }
    for(const record of [...this.bank.records].sort((a,b)=>rank(recordDomain(a))-rank(recordDomain(b)))){try{
      if(record.intent.allowedDomainIds&&otherDomains.has(recordDomain(record)))continue;
      if(record.intent.topicId!==base.topicIds[0]||!!record.intent.learning!==!!base.learning)continue;
      const task=compileAIRecord(record,known);
      if(recent.has(task.templateId)||this.bank.used.includes(task.templateId))continue;
      const profile=practiceProfile(task);
      if(profile.focus.join(',')!==plannedFocus||otherShapes.has(profile.shape))continue;
      this.bank.records=this.bank.records.filter(r=>r!==record);this.bank.used=[...this.bank.used,task.templateId].slice(-100);this.persistTaken();
      task.selectionReason=[base.selectionReason,'Згенеровано '+record.model+'; перевірено PostgreSQL на трьох наборах даних.'].filter(Boolean).join(' ');return task;
    }catch{this.bank.records=this.bank.records.filter(r=>r!==record);}}
    return base;
  }
  prepare(state:ModuleState,sessions:SessionRecord[],force=false){
    if(this.pending)return this.pending;
    if(!this.status().enabled||!this.status().lunaConfigured&&!this.status().fallbackConfigured||!availableTopicIds(state).length)return Promise.resolve();
    if(!force&&Date.now()-this.lastRequest<10*60000)return Promise.resolve();
    this.pending=this.generate(state,sessions).finally(()=>{this.pending=null;});return this.pending;
  }
  private async generate(state:ModuleState,sessions:SessionRecord[]){
    this.lastRequest=Date.now();const today=dayKey(new Date());if(this.bank.day!==today){this.bank.day=today;this.bank.requests=0;}
    if(this.bank.requests>=12){this.message='Фоновий ліміт 12 пакетів на день досягнуто. Готові й локальні задачі залишаються доступними.';return;}
    const known=availableTopicIds(state);
    this.bank.records=this.bank.records.filter(r=>{try{compileAIRecord(r,known);return true;}catch{return false;}});
    const cached=this.bank.records.map(record=>({record,profile:practiceProfile(compileAIRecord(record,known))}));
    const seed=Math.floor(Math.random()*0xffffffff),candidate=createSession(getModule('postgresql'),state,sessions,today,'practice',new Date(),seed);
    const requested=[...candidate.tasks];
    if(this.settings().sqlLearningBonus!==false){const learner={...candidate,solved:[true,true,true]};const next=extraTask({confirmedTopicIds:known,history:state.history,sessions,now:new Date().toISOString(),seed:seed+1,allowNewTopic:true},learner);if(next.learning)requested.push(next);}
    const pending=[...this.bank.records.map(recordDomain),...(this.bank.picks??[]).map(p=>p.domainId)];
    const allowedDomainIds=domainOrder(sessions,seed,pending).slice(0,8);
    const intents:AIIntent[]=requested.filter(t=>!isBug(t)&&!sql(t).scenario&&AI_TOPICS.has(t.topicIds[0])).map((t,i)=>({
      key:'task-'+i,topicId:t.topicIds[0],seed:t.seed,domainId:allowedDomainIds[i%allowedDomainIds.length],allowedDomainIds,difficulty:t.difficulty,
      learning:t.learning,focusFunctions:practiceProfile(t).focus,
    })).filter(intent=>cached.filter(({record,profile})=>record.intent.topicId===intent.topicId&&
      !!record.intent.learning===!!intent.learning&&profile.focus.join(',')===intent.focusFunctions.join(',')).length<2);
    if(!intents.length){this.message='Запас задач готовий. Новий пакет буде підготовлено після використання.';return;}
    this.bank.requests++;await this.store.write(file,this.bank);
    try{
      const menus=scenarioMenus(requested,known,seed,allowedDomainIds);
      const prompt={...generationPrompt(intents,known,this.bank.records.map(r=>JSON.stringify((r.draft as any).plan)),menus,sqlLunaContext(sessions)),maxOutputTokens:8000};
      const config=this.routing();
      const result=await this.ai.chain(async(id:string,configuration:any)=>{
        const raw=await this.ai.generate(id,prompt,configuration);if(!Array.isArray(raw?.tasks)||raw.tasks.length>intents.length)throw Error('Невірний пакет SQL-задач.');
        const records:AIRecord[]=[];const tasks:Task[]=[];const seen=new Set();
        for(const draft of raw.tasks){try{const intent=intents.find(i=>i.key===draft.key);if(!intent||seen.has(intent.key))continue;seen.add(intent.key);const record={intent,draft,provider:id,model:configuration.models[id],generatedAt:new Date().toISOString()};tasks.push(compileAIRecord(record,known));records.push(record);}catch{}}
        const valid=new Set(await this.validate(tasks));const accepted=records.filter((r,i)=>valid.has(tasks[i].id));if(!accepted.length)throw Error('Жодна AI-задача не пройшла перевірку.');return {records:accepted,picks:scenarioPicks(raw.scenarioChoices,menus)};
      },config.order,'sql',config);
      for(const r of result.records){
        const task=compileAIRecord(r,known),profile=practiceProfile(task);
        if(cached.some(old=>old.record.intent.topicId===r.intent.topicId&&!!old.record.intent.learning===!!r.intent.learning&&old.profile.shape===profile.shape)||this.bank.used.includes(task.templateId))continue;
        this.bank.records.push(r);cached.push({record:r,profile});
      }
      this.bank.picks=[...(this.bank.picks??[]),...result.picks].slice(-24);
      this.bank.records=this.bank.records.slice(-24);await this.store.write(file,this.bank);
      this.message=`Готово ${result.records.length} перевірених задач · ${result.routing.selected.model}.`+(result.routing.switched?' Основна модель недоступна; спрацював резерв.':'');
    }catch{this.message='AI-пакет не вдалося підготувати. Recall використає готові локальні задачі й повторить спробу пізніше.';}
  }
}
