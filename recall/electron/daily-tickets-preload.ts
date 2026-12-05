import {contextBridge,ipcRenderer} from 'electron';
const invoke=(action:string,value?:unknown)=>ipcRenderer.invoke('recall:daily-tickets',action,value);

contextBridge.exposeInMainWorld('recallTickets',{
  invoke,
  clock:(listener:(elapsed:number)=>void)=>ipcRenderer.on('recall:ticket-clock',(_event,elapsed:number)=>listener(elapsed)),
});
contextBridge.exposeInMainWorld('recallTutorChat',{
  ask:(value:unknown)=>invoke('chat',value),preferences:(value?:unknown)=>invoke('preferences',value),
});
