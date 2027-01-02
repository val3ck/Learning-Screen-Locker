import './workshop.css';
import {mountSites,siteSelection} from './site-frame';
import {icon} from './ui';
import {documents} from './dossier';
import {browser,showMetadata,pressCopy,type View} from './case-browser';
import {webById,webSources} from './web-index';
import {canPlay,collect,missions} from './missions';
import type {Board} from './board';
import {mountEcho} from './echo-puzzle';
import {mountProof} from './proof-puzzle';
import {mountRoute} from './route-puzzle';
import {mountLog} from './log-puzzle';
import {mountStamp} from './stamp-puzzle';
import {workshopContext} from './press-luna';
import type {LunaContext} from './luna-context';

const labs:Record<string,typeof mountRoute>={draft:mountProof,poster:mountRoute,copy:mountEcho,log:mountLog,stamp:mountStamp};
const lessons:Record<string,string>={
  draft:'Наказ перевізника описує зміну посадки. Заголовок про закриття всього маршруту перебільшує масштаб події.',
  poster:'Властивості файлу підказують, де шукати. Збіг на схемі й код зі звороту дають незалежні ознаки для звірки.',
  log:'Один номер аркуша може повторюватися. Перевіряй дату знімка і випуск усередині сторінки.',
  copy:'Спільна описка дає зачіпку. Пряме посилання та час публікації показують, що це одне джерело, яке процитували двічі.',
  stamp:'Збіг імен ще не доводить авторство. Номер замовлення і роль у підписі вказують на конкретну роботу.',
};
const previews:Record<string,string>={
  poster:'<path d="M4 30h13l9-13h17l9-10h12"/><circle cx="6" cy="30" r="4"/><circle cx="34" cy="17" r="4"/><circle cx="62" cy="7" r="4"/>',
  draft:'<path d="M7 4h52v30H7zM14 11h19m6 0h13M14 19h38M14 27h26M27 16l10 6m0-6-10 6"/>',
  copy:'<path d="M4 3h37v20H18l-6 6v-6H4zM12 10h21m-21 6h14M49 12h13v18h-6v6l-8-6H28"/>',
  log:'<path d="M11 10V4h18l6 6h20v6M5 12h51v21H5zM12 20h36M12 26h20"/>',
  stamp:'<rect x="4" y="5" width="26" height="28" rx="4"/><rect x="39" y="5" width="26" height="28" rx="4"/><path d="M11 14h12m-12 8h9m27-8h10m-10 8h10M28 19h13"/>',
};
export function missionTile(id:string,pins:string[]){
  const m=missions[id],open=canPlay(pins,id);
  return `<button class="mission-tile" data-play="${id}" ${open?'':'disabled'}>
    <svg viewBox="0 0 68 40" aria-hidden="true">${previews[id]}</svg>
    <strong>${m.title}</strong><small>${open?m.goal:'Спершу «'+missions[m.needs!].title+'»'}</small>
  </button>`;
}

