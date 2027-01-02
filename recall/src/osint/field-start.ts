import './field-start.css';
import type {FieldTool} from './field-types';
import {illustrations} from './illustrations';
import {evaluate} from './search';
import {proves} from './progress';
import {webSources} from './web-index';
import {findPages} from './finder';
import {date,esc} from './ui';
import type {Source} from './types';

const findList=(rows:Source[])=>rows.map(s=>`<button data-hit="${s.id}"><small>${esc(s.url)} · ${date(s.date)}</small>
  <b>${esc(s.title)}</b><span>${esc(s.body)}</span></button>`).join('')||'<p>Нічого не знайдено. Перевір написання або зніми один фільтр.</p>';

const pivot:FieldTool={
  name:'Пошук за фрагментом',
  brief:'Читачці треба встигнути на роботу. За номером на обрізаному фото знайди повний текст оголошення й познач на схемі, де їй чекати на Т7 14 вересня.',
  guide:'Рухай повзунок, щоб оглянути низ знімка. Перенеси номер у пошук, відкрий документ і звір орієнтир. Так працює пошук за унікальним ідентифікатором.',
  hint:'Внизу є код із двома літерами і числом. Шукай його разом із дефісом. Відстань вимірюй від старого майданчика праворуч.',
  lesson:'Перехід від уривка до повного документа показує, що саме закрили. Тепер перевір у відомості депо, чи транспорт справді курсував.',
  mount(host,d,win,miss){
    host.innerHTML=`<div class="fs-split"><div><div class="fs-crop">${illustrations['d1-post']}</div>
      <label>Пересунути знімок <input type="range" min="0" max="100" value="0" data-scan></label></div>
      <div><form class="fs-form"><input placeholder="Код або фраза" aria-label="Пошук за кадром" maxlength="100"><button class="primary">Знайти</button></form>
      <div class="fs-hits"><p>Оригінал, передрук чи просто схожий заголовок? Шукай за зачіпкою з кадру.</p></div></div></div><div class="fs-track"></div>`;
    host.querySelector('input')!.oninput=e=>{
      host.querySelector<SVGElement>('.fs-crop svg')!.style.transform=`translateY(-${+(e.target as HTMLInputElement).value*.5}%)`;
    };
    const track=host.querySelector<HTMLElement>('.fs-track')!;
    const hits=host.querySelector<HTMLElement>('.fs-hits')!;
    host.querySelector('form')!.onsubmit=e=>{
      e.preventDefault();
      const q=host.querySelector<HTMLInputElement>('form input')!.value.trim();
      if(!q)return miss('Введи щось із кадру, наприклад назву зупинки.');
      const result=findPages(webSources,q);
      track.innerHTML='';hits.innerHTML=findList(result.results);miss(result.error||'');
    };
    hits.onclick=e=>{
      const id=(e.target as Element).closest('button')?.dataset.hit;
      if(!id)return;
      if(!proves(d,'d1-order',id))return miss(id==='d1-old'?'Цей документ уже втратив чинність. Звір рік.':id==='d1-runs'?'Це звіт про рух. Знайди розпорядження, яке він згадує.':'Звір місто, дату й видавця з оголошенням. Збігу номера недостатньо.');
      miss('');
      hits.innerHTML=findList(webSources.filter(s=>s.id===id));
      track.innerHTML=`<b>Де чекати на Т7?</b><span>Захід ←　Крок 60 м　→ Схід</span>
        <div>${[-120,-60,0,60,120,180].map(n=>`<button data-stop="${n}"><i></i>${n===0?'Стара':(n>0?'+':'')+n+' м'}</button>`).join('')}</div>`;
      track.scrollIntoView({block:'nearest'});
    };
    track.onclick=e=>{
      const btn=(e.target as Element).closest('button');
      if(!btn)return;
      if(btn.dataset.stop!=='120')return miss('Звір напрямок та кількість кроків за розпорядженням.');
      btn.classList.add('primary');win();
    };
  },
};

