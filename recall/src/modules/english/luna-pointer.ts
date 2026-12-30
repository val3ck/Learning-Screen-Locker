import {measureQuote} from '../../assist-overlay';
import type {LessonSelection} from './translator-view';

const cards='.en-prompt-card,.en-reading-step,.en-writing-card,.en-question,.en-live-speaking,.en-exercise';
export function selectionKey(target:HTMLElement) {
  return target.dataset.enAnswer || target.closest(cards)?.querySelector<HTMLElement>('[data-en-answer]')?.dataset.enAnswer;
}

type Anchor={range:Range}|{field:HTMLTextAreaElement;offset:number;quote:string};
export function selectedAnchor(selected:LessonSelection):Anchor|undefined {
  const {range,edit,selection}=selected;
  if(edit&&edit.field.isConnected&&edit.field.value===edit.value)return {field:edit.field,offset:edit.start,quote:selection.text};
  if(range&&range.startContainer.isConnected&&range.toString().trim()===selection.text)return {range};
}

// Resolve text, never selectors or coordinates from the model. A repeated word
// can only be located reliably when we still have the original selection.
function locate(root:HTMLElement,key:string,quote:string,selection?:LessonSelection):Anchor|undefined {
  if(selection?.selection.text===quote)return selectedAnchor(selection);
  const field=root.querySelector<HTMLElement>('[data-en-answer="'+CSS.escape(key)+'"]');
  const region=field?.closest(cards)??root.querySelector('.en-screen');
  if(!region||!quote||quote.length>160)return;
  const matches:Anchor[]=[];
  const nodes=document.createTreeWalker(region,NodeFilter.SHOW_TEXT);
  while(nodes.nextNode()){
    const node=nodes.currentNode as Text,parent=node.parentElement;
    if(!parent||!node.data.includes(quote)||parent.closest('textarea,button,script,style,[hidden],[aria-hidden=true]')||
        !parent.getClientRects().length)continue;
    const index=node.data.indexOf(quote);
    if(index!==node.data.lastIndexOf(quote)||matches.length)return;
    const range=new Range();
    range.setStart(node,index);range.setEnd(node,index+quote.length);
    if(range.getClientRects().length)matches.push({range});
  }
  if(field instanceof HTMLTextAreaElement&&field.value.includes(quote)){
    const offset=field.value.indexOf(quote);
    if(offset!==field.value.lastIndexOf(quote)||matches.length)return;
    return {field,offset,quote};
  }
  return matches[0];
}

export function selectionRect(anchor:Anchor){
  if('range' in anchor)return Array.from(anchor.range.getClientRects()).find(r=>r.width&&r.height);
  const probe=measureQuote(anchor.field,anchor.offset,anchor.quote);
  try{return probe.rects()[0];}finally{probe.mirror.remove();}
}

export class LessonPointer {
  private cleanup?:()=>void;
  clear(){this.cleanup?.();}
  show(root:HTMLElement,panel:HTMLElement,key:string,quote:string,name:string,selected?:LessonSelection,reveal=false){
    this.clear();
    const anchor=locate(root,key,quote,selected);
    if(!anchor)return false;
    const el='field' in anchor?anchor.field:anchor.range.startContainer.parentElement;
    if(!el||!el.isConnected)return false;
    if(reveal)el.scrollIntoView({block:'center',inline:'nearest'});
    const probe='field' in anchor?measureQuote(anchor.field,anchor.offset,anchor.quote):undefined;
    const layer=document.createElement('div'),pointer=document.createElement('span');
    layer.className='en-luna-marker';
    layer.setAttribute('aria-hidden','true');
    pointer.className='en-luna-cursor';
    pointer.textContent=name;
    layer.append(pointer);document.body.append(layer);
    const marks:HTMLElement[]=[];
    const controller=new AbortController(),signal=controller.signal;
    let frame=0;
    const paint=()=>{
      frame=0;
      if(!el.isConnected||panel.hidden||('field' in anchor?anchor.field.value.slice(anchor.offset,anchor.offset+quote.length)!==quote:anchor.range.toString().trim()!==quote)){
        this.clear();return;
      }
      const rects=(probe?probe.rects():'range' in anchor?Array.from(anchor.range.getClientRects()):[])
        .filter(r=>r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0&&r.right>0&&r.left<innerWidth);
      layer.hidden=!rects.length;
      const first=rects[0];
      if(!first){resetPanel();return;}
      while(marks.length>rects.length)marks.pop()!.remove();
      rects.forEach((r,i)=>{
        if(!marks[i]){marks[i]=document.createElement('i');layer.append(marks[i]);}
        marks[i].style.cssText=`left:${r.left-2}px;top:${r.top}px;width:${r.width+4}px;height:${r.height}px`;
      });
      const above=first.top>48;
      pointer.classList.toggle('below',!above);
      pointer.style.top=(above?first.top-33:first.bottom+10)+'px';
      pointer.style.left=Math.max(5,Math.min(innerWidth-pointer.offsetWidth-6,first.left-5))+'px';
      // Keep the quote in view even when it is in the right half of the lesson.
      if(rects.some(r=>r.right>panel.getBoundingClientRect().left-10)){
        const bottom=Math.max(...rects.map(r=>r.bottom));
        const top=Math.min(...rects.map(r=>r.top));
        const fitBelow=innerHeight-bottom>top;
        panel.style.setProperty('--luna-room',Math.max(110,(fitBelow?innerHeight-bottom:top)-24)+'px');
        panel.dataset.avoid=fitBelow?'below':'above';
      }else resetPanel();
    };
    const resetPanel=()=>{delete panel.dataset.avoid;panel.style.removeProperty('--luna-room');};
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint);};
    const observer=new ResizeObserver(schedule);observer.observe(el);observer.observe(root);
    window.addEventListener('scroll',schedule,{capture:true,passive:true,signal});
    window.addEventListener('resize',schedule,{passive:true,signal});
    const timeout=window.setTimeout(()=>this.clear(),8500);
    this.cleanup=()=>{
      this.cleanup=undefined;controller.abort();observer.disconnect();
      cancelAnimationFrame(frame);clearTimeout(timeout);layer.remove();probe?.mirror.remove();resetPanel();
    };
    paint();
    return !layer.hidden&&layer.isConnected;
  }
}
