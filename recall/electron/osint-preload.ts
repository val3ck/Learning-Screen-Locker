import {contextBridge,ipcRenderer} from 'electron';
import type {OsintApi} from '../src/osint/progress';
const api:OsintApi={
  load:()=>ipcRenderer.invoke('recall:osint','load'),
  save:(p,draft)=>ipcRenderer.invoke('recall:osint',draft?'draft':'save',p),
  mentor:(day,report,pins)=>ipcRenderer.invoke('recall:osint','mentor',{day,report,pins}),
  onReview:cb=>{ipcRenderer.on('recall:osint-review',(_,target)=>cb(target));},
};
contextBridge.exposeInMainWorld('osint',api);
