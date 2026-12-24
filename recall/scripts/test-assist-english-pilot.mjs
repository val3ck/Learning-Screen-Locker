import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const dataDir=await mkdtemp(path.join(tmpdir(),'recall-assist-pilot-'));
const env={...process.env,RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const executablePath=env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron');
const launch=()=>electron.launch({executablePath,args:[...(env.RECALL_TEST_EXE?[]:['.']),'--demo'],env,timeout:60000});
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
  assert.equal(await page.evaluate(()=>typeof window.recall.assistCapturePreview),'undefined');
  console.log('PASS selected monitor after restart, displays:',screens.length);
  await app.evaluate(({BrowserWindow,desktopCapturer})=>{
    globalThis.counts={frames:0,connections:0};
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html'));
    for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
    const list=desktopCapturer.getSources.bind(desktopCapturer);
    desktopCapturer.getSources=opts=>{
      if(opts.thumbnailSize?.width!==0)globalThis.counts.frames++;
      return list(opts);
    };
    const cap=win.webContents.capturePage.bind(win.webContents);
    win.webContents.capturePage=(...args)=>{globalThis.counts.frames++;return cap(...args)};
    globalThis.WebSocket=class {constructor(){globalThis.counts.connections++}};
  });
  await page.locator('#nav-english').click();
  await page.locator('[data-en-action="start"]').click();
  await page.locator('[data-en-action="select-block"][data-index="4"]').click();
  await page.locator('textarea[data-en-answer]').first().fill('We may work longer and getting fewer results.');
  await page.waitForTimeout(46000);
  assert.deepEqual(await app.evaluate(()=>globalThis.counts),{frames:0,connections:0});
  console.log('PASS no captures or Live socket while disabled');
}finally{await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0))}).catch(()=>{});await app.close().catch(()=>{})}
