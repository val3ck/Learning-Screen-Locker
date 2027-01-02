import './luna.css';
import {chatMarkup} from '../chat-markup';
import {esc} from './ui';
import {webById} from './web-index';
import type {LunaContext,LunaTurn} from './luna-context';
import type {OsintApi} from './progress';

type Message=LunaTurn&{local?:boolean;label?:string};
type Thread={messages:Message[];draft:string;quote?:LunaContext['selection']};
const moon='<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.8 16A9 9 0 1 1 12 3a7.8 7.8 0 0 0 7.8 13Z"/><path fill="currentColor" d="m17 2 1.3 3.7L22 7l-3.7 1.3L17 12l-1.3-3.7L12 7l3.7-1.3Z"/></svg>';
const newThread=():Thread=>({messages:[],draft:''});

function preview(c:LunaContext){
  const page=(id:string)=>{const s=webById.get(id);return s?s.title+' · '+s.url.split('/')[0]+' · '+s.date:'';};
  const sections=[
    ['Завдання',c.task],['Хід справи',c.details],['Запит',c.query],
    ['Виділено',c.selection?.text],['Відкрито',c.sources.map(page).join('\n')],
    ['На дошці',c.pins?.slice(0,6).map(page).join('\n')],['У видачі',c.results?.slice(0,10).map(page).join('\n')],
    ['Чернетка',c.draft],['Нотатки',c.notes.slice(-1600)]
  ];
  return sections.map(([name,value])=>value?`<div><b>${name}</b>${esc(value)}</div>`:'').join('');
}
function actions(c:LunaContext){
  const options=[
    ['Наступний крок','Що мені перевірити далі? Дай одну зачіпку без готової відповіді.'],
    ['Поясни умову','Поясни простими словами, що тут треба з’ясувати.'],
  ];
  if(c.query)options.unshift(['Уточнити пошук','Як звузити мій запит у «Сліді»? Поясни прийом на моєму запиті.']);
  if(c.draft)options.unshift(['Глянь чернетку','Чи відповідає моя чернетка завданню? Підкажи, чого бракує.']);
  if(c.sources.length||(c.pins?.length??0)>0){
    const pair=new Set([...c.sources,...c.pins??[]]).size>1;
    options.unshift(pair?['Зіставити джерела','Що зіставити в цих джерелах, щоб перевірити мою версію?']:['Оцінити джерело','Що це джерело справді підтверджує і що ще потрібно перевірити?']);
  }
  if(c.selection)options.unshift(['Поясни виділене','Поясни виділений уривок у контексті завдання.']);
  return options.slice(0,3).map(([name,q])=>`<button type="button" data-ask="${esc(q)}">${name}</button>`).join('');
}

