import assert from 'node:assert/strict';
import test from 'node:test';
import {days} from '../src/osint/catalog';
import {findPages,matchingWords} from '../src/osint/finder';
import {pages} from '../src/osint/press';
import {evaluate,search} from '../src/osint/search';
import {webSources,webById,siteCount} from '../src/osint/web-index';
import {evidenceFeedback,fresh,notebook,validProgress} from '../src/osint/progress';
import {library,marked} from '../src/osint/ui';

const first=days[0].sources;
const hits=(q:string)=>findPages(first,q).results.map(s=>s.id);

test('Discovery needs a real search, malformed filters never expose the catalog',()=>{
  for(const query of ['','   ','…','якого немає','у на де','"','site:','bad:query','x'.repeat(1025)]){
    assert.deepEqual(hits(query),[],query);
  }
  assert.match(findPages(first,'site:').error??'',/значення/);
});

test('Free text rewards titles, accepts inflections and does not mix similar IDs',()=>{
  assert.equal(hits('  Маяку? ')[0],'d1-post');
  assert.equal(hits('ОБ‑17')[0],'d1-order');
  assert.deepEqual(hits('Т7'),hits('t7'));
  assert.deepEqual(hits('Т77'),[]);
  assert.deepEqual(hits('зупинка маяк T7'),['d1-order']);
  assert.deepEqual(hits('де синій павільйон?'),['d1-order']);
  assert.deepEqual(findPages(pages,'Марту Коваль').results.slice(0,2).map(p=>p.id),['marta-v','marta-l']);
});

test('Every exact page path works, including all archived copies and no lookalike paths',()=>{
  for(const sources of [...days.map(d=>d.sources),pages]){
    for(const page of sources){
      const matching=sources.filter(s=>s.url===page.url);
      for(const prefix of ['','https://']){
        assert.deepEqual(findPages(sources,prefix+page.url).results,matching,page.url);
      }
    }
  }
});

test('Strict operator exercises preserve the same hits and validation as the checker',()=>{
  for(const day of days){
    for(const check of day.checks.filter(c=>c.query)){
      const query=check.answers[0];
      assert.deepEqual(findPages(day.sources,query),search(day.sources,query),query);
      assert.equal(evaluate(check,[query],webSources).ok,true,query);
      assert.deepEqual(findPages(webSources,query).results.map(s=>s.id).sort(),[...check.query!.ids].sort(),query);
    }
  }
  assert.deepEqual(findPages(pages,'site:visnyk.example filetype:txt T7').results.map(s=>s.id),['draft']);
  assert.deepEqual(findPages(pages,'B-42'),findPages(pages,'В-42'));
  assert.deepEqual(hits('site:obriy.example -архів "Маяк"'),['d1-order']);
});

test('A new case has a starting lead without any indexed pages in the search UI',()=>{
  const leads=['Маяк','ЛМ-42','"синій павільйон"','покажчик','/signs','obriy.example','заявка','паспорт',
    'P-09','панорама','навіс','@promin','ЛМ-42','чернетка','сповіщення','@iskra'];
  for(const d of days){
    const html=library(d,notebook(),'','','',{origin:'search'});
    assert.doesNotMatch(html,/data-source=|data-article=|data-file=/);
    for(const s of d.sources)assert.equal(html.includes(s.url),false,s.url);
    assert.ok(findPages(d.sources,leads[d.id-1]).results.length,d.title);
  }
  assert.equal(marked('<img src=x>','img'),'&lt;<mark>img</mark> src=x&gt;');
});

test('Visited pages are case-specific and older pinned collections work without history',()=>{
  const n=notebook(),p=fresh();
  p.cases[1]=n;
  n.pins=['d1-order'];
  const recent=()=>library(days[0],n,'','','',{origin:'visited'});
  assert.ok(validProgress(p,days));
  assert.match(recent(),/data-source="d1-order"/);
  n.visited=['d1-post','d1-order'];
  assert.ok(validProgress(p,days));
  assert.equal(recent().match(/data-source=/g)?.length,2);
  assert.doesNotMatch(recent(),/d1-runs/);
  n.visited.push('d2-profile','web-bereh-2');
  n.pins.push('web-bereh-2');
  assert.ok(validProgress(p,days));
  assert.match(recent(),/data-source="d2-profile"/);
  assert.match(recent(),/data-source="web-bereh-2"/);
  assert.doesNotMatch(library(days[1],notebook(),'','','',{origin:'visited'}),/data-source=/);
  for(const invalid of [['d1-post','d1-post'],['unknown']]){
    n.visited=invalid;
    assert.equal(validProgress(p,days),false);
  }
});

test('All cases and the press archive share one neutral index with unrelated publishers',()=>{
  assert.ok(siteCount>=36);
  assert.equal(webById.size,webSources.length);
  for(const s of [...days.flatMap(d=>d.sources),...pages])assert.equal(webById.get(s.id),s);
  const ids=(q:string)=>findPages(webSources,q).results.map(s=>s.id);
  for(const id of ['d1-order','d16-order','web-bereh-2'])assert.ok(ids('ОБ-17').includes(id));
  assert.ok(ids('Маяк Лиманськ').includes('d1-order'));
  assert.ok(!ids('Маяк Лиманськ').includes('web-bereh-1'));
  const all=ids('Т7');
  assert.ok(all.length>30);
  for(const day of days){
    const view=library(day,notebook(),'Т7','','',{origin:'search',page:2});
    assert.deepEqual([...view.matchAll(/data-source="([^"]+)"/g)].map(hit=>hit[1]),all.slice(10,20));
  }
});

test('A plausible ferry notice can be kept as a lead but cannot prove a different city’s bus change',()=>{
  const n=notebook();
  n.pins=['web-bereh-2','d1-runs'];
  assert.ok(evidenceFeedback(days[0],n));
  for(const order of ['d1-order','d16-order']){
    n.pins=[order,'d1-runs'];
    assert.equal(evidenceFeedback(days[0],n),'');
  }
  n.pins=['d1-order','d16-order','d1-runs'];
  assert.ok(evidenceFeedback(days[0],n));
});

test('Snippet highlights retain source spelling and skip filters and negatives',()=>{
  assert.deepEqual(matchingWords('Маяку, Т7. Т7, ОБ‑17!','маяк T7 ОБ-17'),['Маяку','Т7','ОБ‑17']);
  assert.deepEqual(matchingWords('site intitle Маяк старий новий проєкт','intitle:"Маяк" -старий -(новий OR проєкт)'),['Маяк']);
  assert.deepEqual(matchingWords('Марта Коваль',''),[]);
});
