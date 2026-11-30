const token=location.hash.slice(1);
const root=document.querySelector('#course');
const session=window.recallLinuxSession;
const drafts=new Map();
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const excerpt=value=>String(value??'').trim().slice(0,160)||'Порожній вивід';
let view,selected,report,working=false,polling=false,terminalSelected=false,changingDistro=false;
const current=()=>view?.lessons.find(lesson=>lesson.id===selected);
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

function tutorContext(){
  const failures=report?.checks?.filter(row=>!row.passed).slice(0,3)
    .map(row=>`${row.name}: очікували ${row.expected}; отримали ${row.actual}`).join('\n');
  const source=report?.source;
  return {id:selected,text:[current().title,current().task,failures?.slice(0,1800),
    source?'Перевірене рішення\n'+source.slice(0,2600):''].filter(Boolean).join('\n').slice(0,5000)};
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
  if(report.technical)return `<section class="report report-warning" aria-labelledby="report-title">
    <h2 id="report-title" tabindex="-1">Повтори перевірку</h2><p>${escape(report.message)}</p></section>`;
  const status=report.passed?(report.stage==='local'?'Локальні тести пройшли':'Вправу зараховано'):'Спробуй ще раз';
  const checks=report.checks||[];
  const mismatch=checks.find(check=>!check.passed);
  const index=view.lessons.findIndex(lesson=>lesson.id===selected);
  const canAdvance=report.passed&&current().passed&&index<view.available;
  return `<section class="report ${report.passed?'report-success':'report-warning'}" aria-labelledby="report-title">
    <h2 id="report-title" tabindex="-1">${escape(status)}</h2>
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
    <div class="terminal-mark" aria-hidden="true">$_</div>
    <h1 id="screen-title">${changingDistro?'Налаштування WSL':'Підключення WSL'}</h1>
    <p class="intro">Підключи свій дистрибутив, щоб запускати тести й здавати вправи з термінала.</p>
    <ol class="setup-steps">
      <li><strong>Відкрий WSL</strong><p>У Windows Terminal виконай <code>wsl</code>. Для конкретного дистрибутива використовуй <code>wsl -d ІМʼЯ</code>.</p></li>
      <li><strong>Знайди дистрибутив</strong><div class="actions">
        <button type="button" id="find-distros">Знайти WSL</button>
        <label ${distroChoices.length?'':'hidden'}>Дистрибутив
          <select id="distros">${distroChoices.map(name=>`<option ${name===view.distro?'selected':''}>${escape(name)}</option>`).join('')}</select>
        </label>
      </div></li>
      <li><strong>Підключи CLI курсу</strong><p>Це додасть команди <code>recall test</code> і <code>recall submit</code> до вибраного WSL.</p>
        <button type="button" class="primary" id="install-cli" ${distroChoices.length?'':'disabled'}>Підключити CLI</button></li>
    </ol>
    <p id="notice" role="status"></p>
    ${view.distro?'<button type="button" id="back-to-lesson">Повернутися до уроку</button>':''}
  </section>`;
}
function lessonMarkup(lesson){
  const inline=lesson.kind==='command';
  const done=view.lessons.filter(row=>row.passed).length;
  const commands=['export PATH="$HOME/.local/lib/recall-linux:$PATH"','cd "$(recall start '+selected+')"','recall lab '+selected].join('\n');
  return `<header class="lesson-toolbar">
    <label class="lesson-picker">Заняття
      <select id="lesson">${view.lessons.map((row,index)=>`<option value="${escape(row.id)}" ${row.id===selected?'selected':''} ${index>view.available?'disabled':''}>
        ${index+1}. ${escape(row.title)}${row.passed?' ✓':''}</option>`).join('')}</select>
    </label>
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
    <p>${escape(lesson.concept)}</p>
    <details><summary>Короткий приклад</summary><pre>${escape(lesson.example)}</pre></details>
  </section>
  <section class="task" aria-labelledby="task-heading">
    <h2 id="task-heading">Твоя задача</h2><p>${escape(lesson.task)}</p>
    ${session?'<button type="button" id="tutor-toggle" class="tutor-toggle" aria-haspopup="dialog">Запитати Luna ↗</button>':''}
  </section>
  <div class="submission">
    <section class="submission-card">
      <h2>Здати з WSL</h2>
      <p>Після <code>recall submit</code> забери результат нижче.</p>
      <button type="button" id="import">Забрати з WSL</button>
      <details ${inline?'':'open'}><summary>Команди для цієї вправи</summary>
        <pre>${escape(commands)}</pre><p>Збережи кроки в <code>solution.sh</code> і вийди з лабораторії через <code>exit</code>.</p>
        <pre>${escape('recall test '+selected+'\nrecall submit '+selected)}</pre>
      </details>
    </section>
    ${inline?`<section class="submission-card">
      <h2><label for="solution">Вставити команду</label></h2>
      <textarea id="solution" rows="2" spellcheck="false" maxlength="24000" placeholder="Один рядок Bash">${escape(drafts.get(selected))}</textarea>
      <div class="actions"><button type="button" id="test">Локальні тести</button>
      <button type="button" class="primary" id="submit">Перевірити й здати</button></div>
    </section>`:''}
  </div>
  <p id="notice" role="status"></p><div id="report-area" aria-live="polite">${reportMarkup()}</div>`;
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
function bindLesson(){
  root.querySelector('#lesson').onchange=event=>selectLesson(event.target.value);
  root.querySelector('#change-distro').onclick=()=>{changingDistro=true;render();root.querySelector('#find-distros').focus();};
  root.querySelector('#import').onclick=()=>run('import',{id:selected});
  const answer=root.querySelector('#solution');
  if(answer){
    answer.oninput=()=>drafts.set(selected,answer.value);
    for(const action of ['test','submit'])root.querySelector('#'+action).onclick=()=>run(action,{id:selected,source:answer.value.trim()});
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
      notice('Підключаємо CLI до WSL…');
      view=await api(action,options);
      changingDistro=false;
      render();
      notice('CLI підключено.');
      root.querySelector('#screen-title').focus();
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
