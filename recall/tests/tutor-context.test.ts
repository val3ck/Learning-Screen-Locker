import assert from 'node:assert/strict';
import test from 'node:test';
import {tutorExcerpt,tutorPayload} from '../../shared/tutor-luna.js';

test('Tutor keeps the current editor and task within the provider budget',()=>{
  const current={id:'exercise',text:'Task '+'.'.repeat(9000)+' goal',
    work:'Unsaved changes '+'.'.repeat(5000)+' last error'};
  const payload=tutorPayload(current,true);
  assert.ok(payload.length<=5000);
  assert.match(payload,/^Unsaved changes[\s\S]+last error\nTask[\s\S]+goal$/);
  const skipped=tutorPayload(current,false);
  assert.doesNotMatch(skipped,/Unsaved changes|last error/);
  assert.equal(skipped,tutorPayload({...current,work:undefined},true));
});

test('Tutor excerpts keep the cursor position even in the middle of a long file',()=>{
  const text='first'+'.'.repeat(5000)+'here'+'.'.repeat(5000)+'end';
  for(const needle of ['first','here','end']){
    const excerpt=tutorExcerpt(text,1900,text.indexOf(needle));
    assert.ok(excerpt.length<=1900 && excerpt.includes(needle));
    assert.match(excerpt,/omitted/);
  }
  assert.equal(tutorExcerpt('unchanged',100,3),'unchanged');
});
