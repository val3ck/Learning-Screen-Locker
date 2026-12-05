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
  assert.deepEqual(Object.keys(boot.tracks),['postgresql','english','nodejs','git','vim','linux','tickets']);
  assert.equal(await page.locator('#sidebar-tracks li').count(),4);
  const ticketWindow=app.waitForEvent('window');
  await page.locator('#start-tickets').click();
  const ticketsPage=await ticketWindow;
  await ticketsPage.waitForURL('**/daily-tickets.html');
  await ticketsPage.getByRole('heading',{name:'json-server',exact:true}).waitFor();
  await ticketsPage.getByRole('button',{name:'Взяти тікет',exact:true}).waitFor();
  assert.equal(await ticketsPage.locator('.ticket-board li').count(),4);
  assert.deepEqual(boot.tracks.tickets,{done:0,total:7});
  assert.equal(boot.startTimes.tickets,'18:30');
  await ticketsPage.close();
  await page.getByRole('button',{name:'Курси',exact:true}).click();
  await page.getByRole('heading',{name:'Курси',exact:true}).waitFor();

  assert.deepEqual(await page.locator('.track-card[data-recall-course]').evaluateAll(cards=>cards.map(card=>card.dataset.recallCourse)),['git','vim','linux']);
  await page.getByRole('heading',{name:'Rust Workshop',exact:true}).waitFor();
  const freeLinuxWindow=app.waitForEvent('window',{predicate:win=>win.url()==='recall://app/browser-tutor.html'});
  await page.locator('#open-track-linux').click();
  const freeLinux=await freeLinuxWindow;
  await freeLinux.getByRole('button',{name:'Зберегти й вийти'}).waitFor();
  assert.equal(await freeLinux.locator('#clock').isVisible(),false);
  assert.equal(await freeLinux.locator('#pause').isVisible(),false);
  const freeLinuxClosed=freeLinux.waitForEvent('close',{timeout:8000});
  await freeLinux.getByRole('button',{name:'Зберегти й вийти'}).click();
  await freeLinuxClosed;
  const dockerWindow=app.waitForEvent('window', {predicate:window=>window.url().includes('/docker-course.html')});
  await page.locator('[data-open-docker]').click();
  const docker=await dockerWindow;
  await docker.getByRole('heading',{name:'Docker за 3 дні',exact:true}).waitFor();
  await docker.getByRole('heading',{name:'Підготовка WSL',exact:true}).waitFor();
  assert.equal(await docker.locator('.route-card').count(),3);
  await docker.getByRole('button',{name:'Запитати ШІ'}).click();
  await docker.getByRole('textbox',{name:'Твоє запитання'}).fill('Що робить docker info?');
  await docker.getByRole('button',{name:'Запитати',exact:true}).click();
  await docker.getByText('Почни з поточної вправи й перевір одну дію.').waitFor();
  await docker.close();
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
  assert.deepEqual(stats.subjects.slice(0,7).map(subject=>subject.id),['postgresql','english','nodejs','git','vim','linux','tickets']);
  assert.equal(stats.activeMs,stats.subjects.reduce((sum,subject)=>sum+subject.activeMs,0));
  await page.locator('[data-study-subject="vim"]').waitFor();
  if(pilot)await page.locator('[data-study-subject="folder:docker-compose"]').waitFor();
  await page.locator('[data-study-subject="linux"]').waitFor();
  assert.deepEqual(boot.tracks.linux,{done:0,total:20});

  await page.locator('#nav-settings').click();
  await page.locator('#track-format-linux').selectOption('daily');
  await page.locator('#schedule-time-linux').fill('18:27');
  await page.locator('#duration-linux').fill('40');
  await page.getByRole('button',{name:'Зберегти розклад'}).click();
  await page.getByText('Розклад і тривалість збережено.').waitFor();
  assert.equal((await page.evaluate(()=>window.recall.bootstrap())).settings.trackModes.linux,'daily');
  await page.locator('#nav-home').click();
  await page.locator('#start-linux').waitFor();
  await page.evaluate(()=>window.recall.browserPractice('linux'));
  const linuxView=async script=>app.evaluate(({webContents},source)=>{
    const site=webContents.getAllWebContents().find(item=>item.getURL().startsWith('http://127.0.0.1:')&&item.getURL().includes('/#'));
    if(!site)throw Error('Linux course page was not opened.');
    return site.executeJavaScript(source);
  },script);
  await linuxView(`new Promise((resolve,reject)=>{
    const until=Date.now()+5000;
    const timer=setInterval(()=>{
      if(document.querySelector('#find-distros')){clearInterval(timer);resolve();}
      else if(Date.now()>until){clearInterval(timer);reject(Error('Linux setup did not open.'));}
    },50);
  })`);
  assert.equal(await linuxView(`!!document.querySelector('#lesson')`),false);
  await linuxView(`(async()=>{
    const rpc=window.fetch.bind(window);
    const state=await (await rpc('/api',{method:'POST',headers:{'Content-Type':'application/json',
      'X-Git-Tutor-Token':location.hash.slice(1)},body:'{"action":"state"}'})).json();
    let scans=0,installs=0;
    const result={passed:false,stage:'control',source:'echo example',
      checks:[{name:'first mismatch',passed:false,expected:'one',actual:'two'},{name:'second test',passed:false,expected:'three',actual:'four'}]};
    window.fetch=async(url,options)=>{
      if(url!=='/api')return rpc(url,options);
      const body=JSON.parse(options.body);
      if(body.action==='distros')return Response.json({distros:++scans===1?[]:['archlinux']});
      if(body.action==='install'){
        if(++installs===1)return Response.json({error:'Demo installation error'},{status:400});
        state.distro=body.distro;
        return Response.json(state);
      }
      if(body.action==='prepare')return Response.json({
        folder:'/home/student/recall-labs/'+body.id,cli:'/home/student/.local/lib/recall-linux/recall',
        files:body.id==='shell'?['README.txt']:['clinic config/active.conf'],user:'student'
      });
      if(body.action==='test')return Response.json({view:state,report:result});
      if(body.action==='import')return Response.json({view:state,report:{technical:true,message:'Demo WSL error'}});
      if(body.action==='submit'){
        const lesson=state.lessons.find(lesson=>lesson.id===body.id);
        lesson.passed=true;
        state.available=1;
        lesson.report={passed:true,stage:'control',source:'echo example',checks:[]};
        return Response.json({view:state,report:lesson.report});
      }
      return Response.json(null);
    };
  })()`);
  const click=async(selector,expected)=>linuxView(`new Promise((resolve,reject)=>{
    document.querySelector(${JSON.stringify(selector)}).click();
    const until=Date.now()+5500;
    const timer=setInterval(()=>{
      if((${expected})){clearInterval(timer);resolve();}
      else if(Date.now()>until){clearInterval(timer);reject(Error('Expected state after '+${JSON.stringify(selector)}));}
    },30);
  })`);
  await click('#find-distros',"document.querySelector('#notice').textContent.includes('не знайдено')");
  await click('#find-distros',"!document.querySelector('#install-cli').disabled");
  await click('#install-cli',"document.querySelector('#notice').textContent.includes('Demo installation error')");
  await click('#install-cli',"document.querySelector('#lesson')?.length===20");
  assert.equal(await linuxView("document.querySelector('#solution')"),null);
  await click('#prepare',"document.querySelector('#step-command')?.textContent.includes('/home/student/recall-labs/shell')");
  assert.ok(await linuxView("document.querySelector('#notice').textContent.includes('README.txt')"));
  for(const command of ['pwd','ls','cat README.txt']){
    await click('#guide-next',"document.querySelector('#step-command')?.textContent==="+JSON.stringify(command));
  }
  await click('#guide-next',"!!document.querySelector('#solution')");
  await linuxView(`document.querySelector('#solution').value='echo example'; document.querySelector('#solution').dispatchEvent(new Event('input'))`);
  await click('#test',"document.querySelector('#report-title')?.textContent.includes('Спробуй ще раз')");
  assert.equal(await linuxView(`document.querySelector('#report-area details').open`),false);
  assert.equal(await linuxView(`document.querySelector('#solution').value`),'echo example');
  await click('#import',"document.querySelector('#report-area').textContent.includes('Demo WSL error')");
  await click('#submit',"!!document.querySelector('#next-lesson')");
  const opening=app.waitForEvent('window');
  await linuxView(`document.querySelector('#tutor-toggle').click()`);
  const chat=await opening;
  await chat.waitForURL(/\/chat$/);
  assert.ok(chat,'Linux Luna popup is available');
  const concise = chat.getByRole('button',{name:'Стисло',exact:true});
  assert.equal(await concise.textContent(),'Стисло · увімкнено');
  await concise.press('Space');
  assert.equal(await concise.textContent(),'Стисло · вимкнено');
  assert.equal(await concise.getAttribute('aria-pressed'),'false');
  await chat.locator('.tutor-luna textarea').fill('Draft for the first exercise');
  const popup=await app.browserWindow(chat);
  assert.equal(await popup.evaluate(win=>win.isAlwaysOnTop()),true);
  assert.ok((await chat.locator('.chat-shell').evaluate(el=>getComputedStyle(el).backgroundColor)).includes('0.89'));
  await chat.getByRole('button',{name:'Закрити Luna'}).click();
  await click('#next-lesson',"document.querySelector('#lesson').selectedIndex===1");
  await linuxView(`document.querySelector('#tutor-toggle').click()`);
  await chat.waitForFunction(()=>document.querySelector('.tutor-luna textarea').value==='');
  await chat.locator('.tutor-luna textarea').fill('Draft for the second exercise');
  await linuxView(`const menu=document.querySelector('#lesson');menu.selectedIndex=0;menu.dispatchEvent(new Event('change'))`);
  await chat.waitForFunction(()=>document.querySelector('.tutor-luna textarea').value==='Draft for the first exercise');
  await chat.getByRole('button',{name:'Закрити Luna'}).click();
  const chatClosed=chat.waitForEvent('close',{timeout:8000});
  const checkLinux=await app.evaluate(async({BrowserWindow,webContents})=>{
    const win=BrowserWindow.getAllWindows().find(win=>win.webContents.getURL()==='recall://app/browser-tutor.html');
    const site=webContents.getAllWebContents().find(item=>item.getURL().startsWith('http://127.0.0.1:')&&item.getURL().includes('/#'));
    win.setSize(620,700);
    site.setZoomFactor(2);
    const ok=await site.executeJavaScript(`new Promise(resolve=>requestAnimationFrame(()=>resolve(document.documentElement.scrollWidth<=innerWidth+1)))`);
    const fullscreen=win.isFullScreen()||win.isKiosk();
    const light=await win.webContents.executeJavaScript("document.body.classList.contains('linux-theme')");
    const earlyExitHidden=await win.webContents.executeJavaScript('document.querySelector("#finish").hidden');
    win.destroy();
    return {ok,fullscreen,light,earlyExitHidden};
  });
  assert.deepEqual(checkLinux,{ok:true,fullscreen:false,light:true,earlyExitHidden:true});
  await chatClosed;
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(win=>win.webContents.getURL().endsWith('/chat'))),false);
  console.log('PASS Linux setup, README walkthrough, checking, separate Luna drafts, 200% zoom and session window cleanup.');
  console.log('PASS aggregate study statistics show built-in courses, folder courses and a consistent total.');
  await page.locator('#nav-settings').click();
  await page.getByRole('heading',{name:'Налаштування ШІ',exact:true}).waitFor();

  await page.locator('#track-format-linux').selectOption('course');
  await page.getByRole('button',{name:'Зберегти розклад'}).click();
  await page.getByText('Розклад і тривалість збережено.').waitFor();
  const switched=await page.evaluate(()=>window.recall.bootstrap());
  assert.equal(switched.settings.trackModes.linux,'course');
  assert.equal(switched.startTimes.linux,'18:27');
  assert.equal(switched.settings.durationMinutes.linux,40);
  console.log('PASS default course split, free exit and schedule retention when switching formats.');
  const schedule={postgresql:'08:17',english:'19:23',nodejs:'22:33',git:'16:41',vim:'17:53',linux:'18:27',tickets:'18:30'};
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
  for(const id of ['git','vim','linux'])await assert.rejects(page.evaluate(id=>window.recall.browserPractice(id),id),/вимкнено/);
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
  assert.equal(await page.locator('#sidebar-tracks li').count(),4);
  assert.equal(await page.locator('#nav-english').isVisible(),true);
  console.log('PASS track switches persist, cancel SQL invitations, hide courses and restore schedules in one click.');

  const keyForm=page.locator('#go-key-form'),modelForm=page.locator('#luna-model-form');
  const ordering=page.locator('#ai-routing-form');
  const priority=()=>page.locator('#ai-provider-order strong').allTextContents();
  assert.deepEqual(await priority(),['OpenCode Go','OpenAI','Gemini','OpenRouter Free','Grok · xAI','Groq']);
  await ordering.getByRole('combobox',{name:'Пріоритет Gemini',exact:true}).selectOption('1');
  await ordering.locator('[data-provider-order="gemini"] [data-ai-model]').fill('gemini-3-pro');
  const geminiEffort=ordering.getByRole('combobox',{name:'Effort Gemini',exact:true});
  assert.deepEqual(await geminiEffort.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','low','high']);
  await geminiEffort.selectOption('high');
  await ordering.getByRole('button',{name:'Зберегти чергу',exact:true}).press('Enter');
  await ordering.getByText('Чергу збережено.',{exact:true}).waitFor();
  assert.deepEqual((await page.evaluate(()=>window.recall.englishAI({action:'settings'}))).settings.order.slice(0,3),['gemini','opencode-go','openai']);
  const savedGemini=(await page.evaluate(()=>window.recall.englishAI({action:'settings'}))).settings.providers.find(p=>p.id==='gemini');
  assert.equal(savedGemini.model,'gemini-3-pro');
  assert.equal(savedGemini.effort,'high');
  await ordering.getByRole('button',{name:'Типова черга',exact:true}).press('Enter');
  await ordering.getByRole('button',{name:'Зберегти чергу',exact:true}).press('Enter');
  await ordering.getByText('Чергу збережено.',{exact:true}).waitFor();
  const status=page.locator('#go-status');
  assert.match(await page.locator('#ai-current-route').textContent(),/Підключи/);
  await ordering.getByRole('button',{name:'Налаштувати OpenCode Go',exact:true}).click();
  await keyForm.locator('#go-api-key').fill('oc_sk_smoke_fixture');
  await keyForm.getByRole('button',{name:'Зберегти ключ',exact:true}).click();
  await status.getByText('Ключ підключено.',{exact:true}).waitFor();
  assert.equal(await keyForm.locator('#go-api-key').inputValue(),'');
  await ordering.locator('[data-provider-order="opencode-go"]').getByText('Підписка активна',{exact:true}).waitFor();
  assert.match(await page.locator('#ai-current-route').textContent(),/OpenCode Go/);
  const goModel=ordering.locator('[data-provider-order="opencode-go"] [data-ai-model]');
  const goEffort=ordering.getByRole('combobox',{name:'Effort OpenCode Go',exact:true});
  await goEffort.selectOption('xhigh');
  await goModel.fill('plain-chat');
  assert.equal(await goEffort.isDisabled(),true);
  assert.equal(await goEffort.inputValue(),'');
  await goModel.fill('gpt-6-luna');
  await page.locator('#ai-course-overrides > summary').click();
  assert.equal(await modelForm.locator('fieldset').count(),7);
  await modelForm.locator('#luna-provider-linux').selectOption('opencode-go');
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
    linux:{provider:'opencode-go',model:'gpt-6-luna'},
  });
  await page.locator('#ai-course-overrides > summary').click();
  assert.equal(await modelForm.locator('#luna-effort-vim').getAttribute('aria-valuetext'),'Середній');
  await ordering.getByRole('button',{name:'Налаштувати OpenCode Go',exact:true}).click();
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
