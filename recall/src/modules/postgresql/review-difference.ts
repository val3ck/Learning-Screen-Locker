import type {Task} from '../../core/contracts';
import type {TaskPlan} from './ai-task-text';
import type {SQLPayload} from './types';

// The AI plan has structured sort keys. Local templates (including saved
// sessions) have a small, fixed set of outer ORDER BY clauses. Never quote
// arbitrary SQL or window ordering as an output requirement.
export function orderRequirement(payload:SQLPayload) {
  const rules=(payload.ai?.plan as TaskPlan|undefined)?.orderBy;
  const keys=rules?.map(r=>({column:r.column,desc:r.direction==='DESC'})) ?? [];
  if(!payload.ai) {
    const order=payload.solution.match(/\bORDER\s+BY\s+([\w\s,.]+?)(?:\s+LIMIT\s+\d+)?\s*;?\s*$/i);
    if(!order)return;
    for(const key of order[1].split(',')) {
      const match=key.trim().match(/^(?:\w+\.)?([a-z_]\w*)(?:\s+(ASC|DESC))?$/i);
      if(!match)return;
      keys.push({column:match[1],desc:match[2]?.toUpperCase()==='DESC'});
    }
  }
  if(!keys.length)return;
  return 'Команді потрібен такий порядок рядків — '+keys.map(k=>
    '«'+k.column+'» '+(k.desc?'за спаданням':'за зростанням')
  ).join(', за однакових значень — ')+'.';
}

