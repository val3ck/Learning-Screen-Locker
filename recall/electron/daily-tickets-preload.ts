import {contextBridge,ipcRenderer} from 'electron';
import {createAssistPageBridge} from './assist-preload-bridge';
const invoke=(action:string,value?:unknown)=>ipcRenderer.invoke('recall:daily-tickets',action,value);
const assistBridge=createAssistPageBridge();

contextBridge.exposeInMainWorld('recallAppearance',{
  motion:()=>invoke('motion'),
  onMotion:(listener:(enabled:boolean)=>void)=>{
    ipcRenderer.on('recall:interface-motion',(_event,enabled:boolean)=>listener(enabled));
  },
});
contextBridge.exposeInMainWorld('recallTickets',{
  invoke,...assistBridge,reportExerciseContext:(value:unknown)=>assistBridge.contextEnabled()?invoke('assist-context',value):Promise.resolve({saved:false}),
  clock:(listener:(elapsed:number)=>void)=>ipcRenderer.on('recall:ticket-clock',(_event,elapsed:number)=>listener(elapsed)),
});
contextBridge.exposeInMainWorld('recallTutorChat',{
  ask:(value:unknown)=>invoke('chat',value),preferences:(value?:unknown)=>invoke('preferences',value),
});
