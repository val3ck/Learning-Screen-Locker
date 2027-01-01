import {tutorExcerpt} from '/luna-chat.js';
import {recallIcon,watchRecallMotion} from '/recall-interface/design.mjs';
watchRecallMotion();

const token=location.hash.slice(1);
const root=document.querySelector('#course');
const session=window.recallLinuxSession;
const drafts=new Map();
const workspaces=new Map();
const positions=new Map();
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const excerpt=value=>String(value??'').trim().slice(0,160)||'Порожній вивід';
let view,selected,report,working=false,polling=false,terminalSelected=false,changingDistro=false;
const current=()=>view?.lessons.find(lesson=>lesson.id===selected);
const workspace=()=>workspaces.get(selected);
const position=()=>positions.get(selected)??0;
const quote=value=>"'"+value.replaceAll("'","'\"'\"'")+"'";
const needsLab=id=>['processes','http','service','incident'].includes(id);
const notice=message=>{const node=root.querySelector('#notice');if(node)node.textContent=message;};
const errorText=error=>error.message.replace(/^Error invoking remote method .*?: Error: /,'');
let terminalText='Вибери вікно WSL для обліку часу.';
let distroChoices=[];

async function api(action,extra={}){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Git-Tutor-Token':token},
    body:JSON.stringify({action,...extra})});
  const body=await response.json();
  if(!response.ok)throw Error(body.error||'Не вдалося виконати дію.');
  return body;
}

function guideSteps(){
  const lesson=current(), lab=workspace();
  return [
    {title:'Підготуй навчальні файли',
      instruction:lesson.id==='shell'
        ?'Recall створить навчальний README.txt у твоєму WSL. README.md у папці з кодом тренажера належить самому проєкту.'
        :'Recall підготує файли для цієї вправи у твоєму WSL.'},
    {title:'Перейди в папку вправи',
      instruction:'Виконай команду в терміналі WSL. cd змінює поточну папку. Лапки зберігають шлях з пробілами як один аргумент.',
      command:lab?'cd '+quote(lab.folder):'',
      expected:'При успішному переході cd нічого не друкує.'},
    ...lesson.steps,
  ];
}
function tutorContext(){
  const step=guideSteps()[position()], lab=workspace();
  const failures=report?.checks?.filter(row=>!row.passed).slice(0,3)
    .map(row=>`${row.name}: очікували ${row.expected}; отримали ${row.actual}`).join('\n');
  const source=report?.source, draft=drafts.get(selected);
  const work=[
    draft!==undefined?'Поточна чернетка команди у Recall:\n'+
      (tutorExcerpt(draft,source?2050:2600,root.querySelector('#solution')?.selectionStart)||'Порожнє поле.'):'',
    source&&source!==draft?'Версія останньої перевірки:\n'+tutorExcerpt(source,draft?690:2100):'',
    source&&source===draft?'Перевірено поточну чернетку.':'',
    failures?'Остання перевірка:\n'+tutorExcerpt(failures,610):'',
    report?.technical?tutorExcerpt(report.message,200):'',
  ].filter(Boolean).join('\n');
  return {id:selected,work,text:[current().title,'Мета вправи: '+current().task,
    lab?`Підготовлена папка: ${lab.folder}. WSL: ${view.distro}. Користувач WSL: ${lab.user}. Навчальні файли: ${lab.files.join(', ')||'без вхідних файлів'}.`
      :'Курс ще не підтвердив підготовку файлів. Перший крок: натиснути «Підготувати файли» в Recall. Проєктний README.md не є навчальним файлом.',
    `Поточний крок: ${step.title}\n${step.instruction}`,
    step.command?'Команда для поточного кроку: '+step.command:'',
    step.expected?'Що очікувати: '+step.expected:'',
  ].filter(Boolean).join('\n').slice(0,5000)};
}
function syncTutor(){
  if(session&&current())void session.context(tutorContext()).catch(()=>{});
}
async function openTutor(review){
  try{await session.openChat(tutorContext(),review);}
  catch(error){notice(errorText(error));}
}

