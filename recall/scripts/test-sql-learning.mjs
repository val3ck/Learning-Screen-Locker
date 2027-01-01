// Run with "node scripts/test-sql-learning.mjs" after building Recall.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {_electron as electron} from 'playwright';
import {tsImport} from 'tsx/esm/api';

const {catalog}=await tsImport('../src/modules/postgresql/catalog.ts',import.meta.url);
const {makeTask}=await tsImport('../src/modules/postgresql/templates.ts',import.meta.url);
const {nextLesson}=await tsImport('../src/modules/postgresql/continuation.ts',import.meta.url);
const {dayKey}=await tsImport('../src/core/calendar.ts',import.meta.url);
const index=catalog.findIndex(topic=>topic.id==='upsert');
const task=makeTask(index,0,14,1,'support');
const {topicId,title,explanation}=nextLesson(catalog.slice(0,index).map(topic=>topic.id));
assert.equal(topicId,'upsert');
assert.match(task.brief,/\bclients\b/);
task.learning={topicId,title,explanation};
const draft="INSERT INTO clients (id, name, city, email) VALUES (1, 'Софія', 'Полтава', 'sofia@example.com') ON CONFLICT (id) DO UPDATE SET city = EXCLUDED.city;";
const now=new Date();
const session={
  version:1,id:'sql-learning-test',moduleId:'postgresql',contentVersion:task.contentVersion,
  dayKey:dayKey(now),startedAt:now.toISOString(),mode:'practice',paused:true,activeMs:0,
  tasks:[makeTask(0,0,1),makeTask(1,0,2),makeTask(2,0,3),task],baseTaskCount:3,currentIndex:3,
  answers:['','','',draft],solved:[true,true,true,false],attempts:[],hintLevels:[0,0,0,0],taskElapsedMs:[0,0,0,0],
};
const root=await mkdtemp(path.join(tmpdir(),'recall-sql-learning-'));
const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:root};
delete env.ELECTRON_RUN_AS_NODE;
const errors=[];
let app;

async function resume(){
  const packaged=process.env.RECALL_TEST_EXE;
  app=await electron.launch({executablePath:packaged||createRequire(import.meta.url)('electron'),args:packaged?['--demo']:['.','--demo'],env,timeout:60000});
  const page=await app.firstWindow({timeout:60000});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('button',{name:'Продовжити зараз ↗',exact:true}).waitFor({timeout:60000});
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    for(const method of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[method]=()=>{};
  });
  await page.getByRole('button',{name:'Продовжити зараз ↗',exact:true}).click();
  await page.getByText('PostgreSQL готовий',{exact:true}).waitFor({timeout:60000});
  assert.equal(await page.locator('#answer').inputValue(),draft);
  return page;
}

async function closeSession(){
  if(!app)return;
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    win?.emit('query-session-end',{});
  });
  await app.close();
  app=undefined;
}

async function ask(page,question){
  const replies=page.locator('.sql-chat-messages .chat-model-mark');
  const count=await replies.count();
  await page.locator('#sql-chat-question').fill(question);
  await page.locator('.sql-chat form button[type=submit]').click();
  await replies.nth(count).waitFor();
  assert.equal(await page.locator('#answer').inputValue(),draft);
}

async function example(page){
  const code=page.locator('.learning-step #sql-learning-example pre code');
  await code.waitFor({state:'visible'});
  assert.equal(await code.count(),1);
  const sql=await code.innerText();
  assert.match(sql,/\bON\s+CONFLICT\b/i);
  assert.doesNotMatch(sql,/\bclients\b/i);
  return sql;
}

