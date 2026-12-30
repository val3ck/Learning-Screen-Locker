import {assistTargetSelector,type AssistTarget} from './core/study-assist';
export interface HighlightResult{highlighted:boolean;needsClarification?:boolean;reason?:string}

let disposeHighlight:(()=>void)|undefined;

function quotedRange(editor: HTMLTextAreaElement,target: AssistTarget){
  const quote=target.quote;
  if(!quote)return;
  const offset=target.offset??editor.value.indexOf(quote);
  if(offset<0||editor.value.slice(offset,offset+quote.length)!==quote)return;
  if(target.offset===undefined&&offset!==editor.value.lastIndexOf(quote))return;
  return {offset,quote};
}

export function clearAssistHighlight(){disposeHighlight?.()}
export function measureQuote(editor:HTMLTextAreaElement,offset:number,quote:string){
  const mirror=document.createElement('div');
  const style=getComputedStyle(editor);
  mirror.style.cssText='position:fixed;visibility:hidden;pointer-events:none;overflow:hidden;box-sizing:border-box;';
  for(const property of ['font','lineHeight','letterSpacing','textAlign','textIndent','padding','border','wordBreak','overflowWrap','tabSize','direction'] as const){
    mirror.style[property]=style[property];
  }
  mirror.style.whiteSpace=editor.wrap==='off'?'pre':'pre-wrap';
  const marker=document.createElement('span');
  marker.textContent=quote;
  mirror.append(editor.value.slice(0,offset),marker,editor.value.slice(offset+quote.length));
  document.body.append(mirror);
  function position(){
    const bounds=editor.getBoundingClientRect();
    mirror.style.left=bounds.left+'px';
    mirror.style.top=bounds.top+'px';
    mirror.style.width=(editor.clientWidth+editor.clientLeft*2)+'px';
    mirror.style.height=bounds.height+'px';
    mirror.scrollTop=editor.scrollTop;
    mirror.scrollLeft=editor.scrollLeft;
    return bounds;
  }
  return {mirror,rects(){
    const bounds=position();
    return Array.from(marker.getClientRects()).filter(r=>r.bottom>bounds.top&&r.top<bounds.bottom&&r.left<bounds.right&&r.right>bounds.left)
      .map(r=>new DOMRect(Math.max(r.left,bounds.left),Math.max(r.top,bounds.top),
        Math.min(r.right,bounds.right)-Math.max(r.left,bounds.left),Math.min(r.bottom,bounds.bottom)-Math.max(r.top,bounds.top)));
  },rect(){
    const bounds=position(),rect=marker.getBoundingClientRect();
    return rect.top>=bounds.top&&rect.bottom<=bounds.bottom&&rect.left>=bounds.left&&rect.right<=bounds.right?rect:undefined;
  }};
}

