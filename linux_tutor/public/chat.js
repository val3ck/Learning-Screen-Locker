import {tutorChat} from '/luna-chat.js';

import {watchRecallMotion} from '/recall-interface/design.mjs';
watchRecallMotion();

const api=window.recallLinuxSession;
const shell=document.querySelector('.chat-shell');
let context={id:'linux',text:''};
const chat=tutorChat(()=>context,undefined,{rememberScopes:true});
if(api&&chat){
  const close=document.createElement('button');
  close.type='button';
  close.textContent='×';
  close.setAttribute('aria-label','Закрити Luna');
  close.onclick=()=>void api.hideChat();
  chat.root.querySelector('h2').append(close);
  const exercise=document.createElement('p');
  exercise.className='chat-exercise';
  const refresh=(next,review=false)=>{
    if(!next)return;
    context=next;
    exercise.textContent=context.text.split('\n')[0];
    chat.refresh();
    if(review)chat.prefill('Поясни результат перевірки й підкажи, як виправити рішення.');
  };
  shell.append(chat.root,exercise);
  api.onChatContext(refresh);
  void api.chatContext().then(value=>{if(context.id==='linux')refresh(value);}).catch(()=>{});
  window.addEventListener('keydown',event=>{if(event.key==='Escape')void api.hideChat();});
}
