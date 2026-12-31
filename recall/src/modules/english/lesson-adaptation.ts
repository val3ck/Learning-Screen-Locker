import {editRequested} from '../../core/live-help';
import type {EnglishAttempt,EnglishLesson} from './types';

type AdaptableArea='review'|'vocabulary'|'reading'|'listening'|'grammar'|'speaking'|'writing';
type SavedParts=Partial<Pick<EnglishLesson,Exclude<AdaptableArea,'review'>|'connectedPilot'>>;
export interface LessonAdaptation {
  id:string;
  area:AdaptableArea;
  key:string;
  explanation:string;
  previous:SavedParts;
  priorText?:string;
  priorGrades?:Record<string,unknown>;
  priorScores?:Record<string,number>;
  priorVersions?:Record<string,string>;
  priorRevised?:EnglishAttempt['revisedGrades'];
  priorResults?:EnglishAttempt['results'];
  priorAttempt?:EnglishAttempt['attempts'][number];
  priorAttemptIndex?:number;
  priorGist?:unknown;
  priorSpeech?:string;
  priorReview?:EnglishAttempt['reviews'][number];
  changedAreas:AdaptableArea[];
  sameTask:boolean;
}
type FutureCard={question:string;instruction:string;context:string;requiredFacts?:string[];example?:string};
type FutureBlock={area:Exclude<AdaptableArea,'vocabulary'|'review'>;question:string;context:string;cards?:FutureCard[];dialogue?:{speaker:string;text:string}[]};
export interface AdaptationProposal {
  clarification:string;
  question:string;
  instruction:string;
  sameTask:boolean;
  requirements?:string[];
  future:FutureBlock[];
}

export function readAdaptationProposal(value:unknown):AdaptationProposal {
  const input=value as Partial<AdaptationProposal>|undefined;
  const text=(value:unknown,limit:number):value is string=>
    typeof value==='string'&&!!value.trim()&&value.length<=limit&&!/[<>]/.test(value);
  if(!input||!text(input.question,600)||!text(input.instruction,450)||!text(input.clarification,650)||typeof input.sameTask!=='boolean')
    throw Error('The explanation could not be applied to this task.');
  const required=input.requirements;
  if(required!==undefined&&(!Array.isArray(required)||!required.length||required.length>4||required.some(point=>!text(point,320))))
    throw Error('The task checklist could not be applied.');
  const future=input.future??[];
  const validCard=(card:FutureCard)=>card&&text(card.question,600)&&text(card.instruction,450)&&text(card.context,1500)&&
    (card.example===undefined||text(card.example,400))&&(card.requiredFacts===undefined||
      Array.isArray(card.requiredFacts)&&card.requiredFacts.length<=6&&card.requiredFacts.every(fact=>text(fact,450)));
  if(!Array.isArray(future)||future.length>5||new Set(future.map(item=>item?.area)).size!==future.length||
    future.some(item=>!item||!['reading','listening','grammar','speaking','writing'].includes(item.area)||!text(item.question,600)||!text(item.context,650)||
      (['reading','listening','grammar'].includes(item.area)&&(!Array.isArray(item.cards)||item.cards.length>10||!item.cards.every(validCard)))||
      (item.area==='listening'&&(!Array.isArray(item.dialogue)||item.dialogue.length>24||!item.dialogue.every(turn=>turn&&text(turn.speaker,65)&&text(turn.text,800))))))
    throw Error('The next tasks could not be kept consistent.');
  return {question:input.question.trim(),instruction:input.instruction.trim(),clarification:input.clarification.trim(),sameTask:input.sameTask,...(required?{requirements:required.map(point=>point.trim())}:{}),future};
}

export function canAdaptEnglishTask(area:string,key:string):area is AdaptableArea {
  return area==='review'&&/^review-\d{1,2}$/.test(key)||area==='vocabulary'&&/^vocab-\d$/.test(key)||['reading','listening','grammar'].includes(area)&&new RegExp('^'+area+'-\\d{1,2}$').test(key)||
    area==='writing'&&key==='writing'||area==='speaking'&&/^live-speaking-\d+$/.test(key);
}

