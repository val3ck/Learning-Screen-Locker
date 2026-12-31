import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdir,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {days} from '../src/osint/catalog';
import {intros} from '../src/osint/trace-guide';
import {fresh,notebook,validProgress} from '../src/osint/progress';
import {briefings,checkTrace,labName,prepareTrace} from '../electron/osint-traces';

test('each case has a public challenge, a separate demo and no client-side answer key',()=>{
  assert.equal(Object.keys(briefings).length,days.length);
  const tools=new Set();
  for(const day of days){
    const t=briefings[day.id];
    assert.ok(t.task&&t.label&&t.hint&&t.names.length);
    assert.equal(new Set(t.names).size,t.names.length);
    assert.ok(t.names.every(f=>/^[a-z0-9_-]+\.(txt|log|csv|json|pdf|jpg)$/.test(f)));
    assert.match(intros[t.tool].demo,/demo\//);
    assert.ok(!('answer' in t)&&!('solution' in t));
    assert.deepEqual(checkTrace(day.id,' '),{ok:false});
    assert.deepEqual(checkTrace(day.id,null),{ok:false});
    tools.add(t.tool);
  }
  assert.equal(tools.size,Object.keys(intros).length);
  assert.equal(checkTrace(3,'  OBRIY   mobility ').ok,true);
  assert.equal(checkTrace(3,'Obriy').ok,false);
  assert.equal(checkTrace(4,'K21.PDF').ok,true);
  assert.equal(checkTrace(4,'k21.pdf or k23.pdf').ok,false);
});
test('old progress remains valid and trace status persists independently from the puzzle',()=>{
  const p=fresh(),n=notebook();
  p.cases[1]=n;n.field={won:true,misses:1,hinted:false};
  assert.ok(validProgress(p,days));
  n.trace={solved:false,draft:'part',misses:1,hinted:true};
  assert.ok(validProgress(JSON.parse(JSON.stringify(p)),days));
  n.trace.draft='x'.repeat(121);
  assert.ok(!validProgress(p,days));
  n.trace.draft='';n.trace.misses=-1;
  assert.ok(!validProgress(p,days));
});
test('upgrading an existing case creates a separate lab and never replaces edited material',async t=>{
  const base=await mkdtemp(path.join(tmpdir(),'recall-folder-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const root=path.join(base,'Справа 01');
  await mkdir(root);
  await writeFile(path.join(root,'index.html'),'learner notes');
  const lab=await prepareTrace(root,days[0]);
  assert.equal(await readFile(path.join(root,'index.html'),'utf8'),'learner notes');
  assert.match(await readFile(path.join(lab,'demo','train.log'),'utf8'),/R2/);
  const file=path.join(lab,briefings[1].names[0]);
  await writeFile(file,'learner version');
  assert.equal(await prepareTrace(root,days[0]),lab);
  assert.equal(await readFile(file,'utf8'),'learner version');
  const other=path.join(base,'other');
  await mkdir(other);
  await symlink(root,path.join(other,labName),'junction');
  await assert.rejects(prepareTrace(other,days[1]),/посиланням/);
});
