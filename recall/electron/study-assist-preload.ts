import {contextBridge,ipcRenderer} from 'electron';
import type {AssistMessage} from '../src/core/study-assist';

contextBridge.exposeInMainWorld('studyAssist',{
  message:()=>ipcRenderer.invoke('recall:assist-message'),
  action:(kind:string,value?:string)=>ipcRenderer.invoke('recall:assist-action',kind,value),
});

export interface StudyAssistToastAPI {
  message():Promise<AssistMessage>;
  action(kind:string,value?:string):Promise<string|void>;
}
