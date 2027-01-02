import {siteCss,siteLayout} from './site-design';
import {illustrations,layerViews} from './illustrations';
import {routeSvg} from './route-art';
import {portrait} from './portraits';
import {date,esc} from './ui';
import type {Source} from './types';

const styles=`
.site article .site-text{margin-top:14px}
.site-visual{margin:22px 0;position:relative}
.site-visual svg,.site-image svg{display:block;width:100%;height:auto}
.site-visual .map{position:relative;overflow:hidden;border-radius:8px}
.site-visual.profile{max-width:170px}
.site-details{margin:20px 0}.site-details dl{font-size:15px;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.site-details dl div{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:8px;padding:10px 14px}
.site-details dl div+div{border-top:1px solid var(--line)}
.site-details dl div:nth-child(odd){background:#82949310}
.site-details dl div.diff,mark{background:#ffebaf}
.site-details dt{color:var(--muted)}.site-details dd{margin:0;font-weight:600}
.site-details summary{cursor:pointer;color:var(--accent);font-weight:600}
.site-details pre{background:#192933;color:#ecf4f7;padding:15px;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.55 var(--mono)}
.site-visual button,.site-image button{font:600 15px/1.3 "Segoe UI",sans-serif;cursor:pointer;color:var(--ink);padding:7px 11px;border:1px solid var(--line);border-radius:7px;background:white}
.site-visual button:hover{border-color:var(--accent)}
.site-visual [data-zoom]{display:block;margin:8px 0 0 auto;font-size:13px}
.site-visual .sector{position:absolute;top:21.45%;height:71%;width:30%;padding:0;background:transparent;border:2px solid transparent}
.site-visual .sector:is(:hover,[aria-pressed=true]){background:#e8d34825;border-color:#865214;box-shadow:inset 0 0 0 2px white}
.site-visual figcaption{font-size:14px;color:var(--muted);margin-top:8px}
.layers{position:relative;overflow:hidden;border-radius:8px}
.layers svg:nth-child(2){position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--cut)) 0 0)}
.layers i{position:absolute;left:var(--cut);height:100%;top:0;border-left:3px solid white;box-shadow:0 0 4px #203e36}
.slider{display:flex;flex-wrap:wrap;gap:6px;font-size:13px;align-items:center;justify-content:space-between;margin-top:10px}
.slider input{flex:1;min-width:64px;accent-color:var(--accent)}
.site-image{width:min(1000px,92vw);border:0;border-radius:12px;text-align:right}
.site-image::backdrop{background:#081820ca}
.site-image svg{max-height:78vh;margin-top:10px}
@media(max-width:390px){.site-details dl div{display:block;padding:9px 12px}.slider input{order:3;flex-basis:100%}}
`;

// Static, same-server assets. The framed document gets neither a Recall preload
// nor same-origin access to the parent. Standalone tabs use normal hyperlinks.
const bridge=`
const embedded=window.parent!==window;
const send=(type,value)=>{if(embedded)parent.postMessage({channel:'case-site',type,value},'*')};
const page=document.querySelector('.site');
if(embedded){
  document.documentElement.style.overflow='hidden';
  const resize=()=>send('height',Math.ceil(page.getBoundingClientRect().height));
  new ResizeObserver(resize).observe(page);
  resize();
  document.addEventListener('selectionchange',()=>send('selection',String(getSelection()).trim().slice(0,6100)));
  document.addEventListener('click',event=>{
    const a=event.target.closest('a');
    if(!a)return;
    event.preventDefault();
    send(a.dataset.id?'visit':'home',a.dataset.id);
  });
}
const slider=page.querySelector('.slider input');
if(slider)slider.oninput=()=>page.querySelector('.layers').style.setProperty('--cut',slider.value+'%');
for(const el of page.querySelectorAll('[data-sector]'))el.onclick=()=>{
  for(const other of page.querySelectorAll('[data-sector]'))other.setAttribute('aria-pressed',String(other===el));
  if(!embedded)page.querySelector('figcaption').textContent='Обрано сектор '+el.dataset.sector;
  send('sector',el.dataset.sector);
};
const zoom=page.querySelector('[data-zoom]');
if(zoom)zoom.onclick=()=>{
  if(embedded){send('zoom');return;}
  const dialog=document.createElement('dialog');
  dialog.className='site-image';
  const close=document.createElement('button');
  close.textContent='Закрити ×';close.onclick=()=>dialog.close();
  dialog.append(close,page.querySelector('.site-visual svg').cloneNode(true));
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
};`;
export const siteAssets={
  'archive.css':{mime:'text/css',content:Buffer.from(siteCss+styles)},
  'archive.js':{mime:'text/javascript',content:Buffer.from(bridge)}
};

