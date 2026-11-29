import {closeSync,fsyncSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import Bridge from '../integration/english-bridge.cjs';
import {validGradeJournal} from '../src/modules/english/vendor/engine';
import type {EnglishGradeJournal} from '../src/modules/english/types';

export class EnglishAssessmentJournal {
  readonly file:string;

  constructor(private readonly root:string){
    this.file=path.join(root,'assessment-journal.json');
  }

  /** Caller holds the same repository lock used to commit the lesson. */
  publish(pending:EnglishGradeJournal):void{
    if(!pending.entries.length)return;
    let existing:EnglishGradeJournal;
    try{
      existing=validGradeJournal(JSON.parse(readFileSync(this.file,'utf8'))) as EnglishGradeJournal;
    }catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
      existing={version:1,entries:[],prompts:{},inputs:{}};
    }

    const merged:EnglishGradeJournal=Bridge.mergeGradeJournal(existing,pending);
    if(merged.entries.length===existing.entries.length)return;
    mkdirSync(this.root,{recursive:true});
    const temporary=path.join(this.root,'assessment-journal-'+randomUUID()+'.tmp');
    try{
      const handle=openSync(temporary,'wx',0o600);
      try{
        writeFileSync(handle,JSON.stringify(merged,null,2),'utf8');
        fsyncSync(handle);
      }finally{closeSync(handle);}
      renameSync(temporary,this.file);
    }finally{
      try{unlinkSync(temporary);}catch{}
    }
  }
}
