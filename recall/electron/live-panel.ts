import {ipcRenderer} from 'electron';
import {changeIntent,responseQuote,findQuote,sameDraft,wordNear,type LiveContext,type LiveEvent} from '../src/core/live-help';
import {showAssistHighlight,clearAssistHighlight,measureQuote} from '../src/assist-overlay';

const send=(op:string,data?:unknown)=>ipcRenderer.invoke('recall:live',op,data).catch(()=>false);
function mount(){
  let clarification:LiveEvent|undefined;
  let lastConfusion='',confusions=0,changing=false;
  let standalone=false,expanded=false,initialized=false;
  const create=(tag:string,text='')=>{const el=document.createElement(tag);el.textContent=text;return el};
  const root=create('section');root.id='recall-live';root.hidden=true;
  const ui=root.attachShadow({mode:'open'});
  const style=create('style',':host{display:block;color:#173c31;font:14px/1.4 "Segoe UI",sans-serif;pointer-events:auto}:host([hidden]),[hidden]{display:none!important}*{box-sizing:border-box}.bar{display:flex;gap:6px;align-items:center;flex-wrap:wrap}button,input,select{font:inherit;color:inherit;background:white;border:1px solid #b5cfbf;border-radius:9px;padding:7px 10px}button{cursor:pointer;font-weight:600}button:hover{background:#e1f3e9}button[aria-pressed=true]{background:#205b46;color:white}button:disabled{opacity:.55;cursor:default}button:focus-visible,input:focus-visible{outline:3px solid #60ac84}input{flex:1;min-width:100px}p{margin:6px 0;max-height:7em;overflow:auto;white-space:pre-wrap}small{display:block;margin:6px 0;color:#46655a}main{padding:10px;border:1px solid #bad7c8;border-radius:13px;background:#f3fbf6;box-shadow:0 3px 13px #153d3012}b{font-size:14px}select{max-width:100%}');
  const body=create('main'),row=create('div'),form=document.createElement('form'),status=create('p'),label=create('b','✦ Gemini Live'),info=create('small','Вікно уроку → Google · Не показуй приватні дані.');
  row.className=form.className='bar';
  const btn=(text:string,fn:()=>void,parent=row)=>{
    const button=document.createElement('button');button.type='button';button.textContent=text;
    button.onclick=event=>{if(event.isTrusted)fn()};parent.append(button);return button;
  };
  const input=document.createElement('input');input.placeholder='Запитай про вправу…';input.maxLength=1600;
  input.setAttribute('aria-label','Запитання Gemini Live');
  status.setAttribute('role','status');
  ui.append(style,body);body.append(row,info,status,form);row.append(label);form.append(input);
  let on=false,ready=false,busy=false,mic=false,voice=false,paused=false,restoreMic=false;
  let field:HTMLTextAreaElement|undefined,point:LiveContext['point'],position:LiveContext['xy'];
  let panel:HTMLElement|null=null,prior:LiveContext|undefined;
  let stream:MediaStream|undefined,audio:AudioContext|undefined,playback:AudioContext|undefined,until=0;
  let epoch=0,recording=false,hot=0,chunkTimer=0;
  const tell=(s:string)=>{status.textContent=s;status.hidden=!s};
  const reserves=create('details');reserves.append(create('summary','Резерв при вичерпанні квоти'));
  const allowed=new Set<string>();
  for(const [id,title] of Object.entries({openrouter:'OpenRouter Free',openai:'OpenAI',groq:'Groq',xai:'xAI'})){
    const option=document.createElement('input'),item=create('label');
    option.type='checkbox';option.style.minWidth='auto';option.checked=localStorage.getItem('live.allow.'+id)==='yes';
    if(option.checked)allowed.add(id);
    option.onchange=event=>{if(!event.isTrusted)return;if(option.checked)allowed.add(id);else allowed.delete(id);localStorage.setItem('live.allow.'+id,option.checked?'yes':'no')};
    item.append(option,document.createTextNode(title+' '));reserves.append(item);
  }
  reserves.append(create('small','Обрані API отримають кадр і текст. Крім Free, можливе списання коштів.'));
  info.after(reserves);
  let reserve=false;
  const source=document.createElement('select');source.setAttribute('aria-label','Вікно для Live');
  const refresh=async()=>{
    const result=await send('sources');
    if(!result)return;
    const initial=source.value||result.current;
    source.replaceChildren(new Option('Вибери вікно',''),new Option('Тільки вікно уроку','lesson'));
    for(const w of result.windows)source.append(new Option(w.name,w.id));
    source.value=initial||'';
    initialized=true;
  };
  const choose=create('div');choose.className='bar';choose.append(source);
  btn('Оновити',()=>void refresh(),choose);
  info.before(choose);info.textContent='Вибране вікно → Google · Не показуй приватні дані.';
  const compact=btn('Live',()=>{expanded=!expanded;draw()});
  const start=btn('Увімкнути',async()=>{
    if(on){await send('stop');reset();return}
    if(!source.value){tell('Спочатку вибери вікно.');await refresh();return}
    on=true;draw();tell('Підключаю…');
    if(!await send('start',{source:source.value,allowed:[...allowed]})){reset();tell('Відкрий активну вправу й увімкни AI Helper.')}
  });
  const microphone=btn('Мікрофон',()=>void toggleMic());
  const speaker=btn('Озвучення',()=>{voice=!voice;if(!voice)mute();void send('sound',voice);draw()});
  const submit=btn('Запитати',()=>form.requestSubmit(),form);
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!input.value.trim()||busy||!ready)return;
    const ctx=context();prior=ctx;
    if(await send('ask',{context:ctx,text:input.value}))input.value='';
  };
  function mute(){void playback?.close();playback=undefined;until=0}
  function play(bytes:Uint8Array){
    const ac=playback??=new AudioContext({sampleRate:24000});
    const pcm=new Int16Array(bytes.slice().buffer),buf=ac.createBuffer(1,pcm.length,24000);
    const channel=buf.getChannelData(0);for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/32768;
    const source=ac.createBufferSource();source.buffer=buf;source.connect(ac.destination);
    until=Math.max(ac.currentTime,until);source.start(until);until+=buf.duration;
  }
  function release(){
    if(recording)void send('end');
    epoch++;stream?.getTracks().forEach(t=>t.stop());stream=undefined;
    if(audio){void audio.close();audio=undefined}
    mic=false;recording=false;hot=0;
  }
  function reset(){
    clarification=undefined;release();mute();clearAssistHighlight();ready=on=busy=paused=voice=restoreMic=reserve=false;label.textContent='✦ Gemini Live';prior=undefined;draw();
  }
  async function toggleMic(){
    if(mic){release();await send('mic',false);draw();return}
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
      let buffer:Uint8Array[]=[],waiting=false;
      processor.onaudioprocess=e=>{
        if(!mic||!ready||token!==epoch||busy&&!recording)return;
        const samples=e.inputBuffer.getChannelData(0);let sum=0;
        const pcm=new Int16Array(samples.length);
        for(let i=0;i<samples.length;i++){sum+=samples[i]*samples[i];pcm[i]=Math.max(-32768,Math.min(32767,Math.round(samples[i]*32767)))}
        const now=performance.now();
        if(Math.sqrt(sum/samples.length)>.012)hot=now;
        buffer.push(new Uint8Array(pcm.buffer));
        if(!recording){
          if(buffer.length>3)buffer.shift();
          if(!hot||now-hot>200)return;
          recording=waiting=true;chunkTimer=now;
          const ctx=context();prior=ctx;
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
      mic=true;draw();
    }catch{release();tell('Немає доступу до мікрофона. Запитай текстом.');draw()}
  }
  function draw(){
    start.textContent=on?'Зупинити':'Увімкнути';
    start.setAttribute('aria-pressed',String(on));
    microphone.hidden=speaker.hidden=!on||reserve;reserves.hidden=on;microphone.disabled=speaker.disabled=!ready;
    microphone.textContent=mic?'Мікрофон ✓':'Мікрофон вимк.';
    speaker.textContent=voice?'Звук ✓':'Звук вимк.';
    microphone.setAttribute('aria-pressed',String(mic));speaker.setAttribute('aria-pressed',String(voice));
    submit.disabled=busy||!ready;form.hidden=!ready;
    info.hidden=on;
    label.title=source.selectedOptions[0]?.textContent??'';
    render();
  }
  function render(){
    panel=document.querySelector<HTMLElement>('.sql-chat-widget:not([hidden]) .sql-chat');
    standalone=!panel&&!!document.body.dataset.liveCourse;
    compact.hidden=!standalone;compact.textContent=expanded?'−':'✦ Live';
    const folded=standalone&&!expanded;
    start.hidden=folded&&!on;label.hidden=folded&&!on;
    choose.hidden=info.hidden=reserves.hidden=on||folded;
    if(!on&&folded)status.hidden=true;
    if(!on&&!initialized&&!folded&&(standalone||panel&&!panel.hidden)){
      initialized=true;void refresh().catch(()=>{initialized=false});
    }
    const content=panel?.querySelector('.sql-chat-content');
    const collapsed=!panel||panel.hidden;
    root.hidden=collapsed&&!on&&!standalone;
    if(collapsed&&(on||standalone)){
      if(root.parentElement!==document.body)document.body.append(root);
      root.style.cssText='position:fixed;z-index:2147482990;bottom:76px;right:18px;max-width:min(410px,96vw);pointer-events:auto';
      form.hidden=!standalone||!expanded||!ready;
    }else if(content){
      if(root.parentElement!==content)content.append(root);
      root.style.cssText='flex-shrink:0;margin-top:6px';form.hidden=!ready;
    }
  }
  const editor=(el:unknown):el is HTMLTextAreaElement=>el instanceof HTMLTextAreaElement&&!el.closest('.sql-chat-widget,[role=dialog],#recall-live');
  function current(){
    const el=field?.isConnected?field:document.querySelector<HTMLTextAreaElement>('textarea[data-en-answer],textarea[data-ai-target],textarea#sql');
    if(field!==el){point=undefined;field=el??undefined}
    return el;
  }
  function context():LiveContext{
    const el=current(),answer=el?.value??'',key=el?.dataset.enAnswer??el?.dataset.aiTarget??el?.id??'';
    const task=el?.closest('.en-prompt-card,.en-reading-question,article')?.querySelector('h3, label')?.textContent?.trim()??'';
    const scope=(document.querySelector('h1')?.textContent??'')+'|'+(document.querySelector('.en-route .current')?.textContent??location.pathname);
    const selected=el&&el.selectionStart<el.selectionEnd?{word:answer.slice(el.selectionStart,el.selectionEnd),offset:el.selectionStart}:undefined;
    return {scope,key,answer,task,point:selected&&selected.word.length<=90?selected:point,xy:position};
  }
  function changed(){
    if(!on)return;
    const next=context();
    if(prior&&!sameDraft(prior,next)){clarification=undefined;busy=false;tell('');clearAssistHighlight();draw()}
    prior=next;void send('context',next);
  }
  document.addEventListener('focusin',e=>{if(editor(e.target)&&e.target!==field){field=e.target;point=undefined;changed()}},true);
  document.addEventListener('click',e=>{if((e.target as Element)?.closest?.('[data-en-action=record],[data-en-action=listen]')&&mic){release();void send('mic',false);draw()}},true);
  document.addEventListener('input',e=>{if(editor(e.target)){point=undefined;changed()}},true);
  document.addEventListener('pointermove',e=>{
    if(!on||root.contains(e.target as Node)||(e.target as Element)?.closest?.('.sql-chat-widget'))return;
    position=[Math.round(e.clientX/innerWidth*100),Math.round(e.clientY/innerHeight*100)];
    if(!editor(e.target))return;
    const el=e.target;field=el;point=undefined;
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
    showAssistHighlight({key:m.context?.key,selector:field?.id?'#'+CSS.escape(field.id):undefined,quote:target.word,offset:target.offset,hint:m.text,model:label.textContent??'Live',passive:true},15000);
  }
  async function adapt(ctx:LiveContext,question:string){
    if(changing||!ctx.key||!document.querySelector('.en-route')||source.value!=='lesson')return;
    const intent=changeIntent(question);
    if(intent==='help')return;
    const id=ctx.scope+'|'+ctx.key+'|'+ctx.task;
    if(id!==lastConfusion){lastConfusion=id;confusions=0}
    if(intent==='confused'&&++confusions<3)return;
    confusions=0;changing=true;
    try{
      const result=await ipcRenderer.invoke('recall:english-ai',{action:'hint',targetKey:ctx.key,liveDraft:ctx.answer,
        question:'Переформулюй умову цієї вправи, збережи навчальну мету. '+question.slice(0,420)});
      if(result?.adaptation&&on){await send('refreshEnglish');tell('Умову уточнено. Скасувати зміни можна над вправою.')}
    }catch{if(on)tell('Не вдалося оновити умову. Чернетку збережено.')}
    finally{changing=false}
  }
  ipcRenderer.on('recall:live-event',(_e,m:LiveEvent)=>{
    if(m.type==='stop'){reset();tell(m.text??'');return}
    if(!on)return;
    if(m.type==='audio'){if(voice&&m.audio)play(m.audio);return}
    if(m.type==='micOff'){release();mute();voice=paused=busy=false;reserve=ready=true;label.textContent='✦ '+m.provider}
    if(m.type==='pause'){clarification=undefined;restoreMic=mic;release();mute();clearAssistHighlight();paused=true;ready=busy=false}
    if(m.type==='ready'){ready=true;busy=false;label.textContent='✦ '+m.provider;if(paused&&restoreMic)void toggleMic();paused=false;changed();void send('frame')}
    if(m.type==='busy'){busy=true;clarification=undefined;clearAssistHighlight()}
    if(m.type==='answer'){
      busy=recording=false;hot=0;
      if(source.value!=='lesson'){tell(m.text??'');draw();return}
      if(!m.context||!sameDraft(context(),m.context)){draw();return}
      void adapt(m.context,m.question??'');
      m.quote=responseQuote(m.context,m.text??'',m.question);
      const target=findQuote(m.context,m.quote,m.question);
      if(target)mark(m,target);
      else if(m.quote&&m.context.answer.includes(m.quote)){
        clarification=m;
        tell(m.text+' · Наведи на потрібне «'+m.quote+'» або опиши місце словами.');draw();return;
      }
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
    if(source.value==='lesson'&&Array.from(document.querySelectorAll('input[type=password]')).some(el=>el.getClientRects().length)){
      void send('stop');reset();tell('Live зупинено, щоб захистити дані.');return
    }
    if(prior&&!sameDraft(prior,context()))changed();void send('frame')}},500);
  document.addEventListener('click',()=>setTimeout(render,0),true);
  window.addEventListener('pagehide',()=>{if(on)void send('stop');release();mute()});
  draw();tell('');
}
window.addEventListener('DOMContentLoaded',mount,{once:true});