async function checkWrapping(page){
  const lines=['SELECT',"'"+'a'.repeat(520)+"' AS note,",...Array.from({length:25},(_,i)=>i+' AS col_'+i+','),'TRUE;'];
  const sql=lines.join('\n');
  const answer=page.locator('#answer');
  assert.equal(await answer.inputValue(),draft);
  await page.waitForFunction(()=>document.querySelector('#gutter > span').offsetHeight>24);
  assert.ok(await answer.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await answer.fill(sql);
  const heights=[];
  for(const width of [1024,1680]){
    await page.setViewportSize({width,height:830});
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    const layout=await answer.evaluate(el=>{
      const numbers=[...document.querySelectorAll('#gutter > span')];
      const css=getComputedStyle(el);
      const textHeight=el.scrollHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
      return {text:el.value,textHeight,overflow:el.scrollWidth-el.clientWidth,lineHeight:parseFloat(css.lineHeight),
        labels:numbers.map(n=>n.textContent.trim()),heights:numbers.map(n=>n.getBoundingClientRect().height)};
    });
    assert.equal(layout.text,sql);
    assert.ok(Math.abs(layout.textHeight-layout.heights.reduce((sum,h)=>sum+h,0))<2,'Gutter must align with the entire wrapped SQL text');
    assert.ok(layout.overflow<=1,'The literal must wrap without horizontal scrolling');
    assert.deepEqual(layout.labels,lines.map((_,i)=>String(i+1)));
    assert.ok(layout.heights[1]>layout.lineHeight);
    assert.ok(Math.abs(layout.heights[2]-layout.lineHeight)<1,'The next logical line occupies one row');
    heights.push(layout.heights[1]);
    for(const fraction of [0.5,0]){
      const target=await answer.evaluate((el,f)=>el.scrollTop=Math.floor((el.scrollHeight-el.clientHeight)*f),fraction);
      if(fraction)assert.ok(target>0);
      await page.waitForFunction(y=>Math.abs(document.querySelector('#gutter').scrollTop-y)<=1,target);
    }
  }
  assert.ok(heights[0]>heights[1],'Widening the editor should shrink the wrapped gutter row');
  await answer.press('Control+Enter');
  await page.locator('#results table').first().waitFor();
  assert.equal(await answer.inputValue(),sql);
  assert.equal(await page.locator('#results tbody td').first().textContent(),'a'.repeat(520));
}

try{
  const sessions=path.join(root,'sessions');
  await mkdir(sessions);
  await writeFile(path.join(sessions,session.id+'.json'),JSON.stringify(session));
  let page=await resume();
  const visibleCode='.learning-step #sql-learning-example pre code:visible';
  assert.equal(await page.locator(visibleCode).count(),0);
  await page.locator('.sql-chat-launcher').click();
  await ask(page,'Можеш в завдання додати цей синтакс DELETE FROM');
  await page.locator('#sql-syntax code').waitFor();
  assert.equal(await page.locator('#sql-syntax code').innerText(),'DELETE FROM назва_таблиці WHERE умова;');
  await ask(page,'зміни текст так, щоб пілся пояснення йшов один приклад синтаксису');
  const first=await example(page);
  await ask(page,'Так - поміняй це у навчальній вправі');
  assert.equal(await example(page),first);
  await closeSession();
  page=await resume();
  assert.equal(await example(page),first);
  assert.match(await page.locator('#sql-syntax code').innerText(),/DELETE FROM/);
  await page.locator('#sql-syntax-toggle').click();
  await page.locator('#sql-syntax').waitFor({state:'hidden'});
  console.log('PASS SQL syntax pinned by Luna, restored and removed.');
  await page.locator('#sql-hide-example').click();
  await page.locator(visibleCode).waitFor({state:'hidden'});
  assert.equal(await page.locator('#answer').inputValue(),draft);
  console.log('PASS Upsert example inserted once, saved through restart and removed without changing the draft.');
  await checkWrapping(page);
  assert.deepEqual(errors,[]);
  console.log('PASS SQL wrap, logical line numbers, resizing and scroll sync.');
}finally{
  await closeSession();
  await rm(root,{recursive:true,force:true,maxRetries:3});
}
