import type {EnglishAttempt,EnglishLesson} from './types';

type AdaptableArea='vocabulary'|'reading'|'listening'|'grammar'|'speaking'|'writing';
type SavedParts=Partial<Pick<EnglishLesson,AdaptableArea|'connectedPilot'>>;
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
  changedAreas:AdaptableArea[];
  sameTask:boolean;
}
type FutureCard={question:string;instruction:string;context:string;requiredFacts?:string[];example?:string};
type FutureBlock={area:Exclude<AdaptableArea,'vocabulary'>;question:string;context:string;cards?:FutureCard[];dialogue?:{speaker:string;text:string}[]};
export interface AdaptationProposal {
  clarification:string;
  question:string;
  instruction:string;
  sameTask:boolean;
  future:FutureBlock[];
}

export function readAdaptationProposal(value:unknown):AdaptationProposal {
  const input=value as Partial<AdaptationProposal>|undefined;
  const text=(value:unknown,limit:number):value is string=>
    typeof value==='string'&&!!value.trim()&&value.length<=limit&&!/[<>]/.test(value);
  if(!input||!text(input.question,600)||!text(input.instruction,450)||!text(input.clarification,650)||typeof input.sameTask!=='boolean')
    throw Error('The explanation could not be applied to this task.');
  const future=input.future??[];
  const validCard=(card:FutureCard)=>card&&text(card.question,600)&&text(card.instruction,450)&&text(card.context,1500)&&
    (card.example===undefined||text(card.example,400))&&(card.requiredFacts===undefined||
      Array.isArray(card.requiredFacts)&&card.requiredFacts.length<=6&&card.requiredFacts.every(fact=>text(fact,450)));
  if(!Array.isArray(future)||future.length>5||new Set(future.map(item=>item?.area)).size!==future.length||
    future.some(item=>!item||!['reading','listening','grammar','speaking','writing'].includes(item.area)||!text(item.question,600)||!text(item.context,650)||
      (['reading','listening','grammar'].includes(item.area)&&(!Array.isArray(item.cards)||item.cards.length>10||!item.cards.every(validCard)))||
      (item.area==='listening'&&(!Array.isArray(item.dialogue)||item.dialogue.length>24||!item.dialogue.every(turn=>turn&&text(turn.speaker,65)&&text(turn.text,800))))))
    throw Error('The next tasks could not be kept consistent.');
  return {question:input.question.trim(),instruction:input.instruction.trim(),clarification:input.clarification.trim(),sameTask:input.sameTask,future};
}

export function canAdaptEnglishTask(area:string,key:string):area is AdaptableArea {
  return area==='vocabulary'&&/^vocab-\d$/.test(key)||['reading','listening','grammar'].includes(area)&&new RegExp('^'+area+'-\\d{1,2}$').test(key)||
    area==='writing'&&key==='writing'||area==='speaking'&&/^live-speaking-\d+$/.test(key);
}

export function asksToAdaptExercise(question:string) {
  return /(?:перепиши|переформулюй|зміни|спрости|rewrite|rephrase|simplify).{0,48}(?:умов|завдан|урок|приклад|вправ|case|task|exercise|question|example|lesson)/iu.test(question);
}

export function asksAboutExercise(question:string) {
  return /не розумію|не зрозумів|що означає|про що|чому|навіщо|поясни|уточни|don.t understand|what does.+mean|why|clarify|explain/i.test(question);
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
  if(area==='speaking')return !!attempt.liveSpeaking||Object.keys(attempt.answers).some(key=>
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
  const remember=(block:AdaptableArea)=>{
    if(changedAreas.includes(block))return;
    changedAreas.push(block);
    Object.assign(previous,{[block]:attempt.lesson[block]});
    if(block==='speaking')previous.connectedPilot=attempt.lesson.connectedPilot;
  };
  const apply=(block:'speaking'|'writing',question:string,context:string)=>{
    remember(block);
    if(block==='speaking'){
      if(lesson.connectedPilot)lesson.connectedPilot={...lesson.connectedPilot,opening:question,goal:question,facts:context};
      lesson.speaking.prompt=question;
      if(lesson.speaking.scenario)lesson.speaking.scenario={...lesson.speaking.scenario,context,task:question,pointsToCover:[question]};
    }else{
      lesson.writing.prompt=question;
      if(lesson.writing.brief)lesson.writing.brief={...lesson.writing.brief,situation:context,requirements:[]};
    }
  };
  if(area==='speaking'||area==='writing'){
    apply(area,proposal.question+' '+proposal.instruction,proposal.clarification);
  }else if(area==='vocabulary'){
    const index=Number(key.split('-')[1]),word=lesson.vocabulary[index];
    if(!word)throw Error('The selected word no longer exists.');
    remember(area);
    word.conceptPrompt=[proposal.question,proposal.instruction,proposal.clarification].join(' ');
  }else{
    const index=Number(key.split('-')[1]);
    const questions=area==='grammar'?lesson.grammar.exercises:lesson[area].questions;
    const selected=questions[index];
    if(!selected)throw Error('The selected task no longer exists.');
    remember(area);
    const question={...selected,openPrompt:proposal.question,instruction:proposal.instruction,hint:proposal.clarification};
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
    priorGist:structuredClone(attempt.listeningGist),priorSpeech:attempt.liveSpeaking?.currentQuestion};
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
