import './field-inventory.css';
import type {FieldTool} from './field-types';
import type {Day,Source} from './types';
import {esc,date} from './ui';

const source=(d:Day,name:string)=>d.sources.find(s=>s.id===`d${d.id}-${name}`)!;
const field=(s:Source,key:string)=>s.rows!.find(([k])=>k===key)?.[1]||'';
const active=(yes:boolean)=>`aria-pressed="${yes}"`;

// Use the same inert records as the reading room. Never insert archived markup as HTML.
function workspace(host:HTMLElement,action:(a:DOMStringMap)=>void){
  host.innerHTML='<div class="lm-desk"></div>';
  const desk=host.firstElementChild as HTMLDivElement;
  desk.onclick=e=>{
    const button=(e.target as Element).closest('button');
    if(button&&desk.contains(button)&&!button.disabled)action(button.dataset);
  };
  return desk;
}

const archive:FieldTool={
  name:'Вебархів · прихований рядок',
  brief:'Зі сторінки «Табло» зникла назва постачальника. Чи є підстави писати, що співпрацю припинили? Знайди назву в старій копії, згадку в коді нової та чинне посилання на каталог.',
  guide:'Вибери копії однієї адреси. У режимі «Сторінка» видно текст для читачів. У режимі «Код» коментарі взято в <!-- … -->, а адреса посилання записана у href. Натискай рядки, щоб закріпити знахідки.',
  hint:'Ліворуч спробуй копію 2024 року. Праворуч переглянь код 2026 року. У коментарі ще згадують старий каталог.',
  lesson:'Ти порівняв видимий текст і код сторінки. Збережений коментар допоміг знайти старий слід. Щоб стверджувати, що угоду розірвали, потрібні інші докази.',
  mount(host,day,win,miss){
    const timeline=[...day.sources].sort((a,b)=>a.date.localeCompare(b.date));
    const selected=[timeline[0],timeline.at(-1)!], raw=[false,false];
    const pins=['','',''];
    const desk=workspace(host,a=>{
      const side=Number(a.side);
      if(a.snap){
        selected[side]=timeline[Number(a.snap)];
        if(side===0)pins[0]='';else pins[1]=pins[2]='';
      }else if(a.view)raw[side]=a.view==='code';
      else if(a.line){
        const current=selected[side];
        if(current.url!==source(day,'new').url)return miss('У цієї копії інший шлях. Звір адресу після домену.');
        if(selected[0].date>=selected[1].date)return miss('Ліва копія має бути старшою за праву.');
        const row=lines(side)[Number(a.line)];
        if(!side&&!raw[0]&&row.includes('Ліхтар'))pins[0]=row;
        else if(side&&raw[1]&&row.includes('<!--')&&row.includes('Ліхтар'))pins[1]=row;
        else if(side&&raw[1]&&row.includes('href=')&&current.id==='d5-new')pins[2]=row;
        else return miss(!side?'Вибери видимий абзац із назвою постачальника у старішій копії.':'У коді останньої копії потрібні два рядки. Шукай згадку назви в коментарі та активне посилання.');
      }
      miss('');
      render();
      if(pins.every(Boolean))win();
    });
    const lines=(i:number)=>raw[i]?selected[i].raw!.split('\n'):selected[i].raw!.replace(/<!--.*?-->/g,'').replace(/<[^>]+>/g,'').split('\n').filter(Boolean);
    function render(){
      desk.innerHTML=`<div class="lm-grid">${selected.map((s,i)=>`<div class="lm-sheet">
        <div class="lm-kicker">${i?'Нова копія':'Старіша копія'} · ${date(s.date)}</div>
        <div class="lm-strip">${timeline.map((v,j)=>`<button data-side="${i}" data-snap="${j}" ${active(v===s)}>${v.date.slice(0,4)}</button>`).join('')}</div>
        <div class="lm-address">${esc(s.url)}</div>
        <div class="lm-strip"><button data-side="${i}" data-view="text" ${active(!raw[i])}>Сторінка</button><button data-side="${i}" data-view="code" ${active(raw[i])}>Код</button></div>
        <div class="${raw[i]?'lm-code':'lm-reader'}">${lines(i).map((line,j)=>`<button data-side="${i}" data-line="${j}" ${active(pins.includes(line))}><span>${j+1}</span>${esc(line)}</button>`).join('')}</div>
      </div>`).join('')}</div>
      <div class="lm-slots">${['Згадка у тексті','Коментар у коді','Нове посилання'].map((k,i)=>`<span class="${pins[i]?'lm-ok':''}">${pins[i]?'✓':'○'} ${k}</span>`).join('')}</div>`;
    }
    render();
  },
};

