export interface AssistVersionContent { course: string; lessonId: string; taskId: string; title: string; prompt: string; systemPrompt?: string; guidance?: string; changeNote?:string }
export interface AssistRevision extends AssistVersionContent { id: string; scope: string; version: number; createdAt: string; source: 'user'|'ai'|'rollback'; parentId?: string }
export interface AssistVersionsState { version: 1; entries: AssistRevision[] }
export function validAssistVersions(value: unknown): value is AssistVersionsState {
 const s=value as AssistVersionsState;
 return !!s&&s.version===1&&Array.isArray(s.entries)&&s.entries.length<=5000&&s.entries.every(e=>!!e&&typeof e.id==='string'&&/^[\w-]{1,100}$/.test(e.id)&&typeof e.scope==='string'&&e.scope.length<=220&&Number.isInteger(e.version)&&e.version>0&&typeof e.createdAt==='string'&&!Number.isNaN(Date.parse(e.createdAt))&&['user','ai','rollback'].includes(e.source)&&['course','lessonId','taskId','title','prompt'].every(k=>typeof (e as any)[k]==='string')&&e.course.length<=100&&e.lessonId.length<=120&&e.taskId.length<=120&&e.title.length<=240&&e.prompt.length<=12000&&(e.systemPrompt===undefined||typeof e.systemPrompt==='string'&&e.systemPrompt.length<=16000)&&(e.guidance===undefined||typeof e.guidance==='string'&&e.guidance.length<=4000)&&(e.changeNote===undefined||typeof e.changeNote==='string'&&e.changeNote.length<=600)&&(e.parentId===undefined||typeof e.parentId==='string'&&e.parentId.length<=100));
}
export const emptyAssistVersions=():AssistVersionsState=>({version:1,entries:[]});
export function makeAssistRevision(state:AssistVersionsState,input:AssistVersionContent&{scope:string;source?:AssistRevision['source'];parentId?:string},id:string,now=new Date(),limit=5){
 if(!validAssistVersions(state))throw Error('Історія версій пошкоджена.');if(!/^[\w:./-]{1,220}$/.test(input.scope)||!/^[\w-]{1,100}$/.test(id))throw Error('Некоректна область версії.');
 const keep=Number.isInteger(limit)&&limit>=1&&limit<=20?limit:5,clean=(v:string,n:number)=>{const x=v.replace(/(?:sk-[A-Za-z0-9_-]{16,}|oc_[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{12,})/gi,'[redacted]');if(x.length>n)throw Error('Текст версії завеликий.');return x;};
 const previous=state.entries.filter(e=>e.scope===input.scope);
 const revision:AssistRevision={...input,course:clean(input.course,100),lessonId:clean(input.lessonId,120),taskId:clean(input.taskId,120),title:clean(input.title,240),prompt:clean(input.prompt,12000),...(input.systemPrompt===undefined?{}:{systemPrompt:clean(input.systemPrompt,16000)}),...(input.guidance===undefined?{}:{guidance:clean(input.guidance,4000)}),...(input.changeNote===undefined?{}:{changeNote:clean(input.changeNote,600)}),id,version:Math.max(0,...previous.map(e=>e.version))+1,createdAt:now.toISOString(),source:input.source??'user',...(input.parentId?{parentId:input.parentId}:{})};
 const kept=new Set([...previous,revision].sort((a,b)=>b.version-a.version).slice(0,keep).map(e=>e.id));
 return {revision,state:{version:1 as const,entries:[...state.entries.filter(e=>e.scope!==input.scope||kept.has(e.id)),revision]}};
}
export function diffAssistContent(a:AssistRevision,b:AssistRevision){
 const left=[a.title,a.prompt,a.systemPrompt??'',a.guidance??'',a.changeNote??''].join('\n').split('\n').slice(0,200),right=[b.title,b.prompt,b.systemPrompt??'',b.guidance??'',b.changeNote??''].join('\n').split('\n').slice(0,200),out:string[]=[];let i=0,j=0;
 while(i<left.length&&j<right.length&&out.length<400){if(left[i]===right[j]){out.push('  '+left[i]);i++;j++;continue;}const ni=left.indexOf(right[j],i+1),nj=right.indexOf(left[i],j+1);if(ni!==-1&&(nj===-1||ni-i<=nj-j))out.push('- '+left[i++]);else if(nj!==-1)out.push('+ '+right[j++]);else{out.push('- '+left[i++]);out.push('+ '+right[j++]);}}
 while(i<left.length&&out.length<400)out.push('- '+left[i++]);while(j<right.length&&out.length<400)out.push('+ '+right[j++]);return out;
}