const audit:FieldTool={
  name:'Інспектор робочої копії',
  brief:'Редакція чекає матеріали проєкту ЛМ-42. Разом із ними можна випадково передати особисті дані або пошкодити оригінал. Виправ п’ять порушень у робочому профілі, переглядачі й копії. Залиш номер проєкту.',
  guide:'Відкрий регламент. Клацай значення параметрів для зміни стану. Перед передачею окремо перевір профіль, вкладення й метадані копії. Дії стосуються тільки макета.',
  hint:'У профілі є три ризики, у переглядачі один, у копії ще один. Не стирай номер справи й не дозволяй змінювати оригінал.',
  lesson:'У властивостях файлу перевіряй саме копію для поширення. Оригінал має зберігатися без змін. У теці залишено матеріали до аудиту.',
  mount(host,d,win,miss){
    const switches=[
      ['Браузер','Спільний особистий','Окремий робочий',true],
      ['Особиста синхронізація','Увімкнена','Вимкнена',true],
      ['Контейнер Evidence','Підключено','Від’єднано',true],
      ['stops.xlsm · макроси','Дозволено','Заблоковано',true],
      ['Оригінал','Лише читання','Дозволити запис',false],
      ['press.jpg · GPS','У файлі','Видалено з копії',true],
      ['Номер проєкту','ЛМ-42','Вилучено',false],
    ] as const;
    const active=switches.map(()=>false);
    host.innerHTML=`<details open><summary>Регламент «Контур»</summary><p>${esc(d.sources[0].body)}</p></details>
      <div class="fs-audit">${switches.map(([name,a],i)=>`${[0,3,5].includes(i)?`<b>${i===0?'01 · Профіль':i===3?'02 · Невідоме вкладення':'03 · Копія для преси'}</b>`:''}
        <div><span>${name}</span><button data-switch="${i}" aria-pressed="false">${a}</button></div>`).join('')}</div>
      <button class="primary" data-pack>Перевірити пакет</button>`;
    host.querySelectorAll<HTMLButtonElement>('[data-switch]').forEach((btn,i)=>btn.onclick=()=>{
      active[i]=!active[i];btn.setAttribute('aria-pressed',String(active[i]));btn.textContent=active[i]?switches[i][2]:switches[i][1];miss('');
    });
    host.querySelector<HTMLButtonElement>('[data-pack]')!.onclick=()=>{
      const i=active.findIndex((v,k)=>v!==switches[k][3]);
      if(i<0)return win();
      miss('Перевір «'+switches[i][0]+'». '+['Потрібен окремий профіль.','Робочі матеріали не мають потрапити до особистої хмари.','Інша команда не повинна бачити робочі файли.','Походження вкладення невідоме.','Збережи оригінал незмінним.','Координати залишилися в копії.','Для редакції потрібен номер справи.'][i]);
    };
  },
};

