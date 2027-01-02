import './game.css';
import {claims,inspectBoard,labels,missingLink,newBoard,score,subjects,type Subject} from './board';
import {documents,headlines,hints,leads} from './dossier';
import {portrait} from './portraits';
import type {Progress} from './progress';
import {slots as slotOrder,canPlay} from './missions';
import {createWorkshop,missionTile} from './workshop';
import {date,esc,icon} from './ui';
import {boardContext} from './press-luna';
import type {LunaContext} from './luna-context';

let activeContext:(()=>LunaContext)|undefined;
export function getPressLunaContext(){
  return activeContext?.();
}

const find=(id:string)=>documents.find(d=>d.id===id)!;
const colors={editor:'#64ded5',artist:'#ff9876',unknown:'#f2d16b'};

const stars=(n:number)=>'<span class="stars" aria-label="'+n+' з 3">'+'★'.repeat(n)+'☆'.repeat(3-n)+'</span>';

function profile(id:Subject){
  const who=id==='editor'?'«Вісник»':'Студія «Лінія»';
  return `<button data-person="${id}" class="suspect" style="--string:${colors[id]}">
    <i class="tack"></i><i class="tack tail"></i>
    ${id==='unknown'?'<span class="question-mark">?</span><strong>Не доведено</strong><small>Чутки й припущення</small>':
      `${portrait(id)}<span><small>${labels[id]}</small><strong>Марта Коваль</strong><em>${who}</em></span>`}
    </button>`;
}
export function playBoard(container:HTMLElement,p:Progress,save:(later?:boolean)=>void,zoom?:(id:string)=>void){
  const workshop=createWorkshop(zoom);
  let b=p.board??=newBoard();
  let selected=b.pins[0], tab:'file'|'archive'|'verdict'|'memo'=b.solved?'verdict':'file';
  let notice='',resetting=false;
  const decisions:Subject[]=[];
  const context=()=>workshop.context()??boardContext(b,{
    selected,tab,decisions,notice,query:container.querySelector<HTMLInputElement>('#clue')?.value??'',
  });
  activeContext=context;
  const $=<T extends HTMLElement=HTMLElement>(selector:string)=>container.querySelector<T>(selector)!;
  let drag:{id:string;mode:'move'|'cord';startX:number;startY:number;left:number;top:number;moved:boolean}|undefined;
  function evidence(id:string){
    const doc=find(id), target=b.links[id];
    return `<article class="cutout cut-${id}${selected===id?' chosen':''}" data-card="${id}" style="--string:${target?colors[target]:'#df5f46'}">
      <button data-drag="${id}" title="Перетягни картку" aria-label="Перемістити картку «${doc.title}»">⠿</button>
      <button data-thread="${id}" class="tack" title="Потягни нитку до портрета або натисни й вибери зв’язок" aria-label="Провести нитку від «${doc.title}»"></button>
      <button class="cut-content" data-read="${id}" aria-pressed="${selected===id}">
      <small>${doc.kind} · ${date(doc.date).slice(0,5)}</small><strong>${doc.title}</strong>
      <span>${headlines[id]}</span>${target?`<em><i></i>${labels[target]}</em>`:''}</button>
    </article>`;
  }
  function canvas(){
    const slots=slotOrder.map(id=>b.pins.includes(id)
      ?`<div class="holder">${evidence(id)}</div>`:missionTile(id,b.pins));
    return `<section class="pinboard" aria-label="Дошка доказів">
      <svg class="strings" width="100%" height="100%" aria-hidden="true"></svg>
      ${slots.slice(0,3).join('')}${subjects.map(profile).join('')}${slots.slice(3).join('')}
    </section>`;
  }
  function file(){
    const doc=find(selected);
    return `<div class="case-meta">${doc.kind} <time>${date(doc.date)}</time></div>
      <h2>${doc.title}</h2><button class="link case-url" data-open="${doc.id}">${doc.url} ↗</button>
      <div class="case-text">${doc.body}</div>
      <div class="cord-title"><strong>Куди веде нитка?</strong>${b.links[selected]&&!b.solved?'<button data-game="unlink">Від’єднати</button>':''}</div>
      <div class="connect">${subjects.map(s=>`<button style="--string:${colors[s]}" data-link="${s}" aria-pressed="${b.links[selected]===s}" ${b.solved?'disabled':''}><i></i>${labels[s]}</button>`).join('')}</div>
      <div class="keywords"><strong>Шукати у «Сліді»</strong>${leads[selected].map(lead=>`<button data-lead="${lead}">${icon('search')} ${lead}</button>`).join('')}</div>
      ${b.solved?'':b.hints.includes(selected)?`<aside>${hints[selected]}</aside>`:'<button class="link reveal" data-game="hint">Взяти підказку</button>'}`;
  }
  function archive(){
    return `<form id="archive-search"><input id="clue" aria-label="Пошук на всіх навчальних сайтах" placeholder="Слово, назва або код" maxlength="120">
      <button class="primary" aria-label="Шукати">${icon('search')}</button></form>
      <button class="game-wide" data-game="explore">${icon('search')} Відкрити пошук «Слід»</button>
      <p class="case-meta">На дошці · ${b.pins.length}</p>
      ${b.pins.map(id=>`<button class="archive-match" data-open="${id}"><span><small>${find(id).kind} · ${date(find(id).date)}</small><strong>${find(id).title}</strong></span>${icon('arrow')}</button>`).join('')}`;
  }
  function verdict(){
    if(b.solved)return `<div class="closed-case"><div class="seal">Справу закрито</div>
      ${stars(score(b))}<h2>Однакові імена, різні ролі</h2>
      <p>Замовлення Л-83 пов’язує рисунок із Мартою зі студії «Лінія». Аркуш В-42 засвідчує, що Марта з «Вісника» редагувала підпис.</p>
      <p>Помилка «Маякк» повторилася в обох дописах. Другий прямо цитує «Гомін». Підстав називати когось джерелом витоку немає.</p>
      <small>Спроб · ${b.attempts+1}　Підказок · ${b.hints.length}　Рекорд · ${b.best}/3</small>
      <button class="primary game-wide" data-act="return">Повернутися до курсу</button></div>`;
    if(b.pins.length<documents.length||missingLink(b))return `<h2>Редакція чекає</h2><p>Відкривай завдання на дошці, щоб зібрати шість матеріалів. З’єднай кожен із портретом, якщо джерело підтверджує роль цієї людини. Якщо бракує доказів, обери «Не доведено».</p>
      <button class="primary game-wide" data-game="resume">Продовжити пошук</button>`;
    return `<h2>Що можна публікувати?</h2>
      ${claims.map((q,i)=>`<label class="claim">${i+1}. ${q}
        <select data-claim="${i}"><option value="">Обери висновок</option>${subjects.map(s=>`<option value="${s}" ${decisions[i]===s?'selected':''}>${s==='unknown'?'Доказів недостатньо':labels[s]}</option>`).join('')}</select></label>`).join('')}
      <button class="primary game-wide" data-game="submit">Передати в редакцію ${icon('arrow')}</button>`;
  }
  function panel(){
    const tabs={file:'Доказ',archive:'Пошук',memo:'Записи',verdict:'Висновок'};
    const memo=`<label>Записник редакції<textarea id="board-notes" rows="10" maxlength="1200" placeholder="Що збігається? Що ще перевірити?">${esc(b.notes)}</textarea></label><small>Записи зберігаються в Recall.</small>`;
    return `<section class="case-folder">
      <div class="case-tabs">${Object.entries(tabs).map(([key,label])=>`<button data-tab="${key}" aria-pressed="${tab===key}">${label}</button>`).join('')}</div>
      <div class="case-inside">
      <div role="status">${notice?`<aside>${esc(notice)}</aside>`:''}</div>
      ${resetting?`<aside>Очистити докази, нитки, зіставлення й записи цієї гри? Рекорд залишиться.<div class="tools"><button data-game="reset">Так, спочатку</button><button data-game="cancel">Скасувати</button></div></aside>`:''}
      ${tab==='archive'?archive():tab==='verdict'?verdict():tab==='memo'?memo:file()}</div>
      ${!b.solved&&tab!=='verdict'&&b.pins.length===documents.length&&!missingLink(b)?'<button class="primary finish-game" data-tab="verdict">Дати висновок</button>':''}
      <div class="case-bottom"><small title="Зірка за розв’язання, ще дві — без підказок і з першої спроби">${stars(score(b))} ${b.solved?'Розкрито':'Рейтинг'}</small>
        <button data-game="restart">Зіграти заново</button></div>
    </section>`;
  }
  function render(){
    drag=undefined;
    observer.disconnect();
    const total=documents.length,links=Object.keys(b.links).length;
    container.innerHTML=`<div class="case-intro"><div>
      <div class="kicker">Лиманськ &nbsp; / &nbsp; Вигадана справа № 01</div>
      <h1>Дві Марти</h1>
      <p>Канал «Гомін» натякає, що Марта Коваль поширила схему Т7 до друку. У місті дві Марти Коваль. Перш ніж називати когось у новині, з’ясуй, хто малював схему, хто редагував підпис і чи є докази витоку.</p>
      </div><div class="case-counts"><button class="primary" data-game="explore">${icon("search")} Пошук «Слід»</button><span>${icon('pin')} Докази <b>${b.pins.length} / ${total}</b></span>
      <span><i>⌁</i> Нитки <b>${links} / ${total}</b></span></div></div>
      <div class="game-layout"><div class="board-col">${canvas()}
      <div class="board-footer"><span>${b.solved?'Можеш ще раз прочитати будь-який доказ.':'Тягни нитку від кнопки на картці до портрета. Пересувай картки за ⠿.'}</span>
      <button data-game="tidy">Вирівняти картки</button></div>
      </div>${panel()}</div>`;
    observer.observe($('.pinboard'));
    positionCards();
  }
  // Store fractions of the available space so the same board survives window resizes.
  function positionCards(){
    const field=$('.pinboard');
    for(const [id,[x,y]] of Object.entries(b.layout)){
      const card=$(`[data-card="${id}"]`);
      card.style.left=x*(field.clientWidth-card.offsetWidth)+'px';
      card.style.top=y*(field.clientHeight-card.offsetHeight)+'px';
      card.classList.add('moved');
    }
    lines();
  }
  function lines(cursor?:[number,number]){
    const svg=container.querySelector<SVGSVGElement>('.strings')!;
    const r=svg.getBoundingClientRect();
    function center(selector:string){
      const spot=$(selector).getBoundingClientRect();
      return [spot.left+spot.width/2-r.left,spot.top+spot.height/2-r.top];
    }
    const cord=(id:string,[x,y]:number[],color:string)=>{
      const [a,c]=center(`[data-thread="${id}"]`);
      return `<path d="M${a} ${c} Q${(a+x)/2+12} ${(c+y)/2+14} ${x} ${y}" stroke="${color}"/>`;
    };
    svg.innerHTML=Object.entries(b.links).map(([id,target])=>
      cursor&&id===drag?.id?'':cord(id,center(`[data-person="${target}"] .tack${center(`[data-thread="${id}"]`)[1]>r.height/2?'.tail':''}`),colors[target])).join('')+
      (cursor&&drag?cord(drag.id,[cursor[0]-r.left,cursor[1]-r.top],'#ff8167'):'');
  }
  const observer=new ResizeObserver(positionCards);
  function connect(id:string,to:Subject){
    if(b.solved)return;
    b.links[id]=to;selected=id;tab='file';save();
  }
  function investigate(id='',query='',page=''){
    workshop.open(b,id,save,earned=>{
      if(earned){
        selected=earned;tab='file';notice='Матеріал додано. Проведи нитку до портрета або до «Не доведено».';
      }
      render();
      const target=earned?`[data-card="${earned}"] [data-read]`:id?`[data-play="${id}"]`:'[data-game="explore"]';
      $(target).focus({preventScroll:true});
    },query,page);
  }
  function action(el:HTMLElement){
    const a=el.dataset;
    notice='';resetting=false;
    if(a.play&&canPlay(b.pins,a.play))return investigate(a.play);
    if(a.lead||a.open||a.game==='explore')return investigate('',a.lead,a.open);
    if(a.tab)tab=a.tab as typeof tab;
    else if(a.read||a.thread||a.drag){selected=(a.read||a.thread||a.drag)!;tab='file';}
    else if(a.link||a.person){
      if(!b.pins.includes(selected))notice='Спершу прикріпи матеріал до дошки.';
      else if(!b.solved)connect(selected,(a.link||a.person) as Subject);
    }else switch(a.game){
      case 'unlink':delete b.links[selected];save();break;
      case 'hint':if(!b.hints.includes(selected)){b.hints.push(selected);save();}break;
      case 'restart':resetting=true;break;
      case 'cancel':break;
      case 'reset':
        b=p.board=newBoard(b.best);tab='file';selected=b.pins[0];decisions.length=0;save();break;
      case 'resume':{
        const open=missingLink(b);
        if(open){tab='file';selected=open;}else return investigate();
        break;
      }
      case 'submit':{
        const result=inspectBoard(b,decisions);
        notice=result.message;
        if(!notice){b.solved=true;b.best=Math.max(score(b),b.best);}
        else if(claims.every((_,i)=>decisions[i]))b.attempts++;
        if(result.focus){selected=result.focus;tab='file';}
        save();break;
      }
      case 'tidy':b.layout={};save();break;
      default:return;
    }
    render();
    if(a.tab==='archive')$('#clue').focus({preventScroll:true});
    if(innerWidth<=940&&(a.read||a.person||a.thread||a.tab))$('.case-folder').scrollIntoView({block:'nearest'});
  }
  container.onclick=e=>{
    const button=(e.target as Element).closest('button');
    if(button&&!button.dataset.act&&!button.closest('form'))action(button);
  };
  container.oninput=e=>{
    const el=e.target as HTMLInputElement;
    if(el.id==='board-notes'){b.notes=el.value;save(true);}
    if(el.dataset.claim!==undefined)decisions[+el.dataset.claim]=el.value as Subject;
  };
  container.onsubmit=e=>{
    e.preventDefault();investigate('',$<HTMLInputElement>('#clue').value);
  };
  container.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return;
    const handle=(e.target as Element).closest<HTMLElement>('[data-drag],[data-thread]');
    if(!handle)return;
    const id=(handle.dataset.drag||handle.dataset.thread)!;
    const card=handle.closest<HTMLElement>('.cutout')!,field=$('.pinboard');
    const r=field.getBoundingClientRect(),c=card.getBoundingClientRect();
    const mode=handle.dataset.drag?'move':'cord';
    if(b.solved&&mode==='cord')return;
    drag={mode,id,startX:e.clientX,startY:e.clientY,left:c.left-r.left-field.clientLeft,top:c.top-r.top-field.clientTop,moved:false};
    handle.setPointerCapture(e.pointerId);
  };
  container.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;
    if(!drag.moved&&Math.hypot(dx,dy)<4)return;
    drag.moved=true;
    if(drag.mode==='cord'){lines([e.clientX,e.clientY]);return;}
    const field=$('.pinboard'),card=$(`[data-card="${drag.id}"]`);
    const bound=(v:number)=>Math.min(1,Math.max(0,v));
    b.layout[drag.id]=[bound((drag.left+dx)/(field.clientWidth-card.offsetWidth)),bound((drag.top+dy)/(field.clientHeight-card.offsetHeight))];
    card.classList.add('moving');positionCards();
  };
  container.onpointerup=e=>{
    if(!drag||!e.isPrimary)return;
    const {id,moved,mode}=drag;drag=undefined;
    if(!moved)return;
    const who=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-person]')?.dataset.person;
    notice='';
    if(mode==='cord'&&who)connect(id,who as Subject);
    if(mode==='move'){selected=id;tab='file';save();}
    render();
  };
  container.onpointercancel=()=>{if(drag){drag=undefined;render();}};
  render();
  return ()=>{
    if(activeContext===context)activeContext=undefined;
    observer.disconnect();workshop.close();
  };
}
