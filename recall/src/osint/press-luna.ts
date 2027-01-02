import {claims,labels,type Board,type Subject} from './board';
import {documents} from './dossier';
import {missions} from './missions';
import {siteSelection} from './site-frame';
import type {View} from './case-browser';
import type {LunaContext} from './luna-context';
type BoardView={
  selected:string;tab:'file'|'archive'|'verdict'|'memo';decisions:Subject[];notice:string;query:string;
};

const brief='Канал «Гомін» натякає на витік схеми Т7. У Лиманську дві Марти Коваль. З’ясуй, хто малював схему, хто редагував підпис і чи є докази витоку.';
const lines=(...pieces:(string|undefined)[])=>pieces.filter(Boolean).join('\n');
function pins(b:Board){
  const links=b.pins.map(id=>{
    const title=documents.find(d=>d.id===id)!.title;
    return title+' → '+(b.links[id]?labels[b.links[id]]:'без нитки');
  });
  return 'Дошка гравця · '+links.join(' · ');
}

export function boardContext(b:Board,v:BoardView):LunaContext{
  const doc=v.tab==='file'&&b.pins.includes(v.selected)?documents.find(d=>d.id===v.selected):undefined;
  const tabs={file:'Доказ',archive:'Пошук',verdict:'Висновок',memo:'Записи'};
  const votes=v.tab==='verdict'&&!b.solved?v.decisions.map((choice,i)=>choice?claims[i]+' '+labels[choice]:'').filter(Boolean):[];
  return {
    scope:'press-board',title:'Дві Марти · '+tabs[v.tab],task:brief,
    details:lines(v.notice,doc?doc.title+' · '+doc.body:undefined,pins(b),b.solved?'Справу закрито.':''),
    sources:doc?[doc.id]:[],pins:[...b.pins],draft:votes.join('\n'),notes:b.notes,query:v.query,
    hint:v.tab==='archive'?'Візьми з картки незвичне написання або номер. Спробуй пошук у лапках і звір дати публікацій.':
      v.tab==='verdict'?'Знайди окремий доказ для кожного висновку. Чи справді джерело підтверджує саме цю дію людини?':
      'Зістав підпис на картці з назвою організації, датою й видом роботи. Самих ініціалів замало для зв’язку з портретом.',
  };
}

const steps:Record<string,string>={
  draft:'Подивись, яку саме дію обмежує план робіт. Звір з ним кожен фрагмент нового підпису.',
  poster:'Зістав позначки однієї й тієї самої зупинки на двох версіях схеми. Що означає кожне коло в легенді?',
  log:'Дата збереження сторінки та дата випуску можуть відрізнятися. Зістав номер випуску й код аркуша разом.',
  copy:'Зістав дослівні збіги у двох дописах. Потім звір дати й подивись, хто посилається на кого.',
  stamp:'Зістав код замовлення та деталь малюнка з відбитком. Що саме зробила людина, яка поставила підпис?',
};

// Read only the active workshop surface. The chat, local export paths, hidden
// stages and the other search hits are outside the allowed selectors.
export function workshopContext(b:Board,host:HTMLElement,view:View,focus:string,lab:string,earned?:string):LunaContext{
  const id=lab||focus,mission=missions[id];
  const text=(selector:string)=>host.querySelector<HTMLElement>(selector)?.innerText.trim().replace(/\s+/g,' ').slice(0,900);
  const comparing='area' in view&&view.area==='compare';
  const sources='page' in view?[view.page]:comparing?[...(b.compare??[])]:[];
  const query=host.querySelector<HTMLInputElement>('#press-q')?.value??view.query??'';
  const selection=siteSelection(host);
  const mode=lab?'Майстерня':'page' in view?'Джерело':text('.press-tabs [aria-pressed=true]')||'Пошук';
  const chosen=Array.from(host.querySelectorAll<HTMLElement>('[data-lab] [aria-pressed=true], [data-proof-slot]'),
    el=>el.innerText.trim()).filter(Boolean);
  const results=Array.from(host.querySelectorAll<HTMLElement>('.press-item[data-open]'),row=>row.dataset.open!);
  return {
    scope:mission?'press-'+id:'press-board',title:'Дві Марти · '+(mission?.title||mode),task:mission?.brief||brief,
    details:lines(mode,text('.work-advice'),text('.press-saved'),text('[role=alert]'),
      text('[data-meta]'),text('[data-lab]'),earned?text('.discovered'):undefined,
      view.query&&view.query!==query?'Запит у видачі «'+view.query+'»':'',text('.press-label'),pins(b)),
    sources,selection,pins:[...b.pins],results,draft:chosen.join(' · '),notes:b.notes,query,
    hint:earned?'Повернись на дошку. Перевір, яку роль людини підтверджує знайдений документ.':
      comparing?'Звір авторів і дати. Знайди спільну фразу й перевір, чи одне джерело цитує інше.':
      steps[id]||('page' in view?'Знайди видавця, дату й посилання на першоджерело. Яке твердження справді підтверджує цей матеріал?':
        'Почни з рідкісного слова чи коду на картці. Перевір місце, дату й видавця, перш ніж додати знахідку.'),
  };
}