function reportMarkup(){
  if(!report)return '';
  if(report.technical)return `<section class="report report-warning recall-result" aria-labelledby="report-title">
    <h2 id="report-title" tabindex="-1">Повтори перевірку</h2><p>${escape(report.message)}</p></section>`;
  const status=report.passed?(report.stage==='local'?'Локальні тести пройшли':'Вправу зараховано'):'Спробуй ще раз';
  const checks=report.checks||[];
  const mismatch=checks.find(check=>!check.passed);
  const index=view.lessons.findIndex(lesson=>lesson.id===selected);
  const canAdvance=report.passed&&current().passed&&index<view.available;
  return `<section class="report recall-result ${report.passed?'report-success':'report-warning'}" aria-labelledby="report-title">
    <h2 id="report-title" tabindex="-1">${recallIcon(report.passed?'check':'pending')} ${escape(status)}</h2>
    ${mismatch?`<p class="test-name">${escape(mismatch.name)}</p>
      <dl class="test-summary"><div><dt>Очікували</dt><dd>${escape(excerpt(mismatch.expected))}</dd></div>
      <div><dt>Отримали</dt><dd>${escape(excerpt(mismatch.actual))}</dd></div></dl>`:''}
    ${checks.length?`<details><summary>Усі результати тестів</summary><ul class="checks">${checks.map(check=>`
      <li><strong>${check.passed?'Пройдено':'Розбіжність'} · ${escape(check.name)}</strong>
      ${check.passed?'':`<small>Очікували</small><pre>${escape(check.expected)}</pre><small>Отримали</small><pre>${escape(check.actual)}</pre>`}</li>`).join('')}</ul></details>`:''}
    <div class="actions">
      ${session&&report.source?'<button type="button" id="ai-review">Запитати Luna</button>':''}
      ${canAdvance?'<button type="button" class="primary" id="next-lesson">Наступне заняття →</button>':''}
    </div>
  </section>`;
}
function setupMarkup(){
  return `<section class="setup-screen" aria-labelledby="screen-title">
    <header class="setup-head">
    <h1 id="screen-title"><span class="terminal-mark recall-course-icon" aria-hidden="true">${recallIcon('terminal')}</span>${changingDistro?'Налаштування WSL':'Підключення WSL'}</h1>
    <p class="intro">Вибери Linux, у якому будеш практикуватися. Recall підготує окрему папку для кожної вправи.</p>
    </header>
    <ol class="setup-steps">
      <li><strong>Знайди дистрибутив</strong><div class="actions">
        <button type="button" id="find-distros" class="${distroChoices.length?'':'primary'}">Знайти WSL</button>
        <label ${distroChoices.length?'':'hidden'}>Дистрибутив
          <select id="distros">${distroChoices.map(name=>`<option ${name===view.distro?'selected':''}>${escape(name)}</option>`).join('')}</select>
        </label>
      </div></li>
      <li><strong>Підключи дистрибутив</strong><p>На початку вправи Recall покаже, як відкрити саме цей Linux у терміналі.</p>
        <button type="button" class="primary" id="install-cli" ${distroChoices.length?'':'disabled'}>Підключити WSL</button></li>
    </ol>
    <p id="notice" role="status"></p>
    ${view.distro?'<button type="button" id="back-to-lesson">Повернутися до уроку</button>':''}
  </section>`;
}
function guideMarkup(){
  const steps=guideSteps(), index=position(), step=steps[index], lab=workspace();
  const launcher=lab?`wsl -d '${view.distro}' -u '${lab.user.replaceAll("'", "''")}'`:'';
  return `<section class="task guide recall-block recall-enter" aria-labelledby="task-heading">
    <p class="guide-count">Крок ${index+1} із ${steps.length}</p>
    <h2 id="task-heading" tabindex="-1">${recallIcon('task')} ${escape(step.title)}</h2><p>${escape(step.instruction)}</p>
    ${step.command?`<div class="step-command"><pre id="step-command" aria-label="Команда в WSL">${escape(step.command)}</pre>
      <button type="button" data-copy="step-command">Скопіювати</button></div>`:''}
    ${index===1?`<details><summary>Як відкрити потрібний WSL</summary>
      <p>Відкрий вкладку PowerShell у Windows Terminal. Запусти команду нижче, потім введи cd з цього кроку.</p>
      <div class="step-command"><pre id="wsl-command">${escape(launcher)}</pre><button type="button" data-copy="wsl-command">Скопіювати</button></div>
      <p>У Windows Terminal можна тримати Recall і цей термінал поруч. Кнопка «Вибрати вікно WSL» зарахує час роботи в терміналі.</p></details>`:''}
    ${step.expected?`<details class="expected-output" open><summary>${recallIcon('check')} Що має вийти</summary><p>${escape(step.expected)}</p></details>`:''}
    <div class="guide-actions actions">
      ${index>0?'<button type="button" id="guide-back">← Назад</button>':''}
      ${index===0?`<button type="button" class="primary" id="prepare">${lab?'Перевірити файли':'Підготувати файли'}</button>`:''}
      ${lab&&index<steps.length-1&&index>0?'<button type="button" class="primary" id="guide-next">Далі →</button>':''}
      ${session?'<button type="button" id="tutor-toggle" class="tutor-toggle" aria-haspopup="dialog">Запитати Luna ↗</button>':''}
    </div>
  </section>`;
}

