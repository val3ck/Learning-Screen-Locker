import test from 'node:test';
import assert from 'node:assert/strict';
import {diffAssistContent,emptyAssistVersions,makeAssistRevision,validAssistVersions} from '../src/core/assist-versions';

const content=(prompt:string)=>({course:'Node.js',lessonId:'lesson-1',taskId:'task-1',title:'Normalize input',prompt});

test('Assist revisions are immutable, scoped, numbered, and retain the configured history window',()=>{
  let state=emptyAssistVersions();
  const revisions=[];
  for(let i=1;i<=4;i++){
    const result=makeAssistRevision(state,{...content(`Prompt ${i}`),scope:'Node.js:lesson-1:task-1'},`revision-${i}`,new Date(`2026-12-0${i}T00:00:00Z`),2);
    state=result.state;revisions.push(result.revision);
  }
  assert.deepEqual(state.entries.map(item=>item.version),[3,4]);
  assert.equal(state.entries.some(item=>item.id==='revision-1'),false);
  assert.equal(revisions[0].prompt,'Prompt 1','created revisions are immutable values');
  assert.equal(validAssistVersions(state),true);
  assert.equal(validAssistVersions({...state,entries:[{...state.entries[0],prompt:42}]}),false);
});

test('Assist rollback is a new revision and diff shows the changed prompt',()=>{
  const scope='Docker:day-1:exercise-1';
  const first=makeAssistRevision(emptyAssistVersions(),{...content('Use a named volume.'),scope},'v1');
  const second=makeAssistRevision(first.state,{...content('Use a bind mount.'),scope},'v2');
  const rollback=makeAssistRevision(second.state,{...content(first.revision.prompt),scope,source:'rollback',parentId:first.revision.id},'v3');
  assert.equal(rollback.revision.version,3);
  assert.equal(rollback.revision.source,'rollback');
  assert.equal(rollback.revision.parentId,'v1');
  assert.equal(second.revision.prompt,'Use a bind mount.','rollback must not mutate an earlier revision');
  assert.ok(diffAssistContent(second.revision,rollback.revision).some(line=>line.includes('Use a named volume.')));
});

test('Assist revision storage redacts API credentials and enforces text limits',()=>{
  const result=makeAssistRevision(emptyAssistVersions(),{...content('Never store sk-abcdefghijklmnop'),scope:'English:lesson:writing',changeNote:'Clarified the task prompt.'},'safe');
  assert.equal(result.revision.prompt,'Never store [redacted]');
  assert.equal(result.revision.changeNote,'Clarified the task prompt.');
  assert.equal(validAssistVersions({...result.state,entries:[{...result.revision,changeNote:'x'.repeat(601)}]}),false);
  assert.throws(()=>makeAssistRevision(emptyAssistVersions(),{...content('x'.repeat(12001)),scope:'English:lesson:writing'},'too-long'));
});
