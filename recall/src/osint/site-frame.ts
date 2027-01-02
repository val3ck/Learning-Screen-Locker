import type {SiteRequest} from './progress';
import type {Source} from './types';

type Reader={day:number;sources:Source[];fallback:(s:Source,other?:Source)=>string;visit:(id:string)=>void;zoom?:(id:string)=>void;sector?:(sector:string)=>void};
type Frame={select:string;onMessage:(type:string,value:unknown)=>void};
const active=new WeakMap<Window,Frame>();
let listening=false;
function receive(e:MessageEvent){
  // Only sandboxed, opaque-origin child frames registered by this reader can send actions.
  if(e.origin!=='null'||!e.source||e.data?.channel!=='case-site')return;
  active.get(e.source as Window)?.onMessage(e.data.type,e.data.value);
}
export function siteSelection(container:Element){
  for(const iframe of container.querySelectorAll('iframe')){
    const text=iframe.contentWindow&&active.get(iframe.contentWindow)?.select;
    if(text)return {text,id:iframe.dataset.article!};
  }
}
export function mountSites(container:Element,reader:Reader){
  if(!listening){window.addEventListener('message',receive);listening=true;}
  for(const el of container.querySelectorAll<HTMLElement>('.site-reader')){
    const source=reader.sources.find(s=>s.id===el.dataset.article);
    if(!source)continue;
    const request:SiteRequest={day:reader.day,id:source.id,compare:el.dataset.other||undefined};
    const status=el.querySelector<HTMLElement>('.site-status')!;
    const toolbar=el.querySelector<HTMLElement>('.site-toolbar')!;
    const back=el.querySelector<HTMLButtonElement>('.site-return')!;
    const address=el.querySelector<HTMLElement>('.url')!;
    const external=el.querySelector<HTMLButtonElement>('.external-site')!;
    let home=false;
    let current:HTMLIFrameElement|undefined;
    const showCopy=()=>{
      if(!el.isConnected||el.querySelector('.site-copy'))return;
      current?.remove();
      current=undefined;
      back.hidden=true;address.textContent=source.url;
      el.classList.remove('site-home');
      status.hidden=false;
      status.textContent='Сайт не відкрився. Можна продовжити з копією документа.';
      el.insertAdjacentHTML('beforeend',reader.fallback(source,reader.sources.find(s=>s.id===request.compare)));
    };
    external.onclick=async()=>{
      external.disabled=true;
      try{await window.osint.openSite(request,home);}
      catch{status.hidden=false;status.textContent='Не вдалося запустити браузер. Прочитай джерело тут.';}
      finally{external.disabled=false;}
    };
    window.osint.site(request).then(urls=>{
      if(!el.isConnected)return;
      const load=(index:boolean)=>{
        current?.remove();
        home=index;back.hidden=!index;
        address.textContent=index?source.url.split('/')[0]:source.url;
        el.classList.toggle('site-home',index);
        const iframe=current=document.createElement('iframe');
        iframe.setAttribute('sandbox','allow-scripts');
        iframe.referrerPolicy='no-referrer';
        iframe.title=index?'Матеріали сайту':source.title;
        iframe.dataset.article=source.id;
        iframe.src=index?urls.home:urls.url;
        status.hidden=false;
        status.textContent='Відкриваю джерело…';
        el.append(iframe);
        const timer=window.setTimeout(()=>{if(current===iframe&&!iframe.dataset.ready)showCopy();},10000);
        const state:Frame={select:'',onMessage(type,value){
          if(!iframe.isConnected||current!==iframe)return;
          if(type==='height'&&typeof value==='number'&&Number.isFinite(value)&&value>0){
            clearTimeout(timer);
            status.hidden=true;iframe.style.height=Math.min(18000,Math.ceil(value)+1)+'px';
            iframe.dataset.ready='true';
          }else if(type==='visit'&&typeof value==='string'&&reader.sources.some(s=>s.id===value)){
            reader.visit(value);
          }else if(type==='home'&&!index){
            load(true);toolbar.scrollIntoView({block:'nearest'});
          }else if(!index&&type==='selection'&&typeof value==='string'){
            if(value){
              for(const other of container.querySelectorAll('iframe')){
                const item=other.contentWindow&&active.get(other.contentWindow);
                if(item)item.select='';
              }
            }
            state.select=value.slice(0,6100);
          }else if(!index&&type==='zoom')reader.zoom?.(source.id);
          else if(!index&&type==='sector'&&source.id==='d10-map'&&typeof value==='string'&&/^[123]$/.test(value))reader.sector?.(value);
        }};
        active.set(iframe.contentWindow!,state);
      };
      back.onclick=()=>load(false);
      load(false);
    }).catch(showCopy);
  }
}
