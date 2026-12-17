export const defaultNodeHelper = {
  hints: true,
  reminders: true,
  autoPause: true,
  secondReview: true,
  applyReview: true,
  adaptive: true,
  instructions: true,
  interval: 30,
  limit: 20,
  versions: 5,
  senior: 'openrouter/free',
  effort: 'auto',
  paid: false,
};
export type NodeHelperSettings = Omit<typeof defaultNodeHelper, 'effort'> & { effort: 'auto' | 'low' | 'medium' | 'high' };
export type NodeHelperOption = keyof NodeHelperSettings;
export type NodeReviewVote='fair'|'unfair';

export function applyNodeReviewVote(entries:Record<string,unknown>[],lessonId:string,id:string,feedback:NodeReviewVote){
  if(!entries.some(entry=>entry.id===id&&entry.lessonId===lessonId))throw Error('Оцінювання вже не знайдено в журналі.');
  const updated=entries.map(entry=>entry.id===id&&entry.lessonId===lessonId?{...entry,feedback}:entry);
  const rated=updated.filter(entry=>entry.feedback==='fair'||entry.feedback==='unfair');
  return {entries:updated,feedback,fair:rated.filter(entry=>entry.feedback==='fair').length,unfair:rated.filter(entry=>entry.feedback==='unfair').length};
}

export function applyNodeReviewDecision(entries:Record<string,unknown>[],lessonId:string,id:string){
  let found=false;
  const updated=entries.map(entry=>{
    if(entry.id!==id||entry.lessonId!==lessonId)return entry;
    found=true;
    const adjustment=entry.adjustment as {proposedScore?:unknown;applied?:unknown}|null;
    if(!adjustment||adjustment.applied!==false||!Number.isInteger(adjustment.proposedScore)||
      Number(adjustment.proposedScore)<0||Number(adjustment.proposedScore)>100)
      throw Error('Для цього оцінювання немає нової пропозиції.');
    return {...entry,finalScore:adjustment.proposedScore,adjustment:{...adjustment,applied:true},learnerDecision:'applied-second-review'};
  });
  if(!found)throw Error('Оцінювання вже не знайдено в журналі.');
  return updated;
}

export function nodeHelperSettings(value: unknown): NodeHelperSettings {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const flag = (key: NodeHelperOption) => input[key] !== false;
  const integer = (key: 'interval' | 'limit' | 'versions', min: number, max: number) => {
    const number = input[key];
    return typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max
      ? number : defaultNodeHelper[key];
  };
  return {
    hints: flag('hints'), reminders: flag('reminders'), autoPause: flag('autoPause'),
    secondReview: flag('secondReview'), applyReview: flag('applyReview'), adaptive: flag('adaptive'), instructions: flag('instructions'),
    interval: integer('interval', 20, 300), limit: integer('limit', 1, 120), versions: integer('versions', 1, 20),
    senior: typeof input.senior === 'string' && /^[\w./:-]{1,140}$/.test(input.senior) ? input.senior : defaultNodeHelper.senior,
    effort: input.effort === 'low' || input.effort === 'medium' || input.effort === 'high' ? input.effort : 'auto',
    paid: input.paid === true,
  };
}

export class NodeIdlePause {
  private warned = false;
  private until: number | undefined;
  private next = 0;
  private muted = false;

  due(now: number, idleSeconds: number) {
    if (idleSeconds < 300) {
      this.returned();
      return false;
    }
    return !this.warned && !this.muted && now >= this.next;
  }

  shown(now: number, autoPause: boolean) {
    this.warned = true;
    this.until = autoPause ? now + 30_000 : undefined;
  }

  expired(now: number) {
    return this.until !== undefined && now >= this.until;
  }

  cancel() { this.until = undefined; }

  paused() { this.until = undefined; this.warned = true; }

  returned() {
    this.cancel();
    this.warned = false;
  }

  answer(kind: 'open' | 'close' | 'snooze' | 'mute' | 'pause' | 'review', now: number) {
    this.cancel();
    if (kind === 'mute') this.muted = true;
    if (kind === 'snooze') {
      this.warned = false;
      this.next = now + 300_000;
    }
  }
}
