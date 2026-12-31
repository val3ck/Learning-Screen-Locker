import type {ModuleState,SessionRecord,Task} from '../../core/contracts';
import {reviewBrief} from './review-brief';
import type {SQLPayload} from './types';
import {alignBusinessName} from './ai-task-text';

export function prepareReview(task:Task, mode:SessionRecord['mode'], history:ModuleState['history']):Task {
  if(mode==='demo'||task.moduleId!=='postgresql'||task.learning||task.review)return task;
  const topic=task.templateId.split(':')[0];
  const stats=history[topic];
  const completed=stats ? stats.independent+stats.assisted : 0;
  if(!(completed>10))return task;
  const brief=reviewBrief(task);
  return brief ? {...task,review:{completed,brief}} : task;
}

export function requirements(session:SessionRecord,task:Task){
  return session.attempts.filter(a=>a.taskId===task.id&&a.clarification);
}

export function visibleBrief(task:Task) {
  return task.wording||task.review?.brief||task.brief;
}

export function sharedBrief(session:SessionRecord,task:Task){
  return [visibleBrief(task),...requirements(session,task).map(a=>a.clarification)].join('\n');
}

// Edits are presentation-only. Keep the reference, schema and original detailed specification intact.
export function wordingParts(task:Task) {
  const text=visibleBrief(task);
  const split=task.review ? -1 : text.indexOf('\n\n');
  return split<0 ? {intro:text,rest:''} : {intro:text.slice(0,split),rest:text.slice(split)};
}
const quotedChange = /["«“„']([^"»“”]{1,220}?)["»“”']\s*(?:на|→|->|to|with|замість)\s*["«“„']([^"»“”]{1,220}?)["»“”']/iu;

// Only a request to edit the lesson can pin an example. A follow-up such
// as “поміняй це у вправі” refers to the immediately preceding exchange.
export function learningExampleEdit(question:string,history:readonly {role:'user'|'assistant';text:string}[]=[]):boolean|undefined {
  if(quotedChange.test(question)||/(?:не\s+(?:треба\s+)?(?:змін|міня|дода|встав|видал|приб|хов)|do not|don't|у мій запит|в мій запит|у чат|в чат)/iu.test(question))return;
  if(/(?:як|как|how (?:do i|to))\s+(?:додати|добавить|змінити|прибрати|add|remove)/iu.test(question))return;
  const example=/(?:^|[^\p{L}])(?:приклад(?!н)|зразок|пример|example)/iu;
  const lesson=/(?:вправ|завдан|умов|пояснен|навчальн|уро[кц]|карт[цк]|текст|опис|lesson|exercise|explanation)/iu;
  const insert=/(?:^|[^\p{L}])(?:додай|додати|добав|встав|впиши|прикріпи|допиши|add|include|pin)(?!\p{L})/iu;
  const edit=/(?:зміни|змінити|поміняй|поміняти|перепиши|відредаг|онови|застосуй|внеси|зроби|change|edit|update|apply)/iu;
  if(example.test(question)){
    if(/(?:прибери|видали|сховай|забери|remove|hide)/iu.test(question))return false;
    if(insert.test(question)||lesson.test(question)&&edit.test(question))return true;
    return;
  }
  if(!lesson.test(question)||!(edit.test(question)||insert.test(question))||!/(?:^|[^\p{L}])(?:це|так|його|цей|сюди|it|this|that)(?!\p{L})/iu.test(question))return;
  const previous=history.at(-1);
  const request=previous?.role==='assistant'?history.at(-2):previous;
  if(example.test(request?.text??'')||example.test(previous?.text??''))return true;
}

export function wantsWordingEdit(question:string) {
  if(/(?:не\s+(?:треба\s+)?(?:змін|міня|редаг|замін|виправ|перепис|переформул)|do not (?:edit|rewrite|replace))/iu.test(question))return false;
  if(!/(?:переформул|перепиш|перепис|уточни|виправ|відредаг|редагу|поміня|змін|замін|спрости|поправ|rewrite|replace|rephrase)/iu.test(question))return false;
  // A learner can ask how to change a WHERE condition in their query.
  // Only an explicit request about the assignment can override that signal.
  if(/(?:текст\s+(?:умов|вправ|завдан)|умов\p{L}*\s+(?:завдан|вправ|задач)|формулюван|постановк|(^|\s)тз(?!\p{L})|бриф|промпт|brief|task)/iu.test(question))return true;
  if(/\b(?:sql|where|having|select|join|order by|group by|limit|case|filter)\b|запит(?:і|у|ом)?(?!\p{L})|код(?:і|у)?(?!\p{L})/iu.test(question))return false;
  return quotedChange.test(question)||/(?:умов|завдан|текст|опис|задач|вправ)/iu.test(question);
}

export function replacePhrase(task:Task,question:string) {
  const match=question.match(quotedChange);
  if(!match)return null;
  const {intro,rest}=wordingParts(task);
  const [,from,to]=match;
  if(!intro.includes(from)) {
    // Old sessions may already have been normalized on load.
    const aligned=alignBusinessName(from,(task.payload as SQLPayload)?.domainId);
    if(aligned===to&&intro.includes(to))return {answer:'В умові вже написано «'+to+'».'};
    return {answer:'Не знайшла «'+from+'» у вступі до цієї вправи. Виділи точний фрагмент умови для заміни.'};
  }
  const wording=intro.replace(from,()=>to)+rest;
  return {answer:'В умові тепер «'+to+'». Критерії перевірки збережено.',wording};
}
