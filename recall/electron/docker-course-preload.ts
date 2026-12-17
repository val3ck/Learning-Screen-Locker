import {contextBridge,ipcRenderer} from 'electron';
import type {DockerCourseAPI} from '../src/core/docker-course';
import type {AssistTarget} from '../src/core/study-assist';
import {createAssistPageBridge} from './assist-preload-bridge';
const assistBridge=createAssistPageBridge();

const invoke = (action: string, value?: unknown) => ipcRenderer.invoke('recall:docker-course',action,value);
const course: DockerCourseAPI = {
  progress:()=>invoke('progress'),
  distros:()=>invoke('distros'),
  prepare:distro=>invoke('prepare',distro),
  select:day=>invoke('select',day),
  check:day=>invoke('check',day),
  openSite:day=>invoke('open-site',day),
};
contextBridge.exposeInMainWorld('recallDocker',{
  ...course,...assistBridge,reportExerciseContext:(value:unknown)=>assistBridge.contextEnabled()?invoke('assist-context',value):Promise.resolve({saved:false}), onAssistTarget:(callback:(target?:AssistTarget)=>void)=>ipcRenderer.on('recall:docker-assist-target',(_event,target?:AssistTarget)=>callback(target)), terminal:()=>invoke('terminal'), chooseTerminal:()=>invoke('choose-terminal'),
});
contextBridge.exposeInMainWorld('recallTutorChat',{
  ask:(value:unknown)=>invoke('chat',value), preferences:(value?:unknown)=>invoke('preferences',value),
});
contextBridge.exposeInMainWorld('recallAppearance',{
  motion:()=>invoke('motion'),
  onMotion:(listener:(enabled:boolean)=>void)=>{ipcRenderer.on('recall:interface-motion',(_event,enabled:boolean)=>listener(enabled));},
});
