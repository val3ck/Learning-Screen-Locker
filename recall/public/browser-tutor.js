'use strict';
const api=window.recallTutor,$=id=>document.getElementById(id);
async function send(action,button){
  $('result').hidden=true;
  button.disabled=true;
  try{await api.action(action);}
  catch(error){
    $('result').textContent=error.message.replace(/^Error invoking remote method .*?: Error: /,'');
    $('result').hidden=false;
  }finally{button.disabled=false;}
}
void api.state().then(state=>{
  document.body.classList.toggle('linux-theme',state.light===true);
  if(state.mode==='invite'){
    $('invite-title').textContent=state.title;
    $('invite').hidden=false;
    $('begin').onclick=()=>void send('start',$('begin'));
    $('later').onclick=()=>void send('snooze',$('later'));
    return;
  }
  if(state.showBar===false)return;
  // Git Tutor already shows the course name in its own header.
  $('title').textContent=state.courseId==='git'
    ? (state.timed===false?'Recall · Вільний курс':'Recall · Щоденне заняття')
    : state.title;
  $('bar').hidden=false;
  $('finish').onclick=()=>void send('finish',$('finish'));
  if(state.timed===false){
    $('clock').hidden=true;
    $('finish').hidden=false;
    return;
  }
  const renderClock=async()=>{
    const state=await api.state();
    const paused=state.pausedUntil!==undefined;
    const left=Math.max(0,Math.ceil((paused?state.pausedUntil-Date.now():state.remainingMs)/1000));
    const clock=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
    $('clock').textContent=paused?'Пауза · '+clock:left?clock:'Час вийшов';
    $('finish').hidden=!state.canExit;
    $('pause').hidden=state.remainingMs===0;
    $('pause').textContent=paused?'Продовжити зараз':'Пауза · '+state.pauseMinutes+' хв';
    $('pause').onclick=()=>void send(paused?'resume':'pause',$('pause')).then(renderClock).catch(()=>{});
  };
  void renderClock().catch(()=>{});setInterval(()=>void renderClock().catch(()=>{}),1000);
}).catch(error=>{$('result').textContent=error.message;$('result').hidden=false;});
