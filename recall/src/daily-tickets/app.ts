import {bindRecallAppearance,recallIcon} from '../../../shared/recall-design.mjs';
import {tutorChat} from '../../../shared/tutor-luna.js';
import '../../../shared/recall-design.css';
import '../../../shared/tutor-luna.css';
import '../docker-course/style.css';
import './style.css';
import {createWarmup} from '../practice-warmup';
import {ticketDifficulty} from '../core/difficulty';
const warmup=createWarmup();
import type {TicketView} from '../core/daily-tickets';
import {showAssistHighlight} from '../assist-overlay';
import type {AssistTarget} from '../core/study-assist';

declare global {
  interface Window {
    recallTickets:{invoke(action:string,value?:unknown):Promise<unknown>;clock(listener:(elapsed:number)=>void):void;onAssistHighlight(callback:(target:AssistTarget)=>void):()=>void};
  }
}
bindRecallAppearance();
const api=window.recallTickets;
api.onAssistHighlight(target=>{
  const result=showAssistHighlight(target);
  if(result.needsClarification){const note=document.createElement('aside');note.className='notice';note.setAttribute('role','status');note.textContent=result.reason??'Не вдалося точно визначити місце.';document.body.append(note);setTimeout(()=>note.remove(),5000);}
});
const root=document.querySelector<HTMLElement>('#tickets')!;
root.innerHTML=`<header class="top"><div class="brand">${recallIcon('task')} Щоденні тікети</div>
  <span id="clock" aria-label="Час заняття"></span></header>
  <div class="ticket-layout"><div class="board" id="board"></div><aside class="work" id="work"></aside></div>
  <div id="ticket-luna" hidden></div>`;
const board=root.querySelector<HTMLElement>('#board')!;
const work=root.querySelector<HTMLElement>('#work')!;
const clock=root.querySelector<HTMLElement>('#clock')!;
const luna=root.querySelector<HTMLElement>('#ticket-luna')!;
let view:TicketView|undefined;
let pending='';
let error='';
let suggestions:{number:number;title:string}[]|undefined;
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const button=(action:string,label:string,value?:string,kind='secondary')=>
  `<button type="button" class="${kind}" data-do="${action}" ${value===undefined?'':`data-value="${escape(value)}"`} ${pending?'disabled':''}>${label}</button>`;
const getProject=()=>view?.projects.find(p=>p.id===view?.state.series.at(-1));
const getTicket=()=>getProject()?.tickets.find(t=>t.id===view?.state.active?.ticket);
const chat=tutorChat(()=>{
  const ticket=getTicket(),report=ticket&&view?.state.results[ticket.id]?.report;
  return {id:ticket?.id??'tickets',text:[getProject()?.repo,ticket?.title,ticket?.description,...ticket?.checks??[],
  ].filter(Boolean).join('\n'),work:report?'Остання перевірка тікета (зміни після неї невідомі):\n'+
    report.rows.map(row=>row.label+' — '+(row.ok?'пройдено':'не пройдено')+' · '+row.detail).join('\n'):undefined};
},undefined,{rememberScopes:true});
if(chat){
  luna.innerHTML='<button type="button" class="secondary" data-do="hide-chat">Закрити чат</button>';
  luna.append(chat.root);
}

