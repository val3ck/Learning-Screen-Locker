import {LessonMemory,HintProgress,SpeechGate,annotation,taskKey,safeProfile} from '../src/core/live-coach';
import {ipcRenderer} from 'electron';
import {createLiveNote,wordRect,lessonSelection} from './live-note';
import {translationTarget,watchRequest,quickCheck,changeIntent,responseQuote,findQuote,sameDraft,wordNear,type LiveContext,type LiveEvent} from '../src/core/live-help';
import {showAssistHighlight,clearAssistHighlight,measureQuote} from '../src/assist-overlay';

const send=(op:string,data?:unknown)=>ipcRenderer.invoke('recall:live',op,data).catch(()=>false);
function mount(){
  let clarification:LiveEvent|undefined;
  let lastConfusion='',confusions=0,changing=false;
  let standalone=false,expanded=false,initialized=false;
  const create=(tag:string,text='')=>{const el=document.createElement(tag);el.textContent=text;return el};
  const root=create('section');root.id='recall-live';root.hidden=true;
  const ui=root.attachShadow({mode:'open'});
  // A constructed sheet keeps the shadow UI styled on tutors with a self-only CSP.
  const style=new CSSStyleSheet();
  const baseStyles=':host{display:block;color:#173c31;font:14px/1.4 "Segoe UI",sans-serif;pointer-events:auto}:host([hidden]),[hidden]{display:none!important}*{box-sizing:border-box}.bar{display:flex;gap:6px;align-items:center;flex-wrap:wrap}button,input,select{font:inherit;color:inherit;background:white;border:1px solid #b5cfbf;border-radius:9px;padding:7px 10px}button{cursor:pointer;font-weight:600}button:hover{background:#e1f3e9}button[aria-pressed=true]{background:#205b46;color:white}button:disabled{opacity:.55;cursor:default}button:focus-visible,input:focus-visible{outline:3px solid #60ac84}input{flex:1;min-width:100px}p{margin:6px 0;max-height:7em;overflow:auto;white-space:pre-wrap}small{display:block;margin:6px 0;color:#46655a}main{padding:10px;border:1px solid #bad7c8;border-radius:13px;background:#f3fbf6;box-shadow:0 3px 13px #153d3012}b{font-size:14px}select{max-width:100%}';
  const body=create('main'),row=create('div'),form=document.createElement('form'),status=create('p'),label=create('b','✦ Gemini Live'),info=create('small','Вікно уроку → Google · Не показуй приватні дані.');
  row.className=form.className='bar';
  const btn=(text:string,fn:()=>void,parent=row)=>{
    const button=document.createElement('button');button.type='button';button.textContent=text;
    button.onclick=event=>{if(event.isTrusted)fn()};parent.append(button);return button;
  };
  const input=document.createElement('input');input.placeholder='Запитай про вправу…';input.maxLength=1600;
  input.setAttribute('aria-label','Запитання Gemini Live');
  status.setAttribute('role','status');
  style.replaceSync(baseStyles+`
    :host([data-mini]) main{padding:3px 5px;border-radius:22px;background:white;box-shadow:0 2px 9px #173c3117}
    :host([data-mini]) main>:not(.bar:first-child), :host([data-mini]) .bar:first-child>:not([data-toggle]):not([data-stop]){display:none!important}
    :host([data-mini]) button{padding:5px 8px;background:transparent;color:#235a48;border:0;line-height:18px;font-size:13px}
    :host([data-mini]) button:hover{background:#e7f4ed}
    :host([data-mini]) [data-stop]{width:28px;border-radius:50%;color:#703a32}
    details>div{overflow:auto;max-height:135px;white-space:pre-wrap;font-size:13px}
    details>div>div{padding:5px 0;border-bottom:1px solid #dbe7df}
    summary{cursor:pointer;padding:4px 0}
    main{max-height:min(54vh,405px);overflow:auto}
  `);
  ui.adoptedStyleSheets=[style];
  ui.append(body);body.append(row,info,status,form);row.append(label);form.append(input);
  let on=false,ready=false,busy=false,mic=false,voice=false,paused=false,restoreMic=false;
  let field:HTMLTextAreaElement|undefined,point:LiveContext['point'],position:LiveContext['xy'];
  let panel:HTMLElement|null=null,prior:LiveContext|undefined;
  let stream:MediaStream|undefined,audio:AudioContext|undefined,playback:AudioContext|undefined,until=0;
  let epoch=0,recording=false,hot=0,chunkTimer=0;
  const tell=(s:string)=>{status.textContent=s;status.hidden=!s};
  const source=document.createElement('select');source.setAttribute('aria-label','Джерело для Live');
  const interpreting=()=>!!translationTarget(source.value);
  let captions='';
  source.onchange=()=>{if(!on){tell('');draw()}};
  const refresh=async()=>{
    const result=await send('sources');
    if(!result||on)return;
    const initial=source.value||result.current;
    source.replaceChildren(new Option('Вибери вікно',''),new Option('Тільки вікно уроку','lesson'),
      new Option('Мікрофон → українська','translate:uk'),new Option('Мікрофон → English','translate:en'));
    for(const w of result.windows)source.append(new Option(w.name,w.id));
    source.value=initial||'lesson';
    initialized=true;draw();
  };
  const choose=create('div');choose.className='bar';choose.append(source);
  btn('Оновити',()=>void refresh(),choose);
  info.before(choose);info.textContent='Вибране вікно → Google · Не показуй приватні дані.';
  const compact=btn('Live',()=>{expanded=!expanded;draw()});
  const start=btn('Увімкнути',async()=>{
    if(on){await send('stop');reset();return}
    if(!source.value){tell('Спочатку вибери вікно.');await refresh();return}
    on=true;watching=!interpreting();draw();tell('Підключаю…');
    if(!await send('start',{source:source.value})){reset();tell('Відкрий вправу та перевір вибране вікно.')}
  });
  const microphone=btn('Мікрофон',()=>void toggleMic());
  const speaker=btn('Озвучення',()=>{voice=!voice;if(!voice)mute();void send('sound',voice);draw()});
  const note=createLiveNote(()=>{expanded=true;draw();input.focus()},clearMarks);
  let selection:ReturnType<typeof lessonSelection>,at:ReturnType<typeof lessonSelection>,hover:Element|undefined;
  let hoverTime=0,selectedAt=0,watching=false,watchClock=0,lastHint='',watchTimeout=0;
  const memory=new LessonMemory(),progress=new HintProgress();
  const settings=create('details'),profile=document.createElement('input'),skills=create('small');
  const storage='recall.live.skills.v1',prefs='recall.live.preferences.v1';
  const tags=new Set((localStorage.getItem(storage)||'').split(',').filter(Boolean));
  profile.placeholder='Наприклад, пояснюй коротко українською';profile.maxLength=260;
  profile.setAttribute('aria-label','Як пояснювати');profile.value=safeProfile(localStorage.getItem(prefs));
  profile.onchange=()=>localStorage.setItem(prefs,safeProfile(profile.value));
  function showSkills(){
    skills.textContent=tags.size?'Теми для повторення · натисни, щоб прибрати':'Поки немає тем для повторення.';
    for(const tag of tags)btn(tag+' ×',()=>{tags.delete(tag);localStorage.setItem(storage,[...tags].join(','));showSkills()},skills);
  }
  function learn(topic:string){
    tags.add(topic);showSkills();localStorage.setItem(storage,[...tags].join(','));
  }
  settings.append(create('summary','Пам’ять і стиль'),create('small','На цьому пристрої зберігаються теми й побажання. Без записів і зображень.'),profile,skills);
  showSkills();body.append(settings);
  const pace=document.createElement('input');pace.type='range';pace.min='0.85';pace.max='1.15';pace.step='0.05';
  pace.ariaLabel='Темп пояснення';
  pace.value=localStorage.getItem('recall.live.pace')||'1';
  pace.onchange=()=>localStorage.setItem('recall.live.pace',pace.value);
  settings.append(create('small','Темп голосу'),pace);
  const shortcut=create('button') as HTMLButtonElement;
  let shortcutCode=localStorage.getItem('recall.live.shortcut')||'Space';
  shortcut.type='button';
  function renderShortcut(){shortcut.textContent='Запитати · Ctrl + Shift + '+shortcutCode.replace('Key','')}
  renderShortcut();
  shortcut.onclick=()=>{shortcut.textContent='Натисни літеру або пробіл';shortcut.focus()};
  shortcut.onblur=renderShortcut;
  shortcut.onkeydown=e=>{
    if(shortcut.textContent!=='Натисни літеру або пробіл'||!/^Key[A-Z]$|^Space$/.test(e.code))return;
    e.preventDefault();shortcutCode=e.code;localStorage.setItem('recall.live.shortcut',shortcutCode);renderShortcut();
  };
  settings.append(shortcut);
  btn('Прибрати теми',()=>{tags.clear();showSkills();localStorage.removeItem(storage)},settings);
  btn('Очистити пам’ять',()=>{
    profile.value='';pace.value='1';localStorage.removeItem('recall.live.pace');localStorage.removeItem(prefs);localStorage.removeItem(storage);
    memory.clear();progress.clear();entries.replaceChildren();history.hidden=true;tags.clear();showSkills();
    if(on){void send('stop');reset()}
    tell('Пам’ять очищено. Новий сеанс почнеться без попереднього контексту.');
  },settings);
  function showTurns(ctx:LiveContext){
    const turns=memory.turns(ctx);
    entries.replaceChildren(...turns.map((s,i)=>create('div',(i%2?'Live · ':'Ти · ')+s)));
    history.hidden=!turns.length;
  }
  const history=create('details'),entries=create('div');
  history.append(create('summary','Останні репліки'),entries);history.hidden=true;body.append(history);
  function remember(q:string,a:string){
    if(!q.trim()||!a.trim())return;
    const ctx=context();memory.record(ctx,q,a);showTurns(ctx);
  }
  const watch=btn('Стежити',()=>setWatch(!watching));
  watch.title='Натяк після 17 секунд, якщо суттєва помилка залишилась. Без автоматичної здачі.';
  const erase=btn('Прибрати позначки',clearMarks);
  function clearMarks(){
    note.clear();clearAssistHighlight();clarification=undefined;
    if(on)void send('clear');
  }
  let esc=0;
  window.addEventListener('keydown',e=>{
    if(!on||e.repeat)return;
    if(e.ctrlKey&&e.shiftKey&&e.code===shortcutCode&&!interpreting()&&ready){e.preventDefault();expanded=true;draw();input.focus()}
    if(e.key!=='Escape'||(e.composedPath()[0] as Element)?.closest?.('input,textarea,[contenteditable=true]'))return;
    if(Date.now()-esc<1000){void send('stop');reset()}else clearMarks();
    esc=Date.now();
  },true);
  function announce(text:string){
    tell(text);note.begin();note.show(text,'✦ Recall',anchor());
  }
  function setWatch(value:boolean){
    if(interpreting())return;
    selection=at=undefined;lastHint='';
    watching=value;clearTimeout(watchTimeout);watchClock++;
    void send('watch',value);clearMarks();
    announce(value?'Стежу за суттєвими помилками.':'Лише відповіді на запитання.');
    if(value)queueCheck();draw();
  }
  function queueCheck(){
    clearTimeout(watchTimeout);
    if(!watching||!on||source.value!=='lesson')return;
    const epoch=++watchClock;
    watchTimeout=window.setTimeout(async()=>{
      if(!watching||epoch!==watchClock||!ready||!on||paused||selection||!document.hasFocus())return;
      const ctx=context();
      if(busy||recording||changing||note.visible)return;
      if(!ctx.answer.trim()||!ctx.key||lastHint===ctx.answer||source.value!=='lesson')return;
      const sql=!!document.querySelector('#sql,textarea[aria-label="Твій SQL"]');
      const issue=quickCheck(ctx.answer,sql);
      if(!issue||!field||!field.isConnected||!sql&&!/[.!?]\s*$/.test(ctx.answer))return;
      const comparison=/^={1,2}\s*NULL$/i.test(issue.word);
      const subject=/^(was|were)$/i.test(issue.word);
      const rule=comparison?'SQL · NULL':subject?'English · узгодження':sql?'SQL · синтаксис':'English · форма дієслова';
      const id=taskKey(ctx)+rule+ctx.answer.slice(Math.max(0,issue.offset-16),issue.offset).trimEnd();
      const level=progress.level(id,issue.word);
      if(!level)return;
      const hint=level===2?issue.hint:comparison?'Що повертає порівняння з NULL у WHERE?':subject?'Яке число має підмет біля «'+issue.word+'»?':sql?'Яку частину запиту тут очікує SQL?':'Якої форми потребує дієслово в цьому місці?';
      learn(rule);lastHint=ctx.answer;note.begin();at=undefined;
      mark({type:'hint',shape:level===1?'underline':'box',context:ctx,text:hint},issue);
    },17000);
  }
  function pick(){
    const selected=lessonSelection();
    if(!selected)return;
    selection=selected;selectedAt=Date.now();
    if(selected.field)field=selected.field;
    point=undefined;
  }
  document.addEventListener('pointerup',e=>{
    if((e.target as Element)?.closest?.('.sql-chat-widget,#recall-live,#recall-live-note'))return;
    selection=undefined;pick();
  },true);
  document.addEventListener('keyup',e=>{if(e.shiftKey)pick()},true);
  function anchor(){
    if(at)return at.rect;
    const el=field?.isConnected?field:hover;
    if(!el)return;
    return ()=>el.isConnected?el.getBoundingClientRect():undefined;
  }
  function prepare(text:string){
    if(Date.now()-selectedAt>120000)selection=undefined;
    if(/share (?:the )?results?|шейр (?:зе )?резалт/iu.test(text)){
      const brief=document.querySelector('.en-writing-brief');
      if(brief){const text=brief.textContent?.trim().slice(0,1100)??'';selection={text,nearby:text,field:null,rect:()=>brief.isConnected?brief.getBoundingClientRect():undefined};selectedAt=Date.now()}
    }
    if(!selection&&hover?.isConnected&&Date.now()-hoverTime<8000&&(!text||/тут|ось|здесь|this|here|переклад/iu.test(text))){
      const el=hover;
      const text=el.textContent?.trim().slice(0,1000)??'';
      if(text)selection={text,nearby:(el.closest('article')?.textContent??text).trim().slice(0,1100),field:null,rect:()=>el.isConnected?el.getBoundingClientRect():undefined};
    }
    at=selection;note.begin();
    const ctx=context();prior=ctx;return ctx;
  }
  const translate=btn('Перекласти',()=>{
    if(!selection&&(!current()?.value||current()?.selectionStart===current()?.selectionEnd)){announce('Виділи фрагмент у вікні уроку.');return}
    input.value='Переклади виділений фрагмент українською повністю, від першого до останнього речення. Збережи всі деталі без скорочень та коментарів.';
    form.requestSubmit();
  });
  const rewrite=btn('Спростити умову',()=>{input.value='Спрости умову завдання';form.requestSubmit()});
  function updateTools(){
    for(const control of [translate,rewrite,watch]){control.hidden=!ready||source.value!=='lesson';control.disabled=busy||changing}
    erase.hidden=!on||interpreting();watch.hidden=!ready||interpreting();
    rewrite.hidden||=!document.querySelector('.en-route');
    watch.textContent=watching?'Стежу ✓':'Стежити';
    watch.setAttribute('aria-pressed',String(watching));
  }
  const submit=btn('Запитати',()=>form.requestSubmit(),form);
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!input.value.trim()||busy||!ready)return;
    const text=input.value.trim(),ctx=prepare(text);
    input.value='';
    if(/^(?:очисти|прибери|сховай|clear).*(?:познач|підказ|mark|hint)/iu.test(text)){clearMarks();return}
    const command=watchRequest(text);
    if(command&&source.value==='lesson'){setWatch(command==='on');return}
    if(changeIntent(text)==='change'&&document.querySelector('.en-route')&&ctx.key&&source.value==='lesson'){
      await send('context',ctx);await adapt(ctx,text);return;
    }
    if(!await send('ask',{context:ctx,text})&&!input.value)input.value=text;
  };
  function mute(){void playback?.close();playback=undefined;until=0}
  function play(bytes:Uint8Array){
    const ac=playback??=new AudioContext({sampleRate:24000});
    const pcm=new Int16Array(bytes.slice().buffer),buf=ac.createBuffer(1,pcm.length,24000);
    const channel=buf.getChannelData(0);for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/32768;
    const source=ac.createBufferSource();source.buffer=buf;source.playbackRate.value=Number(pace.value)||1;source.connect(ac.destination);
    until=Math.max(ac.currentTime,until);source.start(until);until+=buf.duration/source.playbackRate.value;
  }
  function release(){
    if(recording)void send('end');
    epoch++;stream?.getTracks().forEach(t=>t.stop());stream=undefined;
    if(audio){void audio.close();audio=undefined}
    mic=false;recording=false;hot=0;
  }
  function reset(){
    selection=at=undefined;note.clear();captions='';watching=false;watchClock++;clearTimeout(watchTimeout);lastHint='';memory.clear();progress.clear();entries.replaceChildren();history.hidden=true;confusions=0;expanded=false;
    clarification=undefined;release();mute();clearAssistHighlight();ready=on=busy=paused=voice=restoreMic=false;label.textContent='✦ Gemini Live';prior=undefined;draw();
  }
  async function toggleMic(){
    if(mic){release();await send('mic',false);if(interpreting()&&!captions)tell('Мікрофон вимкнено.');draw();return}
    const token=++epoch;
    try{
      if(!await send('grant')||token!==epoch)return;
      const source=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if(token!==epoch||!ready){source.getTracks().forEach(t=>t.stop());return}
      stream=source;
      if(!await send('mic',true)||token!==epoch){release();return}
      const ac=audio=new AudioContext({sampleRate:16000});await ac.resume();
      if(token!==epoch)return;
      const processor=ac.createScriptProcessor(2048,1,1);
      ac.createMediaStreamSource(source).connect(processor);processor.connect(ac.destination);
      let buffer:Uint8Array[]=[],waiting=false;const speech=new SpeechGate();
      processor.onaudioprocess=e=>{
        if(!mic||!ready||token!==epoch)return;
        const samples=e.inputBuffer.getChannelData(0);let sum=0;
        const pcm=new Int16Array(samples.length);
        for(let i=0;i<samples.length;i++){sum+=samples[i]*samples[i];pcm[i]=Math.max(-32768,Math.min(32767,Math.round(samples[i]*32767)))}
        const now=performance.now();
        if(interpreting()){void send('audio',new Uint8Array(pcm.buffer));return}
        if(speech.check(Math.sqrt(sum/samples.length)))hot=now;
        buffer.push(new Uint8Array(pcm.buffer));
        if(!recording){
          if(buffer.length>4)buffer.shift();
          if(!hot||now-hot>200)return;
          mute();clearMarks();recording=waiting=true;chunkTimer=now;
          const ctx=prepare('');
          void send('speak',{context:ctx}).then(ok=>{
            if(token!==epoch)return;
            waiting=false;
            if(!ok){recording=false;buffer=[];return}
            for(const part of buffer)void send('audio',part);buffer=[];
          });
        }else if(!waiting){
          for(const part of buffer)void send('audio',part);buffer=[];
          if(now-hot>850){recording=false;hot=0;void send('end')}
          else if(now-chunkTimer>1450){chunkTimer=now;void send('speechFrame',context())}
        }
      };
      source.getAudioTracks()[0].onended=()=>{release();void send('mic',false);draw()};
      mic=true;
      if(interpreting()){captions='';note.begin();tell('Слухаю. Переклад з’явиться на екрані.')}
      draw();
    }catch{release();tell('Немає доступу до мікрофона. Запитай текстом.');draw()}
  }
  compact.dataset.toggle='';start.dataset.stop='';
  function draw(){
    updateTools();
    start.textContent=on?'Зупинити':'Увімкнути';
    start.setAttribute('aria-pressed',String(on));
    microphone.hidden=speaker.hidden=!on;microphone.disabled=speaker.disabled=!ready;
    microphone.textContent=mic?'Мікрофон ✓':'Мікрофон вимк.';
    speaker.textContent=voice?'Звук ✓':'Звук вимк.';
    microphone.setAttribute('aria-pressed',String(mic));speaker.setAttribute('aria-pressed',String(voice));
    submit.disabled=busy||!ready;form.hidden=!ready;
    info.hidden=on;
    info.textContent=interpreting()?'Gemini Live Translate · Лише голос із мікрофона → Google. Без знімків екрана. Діє тариф Gemini.':'Вибране вікно → Google · Не показуй приватні дані.';
    label.title=source.selectedOptions[0]?.textContent??'';
    if(on&&!interpreting())label.textContent='✦ Gemini Live · '+label.title.slice(0,42);
    render();
  }
  function render(){
    panel=document.querySelector<HTMLElement>('.sql-chat-widget:not([hidden]) .sql-chat');
    standalone=!panel&&!!document.body.dataset.liveCourse;
    const collapsed=!panel||panel.hidden||panel.hasAttribute('data-excerpt');
    const folded=collapsed&&!expanded;
    root.toggleAttribute('data-mini',folded);
    compact.hidden=!collapsed;
    compact.textContent=expanded?'−':on?(paused?'Ⅱ Live':busy?'◌ Live':mic?'● Live · мікр.':'● Live'):'✦ Live';
    compact.title=on?(label.textContent+' · '+(status.textContent??'')):'Відкрити Gemini Live';
    compact.setAttribute('aria-expanded',String(!folded));
    start.textContent=on?(folded?'■':'Зупинити'):'Увімкнути';
    start.setAttribute('aria-label',on?'Зупинити':'Увімкнути');
    start.hidden=folded&&!on;label.hidden=folded&&!on;
    choose.hidden=info.hidden=on||folded;
    settings.hidden=folded||source.value!=='lesson';
    if(!on&&folded)status.hidden=true;
    if(!on&&!initialized&&!folded&&(standalone||panel&&!panel.hidden)){
      initialized=true;void refresh().catch(()=>{initialized=false});
    }
    const content=panel?.querySelector('.sql-chat-content');
    root.hidden=collapsed&&!on&&!standalone;
    // While sharing, keep the stop control reachable even when the document scrolls.
    const dock=standalone&&folded&&!on?document.querySelector<HTMLElement>('[data-recall-live-dock]'):null;
    if(dock){
      if(root.parentElement!==dock)dock.append(root);
      root.style.cssText='flex-shrink:0';
      form.hidden=true;
    }else if(collapsed&&(on||standalone)){
      if(root.parentElement!==document.body)document.body.append(root);
      root.style.cssText='position:fixed;z-index:2147482990;bottom:76px;right:18px;max-width:min(410px,96vw);pointer-events:auto';
      form.hidden=!expanded||!ready||interpreting();
    }else if(content){
      expanded=false;if(root.parentElement!==content)content.append(root);
      root.style.cssText='flex-shrink:0;margin-top:6px';form.hidden=!ready||interpreting();
    }
  }
  const editor=(el:unknown):el is HTMLTextAreaElement=>el instanceof HTMLTextAreaElement&&!el.closest('.sql-chat-widget,.node-chat-widget,.tutor-luna,.notes-label,[role=dialog],#recall-live');
  function current(){
    const el=field?.isConnected?field:document.querySelector<HTMLTextAreaElement>('textarea[data-en-answer],textarea[data-ai-target],textarea#sql');
    if(field!==el){point=undefined;field=el??undefined}
    return el;
  }
  function context():LiveContext{
    const el=current(),answer=el?.value??'',key=el?.matches('textarea#answer[data-ai-target="answer"]')?'sql':el?.dataset.enAnswer??el?.dataset.aiTarget??el?.id??'';
    const card=el?.closest('.en-prompt-card,.en-reading-question,article');
    const task=[card?.querySelector('h3, label')?.textContent,card?.querySelector('h3 + p')?.textContent,card?.querySelector('.en-writing-brief')?.textContent,card?.querySelector('.en-writing-brief + strong + ol')?.textContent].filter(Boolean).join(' ').slice(0,1800);
    const scope=(document.querySelector('h1')?.textContent??'')+'|'+(document.querySelector('.en-route .current')?.textContent??location.pathname);
    const selected=el&&el.selectionStart<el.selectionEnd?{word:answer.slice(el.selectionStart,el.selectionEnd),offset:el.selectionStart}:undefined;
    const ctx={scope,key,answer,task};
    return {...ctx,selection:selection?.text,nearby:selection?.nearby,history:memory.turns(ctx),lesson:memory.recall(ctx),profile:safeProfile(profile.value+' '+[...tags].join(', ')),point:selection?undefined:selected&&selected.word.length<=90?selected:point,xy:position};
  }
  function changed(){
    if(!on)return;
    const next=context();
    if(interpreting()){
      prior=next;
      void send('context',{scope:next.scope,key:'',answer:'',task:''});
      return;
    }
    if(prior&&!sameDraft(prior,next)){
      const sameTask=prior.scope===next.scope&&prior.key===next.key&&prior.task===next.task;
      if(!sameTask){
        at=undefined;
        selection=hover=undefined;point=undefined;showTurns(next);
        lastHint='';watchClock++;clearTimeout(watchTimeout);
        next.selection=next.nearby=undefined;next.point=undefined;
        busy=false;
      }
      // A source explanation belongs to the passage. Only draft feedback expires on typing.
      if(!sameTask||!at?.rect()){at=undefined;note.clear();mute();tell('')}
      clarification=undefined;clearAssistHighlight();draw();
    }
    prior=next;void send('context',next);
  }
  document.addEventListener('focusin',e=>{if(editor(e.target)&&e.target!==field){field=e.target;point=undefined;changed()}},true);
  document.addEventListener('click',e=>{if((e.target as Element)?.closest?.('[data-en-action=record],[data-en-action=listen]')&&mic){release();void send('mic',false);draw()}},true);
  document.addEventListener('input',e=>{if(editor(e.target)){field=e.target;point=undefined;selection=undefined;hover=undefined;changed();queueCheck()}},true);
  document.addEventListener('pointermove',e=>{
    if(!on||root.contains(e.target as Node)||(e.target as Element)?.closest?.('.sql-chat-widget,#recall-live-note'))return;
    position=[Math.round(e.clientX/innerWidth*100),Math.round(e.clientY/innerHeight*100)];
    if(!editor(e.target)){
      const target=(e.target as Element)?.closest?.('.en-screen p,.en-screen strong,.en-screen h3,.en-screen li,article label,main p,main code');
      if(target){hover=target;hoverTime=Date.now()}
      return
    }
    const el=e.target;field=el;point=undefined;hover=undefined;
    if(!el.value)return;
    let low=0,high=el.value.length-1;
    const mirror=measureQuote(el,0,el.value);
    const range=document.createRange();mirror.rect();
    const text=mirror.mirror.querySelector('span')!.firstChild;
    if(text)while(low<=high){
      const mid=(low+high)>>1;
      range.setStart(text,mid);range.setEnd(text,mid+1);
      const r=range.getBoundingClientRect();
      if(e.clientY<r.top||e.clientY<=r.bottom&&e.clientX<r.left)high=mid-1;
      else if(e.clientY>r.bottom||e.clientX>r.right)low=mid+1;
      else{point=wordNear(el.value,mid);break}
    }
    mirror.mirror.remove();
    const pending=clarification;
    if(pending?.context&&point&&point.word===pending.quote&&sameDraft(pending.context,context())){
      clarification=undefined;
      mark(pending,point);
      tell(pending.text??'');
    }
  },true);
  function mark(m:LiveEvent,target:NonNullable<LiveContext['point']>){
    if(m.shape!=='diagram')showAssistHighlight({shape:m.shape,key:m.context?.key,selector:field?.id?'#'+CSS.escape(field.id):undefined,quote:target.word,offset:target.offset,model:label.textContent??'Live',passive:true},15000);
    if(field&&m.text)note.show(m.text,label.textContent??'Live',wordRect(field,target),false,m.shape);
  }
  async function adapt(ctx:LiveContext,question:string){
    if(changing||!ctx.key||!document.querySelector('.en-route')||source.value!=='lesson'||!sameDraft(ctx,context()))return;
    const intent=changeIntent(question);
    if(intent==='help')return;
    const id=ctx.scope+'|'+ctx.key+'|'+ctx.task;
    if(id!==lastConfusion){lastConfusion=id;confusions=0}
    if(intent==='confused'&&++confusions<3)return;
    confusions=0;changing=true;draw();announce('Уточнюю умову на картці…');
    try{
      const result=await ipcRenderer.invoke('recall:english-ai',{action:'hint',targetKey:ctx.key,liveDraft:ctx.answer,
        question:'Переформулюй умову цієї вправи, збережи навчальну мету. '+question.slice(0,420)});
      if(result?.adaptation&&on){selection=at=undefined;await send('refreshEnglish');announce('Умову оновлено. Над вправою є кнопка «Скасувати зміни».')}
      else if(on)announce(result?.hint?.hint??'Не вдалося змінити цю вправу.')
    }catch{if(on)announce('Не вдалося оновити умову. Перевір, чи увімкнена історія версій AI Helper. Чернетку збережено.')}
    finally{changing=false;draw()}
  }
  function currentReply(ctx:LiveContext){
    const now=context();
    return sameDraft(now,ctx)||!!ctx.selection&&now.key===ctx.key&&now.scope===ctx.scope&&now.task===ctx.task;
  }
  ipcRenderer.on('recall:live-event',(_e,m:LiveEvent)=>{
    if(m.type==='hint'){
      if(!watching||busy||recording||changing||paused||!ready||selection||!document.hasFocus()||!m.context||!sameDraft(m.context,context())||lastHint===m.context.answer||note.visible||!m.quote)return;
      const target=findQuote(m.context,m.quote);
      if(!target||quickCheck(m.context.answer,!!document.querySelector('#sql,textarea[aria-label="Твій SQL"]')))return;
      lastHint=m.context.answer;note.begin();mark(m,target);return;
    }
    if(m.type==='stop'){reset();tell(m.text??'');return}
    if(!on)return;
    if((m.type==='partial'||m.type==='answer')&&/(?:долбо[еєё]б|довбойоб|ти (?:ідіот|тупий|дебіл)|ты (?:идиот|тупой|дебил)|you(?:'re| are) (?:stupid|an idiot))/iu.test(m.text??'')){
      mute();m.text='Спробуймо ще раз. Уточни, який фрагмент пояснити.';m.quote=undefined;
    }
    if(m.type==='caption'){
      if(interpreting()&&m.text){
        captions=(captions+m.text).slice(-900);
        tell(captions.trim());status.scrollTop=status.scrollHeight;
        note.show(captions.trim(),label.textContent??'Переклад',undefined,true);
      }
      return;
    }
    if(m.type==='audio'){if(voice&&m.audio)play(m.audio);return}

    if(m.type==='pause'){note.clear();selection=at=undefined;clearTimeout(watchTimeout);clarification=undefined;restoreMic=mic;release();mute();clearAssistHighlight();paused=true;ready=busy=false}
    if(m.type==='ready'){ready=true;busy=false;label.textContent='✦ '+m.provider;if(paused&&restoreMic)void toggleMic();paused=false;changed();if(watching){queueCheck();void send('frame')}}
    if(m.type==='busy'){busy=true;clarification=undefined;clearAssistHighlight()}
    if(m.type==='question'){if(m.text)tell('Ти · '+m.text);return}
    if(m.type==='partial'){
      if(m.text&&!/^\s*(?:HINT\s*\||SILENT\b)/i.test(m.text)&&m.context&&currentReply(m.context)&&source.value==='lesson')
        note.show(annotation(m.text).text,label.textContent??'Live',anchor());
      return;
    }

    if(m.type==='answer'){
      busy=recording=false;hot=0;
      const result=annotation(m.text??'');
      m.text=result.text;m.shape=result.shape;
      if(/^\s*(?:HINT\s*\||SILENT\b)/i.test(m.text??'')){tell('');draw();return}
      if(source.value!=='lesson'){note.show(m.text??'',label.textContent??'Live');tell(m.text??'');draw();return}
      if(!m.context||!currentReply(m.context)){tell('');draw();return}
      {
        const command=watchRequest(m.question??'');
        if(/^(?:очисти|прибери|сховай|clear).*(?:познач|підказ|mark|hint)/iu.test(m.question??'')){clearMarks();draw();return}
        if(command){setWatch(command==='on');return}
        remember(m.question??'',m.text??'');
        void adapt(m.context,m.question??'');
        if(changing){draw();return}
      }

      if(m.context.selection){
        note.show(m.text??'',label.textContent??'Live',anchor(),false,m.shape);
        tell(m.text??'');draw();return;
      }
      m.quote=responseQuote(m.context,m.text??'',m.question);
      const target=findQuote(m.context,m.quote,m.question);
      if(target)mark(m,target);
      else if(m.quote&&m.context.answer.includes(m.quote)){
        clarification=m;
        const message=m.text+' · Наведи на потрібне «'+m.quote+'» або опиши місце словами.';
        note.show(message,label.textContent??'Live',anchor());tell(message);draw();return;
      }else note.show(m.text??'',label.textContent??'Live',anchor(),false,m.shape);
    }
    tell(m.text??'');draw();
  });
  const detect=async()=>{
    if(document.querySelector('.sql-chat-widget:not([hidden]) .sql-chat')){delete document.body.dataset.liveCourse;return}
    const active=await send('available');
    if(active)document.body.dataset.liveCourse='yes';else delete document.body.dataset.liveCourse;
  };
  setInterval(()=>void detect(),1700);
  setInterval(()=>{render();if(ready&&on){
    if(selection&&Date.now()-selectedAt>120000)selection=undefined;
    if(source.value==='lesson'&&Array.from(document.querySelectorAll('input[type=password]')).some(el=>el.getClientRects().length)){
      void send('stop');reset();tell('Live зупинено, щоб захистити дані.');return
    }
    if(prior&&!sameDraft(prior,context()))changed();if(watching&&!busy&&(source.value!=='lesson'||!note.visible&&!selection&&document.hasFocus())&&!changing)void send('frame')}},500);
  document.addEventListener('click',()=>setTimeout(render,0),true);
  window.addEventListener('pagehide',()=>{if(on)void send('stop');release();mute()});
  draw();tell('');
}
window.addEventListener('DOMContentLoaded',mount,{once:true});
