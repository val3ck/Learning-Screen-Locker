import assert from 'node:assert/strict';
import test from 'node:test';
import {days} from '../src/osint/catalog';
import {fieldFiles} from '../src/osint/field-files';
import {fresh,notebook,validProgress,finish} from '../src/osint/progress';
import {practices} from '../src/osint/practices';

test('Each local field kit has all original documents, links and structured data',()=>{
  assert.equal(new Set(Object.values(practices).map(([tool])=>tool)).size,days.length);
  for(const d of days){
    const kit=fieldFiles(d);
    assert.ok(kit['index.html'].includes(practices[d.id][0]));
    for(const s of d.sources){
      assert.ok(kit[s.id+'.txt'].includes(s.body)&&kit[s.id+'.html']);
      if(s.rows?.length)assert.ok(kit['fields.csv'].includes(s.title));
      if(s.raw&&s.kind!=='HTML')assert.deepEqual(JSON.parse(kit[s.id+'.json']),JSON.parse(s.raw));
    }
    for(const [name,content] of Object.entries(kit)){
      if(!name.endsWith('.html'))continue;
      assert.doesNotMatch(content,/<script\b|<iframe\b|(?:href|src)="(?:https?:|\/|\.\.)/i);
      for(const [,file] of content.matchAll(/(?:href|src)="([^"]+)"/g)){
        assert.ok(Object.hasOwn(kit,file)||d.sources.some(s=>s.kind==='PDF'&&file===s.id+'.pdf'),file);
      }
    }
  }
});
test('Legacy finished days, replay, invalid lab state and a missed investigation',()=>{
  const p=fresh(),d=days[0],n=notebook();
  n.pins=d.evidence.slice();n.solved=d.checks.map((_,i)=>i);
  n.report='Оригінальний висновок у вже перевіреній справі редакції.';
  p.cases[1]=n;
  assert.match(finish(d,n,true),/польове/);
  n.finished='2026-09-15';
  assert.equal(validProgress(p,days),true);
  assert.equal(finish(d,n,true),'');
  n.field={won:true,hinted:true,misses:3};
  assert.equal(validProgress(p,days),true);
  assert.equal(n.finished,'2026-09-15');
  n.field.misses=-1;
  assert.equal(validProgress(p,days),false);
});
