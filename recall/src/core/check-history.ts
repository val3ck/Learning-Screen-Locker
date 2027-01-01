// Keep counters alongside a course's existing result, without a log of user submissions.
export interface CheckHistory { checks:number; misses:number; lastAt:string }
type Report = {passed:boolean; history?:CheckHistory};

export function checkEvidence(report:Report,at?:string){
  const h=report.history;
  if(h && Number.isSafeInteger(h.checks) && h.checks>0 && Number.isSafeInteger(h.misses)
      && h.misses>=0 && h.misses<=h.checks && typeof h.lastAt==='string'){
    return {checks:h.checks,misses:h.misses,lastAt:h.lastAt,basis:'history' as const};
  }
  // Older profiles have one known result. Import it once on the first new check.
  return {checks:1,misses:Number(!report.passed),lastAt:at,basis:'latest' as const};
}

export function recordCheck(previous:Report|undefined,passed:boolean,at:string):CheckHistory{
  const prior=previous?checkEvidence(previous):undefined;
  return {checks:(prior?.checks??0)+1,misses:(prior?.misses??0)+Number(!passed),lastAt:at};
}
