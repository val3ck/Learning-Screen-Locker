import {lunaSettings,bindLunaSettings} from './luna-settings';
import './style.css';
import './assist-version-editor.css';
import '../../shared/recall-design.css';
import {recallIcon, setRecallMotion} from '../../shared/recall-design.mjs';
import './focus-controls.css';
import './motion.css';
import './dashboard.css';
import './osint/card.css';
import './sql-practice.css';
import {bindSqlGutter} from './sql-editor';
import {enterPage} from './motion';
import {solutionView} from './solution-view';
import {sqlAISettings} from './sql-ai-view';
import {SQLChatView} from './sql-chat-view';
import type {Task} from './core/contracts';
import {learningExample,syntaxFor,syntaxEdit} from './modules/postgresql/learning-examples';
import {learningExampleEdit,visibleBrief,requirements,wantsWordingEdit} from './modules/postgresql/review-session';
import {bugKinds,bugScenarios} from './modules/postgresql/bug-scenarios';
import type {SQLPayload} from './modules/postgresql/types';
import {outputSample} from './modules/postgresql/engine';
import {EnglishScreen} from './modules/english/view';
import {FolderCoursesView} from './folder-courses-view';
import type {StudyCourseId,StudyStatistics} from './core/study-statistics';
let englishScreen:EnglishScreen|null=null;
import type {Bootstrap,SessionRecord,ExecutionResult,DataTable,Runner} from './core/contracts';
import {getModule} from './modules/registry';
import {isClockTime} from './core/calendar';
import {defaultStart,englishPauseMinutes,LEARNING_TRACKS,MAX_ENGLISH_PAUSE_MINUTES,minuteMs,trackDuration,trackMode,type TrackId,type TrackMode,type TrackModes,type TrackDurations,type TrackStart,type TrackStarts} from './core/tracks';
import {recordAttempt,canSurrender,sqlDuration,surrenderMessage,availableTopicIds} from './core/session';
import {showAssistHighlight} from './assist-overlay';
const root=document.querySelector<HTMLDivElement>('#app')!;
let sampling:Promise<ExecutionResult>|undefined;

