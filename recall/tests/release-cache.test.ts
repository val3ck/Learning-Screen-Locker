import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile,mkdir,mkdtemp,readFile,readdir,realpath,rm,symlink,utimes,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, {type TestContext} from 'node:test';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const windowsOnly={skip:process.platform!=='win32'};

async function fixture(t:TestContext){
  const root=await realpath(await mkdtemp(path.join(os.tmpdir(),'recall-cache-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const script=path.join(root,'scripts','trim-releases.ps1');
  await mkdir(path.dirname(script));
  await copyFile(new URL('../scripts/trim-releases.ps1',import.meta.url),script);
  const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const trim=(...args:string[])=>exec(ps,['-NoProfile','-ExecutionPolicy','Bypass','-File',script,...args],{cwd:root,windowsHide:true});
  const entries=async ()=>(await readdir(root)).sort();

  async function build(name:string,day?:number){
    const directory=path.join(root,name);
    const resources=path.join(directory,'win-unpacked','resources');
    const archive=path.join(resources,'app.asar');
    const executable='test executable';
    const payload='archive content for '+name;
    const extra='other packaged assets'.repeat(50);
    await mkdir(resources,{recursive:true});
    await writeFile(path.join(directory,'win-unpacked','SQL Recall.exe'),executable);
    await writeFile(archive,payload);
    await writeFile(path.join(resources,'assets.bin'),extra);
    const metadata=JSON.stringify({
      schema:1,product:'sql-recall',exeBytes:Buffer.byteLength(executable),archiveBytes:Buffer.byteLength(payload),
      exeSha256:hash(executable),archiveSha256:hash(payload),
    });
    const marker=path.join(directory,'release-ready.json');
    if(day!==undefined){
      await writeFile(marker,metadata);
      const readyAt=new Date(Date.UTC(2026,0,day));
      await utimes(marker,readyAt,readyAt);
    }
    return {name,directory,resources,archive,marker,payload,bytes:Buffer.byteLength(executable+payload+extra+metadata)};
  }
  return {root,trim,entries,build};
}

test('Windows release cache previews by default and evicts in readiness order down to the exact byte budget',windowsOnly,async t=>{
  const {build,entries,trim}=await fixture(t);
  // Neither creation order nor the random directory suffix determines recency.
  const latest=await build('release-local-A7bc01',4);
  await build('release-local-zzzz99',1);
  const previous=await build('release-local-B6de02',3);
  await build('release-local-yyyy88',2);
  const before=await entries();
  const budget=latest.bytes+previous.bytes;
  await trim('-Apply');
  assert.deepEqual(await entries(),before);
  await trim('-MaxBytes',String(budget));
  assert.deepEqual(await entries(),before);
  await trim('-Apply','-MaxBytes',String(budget));
  assert.deepEqual(await entries(),[latest.name,previous.name,'scripts']);
  await trim('-Apply','-MaxBytes',String(budget));
  assert.deepEqual(await entries(),[latest.name,previous.name,'scripts']);
  await trim('-Apply','-MaxBytes',String(budget-1));
  assert.deepEqual(await entries(),[latest.name,'scripts']);
});

test('Windows release cleanup protects pinned and newest verified builds, unrelated data and junctions',windowsOnly,async t=>{
  const {root,build,entries,trim}=await fixture(t);
  const keep=await build('release-local-keep01',1);
  const expired=await build('release-local-old002',2);
  await build('release-local-new003',3);
  const broken=await build('release-local-bad004',4);
  await writeFile(broken.archive,'x'.repeat(broken.payload.length));
  const invalid=await build('release-local-bad005',5);
  await writeFile(invalid.marker,'{');
  await build('release-local-wip006');
  await build('release');
  await build('release-local-manual-copy',1);
  const custom=await build('release-local-usr007',1);
  await writeFile(path.join(custom.directory,'notes.txt'),'my notes');
  const linked=await build('release-local-lnk008',1);
  const target=path.join(root,'outside-builds');
  await mkdir(target);
  await writeFile(path.join(target,'sentinel'),'untouched');
  await symlink(target,path.join(linked.resources,'external'),'junction');
  const before=await entries();
  await assert.rejects(trim('-Apply','-MaxBytes','0'));
  await assert.rejects(trim('-Apply','-MaxBytes','1','-Keep','scripts'));
  assert.deepEqual(await entries(),before);
  await trim('-Apply','-MaxBytes','1','-Keep',keep.name);
  assert.deepEqual(await entries(),before.filter(name=>name!==expired.name));
  assert.equal(await readFile(path.join(custom.directory,'notes.txt'),'utf8'),'my notes');
  assert.equal(await readFile(path.join(linked.resources,'external','sentinel'),'utf8'),'untouched');
});
