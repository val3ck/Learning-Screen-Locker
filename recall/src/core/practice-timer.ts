import {FocusClock} from './learning';
import {minuteMs} from './tracks';

export const EARLY_EXIT_MS=15*minuteMs;
export const canExitPractice=(activeMs:number)=>activeMs>=EARLY_EXIT_MS;

export class PracticeTimer {
  private readonly clock=new FocusClock();
  private activeMs=0;
  private pauseUntil:number|undefined;
  private readonly budget:number|null;

  constructor(minutes:number|null){this.budget=minutes===null?null:Math.max(EARLY_EXIT_MS,minutes*minuteMs);}

  tick(now:number,active:boolean){
    if(this.pauseUntil!==undefined&&now>=this.pauseUntil)this.pause(true,0,now);
    return this.credit(this.clock.sample(performance.now(),active));
  }

  credit(ms:number){
    if(this.pauseUntil!==undefined||!Number.isFinite(ms)||ms<=0)return 0;
    this.activeMs=this.budget===null?this.activeMs+ms:Math.min(this.budget,this.activeMs+ms);
    return ms;
  }

  pause(resume:boolean,minutes:number,now=Date.now()){
    if(this.budget===null)return;
    if(resume)this.pauseUntil=undefined;
    else this.pauseUntil??=now+minutes*minuteMs;
    this.clock.reset();
  }

  get canExit(){return this.budget===null||canExitPractice(this.activeMs);}
  get expired(){return this.budget!==null&&this.activeMs>=this.budget;}

  view(pauseMinutes:number){
    return {activeMs:this.activeMs,remainingMs:this.budget===null?0:this.budget-this.activeMs,timed:this.budget!==null,pausedUntil:this.pauseUntil,canExit:this.canExit,pauseMinutes};
  }
}