const sqlChat=new SQLChatView(async(sessionId,taskId,question,btw,history)=>{
  const current=session;
  if(!current||current.id!==sessionId||current.tasks[current.currentIndex]?.id!==taskId)return;
  const index=current.currentIndex, task=current.tasks[index];
  if(!btw&&(wantsWordingEdit(question)||syntaxEdit(question,history)!==undefined||(task.learning&&learningExampleEdit(question,history)!==undefined)))return;
  current.hintLevels[index]++;
  await persist();
  // Run the reference only in the isolated worker on the public data. This is not a learner attempt.
  let expected=feedback?.output?.expected;
  if(!expected&&runner&&ready&&!busy&&session?.tasks[index]?.id===taskId){
    sampling=runner.run(task,'','sample');
    try{expected=(await sampling).output?.expected;}finally{sampling=undefined;}
  }
  if(session?.id!==sessionId||session.tasks[session.currentIndex]?.id!==taskId)return;
  return {...feedback?.output,expected,actual:feedback?.output?.actual??outputSample(feedback?.tables?.at(-1))};
},async (sessionId,taskId,edit)=>{
  if(!session||session.id!==sessionId||page!=='session'||session.paused||session.endedAt||session.pauseUntil!==undefined)return false;
  const task=session.tasks[session.currentIndex];
  if(task.id!==taskId)return false;
  if(edit.showLearningExample!==undefined){
    if(!task.learning||!learningExample(task))return false;
    setLearningExample(task,edit.showLearningExample);
  }
  if(edit.syntaxTopic!==undefined){
    if(edit.syntaxTopic!==null&&!syntaxFor(task,edit.syntaxTopic))return false;
    setSyntax(task,edit.syntaxTopic);
  }
  if(edit.wording){
    task.wording=edit.wording;
    showWording(task);
  }
  if(!await persist())throw Error('Зміну видно у вправі, але не вдалося зберегти її для наступного запуску.');
  return true;
});
let boot:Bootstrap,session:SessionRecord|null=null,runner:Runner|null=null,busy=false,ready=false;
let page:'home'|'session'|'statistics'|'settings'|'summary'|'paused'|'english'|'courses'='home';let feedback:ExecutionResult|null=null;
let folderCourses:FolderCoursesView|undefined;
let notice='',showSolution=false,saveTimer:ReturnType<typeof setTimeout>|null=null;
let previousTick=Date.now(),lastSavedAt=0,finishing=false;
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T|null;
const minutes=(ms:number)=>Math.floor(ms/60000);
const time=(ms:number)=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}`;
function module(){return getModule(boot.settings.activeModuleId);}
function button(id:string,label:string,kind='',disabled=false){return `<button id="${id}" class="button ${kind}" ${disabled?'disabled':''}>${label}</button>`;}
function scheduleLabel(start:TrackStart){
  return start==='activity'?'Після активності':start??'Вручну';
}
function trackEnabled(id:TrackId){return !boot.settings.disabledTracks?.includes(id);}
function dailyTrack(id:TrackId){return trackEnabled(id)&&trackMode(id,boot.settings.trackModes)==='daily';}
function trackRows(){
  return LEARNING_TRACKS.filter(track=>dailyTrack(track.id)).map(track=>{
    const progress=boot.tracks[track.id];
    const nominal=trackDuration(track.id,boot.settings.durationMinutes);
    return `<li class="sidebar-course" data-recall-course="${track.id}"><div class="sidebar-track-heading"><strong>${trackIcon(track.id)}${track.title}</strong><span>${nominal} хв</span></div><small class="sidebar-track-time">${scheduleLabel(boot.startTimes[track.id])}</small>
      ${progress?`<small>${progress.done} / ${progress.total} ${track.progressLabel}</small>
        <progress class="sidebar-meter" max="${Math.max(1,progress.total)}" value="${progress.done}" aria-label="${track.title} · ${track.progressLabel}"></progress>`:'<small>Очікує синхронізації</small>'}</li>`;
  }).join('');
}
function syncTrackRows(tracks:Bootstrap['tracks']){
  if(JSON.stringify(boot.tracks)===JSON.stringify(tracks))return;
  boot.tracks=tracks;
  const list=$('sidebar-tracks');
  if(list)list.innerHTML=trackRows();
  for(const meter of document.querySelectorAll<HTMLElement>('[data-track-card-progress]')){
    const id=meter.dataset.trackCardProgress as TrackId;
    meter.innerHTML=trackCardProgress(tracks[id],meter.dataset.progressUnit||'');
  }
}
function trackVisibilitySettings(){
  return `<section class="panel settings-panel" aria-labelledby="track-visibility-heading">
    <h2 id="track-visibility-heading">Активні курси</h2>
    <p class="schedule-explainer">Вимкни курс, щоб прибрати його з меню й зупинити сповіщення. Прогрес і розклад зберігаються.</p>
    ${LEARNING_TRACKS.map(track=>`<div class="setting-row track-visibility-row">
      <div><strong>${track.title}</strong><p id="track-status-${track.id}">${trackEnabled(track.id)?'Увімкнено':'Вимкнено'}</p></div>
      <button type="button" class="button secondary" data-track-toggle="${track.id}" aria-label="${trackEnabled(track.id)?'Вимкнути':'Увімкнути'} ${track.title}">${trackEnabled(track.id)?'Вимкнути':'Увімкнути'}</button>
    </div>`).join('')}
    <p id="track-visibility-status" role="status"></p>
  </section>`;
}
function bindTrackVisibility(){
  const buttons=[...document.querySelectorAll<HTMLButtonElement>('[data-track-toggle]')];
  for(const toggle of buttons)toggle.addEventListener('click',async()=>{
    const id=toggle.dataset.trackToggle as TrackId;
    const enabled=!trackEnabled(id),status=$('track-visibility-status')!;
    status.textContent='';
    const restoreFocus=document.activeElement===toggle;
    for(const control of buttons)control.disabled=true;
    try{
      boot.settings.disabledTracks=await window.recall.setTrackEnabled(id,enabled);
      $('nav-english')!.hidden=!dailyTrack('english');
      $('sidebar-learning')!.hidden=!LEARNING_TRACKS.some(track=>dailyTrack(track.id));
      $('sidebar-tracks')!.innerHTML=trackRows();
      if(!toggle.isConnected){if(page==='home')home();return;}
      const track=LEARNING_TRACKS.find(track=>track.id===id)!;
      const label=trackEnabled(id)?'Вимкнути':'Увімкнути';
      toggle.textContent=label;
      toggle.setAttribute('aria-label',label+' '+track.title);
      $('track-status-'+id)!.textContent=trackEnabled(id)?'Увімкнено':'Вимкнено';
      $<HTMLButtonElement>('test-warning')!.disabled=!dailyTrack('postgresql');
      status.textContent=track.title+' · '+(trackEnabled(id)?'увімкнено.':'вимкнено.');
    }catch(error){status.textContent=String(error);}
    finally{
      for(const control of buttons)control.disabled=false;
      if(restoreFocus&&document.activeElement===document.body)toggle.focus({preventScroll:true});
    }
  });
}
function scheduleSettings(){
  return `<section class="panel settings-panel"><form id="track-schedule-form">
    <h2>Формат, розклад і тривалість</h2>
    <p class="schedule-explainer">Щоденний урок має тривалість і може відкриватися за розкладом. Курс відкривається вручну у своєму темпі. Час запрошень вказано за Києвом.</p>
    ${LEARNING_TRACKS.map(track=>{

      const format=trackMode(track.id,boot.settings.trackModes),daily=format==='daily';
      const start=boot.startTimes[track.id],mode=start===null?(daily?'none':'clock'):start==='activity'?'activity':'clock';
      const suggested=defaultStart(track.id);
      return `<fieldset class="track-settings-row">
        <legend>${track.title}</legend>
        <label class="track-format">Формат
          <select id="track-format-${track.id}" aria-label="${track.title} · формат">
            <option value="daily" ${daily?'selected':''}>Щоденний урок</option>
            <option value="course" ${daily?'':'selected'}>Вільний курс</option>
          </select>
        </label>
        <fieldset class="track-time-fields" id="track-time-fields-${track.id}" ${daily?'':'hidden disabled'}>
        <div class="track-settings-fields"><label>Коли
          <select id="schedule-mode-${track.id}" aria-label="${track.title} · режим запуску">
            <option value="none" ${mode==='none'?'selected':''}>Без розкладу</option>
            <option value="clock" ${mode==='clock'?'selected':''}>Щодня за часом</option>
            ${suggested==='activity'?`<option value="activity" ${mode==='activity'?'selected':''}>Через 1–2 год активності</option>`:''}
          </select>
        </label>
        <label id="schedule-time-label-${track.id}" ${mode==='clock'?'':'hidden'}>Час за Києвом
          <input id="schedule-time-${track.id}" type="time" step="60" required ${mode==='clock'?'':'disabled'} value="${isClockTime(start)?start:isClockTime(suggested)?suggested:'18:00'}" aria-label="${track.title} · час запуску">
        </label>
        <label>Скільки<span class="duration-input"><input id="duration-${track.id}" type="number" inputmode="numeric" required min="${track.minMinutes}" max="${track.maxMinutes}" step="1" value="${trackDuration(track.id,boot.settings.durationMinutes)}" aria-label="${track.title} · тривалість"><span>хв</span></span></label></div>
        <small>${track.durationHelp}</small></fieldset>
      </fieldset>`;
    }).join('')}
    <label class="setting-row"><div><strong>Пауза для щоденних уроків</strong><p>На цей час навчальний таймер зупиняється. Повернутися до вправи можна раніше.</p></div><span class="duration-input"><input id="english-pause-minutes" type="number" min="1" max="${MAX_ENGLISH_PAUSE_MINUTES}" required value="${englishPauseMinutes(boot.settings.englishPauseMinutes)}" aria-label="Пауза для щоденних уроків · хвилини"><span>хв</span></span></label>
    <button class="button primary" type="submit">Зберегти розклад</button>
  </form></section>`;
}
const trackIcon=(id:StudyCourseId)=>recallIcon(id.startsWith('folder:')?'files':id==='tickets'?'task':id==='linux'?'terminal':id);
function paintMotionButton(button:HTMLButtonElement, enabled:boolean){
  button.setAttribute('aria-pressed',String(enabled));
  button.title=enabled?'Вимкнути анімації':'Увімкнути анімації';
  if(!button.firstChild)button.innerHTML=recallIcon('motion')+' Анімації <span class="motion-track" aria-hidden="true"></span>';
}
let releaseSqlGutter:(()=>void)|undefined;
function shell(content:string){
  releaseSqlGutter?.();
  releaseSqlGutter=undefined;
  if(page!=='session')sqlChat.unmount();
  document.body.classList.toggle('focus-session',page==='session'&&!!session&&!session.paused||page==='english'&&boot.activeLearningSession?.moduleId==='english'&&boot.activeLearningSession.status==='active');

  root.innerHTML=`<aside class="sidebar"><a class="brand" href="#" id="home-brand"><span class="brand-icon" aria-hidden="true">r<span>_</span></span><span>recall<span class="brand-sub">ТРОХИ ПРАКТИКИ ЩОДНЯ</span></span></a><div class="workspace-label">ТВІЙ ПРОСТІР</div><nav><button class="nav-item ${page==='home'?'active':''}" id="nav-home">${recallIcon('today')} Сьогодні</button><button class="nav-item ${page==='english'?'active':''}" id="nav-english" ${trackEnabled('english')?'':'hidden'}>${recallIcon('english')} English</button><button class="nav-item ${page==='statistics'?'active':''}" id="nav-stats">${recallIcon('history')} Історія повторень</button><button class="nav-item ${page==='settings'?'active':''}" id="nav-settings">${recallIcon('settings')} Налаштування</button></nav><section id="sidebar-learning" class="sidebar-learning" aria-labelledby="sidebar-learning-heading" ${LEARNING_TRACKS.some(track=>dailyTrack(track.id))?'':'hidden'}><h2 id="sidebar-learning-heading">${recallIcon('progress')} Прогрес навчання</h2><ul id="sidebar-tracks">${trackRows()}</ul></section><div class="sidebar-bottom"><span class="offline-dot"></span> Прогрес зберігається на ПК<br><small>Без акаунта. Без поспіху.</small></div></aside><main class="main"><header class="topbar"><span class="workspace-path">${recallIcon('courses')} ${page==='english'?'Learning space':'Навчальний простір'}<span aria-hidden="true">/</span><strong>${({home:'Сьогодні',courses:'Курси',statistics:'Історія повторень',settings:'Налаштування',english:'English',session:'SQL',summary:'Підсумок',paused:'Перерва'})[page]}</strong></span><div class="topbar-actions"><span class="local-badge">${page==='english'?'Local progress · AI on submit':(boot.sqlAI?.enabled?'Локальна перевірка · ШІ-завдання':'Локально й офлайн')}</span><button id="recall-motion" class="recall-motion-toggle" type="button" aria-label="Анімації Recall" aria-pressed="false"></button></div></header>${notice?`<div class="notice" role="status">${escape(notice)}</div>`:''}${boot.recoveryMessages.length?`<div class="notice">${boot.recoveryMessages.map(escape).join('<br>')}</div>`:''}${content}<footer><span>${page==='english'?'Small steps back to learning matter.':'Маленькі повернення до знань мають значення.'}</span><span>Recall${boot.demo?' · ДЕМО':''}</span></footer></main>`;
  $('open-osint')?.addEventListener('click',()=>void action(()=>window.recall.openOsint()));
  $('play-osint')?.addEventListener('click',()=>void action(()=>window.recall.openOsint('board')));
  $('review-osint')?.addEventListener('click',()=>void action(()=>window.recall.openOsint(true)));
  const motion=$<HTMLButtonElement>('recall-motion')!;
  paintMotionButton(motion,boot.settings.interfaceMotion===true);
  motion.addEventListener('click',()=>{
    motion.disabled=true;
    void action(async()=>{
      try{
        const enabled=await window.recall.setInterfaceMotion(boot.settings.interfaceMotion!==true);
        boot.settings.interfaceMotion=enabled;
        setRecallMotion(enabled);
        paintMotionButton(motion,enabled);
        if(enabled)enterPage(root,page,true);
      }finally{motion.disabled=false;}
    });
  });
  $('home-brand')?.addEventListener('click',e=>{e.preventDefault();navigate('home');});
  $('nav-stats')?.insertAdjacentHTML('beforebegin',`<button class="nav-item ${page==='courses'?'active':''}" id="nav-courses" ${page==='courses'?'aria-current="page"':''}>${recallIcon('courses')} Курси</button>`);
  $('nav-courses')?.addEventListener('click',()=>navigate('courses'));
  $('nav-english')?.addEventListener('click',()=>navigate('english'));$('nav-home')?.addEventListener('click',()=>navigate('home'));$('nav-stats')?.addEventListener('click',()=>navigate('statistics'));$('nav-settings')?.addEventListener('click',()=>navigate('settings'));
  enterPage(root,page==='session'?page+'-'+session?.currentIndex:page);
}
function navigate(next:typeof page){if(boot.activeLearningSession?.moduleId==='english'&&boot.activeLearningSession.status==='active'){page='english';render();return;}if(session&&!session.endedAt&&!session.paused){notice='Поточна сесія збережена. Спочатку заверши її або повернися до вправ.';page=session.paused?'paused':'session';render();return;}page=next;notice='';render();}
function osintCard(){
  const stats=boot.osint;
  if(!stats)return '';
  return `<section class="osint-banner" aria-label="OSINT Path">
    <svg viewBox="0 0 108 90" width="108" height="90" aria-hidden="true">
      <path fill="#e0edda" stroke="#7ba68b" d="M6 18 37 7 70 18 102 7V71L70 82 37 71 6 82Z"/>
      <path fill="#fbf9e9" d="M37 8 70 19V81L37 70Z"/><path fill="none" stroke="#709b85" d="M37 8V71M70 19V82"/>
      <path d="M7 52Q34 45 52 57T102 30" fill="none" stroke="#93c5c4" stroke-width="6"/>
      <path fill="none" stroke="#215742" stroke-dasharray="4 3" stroke-width="2" d="M22 66 32 32 55 49 82 27"/>
      <circle cx="22" cy="66" r="5" fill="#215742"/><circle cx="82" cy="27" r="6" fill="#dd8327"/>
      <g stroke="#214d40" stroke-width="4"><circle cx="57" cy="43" r="21" fill="#fff" fill-opacity=".32"/><path d="m72 58 20 20" stroke-linecap="round"/></g>
    </svg>
    <div><small>ПРАКТИКУМ · ${stats.done} / ${stats.total} СПРАВ</small>
    <h2>OSINT Path</h2><p>Справа ${stats.active} · ${escape(stats.title)}</p></div>
    <div class="osint-actions">${stats.due?button('review-osint','Повторити · '+stats.due,'secondary'):''}
    ${button('play-osint','Гра · Дві Марти','secondary')}
    ${button('open-osint',stats.done?'Продовжити розслідування ↗':'Відкрити розслідування ↗','primary')}</div>
  </section>`;
}
function home(){
  const progress=boot.module.progress,known=availableTopicIds(boot.module),count=known.length;
  const bugs=count&&!boot.activeSession?bugScenarios(new Set(known),0).length:0;
  const duration=trackDuration('postgresql',boot.settings.durationMinutes),sqlStart=boot.startTimes.postgresql;
  const reminder=sqlStart==='activity'
    ?boot.settings.sqlWarnAfter16!==false?'Запрошення SQL з’явиться після 60–120 хв активного користування ПК.':'Запрошення SQL до 16:00. Після 16:00 вправа відкривається одразу.'
    :sqlStart?`SQL · запрошення о ${sqlStart} за Києвом.`:'SQL доступний для ручної практики.';
  const postponed=boot.schedule.snoozedUntil&&boot.schedule.snoozedUntil>Date.now()?`Сесію відкладено до ${new Date(boot.schedule.snoozedUntil).toLocaleTimeString('uk-UA',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit'})}`:reminder;
  const history=Object.values(boot.module.history);const reviewed=history.filter(h=>h.lastReviewedAt).length;
  const last=boot.sessions.filter(s=>s.endedAt&&s.mode!=='demo').at(-1);
  const confirmed=module().catalog.filter(t=>availableTopicIds(boot.module).includes(t.id));
  const chapter=confirmed.length?Math.max(...confirmed.map(t=>t.chapter)):0;
  shell(`${dailyTrack('postgresql')?`<div class="meeting-strip"><span>${recallIcon('today')}${postponed}</span>${button('postpone-home','Пара / демонстрація · 30 хв','secondary',sqlStart===null)}</div>`:''}<section class="page-heading today-heading"><h1>Знання люблять <em>невеликі нагадування.</em></h1><p>Обери, що сьогодні хочеш вивчити або повторити.</p></section>${dailyTrack('postgresql')?`<section class="hero-grid"><article class="practice-card sql-practice">
  <div class="card-top"><span class="pill">${recallIcon('postgresql')} PostgreSQL</span>Щоденна практика</div>
  <div class="sql-illustration" aria-hidden="true"></div><h2>${count?'Трохи SQL. І день твій.':'Почнемо з твого прогресу.'}</h2><p>${count?'Розігрів, тема для повторення і невеликий робочий звіт. Завдання з тренажера й теми, які ти вже відпрацював у Recall.':'Відкрий звичний тренажер або імпортуй його прогрес. Тоді тут з’являться вправи саме на вивчені теми.'}</p><div class="practice-meta"><span>${recallIcon('history')}${duration} хв</span><span>${recallIcon('task')}3 вправи</span><span>${recallIcon('hint')}Luna поруч</span></div>${button(count?'start-practice':'open-course',count?'Потренуватися зараз <span>↗</span>':'Відкрити SQL-тренажер <span>↗</span>','primary wide')}${bugs>=3?button('start-sql-review','Рев’ю SQL · знайди помилку','secondary wide'):''}<small class="card-footnote">${count?`На весь екран на всіх моніторах. Вихід після вправ або через ${duration} хв практики.`:'Поки прогрес не підключено, повноекранні сесії не запускаються.'}</small></article><div class="right-stack"><article class="progress-card recall-block" data-recall-course="postgresql"><div class="card-top"><h3>Прогрес у PostgreSQL</h3><span class="icon-box">${recallIcon('progress')}</span></div><div class="progress-number">${count}<span>/ ${module().catalog.length} тем</span></div><p>${count?`Доступні теми до розділу ${chapter}.<br>Нові навчальні кроки додаються після правильної перевірки.`:'Підключи прогрес — і ми почнемо<br>з того місця, де ти зараз.'}</p><div class="wide-progress"><i style="width:${count/module().catalog.length*100}%"></i></div><div class="card-divider"></div><div class="mini-stat"><span>Уже повторено</span><strong>${reviewed} тем</strong></div><div class="mini-stat"><span>Останнє повернення</span><strong>${last?new Date(last.startedAt).toLocaleDateString('uk-UA'):'Попереду'}</strong></div></article><article class="quiet-card recall-block"><span class="leaf">${recallIcon('hint')}</span><div><h3>Повторення — не іспит</h3><p>Не потрібно пам’ятати все одразу. Підказка — частина навчання, а не помилка.</p></div></article></div></section>`:''}${osintCard()}${learningCards()}${!LEARNING_TRACKS.some(track=>dailyTrack(track.id))?`<section class="panel"><h2>${LEARNING_TRACKS.some(track=>trackEnabled(track.id))?'Щоденних уроків немає':'Усі курси вимкнено'}</h2>${button('choose-tracks',LEARNING_TRACKS.some(track=>trackEnabled(track.id))?'Налаштувати навчання':'Увімкнути курси','primary')}</section>`:''}${dailyTrack('postgresql')?`<section class="below-grid"><article class="flow-card"><div class="section-caption">ЯК ПРОХОДИТЬ SQL-СЕСІЯ</div><div class="flow-steps"><div><span>01</span><h4>Згадати знайоме</h4><p>Спокійний розігрів.</p></div><div><span>02</span><h4>Освіжити деталі</h4><p>Тема, до якої час повернутися.</p></div><div><span>03</span><h4>Поєднати навички</h4><p>Невеликий робочий сценарій.</p></div></div></article><article class="sync-card"><div class="section-caption">ЗВ’ЯЗОК ІЗ ТРЕНАЖЕРОМ</div><p>${progress?'Остання синхронізація: '+new Date(progress.syncedAt).toLocaleString('uk-UA'):'Навчання залишається у твоєму тренажері. Тут — повторення.'}</p><button class="text-button" id="import-progress">Імпортувати JSON <span>↗</span></button>${count?'<button class="text-button" id="open-course">Відкрити тренажер <span>↗</span></button>':''}</article></section>`:''}${!boot.settings.setupComplete?`<section class="setup-strip"><div><strong>Зробимо повторення звичкою?</strong><p>Запрошення з’являтимуться за розкладом у налаштуваннях.</p></div><label class="checkbox"><input type="checkbox" id="setup-autostart" checked> Запускати разом із Windows</label>${button('finish-setup','Зберегти налаштування','secondary')}</section>`:''}`);
  $('choose-tracks')?.addEventListener('click',()=>navigate('settings'));
  $('open-english')?.addEventListener('click',()=>navigate('english'));$('postpone-home')?.addEventListener('click',()=>void postpone());
  $('start-node')?.addEventListener('click',()=>void action(()=>window.recall.nodePractice()));
  for(const id of ['git','vim','linux'] as const)$('start-'+id)?.addEventListener('click',()=>void action(()=>window.recall.browserPractice(id)));
  $('start-tickets')?.addEventListener('click',()=>void action(()=>window.recall.openDailyTickets()));
  $('start-sql-review')?.addEventListener('click',()=>void start(true));
  $('start-practice')?.addEventListener('click',()=>void start());bindCourse();bindImport();
  $('finish-setup')?.addEventListener('click',()=>void action(async()=>{await window.recall.configure({autoStart:$<HTMLInputElement>('setup-autostart')!.checked});await refresh();notice='Готово. Розклад працюватиме після підключення прогресу.';render();}));
}
function trackCardProgress(progress:Bootstrap['tracks'][TrackId],unit:string){
  if(!progress)return '<span class="muted">Прогрес ще не підключено</span>';
  return `<div class="track-card-count"><strong>${progress.done}</strong><span>/ ${progress.total} ${escape(unit)}</span></div>
    <progress class="track-card-meter" max="${Math.max(1,progress.total)}" value="${progress.done}" aria-label="Прогрес · ${escape(unit)}"></progress>`;
}
const cardContent={
  tickets:{description:'Візьми тікет, зміни код у своєму редакторі та підтвердь результат тестом.',unit:'тікетів',action:'start-tickets',button:'Відкрити тікети'},
  postgresql:{description:'Пройди теми SQL і працюй із запитами в навчальній базі.',unit:'тем',action:'open-course',button:'Відкрити SQL'},
  english:{description:'Зрозумій технічну тему англійською й потренуйся пояснювати її своїми словами.',unit:'уроків',action:'open-english',button:'Open English'},
  nodejs:{description:'Прочитай одну лекцію з поточного модуля й підтвердь два виконані критерії практики.',unit:'модулів',action:'start-node',button:'Почати урок'},
  git:{description:'Відпрацюй команди Git у навчальному репозиторії та перевір результат.',unit:'вправ',action:'start-git',button:'Потренуватися'},
  linux:{description:'Працюй у своєму WSL, перевіряй Bash-рішення та віднови навчальний сервіс.',unit:'уроків',action:'start-linux',button:'Почати урок'},
  vim:{description:'Потренуй рухи, редагування та команди Vim у коротких місіях.',unit:'місій та іспитів',action:'start-vim',button:'Потренуватися'},
};
function learningCards(mode:TrackMode='daily'){
  const cards=LEARNING_TRACKS.flatMap(track=>{
    if(!trackEnabled(track.id)||trackMode(track.id,boot.settings.trackModes)!==mode||mode==='daily'&&track.id==='postgresql')return [];
    const content=cardContent[track.id];
    const duration=trackDuration(track.id,boot.settings.durationMinutes);
    const today=mode==='daily'&&track.id==='english'&&boot.english?`<small class="track-card-today">Сьогодні · ${time(boot.english.day.activeMs)} / ${time(boot.english.targetMs)}</small>`:'';
    return [`<article class="practice-card track-card" data-recall-course="${track.id}" aria-labelledby="track-card-${track.id}">
      <div class="card-top"><span class="recall-course-icon" aria-hidden="true">${trackIcon(track.id)}</span>${mode==='daily'?`<span class="track-card-schedule">${scheduleLabel(boot.startTimes[track.id])} · ${duration} хв</span>`:''}</div>
      <h3 id="track-card-${track.id}">${track.title}</h3><p>${content.description}</p>
      <div class="track-card-progress" data-track-card-progress="${track.id}" data-progress-unit="${content.unit}">${trackCardProgress(boot.tracks[track.id],content.unit)}</div>
      ${today}${button(mode==='daily'?content.action:'open-track-'+track.id,(mode==='daily'?content.button:'Відкрити курс')+' <span aria-hidden="true">↗</span>','primary wide')}
    </article>`];
  }).join('');
  return cards?`<section class="track-card-section" aria-labelledby="track-cards-heading"><h2 id="track-cards-heading">${mode==='course'?'Вбудовані курси':'Щоденні уроки'}</h2><div class="track-card-grid">${cards}</div></section>`:'';
}
function englishPage(){
  if(!boot.english){
    shell('<section class="panel"><h1>English is temporarily unavailable</h1><p>Check your saved progress or open settings.</p></section>');
    return;
  }
  shell('<div id="english-workspace" lang="en"></div>');
  const workspace=$('english-workspace')!;
  let contextTimer:ReturnType<typeof setTimeout>|undefined;
  let lastKey:string|undefined;
  let lastBlock:number|undefined;
  const publish=(value:NonNullable<Bootstrap['english']>)=>{
    if(contextTimer)clearTimeout(contextTimer);
    contextTimer=setTimeout(()=>{
      if(!workspace.isConnected)return;
      const attempt=value.attempt as any;
      if(!attempt||value.run?.status!=='active'||value.run.endedAt||value.run.payload.pauseUntil!==undefined)return;
      const practice=value.run.payload.phase==='reinforcement'?value.run.payload.practice:null;
      const active=document.activeElement;
      if(lastBlock!==attempt.blockIndex){lastBlock=attempt.blockIndex;lastKey=undefined;}
      const field=active instanceof HTMLTextAreaElement&&workspace.contains(active)&&active.dataset.enAnswer
        ? active
        : lastKey?workspace.querySelector<HTMLTextAreaElement>('textarea[data-en-answer="'+CSS.escape(lastKey)+'"]'):null;
      const key=practice?'practice':field?.dataset.enAnswer;
      if(!key)return;
      if(field)lastKey=key;
      const area=practice?'practice':value.lesson.blocks[attempt.blockIndex]?.id||'english';
      const card=field?.closest<HTMLElement>('.en-exercise,.en-question,.en-answer-container,.en-field')||field?.parentElement;
      const task=practice?.prompt||card?.querySelector('h2,h3,legend,label,p')?.textContent?.trim()||area;
      const answer=String(practice?.value??attempt.answers?.[key]??'').slice(0,12000);
      const local=attempt.results?.[key];
      const ai=(attempt.aiAssessments?.[area]?.answers||[]).find((row:any)=>row.key===key);
      const previousAttempts=(attempt.attempts||[]).filter((row:any)=>row.key===key).slice(-5).map((row:any)=>({
        at:String(row.at||''),status:row.correct?'passed':'failed',summary:String(row.message||row.scope||'Checked answer').slice(0,500),
        problem:row.correct?undefined:row.scope,
      }));
      void window.recall.assistContext({course:'English',lessonId:value.lesson.id,lessonTitle:value.lesson.title,taskId:key,
        scope:'english:'+attempt.id+':'+key,blockIndex:attempt.blockIndex,revision:answer,prompt:String(task).slice(0,6000),
        answer,previousAttempts,...((local||ai)?{checkResult:{passed:local?.correct??ai?.passed===true,
        id:ai?.auditId??local?.at,summary:String(ai?.summary||local?.message||'English answer checked.'),
        problem:local?.correct||ai?.passed?'':String(ai?.scores?.task<3?'task-fulfilment':'language')}}:{})}).catch(()=>{});
    },350);
  };
  workspace.addEventListener('focusin',event=>{
    const field=event.target;
    if(field instanceof HTMLTextAreaElement&&field.dataset.enAnswer&&boot.english){
      lastBlock=boot.english.attempt?.blockIndex;
      lastKey=field.dataset.enAnswer;
      publish(boot.english);
    }
  });
  englishScreen=new EnglishScreen(workspace,boot.english,value=>{
    boot.english=value;
    if(value.run?.status==='active'&&!value.run.endedAt||boot.activeLearningSession?.moduleId==='english')boot.activeLearningSession=value.run;
    document.body.classList.toggle('focus-session',value.run?.status==='active'&&!value.run.endedAt);
    publish(value);
  },()=>navigate('home'),boot.chatModels,openSharedAiSettings);
  const run=boot.activeLearningSession;
  if(run?.moduleId==='english'&&run.status==='active')void window.recall.sessionReady(run.id).catch(error=>{notice=String(error);});
}
function renderTables(tables:DataTable[],schema=false):string{
  if(!tables.length)return '<div class="empty-state">Запит виконано. Рядків для показу немає.</div>';
  return tables.map(t=>`<section class="data-table"><div class="table-name">${escape(t.name)} <span>${t.rows.length}${t.rows.length===200?' · до 200':''} рядків</span></div>${schema?`<div class="schema-tags">${t.columns.map(c=>`<span><b>${escape(c.name)}</b> ${escape(c.type)}</span>`).join('')}</div>`:''}<div class="table-scroll"><table><thead><tr>${t.columns.map(c=>`<th>${escape(c.name)}</th>`).join('')}</tr></thead><tbody>${t.rows.slice(0,schema?8:200).map(row=>`<tr>${t.columns.map(c=>`<td>${row[c.name]===null?'<span class="null">NULL</span>':escape(typeof row[c.name]==='object'?JSON.stringify(row[c.name]):row[c.name])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`).join('');
}
function showWording(task:Task) {
  const brief=$('sql-task-brief'),undo=$('sql-undo-wording');
  if(brief)brief.textContent=visibleBrief(task);
  if(undo)undo.hidden=!task.wording;
}

function setSyntax(task:Task,topic:string|null){
  const panel=$('sql-syntax'),toggle=$('sql-syntax-toggle');
  if(!panel||!toggle)return;
  const snippet=topic?syntaxFor(task,topic):undefined;
  if(snippet)task.syntaxTopic=topic!;
  else delete task.syntaxTopic;
  panel.hidden=!snippet;
  panel.querySelector('code')!.textContent=snippet??'';
  toggle.textContent=snippet?'Сховати синтаксис':'Додати синтаксис';
  toggle.setAttribute('aria-expanded',String(!!snippet));
  toggle.onclick=()=>{setSyntax(task,snippet?null:'auto');void persist();};
}

function setLearningExample(task:Task,visible:boolean) {
  const panel=$('sql-learning-example'),show=$('sql-show-example');
  if(!task.learning||!panel||!show)return;
  const example=learningExample(task);
  if(visible&&example)task.learning.showExample=true;
  else delete task.learning.showExample;
  panel.hidden=!task.learning.showExample;
  panel.querySelector('code')!.textContent=panel.hidden?'':example!;
  show.hidden=!example||!panel.hidden;
  show.onclick=()=>{setLearningExample(task,true);void persist();};
  $('sql-hide-example')!.onclick=()=>{setLearningExample(task,false);void persist();};
}

function teamReview(current:SessionRecord,task:Task) {
  if(!task.review)return '';
  const history=requirements(current,task);
  return `<div class="team-review">
    <div class="team-review-title">Коротке ТЗ · ${task.review.completed} повторень теми</div>
    ${history.length?`<section aria-label="Уточнення від команди"><h3>Уточнення від команди</h3>
      <ol>${history.map(a=>`<li>${escape(a.clarification)}<p class="team-review-note" ${a.teamNote?'':'hidden'}>${escape(a.teamNote)}</p></li>`).join('')}</ol></section>`
       :'<p>Склади звіт на свій розсуд. Після перевірки команда уточнюватиме вимоги по одній.</p>'}
  </div>`;
}

async function enrichReview(current:SessionRecord,task:Task,result:ExecutionResult) {
  const attemptIndex=current.attempts.length-1,attempt=current.attempts[attemptIndex];
  if(!task.review||!attempt?.clarification||!result.output||boot.settings.sqlReviewAI===false||boot.settings.studyAssist?.enabled===false)return;
  const note=await window.recall.sqlReview({sessionId:current.id,taskId:task.id,attemptIndex,output:result.output}).catch(()=>null);
  if(!note||page!=='session'||session?.id!==current.id||session.tasks[session.currentIndex]?.id!==task.id||
     session.attempts.length!==attemptIndex+1||session.attempts[attemptIndex]?.at!==attempt.at||session.paused||session.endedAt||session.pauseUntil!==undefined)return;
  session.attempts[attemptIndex].teamNote=note;
  const text=document.querySelector<HTMLElement>('.team-review li:last-child .team-review-note');
  if(text){text.textContent=note;text.hidden=false;}
  await persist();
}
function incidentPanel(task:Task,locked:boolean){
  if(!(task.payload as SQLPayload)?.bug)return '';
  return `<section class="sql-incident"><h3>Запит колеги</h3>
    <p>Вибери рядок, де виникла помилка, та її тип. Виправ запит у редакторі й натисни «Перевірити».</p>
    <fieldset ${locked?'disabled':''}><legend>Початковий SQL</legend>
    ${task.starter.split('\n').map((line,i)=>`<label><input type="radio" name="sql-line" value="${i+1}" ${task.diagnosis?.line===i+1?'checked':''}><span>${i+1}</span><code>${escape(line)}</code></label>`).join('')}
    </fieldset>
    <label>Тип помилки<select id="sql-issue-kind" ${locked?'disabled':''}><option value="">Вибери тип…</option>
    ${Object.entries(bugKinds).map(([id,label])=>`<option value="${id}" ${task.diagnosis?.kind===id?'selected':''}>${escape(label)}</option>`).join('')}</select></label>
  </section>`;
}

function exercise(){
  if(!session){page='home';home();return;}
  if(session.pauseUntil!==undefined){
    shell(`<section class="panel en-break"><h1>Пауза</h1><strong id="sql-break-clock">${time(Math.max(0,session.pauseUntil-Date.now()))}</strong><p>Продовжимо з цієї вправи.</p>${button('resume-sql-break','Продовжити зараз','primary')}</section>`);
    $('resume-sql-break')?.addEventListener('click',()=>void changeSqlBreak(true));
    return;
  }
  const i=session.currentIndex,task=session.tasks[i];
  shell(`<section class="session-heading"><div><div class="eyebrow">${session.mode==='daily'?'ЩОДЕННЕ ПОВТОРЕННЯ':session.mode==='demo'?'ДЕМОНСТРАЦІЙНА ПРАКТИКА':'ПРАКТИКА У ПОВНОЕКРАННОМУ РЕЖИМІ'}</div><h1>Одна вправа за раз.</h1></div><div class="session-timing"><span class="session-clock" id="session-clock">${time(session.activeMs)} / ${time(sqlDuration(session)*minuteMs)}</span>${button('sql-break','Пауза · '+englishPauseMinutes(boot.settings.englishPauseMinutes)+' хв','secondary',busy||!ready)}</div></section><div class="step-track" style="grid-template-columns:repeat(${session.tasks.length},minmax(0,1fr))">${session.tasks.map((t,index)=>(t.payload as SQLPayload)?.bug?'Рев’ю '+(index+1):['Розігрів','Освіжити деталі','Поєднати навички'][index]||`Додаткова ${index-2}`).map((name,index)=>`<div class="step ${index===i?'current':''} ${session!.solved[index]?'done':''}"><span>${session!.solved[index]?'✓':String(index+1).padStart(2,'0')}</span>${name}</div>`).join('')}</div><p class="session-plan">${session.tasks.every(t=>(t.payload as SQLPayload)?.bug)?'Три запити від колег. Перевір кожен на тестових даних.':'Три основні вправи. Впораєшся швидше ніж за '+Math.min(boot.settings.minPracticeMinutes,sqlDuration(session))+' хв — отримаєш до двох додаткових вправ на повторення, нову тему або рев’ю запиту.'}</p><p class="focus-reminder">Заверши вправи або збережи й вийди після 15 активних хвилин.</p><section class="exercise-grid"><article class="task-panel recall-block" data-recall-course="postgresql" data-ai-target="prompt"><div class="section-caption">${recallIcon('task')} ВПРАВА ${i+1} ІЗ ${session.tasks.length}</div><h2>${escape(task.review?task.title.split(' · ')[0]+' · Запит команди':task.title)}</h2>${!task.review&&task.selectionReason?`<p class="bonus-note">${escape(task.selectionReason)}</p>`:''}${task.learning?`<aside class="notice learning-step"><strong>Новий навчальний крок · ${escape(task.learning.title)}</strong><p>${escape(task.learning.explanation)}</p><div id="sql-learning-example" hidden><strong>Приклад синтаксису · інша таблиця</strong><pre><code></code></pre><button type="button" class="text-button" id="sql-hide-example">Прибрати приклад</button></div><button type="button" class="text-button" id="sql-show-example" hidden>Показати приклад синтаксису</button><small>Після правильної перевірки ця тема стане доступною для подальшої практики.</small></aside>`:''}${(task.payload as any)?.ai?`<p class="fine-print">AI · ${escape((task.payload as any).ai.model)} · еталон перевірено локально</p>`:''}<p id="sql-task-brief" class="task-brief">${escape(visibleBrief(task))}</p><div class="sql-brief-tools"><button type="button" id="sql-syntax-toggle" aria-controls="sql-syntax" class="text-button">Додати синтаксис</button><button id="sql-undo-wording" class="text-button" ${task.wording?'':'hidden'}>Повернути початкове формулювання</button></div><aside id="sql-syntax" hidden aria-live="polite"><strong>Синтаксис · підстав свої дані</strong><pre><code></code></pre></aside>${incidentPanel(task,busy||session.solved[i])}${teamReview(session,task)}<details class="schema-panel" open><summary>${escape(module().presentation.contextLabel)} · ${task.tables.length} таблиці</summary>${renderTables(task.tables,true)}</details></article><article class="editor-panel"><div class="editor-header"><span><span class="status-dot ${ready?'':'loading'}"></span> ${escape(module().presentation.answerLabel)}</span><span id="engine-status">${ready?module().manifest.title+' готовий':'Завантажуємо рушій…'}</span></div><div class="editor-wrap"><div class="editor-gutter" id="gutter" aria-hidden="true"></div><textarea id="answer" wrap="soft" spellcheck="false" aria-label="${escape(module().presentation.answerLabel)}" ${busy||session.solved[i]?'readonly':''}>${escape(session.answers[i])}</textarea></div><div class="editor-actions"><span class="key-hint">Ctrl + Enter — запуск</span><div>${button('run','Запустити','secondary',!ready||busy||session.solved[i])}${button('check',busy?'Перевіряємо…':'Перевірити ↗','primary',!ready||busy||session.solved[i])}</div></div><div class="results-panel"><div class="results-heading">РЕЗУЛЬТАТ <span>${feedback?.tables?.reduce((n,t)=>n+t.rows.length,0)||0} рядків</span></div><div id="feedback" class="feedback ${feedback?.status||''}" role="status" data-ai-target="feedback">${feedback?escape(feedback.message):'Подивися на таблиці, сформулюй запит і перевір результат.'}</div><div id="results">${feedback?.tables?renderTables(feedback.tables):'<div class="result-placeholder"><span>⌘</span><p>Тут буде результат твого запиту.</p></div>'}</div></div>${session.solved[i]?`<div class="next-action">${button('next',i===session.tasks.length-1?'Завершити повторення ✓':'Наступна вправа ↗','primary')}<button class="text-button" id="show-solution">Розбір і варіанти</button>${showSolution?`${solutionView(module(),task,availableTopicIds(boot.module),session.answers[i])}`:''}</div>`:''}</article></section><div class="surrender-bar"><p id="surrender-message">${surrenderMessage(session)||''}</p><button id="surrender" class="text-button" ${!canSurrender(session)?'hidden':''}>Зберегти й вийти ↗</button></div>`);
  $<HTMLTextAreaElement>('answer')?.setAttribute('data-ai-target','answer');
  $('check')?.setAttribute('data-ai-target','check');
  setSyntax(task,task.syntaxTopic??null);
  document.querySelectorAll<HTMLInputElement>('input[name="sql-line"]').forEach(input=>input.onchange=()=>{
    task.diagnosis={...task.diagnosis,line:Number(input.value)};queueSave();
  });
  const kind=$<HTMLSelectElement>('sql-issue-kind');
  if(kind)kind.onchange=()=>{task.diagnosis={...task.diagnosis,kind:kind.value};queueSave();};
  if(task.learning)setLearningExample(task,task.learning.showExample===true);
  $('sql-undo-wording')?.addEventListener('click',()=>{delete task.wording;showWording(task);void persist();});
  if(session.moduleId==='postgresql')sqlChat.mount(session.id,task.id,feedback?.message,boot.chatModels?.postgresql);
  releaseSqlGutter=bindSqlGutter($<HTMLTextAreaElement>('answer')!, $('gutter')!);
  $<HTMLTextAreaElement>('answer')?.addEventListener('input',e=>{session!.answers[i]=(e.target as HTMLTextAreaElement).value.slice(0,100000);void window.recall.sqlDraft(session!.id,i,session!.answers[i]).catch(error=>{notice=String(error);});queueSave();});
  $('answer')?.addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();const text=e.target as HTMLTextAreaElement;const pos=text.selectionStart;text.setRangeText('  ',pos,text.selectionEnd,'end');text.dispatchEvent(new Event('input'));}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void run(e.shiftKey);}});
  $('run')?.addEventListener('click',()=>void run(false));$('check')?.addEventListener('click',()=>void run(true));
  $('next')?.addEventListener('click',()=>{
    if(busy||!session)return;
    if(i===session.tasks.length-1)void end('completed');
    else void action(async()=>{session!.currentIndex=i+1;feedback=null;showSolution=false;await persist();exercise();});
  });
  $('show-solution')?.addEventListener('click',()=>{showSolution=!showSolution;exercise();});
  $('snooze-session')?.addEventListener('click',()=>void postpone());
  $('sql-break')?.addEventListener('click',()=>void changeSqlBreak(false));
  $('surrender')?.addEventListener('click',()=>{if(canSurrender(session!))void end('surrendered');});
}
async function changeSqlBreak(resume:boolean){
  await action(async()=>{await persist();session=await window.recall.sqlBreak(resume);render();});
}
async function run(check:boolean){
  if(!session||!runner||busy||session.paused||session.pauseUntil!==undefined||session.solved[session.currentIndex])return;
  const current=session.tasks[session.currentIndex];
  if(check&&(current.payload as SQLPayload)?.bug&&(!current.diagnosis?.line||!current.diagnosis.kind)){
    feedback={status:'incorrect',message:'Спочатку вибери рядок і тип помилки у блоці «Запит колеги».'};
    exercise();$('sql-issue-kind')?.scrollIntoView({block:'center'});return;
  }
  busy=true;exercise();
  await window.recall.activity('waiting');const waiting=setInterval(()=>void window.recall.activity('waiting'),5000);let result:ExecutionResult;
  try{if(sampling)await sampling;result=await runner.run(session.tasks[session.currentIndex],session.answers[session.currentIndex],check);}catch(error){result={status:'error',technical:true,message:String(error)};}finally{clearInterval(waiting);await window.recall.activity('interaction');}
  feedback=result;
  const submitted=session.tasks[session.currentIndex];
  if(boot.settings.studyAssist?.enabled!==false)void window.recall.assistSQL({sessionId:session.id,taskId:submitted.id,answer:session.answers[session.currentIndex],check,passed:check&&result.status==='correct',summary:result.message,
    diagnostic:result.diagnostic}).catch(()=>{});
  recordAttempt(session,result,check);
  if(check&&result.status==='correct'&&session.solved.every(Boolean)){
    try {
      // Decide whether to add a bonus now, while the check's time still applies.
      session=await window.recall.extendSession(session);
    } catch(error) {
      notice='Не вдалося підготувати додаткову вправу. '+String(error);
      await persist();
    }
  }else await persist();
  busy=false;
  if(result.technical){await end('technical');return;}
  if(session.paused){page='paused';render();}else{
    exercise();
    root.querySelector('.results-panel .feedback')?.classList.add('recall-result');
    if(check&&result.requirement)void enrichReview(session,submitted,result);
  }
}
async function postpone(){await action(async()=>{boot=await window.recall.snooze();if(session&&!session.endedAt&&session.mode==='daily'){session.paused=true;await persist();page='paused';}notice=boot.schedule.snoozedUntil&&boot.schedule.snoozedUntil>Date.now()?'Відкладено на 30 хвилин. Перед початком буде нове попередження.':'На сьогодні щоденну сесію вже завершено.';render();});}
function paused(){
  const until=boot.schedule.snoozedUntil?new Date(boot.schedule.snoozedUntil).toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'}):'пізніше';
  shell(`<section class="summary-card"><div class="summary-mark">Ⅱ</div><div class="eyebrow">ПРАКТИКА ЗБЕРЕЖЕНА</div><h1>Практику відкладено.</h1><p>Відповіді та час збережені. Можна продовжити зараз або повернутися після ${escape(until)}.</p><p class="pause-note">Програму можна згорнути. Відкладення не вважається здачею.</p>${button('resume-daily','Продовжити зараз ↗','primary')}${button('pause-longer','Ще 30 хвилин','secondary')}</section>`);
  $('resume-daily')?.addEventListener('click',()=>void action(async()=>{notice='';await window.recall.resumeDaily();}));
  $('pause-longer')?.addEventListener('click',()=>void postpone());
}
function nextLessonView(record:SessionRecord|null|undefined):string {
  if(!record||record.outcome!=='completed'||record.tasks.length<=3)return '';
  const lesson=module().taskProvider.nextLesson?.(availableTopicIds(boot.module));if(!lesson)return '';
  return `<details class="next-lesson"><summary>Наступний крок · ${escape(lesson.title)}</summary><p>${escape(lesson.explanation)}</p><p class="task-brief">${escape(lesson.brief)}</p><pre><code>${escape(lesson.example)}</code></pre><details><summary>Таблиці прикладу</summary>${renderTables(lesson.tables,true)}</details><p class="fine-print">Це необов’язкове знайомство з темою. Воно не змінює прогрес курсу; підтвердити навичку можна вправою в тренажері.</p>${button('lesson-course','Відкрити тренажер ↗','secondary')}</details>`;
}
async function start(review=false){await action(async()=>{boot=await window.recall.start(review?'sql-review':boot.demo?'demo':'practice');session=boot.activeSession;page='session';feedback=null;await initializeRunner();});}
async function initializeRunner(){
  if(!session)return;
  const id=session.id,current=module().runner.create();
  runner?.dispose();runner=current;ready=false;render();
  try{
    await current.prepare();
    if(runner!==current||session?.id!==id||session.endedAt)return;
    ready=true;
    if(!session.paused)await window.recall.sessionReady(id);
  }catch(error){
    if(runner!==current||session?.id!==id||session.endedAt)return;
    notice='Не вдалося запустити PostgreSQL. '+String(error);
    await end('technical');return;
  }
  render();
}
async function end(outcome:SessionRecord['outcome']){
  if(!session||finishing)return;finishing=true;busy=false;
  if(saveTimer){clearTimeout(saveTimer);saveTimer=null;}
  session.outcome=outcome;session.endedAt=new Date().toISOString();
  try{await window.recall.finishSession(session);runner?.dispose();runner=null;ready=false;await refresh();page='summary';render();}
  catch(error){notice=String(error);page='summary';render();}finally{finishing=false;}
}
function summary(){
  const last=session||boot.sessions.at(-1);const done=last?.solved.filter(Boolean).length||0;
  shell(`<section class="summary-card"><div class="summary-mark">${last?.outcome==='completed'?'✓':'✳'}</div><div class="eyebrow">НА СЬОГОДНІ ДОСТАТНЬО</div><h1>${last?.outcome==='completed'?(last.tasks.length===3?'Три маленькі кроки вперед.':'Практику завершено.'):last?.outcome==='technical'?'Зробимо технічну паузу.':'До решти повернемося.'}</h1><p>${last?.outcome==='technical'?'Рушій не зміг продовжити роботу. Перекриття прибрано; це не впливає на оцінку твоїх знань.':'Уже виконане збережено. Продовжуй свій день — знання дочекаються наступного повернення.'}</p><div class="summary-stats"><div><strong>${done}/${last?.tasks.length||3}</strong><span>вправ виконано</span></div><div><strong>${time(last?.activeMs||0)}</strong><span>часу на практику</span></div><div><strong>${last?.hintLevels.reduce((a,b)=>a+b,0)||0}</strong><span>підказок використано</span></div></div>${last?.outcome==='technical'?button('sql-retry','Спробувати ще раз','primary'):''}${button('summary-home','На головну ↗','primary')}${last&&['completed','surrendered'].includes(last.outcome||'')?`<details class="summary-solutions"><summary>Переглянути розбір і варіанти розв’язків</summary>${last.tasks.map((t,i)=>`<article class="summary-task"><h3>${escape(t.title)}</h3><p class="task-brief">${escape(t.brief)}</p>${solutionView(module(),t,availableTopicIds(boot.module),last.answers[i])}</article>`).join('')}</details>`:''}${nextLessonView(last)}</section>`);
  $('sql-retry')?.addEventListener('click',()=>void start());
  $('summary-home')?.addEventListener('click',()=>{page='home';render();});
  $('lesson-course')?.addEventListener('click',()=>void action(async()=>{notice=(await window.recall.openCourse()).message;render();}));
}
function studyDuration(ms:number){
  const total=minutes(ms);
  const hours=Math.floor(total/60);
  if(hours)return hours+' год '+(total%60)+' хв';
  return total?total+' хв':ms>0?'< 1 хв':'0 хв';
}

