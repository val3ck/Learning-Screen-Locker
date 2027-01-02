import './field-media.css';
import type {FieldTool} from './field-types';
import {illustrations,layerViews} from './illustrations';
import {esc} from './ui';

const two=(n:number)=>String(n).padStart(2,'0');
const sign=(n:number)=>(n>0?'+':'')+n;
const title=(n:number,t:string)=>`<div class="fm-label"><b>${two(n)}</b>${t}</div>`;
const shell=(host:HTMLElement,html:string)=>{
  host.innerHTML=`<div class="fm-lab">${html}</div>`;
  return <T extends HTMLElement=HTMLElement>(s:string)=>host.querySelector<T>(s)!;
};

// Inspect the two versions separately. Only a complete pair of EXIF tags can be converted.
const metadata:FieldTool={
  name:'Інспектор EXIF / IPTC',
  brief:'До новини про роботу табло Т7 14 вересня додали фото P-09. Чи зняли його того дня? Зістав час зйомки в оригіналі із записом фотослужби та перевір, коли зберегли копію.',
  guide:'Відкрий обидві версії. В оригіналі познач два поля камери для перерахунку в UTC. За ідентифікатором кадру вибери рядок архіву та перевір різницю в хвилинах.',
  hint:'У мініатюрі є лише час зміни файлу. Шукай два поля зі словом Original. Журнал ведуть за UTC, тому відніми зсув від годинника камери.',
  lesson:'У переглядачі метаданих порівнюй DateTimeOriginal та OffsetTimeOriginal із журналом з іншого джерела. Підпис IPTC і час експорту можна змінити окремо від зображення.',
  mount(host,day,win,miss){
    const get=(key:string)=>day.sources.find(s=>s.id==='d9-'+key)!;
    const {id,EXIF,IPTC}=JSON.parse(get('original').raw!) as {id:string;EXIF:Record<string,string>;IPTC:Record<string,string>};
    const log=get('log').rows!;
    const $=shell(host,`<div class="fm-duo">
      <div>${title(1,'Порівняй файли')}<div class="fm-preview">${illustrations['d9-original']}</div>
        <div class="fm-row"><button data-photo="thumb">Мініатюра</button><button data-photo="original">Оригінал</button></div>
        <div class="fm-caption" data-caption></div>
      </div>
      <div>${title(2,'Час і зсув камери')}<div data-tags></div><div class="fm-read" role="status" data-utc></div></div>
    </div>
    ${title(3,'Журнал прийому · архів у UTC')}<div class="fm-logs">${log.map(([key,t],i)=>`<button data-receipt="${i}" aria-pressed="false"><b>${key}</b>${t}</button>`).join('')}</div>
    <div class="fm-row"><label>Від зйомки до архіву, хв <input data-minutes type="number" min="0" max="1440" step="1"></label><button class="primary" data-pair>Зв’язати записи</button></div>`);
    const values=new Set<string>();
    let receipt=-1;
    const captured=Date.parse(EXIF.DateTimeOriginal.replace(/^(\d{4}):(\d{2}):(\d{2}) /,'$1-$2-$3T')+EXIF.OffsetTimeOriginal);
    const valid=()=>values.has('DateTimeOriginal')&&values.has('OffsetTimeOriginal');
    function calc(){
      $('[data-utc]').textContent=valid()?new Date(captured).toISOString().slice(0,16).replace('T',' ')+' UTC':'До розрахунку · '+values.size+' / 2';
    }
    function open(original:boolean){
      const label=original?'original':'thumb';
      for(const btn of host.querySelectorAll<HTMLButtonElement>('[data-photo]'))btn.setAttribute('aria-pressed',String(btn.dataset.photo===label));
      $('[data-caption]').textContent=original?'P-09 · '+IPTC.Caption:'P-09 · '+get('export').body;
      $('.fm-preview').classList.toggle('fm-thumb',!original);
      const tags=original?[...Object.entries(EXIF),...Object.entries(IPTC)]:get('export').rows!;
      $('[data-tags]').innerHTML=tags.map(([key,value],i)=>`<button class="fm-tag" data-tag="${key}" aria-pressed="${original&&values.has(key)}">
        <span>${original?(i<Object.keys(EXIF).length?'EXIF':'IPTC'):'ЕКСПОРТ'} · ${key}</span><b>${esc(value)}</b></button>`).join('');
      for(const b of host.querySelectorAll<HTMLButtonElement>('[data-tag]'))b.onclick=()=>{
        const key=b.dataset.tag!;
        if(!original)return miss('Дані мініатюри описують експорт. Перевір, що збереглося в оригіналі.');
        if(!['DateTimeOriginal','OffsetTimeOriginal'].includes(key))return miss('Це поле корисне для опису кадру. Для UTC потрібен час камери та його зміщення.');
        miss('');
        if(values.has(key))values.delete(key);else values.add(key);
        b.setAttribute('aria-pressed',String(values.has(key)));
        calc();
      };
      calc();
    }
    $('[data-photo=thumb]').onclick=()=>open(false);
    $('[data-photo=original]').onclick=()=>{miss('');open(true);};
    open(false);
    for(const b of host.querySelectorAll<HTMLButtonElement>('[data-receipt]'))b.onclick=()=>{
      receipt=Number(b.dataset.receipt);
      host.querySelectorAll('[data-receipt]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    };
    $('[data-pair]').onclick=()=>{
      if(!valid())return miss('Оригінал містить два часові поля. Познач їх, щоб звірити годинники.');
      if(log[receipt]?.[0]!==id)return miss('Звір код кадру із журналом. Схожий номер належить іншому знімку.');
      const [,d,m,y,time]=log[receipt][1].match(/(\d+)\.(\d+)\.(\d+) · (\d+:\d+) UTC/)!;
      const elapsed=(Date.parse(y+'-'+m+'-'+d+'T'+time+'Z')-captured)/60000;
      if($<HTMLInputElement>('[data-minutes]').valueAsNumber!==elapsed)return miss('Порівняй час прийому з перерахованим UTC. Шукай різницю в хвилинах.');
      win();
    };
  },
};

const panorama:FieldTool={
  name:'Візуальний пошук за орієнтирами',
  brief:'У редакції сперечаються, на якій із трьох зупинок зробили фото P-09. Щоб підписати кадр правильно, знайди на карті місце з таким самим розташуванням води й труб. Звір код на опорі з фототекою.',
  guide:'Об’єктив дивиться на північ. Постав мітки на трубах, воді та табличці опори. Натисни сектор карти, зістав орієнтири й введи код із таблички в пошук фототеки.',
  hint:'Вода праворуч від павільйону означає схід. Порахуй труби ліворуч. Збільш табличку на правій опорі й скопіюй її код.',
  lesson:'Починай із геометрії місця. За однакової орієнтації зістав боки світу, число споруд і повтори перевірку за окремим написом.',
  mount(host,day,win,miss){
    const regions=[
      ['Труби',4,12,15,39,'9 38 122 89'],
      ['Вода',81,55,18,42,'443 171 157 113'],
      ['Табличка',50,53,12,15,'294 163 84 58'],
    ] as const;
    const records=['pier','beacon','park'].map(key=>day.sources.find(s=>s.id==='d10-'+key)!);
    const photo=illustrations['d10-photo'];
    const $=shell(host,`<div class="fm-duo">
      <div>${title(1,'Познач три орієнтири')}
        <div class="fm-picture">${photo}${regions.map(([name,x,y,w,h],i)=>`<button data-spot="${i}" aria-label="${name}" aria-pressed="false" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><span>+</span></button>`).join('')}</div>
        <div class="fm-loupe"><div data-detail></div><div data-detail-text role="status">Натисни + на кадрі, щоб збільшити фрагмент.</div></div>
      </div>
      <div>${title(2,'Приклади кадр до карти')}
        <div class="fm-picture">${illustrations['d10-map']}${records.map((_,i)=>`<button data-site="${i+1}" aria-label="Сектор ${i+1}" aria-pressed="false" style="left:${(14+i*196)/6}%;"></button>`).join('')}</div>
        <div class="fm-read" data-sector role="status">Який сектор підходить? Натисни його на карті.</div>
      </div>
    </div>
    ${title(3,'Звір код у міській фототеці')}
    <div class="fm-row"><input data-mark type="search" aria-label="Код опори" maxlength="12" placeholder="Код на опорі"><button class="primary" data-confirm>Зіставити</button></div>
    <div data-library class="fm-caption" role="status"></div>`);
    const visited=new Set<number>();
    let selected=0;
    for(const b of host.querySelectorAll<HTMLButtonElement>('[data-spot]'))b.onclick=()=>{
      const i=Number(b.dataset.spot);
      visited.add(i);
      b.setAttribute('aria-pressed','true');
      b.querySelector('span')!.textContent='✓';
      $('[data-detail]').innerHTML=photo.replace(/viewBox="[^"]+"/,`viewBox="${regions[i][5]}"`);
      $('[data-detail-text]').textContent=regions[i][0]+' · оглянуто '+visited.size+' / 3';
    };
    const mapNotes=['Вода на заході · дві труби на сході','Вода на сході · дві труби на заході','Вода на сході · одна труба на заході'];
    for(const b of host.querySelectorAll<HTMLButtonElement>('[data-site]'))b.onclick=()=>{
      selected=Number(b.dataset.site);
      host.querySelectorAll('[data-site]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
      $('[data-sector]').textContent=mapNotes[selected-1];
    };
    const input=$<HTMLInputElement>('[data-mark]');
    const normalize=(text:string)=>text.toUpperCase().replace(/M/g,'М').replace(/[-‐–—\s]/g,'');
    const matches=()=>records.filter(s=>normalize(s.body.match(/М-\d+/)![0])===normalize(input.value));
    input.oninput=()=>{
      const record=matches()[0];
      $('[data-library]').textContent=record?record.title+'. '+record.body:'Збігів немає. Введи повний код, наприклад М-00.';
    };
    $('[data-confirm]').onclick=()=>{
      if(visited.size!==3)return miss('Збільш усі три ділянки кадру. Зістав кількість труб і бік каналу.');
      if(!selected)return miss('Познач сектор на карті Лиманська.');
      if(selected===1)return miss('У цьому секторі канал на заході. При погляді на північ де має бути вода?');
      if(selected===3)return miss('Вода з потрібного боку. Зістав кількість труб за павільйоном.');
      if(matches()[0]!==records[selected-1])return miss('Уточни код на опорі. Запис фототеки має підтвердити вибраний сектор.');
      win();
    };
  },
};

const layers:FieldTool={
  name:'Шторка шарів і сонячний компас',
  brief:'Підрядник каже, що навіс над автоматом поставили вранці 8 вересня. Між якими знімками він з’явився? Порівняй шари карти й за тінню перевір, о котрій могли зробити контрольний кадр 10 вересня.',
  guide:'Пересунь шторку праворуч і ліворуч від автомата. Познач нову споруду на пізньому шарі. На компасі обертай сонце, доки тінь моделі не збіжиться із заміром.',
  hint:'Порівняй ділянку праворуч від блакитного даху. Тінь від опори лежить на північному сході. Промінь на сонце має дивитися у протилежний бік.',
  lesson:'Історичні шари звужують час появи об’єкта до інтервалу між знімками. Компас визначає можливе вікно зйомки за місцевою таблицею. Точного дня монтажу ці дані не дають.',
  mount(host,day,win,miss){
    const windows=day.sources.find(s=>s.id==='d11-sun')!.rows!;
    const dirs=['північ','північний схід','схід','південний схід','південь','південний захід','захід','північний захід'];
    const $=shell(host,`<div class="fm-duo">
      <div>${title(1,'Зміна біля автомата')}
        <div class="fm-dates"><span>06.09 · 08:00</span><span>10.09 · 18:00</span></div>
        <div class="fm-layers" data-layers>
          ${layerViews[1]}<div data-curtain>${layerViews[0]}</div><i data-divider></i>
          <button data-object="roof" aria-label="Дах павільйону"></button>
          <button data-object="cover" aria-label="Ділянка біля автомата"></button>
        </div>
        <input data-swipe type="range" min="0" max="100" value="50" aria-label="Межа двох знімків">
        <div class="fm-caption" data-change role="status">Потягни шторку за обидва дахи.</div>
      </div>
      <div>${title(2,'Тінь на контрольному кадрі')}
        <div class="fm-shadow">${illustrations['d11-shadow']}
          <svg aria-hidden="true" viewBox="0 0 600 250"><g data-needle>
            <path d="M259 192V-4" stroke="#fefdfa" stroke-width="5" stroke-dasharray="9 5"/>
            <path d="M259 192V228" stroke="#be6516" stroke-width="6"/><circle cx="259" cy="228" r="13" fill="#f9c45f" stroke="#af600d" stroke-width="3"/>
          </g></svg>
        </div>
        <div class="fm-clock"><svg viewBox="0 0 136 136" aria-hidden="true">
          <circle cx="68" cy="68" r="62" fill="#edf1e7" stroke="#749080"/>
          <path d="M68 15V121M15 68H121M31 31L105 105M31 105L105 31" stroke="#b6c8b6" stroke-dasharray="3 3"/>
          <text x="68" y="16">Пн</text><text x="68" y="128">Пд</text><text x="15" y="72">Зх</text><text x="121" y="72">Сх</text>
          <g data-sun><path d="M68 68V107" stroke="#355a52" stroke-width="7" stroke-linecap="round"/>
            <circle cx="68" cy="29" r="9" fill="#ffc35d" stroke="#ae570c" stroke-width="2"/>
            <circle cx="68" cy="68" r="5" fill="#132f2e"/></g>
        </svg><div>${windows.map(([t,label])=>`<div data-window="${label}"><b>${t}</b> · ${label}</div>`).join('')}</div></div>
        <input data-bearing aria-label="Азимут сонця" type="range" min="0" max="315" step="45" value="180">
        <div data-time class="fm-read" role="status"></div>
      </div>
    </div>
    <button class="primary" data-sync>Звірити шари й час</button>`);
    let sawOld=false,sawNew=false,pinned=false;
    const swipe=$<HTMLInputElement>('[data-swipe]');
    const showShift=()=>{
      const split=swipe.valueAsNumber;
      $('[data-curtain]').style.clipPath='inset(0 '+(100-split)+'% 0 0)';
      $('[data-divider]').style.left=split+'%';
      if(split>=75)sawOld=true;
      if(split<=64)sawNew=true;
      $('[data-change]').textContent=pinned?'✓ Навіс з’явився між двома знімками.':
        !sawOld?'Посунь шторку вправо, щоб побачити ранній шар.':
        split>64?'Поверни шторку ліворуч, щоб відкрити знімок 10 вересня.':'Натисни на нову споруду біля автомата.';
    };
    swipe.oninput=showShift;showShift();
    $('[data-layers]').onclick=e=>{
      const b=(e.target as Element).closest<HTMLElement>('[data-object]');
      if(!sawOld||!sawNew)return miss('Відкрий по черзі обидва шари біля автомата.');
      if(swipe.valueAsNumber>64)return miss('Зсунь шторку ліворуч. Потрібна споруда з пізнішого кадру.');
      if(b?.dataset.object!=='cover')return miss('Блакитний дах є на обох знімках. Шукай, що з’явилося на місці жовтих конусів.');
      miss('');pinned=true;b.setAttribute('aria-pressed','true');showShift();
    };
    const bearing=$<HTMLInputElement>('[data-bearing]');
    const rotate=()=>{
      const angle=bearing.valueAsNumber;
      const dir=dirs[angle/45],shadow=dirs[(angle/45+4)%8];
      $('[data-needle]').setAttribute('transform',`rotate(${angle-180} 259 192)`);
      $('[data-sun]').setAttribute('transform',`rotate(${angle} 68 68)`);
      $('[data-time]').textContent=angle+'° · Сонце — '+dir+' · тінь — '+shadow;
      host.querySelectorAll<HTMLElement>('[data-window]').forEach(w=>w.classList.toggle('fm-current',w.dataset.window===dir));
    };
    bearing.oninput=rotate;rotate();
    $('[data-sync]').onclick=()=>{
      if(!pinned)return miss('Спочатку знайди й познач зміну на карті.');
      if(bearing.valueAsNumber!==225)return miss('Біла пунктирна лінія показує тінь моделі. Наклади її на темну смугу від основи опори.');
      win();
    };
  },
};

type Release={hour:number;version:string};
const rhythm:FieldTool={
  name:'Синхронізатор публікацій',
  brief:'Два з трьох каналів розкладу мають однакову назву. Яким двом каналам можна довіряти щодо останніх оновлень? Зістав час і коди обох публікацій у кожному каналі з журналом випусків.',
  guide:'Обери канал, вирівняй його годинник із журналом UTC та зістав обидва коди збірок. Закріпи збіг. Перемкнися на інший канал і повтори перевірку.',
  hint:'Канал A уже працює в UTC. Для інших відніми від місцевого часу годину журналу. У каналі з таким самим ніком перевір другу версію.',
  lesson:'Однаковий нік і синхронні піки слабші за повторний збіг часу та кодів випусків. Спільне джерело оновлень не доводить спільного власника.',
  mount(host,day,win,miss){
    const releaseLog:Release[]=day.sources.find(s=>s.id==='d12-build')!.rows!.map(([time,text])=>({
      hour:Number(time.slice(0,2)),version:text.split(' · ').slice(1).join(' '),
    }));
    const channels=['a','b','c'].map(key=>{
      const p=day.sources.find(s=>s.id==='d12-'+key)!;
      const posts:Release[]=Array.from(p.body.matchAll(/(\d+):00(?: UTC)? — [^.]*?(R\d+ [a-z0-9]+)/g),m=>({hour:+m[1],version:m[2]}));
      return {key,title:p.title,body:p.body,posts,offset:0,utc:p.body.includes(' UTC')};
    });
    const $=shell(host,`${title(1,'Потоки повідомлень')}
      <div class="fm-row">${channels.map(c=>`<button data-channel="${c.key}">${c.title}</button>`).join('')}</div>
      <div data-posts class="fm-caption"></div>
      ${title(2,'Зіставлення з журналом · UTC')}
      <div class="fm-series">
        <div class="fm-scale">${[0,4,8,12,16,20].map(h=>`<span style="left:${h/24*100}%">${two(h)}</span>`).join('')}</div>
        <div data-master></div><div data-bot></div>
      </div>
      <div class="fm-offset"><b data-zone></b><input type="range" data-shift min="-6" max="6" value="0" step="1" aria-label="Зсув годинника каналу відносно UTC"></div>
      <div class="fm-pairs"></div>
      <div class="fm-row"><button data-track class="primary">Закріпити збіг</button><span data-kept role="status"></span></div>`);
    const shift=$<HTMLInputElement>('[data-shift]'),pinned=new Set<string>();
    let current=channels[0];
    function line(events:Release[],label:string){
      return `<div class="fm-line"><b>${label}</b>${events.map(v=>`<i title="${two(v.hour)}:00 · ${v.version}" style="left:${v.hour/24*100}%"></i>`).join('')}</div>`;
    }
    $('[data-master]').innerHTML=line(releaseLog,'Журнал');
    const adjusted=()=>current.posts.map(p=>({...p,hour:(p.hour-current.offset+24)%24}));
    function update(){
      host.querySelectorAll<HTMLButtonElement>('[data-channel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.channel===current.key)));
      $('[data-posts]').textContent=current.body;
      shift.disabled=current.utc||pinned.has(current.key);shift.value=String(current.offset);
      $('[data-zone]').textContent=current.utc?'UTC · за журналом':'UTC'+sign(current.offset)+' год';
      const posts=adjusted();
      $('[data-bot]').innerHTML=line(posts,'Канал '+current.key.toUpperCase());
      $('.fm-pairs').innerHTML=releaseLog.map((r,i)=>{
        const post=posts[i];
        const state=post.version!==r.version?'Інший випуск':post.hour!==r.hour?'Зсув часу':'✓ Збіг';
        return `<div class="fm-read"><span>Журнал　${two(r.hour)}:00 · ${r.version}</span>
          <span>Канал　${two(post.hour)}:00 · ${post.version}</span><strong>${state}</strong></div>`;
      }).join('');
      $('[data-kept]').textContent='Збіги · '+pinned.size+' / 2　'+[...pinned].join(' · ').toUpperCase();
      ($('[data-track]') as HTMLButtonElement).disabled=pinned.has(current.key);
    }
    host.querySelectorAll<HTMLButtonElement>('[data-channel]').forEach((b,i)=>b.onclick=()=>{miss('');current=channels[i];update();});
    shift.oninput=()=>{current.offset=shift.valueAsNumber;update();};
    $('[data-track]').onclick=()=>{
      const posts=adjusted();
      if(posts.some((p,i)=>releaseLog[i].version!==p.version))return miss('Із двох випусків збігається лише один. Зміна часового поясу не виправить код другої версії.');
      if(posts.some((p,i)=>releaseLog[i].hour!==p.hour))return miss('Зістав обидві мітки. Відніми від часу каналу час тієї самої події в журналі.');
      miss('');pinned.add(current.key);update();
      if(pinned.size===2)win();
    };
    update();
  },
};

export const mediaTools:Record<number,FieldTool>={9:metadata,10:panorama,11:layers,12:rhythm};
