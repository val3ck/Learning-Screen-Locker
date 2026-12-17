import './study-assist-toast.css';
import {chatIdentity,paintChatIdentity} from '../../shared/luna-chat';
import {assistOpenActionVisible} from './core/study-assist';
import type {StudyAssistToastAPI} from '../electron/study-assist-preload';

const api=(window as unknown as {studyAssist:StudyAssistToastAPI}).studyAssist;
const byId=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const form=document.querySelector('form')!;
const input=byId<HTMLInputElement>('command');
const action=(kind:string)=>void api.action(kind).catch(()=>{});
byId('close').onclick=()=>action('close');
byId('pause').onclick=()=>action('pause');
byId('open').onclick=()=>action('open');
byId('snooze').onclick=()=>action('snooze');
byId('reply').onclick=()=>{void api.action('focus').then(()=>{form.hidden=false;input.focus();}).catch(()=>{});};
form.onsubmit=event=>{event.preventDefault();void api.action('reply',input.value).then(message=>{if(message)byId('message').textContent=message;form.hidden=true;}).catch(()=>{});};

function chime(){
  const audio=new AudioContext(),start=audio.currentTime+.01;
  for(const [index,pitch] of [523.25,659.25].entries()){
    const oscillator=audio.createOscillator(),volume=audio.createGain(),onset=start+index*.084;
    oscillator.frequency.value=pitch;
    volume.gain.setValueAtTime(.001,onset);
    volume.gain.exponentialRampToValueAtTime(.075,onset+.025);
    volume.gain.exponentialRampToValueAtTime(.001,onset+.17);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(onset);oscillator.stop(onset+.18);
  }
  void audio.resume().catch(()=>{});
  setTimeout(()=>void audio.close(),500);
}

void api.message().then(message=>{
  const who=byId('who');
  if(message.model)paintChatIdentity(who,chatIdentity(message.model,'Recall'));
  else who.textContent='◈ Recall';
  byId('course').textContent=message.course;
  byId('message').textContent=message.text;
  byId('open').hidden=!assistOpenActionVisible(message);
  if(message.target)byId('open').textContent='Показати місце';
  else if(message.reminder)byId('open').textContent='Повернутися';
  else byId('open').textContent='Відкрити вправу';
  byId('snooze').hidden=byId('reply').hidden=!message.reminder;
  if(message.countdown){
    const countdown=byId('countdown');
    countdown.hidden=byId('pause').hidden=false;
    const end=Date.now()+30_000;
    const update=()=>{countdown.textContent='Пауза через '+Math.max(0,Math.ceil((end-Date.now())/1000))+' с';};
    update();
    const timer=setInterval(update,250);
    window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
  }
  if(message.sound)chime();
});
