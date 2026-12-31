import type {Day,Source} from './types';
import {illustrations,layerViews} from './illustrations';
import {search} from './search';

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
export const lookup=(day:Day,id:string)=>day.sources.find(s=>s.id===id);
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
function paper(d:Day,s:Source,pins:string[],other?:Source){
  const pinned=pins.includes(s.id);
  const different=(k:string,v:string)=>other?.rows?.some(([key,value])=>key===k&&value!==v);
  const lines=other?.raw?.split('\n')??[];
  return `<article class="paper">
    <div class="row"><small class="source-kind">${esc(s.kind)}</small><time>${date(s.date)}</time></div>
    <h3>${esc(s.title)}</h3><div class="url">${esc(s.url)}</div>
    ${visual(s)}
    <p>${esc(s.body)}</p>
    ${s.rows?.length?`<dl>${s.rows.map(([key,val])=>`<div class="${different(key,val)?'diff':''}"><dt>${esc(key)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>`:''}
    ${s.fields?`<dl>${Object.entries(s.fields).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`:''}
    ${s.raw?`<details ${other?'open':''}><summary>Показати вихідні дані</summary><pre>${s.raw.split('\n').map(l=>other&&!lines.includes(l)?`<mark>${esc(l)}</mark>`:esc(l)).join('\n')}</pre></details>`:''}
    <button class="pin ${pinned?'active':''}" data-pin="${s.id}" aria-pressed="${pinned}">${icon(pinned?'ok':'pin')} ${pinned?'Долучено · прибрати':'Долучити доказ'}</button>
    ${s.links?.map(id=>`<button class="link" data-source="${id}">${icon('arrow')} ${esc(lookup(d,id)!.title)}</button>`).join('')??''}
  </article>`;
}
export function library(d:Day,pins:string[],query:string,id:string,compare:string,browse:boolean){
  const s=lookup(d,id), other=lookup(d,compare);
  const {results,error}=search(d.sources,query);
  const intro=d.id===1&&!s&&!query&&!browse;
  return `<div class="library-head">
    <div class="row"><h2>${icon('search')} Пошук джерел</h2><small class="chip">Локальний індекс</small></div>
    <form id="find"><input aria-label="Пошуковий запит" maxlength="1000" id="search" placeholder="${d.id===1?'Спробуй «Маяк»':'Слово, номер документа або фільтр'}" value="${esc(query)}" autocomplete="off"><button class="primary">Знайти</button></form>
    ${s?`<div class="row tools"><button class="link" data-act="back">${icon('back')} Назад</button><select id="compare" aria-label="Зіставити з іншим документом"><option value="">Зіставити з…</option>${d.sources.filter(x=>x!==s).map(x=>`<option value="${x.id}" ${x===other?'selected':''}>${esc(x.title)}</option>`).join('')}</select></div>
    <div class="tools"><button data-act="pivot">Шукати виділене</button><button data-act="quote">${icon('quote')} У нотатки</button></div>`:
    `<div class="row"><small>${intro?'Почни з назви зупинки':'Знайдено '+results.length+' із '+d.sources.length}</small>${query?'<button class="link" data-act="clear">Усі джерела</button>':''}</div>`}</div>
    ${s?`<div class="papers ${other?'split':''}">${paper(d,s,pins,other)}${other?paper(d,other,pins,s):''}</div>`:
    intro?`<div class="lead"><div class="evidence-photo">${illustrations['d1-post']}</div>
      <div class="kicker">ПЕРША ЗАЧІПКА · 12 ВЕРЕСНЯ</div>
      <h3>«З понеділка Т7 зникає!»</h3>
      <p>Так підписали обрізаний знімок. Знайди оригінальний допис за словом «Маяк», відкрий його й виділи номер внизу оголошення.</p>
      <button data-act="browse" class="link">Переглянути весь архів ${icon('arrow')}</button></div>`:
    error?`<p class="alert">${esc(error)}</p>`:results.map(x=>`<button class="result" data-source="${x.id}">
      <span class="row"><span class="url">${icon(pins.includes(x.id)?'ok':'file')} ${esc(x.url)}</span><time>${date(x.date)}</time></span>
      <strong>${esc(x.title)}</strong><span class="snippet">${esc(x.body)}</span>
    </button>`).join('')||'<p class="alert">Збігів немає. Перевір дату або прибери один фільтр.</p>'}`;
}