type Trouble=NonNullable<StudyStatistics['subjects'][number]['difficulty']>[number];

function reviewItems(subject:StudyStatistics['subjects'][number]){
  return (subject.difficulty??[]).filter(row=>row.misses||row.hints||row.latestScore!==undefined&&row.latestScore<70)
    .sort((a,b)=>b.misses-a.misses||b.hints-a.hints||(a.latestScore??100)-(b.latestScore??100));
}
function evidenceText(item:Trouble){
  const values:string[]=[];
  if(item.basis==='latest')values.push('остання перевірка');
  if(item.basis==='progress')values.push('за прогресом');
  if(item.checks&&item.basis==='history')values.push('перевірок '+item.checks);
  if(item.misses)values.push('невдалих спроб '+item.misses);
  if(item.hints)values.push('підказок '+item.hints);
  if(item.latestScore!==undefined)values.push('оцінка '+item.latestScore+'/100');
  if(item.elapsedMs)values.push(studyDuration(item.elapsedMs));
  return values.join(' · ');
}
function difficultyPanel(stats:StudyStatistics){
  const courses=stats.subjects.map(subject=>({subject,items:reviewItems(subject)})).filter(group=>group.items.length);
  if(!courses.length)return '<section class="panel difficulty-report"><h2>Що варто повторити</h2><p>Тут з’являться завдання з невдалими спробами, підказками або оцінкою нижче 70 зі 100.</p></section>';
  return `<section class="panel difficulty-report" aria-labelledby="difficulty-heading">
    <div class="panel-heading"><h2 id="difficulty-heading">Що варто повторити</h2>
      <button class="button secondary" id="copy-difficulty">Скопіювати зведення для ШІ</button></div>
    <p>Завдання з невдалими спробами, підказками або оцінкою нижче 70 зі 100. Деякі курси зберігають тільки останню перевірку.</p>
    ${courses.map(({subject,items})=>`<details>
      <summary>${escape(subject.title)} <small>${items.length}</small></summary>
      <ol>${items.map(item=>`<li><strong>${escape(item.label)}</strong><span>${escape(evidenceText(item))}</span></li>`).join('')}</ol>
    </details>`).join('')}
    <p role="status" id="difficulty-status">У зведенні лише назви завдань і показники. Тексти відповідей залишаються в Recall.</p>
  </section>`;
}

