import {measureQuote} from '../src/assist-overlay';
import type {FocusWord} from '../src/core/live-help';

type Anchor=()=>DOMRect|undefined;
export function createLiveNote(open:()=>void,onDismiss?:()=>void){
  const root=document.createElement('aside');
  root.id='recall-live-note';
  const shadow=root.attachShadow({mode:'open'});
  const css=new CSSStyleSheet();
  css.replaceSync(`
    :host{position:fixed;z-index:2147483200;display:block;width:min(304px,calc(100vw - 24px));color-scheme:light;pointer-events:auto}
    :host([hidden]){display:none!important}
    section{font:15px/1.45 "Segoe UI",sans-serif;text-align:left;letter-spacing:normal;color:#192422;background:#fff;border:1px solid #cadad2;border-radius:14px;box-shadow:0 5px 22px #0b2e231c,0 1px 3px #0b2e230e;padding:9px 13px 12px}
    header{display:flex;align-items:center;gap:6px;color:#25664e;font-size:12px;font-weight:650}
    header span{flex:1}button{background:transparent;color:inherit;border:none;font:inherit;padding:4px 6px;cursor:pointer;border-radius:6px}
    button:hover,button:focus-visible{background:#eaf5ef}
    button:last-child{font-size:18px;line-height:1;color:#42534e}
    p{margin:5px 0 0;font:inherit;color:#172922;max-height:min(28vh,180px);overflow:auto;overflow-wrap:anywhere;white-space:pre-line}
    i{position:absolute;height:10px;width:10px;transform:rotate(45deg);background:white;border:solid #cadad2;border-width:1px 0 0 1px;top:-5px}
    :host([data-above]) i{top:auto;bottom:-5px;transform:rotate(225deg)}
  `);
  shadow.adoptedStyleSheets=[css];
  const section=document.createElement('section'),tip=document.createElement('i'),head=document.createElement('header');
  const name=document.createElement('span'),more=document.createElement('button'),close=document.createElement('button'),body=document.createElement('p');
  close.type=more.type='button';more.textContent='Уточнити';more.onclick=open;
  close.textContent='×';close.ariaLabel='Закрити підказку';body.setAttribute('role','status');
  head.append(name,more,close);section.append(head,body);shadow.append(section,tip);
  let anchor:Anchor|undefined,blocked=false;
  function place(){
    if(!root.isConnected)return;
    const r=anchor?.();
    if(anchor&&(!r||r.bottom<=0||r.top>=innerHeight||r.right<0||r.left>=innerWidth)){root.hidden=true;return}
    root.hidden=false;
    const width=root.offsetWidth,height=root.offsetHeight;
    const clamp=(n:number,max:number)=>Math.max(10,Math.min(n,max-10));
    const x=r?clamp(r.left-18,innerWidth-width):innerWidth-width-24;
    const y=r?clamp(r.top,innerHeight-height):20;
    const choices=r?[[x,r.bottom+12],[x,r.top-height-12],[r.right+12,y],[r.left-width-12,y]]:[];
    const obstacles=Array.from(document.querySelectorAll('.sql-chat:not([hidden]),#recall-live,button:focus,textarea:focus')).map(e=>e.getBoundingClientRect()).filter(b=>b.height&&b.width);
    const options=[...choices,[innerWidth-width-24,18],[18,18],[18,innerHeight-height-18],[innerWidth-width-24,innerHeight-height-112]];
    const fits=([a,b]:number[])=>a>=8&&b>=8&&a+width<=innerWidth-8&&b+height<=innerHeight-8&&
      (!r||a+width<=r.left||a>=r.right||b>=r.bottom||b+height<=r.top);
    const [left,top]=options.find(o=>fits(o)&&obstacles.every(v=>o[0]+width<=v.left||o[0]>=v.right||o[1]+height<=v.top||o[1]>=v.bottom))??[-1,-1];
    if(left<0){root.hidden=true;return}
    root.style.left=clamp(left,innerWidth-width)+'px';root.style.top=clamp(top,innerHeight-height)+'px';
    tip.hidden=!r||!(top===r.bottom+12||top===r.top-height-12);
    if(r)tip.style.left=clamp(r.left-left+Math.min(22,r.width/2),width-10)+'px';
    root.toggleAttribute('data-above',!!r&&top<r.top);
  }
  const clear=()=>{root.remove();anchor=undefined;body.textContent=''};
  close.onclick=()=>{blocked=true;clear();onDismiss?.()};
  window.addEventListener('resize',place);
  window.addEventListener('scroll',e=>{if(e.target!==root)place()},true);
  return {
    clear,begin(){blocked=false;clear()},
    show(text:string,title:string,at?:Anchor,caption=false,shape?:string){
      if(blocked||!text)return;
      name.textContent=title;body.textContent=shape==='diagram'?text.split(/\s*→\s*/).join('\n↓\n'):text;anchor=at;more.hidden=caption;
      if(!root.isConnected)document.body.append(root);
      place();
      if(caption)body.scrollTop=body.scrollHeight;
    },
    get visible(){return root.isConnected&&!root.hidden}
  };
}

export function wordRect(editor:HTMLTextAreaElement,target:FocusWord){
  return ()=>{
    if(!editor.isConnected||editor.value.slice(target.offset,target.offset+target.word.length)!==target.word)return;
    const mirror=measureQuote(editor,target.offset,target.word);
    try{return mirror.rect()}finally{mirror.mirror.remove()}
  };
}

export function lessonSelection(){
  const sel=window.getSelection();
  if(!sel?.rangeCount||sel.isCollapsed)return;
  const range=sel.getRangeAt(0).cloneRange();
  const el=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer as Element:range.commonAncestorContainer.parentElement;
  if(!el||!el.closest('.en-screen,main,article,[data-recall-course]')||
    el.closest('.sql-chat-widget,dialog,[role=dialog],#recall-live,#recall-live-note,textarea,input,[contenteditable]')||
    range.cloneContents().querySelector('input,textarea,.sql-chat-widget,dialog,#recall-live'))return;
  const text=range.toString().trim().slice(0,1400);
  if(!text)return;
  const card=el.closest('.en-prompt-card,.en-reading-question,.en-writing-brief,article');
  return {text,nearby:(card?.textContent??el.textContent??'').trim().slice(0,1100),
    field:card?.querySelector<HTMLTextAreaElement>('textarea[data-en-answer]'),
    rect:()=>range.commonAncestorContainer.isConnected&&range.toString().trim().slice(0,1400)===text?range.getBoundingClientRect():undefined};
}
