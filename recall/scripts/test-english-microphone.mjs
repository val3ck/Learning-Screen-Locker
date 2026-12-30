import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const dataDir=await mkdtemp(path.join(os.tmpdir(),'recall-mic-ui-'));
const env={...process.env,RECALL_TEST_CLOCK:'1',RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({
  executablePath:env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron'),
  args:[...(env.RECALL_TEST_EXE?[]:['.']),'--demo','--use-fake-device-for-media-stream'],
  env,timeout:60000
});
try{
  const page=await app.firstWindow({timeout:60000});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.locator('#nav-settings').waitFor();
  await app.evaluate(({app,BrowserWindow,dialog})=>{
    if(!process.argv.includes('--demo')||!app.getPath('userData').endsWith('sql-recall-browser-'+process.pid))
      throw Error('Expected a temporary demo profile');
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html'));
    for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
    // Simulate only the native decision. Chromium supplies fake audio and still
    // goes through the real session permission handler and MediaRecorder.
    globalThis.micTest={prompts:0,response:0};
    dialog.showMessageBox=async(owner,options)=>{
      if(owner!==win||!options?.message?.startsWith('Allow microphone access for English'))
        throw Error('Unexpected demo dialog');
      globalThis.micTest.prompts++;
      return {response:globalThis.micTest.response,checkboxChecked:false};
    };
  });
  const prompts=()=>app.evaluate(()=>globalThis.micTest.prompts);
  const status=()=>page.evaluate(()=>window.recall.englishRecordingPermission());
  const expectBlocked=async(video=false)=>{
    const result=await page.evaluate(async video=>{
      try{
        const stream=await navigator.mediaDevices.getUserMedia({audio:true,video});
        stream.getTracks().forEach(track=>track.stop());
        return 'unexpected grant';
      }catch(error){return error.name;}
    },video);
    assert.equal(result,'NotAllowedError');
  };
  await page.locator('#nav-settings').click();
  await page.locator('#english-mic-status').filter({hasText:'Запитаємо дозвіл'}).waitFor();
  assert.equal(await page.locator('#english-mic-reset').isDisabled(),true);
  await page.locator('#nav-english').click();
  await page.locator('[data-en-action=start]').click();
  await page.locator('[data-en-action=select-block][data-index="5"]').click();
  const record=page.getByRole('button',{name:'Record reply',exact:true});
  const stop=page.getByRole('button',{name:'Stop recording',exact:true});
  await record.waitFor();
  await expectBlocked();
  assert.equal(await status(),'ask');
  assert.equal(await prompts(),0);
  for(let take=1;take<=2;take++){
    await record.click();
    await stop.waitFor().catch(async error=>{
      console.error('Recording did not start',await status(),await prompts(),await page.locator('#en-notice').textContent(),errors);
      throw error;
    });
    await page.waitForTimeout(600);
    await stop.click();
    await record.waitFor();
    await page.locator('[data-en-audio] audio').first().waitFor();
    assert.equal(await status(),'allowed');
    assert.equal(await prompts(),1);
    await expectBlocked();
  }
  await expectBlocked(true);
  assert.equal(await prompts(),1);
  console.log('PASS two user-initiated recordings, one prompt, no unsolicited audio or video access');

  await page.evaluate(()=>window.recall.englishResetRecordingPermission());
  await app.evaluate(()=>{globalThis.micTest.response=1;});
  assert.equal(await status(),'ask');
  for(let attempt=1;attempt<=2;attempt++){
    await page.locator('#en-notice').evaluate(node=>{node.textContent='';});
    await record.click();
    await page.locator('#en-notice').filter({hasText:'Microphone off'}).waitFor();
    assert.equal(await status(),'declined');
    assert.equal(await prompts(),2);
    await expectBlocked();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS reset restores prompt and decline stays quiet');
}finally{
  await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0))}).catch(()=>{});
  await app.close().catch(()=>{});
}
