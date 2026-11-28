import {contextBridge,ipcRenderer} from 'electron';
contextBridge.exposeInMainWorld('recallTutor',{
  state:()=>ipcRenderer.invoke('recall:tutor-state'),
  action:(value:'start'|'snooze'|'finish'|'pause'|'resume')=>ipcRenderer.invoke('recall:tutor-action',value),
});
