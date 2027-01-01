import {contextBridge, ipcRenderer} from 'electron';
import {createAssistPageBridge} from './assist-preload-bridge';
const assistBridge=createAssistPageBridge('recall:tutor-assist-context');

contextBridge.exposeInMainWorld('recallAppearance', {
  ...assistBridge,
  onMotion(listener:(enabled:boolean)=>void){
    ipcRenderer.on('recall:interface-motion',(_event,enabled:boolean)=>listener(enabled));
  },
});

contextBridge.exposeInMainWorld('recallTutorChat', {
  practice: () => ipcRenderer.invoke('recall:tutor-practice'),
  ask: (input: unknown) => ipcRenderer.invoke('recall:tutor-chat', input),
  preferences: (input?: unknown) => ipcRenderer.invoke('recall:tutor-chat-preferences', input),
});

contextBridge.exposeInMainWorld('recallLinuxSession',{
  state:()=>ipcRenderer.invoke('recall:linux-window','state'),
  choose:()=>ipcRenderer.invoke('recall:linux-window','choose'),
  context:(value:unknown)=>ipcRenderer.invoke('recall:linux-chat','context',value),
  openChat:(value:unknown,review:boolean)=>ipcRenderer.invoke('recall:linux-chat','open',value,review),
  hideChat:()=>ipcRenderer.invoke('recall:linux-chat','hide'),
  chatContext:()=>ipcRenderer.invoke('recall:linux-chat','state'),
  onChatContext:(listener:(value:unknown,review:boolean)=>void)=>{
    ipcRenderer.on('recall:linux-chat-context',(_event,value,review)=>listener(value,review));
  },
});

contextBridge.exposeInMainWorld('recallVimSession', {
  state: () => ipcRenderer.invoke('recall:vim-session','state'),
  pause: (resume:boolean) => ipcRenderer.invoke('recall:vim-session',resume?'resume':'pause'),
  finish: () => ipcRenderer.invoke('recall:vim-session','finish'),
});