// A short command should work immediately, even offline. Requests with extra
// instructions use the model. Both paths write the same versioned task object.
export function guidedWriting(lesson:EnglishLesson):AdaptationProposal|undefined{
  const brief=lesson.writing.brief;
  if(!brief||brief.version!==2||brief.requirements.length<2||brief.requirements.length>3)return;
  const question='Write to '+brief.recipient+'. One short sentence for each point below is enough.';
  if(lesson.writing.prompt===question)return;
  return {question,instruction:brief.requirements.join(' '),requirements:[...brief.requirements],
    clarification:brief.situation,sameTask:true,future:[]};
}
export function simpleRewrite(request:string){
  const text=request.trim().toLowerCase();
  return /^(?:переформулюй умову цієї вправи, збережи навчальну мету\. )?(?:(?:будь ласка|давай|можеш|можна|прошу|луну|будь ласка|можете|можно|пожалуйста|please|can you|could you)[ ,]+)*(?:відредагуй|поміняй|поміняти|зміни|змінити|перероби|перепиши|переформулюй|спрости|уточни|перефразуй|поменяй|измени|перепиши|change|rewrite|simplify|edit|rephrase)\s+(?:(?:цю|це|саму|сам|цей|the|this|current)\s+)?(?:промп?т|умову|завдання|вправу|условие|задание|task|prompt|question|exercise)(?:[, ]+(?:будь ласка|please))?[.!?]*$/iu.test(text);
}

