import {assistTargetSelector,type AssistTarget} from './core/study-assist';
export interface HighlightResult{highlighted:boolean;needsClarification?:boolean;reason?:string}
let frame:HTMLElement|undefined,badge:HTMLElement|undefined,observer:MutationObserver|undefined,cleanup:(()=>void)|undefined;
function remove(){cleanup?.();cleanup=undefined;observer?.disconnect();observer=undefined;frame?.remove();badge?.remove();frame=undefined;badge=undefined;}
function locate(t:AssistTarget):HTMLElement|null{const selector=assistTargetSelector(t);if(!selector)return null;try{return document.querySelector<HTMLElement>(selector);}catch{return null;}}
export function showAssistHighlight(target:AssistTarget,duration=6500):HighlightResult{
 remove();if(typeof target.confidence==='number'&&(!Number.isFinite(target.confidence)||target.confidence<.6))return {highlighted:false,needsClarification:true,reason:'Потрібно уточнити місце підказки.'};
 const el=locate(target);if(!el)return {highlighted:false,needsClarification:true,reason:'Не вдалося точно визначити місце.'};
 const box=document.createElement('div'),tag=document.createElement('div');box.setAttribute('aria-hidden','true');box.style.cssText='position:fixed;z-index:2147483000;pointer-events:none;border:3px solid #7351c7;border-radius:12px;box-shadow:0 0 0 9999px rgba(28,34,31,.08),0 0 24px rgba(115,81,199,.45);transition:all .18s ease';
 tag.setAttribute('role','status');tag.textContent='AI Helper показує це місце';tag.style.cssText='position:fixed;z-index:2147483001;pointer-events:none;padding:6px 10px;border-radius:8px;background:#30224f;color:white;font:600 13px system-ui;box-shadow:0 4px 16px #0003';document.body.append(box,tag);frame=box;badge=tag;
 const update=()=>{if(!el.isConnected){remove();return;}const r=el.getBoundingClientRect();box.style.left=Math.max(0,r.left-4)+'px';box.style.top=Math.max(0,r.top-4)+'px';box.style.width=Math.max(24,r.width+8)+'px';box.style.height=Math.max(24,r.height+8)+'px';tag.style.left=Math.max(8,Math.min(innerWidth-210,r.left))+'px';tag.style.top=Math.max(8,r.top-34)+'px';};
 update();window.addEventListener('scroll',update,true);window.addEventListener('resize',update);cleanup=()=>{window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);};observer=new MutationObserver(update);observer.observe(document.body,{childList:true,subtree:true});window.setTimeout(()=>{if(frame===box)remove();},Math.max(1000,Math.min(15000,duration)));return {highlighted:true};
}
