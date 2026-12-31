import {recallIcon} from '../../../../shared/recall-design.mjs';
import type {LunaOptions} from '../../../../shared/luna-chat';
import {installContextTranslator,renderTranslatorTools} from './translator-view';
import {enhanceEnglishAnswers} from './answer-enhancements';
import {clearSubmittedCorrections} from './correction-highlights';
import {EnglishLunaChat,type LunaExcerpt} from './luna-chat';
import {enterEnglish,showTaskChange,showResults,dismissToast} from '../../motion';
import type {EnglishView,EnglishChoice,EnglishSpeechRequest,EnglishSpeechAudio,EnglishLanguageReport} from './types';
import {waitForEnglishVoice} from './speech-voices';
import {renderSharedAISettings,getListeningRate,providerSwitchMessage} from './ai-view';
import {renderEnglishScreen,reviewGroups} from './lesson-view';
import type {LearningAction} from '../../core/learning';
import type {Bootstrap} from '../../core/contracts';
import './view.css';
import {renderEnglishInsights} from './insights';
import './insights.css';
import './check-results.css';
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const duration=(ms:number)=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}`;
const btn=(action:string,label:string,extra='',primary=false)=>`<button class="button ${primary?'primary':'secondary'}" data-en-action="${action}" ${extra}>${label}</button>`;
type CheckNotice={kind:string;text:string};
type CheckOutcome={result:{view:EnglishView;assessment?:{answers?:{passed:boolean}[];cache?:{checked:number};snapshot?:string};archiveWarning?:string}}|{error:unknown};
type CheckJob={area:string;key:string;done:Promise<CheckOutcome>};
const checks=new Map<string,CheckJob>();
function draftChanged(report:{snapshot?:string},answers?:Record<string,string>){
  if(!report.snapshot||!answers)return false;
  try{return (JSON.parse(report.snapshot) as [string,string][]).some(([key,text])=>answers[key]!==text)}catch{return true}
}
function checkError(error:unknown){
  const message=String(error).replace(/^(?:Error: )?Error invoking remote method '[^']+': (?:Error: )?/,'').replace(/^Error: /,'');
  return /changed during assessment|changed.*current draft|changed.*submit/i.test(message)
    ? 'Your draft changed during the check. Check again to grade the new version.'
    :message;
}
export class EnglishScreen {
  private aiPending=false;
  private observed=new WeakSet<CheckJob>();
  private checkNotices=new Map<string,CheckNotice>();
  private toastTimer?:ReturnType<typeof setTimeout>;
  private disposed=false;
  private pending=new Map<string,string>();private queue:Promise<unknown>=Promise.resolve();
  private recorder:MediaRecorder|null=null;private recordingKey='';private recordingDone:Promise<void>|null=null;private stopRecordingResolve:(()=>void)|null=null;
  private audioUrls=new Map<string,string>();private speechToken:object|null=null;private mediaTimer:ReturnType<typeof setInterval>|null=null;private lastClock=Date.now();private recordingTimeout:ReturnType<typeof setTimeout>|null=null;
  private inspectedReports=new Map<string,EnglishLanguageReport>();
  private nativeSpeechAudio:HTMLAudioElement|null=null;private nativeSpeechUrl:string|null=null;
  private luna:EnglishLunaChat;
  constructor(private root:HTMLElement,public state:EnglishView,private onUpdate:(state:EnglishView)=>void,private onHome:()=>void,private chatModels:NonNullable<Bootstrap['chatModels']>={},private onAiSettings:()=>void=()=>{}){
    this.luna=new EnglishLunaChat(root,(area,key,question,context,selection)=>this.askLuna(area,key,question,context,selection),area=>
      ['speaking','writing','practice'].includes(area)||['simulation','checkpoint'].includes(this.state.lesson.type)
        ? this.chatModels.englishComplex : this.chatModels.english);
    this.render();
    if(!state.reviewGroups&&(state.run?.status!=='active'||state.run.endedAt))void this.loadReviewGroups();
  }
  private async loadReviewGroups(){
    try{
      const result=await window.recall.englishAI({action:'review-groups'});
      if(!this.root.isConnected||this.state.run?.status==='active'&&!this.state.run.endedAt)return;
      this.state={...this.state,reviewGroups:result.groups};
      const panel=this.root.querySelector('#en-frequent-mistakes');
      if(panel){panel.innerHTML=reviewGroups(this.state);for(const b of panel.querySelectorAll<HTMLButtonElement>('[data-en-action]'))b.onclick=()=>void this.run(()=>this.dispatch(b.dataset.enAction!,b));}
    }catch{/* The explicit Load mistakes action remains available. */}
  }
  private message(text:string){const n=this.root.querySelector<HTMLElement>('#en-notice');if(n){n.textContent=text;n.hidden=false;}}
  render(){const shortBreak=this.state.run?.status==='active'&&this.state.run.payload.pauseUntil!==undefined;this.root.innerHTML=renderEnglishScreen({...this.state,speakingModel:this.chatModels.speaking},this.recordingKey,this.inspectedReports,this.selectedWork)+(shortBreak?'':renderSharedAISettings());if(this.state.readonly)for(const element of this.root.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLButtonElement>('input,textarea,button'))if(!['open-browser','import','home','check-saved','view-saved','open-review','review-groups','review-group-ai','shared-ai-settings'].includes(element.dataset.enAction||''))element.disabled=true;if(!shortBreak)this.root.querySelector('.en-screen')?.insertAdjacentHTML('afterbegin',renderTranslatorTools());if(this.state.attempt?.lessonAdaptations?.length&&this.state.run?.status==='active'&&this.state.run.payload.phase==='lesson'&&!shortBreak){
      const card=document.createElement('aside');card.className='en-notice';
      const change=this.state.attempt.lessonAdaptations.at(-1)!;
      const note=document.createElement('p');
      note.textContent=change.area==='writing'?'Умову оновлено. Чернетку збережено.':change.explanation;
      card.append(note);
      card.insertAdjacentHTML('beforeend',btn('rollback-task','Скасувати зміни · Restore previous task'));
      const task=this.root.querySelector('#task-'+CSS.escape(change.key));
      if(task) (task.closest('.en-writing-card header')??task).after(card);
      else this.root.querySelector('.en-route')?.after(card);
    }
    this.bind();this.updateGradeButtons();enhanceEnglishAnswers(this.root);installContextTranslator(this.root,request=>window.recall.englishTranslate(request),this.luna.selectionAction);this.luna.sync(this.state);
    const attempt=this.state.attempt;
    const block=this.state.run?.status==='active'&&!shortBreak?attempt?.blockIndex??-1:-1;
    const step=this.state.lesson.reading.steps?.findIndex(s=>s.id===attempt?.readingStepId)??-1;
    enterEnglish(this.root,block,step);
    const log=this.root.querySelector('.en-dialogue-log');if(log)log.scrollTop=log.scrollHeight;void this.restoreAudio();}
  private bind(){
    const speed=this.root.querySelector<HTMLSelectElement>('[data-en-listening-rate]');if(speed)speed.onchange=()=>{const rate=Number(speed.value);if(![0.75,0.85,1].includes(rate))return;try{localStorage.setItem('english-listening-rate',String(rate));}catch{}if(this.nativeSpeechAudio){this.nativeSpeechAudio.preservesPitch=true;this.nativeSpeechAudio.playbackRate=rate;}};
    for(const field of this.root.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('[data-en-answer]'))field.addEventListener(field instanceof HTMLInputElement?'change':'input',()=>{this.pending.set(field.dataset.enAnswer!,field.value);
      const area=this.gradeArea();
      if(area&&this.checkNotices.delete(this.gradeKey(area))){
        this.updateGradeButtons();
        this.root.querySelector('.en-check-toast')?.remove();
      }
      const jump=this.root.querySelector('.en-jump[data-key="'+CSS.escape(field.dataset.enAnswer!)+'"]');
      if(jump){
        jump.className='en-jump edited';
        jump.querySelector('small')!.textContent='Edited';
      }
      const row=this.root.querySelector('[data-en-report-key="'+CSS.escape(field.dataset.enAnswer!)+'"]');if(row){const status=row.querySelector('.en-answer-status');if(status){status.className='en-answer-status needs-work';status.textContent='Edited — previous feedback kept; resubmit this answer';}this.root.querySelector('.en-check-next')?.remove();const title=this.root.querySelector('.en-ai-report>h3,.en-check-heading>h3');if(title)title.textContent='Draft changed — check the edited answer';for(const b of this.root.querySelectorAll<HTMLButtonElement>('[data-en-action=advance],[data-en-action=complete-lesson]'))b.disabled=true;}void window.recall.activity('interaction');void this.run(()=>this.flush());});
    for(const button of this.root.querySelectorAll<HTMLButtonElement>('[data-en-action]'))button.addEventListener('click',()=>{if(button.dataset.enAction==='clarify-writing'){void this.clarifyWriting(button);return;}if(button.dataset.enAction==='ai-grade'){void this.run(()=>this.startGrade(button.dataset.area));return;}if(button.dataset.enAction==='grade-second-review'||button.dataset.enAction==='grade-fair'||button.dataset.enAction==='grade-unfair'){void this.run(()=>this.reviewGrade(button));return;}if(this.aiPending&&button.dataset.enAction?.startsWith('ai-'))return;if(this.aiPending&&button.dataset.enAction==='surrender'){void this.dispatch('surrender',button).catch(e=>this.message(String(e)));return;}if(button.dataset.enAction==='stop-speech'){this.stopSpeech();return;}void this.run(()=>this.dispatch(button.dataset.enAction!,button));});
    void this.loadGradeAudits();
  }
  private async loadGradeAudits(){
    const panels=[...this.root.querySelectorAll<HTMLElement>('[data-grade-audit]')];if(!panels.length)return;
    try{const records=await window.recall.englishGradeAudit(100);for(const panel of panels){const record=records.find(row=>row.id===panel.dataset.gradeAudit);if(record)this.paintGradeAudit(panel,record);}}
    catch{/* The settings audit remains available if this inline lookup fails. */}
  }
  private paintGradeAudit(panel:HTMLElement,record:any){
    const host=panel.querySelector<HTMLElement>('[data-grade-review-result]');if(!host)return;host.replaceChildren();
    const initial=Number(record.result?.score??panel.dataset.originalScore);
    if(record.secondReview){
      const summary=document.createElement('p');summary.className='en-grade-review-summary';
      const revised=record.secondReview.revisedScore;
      summary.textContent=`Початкова оцінка: ${initial}/100 · незалежна перевірка: ${revised===null||revised===undefined?'без нового бала':revised+'/100'} — ${record.secondReview.confirmed?'оцінку підтверджено':'оцінку переглянуто'}. ${record.secondReview.explanation}`;host.append(summary);
    }
    if(record.fairness){const mark=document.createElement('p');mark.textContent=record.fairness.verdict==='fair'?'Ти позначив оцінку як справедливу.':'Ти позначив оцінку як несправедливу.';host.append(mark);}
    const actions=document.createElement('div');actions.className='en-inline';
    for(const [action,label] of [['grade-fair','Справедливо'],['grade-unfair','Несправедливо']] as const){const button=document.createElement('button');button.type='button';button.className='button secondary';button.dataset.enAction=action;button.dataset.recordId=record.id;button.textContent=label;button.onclick=()=>void this.run(()=>this.reviewGrade(button));actions.append(button);}
    host.append(actions);
  }
  private async reviewGrade(button:HTMLButtonElement){
    const recordId=button.dataset.recordId;if(!recordId)throw Error('Не знайдено запис оцінки.');
    button.disabled=true;
    try{
      if(button.dataset.enAction==='grade-second-review'){
        const result=await window.recall.englishGradeSecondReview({recordId});
        const panel=button.closest<HTMLElement>('[data-grade-audit]');if(!panel)return;
        const entry=(await window.recall.englishGradeAudit(100)).find(row=>row.id===recordId);
        if(entry)this.paintGradeAudit(panel,entry);
        this.message(`Повторна перевірка завершена: ${result.confirmed?'оцінка підтверджена':'є підстава переглянути оцінку'}. Початковий бал збережено.`);
      }else{
        const verdict=button.dataset.enAction==='grade-fair'?'fair':'unfair';
        const mark=await window.recall.englishGradeFairness({recordId,verdict});
        const panel=button.closest<HTMLElement>('[data-grade-audit]');if(!panel)return;
        const entry=(await window.recall.englishGradeAudit(100)).find(row=>row.id===recordId);
        if(entry)this.paintGradeAudit(panel,entry);
        this.message(mark.verdict==='fair'?'Позначку «справедливо» збережено.':'Позначку «несправедливо» збережено.');
      }
    }finally{button.disabled=false;}
  }
  private async flush(){
    // Keep each draft until its write succeeds, including any edits made during IPC.
    while(this.pending.size){
      const [key,value]=this.pending.entries().next().value!;
      const next=await window.recall.englishAction({type:'answer',key,value});
      if(this.pending.get(key)===value)this.pending.delete(key);
      this.state=next;
      if(!this.disposed)this.onUpdate(next);
    }
  }
  private run(work:()=>Promise<void>){
    this.queue=this.queue.then(work).catch(error=>{
      const message=error instanceof Error?error.message:String(error);
      this.message(message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''));
    });
    return this.queue;
  }
  private async clarifyWriting(button:HTMLButtonElement){
    button.disabled=true;
    button.textContent='Updating…';
    try{
      const reply=await this.askLuna('writing','writing','Поміняй промпт');
      if(button.isConnected)this.message(reply.text);
    }catch(error){this.message(checkError(error));}
    finally{button.disabled=false;button.textContent='Clarify task';}
  }
  private renderChange(area:string,key:string){
    this.checkNotices.delete(this.gradeKey(area));
    this.render();
    this.root.querySelector('#task-'+CSS.escape(key))?.scrollIntoView({block:'nearest'});
    showTaskChange(this.root,key);
  }
  private askLuna(area:string,key:string,question:string,luna?:LunaOptions,excerpt?:LunaExcerpt){
    const work=this.queue.then(async()=>{
      await this.flush();
      const activeArea=this.state.run?.payload.phase==='reinforcement'?'practice':this.state.lesson.blocks[this.state.attempt?.blockIndex??-1]?.id;
      if(area!==activeArea||this.state.run?.status!=='active')throw Error('Open that task again to use the chat.');
      await this.stopRecording();this.stopSpeech();this.heartbeat('waiting');
      try{
        const result=await window.recall.englishAI({action:'hint',area,targetKey:key,question,luna,...excerpt});
        this.state=result.view;this.onUpdate(this.state);await this.flush();
        if(result.adaptation)this.renderChange(area,key);
        return {text:[result.hint.clarification,result.hint.hint,result.hint.nextStep].filter(Boolean).join('\n\n'),
          model:result.hint.model,local:result.hint.provider==='local',point:result.hint.point};
      }finally{this.stopHeartbeat();}
    });
    this.queue=work.catch(()=>{});
    return work;
  }
  private async send(action:LearningAction){this.state=await window.recall.englishAction(action);this.onUpdate(this.state);this.render();}
  private async checkLanguage(key:string,attemptId?:string){
    await this.stopRecording();this.stopSpeech();await this.flush();this.message('Checking your English locally…');this.heartbeat('waiting');
    try{const result=await window.recall.englishCheckLanguage({key,attemptId});this.state=result.view;this.onUpdate(this.state);this.inspectedReports.set((attemptId||this.state.attempt?.id)+':'+key,result.report);await this.flush();this.render();}
    finally{this.stopHeartbeat();}
  }
  private gradeKey(area:string){
    const {run,attempt}=this.state;
    return [run?.id,attempt?.id,area,area==='practice'?run?.payload.practiceIndex:''].join(':');
  }
  private gradeArea(){
    return this.state.run?.payload.phase==='reinforcement'?'practice':this.state.lesson.blocks[this.state.attempt?.blockIndex??-1]?.id;
  }
  private updateGradeButtons(){
    // A timer boundary or settings refresh can replace the whole EnglishScreen mid-request.
    for(const job of checks.values()){
      if(job.key!==this.gradeKey(job.area)||this.observed.has(job))continue;
      this.observed.add(job);
      void job.done.then(outcome=>this.run(()=>this.finishGrade(job,outcome)));
    }
    for(const button of this.root.querySelectorAll<HTMLButtonElement>('[data-en-action="ai-grade"]')){
      const area=button.dataset.area??'',key=this.gradeKey(area),busy=checks.has(key);
      if(!button.dataset.idleLabel){
        button.dataset.idleLabel=button.textContent||'Check answers';
        button.dataset.initialDisabled=String(button.disabled);
      }
      button.disabled=busy||this.aiPending||button.dataset.initialDisabled==='true';
      const shortcut=this.root.querySelector<HTMLButtonElement>('.en-check-next');
      if(shortcut)shortcut.disabled=busy||this.aiPending;
      button.textContent=busy?'Checking in the background…':button.dataset.idleLabel;
      button.setAttribute('aria-busy',String(busy));
      let line=button.parentElement?.querySelector<HTMLElement>('[data-check-status]');
      if(!line){
        line=document.createElement('div');
        line.dataset.checkStatus='';
        line.setAttribute('role','status');
        button.after(line);
      }
      const notice=this.checkNotices.get(key);
      line.hidden=!busy&&!notice;
      line.className='en-check-status '+(busy?'checking':notice?.kind??'');
      line.textContent=busy?'Keep working. Feedback will appear beside your answers.':notice?.text??'';
    }
    for(const tab of this.root.querySelectorAll<HTMLElement>('[data-en-action=select-block]')){
      const area=this.state.lesson.blocks[Number(tab.dataset.index)]?.id;
      if(area)tab.classList.toggle('en-checking-tab',checks.has(this.gradeKey(area)));
    }
  }
  private async startGrade(area=this.gradeArea()){
    if(!area||!this.state.run||this.disposed||this.aiPending)return;
    const key=this.gradeKey(area);
    if(checks.has(key))return;
    try{await this.flush()}catch(error){
      this.checkNotices.set(key,{kind:'error',text:checkError(error)});
      this.updateGradeButtons();return;
    }
    if(this.disposed||key!==this.gradeKey(area))return;
    this.checkNotices.delete(key);
    this.root.querySelector('.en-check-toast')?.remove();
    clearSubmittedCorrections(this.root);
    const done=Promise.resolve().then(()=>window.recall.englishAI({action:'grade',area}))
      .then((result):CheckOutcome=>({result}),(error):CheckOutcome=>({error}));
    const job={key,area,done};
    checks.set(key,job);
    this.updateGradeButtons();
  }
  private async finishGrade(job:CheckJob,outcome:CheckOutcome){
    const {area,key}=job;
    if(checks.get(key)===job)checks.delete(key);
    if(this.disposed||!this.root.isConnected||this.gradeKey(area)!==key)return;
    try{
      // Use the run counter. The document counter is rebased by each debounced disk save.
      if('result' in outcome){
        const view:EnglishView=outcome.result.view;
        if(view.run?.id===this.state.run?.id&&view.run&&view.run.revision>=(this.state.run?.revision??0)){
          this.state=view;
          this.onUpdate(view);
        }
      }
      await this.flush();
      if(this.disposed||this.gradeKey(area)!==key)return;
      if('error' in outcome)throw outcome.error;
      const report=outcome.result.assessment;
      const count=report?.cache?.checked;
      const edited=area!=='practice'&&report&&draftChanged(report,this.state.attempt?.answers);
      const text=edited?'Your draft changed. Check the new version to update feedback.':
        count===0?'All answers matched saved feedback. No new API check was needed.':
        report?.answers?.length?('Checked '+(count??report.answers.length)+' · '+report.answers.filter((a:{passed:boolean})=>a.passed).length+' of '+report.answers.length+' passed'):'Feedback is ready.';
      const notice={kind:'done',text:text+(outcome.result.archiveWarning?' '+outcome.result.archiveWarning:'')};
      this.checkNotices.set(key,notice);
      if(this.gradeArea()===area||this.gradeArea()==='summary'){
        this.renderAfterCheck(area);
        if(count!==0&&!edited)showResults(this.root);
      }else this.refreshProgress();
    }catch(error){
      const notice={kind:'error',text:checkError(error)};
      this.checkNotices.set(key,notice);
      this.showCheckError(area,notice.text);
    }finally{
      if(!this.disposed)this.updateGradeButtons();
    }
  }
  private refreshProgress(){
    // Keep typing, media playback and the open chat in the other block intact.
    const progress=this.root.querySelector<HTMLDetailsElement>('details.en-insights');
    if(progress){
      const template=document.createElement('template');
      template.innerHTML=renderEnglishInsights(this.state,true);
      const next=template.content.querySelector('details');
      if(next){next.open=progress.open;progress.replaceWith(next);}
    }
    const count=this.root.querySelector('[data-block-count]');
    if(count)count.textContent=String(this.state.blockStatus?.filter(b=>b.done).length??0);
    for(const tab of this.root.querySelectorAll<HTMLElement>('[data-en-action=select-block]')){
      const done=!!this.state.blockStatus?.[Number(tab.dataset.index)]?.done;
      if(done&&!tab.parentElement?.classList.contains('done')){
        const icon=tab.querySelector('svg');
        if(icon)icon.outerHTML=recallIcon('check');
      }
      tab.parentElement?.classList.toggle('done',done);
    }
  }
  private renderAfterCheck(area:string){
    const focused=this.root.querySelector<HTMLTextAreaElement>('textarea[data-en-answer]:focus');
    const caret=focused&&{key:focused.dataset.enAnswer,start:focused.selectionStart,end:focused.selectionEnd,dir:focused.selectionDirection,top:focused.scrollTop};
    const details=this.root.querySelector<HTMLDetailsElement>('details.en-insights')?.open;
    const target=()=>caret?this.root.querySelector<HTMLTextAreaElement>('textarea[data-en-answer="'+CSS.escape(caret.key!)+'"]'):
      this.root.querySelector<HTMLElement>('[data-en-action=ai-grade][data-area="'+CSS.escape(area)+'"]');
    const before=target()?.getBoundingClientRect();
    this.render();
    const insights=this.root.querySelector<HTMLDetailsElement>('details.en-insights');
    if(insights&&details!==undefined)insights.open=details;
    const next=target();
    if(next instanceof HTMLTextAreaElement&&caret){
      next.focus({preventScroll:true});
      next.setSelectionRange(caret.start,caret.end,caret.dir);
      next.scrollTop=caret.top;
    }
    if(next&&before&&before.bottom>=0&&before.top<innerHeight){
      const offset=next.getBoundingClientRect().top-before.top;
      if(Math.abs(offset)>1)window.scrollBy({top:offset,behavior:'instant'});
    }
  }
  private showCheckError(area:string,message:string){
    if(this.state.run?.payload.pauseUntil!==undefined||this.state.run?.status!=='active')return;
    this.root.querySelector('.en-check-toast')?.remove();
    const toast=document.createElement('aside'),name=this.state.lesson.blocks.find(b=>b.id===area)?.title??'Practice';
    toast.className='en-check-toast error';
    toast.setAttribute('role','status');
    toast.innerHTML='<div><strong>'+esc(name)+' · Check failed</strong><span>'+esc(message)+'</span></div><button type="button" aria-label="Dismiss notification">×</button>';
    toast.querySelector('button')!.onclick=()=>{clearTimeout(this.toastTimer);dismissToast(toast);};
    this.root.append(toast);
    clearTimeout(this.toastTimer);
    this.toastTimer=setTimeout(()=>{if(toast.isConnected)dismissToast(toast);},8000);
  }
  private selectedWork='';
  private async dispatch(type:string,button:HTMLButtonElement){
    await this.flush();
    if(type==='jump-feedback'){
      const key=button.dataset.key;
      if(!key)return;
      const row=()=>this.root.querySelector<HTMLElement>('[data-en-report-key="'+CSS.escape(key)+'"]');
      if(!row()&&this.gradeArea()==='reading'&&this.state.lesson.reading.version===2){
        await this.send({type:'reading-feedback',key});
      }
      const target=row()??this.root.querySelector<HTMLElement>('[data-en-answer="'+CSS.escape(key)+'"]');
      if(target){
        for(let parent=target.parentElement;parent&&parent!==this.root;parent=parent.parentElement){
          if(parent instanceof HTMLDetailsElement)parent.open=true;
        }
        target.tabIndex=-1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'start'});
      }
      return;
    }
    if(type==='dialogue'||type==='dialogue-transcribe'){
      if(button.disabled)return;
      button.disabled=true;
      const field=this.root.querySelector<HTMLTextAreaElement>('#en-live-reply');
      if(field)field.readOnly=true;
      await this.stopRecording();this.stopSpeech();this.heartbeat('waiting');
      let replyAudio:EnglishSpeechAudio|null=null;
      this.message(type==='dialogue'?'Preparing the tutor’s reply and audio…':'Transcribing your recording…');
      try{
        const result=await window.recall.englishAI({action:type});
        if(type==='dialogue-transcribe'){
          if(this.state.attempt?.id!==result.attemptId||this.root.querySelector<HTMLTextAreaElement>('#en-live-reply')?.dataset.enAnswer!==result.key)throw Error('The Speaking turn changed.');
          await this.send({type:'answer',key:result.key,value:result.text,flag:true});
          this.message(result.truncated?'Transcript was shortened to fit. Review the visible text before sending.':'Transcript added. Read and edit it before sending.');
        }else{
          replyAudio=result.audio;
          this.state=result.view;this.onUpdate(this.state);this.render();
          this.root.querySelector<HTMLTextAreaElement>('#en-live-reply')?.focus({preventScroll:true});
        }
      }finally{button.disabled=false;if(field)field.readOnly=false;this.stopHeartbeat();}
      if(type==='dialogue'){
        if(replyAudio)await this.speak({kind:'luna-reply'},[],undefined,replyAudio);
        else this.message('The reply is saved. Audio is unavailable. Use “Listen” to retry.');
      }
      return;
    }
    if(type==='shared-ai-settings'){this.onAiSettings();return;}
    if(type.startsWith('ai-')){this.aiPending=true;for(const b of this.root.querySelectorAll<HTMLButtonElement>('[data-en-action^="ai-"]'))b.disabled=true;this.message('Working with your configured providers… Your draft is saved.');try{await this.stopRecording();this.stopSpeech();this.heartbeat('waiting');
      {const area=button.dataset.area,result=await window.recall.englishAI({action:type==='ai-grade'?'grade':type==='ai-conclusion'?'conclusion':'transcribe',area});this.state=result.view;this.onUpdate(this.state);await this.flush();this.render();const notice=providerSwitchMessage(result,type==='ai-transcribe'?'transcribe':undefined);if(notice)this.message(notice);}
    }finally{this.aiPending=false;for(const b of this.root.querySelectorAll<HTMLButtonElement>('[data-en-action^="ai-"]'))b.disabled=false;this.updateGradeButtons();this.stopHeartbeat();}return;}
    if(type==='copy-coaching'){const field=button.closest('.en-coaching-tools')?.querySelector<HTMLTextAreaElement>('[data-en-coaching-prompt]');if(!field)throw new Error('The review prompt is not ready yet.');try{await navigator.clipboard.writeText(field.value);this.message('Review prompt copied. It includes your lesson answers.');}catch{field.focus();field.select();this.message('Prompt selected. Press Ctrl+C to copy it.');}return;}
    if(type==='import-personal-review'){const value=this.root.querySelector<HTMLTextAreaElement>('[data-en-personal-review]')?.value||'';await this.send({type:'import-personal-review',value});this.message('Practice added to the next learning day.');return;}
    if(type==='select-block'){await this.stopRecording();this.stopSpeech();await this.send({type:'select-block',value:button.dataset.index});return;}
    if(type==='home'){this.onHome();return;}
    if(type==='view-saved'){this.selectedWork=button.dataset.key||'';this.render();this.root.querySelector<HTMLElement>('#en-saved-lesson')?.focus();return;}
    if(type==='open-review'){const result=await window.recall.englishOpen(button.dataset.key);if(!result.ok)this.message(result.message);return;}
    if(type==='review-groups'||type==='review-group-ai'){
      this.message('Reading saved feedback…');
      const result=await window.recall.englishAI({action:type});
      this.state={...this.state,reviewGroups:result.groups,reviewGroupMessage:result.message};this.render();return;
    }
    if(type==='rollback-task'){
      const area=this.state.lesson.blocks[this.state.attempt?.blockIndex??-1]?.id;
      const change=this.state.attempt?.lessonAdaptations?.at(-1);
      const result=await window.recall.englishAI({action:'rollback-task',area});
      this.state=result.view;this.onUpdate(this.state);this.renderChange(change?.area??area,change?.key??'');return;
    }
    if(type==='start'||type==='extend'||type==='resume-topic'){this.state=await window.recall.englishStart(type==='extend',type==='resume-topic'?button.dataset.key:undefined);this.onUpdate(this.state);this.render();const run=this.state.run;if(run?.status==='active'&&!run.endedAt)await window.recall.sessionReady(run.id);return;}
    if(type==='pause-extension'){await this.stopRecording();this.stopSpeech();this.state=await window.recall.englishPauseExtension();this.onUpdate(this.state);this.render();return;}
    if(type==='timed-break'||type==='resume-timed-break'){
      if(this.state.run?.status!=='active')return;
      button.disabled=true;
      try{
        if(type==='timed-break'){await this.stopRecording();this.stopSpeech();}
        this.state=await window.recall.englishInPlaceBreak(type==='resume-timed-break');
        this.onUpdate(this.state);this.render();
        this.root.querySelector<HTMLElement>(type==='timed-break'?'[data-en-action="resume-timed-break"]':'.en-heading h1')?.focus();
      }finally{button.disabled=false;}
      return;
    }
    if(type==='open-browser'){this.message((await window.recall.englishOpen()).message);return;}
    if(type==='import'){this.message((await window.recall.englishImport()).message);return;}
    if(type==='language-check'){await this.checkLanguage(button.dataset.key!);return;}
    if(type==='language-check-all'){for(const key of ['monologue','turn-0','turn-1','turn-2','retry'])await this.checkLanguage(key);return;}
    if(type==='check-saved'){await this.checkLanguage(button.dataset.key!,button.dataset.attempt);return;}
    if(type==='apply-suggestion'){const key=button.dataset.key!,report=this.state.attempt?.languageChecks?.[key],text=this.state.attempt?.answers[key];if(!report||text!==report.text)throw new Error('The text changed. Check the current version first.');const issue=report.matches[Number(button.dataset.issue)],replacement=issue?.replacements[Number(button.dataset.replacement)];if(replacement===undefined)throw new Error('This suggestion is no longer available.');this.pending.set(key,text.slice(0,issue.offset)+replacement+text.slice(issue.offset+issue.length));await this.flush();this.render();return;}
    if(type==='surrender'){await this.stopRecording();this.stopSpeech();this.state=await window.recall.englishFinish('surrendered');this.onUpdate(this.state);this.render();return;}
    if(type==='record'){await this.record(button.dataset.key!);return;}
    if(type==='listen'){await this.listen();return;}
    if(type==='luna-say'){await this.speak({kind:'luna-reply'},[]);return;}
    if(type==='stop-speech'){this.stopSpeech();return;}
    if(type==='speak-word'){const index=Number(button.dataset.index);await this.speak({kind:'word',index},[this.state.lesson.vocabulary[index].en]);return;}
    if(type==='speak-catch-word'){const index=Number(button.dataset.index),word=this.state.lesson.listening.catchWords?.[index]?.word;if(word)await this.speak({kind:'catch-word',index},[word]);return;}
    if(type==='speak-model'){await this.speak({kind:'model'},[this.state.lesson.speaking.model]);return;}
    if(type==='advance'||type==='previous'||type==='complete-lesson'||type==='save-and-exit'||type==='audio-unavailable'||type==='finish-speaking'||type==='restart-speaking'){await this.stopRecording();this.stopSpeech();}
    await this.send({type,key:button.dataset.key,area:button.dataset.area});
    if(type==='restart-speaking')this.root.querySelector<HTMLTextAreaElement>('#en-live-reply')?.focus({preventScroll:true});
    if(type==='reading-next'||type==='reading-prev')this.root.querySelector<HTMLElement>('#en-reading-step-title')?.focus({preventScroll:true});if(type==='check'&&/^(grammar|listening)-/.test(button.dataset.key||'')&&this.state.canAdvance){const area=button.dataset.key!.split('-')[0];if(!(this.state.attempt as any)?.blockSummaries?.[area]){const trigger=this.root.querySelector<HTMLButtonElement>('[data-en-action=ai-conclusion]');if(trigger)await this.dispatch('ai-conclusion',trigger);}}if(['advance','previous','complete-lesson','skip-break','practice-next'].includes(type))window.scrollTo({top:0,behavior:'smooth'});
  }
  clock(activeMs:number,active:boolean,breakRemainingMs?:number){const now=Date.now(),delta=Math.min(1500,now-this.lastClock);this.lastClock=now;const run=this.state.run;const timed=this.root.querySelector('#en-timed-break-clock');if(timed&&run?.payload.pauseUntil!==undefined)timed.textContent=duration(Math.ceil(Math.max(0,run.payload.pauseUntil-now)/1000)*1000);if(run?.payload.extraPractice||run?.payload.revisit)run.activeMs=activeMs;else this.state.day.activeMs=activeMs;const n=this.root.querySelector('#en-clock');if(n)n.textContent=`${duration(activeMs)} / ${run?.payload.extraPractice||run?.payload.revisit?'30:00':duration(this.state.targetMs)}`;const surrender=this.root.querySelector<HTMLButtonElement>('#en-surrender');if(surrender)surrender.hidden=activeMs<15*60000;const exit=this.root.querySelector<HTMLElement>('[data-en-action="pause-extension"], .en-surrender [data-en-action="save-and-exit"]');if(exit&&(run?.payload.extraPractice||run?.payload.revisit)&&run.payload.phase==='lesson')exit.hidden=activeMs<15*60000;if(this.state.run?.payload.phase==='break'&&active){if(breakRemainingMs!==undefined)this.state.run.payload.breakRemainingMs=breakRemainingMs;const b=this.root.querySelector('#en-break-clock');if(b)b.textContent=duration(this.state.run.payload.breakRemainingMs);}}
  private heartbeat(kind:'playback'|'recording'|'waiting'){if(this.mediaTimer)clearInterval(this.mediaTimer);if(kind!=='waiting')void window.recall.activity('interaction');void window.recall.activity(kind);this.mediaTimer=setInterval(()=>void window.recall.activity(kind),5000);}
  private stopHeartbeat(){if(this.mediaTimer)clearInterval(this.mediaTimer);this.mediaTimer=null;void window.recall.activity('idle');}
  private async speak(request:EnglishSpeechRequest,turns:string[],onEnd?:()=>void,prepared?:EnglishSpeechAudio){
    this.stopSpeech();const token={};this.speechToken=token;this.heartbeat('waiting');
    const done=()=>{if(this.speechToken!==token)return;this.stopSpeech();onEnd?.();};
    const failed=(text:string)=>{if(this.speechToken!==token)return;this.stopSpeech();this.message(text);};
    try{
      if(!prepared)this.message('Preparing audio…');
      const audio=prepared??await window.recall.englishSpeech(request);if(this.speechToken!==token)return;
      const bytes=Uint8Array.from(atob(audio.base64),c=>c.charCodeAt(0));this.nativeSpeechUrl=URL.createObjectURL(new Blob([bytes],{type:audio.mime}));const player=new Audio(this.nativeSpeechUrl);this.nativeSpeechAudio=player;player.preservesPitch=true;player.playbackRate=request.kind==='dialogue'?getListeningRate():1;
      player.onended=done;player.onerror=()=>failed('Local audio could not be played. Try again or use the text alternative.');player.onplaying=()=>{if(this.speechToken===token)this.heartbeat('playback');};player.onwaiting=()=>{if(this.speechToken===token)this.heartbeat('waiting');};
      await player.play();if(this.speechToken===token)this.message(providerSwitchMessage(audio)||(audio.fallbackReason?audio.fallbackReason+' ':'')+(audio.provider&&audio.provider!=='local'?'Cloud voice · ':'Local fallback · ')+audio.voice);
    }catch(error){failed(String(error).replace(/^Error: /,''));}
  }
  private async listen(){await this.speak({kind:'dialogue'},this.state.lesson.listening.dialogue.map(turn=>turn.text),()=>{void this.run(()=>this.send({type:'listen-complete'}));});}
  private stopSpeech(){this.speechToken=null;window.speechSynthesis?.cancel();if(this.nativeSpeechAudio){this.nativeSpeechAudio.onended=null;this.nativeSpeechAudio.onerror=null;this.nativeSpeechAudio.onplaying=null;this.nativeSpeechAudio.onwaiting=null;this.nativeSpeechAudio.pause();this.nativeSpeechAudio.src='';this.nativeSpeechAudio=null;}if(this.nativeSpeechUrl){URL.revokeObjectURL(this.nativeSpeechUrl);this.nativeSpeechUrl=null;}if(!this.recorder)this.stopHeartbeat();}
  private async record(key:string){
    if(this.recorder){await this.stopRecording();return;}
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('The microphone is unavailable. You can type your reply.');
    const attempt=this.state.attempt;
    const current=()=>!this.disposed&&this.state.attempt?.id===attempt?.id&&this.state.run?.status==='active'&&this.state.run.payload.pauseUntil===undefined;
    if(!attempt||!current())return;
    if(!await window.recall.englishRequestRecording(attempt.id)){
      if(current())this.message('Microphone off. Type your reply or reset the permission in Settings → Мікрофон English.');
      return;
    }
    if(!current())return;
    let stream:MediaStream;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});}
    catch{throw new Error('Microphone unavailable. Check your system microphone settings or type your reply.');}
    if(!current()){stream.getTracks().forEach(t=>t.stop());return;}
    this.stopSpeech();
    const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(m=>MediaRecorder.isTypeSupported(m)),chunks:Blob[]=[];
    let recorder:MediaRecorder;
    try{
      recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
      recorder.start(250);
    }catch{
      stream.getTracks().forEach(t=>t.stop());
      throw new Error('Recording could not start. You can type your reply.');
    }
    this.recorder=recorder;this.recordingKey=key;this.recordingDone=new Promise(resolve=>{this.stopRecordingResolve=resolve;});
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=()=>{void (async()=>{let notice=key.startsWith("live-speaking-")?"Recording saved locally. Select “Transcribe recording” to review it.":"Recording saved locally. Add a typed transcript to check its wording.";try{const blob=new Blob(chunks,{type:recorder.mimeType||mime||'audio/webm'}),id=attempt.id+':'+key;await window.recall.englishSaveAudio(id,Array.from(new Uint8Array(await blob.arrayBuffer())),blob.type);const old=this.audioUrls.get(id);if(old)URL.revokeObjectURL(old);this.audioUrls.set(id,URL.createObjectURL(blob));if(this.state.attempt?.id===attempt.id&&!this.state.attempt.answers[key]){this.state=await window.recall.englishAction({type:'answer',key,value:'[Local audio recording — add a typed transcript to check wording]',flag:true});this.onUpdate(this.state);}}catch(error){notice='The recording could not be saved: '+String(error);}finally{stream.getTracks().forEach(t=>t.stop());this.recorder=null;this.recordingKey='';this.stopHeartbeat();this.stopRecordingResolve?.();this.stopRecordingResolve=null;this.render();this.message(notice);}})();};
    recorder.onerror=()=>{void this.stopRecording();this.message('Recording stopped. You can type your reply.');};this.recordingTimeout=setTimeout(()=>void this.stopRecording(),180000);this.heartbeat('recording');this.render();
  }
  private async stopRecording(){if(this.recordingTimeout)clearTimeout(this.recordingTimeout);this.recordingTimeout=null;if(this.recorder&&this.recorder.state!=='inactive')this.recorder.stop();if(this.recordingDone){await this.recordingDone;this.recordingDone=null;}}
  private async restoreAudio(){const attempt=this.state.attempt;if(!attempt)return;for(const box of this.root.querySelectorAll<HTMLElement>('[data-en-audio]')){const id=attempt.id+':'+box.dataset.enAudio;let url=this.audioUrls.get(id);if(!url)try{const saved=await window.recall.englishLoadAudio(id);if(saved){url=URL.createObjectURL(new Blob([new Uint8Array(saved.bytes)],{type:saved.mime}));this.audioUrls.set(id,url);}}catch{}if(url&&box.isConnected){const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.src=url;audio.onplay=()=>this.heartbeat('playback');audio.onpause=audio.onended=()=>this.stopHeartbeat();box.replaceChildren(audio);if(box.dataset.enAudio?.startsWith('live-speaking-')){const transcribe=this.root.querySelector<HTMLButtonElement>('[data-en-action=dialogue-transcribe]');if(transcribe)transcribe.hidden=false;}}}}
  dispose(){this.disposed=true;clearTimeout(this.toastTimer);this.luna.dispose();this.stopSpeech();void this.stopRecording();for(const url of this.audioUrls.values())URL.revokeObjectURL(url);this.audioUrls.clear();}
}