function studyOverview(stats:StudyStatistics){
  return `<div class="stats-overview study-overview">
    <article>${recallIcon('history')}<div><span>Активне навчання за весь час</span><strong>${escape(studyDuration(stats.activeMs))}</strong></div></article>
  </div>
  ${difficultyPanel(stats)}
  <div class="study-subjects">${stats.subjects.map(subject=>`<article class="panel study-subject" data-study-subject="${escape(subject.id)}" data-recall-course="${escape(subject.id)}">
    <h2><span class="recall-course-icon" aria-hidden="true">${trackIcon(subject.id)}</span>${escape(subject.title)}</h2>
    <strong class="study-subject-time">${subject.activeMs?escape(studyDuration(subject.activeMs)):'<span title="Час ще не зафіксовано">—</span>'}</strong>
    <p>${escape(subject.progress)}</p>
    ${subject.highlights?.length?`<ul>${subject.highlights.map(title=>`<li>${escape(title)}</li>`).join('')}</ul>`:''}
  </article>`).join('')}</div>
  <p class="muted study-coverage">Для Node.js, Git Tutor, Neovim Quest і курсів із папки час записується з цього оновлення. Попередній прогрес відображається за наявними записами.</p>`;
}
function statistics(){
  const history=boot.module.history;const confirmed=availableTopicIds(boot.module);
  const sessions=boot.sessions.filter(s=>(s.mode!=='demo'||boot.demo)&&s.endedAt);
  shell(`<section class="compact-heading"><h1>Навчальна статистика</h1><p>Активний час і збережений прогрес у Recall.</p></section><div id="study-overview"><p role="status">Завантажую статистику…</p></div><section class="panel"><div class="panel-heading"><h2>Теми ${escape(module().manifest.title)}</h2>${button('open-statistics','Відкрити папку ↗','secondary')}</div><div class="table-scroll"><table class="history-table"><thead><tr><th>Тема</th><th>Стан</th><th>Самостійно</th><th>Із допомогою</th><th>Наступне повторення</th></tr></thead><tbody>${module().catalog.map(t=>{const h=history[t.id];return `<tr><td><small>РОЗДІЛ ${t.chapter}</small>${escape(t.title)}</td><td><span class="topic-state ${confirmed.includes(t.id)?'known':''}">${confirmed.includes(t.id)?h?'У повторенні':'Ще не повторював':'Попереду'}</span></td><td>${h?.independent||'—'}</td><td>${h?.assisted||'—'}</td><td>${h?new Date(h.dueAt).toLocaleDateString('uk-UA'):'—'}</td></tr>`;}).join('')}</tbody></table></div></section><section class="panel"><h2>Останні сесії</h2>${sessions.length?sessions.slice(-15).reverse().map(s=>`<div class="session-row"><span>${new Date(s.startedAt).toLocaleString('uk-UA')}</span><span>${s.solved.filter(Boolean).length}/${s.tasks.length} вправ · ${time(s.activeMs)}</span><span>${s.outcome==='completed'?'Виконано':s.outcome==='surrendered'?'Завершено раніше':s.outcome==='technical'?'Технічна пауза':'Перервано'}</span>${['completed','surrendered'].includes(s.outcome||'')?`<button class="text-button" data-review-session="${escape(s.id)}">Розбір ↗</button>`:''}</div>`).join(''):'<p class="muted">Перші записи з’являться після практики.</p>'}</section>`);
  const overview=$('study-overview')!;
  void window.recall.studyStatistics().then(stats=>{
    if(!overview.isConnected)return;
    overview.innerHTML=studyOverview(stats);
    $('copy-difficulty')?.addEventListener('click',async()=>{
      const status=$('difficulty-status')!;
      const report=stats.subjects.flatMap(subject=>{
        const items=reviewItems(subject);
        return items.length?[subject.title,...items.map(item=>'- '+item.label+' — '+evidenceText(item))]:[];
      });
      try{
        await navigator.clipboard.writeText(['Допоможи скласти план повторення за цими результатами.',...report].join('\n'));
        status.textContent='Зведення скопійовано. Можеш вставити його у вибраний чат.';
      }catch{status.textContent='Не вдалося скопіювати зведення. Можеш виділити текст у списку.';}
    });
  }).catch(()=>{
    if(overview.isConnected)overview.textContent='Не вдалося завантажити зведення навчання.';
  });
  $('open-statistics')?.addEventListener('click',()=>void window.recall.openStatistics());
  document.querySelectorAll<HTMLButtonElement>('[data-review-session]').forEach(button=>button.addEventListener('click',()=>{const record=boot.sessions.find(s=>s.id===button.dataset.reviewSession);if(record){session=structuredClone(record);page='summary';showSolution=false;render();window.scrollTo(0,0);}}));
}
function openSharedAiSettings(){
  if($('ai-settings'))return;
  const modal=document.createElement('dialog');
  modal.className='ai-dialog';
  modal.setAttribute('aria-labelledby','ai-settings-title');
  modal.innerHTML=`<div class="ai-dialog-actions"><form method="dialog"><button class="button secondary">Закрити</button></form></div>${lunaSettings(boot)}`;
  document.body.append(modal);
  modal.addEventListener('close',()=>modal.remove(),{once:true});
  bindLunaSettings(boot,config=>{boot.aiSettings=config;},async choices=>{
    await window.recall.configureLunaModels(choices);
    boot.settings.lunaModels=choices;
    modal.querySelector('#luna-model-status')!.textContent='Моделі Luna збережено.';
  });
  modal.showModal();
}

