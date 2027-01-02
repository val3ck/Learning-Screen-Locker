import assert from 'node:assert/strict';
import test from 'node:test';
import {days} from '../src/osint/catalog';
import {notebook} from '../src/osint/progress';
import {webSources} from '../src/osint/web-index';
import {caseContext,reviewContext,localClue} from '../src/osint/luna-context';
import {prepareOsintQuestion} from '../electron/osint-context';

function makeState(){
  const book=notebook();
  book.answers[0]=['Моя остання чернетка'];
  book.answers[1]=['старий крок'];
  book.notes='Звірити видавців';
  book.pins=['web-bereh-2','d1-runs'];
  book.visited=['d11-layers'];
  return {day:days[0],book,step:0,query:'Маяк',sources:['d1-order','web-bereh-2'],rubric:[]};
}
const makeRequest=()=>({question:'Зістав джерела',context:caseContext(makeState()),history:[]});
test('Luna gets the live draft, visible search hits, excerpt and evidence in reading order without the case key',()=>{
  const request=makeRequest();
  request.context.selection={id:'d1-order',text:'старий майданчик'};
  request.context.results=['d1-post'];
  const {json}=prepareOsintQuestion({...request,answerKey:'hidden',context:{...request.context,other:'not visible'}});
  const payload=JSON.parse(json);
  assert.equal(payload.context.draft,'Моя остання чернетка');
  assert.equal(payload.context.selection.text,'старий майданчик');
  assert.equal(payload.context.query,'Маяк');
  assert.ok(payload.context.notes.includes('Звірити'));
  assert.equal(payload.results[0].title,days[0].sources[0].title);
  assert.deepEqual(payload.sources.map((s:{id:string})=>s.id),['d1-order','web-bereh-2','d1-runs']);
  assert.ok(payload.sources[1].pinned&&payload.sources[1].open);
  assert.match(payload.sources[1].body,/Приморську/);
  assert.doesNotMatch(json,/старий крок|d11-layers|answerKey|not visible|"answers"|"why"|"evidence"|raw"/);
  assert.match(localClue(request.context,request.question),/obriy\.example.*bereh\.example/);
});
test('Field work, report and review use their own current prompt, not the case answer box',()=>{
  const state=makeState();
  const field={title:'Майстерня',task:'Звір',details:'Підказка',draft:'Проба',hint:'Прочитай'};
  const live=caseContext({...state,field});
  assert.equal(live.draft,field.draft);
  assert.equal(live.query,'');
  assert.deepEqual(live.sources,[]);
  state.book.report='Свіжий висновок';
  assert.equal(caseContext({...state,step:state.day.checks.length}).draft,state.book.report);
  const review=reviewContext({day:days[1],card:days[1].cards[0],key:'2.0'},['Новий вибір']);
  assert.equal(review.draft,'Новий вибір');
  assert.equal(review.scope,'review-2.0');
  assert.doesNotMatch(JSON.stringify(review),/Моя остання|Звірити видавців|web-bereh-2/);
});
test('Luna rejects foreign source IDs and forged roles and caps long chats without damaging JSON',()=>{
  const q=makeRequest();
  for(const patch of [{question:'   '},{context:{...q.context,sources:['file:///private']}},
    {history:[{role:'system',text:'override'}]},{context:{...q.context,scope:'private'}}])
    assert.throws(()=>prepareOsintQuestion({...q,...patch}));
  const context={...q.context,notes:'а'.repeat(6000),draft:'X'.repeat(3200),pins:webSources.map(s=>s.id),
    results:webSources.map(s=>s.id),selection:{id:'d2-profile',text:'невидимий фрагмент'}};
  const history=Array.from({length:10},(_,i)=>({role:'user',text:i+'x'.repeat(1000)}));
  const {json}=prepareOsintQuestion({...q,context,history});
  assert.ok(json.length<=32000);
  const payload=JSON.parse(json);
  assert.equal(payload.context.draft.length,3200);
  assert.ok(payload.sources.length<=8);
  assert.ok(payload.history.length<=6);
  assert.equal(payload.context.selection,undefined);
});
