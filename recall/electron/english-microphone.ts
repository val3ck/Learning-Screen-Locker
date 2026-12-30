import {readFileSync,rmSync,writeFileSync} from 'node:fs';
import path from 'node:path';

// Consent belongs to this desktop profile, never to exported or imported lessons.
// Even an allowed profile must request a fresh, single-use ticket for every click.
export class EnglishMicrophone {
  private readonly file:string;
  private pending=false;
  private generation=0;
  private ticket?:{attempt:string;expires:number};

  constructor(profile:string,private readonly now=Date.now){
    this.file=path.join(profile,'english-microphone.txt');
  }

  status(){
    try{
      const value=readFileSync(this.file,'utf8');
      if(value==='allowed'||value==='declined')return value;
    }catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
    }
    return 'ask' as const;
  }

  reset(){
    this.generation++;
    this.ticket=undefined;
    rmSync(this.file,{force:true});
  }

  async request(attempt:string,current:()=>string|undefined,ask:()=>Promise<boolean>){
    if(this.pending||!attempt||attempt!==current())return false;
    this.pending=true;
    this.ticket=undefined;
    const generation=this.generation;
    try{
      let decision=this.status();
      if(decision==='ask'){
        decision=await ask()?'allowed':'declined';
        if(generation!==this.generation||attempt!==current())return false;
        writeFileSync(this.file,decision,{mode:0o600});
      }
      if(decision!=='allowed')return false;
      this.ticket={attempt,expires:this.now()+8000};
      return true;
    }finally{this.pending=false;}
  }

  consume(attempt:string|undefined){
    const ticket=this.ticket;
    this.ticket=undefined;
    return !!ticket&&ticket.attempt===attempt&&this.now()<ticket.expires;
  }
}
