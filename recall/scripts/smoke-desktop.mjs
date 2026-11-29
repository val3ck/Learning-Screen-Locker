import {_electron as electron} from 'playwright';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const packaged=!!env.RECALL_TEST_EXE;
const app=await electron.launch({executablePath:env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron'),args:[...(packaged?[]:['.']),'--smoke','--background'],env,timeout:60000});
const child=app.process();
try{
  const page=await app.firstWindow();await page.getByText('Зробимо повторення звичкою?',{exact:true}).waitFor();
  const boot=await page.evaluate(()=>window.recall.bootstrap());assert.ok(boot.settings.statisticsPath.includes('sql-recall-smoke-'));assert.equal(boot.settings.setupComplete,false);
  assert.deepEqual(Object.keys(boot.tracks),['postgresql','english','nodejs','git','vim']);
  assert.equal(await page.locator('#sidebar-tracks li').count(),5);
  await page.getByRole('button',{name:'Курси',exact:true}).click();
  await page.getByRole('heading',{name:'Курси',exact:true}).waitFor();
  const pilot=(await page.evaluate(()=>window.recall.folderCourses())).courses.find(course=>course.id==='docker-compose');
  if(pilot){
    await page.locator('[data-open-course="docker-compose"]').click();
    await page.getByRole('heading',{name:pilot.title,exact:true}).waitFor();
    const question=page.locator('form[data-activity="database-host"]');
    await question.getByRole('textbox').fill('db');
    await question.getByRole('button',{name:'Перевірити'}).click();
    await question.getByText('✓ Зараховано',{exact:true}).waitFor();
    assert.equal((await page.evaluate(()=>window.recall.folderCourses())).courses.find(course=>course.id==='docker-compose').lessons[0].activities[0].passed,true);
  }

  await page.locator('#nav-stats').click();
  await page.getByRole('heading',{name:'Навчальна статистика',exact:true}).waitFor();
  const stats=await page.evaluate(()=>window.recall.studyStatistics());
  assert.deepEqual(stats.subjects.slice(0,5).map(subject=>subject.id),['postgresql','english','nodejs','git','vim']);
  assert.equal(stats.activeMs,stats.subjects.reduce((sum,subject)=>sum+subject.activeMs,0));
  await page.locator('[data-study-subject="vim"]').waitFor();
  if(pilot)await page.locator('[data-study-subject="folder:docker-compose"]').waitFor();
  console.log('PASS aggregate study statistics show built-in courses, folder courses and a consistent total.');
  await page.locator('#nav-settings').click();
  await page.getByRole('heading',{name:'Налаштування ШІ',exact:true}).waitFor();

  const schedule={postgresql:'08:17',english:'19:23',nodejs:'22:33',git:'16:41',vim:'17:53'};
  await page.evaluate(startTimes=>window.recall.configureTracks({startTimes,durationMinutes:{}}),schedule);
  await page.evaluate(()=>window.recall.previewWarning());
  const countWindows=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length);
  assert.equal(await countWindows(),2);
  const controls=Object.keys(schedule).map(id=>'[data-track-toggle="'+id+'"]');
  for(const selector of controls){
    await page.locator(selector).press('Enter');
    await page.locator(selector+'[aria-label^="Увімкнути "]').waitFor();
  }
  assert.equal(await countWindows(),1,'Disabling SQL closes its pending invitation.');
  await page.evaluate(()=>window.recall.previewWarning());
  assert.equal(await countWindows(),1,'Disabled SQL cannot open an invitation.');
  assert.equal(await page.locator('#sidebar-tracks li').count(),0);
  assert.equal(await page.locator('#nav-english').isVisible(),false);
  const disabled=Object.keys(schedule);
  const getSettings=async()=>JSON.parse(await readFile(path.join(boot.settings.statisticsPath,'settings.json'),'utf8'));
  assert.deepEqual((await getSettings()).disabledTracks,disabled);
  assert.deepEqual((await page.evaluate(()=>window.recall.bootstrap())).startTimes,schedule);
  await assert.rejects(page.evaluate(()=>window.recall.start('practice')),/Курс вимкнено/);
  await assert.rejects(page.evaluate(()=>window.recall.englishStart()),/Курс вимкнено/);
  await assert.rejects(page.evaluate(()=>window.recall.nodePractice()),/вимкнено/);
  for(const id of ['git','vim'])await assert.rejects(page.evaluate(id=>window.recall.browserPractice(id),id),/вимкнено/);
  await page.locator('#nav-home').click();
  await page.getByRole('heading',{name:'Усі курси вимкнено'}).waitFor();
  assert.equal(await page.locator('.practice-card').count(),0);
  await page.getByRole('button',{name:'Увімкнути курси',exact:true}).click();
  for(const selector of controls){
    await page.locator(selector).press('Enter');
    await page.locator(selector+'[aria-label^="Вимкнути "]').waitFor();
  }
  assert.deepEqual((await getSettings()).disabledTracks,[]);
  assert.deepEqual((await page.evaluate(()=>window.recall.bootstrap())).startTimes,schedule);
  assert.equal(await page.locator('#sidebar-tracks li').count(),5);
  assert.equal(await page.locator('#nav-english').isVisible(),true);
  console.log('PASS track switches persist, cancel SQL invitations, hide courses and restore schedules in one click.');

  const keyForm=page.locator('#go-key-form'),modelForm=page.locator('#luna-model-form');
  const ordering=page.locator('#ai-routing-form');
  const priority=()=>page.locator('#ai-provider-order strong').allTextContents();
  assert.deepEqual(await priority(),['OpenCode Go','OpenAI','Gemini','OpenRouter Free','Grok · xAI','Groq']);
  await ordering.getByRole('button',{name:'Gemini вище',exact:true}).press('Enter');
  await ordering.getByRole('button',{name:'Gemini вище',exact:true}).press('Enter');
  await ordering.getByRole('button',{name:'Зберегти чергу',exact:true}).press('Enter');
  await ordering.getByText('Чергу збережено.',{exact:true}).waitFor();
  assert.deepEqual((await page.evaluate(()=>window.recall.englishAI({action:'settings'}))).settings.order.slice(0,3),['gemini','opencode-go','openai']);
  await ordering.getByRole('button',{name:'Типова черга',exact:true}).press('Enter');
  await ordering.getByRole('button',{name:'Зберегти чергу',exact:true}).press('Enter');
  await ordering.getByText('Чергу збережено.',{exact:true}).waitFor();
  const status=page.locator('#go-status');
  await keyForm.locator('#go-api-key').fill('oc_sk_smoke_fixture');
  await keyForm.getByRole('button',{name:'Зберегти ключ',exact:true}).click();
  await status.getByText('Ключ підключено.',{exact:true}).waitFor();
  assert.equal(await keyForm.locator('#go-api-key').inputValue(),'');
  assert.equal(await modelForm.locator('fieldset').count(),5);
  await modelForm.locator('#luna-provider-vim').selectOption('opencode-go');
  assert.equal(await modelForm.locator('#luna-model-vim').inputValue(),'gpt-6-luna');
  const vimEffort=modelForm.locator('#luna-effort-vim');
  await vimEffort.press('Home');
  for(let n=0;n<3;n++)await vimEffort.press('ArrowRight');
  assert.equal(await vimEffort.getAttribute('aria-valuetext'),'Середній');
  await modelForm.locator('#luna-max-vim').fill('3600');
  await modelForm.getByRole('button',{name:'Зберегти моделі',exact:true}).click();
  await page.getByText('Моделі Luna збережено.',{exact:true}).waitFor();
  assert.deepEqual((await page.evaluate(()=>window.recall.bootstrap())).settings.lunaModels,{
    vim:{provider:'opencode-go',model:'gpt-6-luna',effort:'medium',maxOutputTokens:3600},
  });
  assert.equal(await modelForm.locator('#luna-effort-vim').getAttribute('aria-valuetext'),'Середній');
  await keyForm.getByRole('button',{name:'Видалити ключ',exact:true}).click();
  await status.getByText('Ключ видалено.',{exact:true}).waitFor();
  const preferences=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>w.webContents.getLastWebPreferences()));
  assert.equal(preferences.length,1);assert.equal(preferences[0].nodeIntegration,false);assert.equal(preferences[0].contextIsolation,true);assert.equal(preferences[0].sandbox,true);
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  const closed=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Recall did not finish its native shutdown.')),15000);
    child.once('exit',code=>{
      clearTimeout(timeout);
      if(code===0)resolve();
      else reject(Error('Recall quit with exit code '+code));
    });
  });
  void app.evaluate(({app})=>{setTimeout(()=>{app.quit();app.quit();},0);}).catch(()=>{});
  await closed;
  console.log('PASS native desktop startup, secure preload, isolated smoke statistics and repeated native quit.');
}finally{
  if(child.exitCode===null&&child.signalCode===null)child.kill();
  await app.close().catch(()=>{});
}
