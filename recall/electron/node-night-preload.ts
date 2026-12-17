import { contextBridge, ipcRenderer } from 'electron';
import {createAssistPageBridge} from './assist-preload-bridge';
import {assistLineRange} from '../src/core/study-assist';
const assistBridge=createAssistPageBridge();

ipcRenderer.on('recall:node-assist-target',(_event,target:unknown)=>{
  const line=target&&typeof target==='object'?(target as {line?:unknown}).line:undefined;
  if(!Number.isInteger(line)||(line as number)<1||(line as number)>100_000)return;
  const direct=document.querySelector<HTMLElement>('[data-review-line="'+line+'"]');
  if(direct){direct.scrollIntoView({block:'center'});direct.focus();return;}
  const editors=[...document.querySelectorAll<HTMLTextAreaElement>('[data-ai-target="editor"],[data-ai-target="answer"],textarea')].filter(element=>element.offsetParent!==null&&!element.readOnly);
  const editor=editors[0];if(!editor)return;
  const range=assistLineRange(editor.value,line as number);if(!range)return;
  editor.scrollIntoView({block:'center'});editor.focus();editor.setSelectionRange(range.start,range.end);
});

contextBridge.exposeInMainWorld('recallAppearance', {
  ...assistBridge,
  onMotion(listener:(enabled:boolean)=>void){
    ipcRenderer.on('recall:interface-motion',(_event,enabled:boolean)=>listener(enabled));
  },
});

contextBridge.exposeInMainWorld('recallNode', {
  ready: () => ipcRenderer.invoke('recall:node-ready'),
  subscribe(render: (value: unknown) => void) {
    const listener = (_event: unknown, value: unknown) => render(value);
    ipcRenderer.on('recall:node-state', listener);
    return () => ipcRenderer.removeListener('recall:node-state', listener);
  },
  act: (action: string) => ipcRenderer.invoke('recall:node-act', action),
  ask: (request: unknown) => ipcRenderer.invoke('recall:node-ask', request),
  assistClear:()=>ipcRenderer.invoke('recall:node-assist-clear'),
  assistTest:(output:string)=>ipcRenderer.invoke('recall:node-test-output',output),
  assistTarget:(fn:(target:unknown)=>void)=>{const listener=(_event:unknown,target:unknown)=>fn(target);ipcRenderer.on('recall:node-assist-target',listener);return ()=>ipcRenderer.removeListener('recall:node-assist-target',listener);},
  review: (request: unknown) => ipcRenderer.invoke('recall:node-review', request),
  reviewFeedback:(request:unknown)=>ipcRenderer.invoke('recall:node-review-feedback',request),
  applyReview:(request:unknown)=>ipcRenderer.invoke('recall:node-review-apply',request),
});
