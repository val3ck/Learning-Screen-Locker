import {recallIcon,bindRecallAppearance} from '../../../shared/recall-design.mjs';
import {tutorChat} from '../../../shared/tutor-luna.js';
import '../../../shared/recall-design.css';
import '../../../shared/tutor-luna.css';
import {dockerCourseTitle,dockerDays,dockerMinutes,dockerUrl,isDockerDay,type DockerCourseAPI,type DockerDay,type DockerProgress,type DockerReport} from '../core/docker-course';
import {composeStarter,lessons} from './lessons';
import {showAssistHighlight} from '../assist-overlay';
import type {AssistTarget} from '../core/study-assist';
import './style.css';

declare global {
  interface Window {
    recallAppearance?: {motion(): Promise<{enabled:boolean}>; onMotion(listener:(enabled:boolean)=>void): void};
    recallDocker: DockerCourseAPI & {
      chooseTerminal(): Promise<void>;
      terminal(): Promise<{selecting: boolean; title?: string}>;
      onAssistHighlight(callback:(target:AssistTarget)=>void):()=>void;
    };
  }
}

import {createWarmup} from '../practice-warmup';
import {dockerDifficulty} from '../core/difficulty';
const warmup=createWarmup();
const api = window.recallDocker;
api.onAssistHighlight(target=>{
  const result=showAssistHighlight(target);
  if(result.needsClarification){const note=document.createElement('aside');note.className='notice';note.setAttribute('role','status');note.textContent=result.reason??'Не вдалося точно визначити місце.';document.body.append(note);setTimeout(()=>note.remove(),5000);}
});
const root = document.querySelector<HTMLElement>('#docker-course')!;
root.innerHTML = `<header class="top"><div class="brand">${recallIcon('terminal')} <span>Docker <small>Recall</small></span></div>
  <div class="course-actions">
    <button data-home type="button" class="secondary" hidden>До курсу</button>
    <button type="button" class="secondary ask" data-show-chat aria-controls="assistant" hidden>Запитати ШІ</button>
  </div></header>
  <div class="shell"><main id="lesson"></main><aside id="assistant" hidden></aside></div>`;
const page = root.querySelector<HTMLElement>('#lesson')!;
const assistant = root.querySelector<HTMLElement>('#assistant')!;
const home = root.querySelector<HTMLButtonElement>('[data-home]')!;
const ask = root.querySelector<HTMLButtonElement>('[data-show-chat]')!;
const escape = (text: string) => text.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const errorText = (error: unknown) => error instanceof Error ? error.message.replace(/^Error invoking remote method .*?: Error: /,'') : String(error);

let progress: DockerProgress | undefined;
let distros: string[] = [];
let chosen = '';
let pending = '';
let warning = '';
let chatOpen = false;
let setupOpen = false;
let checked = false;

const chat = tutorChat(()=>{
  const day = progress?.day;
  if (!day) return {id:'setup',text:'Docker за 3 дні. Підготовка WSL. Дистрибутив: ' + (chosen || progress?.distro || 'ще не вибрано') + '. Стан: ' + warning};
  const lesson = lessons[day];
  const report = progress?.reports[day];
  return {id:'docker-day-' + day,text:[
    dockerDays[day - 1].title, lesson.task, lesson.prompt, 'Папка у WSL: ' + (progress?.directory ?? ''),
    ...lesson.steps.map(step=>[step.title,step.description,step.command,step.result].filter(Boolean).join('\n')),
  ].join('\n'),work:report?'Остання перевірка Docker у WSL (зміни після неї невідомі):\n'+
    report.checks.map(item=>item.label + ' — ' + (item.passed ? 'готово. ' : 'потрібна дія. ') + item.detail).join('\n'):undefined};
},undefined,{rememberScopes:true});

if (chat) {
  assistant.innerHTML = '<button class="secondary chat-close" type="button" data-hide-chat>Закрити чат</button>';
  assistant.append(chat.root);
}

const code = (text: string) => `<div class="code">
  <pre><code>${escape(text)}</code></pre><button type="button" data-copy aria-label="Скопіювати команду">Копіювати</button>
</div>`;

