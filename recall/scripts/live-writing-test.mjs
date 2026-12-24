import {tsImport} from 'tsx/esm/api';
import {_electron as electron} from 'playwright';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const root=await fs.mkdtemp(path.join(os.tmpdir(),'recall-writing-note-'));
const {EnglishController}=await tsImport('../src/modules/english/controller.ts',import.meta.url);
const {getLesson}=await tsImport('../src/modules/english/vendor/course.ts',import.meta.url);
const c=new EnglishController();c.start('demo');
const a=c.document.course.activeSession;
a.lesson=structuredClone(getLesson('daily-007'));a.lessonId=a.lesson.id;
a.readingStepId=a.lesson.reading.steps[0].id;a.paused=true;c.document.runs=[];c.document.activeRunId=null;
const dir=path.join(root,'modules','english');
await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'state.json'),JSON.stringify(c.document));
const env={...process.env,RECALL_DEMO_DATA_DIR:root,RECALL_TEST_CLOCK:'1',RECALL_LIVE_TEST:'1'};
if(!env.RECALL_REAL_SELECTION)env.GEMINI_API_KEY='demo';
delete env.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({executablePath:env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron'),args:[...(env.RECALL_TEST_EXE?[]:['.']),'--demo',...(env.RECALL_LIVE_WAV?['--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+env.RECALL_LIVE_WAV+'%noloop']:[])],env,timeout:60000});
try{
 const page=await app.firstWindow({timeout:60000});page.setDefaultTimeout(18000);
 page.on('pageerror',e=>console.warn(e.message.slice(0,150)));
 await page.locator('#nav-english').click();
 await app.evaluate(({BrowserWindow},mock)=>{
   const w=BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().includes('/index.html'));
   for(const k of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])w[k]=()=>{};
   if(!mock)return;
   globalThis.questions=[];
   globalThis.WebSocket=class {
     readyState=1;bufferedAmount=0;
     constructor(){setTimeout(()=>this.onopen(),10)}
     close(){this.readyState=3}
     post(serverContent){this.onmessage({data:JSON.stringify({serverContent})})}
     send(data){
       const {setup,realtimeInput:r}=JSON.parse(data);
       if(setup)setTimeout(()=>this.onmessage({data:JSON.stringify({setupComplete:{}})}),30);
       if(!r?.text)return;
       globalThis.questions.push(r.text);
        if(r.text.includes('Переклади виділений фрагмент')){
          const prefix='Кожен покупець заповнює ту саму форму. '.repeat(28);
          setTimeout(()=>this.post({outputTranscription:{text:prefix}}),40);
          setTimeout(()=>this.post({outputTranscription:{text:'Завершили більше замовлень.'},turnComplete:true}),280);
          return;
        }
       setTimeout(()=>this.post({outputTranscription:{text:'Поясни результат пілоту.'}}),50);
       setTimeout(()=>this.post({outputTranscription:{text:' Телефон потрібен для пізнього самовивозу.'},turnComplete:true}),360);
     }
   }
 },!env.RECALL_REAL_SELECTION);
 await page.locator('[data-en-action=start]').click();
 await page.locator('[data-en-action=select-block][data-index="6"]').click();
 const writing=page.locator('[data-en-answer=writing]').first(),brief=page.locator('.en-writing-brief');
 const old='The check showed that relevant solutions was in';
 await writing.fill(old);await brief.scrollIntoViewIfNeeded();
 assert.match(await brief.innerText(),/skipped only the phone number field/i);
 const launcher=page.locator('.en-luna-widget .sql-chat-launcher');
 await launcher.click();
 const live=page.locator('#recall-live'),input=live.locator('form input'),note=page.locator('#recall-live-note');
 if(env.RECALL_TRANSLATE_MIC){
   assert.ok(env.RECALL_REAL_SELECTION&&env.RECALL_LIVE_WAV,'Translation test needs a synthetic WAV and a Gemini test connection');
   await app.evaluate(()=>{
     const send=WebSocket.prototype.send;
     globalThis.packetCounts={audio:0,other:0};
     WebSocket.prototype.send=function(data){
       const {realtimeInput:r}=JSON.parse(data);
       if(r&&!r.audioStreamEnd)globalThis.packetCounts[r.audio?'audio':'other']++;
       return send.call(this,data);
     };
   });
   await live.locator('select').selectOption('translate:uk');
   await live.getByText('Увімкнути',{exact:true}).click();
   const mic=live.getByRole('button',{name:'Мікрофон вимк.'});
   await mic.waitFor();
   await live.getByText('Увімкни мікрофон для перекладу.').waitFor({timeout:22000}).catch(async e=>{console.log('Translation startup',await live.locator('p').textContent());throw e});
   assert.equal(await input.isVisible(),false);
   assert.equal(await app.evaluate(()=>globalThis.packetCounts.audio),0);
   await mic.click();
   try{
     await note.locator('p').filter({hasText:/магазин|номер|телефон|самовив|замовлення|покупц/i}).waitFor({timeout:22000});
     await page.waitForTimeout(4200);
     console.log('Ukrainian captions',await note.locator('p').innerText());
     await live.getByRole('button',{name:'Мікрофон ✓'}).click();
     await page.waitForTimeout(600);
     const sent=await app.evaluate(()=>globalThis.packetCounts);
     assert.ok(sent.audio>0);assert.ok(sent.other===0,'Only audio and its end marker are permitted');
     await page.waitForTimeout(1000);
     assert.deepEqual(await app.evaluate(()=>globalThis.packetCounts),sent);
     console.log('Audio-only stream stopped correctly',sent);
     await live.getByRole('button',{name:'Зупинити'}).click();
   }catch(e){console.log('Translation status',await live.locator('p').textContent());throw e}
 }else{
 await live.locator('select').selectOption('lesson');
 await live.getByText('Увімкнути',{exact:true}).click();
 await input.waitFor({timeout:25500}).catch(async e=>{console.log('Live startup',await live.locator('p').textContent(),await live.locator('select').inputValue());throw e});
 await brief.locator('p').first().evaluate(el=>{
   const range=document.createRange();range.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(range);
   el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
 });
 const start=Date.now();
 if(env.RECALL_LIVE_WAV)await live.getByText('Мікрофон вимк.').click();
 else{await input.fill('Поясни українською виділений результат, про що тут мова?');await input.press('Enter');}
 await note.waitFor({timeout:32000});
 console.log('first visible text ms',Date.now()-start);
 await page.waitForFunction(()=>!document.querySelector('#recall-live')?.shadowRoot.querySelector('form button').disabled,null,{timeout:40000});
 if(env.RECALL_LIVE_WAV)await live.getByText('Мікрофон ✓').click();
 const output=await note.locator('p').innerText();
 console.log('selection reply',output);
 assert.doesNotMatch(output,/\bwas\b|\bwere\b|solutions/i);
 assert.match(output,/телефон|покуп|замовл|клієнт|пілот|самовив|результат/i);
 if(!env.RECALL_REAL_SELECTION){
   const prompt=await app.evaluate(()=>globalThis.questions[0]);
   assert.match(prompt,/selectedLessonText/);assert.ok(!prompt.includes('solutions was'));
 }
 if(!env.RECALL_REAL_SELECTION||env.RECALL_TEST_TRANSLATE){
   await note.getByRole('button',{name:'Закрити підказку'}).click();
   await live.getByRole('button',{name:'Перекласти',exact:true}).click();
   await note.waitFor({timeout:32000});
   await page.waitForFunction(()=>!document.querySelector('#recall-live')?.shadowRoot.querySelector('form button').disabled,null,{timeout:40000});
   const translation=await note.locator('p').innerText();
   if(!env.RECALL_REAL_SELECTION){
     const follow=await app.evaluate(()=>globalThis.questions.at(-1));
     assert.match(follow,/Переклади виділений фрагмент/);
     assert.match(follow,/previousTurns.*Поясни українською/);
     assert.match(follow,/selectedLessonText.*late pickup/);
     assert.doesNotMatch(follow,/solutions was/);
     assert.ok(translation.length>1000);
     assert.match(translation,/Завершили більше замовлень\.$/);
   }else{
     console.log('translation',translation);
     assert.match(translation,/номер|телефон/i);
     assert.match(translation,/більше|зросл|більшій|збільшил/i);
     assert.match(translation,/вдень|денн|удень|день/i);
   }
   console.log('Translation follow-up OK');
 }
 const currentText=await note.locator('p').innerText();
 await writing.fill(old+' ');
 await page.waitForTimeout(300);
 assert.equal(await note.locator('p').innerText(),currentText);
 // Writing can scroll the passage offscreen. Its note should reappear at the source.
 await brief.scrollIntoViewIfNeeded();
 await note.waitFor({state:'visible'});
 await note.getByRole('button',{name:'Закрити підказку'}).click();
 await page.locator('.en-luna-widget .sql-chat-close').click();
 const box=await live.boundingBox();console.log('folded indicator',box);
 assert.ok(box.width<200&&box.height<54);
 await launcher.click();
 await live.getByText('Стежу ✓',{exact:true}).waitFor();
 await page.locator('.en-luna-widget .sql-chat-close').click();
 await writing.fill(old+' place.');
 await note.getByText(/Яке число/).waitFor({timeout:22000});
 assert.equal(await writing.inputValue(),old+' place.');
 await writing.fill(old.replace('was','were')+' place.');
 await note.waitFor({state:'detached'});
 await launcher.click();
 await live.getByText('Стежу ✓').click();
 await input.fill('Назви може умову відредагуй типу');await input.press('Enter');
 await page.locator('[data-en-action=rollback-task]').waitFor({timeout:15000}).catch(async e=>{console.log('edit status',await live.locator('p').textContent());throw e});
 await page.getByText(/Your colleague will set up checkout/).first().waitFor();
 assert.equal(await writing.inputValue(),old.replace('was','were')+' place.');
 await page.locator('[data-en-action=rollback-task]').click();
 await page.locator('[data-en-action=rollback-task]').waitFor({state:'detached'});
 assert.equal(await writing.inputValue(),old.replace('was','were')+' place.');
 console.log('Selection, dismissal, local watch, actual edit + undo, draft OK');
 if(!await page.locator('#en-luna-question').isVisible())await launcher.click();
 const regular=page.locator('#en-luna-question');
 await regular.fill('Назви може умову відредагуй типу');
 await page.locator('.en-luna-widget form button[type=submit]').click();
 await page.locator('[data-en-action=rollback-task]').waitFor();
 await page.getByText(/Your colleague will set up checkout/).first().waitFor();
 assert.equal(await writing.inputValue(),old.replace('was','were')+' place.');
 console.log('Luna also edits the actual card OK');
 }
}finally{
 await app.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows())if(win.webContents.getURL().includes('/index.html'))win.emit('query-session-end',{})}).catch(()=>{});
 await app.close();
}