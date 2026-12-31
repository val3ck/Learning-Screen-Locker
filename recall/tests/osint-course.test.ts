import test from 'node:test';
import assert from 'node:assert/strict';
import AI from '../integration/english-ai.cjs';
import {reviewReport} from '../electron/osint-mentor';
import {days} from '../src/osint/catalog';
import {illustrations} from '../src/osint/illustrations';
import {evaluate,search} from '../src/osint/search';
import {notebook,fresh,validProgress,recordReview,dueCards,finish,summary} from '../src/osint/progress';

test('16 complete cases, coherent artifacts and independently solvable questions',()=>{
  assert.deepEqual(days.map(d=>d.id),Array.from({length:16},(_,i)=>i+1));
  const ids=new Set();
  for(const d of days){
    assert.ok(d.brief&&d.theory.length>=2&&d.tip&&d.sources.length>=4&&d.evidence.length>=1,d.title);
    assert.ok(d.checks.length>=3&&d.cards.length>=3&&d.cards.length<=5);
    assert.equal(search(d.sources,'').results.length,d.sources.length);
    for(const s of d.sources){
      assert.ok(!ids.has(s.id)&&/^d\d+-[a-z0-9-]+$/.test(s.id),s.id);ids.add(s.id);
      assert.match(s.url,/^[a-z0-9.-]+\.(?:example|test)(?:\/|$)/i);
      assert.ok(s.title&&s.date&&s.kind&&s.body);
      for(const id of [...d.evidence,...s.links??[]])assert.ok(d.sources.some(x=>x.id===id),id);
      for(const [ip] of JSON.stringify(s).matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g))assert.match(ip,/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/);
    }
    for(const c of [...d.cards,...d.checks]){
      assert.ok(c.hint&&c.why&&c.answers.length,c.q);
      if(c.choices)assert.ok(c.answers.every(a=>c.choices!.includes(a))&&c.answers.length<c.choices.length,c.q);
      for(const a of c.answers){
        const result=evaluate(c,c.choices?c.answers:[a],d.sources);
        assert.ok(result.ok,d.title+' > '+c.q+' '+result.message);
      }
      assert.equal(evaluate(c,[],d.sources).ok,false);
    }
    const n=notebook();
    assert.ok(finish(d,n,true));
    n.solved=d.checks.map((_,i)=>i);
    assert.ok(finish(d,n,true));
    n.pins=[...d.evidence];
    assert.match(finish(d,n,true),/польове завдання/);
    n.field={won:true,hinted:false,misses:0};
    assert.match(finish(d,n,true),/закритої теки/);
    n.trace={solved:true,draft:'доказ',misses:0,hinted:false};
    if(d.report)assert.ok(finish(d,n,false));
    n.report='Два документи містять однакову дату й суперечливі посилання.';
    assert.equal(finish(d,n,true),'');
  }
  for(const [id,svg] of Object.entries(illustrations)){
    assert.ok(ids.has(id)&&svg.includes('<svg'),id);
    assert.doesNotMatch(svg,/<script|foreignObject|href=|onload=|onerror=/i);
  }
  assert.ok(days[15].sources.length>=6&&days[15].report);
});

test('Luna reads feedback after provider fallback without sending credentials in the case context',async()=>{
  const calls:string[]=[];
  const client=new AI.EnglishAI({statisticsPath:'.',env:{},fetchImpl:async(_url:string,options:RequestInit)=>{
    const body=String(options.body);
    assert.ok(body.includes('Лихтар')&&!body.includes('demo-private-key'));
    calls.push(body);
    if(calls.length===1)return Response.json({choices:[]});
    const content=JSON.stringify({answer:'Звір дату з відомістю.'});
    return Response.json({choices:[{message:{content}}]});
  }});
  client.config=()=>({keys:{openai:'demo-private-key',groq:'other-secret-key'},models:{openai:'gpt-6-luna',groq:'demo'},order:['openai','groq'],automaticFallback:true});
  assert.equal(await reviewReport(client,'Лихтар demo-private-key'),'Звір дату з відомістю.');
  assert.equal(calls.length,2);
});

test('Repeat follows active and finished cases, Kyiv dates, calendar and saved progress',()=>{
  const p=fresh(),today='2026-09-14';
  p.cases[1]=notebook();
  assert.equal(dueCards(p,days,today).length,3);
  recordReview(p,'1.0',true,today);
  assert.equal(dueCards(p,days,today).length,2);
  assert.equal(p.reviews['1.0'].due,'2026-09-15');
  recordReview(p,'1.0',true,'2026-09-15');
  assert.equal(p.reviews['1.0'].due,'2026-09-18');
  recordReview(p,'1.0',false,'2026-09-18');
  assert.equal(p.reviews['1.0'].due,'2026-09-19');
  p.active=2;assert.equal(dueCards(p,days,today).length,3);
  p.cases[1].finished=today;
  assert.equal(dueCards(p,days,today).length,5);
  assert.equal(summary(p,days,false).due,0);
  assert.equal(summary(p,days,true).correct,2);
  assert.equal(validProgress(JSON.parse(JSON.stringify(p)),days),true);
  p.cases[1].pins.push('bogus');
  assert.equal(validProgress(p,days),false);
});
