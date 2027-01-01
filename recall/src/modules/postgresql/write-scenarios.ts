import {extraAdditions} from './extra-domains';
import type {Domain} from './fixtures';
import type {SQLDefinition} from './types';

type Scenario=SQLDefinition & {title:string;key:string};
const additions:Record<string,[string,string]>={
  ...extraAdditions,
  shop:['Планшет','Проєктор'],library:['Запити SQL','Транзакції'],
  support:['Резервне копіювання','Відновлення'],education:['Запити SQL','Транзакції'],
  warehouse:['Сканер','Принтер'],booking:['Пентхаус','Апартаменти'],
};

function revise(d:Domain,variant:number,skills:string[]):Scenario{
  const items=variant%2===1, other=variant>=2;
  const table=items?d.items:d.actors;
  const tasks:string[]=[],sql:string[]=[];
  const first=other?24:20;
  const target=other?2:1;
  if(skills.includes('insert')){
    const columns=items?'id, name, category, price, stock':'id, name, city, email';
    const [a,b]=additions[d.id];
    const values=items
      ? `(${first}, '${a}', '${d.categories[0]}', 90, 12), (${first+1}, '${b}', '${d.categories[0]}', 130, 8)`
      : other
        ? "(24, 'Соломія', 'Ужгород', 'solomia@example.com'), (25, 'Артем', 'Харків', NULL)"
        : "(20, 'Данило', 'Луцьк', NULL), (21, 'Софія', 'Полтава', 'sofia@example.com')";
    tasks.push(`Додай два записи (${columns}) — ${values}.${items?' Для details і tags залиш стандартні значення.':''}`);
    sql.push(`INSERT INTO ${table} (${columns}) VALUES ${values};`);
  }
  if(skills.includes('update')){
    const delta=other?5:3, city=other?'Вінниця':'Черкаси';
    tasks.push(items
      ? `Для id = ${target} збільш stock на ${delta}.`
      : `Для id = ${target} зміни city на «${city}».`);
    sql.push(`UPDATE ${table} SET ${items?'stock = stock + '+delta:"city = '"+city+"'"} WHERE id = ${target};`);
  }
  if(skills.includes('delete')){
    const retired=items?8:other?5:6;
    if(items){
      tasks.push(`Видали позицію «${d.names[7]}» (id = 8) та всі пов’язані з нею рядки з ${d.lines}. Записи ${d.events} збережи.`);
      sql.push(`DELETE FROM ${d.lines} WHERE product_id = 8;`);
    }else tasks.push(`Видали застарілу картку id = ${retired}.`);
    sql.push(`DELETE FROM ${table} WHERE id = ${retired};`);
  }
  return {
    title:items?`Оновлення каталогу ${d.itemLabel}`:`Зміни в реєстрі ${d.actorLabel}`,
    key:(items?'catalog':'contacts')+'-'+skills.join('-')+'-'+(other?2:1),
    brief:`Підготуй ${table} до нового робочого дня. Виконай усі зміни одним скриптом.\n\n`+
      tasks.map((s,i)=>`${i+1}. ${s}`).join('\n')+'\n\nРешту рядків і полів залиш без змін.',
    solution:sql.join('\n'),verify:`SELECT * FROM ${table} ORDER BY id;`,extraSkills:skills,
  };
}

function directory(variant:number,indexed:boolean):Scenario{
  const byStatus=variant%2===0;
  const table=byStatus?'review_statuses':'request_types';
  const labels=byStatus?['new','verified']:['question','incident'];
  const values=`(1, '${labels[0]}', 1), (2, '${labels[1]}', 2)`;
  const index=table+'_priority_idx';
  return {
    title:byStatus?'Довідник статусів перевірки':'Довідник типів звернень',
    key:'directory-'+table+(indexed?'-index':''),
    brief:`Для черги перевірки створи таблицю ${table}. Колонки за порядком — id (integer, первинний ключ), label (обов’язковий унікальний text), priority (обов’язковий integer).\n\nЗапиши в неї два рядки — ${values}.`+
      (indexed?` Додай B-tree індекс ${index} на priority.`:'')+' Наявні дані збережи.',
    solution:`CREATE TABLE ${table} (id integer PRIMARY KEY, label text NOT NULL UNIQUE, priority integer NOT NULL);\nINSERT INTO ${table} (id, label, priority) VALUES ${values};`+
      (indexed?`\nCREATE INDEX ${index} ON ${table}(priority);`:''),
    extraSkills:['create-table','insert',...(indexed?['indexes']:[])],
    verify:`SELECT * FROM ${table} ORDER BY id;`,
    catalog:`SELECT ordinal_position,column_name,data_type,is_nullable,`+
      `(SELECT count(*) FROM pg_constraint WHERE conrelid='${table}'::regclass AND contype='p' AND conkey=ARRAY[1]::smallint[]) AS pk`+
      (indexed?`,(SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND indexname='${index}') AS idx`:'')+
      ` FROM information_schema.columns WHERE table_schema='public' AND table_name='${table}';`,
    probes:[
      {sql:`INSERT INTO ${table} VALUES (3, 'sample', 1);`,reject:false},
      {sql:`INSERT INTO ${table} VALUES (3, '${labels[0]}', 3);`,reject:true},
    ],
  };
}

function reconcile(d:Domain,variant:number):Scenario{
  const table=d.actors, email=variant%2===1;
  const field=email?'email':'city';
  return {
    title:`Злиття карток ${d.actorLabel}`,key:'import-'+field,
    brief:`У ${table} додай нову картку (id, name, city, email) — (20, 'Марта', 'Луцьк', NULL).\n\nІмпортуй ще дві картки — (1, 'Аня', 'Рівне', 'a@example.com'), (7, 'Іра', 'Київ', 'i@example.com'). Для кожного з цих двох id додай відсутній запис, а в наявному заміни тільки ${field}. Інші дані збережи.`,
    solution:`INSERT INTO ${table} (id,name,city,email) VALUES (20,'Марта','Луцьк',NULL);\n`+
      `INSERT INTO ${table} (id,name,city,email) VALUES (1,'Аня','Рівне','a@example.com'),(7,'Іра','Київ','i@example.com') ON CONFLICT(id) DO UPDATE SET ${field}=EXCLUDED.${field};`,
    verify:`SELECT * FROM ${table} ORDER BY id;`,extraSkills:['insert','upsert'],
  };
}

export function writeScenario(topic:string,variant:number,d:Domain,known:Set<string>):Scenario|undefined{
  if(!known.has(topic))return;
  const edits=['insert','update','delete'].filter(skill=>known.has(skill));
  if(edits.includes(topic)&&edits.length>=2)return revise(d,variant,edits);
  if(!known.has('insert'))return;
  if((topic==='create-table'||topic==='indexes'||topic==='insert')&&known.has('create-table'))
    return directory(variant,topic==='indexes'||variant>=2&&known.has('indexes'));
  if((topic==='upsert'||topic==='insert')&&known.has('upsert'))return reconcile(d,variant);
}
