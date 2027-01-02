import './field-editor.css';
import type {FieldTool} from './field-types';
import type {Day} from './types';
import {illustrations} from './illustrations';
import {date,esc} from './ui';

const get=(d:Day,id:string)=>d.sources.find(s=>s.id==='d'+d.id+'-'+id)!;
const stamp=(text:string)=>`<span class="ed-stamp">${esc(text)}</span>`;
const percent=(x:number)=>new Intl.NumberFormat('uk-UA',{maximumFractionDigits:3}).format(x)+'%';

const ownership:FieldTool={
  name:'Граф власності',
  brief:'За умовами закупівлі ЛМ-42 аудитор має бути незалежним від постачальника. Перевір частки на 11 липня. Чи володіла одна особа щонайменше 25% у кожній компанії через ланцюг власників?',
  guide:'Вибери витяг і натисни на власника. На гілках впиши прямі частки фонду зі схеми. Калькулятор перемножить ланки й покаже частку кожної компанії, яка належить цій особі.',
  hint:'Витяг має діяти 11 липня. Звір коди компаній. У поле під фондом введи частку фонду в компанії, без знака відсотка.',
  lesson:'Непряму частку рахують окремо для кожної гілки. Умови ЛМ-42 вимагають іншого аудитора. Збіг власників сам по собі не доводить зловживань.',
  mount(host,day,win,miss){
    const bid=get(day,'bid'),current=get(day,'owner'),past=get(day,'old');
    const docs=[past,current];
    host.innerHTML=`<div class="ed-case">
      <div class="ed-paper">${stamp('ЛМ-42')} ${esc(bid.body)}</div>
      <div class="ed-split">
        <section class="ed-paper ed-source">
          <b>Граф із тендерної теки</b>${illustrations['d13-graph']}
          <div class="ed-caption">Реєстр фонду · дата витягу</div>
          <div class="ed-row">${docs.map((s,i)=>`<button data-extract="${i}">${date(s.date)}</button>`).join('')}</div>
          <div data-extract-page></div>
        </section>
        <section class="ed-tree">
          <div class="ed-caption">Наскрізний розрахунок</div>
          <div class="ed-owner">Вибери власника у витягу</div>
          <div class="ed-trunk">↓</div>
          <div class="ed-node">Хвиля · H-7</div>
          <div class="ed-fork"></div>
          <div class="ed-branches">${['Ліхтар · L-01','Контур · K-02'].map((label,i)=>`
            <div><label>Частка H-7<span><input type="number" min="0" max="100" step="any" inputmode="decimal" aria-label="Частка фонду у ${label}" data-share="${i}"> %</span></label>
            <b>${label}</b><output>—</output><div class="ed-bar"><i></i></div></div>`).join('')}</div>
          <small>Риска на шкалі позначає поріг у 25%.</small>
          <button class="primary" data-ed-finish>Перевірити обидві гілки</button>
        </section>
      </div></div>`;
    let selected=0,person='',amount=0;
    const inputs=Array.from(host.querySelectorAll<HTMLInputElement>('[data-share]'));
    function calculate(){
      host.querySelector('.ed-owner')!.textContent=person?person+' · '+percent(amount):'Вибери власника у витягу';
      return inputs.map(input=>{
        const n=input.valueAsNumber;
        const value=person&&n>=0&&n<=100?amount*n/100:NaN;
        const card=input.closest('div')!;
        card.querySelector('output')!.textContent=Number.isFinite(value)?percent(value):'—';
        card.querySelector('i')!.style.width=(value||0)+'%';
        return value;
      });
    }
    inputs.forEach(input=>input.oninput=calculate);
    const tabs=host.querySelectorAll<HTMLButtonElement>('[data-extract]');
    function load(i:number){
      selected=i;person='';amount=0;calculate();
      tabs.forEach((tab,index)=>tab.setAttribute('aria-pressed',String(index===i)));
      const panel=host.querySelector('[data-extract-page]')!;
      panel.innerHTML=`<p>${esc(docs[i].body)}</p><div class="ed-row">${(docs[i].rows??[['UBO-9','100%']]).map(([id,share])=>
        `<button data-owner="${esc(id)}" data-amount="${parseFloat(share)}">${esc(id)} · ${esc(share)}</button>`).join('')}</div>`;
      const owners=panel.querySelectorAll<HTMLButtonElement>('[data-owner]');
      owners.forEach(btn=>btn.onclick=()=>{
        person=btn.dataset.owner!;amount=Number(btn.dataset.amount);
        owners.forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
        calculate();miss('');
      });
    }
    tabs.forEach((tab,i)=>tab.onclick=()=>load(i));load(0);
    host.querySelector<HTMLButtonElement>('[data-ed-finish]')!.onclick=()=>{
      if(!person)return miss('У нижній частині витягу вибери код власника.');
      if(!selected)return miss('Термін дії цього витягу сплив до дати закупівлі. Перемкни дату в реєстрі.');
      const values=calculate();
      if(inputs.some((input,i)=>input.valueAsNumber!==[50,40][i]))return miss('Звір відсоток на кожній стрілці з кодом компанії. Власну частку бенефіціара вже враховує калькулятор.');
      if(!values.every(n=>n>=25))return miss('Обидві гілки нижче порога. Подивись, хто ще є у чинному витягу.');
      win();
    };
  },
};

