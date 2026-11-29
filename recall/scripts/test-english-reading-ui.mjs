import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'recall-reading-ui-'));
const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const executable=process.env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron');
const app=await electron.launch({executablePath:executable,args:[...(process.env.RECALL_TEST_EXE?[]:['.']),'--demo'],env,timeout:60000});
try{
  const page=await app.firstWindow({timeout:60000});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await app.evaluate(({BrowserWindow,screen})=>{
    const win=BrowserWindow.getAllWindows().find(window=>window.webContents.getURL().includes('/index.html'));
    for(const method of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[method]=()=>{};
    const primary=screen.getPrimaryDisplay(),bounds={x:primary.bounds.x+primary.bounds.width,y:primary.bounds.y,width:800,height:600};
    screen.getAllDisplays=()=>[primary,{...primary,id:primary.id+999,bounds,workArea:bounds}];
  });
  await page.locator('#nav-english').click();
  const settings=page.locator('#en-ai-settings');
  await settings.locator('summary').first().click();
  const order=()=>settings.locator('[data-provider-order]').evaluateAll(rows=>rows.map(row=>row.dataset.providerOrder));
  const original=await order();
  assert.deepEqual(original,['opencode-go','openai','gemini','openrouter','xai','groq']);
  const moveGroqUp=settings.getByRole('button',{name:'Move Groq up',exact:true});
  await moveGroqUp.press('Enter');
  await moveGroqUp.press('Enter');
  const custom=['opencode-go','openai','gemini','groq','openrouter','xai'];
  assert.deepEqual(await order(),custom);
  assert.equal(await settings.getByRole('button',{name:'Move Grok · xAI down',exact:true}).isDisabled(),true);
  const saveOrder=settings.getByRole('button',{name:'Save keys and settings'});
  const oldSaveButton=await saveOrder.elementHandle();
  await saveOrder.click();
  await oldSaveButton.waitForElementState('hidden');
  await page.waitForFunction(async expected=>(await window.recall.englishAI({action:'settings'})).settings.order.join(',')===expected,custom.join(','));
  assert.deepEqual(await order(),custom);
  await page.locator('#nav-settings').click();
  const shared=page.locator('#ai-provider-order [data-provider-order]');
  assert.deepEqual(await shared.evaluateAll(rows=>rows.map(row=>row.dataset.providerOrder)),custom);
  await page.locator('#nav-english').click();
  await settings.locator('summary').first().click();
  assert.deepEqual(await order(),custom);
  await settings.locator('summary').first().click();
  console.log('PASS English AI provider order: reorder fallback providers by keyboard, persist the list and reopen it in shared settings.');
  await page.locator('[data-en-action="start"]').click();
  await page.locator('.en-route').waitFor();
  await page.locator('[data-en-action="select-block"][data-index="2"]').click();

  const first=page.locator('.en-reading-step');
  await first.waitFor();
  assert.match(await first.locator('.en-reading-step-title').textContent(),/Reading · 1 of/);
  assert.equal(await page.locator('.en-reading-excerpt').count(),1);
  assert.equal(await page.locator('.en-reading-step .en-reading-question').count(),1);

  const answer=page.locator('[data-en-answer="reading-0"]');
  await answer.fill('People who need to book a clinic visit.');
  const next=page.locator('[data-en-action="reading-next"]');
  await next.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:/Reading · 2 of/}).waitFor();
  assert.equal((await page.evaluate(()=>window.recall.bootstrap())).english.attempt.answers['reading-0'],'People who need to book a clinic visit.');
  await page.locator('[data-en-answer="reading-1"]').fill('They spend ten minutes waiting on the phone.');
  const previous=page.locator('[data-en-action="reading-prev"]');
  await previous.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:/Reading · 1 of/}).waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'en-reading-step-title');

  await page.setViewportSize({width:760,height:700});
  await page.evaluate(()=>{document.documentElement.style.zoom='100%';});
  const narrow=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(narrow.scroll<=narrow.viewport+2,`page overflows at a narrow window: ${JSON.stringify(narrow)}`);
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(()=>{document.documentElement.style.zoom='200%';});
  const layout=await page.evaluate(()=>{
    const excerpt=document.querySelector('.en-reading-excerpt');
    const box=excerpt?.getBoundingClientRect();
    const viewport=document.documentElement.clientWidth;
    const offenders=[...document.querySelectorAll('body *')].map(element=>{const rect=element.getBoundingClientRect();return {tag:element.tagName,className:typeof element.className==='string'?element.className:'',id:element.id,text:(element.textContent||'').trim().slice(0,55),parent:element.parentElement?.className||element.parentElement?.tagName,left:Math.round(rect.left),right:Math.round(rect.right),width:Math.round(rect.width),scrollWidth:element.scrollWidth,clientWidth:element.clientWidth};}).filter(item=>item.right>viewport+3||item.scrollWidth>item.clientWidth+8).sort((a,b)=>b.right-a.right).slice(0,10);
    return {viewport,scroll:document.documentElement.scrollWidth,excerpt:box?.width,offenders};
  });
  if(layout.scroll>layout.viewport+2)console.log('Reading overflow details',JSON.stringify(layout));
  assert.ok(layout.excerpt&&layout.excerpt<=layout.viewport+2,`reading excerpt overflows at narrow 200% zoom: ${JSON.stringify(layout)}`);
  assert.ok(layout.scroll<=layout.viewport+2,`page overflows horizontally at narrow 200% zoom: ${JSON.stringify(layout)}`);
  await page.evaluate(()=>{document.documentElement.style.zoom='100%';});
  await page.locator('[data-en-action="select-block"][data-index="3"]').click();
  await page.getByRole('heading',{name:/in one or two sentences/i}).waitFor();
  const checkSummary=page.getByRole('button',{name:'Check my summary'});
  assert.equal(await checkSummary.isDisabled(),true);
  assert.equal(await page.locator('[data-en-answer="listening-1"]').count(),0);
  await page.getByRole('button',{name:'Use text alternative'}).click();
  await page.getByText('Text alternative active:',{exact:false}).waitFor();
  assert.equal(await checkSummary.isEnabled(),true);
  await page.locator('[data-en-answer="listening-0"]').fill('They have a problem and agree on a next step.');
  await page.waitForFunction(async()=>(await window.recall.bootstrap()).english.attempt.answers['listening-0']==='They have a problem and agree on a next step.');
  assert.equal(await page.locator('[data-en-answer="listening-1"]').count(),0);
  console.log('PASS English Listening UI: gist before details, audio prerequisite, text alternative and saved draft.');
  assert.deepEqual(errors,[]);
  console.log('PASS English Reading UI: one excerpt/question per step, keyboard navigation, saved drafts, narrow viewport, 200% zoom.');
}finally{
  try{await app.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows())if(win.webContents.getURL().includes('/index.html'))win.emit('query-session-end',{});});}catch{}
  await app.close();
  if(path.dirname(path.resolve(dataDir))===path.resolve(os.tmpdir())&&path.basename(dataDir).startsWith('recall-reading-ui-'))
    await fs.rm(dataDir,{recursive:true,force:true});
}