export function showAssistHighlight(target:AssistTarget & {shape?:import('./core/live-coach').Shape},duration=6500):HighlightResult{
  disposeHighlight?.();
  if(typeof target.confidence==='number'&&(!Number.isFinite(target.confidence)||target.confidence<.6))
    return {highlighted:false,needsClarification:true,reason:'Потрібно уточнити місце підказки.'};
  const selector=assistTargetSelector(target);
  const el=selector?document.querySelector<HTMLElement>(selector):null;
  if(!el)return {highlighted:false,needsClarification:true,reason:'Не вдалося точно визначити місце.'};
  const editor=el instanceof HTMLTextAreaElement?el:undefined;
  const quote=editor?quotedRange(editor,target):undefined;
  if(editor&&target.quote&&!quote)return {highlighted:false};
  const measure=editor&&quote?measureQuote(editor,quote.offset,quote.quote):undefined;
  const box=document.createElement('div'), tag=document.createElement('div');
  box.setAttribute('aria-hidden','true');
  box.dataset.assistMarker=target.key??'';
  box.style.cssText='position:fixed;z-index:2147483000;pointer-events:none;border:2px solid #7351c7;border-radius:7px;box-shadow:0 0 12px rgba(115,81,199,.4)';
  tag.setAttribute('role','status');
  tag.textContent=['↘',target.model??'AI Helper',...(quote?[quote.quote]:[])].join(' ');
  if(target.hint){
    const message=document.createElement('p');
    message.dataset.assistExplanation='true';
    message.textContent=target.hint;
    message.style.cssText='margin:4px 0 0;line-height:1.35;font-weight:400';
    tag.append(message);
  }
  tag.style.cssText='position:fixed;z-index:2147483001;pointer-events:none;padding:6px 10px;border-radius:8px;background:#30224f;color:white;font:600 13px system-ui;max-width:min(300px,calc(100vw - 16px));box-shadow:0 4px 16px #0003';
  document.body.append(box,tag);
  if(document.documentElement.dataset.recallMotion==='on'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
    tag.animate([{opacity:0,transform:'translate(12px,-8px)'},{opacity:1,transform:'translate(0,0)'}],{duration:220,easing:'ease-out'});
  const observer=new MutationObserver(()=>{if(!el.isConnected)remove();});
  function remove(){
    window.removeEventListener('scroll',update,true);
    window.removeEventListener('resize',update);
    editor?.removeEventListener('input',remove);
    observer.disconnect();
    box.remove();
    tag.remove();
    measure?.mirror.remove();
    if(disposeHighlight===remove)disposeHighlight=undefined;
  }
  function update(){
    if(!el?.isConnected){remove();return;}
    const rect=measure?measure.rect():el.getBoundingClientRect();
    const visible=!!rect&&rect.bottom>0&&rect.top<innerHeight&&rect.right>0&&rect.left<innerWidth;
    box.hidden=tag.hidden=!visible;
    if(!visible||!rect)return;
    box.style.left=Math.max(0,rect.left-2)+'px';
    box.style.top=Math.max(0,rect.top-2)+'px';
    box.style.width=Math.max(6,rect.width+4)+'px';
    box.style.height=Math.max(6,rect.height+4)+'px';
    tag.style.left=Math.max(8,Math.min(innerWidth-tag.offsetWidth-8,rect.left))+'px';
    const above=rect.top-tag.offsetHeight-8;tag.style.top=(above>=8?above:Math.min(innerHeight-tag.offsetHeight-8,rect.bottom+8))+'px';
    if(target.passive&&quote&&!target.hint){tag.hidden=true;
      box.style.borderColor='#137454';box.style.boxShadow='none';
      if(target.shape==='box'){box.style.borderWidth='2px';box.style.borderRadius='5px'}
      else{box.style.borderWidth='0 0 3px';box.style.borderRadius='2px'}
      if(target.shape==='arrow'||target.shape==='pointer'){
        box.textContent=target.shape==='arrow'?'↗':'➤';
        box.style.color='#137454';box.style.textIndent='-18px';box.style.font='bold 17px system-ui';
      }
      return}
    if(target.passive&&quote){
      const w=tag.offsetWidth,h=tag.offsetHeight;
      const left=Math.min(Math.max(8,rect.left),innerWidth-w-8);
      const top=Math.min(Math.max(8,rect.top),innerHeight-h-8);
      const choices=[[left,above],[left,rect.bottom+8],[rect.right+12,top],[rect.left-w-12,top]];
      const blocked=Array.from(document.querySelectorAll('button, #recall-live, .sql-chat')).map(b=>b.getBoundingClientRect()).filter(r=>r.width&&r.height&&r.bottom>0&&r.top<innerHeight);
      const place=choices.find(([x,y])=>x>=6&&y>=6&&x+w<=innerWidth-6&&y+h<=innerHeight-6&&
        blocked.every(r=>x>=r.right||x+w<=r.left||y>=r.bottom||y+h<=r.top));
      if(place){tag.style.left=place[0]+'px';tag.style.top=place[1]+'px'}
      else tag.hidden=true;
      box.style.borderWidth='0 0 3px';box.style.borderRadius='2px';box.style.boxShadow='none';}
  }
  disposeHighlight=remove;
  window.addEventListener('scroll',update,true);
  window.addEventListener('resize',update);
  editor?.addEventListener('input',remove,{once:true});
  observer.observe(document.body,{childList:true,subtree:true});
  update();
  window.setTimeout(()=>{if(disposeHighlight===remove)remove();},Math.max(1000,Math.min(15000,duration)));
  return {highlighted:!box.hidden};
}
