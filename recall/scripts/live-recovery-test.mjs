// Replaces only the transport inside the isolated --demo main process.
// No credentials, network, system input, or desktop captures are required.
import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const env={...process.env,RECALL_DEMO_DATA_DIR:await fs.mkdtemp(path.join(os.tmpdir(),'recall-wire-')),RECALL_LIVE_TEST:'1',RECALL_TEST_CLOCK:'1',GEMINI_API_KEY:'demo'};
delete env.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({
  executablePath:env.RECALL_TEST_EXE||createRequire(import.meta.url)('electron'),
  args:[...(env.RECALL_TEST_EXE?[]:['.']),'--demo','--use-fake-device-for-media-stream'],env,timeout:90000
});
try{
  const page=await app.firstWindow({timeout:90000});
  page.setDefaultTimeout(25000);

  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html'));
    for(const key of ['setKiosk','setFullScreen','setAlwaysOnTop','setBounds'])win[key]=()=>{};
    globalThis.wires=[];
    globalThis.WebSocket=class {
      readyState=1;bufferedAmount=0;counts={};
      constructor(){globalThis.wires.push(this);setTimeout(()=>this.onopen(),10)}
      send(packet){
        const {setup,realtimeInput}=JSON.parse(packet);
        if(setup){setTimeout(()=>this.deliver({setupComplete:{}}),20);return}
        for(const k of Object.keys(realtimeInput))this.counts[k]=(this.counts[k]||0)+1;
      }
      deliver(obj){this.onmessage({data:JSON.stringify(obj)})}
      close(){this.readyState=3}
    };
  });
  if(env.RECALL_LIVE_SQL==='1'){
    await page.getByRole('button',{name:'Потренуватися зараз'}).click();
    const sql=page.getByRole('textbox',{name:'Твій SQL'});
    await sql.fill('SELECT SUM(amount) FROM orders;');
    await page.locator('.sql-chat-launcher:visible').first().click();
    const panel=page.locator('#recall-live');
    await panel.locator('select').selectOption('lesson');
    await panel.getByText('Увімкнути',{exact:true}).click();
    const ask=panel.locator('form input');
    await ask.fill('What does SUM do?');await ask.press('Enter');
    await page.waitForFunction(()=>document.querySelector('#recall-live')?.shadowRoot.querySelector('form input').value==='');
    await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Функція "SUM" додає значення.'},turnComplete:true}}));
    await panel.getByText('Функція "SUM" додає значення.').waitFor();
    await page.locator('[data-assist-marker]').waitFor();
    await sql.fill('SELECT COUNT(*) FROM orders;');
    await page.locator('[data-assist-marker]').waitFor({state:'detached'});
    await panel.getByText('Зупинити').click();
    console.log('SQL before submission, exact word and removal OK');
  }else{
  await page.locator('#nav-english').click();
  await page.locator('[data-en-action=start]').click();
  await page.locator('[data-en-action="select-block"][data-index="4"]').click();
  const field=page.locator('textarea[data-en-answer="grammar-0"]').first();
  const draft='I’m getting better. We may work longer and getting fewer results.';
  await field.fill(draft);
  await page.locator('.en-luna-widget .sql-chat-launcher').click();
  const live=page.locator('#recall-live'),input=live.locator('form input');
  if(env.RECALL_LIVE_BLOCKS==='1'){
    await page.locator('.en-luna-widget .sql-chat-close').click();
    for(let i=0;i<8;i++){
      const button=page.locator('[data-en-action="select-block"][data-index="'+i+'"]');
      await button.click();
      await page.locator('.en-route .current [data-index="'+i+'"]').waitFor();
      const noChat=i===7;
      if(noChat)await live.getByText('✦ Live',{exact:true}).click();
      else await page.locator('.en-luna-widget .sql-chat-launcher').click();
      await live.locator('select').selectOption('lesson');
      const previous=await app.evaluate(()=>globalThis.wires.length);
      await live.getByText('Увімкнути',{exact:true}).click();await input.waitFor();
      await input.fill('Що означає умова?');await input.press('Enter');
      await page.waitForFunction(()=>document.querySelector('#recall-live')?.shadowRoot.querySelector('form input').value==='');
      const counts=await app.evaluate(()=>globalThis.wires.at(-1).counts);
      assert.equal(counts.text,1);
      assert.ok(counts.video>=1);
      assert.ok(!counts.audio);
      await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Знайди в умові відомий факт.'},turnComplete:true}}));
      await live.getByText('Знайди в умові відомий факт.').waitFor();
      await live.getByText('Зупинити').click();
      if(!noChat)await page.locator('.en-luna-widget .sql-chat-close').click();
      assert.equal(await app.evaluate(()=>globalThis.wires.length),previous+1);
      assert.equal(await app.evaluate(()=>globalThis.wires.at(-1).readyState),3);
      console.log('Block',i+1,'text + frame, no mic, stop OK');
    }
  }else if(env.RECALL_LIVE_EDITOR==='1'){
    // Self-contained WPF fixture. No interaction with the student's programs.
    const {spawn}=await import('node:child_process');
    const title='Recall practice '+process.pid;
    const script=`
      Add-Type -AssemblyName PresentationFramework
      Add-Type -Name LiveTestWindow -Namespace Recall -MemberDefinition '
        [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
        [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr handle);'
      $win=[Windows.Window]::new()
      $win.Title='${title}'
      $win.Width=515
      $win.Height=245
      $win.WindowStartupLocation='Manual'
      $win.Left=30
      $win.Top=40
      $box=[Windows.Controls.TextBox]::new()
      $box.FontSize=18
      $box.Margin=[Windows.Thickness]::new(12)
      $box.Text='We may work longer and getting fewer results.'
      $win.Content=$box
      $win.Add_ContentRendered({
        $hwnd=[Windows.Interop.WindowInteropHelper]::new($win).Handle
        [Console]::WriteLine('ready '+$hwnd.ToInt64())
      })
      $timer=[Windows.Threading.DispatcherTimer]::new()
      $timer.Interval=[TimeSpan]::FromMilliseconds(200)
      $timer.Add_Tick({
        if(Test-Path -LiteralPath $env:RECALL_FIXTURE_SHOW){
          $timer.Stop()
          $win.Topmost=$true
          $handle=[Windows.Interop.WindowInteropHelper]::new($win).Handle
          [void][Recall.LiveTestWindow]::SetForegroundWindow($handle)
          [void]$win.Activate()
          [void][Windows.Input.Keyboard]::Focus($box)
          [Console]::WriteLine('focused '+([Recall.LiveTestWindow]::GetForegroundWindow() -eq $handle))
        }
      })
      $timer.Start()
      [void]$win.ShowDialog()
    `;
    const signal=path.join(env.RECALL_DEMO_DATA_DIR,'show');
    const child=spawn('powershell.exe',['-NoProfile','-STA','-Command',script],{windowsHide:true,env:{...env,RECALL_FIXTURE_SHOW:signal},stdio:['ignore','pipe','pipe']});
    let msg='';child.stdout.on('data',data=>msg+=String(data));
    const until=async fn=>{for(let i=0;i<80;i++){if(await fn())return;await page.waitForTimeout(200)}throw Error('Editor unavailable '+msg)};
    try{
      await until(()=>msg.includes('ready'));
      await page.bringToFront();
      await live.getByText('Оновити',{exact:true}).click();
      const choice=live.locator('option').filter({hasText:title});
      await choice.waitFor({state:'attached'});
      const id=await choice.getAttribute('value');
      assert.equal(id.split(':')[1],msg.match(/ready (\d+)/)[1]);
      await live.locator('select').selectOption(id);
      await live.getByText('Увімкнути',{exact:true}).click();
      await input.waitFor();
      await input.fill('Why getting?');await input.press('Enter');
      await until(()=>app.evaluate(()=>globalThis.wires.at(-1)?.counts?.text===1));
      assert.ok(await app.evaluate(()=>globalThis.wires.at(-1)?.counts?.video>0));
      // Keep Recall visible; hiding a focused lesson triggers its native restore handler.
      await fs.writeFile(signal,'1');
      await until(()=>msg.includes('focused True'));
      await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Перевір "getting" після may.'},turnComplete:true}}));
      const shown=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.getTitle()==='Recall AI Helper pointer'&&w.isVisible()&&!w.isFocusable()));
      await until(shown);
      child.kill();
      await until(async()=>!await shown());
      console.log('Correct HWND, frames, passive marker and source closure OK');
    }finally{if(!child.killed)child.kill()}
  }else{
  await live.locator('select').selectOption('lesson');
  assert.equal(await app.evaluate(()=>globalThis.wires.length),0);
  await live.getByText('Увімкнути',{exact:true}).click();
  await input.waitFor();
  const ask=async()=>{
    await input.fill('Why is the second getting incorrect?');await input.press('Enter');
    await page.waitForFunction(()=>document.querySelector('#recall-live')?.shadowRoot.querySelector('form input').value==='');
  };
  await ask();
  await field.fill(draft.replace('and getting','and get'));
  await page.waitForTimeout(1600);
  await app.evaluate(()=>globalThis.wires[0].deliver({serverContent:{outputTranscription:{text:'Late "getting"'},turnComplete:true}}));
  assert.equal(await page.locator('[data-assist-marker]').count(),0);
  assert.ok(!(await live.locator('p').textContent()).includes('Late'));
  assert.equal(await app.evaluate(()=>globalThis.wires[0].readyState),3);
  console.log('Stale response safely discarded');
  await input.waitFor();
  await ask();
  await app.evaluate(()=>globalThis.wires.at(-1).onclose({code:1006,reason:''}));
  await page.waitForTimeout(3800);
  assert.equal(await app.evaluate(()=>globalThis.wires.at(-1).counts.text),1);
  await app.evaluate(()=>globalThis.wires.at(-1).deliver({error:{code:429}}));
  await live.getByText(/Квота вичерпана/).waitFor();
  assert.equal(await input.isVisible(),false);
  assert.equal(await field.inputValue(),draft.replace('and getting','and get'));
  console.log('Network retry, quota without allowed reserves and draft OK');
  await live.getByText('Увімкнути',{exact:true}).click();await input.waitFor();
  await page.locator('.en-luna-widget .sql-chat-close').click();
  await page.locator('[data-en-action="select-block"][data-index="2"]').click();
  await page.waitForTimeout(1700);
  assert.equal(await app.evaluate(()=>globalThis.wires.at(-1).readyState),3);
  console.log('Switching blocks closes Live OK');
  }
  }
}finally{
  await app.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows())if(win.webContents.getURL().includes('/index.html'))win.emit('query-session-end',{})}).catch(()=>{});
  await app.close();
}
