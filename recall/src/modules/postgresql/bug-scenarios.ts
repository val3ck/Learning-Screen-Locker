import type {SessionRecord,Task} from '../../core/contracts';
import {CONTENT_VERSION,expandSkills} from './catalog';
import {domains,fixture,random} from './fixtures';
import type {SQLPayload} from './types';
import {sqlPracticeNeeds} from './adaptive';

export const bugKinds:Record<string,string>={
  syntax:'Синтаксис SQL',
  reference:'Назва колонки або псевдонім',
  logic:'Логіка фільтра',
  null:'Перевірка NULL',
  boundary:'Межа діапазону',
  sort:'Сортування або відбір перших рядків',
  join:'Зв’язок між таблицями',
  aggregate:'Підрахунок або сума',
  write:'Зміна не тих рядків або полів',
  conflict:'Поведінка при конфлікті ключа',
};

// Each script has one pair [faulty line, correction]. Derive both scripts and
// the review location from that pair so they stay in sync when the SQL changes.
type Line=string|[string,string];
export function bugScenarios(known:Set<string>,seed:number):Task[]{
  const tasks:Task[]=[];
  function incident(domainId:string,key:string,skills:string[],title:string,brief:string,
    kind:string,lines:Line[],explanation:string,writeTable?:string){
    const topicIds=expandSkills(skills);
    if(!topicIds.every(id=>known.has(id)))return;
    const domain=domains.find(d=>d.id===domainId)!;
    const templateId=skills[0]+':bug:'+key;
    const script=(version:0|1)=>lines.map(line=>typeof line==='string'?line:line[version]).join('\n');
    const verify=writeTable?'SELECT * FROM '+writeTable+' ORDER BY id;':undefined;
    const payload:SQLPayload={
      domainId,ordered:!verify&&topicIds.includes('ordering'),solution:script(1),verify,
      scenario:{kind:verify?'write':'report',key:'bug-'+key},
      bug:{kind,line:lines.findIndex(Array.isArray)+1,explanation},
    };
    tasks.push({
      moduleId:'postgresql',contentVersion:CONTENT_VERSION,templateId,id:templateId+':'+seed,
      topicIds,seed,difficulty:1,title:domain.title+' · '+title,brief,
      hints:[],starter:script(0),tables:fixture(domain,seed,0).tables,payload,
    });
  }

  incident('support','contacts',['columns'],'Контакти для імпорту',
    'Імпортер приймає список усіх клієнтів із трьома колонками в такому порядку — id, name, email. Потрібні також клієнти без пошти.',
    'syntax',[
      'SELECT id,',
      ['       name,,','       name,'],
      '       email',
      'FROM clients;',
    ],'Дві коми поспіль залишають порожнє місце в переліку колонок. Між сусідніми виразами достатньо однієї.');

  incident('booking','arrivals',['where','ordering'],'Підтверджені бронювання',
    'Рецепції потрібні id та ordered_at усіх оплачених бронювань (paid). Спочатку покажи найраніші дати, а в межах дати — менші id.',
    'syntax',[
      'SELECT id, ordered_at',
      'FROM bookings',
      ["WHERE status = 'paid';","WHERE status = 'paid'"],
      'ORDER BY ordered_at, id;',
    ],'Крапка з комою завершує запит до сортування. ORDER BY має бути частиною того самого запиту.');

  incident('education','roster',['columns','ordering'],'Список для деканату',
    'Для кожного студента покажи id, name і місто з колонки city. Відсортуй за id від меншого до більшого.',
    'reference',[
      'SELECT id, name,',
      ['       town','       city'],
      'FROM students',
      'ORDER BY id;',
    ],'У students немає поля town. Місто зберігається в city. Перевір назви полів у схемі перед імпортом.');

  incident('shop','receipts',['joins','where','ordering'],'Власники чеків',
    'Для кожного оплаченого замовлення (paid) покажи його id як order_id та ім’я покупця як buyer. Сортуй за id замовлення за зростанням.',
    'reference',[
      ['SELECT o.id AS order_id, c.name AS buyer','SELECT o.id AS order_id, u.name AS buyer'],
      'FROM orders AS o',
      'JOIN customers AS u ON u.id = o.customer_id',
      "WHERE o.status = 'paid'",
      'ORDER BY o.id;',
    ],'Покупцям задано псевдонім u. Посилання на c.name неможливо зіставити з жодним джерелом.');

  incident('library','returns',['nulls','ordering'],'Нагадування телефоном',
    'Для дзвінків виведи id і name лише тих учасників, у яких адресу електронної пошти не вказано (NULL). Менші id покажи першими.',
    'null',[
      'SELECT id, name',
      'FROM members',
      ['WHERE email = NULL','WHERE email IS NULL'],
      'ORDER BY id;',
    ],'Порівняння з NULL через = дає невідомий результат. WHERE пропускає лише істинні умови, тому для пропущених адрес потрібна перевірка IS NULL.');

  incident('warehouse','restock',['ranges','ordering'],'План поповнення',
    'Включи до списку закупівель матеріали із залишком від 1 до 15 одиниць включно. Покажи id, stock за зростанням id.',
    'boundary',[
      'SELECT id, stock',
      'FROM materials',
      ['WHERE stock BETWEEN 1 AND 14','WHERE stock BETWEEN 1 AND 15'],
      'ORDER BY id;',
    ],'BETWEEN включає обидві межі. Матеріал із залишком рівно 15 теж входить у план.');

  incident('support','february',['dates','boolean','ordering'],'Рахунки за лютий',
    'Перед закриттям місяця покажи id і ordered_at усіх рахунків за лютий 2026 року незалежно від статусу. Порядок — за id за зростанням.',
    'boundary',[
      'SELECT id, ordered_at',
      'FROM invoices',
      "WHERE ordered_at >= DATE '2026-02-01'",
      ["  AND ordered_at <= DATE '2026-03-01'","  AND ordered_at < DATE '2026-03-01'"],
      'ORDER BY id;',
    ],'Перший день березня належить наступному періоду. Виключна верхня межа також працює для місяців іншої довжини.');

  incident('education','seats',['boolean','ordering'],'Курси для набору',
    'Координатору потрібні тільки курси з вільними місцями (stock > 0), які коштують менше ніж 40 або мають понад 30 місць. Покажи id, name за зростанням id.',
    'logic',[
      'SELECT id, name',
      'FROM courses',
      ['WHERE stock > 0 AND stock > 30 OR price < 40','WHERE stock > 0 AND (stock > 30 OR price < 40)'],
      'ORDER BY id;',
    ],'AND виконується раніше за OR. Без дужок низька ціна пропускає навіть курс із нульовою кількістю місць.');

  incident('shop','display',['top','where'],'Вітрина акцій',
    'Для промоблока обери три найдешевші товари, які є в наявності (stock > 0). Покажи id, price від найдешевшого до найдорожчого. За однакової ціни першим іде менший id.',
    'sort',[
      'SELECT id, price',
      'FROM products',
      'WHERE stock > 0',
      ['ORDER BY price DESC, id','ORDER BY price ASC, id'],
      'LIMIT 3;',
    ],'LIMIT бере рядки після сортування. За спаданням він залишає найдорожчі товари, тому ціну треба впорядкувати за зростанням.');

  incident('booking','waitlist',['ordering'],'Черга на поселення',
    'Покажи id та ordered_at усіх бронювань. На початку мають бути найновіші бронювання. Якщо дати однакові, першим іде менший id.',
    'sort',[
      'SELECT id, ordered_at',
      'FROM bookings',
      ['ORDER BY ordered_at, id;','ORDER BY ordered_at DESC, id;'],
    ],'Напрямок сортування задається для кожної колонки окремо. За замовчуванням дати йдуть від ранніх до пізніх.');

  incident('library','owners',['joins','ordering'],'Імена на квитанціях',
    'Для кожної покупки знайди учасника, який її зробив. Виведи id покупки як purchase_id та ім’я учасника як member_name за зростанням id покупки.',
    'join',[
      'SELECT p.id AS purchase_id, m.name AS member_name',
      'FROM purchases AS p',
      ['JOIN members AS m ON m.id = p.id','JOIN members AS m ON m.id = p.customer_id'],
      'ORDER BY p.id;',
    ],'Номер покупки може випадково збігтися з номером іншого учасника. Власника визначає зовнішній ключ purchases.customer_id.');

  incident('support','coverage',['left-join','ordering'],'Охоплення білінгу',
    'Покажи всіх клієнтів і їхні рахунки. Для клієнта без рахунків потрібен один рядок із NULL у колонці рахунку. Колонки — client_id, invoice_id. Сортуй за цими двома номерами за зростанням.',
    'join',[
      'SELECT c.id AS client_id, i.id AS invoice_id',
      'FROM clients AS c',
      ['JOIN invoices AS i ON i.customer_id = c.id','LEFT JOIN invoices AS i ON i.customer_id = c.id'],
      'ORDER BY c.id, i.id;',
    ],'Звичайне внутрішнє з’єднання відкидає клієнта без збігів. Ліве з’єднання залишає його в результаті з NULL замість номера рахунку.');

  incident('education','counts',['join-counts','ordering'],'Активність студентів',
    'Покажи id кожного студента і кількість його записів у enrollments за всіма статусами як enrollment_count. Для студентів без записів виведи нуль. Сортуй за id студента за зростанням.',
    'aggregate',[
      'SELECT s.id,',
      ['       COUNT(*) AS enrollment_count','       COUNT(e.id) AS enrollment_count'],
      'FROM students AS s',
      'LEFT JOIN enrollments AS e ON e.customer_id = s.id',
      'GROUP BY s.id',
      'ORDER BY s.id;',
    ],'Після LEFT JOIN навіть студент без записів має один рядок. COUNT(*) його врахує, а COUNT(e.id) пропустить порожній номер запису.');

  incident('warehouse','invoice',['line-totals','ordering'],'Вартість поставок',
    'Для кожної поставки з позиціями виведи order_id і загальну вартість усіх одиниць як amount. Бери ціни з позицій поставки, включи всі статуси. Порядок — за зростанням order_id.',
    'aggregate',[
      'SELECT order_id,',
      ['       SUM(unit_price) AS amount','       SUM(quantity * unit_price) AS amount'],
      'FROM shipment_items',
      'GROUP BY order_id',
      'ORDER BY order_id;',
    ],'Ціна в позиції стосується однієї одиниці. Коли їх кілька, спочатку обчисли вартість усієї позиції, потім додай її до підсумку.');

  incident('shop','unpaid',['exists','ordering','boolean'],'Група для першої знижки',
    'Покажи id та name покупців, які ще не мають жодного оплаченого замовлення (paid). Покупці без замовлень теж підходять. Сортуй за id за зростанням.',
    'logic',[
      'SELECT c.id, c.name',
      'FROM customers AS c',
      ['WHERE EXISTS (','WHERE NOT EXISTS ('],
      '  SELECT 1 FROM orders AS o',
      '  WHERE o.customer_id = c.id',
      "    AND o.status = 'paid'",
      ')',
      'ORDER BY c.id;',
    ],'Підзапит шукає успішну оплату конкретного покупця. Для першої знижки треба залишити саме тих, у кого він не знаходить рядків.');

  incident('support','relocation',['update'],'Перенесення клієнта',
    'Після переїзду зміни місто тільки для клієнта з id 3 на «Полтава». Збережи решту його полів та всі інші дані без змін.',
    'write',[
      'UPDATE clients',
      "SET city = 'Полтава'",
      ['WHERE id <= 3;','WHERE id = 3;'],
    ],'Умова захоплює всіх клієнтів із меншими номерами. Переїхав лише один клієнт, тому номер має збігатися точно.','clients');

  incident('warehouse','delivery',['update'],'Приймання партії',
    'Додай 5 одиниць до поточного залишку матеріалу з id 2. Ціну, решту його полів та інші дані залиш без змін.',
    'write',[
      'UPDATE materials',
      ['SET price = price + 5','SET stock = stock + 5'],
      'WHERE id = 2;',
    ],'Партія збільшує кількість на складі. У виразі SET треба змінити stock і відштовхнутися від поточного залишку.','materials');

  incident('booking','cleanup',['delete','insert'],'Очищення після демонстрації',
    'Створи в guests два демонстраційні профілі з id 81 і 82, іменами «Тест А» і «Тест Б» відповідно, без міста та пошти. Після демонстрації видали тільки профіль 81. Решту даних залиш без змін.',
    'write',[
      'INSERT INTO guests (id, name)',
      "VALUES (81, 'Тест А'), (82, 'Тест Б');",
      'DELETE FROM guests',
      ['WHERE id >= 81;','WHERE id = 81;'],
    ],'Умова видалення охоплює обидва нові профілі. Другий потрібен для наступної демонстрації, тому видаляти треба лише перший.','guests');

  incident('library','sync',['upsert'],'Повторний імпорт адрес',
    'Імпортуй у members учасника з id 2, іменем «Богдан», містом «Харків» та поштою bogdan@example.com. Якщо такий id вже є, онови лише місто з імпортованого запису. Решту даних збережи.',
    'conflict',[
      'INSERT INTO members (id, name, city, email)',
      "VALUES (2, 'Богдан', 'Харків', 'bogdan@example.com')",
      ['ON CONFLICT (id) DO NOTHING;','ON CONFLICT (id) DO UPDATE SET city = EXCLUDED.city;'],
    ],'DO NOTHING пропускає запис за наявного id. У гілці конфлікту потрібне оновлення міста зі значення, яке надходить під час імпорту.','members');

  return tasks;
}

