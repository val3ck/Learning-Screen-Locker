import type {Check,Day} from './types';
import type {Notebook} from './progress';
import {webById} from './web-index';

export type LunaContext={
  scope:string; title:string; task:string; details:string; draft:string; hint:string;
  query:string; notes:string; sources:string[];
  pins?:string[]; results?:string[]; selection?:{text:string;id:string};
};
export type LunaTurn={role:'user'|'assistant';text:string};
export type LunaRequest={question:string;context:LunaContext;history:LunaTurn[]};
export type LunaResponse={text:string;local:boolean};
type Field=Pick<LunaContext,'title'|'task'|'details'|'draft'|'hint'>;
type State={
  day:Day; book:Notebook; step:number; query:string; sources:string[];
  feedback?:string; field?:Field; rubric:number[];
};
const join=(lines:(string|undefined|false)[])=>lines.filter(Boolean).join('\n');
const options=(c?:Check)=>c?.choices?.length?'Варіанти на екрані — '+c.choices.join(' / '):'';

export function caseContext({day,book,step,query,sources,feedback,field,rubric}:State):LunaContext{
  const check=day.checks[step];
  const report=!check&&!field;
  const stage=field?.title||(check?'Крок '+(step+1):book.finished?'Завершена справа':'Висновок');
  const draft=field?field.draft:report?book.report:(book.answers[step]??[]).join('\n');
  return {
    scope:'case-'+day.id,title:day.title+' · '+stage,
    task:field?.task||check?.q||day.report?.prompt||'Звір добірку доказів з умовою справи.',
    details:join([day.brief,field?.details,!field&&options(check),!field&&feedback,
      report&&day.report&&'Критерії звіту — '+day.report.rubric.map((r,i)=>(rubric.includes(i)?'✓ ':'○ ')+r).join(' / '),
      'Пройдено кроків '+book.solved.length+' із '+day.checks.length+'. Польове завдання '+(book.field?.won?'готове':'в роботі')+'. Доказ із файлів '+(book.trace?.solved?'знайдено':'ще не знайдено')+'.']),
    hint:field?.hint||check?.hint||(report?'Звір для кожного твердження, де саме його підтверджено. Познач, чого джерела не доводять.':day.tip),
    query:field?'':query,draft,notes:book.notes,pins:book.pins,sources:field?[]:sources.filter(Boolean),
  };
}

export function reviewContext(current:{day:Day;card:Check;key:string}|undefined,response:string[],feedback?:string):LunaContext{
  return {scope:'review-'+(current?.key??'done'),title:'Повторення · '+(current?.day.title??'Підсумок'),
    task:current?.card.q??'Картки на сьогодні закінчилися.',details:join([options(current?.card),feedback]),
    draft:response.join('\n'),hint:current?.card.hint??'Можеш повернутися до справи.',query:'',notes:'',sources:[]};
}

// Local help is available when there is no connected provider. Never present it as a model answer.
export function localClue(c:LunaContext,question:string){
  const docs=[...new Set([...c.sources,...(c.pins??[])])].map(id=>webById.get(id)).filter(d=>!!d);
  const [a,b]=docs;
  if(c.selection&&(!b||!/зістав|порівн/i.test(question)))return 'Виділено «'+c.selection.text.slice(0,170)+'». Знайди, хто це стверджує, про яке місце йдеться та на яку дату. Зістав із питанням «'+c.task+'»';
  if(a&&b&&/зістав|порівн|джерел|доказ|різниц|супереч|збіг/i.test(question)){
    const ref=(s:typeof a)=>s.url.split('/')[0]+' ('+s.date+')';
    return 'Зістав '+ref(a)+' і '+ref(b)+'. '+(a.url===b.url?'Це дві редакції за однією адресою. Перевір, що додали пізніше.':a.url.split('/')[0]===b.url.split('/')[0]?'Видавець той самий. Перевір, чи є незалежне підтвердження.':'Перевір, чи збігаються місто, подія та період дії. Чи має кожен автор власні дані?');
  }
  if(c.query&&/пошук|запит|знайти|шукати/i.test(question))
    return 'У запиті «'+c.query.slice(0,120)+'» залиш один рідкісний орієнтир. Для точної фрази візьми її в лапки, для одного видавця додай site:назва.example. '+c.hint;
  return c.hint||c.task;
}