// A bounded change for a common request. Keep the case, required form and length intact.
export function allowOptionalReason(card:EnglishLesson['grammar']['exercises'][number],request:string,priorQuestions:string[]):AdaptationProposal|undefined{
  // Resolve a short follow-up against the preceding question, without carrying a prior request into an unrelated edit.
  const followUp=simpleRewrite(request)||/^(?:зміни|поміняй) критерії(?: оцінювання)?[.!?]*$/iu.test(request.trim());
  const details=followUp?[...priorQuestions.slice(-1),request].join(' '):request;
  if(!/(?:причин|припущ|гіпотез|тому[ -]?що|чому|because|reason|hypothes|speculat)/iu.test(details)||
    !/(?:дода(?:ти|й)|дозвол|видум|вигад|хочу.{0,30}(?:напис|спробув)|можна|припущ|allow|let me|optional|may I)/iu.test(details)||
    /(?:вимаг|обов[’'ʼ]?язков|заборон|прибери|вилучи|не (?:хочу|дозвол|треба)|require|must|forbid|remove)/iu.test(request))return;
  const rule='A possible reason is optional. If you add one, use a word like “perhaps”, “maybe” or “might” to show it is a guess.';
  if(card.gradingCriteria?.includes(rule))throw Error('Це правило вже діє. Можеш додати припущення або залишити тільки факт.');
  if((card.gradingCriteria?.length??0)>=4)return;
  return {question:card.openPrompt||card.prompt,instruction:card.instruction||'Use the case and the required form.',
    clarification:'Keep the facts of the case separate from your guess.',requirements:[...(card.gradingCriteria??[]),rule],sameTask:true,future:[]};
}

export function asksToAdaptExercise(question:string) {
  return editRequested(question);
}

export function asksAboutExercise(question:string) {
  return /не розумію|непонят|незрозуміл|неточн|нечітк|неясн|неконкрет|бракує даних|unclear|too vague|не зрозумів|що означає|про що|чому|навіщо|поясни|уточни|don.t understand|what does.+mean|why|clarify|explain/i.test(question);
}

export function clarificationTopic(question:string){
  if(/(?:phone|contact (?:number|detail)|номер|телефон|контактн)/iu.test(question))return 'contact';
  if(/(?:when|daytime|late pickup|коли|вдень|вечір|самовивіз)/iu.test(question))return 'timing';
  if(/(?:word|mean|phrase|означає|термін|переклади|слово)/iu.test(question)){
    const term=question.match(/["“‘']([^"”’']{1,45})["”’']/u)?.[1]?.toLowerCase();
    return term?'word:'+term:'meaning';
  }
  if(/(?:how long|how many words|sentence|формат|скільки слів|реченн)/iu.test(question))return 'format';
  return 'task';
}

function started(attempt:EnglishAttempt,area:FutureBlock['area']){
  if((attempt.aiAssessments as Record<string,unknown>|undefined)?.[area])return true;
  if(area==='speaking')return !!attempt.liveSpeaking||!!attempt.completedSpeaking||Object.keys(attempt.answers).some(key=>
    /^(?:monologue|retry|live-speaking-|turn-)/.test(key)&&attempt.answers[key].trim());
  if(area==='writing')return !!attempt.answers.writing?.trim();
  if(area==='listening'&&(attempt.listens||attempt.listeningUnavailable||attempt.listeningGist))return true;
  return Object.keys(attempt.answers).some(key=>key.startsWith(area+'-')&&attempt.answers[key].trim());
}

export function adaptEnglishExercise(attempt:EnglishAttempt,area:AdaptableArea,key:string,id:string,proposal:AdaptationProposal,retention=5) {
  if(attempt.lesson.blocks[attempt.blockIndex]?.id!==area||!canAdaptEnglishTask(area,key))throw Error('The active task changed.');
  const lesson=structuredClone(attempt.lesson);
  const previous:SavedParts={};
  const changedAreas:AdaptableArea[]=[];
  const remember=(block:Exclude<AdaptableArea,'review'>)=>{
    if(changedAreas.includes(block))return;
    changedAreas.push(block);
    Object.assign(previous,{[block]:attempt.lesson[block]});
    if(block==='speaking')previous.connectedPilot=attempt.lesson.connectedPilot;
  };
  const apply=(block:'speaking'|'writing',question:string,context:string,instruction?:string,points?:string[])=>{
    remember(block);
    if(block==='speaking'){
      if(lesson.connectedPilot)lesson.connectedPilot={...lesson.connectedPilot,opening:question,goal:question,facts:context};
      lesson.speaking.prompt=question;
      if(lesson.speaking.scenario)lesson.speaking.scenario={...lesson.speaking.scenario,context,task:question,pointsToCover:[question]};
    }else{
      const steps=points?.length?[...points]:[instruction||question];
      lesson.writing.prompt=points?.length&&instruction&&instruction!==steps.join(' ')&&!question.includes(instruction)?question+' '+instruction:question;
      lesson.writing.checklist=[...steps];
      lesson.writing.brief={version:2,layerTitle:'What happened',format:'short work message',
        recipient:lesson.writing.brief?.recipient??'your colleague',
        purpose:'Use the facts in this card.',situation:context,requirements:steps};
    }
  };
  let priorReview:EnglishAttempt['reviews'][number]|undefined;
  const reviewIndex=Number(key.split('-')[1]);
  if(area==='review'){
    priorReview=attempt.reviews[reviewIndex];
    if(!priorReview)throw Error('That review card is no longer available.');
    changedAreas.push(area);
  }else if(area==='writing'){
    apply(area,proposal.question,proposal.clarification,proposal.instruction,proposal.requirements);
  }else if(area==='speaking'){
    apply(area,proposal.question+' '+proposal.instruction,proposal.clarification);
  }else if(area==='vocabulary'){
    const index=Number(key.split('-')[1]),word=lesson.vocabulary[index];
    if(!word)throw Error('The selected word no longer exists.');
    remember(area);
    word.conceptPrompt=[proposal.question,proposal.instruction].join(' ');
    word.idea=proposal.clarification;
  }else{
    const index=Number(key.split('-')[1]);
    const questions=area==='grammar'?lesson.grammar.exercises:lesson[area].questions;
    const selected=questions[index];
    if(!selected)throw Error('The selected task no longer exists.');
    remember(area);
    const question={...selected,openPrompt:proposal.question,instruction:proposal.instruction,hint:proposal.clarification};
    if(area==='grammar'&&proposal.requirements)question.gradingCriteria=[...proposal.requirements];
    questions[index]=question;
  }
  for(const next of proposal.future){
    const index=lesson.blocks.findIndex(block=>block.id===next.area);
    if(index<=attempt.blockIndex||started(attempt,next.area))continue;
    if(next.area==='speaking'||next.area==='writing'){
      apply(next.area,next.question,next.context);
      continue;
    }
    const block=next.area;
    const questions=block==='grammar'?lesson.grammar.exercises:lesson[block].questions;
    const cards=next.cards!;
    if(cards.length!==questions.length)throw Error('The adapted block is missing cards.');
    if(block==='reading'&&(!lesson.reading.steps||lesson.reading.steps.length!==cards.length))throw Error('The adapted reading needs its own excerpts.');
    if(block==='listening'&&next.dialogue!.length!==lesson.listening.dialogue.length)throw Error('The adapted listening needs matching audio and questions.');
    remember(block);
    questions.forEach((current,i)=>{
      const card=cards[i];
      questions[i]={...current,openPrompt:card.question,instruction:card.instruction,hint:card.context,
        ...(card.example?{example:card.example}:{}),...(block==='listening'?{requiredFacts:card.requiredFacts??[]}:{}),
      };
    });
    if(block==='grammar')lesson.grammar.context=next.context;
    if(block==='reading'){
      lesson.reading.steps=lesson.reading.steps!.map(step=>({...step,text:cards[step.questionIndex].context,
        requiredFacts:cards[step.questionIndex].requiredFacts??[],glossary:[]}));
      lesson.reading.text=lesson.reading.steps.map(step=>step.text).join('\n\n');
    }
    if(block==='listening'){
      lesson.listening.context=next.context;
      lesson.listening.dialogue=next.dialogue!;
      lesson.listening.catchWords=lesson.listening.catchWords?.filter(word=>
        lesson.listening.dialogue.some(turn=>turn.text.includes(word.quote)));
    }
  }
  const saved = <T>(source:unknown)=>Object.fromEntries(changedAreas.flatMap(block=>{
    const value=(source as Record<string,T>|undefined)?.[block];
    return value===undefined?[]:[[block,structuredClone(value)]];
  })) as Record<string,T>;
  const priorAttemptIndex=(attempt.attempts??[]).reduce((n,t,i)=>t.key===key&&t.scope==='ai'&&t.answer===attempt.answers[key]?i:n,-1);
  const adaptation:LessonAdaptation={id,area,key,previous,explanation:proposal.clarification,changedAreas,sameTask:proposal.sameTask,
    priorText:attempt.answers[key],priorGrades:saved(attempt.aiAssessments),priorScores:saved<number>(attempt.aiLastScores),
    priorVersions:saved<string>(attempt.taskRevisions),priorRevised:structuredClone(attempt.revisedGrades??{}),
    priorResults:structuredClone(attempt.results??{}),priorAttemptIndex,
    priorAttempt:structuredClone(attempt.attempts?.[priorAttemptIndex]),
    priorReview,priorGist:structuredClone(attempt.listeningGist),priorSpeech:attempt.liveSpeaking?.currentQuestion};
  if(priorReview){
    const revised={...priorReview,prompt:proposal.question,context:proposal.clarification,instruction:proposal.instruction};
    attempt.reviews[reviewIndex]=revised;
  }
  attempt.lesson=lesson;
  const state=attempt.lessonAdaptations??=[];
  state.push(adaptation);
  if(state.length>retention)state.splice(0,state.length-retention);
  const versions=attempt.taskRevisions??={};
  for(const key of changedAreas)versions[key]=id;
  if(area==='listening'&&key!=='listening-0'&&attempt.listeningGist){
    attempt.listeningGist={...attempt.listeningGist,taskRevision:id};
  }
  if(area==='speaking'&&attempt.liveSpeaking){
    const speech=attempt.liveSpeaking;
    speech.currentQuestion=proposal.question.slice(0,440);
    if(speech.status!=='ready'&&speech.status!=='wrapped'){
      speech.messages=[...speech.messages,{role:'assistant' as const,text:(proposal.clarification+' '+proposal.question).slice(0,440)}].slice(-20);
    }
  }
  return adaptation;
}

export function rollbackEnglishExercise(attempt:EnglishAttempt,revisionId:string){
  const change=attempt.lessonAdaptations?.at(-1);
  if(!change)throw Error('There is no changed task to restore.');
  attempt.lesson={...attempt.lesson,...change.previous};
  if(change.priorReview)attempt.reviews[Number(change.key.split('-')[1])]=change.priorReview;
  attempt.lessonAdaptations!.pop();
  const versions=attempt.taskRevisions??={};
  for(const area of change.changedAreas){
    versions[area]=revisionId;
    if(!change.priorGrades)continue;
    const grades=(attempt.aiAssessments??={}) as Record<string,any>;
    const scores=(attempt.aiLastScores??={}) as Record<string,number>;
    const prior=change.priorGrades[area];
    if(prior&&typeof prior==='object')grades[area]={...prior,taskRevision:revisionId};
    else delete grades[area];
    if(change.priorScores?.[area]!==undefined)scores[area]=change.priorScores[area];
    else delete scores[area];
    if(area==='listening')attempt.listeningGist=change.priorGist?{...change.priorGist,taskRevision:revisionId}:undefined;
    const prev=attempt.lessonAdaptations?.slice().reverse().find(v=>v.id===change.priorVersions?.[area]);
    if(prev)prev.id=revisionId;
  }
  const same=attempt.answers[change.key]===change.priorText;
  if(change.priorRevised){
    const prior=change.priorRevised[change.key];
    if(same&&prior)(attempt.revisedGrades??={})[change.key]={...prior,revision:revisionId};
    else if(attempt.revisedGrades)delete attempt.revisedGrades[change.key];
  }
  if(change.priorResults){
    if(same&&change.priorResults[change.key])attempt.results[change.key]=change.priorResults[change.key];
    else delete attempt.results[change.key];
    const i=change.priorAttemptIndex??-1;
    if(change.priorAttempt&&attempt.attempts[i]?.key===change.key)attempt.attempts[i]=change.priorAttempt;
  }
  if(change.changedAreas.includes('speaking')&&attempt.liveSpeaking){
    attempt.liveSpeaking.currentQuestion=change.priorSpeech??(attempt.lesson.connectedPilot?.opening||attempt.lesson.speaking.prompt).slice(0,440);
  }
}
