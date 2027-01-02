import type {Day,Source} from './types';
import {illustrations,layerViews} from './illustrations';
import {findPages,matchingWords} from './finder';
import type {Notebook} from './progress';
import {webSources,webById,siteCount} from './web-index';

export function esc(s:string){
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
}
const icons={
  search:'M16 16l6 6M19 10a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  pin:'M6 3h12v18l-6-4-6 4z',
  file:'M5 2h9l5 5v15H5zM13 2v6h6M9 12h6M9 16h5',
  book:'M12 6c-3-3-7-3-10-2v15q5-2 10 1 5-3 10-1V4q-6-2-10 2v14',
  note:'M4 4h10M4 4v16h16v-9M10 15l1-4 9-9 3 3-9 9z',
  back:'M20 12H4m6-6-6 6 6 6',ok:'M3 12l6 6L21 6',
  clock:'M21 12a9 9 0 1 1-9-9q5 0 8 4M20 2v5h-5M12 7v6l3 2',
  map:'M2 6l7-3 7 3 6-3v15l-6 3-7-3-7 3zM9 3v15M16 6v15',
  quote:'M10 6H3v8h4l-3 5 6-5zM21 6h-7v8h4l-3 5 6-5z',
  arrow:'M3 12h17m-6-6 6 6-6 6',
};
export function icon(name:keyof typeof icons){
  return `<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[name]}"/></svg>`;
}
export const num=(i:number)=>String(i).padStart(2,'0');
export const date=(iso:string)=>iso.split('-').reverse().join('.');
export function banner(d:Day){
  return `<div class="mast"><div class="kicker">СПРАВА ${num(d.id)} <span> / </span> ${esc(d.topic)}</div>
    <h1>${esc(d.title)}</h1><p>${esc(d.brief)}</p>
    <details id="guide"><summary>${icon('book')} Як розслідувати <span>Теорія й приклади</span></summary>
      <div class="lesson">${d.theory.map((text,i)=>`<p><b>${num(i+1)}</b>${esc(text)}</p>`).join('')}<aside>${esc(d.tip)}</aside></div>
    </details></div>`;
}
function visual(s:Source){
  if(!Object.hasOwn(illustrations,s.id))return '';
  const map=s.id==='d10-map';
  const image=s.id==='d11-layers'?`<div class="layers" style="--cut:50%" role="img" aria-label="Зіставлення двох знімків ділянки М-17">${layerViews[1]}${layerViews[0]}<i></i></div>
    <label class="slider"><span>06.09 · 08:00</span><input type="range" min="0" max="100" value="50" aria-label="Межа між двома знімками"><span>10.09 · 18:00</span></label>`:illustrations[s.id];
  return `<figure>${image}
    ${map?[1,2,3].map(i=>`<button class="sector" aria-label="Обрати сектор ${i}" data-sector="${i}" style="left:${(14+196*(i-1))/6}%"></button>`).join(''):''}
    <button data-zoom="${s.id}" aria-label="Збільшити схему">⤢</button>
    ${map?'<figcaption>Натисни сектор на карті, щоб вибрати його для другого питання.</figcaption>':''}
  </figure>`;
}
export function siteReader(s:Source,compare?:Source,action=''){
  return `<div class="site-reader" data-article="${esc(s.id)}" data-other="${esc(compare?.id??'')}">
    <div class="site-toolbar">
      <button class="site-return" hidden>← До документа</button>
      <span class="url">${esc(s.url)}</span>
      <button class="external-site" title="Сайт доступний, доки вікно OSINT Path відкрите">У браузері ↗</button>
      ${action}
    </div>
    <div class="site-status" role="status">Відкриваю джерело…</div>
  </div>`;
}
export function paperCopy(s:Source,other?:Source){
  const different=(k:string,v:string)=>other?.rows?.some(([key,value])=>key===k&&value!==v);
  const lines=other?.raw?.split('\n')??[];
  return `<div class="site-copy">
    <div class="row"><small class="source-kind">${esc(s.kind)}</small><time>${date(s.date)}</time></div>
    <h3>${esc(s.title)}</h3><div class="url">${esc(s.url)}</div>
    ${visual(s)}
    <p>${esc(s.body)}</p>
    ${s.rows?.length?`<dl>${s.rows.map(([key,val])=>`<div class="${different(key,val)?'diff':''}"><dt>${esc(key)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>`:''}
    ${s.fields?`<dl>${Object.entries(s.fields).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`:''}
    ${s.raw?`<details ${other?'open':''}><summary>Показати вихідні дані</summary><pre>${s.raw.split('\n').map(l=>other&&!lines.includes(l)?`<mark>${esc(l)}</mark>`:esc(l)).join('\n')}</pre></details>`:''}
    ${s.links?.map(id=>`<button class="link" data-source="${id}">${icon('arrow')} ${esc(webById.get(id)!.title)}</button>`).join('')??''}
    </div>`;
}

function paper(s:Source,pins:string[],other?:Source){
  const pinned=pins.includes(s.id);
  const action=`<button class="pin ${pinned?'active':''}" data-pin="${s.id}" aria-pressed="${pinned}">${icon(pinned?'ok':'pin')} ${pinned?'Долучено · прибрати':'Долучити доказ'}</button>`;
  return `<article class="paper local-site">${siteReader(s,other,action)}</article>`;
}
// Ranking is shared across cases. Visits, pins and notes belong to the investigation.
type Origin='search'|'visited';
type ResultsState={origin:Origin;page?:number;order?:'rank'|'newest'|'oldest'};
export type SearchView=ResultsState&{pairing?:ResultsState&{
  source:string;compare:string;query:string;searchDraft:string;trail:string[];
}};
const clues=[
  '',
  'Почни з назви зупинки, яку згадує читачка.',
  'За кодом проєкту знайди матеріали, які готують для редакції.',
  'Візьми назву павільйону в лапки, щоб знайти точну фразу.',
  'Знайди покажчик. Якими словами в ньому описують доступність?',
  'Спробуй адресу сторінки. Зверни увагу на дати копій.',
  'Почни з домену, який згадує редакція.',
  'Знайди заявку за кодом проєкту.',
  'Почни з паспорта. Він допоможе вибрати потрібні поля.',
  'Пошукай за номером фото. Хто зберігає оригінал?',
  'Введи тип знімка з умови, потім пошукай схему міста.',
  'Що з’явилось на знімку? Спробуй назву цього об’єкта.',
  'Почни з імені каналу. Перевір також код випуску.',
  'Знайди умови закупівлі за кодом проєкту.',
  'Почни з чернетки. Для кожного твердження шукай окреме джерело.',
  'Знайди сповіщення про файл і перевір його опис.',
  'Почни з імені каналу. Занотуй коди, які знайдеш у дописі.'
];
export function marked(text:string,query:string){
  const matches=new Set(matchingWords(text,query));
  if(!matches.size)return esc(text);
  return text.split(/([\p{L}\p{N}]+(?:[-‐‑–—−’ʼ‘'][\p{L}\p{N}]+)*)/gu)
    .map(w=>matches.has(w)?`<mark>${esc(w)}</mark>`:esc(w)).join('');
}
export function snippet(s:Source,q:string){
  const text=[s.body,...(s.rows??[]).map(pair=>pair.join(' — ')),...Object.values(s.fields??{})].join(' · ');
  const first=matchingWords(text,q)[0];
  const start=first?Math.max(0,text.indexOf(first)-48):0;
  const from=start?text.lastIndexOf(' ',start)+1:0;
  const excerpt=text.slice(from,from+165);
  return (from?'…':'')+marked(from+165<text.length?excerpt.replace(/\s+\S*$/,'')+'…':excerpt,q);
}
function hit(x:Source,book:Notebook,q:string){
  const held=book.pins.includes(x.id),seen=held||book.visited?.includes(x.id);
  const [domain,...parts]=x.url.split('/');
  return `<button class="result" data-source="${esc(x.id)}" data-seen="${!!seen}">
    <span class="row hit-byline">
      <span class="source-emblem" aria-hidden="true" style="--hue:${[...domain].reduce((n,c)=>(n*31+c.charCodeAt(0))%360,0)}">${esc(domain[0].toUpperCase())}</span>
      <span class="url"><b>${esc(domain)}</b>${parts.length?' / '+esc(parts.join(' / ')):''}</span><time>${date(x.date)}</time></span>
    <strong>${marked(x.title,q)}</strong><span class="snippet">${snippet(x,q)}</span>
    <span class="result-meta">${esc(x.kind)}${held?' · Долучено до справи':seen?' · Відвідано':''}</span>
  </button>`;
}
const filters=[
  ['"точна фраза"','У такому порядку'],['-слово','Виключити слово'],['site:назва.example','На одному сайті'],
  ['filetype:pdf','Формат файлу'],['intitle:слово','У заголовку'],['inurl:слово','В адресі'],
  ['after:2026-01-01','Після дати'],['before:2026-10-01','До дати'],['(слово OR інше)','Один із варіантів']
];
function searchHelp(){
  return `<details class="find-help"><summary>Як шукати</summary>
    <div class="find-options">${filters.map(([example,label])=>`<button data-filter="${esc(example)}"><code>${esc(example)}</code><small>${label}</small></button>`).join('')}</div>
    <small>Натисни, щоб вставити шаблон, і заміни приклад своїми словами. Можна поєднати кілька фільтрів.</small></details>`;
}
const pageSize=10;
function pagination(page:number,count:number){
  if(count<2)return '';
  const button=(n:number,label:string)=>`<button data-page="${n}" ${n===page?'aria-current="page"':''}>${label}</button>`;
  const keys=[...new Set([1,page-1,page,page+1,count])].filter(i=>i>0&&i<=count);
  return `<div class="finder-pages" role="group" aria-label="Сторінки результатів">
    ${page>1?button(page-1,'‹ Назад'):''}
    ${keys.map((i,j)=>(j&&i>keys[j-1]+1?'…':'')+button(i,String(i))).join('')}
    ${page<count?button(page+1,'Далі ›'):''}
  </div>`;
}

export function library(d:Day,book:Notebook,query:string,id:string,compare:string,view:SearchView){
  const {pins}=book,s=webById.get(id),anchor=view.pairing&&webById.get(view.pairing.source);
  const known=[...new Set([...(book.visited??[]),...pins])].map(key=>webById.get(key)!);
  const others=known.filter(page=>page!==s);
  const other=others.find(page=>page.id===compare);
  const history=view.origin==='visited',home=!s&&!history&&!query;
  const q=history?'':query;
  const {results,error}=s||home?{results:[],error:''}:history?{results:known,error:''}:findPages(webSources,q);
  const list=results.filter(page=>page!==anchor);
  if(!history&&view.order&&view.order!=='rank'){
    const direction=view.order==='oldest'?1:-1;
    list.sort((a,b)=>direction*a.date.localeCompare(b.date));
  }
  const count=Math.ceil(list.length/pageSize),page=Math.max(1,Math.min(view.page??1,count));
  const first=(page-1)*pageSize;
  const visible=list.slice(first,first+pageSize);
  const caption=history?'Відвідані сторінки':'Знайдено';
  const range=count>1?`${first+1}–${first+visible.length} із `:'';
  return `<div class="library-head ${home?'find-start':''}">
    <div class="find-nav">
      <button class="link" data-act="clear" aria-current="${!history}">${icon('search')} Пошук</button>
      <button class="link" data-act="visited" aria-current="${history}">${icon('clock')} Відвідані · ${known.length}</button>
      ${searchHelp()}
    </div>
    ${anchor?`<div class="pair-notice"><span>Знайди сторінку для порівняння з «${esc(anchor.title)}»</span><button data-act="cancel-pair">Скасувати</button></div>`:''}
    ${home?`<div class="finder-logo">
      <svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="24" cy="24" r="19" stroke="currentColor" stroke-width="6" fill="none"/>
      <path d="M38 38l13 13" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>
      <path d="M13 35l6-16 16-6-6 16z" fill="#df9a32"/><circle cx="24" cy="24" r="3.5" fill="#fffefa"/></svg>
      Слід</div><p class="find-scope">Навчальна мережа · ${siteCount} сайтів · ${webSources.length} сторінок</p>`:''}
    <form id="find" role="search">${icon('search')}<input aria-label="Пошуковий запит" maxlength="1000" id="search" placeholder="Слово, фраза або адреса" autocomplete="off" spellcheck="false" value="${esc(q)}">
      <button class="primary" aria-label="Знайти">Знайти</button></form>
    ${home?`<p class="find-clue"> ${esc(clues[d.id]??'Спробуй слово з умови.')}</p>`:''}
    ${s?`<div class="tools find-tools"><button class="link" data-act="back">${icon('back')} Назад</button>
      <select id="compare" aria-label="Зіставити з іншим документом"><option value="">Зіставити з…</option>
        <option value="find">Знайти іншу сторінку…</option>
        ${others.map(x=>`<option value="${esc(x.id)}" ${x===other?'selected':''}>${esc(x.title)} · ${esc(x.url.split('/')[0])} · ${date(x.date)}</option>`).join('')}
      </select>
      <button data-act="pivot">Шукати виділене</button><button data-act="quote">${icon('quote')} У нотатки</button>
      <button data-act="ask-luna">Запитати Luna</button></div>`:
      home||error?'':`<div class="row results-bar"><small role="status">${caption} · ${range}${list.length}</small>
      ${history||list.length<2?'':`<select id="search-order" aria-label="Порядок результатів">
        <option value="rank">За збігом</option>
        <option value="newest" ${view.order==='newest'?'selected':''}>Спочатку нові</option>
        <option value="oldest" ${view.order==='oldest'?'selected':''}>Спочатку давні</option>
      </select>`}
      <button class="link" data-act="clear">Новий пошук</button></div>`}
  </div>
  ${s?`<div class="papers ${other?'split':''}">${paper(s,pins,other)}${other?paper(other,pins,s):''}</div>`:
    home?'':error?`<p class="alert" role="alert">${esc(error)}</p>`:
    visible.map(x=>hit(x,book,q)).join('')+pagination(page,count)||`<p class="find-empty" role="status">${history?'Тут з’являться сторінки, які ти відкриєш у цій справі.':anchor&&results.length?'Знайдено лише сторінку, з якою ти порівнюєш. Спробуй інший запит.':'Збігів немає. Перевір написання, скороти запит або зніми один фільтр.'}</p>`}`;
}