export function createWorkshop(zoom?:(id:string)=>void){
  let current:HTMLDialogElement|undefined;
  let context:(()=>LunaContext)|undefined;
  let recent:string[]=[];
  let previous:Board|undefined;
  function close(){
    if(!current)return;
    context=undefined;
    current.onclose=null;
    current.close();
    current.remove();
    current=undefined;
  }
  function open(b:Board,focusId:string,save:()=>void,done:(earned?:string)=>void,query='',page=''){
    close();
    if(previous!==b)recent=[];
    previous=b;
    const box=current=document.createElement('dialog');
    box.className='case-workshop';
    box.setAttribute('aria-label','Тека справи «Дві Марти»');
    // Only the game contents are replaced on navigation. Luna lives alongside
    // them in the modal, with independent focus, form and keyboard handling.
    const surface=document.createElement('div');
    surface.className='work-surface';
    box.append(surface);
    box.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&e.target!==box&&!surface.contains(e.target as Node))e.preventDefault();
    },true);
    document.body.append(box);
    let earned:string|undefined;
    const views:View[]=[];
    let at=-1,lab='';
    context=()=>workshopContext(b,surface,views[at],focusId,lab,earned);
    const $=(s:string)=>surface.querySelector<HTMLElement>(s)!;
    const task=missions[focusId];
    function frame(title:string,brief:string,html:string){
      surface.innerHTML=`<div class="work-head"><div><div class="kicker">Лиманськ　/　Закрита тека　·　01</div><h2>${title}</h2></div>
        <button data-close aria-label="На дошку" title="На дошку">×</button></div>
        <div class="work-body"><div class="work-objective">${brief}</div>${html}
        <div class="work-advice" role="status"></div>
        <div class="work-foot"><button data-hint>Підказка</button><button data-close>На дошку</button></div></div>`;
      box.scrollTop=0;
    }
    function hint(id:string){
      const button=$('[data-hint]');
      if(!id||b.pins.includes(id)||!canPlay(b.pins,id)){button.hidden=true;return;}
      const reveal=()=>{
        button.hidden=true;
        button.insertAdjacentHTML('afterend',`<span>${missions[id].hint}</span>`);
      };
      if(b.hints.includes(id))return reveal();
      button.textContent=b.hints.length?'Підказка':'Підказка (−1 ★)';
      button.onclick=()=>{b.hints.push(id);save();reveal();};
    }
    function render(){
      lab='';
      const view=views[at];
      if('page' in view)recent=[view.page,...recent.filter(id=>id!==view.page)];
      frame(task?.title||'Пошук на всіх сайтах',task?.brief||'За чутками з каналу «Гомін», хтось поширив схему Т7 до друку. Простеж, звідки взялося це твердження.',
        browser(b,view,recent,at>0,at+1<views.length));
      mountSites(surface,{day:0,sources:webSources,zoom,fallback:s=>pressCopy(s.id),visit:id=>visit({page:id})});
      hint(focusId);
      box.scrollTop=view.scrollTop??0;
    }
    function visit(view:View){
      if(views[at])views[at].scrollTop=box.scrollTop;
      if(view.query===undefined)view.query=views[at]?.query;
      views.splice(at+1,views.length,view);
      at++;
      render();
    }
    function inspect(id:string){
      if(!canPlay(b.pins,id))return;
      lab=id;
      frame(missions[id].title,missions[id].brief,'<button class="work-back" data-return>← До джерела</button><div data-lab></div>');
      hint(id);
      const feedback=$('.work-advice');
      labs[id]($('[data-lab]'),()=>{
        if(earned||!collect(b,id))return;
        earned=id;
        save();
        feedback.textContent='';
        $('.work-back').hidden=true;
        const doc=documents.find(d=>d.id===id)!;
        $('.work-foot').innerHTML=`<div class="discovered"><small>✓ ДОКАЗ НА ДОШЦІ</small>
          <strong>${doc.title}</strong><p>${doc.body}</p><p>${lessons[id]}</p></div>
          <button class="primary" data-collected>На дошку ${icon('arrow')}</button>`;
        $('[data-collected]').focus({preventScroll:true});
        $('.work-foot').scrollIntoView({block:'nearest'});
      },message=>{feedback.textContent=message;});
    }
    box.onclose=()=>{
      box.remove();
      if(current===box){current=undefined;context=undefined;done(earned);}
    };
    surface.onsubmit=e=>{
      e.preventDefault();
      const q=($('#press-q') as HTMLInputElement).value.trim();
      // An address can have several archive snapshots. Let the player
      // pick a version by date instead of silently opening the first one.
      const address=q.replace(/^https?:\/\//i,'').toLowerCase();
      const matches=webSources.filter(p=>p.url.toLowerCase()===address);
      const direct=matches.length===1?matches[0]:undefined;
      const view=views[at];
      const area=!matches.length&&'area' in view&&view.area!=='recent'&&view.area!=='compare'?view.area:'search';
      visit(direct?{page:direct.id,query:q}:{area,query:q});
    };
    surface.onmousedown=e=>{if((e.target as Element).closest('[data-clip]'))e.preventDefault();};
    surface.onclick=async e=>{
      const btn=(e.target as Element).closest('button');
      if(!btn||!box.contains(btn))return;
      const a=btn.dataset;
      if('close' in a||'collected' in a){box.close();return;}
      if(earned)return;
      if('home' in a||a.area){
        const area=(a.area||'search') as Extract<View,{area:string}>['area'];
        const query='home' in a?'':($('#press-q') as HTMLInputElement).value.trim();
        visit({area,query});
        if(!query&&area!=='compare'&&area!=='recent')$('#press-q').focus();
      }
      if(a.more){
        const view=views[at];
        if('area' in view){
          view.limit=Number(a.more);
          view.scrollTop=box.scrollTop;
          const firstNew=box.querySelectorAll('.press-item').length;
          render();
          box.querySelectorAll<HTMLButtonElement>('.press-item')[firstNew]?.focus({preventScroll:true});
        }
        return;
      }
      if(a.step){views[at].scrollTop=box.scrollTop;at+=Number(a.step);render();}
      if(a.open)visit({page:a.open});
      if(a.add){
        const pair=b.compare??=[];
        if(pair.length===2){
          $('.press-saved').textContent='Уже є два джерела. Відкрий «Зіставити» і прибери одне з них.';
          return;
        }
        if(!pair.includes(a.add)){pair.push(a.add);save();}
        if(pair.length===2)visit({area:'compare'});
        else{
          render();
          $('.press-saved').textContent='Перше джерело збережено. Додай ще одне.';
        }
      }
      if(a.drop){
        b.compare=b.compare?.filter(id=>id!==a.drop);
        save();render();
      }
      if(a.sample){
        const input=$('input') as HTMLInputElement;
        input.value=a.sample;input.focus();
      }
      if('return' in a)render();
      if('properties' in a){showMetadata(surface);$('[data-meta]').scrollIntoView({block:'nearest'});}
      if(a.examine)inspect(a.examine);
      if(a.clip){
        const p=webById.get(a.clip)!;
        const selection=window.getSelection();
        const quote=siteSelection(surface)?.text??(selection&&surface.querySelector('.press-body')?.contains(selection.anchorNode)&&$('.press-body').contains(selection.focusNode)
          ?selection.toString().trim():'');
        const record=[b.notes,(quote||p.title)+' · '+p.url+' · '+p.date].filter(Boolean).join('\n');
        const status=$('.press-saved');
        if(record.length>1200)status.textContent='У записнику бракує місця. Скороти попередні записи.';
        else{b.notes=record;save();status.textContent=quote?'Цитату й адресу збережено.':'Назву й адресу збережено.';}
      }
      if('disk' in a){
        const status=$('.disk-result');
        btn.disabled=true;
        try{status.textContent='Копія матеріалів · '+await window.osint.openDisk();}
        catch{status.textContent='Не вдалося відкрити копію. Перевір доступ до теки завантажень. Матеріали доступні й тут.';}
        finally{btn.disabled=false;}
      }
    };
    visit(page?{page}:{area:'search',query:query.trim()});
    box.showModal();
    if(!page&&!query.trim())$('#press-q').focus();
  }
  return {open,close,context:()=>current?.open?context?.():undefined};
}
