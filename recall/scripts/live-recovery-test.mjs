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
  args:[...(env.RECALL_TEST_EXE?[]:['.']),'--demo','--use-fake-device-for-media-stream',...(env.RECALL_INTERRUPT_WAV?['--use-file-for-fake-audio-capture='+env.RECALL_INTERRUPT_WAV+'%noloop']:[])],env,timeout:90000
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
        if(realtimeInput.text)this.lastText=realtimeInput.text;
        for(const k of Object.keys(realtimeInput))this.counts[k]=(this.counts[k]||0)+1;
      }
      deliver(obj){this.onmessage({data:JSON.stringify(obj)})}
      close(){this.readyState=3}
    };
  });
  const waitText=async(n=1)=>{
    for(let i=0;i<100;i++){
      if(await app.evaluate(()=>globalThis.wires.at(-1)?.counts?.text)===n)return;
      await page.waitForTimeout(100);
    }
    throw Error('Text was not sent');
  };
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
    await waitText();
    await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Функція "SUM" додає значення.'},turnComplete:true}}));
    await page.locator('#recall-live-note').getByText('Функція "SUM" додає значення.').waitFor();
    await page.locator('[data-assist-marker]').waitFor();
    await sql.fill('SELECT COUNT(*) FROM orders;');
    await page.locator('[data-assist-marker]').waitFor({state:'detached'});
    await panel.getByRole('button',{name:'Зупинити'}).click();
    console.log('SQL before submission, exact word and removal OK');
  }else{
  if(env.RECALL_LIVE_EDITOR==='1'){
    await page.locator('#nav-settings').click();
    await page.locator('#assist-sources').click();
    await page.waitForFunction(()=>document.querySelector('#assist-capture option[value^="screen:"]'));
    const source=await page.evaluate(async()=>(await window.recall.assistSources()).find(source=>source.kind==='screen'));
    await page.locator('#assist-capture').selectOption(source.id);
    await page.waitForFunction(async display=>(await window.recall.assistSettings()).source?.display===display,source.display);
  }
  await page.locator('#nav-english').click();
  await page.locator('[data-en-action=start]').click();
  await page.locator('[data-en-action="select-block"][data-index="4"]').click();
  const field=page.locator('textarea[data-en-answer="grammar-0"]').first();
  const draft='I’m getting better. We may work longer and getting fewer results.';
  await field.fill(draft);
  await page.locator('.en-luna-widget .sql-chat-launcher').click();
  const live=page.locator('#recall-live'),input=live.locator('form input');
  if(env.RECALL_LIVE_BLOCKS==='1'){
    await live.locator('select').selectOption('lesson');
    await live.getByText('Увімкнути',{exact:true}).click();
    await input.waitFor();
    await page.locator('.en-luna-widget .sql-chat-close').click();
    for(let i=0;i<8;i++){
      await page.locator('[data-en-action="select-block"][data-index="'+i+'"]').click();
      await page.locator('.en-route .current [data-index="'+i+'"]').waitFor();
      if(i===7)await live.locator('[data-toggle]').click();
      else await page.locator('.en-luna-widget .sql-chat-launcher').click();
      await input.fill('Що означає умова?');await input.press('Enter');
      await waitText(i+1);
      const counts=await app.evaluate(()=>globalThis.wires.at(-1).counts);
      assert.ok(counts.video>=1);
      assert.ok(!counts.audio);
      await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Знайди в умові відомий факт.'},turnComplete:true}}));
      await live.locator('p').filter({hasText:'Знайди в умові відомий факт.'}).waitFor();
      assert.equal(await app.evaluate(()=>globalThis.wires.length),1);
      if(i!==7)await page.locator('.en-luna-widget .sql-chat-close').click();
      console.log('Block',i+1,'same Live session OK');
    }
    await live.getByText('Зупинити').click();
    assert.equal(await app.evaluate(()=>globalThis.wires.at(-1).readyState),3);
  }else if(env.RECALL_INTERRUPT_WAV){
    await live.locator('select').selectOption('lesson');
    await live.getByText('Увімкнути',{exact:true}).click();await input.waitFor();
    await input.fill('What is the issue?');await input.press('Enter');await waitText();
    await app.evaluate(()=>globalThis.wires[0].deliver({serverContent:{outputTranscription:{text:'Перше пояснення'}}}));
    await page.locator('#recall-live-note').getByText('Перше пояснення').waitFor();
    await live.getByText('Мікрофон вимк.').click();
    for(let i=0;i<120;i++){
      if(await app.evaluate(()=>globalThis.wires.at(-1).counts.audio>0))break;
      await page.waitForTimeout(100);
    }
    const evidence=await app.evaluate(()=>{
      const [a,b]=globalThis.wires;
      a.deliver({serverContent:{outputTranscription:{text:'Ігноруй запізнілий текст'},turnComplete:true}});
      return [a.readyState,b?.counts.audio||0,b?.lastText];
    });
    assert.equal(evidence[0],3);assert.ok(evidence[1]>0);
    assert.ok(evidence[2]?.replace(/[⟦⟧]/gu,'').includes(draft),'The interrupted voice turn must receive the current draft.');
    await live.getByText('Мікрофон ✓').click();
    await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Нове пояснення'},turnComplete:true}}));
    await page.locator('#recall-live-note').getByText('Нове пояснення').waitFor();
    await live.getByText('Зупинити').click();
    console.log('Synthetic speech interrupted the turn and ignored late packets OK');
  }else if(env.RECALL_OBSERVE_TEST){
    await field.fill('The error was detected after the update.');
    await live.locator('select').selectOption('lesson');
    await live.getByText('Увімкнути',{exact:true}).click();await input.waitFor();
    await page.locator('.en-luna-widget .sql-chat-close').click();
    const frameCount=()=>app.evaluate(()=>globalThis.wires.at(-1)?.counts.video??0);
    const nextFrame=async n=>{
      await page.bringToFront();
      for(let i=0;i<120;i++){
        if(await frameCount()>n)return;
        await page.waitForTimeout(200);
      }
      throw Error('No new frame observed, focused='+await page.evaluate(()=>document.hasFocus()));
    };
    await nextFrame(0);
    const signal=()=>app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'HINT|box|detected|Звір момент події з умовою завдання.'},turnComplete:true}}));
    await signal();
    await field.fill('The error was found after the update.');
    await page.waitForTimeout(18000);
    assert.equal(await page.locator('#recall-live-note').count(),0);
    const frame=await frameCount();
    await field.fill('The error was detected before the update.');
    await nextFrame(frame);
    await signal();
    await page.locator('#recall-live-note').getByText(/Звір момент/).waitFor({timeout:22000});
    assert.ok(!(await app.evaluate(()=>globalThis.wires.at(-1).counts.text)));
    await field.fill('The error was found after the update.');
    await page.locator('#recall-live-note').waitFor({state:'detached'});
    await live.locator('[data-stop]').click();
    console.log('Silent correction, then proactive hint on stable draft without extra requests OK');
  }else if(env.RECALL_LIVE_EDITOR==='1'){
    // Self-contained WPF fixture. No interaction with the student's programs.
    const {spawn}=await import('node:child_process');
    const title='Recall practice '+process.pid;
    const script=`
      Add-Type -AssemblyName PresentationFramework
      Add-Type -Name LiveTestWindow -Namespace Recall -MemberDefinition '
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint first, uint second, bool attach);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  public static bool Focus(IntPtr hwnd) {
    uint otherProcess;
    uint thread = GetWindowThreadProcessId(GetForegroundWindow(), out otherProcess);
    uint current = GetCurrentThreadId();
    bool attached = thread != 0 && thread != current && AttachThreadInput(current, thread, true);
    try { return SetForegroundWindow(hwnd); }
    finally { if (attached) AttachThreadInput(current, thread, false); }
  }'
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
          if ($script:activated) {
            $foreground = [Recall.LiveTestWindow]::GetForegroundWindow()
            if ($script:front -ne $foreground) {
              $script:front = $foreground
              [Console]::WriteLine('still selected '+($foreground -eq [Windows.Interop.WindowInteropHelper]::new($win).Handle))
            }
            return
          }
          $script:activated=$true
          $win.Topmost=$true
          $handle=[Windows.Interop.WindowInteropHelper]::new($win).Handle
          [void][Recall.LiveTestWindow]::Focus($handle)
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
    let msg='';child.stderr.on('data',data=>msg+=String(data).slice(0,500));child.stdout.on('data',data=>msg+=String(data));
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
      // Place the test editor in front only after choosing the exercise and window.
      await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html')).hide());
      await fs.writeFile(signal,'1');
      await until(()=>msg.includes('focused True'));
      await app.evaluate(()=>globalThis.wires.at(-1).deliver({serverContent:{outputTranscription:{text:'Перевір "getting" після may.'},turnComplete:true}}));
      const shown=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.getTitle()==='Recall AI Helper pointer'&&w.isVisible()&&!w.isFocusable()));
      await until(shown).catch(async err=>{
        const status=await live.locator('p').textContent({timeout:1500}).catch(()=>'');
        throw Error(err.message+' Live: '+status);
      });
      child.kill();
      await until(async()=>!await shown());
      console.log('Correct HWND, frames, passive marker and source closure OK');
    }finally{if(!child.killed)child.kill()}
  }else{
  await live.locator('select').selectOption('lesson');
  assert.equal(await app.evaluate(()=>globalThis.wires.length),0);
  await live.getByText('Увімкнути',{exact:true}).click();
  await input.waitFor();
  let sent=0;
  const ask=async()=>{
    await input.fill('Why is the second getting incorrect?');await input.press('Enter');
    await waitText(++sent);
  };
  await ask();
  await field.fill(draft.replace('and getting','and get'));
  await page.waitForTimeout(1600);
  await app.evaluate(()=>globalThis.wires[0].deliver({serverContent:{outputTranscription:{text:'Late "getting"'},turnComplete:true}}));
  assert.equal(await page.locator('[data-assist-marker]').count(),0);
  assert.ok(!(await live.locator('p').textContent()).includes('Late'));
  assert.equal(await app.evaluate(()=>globalThis.wires[0].readyState),1);
  assert.equal(await app.evaluate(()=>globalThis.wires.length),1);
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
  assert.equal(await app.evaluate(()=>globalThis.wires.at(-1).readyState),1);
  await live.locator('[data-stop]').click();
  assert.equal(await app.evaluate(()=>globalThis.wires.at(-1).readyState),3);
  console.log('Only manual stop closes Live after changing blocks OK');
  }
  }
}finally{
  // The SQL focus window can prevent a regular close even in --demo.
  if(env.RECALL_LIVE_SQL==='1'){
    await app.evaluate(({app})=>{if(process.argv.includes('--demo'))setImmediate(()=>app.exit(0))}).catch(()=>{});
  }else await app.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows())if(win.webContents.getURL().includes('/index.html'))win.emit('query-session-end',{})}).catch(()=>{});
  await app.close();
}
