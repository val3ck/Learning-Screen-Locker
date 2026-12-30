import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {tsImport} from 'tsx/esm/api';

const {EnglishController}=await tsImport('../src/modules/english/controller.ts',import.meta.url);
const course=await tsImport('../src/modules/english/vendor/course.ts',import.meta.url);

// Reopen a saved, pre-update Git History case with the network deliberately unavailable.
const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'recall-check-ui-'));
try{
  const fixture=new EnglishController();fixture.start('demo');
  const a=fixture.document.course.activeSession, x=structuredClone(course.getLesson('daily-008'));
  a.lesson=x;a.lessonId=x.id;a.readingStepId=x.reading.steps[0].id;a.paused=true;a.blockIndex=6;
  delete x.caseVersion;delete x.writing.brief.version;
  x.writing.prompt='Tell support which test passed and what to verify before they switch back.';
  x.writing.brief.situation='The loader now handles unlabeled entries and the new test passes. Support is still running the old release.';
  x.writing.brief.requirements=['Include the relevant outcome from the situation.'];
  x.writing.checklist=['One','Two','Three'];
  x.grammar.context='Old case with missing details.';
  x.listening.questions[0].openPrompt='What is going on?';
  const draft='The old release is still running. This is my earlier unfinished draft.';
  a.answers.writing=draft; fixture.document.runs=[];fixture.document.activeRunId=null;
  const dir=path.join(dataDir,'modules','english');
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'state.json'),JSON.stringify(fixture.document));
  const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:dataDir};
  delete env.ELECTRON_RUN_AS_NODE;

  for(let pass=1;pass<=2;pass++){
   const app=await electron.launch({executablePath:process.env.RECALL_TEST_EXE?path.resolve(process.env.RECALL_TEST_EXE):createRequire(import.meta.url)('electron'),args:[...(process.env.RECALL_TEST_EXE?[]:['.']),'--demo'],env,timeout:40000});
   try{
    const page=await app.firstWindow({timeout:30000});page.setDefaultTimeout(12000);
    const errs=[];page.on('pageerror',e=>errs.push(e.message));
    await app.evaluate(({BrowserWindow})=>{const win=BrowserWindow.getAllWindows().find(x=>x.webContents.getURL().includes('/index.html'));for(const k of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[k]=()=>{};globalThis.fetch=async()=>{throw Error('Deliberately offline')}});
    await page.locator('#nav-english').click();
    const start=page.locator('[data-en-action=start]');
    await page.locator('[data-en-action=start],[data-en-action=select-block]').first().waitFor();
    if(await start.isVisible())await start.click();
    await page.locator('[data-en-action=select-block][data-index="6"]').click();
    const heading=page.locator('#task-writing'),q=page.locator('[data-en-answer=writing]');
    await heading.waitFor();
    assert.equal(await q.inputValue(),draft);
    assert.match(await page.locator('.en-writing-card').innerText(),/calendar test for missing labels passed/);
    const task=await heading.innerText();console.log('PASS launch',pass,task);
    if(pass===1){
     assert.match(task,/Tell Support which calendar test passed/);
     await heading.evaluate(el=>el.scrollIntoView({block:'center'}));
     if(process.env.RECALL_UI_SHOTS)await page.screenshot({path:path.join(dataDir,'calendar.png')});
     await page.locator('[aria-controls=en-luna-panel]').click();
     await page.locator('#en-luna-question').fill('Поміняй промпт');
     await page.locator('#en-luna-panel button[type=submit]').click();
     await page.locator('[data-en-action=rollback-task]').waitFor();
     assert.notEqual(await heading.innerText(),task);
     assert.equal(await q.inputValue(),draft);
    }else{
     assert.match(task,/One short sentence/);
     await page.locator('[data-en-action=rollback-task]').click();
     await page.locator('[data-en-action=clarify-writing]').waitFor();
     assert.equal(await q.inputValue(),draft);
     await page.locator('[data-en-action=select-block][data-index="4"]').click();
     assert.match(await page.locator('.en-reading-guide').first().innerText(),/old appointment with no label/);
     await page.locator('[data-en-action=select-block][data-index="3"]').click();
     assert.match(await page.locator('#task-listening-0').innerText(),/calendar open normally/);
     console.log('PASS saved Git history edits, undo, upgraded Grammar and Listening after restart.');
    }
    assert.deepEqual(errs,[]);
   }finally{await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0))}).catch(()=>{});await app.close().catch(()=>{})}
  }
}finally{
  if(!process.env.RECALL_UI_SHOTS&&path.dirname(dataDir)===path.resolve(os.tmpdir())&&path.basename(dataDir).startsWith('recall-check-ui-')){
    await fs.rm(dataDir,{recursive:true,force:true,maxRetries:3});
  }
}