export function mountLuna(api:Pick<OsintApi,'ask'>,read:()=>LunaContext){
  // Keep a single, independent host across case re-renders. Native modal dialogs
  // make the rest of the page inert, so the host travels with the open dialog.
  const host=document.createElement('div');
  host.className='os-luna';
  host.innerHTML=`<button class="ol-launch" aria-label="Запитати Luna" aria-controls="ol-chat" aria-expanded="false">${moon} Luna</button>
    <section id="ol-chat" role="region" aria-label="Luna · допомога у справі" hidden>
      <div class="ol-head"><span>${moon}</span><div><strong>Luna</strong><div class="ol-title"></div></div>
        <button type="button" data-move aria-label="Перемістити чат ліворуч" title="Перемістити чат ліворуч">⇤</button>
        <button type="button" data-clear title="Очистити чат цієї справи" aria-label="Очистити чат">Очистити</button>
        <button type="button" data-hide aria-label="Згорнути Luna">×</button></div>
      <details class="ol-context"><summary>Контекст запитання</summary><div class="ol-preview"></div></details>
      <div class="ol-log" role="log" aria-live="polite"></div>
      <div class="ol-bottom"><div class="ol-chips"></div>
        <form><textarea rows="2" maxlength="1200" aria-label="Запитання до Luna" placeholder="Що незрозуміло у справі?"></textarea>
        <button class="ol-send" aria-label="Надіслати Luna" title="Надіслати (Enter)" disabled>↑</button></form>
        <small>Лише після надсилання ШІ отримає контекст, останні репліки та статистику труднощів.</small>
      </div></section>`;
  const get=<T extends HTMLElement=HTMLElement>(s:string)=>host.querySelector<T>(s)!;
  const launcher=get('button'),panel=get('#ol-chat'),title=get('.ol-title'),info=get('.ol-context');
  const input=get<HTMLTextAreaElement>('textarea'),send=get<HTMLButtonElement>('.ol-send'),log=get('.ol-log'),chips=get('.ol-chips');
  const threads=new Map<string,Thread>();
  let scope='',thread:Thread,waiting:Thread|undefined,frame=0,lastActions='',lastPreview='';
  function status(){
    send.disabled=!!waiting||!input.value.trim();
    chips.querySelectorAll('button').forEach(b=>b.disabled=!!waiting);
    get<HTMLButtonElement>('[data-clear]').disabled=!thread.messages.length;
  }
  function messages(){
    log.innerHTML=thread.messages.map(m=>`<div class="ol-item ${m.role}">
      <b>${m.role==='user'?'Ти':m.local?'Локальна підказка · ШІ недоступний':'Luna'}</b>
      ${m.label?'<small>'+esc(m.label)+'</small>':''}${chatMarkup(m.text)}</div>`).join('')||
      '<div class="ol-welcome"><strong>Розберімося разом</strong><p>Можу пояснити завдання, допомогти з пошуком або зіставити дві публікації. Відповідь залишу тобі.</p></div>';
    if(waiting)log.insertAdjacentHTML('beforeend','<p class="ol-working">'+(waiting===thread?'Luna переглядає матеріали…':'Luna ще відповідає в іншій справі…')+'</p>');
    status();log.scrollTop=log.scrollHeight;
  }
  function sync(){
    const parent=Array.from(document.querySelectorAll('dialog[open]')).at(-1)??document.body;
    if(host.parentElement!==parent)parent.append(host);
    if(panel.hidden)return;
    const c=read();
    if(scope!==c.scope){
      scope=c.scope;thread=threads.get(scope)??newThread();threads.set(scope,thread);
      info.removeAttribute('open');input.value=thread.draft;messages();
    }
    if(thread.quote&&!c.sources.includes(thread.quote.id))thread.quote=undefined;
    if(c.selection)thread.quote=c.selection;
    else c.selection=thread.quote;
    if(title.textContent!==c.title){title.textContent=c.title;title.title=c.title;}
    const contextHtml=preview(c);
    if(contextHtml!==lastPreview){get('.ol-preview').innerHTML=contextHtml;lastPreview=contextHtml;}
    const html=actions(c);
    if(lastActions!==html){lastActions=html;chips.innerHTML=html;status();}
    return c;
  }
  function refresh(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync();});
  }
  function show(){
    panel.hidden=false;launcher.hidden=true;launcher.setAttribute('aria-expanded','true');
    sync();input.focus({preventScroll:true});
  }
  function hide(){
    panel.hidden=true;launcher.hidden=false;launcher.setAttribute('aria-expanded','false');
    launcher.focus({preventScroll:true});
  }
  async function ask(text:string,quick=false){
    if(waiting||!text.trim())return;
    const c=sync();if(!c)return;
    const current=thread,question=text.trim();
    const history=current.messages.slice(-6).map(({role,text})=>({role,text}));
    if(!quick)input.value=current.draft='';
    current.messages.push({role:'user',text:question,label:c.title});
    waiting=current;messages();
    try{
      const reply=await api.ask({question,context:c,history});
      current.messages.push({role:'assistant',...reply});
    }catch{
      current.messages.push({role:'assistant',text:'Не вдалося передати запит. Перевір контекст і спробуй ще раз.'});
      if(!quick&&!current.draft){current.draft=question;if(thread===current)input.value=question;}
    }finally{
      current.messages=current.messages.slice(-40);waiting=undefined;
      if(!panel.hidden){sync();messages();}
    }
  }
  const observer=new MutationObserver(items=>{
    if(items.some(item=>!host.contains(item.target)))refresh();
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
  document.addEventListener('input',e=>{if(!panel.hidden&&!host.contains(e.target as Node))refresh();},true);
  window.addEventListener('message',e=>{if(!panel.hidden&&e.data?.channel==='case-site'&&e.data.type==='selection')refresh();});
  info.addEventListener('toggle',refresh);
  host.addEventListener('click',e=>{
    e.stopPropagation();
    const b=(e.target as Element).closest('button');if(!b)return;
    if(b===launcher)show();
    else if(b.hasAttribute('data-hide'))hide();
    else if(b.hasAttribute('data-move')){
      const left=host.classList.toggle('ol-left');
      b.textContent=left?'⇥':'⇤';b.title='Перемістити чат '+(left?'праворуч':'ліворуч');
      b.setAttribute('aria-label',b.title);
    }
    else if(b.hasAttribute('data-clear')){
      thread=newThread();threads.set(scope,thread);input.value='';messages();
    }else if(b.dataset.ask)void ask(b.dataset.ask,true);
  });
  host.addEventListener('input',e=>{e.stopPropagation();thread.draft=input.value;status();});
  host.addEventListener('submit',e=>{e.stopPropagation();e.preventDefault();void ask(input.value);});
  host.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'&&!panel.hidden){e.preventDefault();hide();}
    if(e.target===input&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();void ask(input.value);}
  });
  sync();
  return {show};
}
