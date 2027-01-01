import type {Task} from '../../core/contracts';

// The lesson preview can be the exact answer to variant 0. Use an unrelated
// schema for examples shown alongside a still-unsolved exercise.
const examples:Record<string,string>={
  select: 'SELECT * FROM tasks;',
  columns: 'SELECT title, priority FROM tasks;',
  calculations: 'SELECT title, hours * 60 AS minutes\nFROM tasks;',
  ordering: 'SELECT title, priority FROM tasks\nORDER BY priority DESC, id ASC;',
  where: "SELECT title FROM tasks\nWHERE state = 'open';",
  boolean: "SELECT title FROM tasks\nWHERE state = 'open'\n  AND (priority = 3 OR hours > 8);",
  ranges: "SELECT title FROM tasks\nWHERE state IN ('open', 'review')\n  AND hours BETWEEN 2 AND 4;",
  patterns: "SELECT title FROM tasks\nWHERE title ILIKE 'fix%';",
  nulls: "SELECT title, COALESCE(notes, '—') AS note\nFROM tasks WHERE owner_id IS NULL;",
  top: 'SELECT DISTINCT priority FROM tasks\nORDER BY priority DESC LIMIT 3;',
  aggregates: 'SELECT COUNT(*), SUM(hours), AVG(hours)\nFROM tasks;',
  grouping: 'SELECT state, COUNT(*) AS task_count\nFROM tasks GROUP BY state;',
  having: 'SELECT owner_id, SUM(hours) AS hours_total\nFROM tasks WHERE owner_id IS NOT NULL\nGROUP BY owner_id HAVING SUM(hours) > 8;',
  case: "SELECT title,\n  CASE WHEN hours > 4 THEN 'long'\n       ELSE 'short' END AS size\nFROM tasks;",
  joins: 'SELECT t.title, o.name FROM tasks t\nJOIN owners o ON o.id = t.owner_id;',
  'left-join': 'SELECT o.name FROM owners o\nLEFT JOIN tasks t ON t.owner_id = o.id\nWHERE t.id IS NULL;',
  'line-totals': 'SELECT concert_id, SUM(seats * price) AS total\nFROM tickets GROUP BY concert_id;',
  'join-counts': 'SELECT o.id, COUNT(t.id) AS task_count\nFROM owners o\nLEFT JOIN tasks t ON t.owner_id = o.id\nGROUP BY o.id;',
  'create-table': 'CREATE TABLE labels (\n  id integer PRIMARY KEY,\n  title text NOT NULL UNIQUE\n);',
  insert: "INSERT INTO tasks (id, title)\nVALUES (7, 'Звіт');",
  update: 'UPDATE tasks SET hours = hours + 1\nWHERE id = 7;',
  delete: 'DELETE FROM tasks WHERE id = 7;',
  upsert: "INSERT INTO tasks (id, title)\nVALUES (1, 'Звіт')\nON CONFLICT (id) DO UPDATE\nSET title = EXCLUDED.title;",
  subquery: 'SELECT title FROM tasks\nWHERE hours > (SELECT AVG(hours) FROM tasks);',
  exists: "SELECT o.name FROM owners o\nWHERE EXISTS (\n  SELECT 1 FROM tasks t\n  WHERE t.owner_id = o.id AND t.state = 'open'\n);",
  cte: "WITH open_tasks AS (\n  SELECT hours FROM tasks WHERE state = 'open'\n)\nSELECT SUM(hours) FROM open_tasks;",
  ranking: 'SELECT title, RANK() OVER (\n  PARTITION BY owner_id ORDER BY hours DESC\n) AS duration_rank\nFROM tasks;',
  running: 'SELECT id, SUM(hours) OVER (\n  ORDER BY due_date, id\n  ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\n) AS running_hours\nFROM tasks;',
  dates: "SELECT DATE_TRUNC('month', due_date)::date AS month_start,\n       due_date + 1 AS next_day\nFROM tasks;",
  text: 'SELECT LOWER(title), LENGTH(title) FROM tasks;',
  jsonb: "SELECT details ->> 'author' AS author\nFROM tasks;",
  arrays: "SELECT title FROM tasks\nWHERE 'urgent' = ANY(tags);",
  indexes: 'CREATE INDEX tasks_due_idx ON tasks (due_date);',
  transactions: "BEGIN;\nUPDATE tasks SET state = 'done' WHERE id = 1;\nCOMMIT;",
  views: "CREATE VIEW open_tasks AS\nSELECT id, title FROM tasks WHERE state = 'open';",
  'customer-report': "SELECT f.id, COALESCE(SUM(t.seats * t.price), 0) AS spent\nFROM fans f\nLEFT JOIN tickets t ON t.fan_id = f.id AND t.paid\nGROUP BY f.id ORDER BY f.id;",
  'product-report': "SELECT c.id, COALESCE(SUM(t.seats), 0) AS sold,\n       COALESCE(SUM(t.seats * t.price), 0) AS revenue\nFROM concerts c\nLEFT JOIN tickets t ON t.concert_id = c.id AND t.paid\nGROUP BY c.id ORDER BY c.id;",
};