const transfer:FieldTool={
  name:'WHOIS і DNS · естафета адрес',
  brief:'Після зміни адреси каталогу пішла чутка, що «Обрій» продав домен. Зістав два витяги з реєстру. Познач, яке поле змінилося, і за знімком DNS простеж шлях від назви каталогу з акта до його адреси.',
  guide:'Порівняй два роки в копії WHOIS. У вересневому знімку DNS натискай записи послідовно. CNAME веде від псевдоніма до іншої назви. Запис A пов’язує її з адресою IPv4.',
  hint:'Реєстрант володіє доменом, реєстратор обслуговує його. У знімку за вересень почни з назви в акті й читай праву частину кожного запису.',
  lesson:'Власник за обома витягами той самий. Змінилися реєстратор і місце розміщення каталогу. Адреса з історичного знімка описує лише стан на дату збору.',
  mount(host,day,win,miss){
    const history=source(day,'history'),act=source(day,'act');
    const years=history.rows!.slice(0,2).map(([key],i)=>[key.split(' · ')[1],history.rows![i][1],history.rows![i+2][1]]);
    const start=act.body.match(/[\w.]+\.example/)![0];
    const chain=[start];
    let registry=false,current=source(day,'old');
    const desk=workspace(host,a=>{
      if(a.reg){
        const [,before,after]=years[Number(a.reg)];
        if(before===after)return miss('Тут обидва значення збігаються. Знайди пару з різними значеннями.');
        registry=true;
      }else if(a.zone){current=source(day,a.zone);chain.length=1;}
      else if(a.undo)chain.pop();
      else if(a.row){
        const [name,value]=current.rows![Number(a.row)];
        if(current.date!==act.date)return miss('Це застарілий знімок. Звір його дату з актом перенесення.');
        const [from,kind]=name.split(' ');
        if(from!==chain.at(-1))return miss('Цей рядок стосується іншої назви. Почни з останнього вузла блакитної лінії.');
        chain.push(value);
        if(kind==='A'&&!act.body.includes(value)){chain.pop();return miss('Адреса не збігається з актом.');}
      }
      miss('');render();
      if(registry&&chain.length===3)win();
    });
    function render(){
      desk.innerHTML=`<div class="lm-sheet"><div class="lm-kicker">Витяг WHOIS · знайди змінений рядок</div>
      <div class="lm-row"><strong>Поле</strong><b>2024</b><b>2026</b></div>
      ${years.map(([key,before,after],i)=>`<button class="lm-row" data-reg="${i}" ${active(registry&&before!==after)}><strong>${key}</strong><span>${before}</span><span>${after}</span></button>`).join('')}</div>
      <div class="lm-paper"><strong>${act.title} · ${date(act.date)}</strong><div>${act.body}</div></div>
      <div class="lm-strip"><b>Знімок DNS</b>${['old','zone'].map(id=>`<button data-zone="${id}" ${active(current===source(day,id))}>${date(source(day,id).date)}</button>`).join('')}</div>
      <div class="lm-wire">${[0,1,2].map(i=>`<span>${chain[i]||['','Ім’я','IPv4'][i]}</span>`).join(' → ')}
      ${chain.length>1?'<button data-undo="1" aria-label="Від’єднати останній вузол">↶</button>':''}</div>
      <div class="lm-records">${current.rows!.map(([key,value],i)=>{
        const [host,type]=key.split(' ');
        return `<button class="lm-row" data-row="${i}" ${active(chain.slice(1).includes(value))} ${chain.length===3?'disabled':''}><span>${host}</span><b>${type}</b><span>${value}</span></button>`;
      }).reverse().join('')}</div>`;
    }
    render();
  },
};

