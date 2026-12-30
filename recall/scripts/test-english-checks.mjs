import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'recall-check-ui-'));
await fs.mkdir(path.join(dataDir,'private'));
await fs.writeFile(path.join(dataDir,'private','english-ai.json'),JSON.stringify({keys:{openai:'sk-test-only-1234567890'}}));
const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({executablePath:env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron'),
  args:[...(env.RECALL_TEST_EXE?[]:['.']),'--demo'],env,timeout:60000});
try{
  const page=await app.firstWindow({timeout:60000});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
    // Exercise actual controller, autosave, validation, cache, journal, and IPC.
    // Only the network is faked. No credentials or lessons leave the demo profile.
    globalThis.checks=[];
    globalThis.fetch=async(_url,options)=>{
      const body=JSON.parse(options.body),payload=JSON.parse(body.input),items=payload.answers;
      if(payload.request==='Зміни критерії оцінювання'){
        const change={question:payload.question,instruction:'Cover each point.',clarification:payload.source,
          sameTask:false,requirements:[...payload.visibleRequirements,'Name one check before handing over.'],future:[]};
        return Response.json({model:'gpt-6-luna',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(change)}]}]});
      }
      if(body.input.includes('Name one check before handing over.'))globalThis.checkedNewPoint=true;
      globalThis.checks.push(items.length);
      if(globalThis.delayCheck)await new Promise(resolve=>globalThis.sendCheck=resolve);
      const answers=items.map(({key})=>({key,relevance:'on_task',scores:{task:4,grammar:4,vocabulary:3,clarity:4,coherence:4},
        summary:'Feedback for draft '+globalThis.checks.length+'.',strengths:[],corrections:[],nextStep:'Keep the same structure.',
        conclusion:{skill:'maintain',focus:'Give a simple reason.',rule:'Connect your action to its purpose.',example:'I check the floor because it may be wet.',practice:'Explain why you check a form.',solution:'Say what the check prevents.'}}));
      return Response.json({model:'gpt-6-luna',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({answers})}]}]});
    };
  });
  const snap=async name=>{if(process.env.RECALL_UI_SHOTS)await page.screenshot({path:path.join(dataDir,name+'.png')})};
  console.log('Demo',dataDir);
  await page.locator('#nav-english').click();
  const choose=i=>page.locator('[data-en-action="select-block"][data-index="'+i+'"]').click();
  await snap('home');
  await page.locator('[data-en-action=start]').click();
  await choose(6);
  await snap('writing');
  const field=page.locator('textarea[data-en-answer=writing]'),check=page.locator('[data-en-action=ai-grade]');
  const draft='Please confirm that the update works before we send it to the team.';
  await field.evaluate(async(el,draft)=>{
    for(let i=1;i<=12;i++){
      el.value=draft.slice(0,Math.ceil(i*draft.length/12));
      el.dispatchEvent(new InputEvent('input',{bubbles:true}));
      await new Promise(r=>setTimeout(r,60));
    }
  },draft);
  await page.waitForFunction(async d=>(await window.recall.bootstrap()).english.attempt.answers.writing===d,draft);
  await page.waitForTimeout(600);
  await check.click();
  const feedback=page.locator('[data-en-report-key=writing]');
  await feedback.getByText('Feedback for draft 1.').waitFor({timeout:10000}).catch(async err=>{
    console.log('Visible notice',await page.locator('#en-notice').textContent(),'persisted score',await page.evaluate(async()=>(await window.recall.bootstrap()).english.attempt.aiAssessments?.writing?.score));
    throw err;
  });
  assert.equal(await field.inputValue(),draft);
  console.log('PASS rapid typing and autosave refresh real grade');
  await check.scrollIntoViewIfNeeded();
  await snap('result');
  const status=page.locator('.en-check-status');
  await status.filter({hasText:'1 of 1 passed'}).waitFor({timeout:8000});
  await page.locator('.en-jump').first().click();
  assert.equal(await feedback.evaluate(el=>el===document.activeElement),true);
  await check.click();
  await status.filter({hasText:'matched saved feedback'}).waitFor({timeout:8000});
  assert.deepEqual(await app.evaluate(()=>globalThis.checks),[1]);
  console.log('PASS jump to feedback and repeated check without another API call');

  async function beginCheck(text){
    await app.evaluate(()=>{globalThis.delayCheck=true;globalThis.sendCheck=undefined});
    await field.fill(text);
    await check.click();
    for(let i=0;i<100;i++){
      if(await app.evaluate(()=>typeof globalThis.sendCheck==='function'))break;
      await page.waitForTimeout(75);
    }
    assert.equal(await app.evaluate(()=>typeof globalThis.sendCheck),'function');
    assert.equal(await check.isDisabled(),true);
  }
  async function resolveCheck(){
    await app.evaluate(()=>{globalThis.delayCheck=false;globalThis.sendCheck()});
  }
  const updated='Let us confirm the result before we make a decision.';
  await beginCheck(updated);
  const newest=updated+' Could you tell me tomorrow?';
  await field.fill(newest);
  await page.waitForFunction(async d=>(await window.recall.bootstrap()).english.attempt.answers.writing===d,newest);
  await resolveCheck();
  await page.locator('.en-check-status.error').waitFor({timeout:9000});
  assert.equal(await field.inputValue(),newest);
  assert.equal(await check.isEnabled(),true);
  console.log('PASS editing during a slow check preserves new work and exposes retry');

  await beginCheck(newest);
  const previous=await check.elementHandle();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html')).webContents.send('recall:event',{type:'english'}));
  await previous.waitForElementState('hidden',{timeout:8000});
  await check.filter({hasText:'Checking in the background'}).waitFor({timeout:5000});
  await resolveCheck();
  await feedback.getByText('Feedback for draft 3.').waitFor({timeout:9000});
  assert.equal(await field.inputValue(),newest);
  console.log('PASS check in flight survives an English screen remount');
  assert.equal(await page.locator('.en-check-toast').count(),0);
  const insights=page.locator('details.en-insights');
  await insights.locator('summary').first().click();
  await insights.evaluate(el=>el.scrollIntoView({block:'start'}));
  await snap('insights');
  console.log('Insights',await insights.locator('summary').first().textContent());
  await insights.locator('summary').first().click();
  await beginCheck(newest+' Let us know if it fails.');
  await choose(1);
  const word=page.locator('textarea[data-en-answer]').first();
  await word.fill('We need a new project.');
  const pendingTab=page.locator('[data-en-action="select-block"][data-index="6"].en-checking-tab');
  await pendingTab.waitFor({state:'attached',timeout:5000});
  await resolveCheck();
  await pendingTab.waitFor({state:'detached',timeout:9000});
  assert.equal(await page.locator('.en-check-toast').count(),0);
  assert.equal(await word.inputValue(),'We need a new project.');
  assert.equal(await word.evaluate(el=>el===document.activeElement),true);
  await choose(6);
  await feedback.getByText('Feedback for draft 4.').waitFor({timeout:6000});
  console.log('PASS switching blocks keeps focus and updates feedback without a popup');
  await choose(2);
  const steps=await page.evaluate(async()=>(await window.recall.bootstrap()).english.attempt.lesson.reading.steps);
  assert.ok(steps.length>1);
  for(const [i,step] of steps.entries()){
    await page.locator('[data-en-answer="'+step.answerKey+'"]').fill('We discuss issue '+(i+1)+' and decide what to do next.');
    if(i!==steps.length-1)await page.locator('[data-en-action=reading-next]').click();
  }
  await check.click();
  const first=steps[0].answerKey;
  await page.locator('.en-jump[data-key="'+first+'"]').click({timeout:10000});
  const report=page.locator('[data-en-report-key="'+first+'"]');
  await report.waitFor({timeout:5000});
  const counts=await app.evaluate(()=>globalThis.checks.length);
  await page.locator('[data-en-answer="'+first+'"]').fill('We ask our teammate to check the first issue and send us the results.');
  await check.click();
  await status.filter({hasText:'Checked 1 ·'}).waitFor({timeout:8000});
  assert.deepEqual(await app.evaluate((_,n)=>globalThis.checks.slice(n),counts),[1]);
  const stats=await page.evaluate(async()=>(await window.recall.bootstrap()).english.insights);
  assert.equal(stats.count,steps.length+1);
  assert.equal(stats.average,95);
  assert.equal(stats.changed,2);
  assert.equal(stats.passed,stats.count);
  assert.equal(await page.locator('.en-check-toast').count(),0);
  await insights.locator('summary').first().click();
  await insights.evaluate(el=>el.scrollIntoView({block:'start'}));
  await snap('history');
  console.log('PASS excerpt navigation, one changed answer checked, stats deduplicate saved grades');

  await choose(6);
  const heading=page.locator('#task-writing');
  await heading.scrollIntoViewIfNeeded();
  const initial=await heading.innerText(),original=await field.inputValue();
  await snap('brief');
  await page.locator('[aria-controls=en-luna-panel]').click();
  await page.locator('#en-luna-question').fill('Поміняй промпт');
  await page.locator('#en-luna-panel button[type=submit]').click();
  const undo=page.locator('[data-en-action=rollback-task]');
  await undo.waitFor({timeout:8500}).catch(async error=>{
    console.log('Task help', (await page.locator('#en-luna-panel').innerText()).slice(-450));
    throw error;
  });
  assert.notEqual(await heading.innerText(),initial);
  assert.equal(await field.inputValue(),original);
  const revised=await page.evaluate(async()=>(await window.recall.bootstrap()).english.attempt);
  assert.ok(revised.taskRevisions?.writing);
  assert.equal(revised.aiAssessments.writing.taskRevision,revised.taskRevisions.writing);
  assert.ok(revised.revisedGrades?.writing);
  await page.locator('#en-luna-panel .sql-chat-close').click();
  await undo.click();
  await page.locator('[data-en-action=clarify-writing]').waitFor({timeout:5000});
  assert.equal(await heading.innerText(),initial);
  // A real model can mark a new criterion as sameTask=false and keep the question.
  await page.locator('[aria-controls=en-luna-panel]').click();
  await page.locator('#en-luna-question').fill('Зміни критерії оцінювання');
  await page.locator('#en-luna-panel button[type=submit]').click();
  await undo.waitFor({timeout:8500});
  const regradedAttempt=await page.evaluate(async()=>(await window.recall.bootstrap()).english.attempt);
  assert.equal(regradedAttempt.lesson.writing.brief.requirements.at(-1),'Name one check before handing over.');
  assert.equal(regradedAttempt.aiAssessments.writing.taskRevision,regradedAttempt.taskRevisions.writing);
  assert.equal(regradedAttempt.revisedGrades.writing.revision,regradedAttempt.taskRevisions.writing);
  assert.equal(await app.evaluate(()=>globalThis.checkedNewPoint),true);
  assert.equal(await field.inputValue(),original);
  await page.locator('#en-luna-panel .sql-chat-close').click();
  await undo.click();
  await page.locator('[data-en-action=clarify-writing]').waitFor({timeout:5000});
  console.log('PASS a changed Writing checklist reaches the automatic regrade even if the model sets sameTask false');
  const editedAfterRollback=original+' My current draft is different.';
  await field.fill(editedAfterRollback);
  await page.locator('[data-en-action=clarify-writing]').click();
  await undo.waitFor({timeout:5000});
  assert.equal(await field.inputValue(),editedAfterRollback);
  assert.match(await feedback.innerText(),/Task updated/);
  await undo.click();
  await page.locator('[data-en-action=clarify-writing]').waitFor({timeout:5000});
  assert.equal(await field.inputValue(),editedAfterRollback);
  console.log('PASS Luna changes the task, rechecks only unchanged answers and restores without losing edits');
  assert.deepEqual(errors,[]);
}finally{
  await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0))}).catch(()=>{});
  await app.close().catch(()=>{});
  if(!process.env.RECALL_UI_SHOTS)await fs.rm(dataDir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
