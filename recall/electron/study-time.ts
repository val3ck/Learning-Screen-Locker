import {courseIdPattern} from '../src/core/folder-courses';
import type {StudyCourseId} from '../src/core/study-statistics';
import {isTrackId} from '../src/core/tracks';
import type {Store} from './store';

const file='study-time.json';
interface TimeDocument {version:1;milliseconds:Partial<Record<StudyCourseId,number>>}
const folderPrefix='folder:';

function validStudyTime(value:unknown):value is TimeDocument {
  const doc=value as TimeDocument;
  return !!doc&&doc.version===1&&!!doc.milliseconds&&typeof doc.milliseconds==='object'&&!Array.isArray(doc.milliseconds)&&
    Object.entries(doc.milliseconds).every(([id,ms])=>(isTrackId(id)||id.startsWith(folderPrefix)&&courseIdPattern.test(id.slice(folderPrefix.length)))&&typeof ms==='number'&&Number.isFinite(ms)&&ms>0);
}

export class StudyTimeLog {
  private document:TimeDocument={version:1,milliseconds:{}};
  private dirty=false;
  private nextSaveAt=0;

  constructor(private store:Store){}

  async load(){this.document=await this.store.read(file,this.document,validStudyTime);}

  time(id:StudyCourseId){return this.document.milliseconds[id]??0;}

  trackedFolders(){
    return Object.keys(this.document.milliseconds).filter(key=>key.startsWith(folderPrefix)).map(key=>key.slice(folderPrefix.length));
  }

  add(id:StudyCourseId,ms:number){
    if(!Number.isFinite(ms)||ms<=0)return;
    this.document.milliseconds[id]=this.time(id)+ms;
    this.dirty=true;
  }

  async checkpoint(now:number,force=false){
    if(!this.dirty||!force&&now<this.nextSaveAt)return;
    this.nextSaveAt=now+15_000;
    this.dirty=false;
    try{await this.store.write(file,structuredClone(this.document));}
    catch(error){this.dirty=true;throw error;}
  }
}