// When the visible result matches, the remaining evidence is the state
// before COMMIT/ROLLBACK, the database catalog or a validation probe.
export function stateRequirement(task:Task,expected:string[],actual:string[]) {
  const p=task.payload as SQLPayload;
  if(p.transaction)return 'Перевір стан до завершення транзакції. '+task.brief.split('\n\n').at(-1);
  if(task.templateId.startsWith('views:'))return 'Команда має отримати збережене представлення, яке відображає зміни у вихідних даних.';
  if(!task.templateId.startsWith('create-table:')||!p.catalog)return;
  const field=/^create-table:[12]/.test(task.templateId)?'label':'body';
  const probe=p.probes?.find((_,i)=>expected[i+2]!==actual[i+2]);
  if(probe) {
    if(!probe.reject)return 'Має бути достатньо заповнити лише «'+field+'». Номер створюється автоматично.';
    if(/\(id,/.test(probe.sql))return 'Значення «id» завжди генерує база. Вона має відхиляти номер, заданий вручну.';
    if(/NULL/.test(probe.sql))return 'Запис без значення «'+field+'» має бути відхилений.';
    if(/priority/.test(probe.sql))return 'Таблиця має відхиляти від’ємне значення «priority».';
    if(/\(''\)/.test(probe.sql))return 'Порожній текст у «'+field+'» неприпустимий.';
    return 'Два записи з однаковим значенням «'+field+'» додати не можна.';
  }
  const {rows}=JSON.parse(actual[1]) as NormalizedOutput;
  if(!rows.includes('["p"]'))return 'Команда очікує, що «id» буде первинним ключем.';
  if(!rows.includes('["u"]'))return 'Для «'+field+'» потрібне обмеження унікальності.';
  return 'Звір обмеження таблиці. '+task.brief.split('\n\n').at(-1);
}

// Use the engine's normalized rows. Reformatting the DataTable preview here
// would lose numeric normalization, multiplicity and rows after the preview limit.
interface NormalizedOutput { fields: string[]; rows: string[] }

function counts(rows: string[]) {
  const result = new Map<string, number>();
  for (const row of rows) result.set(row, (result.get(row) ?? 0) + 1);
  return result;
}

function columnRequirements(want: string[], got: string[], hidden: boolean): string[] {
  // Keep only requested occurrences while comparing order. An extra column
  // or a misspelt alias must not make every following column seem misplaced.
  const needed = counts(want), extras = new Set<string>();
  const pending = got.filter(name => {
    const remaining = needed.get(name) ?? 0;
    if (!remaining) { extras.add(name); return false; }
    needed.set(name, remaining - 1);
    return true;
  });
  const requests: string[] = [];
  for (let i = 0; i < want.length; i++) {
    const name = want[i];
    const index = pending.indexOf(name);
    if (index >= 0) pending.splice(index, 1);
    if (index === 0 || (index > 0 && got[i] === name)) continue;
    const position = i === 0 ? 'першою' : `на позиції ${i + 1} зліва`;
    requests.push(index < 0
      ? `У звіті бракує колонки з назвою «${name}». Вона має бути ${position}.`
      : `Команді потрібно, щоб колонка «${name}» була ${position}.`);
  }
  for (const name of extras) {
    // Don't echo arbitrary SQL expressions, literals or quoted student aliases.
    if (want.includes(name)) requests.push(`Колонка «${name}» повторюється зайвий раз. Прибери зайві копії.`);
    else if (!hidden && /^[\p{L}_][\p{L}\p{N}_$]{0,62}$/u.test(name)) {
      requests.push(`Колонка «${name}» не входить до потрібного звіту.`);
    } else {
      requests.push('У звіті є зайві колонки. Залиш лише потрібні команді.');
      break;
    }
  }
  return requests;
}

function formatCell(value: unknown) {
  if (value === null) return 'NULL';
  const text = JSON.stringify(value).replace(/\s+/g, ' ');
  return text.length > 40 ? text.slice(0, 39) + '…' : text;
}

function rowCount(n: number) {
  if (n % 100 >= 11 && n % 100 <= 14) return `${n} рядків`;
  if (n % 10 === 1) return `${n} рядок`;
  if ([2, 3, 4].includes(n % 10)) return `${n} рядки`;
  return `${n} рядків`;
}

/** Corrections for a failed output check, in the order a learner can address them.
 * Empty means the output matches, even if a separate schema or transaction probe failed.
 */
export function reviewDifferences(want: NormalizedOutput, got: NormalizedOutput, ordered: boolean, hidden = false): string[] {
  const columns = columnRequirements(want.fields, got.fields, hidden);
  if (columns.length) return columns;

  const expected = counts(want.rows), actual = counts(got.rows);
  const missing = [...expected.keys()].find(row => (actual.get(row) ?? 0) < expected.get(row)!);
  const requests: string[] = [];
  if ([...actual].some(([row, n]) => expected.has(row) && n > expected.get(row)!)) {
    requests.push('У звіті є зайві копії одного й того самого рядка. Перевір, де запис повторюється.');
  }
  if ([...expected].some(([row, n]) => actual.has(row) && n > actual.get(row)!)) {
    requests.push('У звіті бракує повторів одного з рядків. Збережи кожен потрібний збіг, навіть якщо значення однакові.');
  }
  if (want.rows.length !== got.rows.length) {
    requests.push(hidden
      ? got.rows.length > want.rows.length
        ? 'На інших даних у звіт потрапили зайві рядки. Перевір умови відбору.'
        : 'На інших даних у звіті бракує рядків. Перевір, які записи відсіюються.'
      : `На цих даних команда очікує ${rowCount(want.rows.length)}. Зараз у звіті ${rowCount(got.rows.length)}.`);
    return requests;
  }
  if (missing !== undefined) {
    if (hidden) return requests.length ? requests : ['На інших даних кількість рядків збігається, але їхні значення відрізняються. Перевір, які дані мають стояти поруч.'];
    const row: unknown[] = JSON.parse(missing);
    const example = want.fields.map((field, i) => `«${field}» = ${formatCell(row[i])}`);
    requests.push(`Кількість рядків правильна. В одному рядку звіту очікуємо ${example.join(', ')}.`);
    return requests;
  }
  // Same multiset. Only an ordered task can fail solely on row position.
  if (!ordered) return [];
  const index = want.rows.findIndex((row, i) => row !== got.rows[i]);
  if (index < 0) return [];
  const order = 'Усі записи правильні, але команда очікує інший порядок рядків.';
  if (hidden) return [order];
  const left: unknown[] = JSON.parse(want.rows[index]), right: unknown[] = JSON.parse(got.rows[index]);
  const col = left.findIndex((v, i) => JSON.stringify(v) !== JSON.stringify(right[i]));
  return [`${order} У рядку №${index + 1} для «${want.fields[col]}» очікуємо ${formatCell(left[col])}.`];
}
