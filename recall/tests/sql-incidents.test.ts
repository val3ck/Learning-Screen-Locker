import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {topicIds} from '../src/modules/postgresql/catalog';
import {bugKinds,bugScenarios,reviewQueue} from '../src/modules/postgresql/bug-scenarios';
import {executeSQL} from '../src/modules/postgresql/engine';
import {reviewSolution} from '../src/modules/postgresql/solution-review';
import type {SQLPayload} from '../src/modules/postgresql/types';
import type {SessionRecord} from '../src/core/contracts';

test('SQL review rotates incidents and checks the original line, diagnosis, and repair independently',async()=>{
  const known=new Set(topicIds),all=bugScenarios(known,12);
  assert.ok(all.length>=19);
  assert.equal(new Set(all.map(t=>t.templateId)).size,all.length);
  const selection=reviewQueue(known,[],24);
  assert.equal(selection.length,3);
  const history=[{moduleId:'postgresql',startedAt:new Date().toISOString(),tasks:selection}] as SessionRecord[];
  assert.ok(reviewQueue(known,history,24).every(t=>!selection.some(s=>s.templateId===t.templateId)));
  assert.equal(bugScenarios(new Set(['select']),4).length,0);
  const db=new PGlite();
  try{
    for(const task of all){
      const {bug,solution}=task.payload as SQLPayload;
      assert.ok(bug&&bugKinds[bug.kind]);
      const check=(s:string)=>executeSQL(db,task,s,true);
      assert.equal((await check(solution)).status,'incorrect');
      task.diagnosis={line:bug.line+1,kind:bug.kind};
      assert.equal((await check(solution)).diagnostic?.key,'review-line');
      task.diagnosis={line:bug.line,kind:'other'};
      assert.equal((await check(solution)).diagnostic?.key,'review-kind');
      task.diagnosis.kind=bug.kind;
      assert.notEqual((await check(task.starter)).status,'correct',task.templateId);
      assert.equal((await check(reviewSolution(task).recommended.code)).status,'correct',task.templateId);
    }
  }finally{await db.close();}
});