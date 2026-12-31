import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareCaseCopy} from '../electron/osint-disk';

async function root(t:TestContext){
  const dir=await mkdtemp(path.join(tmpdir(),'recall-osint-disk-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}

test('offline practice folder keeps student edits and additions after reopening',async t=>{
  const base=await root(t);
  const files={'index.html':'Дві Марти','sites/видання.html':'Вісник','images/r7.svg':'<svg/>'};
  const dir=await prepareCaseCopy(base,files);
  assert.ok(path.isAbsolute(dir));
  for(const [name,text] of Object.entries(files))assert.equal(await readFile(path.join(dir,name),'utf8'),text);
  await writeFile(path.join(dir,'index.html'),'Зіставив дві версії');
  await writeFile(path.join(dir,'notes.txt'),'В-42');
  assert.equal(await prepareCaseCopy(base,files),dir);
  assert.equal(await readFile(path.join(dir,'index.html'),'utf8'),'Зіставив дві версії');
  assert.equal(await readFile(path.join(dir,'notes.txt'),'utf8'),'В-42');
});

test('invalid case entries never create files outside the copy or leave a partial copy',async t=>{
  const base=await root(t);
  for(const key of ['../out.txt','sites/../out.txt','/out.txt','D:/out.txt','..\\out.txt','page.html:stream','/','NUL.txt']){
    await assert.rejects(prepareCaseCopy(base,{[key]:'x'}),/назва/);
  }
  await assert.rejects(prepareCaseCopy(base,{'site':'test','site/index.html':'test'}));
  assert.deepEqual(await readdir(base),[]);
});

test('a redirected practice folder is never opened or modified',async t=>{
  const base=await root(t);
  const dir=await prepareCaseCopy(base,{'page.txt':'document'});
  await rm(dir,{recursive:true});
  const elsewhere=await root(t);
  await symlink(elsewhere,dir,'junction');
  await assert.rejects(prepareCaseCopy(base,{'page.txt':'x'}),/посиланням/);
  assert.deepEqual(await readdir(elsewhere),[]);
});
