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

export function learningExample(task:Task):string|undefined {
  const topic=task.learning?.topicId;
  if(task.moduleId!=='postgresql'||!topic||!Object.hasOwn(examples,topic))return undefined;
  return examples[topic];
}
