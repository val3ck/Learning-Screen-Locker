// Exercise the actual English selection menu and Luna IPC without a provider or production profile.
import {tsImport} from 'tsx/esm/api';
import {_electron as electron} from 'playwright';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const root=await fs.mkdtemp(path.join(os.tmpdir(),'recall-selection-'));
const {EnglishController}=await tsImport('../src/modules/english/controller.ts',import.meta.url);
const {getLesson}=await tsImport('../src/modules/english/vendor/course.ts',import.meta.url);
const controller=new EnglishController();
controller.start('demo');
const attempt=controller.document.course.activeSession;
attempt.lesson=structuredClone(getLesson('daily-008'));attempt.lessonId=attempt.lesson.id;
attempt.readingStepId=attempt.lesson.reading.steps[0].id;attempt.paused=true;
controller.document.runs=[];controller.document.activeRunId=null;
const dir=path.join(root,'modules','english');
await fs.mkdir(dir,{recursive:true});
await fs.writeFile(path.join(dir,'state.json'),JSON.stringify(controller.document));
const env={...process.env,RECALL_DEMO_DATA_DIR:root,RECALL_TEST_CLOCK:'1'};
delete env.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({executablePath:createRequire(import.meta.url)('electron'),args:['.','--demo'],env,timeout:60000});
let page;
const capture=async name=>{
  if(process.env.RECALL_SELECTION_SHOTS)await page.screenshot({path:path.join(process.env.RECALL_SELECTION_SHOTS,name+'.png')});
};
try{
  page=await app.firstWindow({timeout:60000});page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
  await page.locator('#nav-english').click();
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    for(const k of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[k]=()=>{};
  });
  await page.locator('[data-en-action=start]').click();
  const block=i=>page.locator('[data-en-action=select-block][data-index="'+i+'"]').click();
  await block(4);
  const prompt=page.locator('#task-grammar-2'),panel=page.locator('#en-luna-panel'),quick=page.locator('.en-luna-quick');
  await prompt.evaluate(el=>el.scrollIntoView({block:'center'}));
  const word=await prompt.evaluate(el=>{
    const r=new Range(),start=el.textContent.indexOf('report');
    r.setStart(el.firstChild,start);r.setEnd(el.firstChild,start+6);
    const {x,y,width,height}=r.getBoundingClientRect();return {x:x+width/2,y:y+height/2};
  });
  await page.mouse.dblclick(word.x,word.y);
  await quick.waitFor();
  assert.equal(await panel.isVisible(),false);
  await page.evaluate(()=>window.dispatchEvent(new Event('scroll')));
  assert.equal(await quick.isVisible(),true);
  await capture('selection-ask');
  await quick.click();
  const marker=page.locator('.en-luna-marker i').first(),reveal=panel.locator('.en-luna-reveal').last();
  await reveal.waitFor();
  assert.equal(await panel.locator('#en-luna-target').inputValue(),'grammar-2');
  assert.equal(await panel.locator('.en-luna-quote span').textContent(),'report');
  await marker.waitFor();
  const bounds=await marker.boundingBox();
  assert.ok(bounds.x<=word.x&&bounds.x+bounds.width>=word.x&&bounds.y<=word.y&&bounds.y+bounds.height>=word.y);
  assert.ok((await panel.boundingBox()).x>word.x);
  await capture('selection-reply');
  await panel.locator('#en-luna-question').fill('Як це вимовляється?');
  await panel.locator('form button[type=submit]').first().click();
  await panel.locator('.en-luna-reveal').nth(1).waitFor();
  await reveal.click();await marker.waitFor();
  await panel.locator('.en-luna-expand').click();
  await panel.locator('#en-luna-target').waitFor();
  await panel.locator('.sql-chat-close').click();
  assert.equal(await marker.count(),0);

  const input=page.locator('textarea[data-en-answer="grammar-2"]');
  await input.fill('Report one. Report two.');
  await input.evaluate(el=>{el.focus();el.setSelectionRange(12,18);});
  await input.press('Shift+F10');
  const menu=page.locator('.en-translator-menu:not(.is-closing)');
  await menu.locator('[data-luna-ask]').waitFor();
  assert.equal(await menu.locator('[data-help-selection]').count(),4);
  await menu.locator('[data-luna-ask]').click();
  await panel.locator('.en-luna-reveal').first().waitFor();
  await marker.waitFor();
  assert.equal(await panel.locator('.en-luna-quote span').textContent(),'Report');
  assert.equal(await input.inputValue(),'Report one. Report two.');
  await capture('selection-field');
  await input.fill('Report one. Changed the second word.');
  assert.equal(await marker.count(),0);
  await panel.locator('.sql-chat-close').click();
  await block(6);
  assert.equal(await quick.isVisible(),false);
  assert.equal(await marker.count(),0);
  assert.deepEqual(errors,[]);
  console.log('Passed · English lesson 8 · task 3, one-click Luna, follow-up, replay, textarea, menu, cleanup');
}catch(e){
  if(page){await capture('selection-failure');console.error((await page.locator('body').innerText()).slice(0,420));}
  throw e;
}finally{
  await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0));}).catch(()=>{});
  await app.close().catch(()=>{});
}