function visual(s:Source){
  if(s.id==='marta-v'||s.id==='marta-l')return '<figure class="site-visual profile">'+portrait(s.id==='marta-v'?'editor':'artist')+'</figure>';
  if(s.id==='base'||s.id==='attachment')return '<figure class="site-visual">'+routeSvg(s.id==='attachment')+'</figure>';
  const image=illustrations[s.id];
  if(!image)return '';
  if(s.id==='d11-layers')return `<figure class="site-visual"><div class="layers" style="--cut:50%" role="img" aria-label="Дві дати зйомки ділянки М-17">${layerViews[1]}${layerViews[0]}<i></i></div>
    <label class="slider"><span>06.09 · 08:00</span><input type="range" min="0" max="100" value="50" aria-label="Межа між двома знімками"><span>10.09 · 18:00</span></label></figure>`;
  const map=s.id==='d10-map';
  return `<figure class="site-visual"><div class="map">${image}
    ${map?[1,2,3].map(i=>`<button class="sector" aria-label="Обрати сектор ${i}" data-sector="${i}" style="left:${(14+196*(i-1))/6}%"></button>`).join(''):''}
    </div><button data-zoom aria-label="Збільшити схему">⤢ Збільшити</button>
    ${map?'<figcaption>Натисни сектор, щоб позначити його на карті.</figcaption>':''}</figure>`;
}
function details(s:Source,other?:Source){
  const rows=[...s.rows??[],...Object.entries(s.fields??{})];
  const otherRows=[...other?.rows??[],...Object.entries(other?.fields??{})];
  const lines=new Set(other?.raw?.split('\n'));
  const table=rows.map(([k,v])=>`<div class="${otherRows.some(([key,val])=>key===k&&v!==val)?'diff':''}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  const raw=s.raw?.split('\n').map(l=>other&&!lines.has(l)?`<mark>${esc(l)}</mark>`:esc(l)).join('\n');
  if(!table&&!raw)return '';
  return `<section class="site-details">${table?'<dl>'+table+'</dl>':''}
    ${raw?`<details ${other?'open':''}><summary>Показати вихідні дані</summary><pre>${raw}</pre></details>`:''}</section>`;
}
type Routes={
  domains:ReadonlyMap<string,readonly Source[]>;byId:ReadonlyMap<string,Source>;
  path:(s:Source)=>string;home:(s:Source)=>string;
};
export function renderSite(root:string,routes:Routes,s:Source,isHome:boolean,other?:Source){
  const host=s.url.split('/')[0];
  const home=root+routes.home(s);
  const link=(p:Source)=>`<a href="${esc(root+routes.path(p))}" data-id="${esc(p.id)}"><small>${date(p.date)} · ${esc(p.kind)}</small><strong>${esc(p.title)}</strong></a>`;
  const sameSite=routes.domains.get(routes.home(s))!;
  const title=isHome?'Усі матеріали':s.title;
  const article=siteLayout({
    host,home,isHome,title,url:isHome?host:s.url,date:s.date,kind:s.kind,body:s.body,
    publisher:'publisher' in s?String(s.publisher):undefined,
    visual:isHome?'':visual(s),details:isHome?'':details(s,other),
    related:isHome?'':(s.links??[]).map(id=>routes.byId.get(id)).map(p=>p?link(p):'').join(''),
    index:isHome?sameSite.map(link).join(''):''
  });
  return `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(title)} · ${esc(host)}</title><link rel="icon" href="data:,">
    <link rel="stylesheet" href="${root}archive.css"><script defer src="${root}archive.js"></script></head><body>${article}</body></html>`;
}