const audit:FieldTool={
  name:'Розмітка фактів',
  brief:'ШІ підготував для пасажирів новину про випробування табло Т7. Які твердження можна друкувати? Для кожного знайди рядок у документах. Познач, чи підтверджує він твердження, спростовує його або не дає відповіді.',
  guide:'Відкрий речення в чернетці. Знайди рядок у документах праворуч і натисни на нього. Відміть, що він доводить. Для непідтвердженої тези обирай фрагмент, який показує межу даних.',
  hint:'Шукай один виконаний рейс, кількість коректних показів, запис про причину та межі опитування. Те, що даних бракує, ще не спростовує твердження.',
  lesson:'Прив’язуй кожен висновок до конкретного рядка першоджерела. Відрізняй суперечність від браку доказів. Дев’ять показів табло з десяти нічого не говорять про думку пасажирів.',
  mount(host,day,win,miss){
    const text=get(day,'ai').body.split(/[АБВГ]\. /u).slice(1);
    const docs=['shift','test','poll'].map(key=>get(day,key));
    const lines=docs.map(s=>[...s.body.split(/(?<=\.) /),...(s.rows??[]).map(r=>r.join(' — '))]);
    const marks=['Підтверджено','Спростовано','Бракує даних'];
    const fit=[['0-1'],['1-4'],['1-6'],['1-2','2-0']];
    const why=['Знайди конкретний виїзд Т7 із часом.','У протоколі є окремий рядок про кількість коректних показів.','Збій зафіксували. Що сказано саме про його причину?','Звір, кого опитували і на якому маршруті. Чи збирали думки під час тесту?'];
    const records:({key:string;status:number}|undefined)[]=[];
    let active=0,key='';
    const quote=(k:string)=>{const [d,i]=k.split('-').map(Number);return lines[d][i];};
    const show=()=>{
      host.innerHTML=`<div class="ed-case ed-split">
        <div class="ed-paper ed-draft"><div class="ed-caption">Чернетка · ${records.filter(Boolean).length} / 4</div>
        ${text.map((s,i)=>{const r=records[i];return `<button data-claim-ed="${i}" aria-pressed="${i===active}">
          <b>${'АБВГ'[i]}</b><span>${esc(s)}${r?`<small>${marks[r.status]} · «${esc(quote(r.key))}»</small>`:''}</span>
        </button>`;}).join('')}
        <button class="primary" data-ed-finish>Звірити розмітку</button></div>
        <div class="ed-paper ed-quotes"><div class="ed-caption">Джерела · теза ${'АБВГ'[active]}</div>
        ${docs.map((s,d)=>`<b>${esc(s.title)}</b><div class="ed-row">${lines[d].map((q,i)=>`<button data-quote="${d}-${i}" aria-pressed="${key===d+'-'+i}">${esc(q)}</button>`).join('')}</div>`).join('')}
        <div class="ed-caption">Позначка для тези ${'АБВГ'[active]}</div>
        <div class="ed-row">${marks.map((name,i)=>`<button data-verdict="${i}" ${!key?'disabled':''}>${name}</button>`).join('')}</div>
        </div></div>`;
      function select(i:number){active=i;key=records[i]?.key||'';show();}
      host.querySelectorAll<HTMLButtonElement>('[data-claim-ed]').forEach((btn,i)=>btn.onclick=()=>select(i));
      host.querySelectorAll<HTMLButtonElement>('[data-quote]').forEach(btn=>btn.onclick=()=>{key=btn.dataset.quote!;show();});
      host.querySelectorAll<HTMLButtonElement>('[data-verdict]').forEach((btn,status)=>btn.onclick=()=>{
        if(!key)return;
        records[active]={key,status};
        const next=text.findIndex((_,i)=>!records[i]);
        miss('');select(next===-1?active:next);
      });
      host.querySelector<HTMLButtonElement>('[data-ed-finish]')!.onclick=()=>{
        for(let i=0;i<text.length;i++){
          const r=records[i];
          if(!r){select(i);return miss('До тези '+ 'АБВГ'[i]+' потрібні фрагмент і позначка.');}
          if(!fit[i].includes(r.key)||r.status!==[1,0,2,2][i]){
            select(i);return miss('Теза '+'АБВГ'[i]+'. '+why[i]);
          }
        }
        win();
      };
    };
    show();
  },
};

