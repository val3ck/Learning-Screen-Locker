import './field.css';
import {traceButton} from './trace-dialog';
import type {ToolId} from './traces';
import {startTools} from './field-start';
import {inventoryTools} from './field-inventory';
import {mediaTools} from './field-media';
import {editorTools} from './field-editor';
import type {Day} from './types';
import type {Notebook} from './progress';
import {esc,date,icon,num} from './ui';
import {illustrations} from './illustrations';
import {practices} from './practices';

const tools={...startTools,...inventoryTools,...mediaTools,...editorTools};

// The pin position and tilt are attached to a source, independent of its evidence status.
export function fieldBoard(d:Day,n:Notebook,kind:ToolId){
  const tool=tools[d.id], state=n.field, practice=practices[d.id];
  const marks=n.pins.length;
  return `<div class="field-map" data-chapter="${Math.ceil(d.id/4)}">
    <div class="field-ticket">
      <div class="field-top"><span>${icon('map')} ${state?.won?'Загадку розгадано':'Польове завдання'} · ${num(d.id)}</span>
        <span>${state?.won?'✓':num(d.sources.length)+' джерел'}</span></div>
      <h2>${esc(tool.name)}</h2><p>${esc(tool.brief)}</p>
      <div class="field-opts"><button data-act="investigate">${state?.won?'Зіграти ще раз':'Почати розслідування'} ${icon('arrow')}</button>
      <button data-act="folder">${icon('file')} У Провіднику</button></div>
      ${traceButton(n,kind)}
    </div>
    <div class="field-wall">
      <div class="field-top"><span>${icon('pin')} Дошка джерел</span><span>Докази　${marks} / ${d.evidence.length}</span></div>
      <div class="field-cards" style="--slots:${d.sources.length}">
        ${d.sources.map((s,i)=>{
          const held=n.pins.includes(s.id);
          return `<button class="field-clipping" data-file="${s.id}" data-held="${held}" title="${esc(s.title)}" aria-label="Відкрити джерело · ${esc(s.title)}${held?' · долучено':''}">
            <i></i><small>${held?'✓ ':''}${date(s.date)}</small>
            ${illustrations[s.id]?`<span class="field-print">${illustrations[s.id]}</span>`:
              `<span class="field-type">${icon(s.raw?'file':s.rows?'book':'quote')} ${esc(s.kind)}</span>`}
            <strong>${esc(s.title)}</strong></button>`;
        }).join('')}
      </div>
      <div class="field-legend"><span>Відкрий картку й долучи потрібний доказ.</span><span>Перевірки　${n.solved.length} / ${d.checks.length}</span></div>
    </div>
  </div>
  <details class="field-practice"><summary>${icon('book')} Як повторити у власних інструментах?</summary>
    <p>Натисни «У Провіднику» й відкрий <code>index.html</code>. ${esc(practice[1])}</p>
    <small>Це локальні навчальні матеріали. Адреси, люди й події вигадані. Працюй з файлами на диску.</small></details>`;
}

let active:HTMLDialogElement|undefined;
export function closeTool(){
  if(!active)return;
  active.onclose=null;
  active.close();
  active.remove();
  active=undefined;
}
export function startTool(d:Day,n:Notebook,save:()=>void,record:(query?:string)=>void,refresh:(trace:boolean)=>void){
  closeTool();
  const tool=tools[d.id],progress=n.field??={won:false,misses:0,hinted:false};
  const modal=active=document.createElement('dialog');
  modal.className='field-dialog';
  modal.setAttribute('aria-labelledby','lab-title');
  modal.innerHTML=`<div class="field-header"><div><small>СПРАВА ${num(d.id)}　/　${esc(d.title)}</small>
    <h2 id="lab-title">${esc(tool.name)}</h2></div>
    <button aria-label="Закрити інструмент" data-leave>×</button></div>
    <div class="field-work"><p class="field-goal">${esc(tool.brief)}</p>
      <details class="field-walk" open><summary>Як працює інструмент</summary><p>${esc(tool.guide)}</p></details>
      <div class="field-host"></div>
      <div class="field-feedback" role="status" aria-live="polite"></div>
      <div class="field-tip"><button data-nudge>Підказка</button><span hidden>${esc(tool.hint)}</span></div>
      <div class="field-end" hidden><div><small>✓ ЗАГАДКУ РОЗГАДАНО</small><p>${esc(tool.lesson)}</p></div>
        <button class="primary" data-resume>${n.trace?.solved?'До доказів':'Доказ із файлів'} ${icon('arrow')}</button></div></div>`;
  document.body.append(modal);
  const $=(selector:string)=>modal.querySelector<HTMLElement>(selector)!;
  $('[data-leave]').onclick=()=>modal.close();
  $('[data-resume]').onclick=()=>modal.close('continue');
  $('[data-nudge]').onclick=()=>{
    progress.hinted=true;save();$('[data-nudge]').hidden=true;$('.field-tip span').hidden=false;
    $('.field-tip').scrollIntoView({block:'nearest'});
  };
  let complete=false;
  const host=$('.field-host'),status=$('.field-feedback');
  function miss(text:string){
    if(complete||active!==modal)return;
    if(text){progress.misses++;save();}
    status.textContent=text;
    if(text)status.scrollIntoView({block:'nearest'});
  }
  function win(query?:string){
    if(complete||active!==modal)return;
    complete=true;
    progress.won=true;
    record(query);
    save();
    status.textContent='';
    host.inert=true;
    $('.field-tip').hidden=true;
    $('.field-end').hidden=false;
    $('[data-resume]').focus({preventScroll:true});
    $('.field-end').scrollIntoView({block:'nearest'});
  }
  modal.onclose=()=>{
    modal.remove();
    if(active!==modal)return;
    active=undefined;
    refresh(modal.returnValue==='continue'&&!n.trace?.solved);
  };
  modal.showModal();
  tool.mount(host,d,win,miss);
}
