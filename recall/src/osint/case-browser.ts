import {date,esc,icon} from './ui';
import {directories,files,localSearch,pageById,pages,people,type RecordPage} from './press';
import {portrait} from './portraits';
import {routeSvg} from './route-art';
import {canPlay,missions} from './missions';
import type {Board} from './board';

const tabs={sites:'Сайти',people:'Люди',files:'Файли',recent:'Історія',compare:'Зіставити'};
export type View={area:keyof typeof tabs|'search';query?:string}|{page:string};
const fileName=(p:RecordPage)=>p.url.split('/').pop()!;
const portraits:Record<string,'editor'|'artist'>={'marta-v':'editor','marta-l':'artist'};
const actions:Record<string,string>={
  draft:'Звірити з наказом',poster:'Порівняти дві схеми',copy:'Порівняти з «Гомоном»',
  log:'Переглянути знімки',stamp:'Зіставити відбитки',
};

function avatar(p:RecordPage){
  if(portraits[p.id])return `<span class="press-avatar">${portrait(portraits[p.id])}</span>`;
  const mark=p.section==='files'?fileName(p).split('.').pop():p.section==='sites'?p.publisher.slice(0,1):p.title.split(' ').map(s=>s[0]).join('');
  return `<span class="press-mark" data-kind="${p.section}">${mark}</span>`;
}
function entry(p:RecordPage){
  return `<button class="press-item" data-open="${p.id}">${avatar(p)}
    <span><small>${p.publisher} · ${date(p.date)}</small><strong>${p.title}</strong>
    <span>${p.section==='people'?p.body.split('.')[0]:p.url}</span></span></button>`;
}

function listing(view:Extract<View,{area:string}>,recent:string[]){
  const search=view.area==='search';
  const {results,error}=search?localSearch(view.query||''):{results:[],error:''};
  const found=search?results.map(d=>pageById(d.id)):view.area==='sites'?directories:view.area==='people'?people:
    view.area==='files'?files:recent.map(pageById);
  const label=({compare:'Зіставити',search:'Результати пошуку',sites:'Збережені сайти й канали',files:'Файли з публікацій',people:'Публічні профілі',recent:'Переглянуті матеріали'})[view.area];
  return `<div class="press-label">${label} · ${found.length}</div>
    ${error?`<p role="alert">${esc(error)}</p>`:found.length?`<div class="press-list">${found.map(entry).join('')}</div>`:
    `<p>${search?'Збігів немає. Скороти фразу або прибери один фільтр.':'Відкрий сторінку з теки, щоб вона з’явилася тут.'}</p>`}`;
}

const word=/[\p{L}\d]+(?:[-’'][\p{L}\d]+)*/gu;
const skip=new Set(['коли','того','його','може','після','кожен','перед','зараз','вона','лише','який','вони','яких','між','час','хоча','було','якщо','тільки','саме','свій','вже']);
const normalize=(s:string)=>s.toLowerCase().replaceAll('’',"'");
function terms(p:RecordPage){
  const tokens=(p.title+' '+p.body).match(word)||[];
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
      <div class="press-byline">${avatar(p)}<b>${p.publisher}</b><time>${date(p.date)}</time></div>
      <h3>${marked(p.title,shared)}</h3><small>${p.url}</small>
      ${['attachment','base'].includes(p.id)?routeSvg(p.id==='attachment'):''}
      <p>${marked(p.body,shared)}</p>
      <div class="press-tools"><button data-open="${p.id}">Відкрити</button><button data-drop="${p.id}">Прибрати</button></div></div>`).join('')}
    </div>`;
}

function reader(p:RecordPage,b:Board){
  const action=actions[p.id];
  const image=p.id==='attachment'||p.id==='base';
  const ready=canPlay(b.pins,p.id);
  return `<div class="press-address">${p.url}</div>
    <div class="press-article" data-kind="${p.section}">
      <div class="press-byline">${avatar(p)}<b>${p.publisher}</b><time>${date(p.date)}</time></div>
      <h3>${p.title}</h3><p class="press-body">${p.body}</p>
      ${image?`<div class="press-visual">${routeSvg(p.id==='attachment')}</div>
        <button data-properties>${icon('file')} Властивості · ${fileName(p)}</button><div data-meta></div>`:''}
      <div class="press-tools">
        ${action&&ready?`<button class="primary" data-examine="${p.id}">${action} ${icon('arrow')}</button>`:''}
        ${b.pins.includes(p.id)?'<b>✓ На дошці</b>':action&&!ready?`<small>Для звірки спершу виконай «${missions[missions[p.id].needs!].title}».</small>`:''}
        ${b.compare?.includes(p.id)?'<button data-area="compare">✓ У зіставленні</button>':`<button data-add="${p.id}">До зіставлення</button>`}
        <button data-clip="${p.id}" title="Виділи фразу в тексті або збережи посилання">${icon('note')} У записник</button>
      </div><div class="press-saved" role="status"></div>
    </div><div class="press-label">Посилання на сторінці</div><div class="press-list">${p.links.map(id=>entry(pageById(id))).join('')}</div>`;
}

// Inspect the embedded metadata on the same image as in the exported folder.
export function showMetadata(root:HTMLElement){
  const meta=JSON.parse(root.querySelector('.press-visual metadata')!.textContent!);
  const source=pages.find(p=>p.url===meta.source);
  root.querySelector('[data-meta]')!.innerHTML=`<div class="press-info"><span>Виробник <b>${esc(meta.creator)}</b></span>
    <span>Дата <b>${date(meta.issued)}</b></span>
    ${source?`<button data-open="${source.id}">Джерело · ${source.url} ↗</button>`:'Джерело не вказано'}</div>
    <small>Ці поля можна змінити. Звір зображення з незалежною копією.</small>`;
}

export function browser(b:Board,view:View,recent:string[],back:boolean,next:boolean){
  const query='area' in view?view.query||'':'';
  return `<form class="press-search">
    <button type="button" data-step="-1" aria-label="Назад" ${back?'':'disabled'}>${icon('back')}</button>
    <button type="button" data-step="1" aria-label="Вперед" ${next?'':'disabled'}>${icon('arrow')}</button>
    <input id="press-q" aria-label="Шукати в усій теці" placeholder="Фраза, ім’я, вебадреса або код" maxlength="160" value="${esc(query)}" autocomplete="off">
    <button class="primary" aria-label="Шукати">${icon('search')}</button></form>
    <div class="press-tabs">${Object.entries(tabs).map(([key,label])=>`<button data-area="${key}" aria-pressed="${'area' in view&&view.area===key}">${label}${key==='compare'?' · '+(b.compare?.length||0):''}</button>`).join('')}
      <button data-disk>${icon('file')} У Провіднику</button></div>
    <div class="disk-result" role="status"></div>
    <details class="press-guide"><summary>Як уточнити пошук?</summary>
      <p>Пошук охоплює всі ${pages.length} матеріали. Візьми точну фразу в лапки. Додай домен, тип файлу або межу дати. Натисни приклад і зміни його.</p>
      ${['"Марта Коваль"','site:visnyk.example','filetype:svg','Т7 before:2026-09-10','Т7 -Маякк'].map(q=>`<button data-sample="${esc(q)}">${esc(q)}</button>`).join('')}
    </details>
    ${'page' in view?reader(pageById(view.page),b):view.area==='compare'?comparison(b.compare||[]):listing(view,recent)}`;
}