const reconcile:FieldTool={
  name:'Зіставлення полів',
  brief:'У мережі пишуть про витік «секретної бази» Т7. Команда має лише опис файлу. Зістав версію й назви колонок з відкритим каталогом розкладів, щоб зрозуміти, що ще потребує перевірки.',
  guide:'Як в OpenRefine, спершу розділи текст на поля. Зістав підписи, прибери зайві пробіли, вирівняй регістр і порядок. Обробляємо лише два описи, без завантаження самого набору.',
  hint:'Роздільники у рядках різні. Якщо після очищення порядок і далі заважає, відсортуй обидва списки за абеткою.',
  lesson:'Після нормалізації збігаються версія та назви полів. Вміст файлу невідомий. Залиши сигнал відкритим до перевірки, навіть якщо репост звучить переконливо.',
  mount(host,day,win,miss){
    const alert=get(day,'alert'),catalog=get(day,'public'),ir=get(day,'ir');
    const versions=[alert.rows![0][1],catalog.body.split(' ')[0]];
    // The fictional catalog is transcribed as a header to practice normalization.
    const rows=[alert.rows![1][1],'ЧАС; Маршрут; Зупинка'];
    const sources=[alert,catalog];
    host.innerHTML=`<div class="ed-case">
      <div class="ed-split">${sources.map((s,i)=>`<section class="ed-paper">
        <div class="ed-caption">${date(s.date)} · ${esc(s.kind)}</div>
        <b>${esc(s.title)}</b><p>${esc(s.body)}</p>
        <small>Версія · ${esc(versions[i])}</small>
        <div class="ed-raw">${esc(rows[i])}</div>
        <label>Роздільник <select data-separator="${i}">
          <option value="">Весь рядок</option><option value=",">Кома</option><option value=";">Крапка з комою</option>
        </select></label>
      </section>`).join('')}</div>
      <div class="ed-paper">
        <div class="ed-caption">Навчальні заголовки з описів · без рядків даних</div>
        <div class="ed-row">${['Крайові пробіли · trim','Малі літери · lowercase','За абеткою · sort'].map((label,i)=>
          `<label class="ed-option"><input type="checkbox" data-clean="${i}">${label}</label>`).join('')}</div>
        <div class="ed-diff" aria-live="polite"></div>
        <button class="primary" data-ed-finish>Передати результат звірки</button>
        <p data-resolution></p>
      </div></div>`;
    const separators=Array.from(host.querySelectorAll<HTMLSelectElement>('[data-separator]'));
    const flags=Array.from(host.querySelectorAll<HTMLInputElement>('[data-clean]'));
    function refresh(){
      const [trim,lower,sort]=flags.map(f=>f.checked);
      const [a,b]=rows.map((row,i)=>{
        const sep=separators[i].value;
        const cols=(sep?row.split(sep):[row]).map(c=>trim?c.trim():c).map(c=>lower?c.toLocaleLowerCase('uk'):c);
        if(sort)cols.sort((x,y)=>x.localeCompare(y,'uk'));
        return cols;
      });
      const length=Math.max(a.length,b.length);
      const match=a.filter((v,i)=>v===b[i]).length;
      const cell=(value:string|undefined)=>value?esc(value).replaceAll(' ','·'):'—';
      host.querySelector('.ed-diff')!.innerHTML=`<div><b>МН-8</b><b>Каталог</b></div>
        ${Array.from({length},(_,i)=>`<div data-match="${a[i]===b[i]}"><span>${cell(a[i])}</span><span>${cell(b[i])}</span><b>${a[i]===b[i]?'=':'≠'}</b></div>`).join('')}
        <small>Збігів · ${match} / ${length}　· у словах позначає пробіл</small>`;
      return a.length===3&&b.length===3&&match===3&&versions[0]===versions[1];
    }
    for(const input of [...flags,...separators])input.onchange=()=>{refresh();miss('');};
    refresh();
    host.querySelector<HTMLButtonElement>('[data-ed-finish]')!.onclick=()=>{
      if(separators.some(s=>!s.value))return miss('Заголовок лишився одним полем. Знайди знак між сусідніми назвами в кожному описі.');
      if(!refresh())return miss('Рядки мають дати по три однакові назви. Перевір роздільник, крапки-пробіли, регістр і порядок.');
      host.querySelector('[data-resolution]')!.textContent=ir.body;
      win();
    };
  },
};

