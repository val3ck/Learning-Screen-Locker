import type {PGlite,Results} from '@electric-sql/pglite';
import type {DataTable,ExecutionResult,Task} from '../../core/contracts';
import {domains,fixture} from './fixtures';
import type {SQLPayload} from './templates';
import {orderRequirement,reviewDifferences,stateRequirement} from './review-difference';
import {statements} from './statements';
export function normalize(result:Results<unknown>,ordered=false):string {
  const fields=result.fields||[];
  const rows=result.rows.map(row=>JSON.stringify(fields.map(f=>{
    const value=(row as Record<string,unknown>)[f.name];
    if(f.dataTypeID===1700&&typeof value==='string'&&/^[-]?\d+(?:\.\d+)?$/.test(value))return value.replace(/(\.\d*?[1-9])0+$/,'$1').replace(/\.0+$/,'').replace(/^-0$/,'0');
    return value;
  })));
  return JSON.stringify({fields:fields.map(f=>f.name),rows:ordered?rows:rows.sort()});
}
function tables(results:Results<unknown>[]):DataTable[]{return results.filter(r=>r.fields.length).map((r,i)=>({name:`Результат ${i+1}`,columns:r.fields.map(f=>({name:f.name,type:String(f.dataTypeID)})),rows:r.rows.slice(0,200) as Record<string,unknown>[]}));}
export function outputSample(table?:DataTable) {
  if(!table)return undefined;
  const columns=table.columns.slice(0,12).map(c=>c.name);
  return {columns,count:table.rows.length,rows:table.rows.slice(0,3).map(row=>columns.map(key=>{
    const value=row[key];
    return value===null?'NULL':(typeof value==='object'?JSON.stringify(value):String(value)).slice(0,80);
  }))};
}
// A result set alone cannot tell us whether a sibling table lost rows.
// Snapshots are unordered, since re-inserting an equivalent row may move it.
type Snapshot={fields:string[];rows:string[]};
function changedRow(table:string,reference:string,submission:string){
  const want:Snapshot=JSON.parse(reference),got:Snapshot=JSON.parse(submission);
  if(JSON.stringify(want.fields)!==JSON.stringify(got.fields))return `У ${table} змінилася структура. Збережи початкові колонки.`;
  const keys=want.fields.includes('id')?['id']:['order_id','product_id'];
  const key=(row:unknown[])=>keys.map(k=>k+' = '+row[want.fields.indexOf(k)]).join(', ');
  const actual=new Map<string,unknown[]>();
  for(const line of got.rows){
    const row=JSON.parse(line);
    actual.set(key(row),row);
  }
  for(const line of want.rows){
    const row=JSON.parse(line),id=key(row),match=actual.get(id);
    if(!match)return `У ${table} бракує запису ${id}. Звір додані та видалені рядки.`;
    const field=want.fields.find((_,i)=>JSON.stringify(row[i])!==JSON.stringify(match[i]));
    if(field)return `У ${table} для ${id} відрізняється поле ${field}. Перевір, які записи мала зачепити зміна.`;
    actual.delete(id);
  }
  const extra=actual.keys().next().value;
  return extra?`У ${table} є зайвий запис ${extra}. Звір умову видалення й перелік доданих рядків.`:
    `У ${table} змінилася кількість повторюваних записів.`;
}
function scenarioError(output:NonNullable<ExecutionResult['output']>,preview:DataTable[],key:string,hint:string,otherData:boolean):ExecutionResult{
  if(otherData){
    output.otherData=true;
    hint='На прикладі все збігається, але на інших даних стан бази відрізняється. Звір умови змін та записи, які мали зберегтися.';
  }
  return {status:'incorrect',message:hint,tables:preview,output,diagnostic:{key:otherData?'state':key,hint}};
}
export async function executeSQL(db:PGlite,task:Task,answer:string,check:boolean|'sample'):Promise<ExecutionResult>{
  if(check!=='sample'&&(!answer.trim()||answer.length>100000))return {status:'incorrect',message:'Напиши запит довжиною до 100 000 символів.'};
  const p=task.payload as SQLPayload;const domain=domains.find(d=>d.id===p.domainId);
  if(!domain)throw new Error('Невідомий набір даних.');
  if(check===true&&p.bug){
    const diagnosis=task.diagnosis;
    if(!diagnosis?.line||!diagnosis.kind)return {status:'incorrect',message:'Познач рядок у початковому запиті та вибери тип помилки перед перевіркою.'};
    const line=diagnosis.line===p.bug.line,kind=diagnosis.kind===p.bug.kind;
    if(!line||!kind){
      const hint=!line&&!kind?'Звір запит з умовою ще раз. Переглянь і рядок, і тип помилки.':
        !line?'Тип помилки правильний. Знайди рядок, де вона виникає в початковому запиті.':'Рядок знайдено. Уточни, як саме ця помилка впливає на запит.';
      return {status:'incorrect',message:hint,diagnostic:{key:!line?'review-line':'review-kind',hint}};
    }
  }
  const reset=async(variant:number)=>{
    await db.exec('ROLLBACK;');
    await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await db.exec(fixture(domain,task.seed,variant).sql);
    await db.exec("SET statement_timeout='4000ms'; SET TIME ZONE 'UTC';");
  };
  const tracked=[domain.actors,domain.items,domain.events,domain.lines];
  const capture=async(sql:string)=>{
    let results:Results<unknown>[]=[];const transactionSnapshots:string[]=[];
    if(p.transaction){
      let began=false;
      for(const statement of statements(sql)){
        const head=statement.words[0];
        if(head==='BEGIN'||head==='START'&&statement.words[1]==='TRANSACTION')began=true;
        const ending=['COMMIT','END'].includes(head)?'commit':['ROLLBACK','ABORT'].includes(head)&&!statement.words.includes('TO')?'rollback':null;
        if(ending){if(!began||ending!==p.transaction.end)throw new Error('Перевір початок і спосіб завершення транзакції.');transactionSnapshots.push(normalize(await db.query(`SELECT * FROM ${p.transaction.table} ORDER BY id;`),true));began=false;}
        results.push(...await db.exec(statement.sql));
      }
      if(began||transactionSnapshots.length!==1)throw new Error('Виконай зміни в одній завершеній транзакції.');
    }else results=await db.exec(sql);
    const result=p.verify?await db.query(p.verify):results.at(-1)||{fields:[],rows:[],affectedRows:0};
    const signature=[normalize(result,p.ordered),...transactionSnapshots];
    const state=p.scenario?(await db.exec(tracked.map(name=>'SELECT * FROM public.'+name+';').join('\n')))
      .map(r=>normalize(r)):[];
    if(p.catalog)signature.push(normalize(await db.query(p.catalog)));
    if(p.probes)for(const probe of p.probes){
      let rejected=false;await db.exec('BEGIN;');
      try{await db.exec(probe.sql);}catch{rejected=true;}finally{await db.exec('ROLLBACK;');}
      signature.push(String(rejected));
    }
    return {signature:JSON.stringify(signature),state,tables:tables(p.verify?[result]:results)};
  };
  let preview:DataTable[]=[],checkingOther=false;
  const output:NonNullable<ExecutionResult['output']>={};
  try{
    if(check==='sample'){
      await reset(0);
      const expected=await capture(p.solution);
      return {status:'ran',message:'',output:{expected:outputSample(expected.tables.at(-1))}};
    }
    if(!check){
      await reset(0);
      const results=await db.exec(answer);
      if(p.scenario?.kind==='write'&&p.verify&&!results.some(r=>r.fields.length)){
        // A partial DDL script may not have created the target table yet.
        const view=await db.query(p.verify).catch(()=>undefined);
        if(view)return {status:'ran',message:'Стан таблиці після виконання команд. Для перевірки всіх змін натисни «Перевірити».',tables:tables([view])};
      }
      return {status:'ran',message:'Запит виконано на свіжих навчальних даних. Для оцінки натисни «Перевірити».',tables:tables(results)};
    }
    for(let variant=0;variant<3;variant++){
      checkingOther=variant!==0;
      await reset(variant);const expected=await capture(p.solution);
      // Never send rows, counts or example values from the two hidden datasets to the tutor.
      if(variant===0)output.expected=outputSample(expected.tables.at(-1));
      await reset(variant);const actual=await capture(answer);
      if(variant===0){preview=actual.tables;output.actual=outputSample(preview.at(-1));}
      const changed=expected.state.findIndex((snapshot,i)=>actual.state[i]!==snapshot);
      if(changed>=0){
        const table=tracked[changed];
        const hint=variant!==0?'':p.scenario?.kind==='report'?
          `Звіт має лише читати дані. У таблиці ${table} змінилися записи або колонки.`:
          changedRow(table,expected.state[changed],actual.state[changed]);
        return scenarioError(output,preview,'state:'+table,hint,variant!==0);
      }
      if(actual.signature!==expected.signature){
        const [reference,submission]=[expected,actual].map(value=>JSON.parse(value.signature) as string[]);
        const [want,got]=[reference,submission].map(parts=>JSON.parse(parts[0]));
        const mismatch=JSON.stringify(want.fields)!==JSON.stringify(got.fields)?'columns':
          want.rows.length!==got.rows.length?'count':JSON.stringify(want.rows)===JSON.stringify(got.rows)?'requirements':p.ordered&&JSON.stringify([...want.rows].sort())===JSON.stringify([...got.rows].sort())?'order':'values';
        const hints={requirements:'Звір додаткові умови задачі з дією запиту. Перевір випадок, що стосується однієї вимоги.',columns:'Звір назви й порядок колонок із вимогою вправи.',count:'Візьми один зайвий або відсутній рядок і перевір, чому він проходить твої умови.',
          order:'Перевір порядок рядків і випадок, коли значення однакові.',values:'Візьми один очікуваний рядок і простеж, як формується його значення.'};
        if(variant!==0)output.otherData=true;
        if(p.scenario&&p.catalog){
          const hint=mismatch==='requirements'?
            (reference[1]!==submission[1]?'Звір порядок і типи колонок, обов’язкові поля, первинний ключ та вимоги до індексу.':
              'Перевір унікальність label. Два різні записи з однаковим priority мають бути дозволені.'):
            'Звір колонки та обидва початкові записи в новому довіднику.';
          return scenarioError(output,preview,mismatch,hint,variant!==0);
        }
        if(task.review){
          const requirement=mismatch==='requirements'?stateRequirement(task,reference,submission):
            (mismatch==='order'?orderRequirement(p):undefined)??reviewDifferences(want,got,p.ordered,variant!==0)[0];
          if(requirement)return {status:'incorrect',tables:preview,output,requirement,message:requirement,
            diagnostic:{key:mismatch,hint:requirement}};
        }
        return {status:'incorrect',output,message:variant===0?'Результат ще відрізняється. Звір колонки, умови, значення та потрібний порядок.':'На прикладі все збігається, але після зміни даних — ні. Перевір межі, NULL, зв’язки та підрахунки.',tables:preview,diagnostic:{key:mismatch,hint:hints[mismatch]}};
      }
    }
    return {status:'correct',output,message:p.bug?'Рев’ю пройдено на трьох наборах даних. '+p.bug.explanation:'Правильно на трьох наборах даних. Цю вправу збережено.',tables:preview};
   }catch(error){
    if(checkingOther)return {status:'incorrect',output:{...output,otherData:true},tables:preview,
      message:'На прикладі все збігається, але на інших даних запит завершився помилкою. Перевір граничні значення та NULL.'};
    const pg=error as {code?:string;position?:string};
    const position=Number(pg.position);
    const offset=!p.transaction&&Number.isSafeInteger(position)&&position>=1&&position<=Array.from(answer).length+1?Array.from(answer).slice(0,position-1).join('').length:undefined;
    return {status:check?'incorrect':'error',output,message:error instanceof Error?error.message:String(error),tables:preview,
      ...(pg.code&&offset!==undefined?{diagnostic:{key:pg.code+':'+(answer.slice(offset).match(/^\w+/)?.[0]??''),offset,
        hint:'PostgreSQL зупинився на цьому місці. Прочитай повідомлення рушія й звір сусідні слова запиту.'}}:{})};
  }
}
