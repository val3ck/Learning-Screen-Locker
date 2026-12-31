import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluate,search} from '../src/osint/search';
import type {Check,Source} from '../src/osint/types';

const docs:Source[]=[
  {id:'a',title:'Новий Маяк',url:'map.obriy.example/plan/01.pdf',body:'Ремонт об’єкта ОБ-17',date:'2026-09-15',kind:'Протокол',rows:[['Час','09:05']]},
  {id:'b',title:'Старий маяк',url:'obriy.example/plan/02.pdf',body:'Чернетка',date:'2026-09-14',kind:'Протокол'},
  {id:'c',title:'Старий Маяк',url:'neobriy.example/memo',body:'Новий проєкт',date:'2026-09-16',kind:'Опис',fields:{org:'Трамвай і місто',status:'Резерв'}},
];
const ids=(query:string)=>search(docs,query).results.map(s=>s.id);
const base={q:'Знайди протокол',why:'Чудово',hint:'Звір дату'};

test('Search covers rows, titles and word forms with normalized Ukrainian punctuation',()=>{
  assert.deepEqual(ids(''),['a','b','c']);
  assert.deepEqual(ids('маяк'),['a','b','c']);
  assert.deepEqual(ids('ОБ‑17'),['a']);
  assert.deepEqual(ids('https://map.obriy.example/plan/01.pdf'),['a']);
  assert.deepEqual(ids("об'єкт 09:05"),['a']);
  assert.deepEqual(ids('«новий    МАЯК»'),['a']);
  assert.deepEqual(ids('site:obriy.example'),['a','b']);
  assert.deepEqual(ids('filetype:pdf intitle:старий inurl:plan/'),['b']);
  assert.deepEqual(ids('after:2026-09-14 before:2026-09-16'),['a']);
  assert.deepEqual(ids('org:"трамвай і МІСТО" -status:архів'),['c']);
  assert.deepEqual(ids('org:трамвай'),[]);
});

test('Nested groups, exclusion and default precedence',()=>{
  assert.deepEqual(ids('(НОВИЙ OR старий) маяк -чернетка'),['a','c']);
  assert.deepEqual(ids('старий -проєкт OR об’єкт'),['a','b']);
  assert.deepEqual(ids('-(старий OR (проєкт intitle:новий))'),['a']);
  assert.deepEqual(ids('"OR"'),[]);
});

test('A requested phrase or exclusion matters even if another one produces the same results',()=>{
  const check:Check={...base,answers:['"новий маяк" -чернетка site:obriy.example'],
    query:{ids:['a'],operators:['site:obriy.example','quotes:новий маяк','minus:чернетка']}};
  const grade=(q:string)=>evaluate(check,[q],docs);
  assert.ok(grade('-"чернетка" site:obriy.example «Новий Маяк»').ok);
  assert.match(grade('"новий" -чернетка site:obriy.example').message,/фразою/);
  assert.match(grade('"новий маяк" -інше site:obriy.example').message,/виключити/);
  assert.match(grade('"новий маяк" -чернетка site:map.obriy.example').message,/фільтра site/);
});

test('Invalid search syntax never falls back to listing all the documents',()=>{
  for(const query of ['"', '""','-','--x','()','(а','а)','а OR','OR б','а OR OR б','site:','unknown:foo','before:2025-02-29','('.repeat(18)+'а'+')'.repeat(18),'x'.repeat(1025)]){
    const result=search(docs,query);
    assert.ok(result.error,query);
    assert.deepEqual(result.results,[]);
  }
});

test('Query validator accepts equivalent searches and explains an omitted operator even for the right set',()=>{
  const check:Check={...base,answers:['site:obriy.example ("новий маяк" OR позначка) -чернетка'],query:{ids:['a'],operators:['site','OR','quotes','minus','group']}};
  const grade=(q:string)=>evaluate(check,[q],docs);
  assert.equal(grade(check.answers[0]).ok,true);
  assert.equal(grade('-чернетка (позначка OR "новий маяк") site:obriy.example').ok,true);
  assert.match(grade('site:obriy.example (об’єкт OR позначка) -чернетка').message,/лапки/);
  assert.match(grade('site:obriy.example ("маяк" OR позначка) -ремонт').message,/інші джерела/);
  assert.equal(grade('').ok,false);
});

test('Selections require all and only the correct options, short answers accept listed variants',()=>{
  const multiple:Check={...base,answers:['1','2'],choices:['1','2','3']};
  assert.equal(evaluate(multiple,['2','1'],docs).ok,true);
  for(const attempt of [['1'],['1','1'],['1','2','3']]) assert.equal(evaluate(multiple,attempt,docs).ok,false);
  assert.equal(evaluate({...base,answers:['маяк','Т7']},['  т7 '],[]).ok,true);
  assert.equal(evaluate({...base,answers:['маяк']},[''],[]).ok,false);
});
