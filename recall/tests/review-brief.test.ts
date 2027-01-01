import test from 'node:test';
import assert from 'node:assert/strict';
import { compileAIRecord } from '../src/modules/postgresql/ai-plan';
import { topicIds } from '../src/modules/postgresql/catalog';
import { domains } from '../src/modules/postgresql/fixtures';
import { reviewBrief } from '../src/modules/postgresql/review-brief';
import { combineTask, makeTask, VARIANTS_PER_TOPIC } from '../src/modules/postgresql/templates';

test('every local variant gets a business request without changing its SQL contract', () => {
  const seen = new Set<string>();
  for (const [seed,domain] of domains.entries()) {
    for (const [index,topic] of topicIds.entries()) {
      for (let v=0;v<VARIANTS_PER_TOPIC;v++) {
        const task = makeTask(index,v,seed,1,domain.id);
        const original = structuredClone(task);
        const text = reviewBrief(task);
        assert.ok(text && text.length < 240, task.templateId);
        assert.doesNotMatch(text, /\b(?:undefined|SELECT|WHERE|FROM|JOIN|GROUP BY|ORDER BY|LIMIT|AS)\b/i);
        assert.notEqual(text,task.brief);
        assert.deepEqual(task,original);
        seen.add(task.title.split(' · ')[0]);
        if (['where','boolean','ranges','having','cte'].includes(topic)) {
          for (const number of task.brief.match(/\d{2,}/g) ?? []) assert.ok(text.includes(number),task.templateId);
        }
      }
    }
  }
  assert.equal(seen.size,domains.length);
});

test('stock filters survive combination without imposing the output layout up front',()=>{
  const task = makeTask(topicIds.indexOf('columns'),0,0,1,'library');
  combineTask(task,new Set(['where','ordering']));
  const brief = reviewBrief(task)!;
  assert.match(brief,/книжок/);
  assert.match(brief,/в наявності/);
  assert.doesNotMatch(brief,/name|price|stock|порядку|зростанням/);
  const joins = reviewBrief(makeTask(topicIds.indexOf('joins'),0,0,1,'library'))!;
  assert.match(joins,/покупок/);
  assert.match(joins,/ім’я/);
  assert.doesNotMatch(joins,/customer_id|order_id|members|purchases/);
});

test('AI requests preserve context, filters, names and top selection but hide SQL and aliases',()=>{
  const task = compileAIRecord({
    intent:{key:'k',topicId:'top',seed:15,domainId:'library',difficulty:2},
    provider:'mock',model:'test',generatedAt:'2026-01-01',
    draft:{key:'k',title:'Звіт для команди',context:'Клуб планує розсилку.',plan:{
      from:'members',select:[{expr:'members.name'},{expr:'members.city',as:'customer_city'}],
      where:{left:'members.city',op:'=',value:'Львів'},
      orderBy:[{column:'name',direction:'ASC'}],limit:3,
    }},
  },topicIds);
  const brief = reviewBrief(task)!;
  assert.match(brief,/Клуб планує розсилку/);
  assert.match(brief,/ім’я учасника/);
  assert.match(brief,/Львів/);
  assert.match(brief,/перші 3/);
  assert.doesNotMatch(brief,/customer_city|members\.|Колонки результату/);
});

test('a complete business request replaces the join and grouping recipe',()=>{
  const context='Команда книжкового клубу хоче бачити кожного учасника та кількість його замовлень, включно з тими, хто ще нічого не замовляв.';
  const task=compileAIRecord({
    intent:{key:'b',topicId:'join-counts',seed:15,domainId:'library',difficulty:2},
    provider:'mock',model:'test',generatedAt:'2026-01-01',
    draft:{key:'b',title:'Активність учасників',context,plan:{
      from:'members',joins:[{type:'LEFT',table:'purchases',left:'members.id',right:'purchases.customer_id'}],
      select:[{expr:'members.name'},{expr:{fn:'COUNT',arg:'purchases.id'},as:'order_count'}],
      groupBy:['members.id','members.name'],
    }},
  },topicIds);
  assert.equal(reviewBrief(task),context);
});

test('unknown variants and learning tasks keep the existing detailed brief',()=>{
  const task=makeTask(0,0,0);
  assert.equal(reviewBrief({...task,learning:{topicId:'select',title:'Урок',explanation:'Пояснення'}}),null);
  assert.equal(reviewBrief({...task,templateId:'columns:ai:x'}),null);
  assert.equal(reviewBrief({...task,templateId:'select:0:mystery'}),null);
  assert.equal(reviewBrief({...task,moduleId:'english'}),null);
  assert.equal(reviewBrief({...task,payload:{domainId:'library',ai:{}}}),null);
});
