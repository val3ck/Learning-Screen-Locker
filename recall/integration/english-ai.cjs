'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),P=require('./english-ai-prompts.cjs'),Coaching=require('./english-coaching.cjs');
const Go=require('./opencode-go.mjs');
const {supportedEfforts}=require('./ai-routing.mjs');
const IDS=['opencode-go','openai','gemini','openrouter','xai','groq'];
const EFFORTS=['none','minimal','low','medium','high','xhigh','max'];
const DEFAULTS={'opencode-go':Go.DEFAULT_MODEL,openai:'gpt-6-luna',groq:'openai/gpt-oss-120b',gemini:'gemini-3.5-flash-lite',openrouter:'openrouter/free',xai:'grok-4.3'};
const gradeProvenance=Symbol('accepted grading request');
function withGradeProvenance(value,prompt,model,systemPrompt=prompt.system,gradingInput=prompt.user){
 if(prompt.recordGradeProvenance&&value&&typeof value==='object'){
  Object.defineProperty(value,gradeProvenance,{value:{
   ...(typeof model==='string'&&/^[\w.\/:@-]{1,300}$/.test(model)?{model}:{}),
   systemPrompt,gradingInput,
  }});
 }
 return value;
}
function journalPrompt(text,keys){
 for(const key of Object.values(keys||{}))if(typeof key==='string'&&key.length>=8)text=text.split(key).join('[redacted]');
 return text;
}
const READING_GRADE_RULE='For Reading, each task is paired with the excerpt visible when the learner answered it. Judge the answer against that exact excerpt and the exact requested result. Keep the general concept separate from its application in the case. Accept a concise answer such as “the developer lacks access to the test email service” when the question asks what prevents the reminder test; do not require copied wording or unrelated technical details.';
const normaliseOrder=order=>[...new Set([...(Array.isArray(order)?order.filter(id=>IDS.includes(id)):[]),...IDS])];
const basicEfforts=['low','medium','high'];
const reasoningReserve=effort=>['high','xhigh','max'].includes(effort)?4096:effort==='medium'?2048:effort==='low'?1024:0;
function openAIEffort(model,effort){
 if(!effort)return;
 if(/^gpt-(?:6|5\.6)(?:.|-|$)/.test(model)&&effort!=='minimal'&&!(effort==='none'&&/^gpt-6.2-/.test(model)))return effort;
 if(/^gpt-5\.4(?:-|$)/.test(model)&&['none',...basicEfforts,'xhigh'].includes(effort))return effort;
 if(basicEfforts.includes(effort))return effort;
}
function geminiThinking(model,effort){
 if(!effort)return {};
 if(/^gemini-3/.test(model)){
  if(/pro/.test(model)&&!['low','high'].includes(effort)||!['minimal',...basicEfforts].includes(effort))return {};
  return {thinkingConfig:{thinkingLevel:effort.toUpperCase()}};
 }
 if(/^gemini-2\.5-/.test(model)&&basicEfforts.includes(effort))return {thinkingConfig:{thinkingBudget:{low:1024,medium:4096,high:8192}[effort]}};
 return {};
}
function groqThinking(model,effort){
 if(/^openai\/gpt-oss-(?:20b|120b)(?:-|$)/.test(model)&&basicEfforts.includes(effort))return {reasoning_effort:effort,reasoning_format:'hidden'};
 return {};
}
class AIError extends Error{constructor(message,code='unavailable'){super(message);this.code=code;}}
function parse(value){
 try{return JSON.parse(String(value).trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));}
 catch{const error=new AIError('The model returned invalid JSON.','invalid_response');error.reason='invalid_json';throw error;}
}
function gradeInput(answer){
 const {previousFeedback,learningContext,...work}=answer;
 if(previousFeedback)work.previousFeedback={summary:previousFeedback.summary?.slice(0,300),task:previousFeedback.task,
  corrections:previousFeedback.corrections?.slice(0,2).map(c=>({original:c.original?.slice(0,100),replacement:c.replacement?.slice(0,100)}))};
 if(learningContext?.length)work.learningContext=learningContext.slice(-2).map(item=>({skill:item.skill,rule:item.rule?.slice(0,180)}));
 return work;
}
function wav(pcm,rate=24000){const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm]);}
function joinWav(buffers){let fmt;const data=[];for(const b of buffers){if(b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE')throw Error('Invalid voice audio.');for(let i=12;i+8<=b.length;){const kind=b.toString('ascii',i,i+4),n=b.readUInt32LE(i+4);if(i+8+n>b.length)throw Error('Truncated audio.');if(kind==='fmt '){const f=b.subarray(i+8,i+8+n);if(fmt&&!fmt.equals(f))throw Error('Incompatible audio segments.');fmt=f;}if(kind==='data')data.push(b.subarray(i+8,i+8+n));i+=8+n+(n%2);}}if(!fmt||!data.length)throw Error('Empty audio.');const size=data.reduce((n,b)=>n+b.length,0),h=Buffer.alloc(28+fmt.length);h.write('RIFF');h.writeUInt32LE(h.length+size-8,4);h.write('WAVEfmt ',8);h.writeUInt32LE(fmt.length,16);fmt.copy(h,20);h.write('data',20+fmt.length);h.writeUInt32LE(size,24+fmt.length);return Buffer.concat([h,...data]);}
// Keep clip boundaries local. A cloud reply with missing or ambiguous pauses
// is unusable because each card must play only its own word.
function splitWordAudio(audio,count){
 let format,pcm;
 if(audio.toString('ascii',0,4)!=='RIFF'||audio.toString('ascii',8,12)!=='WAVE')throw Error('Invalid word audio.');
 for(let offset=12;offset+8<=audio.length;){
  const name=audio.toString('ascii',offset,offset+4),size=audio.readUInt32LE(offset+4);
  const start=offset+8,end=start+size;
  if(end>audio.length)throw Error('Truncated word audio.');
  if(name==='fmt ')format=audio.subarray(start,end);
  if(name==='data')pcm=audio.subarray(start,end);
  offset=end+(size%2);
 }
 if(!format||format.length<16||format.readUInt16LE(0)!==1||format.readUInt16LE(2)!==1||format.readUInt16LE(14)!==16||!pcm?.length||pcm.length%2)throw Error('Unsupported word audio.');
 const rate=format.readUInt32LE(4),samples=pcm.length/2;
 if(rate<8000||rate>48000||samples>rate*(count*6+8))throw Error('Invalid word audio length.');
 const frame=Math.round(rate*.01),levels=new Float32Array(Math.ceil(samples/frame));
 let peak=0;
 for(let start=0,index=0;start<samples;start+=frame,index++){
  const end=Math.min(start+frame,samples);
  let sum=0;
  for(let sample=start;sample<end;sample++){const amplitude=pcm.readInt16LE(sample*2);sum+=amplitude*amplitude;}
  levels[index]=Math.sqrt(sum/(end-start));
  peak=Math.max(peak,levels[index]);
 }
 const ranges=[];
 const threshold=Math.max(65,peak*.022);
 const gap=Math.round(rate*.44);
 for(let index=0;index<levels.length;index++){
  if(levels[index]<threshold)continue;
  const start=index*frame,end=Math.min(start+frame,samples),previous=ranges.at(-1);
  if(previous&&start-previous.end<gap)previous.end=end;
  else ranges.push({start,end});
 }
 if(ranges.length!==count||ranges.some(({start,end})=>end-start<rate*.07||end-start>rate*5))throw Error('The spoken words could not be separated.');
 const padding=Math.round(rate*.12);
 return ranges.map(({start,end})=>wav(pcm.subarray(Math.max(0,start-padding)*2,Math.min(samples,end+padding)*2),rate).toString('base64'));
}
function responseJSON(data,provider){
 if(data.status&&data.status!=='completed'){
  const error=new AIError(provider+' did not complete its response.','invalid_response');
  error.reason='incomplete_response';throw error;
 }
 const text=(data.output||[]).filter(item=>item.type==='message').flatMap(item=>item.content||[])
  .filter(part=>part.type==='output_text').map(part=>part.text||'').join('');
 if(!text)throw new AIError(provider+' returned no usable text.','invalid_response');
 return parse(text);
}
class EnglishAI{
 constructor({statisticsPath,legacyConfigPath,fetchImpl=null,env=process.env,autoGoCheck=false,goSource=null}={}){this.root=statisticsPath;this.file=path.join(path.basename(statisticsPath)==='statistics'?path.dirname(statisticsPath):statisticsPath,'private','english-ai.json');this.legacy=legacyConfigPath;this.fetch=fetchImpl||((...args)=>globalThis.fetch(...args));this.env=env;this.autoGoCheck=autoGoCheck;this.goSource=goSource||this;this.cooldown={};this.cooldownReasons={};}
 config(includeEnv=true){let c={keys:{},models:{...DEFAULTS},order:[...IDS],efforts:{},ttsModel:'gemini-3.8-flash-lite-tts',cloudVoice:true};try{const old=JSON.parse(fs.readFileSync(this.legacy,'utf8'));c.keys={...old.keys};c.models={...c.models,...old.models};}catch{}try{const d=JSON.parse(fs.readFileSync(this.file,'utf8'));c={...c,...d,keys:{...c.keys,...d.keys},models:{...c.models,...d.models}};if(d.routingVersion!==1&&!(Array.isArray(d.order)&&d.order.includes('opencode-go')))c.order=IDS;}catch{}for(const id of c.disabledKeys||[])delete c.keys[id];if(includeEnv)for(const id of IDS){const key=this.env[id==='opencode-go'?'OPENCODE_API_KEY':id.toUpperCase()+'_API_KEY'];if(key&&!c.keys[id]&&!c.disabledKeys?.includes(id))c.keys[id]=key;}c.order=normaliseOrder(c.order);return c;}
 settings(){const c=this.config();return {providers:IDS.map(id=>({id,configured:!!c.keys[id],model:c.models[id],effort:c.efforts?.[id],checks:this.connectionChecks(id,c)})),order:c.order,cloudVoice:c.cloudVoice,ttsModel:c.ttsModel,automaticFallback:c.automaticFallback!==false,hybridRouting:!!c.hybridRouting,complimentaryEnrolled:!!c.complimentaryEnrolled,translationGroqFreeConfirmed:!!c.translationGroqFreeConfirmed,openaiRegularModel:c.openaiRegularModel||'gpt-5.4-mini',openaiHeavyModel:c.openaiHeavyModel||c.models.openai,openaiMiniBudget:c.openaiMiniBudget||2000000,openaiStandardBudget:c.openaiStandardBudget||200000,openaiUsage:this.budgetStatus(),configured:IDS.some(id=>c.keys[id])};}
 save(input){const c=this.config(false);c.disabledKeys??=[];if(input.provider){if(!IDS.includes(input.provider))throw Error('Unknown provider.');if(typeof input.key==='string'&&input.key.trim()){if(input.key.length>500)throw Error('Invalid key.');c.keys[input.provider]=input.key.trim();c.disabledKeys=c.disabledKeys.filter(id=>id!==input.provider);}if(input.remove){delete c.keys[input.provider];c.disabledKeys=[...new Set([...c.disabledKeys,input.provider])];try{const old=JSON.parse(fs.readFileSync(this.legacy,'utf8'));if(old.keys){delete old.keys[input.provider];fs.writeFileSync(this.legacy+'.tmp',JSON.stringify(old),{mode:0o600});fs.renameSync(this.legacy+'.tmp',this.legacy);}}catch{}}if(input.effort!==undefined){if(input.effort!==''&&!EFFORTS.includes(input.effort))throw Error('Invalid reasoning level.');c.efforts={...c.efforts};if(input.effort)c.efforts[input.provider]=input.effort;else delete c.efforts[input.provider];}if(input.model){if(input.provider==='opencode-go')input={...input,model:Go.modelId(input.model)};if(!/^[a-zA-Z0-9_./:-]{1,160}$/.test(input.model))throw Error('Invalid model.');if(input.provider==='openrouter'&&input.model!=='openrouter/free'&&!input.model.endsWith(':free'))throw Error('Only free OpenRouter models are allowed.');c.models[input.provider]=input.model;}}if(input.routes!==undefined)this.saveRoutes(c,input.routes);if(input.order){if(!Array.isArray(input.order)||![3,4,5,6].includes(input.order.length)||new Set(input.order).size!==input.order.length||!input.order.every(x=>IDS.includes(x)))throw Error('Invalid fallback order.');c.order=normaliseOrder(input.order);c.routingVersion=1;}for(const field of ['hybridRouting','complimentaryEnrolled','translationGroqFreeConfirmed'])if(typeof input[field]==='boolean')c[field]=input[field];for(const field of ['openaiRegularModel','openaiHeavyModel'])if(input[field]!==undefined){if(typeof input[field]!=='string'||!/^[a-zA-Z0-9_./:-]{1,160}$/.test(input[field]))throw Error('Invalid OpenAI routing model.');c[field]=input[field];}for(const [field,max]of [['openaiMiniBudget',2500000],['openaiStandardBudget',250000]])if(input[field]!==undefined){if(!Number.isInteger(input[field])||input[field]<1000||input[field]>max)throw Error('Invalid local daily token budget.');c[field]=input[field];}if(input.hybridRouting===true&&(!this.config().keys.openai&&!c.keys.openai||!c.complimentaryEnrolled))throw Error('Hybrid routing requires an OpenAI key and confirmation of promotional enrollment.');if(typeof input.automaticFallback==='boolean')c.automaticFallback=input.automaticFallback;if(typeof input.cloudVoice==='boolean')c.cloudVoice=input.cloudVoice;fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.writeFileSync(this.file+'.tmp',JSON.stringify(c),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file);this.cooldown={};this.cooldownReasons={};return this.settings();}
 saveRoutes(c,routes){
  c.efforts={...c.efforts};
  if(!routes||typeof routes!=='object'||Array.isArray(routes))throw Error('Invalid provider settings.');
  const key=this.config().keys['opencode-go'];
  const catalog=this.goCatalogResult&&this.goCatalogResult.key===key?this.goCatalogResult.models:[];
  for(const [id,route] of Object.entries(routes)){
   if(!IDS.includes(id)||typeof route?.model!=='string'||route.effort!==undefined&&route.effort!==''&&!EFFORTS.includes(route.effort))
    throw Error('Invalid provider model or reasoning level.');
   const model=id==='opencode-go'?Go.modelId(route.model.trim()):route.model.trim();
   if(!/^[a-zA-Z0-9_./:-]{1,160}$/.test(model))throw Error('Invalid model.');
   if(id==='openrouter'&&model!=='openrouter/free'&&!model.endsWith(':free'))throw Error('Only free OpenRouter models are allowed.');
   c.models[id]=model;
   if(supportedEfforts(id,model,catalog).includes(route.effort))c.efforts[id]=route.effort;
   else delete c.efforts[id];
  }
 }
 connectionId(provider,model,c){return crypto.createHash('sha256').update(JSON.stringify([provider,model,c.keys[provider]||''])).digest('hex');}
 connectionFile(){return path.join(path.dirname(this.file),'english-ai-checks.json');}
 readConnections(){try{return JSON.parse(fs.readFileSync(this.connectionFile(),'utf8'));}catch{return {};}}
 connectionChecks(provider,c){const models=provider==='openai'&&c.hybridRouting?[c.openaiRegularModel||'gpt-5.4-mini',c.openaiHeavyModel||c.models.openai]:[c.models[provider]],saved=this.readConnections();return [...new Set(models)].map(model=>({model,...saved[this.connectionId(provider,model,c)]}));}
 async testConnection(provider){const c=this.config();if(!IDS.includes(provider)||!c.keys[provider])throw Error('Save this provider’s key first.');const results=[];for(const {model}of this.connectionChecks(provider,c)){let result;try{const value=await this.generate(provider,{system:'Return JSON only: {"ok":true}.',user:'Confirm this API connection.'},{...c,models:{...c.models,[provider]:model}});if(value.ok!==true)throw new AIError('Unexpected connection test response.','invalid_response');result={model,ok:true,checkedAt:new Date().toISOString(),message:'The selected model passed the connection test.'};}catch(error){result={model,ok:false,checkedAt:new Date().toISOString(),code:error.code||'unavailable',message:error.message};}results.push(result);const saved=this.readConnections(),entries=Object.entries({...saved,[this.connectionId(provider,model,c)]:result}).sort((a,b)=>b[1].checkedAt.localeCompare(a[1].checkedAt)).slice(0,24);fs.mkdirSync(path.dirname(this.file),{recursive:true});const tmp=this.connectionFile()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(Object.fromEntries(entries)),{mode:0o600});fs.renameSync(tmp,this.connectionFile());}return {connection:{provider,ok:results.every(r=>r.ok),results},settings:this.settings()};}
 async remote(url,options={},binary=false){let r;try{r=await this.fetch(url,{...options,signal:options.signal??AbortSignal.timeout(45000)});}catch{throw new AIError('Provider did not respond in time.','network');}if(!r.ok){const error=new AIError(r.status===429?'Provider rate limit or quota reached.':r.status===402?'Provider credits unavailable.':r.status===401||r.status===403?'Provider rejected its key or model.':'Provider request failed ('+r.status+').',String(r.status));error.reason=r.status===429?'rate_or_quota':r.status===402?'balance':['401','403'].includes(String(r.status))?'authentication':'unavailable';if(r.status===400||r.status===404)error.reason='request';if(r.status===413)error.reason='payload_too_large';try{const data=await r.json(),code=String(data?.error?.code||data?.error?.type||'');if(r.status===429){if(/insufficient_quota|quota_exceeded|billing_hard_limit/.test(code))error.reason='quota';else if(/rate_limit/.test(code))error.reason='rate_limit';}let detail=String(data?.error?.message||'');for(const key of [...Object.values(this.config().keys),options.headers?.Authorization?.replace(/^Bearer /i,''),options.headers?.['x-goog-api-key']])if(key)detail=detail.split(key).join('[redacted]');detail=detail.replace(/(?:oc_sk_|sk-|gsk_)[A-Za-z0-9_-]+/g,'[redacted]').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replace(/[\x00-\x1f]/g,' ').slice(0,400);if(detail){error.detail=detail;error.message+=' '+detail;}}catch{}const retry=r.headers?.get('retry-after');if(retry){const delay=/^\d+(?:\.\d+)?$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now();if(Number.isFinite(delay)&&delay>0)error.retryAt=Date.now()+Math.min(delay,86400000);}throw error;}if(binary){const b=Buffer.from(await r.arrayBuffer());if(b.length>20000000||!b.length)throw new AIError('Invalid audio.');return b;}try{return await r.json();}catch{throw new AIError('Provider returned invalid JSON.','invalid_response');}}
 budgetDay(){return new Date().toISOString().slice(0,10);}
 budgetFile(){return path.join(this.root,'modules','english','openai-daily-usage.json');}
 readBudget(){let value;try{value=JSON.parse(fs.readFileSync(this.budgetFile(),'utf8'));}catch(error){if(error.code!=='ENOENT')throw new AIError('Local token tracking is unavailable. The OpenAI request was blocked.','local_limit');}if(value&&(value.version!==1||typeof value.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value.day)))throw new AIError('The local token counter is invalid. The OpenAI request was blocked.','local_limit');if(!value||value.day!==this.budgetDay())return {version:1,day:this.budgetDay(),used:{mini:0,standard:0},reservations:{}};if(value.version!==1||!value.used||!['mini','standard'].every(g=>Number.isFinite(value.used[g])&&value.used[g]>=0)||!value.reservations||typeof value.reservations!=='object'||Object.values(value.reservations).some(r=>!r||!['mini','standard'].includes(r.group)||!Number.isFinite(r.tokens)||r.tokens<0))throw new AIError('The local token counter is invalid. The OpenAI request was blocked.','local_limit');return value;}
 writeBudget(value){const file=this.budgetFile(),tmp=file+'.'+process.pid+'-'+crypto.randomBytes(4).toString('hex')+'.tmp';try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600});fs.renameSync(tmp,file);}catch{throw new AIError('The local budget could not be saved. The OpenAI request was blocked.','local_limit');}}
 budgetStatus(){try{const b=this.readBudget();return {day:b.day,used:b.used,reserved:Object.fromEntries(['mini','standard'].map(g=>[g,Object.values(b.reservations).filter(r=>r.group===g).reduce((n,r)=>n+r.tokens,0)])),scope:'this-app-only'};}catch{return {error:'Token counter unavailable',scope:'this-app-only'};}}
 budgetGroup(model){if(/^(?:gpt-5\.4-(?:mini|nano)|gpt-5-(?:mini|nano)|gpt-4\.1-(?:mini|nano)|gpt-4o-mini|gpt-5\.6-(?:luna|terra)|o[134]-mini)(?:-|$)/.test(model))return 'mini';if(/^(?:gpt-6(?:\.1)?-(?:sol|astra|luna)|gpt-5\.6-sol|gpt-5\.[1245]|gpt-5|gpt-4\.1|gpt-4o|o[13])(?:-|$)/.test(model))return 'standard';return null;}
 requestConfig(bundle,c){if(!c.hybridRouting)return c;const hard=['speaking','writing','practice'].includes(bundle.area)||['simulation','checkpoint'].includes(bundle.lessonType);return {...c,models:{...c.models,openai:hard?(c.openaiHeavyModel||'gpt-6-luna'):(c.openaiRegularModel||'gpt-5.4-mini')},taskGroup:hard?'heavy':'regular'};}
 reserveBudget(c,prompt,maxOutput){if(!c.hybridRouting)return null;if(!c.complimentaryEnrolled)throw new AIError('Promotional enrollment has not been confirmed.','local_limit');const group=this.budgetGroup(c.models.openai);if(!group)throw new AIError('This model is outside the supported promotional list.','local_limit');const b=this.readBudget(),tokens=Buffer.byteLength(prompt.system+prompt.user,'utf8')+1024+maxOutput,limit=group==='mini'?(c.openaiMiniBudget||2000000):(c.openaiStandardBudget||200000),pending=Object.values(b.reservations).filter(r=>r.group===group).reduce((n,r)=>n+r.tokens,0);if(b.used[group]+pending+tokens>limit)throw new AIError('The local daily token limit has been reached for '+group+'. No request was sent to OpenAI.','local_limit');const id=crypto.randomBytes(12).toString('hex');b.reservations[id]={group,tokens};this.writeBudget(b);return {id,day:b.day,group,tokens,finished:false};}
 finishBudget(reservation,usage){if(!reservation||reservation.finished)return;reservation.finished=true;try{const b=this.readBudget();if(b.day!==reservation.day||!b.reservations[reservation.id])return;const measured=Number.isInteger(usage?.input_tokens)&&usage.input_tokens>=0&&Number.isInteger(usage?.output_tokens)&&usage.output_tokens>=0?usage.input_tokens+usage.output_tokens:reservation.tokens;b.used[reservation.group]+=measured;delete b.reservations[reservation.id];this.writeBudget(b);}catch{}}
 routeModel(c,id,kind){return kind==='transcription'?(id==='groq'?'whisper-large-v3-turbo':c.models[id]):kind==='voice'?(id==='gemini'?c.ttsModel:'canopylabs/orpheus-v1-english'):c.models[id];}
 routeNotice(route){const labels={quota:'API quota reached',rate_limit:'API rate limit reached',rate_or_quota:'API rate limit or quota reached',balance:'provider credits unavailable',authentication:'key or model access rejected',network:'no response from the API',request:'request parameters or model rejected',unavailable:'API temporarily unavailable',invalid_response:'invalid API response',invalid_json:'model returned invalid JSON',invalid_grade:'assessment format or evidence did not validate',invalid_dialogue:'model response did not contain a usable Speaking turn',incomplete_response:'model response was incomplete',payload_too_large:'provider payload limit exceeded',local_limit:'local daily limit reached or promotional access not confirmed'};const failure=route.attempts[0],reason=labels[failure?.reason||failure?.code]||'API temporarily unavailable';return route.selected?`${route.primary.provider} · ${route.primary.model}: ${reason}. Switched to ${route.selected.provider} · ${route.selected.model}.`:`No fallback provider was available. ${route.attempts.map(a=>a.provider+': '+(labels[a.reason||a.code]||'API unavailable')).join('; ')}. Your answers are saved. You can retry later.`;}
 async goCatalog(key=this.config().keys['opencode-go'],refresh=false){
  if(!refresh&&this.goCatalogResult&&this.goCatalogResult.key===key&&this.goCatalogResult.until>Date.now())return this.goCatalogResult.models;
  if(this.goCatalogPending&&this.goCatalogPending.key===key)return this.goCatalogPending.promise;
  const promise=this.remote(Go.BASE+'/v1/models',{redirect:'error',signal:AbortSignal.timeout(5000),
   headers:key?{Authorization:'Bearer '+key}:{}}).then(data=>{
    const models=Go.catalog(data);
    this.goCatalogResult={key,models,until:Date.now()+300000};
    return models;
   });
  this.goCatalogPending={key,promise};
  try{return await promise;}finally{if(this.goCatalogPending?.promise===promise)this.goCatalogPending=null;}
 }
 async goUsage(key=this.config().keys['opencode-go']){
  if(!key)throw Error('Save the OpenCode Go key first.');
  const data=await this.remote(Go.BASE+'/v1/usage',{redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+key}});
  return Object.fromEntries(['rolling','weekly','monthly'].flatMap(period=>{
   const meter=data?.usage?.[period];
   if(!Number.isInteger(meter?.percent)||meter.percent<0||meter.percent>100)return [];
   return [[period,{percent:meter.percent,resetsAt:typeof meter.resetsAt==='string'?meter.resetsAt:undefined,
    ...(['ok','rate-limited'].includes(meter.status)?{status:meter.status}:{})}]];
  }));
 }
 async goAccess(key=this.config().keys['opencode-go'],refresh=false){
  if(!key)return {status:'unknown',usage:{}};
  if(!refresh&&this.goAccessResult?.key===key&&this.goAccessResult.until>Date.now())return this.goAccessResult.value;
  if(this.goAccessPending?.key===key)return this.goAccessPending.promise;
  const promise=this.goUsage(key).then(usage=>{
   const meters=Object.values(usage);
   return {status:meters.some(m=>m.status==='rate-limited'||m.percent===100)?'limited':meters.length?'available':'unknown',usage};
  },error=>({status:error.code==='401'||error.code==='403'&&/subscription|entitlement/i.test(error.detail||'')?'no-access':'unknown',usage:{}})).then(value=>{
   this.goAccessResult={key,value,until:Date.now()+(value.status==='unknown'?15000:60000)};
   return value;
  });
  this.goAccessPending={key,promise};
  try{return await promise;}finally{if(this.goAccessPending?.promise===promise)this.goAccessPending=null;}
 }
 async models(provider){if(provider==='opencode-go')return (await this.goCatalog()).map(model=>model.id);const c=this.config(),key=c.keys[provider];if(!IDS.includes(provider)||!key)throw Error('Configure this provider first.');if(provider==='gemini'){const d=await this.remote('https://generativelanguage.googleapis.com/v1beta/models',{headers:{'x-goog-api-key':key}});return(d.models||[]).filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name.replace('models/',''));}const d=await this.remote(provider==='openai'?'https://api.openai.com/v1/models':provider==='groq'?'https://api.groq.com/openai/v1/models':provider==='xai'?'https://api.x.ai/v1/models':'https://openrouter.ai/api/v1/models',{headers:{Authorization:'Bearer '+key}});return(d.data||[]).map(m=>m.id).filter(id=>typeof id==='string'&&(provider!=='openrouter'||id.endsWith(':free')||id==='openrouter/free'));}
 async generate(provider,prompt,c){if(provider==='opencode-go'){
  if(!c.keys[provider])throw new AIError('Save the OpenCode Go key first.','401');
  const source=this.goSource,key=c.keys[provider],model=Go.modelId(c.models[provider]);
  let catalog=[];
  if(source.autoGoCheck){
   const [access,models]=await Promise.all([source.goAccess(key),source.goCatalog(key).catch(()=>[])]);
   catalog=models;
   if(access.status==='no-access'){
    const error=new AIError('OpenCode Go subscription or key is unavailable.','go_access');
    error.reason='authentication';throw error;
   }
   if(access.status==='limited'&&!catalog.find(entry=>entry.id===model)?.free){
    const error=new AIError('The OpenCode Go subscription limit has been reached.','go_quota');
    error.reason='quota';throw error;
   }
   if(catalog.length&&!catalog.some(entry=>entry.id===model))throw new AIError('This model is unavailable for the OpenCode Go key.','request');
  }
  const selected=c.efforts?.[provider]??c.reasoningEffort;
  const reasoningEffort=supportedEfforts(provider,model,catalog).includes(selected)?selected:undefined;
  const request=Go.request(prompt,{...c,reasoningEffort,maxOutputTokens:c.outputLimits?.[provider]??c.maxOutputTokens},this.root),response=await this.remote(request.url,request.options);
  const body=prompt.recordGradeProvenance?JSON.parse(request.options.body):null;
  return withGradeProvenance(responseJSON(response,'OpenCode Go'),prompt,response.model,body?.instructions,body?.input);
 }const key=c.keys[provider],model=c.models[provider],selected=c.efforts?.[provider],effort=supportedEfforts(provider,model).includes(selected)?selected:undefined,outputLimit=Number.isInteger(prompt.maxOutputTokens)?Math.max(100,Math.min(8000,prompt.maxOutputTokens)):null;if(provider==='xai'){
   const supported=/^grok-4\.3(?:-|$)/.test(model)?['none','low','medium']:/^grok-4\.5(?:-|$)/.test(model)?basicEfforts:/^grok-4\.(?:6|7)(?:-|$)/.test(model)?[...basicEfforts,'xhigh']:[];
   const reasoning=supported.includes(effort)?effort:undefined;
   const payload={model,instructions:prompt.system,input:'Return JSON only.\n'+prompt.user,store:false,text:{format:{type:'json_object'}},max_output_tokens:Math.max(reasoningReserve(reasoning),outputLimit??8000),...(reasoning?{reasoning:{effort:reasoning}}:{})};
   const data=await this.remote('https://api.x.ai/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:prompt.signal});
   return withGradeProvenance(responseJSON(data,'Grok'),prompt,data.model,payload.instructions,payload.input);
 }if(provider==='openai'){let grading=false;try{grading=Array.isArray(JSON.parse(prompt.user).answers);}catch{}let input=prompt.user;try{const data=JSON.parse(input);if(data&&typeof data==='object'&&!Array.isArray(data))input=JSON.stringify({...data,responseFormat:'json'});else input='Return JSON only.\n'+input;}catch{input='Return JSON only.\n'+input;}const payload={model,instructions:prompt.system,input,max_output_tokens:Math.max(reasoningReserve(openAIEffort(model,effort)),outputLimit??(grading?8000:1600)),store:false,text:{format:{type:'json_object'}},...(/^(gpt-[56](?:[.-]|$)|o[134](?:-|$))/.test(model)?{reasoning:{effort:openAIEffort(model,effort)||(!grading&&/^gpt-(?:5\.6|6)-luna(?:-|$)/.test(model)?'none':'low')}}:{})};const reservation=this.reserveBudget(c,prompt,payload.max_output_tokens);let d;try{d=await this.remote('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:prompt.signal});this.finishBudget(reservation,d.usage);}catch(error){this.finishBudget(reservation,['400','401','402','403','404','429'].includes(error.code)?{input_tokens:0,output_tokens:0}:null);throw error;}return withGradeProvenance(responseJSON(d,'OpenAI'),prompt,d.model,payload.instructions,payload.input);}if(provider==='gemini'){const d=await this.remote('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify({systemInstruction:{parts:[{text:prompt.system}]},contents:[{role:'user',parts:[{text:prompt.user}]}],generationConfig:{temperature:0.15,maxOutputTokens:Math.max(reasoningReserve(effort),outputLimit??8000),responseMimeType:'application/json',...geminiThinking(model,effort)}}),signal:prompt.signal});return withGradeProvenance(parse(d.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')),prompt,d.modelVersion);}const d=await this.remote(provider==='groq'?'https://api.groq.com/openai/v1/chat/completions':'https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:prompt.signal,body:JSON.stringify({model,messages:[{role:'system',content:prompt.system},{role:'user',content:prompt.user}],temperature:0.15,...(provider==='groq'?{max_completion_tokens:Math.max(reasoningReserve(effort),outputLimit??8000),...groqThinking(model,effort)}:{max_tokens:Math.max(reasoningReserve(effort),outputLimit??8000),...(effort?{reasoning:{effort,exclude:true}}:{})}),response_format:{type:'json_object'}})});return withGradeProvenance(parse(d.choices?.[0]?.message?.content),prompt,d.model);}
 async chain(work,ids,kind='text',configuration){const c=configuration||this.config(),attempts=[],configured=(ids||c.order).filter(id=>!!c.keys[id]),primary=configured[0]?{provider:configured[0],model:this.routeModel(c,configured[0],kind)}:null;for(const id of c.automaticFallback===false?configured.slice(0,1):configured){const bucket=(ids?ids.join('>'):'text')+':'+id;if(this.cooldown[bucket]>Date.now()){attempts.push({provider:id,model:this.routeModel(c,id,kind),code:'cooldown',reason:this.cooldownReasons[bucket]||'rate_or_quota',retryAt:this.cooldown[bucket]});continue;}try{const result=await work(id,c),routing={primary,selected:{provider:id,model:this.routeModel(c,id,kind)},switched:attempts.length>0,attempts:[...attempts]};routing.notice=routing.switched?this.routeNotice(routing):'';if(result.assessment)result.assessment.routing=routing;if(result.hint&&typeof result.hint==='object')result.hint.routing=routing;if(result.transcript)result.transcript.routing=routing;return {...result,attempts,routing};}catch(e){const code=e.code||'invalid_response',reason=e.reason||code,attempt={provider:id,model:this.routeModel(c,id,kind),code,reason};if(['429','402','401','403'].includes(code)){this.cooldown[bucket]=e.retryAt||Date.now()+60000;this.cooldownReasons[bucket]=reason;attempt.retryAt=this.cooldown[bucket];}attempts.push(attempt);}}const error=new AIError(attempts.length?'All configured providers failed ('+attempts.map(a=>a.provider+': '+a.code).join(', ')+'). '+this.routeNotice({primary,selected:null,attempts})+(c.automaticFallback===false?' Automatic fallback is off.':''):(c.order.length===1&&c.order[0]==='opencode-go'?'Add your OpenCode Go key in Recall settings.':'Connect a provider key in AI settings.'),'all_failed');error.routing={primary,selected:null,switched:false,attempts,notice:attempts.length?this.routeNotice({primary,selected:null,attempts}):''};throw error;}
 cacheFile(){return path.join(this.root,'modules','english','ai-answer-cache.json');}
 readCache(){try{const value=JSON.parse(fs.readFileSync(this.cacheFile(),'utf8'));return value.version===1&&value.entries&&typeof value.entries==='object'&&!Array.isArray(value.entries)?value.entries:{};}catch{return {};}}
 writeCache(additions){try{const entries={...this.readCache(),...additions},keep=Object.entries(entries).filter(([key,value])=>/^[a-f0-9]{64}$/.test(key)&&value&&typeof value==='object').sort((a,b)=>(b[1].at||0)-(a[1].at||0)).slice(0,2000),file=this.cacheFile(),tmp=file+'.'+process.pid+'-'+crypto.randomBytes(4).toString('hex')+'.tmp';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(tmp,JSON.stringify({version:1,entries:Object.fromEntries(keep)}),{mode:0o600});fs.renameSync(tmp,file);return true;}catch{return false;}}
 textCacheConfig(c){const models={...c.models},order=c.keys.openai?c.order:c.order.filter(id=>id!=='openai');if(!c.keys.openai)delete models.openai;if(!order.includes('opencode-go'))delete models['opencode-go'];return {models,order,...(Object.keys(c.efforts||{}).length?{efforts:c.efforts}:{}),...(c.outputLimits?{outputLimits:c.outputLimits}:{}),...(c.reasoningEffort?{reasoningEffort:c.reasoningEffort}:{}),...(c.maxOutputTokens?{maxOutputTokens:c.maxOutputTokens}:{})};}
  gradeEvidence(response,prompt,config,provider){
   const captured=response?.[gradeProvenance];
   return {
    model:captured?.model||config.models[provider],
    systemPrompt:journalPrompt(captured?.systemPrompt??prompt.system,config.keys),
    gradingInput:journalPrompt(captured?.gradingInput??prompt.user,config.keys),
   };
  }
  gradePrompt(bundle){const prompt=P.gradePrompt(bundle);return bundle.area==='reading'?{...prompt,system:prompt.system+' '+READING_GRADE_RULE}:prompt;}
  gradeKey(bundle,answer,c){const task={...answer,key:'answer'};delete task.previousFeedback;delete task.learningContext;const prompt=this.gradePrompt({...bundle,answers:[task]});return crypto.createHash('sha256').update(JSON.stringify({taskRevision:bundle.taskRevision,schema:3,system:prompt.system,context:JSON.parse(prompt.user),...this.textCacheConfig(c)})).digest('hex');}
 async grade(bundle,configuration){
  if(!bundle||!Array.isArray(bundle.answers)||!bundle.answers.length||bundle.answers.length>10)throw Error('Invalid assessment bundle.');
  const c=configuration||this.requestConfig(bundle,this.config()),cache=this.readCache(),hits=new Map(),pending=[],keys=new Map();
   for(const answer of bundle.answers){const key=this.gradeKey(bundle,answer,c);keys.set(answer.key,key);const entry=cache[key];if(entry&&IDS.includes(entry.provider)&&typeof entry.model==='string')try{const checked=P.validateGrade({answers:[{...entry.answer,key:answer.key}]},{...bundle,answers:[answer]});hits.set(answer.key,{...checked.answers[0],cached:true,cachedAt:entry.at,provider:entry.provider,model:entry.model,routing:entry.routing,systemPrompt:entry.systemPrompt,gradingInput:entry.gradingInput});continue;}catch{}pending.push(answer);}
  let result={attempts:[]},overview,cacheWarning=false,saved=hits.size;
  const attempts=[],fresh=new Map();
  const assessBatch=async(answers,withOverview)=>{
   const partial={...bundle,answers:answers.map(gradeInput),blockContext:withOverview?bundle.answers.map(({key})=>{
    const feedback=hits.get(key);return {key,...(feedback?{feedback:{score:feedback.score,passed:feedback.passed,summary:feedback.summary.slice(0,300)}}:{})};
   }):undefined};
   try{
      const prompt={...this.gradePrompt(partial),recordGradeProvenance:true,maxOutputTokens:answers.length*1600+(withOverview?600:0)};
     result=await this.chain(async(id,config)=>{
      const validation={...partial,answers,requireTeaching:true};
      let usedPrompt=prompt,raw=await this.generate(id,usedPrompt,config),assessment;
      try{assessment=P.validateGrade(raw,validation);}
      catch(invalid){
       const conflict=invalid?.code==='uncertainty_conflict';
       if(conflict||['openai','opencode-go'].includes(id)&&/\bluna\b/i.test(config.models[id])){
        const retry={...prompt,system:prompt.system+(conflict?' A previous comment overlooked “perhaps” or “maybe”. Re-read the marked clause and reconsider the feedback and scores. Check the required sentence and language separately.':' The prior assessment failed validation. Use each exact input key once, include integer rubric scores and the required teaching fields, and quote only exact substrings. If uncertain whether a quote matches, omit that correction.')};
        raw=await this.generate(id,retry,config);usedPrompt=retry;
        try{assessment=P.validateGrade(raw,validation);}catch{}
       }
       if(!assessment){const error=new AIError('The assessment did not match the required rubric or evidence.','invalid_response');error.reason='invalid_grade';throw error;}
      }
      return {assessment:{...assessment,provider:id,...this.gradeEvidence(raw,usedPrompt,config,id),lessonId:bundle.lessonId}};
    },undefined,'text',c);
   }catch(error){
    const failed=error.routing?.attempts||[];
    attempts.push(...failed);
    const canShrink=failed.some(a=>a.code==='413'||a.code==='invalid_response');
    if(canShrink&&(answers.length>1||withOverview)){
     for(const answer of answers)await assessBatch([answer],false);
     return;
    }
    throw error;
   }
   attempts.push(...result.attempts);
   overview=result.assessment.blockOverview||overview;
   const updates={};
   for(const answer of result.assessment.answers){
     const row={...answer,cached:false,provider:result.assessment.provider,model:result.assessment.model,routing:result.routing,systemPrompt:result.assessment.systemPrompt,gradingInput:result.assessment.gradingInput};
     fresh.set(answer.key,row);
     updates[keys.get(answer.key)]={at:Date.now(),provider:row.provider,model:row.model,routing:row.routing,systemPrompt:row.systemPrompt,gradingInput:row.gradingInput,answer:answer};
   }
   if(this.writeCache(updates))saved+=result.assessment.answers.length;else cacheWarning=true;
  };
  try{for(let i=0;i<pending.length;i+=2)await assessBatch(pending.slice(i,i+2),bundle.answers.length<=2);}
  catch(error){if(saved)error.message+=' Saved feedback for '+saved+' of '+bundle.answers.length+' answers. Check again for the remaining answers.';throw error;}
  const rows=bundle.answers.map(answer=>hits.get(answer.key)||fresh.get(answer.key));
  const assessment=P.validateGrade({answers:rows},bundle),providers=[...new Set(rows.map(r=>r.provider))],models=[...new Set(rows.map(r=>r.model))];
   assessment.answers=assessment.answers.map((answer,i)=>({...answer,cached:rows[i].cached,provider:rows[i].provider,model:rows[i].model,systemPrompt:rows[i].systemPrompt,gradingInput:rows[i].gradingInput,...(rows[i].routing?{routing:rows[i].routing}:{}),...(rows[i].cachedAt?{cachedAt:rows[i].cachedAt}:{})}));
  assessment.provider=providers.length===1?providers[0]:'mixed';assessment.model=models.join(' + ').slice(0,250);assessment.lessonId=bundle.lessonId;if(bundle.taskRevision)assessment.taskRevision=bundle.taskRevision;const savedRoute=rows.find(r=>r.routing?.switched)?.routing;if(result.routing)assessment.routing=result.routing;else if(savedRoute)assessment.routing={...savedRoute,cached:true};assessment.cache={reused:hits.size,checked:pending.length,total:rows.length};
  const overviewKey=this.overviewKey(bundle,assessment.answers,c);
  overview=overview||cache[overviewKey]?.overview;
  if(overview){try{const checked=Coaching.validateOverview({summary:overview.summary,strengths:overview.strengthEvidence,weaknesses:overview.weaknesses,nextStep:overview.nextStep},bundle.answers.map(a=>a.key));assessment.conclusion={...assessment.conclusion,...checked};if(!cache[overviewKey]?.overview&&!this.writeCache({[overviewKey]:{at:Date.now(),overview:checked,provider:assessment.provider,model:assessment.model}}))cacheWarning=true;}catch{}}
  if(!assessment.conclusion.source)assessment.conclusion.source='derived';
  if(cacheWarning)assessment.cache.warning='The new results could not be cached on disk. Your assessment is still available.';
  const dir=path.join(this.root,'modules/english/ai-reports');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,Date.now()+'-'+crypto.randomBytes(4).toString('hex')+'.json'),JSON.stringify({...assessment,answers:assessment.answers.map(({systemPrompt,gradingInput,...row})=>row)}));return {...result,attempts,assessment};
 }
 overviewKey(bundle,rows,c){return crypto.createHash('sha256').update(JSON.stringify({type:'section-overview-v1',lesson:bundle.lessonId,area:bundle.area,work:bundle.answers.map(a=>({key:a.key,task:a.task,text:a.text})),feedback:rows.map(r=>({key:r.key,score:r.score,passed:r.passed,summary:r.summary,corrections:r.corrections,conclusion:r.conclusion})),...this.textCacheConfig(c)})).digest('hex');}
 async conclude(bundle,rows,configuration){const c=configuration||this.requestConfig(bundle,this.config()),key=this.overviewKey(bundle,rows,c),entry=this.readCache()[key];let result;let reusable;try{if(entry?.overview)reusable=Coaching.validateOverview({summary:entry.overview.summary,strengths:entry.overview.strengthEvidence,weaknesses:entry.overview.weaknesses,nextStep:entry.overview.nextStep},bundle.answers.map(a=>a.key));}catch{}if(reusable){result={overview:reusable,provider:entry.provider,model:entry.model,cached:true};}else{result=await this.chain(async(id,c)=>({overview:Coaching.validateOverview((await this.generate(id,Coaching.overviewPrompt(bundle,rows),c)).blockOverview,bundle.answers.map(a=>a.key)),provider:id,model:c.models[id]}),undefined,'text',c);this.writeCache({[key]:{at:Date.now(),overview:result.overview,provider:result.provider,model:result.model}});}return {...result,blockSummary:{snapshot:Coaching.snapshot(bundle.answers),checkedAt:new Date().toISOString(),provider:result.provider,model:result.model,conclusion:{...P.blockConclusion(rows),...result.overview}}};}
 async hint(bundle,question,configuration){if(typeof question!=='string'||!question.trim()||question.length>1500)throw Error('Ask a short question about the task.');const local=!bundle.selectedLessonText&&!bundle.lunaBtw&&P.locationHelp(bundle,(bundle.coaching?.targetExplicit?bundle.coaching.targetKey+' ':'')+question);if(local)return {hint:{...local,userQuestion:question,provider:'local',model:'task-context'},attempts:[]};const c=configuration||this.requestConfig(bundle,this.config()),prompt=P.helpPrompt(bundle,question),key=crypto.createHash('sha256').update(JSON.stringify({type:'hint-v3',prompt,...this.textCacheConfig(c)})).digest('hex'),entry=this.readCache()[key];if(entry?.hint)try{return {hint:{...P.validateHint(entry.hint,bundle,question),targetKey:bundle.coaching?.targetKey||undefined,userQuestion:question,...(entry.routing?{routing:{...entry.routing,cached:true}}:{}),provider:entry.provider,model:entry.model,cached:true},attempts:[]};}catch{}const result=await this.chain(async(id,c)=>({hint:{...P.validateHint(await this.generate(id,prompt,c),bundle,question),targetKey:bundle.coaching?.targetKey||undefined,userQuestion:question,provider:id,model:c.models[id]}}),undefined,'text',c);this.writeCache({[key]:{at:Date.now(),provider:result.hint.provider,model:result.hint.model,routing:result.routing,hint:result.hint}});return result;}
 async transcribe(clip){if(!clip||typeof clip.audio!=='string'||clip.audio.length>14000000||!/^audio\/(webm|ogg|mp4|wav|mpeg)(;.*)?$/.test(clip.mimeType)||!/^[A-Za-z0-9+/=\r\n]+$/.test(clip.audio))throw Error('Invalid recording.');const models=this.config().models,cacheKey=crypto.createHash('sha256').update(JSON.stringify(['transcription-v1',clip.audio,clip.mimeType,'whisper-large-v3-turbo',models.gemini])).digest('hex'),saved=this.readCache()[cacheKey];if(saved?.transcript&&typeof saved.transcript.text==='string'&&saved.transcript.text.trim()&&saved.transcript.text.length<=12000)return {transcript:{...saved.transcript,...(saved.transcript.routing?{routing:{...saved.transcript.routing,cached:true}}:{}),cached:true,confirmed:false},attempts:[]};const result=await this.chain(async(id,c)=>{let text;if(id==='groq'){const mime=clip.mimeType.split(';')[0],ext={'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a','audio/wav':'wav','audio/mpeg':'mp3'}[mime],form=new FormData();form.append('file',new Blob([Buffer.from(clip.audio,'base64')],{type:mime}),'answer.'+ext);form.append('model','whisper-large-v3-turbo');form.append('language','en');form.append('response_format','json');const d=await this.remote('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+c.keys.groq},body:form});text=d.text;}else{const d=await this.remote('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(c.models.gemini)+':generateContent',{method:'POST',headers:{'x-goog-api-key':c.keys.gemini,'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:'Transcribe the English speech verbatim. Do not improve grammar, translate or complete missing words. Output only the transcript. If there is no intelligible speech, output an empty string.'},{inlineData:{mimeType:clip.mimeType.split(';')[0],data:clip.audio}}]}],generationConfig:{temperature:0,maxOutputTokens:3500}})});text=d.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('');}if(typeof text!=='string'||!text.trim()||text.length>12000)throw Error('No intelligible speech.');return {transcript:{text,provider:id,checkedAt:new Date().toISOString(),confirmed:false}};},['groq','gemini'],'transcription');this.writeCache({[cacheKey]:{at:Date.now(),transcript:result.transcript}});return result;}
 async renderVoice(turns,c,isolatedWords=false){
  return this.chain(async(id,config)=>{
   let audio;
   if(id==='gemini'){
    const speakers=[...new Set(turns.map(t=>t.speaker||'Narrator'))].slice(0,2);
    const lines=isolatedWords?[{speaker:'Narrator',text:turns.map(t=>t.text).join(' <long pause> ')}]:turns;
    const style=isolatedWords
      ?'Read each word or phrase exactly once in order, clearly, with roughly one second of silence at every pause. No introduction, numbering or other speech.'
      :'Natural clear British English learning dialogue. Moderate pace. Read the exact text.';
    const content=lines.map(t=>({type:'text',text:t.text,annotations:[{type:'speech_metadata',...(speakers.length>1?{speaker:speakers.includes(t.speaker)?t.speaker:speakers[0]}:{}),style}]}));
    const result=await this.remote('https://generativelanguage.googleapis.com/v1beta/interactions',{
     method:'POST',headers:{'x-goog-api-key':config.keys.gemini,'Content-Type':'application/json'},
     body:JSON.stringify({model:config.ttsModel,input:[{type:'user_input',content}],
      response_format:isolatedWords?{type:'audio',mime_type:'audio/l16',sample_rate:24000}:{type:'audio'},
      generation_config:{speech_config:speakers.length===1?[{voice:'Kore'}]:{speakers:speakers.map((speaker,i)=>({speaker,voice:i?'Kore':'Puck'}))}}})
    });
    const block=result.steps?.filter(s=>s.type==='model_output').flatMap(s=>s.content||[]).filter(p=>p.type==='audio').at(-1)||result.output_audio;
    if(!block?.data)throw Error('No generated voice.');
    audio=Buffer.from(block.data,'base64');
    if(audio.toString('ascii',0,4)!=='RIFF')audio=wav(audio);
   }else{
    const request=(input,voice)=>this.remote('https://api.groq.com/openai/v1/audio/speech',{
     method:'POST',headers:{Authorization:'Bearer '+config.keys.groq,'Content-Type':'application/json'},
     body:JSON.stringify({model:'canopylabs/orpheus-v1-english',voice,input,response_format:'wav'})
    },true);
    if(isolatedWords){
     const text=turns.map(t=>t.text).join('...\n\n');
     if(text.length>200)throw Error('Word batch is too long for the voice provider.');
     audio=await request(text,'troy');
    }else{
     const pieces=[];
     for(const [i,t]of turns.entries()){
      let text=t.text;
      while(text.length){
       let n=Math.min(190,text.length);
       if(n<text.length){const cut=text.lastIndexOf(' ',n);if(cut>0)n=cut;}
       pieces.push(await request(text.slice(0,n),i%2?'diana':'troy'));
       text=text.slice(n).trim();
      }
     }
     audio=joinWav(pieces);
    }
   }
   if(audio.length>20000000)throw Error('Generated audio too long.');
   const voice=id==='gemini'?'Gemini · Puck / Kore':'Groq · Troy / Diana';
   const format={mime:'audio/wav',voice,provider:id,language:'en',model:id==='gemini'?config.ttsModel:'canopylabs/orpheus-v1-english'};
   if(isolatedWords)return {...format,clips:splitWordAudio(audio,turns.length)};
   return {...format,base64:audio.toString('base64')};
  },['gemini','groq'],'voice',c);
 }
 async voice(turns,isolatedWords=false){
  const c=this.config();
  if(!c.cloudVoice)throw Error('Cloud voice is disabled.');
  if(!Array.isArray(turns)||!turns.length||turns.length>12||turns.some(t=>typeof t.text!=='string')||turns.map(t=>t.text).join(' ').length>8000)throw Error('Invalid lesson audio.');
  // Isolated clips are cached together by EnglishSpeech, including local fallback.
  if(isolatedWords)return this.renderVoice(turns,c,true);
  const hash=crypto.createHash('sha256').update(JSON.stringify([turns,c.ttsModel,'voice-v1'])).digest('hex');
  const dir=path.join(this.root,'modules/english/generated-audio'),file=path.join(dir,hash+'.json');
  try{const cached=JSON.parse(fs.readFileSync(file,'utf8'));return {...cached,...(cached.routing?{routing:{...cached.routing,cached:true}}:{}),cached:true};}catch{}
  const result=await this.renderVoice(turns,c);
  fs.mkdirSync(dir,{recursive:true});
  const files=fs.readdirSync(dir).filter(f=>/^[a-f0-9]{64}\.json$/.test(f)).map(f=>({f,mtime:fs.statSync(path.join(dir,f)).mtimeMs,size:fs.statSync(path.join(dir,f)).size})).sort((a,b)=>a.mtime-b.mtime);
  let size=files.reduce((n,f)=>n+f.size,0);
  for(const f of files){if(size<64000000)break;fs.unlinkSync(path.join(dir,f.f));size-=f.size;}
  fs.writeFileSync(file,JSON.stringify(result));
  return result;
 }
}
module.exports={EnglishAI,AIError,wav,joinWav,DEFAULTS};
