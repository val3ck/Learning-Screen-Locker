export const assistTiming={grace:35_000,frame:105_000,idle:300_000,repeat:600_000} as const;

export interface AssistSettings {
  enabled: boolean;
  sound: boolean;
  node?: import('./node-helper').NodeHelperSettings;
}
export interface AssistEvidence {
  scope:string;
  revision:string;
  problem:string;
  course:string;
  task:string;
  detail:string;
  hint:string;
  excerpt?:string;
}
export interface AssistMessage {course:string;text:string;model?:string;reminder?:boolean;sound:boolean;preview?:boolean;countdown?:boolean}
export interface AssistTarget {key?:string;quote?:string;offset?:number}

export class AssistGate {
  private current?: AssistEvidence;
  private started=0;
  private shown?:string;

  observe(evidence:AssistEvidence,now:number) {
    if(!this.matches(evidence)){
      if(this.current?.scope!==evidence.scope)this.shown=undefined;
      this.started=now;
    }
    this.current=evidence;
  }

  reset(){this.current=undefined;this.shown=undefined;}

  matches(evidence:AssistEvidence) {
    return this.current?.scope===evidence.scope&&this.current.revision===evidence.revision&&this.current.problem===evidence.problem;
  }

  ready(now:number) {
    const evidence=this.current;
    return evidence&&this.shown!==evidence.problem&&now-this.started>=assistTiming.grace?evidence:undefined;
  }

  consume(evidence:AssistEvidence) {if(this.matches(evidence))this.shown=evidence.problem;}
}

export class AssistReminder {
  private since:number|undefined;
  private next=0;
  private count=0;
  private muted=false;

  reset(){this.since=undefined;this.next=0;this.count=0;this.muted=false;}
  returned(){this.since=undefined;this.next=0;this.count=0;}

  due(now:number,eligible:boolean,credited:boolean):'first'|'repeat'|undefined {
    if(!eligible||credited){this.returned();return;}
    if(this.muted)return;
    this.since??=now;
    if(this.count===0&&now-this.since>=assistTiming.idle){this.count=1;this.next=now+assistTiming.repeat;return 'first';}
    if(this.count===1&&now>=this.next){this.count=2;return 'repeat';}
  }

  mute(){this.muted=true;}
  snooze(now:number){if(!this.muted){this.count=1;this.next=now+300_000;}}
}

export function reminderIntent(text:string) {
  if(/(?:не нагадуй|вимкни|stop remind|mute)/iu.test(text))return 'mute';
  if(/(?:ще\s*5|через\s*5|snooze|five min)/iu.test(text))return 'snooze';
}