function settings(){
  shell(`<section class="compact-heading settings-heading"><h1>Налаштування</h1><a class="button secondary" href="#ai-settings">Ключі, моделі й пріоритети ↓</a></section>${lunaSettings(boot)}<section class="panel settings-panel"><h2>AI Helper</h2>
    <label class="setting-row"><span>Інструменти уроку й нагадування</span><input id="assist-enabled" type="checkbox"></label>
    <label class="setting-row"><span>Звук нотифікацій</span><input id="assist-sound" type="checkbox"></label>
    <details><summary>Можливості AI Helper</summary>
      ${Object.entries({hints:'Враховувати повторні помилки у вправі',reminders:'Ненав’язливі нагадування',autoPause:'Автоматично ставити таймер на паузу після нагадування',highlights:'Показувати місце помилки на екрані',mcp:'Дозволити локальному MCP керувати Recall',fairnessAudit:'Журнал оцінок і повторна перевірка English',versioning:'Зберігати версії умов і підказок'}).map(([key,label])=>`<label class="setting-row"><span>${label}</span><input type="checkbox" data-assist-feature="${key}"></label>`).join('')}
      <label class="setting-row"><span>Зберігати останні версії умови / підказки</span><input id="assist-versions" type="number" min="1" max="20" value="5"></label>
    </details>
    <details><summary>Додаткові дозволи · Node.js</summary>
      ${Object.entries({hints:'Підказки й позначки',reminders:'Нагадування',autoPause:'Автопауза після нагадування',secondReview:'Повторно перевіряти оцінку',applyReview:'Оновлювати бал після рев’ю',adaptive:'Адаптувати пояснення',instructions:'Уточнювати інструкцію рев’юеру'}).map(([name,label])=>`<label class="setting-row"><span>${label}</span><input type="checkbox" data-node-helper="${name}"></label>`).join('')}
      <div class="button-row"><label>Версій пояснення <input type="number" min="1" max="20" data-node-helper="versions"></label></div>
      <div class="button-row"><label>Друга модель OpenRouter <input maxlength="140" data-node-helper="senior"></label>
      <label>Effort <select data-node-helper="effort"><option value="auto">Авто</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label><input type="checkbox" data-node-helper="paid"> Дозволити платну другу модель</label></div>
      <button type="button" class="button secondary" id="assist-recommended">Відновити рекомендовані</button>
    </details>
    <p class="muted">Робочий монітор доступний під час заняття. Цей вибір не передає зображення. Для допомоги відкрий Luna → Gemini Live, вибери вікно й натисни «Увімкнути».</p>
    <div class="button-row"><button class="button secondary" id="assist-preview">Прослухати звук</button><button class="button secondary" id="assist-sources">Знайти монітори</button>
      <label>Інші курси <select id="assist-capture"><option value="">Без додаткового монітора</option></select></label>
      <label>Node.js <select id="node-assist-capture"><option value="">Без додаткового монітора</option></select></label></div>
    <div class="button-row"><button class="button secondary" id="assist-mcp-start">Увімкнути локальний MCP</button><button class="button secondary" id="assist-mcp-stop">Вимкнути MCP</button></div>
    <label><input type="checkbox" id="assist-mcp-auto"> Запускати локальний MCP разом із Recall</label>
    <input id="assist-mcp-config"  aria-label="Конфігурація MCP" readonly hidden><p id="assist-status" role="status"></p></section>
    <section class="panel settings-panel"><h2>Історія версій умов і підказок</h2><p>Зміни зберігаються як окремі ревізії. Відкат додає нову версію й не стирає попередні.</p>
      <details class="assist-version-editor"><summary>Зберегти нову версію</summary><form id="assist-version-form">
        <div class="assist-version-fields"><label>Тип<select id="assist-version-kind"><option value="prompt">Промпт ШІ</option><option value="hint">Підказка</option><option value="exercise">Умова вправи</option></select></label>
          <label>Ключ історії<input id="assist-version-scope" maxlength="220" pattern="[A-Za-z0-9_:./-]+" required value="manual:custom:exercise"></label>
          <label>Курс<input id="assist-version-course" maxlength="100" required></label><label>ID уроку<input id="assist-version-lesson" maxlength="120" required></label>
          <label>Ключ вправи<input id="assist-version-task" maxlength="120" required></label><label>Назва<input id="assist-version-title" maxlength="240" required></label></div>
        <label id="assist-version-content-label"><span>Текст промпта</span><textarea id="assist-version-content" maxlength="16000" rows="5" required></textarea></label>
        <label>Коротко про зміну<textarea id="assist-version-note" maxlength="600" rows="2" required></textarea></label>
        <div class="button-row"><button class="button primary" type="submit">Зберегти версію</button><span id="assist-version-form-status" role="status"></span></div>
      </form></details>
      <div class="button-row"><button class="button secondary" id="assist-versions-refresh">Оновити історію</button><span id="assist-versions-status" role="status"></span></div><div id="assist-version-rows"></div><pre id="assist-version-diff" hidden></pre></section>
    <section class="panel settings-panel">
      <h2>Мікрофон English</h2>
      <p>Запис починається лише після натискання «Record reply» або «Record». Аудіо зберігається на цьому ПК. Gemini Live має окремий дозвіл.</p>
      <div class="button-row"><button type="button" class="button secondary" id="english-mic-reset" disabled>Скинути дозвіл</button><span id="english-mic-status" role="status"></span></div>
    </section>
    <section class="panel settings-panel"><h2>Перевірка оцінок English</h2><p>Усі відповіді й оцінки зберігаються локально. Інший прохід моделі перевіряє те саме завдання, відповідь і критерії; він додає висновок до журналу, не змінюючи початкову оцінку.</p><div class="button-row"><button class="button secondary" id="english-audit-refresh">Оновити журнал</button><span id="english-audit-status" role="status"></span></div><div id="english-audit-rows"></div></section>
    <section class="panel settings-panel"><h2>Календар Recall</h2><p>Автоматичні заняття й нагадування працюють у вибрані дні. Відлік нового дня починається о 05:00 за Києвом. Вправи можна починати вручну щодня.</p>
    <div class="button-row" role="group" aria-label="Дні тижня">${['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map((label,index)=>`<label><input type="checkbox" data-recall-weekday value="${(index+1)%7}"> ${label}</label>`).join('')}</div>
    <div class="button-row"><label>Місяць <input id="recall-month" type="month"></label><span class="muted">● Активний день · ○ Відпочинок</span></div><div id="recall-month-days" class="recall-month-grid" aria-label="Дні місяця"></div><div class="button-row"><label>Дата <input id="recall-date" type="date"></label><label>Виняток <select id="recall-date-mode"><option value="default">За днями тижня</option><option value="true">Recall увімкнено</option><option value="false">День відпочинку</option></select></label><button class="button primary" id="recall-save-calendar">Зберегти календар</button></div><p id="recall-calendar-status" role="status"></p></section>${trackVisibilitySettings()}${scheduleSettings()}<section class="panel settings-panel"><h2>Щоденне повторення</h2><label class="setting-row"><div><strong>Запускати разом із Windows</strong><p>Програма чекає у треї та рахує час користування ПК.</p></div><input type="checkbox" id="auto-start" ${boot.settings.autoStart?'checked':''}></label><div class="setting-row"><div><strong>Кількість вправ у SQL-сесії</strong><p>Після основних вправ можливі до двох додаткових, якщо залишився час. У вправі доступна Luna.</p></div><span class="pill">3 + ДО 2 ВПРАВ</span></div><div class="setting-row"><div><strong>Додаткові вправи за швидке проходження</strong><p>За швидшого проходження додається до двох вправ, насамперед на слабкі вивчені теми.</p></div><select id="min-practice">${[5,7,10,15].map(n=>`<option value="${n}" ${boot.settings.minPracticeMinutes===n?'selected':''}>${n} хвилин</option>`).join('')}</select></div><div class="setting-row"><div><strong>Попередження без перемикання фокуса</strong><p>Справа знизу, без перемикання фокуса. Ctrl+Shift+A відкладає запрошення SQL або English на 30 хвилин.</p></div>${button('test-warning','Перевірити попередження','secondary',!dailyTrack('postgresql'))}</div><label class="setting-row"><div><strong>Попереджати перед SQL і після 16:00</strong><p>У режимі за активністю показувати «Готовий?» незалежно від часу доби.</p></div><input type="checkbox" id="sql-warn-after-16" ${boot.settings.sqlWarnAfter16!==false?'checked':''}></label>${button('save-settings','Зберегти налаштування','primary')}</section>${sqlAISettings(boot)}<section class="panel"><h2>Прогрес і файли</h2><p class="muted">Статистика зберігається лише локально:</p><code class="path">${escape(boot.settings.statisticsPath)}</code><div class="button-row">${button('open-course','Відкрити тренажер ↗','secondary')}${button('import-progress','Імпортувати JSON','secondary')}${button('open-statistics','Папка статистики','secondary')}</div></section>`);
  bindTrackVisibility();
  bindAssistSettings();
  bindEnglishMicrophone();
  bindEnglishAssessmentAudit();
  bindAssistVersionHistory();
  bindRecallCalendar();
  for(const track of LEARNING_TRACKS){
    const mode=$<HTMLSelectElement>('schedule-mode-'+track.id)!;
    const format=$<HTMLSelectElement>('track-format-'+track.id)!;
    const timeFields=$<HTMLFieldSetElement>('track-time-fields-'+track.id)!;
    format.addEventListener('change',()=>{
      timeFields.hidden=timeFields.disabled=format.value==='course';
    });
    mode.addEventListener('change',()=>{
      const showTime=mode.value==='clock';
      $('schedule-time-label-'+track.id)!.hidden=!showTime;
      $<HTMLInputElement>('schedule-time-'+track.id)!.disabled=!showTime;
    });
  }
  bindLunaSettings(boot,config=>{boot.aiSettings=config;},async choices=>{
    await window.recall.configureLunaModels(choices);
    await refresh();
    notice='Моделі Luna збережено.';
    render();
  });
  $('track-schedule-form')?.addEventListener('submit',event=>{
    event.preventDefault();
    const durationMinutes:TrackDurations={},startTimes:TrackStarts={},trackModes:TrackModes={};
    for(const track of LEARNING_TRACKS){
      const mode=$<HTMLSelectElement>('schedule-mode-'+track.id)!.value;
      const clock=$<HTMLInputElement>('schedule-time-'+track.id)!.value;
      trackModes[track.id]=$<HTMLSelectElement>('track-format-'+track.id)!.value==='course'?'course':'daily';
      if(trackModes[track.id]==='course')continue;
      if(mode==='clock'&&!isClockTime(clock))return;
      startTimes[track.id]=mode==='activity'?'activity':mode==='clock'&&isClockTime(clock)?clock:null;
      durationMinutes[track.id]=$<HTMLInputElement>('duration-'+track.id)!.valueAsNumber;
    }
    void action(async()=>{
      await window.recall.configureTracks({durationMinutes,startTimes,trackModes,englishPauseMinutes:$<HTMLInputElement>('english-pause-minutes')!.valueAsNumber});
      await refresh();
      notice='Розклад і тривалість збережено.';
      render();
    });
  });
  for(const id of ['sql-ai-save','sql-ai-test','sql-ai-prepare'])$(id)?.addEventListener('click',()=>void action(async()=>{const buttons=['sql-ai-save','sql-ai-test','sql-ai-prepare'].map(k=>$<HTMLButtonElement>(k)!);for(const button of buttons)button.disabled=true;const status=$('sql-ai-status')!;status.textContent=id==='sql-ai-prepare'?'Готуємо новий пакет, екран не блокується…':'Перевіряємо налаштування…';try{const result=await window.recall.sqlAI({action:id==='sql-ai-save'?'settings':id==='sql-ai-test'?'test':'prepare',options:id==='sql-ai-save'?{enabled:$<HTMLInputElement>('sql-ai-enabled')!.checked,fallbackEnabled:$<HTMLInputElement>('sql-ai-fallback')!.disabled?undefined:$<HTMLInputElement>('sql-ai-fallback')!.checked,learningBonus:$<HTMLInputElement>('sql-ai-learning')!.checked,reviewAI:$<HTMLInputElement>('sql-ai-review')!.checked}:undefined});await refresh();notice=result.message;render();}finally{for(const button of buttons)button.disabled=false;}}));
  $('test-warning')?.addEventListener('click',()=>void window.recall.previewWarning());
  $('save-settings')?.addEventListener('click',()=>void action(async()=>{await window.recall.configure({autoStart:$<HTMLInputElement>('auto-start')!.checked,sqlWarnAfter16:$<HTMLInputElement>('sql-warn-after-16')!.checked,minPracticeMinutes:Number($<HTMLSelectElement>('min-practice')!.value)});await refresh();notice='Налаштування збережено.';render();}));

}
function render(){if(page!=='courses')folderCourses?.unmount();if(englishScreen){englishScreen.dispose();englishScreen=null;}if(page==='english')englishPage();else if(page==='courses'){
  shell('<section class="compact-heading"><h1>Курси</h1><p>Навчайся у своєму темпі, без таймера й розкладу.</p></section>'+osintCard()+learningCards('course')+'<div id="folder-courses"></div>');
  for(const track of LEARNING_TRACKS)$('open-track-'+track.id)?.addEventListener('click',()=>void action(()=>window.recall.openTrackCourse(track.id)));
  (folderCourses??=new FolderCoursesView(window.recall)).mount($('folder-courses')!);
}else if(page==='paused')paused();else if(page==='session')exercise();else if(page==='statistics')statistics();else if(page==='settings')settings();else if(page==='summary')summary();else home();}
function bindCourse(){$('open-course')?.addEventListener('click',()=>void action(async()=>{notice=(await window.recall.openCourse()).message;render();}));}
function bindImport(){$('import-progress')?.addEventListener('click',()=>void action(async()=>{notice=(await window.recall.importProgress()).message;await refresh();render();}));}
async function refresh(){boot=await window.recall.bootstrap();setRecallMotion(boot.settings.interfaceMotion===true);}
async function action(fn:()=>Promise<void>){try{await fn();}catch(error){notice=String(error);render();}}
function queueSave(){if(saveTimer)clearTimeout(saveTimer);saveTimer=setTimeout(()=>{saveTimer=null;void persist();},400);}
async function persist(){if(session&&!session.endedAt){try{await window.recall.saveSession(session);lastSavedAt=Date.now();return true;}catch(error){notice=`Не вдалося зберегти сесію: ${String(error)}`;}}return false;}
function tick(active:boolean,clock?:{id:string;activeMs:number;taskElapsedMs:number[]}){
  const now=Date.now();const delta=Math.min(1500,Math.max(0,now-previousTick));previousTick=now;
  if(session?.pauseUntil!==undefined){const label=$('sql-break-clock');if(label)label.textContent=time(Math.max(0,session.pauseUntil-now));return;}
  if(!session||session.endedAt||session.paused||!active||finishing)return;
  if(clock&&clock.id===session.id){session.activeMs=clock.activeMs;session.taskElapsedMs=[...clock.taskElapsedMs];}
  if($('session-clock'))$('session-clock')!.textContent=`${time(session.activeMs)} / ${time(sqlDuration(session)*minuteMs)}`;
  const surrender=$('surrender');if(surrender)surrender.hidden=!canSurrender(session);
  const bar=document.querySelector<HTMLElement>('.surrender-bar');if(bar)bar.hidden=!canSurrender(session);
  if($('surrender-message'))$('surrender-message')!.textContent=surrenderMessage(session)||'';
  if(now-lastSavedAt>10000)void persist();
}
function bindRecallCalendar(){
  const calendar=structuredClone(boot.settings.recallCalendar??{weekdays:[0,1,2,3,4,5,6],dates:{}});
  const date=$<HTMLInputElement>('recall-date')!,override=$<HTMLSelectElement>('recall-date-mode')!,status=$('recall-calendar-status')!;
  const days=[...document.querySelectorAll<HTMLInputElement>('[data-recall-weekday]')];
  for(const day of days)day.checked=calendar.weekdays.includes(Number(day.value));
  const syncDate=()=>{override.value=calendar.dates[date.value]===undefined?'default':String(calendar.dates[date.value]);};
  const month=$<HTMLInputElement>('recall-month')!,grid=$('recall-month-days')!;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date());
  const paint=()=>{
    const match=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(month.value);
    if(!match)return;
    const [year,index]=match.slice(1).map(Number);
    const offset=(new Date(Date.UTC(year,index-1,1)).getUTCDay()+6)%7,length=new Date(Date.UTC(year,index,0)).getUTCDate();
    grid.innerHTML=['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(day=>'<span>'+day+'</span>').join('')+'<i></i>'.repeat(offset);
    for(let day=1;day<=length;day++){
      const key=month.value+'-'+String(day).padStart(2,'0'),weekday=new Date(Date.UTC(year,index-1,day)).getUTCDay();
      const enabled=(date.value===key&&override.value!=='default')?override.value==='true':
        calendar.dates[key]??days.some(control=>control.checked&&Number(control.value)===weekday);
      const button=document.createElement('button');button.type='button';button.dataset.enabled=String(enabled);
      button.textContent=String(day);button.setAttribute('aria-label',key+' · '+(enabled?'Активний день':'Відпочинок'));
      button.setAttribute('aria-pressed',String(date.value===key));
      if(key===today)button.setAttribute('aria-current','date');
      button.onclick=()=>{date.value=key;syncDate();paint();grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();};
      grid.append(button);
    }
  };
  date.value=today;month.value=today.slice(0,7);
  date.onchange=()=>{if(date.value)month.value=date.value.slice(0,7);syncDate();paint();};
  month.onchange=paint;override.onchange=paint;
  for(const day of days)day.onchange=paint;
  syncDate();paint();
  $('recall-save-calendar')!.onclick=()=>{calendar.weekdays=days.filter(day=>day.checked).map(day=>Number(day.value));
    if(date.value){if(override.value==='default')delete calendar.dates[date.value];else calendar.dates[date.value]=override.value==='true';}
    void window.recall.recallCalendar(calendar).then(()=>{boot.settings.recallCalendar=structuredClone(calendar);status.textContent='Календар збережено.';paint();}).catch(error=>{status.textContent=String(error);});
  };
}
function bindEnglishMicrophone(){
  const reset=$<HTMLButtonElement>('english-mic-reset'),status=$('english-mic-status');
  if(!reset||!status)return;
  const update=async(clear=false)=>{
    reset.disabled=true;
    try{
      if(clear)await window.recall.englishResetRecordingPermission();
      const state=await window.recall.englishRecordingPermission();
      status.textContent=state==='ask'?'Запитаємо дозвіл під час наступної спроби запису.':
        state==='allowed'?'Запис дозволено.':'Доступ відхилено. Скинь вибір, щоб дозволити запис наступного разу.';
      reset.disabled=state==='ask';
    }catch{status.textContent='Не вдалося оновити дозвіл на мікрофон.';reset.disabled=false;}
  };
  reset.onclick=()=>void update(true);
  void update();
}
function bindEnglishAssessmentAudit(){
  const host=$('english-audit-rows'),status=$('english-audit-status'),refresh=$<HTMLButtonElement>('english-audit-refresh');
  if(!host||!status||!refresh)return;
  const render=async()=>{
    refresh.disabled=true;status.textContent='Завантажую локальний журнал…';
    try{
      const records=await window.recall.englishGradeAudit(30);host.replaceChildren();
      if(!records.length){status.textContent='Журнал поки порожній.';return;}
      for(const record of records){
        const card=document.createElement('article');card.className='panel english-audit-card';
        const heading=document.createElement('h3');heading.textContent=`${record.lessonTitle||record.lessonId} · ${record.block} · ${record.result.score===undefined?'без бала':record.result.score+'/100'}`;card.append(heading);
        const task=document.createElement('p');task.textContent=record.task;card.append(task);
        const answerLabel=document.createElement('strong');answerLabel.textContent='Перевірена відповідь';card.append(answerLabel);
        const answer=document.createElement('blockquote');answer.textContent=record.checkedAnswer;card.append(answer);
        const feedback=document.createElement('p');feedback.textContent=record.explanation.summary||record.result.message||'Оцінювання записане.';card.append(feedback);
        const meta=document.createElement('small');meta.textContent=`${record.source==='ai'?'AI':'Локальна перевірка'} · ${record.ai?.provider||record.criterion}${record.ai?.model?' · '+record.ai.model:''} · ${new Date(record.checkedAt).toLocaleString()}`;card.append(meta);
        const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Критерії та промпт оцінювання';details.append(summary);
        const criteria=document.createElement('p');criteria.textContent=`Критерій: ${record.criteria||record.criterion}`;details.append(criteria);
        if(record.modelPrompt){const prompt=document.createElement('pre');prompt.textContent=record.modelPrompt;details.append(prompt);}
        card.append(details);
        const initial=document.createElement('p');initial.textContent=`Початкова оцінка: ${record.result.score===undefined?'не оцінювалась':record.result.score+'/100'}`;card.append(initial);
        if(record.secondReview){const reviewed=document.createElement('p');reviewed.textContent=`Друга оцінка: ${record.secondReview.revisedScore===null||record.secondReview.revisedScore===undefined?'бал не змінено':record.secondReview.revisedScore+'/100'} · ${record.secondReview.confirmed?'початкову оцінку підтверджено':'є підстава для перегляду'}. ${record.secondReview.explanation}`;card.append(reviewed);}
        if(record.fairness){const fairness=document.createElement('p');fairness.textContent=`Твоя позначка: ${record.fairness.verdict==='fair'?'справедливо':'несправедливо'}`;card.append(fairness);}
        if(record.source==='ai'){
          const actions=document.createElement('div');actions.className='button-row';
          const review=document.createElement('button');review.type='button';review.className='button secondary';review.textContent=record.secondReview?'Повторити незалежну перевірку':'Перевірити оцінку іншою моделлю';
          review.onclick=async()=>{review.disabled=true;status.textContent='Надсилаю те саме завдання, відповідь і критерії на повторний перегляд…';try{const result=await window.recall.englishGradeSecondReview({recordId:record.id});status.textContent=`Перевірка завершена: ${result.confirmed?'оцінку підтверджено':'модель рекомендує перегляд'}.`;await render();}catch(error){status.textContent='Не вдалося перевірити оцінку: '+String(error);}finally{review.disabled=false;}};
          actions.append(review);
          for(const [verdict,label] of [['fair','Справедливо'],['unfair','Несправедливо']] as const){const vote=document.createElement('button');vote.type='button';vote.className='button secondary';vote.textContent=label;vote.setAttribute('aria-pressed',String(record.fairness?.verdict===verdict));vote.onclick=async()=>{vote.disabled=true;try{await window.recall.englishGradeFairness({recordId:record.id,verdict});status.textContent='Позначку додано до журналу.';await render();}catch(error){status.textContent='Не вдалося зберегти позначку: '+String(error);}finally{vote.disabled=false;}};actions.append(vote);}
          card.append(actions);
        }
        host.append(card);
      }
      status.textContent=`Записів у журналі: ${records.length}. Початкові оцінки не перезаписуються.`;
    }catch(error){status.textContent='Не вдалося прочитати журнал: '+String(error);}
    finally{refresh.disabled=false;}
  };
  refresh.onclick=()=>void render();
  void render();
}
function bindAssistVersionHistory(){
  const host=$('assist-version-rows'),status=$('assist-versions-status'),diff=$<HTMLPreElement>('assist-version-diff'),refresh=$<HTMLButtonElement>('assist-versions-refresh');
  if(!host||!status||!diff||!refresh)return;
  const form=$<HTMLFormElement>('assist-version-form')!,formStatus=$('assist-version-form-status')!,kind=$<HTMLSelectElement>('assist-version-kind')!,contentField=$<HTMLTextAreaElement>('assist-version-content')!,contentLabel=$<HTMLSpanElement>('assist-version-content-label')!.querySelector('span')!;
  const submit=form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const updateContentLimit=()=>{contentField.maxLength=kind.value==='prompt'?16000:kind.value==='hint'?4000:12000;contentLabel.textContent=kind.value==='prompt'?'Текст промпта ШІ':kind.value==='hint'?'Текст підказки':'Умова вправи';contentField.setAttribute('aria-label',contentLabel.textContent);};
  kind.addEventListener('change',updateContentLimit);updateContentLimit();
  const render=async()=>{
    refresh.disabled=true;status.textContent='Завантажую версії…';
    try{
      const revisions=await window.recall.assistVersionsList();host.replaceChildren();diff.hidden=true;
      if(!revisions.length){status.textContent='Поки немає версій. Створи першу у формі вище або додай її через MCP.';return;}
      const groups=new Map<string,typeof revisions>();for(const item of revisions)groups.set(item.scope,[...(groups.get(item.scope)||[]),item]);
      for(const [scope,items] of groups){
        items.sort((a,b)=>b.version-a.version);
        const section=document.createElement('section');section.className='assist-version-group';
        const title=document.createElement('h3');title.textContent=`${items[0].course} · ${items[0].title} · ${scope}`;section.append(title);
        for(const item of items){
          const row=document.createElement('article');row.className='setting-row assist-version-row';
          const label=document.createElement('span');label.textContent=`v${item.version} · ${new Date(item.createdAt).toLocaleString()} · ${item.source}`;row.append(label);
          const actions=document.createElement('div');actions.className='button-row';
          const older=items.find(candidate=>candidate.version<item.version);
          if(older){const compare=document.createElement('button');compare.type='button';compare.className='button secondary';compare.textContent=`Порівняти з v${older.version}`;compare.onclick=async()=>{compare.disabled=true;try{const result=await window.recall.assistVersionsDiff({scope,fromId:older.id,toId:item.id});diff.textContent=result.lines.join('\n')||'Змін немає.';diff.hidden=false;status.textContent=`Порівняння v${older.version} → v${item.version}`;}catch(error){status.textContent=String(error);}finally{compare.disabled=false;}};actions.append(compare);}
          const rollback=document.createElement('button');rollback.type='button';rollback.className='button secondary';rollback.textContent='Створити відкат';rollback.onclick=async()=>{rollback.disabled=true;try{const next=await window.recall.assistVersionsRollback({scope,id:item.id});status.textContent=`Створено нову версію v${next.version}; історію збережено.`;await render();}catch(error){status.textContent='Не вдалося створити відкат: '+String(error);}finally{rollback.disabled=false;}};actions.append(rollback);row.append(actions);section.append(row);
        }
        host.append(section);
      }
      status.textContent=`Версій: ${revisions.length}. Для кожної вправи зберігається окрема історія.`;
    }catch(error){status.textContent='Не вдалося завантажити версії: '+String(error);}
    finally{refresh.disabled=false;}
  };
  form.onsubmit=event=>{event.preventDefault();void (async()=>{
    submit.disabled=true;formStatus.textContent='Зберігаю…';
    try{
      const scope=$<HTMLInputElement>('assist-version-scope')!.value.trim();
      const revisions=await window.recall.assistVersionsList(scope),previous=revisions.at(-1);
      const content:import('./core/assist-versions').AssistVersionContent={
        course:$<HTMLInputElement>('assist-version-course')!.value.trim(),
        lessonId:$<HTMLInputElement>('assist-version-lesson')!.value.trim(),
        taskId:$<HTMLInputElement>('assist-version-task')!.value.trim(),
        title:$<HTMLInputElement>('assist-version-title')!.value.trim(),
        prompt:previous?.prompt??'',
        ...(previous?.systemPrompt===undefined?{}:{systemPrompt:previous.systemPrompt}),
        ...(previous?.guidance===undefined?{}:{guidance:previous.guidance}),
      };
      if(kind.value==='prompt')content.systemPrompt=contentField.value;
      else if(kind.value==='hint')content.guidance=contentField.value;
      else content.prompt=contentField.value;
      const saved=await window.recall.assistVersionsCommit({...content,scope,changeNote:$<HTMLTextAreaElement>('assist-version-note')!.value.trim(),...(previous?{parentId:previous.id}:{})});
      contentField.value='';$<HTMLTextAreaElement>('assist-version-note')!.value='';
      formStatus.textContent='Створено v'+saved.version+'.';
      await render();
    }catch(error){formStatus.textContent='Не вдалося зберегти версію: '+String(error);}
    finally{submit.disabled=false;}
  })();};
  refresh.onclick=()=>void render();void render();
}
function bindAssistSettings(){
  const enabled=$<HTMLInputElement>('assist-enabled')!,sound=$<HTMLInputElement>('assist-sound')!,source=$<HTMLSelectElement>('assist-capture')!,nodeSource=$<HTMLSelectElement>('node-assist-capture')!,status=$('assist-status')!;
  const options=Array.from(document.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-node-helper]'));
  const features=Array.from(document.querySelectorAll<HTMLInputElement>('[data-assist-feature]'));
  const versions=$<HTMLInputElement>('assist-versions')!;
  const mcpAuto=$<HTMLInputElement>('assist-mcp-auto')!;
  const loadOptions=(settings?:import('./core/study-assist').AssistSettings)=>{
    if(!settings)return;
    const config=settings.node;
    for(const item of options){
      const value=config?.[item.dataset.nodeHelper as keyof typeof config];
      if(item instanceof HTMLInputElement&&item.type==='checkbox')item.checked=value===true;
      else if(value!==undefined)item.value=String(value);
      item.disabled=!enabled.checked;
    }
    for(const input of features){input.checked=(settings.features as Record<string,boolean>|undefined)?.[input.dataset.assistFeature||'']!==false;input.disabled=!enabled.checked;}
    versions.value=String(settings.versions??5);versions.disabled=!enabled.checked;
    mcpAuto.checked=settings.mcpAutoStart===true;
  };
  const set=async(restore=false)=>{
    for(const item of options)if(!item.checkValidity()&&!restore){item.reportValidity();return;}
    const node=Object.fromEntries(options.map(item=>[item.dataset.nodeHelper,item instanceof HTMLInputElement&&item.type==='checkbox'
      ?item.checked:item instanceof HTMLInputElement&&item.type==='number'?item.valueAsNumber:item.value]));
      const featureValues=Object.fromEntries(features.map(input=>[input.dataset.assistFeature,input.checked]));
    const current=await window.recall.assistSettings({enabled:enabled.checked,sound:sound.checked,
      mcpAutoStart:mcpAuto.checked,
      features:featureValues,versions:versions.valueAsNumber,node:(restore?{}:node) as import('./core/node-helper').NodeHelperSettings});
    boot.settings.studyAssist=current.settings;
    loadOptions(current.settings);
  };
  const save=()=>void set().catch(()=>{status.textContent='Не вдалося зберегти налаштування.';});
  for(const item of options)item.onchange=save;
  for(const item of features)item.onchange=save;
  versions.onchange=mcpAuto.onchange=save;
  $('assist-recommended')!.onclick=()=>void set(true).catch(()=>{status.textContent='Не вдалося відновити налаштування.';});
  enabled.onchange=sound.onchange=()=>void set().catch(()=>{status.textContent='Не вдалося зберегти налаштування.';});
  const mcp=$<HTMLInputElement>('assist-mcp-config')!;
  for(const [id,enabled] of [['assist-mcp-start',true],['assist-mcp-stop',false]] as const)$(id)!.onclick=()=>void window.recall.assistMcp(enabled).then(info=>{
    mcp.hidden=!info;mcp.value=info?JSON.stringify({url:info.url,headers:{Authorization:'Bearer '+info.token}}):'';if(info)mcp.select();
    status.textContent=info?'Локальний MCP запущено. Скопіюй конфігурацію у свій клієнт.':'Локальний MCP зупинено.';
  }).catch(error=>{status.textContent=String(error);});
  $('assist-preview')!.onclick=()=>void window.recall.assistPreview().catch(()=>{});
  $('assist-sources')!.onclick=()=>void window.recall.assistSources().then(sources=>{
    const prior=source.value,nodePrior=nodeSource.value;
    const monitors=sources.filter(item=>item.kind==='screen');
    source.replaceChildren(new Option('Без додаткового монітора',''),
      ...monitors.map(item=>new Option('Монітор · '+item.name,item.id)));
    source.value=prior==='lesson'||monitors.some(item=>item.id===prior)?prior:'';
    nodeSource.replaceChildren(new Option('Без додаткового монітора',''),
      ...sources.map(item=>new Option((item.kind==='screen'?'Екран · ':'Вікно · ')+item.name,item.id)));
    nodeSource.value=nodePrior==='lesson'||sources.some(item=>item.id===nodePrior)?nodePrior:'';
  }).catch(()=>{status.textContent='Не вдалося отримати список вікон.';});
  source.onchange=()=>{void window.recall.assistSource(source.value||null).then(selection=>{status.textContent=selection?'Джерело · '+selection.name:'Монітор відключено.';}).catch(error=>{status.textContent=String(error);});};
  nodeSource.onchange=()=>void window.recall.assistNodeSource(nodeSource.value||null).then(selection=>{status.textContent=selection?'Node.js · джерело · '+selection.name:'Node.js · монітор відключено.';}).catch(error=>{status.textContent=String(error);});
  void window.recall.assistSettings().then(current=>{
    if(!enabled.isConnected)return;
    enabled.checked=current.settings.enabled;sound.checked=current.settings.sound;
    loadOptions(current.settings);
    if(!current.source&&current.settings.captureMode==='selected-screen')status.textContent='Вибраний монітор недоступний. Онови список екранів.';
    if(current.source&&current.source.id!=='lesson')source.add(new Option(current.source.name,current.source.id,true,true));
    if(current.nodeSource&&current.nodeSource.id!=='lesson')nodeSource.add(new Option(current.nodeSource.name,current.nodeSource.id,true,true));
  }).catch(()=>{});
}
async function initialize(){
  if(!window.recall){root.innerHTML='<main style="padding:40px;font:18px system-ui">Відкрий SQL Recall через Windows-програму, а не як окрему вебсторінку.</main>';return;}
  window.recall.onAssistCard(card=>{
    const area=document.querySelector('.en-exercise, .task-panel, main.main');if(!area)return;
    document.getElementById('recall-live-help')?.remove();
    const panel=document.createElement('aside');panel.className='notice';panel.id='recall-live-help';panel.tabIndex=-1;
    const message=document.createElement('p');message.textContent=card.text;
    const close=document.createElement('button');close.className='button secondary';close.textContent='Прибрати пояснення';close.onclick=()=>panel.remove();
    const focus=document.createElement('button');focus.className='button secondary';focus.textContent='До відповіді';
    focus.onclick=()=>document.querySelector<HTMLElement>('textarea[data-en-answer], #answer')?.focus();
    panel.append(message,focus,close);area.prepend(panel);if(card.focus)panel.focus({preventScroll:true});
  });
  window.recall.onAssistTarget(target=>{
    const editor=target.key?document.querySelector<HTMLTextAreaElement>(`[data-en-answer="${CSS.escape(target.key)}"]`):$<HTMLTextAreaElement>('answer');
    if(!editor){document.querySelector('#feedback')?.scrollIntoView({block:'center'});return;}
    if(!target.key&&target.offset===undefined){document.querySelector('#feedback')?.scrollIntoView({block:'center'});return;}
    editor.scrollIntoView({block:'center'});editor.focus();
    if(target.offset!==undefined){const end=target.offset+(editor.value.slice(target.offset).match(/^\w+/)?.[0]?.length||1);editor.setSelectionRange(target.offset,end);}
    if(target.quote){const at=editor.value.indexOf(target.quote);if(at>=0&&at===editor.value.lastIndexOf(target.quote))editor.setSelectionRange(at,at+target.quote.length);}
  });
  window.recall.onAssistHighlight(target=>{
    const result=showAssistHighlight(target);
    if(result.needsClarification){const note=document.createElement('aside');note.className='notice';note.setAttribute('role','status');note.textContent=result.reason??'Не вдалося точно визначити місце.';document.body.append(note);setTimeout(()=>note.remove(),5000);}
  });
  await refresh();session=boot.activeSession;if(boot.activeLearningSession?.moduleId==='english')page='english';else if(session&&(!session.paused||dailyTrack('postgresql')))page=session.paused?'paused':'session';render();
  if(page==='session'&&session&&!session.paused)void initializeRunner();
  setInterval(()=>{if(page==='english'&&!(boot.activeLearningSession?.moduleId==='english'&&boot.activeLearningSession.status==='active'))void window.recall.bootstrap().then(next=>{if(page!=='english')return;const changed=boot.english?.readonly!==next.english?.readonly||boot.english?.revision!==next.english?.revision;boot.english=next.english;if(changed)render();}).catch(()=>{});},5000);
  setInterval(()=>{if(!document.body.classList.contains('focus-session')&&!document.hidden)void window.recall.trackProgress().then(syncTrackRows).catch(()=>{});},15000);
  window.recall.onEvent(event=>{if(event.type==='tick'){if(page==='english'&&event.clock&&boot.english?.run?.id===event.clock.id)englishScreen?.clock(event.clock.activeMs,!!event.active,event.clock.breakRemainingMs);else tick(!!event.active,event.clock);return;}void action(async()=>{
    if(event.type==='pause'&&session&&!session.endedAt&&page!=='english'){session.paused=true;page='paused';await persist();}
    if((page==='settings'||page==='courses')&&(event.type==='progress'||event.type==='schedule')){
      if(page==='courses'&&event.type==='progress'){
        const info=(await window.recall.bootstrap()).osint;
        if(page==='courses'&&info&&JSON.stringify(boot.osint)!==JSON.stringify(info)){boot.osint=info;render();return;}
      }
      syncTrackRows(await window.recall.trackProgress());return;
    }
    await refresh();
    if(event.type==='english'){page='english';render();return;}
    if(event.type==='sql-state'){
      if(page==='session'){
        if(boot.activeSession)session=boot.activeSession;
        else{
          const id=session?.id;
          session=boot.sessions.find(s=>s.id===id)||null;
          runner?.dispose();runner=null;ready=false;page='summary';
        }
        render();
      }
      return;
    }
    if(event.type==='daily'||event.type==='practice'){session=boot.activeSession;page=session?.paused?'paused':'session';feedback=null;previousTick=Date.now();if(!session?.paused)await initializeRunner();else render();}
    else if(page!=='session'&&(page!=='english'||event.type!=='schedule'&&event.type!=='progress'))render();
  });});
}
void initialize().catch(error=>{root.textContent=`Не вдалося запустити інтерфейс: ${String(error)}. Закрий програму й відкрий її знову.`;});
