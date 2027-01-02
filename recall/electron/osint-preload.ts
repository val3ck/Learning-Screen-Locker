import {contextBridge,ipcRenderer} from 'electron';
import type {OsintApi} from '../src/osint/progress';
const api:OsintApi={
  site:request=>ipcRenderer.invoke('recall:osint','site',request),
  openSite:(request,home)=>ipcRenderer.invoke('recall:osint',home?'open-index':'open-site',request),
  openTrace:(day,terminal)=>ipcRenderer.invoke('recall:osint',terminal?'trace-terminal':'trace-folder',{day}),
  checkTrace:(day,answer)=>ipcRenderer.invoke('recall:osint','trace-check',{day,answer}),
  openDisk:day=>ipcRenderer.invoke('recall:osint','disk',day),
  load:()=>ipcRenderer.invoke('recall:osint','load'),
  save:(p,draft)=>ipcRenderer.invoke('recall:osint',draft?'draft':'save',p),
  ask:input=>ipcRenderer.invoke('recall:osint','ask',input),
  mentor:(day,report,pins)=>ipcRenderer.invoke('recall:osint','mentor',{day,report,pins}),
  onReview:cb=>{ipcRenderer.on('recall:osint-review',(_,target)=>cb(target));},
};
contextBridge.exposeInMainWorld('osint',api);
