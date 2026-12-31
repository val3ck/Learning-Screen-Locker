(function(root,factory){
  const course=typeof module==='object'&&module.exports?require('./course.js'):root.EnglishCourse;
  const api=factory(course);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.EnglishDailyEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(course){
  'use strict';
  const STORAGE_KEY='english_daily_v1', INTERVALS=[1,3,7,14,30];
  const clone=value=>JSON.parse(JSON.stringify(value));
  const kyivFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  const localDay=(date=new Date())=>{const p=Object.fromEntries(kyivFormatter.formatToParts(date).map(p=>[p.type,p.value]));const d=new Date(Date.UTC(+p.year,+p.month-1,+p.day));if(+p.hour<5)d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);};
  function after(day,count){const [y,m,d]=day.split('-').map(Number);return localDay(new Date(y,m-1,d+count,12));}
  const normal=value=>String(value||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?,;:]/g,'').replace(/\s+/g,' ').trim();
  const legacyFields=['xp','learnedWords','customWords','currentIndices','activeNav','completedPractices','aiEvaluations','completedSpeakingTopics','completedMilestones','lessonReminder','voiceGender'];
  const emptyGradeJournal=()=>({version:1,entries:[],prompts:{},inputs:{}});
  function redactJournal(text){
    return String(text??'')
      .replace(/(\bauthorization\s*:\s*(?:bearer|basic)\s+)[a-z0-9._~+/=-]{8,}/gi,'$1[redacted]')
      .replace(/\b(?:oc_sk_[\w-]{12,}|gsk_[\w-]{12,}|sk-[\w-]{12,}|AIza[\w-]{20,})\b/g,'[redacted]');
  }
  function journalHash(value){
    let first=0x811c9dc5,second=0x9e3779b9;
    for(let i=0;i<value.length;i++){const code=value.charCodeAt(i);first=Math.imul(first^code,0x01000193);second=Math.imul(second^code,0x85ebca6b);}
    return (first>>>0).toString(36).padStart(7,'0')+(second>>>0).toString(36).padStart(7,'0');
  }
  function journalText(value,max=20000){return redactJournal(value).slice(0,max);}
  function journalContext(value,max=50000){
    if(typeof value==='string')return journalText(value,max);
    if(value===undefined||value===null)return '';
    try{return journalText(JSON.stringify(value),max);}catch{return '';}
  }
  function validGradeJournal(input){
    if(input===undefined||input===null)return emptyGradeJournal();
    if(!input||input.version!==1||!Array.isArray(input.entries)||input.entries.length>100000||
      !input.prompts||typeof input.prompts!=='object'||Array.isArray(input.prompts)||Object.keys(input.prompts).length>10000)throw Error('Invalid English grade journal.');
    const prompts={};
    for(const [id,prompt] of Object.entries(input.prompts)){
      if(!/^prompt-[a-z0-9]+$/.test(id)||typeof prompt!=='string'||prompt.length>50000)throw Error('Invalid saved grading prompt.');
      prompts[id]=prompt;
    }
    const inputs={};
    if(input.inputs!==undefined){
      if(!input.inputs||typeof input.inputs!=='object'||Array.isArray(input.inputs)||Object.keys(input.inputs).length>100000)throw Error('Invalid saved grading contexts.');
      for(const [id,value] of Object.entries(input.inputs)){
        if(!/^input-[a-z0-9]+$/.test(id)||typeof value!=='string'||value.length>200000)throw Error('Invalid saved grading context.');
        inputs[id]=value;
      }
    }
    const ids=new Set();
    const entries=input.entries.map(entry=>{
      if(!entry||typeof entry.id!=='string'||!(/^(?:grade-[a-z0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i).test(entry.id)||ids.has(entry.id)||
        !['attemptId','lessonId','lessonTitle','lessonVersion','block','taskId','task','context','checkedAnswer','checkedAt','criterion'].every(key=>typeof entry[key]==='string')||
        !['ai','local'].includes(entry.source)||!Number.isFinite(Date.parse(entry.checkedAt))||
        !entry.result||typeof entry.result!=='object'||Array.isArray(entry.result)||
        entry.ai!==undefined&&(!entry.ai||typeof entry.ai.provider!=='string'||typeof entry.ai.model!=='string'||entry.ai.systemPromptId!==undefined&&(typeof entry.ai.systemPromptId!=='string'||!Object.hasOwn(prompts,entry.ai.systemPromptId))||entry.ai.inputId!==undefined&&(typeof entry.ai.inputId!=='string'||!Object.hasOwn(inputs,entry.ai.inputId))))throw Error('Invalid grade journal entry.');
      ids.add(entry.id);
      if(entry.runId!==undefined&&typeof entry.runId!=='string')throw Error('Invalid grade journal run ID.');
      for(const [key,max] of Object.entries({attemptId:150,lessonId:200,lessonTitle:300,lessonVersion:100,block:100,taskId:200,task:20000,context:50000,checkedAnswer:20000,criterion:150}))if(entry[key].length>max)throw Error('Grade journal text is too long.');
      if(entry.result.score!==undefined&&(!Number.isFinite(entry.result.score)||entry.result.score<0||entry.result.score>100))throw Error('Invalid journal score.');
      if(entry.rubric!==undefined&&(!entry.rubric||typeof entry.rubric!=='object'||Array.isArray(entry.rubric)||Object.values(entry.rubric).some(value=>!Number.isFinite(value)||value<0||value>100)))throw Error('Invalid journal criteria.');
      if(!entry.explanation||typeof entry.explanation.summary!=='string')throw Error('Invalid journal explanation.');
      return clone(entry);
    });
    return {version:1,entries,prompts,inputs};
  }
  function taskForJournal(session,key){
    const lesson=session.lesson,index=Number(key.split('-').at(-1));
    if(/^review-\d+$/.test(key)){const item=session.reviews[index];return item?{task:item.prompt,context:item.context||item.explanation,taskId:item.id}:null;}
    if(/^vocab-\d+$/.test(key)){const item=lesson.vocabulary[index];return item?{task:item.conceptPrompt||item.task?.prompt||('Use '+item.en+' in a sentence.'),context:item.definition||item.uk,taskId:key}:null;}
    if(/^reading-\d+$/.test(key)){
      const question=lesson.reading.questions[index],step=lesson.reading.steps?.find(item=>item.answerKey===key||item.questionIndex===index);
      return question?{task:question.openPrompt||question.prompt,context:step?.text||lesson.reading.text,taskId:step?.id||question.id||key}:null;
    }
    if(/^listening-\d+$/.test(key)){const question=lesson.listening.questions[index];return question?{task:question.openPrompt||question.prompt,context:lesson.listening.dialogue.map(turn=>turn.speaker+': '+turn.text).join('\n'),taskId:question.id||key}:null;}
    if(/^grammar-\d+$/.test(key)){const question=lesson.grammar.exercises[index];return question?{task:question.openPrompt||question.prompt,context:[lesson.grammar.context,lesson.grammar.explanation].filter(Boolean).join('\n'),taskId:question.id||key}:null;}
    if(key==='retell')return {task:lesson.reading.retell,context:lesson.reading.text,taskId:key};
    if(key==='monologue'||key==='retry'||/^turn-\d+$/.test(key))return {task:key==='monologue'?lesson.speaking.prompt:key==='retry'?lesson.speaking.retry:lesson.speaking.questions[index],context:lesson.speaking.scenario?.context||lesson.communication?.scene||'',taskId:key};
    if(key==='writing')return {task:lesson.writing.prompt,context:lesson.writing.brief?.situation||lesson.communication?.scene||'',taskId:key};
    if(key==='speaking-reflection')return {task:'Self-check the clarity and completion of your Speaking replies.',context:lesson.speaking.scenario?.task||lesson.speaking.prompt,taskId:key};
    if(/^writing-check-\d+$/.test(key))return {task:lesson.writing.checklist[index]||'Self-check one writing requirement.',context:lesson.writing.brief?.situation||lesson.writing.prompt,taskId:key};
    if(key==='vocab-example')return {task:'Explain your own situation using at least two of this lesson’s words.',context:lesson.vocabulary.map(word=>word.en+': '+(word.definition||word.uk)).join('\n'),taskId:key};
    const guided=course.learning.findGuidedTask?.(lesson,key);
    return guided?{task:guided.prompt,context:guided.context||guided.explanation,taskId:key}:null;
  }
  function appendGradeJournal(state,data){
    const journal=state.gradeJournal??=emptyGradeJournal();
    const taskId=journalText(data.taskId||data.key||'unknown-task',200),checkedAnswer=journalText(data.checkedAnswer,20000),source=data.source==='ai'?'ai':'local',criterion=journalText(data.criterion||source,150);
    const lesson=data.lesson||{};
    const provider=journalText(data.provider,300),model=journalText(data.model,300);
    const identity=JSON.stringify([data.attemptId,data.runId||'',data.lessonId,data.lessonVersion||lesson.version,data.block,taskId,String(data.checkedAnswer??''),source,criterion,provider,model]);
    const suppliedId=typeof data.id==='string'&&/^(?:grade-[a-z0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(data.id)?data.id:undefined;
    const id=suppliedId||'grade-'+journalHash(identity);
    const existing=journal.entries.find(entry=>entry.id===id);if(existing)return existing;
    let ai;
    if(source==='ai'){
      const systemPrompt=journalText(data.systemPrompt,50000),gradingInput=journalText(data.gradingInput,200000);
      ai={provider:provider||'unknown',model:model||'unknown'};
      if(systemPrompt){
        const systemPromptId='prompt-'+journalHash(systemPrompt);
        journal.prompts[systemPromptId]=systemPrompt;ai.systemPromptId=systemPromptId;
      }
      if(gradingInput){
        const inputId='input-'+journalHash(gradingInput);
        (journal.inputs??={})[inputId]=gradingInput;ai.inputId=inputId;
      }
    }
    const entry={
      id,attemptId:journalText(data.attemptId||'unknown-attempt',150),...(data.runId?{runId:journalText(data.runId,150)}:{}),
      lessonId:journalText(data.lessonId||lesson.id||'unknown-lesson',200),lessonTitle:journalText(data.lessonTitle||lesson.title||'',300),
      lessonVersion:journalText(data.lessonVersion||lesson.version||'unknown',100),block:journalText(data.block||'unknown',100),
      taskId,task:journalText(data.task||taskId),context:journalContext(data.context),checkedAnswer,
      checkedAt:journalText(data.checkedAt||new Date().toISOString(),100),source,criterion,
      result:Object.fromEntries(Object.entries(data.result||{}).map(([key,value])=>[key,typeof value==='string'?journalText(value):value])),...(data.rubric?{rubric:data.rubric}:{}),
      explanation:{summary:journalText(data.explanation?.summary||''),...(data.explanation?.taskFeedback?{taskFeedback:journalText(data.explanation.taskFeedback,3000)}:{}),...(data.explanation?.nextStep?{nextStep:journalText(data.explanation.nextStep,3000)}:{}),...(data.explanation?.corrections?{corrections:data.explanation.corrections.slice(0,6).map(item=>Object.fromEntries(Object.entries(item).map(([key,value])=>[key,typeof value==='string'?journalText(value):value])))}:{})},
      ...(ai?{ai}:{})
    };
    journal.entries.push(entry);
    return entry;
  }
  function safeLegacy(input){
    const output={};
    for(const key of legacyFields)if(input&&Object.prototype.hasOwnProperty.call(input,key))output[key]=clone(input[key]);
    // Only the old application's known progress fields are copied, never storage
    // keys, provider settings, arbitrary objects or credentials.
    return output;
  }
  function defaultState(legacy={},now=new Date()){
    const prior=safeLegacy(legacy);
    return {version:1,contentVersion:course.VERSION,createdAt:now.toISOString(),calendarVersion:2,activeSession:null,sessions:[],reviews:{},completedDays:[],xp:0,legacy:prior,
      familiarWords:Object.keys(prior.learnedWords||{}).map(id=>({id,verified:false})),settings:{reminderTime:prior.lessonReminder?.time||'19:00',reminderEnabled:!!prior.lessonReminder?.enabled},migration:{from:'linguo_app_state_v3',at:now.toISOString()},gradeJournal:emptyGradeJournal()};
  }
  const pilotTransferId="booking-handover-transfer";
  function selectReviews(state,day,limit=8){
    return course.learning.uniqueReviews(Object.values(state.reviews).filter(item=>item.dueDay<=day)
      .sort((a,b)=>Number(b.pilotTransfer&&b.lastDay===after(day,-1)&&b.independent===undefined)-Number(a.pilotTransfer&&a.lastDay===after(day,-1)&&a.independent===undefined)||Number(b.unresolved)-Number(a.unresolved)||a.dueDay.localeCompare(b.dueDay)||a.id.localeCompare(b.id))).slice(0,limit).map(clone);
  }
  function seedReviews(lesson){
    return lesson.vocabulary.slice(0,3).map((word,i)=>{const task=course.learning.wordTask(word);return {id:`warmup-${lesson.id}-${i}`,kind:'vocabulary',prompt:task.prompt,answer:word.en,explanation:word.example,clue:task.clue,instruction:task.instruction};});
  }
  class Engine {
    constructor(adapter,now=()=>new Date(),calendar=localDay){
      this.adapter=adapter;this.now=now;this.calendar=calendar;this.lastSaveError=null;
      const raw=adapter.getItem(STORAGE_KEY);
      if(raw){try{this.state=validateImport(JSON.parse(raw));if(this.state.calendarVersion!==2){try{adapter.setItem('english_daily_before_calendar_v2',raw);}catch{}this.state.completedDays=[...new Set(this.state.sessions.map(s=>localDay(new Date(s.endedAt||s.startedAt))))];this.state.calendarVersion=2;this.save();}if(course.refreshSession(this.state.activeSession,this.state.sessions)){try{adapter.setItem('english_daily_before_choices_v2',raw);}catch{}this.save();}}catch(error){throw new Error('English Daily progress could not be read. Export your local data before recovery. '+error.message);}}
      else {let legacy={};try{legacy=JSON.parse(adapter.getItem('linguo_app_state_v3')||'{}');}catch{} this.state=defaultState(legacy,this.now());this.save();}
      if(course.learning.refreshSession(this.state.activeSession,this.state.sessions,course.lessons)){try{adapter.setItem('english_daily_before_learning_en_v2',raw);}catch{}this.save();}
    }
    save(){
      try{this.adapter.setItem(STORAGE_KEY,JSON.stringify(this.state));this.lastSaveError=null;}
      catch(error){this.lastSaveError='Progress could not be saved. Download an export before closing.';throw new Error(this.lastSaveError);}
      return this.state;
    }
    current(){return this.state.activeSession;}
    nextLesson(){
      const completed=new Set(this.state.sessions.filter(s=>s.status==='completed'&&s.mode==='course').map(s=>s.lessonId));
      const advanced=new Set((this.state.migration?.manualAdvances||[]).map(a=>a.lessonId));
      return course.lessons.find(l=>!completed.has(l.id)&&!advanced.has(l.id))||null;
    }
    advanceByRequest(){
      const current=this.current();if(!current||!current.paused)throw Error('Pause the lesson before advancing it manually.');
      const archived=clone(current),at=this.now().toISOString();archived.advancedByRequestAt=at;
      this.state.migration??={};this.state.migration.manualAdvances??=[];
      if(this.state.migration.manualAdvances.some(a=>a.lessonId===current.lessonId))throw Error('This lesson was already advanced manually.');
      this.state.migration.manualAdvances.push({lessonId:current.lessonId,at,reason:'user-request',attempt:archived});
      this.state.activeSession=null;this.save();return archived;
    }
    start(){
      if(this.current())return this.current();
      const day=this.calendar(this.now()),next=this.nextLesson();
      if(this.state.completedDays.includes(day)&&next)return null;
      const mode=next?'course':'maintenance';
      const lesson=clone(next||course.lessons.filter(l=>l.type==='simulation')[(this.state.sessions.length-84)%12]);
      const sessionId=`${this.now().getTime()}-${Math.random().toString(36).slice(2,10)}`;course.presentLesson(lesson,sessionId);this.state.contentVersion=course.VERSION;
      if(mode==='maintenance'){lesson.title='Practice: '+lesson.theme;lesson.mission='Personal review and a new conversation about a familiar topic.';lesson.newVocabulary=false;}
      let reviews=selectReviews(this.state,day);
      if(!reviews.length){
        const mixed=course.learning.uniqueReviews(Object.values(this.state.reviews).sort((a,b)=>a.lastDay.localeCompare(b.lastDay))).slice(0,5).map(item=>({...clone(item),mixed:true}));
        reviews=mixed.length?mixed:seedReviews(lesson);
      }
      reviews=reviews.map(item=>{
        if(item.pilotTransfer&&item.id==='story-transfer-'+item.lessonId){
          const transfer=course.getLesson(item.lessonId)?.connectedPilot?.transfer;
          if(transfer)item={...item,...transfer};
        }
        if(lesson.productionMode==='ai-opinion-v1')return course.learning.openReview(item);const word=course.lessons.flatMap(l=>l.vocabulary).find(w=>normal(w.en)===normal(item.answer));if(item.kind==='vocabulary'&&word){const task=course.learning.wordTask(word);return {...item,prompt:task.prompt,clue:task.clue,instruction:task.instruction,explanation:word.example};}if(!['vocabulary','grammar'].includes(item.kind))return course.learning.prepareReview(item);return {...item,prompt:item.kind==='grammar'?item.prompt:'Explain the saved situation below in English. Write a short reply, then check its wording.',context:item.kind==='grammar'?'':item.answer,instruction:item.kind==='grammar'?'Type the missing word or phrase.':'Use the saved context; you do not need to remember an earlier answer.',explanation:item.kind==='grammar'?'Choose the form that fits the complete sentence.':'The local checker checks wording; it does not grade the meaning of an open reply.'};});
      const recent=this.state.sessions.slice(-2),performance=recent.flatMap(s=>s.attempts.filter(a=>!a.technical));
      const support=performance.length&&performance.filter(a=>a.correct&&!a.assisted).length/performance.length<0.6?'guided':lesson.week>6?'light':'standard';
       const session={version:1,id:sessionId,choicePresentationVersion:2,lessonId:lesson.id,contentVersion:course.VERSION,mode,dayKey:day,startedAt:this.now().toISOString(),status:'active',blockIndex:0,paused:false,activeMs:0,blockMs:{},lesson,reviews,answers:{},results:{},attempts:[],revealed:{},listens:0,transcriptVisible:false,sources:{},feedback:{},support,...(lesson.reading.steps?.length?{readingStepId:lesson.reading.steps[0].id}:{})};
      this.state.activeSession=session;course.learning.refreshSession(session,this.state.sessions,course.lessons);this.save();return session;
    }
    importPersonalReview(raw){const s=this.current();if(!s)throw Error('Open a lesson first.');const items=course.learning.parsePersonalReview(raw,s.lessonId,after(this.calendar(this.now()),1));let added=0;for(const item of items)if(!this.state.reviews[item.id]){item.lastDay=this.calendar(this.now());this.state.reviews[item.id]=item;added++;}this.save();return added;}
    setAnswer(key,value,source='typed'){
      const s=this.current();if(!s)return;
      if(String(value).length>20000)throw new Error('The answer is too long.');
      // Keep earlier feedback visible. aiPassed compares its snapshot with the
      // current drafts, so an edited answer cannot use a stale pass.
      if(source==='typed'&&s.recordingNeedsTranscript)delete s.recordingNeedsTranscript[key];
      if(s.answers[key]!==String(value)){s.lastAnswerKey=key;s.lastAnswerAt=this.now().toISOString();}
      s.answers[key]=String(value);s.sources[key]=source;
      if(s.languageChecks)delete s.languageChecks[key];
      // Changing an already checked response invalidates its result.
      delete s.results[key];
      if(key==='writing'){delete s.feedback.writing;for(let i=0;i<3;i++)delete s.results[`writing-check-${i}`];}
      if(key==='monologue'||/^turn-\d$/.test(key)){delete s.feedback.speaking;delete s.results['speaking-reflection'];}
      if(key==='retry')delete s.results['speaking-reflection'];
      this.save();
    }
    reveal(key){const s=this.current();s.revealed[key]=true;this.save();}
    recordGrade(data){const entry=appendGradeJournal(this.state,data);this.save();return entry;}
    grade(key,correct,details={}){
      const s=this.current();if(!s)return;
      if(correct&&s.results[key]?.correct)return s.results[key];
      const earlier=s.attempts.some(a=>a.key===key&&!a.correct);
      const assisted=!!s.revealed[key]||earlier||!!details.assisted;
      const checkedAt=this.now().toISOString();
      s.results[key]={correct:!!correct,assisted,at:checkedAt};
      const {journal,...attemptDetails}=details;
      s.attempts.push({key,answer:(s.answers[key]||'').slice(0,1000),correct:!!correct,assisted,at:checkedAt,...attemptDetails});
      const inferred=taskForJournal(s,key)||{};
      const area=journal?.block||journal?.area||(/^review-/.test(key)?'review':/^vocab-/.test(key)?'vocabulary':/^reading-/.test(key)||key==='retell'?'reading':/^listening-/.test(key)?'listening':/^grammar-/.test(key)?'grammar':['monologue','retry','speaking-reflection'].includes(key)||/^turn-/.test(key)?'speaking':key==='writing'||/^writing-check-/.test(key)?'writing':course.BLOCKS[s.blockIndex]?.id||'local');
      appendGradeJournal(this.state,{attemptId:s.id,lesson:s.lesson,lessonId:s.lessonId,block:area,taskId:journal?.taskId||inferred.taskId||key,task:journal?.task||inferred.task||key,context:journal?.context??inferred.context??'',checkedAnswer:journal?.checkedAnswer??s.answers[key]??'',source:'local',criterion:journal?.criterion||attemptDetails.scope||(attemptDetails.selfReported?'self-report':'local-check'),checkedAt,result:{correct:!!correct,assisted,ungraded:!!attemptDetails.ungraded,...(attemptDetails.message?{message:attemptDetails.message}:{}),...(journal?.expectedAnswer!==undefined?{expectedAnswer:journal.expectedAnswer}:{})},explanation:{summary:journal?.explanation||attemptDetails.message||''}});
      this.save();return s.results[key];
    }
    checkText(key,expected){return this.grade(key,normal(this.current().answers[key])===normal(expected),{journal:{criterion:'normalized-exact-text',expectedAnswer:expected}});}
    checkChoice(key,question){const selected=this.current().answers[key],checkedAnswer=/^\d+$/.test(String(selected))?question.options[Number(selected)]||String(selected):String(selected||'');return this.grade(key,/^\d+$/.test(String(selected))&&Number(selected)===question.correct,{journal:{criterion:'multiple-choice-key',checkedAnswer,expectedAnswer:question.options[question.correct]}});}
    checkGuided(key){const s=this.current(),task=course.learning.findGuidedTask(s.lesson,key);if(!task)throw Error('Unknown guided task.');const checked=course.learning.evaluateGuided(task,s.answers[key]);const result=this.grade(key,checked.correct,{scope:'guided',message:checked.message,journal:{criterion:'guided-'+task.kind,task:task.prompt,context:task.context||task.explanation,taskId:key,expectedAnswer:task.answer,explanation:checked.message}});result.scope='guided';result.message=checked.message;this.save();return result;}
    acceptAI(a){
      const s=this.current(),bundle=course.learning.assessmentBundle(s,a.area);
      if(a.taskRevision!==s.taskRevisions?.[a.area]||a.snapshot!==JSON.stringify(bundle.answers.map(row=>[row.key,row.text])))
        throw Error('The task or the answers changed during assessment.');
      for(const row of a.answers||[]){const item=bundle.answers.find(answer=>answer.key===row.key);if(!item)continue;
        const auditId=typeof row.auditId==='string'&&/^(?:grade-[a-z0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(row.auditId)?row.auditId:undefined;
        const entry=appendGradeJournal(this.state,{id:auditId,attemptId:s.id,lesson:s.lesson,lessonId:s.lessonId,lessonVersion:a.taskRevision?String(s.lesson.version)+':'+a.taskRevision:s.lesson.version,block:a.area,taskId:row.taskId||item.taskId||row.key,task:item.task,context:item.context||item.reference||'',checkedAnswer:item.text,source:'ai',criterion:'ai-rubric-5x0-4',checkedAt:a.checkedAt,provider:row.provider||a.provider,model:row.model||a.model,systemPrompt:row.systemPrompt||a.systemPrompt,gradingInput:row.gradingInput||a.gradingInput,result:{passed:!!row.passed,correct:!!row.passed,score:row.score,...(row.cached?{cached:true}:{})},rubric:row.scores,explanation:{summary:row.summary||'',...(row.taskFeedback?{taskFeedback:row.taskFeedback}:{}),...(row.nextStep?{nextStep:row.nextStep}:{}),corrections:row.corrections||[]}});
        if(!auditId&&entry?.id)row.auditId=entry.id;
      }
      const result=course.learning.acceptAssessment(s,a);
      for(const row of a.answers||[]){delete row.systemPrompt;delete row.gradingInput;}
      delete a.systemPrompt;delete a.gradingInput;
      if(a.cache?.checked!==0&&!(bundle.answers.length===1&&bundle.answers[0].intent==='listening-gist'))for(const item of course.learning.coachingReviews(a,s,after(this.calendar(this.now()),1))){item.lastDay=this.calendar(this.now());this.state.reviews[item.id]=item;}this.save();return result;
    }
    acceptLanguageCheck(key,report){
      const s=this.current(),result=course.learning.acceptLanguageCheck(s,key,report),inferred=taskForJournal(s,key)||{};
      const area=/^review-/.test(key)?'review':/^vocab-/.test(key)?'vocabulary':/^reading-/.test(key)||key==='retell'?'reading':/^listening-/.test(key)?'listening':/^grammar-/.test(key)?'grammar':['monologue','retry','speaking-reflection'].includes(key)||/^turn-/.test(key)?'speaking':key==='writing'||/^writing-check-/.test(key)?'writing':course.BLOCKS[s.blockIndex]?.id||'local';
      appendGradeJournal(this.state,{attemptId:s.id,lesson:s.lesson,lessonId:s.lessonId,block:area,taskId:inferred.taskId||key,task:inferred.task||key,context:inferred.context||'',checkedAnswer:report.text,source:'local',criterion:'local-language-rules-v1',checkedAt:report.checkedAt,result:{correct:null,ungraded:true,matchCount:report.matches.length,message:report.taskMessage||'Local wording feedback; meaning and overall English level are not automatically graded.'},explanation:{summary:report.taskMessage||'Local grammar and spelling rules checked this draft.'}});
      this.save();return result;
    }
    tick(milliseconds,{visible=true,waiting=false,focused=true}={}){
      const s=this.current();if(!s||s.paused||!visible||!focused||waiting)return;
      const delta=Math.min(Math.max(milliseconds,0),5000);s.activeMs+=delta;
      const block=course.BLOCKS[s.blockIndex].id;s.blockMs[block]=(s.blockMs[block]||0)+delta;
    }
    requirements(block=course.BLOCKS[this.current().blockIndex].id){
      const s=this.current(),l=s.lesson,has=key=>!!s.answers[key]?.trim(),passed=key=>!!s.results[key]?.correct;
      if(block==='speaking'&&(s.liveSpeaking||s.completedSpeaking))return [s.liveSpeaking,s.completedSpeaking].some(d=>d?.status==='wrapped'||d?.status==='ready'&&d.clearReplies>=2);
      if(l.productionMode==='ai-opinion-v1'&&['review','vocabulary','reading','speaking','writing'].includes(block)){if(block==='reading'&&!l.reading.questions.every((_,i)=>passed('reading-'+i)))return false;return course.learning.aiPassed(s,block);}
      if(l.guidedTasks?.version===1){const guided=area=>course.learning.guidedPassed(s,area);if(block==='vocabulary')return l.vocabulary.every((_,i)=>passed('vocab-'+i))&&guided('vocabulary');if(block==='reading')return l.reading.questions.every((_,i)=>passed('reading-'+i))&&guided('reading');if(block==='speaking')return guided('speaking');if(block==='writing')return guided('writing');}
      switch(block){
        case 'review':return s.reviews.every((_,i)=>passed(`review-${i}`))||(s.blockMs.review>=8*60000&&s.reviews.some((_,i)=>passed(`review-${i}`)));
        case 'vocabulary':return l.vocabulary.every((_,i)=>passed(`vocab-${i}`))&&has('vocab-example')&&passed('vocab-example');
         case 'reading':return l.reading.questions.every((_,i)=>passed(`reading-${i}`))&&(l.reading.version===2||has('retell')&&passed('retell'));
        case 'listening':return (s.listens>=1||s.listeningUnavailable)&&(course.learning.aiPassed(s,'listening')||!s.taskRevisions?.listening&&l.listening.version!==2&&l.listening.questions.every((_,i)=>passed(`listening-${i}`)));
        case 'grammar':return course.learning.aiPassed(s,'grammar')||!s.taskRevisions?.grammar&&l.grammar.exercises.every((_,i)=>passed(`grammar-${i}`));
        case 'speaking':return ['monologue','turn-0','turn-1','turn-2','retry'].every(has)&&!!s.feedback.speaking&&(s.feedback.speaking.source==='local'?['monologue','turn-0','turn-1','turn-2','retry'].every(k=>course.learning.knownReport(s,k)&&passed(k)):passed('speaking-reflection'));
        case 'writing':return has('writing')&&!!s.feedback.writing&&(s.feedback.writing.source==='local'?course.learning.knownReport(s,'writing')&&passed('writing'):l.writing.checklist.every((_,i)=>passed(`writing-check-${i}`)));
        case 'summary':return true;
        default:return false;
      }
    }
    advance(){const s=this.current();if(!this.requirements())throw new Error('Complete the required checks in this block. Optional free writing cannot replace them.');if(s.blockIndex<course.BLOCKS.length-1)s.blockIndex++;this.save();}
    previous(){const s=this.current();s.blockIndex=Math.max(0,s.blockIndex-1);this.save();}
    pause(value){if(this.current()){this.current().paused=value;this.save();}}
    finish(){
      const s=this.current();if(!s)return null;
      if(course.BLOCKS.some(b=>!this.requirements(b.id)))throw new Error('Finish the lesson sections before opening the summary.');
      const now=this.now(),day=this.calendar(now);s.status='completed';s.endedAt=now.toISOString();
      const schedule=(item,clean)=>{
        const sourceIds=[...new Set([item.id,...(item.reviewSourceIds||[])])];
        for(const sourceId of sourceIds){
        const old=this.state.reviews[sourceId];
        // Early mixed practice never advances a due date; an error still returns tomorrow.
        if(item.mixed&&clean&&old)continue;
        const interval=clean?Math.min((old?.intervalIndex??-1)+1,INTERVALS.length-1):0;
        this.state.reviews[sourceId]={...item,id:sourceId,mixed:false,intervalIndex:interval,dueDay:after(day,INTERVALS[interval]),lastDay:day,unresolved:!clean,independent:(old?.independent||0)+Number(clean),assisted:(old?.assisted||0)+Number(!clean)};
        }
      };
      s.reviews.forEach((item,i)=>{const r=s.results[`review-${i}`];if(r)schedule(item,r.correct&&!r.assisted);});
      s.lesson.vocabulary.forEach((v,i)=>{
        const id='word-'+normal(v.en)+'--'+normal(v.uk),r=s.results[`vocab-${i}`];
        if(!this.state.reviews[id]||!r?.correct||r.assisted){const task=course.learning.wordTask(v);schedule({id,kind:'vocabulary',prompt:task.prompt,clue:task.clue,instruction:task.instruction,answer:v.en,explanation:v.example,lessonId:s.lessonId,sourceKey:'vocab-'+i,previousAnswer:s.answers['vocab-'+i]||''},!!r?.correct&&!r?.assisted);}
      });
      s.lesson.grammar.exercises.forEach((q,i)=>{const r=s.results[`grammar-${i}`];if(r.assisted)schedule({id:`grammar-${s.lessonId}-${i}`,kind:'grammar',prompt:q.prompt,answer:q.options[q.correct],explanation:q.explanation},false);});
      for(const area of ['speaking','writing'])for(const [i,correction] of (s.feedback[area]?.corrections||[]).slice(0,2).entries()){
        schedule({id:`correction-${s.id}-${area}-${i}`,kind:'correction',prompt:`Correct the fragment: ${correction.original}`,answer:correction.improved,explanation:correction.explanation},false);
      }
      if(s.lesson.guidedTasks?.version===1)for(const area of ['vocabulary','reading','speaking','writing'])for(const t of s.lesson.guidedTasks[area]){const r=s.results[t.key];if(r?.correct&&r.assisted)schedule({id:'guided-'+s.lessonId+'-'+t.key,kind:t.kind==='gap'?'grammar':'reconstruction',prompt:t.prompt,answer:t.answer,explanation:t.explanation,lessonId:s.lessonId,sourceKey:t.key},false);}
      for(const issue of s.languageHistory||[])if(issue.improved)schedule({id:`wording-${s.lessonId}-${issue.ruleId}-${normal(issue.original).replace(/[^a-z]+/g,'-').slice(0,30)}`,kind:'grammar',prompt:`Replace the incorrect wording: “${issue.original}”. ${issue.message}`,answer:issue.improved,explanation:issue.message,lessonId:s.lessonId,sourceKey:issue.key},false);
      const connected=s.lesson.connectedPilot;
      if(connected?.kind==='workplace-story'){
        const id='story-transfer-'+s.lessonId;
        if(!this.state.reviews[id])this.state.reviews[id]={
          ...connected.transfer,id,kind:'coaching',lessonId:s.lessonId,pilotTransfer:true,
          intervalIndex:0,dueDay:after(day,1),lastDay:day,unresolved:true,
        };
      }else if(connected&&!this.state.reviews[pilotTransferId]){
        this.state.reviews[pilotTransferId]={
          id:pilotTransferId,kind:'coaching',lessonId:s.lessonId,pilotTransfer:true,
          prompt:'Suggest one possible cause of the slow search and say what you would check. Write one or two sentences.',
          context:'The search query worked yesterday. Today it takes two seconds. No one has inspected the query plan yet.',
          answer:'The query might be scanning too many rows. I would inspect the query plan.',
          explanation:'Present the cause as a possibility and name a practical check.',
          instruction:'Write in your own words. Show that the cause still needs checking.',
          intervalIndex:0,dueDay:after(day,1),lastDay:day,unresolved:true,
        };
      }
      this.state.sessions.push(s);this.state.activeSession=null;
      if(!this.state.completedDays.includes(day))this.state.completedDays.push(day);
      this.state.xp+=100;this.save();return s;
    }
    streak(){
      const days=new Set(this.state.completedDays);let day=this.calendar(this.now()),count=0;
      if(!days.has(day))day=after(day,-1);
      while(days.has(day)){count++;day=after(day,-1);}return count;
    }
    exportProgress(){
      const out=clone(this.state);
      // The optional library can keep growing after the first migration.
      // Export its current progress, not a stale first-run snapshot.
      try{out.legacy=safeLegacy(JSON.parse(this.adapter.getItem('linguo_app_state_v3')||'null')||out.legacy);}catch{out.legacy=safeLegacy(out.legacy);}
      return JSON.stringify({format:'english-daily-progress',version:1,state:out},null,2);
    }
    importProgress(data){
      const raw=typeof data==='string'?JSON.parse(data):data;
      if(raw.format!=='english-daily-progress')throw new Error('This is not an English Daily export.');
      const next=validateImport(raw.state);
      const previous=this.state,priorLegacy=this.adapter.getItem('linguo_app_state_v3');this.state=next;
      try{
        this.adapter.setItem('linguo_app_state_v3',JSON.stringify(next.legacy||{}));this.save();
      }catch(error){this.state=previous;try{this.adapter.setItem('linguo_app_state_v3',priorLegacy||'{}');this.save();}catch{}throw error;}
    }
  }
  function validateImport(input){
    if(!input||input.version!==1||!Array.isArray(input.sessions)||!Array.isArray(input.completedDays)||!input.reviews||typeof input.reviews!=='object'||Array.isArray(input.reviews))throw new Error('Unknown progress format.');
    if(!Number.isFinite(input.xp)||input.xp<0||input.sessions.length>10000)throw new Error('Invalid progress totals.');
    const text=(value,max=30000)=>typeof value==='string'&&value.length<=max;
    const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
    const legacy=input.legacy||{};
    if(legacy.customWords!==undefined&&(!Array.isArray(legacy.customWords)||!legacy.customWords.every(w=>record(w)&&text(w.id,150)&&text(w.word,1000)&&text(w.ukr,2000)&&(w.examples===undefined||Array.isArray(w.examples)&&w.examples.every(v=>text(v))))))throw new Error('Invalid library words.');
    if(legacy.learnedWords!==undefined&&(!record(legacy.learnedWords)||!Object.values(legacy.learnedWords).every(w=>record(w)&&(w.learnedAt===undefined||text(w.learnedAt,200)))))throw new Error('Invalid vocabulary progress.');
    for(const name of ['currentIndices','aiEvaluations'])if(legacy[name]!==undefined&&(!record(legacy[name])||!Object.values(legacy[name]).every(v=>Number.isFinite(v)&&v>=0)))throw new Error('Invalid library statistics.');
    if(legacy.completedPractices!==undefined&&(!record(legacy.completedPractices)||!Object.values(legacy.completedPractices).every(v=>Array.isArray(v))))throw new Error('Invalid practice history.');
    if(legacy.lessonReminder!==undefined&&(!record(legacy.lessonReminder)||!/^\d{2}:\d{2}$/.test(legacy.lessonReminder.time)||!Array.isArray(legacy.lessonReminder.days)||!Number.isFinite(legacy.lessonReminder.goalMinutes)))throw new Error('Invalid reminder.');
    if(legacy.completedSpeakingTopics!==undefined&&(!record(legacy.completedSpeakingTopics)||!Object.values(legacy.completedSpeakingTopics).every(v=>record(v)&&(v.bestScore===undefined||Number.isFinite(v.bestScore)))))throw new Error('Invalid topic progress.');
    const choices=questions=>Array.isArray(questions)&&questions.length>0&&questions.length<=10&&questions.every(q=>q&&text(q.prompt)&&Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=8&&q.options.every(o=>text(o))&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<q.options.length&&text(q.explanation));
    const validSession=s=>{
      if(!s||!course.getLesson(s.lessonId)||!s.lesson||s.lesson.id!==s.lessonId||!Array.isArray(s.lesson.blocks)||!Number.isInteger(s.blockIndex)||s.blockIndex<0||s.blockIndex>7||!s.answers||!s.results||!s.sources||!s.revealed||!s.feedback||!Array.isArray(s.reviews)||s.reviews.length>8||!Array.isArray(s.attempts)||!s.blockMs||!Number.isFinite(s.activeMs)||s.activeMs<0||!['course','maintenance'].includes(s.mode)||!['active','completed'].includes(s.status))throw new Error('Invalid lesson session.');
      // Stored content is data only, but validate it before the UI consumes it.
       if(!Array.isArray(s.lesson.vocabulary)||s.lesson.vocabulary.length!==6||!Array.isArray(s.lesson.reading?.questions)||!Array.isArray(s.lesson.listening?.dialogue)||!Array.isArray(s.lesson.listening?.questions)||!Array.isArray(s.lesson.grammar?.exercises)||!s.lesson.speaking||!s.lesson.writing)throw new Error('Incomplete lesson material.');
       const l=s.lesson;
       if(l.reading.version!==undefined&&l.reading.version!==2)throw Error('Invalid Reading content version.');
       if(l.reading.version===2){
         if(!Array.isArray(l.reading.steps)||l.reading.steps.length!==l.reading.questions.length||l.reading.steps.length<4||l.reading.steps.length>5)throw Error('Invalid Reading step pairs.');
         const ids=new Set();
         for(const [index,step]of l.reading.steps.entries()){
           if(!step||typeof step.id!=='string'||!step.id.startsWith(l.id+'-reading-')||ids.has(step.id)||!['case','concept','application','boundary','discussion'].includes(step.kind)||!text(step.title,200)||!text(step.text,30000)||step.questionIndex!==index||step.answerKey!=='reading-'+index||step.questionId!==l.reading.questions[index]?.id)throw Error('Invalid Reading step pair.');
           ids.add(step.id);
           if(step.requiredFacts!==undefined&&(!Array.isArray(step.requiredFacts)||step.requiredFacts.length<1||step.requiredFacts.length>2||!step.requiredFacts.every(fact=>text(fact,400)&&fact.trim())))throw Error('Invalid Reading evidence points.');
           if(step.glossary!==undefined&&(!Array.isArray(step.glossary)||step.glossary.length>10||!step.glossary.every(item=>item&&text(item.term,200)&&text(item.definition,1000)&&(item.translation===undefined||text(item.translation,500)))))throw Error('Invalid Reading glossary.');
         }
         if(s.readingStepId!==undefined&&(!text(s.readingStepId,200)||!ids.has(s.readingStepId)))throw Error('Invalid saved Reading step.');
         if(!s.readingStepId)s.readingStepId=l.reading.steps.find(step=>!s.answers?.[step.answerKey]?.trim())?.id||l.reading.steps[0].id;
       }
       if((l.learningLanguageVersion===3||l.guidedTasks!==undefined)&&!course.learning.validGuidedTasks(l.guidedTasks))throw new Error('Invalid guided task content.');
      if(!text(s.id,150)||!record(s.answers)||!record(s.results)||!record(s.sources)||!record(s.feedback)||!record(s.revealed)||!record(s.blockMs)||typeof s.paused!=='boolean'||!Number.isInteger(s.listens)||s.listens<0)throw new Error('Invalid session state.');
      if(!['title','mission','theme','level'].every(k=>text(l[k]))||!l.concept||!text(l.concept.explanation)||!text(l.concept.caveat)||!Number.isInteger(l.week)||l.week<1||l.week>12||!l.vocabulary.every(v=>v&&['id','en','uk','example'].every(k=>text(v[k])))||!text(l.reading.text)||!text(l.reading.retell)||!choices(l.reading.questions)||!choices(l.listening.questions)||!l.listening.dialogue.every(t=>t&&text(t.speaker)&&text(t.text))||!choices(l.grammar.exercises)||!text(l.grammar.explanation)||!text(l.grammar.title))throw new Error('Invalid learning material.');
      if(!['role','prompt','optionalQuestion','model','retry'].every(k=>text(l.speaking[k]))||!['questions','outline','phrases'].every(k=>Array.isArray(l.speaking[k])&&l.speaking[k].length<=10&&l.speaking[k].every(v=>text(v)))||l.speaking.questions.length!==3||!text(l.writing.prompt)||!text(l.writing.model)||!text(l.writing.targetWords)||!Array.isArray(l.writing.checklist)||l.writing.checklist.length<1||l.writing.checklist.length>4||!l.writing.checklist.every(v=>text(v)))throw new Error('Invalid practice scenario.');
      if(!Object.values(s.answers).every(v=>text(v,20000))||!Object.values(s.results).every(r=>r&&typeof r.correct==='boolean'&&typeof r.assisted==='boolean')||!s.reviews.every(r=>r&&text(r.id)&&text(r.kind)&&text(r.prompt)&&text(r.answer)&&text(r.explanation)))throw new Error('Invalid saved answers or reviews.');
      if(s.aiAssessments!==undefined&&(!record(s.aiAssessments)||!Object.values(s.aiAssessments).every(course.learning.validAssessment)))throw Error('Invalid saved AI assessment.');
      if(s.pilotListening!==undefined){
        const q=s.pilotListening;
        if(!s.lesson.connectedPilot||!q||!Array.isArray(q.failedDrafts)||q.failedDrafts.length>2||
          new Set(q.failedDrafts).size!==q.failedDrafts.length||q.failedDrafts.some(value=>!text(value,20000))||
          typeof q.helpOpen!=='boolean'||q.helpOpen&&q.failedDrafts.length!==2||
          q.helpedDraft!==undefined&&(typeof q.helpedDraft!=='string'||q.helpedDraft.length>20000))
          throw Error('Invalid saved listening clue.');
      }
      if(s.listeningGist!==undefined&&(!course.learning.validAssessment(s.listeningGist)||s.listeningGist.area!=='listening'||s.listeningGist.answers.length!==1||s.listeningGist.answers[0].key!=='listening-0'))throw Error('Invalid saved listening summary.');
      if(s.priorLearning!==undefined&&(!Array.isArray(s.priorLearning)||s.priorLearning.length>8||!s.priorLearning.every(c=>c&&['area','skill','focus','rule'].every(k=>text(c[k],900)))))throw Error('Invalid learning memory.');
      if(s.coachingHistory!==undefined&&(!Array.isArray(s.coachingHistory)||s.coachingHistory.length>20||!s.coachingHistory.every(c=>c&&text(c.area,100)&&text(c.at,100)&&(c.conclusion===undefined||course.learning.validBlockConclusion(c.conclusion))&&Array.isArray(c.answers)&&c.answers.length<=10&&c.answers.every(a=>a&&text(a.key,150)&&text(a.summary,1400)&&(a.conclusion===undefined||course.learning.validConclusion(a.conclusion))))))throw Error('Invalid coaching history.');
      if(s.mistakeLog!==undefined&&(!Array.isArray(s.mistakeLog)||s.mistakeLog.length>200||!s.mistakeLog.every(x=>x&&text(x.key,150)&&['original','replacement','explanation'].every(k=>text(x[k],1200))&&text(x.at,100))))throw Error('Invalid mistake history.');
      if(s.lastAnswerKey!==undefined&&(!text(s.lastAnswerKey,150)||!text(s.lastAnswerAt,100)))throw Error('Invalid last saved answer metadata.');
      if(s.blockSummaries!==undefined&&(!record(s.blockSummaries)||Object.keys(s.blockSummaries).length>8||!Object.values(s.blockSummaries).every(v=>v&&text(v.snapshot,200000)&&course.learning.validBlockConclusion(v.conclusion))))throw Error('Invalid section conclusions.');
      if(s.aiHints!==undefined&&(!Array.isArray(s.aiHints)||s.aiHints.length>50||!s.aiHints.every(h=>h&&['clarification','hint','nextStep'].every(k=>text(h[k])))))throw Error('Invalid saved hints.');
      if(s.proposedTranscripts!==undefined&&(!record(s.proposedTranscripts)||!Object.values(s.proposedTranscripts).every(t=>t&&text(t.text,12000))))throw Error('Invalid saved transcripts.');
      if(s.languageChecks!==undefined&&(!record(s.languageChecks)||!Object.entries(s.languageChecks).every(([key,r])=>/^(vocab-example|vocab-\d+|reading-\d+|listening-\d+|grammar-\d+|retell|monologue|turn-[0-2]|retry|writing|review-\d+)$/.test(key)&&course.learning.validReport(r))))throw new Error('Invalid saved language feedback.');
      for(const feedback of Object.values(s.feedback)){
        if(!feedback||!text(feedback.summary)||!Array.isArray(feedback.corrections)||!feedback.corrections.every(c=>c&&['original','improved','explanation'].every(k=>text(c[k])))||(feedback.strengths!==undefined&&(!Array.isArray(feedback.strengths)||!feedback.strengths.every(v=>text(v)))))throw new Error('Invalid answer feedback.');
        if(feedback.skills!==undefined&&feedback.skills!==null&&(!record(feedback.skills)||!Object.values(feedback.skills).every(v=>v===null||Number.isInteger(v)&&v>=0&&v<=4)))throw new Error('Invalid skill totals.');
      }
    };
    let migration=input.migration;
    if(migration?.manualAdvances!==undefined){
      if(!Array.isArray(migration.manualAdvances)||migration.manualAdvances.length>84)throw Error('Invalid manual course advances.');
      const upgrades=[],advances=[];
      for(const entry of migration.manualAdvances){
        // An older content upgrade put a snapshot of the same lesson in the manual-skip list.
        const lessonId=entry?.fromLessonId;
        const isUpgrade=entry?.lessonId===undefined&&typeof lessonId==='string'&&course.getLesson(lessonId)&&
          lessonId===entry.toLessonId&&entry.attempt?.lessonId===lessonId&&
          text(entry.reason,300)&&entry.reason.startsWith('Backup of ')&&text(entry.at,100)&&Number.isFinite(Date.parse(entry.at));
        (isUpgrade?upgrades:advances).push(entry);
      }
      if(new Set(advances.map(a=>a?.lessonId)).size!==advances.length)throw Error('Invalid manual course advances.');
      for(const a of advances){
        if(!a||!course.getLesson(a.lessonId)||a.reason!=='user-request'||!text(a.at,100)||!Number.isFinite(Date.parse(a.at))||a.attempt?.lessonId!==a.lessonId||!a.attempt.paused||a.attempt.status!=='active')throw Error('Invalid archived manual advance.');
        validSession(a.attempt);
      }
      if(upgrades.length){
        const existing=migration.lessonBackups??[];
        if(!Array.isArray(existing))throw Error('Invalid lesson backup archive.');
        migration={...migration,manualAdvances:advances,lessonBackups:[...existing,...upgrades]};
      }
    }
    input.sessions.forEach(validSession);if(input.activeSession)validSession(input.activeSession);
    if(new Set(input.sessions.map(s=>s.id)).size!==input.sessions.length)throw new Error('Duplicate session IDs.');
    for(const day of input.completedDays)if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Invalid date.');
    for(const [key,item] of Object.entries(input.reviews))if(!item||['__proto__','constructor','prototype'].includes(key)||item.id!==key||typeof item.id!=='string'||typeof item.prompt!=='string'||typeof item.answer!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(item.dueDay)||!/^\d{4}-\d{2}-\d{2}$/.test(item.lastDay)||!Number.isInteger(item.intervalIndex)||item.intervalIndex<0||item.intervalIndex>=INTERVALS.length)throw new Error('Invalid review queue.');
     const allowed=['calendarVersion','version','contentVersion','createdAt','activeSession','sessions','reviews','completedDays','xp','legacy','familiarWords','settings','migration','gradeJournal'];
     const result={};for(const key of allowed)if(input[key]!==undefined&&key!=='gradeJournal')result[key]=clone(input[key]);
     if(migration!==input.migration)result.migration=clone(migration);
     result.legacy=safeLegacy(result.legacy);
     result.gradeJournal=validGradeJournal(input.gradeJournal);
    if(!Array.isArray(result.familiarWords))result.familiarWords=[];
    if(!result.settings||typeof result.settings!=='object')result.settings={reminderTime:'19:00',reminderEnabled:false};
    if(!result.createdAt)result.createdAt=new Date().toISOString();
    return result;
  }
  return {Engine,STORAGE_KEY,INTERVALS,localDay,after,normal,defaultState,selectReviews,validateImport,validGradeJournal};
});
