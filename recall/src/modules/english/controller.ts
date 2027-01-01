import {buildEnglishInsights,type EnglishGradeSummary} from '../../core/english-insights';
import {EARLY_EXIT_MS,canExitPractice} from '../../core/practice-timer';
import {defaultDuration,minuteMs,validDuration} from '../../core/tracks';
import * as CoachingLearning from './vendor/learning';
import * as EngineModule from './vendor/engine';
import * as Course from './vendor/course';
import * as Learning from './vendor/learning';
import {PRACTICE_VERSION,practiceTask,practiceMessage} from './practice';
import {englishDifficulty} from '../../core/difficulty';
import {personalizeReview} from './adaptive-review';
import {canWrapSpeaking,creditedSpeaking,dialogueKey,isSpeakingDialogue,speakingBrief,speakingQuestion,speakingDone,type SpeakingDialogue} from './dialogue';
import {kyivDayKey} from '../../core/calendar';
import {envelopeValid,type LearningAction,type LearningController,type LearningEnvelope,type LearningOutcome,type ActivityState} from '../../core/learning';
import type {EnglishDocument,EnglishCourseState,EnglishDay,EnglishRunPayload,EnglishView,EnglishAttempt,EnglishPractice,EnglishChoice,EnglishLanguageReport,EnglishLesson} from './types';
const {Engine,validateImport,normal,defaultState}=EngineModule as any;
const validGradeAuditId=(value:unknown):value is string=>typeof value==='string'&&/^(?:grade-[a-z0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(value);
export const ENGLISH_TARGET_MS=defaultDuration('english')*minuteMs,ENGLISH_SURRENDER_MS=EARLY_EXIT_MS,ENGLISH_EXTENSION_MS=30*60000;
export const ENGLISH_REVIEW_LIMIT=3;
const clone=<T>(value:T):T=>structuredClone(value);
export function newEnglishDocument(now=new Date()):EnglishDocument{return {version:2,revision:0,course:defaultState({},now),days:{},runs:[],activeRunId:null};}
export function validateEnglishDocument(value:unknown):EnglishDocument {
  const d=clone(value) as EnglishDocument;
  if(d?.version!==2||!Number.isInteger(d.revision)||d.revision<0||!d.days||typeof d.days!=='object'||!Array.isArray(d.runs)||d.runs.length>10000)throw new Error('Incompatible English progress file.');
  d.course=validateImport(d.course);
  if(d.parkedAttempts!==undefined){
    if(!Array.isArray(d.parkedAttempts)||d.parkedAttempts.length>84||new Set(d.parkedAttempts.map(a=>a?.id)).size!==d.parkedAttempts.length)throw Error('Invalid saved English lessons.');
    d.parkedAttempts=d.parkedAttempts.map(attempt=>validateImport({...d.course,activeSession:attempt,sessions:[]}).activeSession);
  }
  if(d.primaryAttemptId!==undefined&&!d.parkedAttempts?.some(a=>a.id===d.primaryAttemptId))throw Error('Invalid English lesson bookmark.');
  for(const attempt of [d.course.activeSession,...d.course.sessions,...d.parkedAttempts??[]]){
    if(!attempt)continue;
    for(const dialogue of [attempt.liveSpeaking,attempt.completedSpeaking]){
      if(dialogue!==undefined&&(!isSpeakingDialogue(dialogue)||!!dialogue.pilot!==!!attempt.lesson.connectedPilot))throw Error('Invalid saved conversation.');
    }
    const {completedSpeaking,speakingTurnOffset:offset}=attempt;
    if(completedSpeaking!==undefined||offset!==undefined){
      if(!completedSpeaking||!speakingDone(completedSpeaking)||offset===undefined||!Number.isSafeInteger(offset)||offset<=completedSpeaking.turn)throw Error('Invalid Speaking retry.');
    }
  }
  for(const [day,item] of Object.entries(d.days))if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!item||!Number.isFinite(item.activeMs)||item.activeMs<0||item.activeMs>120*minuteMs||item.targetMinutes!==undefined&&!validDuration('english',item.targetMinutes)||['dismissed','fulfilled','learningComplete'].some(k=>typeof item[k as keyof EnglishDay]!=='boolean'))throw new Error('Invalid daily English progress.');
  for(const run of d.runs)if(!envelopeValid(run)||run.moduleId!=='english'||!run.payload||!['lesson','break','reinforcement'].includes(run.payload.phase)||!Number.isFinite(run.payload.breakRemainingMs)||run.payload.breakRemainingMs<0||run.payload.breakRemainingMs>300000||!Number.isInteger(run.payload.practiceIndex)||run.payload.practiceIndex<0)throw new Error('Invalid English session.');
  for(const {payload:p}of d.runs){if(typeof p.lessonId!=='string'||!Course.getLesson(p.lessonId)||(p.manualBreaks!==undefined&&(!Number.isInteger(p.manualBreaks)||p.manualBreaks<0||p.manualBreaks>2))||typeof p.breakUsed!=='boolean')throw new Error('Invalid lesson state.');if(p.practice){const r=p.practice;if(!['word','choice','production','sentence'].includes(r.kind)||!['id','prompt','answer','explanation','value'].every(k=>typeof r[k as keyof typeof r]==='string'&&(r[k as keyof typeof r] as string).length<=20000)||typeof r.revealed!=='boolean'||!Number.isInteger(r.attempts)||r.attempts<0||r.options!==undefined&&(!Array.isArray(r.options)||r.options.length>10||!r.options.every(o=>typeof o==='string')))throw new Error('Invalid practice exercise.');}if(p.practiceHistory!==undefined&&(!Array.isArray(p.practiceHistory)||p.practiceHistory.length>100))throw new Error('Invalid practice history.');}
  for(const {payload:p} of d.runs){
    if(p.overtimeBlock!==undefined&&(!Number.isInteger(p.overtimeBlock)||p.overtimeBlock<0||p.overtimeBlock>7||p.phase!=='lesson'))throw Error('Invalid final English block.');
    if(p.revisit!==undefined&&p.revisit!==true)throw Error('Invalid English review state.');
    if(p.pauseUntil!==undefined&&(!Number.isSafeInteger(p.pauseUntil)||p.pauseUntil<=0))throw Error('Invalid English pause deadline.');
  }
  if(d.activeRunId!==null&&!d.runs.some(r=>r.id===d.activeRunId))throw new Error('No active English session was found.');
  for(const run of d.runs)if(run.payload.extraPractice!==undefined&&(run.payload.extraPractice!==true||run.activeMs>ENGLISH_EXTENSION_MS||run.mode==='daily'||run.payload.phase==='break'))throw new Error('Invalid English extra practice state.');
  return d;
}
export function importEnglishCourse(source:unknown,now=new Date(),targetMinutes=defaultDuration('english')):EnglishDocument {
  const targetMs=targetMinutes*minuteMs;
  const raw=source as any,document=newEnglishDocument(now),course=validateImport(raw?.format==='english-daily-progress'?raw.state:raw?.version===2&&raw.course?raw.course:raw?.learnedWords||raw?.completedMilestones?defaultState(raw,now):raw);
  // Reconstruct learning days from real timestamps, retaining original session data.
  course.completedDays=[...new Set(course.sessions.filter((s:any)=>s.status==='completed').map((s:any)=>kyivDayKey(new Date(s.endedAt||s.startedAt))))];
  document.course=course;document.importedAt=now.toISOString();
  for(const session of course.sessions){const day=kyivDayKey(new Date(session.endedAt||session.startedAt)),entry=document.days[day]??={activeMs:0,dismissed:false,fulfilled:false,learningComplete:false};entry.targetMinutes=targetMinutes;entry.activeMs=Math.min(targetMs,entry.activeMs+session.activeMs);entry.learningComplete=true;entry.fulfilled=entry.activeMs>=targetMs;}
  if(course.activeSession){const s=course.activeSession,day=kyivDayKey(new Date(s.startedAt)),entry=document.days[day]??={activeMs:0,dismissed:false,fulfilled:false,learningComplete:false};entry.targetMinutes=targetMinutes;entry.activeMs=Math.min(targetMs,entry.activeMs+s.activeMs);entry.fulfilled=entry.activeMs>=targetMs;}
  return document;
}
export class EnglishController implements LearningController {
  document:EnglishDocument;private engine:any;
  // Desktop publishes grades outside course JSON. Only aggregates stay in memory.
  recordedGrades?:EnglishGradeSummary;
  // Desktop archives graded answers on save. Only the standalone engine keeps all checks in state.
  get practiceDifficulty(){return this.recordedGrades?.difficulty??englishDifficulty(this.document.course.gradeJournal?.entries??[]);}
  constructor(state:unknown=newEnglishDocument(),private now:()=>Date=()=>new Date(),private configuredMinutes=()=>defaultDuration('english')){
    this.document=validateEnglishDocument(state);const adapter={getItem:(key:string)=>key==='english_daily_v1'?JSON.stringify(this.document.course):null,setItem:(key:string,value:string)=>{if(key==='english_daily_v1')this.document.course=JSON.parse(value);}};
    this.engine=new Engine(adapter,this.now,kyivDayKey);
    // The desktop host owns atomic persistence. Avoid serialising the whole
    // course history on every keypress inside the browser-oriented engine.
    this.engine.save=()=>{this.document.course=this.engine.state;return this.engine.state;};
  }
  snapshot(){return this.document.runs.find(r=>r.id===this.document.activeRunId)||null;}
  private current(){return this.engine.current() as EnglishAttempt|null;}
  changeLesson(fn:(attempt:EnglishAttempt)=>void){
    const attempt=this.current(),run=this.snapshot();
    if(!attempt||run?.status!=='active'||run.payload.phase!=='lesson'||run.payload.pauseUntil!==undefined)throw Error('Open the lesson first.');
    fn(attempt);
    this.reachBoundary();this.changed();
  }
  acceptSpeakingDialogue(next:SpeakingDialogue){
    const attempt=this.current(),run=this.snapshot();
    if(!attempt||run?.status!=='active'||run?.payload.phase!=='lesson'||attempt.lesson.blocks[attempt.blockIndex]?.id!=='speaking')throw Error('Open the Speaking block first.');
    if(!isSpeakingDialogue(next)||!!next.pilot!==!!attempt.lesson.connectedPilot||next.turn!==(attempt.liveSpeaking?.turn??0)+1||speakingDone(attempt.liveSpeaking))throw Error('The conversation changed.');
    const previousQuestion=speakingQuestion(attempt.lesson,attempt.liveSpeaking);
    const checked=next.messages.at(-2),review=checked?.review,grading=review?.grading;
    attempt.liveSpeaking=next;
    if(checked?.role==='user'&&review&&grading?.source==='ai'){
      const brief=speakingBrief(attempt.lesson);
      this.engine.recordGrade({attemptId:attempt.id,lesson:attempt.lesson,lessonId:attempt.lessonId,block:'speaking',
        taskId:dialogueKey(next,attempt.speakingTurnOffset),task:previousQuestion,context:{facts:brief.facts,goal:brief.goal,question:previousQuestion},
        checkedAnswer:checked.text,source:'ai',criterion:'speaking-reply-relevance-clarity-language',checkedAt:grading.checkedAt,
        provider:grading.provider,model:grading.model,systemPrompt:grading.systemPrompt,gradingInput:grading.gradingInput,
        result:{correct:null,score:review.score},rubric:review.criteria,
        explanation:{summary:review.reason,corrections:(review.corrections||[]).map((fix:any)=>({original:checked.text.slice(fix.start,fix.end),replacement:fix.replacement,explanation:fix.explanation}))}});
      delete grading.systemPrompt;delete grading.gradingInput;
    }
    this.reachBoundary();this.changed();
  }
  private dayFor(key:string){return this.document.days[key]??={activeMs:0,dismissed:false,fulfilled:false,learningComplete:false};}
  day(){return this.dayFor(kyivDayKey(this.now()));}
  canExitEarly(run=this.snapshot()){return !!run&&canExitPractice(run.payload.extraPractice||run.payload.revisit?run.activeMs:this.dayFor(run.dayKey).activeMs);}
  private targetMs(day=this.day()){return (day.targetMinutes??this.configuredMinutes())*minuteMs;}
  private changed(){this.document.course=this.engine.state;this.document.revision++;const run=this.snapshot();if(run)run.revision++;}
  private archives():EnglishAttempt[]{return ((this.document.course.migration as any)?.manualAdvances||[]).map((entry:any)=>entry.attempt);}
  private park(attempt:EnglishAttempt){
    attempt.paused=true;
    this.document.parkedAttempts=[...(this.document.parkedAttempts||[]).filter(a=>a.id!==attempt.id),attempt];
  }
  private restorePrimary(){
    if(this.document.primaryAttemptId===undefined)return;
    const id=this.document.primaryAttemptId,current=this.current();
    if(current&&current.id!==id)this.park(current);
    this.engine.state.activeSession=this.document.parkedAttempts?.find(a=>a.id===id)??null;
    this.document.parkedAttempts=this.document.parkedAttempts?.filter(a=>a.id!==id);
    const restored=this.current();
    if(restored)CoachingLearning.refreshCases(restored,Course.getLesson(restored.lessonId),Course.lessons);
    delete this.document.primaryAttemptId;
  }
  private firstUnfinished(){
    const index=Course.BLOCKS.findIndex((block:any)=>block.id==='summary'||!this.engine.requirements(block.id));
    return Math.max(0,index);
  }
  private createRun(mode:'daily'|'practice'|'demo',lessonId:string,phase:EnglishRunPayload['phase']){
    const now=this.now();
    const run:LearningEnvelope<EnglishRunPayload>={version:2,id:`en-${now.getTime()}-${Math.random().toString(36).slice(2,9)}`,moduleId:'english',contentVersion:Course.VERSION,dayKey:kyivDayKey(now),revision:0,mode,status:'active',startedAt:now.toISOString(),activeMs:0,payload:{phase,lessonId,breakRemainingMs:0,breakUsed:false,practiceIndex:0,practice:null}};
    this.document.runs.push(run);this.document.activeRunId=run.id;
    return run;
  }
  start(mode:'daily'|'practice'|'demo'='practice'){
    const day=this.day(),key=kyivDayKey(this.now()),old=this.snapshot();
    if(day.fulfilled||mode==='daily'&&day.dismissed)return;
    if(old&&old.dayKey===key&&!old.endedAt&&!old.payload.revisit&&!old.payload.extraPractice){
      day.targetMinutes??=defaultDuration('english');
      old.status='active';if(this.current()&&old.payload.phase==='lesson')this.engine.pause(false);
      if(old.payload.phase==='reinforcement'){
        if(old.payload.practiceIndex>=ENGLISH_REVIEW_LIMIT)this.closeRun(old,'completed');
        else this.ensurePractice();
      }else this.reachBoundary();
      this.changed();return;
    }
    if(old&&!old.endedAt){old.status='partial';old.endedAt=this.now().toISOString();}
    this.restorePrimary();
    const existing=this.current(),attempt=existing||this.engine.start();
    if(!attempt){day.fulfilled=true;this.changed();return;}
    if(!existing)personalizeReview(this.engine.state,attempt,this.practiceDifficulty);
    if(existing&&old?.dayKey!==key)attempt.blockIndex=this.firstUnfinished();
    day.targetMinutes=this.configuredMinutes();
    const run=this.createRun(mode,attempt.lessonId,'lesson');
    if(old&&old.payload.lessonId===attempt.lessonId){
      run.payload.breakUsed=old.payload.breakUsed;
      if(old.dayKey===key)run.payload.manualBreaks=old.payload.manualBreaks;
    }
    this.engine.pause(false);this.reachBoundary();this.changed();
  }
  startSavedLesson(lessonId:string,mode:'practice'|'demo'){
    const old=this.snapshot(),current=this.current();
    if(old&&!old.endedAt&&old.status==='active')throw Error('Save the active session first.');
    if(this.document.course.sessions.some(a=>a.lessonId===lessonId&&a.status==='completed'))throw Error('Open the completed lesson to see its saved answers.');
    if(!current||current.lessonId!==lessonId){
      const saved=this.document.parkedAttempts?.find(a=>a.lessonId===lessonId)||this.archives().find(a=>a.lessonId===lessonId);
      if(!saved)throw Error('This unfinished lesson is unavailable.');
      if(current&&!this.document.primaryAttemptId){this.park(current);this.document.primaryAttemptId=current.id;}
      else if(current)this.park(current);
      this.engine.state.activeSession=clone(saved);
      this.document.parkedAttempts=this.document.parkedAttempts?.filter(a=>a.id!==saved.id);
      if(this.document.primaryAttemptId===saved.id)delete this.document.primaryAttemptId;
      this.current()!.resumedFromArchive=true;
    }
    if(old&&!old.endedAt){old.status='partial';old.endedAt=this.now().toISOString();}
    const attempt=this.current()!;
    CoachingLearning.refreshCases(attempt,Course.getLesson(attempt.lessonId),Course.lessons);
    attempt.blockIndex=this.firstUnfinished();
    this.createRun(mode,attempt.lessonId,'lesson').payload.revisit=true;
    this.engine.pause(false);this.changed();
  }
  canExtend(){
    const run=this.snapshot(),today=kyivDayKey(this.now());
    return !!run&&run.dayKey===today&&!!this.document.days[today]?.fulfilled&&
      (run.payload.extraPractice?!run.endedAt&&run.status==='paused':!!run.endedAt);
  }
  startExtension(mode:'practice'|'demo'='practice'){
    const old=this.snapshot();
    if(!old||!this.canExtend())throw Error('Extra practice is available after today’s English session.');
    if(old.payload.extraPractice){
      old.status='active';
    }else{
      const attempt=this.current(),now=this.now();
      const run:LearningEnvelope<EnglishRunPayload>={version:2,id:`en-extra-${now.getTime()}-${Math.random().toString(36).slice(2,9)}`,moduleId:'english',contentVersion:old.contentVersion,dayKey:old.dayKey,revision:0,mode,status:'active',startedAt:now.toISOString(),activeMs:0,payload:{
        phase:attempt?.lessonId===old.payload.lessonId?'lesson':'reinforcement',lessonId:old.payload.lessonId,breakRemainingMs:0,breakUsed:true,extraPractice:true,practiceIndex:old.payload.practiceIndex,practice:null,
      }};
      this.document.runs.push(run);this.document.activeRunId=run.id;
    }
    if(this.snapshot()?.payload.phase==='lesson')this.engine.pause(false);else this.ensurePractice();
    this.changed();
  }
  pause(until?:number){
    const run=this.snapshot();
    if(!run||run.endedAt)return;
    run.status='paused';
    if(until===undefined)delete run.payload.pauseUntil;else run.payload.pauseUntil=until;
    if(this.current())this.engine.pause(true);
    this.changed();
  }
  timedPause(){
    const run=this.snapshot();
    const until=run?.payload.pauseUntil;
    if(!run||until===undefined||run.status!=='paused'||run.endedAt||run.dayKey!==kyivDayKey(this.now()))return null;
    if(run.payload.phase!=='reinforcement'&&this.current()?.lessonId!==run.payload.lessonId)return null;
    return {runId:run.id,until};
  }
  resumeTimedPause(expectedRunId?:string){
    const pause=this.timedPause();
    if(!pause||(expectedRunId!==undefined&&pause.runId!==expectedRunId))return false;
    const run=this.snapshot()!;
    run.status='active';
    delete run.payload.pauseUntil;
    if(run.payload.phase==='lesson')this.engine.pause(false);
    else if(run.payload.phase==='reinforcement')this.ensurePractice();
    this.changed();
    return true;
  }
  setInPlaceBreak(until?:number){
    const run=this.snapshot();
    if(!run||run.endedAt||run.status!=='active')throw Error('English is not active.');
    if(until===undefined)delete run.payload.pauseUntil;
    else if(run.payload.pauseUntil===undefined){
      const used=run.payload.manualBreaks??0;
      if(used>=2)throw Error('You have used both breaks for this session.');
      if(!Number.isSafeInteger(until)||until<=this.now().getTime())throw Error('Invalid break deadline.');
      run.payload.manualBreaks=used+1;
      run.payload.pauseUntil=until;
    }
    else return;
    this.changed();
  }
  private question(key:string):EnglishChoice|null {const s=this.current();if(!s)return null;const match=/^(reading|listening|grammar)-(\d+)$/.exec(key);if(!match)return null;const index=Number(match[2]);return match[1]==='grammar'?s.lesson.grammar.exercises[index]||null:s.lesson[match[1] as 'reading'|'listening'].questions[index]||null;}
  exitQuestions(){const s=this.current();if(!s||s.lesson.productionMode==='ai-opinion-v1')return [];return [...s.lesson.vocabulary.slice(3).map((v,i)=>{const task=(Learning as any).wordTask(v);return {key:`exit-${i}`,prompt:`${task.prompt}\nClue: ${task.clue}\nType ONE word or phrase.`,kind:'word' as const,answer:v.en};}),...s.lesson.grammar.exercises.slice(0,2).map((q,i)=>{const options=[...q.options.slice(1),q.options[0]];return {key:`exit-${i+3}`,prompt:q.prompt,kind:'choice' as const,answer:q.options[q.correct],options,correct:options.indexOf(q.options[q.correct])};})];}
  languageTarget(key:string,attemptId?:string){
    if(!/^(vocab-example|vocab-\d+|reading-\d+|listening-\d+|grammar-\d+|retell|monologue|turn-[0-2]|retry|writing|review-\d+)$/.test(key))throw new Error('This field does not use the language checker.');
    const active=this.current(),attempt=attemptId?[active,...this.document.course.sessions,...this.document.parkedAttempts??[],...this.archives()].find(s=>s?.id===attemptId):active;
    if(!attempt)throw new Error('This saved answer is not available.');const text=attempt.answers[key];if(!text?.trim())throw new Error('Write your English answer before checking it.');
    if(/^\[(Локальний аудіозапис|Local audio recording)/.test(text))throw new Error('Your recording is saved. Type what you said to check its wording; audio is not automatically transcribed.');
    return {attemptId:attempt.id,key,text};
  }
  assessmentBundle(area:string){if(area==='practice'){const p=this.snapshot()?.payload.practice;if(!p?.value.trim())throw new Error('Write your own practice response first.');return {area,answers:[{key:'practice',task:p.prompt,text:p.value,context:p.reference?.text||p.clue||p.hint||p.explanation,taskId:p.id}]};}const s=this.current();if(!s)throw new Error('Resume a lesson first.');return (Learning as any).assessmentBundle(s,area);}
  acceptAI(a:any){if(a.area==='practice'){
    const run=this.snapshot()!,p=run.payload.practice!,bundle=this.assessmentBundle('practice');
    if(a.snapshot!==JSON.stringify(bundle.answers.map((r:any)=>[r.key,r.text])))throw new Error('Practice draft changed. Submit it again.');
    (p as any).aiAssessment=a;p.result={correct:a.passed,assisted:p.revealed||p.attempts>0,scope:'ai',at:a.checkedAt,message:a.answers[0].summary};
    const session=this.document.course.sessions.slice().reverse().find(s=>s.lessonId===run.payload.lessonId);
    const auditId=validGradeAuditId(a.answers[0]?.auditId)?a.answers[0].auditId:undefined;
    const journalEntry=this.engine.recordGrade({id:auditId,attemptId:session?.id||run.id,runId:run.id,lesson:session?.lesson||Course.getLesson(run.payload.lessonId),lessonId:run.payload.lessonId,block:'reinforcement',taskId:p.id+'-'+run.payload.practiceIndex,task:p.prompt,context:p.reference?.text||p.clue||p.hint||p.explanation,checkedAnswer:p.value,source:'ai',criterion:'ai-rubric-5x0-4',checkedAt:a.checkedAt,provider:a.answers[0]?.provider||a.provider,model:a.answers[0]?.model||a.model,systemPrompt:a.answers[0]?.systemPrompt||a.systemPrompt,gradingInput:a.answers[0]?.gradingInput||a.gradingInput,result:{passed:!!a.passed,correct:!!a.passed,score:a.answers[0]?.score},rubric:a.answers[0]?.scores,explanation:{summary:a.answers[0]?.summary||'',...(a.answers[0]?.taskFeedback?{taskFeedback:a.answers[0].taskFeedback}:{}),...(a.answers[0]?.nextStep?{nextStep:a.answers[0].nextStep}:{})}});
    if(!auditId)a.answers[0].auditId=journalEntry.id;
    for(const row of a.answers||[]){delete row.systemPrompt;delete row.gradingInput;}
    delete a.systemPrompt;delete a.gradingInput;
    p.attempts++;
  }else this.engine.acceptAI(a);this.reachBoundary();this.changed();}
  acceptLanguageCheck(key:string,report:EnglishLanguageReport){this.engine.acceptLanguageCheck(key,report);this.reachBoundary();this.changed();}
  reviewLanguageFlags(key:string){const s=this.current(),report=s?.languageChecks?.[key];if(!s||!report||report.text!==s.answers[key])throw new Error('Check the current answer first.');report.reviewed=true;report.ignored=true;this.engine.acceptLanguageCheck(key,report);this.reachBoundary();this.changed();}
  private lessonReady(){return !!this.current()&&Course.BLOCKS.every((b:any)=>this.engine.requirements(b.id))&&this.exitQuestions().every(q=>this.current()!.results[q.key]?.correct);}
  dispatch(action:LearningAction){
    const run=this.snapshot();
    if(action.type==='save-and-exit'){this.finish(run?.payload.phase==='reinforcement'?'completed':'partial');return;}
    // Flush an input event that was already in flight when the host paused or
    // reached its budget. It changes no time and awards no completion credit.
    if(run&&action.type==='answer'&&(run.status==='paused'||!!run.endedAt&&this.now().getTime()-Date.parse(run.endedAt)<=10000)){
      const key=action.key||'';if(!key||['__proto__','prototype','constructor'].includes(key)||key.length>150||(action.value||'').length>20000)throw new Error('Invalid answer.');
      if(run.payload.phase==='lesson'&&this.current()?.lessonId===run.payload.lessonId)this.engine.setAnswer(key,action.value||'',action.flag?'voice':'typed');else if(run.payload.practice){run.payload.practice.value=action.value||'';delete run.payload.practice.result;}this.changed();return;
    }
    if(!run||run.endedAt||run.status!=='active')throw new Error('There is no active English session.');
    if(action.type==='skip-break'){if(run.payload.phase!=='break')return;run.payload.breakRemainingMs=0;run.payload.phase='lesson';this.engine.pause(false);this.reachBoundary();this.changed();return;}
    if(run.payload.phase==='break')throw new Error('You are on a break. You can resume now.');
    if(run.payload.phase==='reinforcement'){this.practiceAction(action);this.changed();return;}
    const s=this.current();if(!s)throw new Error('Lesson unavailable.');
    if(run.payload.overtimeBlock!==undefined&&['select-block','previous','advance'].includes(action.type))throw Error('Use Finish for today to save your progress.');
    const key=action.key||'';
    if(key.length>150||action.value&&action.value.length>20000)throw new Error('The answer is too long.');
    if(['__proto__','prototype','constructor'].includes(key))throw new Error('Invalid answer key.');
    switch(action.type){
      case 'restart-speaking':{
        const previous=s.liveSpeaking;
        if(s.lesson.blocks[s.blockIndex]?.id!=='speaking'||!previous||!speakingDone(previous)||run.payload.pauseUntil!==undefined||run.payload.overtimeBlock!==undefined)throw Error('Complete the Speaking dialogue before restarting.');
        // Keep the last completed conversation and reserve fresh keys for drafts, audio and reviews.
        s.completedSpeaking=previous;
        s.speakingTurnOffset=(s.speakingTurnOffset??0)+previous.turn+1;
        delete s.liveSpeaking;
        break;
      }
      case 'finish-speaking':{
        if(s.lesson.blocks[s.blockIndex]?.id!=='speaking'||!canWrapSpeaking(s.liveSpeaking))throw Error('Finish a few Speaking replies first.');
        s.liveSpeaking={...s.liveSpeaking,status:'wrapped'};
        break;
      }
      case 'import-personal-review':this.engine.importPersonalReview(action.value||'');break;
      case 'use-transcript':{const t=(s as any).proposedTranscripts?.[key];if(!t?.text?.trim())throw new Error('No usable transcript available. Type your answer or retry ASR.');(s as any).transcriptHistory=[...((s as any).transcriptHistory||[]),{key,text:s.answers[key]||'',at:new Date().toISOString()}].slice(-30);this.engine.setAnswer(key,t.text,'voice');delete (s as any).recordingNeedsTranscript?.[key];t.confirmed=true;break;}
      case 'select-block':{const index=Number(action.value);if(!Number.isInteger(index)||index<0||index>7)throw new Error('Invalid block.');s.blockIndex=index;break;}
      case 'reading-feedback':{
        const step=s.lesson.reading.steps?.find((item:any)=>item.answerKey===key);
        if(s.lesson.blocks[s.blockIndex]?.id!=='reading'||s.lesson.reading.version!==2||!step||
           !(s as any).aiAssessments?.reading?.answers?.some((row:any)=>row.key===key))throw Error('Reading feedback unavailable.');
        s.readingStepId=step.id;
        break;
      }
      case 'reading-next':{
        const steps=s.lesson.reading.steps||[],index=steps.findIndex((step:any)=>step.id===s.readingStepId);
        if(s.lesson.blocks[s.blockIndex]?.id!=='reading'||s.lesson.reading.version!==2||index<0)throw Error('Reading fragments are unavailable for this saved lesson.');
        if(!s.answers[steps[index].answerKey]?.trim())throw Error('Answer this question before moving to the next fragment.');
        if(index<steps.length-1)s.readingStepId=steps[index+1].id;
        break;
      }
      case 'reading-prev':{
        const steps=s.lesson.reading.steps||[],index=steps.findIndex((step:any)=>step.id===s.readingStepId);
        if(s.lesson.blocks[s.blockIndex]?.id!=='reading'||s.lesson.reading.version!==2||index<0)throw Error('Reading fragments are unavailable for this saved lesson.');
        if(index>0)s.readingStepId=steps[index-1].id;
        break;
      }
      case 'answer':this.engine.setAnswer(key,action.value||'',action.flag?'voice':'typed');break;
      case 'keep-wording':this.reviewLanguageFlags(key);break;
      case 'hint':this.engine.reveal(key);break;
      case 'check':{
        const vocab=/^vocab-(\d+)$/.exec(key),review=/^review-(\d+)$/.exec(key),exit=this.exitQuestions().find(q=>q.key===key),q=this.question(key);
        if((Learning as any).findGuidedTask(s.lesson,key))this.engine.checkGuided(key);
        else if(vocab&&s.lesson.vocabulary[Number(vocab[1])])this.engine.checkText(key,s.lesson.vocabulary[Number(vocab[1])].en);
        else if(review&&s.reviews[Number(review[1])])this.engine.checkText(key,s.reviews[Number(review[1])].answer);
        else if(exit){
          const submitted=s.answers[key]||'';
          const correct=exit.kind==='word'?normal(submitted)===normal(exit.answer):!!submitted&&Number(submitted)===exit.correct;
          const checkedAnswer=exit.kind==='choice'&&/^\d+$/.test(submitted)?exit.options?.[Number(submitted)]??submitted:submitted;
          this.engine.grade(key,correct,{journal:{block:'final-check',taskId:key,task:exit.prompt,
            context:s.lesson.concept.summary||s.lesson.concept.explanation,
            criterion:exit.kind==='word'?'normalized-exact-text':'multiple-choice-key',expectedAnswer:exit.answer,checkedAnswer}});
        }
        else if(q)this.engine.checkChoice(key,q);else throw new Error('You can check this answer against the model.');break;
      }
      case 'self':{
        if(s.lesson.productionMode==='ai-opinion-v1'||s.lesson.guidedTasks?.version===1)throw new Error('Self-reported checks cannot complete guided tasks.');
        const allowed=/^(review-\d+|vocab-example|retell|speaking-reflection|writing-check-[0-2])$/.test(key);if(!allowed)throw new Error('Unknown criterion.');
        if(!action.flag){delete s.results[key];this.engine.save();break;}
        const answerKey=key==='speaking-reflection'?'retry':key.startsWith('writing-check')?'writing':key;
        if(!s.answers[answerKey]?.trim())throw new Error('Add your answer or recording first.');
        if(key==='vocab-example'&&s.lesson.vocabulary.filter(v=>normal(s.answers[key]).includes(normal(v.en))).length<2)throw new Error('Use at least two of today’s phrases.');
        this.engine.grade(key,true,{selfReported:true,assisted:true});s.results[key].selfReported=true;break;
      }
      case 'self-feedback':{
        if(s.lesson.guidedTasks?.version===1)throw new Error('Complete the guided tasks; free feedback does not award task credit.');
        const area=action.area;if(area!=='speaking'&&area!=='writing')throw new Error('Unknown section.');if(!s.answers[area==='speaking'?'monologue':'writing']?.trim())throw new Error('Add your answer first.');
        const corrections=s.answers['correction-original']?.trim()&&s.answers['correction-improved']?.trim()?[{original:s.answers['correction-original'],improved:s.answers['correction-improved'],explanation:'Your revision after comparing it with the model.'}]:[];
        s.feedback[area]={source:'self',summary:'You checked your meaning against the model. Grammar and pronunciation were not graded.',corrections,rewrite:'',skills:null};this.engine.save();break;
      }
      case 'pilot-listening-help':
      case 'pilot-listening-retry':
        Learning.pilotGistHelp(s,action.type==='pilot-listening-help');
        break;
      case 'listen-complete':s.listens++;this.engine.save();break;
      case 'transcript':s.transcriptVisible=true;this.engine.save();break;
      case 'audio-unavailable':s.listeningUnavailable=true;s.transcriptVisible=true;this.engine.save();break;
      case 'previous':this.engine.previous();break;
      case 'advance':this.engine.advance();break;
      case 'complete-lesson':{
        if(!this.lessonReady())throw new Error('Finish the sections and the final check.');
        this.completeLesson(run);
        if(run.payload.revisit||run.payload.extraPractice||this.day().activeMs>=this.targetMs())this.closeRun(run,'completed');
        else{run.payload.phase='reinforcement';this.ensurePractice();}
        break;
      }
      default:throw new Error('Unknown English action.');
    }this.reachBoundary();this.changed();
  }
  private completeLesson(run:LearningEnvelope<EnglishRunPayload>){
    this.engine.finish();
    if(!run.payload.revisit&&!run.payload.extraPractice)this.dayFor(run.dayKey).learningComplete=true;
  }
  private closeRun(run:LearningEnvelope<EnglishRunPayload>,outcome:LearningOutcome){
    run.status=outcome;run.endedAt=this.now().toISOString();
    const attempt=this.current();
    if(attempt&&run.payload.phase!=='reinforcement'){
      attempt.blockIndex=this.firstUnfinished();
      this.engine.pause(true);
    }
    if(run.payload.revisit){this.restorePrimary();return;}
    if(run.payload.extraPractice)return;
    const day=this.dayFor(run.dayKey);
    day.dismissed=true;
    day.fulfilled=outcome==='completed'||day.activeMs>=this.targetMs(day);
  }
  private reachBoundary(){
    const run=this.snapshot(),attempt=this.current();
    if(!run||run.endedAt||run.status!=='active'||!attempt||run.payload.phase!=='lesson'||run.payload.extraPractice||run.payload.revisit||this.dayFor(run.dayKey).activeMs<this.targetMs(this.dayFor(run.dayKey)))return;
    run.payload.overtimeBlock??=attempt.blockIndex;
  }
  tick(milliseconds:number,activity:ActivityState){
    const run=this.snapshot();if(!run||run.endedAt||run.status!=='active')return;
    if(run.dayKey!==kyivDayKey(this.now())){this.closeRun(run,'partial');this.changed();return;}
    if(run.payload.pauseUntil!==undefined){
      if(this.now().getTime()>=run.payload.pauseUntil)this.setInPlaceBreak();
      return;
    }
    if(!activity.active||activity.waiting)return;
    const delta=Math.max(0,Math.min(milliseconds,5000));if(!delta)return;
    if(run.payload.phase==='break'){run.payload.breakRemainingMs=Math.max(0,run.payload.breakRemainingMs-delta);if(!run.payload.breakRemainingMs){run.payload.phase='lesson';this.engine.pause(false);this.reachBoundary();}this.changed();return;}
    const day=this.day(),extra=run.payload.extraPractice||run.payload.revisit;
    const credited=extra?Math.min(delta,Math.max(0,ENGLISH_EXTENSION_MS-run.activeMs)):delta;
    if(!extra)day.activeMs=Math.max(day.activeMs,Math.min(this.targetMs(day),day.activeMs+credited));
    run.activeMs+=credited;
    if(run.payload.phase==='lesson')this.engine.tick(credited,{visible:true,focused:true});
    if(extra&&run.activeMs>=ENGLISH_EXTENSION_MS){if(run.payload.phase==='lesson'&&this.lessonReady())this.completeLesson(run);this.closeRun(run,run.payload.phase==='lesson'&&this.current()?'partial':'completed');}
    else this.reachBoundary();
    this.changed();
  }
  finish(outcome:LearningOutcome){
    const run=this.snapshot();if(!run||run.endedAt)return;
    if(outcome==='surrendered'&&!this.canExitEarly(run))throw new Error('“Finish early” is available after 15 active minutes.');
    if(outcome==='partial'&&(run.payload.revisit||run.payload.extraPractice)&&!this.canExitEarly(run))throw Error('Save and exit is available after 15 active minutes.');
    if((outcome==='completed'||outcome==='partial')&&!(run.payload.phase==='reinforcement'||run.payload.overtimeBlock!==undefined||run.payload.revisit||run.payload.extraPractice))throw new Error('Finish the lesson or use “Finish early”.');
    if(outcome==='completed'&&run.payload.phase!=='reinforcement')throw new Error('Save this lesson as unfinished.');
    if(outcome==='partial'&&run.payload.overtimeBlock!==undefined&&this.lessonReady()){
      this.completeLesson(run);
      outcome='completed';
    }
    this.closeRun(run,outcome);this.changed();
  }
  private ensurePractice(){
    const run=this.snapshot();if(!run||run.endedAt)return;
    const current=run.payload.practice;
    if(current&&(current.presentationVersion===PRACTICE_VERSION||current.presentationVersion===2&&(current.value||current.attempts||current.revealed)))return;
    const record=[...this.document.course.sessions].reverse().find(s=>s.lessonId===run.payload.lessonId);
    const lesson=(Learning as any).englishLesson(record?.lesson||Course.getLesson(run.payload.lessonId)||Course.lessons[0]) as EnglishLesson;
    // Keep the previous run's open response in the persisted history when migrating it.
    if(run.payload.practice?.value)run.payload.practiceHistory=[...(run.payload.practiceHistory||[]),clone(run.payload.practice)].slice(-100);
    const history=this.document.runs.filter(r=>r.dayKey===run.dayKey&&r.payload.lessonId===run.payload.lessonId)
      .flatMap(r=>[...(r.payload.practiceHistory||[]),...(r!==run&&r.payload.practice?[r.payload.practice]:[])]);
    run.payload.practice=practiceTask(lesson,record,this.document.course,run.payload.practiceIndex,history);
    if(!run.payload.practice)this.closeRun(run,'completed');
  }
  private practiceAction(action:LearningAction){
    const run=this.snapshot()!;
    if(!run.payload.practice)this.ensurePractice();
    const p=run.payload.practice;
    if(!p)return;
    if(action.type==='answer'){p.value=(action.value||'').slice(0,20000);delete p.result;delete (p as any).aiAssessment;}
    else if(action.type==='hint')p.revealed=true;
    else if(action.type==='check'||action.type==='self'){
      if(p.presentationVersion===3)throw new Error('Use AI feedback for your own response.');if(!p.value.trim())throw new Error('Write an answer first.');const correct=p.kind==='choice'?Number(p.value)===p.correct:normal(p.value)===normal(p.answer),assisted=p.revealed||p.attempts>0,checkedAt=this.now().toISOString(),message=practiceMessage(p,correct);
      p.previousAnswers=[...(p.previousAnswers||[]),p.value].slice(-5);p.result={correct,assisted,at:checkedAt,message};p.attempts++;
      const lesson=this.document.course.sessions.slice().reverse().find(s=>s.lessonId===run.payload.lessonId);
      const checkedAnswer=p.kind==='choice'?p.options?.[Number(p.value)]||p.value:p.value;
      this.engine.recordGrade({attemptId:lesson?.id||run.id,runId:run.id,lesson:lesson?.lesson||Course.getLesson(run.payload.lessonId),lessonId:run.payload.lessonId,block:'reinforcement',taskId:p.id+'-'+run.payload.practiceIndex,task:p.prompt,context:p.reference?.text||p.clue||p.hint||p.explanation,checkedAnswer,source:'local',criterion:p.kind==='choice'?'practice-choice-index':'normalized-exact-match',checkedAt,result:{correct,passed:correct,assisted,expectedAnswer:p.kind==='choice'&&p.options&&p.correct!==undefined?p.options[p.correct]:p.answer,message},explanation:{summary:message}});
      if(!correct){const id=`practice-${p.answer.toLowerCase().replace(/[^a-z]+/g,'-').slice(0,80)}`;this.document.course.reviews[id]={id,kind:p.kind==='word'?'vocabulary':'grammar',prompt:p.prompt,answer:p.answer,explanation:p.explanation,unresolved:true,intervalIndex:0,dueDay:this.tomorrow(),lastDay:kyivDayKey(this.now()),independent:0,assisted:1};}
    }else if(action.type==='practice-next'){if(!p.result?.correct)throw new Error('Check this answer before moving on.');run.payload.practiceHistory=[...(run.payload.practiceHistory||[]),clone(p)].slice(-100);run.payload.practiceIndex++;run.payload.practice=null;if(!run.payload.extraPractice&&run.payload.practiceIndex>=ENGLISH_REVIEW_LIMIT)this.closeRun(run,'completed');else this.ensurePractice();}
    else throw new Error('Unknown review action.');
  }
  private savedAttempts(){
    const attempts=[this.current(),...this.document.course.sessions.slice().reverse(),...this.document.parkedAttempts??[],...this.archives()].filter((a):a is EnglishAttempt=>!!a);
    return attempts.filter((a,i)=>attempts.findIndex(other=>other.id===a.id)===i);
  }
  private topics():NonNullable<EnglishView['topics']>{
    const attempts=this.savedAttempts(),next=this.engine.nextLesson();
    return (Course.lessons as EnglishLesson[]).flatMap(lesson=>{
      const record=attempts.find(a=>a.lessonId===lesson.id);
      if(!record&&next?.id!==lesson.id)return [];
      const status=record?.status==='completed'?'complete':record===this.current()?'active':record?'unfinished':'next';
      return [{lessonId:lesson.id,number:lesson.number,title:lesson.title,status,attemptId:record?.id}];
    });
  }
  private savedTasks(attempt:EnglishAttempt){
    const tasks:Record<string,string>={};
    for(const area of ['review','vocabulary','reading','listening','grammar','speaking','writing']){
      try{for(const row of (Learning as any).assessmentBundle(attempt,area).answers)tasks[row.key]=row.task;}catch{/* A block can be entirely unanswered. */}
    }
    const l=attempt.lesson;
    attempt.reviews.forEach((q,i)=>tasks['review-'+i]??=q.prompt);
    l.vocabulary.forEach((w,i)=>tasks['vocab-'+i]??=w.conceptPrompt||w.definition||w.en);
    for(const area of ['reading','listening'] as const)l[area].questions.forEach((q,i)=>tasks[area+'-'+i]??=q.openPrompt||q.prompt);
    l.grammar.exercises.forEach((q,i)=>tasks['grammar-'+i]??=q.openPrompt||q.prompt);
    return {retell:l.reading.retell,writing:l.writing.prompt,monologue:l.speaking.prompt,retry:l.speaking.retry,...tasks};
  }
  private tomorrow(){const date=new Date(this.now());date.setUTCDate(date.getUTCDate()+1);return kyivDayKey(date);}
  courseProgress(){
    const completed=new Set(this.document.course.sessions.filter(s=>s.status==='completed').map(s=>s.lessonId));
    const lessons=Course.lessons as EnglishLesson[];
    return {done:lessons.filter(lesson=>completed.has(lesson.id)).length,total:lessons.length};
  }
  view(readonly=false):EnglishView {
    const run=this.snapshot(),attempt=this.current(),lesson=attempt?.lesson||Course.getLesson(run?.payload.lessonId)||this.document.course.sessions.at(-1)?.lesson||Course.lessons[0];
    const canAdvance=!!attempt&&this.engine.requirements(),canCompleteLesson=this.lessonReady(),blockStatus=lesson.blocks.map((b:any)=>({id:b.id,title:b.title,done:!!attempt&&(b.id==='summary'?canCompleteLesson:!!this.engine.requirements(b.id))})),currentBlock=attempt?lesson.blocks[attempt.blockIndex]?.id:'',advanceBlocker=!attempt?undefined:currentBlock==='summary'?(!canCompleteLesson?'To finish the lesson, complete these sections: '+blockStatus.filter((b:any)=>b.id!=='summary'&&!b.done).map((b:any)=>b.title).join(', ')+'.':undefined):!canAdvance?(currentBlock==='speaking'&&lesson.productionMode==='ai-opinion-v1'?'Continue the conversation until you reach its goal.':currentBlock==='listening'&&!(attempt.listens>=1||attempt.listeningUnavailable)?'Listen to the dialogue once or use the text alternative.':currentBlock==='listening'&&lesson.listening.version===2&&!CoachingLearning.listeningGistPassed(attempt)?'Check your short summary first. Get 3/4 for understanding to open the detail cards.':'Fill in the answers in this section, then select “Check new or edited answers”.'):undefined;
    const progress=this.courseProgress();
    return {insights:buildEnglishInsights(this.document,this.now(),this.recordedGrades),revision:this.document.revision,targetMs:this.targetMs(),courseVersion:Course.VERSION,lesson,attempt,run,canExtend:this.canExtend(),blockStatus,advanceBlocker,day:clone(this.day()),completedLessons:progress.done,totalLessons:progress.total,familiarWords:this.document.course.familiarWords.length,reviewsDue:Object.values(this.document.course.reviews).filter(r=>!!r.dueDay&&r.dueDay<=kyivDayKey(this.now())).length,readonly,canAdvance,canCompleteLesson,canSurrender:this.canExitEarly(run),canFinish:!!run&&!run.endedAt&&(run.payload.overtimeBlock!==undefined||run.payload.phase==='reinforcement'||!!run.payload.revisit),exitQuestions:this.exitQuestions(),topics:run?.status==='active'&&!run.endedAt?undefined:this.topics(),savedWork:run?.status==='active'&&!run.endedAt?undefined:this.savedAttempts().map(s=>({id:s.id,liveSpeaking:creditedSpeaking(s),title:s.lesson.title+(s.advancedByRequestAt&&s.status!=='completed'&&!s.resumedFromArchive?' · skipped at your request, unfinished':''),at:s.endedAt||s.startedAt,tasks:this.savedTasks(s),answers:clone(s.answers),checks:clone(s.languageChecks||{}),assessments:clone((s as any).aiAssessments||{}),coachingPrompt:s.status==='completed'?CoachingLearning.handoffPrompt(s,undefined):undefined})),history:this.document.course.sessions.slice(-20).reverse().map(s=>({id:s.id,title:s.lesson.title,at:s.endedAt||s.startedAt,activeMs:s.activeMs,selfReported:s.attempts.filter(a=>a.selfReported).length,assisted:s.attempts.filter(a=>a.assisted&&!a.selfReported&&!a.ungraded&&a.scope!=='ai').length,independent:s.attempts.filter(a=>a.correct&&!a.assisted&&!a.selfReported&&!a.ungraded).length,listeningUnavailable:!!s.listeningUnavailable}))};
  }
}