const investigation:FieldTool={
  name:'Ланцюги доказів',
  brief:'Бот попереджає, що з 19 вересня Т7 закриють. Чи варто радити пасажирам шукати інший маршрут? Простеж від допису три зачіпки — фото, план посадки й роль постачальника. З’єднай із дописом п’ять документів.',
  guide:'У графі зв’язків переходь за спільним ідентифікатором. Вибери код у джерелі, потім документ із цим самим кодом. Відкривай попередні вузли й продовжуй пошук з них.',
  hint:'Від першодопису йди за фото та кодом проєкту до фототеки й архіву. В архіві знайди номер розпорядження та адресу табло. Картка обладнання дає код постачальника.',
  lesson:'Код дає місток між документами. Дата знімка, чинність наказу і межі угоди визначають, що саме можна стверджувати. Повернення посадки ще треба перевірити після 19 вересня.',
  mount(host,day,win,miss){
    const ids=['post','photo','archive','order','inventory','reg','copy','void'];
    const docs=ids.map(id=>get(day,id));
    const info=docs.map(s=>[s.title,s.body,...(s.rows??[]).map(r=>r.join(' ')),s.raw??''].join(' '));
    const terms=['@iskra','F-24','ЛМ-42','ОБ-17','signs.obriy.example','L-01'];
    const paths=[
      [0,1,'F-24','Вкладення','Звір час зйомки в EXIF з датою допису.'],
      [0,2,'ЛМ-42','Що завершується','Потрібна збережена заява про завершення пілота.'],
      [2,3,'ОБ-17','План посадки','Знайди чинну редакцію згаданого в архіві наказу.'],
      [2,4,'signs.obriy.example','Власний облік','Знайди картку за точною адресою зі збереженої сторінки.'],
      [4,5,'L-01','Обов’язки за угодою','Постачальника з облікової картки звір за кодом компанії.'],
    ] as const;
    let active=0,term='';
    const found=new Set([0]);
    function open(i:number){
      active=i;term='';miss('');draw();
    }
    function connect(target:number){
      if(found.has(target)){open(target);return;}
      if(ids[target]==='void')return miss('Код збігається, але проєкт відхилили. Перевір статус документа.');
      if(ids[target]==='copy')return miss('Репост повторює першодопис. Шукай документ із незалежними даними.');
      const edge=paths.find(p=>p[1]===target);
      if(!edge||edge[0]!==active||term!==edge[2])return miss('Спільний код проєкту надто широкий для цієї прив’язки. '+(edge?.[4]??''));
      found.add(target);
      open(target);
    }
    function draw(){
      const s=docs[active];
      const matches=docs.map((_,i)=>i).filter(i=>term&&i!==active&&info[i].includes(term));
      host.innerHTML=`<div class="ed-case ed-paths"><div class="ed-paper ed-network">
        <div class="ed-caption">Карта перевірки · ${found.size} / 6</div>
        <button data-vertex="0" aria-pressed="${active===0}">${esc(docs[0].title)} · @iskra</button>
        ${paths.map(([from,to,via,label])=>`<div class="ed-edge" data-depth="${from===0?1:from===2?2:3}">
          <span>${found.has(to)?esc(via):'⋯'}</span><button data-vertex="${to}" aria-pressed="${active===to}" ${found.has(to)?'':'disabled'}>
            ${found.has(to)?'✓ '+esc(docs[to].kind):label}</button></div>`).join('')}
        <small>Натисни на знайдений вузол, щоб повернутися до документа.</small>
        ${found.size===6?'<button class="primary" data-ed-finish>Зафіксувати ланцюги</button>':''}
      </div><section class="ed-paper">
        <div class="ed-caption">${esc(s.kind)} · ${date(s.date)}</div><b>${esc(s.title)}</b>
        <p>${esc(s.body)}</p>
        ${s.rows?`<dl>${s.rows.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`:''}
        ${s.raw?`<div class="ed-raw">${esc(s.raw)}</div>`:''}
        <div class="ed-caption">Шукати цей збіг у теці</div>
        <div class="ed-row">${terms.filter(t=>info[active].includes(t)).map(t=>`<button data-pivot="${t}" aria-pressed="${t===term}">${t}</button>`).join('')}</div>
        ${term?`<div class="ed-matchlist"><small>Інші документи · ${matches.length}</small>
          ${matches.map(i=>`<button data-join="${i}">${esc(docs[i].title)}<small>${date(docs[i].date)} · ${docs[i].kind}</small></button>`).join('')}</div>`:''}
      </section></div>`;
      host.querySelectorAll<HTMLButtonElement>('[data-vertex]').forEach(el=>el.onclick=()=>open(Number(el.dataset.vertex)));
      host.querySelectorAll<HTMLButtonElement>('[data-pivot]').forEach(el=>el.onclick=()=>{term=el.dataset.pivot!;miss('');draw();});
      host.querySelectorAll<HTMLButtonElement>('[data-join]').forEach(el=>el.onclick=()=>connect(Number(el.dataset.join)));
      const ready=host.querySelector<HTMLButtonElement>('[data-ed-finish]');
      if(ready)ready.onclick=()=>win();
    }
    draw();
  },
};

export const editorTools:Record<number,FieldTool>={13:ownership,14:audit,15:reconcile,16:investigation};
