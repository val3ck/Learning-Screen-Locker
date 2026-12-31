import test from 'node:test';
import assert from 'node:assert/strict';
import {newBoard,validBoard} from '../src/osint/board';
import {canPlay,collect,missions,slots} from '../src/osint/missions';
import {localSearch,pages,people,files,directories,pageById} from '../src/osint/press';

function ids(query:string){
  const {results,error}=localSearch(query);
  assert.ifError(error);
  return results.map(page=>page.id).sort();
}

test('Every clue is reachable through local sources and the case directory has no broken links',()=>{
  const catalog=new Set(pages.map(page=>page.id));
  assert.equal(catalog.size,pages.length);
  for(const page of pages){
    assert.match(page.url,/^[a-z0-9.-]+\.example\//);
    for(const link of page.links)assert.ok(catalog.has(link),page.id+' links to '+link);
  }
  const reachable=new Set(directories.map(page=>page.id));
  for(const id of reachable)for(const next of pageById(id).links)reachable.add(next);
  for(const id of slots)assert.ok(reachable.has(id),'Cannot find '+id+' via links');
  assert.ok(files.some(f=>f.id==='attachment'));
});

test('Name matches lead to both people but publication and employer separate their roles',()=>{
  const namesakes=people.filter(p=>p.title==='Марта Коваль');
  assert.equal(namesakes.length,2);
  const hits=ids('"Марта Коваль"');
  for(const person of namesakes)assert.ok(hits.includes(person.id));
  assert.deepEqual(ids('site:visnyk.example intitle:"Марта Коваль"'),['marta-v']);
  assert.deepEqual(ids('site:linia.example intitle:"Марта Коваль"'),['marta-l']);
  assert.deepEqual(ids('site:linia.example "Л-83"'),['stamp']);
});

test('A search for the exact typo distinguishes the first story from the later repost',()=>{
  const typo=ids('"Маякк"');
  assert.ok(typo.includes('rumor')&&typo.includes('copy'));
  assert.deepEqual(ids('"Маякк" before:2026-09-11'),['rumor']);
  assert.deepEqual(ids('"Маякк" after:2026-09-10 site:khvylia.example'),['copy']);
  assert.ok(!!localSearch('before:2026-09-31').error);
});

test('Case searches narrow a route by outlet, date and format while allowing Latin keyboard variants',()=>{
  assert.deepEqual(ids('site:druk.example Т7'),['poster','sketch']);
  assert.deepEqual(ids('site:druk.example T7 after:2026-09-08 before:2026-09-10'),['poster']);
  assert.deepEqual(ids('site:visnyk.example filetype:txt intitle:Т7'),['draft']);
  assert.deepEqual(ids('site:obriy.example filetype:svg T7'),['base']);
  assert.deepEqual(ids('B-42'),ids('В-42'));
  assert.ok(ids('В-42').includes('old'));
  assert.deepEqual(ids('site:arkhiv.example "В-42"'),['log']);
});

test('Finding a page is not verification and each follow-up requires its own preceding evidence',()=>{
  const b=newBoard();
  assert.deepEqual(slots.filter(id=>canPlay(b.pins,id)).sort(),['copy','draft','poster']);
  assert.equal(collect(b,'log'),false);
  assert.equal(collect(b,'stamp'),false);
  assert.equal(collect(b,'draft'),true);
  assert.equal(collect(b,'draft'),false);
  assert.equal(canPlay(b.pins,'stamp'),false);
  assert.ok(collect(b,'log'));
  assert.ok(collect(b,'poster'));
  assert.ok(collect(b,'stamp'));
  assert.ok(collect(b,'copy'));
  assert.equal(slots.some(id=>canPlay(b.pins,id)),false);
  assert.equal(b.pins.length,Object.keys(missions).length+1);
  assert.ok(validBoard(b));
});
