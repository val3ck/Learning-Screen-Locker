import './trace.css';
import {toolNames,type ToolId,type TraceBook} from './traces';
import type {Notebook,Progress} from './progress';
import type {Day} from './types';
import {esc,icon,num} from './ui';

import {intros} from './trace-guide';

export function traceButton(n:Notebook,tool:ToolId){
  const done=n.trace?.solved;
  return `<button class="trace-key" data-act="trace" data-solved="${!!done}">${icon(done?'ok':'file')}<span>${done?'Доказ із файлів знайдено':'Доказ із файлів'}</span><b>${toolNames[tool]}</b></button>`;
}

let current:HTMLDialogElement|undefined;
export function closeTrace(){
  if(!current)return;
  current.onclose=null;current.close();current.remove();current=undefined;
}

export function traceDialog(day:Day,n:Notebook,p:Progress,book:TraceBook,save:(later?:boolean)=>void,refresh:()=>void){
  closeTrace();
  const id=day.id, t=book[id], intro=intros[t.tool];
  const first=!Object.entries(p.cases).some(([k,item])=>item.trace&&book[Number(k)]?.tool===t.tool);
  const state=n.trace??={draft:'',solved:false,misses:0,hinted:false};
  if(first)save();
  const modal=current=document.createElement('dialog');
  modal.className='field-dialog trace-dialog';
  modal.setAttribute('aria-labelledby','trace-title');
  modal.innerHTML=`
    <div class="field-header"><div><small>СПРАВА ${num(id)}　/　ЗАКРИТА ТЕКА</small>
      <h2 id="trace-title">Доказ із файлів · ${toolNames[t.tool]}</h2></div>
      <button data-exit aria-label="Повернутись до справи">×</button></div>
    <div class="field-work">
      <p class="field-goal">${esc(t.task)}</p>
      <div class="trace-files">${t.names.map(name=>`<code>${icon('file')}${esc(name)}</code>`).join('')}</div>
      <div class="trace-actions">
        <button class="primary" data-terminal><b aria-hidden="true">〉_</b> Відкрити PowerShell</button>
        <button data-browse>${icon('file')} Відкрити теку</button>
      </div>
      <div class="trace-note" role="status">Термінал відкриється в lab-v1. ExifTool і ripgrep вже додані до цього сеансу. Команди ти вводиш самостійно.</div>
      <details class="trace-guide" ${first?'open':''}>
        <summary>${icon('book')} ${first?'Перше знайомство':'Як користуватись'} · ${toolNames[t.tool]}</summary>
        <p>${esc(intro.use)} Скопіюй приклад у PowerShell, встав через Ctrl + V і натисни Enter.</p>
        <div class="trace-command"><code>${esc(intro.demo)}</code><button data-copy>Копіювати</button></div>
        <p>${esc(intro.effect)}</p><p>${esc(intro.next)}</p>
        <small>Приклад працює з файлами в demo. Доказ шукай у матеріалах справи вище.</small>
      </details>
      <form class="trace-answer" ${state.solved?'hidden':''}>
        <label for="trace-value">${esc(t.label)}</label>
        <div><input id="trace-value" type="text" required maxlength="120" autocomplete="off" spellcheck="false" placeholder="Що вдалося знайти?">
          <button class="primary" type="submit">Перевірити доказ</button></div>
      </form>
      <div class="field-feedback" role="status"></div>
      <div class="field-tip" ${state.solved?'hidden':''}><button data-tip ${state.hinted?'hidden':''}>Підказка</button><span ${state.hinted?'':'hidden'}>${esc(t.hint)}</span></div>
      <div class="field-end" hidden><div><small>✓ ДОКАЗ ПІДТВЕРДЖЕНО</small><p></p></div>
        <button class="primary" data-return>До справи ${icon('arrow')}</button></div>
    </div>`;
  document.body.append(modal);
  const $=<T extends HTMLElement=HTMLElement>(s:string)=>modal.querySelector<T>(s)!;
  const input=$<HTMLInputElement>('#trace-value'),form=$<HTMLFormElement>('form');
  const note=$('.trace-note'),status=$('.field-feedback');
  modal.onclose=()=>{
    modal.remove();
    if(current!==modal)return;
    current=undefined;save();refresh();
  };
  $('[data-exit]').onclick=$('[data-return]').onclick=()=>modal.close();
  $('[data-tip]').onclick=()=>{
    state.hinted=true;save();$('[data-tip]').hidden=true;$('.field-tip span').hidden=false;
  };
  $('[data-copy]').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(intro.demo);
      $('[data-copy]').textContent='Скопійовано';
    }catch{note.textContent='Виділи команду в прикладі й натисни Ctrl + C.';}
  };
  for(const button of modal.querySelectorAll<HTMLButtonElement>('.trace-actions button')){
    const terminal=button.hasAttribute('data-terminal');
    button.onclick=async()=>{
      button.disabled=true;
      note.textContent='Готую навчальні файли…';
      try{
        const path=await window.osint.openTrace(id,terminal);
        note.textContent=(terminal?'Робоча тека PowerShell · ':'Файли справи · ')+path;
      }catch{
        note.textContent='Не вдалося відкрити '+(terminal?'PowerShell. Спробуй «Відкрити теку».':'теку. Перевір доступ до «Завантажень» і вільне місце.');
      }finally{button.disabled=false;}
    };
  }
  input.value=state.draft;
  input.oninput=()=>{state.draft=input.value;save(true);status.textContent='';};
  async function check(){
    const submit=$<HTMLButtonElement>('button[type=submit]');
    if(submit.disabled)return;
    submit.disabled=true;
    const value=input.value;
    try{
      const result=await window.osint.checkTrace(id,value);
      if(current!==modal||input.value!==value)return;
      if(!result.ok){
        if(state.solved)return;
        state.misses++;save();
        status.textContent='Поки не збігається. Звір джерело та формат поля. '+(state.misses>1?'Можна відкрити підказку нижче.':'');
        input.focus();
        return;
      }
      state.solved=true;state.draft=result.answer;save();
      status.textContent='';form.hidden=true;$('.field-tip').hidden=true;
      $('.field-end p').textContent=result.answer+' · '+result.lesson;
      $('.field-end').hidden=false;
      $('[data-return]').focus();
    }catch{status.textContent='Не вдалося перевірити доказ. Повтори спробу.';}
    finally{submit.disabled=false;}
  }
  form.onsubmit=e=>{e.preventDefault();void check();};
  modal.showModal();
  if(state.solved)void check();
}
