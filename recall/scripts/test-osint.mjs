import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {_electron as electron} from 'playwright';
import {tsImport} from 'tsx/esm/api';

const {days}=await tsImport('../src/osint/catalog.ts',import.meta.url);
const root=await mkdtemp(path.join(tmpdir(),'recall-osint-'));
const env={...process.env,RECALL_DEMO_DATA_DIR:root,RECALL_TEST_CLOCK:'1'};
delete env.ELECTRON_RUN_AS_NODE;
const exe=env.RECALL_TEST_EXE;
let app,page,main;
const errors=[];
async function shot(id){
  if(env.RECALL_OSINT_PREVIEW)await page.screenshot({path:path.join(env.RECALL_OSINT_PREVIEW,id+'.png')});
}
async function launch(){
  app=await electron.launch({executablePath:exe||createRequire(import.meta.url)('electron'),args:exe?['--demo']:['.','--demo'],env,timeout:60000});
  main=await app.firstWindow();
  main.setDefaultTimeout(12000);
  await main.locator('#open-osint').waitFor();
}
async function open(review=false){
  const ready=app.waitForEvent('window',{timeout:15000});
  await main.locator(review==='board'?'#play-osint':review?'#review-osint':'#open-osint').click();
  page=await ready;page.setDefaultTimeout(6000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.locator('h1').waitFor();
}
const click=s=>page.locator(s).first().click();
async function play(){
  await open('board');
  await page.setViewportSize({width:1400,height:910});
  assert.equal(await page.locator('h1').innerText(),'Дві Марти');
  await shot('osint-new-game');
  await click('[data-lead="Т7"]');
  assert.equal(await page.locator('.archive-match').count(),4);
  await click('.archive-match[data-read=draft]');
  await click('[data-add=draft]');
  await page.locator('[data-thread=draft]').dragTo(page.locator('[data-person=editor]'));
  await page.locator('.strings path').waitFor({state:'attached'});
  const handle=await page.locator('[data-drag=draft]').boundingBox();
  await page.mouse.move(handle.x+10,handle.y+12);await page.mouse.down();
  await page.mouse.move(handle.x+62,handle.y+24,{steps:4});await page.mouse.up();
  await page.locator('[data-card=draft].moved').waitFor();
  await click('[data-tab=memo]');
  await page.fill('#board-notes','Ключ В-42');
  await page.close();await open('board');
  await page.setViewportSize({width:1400,height:910});
  await page.locator('[data-card=draft].moved').waitFor();
  assert.equal(await page.locator('.strings path').count(),1);
  await click('[data-tab=memo]');assert.equal(await page.inputValue('#board-notes'),'Ключ В-42');
  await click('[data-game=tidy]');
  for(const [key,id,target] of [['В-42','log','editor'],['Т7','poster','artist'],['Л-83','stamp','artist'],['Маякк','copy','unknown']]){
    await click('.case-tabs [data-tab=archive]');
    await page.fill('#clue',key);await page.press('#clue','Enter');
    await click('.archive-match[data-read='+id+']');
    await click('[data-add='+id+']');
    await click('[data-link='+target+']');
  }
  await click('[data-read=rumor]');await click('[data-link=artist]');
  await click('[data-tab=verdict]');
  for(const [i,v] of ['artist','editor','unknown'].entries())await page.selectOption('[data-claim="'+i+'"]',v);
  await click('[data-game=submit]');
  await page.locator('[data-card=rumor].chosen').waitFor();
  assert.match(await page.locator('.case-folder [role=status]').innerText(),/ниток/);
  await click('[data-person=unknown]');
  assert.equal(await page.locator('.strings path').count(),6);
  await shot('osint-board');
  for(const w of [1140,950,790,465]){
    await page.setViewportSize({width:w,height:800});
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.cut-content')].every(c=>c.scrollHeight<=c.clientHeight+1)),'Card overflow '+w);
  }
  await shot('osint-board-mobile');
  await page.setViewportSize({width:465,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await click('[data-tab=verdict]');await click('[data-game=submit]');
  await page.locator('.seal').waitFor();
  await page.setViewportSize({width:1400,height:910});
  await shot('osint-verdict');
  await click('[data-game=restart]');await click('[data-game=reset]');
  await page.waitForFunction(async()=>{const b=(await window.osint.load()).progress.board;return b.best===2&&b.pins.length===1;});
  await click('[data-act=return]');
  await page.locator('.complete').waitFor();
  console.log('PASS OSINT · game home, drag, links, archive, notes, restore, verdict, replay');
}
async function solve(c){
  if(c.choices){
    for(const a of c.answers)await page.locator('input[name=option]').nth(c.choices.indexOf(a)).check();
  }else await page.locator(c.query?'#search':'#reply').fill(c.answers[0]);
  await click('[data-act=check]');
  await page.locator('.checks .pass').waitFor();
  await click('[data-act=next]');
}
try{
  await launch();await open();
  await page.setViewportSize({width:1400,height:910});
  await shot('osint-first');
  await page.fill('#search','Маяк');
  await page.press('#search','Enter');
  await click('[data-source=d1-post]');
  await page.locator('.paper p').first().evaluate(el=>{
    const i=el.textContent.indexOf('ОБ-17');
    if(i<0)throw Error('Missing document number');
    const range=new Range();range.setStart(el.firstChild,i);range.setEnd(el.firstChild,i+5);
    window.getSelection().removeAllRanges();window.getSelection().addRange(range);
  });
  await click('[data-act=pivot]');
  assert.equal(await page.inputValue('#search'),'ОБ-17');
  await click('[data-source=d1-order]');
  await page.selectOption('#compare','d1-runs');
  for(const id of days[0].evidence)await click('[data-pin="'+id+'"]');
  await page.locator('#notes summary').click();
  await page.fill('#memo','Чернетка редакції');
  for(const c of days[0].checks)await solve(c);
  await page.fill('#report','Розпорядження ОБ-17 переносить посадку. За відомістю шість рейсів уже відбулися.');
  await click('[data-act=mentor]');
  await page.locator('.checks aside').waitFor();
  for(const box of await page.locator('input[name=rubric]').all())await box.check();
  await click('[data-act=finish]');
  await page.locator('.complete').waitFor();
  await page.waitForFunction(async()=>!!(await window.osint.load()).progress.cases[1]?.finished);
  await page.close();
  await main.getByText('1 / 16 СПРАВ',{exact:false}).waitFor();
  await open(true);
  await solve(days[0].cards[0]);
  await page.waitForFunction(async()=>!!(await window.osint.load()).progress.reviews['1.0']);
  await page.close();await main.waitForTimeout(250);await play();
  await app.close();
  await launch();await open();
  await page.locator('.complete').waitFor();
  assert.equal(await page.inputValue('#memo'),'Чернетка редакції');
  assert.equal(await page.locator('.review b').textContent(),'2');
  await click('[data-day="3"]');
  await solve(days[2].checks[0]);
  await click('[data-day="10"]');
  await click('[data-source=d10-photo]');
  await page.selectOption('#compare','d10-map');
  assert.equal(await page.locator('figure svg').count(),2);
  await click('[data-sector="2"]');
  assert.equal(await page.inputValue('#reply'),'2');
  await page.locator('.papers').evaluate(el=>el.scrollIntoView({block:'start'}));
  await shot('osint-map');
  await click('[data-zoom]');
  await page.locator('dialog svg').waitFor();
  await page.keyboard.press('Escape');
  await click('[data-day="11"]');
  await click('[data-source=d11-layers]');
  await page.locator('.slider input').fill('78');
  assert.equal(await page.locator('.layers').evaluate(el=>el.style.getPropertyValue('--cut')),'78%');
  await page.setViewportSize({width:465,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await click('.menu');await click('[data-day="16"]');
  assert.equal(await page.locator('.result').count(),days[15].sources.length);
  if(process.env.RECALL_OSINT_ALL){
    await page.setViewportSize({width:1410,height:930});
    for(const day of days.slice(1)){
      await click('[data-day="'+day.id+'"]');
      const book=(await page.evaluate(()=>window.osint.load())).progress.cases[day.id];
      for(const [i,c] of day.checks.entries()){
        if(book?.solved.includes(i))continue;
        await click('[data-step="'+i+'"]');
        await solve(c);
      }
      for(const id of day.evidence){
        await page.fill('#search','');
        await page.press('#search','Enter');
        await click('[data-source="'+id+'"]');
        await click('[data-pin="'+id+'"]');
      }
      if(day.report){
        await page.fill('#report',day.report.rubric.join('. '));
        for(const box of await page.locator('input[name=rubric]').all())await box.check();
      }
      await click('[data-act=finish]');
      await page.locator('.complete').waitFor();
      await page.waitForFunction(async day=>!!(await window.osint.load()).progress.cases[day]?.finished,day.id);
    }
    assert.equal(await page.locator('nav progress').getAttribute('value'),'16');
    console.log('PASS OSINT Path · all 16 cases completed through the UI');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS OSINT Path · search, pivots, evidence, assessment, notes, repeat, restart, filters, diagrams, narrow screen');
} finally {
  await app?.close().catch(()=>{});
  await rm(root,{recursive:true,force:true,maxRetries:3});
}
