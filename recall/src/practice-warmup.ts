import {rankedDifficulties,type DifficultyItem} from './core/adaptive-practice';

// Fixed-order courses use one short transfer question. The project, its
// assessment, and the next required step are left intact.
type Exercise=[question:string,correct:string,distractor:string,reason:string];
const exercises:Record<string,Exercise>={
  'day-1':['Контейнер слухає порт 3000. Його запустили з -p 4180:3000. Який порт відкрити в браузері на ПК?',
    '4180','3000','Ліворуч у парі портів стоїть порт хоста, праворуч — порт контейнера.'],
  'day-2':['Ти змінив файл, який Dockerfile копіює через COPY. Що потрібно, щоб побачити зміну без монтування каталогу?',
    'Зібрати образ і створити з нього новий контейнер','Перезапустити старий контейнер','COPY читає файл під час збірки. Перезапуск залишає той самий образ.'],
  'day-3':['У Compose є сервіси api та db. PostgreSQL доступний через 5434:5432. Куди звертається api в тій самій мережі?',
    'db:5432','localhost:5434','У мережі Compose ім’я сервісу адресує сусідній контейнер. localhost в api вказує на сам api.'],
  'pagination-current':['Є 23 записи, розмір сторінки 10. Сервер переносить запит з 8-ї сторінки на останню. Який current має побачити клієнт?',
    '3','8','current описує сторінку фактичної відповіді. Останні три записи знаходяться на сторінці 3.'],
  'pagination-links':['Запит повернув першу з трьох сторінок з фільтром status=open. Який Link варто перевірити?',
    'next із фільтром status=open','next без фільтра і prev на сторінку 0','На першій сторінці немає попередньої, а фільтри переходять у наступний запит.'],
  'pagination-fraction':['Клієнт просить 0.25 запису на сторінку. У базі 5 записів, мінімальний розмір сторінки 1. Скільки сторінок очікує тест?',
    '5','20','Кількість сторінок обчислюють після нормалізації розміру сторінки.'],
  'json-404':['Тест уже перевіряє статус 404. Як виявити, що клієнт замість JSON отримав HTML?',
    'Перевірити Content-Type і поле error у JSON','Перевірити тільки непорожнє тіло','Сторінка HTML теж має тіло. Клієнту потрібні конкретний формат і поле помилки.'],
  'help-empty':['Тест перевіряє довідку CLI без параметрів. Що додати, щоб помітити регресію для інших команд?',
    'Перевірити команду з одним параметром','Ще раз викликати ту саму порожню довідку','Граничний випадок і звичайний сценарій перевіряють різні гілки коду.'],
  'empty-choices':['CLI має відхиляти порожній список варіантів під час налаштування. Яку дію тест повинен обгорнути в assert.throws?',
    'Задання порожнього списку','Запуск парсера з невідомим аргументом','Тест має перевіряти момент виникнення помилки. Парсер запускається пізніше.'],
  'output-isolation':['Дві підкоманди успадкували writeOut. Ти змінив його для першої. Де перевірити, що зміна залишилася локальною?',
    'У першій, сусідній та батьківській командах','Лише у першій команді','Зміна може працювати в першій команді й водночас зачіпати спільний об’єкт.'],
};

export function nextWarmup(rows:DifficultyItem[],answered:(key:string)=>boolean){
  for(const row of rankedDifficulties(rows)){
    if(!Object.hasOwn(exercises,row.taskId))continue;
    const key=['luna-practice',row.taskId,row.checks,row.misses,row.hints,row.lastAt].join(':');
    if(!answered(key))return {row,key,exercise:exercises[row.taskId]};
  }
}

export function createWarmup(){
  let panel:HTMLElement|undefined;
  let chosen=false;
  return (host:HTMLElement,rows:DifficultyItem[])=>{
    if(!chosen){
      chosen=true;
      const next=nextWarmup(rows,key=>{try{return localStorage.getItem(key)==='done';}catch{return false;}});
      if(!next)return;
      const {key,row,exercise:[question,correct,other,reason]}=next;
      panel=document.createElement('aside');
      panel.className='panel luna-warmup';
      const title=document.createElement('strong');
      title.textContent='☾ Luna · Розминка · '+row.label;
      const task=document.createElement('p');
      task.textContent=question;
      const actions=document.createElement('div');
      actions.className='actions';
      const feedback=document.createElement('p');
      feedback.setAttribute('role','status');
      for(const option of Math.random()<0.5?[correct,other]:[other,correct]){
        const button=document.createElement('button');
        button.type='button';
        button.className='secondary';
        button.textContent=option;
        button.onclick=()=>{
          if(option!==correct){
            feedback.textContent='Спробуй ще раз. '+reason;
            return;
          }
          feedback.textContent='Правильно. '+reason;
          actions.hidden=true;
          try{localStorage.setItem(key,'done');}catch{/* This session can continue without local storage. */}
        };
        actions.append(button);
      }
      const close=document.createElement('button');
      close.type='button';
      close.className='secondary';
      close.textContent='Закрити';
      close.onclick=()=>{panel?.remove();panel=undefined;};
      panel.append(title,task,actions,feedback,close);
    }
    if(panel)host.prepend(panel);
  };
}
