// Run transitions on navigation or fresh results, never on clock ticks or autosaves.
const active=new Set<Animation>();
let reduced:MediaQueryList|undefined;
function stopMotion(){
  for(const effect of active)effect.cancel();
  active.clear();
}
export function motionEnabled(){
  if(document.documentElement.dataset.recallMotion!=='on')return false;
  if(!reduced){
    reduced=matchMedia('(prefers-reduced-motion: reduce)');
    reduced.addEventListener('change',stopMotion);
    document.addEventListener('recall-motion-stop',stopMotion);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMotion();});
  }
  return !reduced.matches;
}
function play(element:Element|null,name:string,frames:Keyframe[],duration:number,delay=0){
  if(!element||document.hidden||!motionEnabled())return;
  const effect=element.animate(frames,{id:'recall-'+name,duration,delay,fill:'backwards',easing:'cubic-bezier(.19,.82,.24,1)'});
  active.add(effect);
  effect.oncancel=effect.onfinish=()=>active.delete(effect);
}
function reveal(elements:NodeListOf<Element>,name:string,direction=0){
  if(!motionEnabled())return;
  let index=0;
  for(const el of elements){
    if(index===12)break;
    play(el,name,[
      {opacity:.16,translate:direction?(direction*14)+'px 0':'0 12px'},
      {opacity:1,translate:'0 0'},
    ],300,Math.min(5,index++)*32);
  }
}
// Animate only the selection mark. Buttons, focus rings and hit targets stay in place.
function moveMark(next:HTMLElement|null,previous:HTMLElement|null){
  if(!next||!previous||next===previous||!motionEnabled())return;
  const from=previous.getBoundingClientRect(),to=next.getBoundingClientRect();
  if(!from.width||!to.width)return;
  const x=from.left+from.width/2-to.left-to.width/2,y=from.top-to.top;
  next.style.setProperty('--recall-travel-x',x+'px');
  next.style.setProperty('--recall-travel-y',y+'px');
  next.classList.add('recall-travel');
}
export function enterPage(root:HTMLElement,key:string,preview=false){
  const previous=root.dataset.motionPage;
  root.dataset.motionPage=key;
  if((previous===key&&!preview)||!motionEnabled())return;
  if(previous)moveMark(root.querySelector('.sidebar .nav-item.active'),document.getElementById('nav-'+(previous==='statistics'?'stats':previous)));
  const surfaces=['.page-heading','.compact-heading','.hero-grid > .practice-card','.right-stack > article',
    '.track-card','.below-grid > article','.main > .panel','.en-heading','.en-home','.session-heading',
    '.task-panel','.editor-panel','.results-panel'];
  reveal(root.querySelectorAll(surfaces.join(',')),'page');
  play(root.querySelector('.wide-progress > i'),'progress',[
    {transformOrigin:'left center',transform:'scaleX(0)'},{transformOrigin:'left center',transform:'scaleX(1)'}
  ],520,120);
  if(preview)play(root.querySelector('#recall-motion .recall-icon'),'power',[
    {transform:'scale(.7) rotate(-24deg)'},{transform:'scale(1.32) rotate(8deg)',offset:.46},{transform:'scale(1)'}
  ],440);
}
export function enterEnglish(root:HTMLElement,block:number,step:number){
  const before=Number(root.dataset.motionBlock),priorStep=Number(root.dataset.motionStep);
  root.dataset.motionBlock=String(block);
  root.dataset.motionStep=String(step);
  if(!motionEnabled())return;
  if(before!==block){
    moveMark(root.querySelector('.en-route button[aria-current="step"]'),root.querySelector('.en-route button[data-index="'+before+'"]'));
    reveal(root.querySelectorAll('.en-grid > article,.en-grid > aside,.en-home,.en-break'),'block',Math.sign(block-before));
  }else if(step>=0&&step!==priorStep){
    reveal(root.querySelectorAll('.en-reading-step'),'passage',Math.sign(step-priorStep));
  }
}
export function showResults(root:HTMLElement){
  if(!motionEnabled())return;
  for(const box of root.querySelectorAll('[data-en-report-key]:not(.is-stale)')){
    const bounds=box.getBoundingClientRect();
    if(bounds.bottom<0||bounds.top>innerHeight)continue;
    play(box.querySelector('.en-score-value'),'score',[
      {opacity:.3,scale:'.84'},{opacity:1,scale:'1.06',offset:.48},{scale:'1'}
    ],460);
    play(box,'feedback',[{opacity:.46,translate:'0 7px'},{opacity:1,translate:'0 0'}],320);
  }
}
export function showTaskChange(root:HTMLElement,key:string){
  if(!motionEnabled())return;
  const task=root.querySelector('#task-'+CSS.escape(key));
  const card=task?.closest('.en-writing-card');
  play(task,'rewrite',[{opacity:.28,translate:'-8px 0'},{opacity:1,translate:'0 0'}],310);
  if(card)reveal(card.querySelectorAll('ol li'),'requirement');
  showResults(root);
}
export function dismissToast(toast:HTMLElement){
  if(!motionEnabled()||document.hidden){toast.remove();return;}
  toast.inert=true;
  const effect=toast.animate([{opacity:1,translate:'0 0'},{opacity:0,translate:'0 9px'}],
    {duration:145,easing:'ease-in',id:'recall-dismiss'});
  active.add(effect);
  effect.onfinish=effect.oncancel=()=>{active.delete(effect);toast.remove();};
}
