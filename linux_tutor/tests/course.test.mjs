import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {lessons} from '../course.mjs';
import {CourseProgress} from '../server.mjs';

test('legacy report is counted once and rejected submissions survive a later pass',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'recall-linux-retries-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const id=lessons[0].id;
  let passed=false;
  const job=async()=>({passed,checks:[{passed,name:'stdout',expected:'ok',actual:passed?'ok':'bad'}]});
  const course=await new CourseProgress(directory,job).load();
  await course.commit({version:1,distro:'test-wsl',completed:{},reports:{[id]:{passed:false}}});
  const source='cat README.txt';
  await course.action({action:'test',id,source});
  assert.equal(course.document.gradeTotals,undefined);
  await course.action({action:'submit',id,source});
  assert.deepEqual(course.document.gradeTotals[id],{checks:2,misses:2});
  passed=true;
  await course.action({action:'submit',id,source});
  const restored=await new CourseProgress(directory,job).load();
  assert.deepEqual(restored.document.gradeTotals,{[id]:{checks:3,misses:2}});
  assert.equal(restored.progress().done,1);
});

test('all 20 lessons have a distinct local check and a fresh grading case',()=>{
  assert.equal(lessons.length,20);
  assert.equal(new Set(lessons.map(row=>row.id)).size,20);
  for(const lesson of lessons){
    assert.ok(lesson.concept&&lesson.task&&lesson.example);
    assert.ok(lesson.steps.length>=3&&lesson.steps.every(step=>step.title&&step.instruction));
    assert.ok(lesson.visible.length&&lesson.control.length);
    assert.notDeepEqual(lesson.visible,lesson.control);
  }
});

test('local tests, untouched submissions, independent grades and retry share one progress record',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'recall-linux-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const lesson=lessons[0],source='cat README.txt';
  assert.equal(lesson.visible[0].stdout,lesson.visible[0].files['README.txt'].trimEnd());
  assert.equal(lesson.control[0].stdout,lesson.control[0].files['README.txt'].trimEnd());
  const submission={id:lesson.id,source,revision:lesson.revision,digest:createHash('sha256').update(source).digest('hex'),
    submission:'abc123'.repeat(5)+'00'};
  let queued=null,failControl=false,technical=false,verifications=0;
  const job=async(distro,action,args,data)=>{
    assert.equal(distro,'test-wsl');
    if(action==='_install'){
      assert.equal(data.course.lessons.length,20);
      assert.equal(data.course.lessons[0].control,undefined);
      return {};
    }
    if(action==='_prepare'){
      assert.equal(data.id,'shell');
      assert.deepEqual(data.files,lesson.visible[0].files);
      assert.equal(data.course.lessons[0].revision,lesson.revision);
      return {folder:'/home/student/recall-labs/shell',files:Object.keys(data.files)};
    }
    if(action==='_inbox'){assert.deepEqual(args,[lesson.id]);return queued;}
    assert.equal(action,'_verify');
    verifications++;
    const isLocal=data.cases===lesson.visible;
    assert.equal(data.source,source);
    assert.ok(isLocal||data.cases===lesson.control);
    if(!isLocal&&technical)throw Error('Unavailable');
    const passed=isLocal||!failControl;
    return {passed,checks:[{passed,name:'expected outcome',expected:'OK',actual:passed?'OK':'wrong'}]};
  };
  const course=await new CourseProgress(directory,job,async()=>['test-wsl']).load();
  assert.equal(course.view().available,0);
  await course.action({action:'install',distro:'test-wsl'});
  const workspace=await course.action({action:'prepare',id:lesson.id,files:{'wrong.txt':'wrong'}});
  assert.deepEqual(workspace.files,['README.txt']);
  await assert.rejects(course.action({action:'prepare',id:'paths'}),/попереднє заняття/);
  await assert.rejects(course.action({action:'test-file',id:lesson.id}),/встав один рядок/);
  assert.equal((await course.action({action:'test',id:lesson.id,source})).report.passed,true);
  assert.equal(course.progress().done,0);
  assert.equal(await course.action({action:'poll',id:lesson.id}),null);
  queued=submission;
  failControl=true;
  const fail=await course.action({action:'import',id:lesson.id});
  assert.equal(fail.report.passed,false);
  assert.equal(course.progress().done,0);
  assert.equal((await course.action({action:'import',id:lesson.id})).report.digest,fail.report.digest);
  assert.equal(verifications,2);
  queued={...submission,submission:'0'.repeat(32)};
  technical=true;
  assert.equal((await course.action({action:'poll',id:lesson.id})).report.technical,true);
  assert.equal(await course.action({action:'poll',id:lesson.id}),null);
  technical=false;
  failControl=false;
  assert.equal((await course.action({action:'import',id:lesson.id})).report.passed,true);
  assert.equal((await course.action({action:'submit',id:lesson.id,source})).report.passed,true);
  assert.equal(course.progress().done,1);
  const restored=await new CourseProgress(directory,job).load();
  assert.equal(restored.progress().done,1);
  assert.equal(restored.view().available,1);
  // One failed CLI grade, one successful retry and one manual submission.
  // Neither the local preview, duplicate inbox reads nor a WSL error count.
  assert.deepEqual(restored.document.gradeTotals[lesson.id],{checks:3,misses:1});
  assert.equal(await restored.action({action:'poll',id:lesson.id}),null);
  assert.deepEqual(restored.document.gradeTotals[lesson.id],{checks:3,misses:1});
});