function renderHome(value: DockerProgress) {
  const next = ([1,2,3] as const).find(day=>!value.completed[day]);
  const done = Object.keys(value.completed).length;
  return `<section class="hero recall-block">
    <div><p class="meta">Практика у WSL</p><h1 tabindex="-1">${dockerCourseTitle}</h1>
    <p>Запусти контейнер, збери власний образ і під’єднай PostgreSQL. У всіх трьох вправах ти працюєш з одним сервісом бронювань.</p></div>
    <div class="hero-progress"><b>${done}<small> / 3</small></b><span>вправ завершено</span><progress max="3" value="${done}" aria-label="Прогрес курсу"></progress></div>
  </section>
  <section class="panel setup">
    <div class="section-heading"><h2>${recallIcon('terminal')} Підготовка WSL</h2>${value.prepared?'<span class="good">✓ Папка готова</span>':''}</div>
    ${value.prepared&&!setupOpen
      ?`<p class="location"><code>${escape(value.directory!)}</code><span>${escape(value.distro!)}</span></p><button type="button" class="secondary" data-show-setup ${pending?'disabled':''}>Змінити WSL або повторити підготовку</button>`
      :`<p>Увімкни Docker Desktop, відкрий свій WSL і вибери його нижче. Recall створить папку з готовим бекендом та підготує навчальні образи.</p>
      <div class="controls"><label>Дистрибутив WSL <select aria-label="Дистрибутив WSL" id="distro" ${pending?'disabled':''}>
        ${distros.length?distros.map(name=>`<option ${name===chosen?'selected':''}>${escape(name)}</option>`).join(''):'<option value="">Немає дистрибутивів</option>'}
      </select></label><button type="button" data-prepare ${!distros.length||pending?'disabled':''}>Підготувати проєкт</button>
      <button class="secondary" type="button" data-refresh ${pending?'disabled':''}>Оновити список WSL</button></div>
      <details><summary>Як перевірити Docker у WSL</summary>
      <p>У Docker Desktop відкрий Settings → Resources → WSL Integration, увімкни свій дистрибутив і застосуй зміни. У терміналі WSL запусти ці команди. Перша має показати секцію Server, друга — версію Compose.</p>
      ${code('docker info\ndocker compose version')}</details>`}
    <p id="notice" role="status">${escape(pending || warning)}</p>
  </section>
  <section class="route" aria-label="Вправи курсу">
    ${dockerDays.map((day,index)=>{
      const number = (index + 1) as DockerDay;
      const allowed = value.prepared && (number===1 || value.completed[(number-1) as DockerDay]);
      return `<article class="panel route-card recall-motion-card">
        <p class="meta">День ${number} · ${dockerMinutes} хв</p>
        <h2>${escape(day.title)}</h2><p>${escape(day.outcome)}</p>
        <button type="button" class="${number===next?'primary':'secondary'}" data-day="${number}" ${!allowed||pending?'disabled':''}>${value.completed[number]?'Переглянути':number===next?'Продовжити':'Відкрити'}</button>
      </article>`;
    }).join('')}
  </section>`;
}

function renderReport(report: DockerReport | undefined, day: DockerDay) {
  if (!report) return '';
  const next = day + 1;
  return `<div id="report" class="report ${report.passed?'pass':'retry'}" data-ai-target="feedback" tabindex="-1" role="status">
      <h3>${report.passed?'Вправу зараховано':'Ще є що перевірити'}</h3>
      <ul>${report.checks.map(item=>`<li><strong>${item.passed?'✓':'○'} ${escape(item.label)}</strong><p>${escape(item.detail)}</p></li>`).join('')}</ul>
    </div>
    ${report.passed?`<button type="button" ${next<=3?`data-day="${next}"`:'data-home'}>${next<=3?'До дня '+next:'Завершити курс'}</button>`:''}`;
}

function renderLesson(value: DockerProgress, day: DockerDay) {
  const lesson = lessons[day];
  const {title,focus} = dockerDays[day - 1];
  return `<nav aria-label="Дні курсу" class="day-links">
    ${dockerDays.map((_,i)=>`<button class="secondary" type="button" data-day="${i+1}" ${day===i+1?'aria-current="step"':''} ${(i>0&&!value.completed[i as DockerDay])||pending?'disabled':''}>День ${i+1}${value.completed[(i+1) as DockerDay]?' ✓':''}</button>`).join('')}
  </nav>
  <section class="lesson-intro recall-block"><p class="meta">${escape(focus)} · ${dockerMinutes} хв</p><h1 tabindex="-1">${escape(title)}</h1>
    <p data-ai-target="prompt">${escape(lesson.task)}</p></section>
  <section class="panel work">
    <h2>${recallIcon('terminal')} Папка проєкту</h2>
    <p>У дистрибутиві <strong>${escape(value.distro!)}</strong> перейди в папку вправи. Виконай <code>ls</code> і знайди <code>server.mjs</code> та <code>message.txt</code>.</p>
    ${code("cd '" + value.directory!.replaceAll("'","'\\''") + "'")}
    <button class="secondary" type="button" data-terminal>Вибрати термінал для обліку часу</button><small id="terminal-state" role="status"></small>
  </section>
  <section class="steps" aria-label="Кроки вправи">
    ${lesson.steps.map((step,i)=>`<article class="panel step"><div class="step-number" aria-hidden="true">${i+1}</div>
      <div><h2>${escape(step.title)}</h2><p>${escape(step.description)}</p>
      ${step.command?code(step.command):''}${day===3&&i===0?`<details><summary>Шаблон compose.yaml</summary>${code(composeStarter)}</details>`:''}
      ${step.result?`<p class="expected"><strong>Що має вийти</strong> ${escape(step.result)}</p>`:''}</div></article>`).join('')}
  </section>
  <section class="panel work">
    <h2>${recallIcon('check')} Перевір результат</h2>
    ${day===3?`<p>Назва твого навчального бронювання</p>${code(value.booking)}`:''}
    <div class="controls"><button type="button" data-site class="secondary">Відкрити сервіс ↗</button>
    <button type="button" data-check data-ai-target="check" ${pending?'disabled':''}>Перевірити</button></div>
    <p id="notice" role="status">${escape(pending || warning)}</p>
    ${renderReport(value.reports[day],day)}
    <details><summary>Що робити, якщо застряг</summary><p>${escape(lesson.diagnosis)}</p></details>
  </section>`;
}

