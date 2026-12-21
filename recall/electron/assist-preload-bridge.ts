import './live-panel';
import {ipcRenderer} from 'electron';
import {assistLineRange,assistTargetSelector,type AssistTarget} from '../src/core/study-assist';

type PageTarget=AssistTarget;
type PageContext={lessonId:string;lessonTitle?:string;taskId:string;scope:string;prompt:string;answer:string;previousAttempts?:unknown[];checkResult?:unknown};

/** Small, isolated-world bridge used by course windows that own their renderer. */
export function createAssistPageBridge(contextChannel?:string){
  const listeners=new Set<(target:PageTarget)=>void>();
  let contextEnabled=false;
  const onHighlight=(_event:unknown,target:PageTarget)=>{if(listeners.size){for(const listener of listeners)listener(target);}else draw(target);};
  ipcRenderer.on('recall:assist-highlight',onHighlight);
  const api={
    reportExerciseContext:(context:PageContext)=>contextEnabled&&contextChannel?ipcRenderer.invoke(contextChannel,context):Promise.resolve({saved:false}),
    contextEnabled:()=>contextEnabled,
    onAssistHighlight:(listener:(target:PageTarget)=>void)=>{listeners.add(listener);return()=>listeners.delete(listener);},
  };
  if(contextChannel){
    let timer:ReturnType<typeof setTimeout>|undefined;
    const report=()=>{
      if(!contextEnabled||!document.body)return;
      const body=(document.body.innerText||'').trim().slice(0,6000);if(!body)return;
      const active=document.activeElement as HTMLInputElement|HTMLTextAreaElement|HTMLElement|null;
      const editors=[...document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('[data-ai-target="answer"],textarea,input:not([type=hidden]),[contenteditable="true"],.CodeMirror textarea,.monaco-editor textarea')];
      const editor=active&&editors.includes(active as any)?active:editors.find(el=>el.offsetParent!==null);
      const answer=editor instanceof HTMLInputElement||editor instanceof HTMLTextAreaElement?editor.value:editor?.textContent||'';
      const heading=(document.querySelector('h1,h2,[role=heading]')?.textContent||document.title||'current-task').trim().slice(0,120);
      const locationKey=(location.pathname||'/').slice(0,100);
      const prompt=body.slice(0,6000),taskId=heading.replace(/[^\w\- ]/g,' ').trim().slice(0,120)||'current-task';
      const feedback=document.querySelector('[role=status],.feedback,.result,.test-result');
      const summary=(feedback?.textContent||'').trim().slice(0,500);
      const checkResult=summary&&/(?:fail|error|incorrect|not passed|перевір|помил|не пройш|зарах)/iu.test(summary)?{
        passed:/(?:pass(?:ed)?|correct|success|зараховано|правильно)/iu.test(summary)&&!/(?:fail|error|incorrect|not passed|помил|не пройш)/iu.test(summary),summary,
      }:undefined;
      const context:PageContext={lessonId:locationKey,lessonTitle:document.title.slice(0,240),taskId,scope:`${name}:${locationKey}:${taskId}`.slice(0,220),prompt,answer:String(answer).slice(0,12000),previousAttempts:[],...(checkResult?{checkResult}:{})};
      void ipcRenderer.invoke(contextChannel,context).catch(()=>{});
    };
    const schedule=(delay=650)=>{if(timer)clearTimeout(timer);timer=setTimeout(report,delay);};
    ipcRenderer.on('recall:assist-context-enabled',(_event,enabled:unknown)=>{contextEnabled=enabled===true;if(contextEnabled)schedule(250);else if(timer){clearTimeout(timer);timer=undefined;}});
    const ready=()=>{if(contextEnabled)schedule(250);};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
    document.addEventListener('input',()=>{if(contextEnabled)schedule(650);},true);document.addEventListener('change',()=>{if(contextEnabled)schedule(350);},true);
    document.addEventListener('click',()=>{if(contextEnabled)schedule(900);},true);window.addEventListener('hashchange',()=>{if(contextEnabled)schedule(700);});
  }
  return api;
}

function draw(target:PageTarget){
  if(!target||typeof target!=='object'||typeof target.confidence==='number'&&target.confidence<.6)return;
  const selector=assistTargetSelector(target);let element:HTMLElement|null=null;
  try{if(selector)element=document.querySelector<HTMLElement>(selector);}catch{return;}
  if(!element)return;
  if(target.line!==undefined&&!target.passive){
    if(element instanceof HTMLTextAreaElement){
      const range=assistLineRange(element.value,target.line);if(!range)return;
      element.scrollIntoView({block:'center'});element.focus();element.setSelectionRange(range.start,range.end);
    }else if(element.isContentEditable){element.scrollIntoView({block:'center'});element.focus();}
    else element.scrollIntoView({block:'center'});
  }
  document.querySelector('[data-recall-assist-highlight]')?.remove();
  if(!target.passive)element.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});
  const box=document.createElement('div');box.dataset.recallAssistHighlight='true';box.setAttribute('role','status');
  box.style.cssText='position:fixed;z-index:2147483000;pointer-events:none;border:3px solid #7351c7;border-radius:10px;box-shadow:0 0 0 3px #7351c733,0 0 22px #7351c755;transition:all .18s ease';
  const badge=document.createElement('span');badge.textContent='↘ '+(target.model??(typeof target.label==='string'?target.label.slice(0,120):'AI Helper'));badge.style.cssText='position:fixed;z-index:2147483001;pointer-events:none;padding:5px 9px;border-radius:8px;background:#30224f;color:#fff;font:600 13px system-ui';
  document.body.append(box,badge);
  const update=()=>{if(!element!.isConnected){box.remove();badge.remove();return;}const r=element!.getBoundingClientRect();box.style.left=Math.max(0,r.left-4)+'px';box.style.top=Math.max(0,r.top-4)+'px';box.style.width=Math.max(24,r.width+8)+'px';box.style.height=Math.max(24,r.height+8)+'px';badge.style.left=Math.max(8,Math.min(innerWidth-220,r.left))+'px';badge.style.top=Math.max(8,r.top-32)+'px';};
  update();const dispose=()=>{window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);box.remove();badge.remove();};
  window.addEventListener('scroll',update,true);window.addEventListener('resize',update);window.setTimeout(()=>{if(box.isConnected)dispose();},6500);
}
