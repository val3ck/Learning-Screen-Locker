import assert from 'node:assert/strict';

export async function solveEditor(page,id){
  const host=page.locator('.field-host');
  const el=selector=>host.locator(selector);
  const click=selector=>el(selector).click();
  if(id===13){
    await click('[data-owner="UBO-9"]');
    await click('[data-ed-finish]');
    await click('[data-extract="1"]');
    await click('[data-owner="UBO-4"]');
    await el('[data-share="0"]').fill('50');
    await el('[data-share="1"]').fill('40');
    assert.deepEqual(await el('output').allTextContents(),['40%','32%']);
  }else if(id===14){
    for(const [q,v] of [['0-1',1],['1-4',0],['1-6',2],['2-0',2]]){
      await click('[data-quote="'+q+'"]');
      await click('[data-verdict="'+v+'"]');
    }
  }else if(id===15){
    await el('[data-separator="0"]').selectOption(',');
    await el('[data-separator="1"]').selectOption(';');
    await click('[data-ed-finish]');
    for(const n of [0,1,2])await el('[data-clean="'+n+'"]').check();
    assert.equal(await el('[data-match="true"]').count(),3);
  }else if(id===16){
    for(const [from,term,to] of [[0,'F-24',1],[0,'ЛМ-42',2],[2,'ОБ-17',7],[2,'ОБ-17',3],[2,'signs.obriy.example',4],[4,'L-01',5]]){
      await click('[data-vertex="'+from+'"]');
      await click('[data-pivot="'+term+'"]');
      await click('[data-join="'+to+'"]');
    }
  }else throw Error('Invalid editor case '+id);
  await click('[data-ed-finish]');
}
