import {_electron as electron} from 'playwright';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const data=await fs.mkdtemp(path.join(os.tmpdir(),'recall-motion-'));
const env={...process.env,RECALL_DEMO_DATA_DIR:data,RECALL_TEST_CLOCK:'1'};
delete env.ELECTRON_RUN_AS_NODE;
const packaged=process.env.RECALL_TEST_EXE;
const launch=async fn=>{
  const app=await electron.launch({executablePath:packaged||createRequire(import.meta.url)('electron'),
    env,args:[...(packaged?[]:['.']),'--demo'],timeout:40000});
  try{
    const page=await app.firstWindow({timeout:30000});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await app.evaluate(({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
      for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
    });
    await page.setViewportSize({width:1330,height:855});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('#recall-motion').waitFor();
    // Observe the engine without replacing animate(), timers, or the IPC bridge.
    await page.evaluate(()=>{
      window.seen=new Set();
      document.addEventListener('animationstart',e=>window.seen.add(e.animationName));
      function track(){
        for(const a of document.getAnimations())if(a.id)window.seen.add(a.id);
        requestAnimationFrame(track);
      }
      track();
    });
    const saw=async id=>page.waitForFunction(id=>window.seen.has(id),id,{timeout:3500}).catch(async err=>{
      console.error('Missing',id,'seen',await page.evaluate(()=>[...window.seen]));throw err;
    });
    const reset=async()=>{await page.waitForTimeout(500);await page.evaluate(()=>window.seen.clear());};
    const shot=async file=>{if(env.RECALL_UI_SHOTS)await page.screenshot({path:path.join(env.RECALL_UI_SHOTS,file+'.png')})};
    await fn(page,saw,reset,shot);
    assert.deepEqual(errors,[]);
  }finally{
    await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0))}).catch(()=>{});
    await app.close().catch(()=>{});
  }
};
const state=(page,state)=>page.waitForFunction(s=>document.documentElement.dataset.recallMotion===s&&
  document.querySelector('#recall-motion')?.getAttribute('aria-pressed')===String(s==='on'),state);
const silent=async page=>{
  await page.waitForTimeout(380);
  assert.deepEqual(await page.evaluate(()=>[...window.seen].filter(x=>/^(recall-|luna-|en-)/.test(x))),[]);
};
try{
  await launch(async(page,saw,reset,shot)=>{
    await state(page,'off');
    await page.locator('#nav-courses').click();
    await silent(page);
    const toggle=page.locator('#recall-motion');
    const width=(await toggle.boundingBox()).width;
    await toggle.click();
    await state(page,'on');
    await saw('recall-power');
    await saw('recall-page');
    assert.equal((await toggle.boundingBox()).width,width);
    await reset();
    await page.locator('#nav-home').click();
    await saw('recall-travel');
    await saw('recall-page');
    await saw('recall-progress');
    await page.waitForFunction(()=>!document.getAnimations().some(a=>a.id.startsWith('recall-')),null,{timeout:2000});
    await shot('motion-home');
    await reset();
    await silent(page);
    await toggle.click();
    await state(page,'off');
    await reset();
    await page.locator('#nav-courses').click();
    await silent(page);
    await page.locator('#nav-settings').click();
    await page.locator('#node-assist-capture').waitFor();
    const initialSize=page.viewportSize();
    for(const width of [980,768,480]){
      await page.setViewportSize({width,height:700});
      assert.ok(await page.evaluate(()=>{
        const root=document.documentElement;
        const field=document.getElementById('node-assist-capture');
        return root.scrollWidth<=root.clientWidth+1 && field.getBoundingClientRect().right<=root.clientWidth;
      }), 'Settings should fit the window at '+width+'px');
    }
    await page.setViewportSize(initialSize);
    await page.locator('#nav-courses').click();
    await toggle.click();
    await state(page,'on');
    console.log('PASS default off, switch stays in place, page settles without idle motion');
  });
  await launch(async(page,saw,reset,shot)=>{
    await state(page,'on');
    await page.locator('#nav-english').click();
    await page.locator('[data-en-action=start]').click();
    await page.locator('.en-route').waitFor();
    await reset();
    const choose=i=>page.locator('[data-en-action=select-block][data-index="'+i+'"]').click();
    await choose(2);
    await saw('recall-block');
    await saw('recall-travel');
    const answer=page.locator('[data-en-answer=reading-0]');
    await reset();
    await answer.fill('The user cannot save a booking.');
    await silent(page);
    await page.locator('[data-en-action=reading-next]').click();
    await saw('recall-passage');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'en-reading-step-title');
    await page.locator('[aria-controls=en-luna-panel]').click();
    await saw('luna-panel-in');
    await page.locator('#en-luna-panel .sql-chat-close').click();
    await choose(6);
    await page.locator('[data-en-action=clarify-writing]').click();
    await saw('recall-rewrite');
    await saw('recall-requirement');
    await page.waitForTimeout(520);
    await shot('motion-writing');
    await page.emulateMedia({reducedMotion:'reduce'});
    await reset();
    await choose(2);
    await page.locator('[aria-controls=en-luna-panel]').click();
    await silent(page);
    await page.locator('[data-en-answer=reading-1]').waitFor();
    assert.equal(await page.evaluate(async()=>(await window.recall.bootstrap()).english.attempt.answers['reading-0']),'The user cannot save a booking.');
    console.log('PASS saved preference, tabs, Reading focus, typing, Luna, changed criteria and reduced motion');
  });
}finally{await fs.rm(data,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