const filter:FieldTool={
  name:'Конструктор запитів',
  brief:'Пасажири просять схему підходу до зупинки. У пошуку є чернетки, а за ними легко піти не туди. З п’яти публікацій відбери один затверджений PDF «Обрію» з точною фразою «синій павільйон».',
  guide:'Натискай оператори, щоб додати або прибрати їх. Стеж за видачею. site: обмежує домен, filetype: задає формат, лапки зберігають порядок слів, мінус відкидає слово.',
  hint:'Сам збіг у заголовку не доводить авторства. Перевір домен перевізника, формат, лапки й виняток для чернетки.',
  lesson:'Кожен оператор звузив видачу. Перевір статус документа в тексті. Запит збережено як першу перевірку, а наступний ти складеш сам.',
  mount(host,d,win,miss){
    const tokens=['site:obriy.example','site:lihtar.example','filetype:pdf','filetype:html','синій павільйон','"синій павільйон"','-чернетка','-монтажу'];
    const active=new Set<string>();
    host.innerHTML=`<div class="fs-tokens">${tokens.map((q,i)=>`<button data-token="${i}" aria-pressed="false">${esc(q)}</button>`).join('')}</div>
      <div class="fs-command" role="status"></div><div class="fs-hits"></div>`;
    const command=host.querySelector<HTMLElement>('.fs-command')!;
    const hits=host.querySelector<HTMLElement>('.fs-hits')!;
    function refresh(){
      const q=[...active].join(' ');
      const {results}=q?findPages(webSources,q):{results:[]};
      command.textContent=q?q+'　→　'+results.length:'Обери перший фільтр';
      hits.innerHTML=q?findList(results):'<p>Застосуй умову пошуку, щоб побачити збіги.</p>';
      miss('');
    }
    host.querySelectorAll<HTMLButtonElement>('[data-token]').forEach((btn,i)=>btn.onclick=()=>{
      const q=tokens[i];
      if(active.has(q))active.delete(q);else active.add(q);
      btn.setAttribute('aria-pressed',String(active.has(q)));refresh();
    });
    hits.onclick=e=>{
      if(!(e.target as Element).closest('button'))return;
      const q=[...active].join(' ');
      const result=evaluate(d.checks[0],[q],webSources);
      if(!result.ok)return miss(result.message);
      win(q);
    };
    refresh();
    command.insertAdjacentHTML('afterend','<p>Коли залишиться один документ, натисни його для перевірки запиту.</p>');
  },
};

const dates:FieldTool={
  name:'Часовий фільтр',
  brief:'Чи можна вже обіцяти пасажирам вільний прохід до зупинки? Знайди PDF про пандус або прохід, опубліковані 10–12 вересня включно. Звір дати оглядів у тексті обох актів.',
  guide:'Пересунь обидві межі. Вони виключні, тобто after і before не охоплюють саму дату. Об’єднай дві назви через OR. Порівняй, як змінюється список.',
  hint:'Для діапазону 10–12 установи межі 9 і 13. Об’єднання має захопити обидва варіанти в різних актах. Відкрий пізніший акт і прочитай перше речення.',
  lesson:'У локальному індексі фільтри працюють за датою публікації. У тексті може бути зовсім інша дата події. Запит уже зараховано.',
  mount(host,d,win,miss){
    host.innerHTML=`<div class="fs-clock"><b>Покажчик «Контур» · вересень 2026</b>
      <div class="fs-days"></div>
      <label>Після <input type="range" min="8" max="13" value="8" data-low></label>
      <label>До <input type="range" min="9" max="14" value="14" data-high></label>
      <div class="fs-mode"><span>пандус</span><select data-mode aria-label="Спосіб об’єднання"><option value=" ">і</option><option value=" OR ">або · OR</option></select><span>прохід</span></div>
      <div class="fs-command"></div></div><div class="fs-hits"></div>
      <button class="primary" data-window>Зберегти добірку</button>`;
    const get=(s:string)=>host.querySelector<HTMLInputElement>(s)!;
    const iso=(n:number)=>'2026-09-'+String(n).padStart(2,'0');
    let q='';
    const refresh=()=>{
      const a=+get('[data-low]').value,b=+get('[data-high]').value;
      q=`(пандус${get('[data-mode]').value}прохід) filetype:pdf after:${iso(a)} before:${iso(b)}`;
      get('.fs-days').innerHTML=[8,9,10,11,12,13,14].map(n=>`<b class="${n>a&&n<b?'in':''}">${n}</b>`).join('');
      get('.fs-command').textContent=q;
      const rows=findPages(webSources,q).results;
      get('.fs-hits').innerHTML=rows.map(s=>`<details><summary>${date(s.date)} · ${esc(s.title)}</summary>${esc(s.body)}</details>`).join('')||'<p>Порожня добірка. Перевір умову об’єднання та межі.</p>';
      miss('');
    };
    host.oninput=refresh;
    get('[data-window]').onclick=()=>{
      const result=evaluate(d.checks[0],[q],webSources);
      if(!result.ok)return miss(result.message);
      win(q);
    };
    refresh();
  },
};
export const startTools:Record<number,FieldTool>={1:pivot,2:audit,3:filter,4:dates};