const certs:FieldTool={
  name:'Журнал CT · печатка каталогу',
  brief:'В аудиторському звіті могли переплутати старий архів із новим каталогом. Перевір, який сертифікат охоплює обидві назви із заявки, і підбери до нього інвентарну картку.',
  guide:'Виділи адреси в заявці. Імена із сертифіката містяться в полі SAN. Після звірки натисни поля видавця й серійного номера на записі CT. Приклади отриману печатку до картки з такою самою парою значень.',
  hint:'Обидва записи видав «Міський ЦС». Відрізнити їх допоможе серійний номер. Шукай точний збіг обох полів у картці.',
  lesson:'Збіг назв SAN зв’язує заявку із записом у журналі прозорості сертифікатів. Видавець і серійний номер пов’язують його з інвентарем. Сам журнал не підтверджує роботу служби сьогодні.',
  mount(host,day,win,miss){
    const request=source(day,'request');
    const names=request.body.match(/[\w.]+\.example/g)!;
    const chosen=new Set<string>();
    const keys=['Видавець','Серійний номер'];
    const stamp=new Map<string,string>();
    const docs=day.sources.filter(s=>s.kind==='CT');
    const namesMatch=(s:Source)=>names.every(name=>chosen.has(name)&&field(s,'SAN').split(', ').includes(name));
    let sealed:Source|undefined;
    const desk=workspace(host,a=>{
      if(a.name){
        if(chosen.has(a.name))chosen.delete(a.name);else chosen.add(a.name);
        stamp.clear();
      }else if(a.key&&a.doc){
        const s=source(day,a.doc);
        if(chosen.size!==names.length)return miss('Виділи у заявці обидві назви, щоб звірити їх із SAN.');
        if(!namesMatch(s))return miss('У цьому SAN немає всіх назв із заявки. Перевір інший запис.');
        if(stamp.has(a.key))stamp.delete(a.key);else stamp.set(a.key,field(s,a.key));
      }else if(a.apply){
        const card=source(day,a.apply);
        if(stamp.size!==2)return miss('Для печатки потрібно перенести два поля з одного запису CT.');
        const different=keys.find(key=>field(card,key)!==stamp.get(key));
        if(different)return miss(`Не збігається поле «${different}». Звір значення на печатці та в інвентарі.`);
        sealed=card;
      }
      miss('');render();
      if(sealed)win();
    });
    function render(){
      desk.innerHTML=`<div class="lm-paper"><b>${request.title} · ${date(request.date)}</b>
      <div>${request.body.replace(/[\w.]+\.example/g,name=>`<button data-name="${name}" ${active(chosen.has(name))}>${name}</button>`)}</div></div>
      <div class="lm-grid">${docs.map(doc=>`<div class="lm-sheet lm-cert">
        <div class="lm-kicker">${doc.title} · ${date(doc.date)}</div>
        <div class="lm-names"><b>SAN</b> ${field(doc,'SAN').split(', ').map(name=>`<span class="${chosen.has(name)?'lm-ok':''}">${name}</span>`).join(' ')}</div>
        ${keys.map(key=>`<button data-doc="${doc.id.slice(3)}" data-key="${key}" ${active(namesMatch(doc)&&stamp.has(key))}><small>${key}</small>${field(doc,key)}</button>`).join('')}
      </div>`).join('')}</div>
      <div class="lm-seal"><span>Печатка · ${stamp.size}/2</span>${keys.map(k=>`<strong>${stamp.get(k)||'…'}</strong>`).join(' / ')}</div>
      <div class="lm-grid">${['old','card'].map(id=>{
        const card=source(day,id);
        return `<button class="lm-ticket" data-apply="${id}" ${active(sealed===card)}>
          <small>${date(card.date)}</small><strong>${card.title}</strong>
          <span>${keys.map(k=>field(card,k)).join(' · ')}</span>
          <b>${sealed===card?'✓ Звірено':'Прикласти печатку'}</b></button>`;
      }).join('')}</div>`;
    }
    render();
  },
};

