import { contextBridge, ipcRenderer } from 'electron';
import {createAssistPageBridge} from './assist-preload-bridge';
const assistBridge=createAssistPageBridge();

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