function wslMarkup(lesson){
  const lab=workspace(), inline=lesson.kind==='command';
  if(!lab)return '';
  const cli=quote(lab.cli);
  return `<details class="cli-option">
    <summary>Здача через CLI</summary>
    <p>Виконуй по одній команді в терміналі WSL. ${inline?'Заміни «команда» на свій рядок Bash у лапках.':'Спочатку збережи свої команди в solution.sh.'}</p>
    <ol>
      <li>Запусти локальні тести.<pre>${escape(cli+' test '+lesson.id+(inline?" 'команда'":''))}</pre></li>
      <li>Після успішних тестів здай результат.<pre>${escape(cli+' submit '+lesson.id)}</pre></li>
      <li>Повернись у Recall. <button type="button" id="import">Забрати з WSL</button></li>
    </ol>
  </details>`;
}

let practiceIds=[];
function lessonMarkup(lesson){
  const reviewId=practiceIds.find(id=>id!==selected&&view.lessons.slice(0,view.available+1).some(item=>item.id===id));
  const inline=lesson.kind==='command', lab=workspace();
  const done=view.lessons.filter(row=>row.passed).length;
  const atReview=position()===guideSteps().length-1;
  return `<header class="lesson-toolbar">
    <label class="lesson-picker">${recallIcon('book')} Заняття
      <select id="lesson">${view.lessons.map((row,index)=>`<option value="${escape(row.id)}" ${row.id===selected?'selected':''} ${index>view.available?'disabled':''}>
        ${index+1}. ${escape(row.title)}${row.passed?' ✓':''}</option>`).join('')}</select>
    </label>
    ${reviewId?`<button type="button" id="luna-review" data-id="${escape(reviewId)}">Luna радить повторити · ${escape(view.lessons.find(item=>item.id===reviewId).title)}</button>`:''}
    <div class="progress"><progress value="${done}" max="${view.lessons.length}" aria-label="Прогрес курсу"></progress>
    <span>${done} із ${view.lessons.length} завершено</span></div>
  </header>
  <div class="workspace-bar">
    <span class="connected"><span aria-hidden="true"></span>WSL · ${escape(view.distro)}</span>
    <div class="actions">
      ${session?'<button type="button" id="terminal">Вибрати вікно WSL</button>':''}
      <button type="button" id="change-distro">Змінити WSL</button>
    </div>
    <small id="terminal-status" role="status">${session?escape(terminalText):''}</small>
  </div>
  <section class="lesson-intro">
    <h1 id="screen-title" tabindex="-1">${escape(lesson.title)}</h1>
    <p>${escape(lesson.id==='shell'?lesson.concept:lesson.task)}</p>
  </section>
  ${guideMarkup()}
  <p id="notice" role="status"></p>
  ${lab&&needsLab(lesson.id)&&position()>=2?`<details class="lab-option" ${position()===2?'open':''}>
    <summary>Запуск навчальної лабораторії</summary>
    <p>Ця команда відкриє окрему оболонку з процесами вправи. Заверши її через exit, коли законспектуєш або збережеш своє рішення.</p>
    <div class="step-command"><pre id="lab-command">${escape(quote(lab.cli)+' lab '+lesson.id)}</pre><button type="button" data-copy="lab-command">Скопіювати</button></div>
  </details>`:''}
  ${lab&&atReview?`<section class="submission-card recall-block recall-enter" aria-labelledby="submission-title">
    <h2 id="submission-title">${recallIcon('files')} ${inline?'<label for="solution">Встав команду з WSL</label>':'Перевір solution.sh із WSL'}</h2>
    ${inline?`<textarea id="solution" rows="2" spellcheck="false" maxlength="24000" placeholder="Один рядок Bash">${escape(drafts.get(selected))}</textarea>`:
        `<p>Відкрий <code>${escape(lab.folder+'/solution.sh')}</code> у текстовому редакторі. Запиши команди, які відтворюють твоє рішення, і збережи файл. Recall запустить скрипт із новими навчальними даними.</p>`}
    <div class="actions"><button type="button" id="test">Локальні тести</button>
      <button type="button" class="primary" id="submit">${recallIcon('check')} Перевірити й здати</button></div>
    ${wslMarkup(lesson)}
  </section>`:''}
  <div id="report-area" aria-live="polite">${reportMarkup()}</div>`;
}
function selectLesson(id){
  selected=id;
  report=current().report;
  render();
  root.querySelector('#screen-title').focus();
}
function render(){
  const setup=!view.distro||changingDistro;
  root.innerHTML=setup?setupMarkup():lessonMarkup(current());
  if(setup)bindSetup();
  else bindLesson();
  syncTutor();
}
function bindSetup(){
  root.querySelector('#find-distros').onclick=()=>run('distros');
  root.querySelector('#install-cli').onclick=()=>run('install',{distro:root.querySelector('#distros').value});
  const back=root.querySelector('#back-to-lesson');
  if(back)back.onclick=()=>{changingDistro=false;render();root.querySelector('#change-distro').focus();};
}
function bindReport(){
  const review=root.querySelector('#ai-review');
  if(review)review.onclick=()=>void openTutor(true);
  const next=root.querySelector('#next-lesson');
  if(next)next.onclick=()=>selectLesson(view.lessons[view.lessons.findIndex(row=>row.id===selected)+1].id);
}
function showGuide(index){
  positions.set(selected,index);
  render();
  root.querySelector('#task-heading').focus();
}
async function copyCommand(id){
  const command=root.querySelector('#'+id);
  try{
    await navigator.clipboard.writeText(command.textContent);
    notice('Команду скопійовано.');
  }catch{
    const selected=window.getSelection();
    const range=document.createRange();
    range.selectNodeContents(command);
    selected.removeAllRanges();
    selected.addRange(range);
    notice('Команду виділено. Натисни Ctrl+C.');
  }
}
function bindLesson(){
  const review=root.querySelector('#luna-review');
  if(review)review.onclick=()=>{if(!working)selectLesson(review.dataset.id);};
  root.querySelector('#lesson').onchange=event=>selectLesson(event.target.value);
  root.querySelector('#change-distro').onclick=()=>{changingDistro=true;render();root.querySelector('#find-distros').focus();};
  for(const [id,handler] of [
    ['prepare',()=>run('prepare',{id:selected})],
    ['guide-back',()=>showGuide(position()-1)],
    ['guide-next',()=>showGuide(position()+1)],
    ['import',()=>run('import',{id:selected})],
  ]){
    const button=root.querySelector('#'+id);
    if(button)button.onclick=handler;
  }
  for(const button of root.querySelectorAll('[data-copy]'))button.onclick=()=>void copyCommand(button.dataset.copy);
  const answer=root.querySelector('#solution');
  if(answer){
    let timer;
    answer.oninput=()=>{
      drafts.set(selected,answer.value);
      clearTimeout(timer);
      timer=setTimeout(syncTutor,160);
    };
    answer.onblur=()=>{clearTimeout(timer);syncTutor();};
  }
  for(const action of ['test','submit']){
    const button=root.querySelector('#'+action);
    if(button)button.onclick=()=>answer?run(action,{id:selected,source:answer.value.trim()}):
      run(action+'-file',{id:selected});
  }
  if(session){
    root.querySelector('#terminal').onclick=async()=>{
      try{await session.choose();updateTerminal('Перемкнись у вікно WSL протягом 12 секунд.');}
      catch(error){notice(errorText(error));}
    };
    root.querySelector('#tutor-toggle').onclick=()=>void openTutor(false);
  }
  bindReport();
}
function showReport(response,focus){
  view=response.view;
  report=response.report;
  const result=root.querySelector('#report-area');
  if(!result)return;
  result.innerHTML=reportMarkup();
  const next=root.querySelector('#lesson');
  view.lessons.forEach((lesson,index)=>{
    next.options[index].disabled=index>view.available;
    next.options[index].textContent=`${index+1}. ${lesson.title}${lesson.passed?' ✓':''}`;
  });
  const done=view.lessons.filter(lesson=>lesson.passed).length;
  root.querySelector('progress').value=done;
  root.querySelector('.progress span').textContent=`${done} із ${view.lessons.length} завершено`;
  bindReport();
  syncTutor();
  if(focus)result.querySelector('#report-title')?.focus();
}
async function run(action,options){
  if(working)return;
  working=true;
  const controls=[...root.querySelectorAll('button,select,textarea')].filter(control=>!control.disabled);
  for(const control of controls)control.disabled=true;
  try{
    if(action==='distros'){
      notice('Шукаємо встановлені дистрибутиви…');
      distroChoices=(await api(action)).distros;
      render();
      if(distroChoices.length)root.querySelector('#distros').focus();
      else notice('Дистрибутив WSL не знайдено. Відкрий свій Linux і повтори пошук.');
    }else if(action==='install'){
      notice('Підключаємо WSL…');
      const previousDistro=view.distro;
      view=await api(action,options);
      if(view.distro!==previousDistro){
        workspaces.clear();
        positions.clear();
      }
      changingDistro=false;
      render();
      notice('WSL підключено.');
      root.querySelector('#screen-title').focus();
    }else if(action==='prepare'){
      notice('Готуємо файли у WSL…');
      const lab=await api(action,options);
      workspaces.set(selected,lab);
      showGuide(1);
      notice(lab.files.includes('README.txt')?'README.txt готовий у навчальній папці.':'Навчальну папку підготовлено.');
    }else{
      notice('Перевіряємо у WSL…');
      showReport(await api(action,options),true);
      notice('');
    }
  }catch(error){notice(errorText(error));}
  finally{working=false;for(const control of controls)control.disabled=false;}
}

