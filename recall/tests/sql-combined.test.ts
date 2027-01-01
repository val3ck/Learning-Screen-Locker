import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {topicIds,expandSkills} from '../src/modules/postgresql/catalog';
import {domains} from '../src/modules/postgresql/fixtures';
import {executeSQL} from '../src/modules/postgresql/engine';
import {generateTasks,makeTask,combineTask,scenarioTask,type SQLPayload} from '../src/modules/postgresql/templates';
import {reviewBrief} from '../src/modules/postgresql/review-brief';
import {reviewSolution} from '../src/modules/postgresql/solution-review';

const known=new Set(topicIds);
test('A familiar catalog requires a complete script without collateral changes',async()=>{
  const task=scenarioTask('delete',1,42,known,'education')!;
  assert.ok(task.topicIds.includes('insert')&&task.topicIds.includes('update'));
  assert.match(task.brief,/courses/);
  assert.match(task.brief,/enrollment_items/);
  const sql=(task.payload as SQLPayload).solution;
  const db=new PGlite();
  try{
    const check=(s:string)=>executeSQL(db,task,s,true);
    assert.equal((await check(reviewSolution(task).recommended.code)).status,'correct');
    assert.equal((await executeSQL(db,task,sql,false)).tables?.[0].rows.length,9);
    for(const skip of ['INSERT','UPDATE','DELETE FROM courses']){
      const partial=sql.split('\n').filter(s=>!s.startsWith(skip)).join('\n');
      assert.equal((await check(partial)).status,'incorrect');
    }
    const extra=await check(sql+" UPDATE students SET city='test';");
    assert.equal(extra.status,'incorrect');
    assert.match(extra.message,/students/);
    const hidden=await check(sql+" UPDATE students SET city='x' WHERE id=7;");
    assert.equal(hidden.status,'incorrect');
    assert.equal(hidden.output?.otherData,true);
    assert.doesNotMatch(hidden.message,/Ірина|Полтава/);
    const directory=scenarioTask('create-table',2,42,known,'education')!;
    const ddl=(directory.payload as SQLPayload).solution;
    assert.equal((await executeSQL(db,directory,ddl,true)).status,'correct');
    for(const wrong of [ddl.replace(' UNIQUE',''),ddl.replace(/CREATE INDEX.*/,'')]){
      assert.equal((await executeSQL(db,directory,wrong,true)).status,'incorrect');
    }
    const report=scenarioTask('join-counts',0,42,known,'library')!;
    const reportSQL=(report.payload as SQLPayload).solution;
    assert.match(reportSQL,/JOIN.*GROUP BY.*ORDER BY/s);
    assert.doesNotMatch(reviewBrief(report)!,/Колонки/);
    assert.equal((await executeSQL(db,report,reviewSolution(report).recommended.code,true)).status,'correct');
    assert.equal((await executeSQL(db,report,"UPDATE books SET price=1;"+reportSQL,true)).status,'incorrect');
  }finally{await db.close();}
});

test('Practice combines known skills, preserves the learning step and varies the database',()=>{
  const fresh=makeTask(topicIds.indexOf('delete'),1,13);
  fresh.learning={topicId:'delete',title:'Видалення',explanation:'Перевір умову.'};
  const before=structuredClone(fresh);
  combineTask(fresh,known);
  assert.deepEqual(fresh,before);
  assert.equal(scenarioTask('delete',0,9,new Set(expandSkills(['delete'])),'education'),undefined);
  const pair=scenarioTask('delete',0,9,new Set(expandSkills(['delete','insert'])),'education')!;
  assert.doesNotMatch((pair.payload as SQLPayload).solution,/UPDATE/);
  const tables=new Set(domains.flatMap(d=>[d.actors,d.items,d.events,d.lines]));
  assert.equal(tables.size,domains.length*4);
  for(const d of domains){
    for(const id of ['aggregates','delete','join-counts']){
      const t=scenarioTask(id,1,7,known,d.id)!;
      assert.doesNotMatch(t.brief+t.title+(t.payload as SQLPayload).solution,/undefined/);
      assert.equal(t.tables[1].name,d.items);
    }
  }
  const set=generateTasks({confirmedTopicIds:topicIds,seed:11,now:new Date().toISOString(),sessions:[],history:{}});
  assert.ok(set.some(t=>(t.payload as SQLPayload).scenario?.kind==='write'));
  assert.ok(set.some(t=>(t.payload as SQLPayload).scenario?.kind==='report'));
});