// Prefer unseen incidents, then revisit the least recent. Mix failure modes within a shift.
export function reviewQueue(known:Set<string>,sessions:SessionRecord[],seed:number,count=3):Task[]{
  const last=new Map<string,number>();
  for(const session of sessions){
    if(session.moduleId!=='postgresql')continue;
    for(const task of session.tasks)if(task.templateId.includes(':bug:'))
      last.set(task.templateId,Math.max(last.get(task.templateId)??0,Date.parse(session.startedAt)||0));
  }
  const rng=random(seed);
  const ranked=bugScenarios(known,seed).map(task=>({task,age:last.get(task.templateId)??0,tie:rng()}))
    .sort((a,b)=>a.age-b.age||a.tie-b.tie);
  const used=new Set<string>(),selected:Task[]=[];
  // Among equally fresh reviews, prioritize one related to a difficult skill.
  if(count>0&&ranked.length){
    const needs=sqlPracticeNeeds(sessions,known);
    for(const need of needs){
      const i=ranked.findIndex(c=>c.age===ranked[0].age&&c.task.topicIds[0]===need.taskId);
      if(i<0)continue;
      ranked[i].task.selectionReason='Luna підібрала це рев’ю за результатами попередніх спроб.';
      ranked.unshift(...ranked.splice(i,1));
      break;
    }
  }
  while(ranked.length&&selected.length<count){
    const i=ranked.findIndex(c=>c.age===ranked[0].age&&!used.has((c.task.payload as SQLPayload).bug!.kind));
    const {task}=ranked.splice(Math.max(0,i),1)[0];
    used.add((task.payload as SQLPayload).bug!.kind);
    selected.push(task);
  }
  return selected;
}
