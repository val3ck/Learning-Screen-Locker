import {rankedDifficulties} from '../../core/adaptive-practice';
import {englishDifficulty} from '../../core/difficulty';
import {getLesson} from './vendor/course';
import {openReview,reviewIdentity} from './vendor/learning';
import type {EnglishAttempt,EnglishCourseState,EnglishLesson,EnglishReview} from './types';

type Review=EnglishReview & {
  lessonId?:string;sourceKey?:string;pilotTransfer?:boolean;reviewSourceIds?:string[];
  contextLabel?:string;focusSkill?:string;
};

// Use the original course material, never the journal's submitted text, private
// feedback, or a model-generated rewrite of the task.
function practiceCard(lesson:EnglishLesson,area:string,key:string):Review|undefined {
  const build=(index:number,prompt:string,context:string,instruction:string,goal:string)=>{
    if(!prompt||!context||!goal)return;
    return openReview({id:`focus-${lesson.number}-${area}-${index}`,kind:'coaching',
      prompt,context,instruction,answer:goal,explanation:instruction});
  };
  if(area==='vocabulary'){
    const number=Number(key.split('-').at(-1));
    const word=lesson.vocabulary[number];
    if(word)return build(number,'Use “'+word.en+'” in a new sentence about your own project.',
      word.definition||word.uk,'Describe a specific situation in one sentence.','Use '+word.en+' naturally.');
  }
  if(area==='grammar'){
    const i=lesson.grammar.exercises.findIndex((q,index)=>q.id===key||'grammar-'+index===key);
    const q=lesson.grammar.exercises[i];
    if(q?.openPrompt&&q.targetForm&&lesson.grammar.context)return build(i,q.openPrompt,lesson.grammar.context,
      [q.instruction,q.targetForm].filter(Boolean).join(' '),q.targetForm);
  }
  if(area==='reading'){
    const step=lesson.reading.steps?.find(s=>s.id===key||s.questionId===key||s.answerKey===key);
    if(step)return build(step.questionIndex,'Explain the main point of this excerpt to a teammate.',
      step.text,'Write one or two sentences in your own words.',step.requiredFacts?.join(' ')||'Convey the main point accurately.');
  }
  if(area==='listening'){
    const i=lesson.listening.questions.findIndex((q,index)=>q.id===key||'listening-'+index===key);
    const q=lesson.listening.questions[i];
    if(q?.requiredFacts?.length)return build(i,q.openPrompt||q.prompt,
      lesson.listening.dialogue.map(turn=>turn.speaker+': '+turn.text).join('\n'),
      'Use the transcript to give a short answer in your own words.',q.requiredFacts.join(' '));
  }
  if(area==='writing'&&lesson.writing.brief?.requirements.length){
    const {situation,requirements}=lesson.writing.brief;
    return build(0,lesson.writing.prompt,situation,requirements.join(' '),requirements.join(' '));
  }
  if(area==='speaking'&&lesson.speaking.scenario){
    return build(0,lesson.speaking.prompt,lesson.speaking.scenario.context,
      'Write what you would say in one or two sentences.',lesson.speaking.scenario.task);
  }
}

// This runs once before the first answer. Retain the required transfer and the
// engine's due dates. A new targeted task joins normal spaced review on completion.
export function personalizeReview(course:EnglishCourseState,attempt:EnglishAttempt,difficulty=englishDifficulty(course.gradeJournal?.entries??[])){
  if(attempt.lesson.productionMode!=='ai-opinion-v1'||Object.keys(attempt.answers).length||attempt.attempts.length)return;
  const ranked=rankedDifficulties(difficulty);
  if(!ranked.length)return;
  const cards:Review[]=attempt.reviews;
  const transfers=cards.filter(r=>r.pilotTransfer);
  const slots=cards.filter(r=>!r.pilotTransfer);
  const focused:Review[]=[];
  const skills=new Set<string>();
  const covered=new Set(cards.map(reviewIdentity));
  const saved:Review[]=Object.values(course.reviews);
  const limit=Math.min(8,Math.max(cards.length,transfers.length+1));
  for(const row of ranked){
    if(focused.length>=2||transfers.length+focused.length>=limit)break;
    const [lessonId,area,key]=row.taskId.split(':');
    if(skills.has(area)||!key)continue;
    const lesson=getLesson(lessonId) as EnglishLesson|null;
    if(!lesson)continue;
    const fromReview=area==='review'&&/^review-\d+$/.test(key)
      ? course.sessions.find(s=>s.lessonId===lessonId)?.reviews[Number(key.slice(7))]?.id : key;
    const questions=area==='grammar'?lesson.grammar.exercises:area==='listening'?lesson.listening.questions:[];
    const index=questions.findIndex(q=>q.id===key);
    const sourceKey=index>=0?area+'-'+index:lesson.reading.steps?.find(s=>s.id===key)?.answerKey??key;
    const related=(r:Review)=>{
      if(r.pilotTransfer)return false;
      if(area==='review')return r.id===fromReview||!!fromReview&&!!r.reviewSourceIds?.includes(fromReview);
      if(area==='grammar'&&sourceKey.startsWith('grammar-')&&r.id==='grammar-'+lessonId+'-'+sourceKey.slice(8))return true;
      return r.lessonId===lessonId&&r.sourceKey===sourceKey;
    };
    const due=slots.find(r=>related(r)&&(!r.independent||r.unresolved));
    let card:Review|undefined=due;
    if(!card){
      // Don't pull a previously mastered card ahead of its scheduled date.
      if(saved.some(r=>related(r)&&!r.unresolved))continue;
      const fresh=practiceCard(lesson,area,key);
      if(!fresh||course.reviews[fresh.id]||covered.has(reviewIdentity(fresh)))continue;
      card=fresh;
    }
    skills.add(area);
    focused.push({...card,focusSkill:area});
    covered.add(reviewIdentity(card));
    if(due)slots.splice(slots.indexOf(due),1);
  }
  if(focused.length)attempt.reviews=[...transfers,...focused,...slots].slice(0,limit);
}
