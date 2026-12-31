// Exercise Luna's grading change through the real lesson, autosave, grader and rollback.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {_electron as electron} from 'playwright';
import {tsImport} from 'tsx/esm/api';

const prompt='State what the team did not modify during its investigation.';
const question='А можеш поміняти промпт ші-шкі яка перевіряє, дійсно хочу спробувати написати, що вони "не змінювали тому-що не хтіли, щоб цей баг перекрився іншим"';
const drafts=[
  'Team failed to load calendar without label in it.',
  'Why did the loader stop when it read the older record?',
  'I saved a copy for the next check yesterday.',
  'During investigation nobody changed a loader, perhaps they did not want to cover this bug with another.',
];
const target='grammar-3';
const {EnglishController}=await tsImport('../src/modules/english/controller.ts',import.meta.url);
const {getLesson}=await tsImport('../src/modules/english/vendor/course.ts',import.meta.url);
const controller=new EnglishController();
controller.start('demo');
const session=controller.document.course.activeSession;
session.lesson=structuredClone(getLesson('daily-008'));
session.lessonId=session.lesson.id;
session.readingStepId=session.lesson.reading.steps[0].id;
session.paused=true;
controller.document.runs=[];
controller.document.activeRunId=null;

const root=await mkdtemp(path.join(tmpdir(),'recall-grammar-edit-'));
let app;
try{
  const dir=path.join(root,'modules','english');
  await mkdir(dir,{recursive:true});
  await mkdir(path.join(root,'private'));
  await writeFile(path.join(dir,'state.json'),JSON.stringify(controller.document));
  await writeFile(path.join(root,'private','english-ai.json'),JSON.stringify({keys:{openai:'sk-test-only-1234567890'}}));
  const env={...process.env,RECALL_DEMO_DATA_DIR:root,RECALL_TEST_CLOCK:'1'};
  delete env.ELECTRON_RUN_AS_NODE;
  app=await electron.launch({executablePath:createRequire(import.meta.url)('electron'),args:['.','--demo'],env,timeout:60000});
  const page=await app.firstWindow({timeout:60000});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
    globalThis.grammarChecks=[];
    globalThis.fetch=async(_url,options)=>{
      const items=JSON.parse(JSON.parse(options.body).input).answers;
      globalThis.grammarChecks.push(items);
      if(globalThis.holdSubmission)await new Promise(resolve=>globalThis.releaseSubmission=resolve);
      const answers=items.map(({key,gradingCriteria,text})=>{
        const revised=gradingCriteria?.some(rule=>rule.includes('perhaps'));
        const task=key==='grammar-3'&&!revised?2:4;
        return {key,relevance:'on_task',scores:{task,grammar:3,vocabulary:3,clarity:4,coherence:4},
          summary:revised?'The possible reason is marked as a guess.':'Original review.',
          strengths:[],corrections:key==='grammar-0'&&text.startsWith('Team ')?[
            {kind:'error',original:'Team',replacement:'The team',explanation:'Use the article.'},
            {kind:'error',original:'without',replacement:'without a',explanation:'Use an article with label.'}
          ]:[],nextStep:'Use the past simple.',
          conclusion:{skill:'maintain',focus:'Past simple',rule:'Use did not with the base form.',
            example:'We did not change the form.',practice:'Say what you did not change.',solution:'I did not change the file.'}};
      });
      return Response.json({model:'gpt-6-luna',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({answers})}]}]});
    };
  });

  await page.locator('#nav-english').click();
  await page.locator('[data-en-action=start]').click();
  await page.locator('[data-en-action=select-block][data-index="4"]').click();
  const card=page.locator('.en-prompt-card[aria-labelledby="task-grammar-3"]');
  const criteria=card.locator('.en-grading-criteria');
  const fields=page.locator('textarea[data-en-answer^="grammar-"]');
  const attempt=()=>page.evaluate(async()=>(await window.recall.bootstrap()).english.attempt);
  const checks=()=>app.evaluate(()=>globalThis.grammarChecks);
  assert.equal(await card.locator('h3').innerText(),prompt);
  assert.equal(await criteria.count(),0);
  assert.equal(await fields.count(),drafts.length);
  for(const [i,draft] of drafts.entries())await fields.nth(i).fill(draft);
  await page.waitForFunction(async drafts=>{
    const {answers}=(await window.recall.bootstrap()).english.attempt;
    return drafts.every((draft,i)=>answers['grammar-'+i]===draft);
  },drafts);
  await page.locator('[data-en-action=ai-grade][data-area=grammar]').click();
  await page.locator('.en-jump[data-key="grammar-3"]').waitFor();
  const original=await attempt(),initialChecks=await checks();
  assert.deepEqual(initialChecks.flat().map(a=>a.text),drafts);
  const scores=a=>a.aiAssessments.grammar.answers.map(row=>row.score);
  assert.deepEqual(scores(original),[90,90,90,80]);
  const next=page.locator('.en-check-report .en-check-next');
  assert.equal(original.aiAssessments.grammar.answers.filter(row=>row.passed).length,3);
  assert.equal(await next.count(),0);

  await page.locator('[aria-controls=en-luna-panel]').click();
  const panel=page.locator('#en-luna-panel');
  await panel.locator('#en-luna-target').selectOption(target);
  await panel.locator('#en-luna-question').fill(question);
  await panel.locator('form button[type=submit]').click();
  await criteria.filter({hasText:'A possible reason is optional'}).waitFor().catch(async error=>{
    console.error('Luna:',(await panel.innerText()).slice(-500));
    throw error;
  });
  assert.equal(await page.locator('.en-grading-criteria').count(),1);
  const rechecks=(await checks()).slice(initialChecks.length);
  assert.deepEqual(rechecks.map(batch=>batch.map(a=>a.key)),[[target]]);
  const [item]=rechecks[0];
  assert.equal(item.text,drafts[3]);
  assert.match(item.gradingCriteria.join(' '),/perhaps/);
  const updated=await attempt();
  assert.deepEqual(updated.answers,original.answers);
  assert.equal(await fields.last().inputValue(),drafts[3]);
  assert.deepEqual(scores(updated),[90,90,90,90]);
  const revision=updated.taskRevisions.grammar;
  assert.ok(revision);
  assert.equal(updated.aiAssessments.grammar.taskRevision,revision);
  assert.deepEqual(updated.revisedGrades[target],{old:80,next:90,revision});

  await panel.locator('.sql-chat-close').click();
  await next.waitFor();
  assert.match(await page.locator('.en-check-heading').innerText(),/4\/4 passed/);
  await next.click();
  await page.locator('#en-live-reply').waitFor();
  await page.locator('[data-en-action=select-block][data-index="4"]').click();
  await next.waitFor();
  await fields.last().fill(drafts[3]+' Another idea.');
  assert.equal(await next.count(),0);
  assert.equal(await page.locator('.en-navigation [data-en-action=advance]').isDisabled(),true);
  await fields.last().fill(drafts[3]);
  await page.locator('[data-en-action=select-block][data-index="5"]').click();
  await page.locator('[data-en-action=select-block][data-index="4"]').click();
  await next.waitFor();
  console.log('PASS Only a current 4/4 result offers a shortcut to Speaking. Editing removes it immediately.');
  await card.locator('[data-en-action=rollback-task]').click();
  await criteria.waitFor({state:'detached'});
  assert.equal(await card.locator('h3').innerText(),prompt);
  assert.equal(await fields.last().inputValue(),drafts[3]);
  const restored=await attempt();
  assert.deepEqual(restored.answers,original.answers);
  assert.deepEqual(scores(restored),scores(original));
  assert.equal(restored.revisedGrades?.[target],undefined);
  assert.equal((await checks()).length,initialChecks.length+1);
  const first=page.locator('.en-prompt-card[aria-labelledby="task-grammar-0"]');
  const marks=first.locator('.en-answer-overlay mark.is-error');
  assert.deepEqual(await marks.allTextContents(),['Team','without']);
  const changed='The team failed to load calendar without label in it.';
  await fields.first().fill(changed);
  assert.deepEqual(await marks.allTextContents(),['without']);
  assert.equal(await marks.first().getAttribute('data-start'),String(changed.indexOf('without')));
  assert.equal(await first.locator('.en-answer-overlay').textContent(),changed);
  await first.locator('[data-en-show-correction]').last().click();
  assert.equal(await fields.first().evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),'without');
  await fields.first().fill(changed.replace('without','with'));
  assert.equal(await marks.count(),0);
  assert.deepEqual(await first.locator('.en-checked-draft mark.is-error').allTextContents(),['Team','without']);
  // Reload the edited draft, then ensure the previous marks are cleared as soon as the next check starts.
  await fields.first().fill(changed);
  await page.locator('[data-en-action=select-block][data-index="1"]').click();
  await page.locator('[data-en-action=select-block][data-index="4"]').click();
  assert.deepEqual(await marks.allTextContents(),['without']);
  await app.evaluate(()=>{globalThis.holdSubmission=true;});
  await page.locator('[data-en-action=ai-grade][data-area=grammar]').click();
  await page.locator('[data-en-action=ai-grade]').filter({hasText:'Checking in the background'}).waitFor();
  assert.equal(await marks.count(),0);
  await app.evaluate(async()=>{
    globalThis.holdSubmission=false;
    globalThis.releaseSubmission?.();
  });
  await page.locator('[data-en-action=ai-grade]').filter({hasText:'Checking in the background'}).waitFor({state:'detached'});
  console.log('PASS Edited words lose their own underline, untouched words and their links move with the draft.');
  await page.locator('[data-en-action=select-block][data-index="5"]').click();
  const speaking=page.locator('.en-speaking-main');
  const reply=speaking.locator('#en-live-reply');
  const opening=await speaking.locator('#en-speaking-question').innerText();
  const restart=speaking.locator('[data-en-action=restart-speaking]');
  const writing=speaking.locator('[data-en-action=advance]');
  const send=async text=>{
    await reply.fill(text);
    await speaking.locator('[data-en-action=dialogue]').click();
  };
  assert.equal(await restart.count(),0);
  await send('I would restore the old version so support can use the calendar today.');
  await speaking.locator('[data-en-answer="live-speaking-1"]').waitFor();
  await send('I would check whether the old version can load appointments without a label.');
  await restart.click();
  await speaking.locator('[data-en-answer="live-speaking-3"]').waitFor();
  assert.equal(await reply.inputValue(),'');
  assert.equal(await speaking.locator('#en-speaking-question').innerText(),opening);
  assert.equal(await speaking.locator('.en-speaking-latest').count(),0);
  assert.equal(await writing.isEnabled(),true);
  assert.match(await speaking.locator('.en-task-source').filter({hasText:'Previous completed dialogue'}).textContent(),/restore the old version/);
  await send('I would test the new release on a copy of the calendar first.');
  await speaking.locator('[data-en-answer="live-speaking-4"]').waitFor();
  assert.equal(await writing.isEnabled(),true);
  assert.equal(await page.locator('.en-navigation [data-en-action=advance]').isEnabled(),true);
  await writing.click();
  await page.locator('textarea[data-en-answer=writing]').waitFor();
  assert.equal((await attempt()).blockIndex,6);
  console.log('PASS Speaking restarts at the first question and Writing stays available after a new reply.');
  // Real renderer -> IPC -> prompt. Edit the answer while the question panel stays open.
  await app.evaluate(()=>{
    globalThis.writingRequests=[];
    globalThis.__recallInspectHint=input=>globalThis.writingRequests.push(JSON.parse(input));
  });
  const message=page.locator('textarea[data-en-answer=writing]');
  await message.fill('The original support update.');
  await page.locator('[aria-controls=en-luna-panel]').click();
  const askWriting=async(text,scope)=>{
    const before=await app.evaluate(()=>globalThis.writingRequests.length);
    await panel.locator('#en-luna-target').selectOption(scope);
    await message.fill(text);
    await panel.locator('#en-luna-question').fill('Глянь тепер');
    await panel.locator('form button[type=submit]').click();
    await panel.locator('form button[type=submit]:enabled').waitFor();
    const request=await app.evaluate((_,index)=>globalThis.writingRequests[index],before);
    assert.ok(request,'Expected a request to the tutor');
    assert.equal(scope==='auto'?request.coaching.currentDraft:request.instructions[0].draft,text);
  };
  await askWriting('The test passed. Support should check the old appointment.','auto');
  await askWriting('The appointment now loads and the calendar opens.','__block__');
  console.log('PASS Lesson 8 Writing · Luna received the latest draft in automatic and whole-block mode.');
  assert.deepEqual(errors,[]);
  console.log('PASS Lesson 8 Grammar · optional reason, one automatic regrade, draft preserved, rollback.');
}finally{
  if(app){
    await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0));}).catch(()=>{});
    await app.close().catch(()=>{});
  }
  await rm(root,{recursive:true,force:true,maxRetries:3});
}
