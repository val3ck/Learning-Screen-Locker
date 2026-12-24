import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';


const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'recall-live-ui-'));
const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const exe=env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron');
const args=[...(env.RECALL_TEST_EXE?[]:['.']),'--demo','--use-fake-device-for-media-stream'];
if(env.RECALL_LIVE_WAV)args.push('--use-file-for-fake-audio-capture='+env.RECALL_LIVE_WAV+'%noloop');
const app=await electron.launch({executablePath:exe,args,env,timeout:60000});
app.process().stdout?.on('data',d=>{for(const line of d.toString().split('\n'))if(line.startsWith('[Live]'))console.log(line.trim())});
try{
 const page=await app.firstWindow({timeout:60000});page.setDefaultTimeout(12000);
 page.on('pageerror',e=>console.log('renderer',e.message.slice(0,220)));
 page.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,170))});
 await page.locator('#nav-english').click();
 await app.evaluate(({BrowserWindow})=>{
  const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html'));
  for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
 });
 console.log('english',await page.evaluate(async()=>{const x=(await window.recall.bootstrap()).english;return [x.readonly,x.message]}));await page.locator('[data-en-action=start]').click();
 await page.locator('.en-route').waitFor();
 await page.locator('[data-en-action="select-block"][data-index="4"]').click();
 console.log('fields',await page.locator('[data-en-answer]').evaluateAll(els=>els.map(e=>e.dataset.enAnswer)));const el=page.locator('textarea[data-en-answer="grammar-0"]').first();
 const value='I’m getting better. We may work longer and getting fewer results.';
 await el.fill(value);
 await el.evaluate(el=>el.scrollIntoView({block:'center'}));
 const p=await el.evaluate(el=>{
  const m=document.createElement('div');m.style.cssText='position:fixed;visibility:hidden;white-space:pre-wrap;box-sizing:border-box;';
  const c=getComputedStyle(el),r=el.getBoundingClientRect();
  for(const k of ['font','lineHeight','letterSpacing','padding','border','wordBreak','overflowWrap'])m.style[k]=c[k];
  m.style.width=r.width+'px';m.style.left=r.left+'px';m.style.top=r.top+'px';
  const t=document.createElement('span');t.textContent='getting';m.append(el.value.slice(0,el.value.lastIndexOf('getting')),t,' fewer results.');
  document.body.append(m);const b=t.getBoundingClientRect();m.remove();return {x:b.left+b.width/2,y:b.top+b.height/2};
 });
 await page.locator('.en-luna-widget .sql-chat-launcher').click();
 const live=page.locator('#recall-live');
 const status=live.locator('p');
 await live.locator('select').selectOption('lesson');
 await live.getByText('Увімкнути',{exact:true}).click();
 await page.waitForTimeout(1500);console.log('status',await status.textContent());
 await live.locator('form input').waitFor({timeout:24000});
 await page.mouse.move(p.x,p.y);const started=Date.now();
 if(env.RECALL_LIVE_WAV){
  await app.evaluate(()=>{
    const send=WebSocket.prototype.send;
    WebSocket.prototype.send=function(data){
      const text=JSON.parse(data).realtimeInput?.text;
      if(text)globalThis.hasVoiceFocus=text.includes('and ⟦getting⟧')&&text.includes('pointedIssue');
      return send.call(this,data);
    };
  });
  await live.getByText('Мікрофон вимк.').click();
 }else{
  await live.locator('form input').fill('Why is the second "getting" after "may work longer and" incorrect? Explain in Ukrainian.');
  await live.locator('form input').press('Enter');
 }
 await page.locator('.en-luna-widget .sql-chat-close').click();
 if(env.RECALL_LIVE_WAV)await page.waitForTimeout(6000);console.log('mid',await status.textContent());
 if(env.RECALL_LIVE_WAV)assert.equal(await app.evaluate(()=>globalThis.hasVoiceFocus),true,'The voice question should target the second getting');
 try{await page.locator('[data-assist-marker]').waitFor({timeout:35000})}
 finally{console.log('reply',await status.textContent())}
 const marker=page.locator('[data-assist-marker]');
 const box=await marker.boundingBox();
 console.log('location',p,box,'time to marker ms',Date.now()-started);
 assert.ok(box&&p.y>=box.y-3&&p.y<=box.y+box.height+3);
 assert.ok(box&&p.x>=box.x-3&&p.x<=box.x+box.width+3);
 assert.match(await status.textContent(),/may|модальн|паралельн|базов|початков|інфінітив/i);
 await page.mouse.wheel(0,68);await page.waitForTimeout(200);
 if(env.RECALL_LIVE_WAV){
  await page.locator('.en-luna-widget .sql-chat-launcher').click();
  await live.getByText('Звук вимк.').click();
  assert.equal(await live.getByText('Звук ✓').getAttribute('aria-pressed'),'true');
  await live.getByText('Мікрофон ✓').click();
  const followup=live.locator('form input');
  await followup.fill('Чому після work longer and не підходить друге getting?');
  const before=Date.now();
  await followup.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#recall-live')?.shadowRoot.querySelector('p').textContent.includes('Аналізую'));
  await page.waitForFunction(()=>/дієслов|форм|may|паралельн/i.test(document.querySelector('#recall-live')?.shadowRoot.querySelector('p').textContent),undefined,{timeout:35000});
  console.log('typed follow-up ms',Date.now()-before);
  await live.getByText('Звук ✓').click();
  await page.locator('.en-luna-widget .sql-chat-close').click();
 }
 await el.fill(value.replace('and getting','and get'));
 await marker.waitFor({state:'detached'});await page.waitForTimeout(1100);
 assert.equal(await marker.count(),0);
 assert.equal(await el.inputValue(),value.replace('and getting','and get'));
 await page.locator('[data-en-action=timed-break]').click();
 await page.locator('[data-en-action=resume-timed-break]').waitFor();
 await page.waitForFunction(()=>document.querySelector('#recall-live')?.shadowRoot.querySelector('p').textContent==='Перерва');
 assert.equal(await live.locator('form').isVisible(),false);
 assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html')).isMinimizable()),true);
 await page.locator('[data-en-action=resume-timed-break]').click();
 await page.bringToFront();
 await page.waitForFunction(()=>document.querySelector('#recall-live')?.shadowRoot.querySelector('p').textContent==='Готовий до запитання',undefined,{timeout:24000});
 assert.equal(await el.inputValue(),value.replace('and getting','and get'));
 console.log('pause + resume OK');
 await live.getByRole('button',{name:'Зупинити'}).click();
 console.log('Live pilot OK',await app.evaluate(({app})=>app.getVersion()));
}finally{
 await app.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows())if(win.webContents.getURL().includes('/index.html'))win.emit('query-session-end',{})}).catch(()=>{});
 await app.close();
}
