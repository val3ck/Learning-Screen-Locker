import {date,esc,icon,siteReader,marked as highlight,snippet} from './ui';
import {pages,type RecordPage} from './press';
import {webById,webSources} from './web-index';
import {findPages} from './finder';
import {portrait} from './portraits';
import {printMeta,routeSvg} from './route-art';
import {canPlay,missions} from './missions';
import type {Board} from './board';

const tabs={search:'Усе',sites:'Сайти',people:'Люди',files:'Файли',recent:'Історія',compare:'Зіставити'};
export type View=({area:keyof typeof tabs;limit?:number}|{page:string})&{query?:string;scrollTop?:number};
const pageSize=12;
const pressById=new Map(pages.map(page=>[page.id,page]));
// The search index also contains publications from other lessons. Keep the
// puzzle's roles and evidence separate from this display-only classification.
function pageById(id:string):RecordPage{
  const local=pressById.get(id);
  if(local)return local;
  const s=webById.get(id)!;
  const [publisher]=s.url.split('/');
  const person=(s.kind==='Профіль'&&!s.url.includes('/review/'))||/\/(?:authors?|people|profiles?|team)\//i.test(s.url);
  const file=/\.(?:pdf|txt|csv|xlsx?|json|docx?|png|jpe?g|webp|svg|zip)(?:[?#]|$)/i.test(s.url);
  return {...s,publisher,section:person?'people':file?'files':'sites',links:s.links??[]};
}
const fileName=(p:RecordPage)=>p.url.split('/').pop()!;
const portraits:Record<string,'editor'|'artist'>={'marta-v':'editor','marta-l':'artist'};
const actions:Record<string,string>={
  draft:'Звірити з наказом',poster:'Порівняти дві схеми',copy:'Порівняти з «Гомоном»',
  log:'Переглянути знімки',stamp:'Зіставити відбитки',
};

function avatar(p:RecordPage,withPortrait=true){
  if(withPortrait&&portraits[p.id])return `<span class="press-avatar">${portrait(portraits[p.id])}</span>`;
  const mark=p.section==='files'?fileName(p).split('.').pop()!.slice(0,4):p.section==='sites'?p.url[0].toUpperCase():p.title.split(' ').slice(0,2).map(s=>s[0]).join('');
  return `<span class="press-mark" data-kind="${p.section}">${esc(mark)}</span>`;
}
function entry(p:RecordPage,query=''){
  return `<button class="press-item" data-open="${p.id}">${avatar(p,false)}
    <span><small>${esc(p.url.split('/')[0])} · ${date(p.date)}</small><strong>${highlight(p.title,query)}</strong>
    <span>${esc(p.url)}</span><span class="press-extract">${snippet(p,query)}</span></span></button>`;
}

function listing(view:Extract<View,{area:string}>,recent:string[]){
  const query=view.query?.trim()||'';
  const history=view.area==='recent';
  if(!history&&!query)return `<div class="press-start">
    <span aria-hidden="true">${icon('search')}</span>
    <strong>З якої зачіпки почнемо?</strong>
    <p>Введи ім’я, назву каналу чи номер маршруту. Відкрий одну зі знайдених сторінок і пошукай у ній зачіпку для наступного запиту.</p>
    <small>Пошук на всіх навчальних сайтах. Звір місто, дату й автора публікації.</small>
  </div>`;
  const {results,error}=history?{results:recent.map(pageById),error:''}:findPages(webSources,query);
  if(error)return `<p role="alert">${esc(error)}</p>`;
  const found=results.map(s=>pageById(s.id)).filter(p=>history||view.area==='search'||view.area===p.section);
  const visible=found.slice(0,view.limit??pageSize);
  return `<div class="press-label" role="status">${history?'Переглянуті матеріали':'Знайдено'} · ${found.length}</div>
    ${found.length?`<div class="press-list">${visible.map(p=>entry(p,history?'':query)).join('')}</div>
      ${found.length>visible.length?`<button class="press-more" data-more="${visible.length+pageSize}">Показати ще · ${Math.min(pageSize,found.length-visible.length)}</button>`:''}`:
    `<p>${history?'Відкриті сторінки з’являться тут.':results.length?'В інших категоріях є збіги. Перемкнися на «Усе».':'Скороти фразу або прибери один фільтр.'}</p>`}`;
}

const word=/[\p{L}\d]+(?:[-’'][\p{L}\d]+)*/gu;
const skip=new Set(['коли','того','його','може','після','кожен','перед','зараз','вона','лише','який','вони','яких','між','час','хоча','було','якщо','тільки','саме','свій','вже']);
const normalize=(s:string)=>s.toLowerCase().replaceAll('’',"'");
function articleText(p:RecordPage){
  const rows=[...(p.rows??[]),...Object.entries(p.fields??{})];
  return [p.body,...rows.map(row=>row.join(' — '))].join('\n');
}
function terms(p:RecordPage){
  const tokens=(p.title+' '+articleText(p)).match(word)||[];
  return new Set(tokens.map(normalize).filter(w=>!skip.has(w)&&(w.length>=4||/\d/.test(w))));
}
function marked(text:string,shared:Set<string>){
  let cursor=0,html='';
  for(const match of text.matchAll(word)){
    if(!shared.has(normalize(match[0])))continue;
    html+=esc(text.slice(cursor,match.index))+`<mark>${esc(match[0])}</mark>`;
    cursor=match.index!+match[0].length;
  }
  return html+esc(text.slice(cursor));
}

export function comparison(ids:string[]){
  const pair=ids.map(pageById).sort((a,b)=>a.date.localeCompare(b.date));
  const other=pair[1]&&terms(pair[1]);
  const shared=new Set(other?[...terms(pair[0])].filter(w=>other.has(w)):[]);
  const diff=pair.length===2?Math.round((Date.parse(pair[1].date)-Date.parse(pair[0].date))/86400000):0;
  return `<div class="press-label">Зіставлення · ${pair.length} / 2</div>
    <p>${pair.length<2?'На сторінці джерела натисни «До зіставлення». Додай два матеріали, щоб зіставити їх за датою та знайти однакові слова й коди.':
      `Різниця в датах · ${diff} дн.　Збігів у тексті · ${shared.size}. Перевір, чи збігаються також роль, місце роботи й номер випуску.`}</p>
    <div class="press-list">${pair.map(p=>`<div class="press-pair">
      <div class="press-byline">${avatar(p)}<b>${esc(p.publisher)}</b><time>${date(p.date)}</time></div>
      <h3>${marked(p.title,shared)}</h3><small>${esc(p.url)}</small>
      ${['attachment','base'].includes(p.id)?routeSvg(p.id==='attachment'):''}
      <p>${marked(articleText(p),shared)}</p>
      <div class="press-tools"><button data-open="${p.id}">Відкрити</button><button data-drop="${p.id}">Прибрати</button></div></div>`).join('')}
    </div>`;
}

export function pressCopy(id:string){
  const p=pageById(id);
  const image=p.id==='attachment'||p.id==='base';
  return `<div class="site-copy">
      <div class="press-byline">${avatar(p)}<b>${esc(p.publisher)}</b><time>${date(p.date)}</time></div>
      <h3>${esc(p.title)}</h3><p class="press-body">${esc(articleText(p))}</p>
      ${image?`<div class="press-visual">${routeSvg(p.id==='attachment')}</div>`:''}
      <div class="press-list">${p.links.filter(id=>webById.has(id)).map(id=>entry(pageById(id))).join('')}</div></div>`;
}

function reader(p:RecordPage,b:Board){
  const action=actions[p.id];
  const image=p.id==='attachment'||p.id==='base';
  const ready=canPlay(b.pins,p.id);
  return `<div class="press-article local-site" data-kind="${p.section}">
      ${siteReader(p)}
      <div class="article-actions">
      ${image?`<button data-properties="${p.id}">${icon('file')} Властивості · ${fileName(p)}</button><div data-meta></div>`:''}
      <div class="press-tools">
        ${action&&ready?`<button class="primary" data-examine="${p.id}">${action} ${icon('arrow')}</button>`:''}
        ${b.pins.includes(p.id)?'<b>✓ На дошці</b>':action&&!ready?`<small>Для звірки спершу виконай «${missions[missions[p.id].needs!].title}».</small>`:''}
        ${b.compare?.includes(p.id)?'<button data-area="compare">✓ У зіставленні</button>':`<button data-add="${p.id}">До зіставлення</button>`}
        <button data-clip="${p.id}" title="Виділи фразу в тексті або збережи посилання">${icon('note')} У записник</button>
      </div><div class="press-saved" role="status"></div>
    </div></div>`;
}

// Inspect the embedded metadata on the same image as in the exported folder.
export function showMetadata(root:HTMLElement){
  const meta=root.querySelector<HTMLElement>('[data-properties]')?.dataset.properties==='attachment'
    ?printMeta:{creator:'Обрій',issued:'2026-09-02',source:''};
  const source=pages.find(p=>p.url===meta.source);
  root.querySelector('[data-meta]')!.innerHTML=`<div class="press-info"><span>Виробник <b>${esc(meta.creator)}</b></span>
    <span>Дата <b>${date(meta.issued)}</b></span>
    ${source?`<button data-open="${source.id}">Джерело · ${source.url} ↗</button>`:'Джерело не вказано'}</div>
    <small>Ці поля можна змінити. Звір зображення з незалежною копією.</small>`;
}

export function browser(b:Board,view:View,recent:string[],back:boolean,next:boolean){
  const query=view.query||'';
  return `<form class="press-search">
    <button type="button" data-step="-1" aria-label="Назад" ${back?'':'disabled'}>${icon('back')}</button>
    <button type="button" data-step="1" aria-label="Вперед" ${next?'':'disabled'}>${icon('arrow')}</button>
    <button type="button" class="press-brand" data-home aria-label="Слід · новий пошук" title="Новий пошук">Слід</button>
    <input type="search" id="press-q" aria-label="Пошук на всіх навчальних сайтах" placeholder="Фраза, ім’я, вебадреса або код" maxlength="160" value="${esc(query)}" autocomplete="off">
    <button class="primary" aria-label="Шукати">${icon('search')}</button></form>
    <div class="press-tabs">${Object.entries(tabs).map(([key,label])=>`<button data-area="${key}" aria-pressed="${'area' in view&&view.area===key}">${label}${key==='compare'?' · '+(b.compare?.length||0):''}</button>`).join('')}
      <button data-disk>${icon('file')} У Провіднику</button></div>
    <div class="disk-result" role="status"></div>
    <details class="press-guide"><summary>Як уточнити пошук?</summary>
      <p>Візьми точну фразу в лапки. Додай домен або тип файлу, звузь діапазон дат чи виключи слово. Натисни приклад і зміни його.</p>
      ${['"Марта Коваль"','site:homin.example','filetype:svg','Т7 before:2026-09-10','Т7 -радіо'].map(q=>`<button data-sample="${esc(q)}">${esc(q)}</button>`).join('')}
    </details>
    ${'page' in view?reader(pageById(view.page),b):view.area==='compare'?comparison(b.compare||[]):listing(view,recent)}`;
}
