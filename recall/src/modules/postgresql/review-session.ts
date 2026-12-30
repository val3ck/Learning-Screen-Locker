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