// Generic forms only. Never paste the current exercise's answer into the hint.
const patterns:Record<string,string>={
  delete:'DELETE FROM назва_таблиці WHERE умова;',
  insert:'INSERT INTO назва_таблиці (поле_1, поле_2)\nVALUES (значення_1, значення_2),\n       (значення_3, значення_4);',
  update:'UPDATE назва_таблиці SET поле = значення WHERE умова;',
  upsert:'INSERT INTO назва_таблиці (ключ, поле) VALUES (id, значення)\nON CONFLICT (ключ) DO UPDATE SET поле = EXCLUDED.поле;',
  'create-table':'CREATE TABLE назва_таблиці (\n  id integer PRIMARY KEY,\n  поле text NOT NULL UNIQUE\n);',
  indexes:'CREATE INDEX назва_індексу ON назва_таблиці (поле);',
  joins:'SELECT a.поле, b.поле FROM таблиця_1 a\nJOIN таблиця_2 b ON b.ключ = a.id;',
  'left-join':'SELECT a.поле, b.поле FROM таблиця_1 a\nLEFT JOIN таблиця_2 b ON b.ключ = a.id;',
  grouping:'SELECT поле, COUNT(*) FROM назва_таблиці\nGROUP BY поле;',
  having:'SELECT поле, COUNT(*) FROM назва_таблиці\nGROUP BY поле HAVING COUNT(*) > число;',
  ordering:'SELECT поле FROM назва_таблиці ORDER BY поле ASC;',
};
export function syntaxFor(task:Task,topic=task.syntaxTopic??'auto'):string|undefined{
  if(task.moduleId!=='postgresql')return;
  const main=task.learning?.topicId??task.topicIds[0];
  if(topic==='auto'){
    const payload=task.payload as import('./types').SQLPayload;
    if(payload?.scenario?.kind==='write'&&!payload.bug){
      const steps=['create-table','insert','update','delete','indexes'].filter(id=>task.topicIds.includes(id));
      if(steps.length>1&&main!=='upsert')return steps.map(id=>patterns[id]).join('\n\n');
    }
    topic=main;
  }
  return Object.hasOwn(patterns,topic)?patterns[topic]:Object.hasOwn(examples,topic)?examples[topic]:undefined;
}

const operators:[RegExp,string][]=[
  [/\bon\s+conflict\b|upsert/iu,'upsert'],[/\bdelete\b|видален/iu,'delete'],[/\bupdate\b/iu,'update'],
  [/\bcreate\s+index\b/iu,'indexes'],[/\bcreate\b/iu,'create-table'],[/\binsert\b/iu,'insert'],
  [/\bleft\s+join\b/iu,'left-join'],[/\bjoin\b/iu,'joins'],[/\bhaving\b/iu,'having'],
  [/\bgroup\s+by\b/iu,'grouping'],[/\border\s+by\b/iu,'ordering'],[/\bwhere\b/iu,'where'],
  [/\b(?:sum|avg|min|max|count)\b/iu,'aggregates'],
];
export function syntaxEdit(question:string,history:readonly {text:string}[]):string|null|undefined {
  if(/(?:не\s+(?:треба\s+)?(?:показ|міня|змін|замін|дода|встав|приб|видал)|do not|don't|(?:в|у) (?:чат|мій запит)|як (?:додати|змінити|прибрати)|[«"].+[»"]\s+на\s+[«"])/iu.test(question))return;
  const syntax=/синтакс|сінтакс|syntax|шаблон|зразок|приклад/iu;
  const pin=/прикріп|закріп|дода[йт]|добав|встав|внеси|допиш|впиш|поміня|замін|змін|pin\b|\badd\b/iu;
  const target=/умов|завдан|вправ|під\s+опис|закріп|прикріп|exercise|task|pin\b/iu;
  const hide=/прибери|забери|сховай|видали|remove|hide/iu;
  const context=history.slice(-3).map(m=>m.text).reverse();
  const explicit=syntax.test(question);
  const followup=context.some(t=>syntax.test(t))&&/(?:це|його|сюди|мав на увазі|видно|бачив|під умов|в умову|у вправ)/iu.test(question);
  if(!explicit&&!followup)return;
  if(hide.test(question))return null;
  const clarification=/мав на увазі|маю на увазі|тобто/iu.test(question)&&context.some(t=>pin.test(t)&&target.test(t));
  if(!clarification&&!(pin.test(question)&&(target.test(question)||/с[иі]нтакс|syntax/iu.test(question))))return;
  for(const text of [question,...(followup||/це[йю]? |його/iu.test(question)?context:[])]){
    const op=operators.find(([regex])=>regex.test(text));
    if(op)return op[1];
  }
  return 'auto';
}

export function learningExample(task:Task):string|undefined {
  const topic=task.learning?.topicId;
  if(task.moduleId!=='postgresql'||!topic||!Object.hasOwn(examples,topic))return undefined;
  return examples[topic];
}
