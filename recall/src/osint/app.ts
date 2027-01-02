import './style.css';
import './sites.css';
import {mountSites,siteSelection} from './site-frame';
import {closeTrace,traceDialog} from './trace-dialog';
import type {TraceBook} from './traces';
let briefings:TraceBook;
import {fieldBoard,startTool,closeTool} from './field';
import {playBoard,getPressLunaContext} from './game';
import {caseContext,reviewContext,type LunaContext} from './luna-context';
import {mountLuna} from './luna';
import {getFieldLunaContext} from './field-luna';
import {days} from './catalog';
import {illustrations} from './illustrations';
import {evaluate} from './search';
import type {Day,Check} from './types';
import {webSources,webById} from './web-index';
import {esc,icon,num,banner,library,paperCopy,type SearchView} from './ui';
import {notebook,dueCards,finish,recordReview,type OsintApi,type Progress,type Notebook} from './progress';

declare global {interface Window {osint:OsintApi}}
const api=window.osint;
const root=document.getElementById('app')!;
let playing=false, stopBoard:(()=>void)|undefined;
let progress:Progress, d:Day, n:Notebook, step=0;
let source='',compare='',query='',searchDraft='',trail:string[]=[];
let hint=false,feedback:{ok:boolean;message:string}|undefined;
const view:SearchView={origin:'search'};
let notesOpen=false,helpOpen=false,attested:number[]=[],mentor='',pending=false;
let reviewing=false,queue:ReturnType<typeof dueCards>=[],card=0,response:string[]=[];
let toastTimer:number,saves=0;
let luna:ReturnType<typeof mountLuna>;
function currentContext():LunaContext{
  if(playing){
    const game=getPressLunaContext();
    if(game)return game;
  }
  if(reviewing)return reviewContext(queue[card],response,feedback?.message);
  const field=getFieldLunaContext();
  const c=caseContext({day:d,book:n,step,query:searchDraft,sources:[source,compare,view.pairing?.source??''],
    field,rubric:attested,feedback:feedback?.message||(n.solved.includes(step)?d.checks[step]?.why:'')});
  if(!field){
    const library=root.querySelector('.library');
    if(library){
      c.results=Array.from(library.querySelectorAll<HTMLElement>('.result[data-source]'),el=>el.dataset.source!);
      c.selection=siteSelection(library);
    }
  }
  return c;
}
function toast(text:string,sticky=false){
  const el=document.getElementById('status')!;
  el.textContent=text;
  clearTimeout(toastTimer);
  if(!sticky)toastTimer=window.setTimeout(()=>{el.textContent='';},3500);
}
function save(later=false){
  const id=++saves;
  void api.save(progress,later).catch(()=>{if(id===saves)toast('Не вдалося зберегти записи. Перевір вільне місце та повтори дію.',true);});
}
window.addEventListener('pagehide',()=>save());
function selectDay(id:number){
  playing=false;
  d=days.find(day=>day.id===id)??days[0];
  progress.active=d.id;
  n=progress.cases[d.id]??=notebook();
  step=d.checks.findIndex((_,i)=>!n.solved.includes(i));
  if(step<0)step=d.checks.length;
  source=compare=query=searchDraft=mentor='';
  trail=[];attested=[];view.origin='search';view.page=1;view.order='rank';view.pairing=undefined;helpOpen=notesOpen=reviewing=hint=false;feedback=undefined;
  if(d.checks[step]?.query)searchDraft=query=n.answers[step]?.[0]??'';
}
function viewDay(id:number){
  selectDay(id);save();render();window.scrollTo(0,0);
}
function startReview(){
  playing=false;
  queue=dueCards(progress,days);card=0;response=[];feedback=undefined;hint=false;reviewing=true;
  render();window.scrollTo(0,0);
}
const groups:Record<number,string>={1:'Основи й пошук',5:'Історія змін',9:'Медіа й карти',13:'Аналіз і звіт'};
function navigation(){
  const done=days.filter(day=>progress.cases[day.id]?.finished).length;
  const boardButton=`<button class="board-access" data-act="play">${icon('pin')} Гра · Дві Марти${progress.board?.solved?' ✓':''}</button>`;
  if(playing)return `<header><button class="brand" data-act="return">${icon('map')} OSINT Path</button><span class="product">Recall <b> / </b> Детективна гра</span>
    <button class="review" data-act="return">${icon('back')} До курсу</button></header>`;
  return `<header><button class="brand" data-act="case">${icon('map')} OSINT Path</button>
    <span class="product">Recall <b> / </b> Лабораторія верифікації</span>
    ${boardButton}<button class="review" data-act="review">${icon('clock')} Повторити <b>${dueCards(progress,days).length}</b></button>
    <button class="menu" data-act="menu">Усі справи</button></header>
    <nav><div class="navtitle"><div class="row"><strong>Справи</strong><span>${done} / ${days.length}</span></div>
    <progress max="${days.length}" value="${done}"></progress></div>
    ${boardButton}${days.map(x=>`${groups[x.id]?`<div class="group">${groups[x.id]}</div>`:''}
      <button class="day" data-day="${x.id}" aria-current="${x===d&&!reviewing?'step':'false'}"><span>${progress.cases[x.id]?.finished?icon('ok'):num(x.id)}</span>${esc(x.title)}</button>`).join('')}</nav>`;
}
function controls(c:Check,values:string[],readOnly:boolean){
  const many=c.choices&&c.answers.length>1;
  const disabled=readOnly?'disabled':'';
  return `<h3>${esc(c.q)}</h3>
    ${c.choices?`<small>${many?'Обери всі правильні варіанти':'Обери один варіант'}</small>
      <div class="choices">${c.choices.map((v,i)=>`<label><input id="option-${i}" type="${many?'checkbox':'radio'}" name="option" value="${esc(v)}" ${values.includes(v)?'checked':''} ${disabled}><span>${esc(v)}</span></label>`).join('')}</div>`:
    c.query?`<p class="muted">Введи запит у «Слід». Перевірка врахує результати з усіх сайтів, зокрема на наступних сторінках.</p>
      ${readOnly?`<code>${esc(values[0]??'')}</code>`:''}`:
    `<input id="reply" maxlength="1000" aria-label="Твоя відповідь" placeholder="Твоя відповідь" value="${esc(values[0]??'')}" ${disabled}>`}
    ${readOnly?'':`<div class="tools"><button class="primary" data-act="check">${c.query?'Перевірити запит':'Перевірити'}</button>
      <button class="link" data-act="hint">${hint?'Сховати підказку':'Підказка'}</button></div>${hint?`<aside>${esc(c.hint)}</aside>`:''}`}
    ${feedback?`<p role="status" class="${feedback.ok?'pass':'alert'}">${esc(feedback.message)}</p>`:readOnly?`<p class="pass">${esc(c.why)}</p>`:''}
    ${readOnly?`<button class="primary" data-act="next">Далі ${icon('arrow')}</button>`:''}`;
}
function report(){
  const r=d.report;
  if(n.finished)return `<div class="complete">${icon('ok')}<h3>Справу закрито</h3><p>Зібрано доказів — ${n.pins.length}. Перевірок пройдено — ${n.solved.length}.</p>
    ${n.report?`<p class="plain">${esc(n.report)}</p>`:''}
    <button class="primary" data-day="${days.find(x=>x.id>d.id&&!progress.cases[x.id]?.finished)?.id??days.find(x=>!progress.cases[x.id]?.finished)?.id??d.id}" ${days.every(x=>progress.cases[x.id]?.finished)?'hidden':''}>Наступна справа ${icon('arrow')}</button>
    <button data-act="review">До повторення</button></div>`;
  return `${!n.field?.won?'<button class="primary" data-act="investigate">Розгадати польове завдання</button>':!n.trace?.solved?'<button class="primary" data-act="trace">Знайти доказ у файлах</button>':''}<h3>Перевір добірку доказів</h3><p>Відкрий потрібні документи й натисни «Долучити доказ». Залиш лише джерела, які просять у справі.</p>
    ${r?`<h3>Висновок</h3><label>${esc(r.prompt)}<textarea id="report" maxlength="3200" rows="6" placeholder="Від 40 символів…">${esc(n.report)}</textarea></label>
      <small>Звір свій звіт із критеріями</small><div class="choices">
      ${r.rubric.map((v,i)=>`<label><input type="checkbox" name="rubric" value="${i}" ${attested.includes(i)?'checked':''}>${esc(v)}</label>`).join('')}</div>
      <button data-act="mentor" ${pending?'disabled':''}>${pending?'Luna читає…':'Запитати Luna про звіт'}</button>
      <small>За бажанням. Вибраний ШІ отримає звіт, умову та долучені джерела.</small>
      ${mentor?`<aside class="plain">${esc(mentor)}</aside>`:''}`:''}
    <button class="primary" data-act="finish">Закрити справу ${icon('ok')}</button>
    ${feedback?`<p role="status" class="alert">${esc(feedback.message)}</p>`:''}`;
}
function checklist(){
  const c=d.checks[step];
  return `<section class="panel checks">
    <div class="row"><h2>Розслідування</h2><small>${n.solved.length} / ${d.checks.length}</small></div>
    <div class="steps">${[...d.checks,null].map((_,i)=>`<button data-step="${i}" aria-current="${step===i?'step':'false'}" class="${n.solved.includes(i)?'checked':''}">${i===d.checks.length?'Підсумок':(n.solved.includes(i)?'✓ ':'')+(i+1)}</button>`).join('')}</div>
    ${c?controls(c,n.answers[step]??[],n.solved.includes(step)):report()}
  </section>
  <div id="field">${fieldBoard(d,n,briefings[d.id].tool)}</div>`;
}
function notes(){
  return `<section class="panel pins">
    <details id="notes" ${notesOpen?'open':''}><summary>${icon('note')} Нотатки ${n.notes?'· збережено':''}</summary><textarea id="memo" rows="6" maxlength="6000" placeholder="Версія, дата, цитата…">${esc(n.notes)}</textarea></details>
  </section>`;
}
function review(){
  const next=queue[card];
  return `<main class="reviews"><div class="kicker">ПОВТОРЕННЯ · OSINT PATH</div>
    <h1>${next?'Згадай хід перевірки':'На сьогодні все'}</h1>
    <section class="panel checks">${next?`<div class="row"><strong>${esc(next.day.title)}</strong><small>${card+1} / ${queue.length}</small></div>
      ${controls(next.card,response,!!feedback)}`:'<p>Нові картки з’являться з наступною справою. Складне повторимо завтра, засвоєне — через довший проміжок.</p>'}</section>
    <button class="link" data-act="case">${icon('back')} Повернутися до справи</button></main>`;
}
function render(){
  closeTrace();closeTool();stopBoard?.();stopBoard=undefined;
  if(playing){
    root.innerHTML=navigation()+'<main id="detective"></main>';
    stopBoard=playBoard(root.querySelector('#detective')!,progress,save,showFigure);
    return;
  }
  const top=root.querySelector('nav')?.scrollTop;
  root.innerHTML=navigation()+(reviewing?review():`<main>${banner(d)}
    <div class="desk"><div class="search-desk"><section class="panel library">${library(d,n,query,source,compare,view)}</section>${notes()}</div>
      <div id="right">${checklist()}</div></div></main>`);
  const nav=root.querySelector('nav')!;
  if(top)nav.scrollTop=top;
  else nav.querySelector<HTMLElement>('[aria-current="step"]')?.scrollIntoView({block:'nearest'});
  const guide=root.querySelector<HTMLDetailsElement>('#guide');
  if(guide)guide.open=helpOpen;
  const field=root.querySelector<HTMLInputElement>('#search');
  if(field)field.value=searchDraft;
  if(!reviewing)connectLibrary();
}
function updateField(){
  const wall=root.querySelector('#field');
  if(wall)wall.innerHTML=fieldBoard(d,n,briefings[d.id].tool);
}
function investigateFiles(){
  traceDialog(d,n,progress,briefings,save,()=>{
    updateField();
    if(step>=d.checks.length)right();
    root.querySelector<HTMLElement>('#field [data-act=trace]')?.focus({preventScroll:true});
  });
}
function right(){
  const el=document.querySelector('#right');
  if(el)el.innerHTML=checklist();
}
// A comparison search has its own draft and trail. Returning to the first
// document must also restore its results, even if the second search was run.
function endPair(second?:string){
  const first=view.pairing;
  if(!first)return;
  view.pairing=undefined;
  ({source,query,searchDraft,trail}=first);
  view.origin=first.origin;view.page=first.page;view.order=first.order;
  compare=second??first.compare;
  refreshLibrary();
}
function visitSource(id:string){
  if(!webById.get(id))return;
  if(view.pairing?.source===id){toast('Для порівняння вибери іншу сторінку.');return;}
  n.visited=[id,...(n.visited??[]).filter(key=>key!==id)];
  save(true);
  if(view.pairing)return endPair(id);
  if(id!==source)trail.push(source);
  source=id;compare='';refreshLibrary();
}
function selectSector(sector:string){
  if(d.id!==10)return;
  if(n.solved.includes(1)){toast('Сектор уже перевірено.');return;}
  n.answers[1]=[sector];setStep(1);save();
  root.querySelectorAll<HTMLElement>('.sector').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.sector===sector)));
}
function connectLibrary(){
  const el=root.querySelector<HTMLElement>('.library');
  if(!el||!source)return;
  mountSites(el,{day:d.id,sources:webSources,fallback:paperCopy,visit:visitSource,zoom:showFigure,sector:selectSector});
}
function refreshLibrary(){
  const el=root.querySelector('.library')!;
  el.innerHTML=library(d,n,query,source,compare,view);
  connectLibrary();
  root.querySelector<HTMLInputElement>('#search')!.value=searchDraft;
  el.scrollTop=0;
  if(el.getBoundingClientRect().top<64)el.scrollIntoView({block:'start'});
}
function runSearch(text:string){
  view.origin='search';view.page=1;view.order='rank';
  searchDraft=query=text.trim();
  if(!view.pairing&&d.checks[step]?.query&&!n.solved.includes(step)){n.answers[step]=[query];save(true);}
  source=compare='';trail=[];refreshLibrary();
}
function focusSearch(){
  const input=root.querySelector<HTMLInputElement>('#search')!;
  input.focus({preventScroll:true});
  if(input.getBoundingClientRect().top<72||input.getBoundingClientRect().bottom>innerHeight)
    input.scrollIntoView({block:'center'});
}
function setStep(i:number){
  endPair();
  step=i;feedback=undefined;hint=false;
  if(d.checks[i]?.query)runSearch(n.answers[i]?.[0]??'');
  right();root.querySelector('#right')?.scrollIntoView({block:'nearest'});
}
function check(){
  const c=reviewing?queue[card].card:d.checks[step];
  if(reviewing&&feedback||!reviewing&&n.solved.includes(step))return;
  if(c.query){endPair();runSearch(searchDraft);n.answers[step]=[query];}
  const values=reviewing?response:n.answers[step]??[];
  if(!values.some(x=>x.trim())){toast('Спершу дай відповідь.');return;}
  feedback=evaluate(c,values,webSources);
  if(reviewing){
    recordReview(progress,queue[card].key,feedback.ok);
    if(!feedback.ok)feedback.message+=' '+c.why;
    render();
  }else{
    n.attempts++;
    if(feedback.ok)n.solved.push(step);
    right();
  }
  save();
}
async function mentorReview(){
  if(pending)return;
  const book=n, draft=n.report, pins=n.pins.join();
  if(draft.trim().length<40||!n.pins.length){toast('Додай доказ і щонайменше 40 символів звіту.');return;}
  pending=true;mentor='';right();
  try{
    const answer=await api.mentor(d.id,draft,n.pins);
    if(book===n&&draft===n.report&&pins===n.pins.join())mentor=answer;
  }catch{
    if(book===n)mentor='Luna зараз недоступна. Звір звіт із критеріями вище. Можна закрити справу офлайн.';
  }finally{pending=false;right();}
}
function showFigure(id:string){
  if(!Object.hasOwn(illustrations,id))return;
  const modal=document.createElement('dialog');
  modal.innerHTML=`<form method="dialog"><button>Закрити ×</button></form>${illustrations[id]}`;
  modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal();
}
function useSelection(quote:boolean){
  const selected=siteSelection(root);
  const sel=window.getSelection();
  const paper=sel?.anchorNode?.parentElement?.closest('.site-copy');
  const text=selected?.text??(paper?.contains(sel!.focusNode)?sel!.toString().trim():'');
  if(!text){toast('Спершу виділи фразу в одному джерелі.');return;}
  if(!quote){runSearch(text.slice(0,500));return;}
  const site=selected&&webById.get(selected.id);
  const url=site?site.url+(webSources.some(s=>s!==site&&s.url===site.url)?' · '+site.date:''):paper?.querySelector('.url')?.textContent;
  const updated=n.notes+(n.notes?'\n':'')+'«'+text+'» — '+url;
  if(updated.length>6000){toast('Нотатки вміщують до 6000 символів.');return;}
  n.notes=updated;notesOpen=true;save();
  root.querySelector('.search-desk .pins')!.outerHTML=notes();
  toast('Цитату збережено з адресою джерела.');
}
root.addEventListener('submit',e=>{
  e.preventDefault();if((e.target as HTMLElement).id==='find')runSearch(searchDraft);
});
root.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&(e.target as HTMLElement).id==='reply')check();
});
root.addEventListener('toggle',e=>{
  const el=e.target as HTMLDetailsElement;
  if(!el.isConnected)return;
  if(el.id==='notes')notesOpen=el.open;
  if(el.id==='guide')helpOpen=el.open;
},true);
root.addEventListener('input',e=>{
  const el=e.target as HTMLInputElement;
  if(el.type==='range'){
    el.closest('figure')!.querySelector<HTMLElement>('.layers')!.style.setProperty('--cut',el.value+'%');
    return;
  }
  if(el.id==='search'){
    searchDraft=el.value;
    if(!view.pairing&&d.checks[step]?.query&&!n.solved.includes(step)){n.answers[step]=[searchDraft];save(true);}
    return;
  }
  if(el.id==='memo'){n.notes=el.value;save(true);return;}
  if(el.id==='report'){
    n.report=el.value;attested=[];mentor='';
    root.querySelectorAll<HTMLInputElement>('[name=rubric]').forEach(x=>x.checked=false);
    root.querySelector('.checks aside.plain')?.remove();
    save(true);return;
  }
  if(el.name==='rubric'){
    attested=Array.from(root.querySelectorAll<HTMLInputElement>('[name=rubric]:checked'),x=>+x.value);return;
  }
  if(el.id==='reply'||el.name==='option'){
    const values=el.name==='option'?Array.from(root.querySelectorAll<HTMLInputElement>('[name=option]:checked'),x=>x.value):[el.value];
    if(reviewing)response=values;
    else{n.answers[step]=values;save(true);}
  }
});
root.addEventListener('change',e=>{
  const el=e.target as HTMLSelectElement;
  if(el.id==='search-order'){
    view.order=el.value==='newest'||el.value==='oldest'?el.value:'rank';
    view.page=1;refreshLibrary();root.querySelector<HTMLElement>('#search-order')?.focus({preventScroll:true});
  }
  if(el.id==='compare'){
    if(el.value==='find'){
      view.pairing={source,compare,origin:view.origin,page:view.page,order:view.order,query,searchDraft,trail};
      view.origin='search';view.page=1;view.order='rank';searchDraft=query=compare=source='';trail=[];
      refreshLibrary();focusSearch();
    }else{compare=el.value;refreshLibrary();}
  }
});
root.addEventListener('mousedown',e=>{
  if((e.target as HTMLElement).closest('[data-act=pivot],[data-act=quote],[data-act=ask-luna]'))e.preventDefault();
});
root.addEventListener('click',e=>{
  const button=(e.target as Element).closest<HTMLButtonElement>('button');
  if(!button)return;
  const a=button.dataset;
  if(a.day){viewDay(+a.day);return;}
  if(a.step!=null){setStep(+a.step);return;}
  if(a.page){
    view.page=Number(a.page);refreshLibrary();
    root.querySelector<HTMLElement>('.library .result')?.focus({preventScroll:true});return;
  }
  if(a.filter){
    const input=root.querySelector<HTMLInputElement>('#search')!;
    const prefix=input.value.trim();
    const line=(prefix?prefix+' ':'')+a.filter;
    if(line.length>input.maxLength){toast('Скороти пошуковий запит.');return;}
    input.value=line;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    focusSearch();
    const start=input.value.length-a.filter.length;
    const offset=a.filter.startsWith('"')||a.filter.startsWith('-')?1:a.filter.indexOf(':')+1;
    input.setSelectionRange(start+offset,input.value.length-(a.filter.endsWith('"')?1:0));
    return;
  }
  if(a.file){
    visitSource(a.file);
    root.querySelector('.library')?.scrollIntoView({block:'start'});return;
  }
  if(a.source){visitSource(a.source);return;}
  const pin=a.pin??a.remove;
  if(pin&&webById.has(pin)){
    if(n.finished){toast('Цю добірку збережено із завершеною справою.');return;}
    if(n.pins.includes(pin))n.pins=n.pins.filter(x=>x!==pin);
    else n.pins.push(pin);
    mentor='';attested=[];if(!d.checks[step])feedback=undefined;
    save();right();
    const held=n.pins.includes(pin);
    const toggle=root.querySelector<HTMLButtonElement>('.library [data-pin="'+pin+'"]');
    if(toggle){
      toggle.classList.toggle('active',held);toggle.setAttribute('aria-pressed',String(held));
      toggle.innerHTML=icon(held?'ok':'pin')+(held?' Долучено · прибрати':' Долучити доказ');
    }else if(!source)refreshLibrary();
    return;
  }
  if(a.sector){selectSector(a.sector);return;}
  if(a.zoom){showFigure(a.zoom);return;}
  switch(a.act){
    case 'trace':investigateFiles();break;
    case 'investigate':{
      const start=step;
      startTool(d,n,save,q=>{
        if(!q)return;
        const index=d.checks.findIndex(c=>c.query&&evaluate(c,[q],webSources).ok);
        if(index<0||n.solved.includes(index))return;
        n.answers[index]=[q];n.solved.push(index);n.attempts++;
        if(start===index)step=index+1;
      },trace=>{
        updateField();
        if(step!==start){
          searchDraft=query=n.answers[step]?.[0]??'';
          view.pairing=undefined;view.origin='search';view.page=1;view.order='rank';compare=source='';trail=[];feedback=undefined;hint=false;right();refreshLibrary();
        }
        if(trace)investigateFiles();
        else root.querySelector<HTMLElement>('[data-act=investigate]')?.focus({preventScroll:true});
      });
      break;
    }
    case 'folder':{
      button.disabled=true;
      void api.openDisk(d.id).then(dir=>toast('Копія матеріалів · '+dir),
        ()=>toast('Не вдалося відкрити теку. Перевір доступ до завантажень.')).finally(()=>{button.disabled=false;});
      break;
    }
    case 'play':openMode('board');break;
    case 'return':openMode(false);break;
    case 'menu':root.querySelector('nav')!.classList.toggle('opened');break;
    case 'case':viewDay(d.id);break;
    case 'review':startReview();break;
    case 'back':source=trail.pop()??'';compare='';refreshLibrary();break;
    case 'clear':runSearch('');focusSearch();break;
    case 'visited':
      view.origin='visited';view.page=1;searchDraft=query=source=compare='';trail=[];refreshLibrary();break;
    case 'cancel-pair':endPair();break;
    case 'ask-luna':luna.show();break;
    case 'quote':case 'pivot':useSelection(a.act==='quote');break;
    case 'hint':hint=!hint;reviewing?render():right();break;
    case 'check':check();break;
    case 'mentor':void mentorReview();break;
    case 'next':
      if(reviewing){card++;feedback=undefined;response=[];hint=false;render();}
      else setStep(step+1);
      break;
    case 'finish':{
      const message=finish(d,n,!d.report||attested.length===d.report.rubric.length);
      if(message){feedback={ok:false,message};right();break;}
      save();feedback=undefined;render();toast('Справу закрито. Картки додано до повторення.');break;
    }
  }
});
window.addEventListener('blur',()=>{if(progress)save();});
function openMode(target:boolean|'board'){
  if(target===true){startReview();return;}
  if(target==='board'&&playing)return;
  if(target===false&&!playing&&!reviewing)return;
  playing=target==='board';
  if(!playing)reviewing=false;
  render();window.scrollTo(0,0);
}
async function init(){
  const data=await api.load();
  briefings=data.briefings;progress=data.progress;selectDay(progress.active);
  api.onReview(openMode);
  if(data.review)openMode(data.review);else render();
  luna=mountLuna(api,currentContext);
}
void init().catch(e=>{root.textContent='Не вдалося відкрити OSINT Path. '+String(e);});
