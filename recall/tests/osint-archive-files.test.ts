import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareCaseCopy} from '../electron/osint-disk';
import {caseFiles} from '../src/osint/archive-files';
import {logSnapshots} from '../src/osint/log-records';
import {stampRecord} from '../src/osint/stamp-records';
import {portrait} from '../src/osint/portraits';
import {pages,pageById} from '../src/osint/press';
import {routeSvg,printMeta} from '../src/osint/route-art';

test('all T7 sources and originals can be opened from the offline index',()=>{
  const archive=caseFiles();
  const seen=new Set(['index.html']);
  for(const file of seen){
    const content=archive[file];
    assert.ok(content,file);
    assert.doesNotMatch(content,/<script\b|<iframe\b|\bon(?:load|click|error)\s*=|@import\b|url\(\s*['"]?(?:https?:)?\/\//i);
    if(!file.endsWith('.html'))continue;
    assert.ok(content.includes("default-src 'none'"));
    for(const match of content.matchAll(/(?:href|src)="([^"]+)"/g)){
      const link=match[1];
      assert.doesNotMatch(link,/[:\\]|^\//,file);
      const target=path.posix.join(path.posix.dirname(file),link);
      assert.ok(Object.hasOwn(archive,target),file+' → '+target);
      seen.add(target);
    }
  }
  assert.deepEqual(seen,new Set(Object.keys(archive)));
  for(const p of pages){
    const html=archive[p.section+'/'+p.id+'.html'];
    for(const value of [p.publisher,p.date,p.title,p.url,p.body])assert.ok(html.includes(value),p.id);
    for(const target of p.links)assert.ok(html.includes('href="../'+pageById(target).section+'/'+target+'.html"'),p.id+' → '+target);
  }
});

test('T7 sources carry original artwork, distinct portraits, records and snapshots',()=>{
  const archive=caseFiles();
  assert.equal(archive['files/SCAN_09.svg'],routeSvg(true));
  assert.ok(archive['files/SCAN_09.svg'].includes(JSON.stringify(printMeta)));
  assert.equal(archive['files/t7.svg'],routeSvg(false));
  assert.equal(archive['people/marta-v.svg'],portrait('editor'));
  assert.equal(archive['people/marta-l.svg'],portrait('artist'));
  assert.notEqual(archive['people/marta-v.svg'],archive['people/marta-l.svg']);
  assert.equal(archive['files/linia-83.txt'],stampRecord);
  for(const s of logSnapshots)assert.equal(archive['archive/'+s.date+'.txt'],s.body);
  assert.ok(archive['files/42.txt'].includes('В-42'));
  assert.ok(archive['files/night.txt'].includes(pageById('old').body));
  assert.ok(archive['files/17.txt'].includes(pageById('notice').body));
});

test('the full archive survives a real UTF-8 disk export',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'recall-archive-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const files=caseFiles();
  const folder=await prepareCaseCopy(root,files);
  for(const [file,text] of Object.entries(files)){
    assert.equal(await readFile(path.join(folder,file),'utf8'),text,file);
  }
});