function render() {
  home.hidden = !progress?.day;
  home.disabled = !!pending;
  if (!progress) {
    page.innerHTML = `<p class="panel" role="status">${escape(warning || 'Завантажую курс…')}</p>`;
    return;
  }
  page.innerHTML = progress.day ? renderLesson(progress,progress.day) : renderHome(progress);
  if(!progress.day&&progress.prepared)warmup(page,dockerDifficulty(progress));
  ask.hidden = !chat;
  assistant.hidden = !chatOpen;
  root.classList.toggle('chat-open',chatOpen);
  chat?.refresh();
  if (checked) { page.querySelector<HTMLElement>('#report')?.focus(); checked = false; }
}

async function fetchDistros() {
  distros = await api.distros();
  if (!distros.includes(chosen)) chosen = progress?.distro && distros.includes(progress.distro) ? progress.distro : distros[0] ?? '';
  if (!distros.length) warning = 'Recall не знайшов встановлений дистрибутив WSL.';
}

async function change(status: string, work: () => Promise<void>, focusTitle = false) {
  if (pending) return;
  pending = status;
  warning = '';
  render();
  try { await work(); }
  catch (error) { warning = errorText(error); }
  finally {
    pending = '';
    render();
    if (focusTitle) page.querySelector<HTMLElement>('h1')?.focus();
  }
}

async function showTerminal() {
  const label = page.querySelector<HTMLElement>('#terminal-state');
  if (!label) return;
  const state = await api.terminal().catch(()=>null);
  label.textContent = state?.selecting ? 'Перемкнися у свій термінал протягом 12 секунд.' : state?.title ? 'Рахуємо час у вікні «' + state.title + '».' : '';
}

root.addEventListener('change',event=>{
  const select = event.target as HTMLSelectElement;
  if (select.id === 'distro') chosen = select.value;
});

root.addEventListener('click',async event=>{
  const button = (event.target as HTMLElement).closest('button');
  if (!button || !progress) return;
  if (button.hasAttribute('data-copy')) {
    const text = button.parentElement?.querySelector('code')?.textContent;
    if (!text) return;
    try { await navigator.clipboard.writeText(text); button.textContent = 'Скопійовано'; }
    catch { button.textContent = 'Виділи текст'; }
    return;
  }
  if (button.hasAttribute('data-show-chat') || button.hasAttribute('data-hide-chat')) {
    chatOpen = button.hasAttribute('data-show-chat');
    assistant.hidden = !chatOpen;
    root.classList.toggle('chat-open',chatOpen);
    if (chatOpen) chat?.prefill('');
    else ask.focus();
    return;
  }
  if (button.hasAttribute('data-show-setup')) {
    setupOpen = true;
    return change('Шукаю WSL…',fetchDistros);
  }
  if (button.hasAttribute('data-refresh')) return change('Шукаю WSL…',fetchDistros);
  if (button.hasAttribute('data-prepare')) return change('Готую папку й образи. Перше завантаження може тривати кілька хвилин…',async()=>{
    progress = await api.prepare(chosen);
    setupOpen = false;
  });
  const day = Number(button.dataset.day);
  if (isDockerDay(day) || button.hasAttribute('data-home')) return change('Відкриваю…',async()=>{
    progress = await api.select(isDockerDay(day)?day:null);
    window.scrollTo(0,0);
  },true);
  const current = progress.day;
  if (!current) return;
  if (button.hasAttribute('data-check')) return change('Перевіряю навчальний проєкт у WSL…',async()=>{
    progress = await api.check(current);
    checked = true;
  });
  if (button.hasAttribute('data-site')) {
    try { await api.openSite(current); }
    catch (error) { warning = errorText(error); render(); }
  }
  if (button.hasAttribute('data-terminal')) {
    try { await api.chooseTerminal(); await showTerminal(); }
    catch (error) { warning = errorText(error); render(); }
  }
});

setInterval(()=>void showTerminal(),1000);
bindRecallAppearance();

render();
async function start() {
  try {
    progress = await api.progress();
    chosen = progress.distro ?? '';
    if (!progress.prepared) await fetchDistros();
  } catch (error) { warning = errorText(error); }
  render();
}
void start();

(window as unknown as {recallDocker?:{onAssistTarget?(callback:(target?:AssistTarget)=>void):void}}).recallDocker?.onAssistTarget?.(target=>{
  const fallback:AssistTarget={key:'feedback',selector:'#report',confidence:0.95,label:'Результат перевірки'};
  const result=showAssistHighlight(target??fallback);
  if(result.needsClarification){
    const note=document.createElement('aside');note.className='notice';note.setAttribute('role','status');
    note.textContent=result.reason??'Не вдалося точно визначити місце.';document.body.append(note);setTimeout(()=>note.remove(),5000);
  }
});
