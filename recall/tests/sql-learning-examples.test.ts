import assert from 'node:assert/strict';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {catalog} from '../src/modules/postgresql/catalog';
import {nextLesson} from '../src/modules/postgresql/continuation';
import {domains} from '../src/modules/postgresql/fixtures';
import {learningExample} from '../src/modules/postgresql/learning-examples';
import {makeTask} from '../src/modules/postgresql/templates';

test('Syntax examples belong to the current SQL learning step only',()=>{
  const task=makeTask(0,0,42);
  assert.equal(learningExample(task),undefined);
  const learning={topicId:'upsert',title:'Обмеження й upsert',explanation:'INSERT'};
  assert.equal(learningExample({...task,learning:{...learning,topicId:'unknown'}}),undefined);
  assert.equal(learningExample({...task,learning,moduleId:'english'}),undefined);
  assert.match(learningExample({...task,learning})!,/ON CONFLICT \(id\) DO UPDATE\s+SET title = EXCLUDED\.title;/);
});

test('Every SQL lesson has one executable example outside the exercise domains',async()=>{
  const domainTables=domains.flatMap(d=>[d.actors,d.items,d.events,d.lines]);
  const known:string[]=[];
  const db=new PGlite();
  try{
    await db.exec(`
      CREATE TABLE tasks (id integer PRIMARY KEY, title text, priority integer,
        state text, hours integer, notes text, owner_id integer, due_date date,
        details jsonb, tags text[]);
      INSERT INTO tasks (id,title,priority) VALUES (1,'Чернетка',3);
      CREATE TABLE owners (id integer, name text);
      CREATE TABLE fans (id integer);
      CREATE TABLE concerts (id integer);
      CREATE TABLE tickets (fan_id integer, concert_id integer, seats integer, price numeric, paid boolean);
    `);
    for(const [index,topic] of catalog.entries()){
      const lesson=nextLesson(known)!;
      assert.equal(lesson.topicId,topic.id);
      const task={...makeTask(index,0,713),learning:lesson};
      const sql=learningExample(task);
      assert.ok(sql,topic.id);
      assert.equal(learningExample(task),sql);
      assert.doesNotMatch(sql,new RegExp('\\b('+domainTables.join('|')+')\\b','i'),topic.id);
      await db.exec(sql);
      if(topic.id==='upsert'){
        assert.deepEqual((await db.query('SELECT title, priority FROM tasks WHERE id=1')).rows,[{title:'Звіт',priority:3}]);
      }
      known.push(topic.id);
    }
    assert.equal(nextLesson(known),null);
  }finally{await db.close();}
});