function updateTerminal(message){
  terminalText=message;
  const status=root.querySelector('#terminal-status');
  if(status&&status.textContent!==message)status.textContent=message;
}
if(session)setInterval(()=>{
  void session.state().then(state=>{
    terminalSelected=!!state.title;
    updateTerminal(state.selecting?'Перемкнись у вікно WSL протягом 12 секунд.':
      state.title?'Обране вікно · '+state.title:'Вибери вікно WSL для обліку часу.');
  }).catch(()=>{});
},1000);
async function pollSubmission(){
  if(!view?.distro||!terminalSelected||changingDistro||working||polling||!document.hasFocus())return;
  const id=selected;
  polling=true;
  try{
    const response=await api('poll',{id});
    if(response){
      view=response.view;
      if(id===selected&&!working&&!changingDistro)showReport(response,false);
    }
  }catch{/* Manual import displays WSL errors. */}
  finally{polling=false;}
}
setInterval(()=>void pollSubmission(),8000);
window.recallSaveTutor=()=>!working&&!polling;
async function start(){
  try{
    view=await api('state');
    practiceIds=await window.recallTutorChat?.practice?.().catch(()=>[])??[];
    selected=view.lessons[view.available].id;
    report=current().report;
    render();
  }catch(error){
    const message=document.createElement('p');
    message.setAttribute('role','alert');
    message.textContent=errorText(error);
    const retry=document.createElement('button');
    retry.textContent='Спробувати знову';
    retry.onclick=()=>void start();
    root.replaceChildren(message,retry);
  }
}
void start();
