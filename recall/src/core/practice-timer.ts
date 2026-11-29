import {FocusClock} from './learning';
import {minuteMs} from './tracks';

export const EARLY_EXIT_MS=15*minuteMs;
export const canExitPractice=(activeMs:number)=>activeMs>=EARLY_EXIT_MS;

export class PracticeTimer {
  private readonly clock=new FocusClock();
  private activeMs=0;
  private pauseUntil:number|undefined;
  private readonly budget:number;

  constructor(minutes:number){this.budget=Math.max(EARLY_EXIT_MS,minutes*minuteMs);}

  tick(now:number,active:boolean){
    if(this.pauseUntil!==undefined&&now>=this.pauseUntil)this.pause(true,0,now);
    return this.credit(this.clock.sample(performance.now(),active));
  }

  credit(ms:number){
    if(this.pauseUntil!==undefined||!Number.isFinite(ms)||ms<=0)return 0;
    this.activeMs=Math.min(this.budget,this.activeMs+ms);
    return ms;
  }

  pause(resume:boolean,minutes:number,now=Date.now()){
    if(resume)this.pauseUntil=undefined;
    else this.pauseUntil??=now+minutes*minuteMs;
    this.clock.reset();
  }

  get canExit(){return canExitPractice(this.activeMs);}
  get expired(){return this.activeMs>=this.budget;}

  view(pauseMinutes:number){
    return {activeMs:this.activeMs,remainingMs:this.budget-this.activeMs,pausedUntil:this.pauseUntil,canExit:this.canExit,pauseMinutes};
  }
}