function time(ms:number){
  return Math.floor(ms/60_000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
}
function showTime(){
  if(!view)return;
  const {minutes,state}=view;
  const cap=(minutes??0)*60_000;
  clock.textContent=minutes===null?'У своєму темпі':time(state.extended?state.elapsed:Math.min(state.elapsed,cap))+' / '+time(cap);
  const expiry=root.querySelector<HTMLElement>('#ticket-expiry');
  if(expiry)expiry.hidden=minutes===null||state.extended||state.elapsed<cap;
}

function render(){
  const project=getProject(),state=view?.state;
  if(!project||!state){work.innerHTML=`<div class="panel"><p role="status">${escape(error||'Відкриваю тікети…')}</p></div>`;return;}
  const ticket=getTicket();
  const next=project.tickets.find(item=>!state.results[item.id]?.report.passed);
  const result=ticket&&state.results[ticket.id],done=project.tickets.length-project.tickets.filter(item=>!state.results[item.id]?.report.passed).length;
  board.innerHTML=`<section class="panel ticket-board">
    <div class="meta">Серія ${state.series.length} · ${done}/${project.tickets.length} тікетів</div>
    <h1>${escape(project.repo.split('/')[1])}</h1>
    <progress max="${project.tickets.length}" value="${done}" aria-label="Прогрес серії"></progress>
    <ol>${project.tickets.map(item=>`<li class="${item.id===ticket?.id?'selected':item===next?'available':''}">
      <strong>${escape(item.title)}</strong>
      <small>${item.historical?'З історії проєкту':'Навчальний тікет від ШІ'} · ${state.results[item.id]?.report.passed?'Зараховано':item===ticket?'У роботі':item===next?'Доступний':'Далі у серії'}</small>
    </li>`).join('')}</ol>
    <div class="actions">${button('source','Вихідний проєкт ↗','project')}
      ${!next&&state.series.length<view!.projects.length?button('next-series','Наступний проєкт →',undefined,'primary'):''}
    </div>
  </section>`;
  work.innerHTML=`<p id="ticket-status" class="ticket-status" role="status">${escape(error||pending)}</p>
    <section id="ticket-expiry" class="panel ticket-expiry" hidden>
      <h2>Час заняття сплив</h2>
      <div class="actions">${button('continue','Продовжити зараз',undefined,'primary')}${button('stop','На сьогодні досить')}</div>
    </section>
    ${ticket?`<section class="panel ticket-task">
      <div class="meta">${ticket.historical?'Історична задача · окрема папка':'Навчальний тікет від ШІ'}</div>
      <h2 data-ai-target="prompt">${escape(ticket.title)}</h2><p>${escape(ticket.description)}</p>
      <h3>Що має працювати</h3><ul>${ticket.checks.map(check=>`<li>${escape(check)}</li>`).join('')}</ul>
      <div class="actions">${button('folder','Робоча папка ↗')}${ticket.historical?button('project-folder','Моя основна копія ↗'):''}
      ${chat?button('show-chat','Запитати Luna'):''}</div>
      <p class="ticket-path"><code>${escape(view?.folder)}</code>${view?.branch?`<br>Гілка <code>${escape(view.branch)}</code>`:''}</p>
      <details><summary>Як запустити проєкт і написати тест</summary>
        <p>Відкрий робочу папку у своєму редакторі. У її терміналі запусти <code>${escape(project.start)}</code>.</p>
        <p>Створи <code>recall-${ticket.id}.test.mjs</code> у корені. Дай тесту назву <code>${ticket.id}</code>. Для першої перевірки можеш імпортувати <code>observe</code> з <code>./recall-observe.mjs</code>. Ця функція повертає поведінку проєкту для поточного тікета.</p>
        <pre><code>import test from 'node:test'
import assert from 'node:assert/strict'
import { observe } from './recall-observe.mjs'

test('${ticket.id}', async () => {
  const actual = await observe('${ticket.id}')
  // Самостійно додай assert.equal(actual, очікуванеЗначення)
})</code></pre>
        <p>Штатні тести у твоєму терміналі запускає <code>${escape(project.testCommand)}</code>.</p>
      </details>
      <div class="actions">${result?.report.passed?'':button('check','Перевірити',undefined,'primary')}
        ${result?.report.passed&&ticket.historical?button('source','Порівняти з виправленням авторів ↗','solution'):''}
        ${ticket.historical&&ticket.historical.issue!==ticket.historical.pull?button('source','Початковий тікет ↗','issue'):''}</div>
      ${result?`<section class="ticket-report" data-ai-target="feedback"><h3>${result.report.passed?(result.assisted?'Зараховано з допомогою':'Зараховано'):'Результат перевірки'}</h3>
        ${result.report.rows.map(row=>`<details ${row.ok?'':'open'}><summary>${row.ok?'✓':'○'} ${escape(row.label)}</summary>
         <pre>${escape(row.detail)}</pre></details>`).join('')}</section>`:''}
    </section>`:''}
    ${next&&(!ticket||result?.report.passed)?`<section class="panel ticket-preview">
      <div class="meta">Тікет ${project.tickets.indexOf(next)+1} із ${project.tickets.length}</div>
      <h2>${escape(next.title)}</h2>
      <p>${escape(next.description)}</p>${button('take','Взяти тікет',next.id,'primary')}</section>`:''}
    ${project.tickets.some(t=>state.results[t.id]?.report.passed&&!state.results[t.id]?.assisted)?`<section class="panel">
      <h2>Відкриті задачі на GitHub</h2>
      <p>Поглянь на вимоги й правила участі проєкту перед початком роботи.</p>
      <div class="actions">${button('live-search','Знайти схожі задачі')}</div>
      ${suggestions?.length?suggestions.map(item=>`<div class="live-option"><strong>#${item.number} ${escape(item.title)}</strong>
      ${button('live-take','Взяти',String(item.number))}</div>`).join(''):suggestions?'Схожих доступних задач зараз немає.':''}
      </section>`:''}
    ${state.live?`<section class="panel ticket-live">
      <div class="meta">${escape(state.live.repo)} #${state.live.number}</div>
      <h2>${escape(state.live.title)}</h2>
      <p>${{available:'Локальна робота',published:'PR опубліковано',merged:'Зміни прийнято',closed:'Закрито на GitHub',claimed:'Хтось уже працює'}[state.live.status]}</p>
      ${state.live.issueState?`<p>Тікет на GitHub · ${state.live.issueState==='closed'?'закритий':'відкритий'}</p>`:''}
      <div class="actions">${button('source','Задача на GitHub ↗','live')}${button('live-folder','Робоча папка ↗')}</div>
      <p>Додай <code>recall-issue-${state.live.number}.test.mjs</code> з тестом <code>issue-${state.live.number}</code>. Зроби коміт і перевір його локально. Потім відправ гілку <code>issue-${state.live.number}</code> у свою копію проєкту.</p>
      <div class="actions">${button('live-check','Перевірити локально')}</div>
      ${state.live.report?`<section class="ticket-report"><h3>${state.live.report.passed?'Практику зараховано':'Результат локальної перевірки'}</h3>
        ${state.live.report.rows.map(row=>`<details ${row.ok?'':'open'}><summary>${row.ok?'✓':'○'} ${escape(row.label)}</summary><pre>${escape(row.detail)}</pre></details>`).join('')}</section>`:''}
      <label>Твоя копія на GitHub <input id="fork" placeholder="username/repository"></label>
      <div class="actions">${button('live-pr','Підготувати PR ↗')}</div>
      <label>Номер опублікованого PR <input id="pr-no" value="${state.live.pr??''}" type="number" min="1"></label>
      <div class="actions">${button('live-refresh','Оновити стан GitHub')}</div>
    </section>`:''}`;
  if(!ticket||result?.report.passed)warmup(work,ticketDifficulty(state).filter(row=>state.results[row.taskId]?.report.passed));
  showTime();
}

root.addEventListener('click',async event=>{
  const control=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
  if(!control||pending)return;
  const action=control.dataset.do!;
  if(action==='show-chat'||action==='hide-chat'){luna.hidden=action==='hide-chat';if(!luna.hidden)chat?.refresh();return;}
  let value:unknown=control.dataset.value;
  if(action==='live-take')value=Number(value);
  if(action==='live-pr')value=root.querySelector<HTMLInputElement>('#fork')?.value.trim();
  if(action==='live-refresh'){
    const input=root.querySelector<HTMLInputElement>('#pr-no')?.value;
    value=input?Number(input):undefined;
  }
  const fieldValues=['fork','pr-no'].map(id=>root.querySelector<HTMLInputElement>('#'+id)?.value);
  pending=action==='take'||action==='live-take'?'Готую репозиторій і залежності…':action==='check'?'Перевіряю обидві версії…':action==='live-check'?'Запускаю локальні тести…':'Виконую…';
  error='';render();
  try{
    const response=await api.invoke(action,value);
    if(action==='live-search')suggestions=response as typeof suggestions;
    if(response&&typeof response==='object'&&'projects' in response)view=response as TicketView;
    if(action==='next-series')suggestions=undefined;
    chat?.refresh();
  }catch(failure){
    error=(failure instanceof Error?failure.message:String(failure)).replace(/^Error invoking remote method .*?: Error: /s,'');
  }finally{
    pending='';render();
    // Focus refreshes and clock ticks must not replay a ticket change or a submitted check.
    if(!error&&document.documentElement.dataset.recallMotion==='on'){
      if(action==='take'){
        board.querySelector('li.selected')?.classList.add('ticket-selected-now');
        work.querySelector('.ticket-task')?.classList.add('recall-enter');
      }else if(action==='next-series')board.querySelector('.ticket-board')?.classList.add('recall-enter');
      else if(action==='live-take')work.querySelector('.ticket-live')?.classList.add('recall-enter');
      else if(action==='check'||action==='live-check'){
        const area=action==='check'?'.ticket-task':'.ticket-live';
        work.querySelector(area+' .ticket-report')?.classList.add('recall-result');
      }
    }
    ['fork','pr-no'].forEach((id,index)=>{
      const field=root.querySelector<HTMLInputElement>('#'+id);
      if(field&&fieldValues[index]&&(index===0||!view?.state.live?.pr))field.value=fieldValues[index]!;
    });
  }
});
api.clock(elapsed=>{if(view){view.state.elapsed=elapsed;showTime();}});
window.addEventListener('focus',()=>{if(!pending)void load();});
async function load(){
  try{view=await api.invoke('view') as TicketView;}
  catch(failure){error=String(failure);}
  render();
}
void load();
