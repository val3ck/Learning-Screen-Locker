import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {_electron as electron} from 'playwright';
import {tsImport} from 'tsx/esm/api';
import {solveTrace} from './field-traces.mjs';
import {solveInventory} from './field-inventory.mjs';
import {solveMedia} from './field-media.mjs';
import {solveEditor} from './field-editor.mjs';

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
  // Keep Playwright's animation frames running even when the desktop is occluded.
  const args=[...(exe?[]:['.']),'--demo','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows','--disable-features=CalculateNativeWinOcclusion'];
  app=await electron.launch({executablePath:exe||createRequire(import.meta.url)('electron'),args,env,timeout:60000});
  main=await app.firstWindow();
  main.setDefaultTimeout(12000);
  await main.locator('#open-osint').waitFor();
}
async function open(review=false){
  const ready=app.waitForEvent('window',{timeout:15000});
  await main.locator(review==='board'?'#play-osint':review?'#review-osint':'#open-osint').click();
  page=await ready;page.setDefaultTimeout(20000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error'&&/Content Security Policy|Refused to frame|archive\.js/i.test(msg.text()))console.error(msg.text().slice(0,240));});
  await page.locator('h1').waitFor();
}
const click=s=>page.locator(s).first().click();
const site=id=>page.frameLocator('iframe[data-ready][data-article="'+id+'"]');
const follow=(id,target)=>site(id).locator('a[data-id="'+target+'"]').first().click();
// Use words a player can learn from the brief or a discovery, never hidden source URLs.
const clues={
  'd1-order':'ОБ-17','d1-runs':'відомість',
  'd2-profile':'профіль','d2-files':'вкладення','d2-copy':'властивості',
  'd3-final':'site:obriy.example filetype:pdf "синій павільйон" -чернетка',
  'd4-a':'пандус','d4-b':'прохід',
  'd5-old':'2022','d5-mid':'2024','d5-new':'2026',
  'd6-history':'історія','d6-zone':'зона','d6-act':'перенесення',
  'd7-request':'заявка','d7-current':'CT','d7-card':'каталог',
  'd8-plan':'паспорт','d8-board':'мережа','d8-log':'журнал',
  'd9-original':'P-09','d9-log':'фотослужби',
  'd10-photo':'панорама','d10-map':'схема','d10-beacon':'фототека',
  'd11-layers':'шарів','d11-shadow':'тіні','d11-sun':'сонце',
  'd12-build':'збірки','d12-a':'@promin','d12-c':'канал','d12-graph':'графік',
  'd13-bid':'закупівлі','d13-graph':'граф','d13-owner':'власника',
  'd14-ai':'чернетка','d14-test':'протокол','d14-shift':'диспетчера',
  'd15-alert':'сповіщення','d15-public':'експорт','d15-ir':'реагування',
  'd16-post':'@iskra','d16-archive':'архівна','d16-order':'розпорядження','d16-inventory':'інвентарна','d16-photo':'F-24','d16-reg':'постачальника',
};
async function askLuna(question){
  const input=page.locator('#ol-chat textarea');
  const count=await page.locator('.ol-item.assistant').count();
  await input.fill(question);
  await input.press('Enter');
  const answer=page.locator('.ol-item.assistant').nth(count);
  await answer.waitFor({timeout:4500});
  assert.match(await answer.innerText(),/Локальна підказка/);
  return answer;
}
async function searchSites(q){
  await page.fill('#search',q);
  await page.press('#search','Enter');
}
async function openHit(id){
  const hit='.result[data-source="'+id+'"]';
  while(!await page.locator(hit).count()){
    const next=page.locator('.finder-pages button').filter({hasText:'Далі'});
    assert.ok(await next.count(),'Missing result '+id);
    await next.click();
  }
  await click(hit);
}
async function discover(q,id){
  await searchSites(q);
  await openHit(id);
}
async function searchCase(q){
  await page.fill('#press-q',q);
  await page.press('#press-q','Enter');
}
async function investigate(id){
  if(id==='draft'){
    await click('[data-disk]');
    await page.locator('.disk-result').filter({hasText:'Копія'}).waitFor();
    const folder=path.join(root,'Recall OSINT - Дві Марти');
    assert.match(await readFile(path.join(folder,'index.html'),'utf8'),/Дві Марти/);
    assert.match(await readFile(path.join(folder,'files/SCAN_09.svg'),'utf8'),/druk.example\/proofs\/83/);
    await click('[data-area=people]');
    assert.equal(await page.locator('.press-item').count(),0);
    await searchCase('"Марта Коваль"');
    assert.ok(await page.locator('.press-item').count()>2);
    await click('.press-item[data-open=marta-v]');
    await click('[data-clip]');
    await click('[data-step="-1"]');await click('[data-step="1"]');
    await click('[data-add=marta-v]');
    await click('[data-area=people]');await click('.press-item[data-open=marta-l]');
    await click('[data-add=marta-l]');
    assert.equal(await page.locator('.press-pair h3 mark').count(),4);
    await shot('osint-comparison');
    await click('.press-pair [data-open=marta-v]');
    await follow('marta-v','visnyk');
    await site('visnyk').locator('.site-text').waitFor();
    await shot('osint-source');
    await searchCase('site:visnyk.example filetype:txt T7');
    assert.equal(await page.locator('.press-item').count(),1);
    await click('.press-item[data-open=draft]');
  }else if(id==='poster'){
    await searchCase('"Хто злив макет"');
    await click('.press-item[data-open=rumor]');
    await follow('rumor','attachment');
    await site('attachment').locator('.site-visual svg').waitFor();
    await click('[data-properties]');
    await shot('osint-metadata');
    await click('[data-meta] [data-open=poster]');
  }else if(id==='stamp'){
    await click('[data-area=people]');
    await searchCase('"Марта Коваль"');
    await click('.press-item[data-open=marta-l]');
    await follow('marta-l','linia');
    await follow('linia','stamp');
  }else{
    await searchCase(id==='log'?'В-42':'"Маякк" after:2026-09-10');
    await click('.press-item[data-open='+id+']');
  }
  await click('[data-examine='+id+']');
  if(id==='draft'){
    await shot('osint-proof');
    for(const s of ['stop','temp','exit'])await click('[data-strip='+s+']');
    await click('[data-proof-check]');await click('[data-proof-slot="2"]');
    await click('[data-strip=boarding]');await click('[data-proof-check]');
  }else if(id==='log'){
    await shot('osint-log');
    await click('[data-snapshot="12"]');await click('[data-credit=V42]');
    await click('[data-snapshot="13"]');await click('[data-credit=V42]');
  }else if(id==='stamp'){
    await shot('osint-stamp');
    await click('[data-imprint=early]');await click('[data-imprint=final]');
    await click('[data-credit=artist]');
  }else if(id==='poster'){
    await shot('osint-route');
    await click('[data-stop=park]');await click('[data-stop=mayak]');await click('[data-route-flip]');
  }else if(id==='copy'){
    await shot('osint-echo');
    for(const item of ['copy','rumor'])await click('[data-echo='+item+'] [data-word="Маякк"]');
    await click('[data-order=rumor]');await click('[data-order=copy]');
  }
  await click('[data-collected]');
  await page.locator('[data-card='+id+']').waitFor();
}
async function play(){
  await open('board');
  await page.setViewportSize({width:1400,height:910});
  assert.equal(await page.locator('h1').innerText(),'Дві Марти');
  await shot('osint-new-game');
  await click('[data-game=explore]');
  assert.equal(await page.locator('.press-item').count(),0);
  await searchCase('site:obriy.example inurl:orders/17');
  await click('.press-item[data-open=d1-order]');
  await site('d1-order').locator('.site-text').waitFor();
  await click('.case-workshop .ol-launch');
  await click('.ol-context summary');
  assert.match(await page.locator('.ol-preview').innerText(),/Організація посадки/);
  await askLuna('Що відомо про джерело?');
  await page.keyboard.press('Escape');
  await click('[data-area=recent]');
  assert.equal(await page.locator('.press-item[data-open=d1-order]').count(),1);
  await page.keyboard.press('Escape');
  await click('[data-lead="Т7"]');
  assert.ok((await page.locator('.press-item').count())>4);
  await searchCase('"Марта Коваль"');
  assert.equal(await page.locator('.press-item[data-open^=marta-]').count(),2);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.pinboard [data-play]:disabled').count(),2);
  await click('.pinboard [data-play=draft]');
  for(const width of [430,1400]){
    await page.setViewportSize({width,height:910});
    assert.ok(await page.locator('.case-workshop').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Workshop overflow '+width);
  }
  await shot('osint-folder');
  await investigate('draft');
  await page.locator('[data-thread=draft]').dragTo(page.locator('[data-person=editor]'));
  await page.locator('.strings path').waitFor({state:'attached'});
  const handle=await page.locator('[data-drag=draft]').boundingBox();
  await page.mouse.move(handle.x+10,handle.y+12);await page.mouse.down();
  await page.mouse.move(handle.x+62,handle.y+24,{steps:4});await page.mouse.up();
  await page.locator('[data-card=draft].moved').waitFor();
  await click('[data-tab=memo]');
  assert.match(await page.inputValue('#board-notes'),/visnyk.example\/authors/);
  await page.fill('#board-notes','Ключ В-42');
  await page.close();await open('board');
  await page.setViewportSize({width:1400,height:910});
  await page.locator('[data-card=draft].moved').waitFor();
  assert.equal(await page.locator('.strings path').count(),1);
  await click('[data-tab=memo]');assert.equal(await page.inputValue('#board-notes'),'Ключ В-42');
  await click('[data-game=tidy]');
  await click('[data-game=explore]');await click('[data-area=compare]');
  assert.equal(await page.locator('.press-pair').count(),2);
  await click('[data-drop=marta-v]');await click('[data-drop=marta-l]');
  await page.keyboard.press('Escape');
  for(const [id,target] of [['log','editor'],['poster','artist'],['stamp','artist'],['copy','unknown']]){
    await click('.pinboard [data-play='+id+']');
    await investigate(id);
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
  console.log('PASS OSINT · offline investigation, local files, profiles, search, metadata, 5 leads, visual puzzles, drag, links, archive, notes, restore, verdict, replay');
}
async function solveField(id){
  const board=page.locator('#field');
  const label=await board.locator('h2').innerText();
  console.log('Field '+id+' · '+label);
  assert.equal(await board.locator('[data-file]').count(),0);
  if(process.env.RECALL_OSINT_ALL){
    await board.locator('[data-act=folder]').click();
    const dir=path.join(root,'Recall OSINT - '+String(id).padStart(2,'0'));
    await board.locator('[data-act=folder]:enabled').waitFor({timeout:25000});
    assert.match(await readFile(path.join(dir,'index.html'),'utf8'),/OSINT PATH/);
    for(const s of days[id-1].sources.filter(s=>s.kind==='PDF')){
      const bytes=await readFile(path.join(dir,s.id+'.pdf'));
      assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
      assert.ok(bytes.length>3000);
    }
  }
  if(id===1){
    assert.equal(await page.locator('.result, .library [data-source], .library iframe').count(),0);
    await searchSites('   ');
    assert.equal(await page.locator('.result').count(),0);
    await searchSites('далекі зорі');
    await page.locator('.find-empty').waitFor();
    await click('.find-help summary');
    await click('[data-filter="filetype:pdf"]');
    assert.equal(await page.inputValue('#search'),'далекі зорі filetype:pdf');
    await click('[data-act=clear]');
    await searchSites('Маяку');
    assert.equal(await page.locator('.result').count(),10);
    assert.ok(await page.locator('.result[data-source^=web-]').count());
    await shot('osint-finder');
    await click('.finder-pages [data-page="2"]');
    await page.locator('.finder-pages [aria-current=page][data-page="2"]').waitFor();
    await page.selectOption('#search-order','oldest');
    await page.locator('.finder-pages [aria-current=page][data-page="1"]').waitFor();
    await page.selectOption('#search-order','rank');
    await openHit('d1-post');
    await page.locator('.paper').waitFor();
    assert.equal(await page.locator('#compare option[value^=d1-]').count(),0);
    await page.selectOption('#compare','find');
    await searchSites('відомість');
    await click('[data-act=cancel-pair]');
    await page.locator('[data-article=d1-post]').first().waitFor();
    await click('[data-pin=d1-post]');
    assert.equal(await board.locator('[data-file]').count(),1);
    await click('[data-act=back]');
    assert.equal(await page.inputValue('#search'),'Маяку');
    await click('#field [data-file=d1-post]');
    await click('#field [data-remove=d1-post]');
    assert.equal(await page.locator('[data-pin=d1-post]').getAttribute('aria-pressed'),'false');
    await click('[data-act=visited]');
    assert.equal(await page.locator('.result').count(),1);
    await click('[data-act=clear]');
  }
  await click('#field [data-act=investigate]');
  const tool=page.locator('.field-dialog:not(.trace-dialog)');
  await tool.waitFor();
  await page.setViewportSize({width:410,height:810});
  assert.ok(await tool.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Field '+id+' overflows a narrow screen');
  await page.setViewportSize({width:1400,height:910});
  await shot('osint-lab-'+id);
  const el=s=>tool.locator(s);
  const run=s=>el(s).click();
  if(id===1){
    await el('[data-scan]').press('End');
    await el('form input').fill('ОБ-17');
    await click('.field-dialog .ol-launch');
    await click('.ol-context summary');
    assert.match(await page.locator('.ol-preview').innerText(),/ОБ-17/);
    await askLuna('Як користуватися інструментом?');
    await page.keyboard.press('Escape');
    assert.ok(await tool.isVisible());
    await el('form input').press('Enter');
    await run('[data-hit=d1-order]');
    await run('[data-stop="-60"]');
    assert.match(await el('.field-feedback').innerText(),/напрямок/);
    await run('[data-stop="120"]');
  }else if(id===2){
    await run('[data-pack]');
    for(const i of [0,1,2,3,5])await run('[data-switch="'+i+'"]');
    await run('[data-pack]');
  }else if(id===3){
    for(const i of [0,2,5,6])await run('[data-token="'+i+'"]');
    await run('[data-hit=d3-final]');
  }else if(id===4){
    await el('[data-low]').press('ArrowRight');await el('[data-high]').press('ArrowLeft');
    await el('[data-mode]').selectOption(' OR ');
    await run('[data-window]');
  }else if(id<=8)await solveInventory(page,id);
  else if(id<=12)await solveMedia(page,id);
  else await solveEditor(page,id);
  await run('[data-resume]');
  await solveTrace(page,id,root,exe,shot);
  await tool.waitFor({state:'detached'});
  await page.waitForFunction(async id=>(await window.osint.load()).progress.cases[id]?.field?.won,id);
  await board.getByText('Зіграти ще раз').waitFor();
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
  await page.fill('#reply','Перша спроба');
  await click('.ol-launch');
  await click('.ol-context summary');
  await page.waitForFunction(()=>document.querySelector('.ol-preview').innerText.includes('Перша спроба'));
  await page.fill('#reply','Друга спроба');
  await page.waitForFunction(()=>document.querySelector('.ol-preview').innerText.includes('Друга спроба'));
  await click('.ol-context summary');
  await askLuna('Я заплутався. Куди дивитися?');
  await click('.os-luna [data-move]');
  assert.ok((await page.locator('#ol-chat').boundingBox()).x<30);
  await shot('osint-luna');
  await click('.os-luna [data-move]');
  await click('[data-day="2"]');
  await page.waitForFunction(()=>!document.querySelector('.ol-item'));
  await click('[data-day="1"]');
  await page.locator('.ol-item.assistant').waitFor();
  await click('.os-luna [data-clear]');
  await click('.os-luna [data-hide]');
  assert.equal(await page.inputValue('#reply'),'Друга спроба');
  await page.fill('#reply','');
  await solveField(1);
  await page.fill('#search','Маяк');
  await page.press('#search','Enter');
  await openHit('d1-post');
  await site('d1-post').locator('.site-text').evaluate(el=>{
    const i=el.textContent.indexOf('ОБ-17');
    if(i<0)throw Error('Missing document number');
    const range=new Range();range.setStart(el.firstChild,i);range.setEnd(el.firstChild,i+5);
    window.getSelection().removeAllRanges();window.getSelection().addRange(range);
  });
  await click('[data-act=ask-luna]');
  await page.locator('.ol-chips button').filter({hasText:'Поясни виділене'}).waitFor({timeout:4000});
  const reply=await askLuna('Що означає ця позначка?');
  assert.match(await reply.innerText(),/ОБ-17/);
  await click('.os-luna [data-hide]');
  await click('[data-act=pivot]');
  assert.equal(await page.inputValue('#search'),clues['d1-order']);
  await openHit('d1-order');
  const notice=site('d1-order');
  await notice.locator('.site-text').waitFor();
  const from=await page.locator('iframe[data-article="d1-order"]').getAttribute('src');
  assert.match(from,/^http:\/\/127\.0\.0\.1:\d+\//);
  const standalone=await fetch(from);
  assert.equal(standalone.status,200);
  assert.ok((await standalone.text()).includes('ОБ-17'));
  await notice.locator('.site-home').click();
  await notice.locator('.site-index [data-id="d1-old"]').waitFor();
  await click('.site-return');
  await notice.locator('.site-text').waitFor();
  await page.locator('.site-toolbar').evaluate(el=>el.scrollIntoView({block:'start'}));
  await shot('osint-hosted');
  assert.equal(await page.locator('#compare option[value=d1-runs]').count(),0);
  await page.selectOption('#compare','find');
  await discover(clues['d1-runs'],'d1-runs');
  assert.equal(await page.inputValue('#compare'),'d1-runs');
  assert.equal(await page.inputValue('#search'),clues['d1-order']);
  await site('d1-runs').locator('.site-details').waitFor();
  await notice.locator('.site-text').waitFor();
  assert.equal(new URL(await page.locator('iframe[data-article="d1-runs"]').getAttribute('src')).origin,new URL(from).origin);
  console.log('PASS local articles, site index, shared listener and standalone HTML');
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
  await page.locator('#field').getByText('Зіграти ще раз').waitFor();
  assert.equal(await page.locator('#field [data-file]').count(),2);
  await click('[data-act=visited]');
  assert.equal(await page.locator('.result').count(),3);
  await click('.result[data-source=d1-order]');
  await page.selectOption('#compare','d1-runs');
  await site('d1-runs').locator('.site-details').waitFor();
  assert.equal(await page.locator('.review b').textContent(),'2');
  await click('[data-day="2"]');
  await discover('site:bereh.example ОБ-17','web-bereh-2');
  const ferry=site('web-bereh-2').locator('.site-text');
  await ferry.waitFor();
  assert.match(await ferry.innerText(),/Приморську/);
  await click('[data-pin=web-bereh-2]');
  await page.selectOption('#compare','find');
  await discover('ОБ-17','d16-order');
  await site('d16-order').locator('.site-text').waitFor();
  await ferry.waitFor();
  await click('.ol-launch');
  const comparison=await askLuna('Зістав джерела');
  assert.match(await comparison.innerText(),/bereh\.example.*obriy\.example/);
  await shot('osint-luna-compare');
  await page.keyboard.press('Escape');
  await click('[data-pin=d16-order]');
  await shot('osint-network');
  await click('[data-day="3"]');
  assert.equal(await page.locator('#field [data-file]').count(),0);
  await click('[data-day="2"]');
  await click('[data-act=visited]');
  assert.equal(await page.locator('.result').count(),2);
  await click('#field [data-remove=web-bereh-2]');
  await click('#field [data-remove=d16-order]');
  await click('[data-day="3"]');
  await solve(days[2].checks[0]);
  await click('[data-day="10"]');
  await discover('панорама','d10-photo');
  await page.selectOption('#compare','find');
  await discover('схема','d10-map');
  await site('d10-photo').locator('figure svg').waitFor();
  await site('d10-map').locator('[data-sector="2"]').click();
  await page.waitForFunction(()=>document.querySelector('#reply')?.value==='2');
  assert.equal(await page.inputValue('#reply'),'2');
  await page.locator('.papers').evaluate(el=>el.scrollIntoView({block:'start'}));
  await shot('osint-map');
  await site('d10-photo').locator('[data-zoom]').click();
  await page.locator('dialog svg[role=img]').waitFor();
  await page.keyboard.press('Escape');
  await click('[data-day="11"]');
  await discover('шарів','d11-layers');
  await site('d11-layers').locator('.slider input').fill('78');
  assert.equal(await site('d11-layers').locator('.layers').evaluate(el=>el.style.getPropertyValue('--cut')),'78%');
  await page.setViewportSize({width:465,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.ok(await site('d11-layers').locator('body').evaluate(el=>el.scrollWidth<=innerWidth+1));
  await click('.menu');await click('[data-day="16"]');
  assert.equal(await page.locator('.result, [data-file]').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await searchSites('@iskra');
  await page.locator('.result').first().waitFor();
  await page.locator('.library').evaluate(el=>el.scrollIntoView({block:'start'}));
  await shot('osint-compact');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.RECALL_OSINT_ALL){
    await page.setViewportSize({width:1410,height:930});
    for(const day of days.slice(1)){
      await click('[data-day="'+day.id+'"]');
      await solveField(day.id);
      const book=(await page.evaluate(()=>window.osint.load())).progress.cases[day.id];
      for(const [i,c] of day.checks.entries()){
        if(book?.solved.includes(i))continue;
        await click('[data-step="'+i+'"]');
        await solve(c);
      }
      for(const id of day.evidence){
        await discover(clues[id],id);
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
    console.log('PASS OSINT Path · all 16 tools, exported kits & cases completed through the UI');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS OSINT Path · search, pivots, evidence, assessment, notes, repeat, restart, filters, diagrams, narrow screen');
} finally {
  await app?.close().catch(()=>{});
  await rm(root,{recursive:true,force:true,maxRetries:3});
}
