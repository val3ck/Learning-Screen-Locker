// Exercise the dashboard, editor and difficulty report on an isolated demo profile.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {_electron as electron} from 'playwright';

const dir=await mkdtemp(path.join(tmpdir(),'recall-incident-'));
const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:dir};
delete env.ELECTRON_RUN_AS_NODE;
let app;
try{
  const exe=env.RECALL_TEST_EXE;
  app=await electron.launch({executablePath:exe||createRequire(import.meta.url)('electron'),
    args:exe?['--demo']:['.','--demo'],env,timeout:60000});
  const page=await app.firstWindow({timeout:60000});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.locator('#start-sql-review').waitFor();
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    for(const method of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[method]=()=>{};
  });
  await page.locator('#start-sql-review').click();
  await page.getByText('PostgreSQL готовий',{exact:true}).waitFor({timeout:60000});
  const run=await page.evaluate(async()=> (await window.recall.bootstrap()).activeSession);
  assert.equal(run.tasks.length,3);
  for(const [i,task] of run.tasks.entries()){
    const {bug,solution}=task.payload;
    await page.locator('#sql-issue-kind').waitFor();
    assert.equal(await page.locator('#answer').inputValue(),task.starter);
    await page.locator('input[name=sql-line][value="'+bug.line+'"]').check();
    await page.locator('#sql-issue-kind').selectOption(bug.kind);
    if(i===0){
      await page.locator('#check').click();
      await page.locator('#feedback:not(.correct)').filter({hasText:/./}).waitFor();
      await page.locator('#check:enabled').waitFor();
      assert.equal(await page.locator('#sql-issue-kind').inputValue(),bug.kind);
    }
    await page.locator('#answer').fill(solution);
    await page.locator('#check').click();
    await page.locator('#feedback.correct').waitFor();
    assert.ok((await page.locator('#feedback').innerText()).includes(bug.explanation));
    await page.locator('#next').click();
    if(i<2)await page.getByText('ВПРАВА '+(i+2)+' ІЗ 3',{exact:false}).first().waitFor();
  }
  await page.locator('#summary-home').click();
  await page.getByRole('button',{name:'Історія повторень'}).click();
  await page.locator('.difficulty-report summary').first().click();
  const report=await page.locator('.difficulty-report').innerText();
  assert.ok(report.includes(run.tasks[0].title));
  assert.match(report,/невдалих спроб 1/);
  assert.ok(!report.includes(run.tasks[0].payload.solution));
  assert.deepEqual(errors,[]);
  console.log('PASS SQL review, diagnosis, wrong attempt, 3 repairs and local difficulty report.');
}finally{
  if(app){
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0]?.emit('query-session-end',{})).catch(()=>{});
    await app.close();
  }
  await rm(dir,{recursive:true,force:true,maxRetries:3});
}
