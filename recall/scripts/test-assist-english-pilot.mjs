import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const dataDir=await mkdtemp(path.join(tmpdir(),'recall-assist-pilot-'));
const env={...process.env,RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const executablePath=createRequire(import.meta.url)('electron');
const launch=()=>electron.launch({executablePath,args:['.','--demo'],env,timeout:60000});
let app=await launch();
try{
  let page=await app.firstWindow({timeout:60000});
  await page.locator('#nav-settings').click();
  await page.locator('#assist-sound').uncheck();
  await page.locator('#assist-sources').click();
  await page.waitForFunction(()=>document.querySelector('#assist-capture option[value^="screen:"]'));
  const screens=await page.evaluate(async()=> (await window.recall.assistSources()).filter(source=>source.kind==='screen'));
  assert.ok(screens.length,'Windows did not expose any screen to Electron');
  const selected=screens.at(-1);
  await page.locator('#assist-capture').selectOption(selected.id);
  await page.locator('#assist-status').filter({hasText:'Джерело · '+selected.name}).waitFor();
  const settingsOnDisk=JSON.parse(await readFile(path.join(dataDir,'settings.json'),'utf8'));
  assert.equal(settingsOnDisk.studyAssist.selectedDisplay.id,selected.display);
  await app.close();

  app=await launch();
  page=await app.firstWindow({timeout:60000});
  const restored=await page.evaluate(()=>window.recall.assistSettings());
  assert.equal(restored.settings.captureMode,'selected-screen');
  assert.equal(restored.source?.display,selected.display);
  const capture=await page.evaluate(()=>window.recall.assistTest());
  assert.match(capture,/отримано локальний кадр/);
  console.log('PASS real desktop capture and same Windows display after restart. Windows exposes '+screens.length+' display(s).');

  await page.locator('#nav-english').click();
  await page.locator('[data-en-action="start"]').click();
  await page.locator('.en-route').waitFor();
  await page.locator('[data-en-action="select-block"][data-index="1"]').click();
  const editors=page.locator('textarea[data-en-answer]');
  await editors.nth(1).waitFor({state:'visible'});
  const key=await editors.nth(1).getAttribute('data-en-answer');
  const earlier='We are getting feedback.';
  const draft='We may work longer and getting fewer results.';
  await editors.first().fill(earlier);
  await editors.nth(1).fill(draft);
  await editors.nth(1).focus();
  await page.evaluate(key=>{
    const editor=document.querySelector('[data-en-answer="'+CSS.escape(key)+'"]');
    editor.setSelectionRange(8,8);
    const observation={checked:false,active:null,selection:null};
    window.recallPilotFocus=observation;
    const observer=new MutationObserver(()=>{
      if(!document.querySelector('[data-assist-explanation]'))return;
      observation.checked=true;
      observation.active=document.activeElement?.dataset.enAnswer;
      observation.selection=editor.selectionStart;
      observer.disconnect();
    });
    observer.observe(document.body,{childList:true,subtree:true});
  },key);
  await page.waitForFunction(async key=>(await window.recall.bootstrap()).english.attempt.answers[key]==='We may work longer and getting fewer results.',key);
  await page.locator('[data-assist-explanation]').filter({hasText:'Порівняй форми двох дієслів'}).waitFor({timeout:70_000}).catch(async error=>{
    const state=await page.evaluate(()=>window.recall.assistSettings());
    throw new Error(error.message+' '+JSON.stringify(state.diagnostics));
  });
  const state=await page.evaluate(()=>window.recall.bootstrap());
  assert.equal(Object.keys(state.english.attempt.aiAssessments??{}).length,0);
  const focus=await page.evaluate(()=>window.recallPilotFocus);
  assert.equal(focus.checked,true);
  assert.equal(focus.active,key);
  assert.equal(focus.selection,8);
  assert.equal(await page.locator('[data-assist-marker]').getAttribute('data-assist-marker'),key);
  await editors.nth(1).fill('We may work longer and get fewer results.');
  await page.locator('[data-assist-marker]').waitFor({state:'detached'});
  console.log('PASS native English hint appeared before any submission on the second card. Edit removed the marker.');

  await page.evaluate(()=>window.recall.assistMcp(false));
  const pause=await page.evaluate(key=>window.recall.englishAI({
    action:'hint',area:'vocabulary',targetKey:key,question:'пауза на 1 хв',
  }),key);
  assert.match(pause.hint.hint,/таймер на паузі/i);
  assert.ok(pause.view.run.payload.pauseUntil>Date.now());
  console.log('PASS English calls the shared timer action while the external MCP server is stopped.');
}catch(error){
  console.error(error);
  throw error;
}finally{
  await app.evaluate(({app})=>{setTimeout(()=>app.exit(0),20);}).catch(()=>{});
  await app.close().catch(()=>{});
}