const toMinutes=(value:string)=>{
  const [h,m]=value.split(':').map(Number);
  return h*60+m;
};
const time=(minutes:number)=>[Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');

const ledger:FieldTool={
  name:'Звірка інвентарю · поверни час',
  brief:'Бригада звітує про оновлення табло, але в картці досі стара версія. Коли зробили цей запис — до робіт чи після? Знайди табло за паспортом і познач на шкалі час перевірки та час звіту бригади.',
  guide:'Обери в паспорті поля організації й продукту, щоб відсіяти чужі картки. Пересунь повзунок на час збору даних і зафіксуй мітку. Потім за журналом постав другу мітку на час завершення робіт.',
  hint:'Час експорту стосується файла. Знайди на картці поле «Час збору». Друга мітка відповідає повідомленню про встановлення редакції 3.',
  lesson:'Між знімком та звітом про встановлення минуло 40 хвилин. Картка фіксує попередню редакцію ще до робіт. Для незалежної перевірки потрібен новий знімок.',
  mount(host,day,win,miss){
    const plan=source(day,'plan'),log=source(day,'log');
    const filters=[['Організація','org'],['Продукт','product'],['Порт','port']];
    const chosen=new Set<string>();
    const records=day.sources.filter(s=>s.fields);
    const list=()=>records.filter(s=>filters.every(([key,col])=>!chosen.has(key)||field(s,col)===field(plan,key)));
    const points:number[]=[];
    let minutes=540;
    const desk=workspace(host,a=>{
      if(a.filter){
        if(chosen.has(a.filter))chosen.delete(a.filter);else chosen.add(a.filter);
        points.length=0;
      }else if(a.mark){
        const rows=list();
        if(rows.length!==1)return miss('Поки що збігаються кілька карток. Додай фільтр із паспорта.');
        if(!points.length&&minutes!==toMinutes(field(rows[0],'Час збору').split(' ')[1]))return miss('Перевір час збору на картці. Файл могли експортувати значно пізніше.');
        if(points.length&&minutes!==toMinutes(log.rows![1][0]))return miss('У журналі є і початок, і результат робіт. Потрібна мить, коли бригада відзвітувала про встановлення.');
        points.push(minutes);
      }
      miss('');render();
      if(points.length===2)win();
    });
    desk.oninput=e=>{
      const slider=e.target as HTMLInputElement;
      minutes=Number(slider.value);
      desk.querySelector('output')!.textContent=time(minutes);
    };
    function render(){
      const rows=list();
      desk.innerHTML=`<div class="lm-paper"><strong>${plan.title} · редакція ${field(plan,'Редакція')}</strong>
      <div>${plan.body}</div><div class="lm-strip">${filters.map(([key])=>`<button data-filter="${key}" ${active(chosen.has(key))}>${key} · ${field(plan,key)}</button>`).join('')}</div></div>
      <div class="lm-kicker">Експорт · 14.09.2026 · карток ${rows.length} з ${records.length}</div>
      <div class="lm-cards">${rows.map(card=>`<div class="lm-sheet">
        <strong>${card.title}</strong><div>${field(card,'org')} · ${field(card,'product')} · редакція ${field(card,'Редакція')}</div>
        <b>Час збору · ${field(card,'Час збору')}</b><small>${card.body}</small></div>`).join('')}</div>
      <div class="lm-log">${log.rows!.map(([t,msg])=>`<div><b>${t}</b> ${msg}</div>`).join('')}</div>
      <div class="lm-sheet"><div class="lm-kicker">Час Лиманська · крок 5 хв</div>
      <div class="lm-ticks">${['08:00','08:30','09:00','09:30','10:00'].map(t=>`<span>${t}</span>`).join('')}
      ${points.map(t=>`<i style="left:${(t-480)/1.2}%"></i>`).join('')}</div>
      <input type="range" aria-label="Час мітки" min="480" max="600" step="5" value="${minutes}">
      ${points.length===2?`<b>✓ ${time(points[0])} → ${time(points[1])} · ${points[1]-points[0]} хв</b>`:
        `<div class="lm-strip"><output>${time(minutes)}</output><button data-mark="1" class="primary">${points.length?'Позначити встановлення':'Позначити знімок'}</button>
        ${points.length?`<span>Знімок · ${time(points[0])}</span>`:''}</div>`}
      </div>`;
    }
    render();
  },
};

export const inventoryTools:Record<number,FieldTool>={5:archive,6:transfer,7:certs,8:ledger};
