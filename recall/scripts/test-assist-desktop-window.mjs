import { _electron as electron } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

if (process.platform !== 'win32') throw Error('This test needs the Windows interactive desktop.');
const dataDir = await mkdtemp(path.join(tmpdir(), 'recall-external-assist-'));
const env = { ...process.env, RECALL_DEMO_DATA_DIR: dataDir, RECALL_TEST_DESKTOP_ASSIST: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const executablePath = env.RECALL_TEST_EXE || createRequire(import.meta.url)('electron');
const launch = () => electron.launch({ executablePath, args: [...(env.RECALL_TEST_EXE ? [] : ['.']), '--demo'], env, timeout: 60_000 });

let app, fixture;
try {
  app = await launch();
  let page = await app.firstWindow();
  await page.locator('#nav-settings').click();
  await page.locator('#assist-sound').uncheck();
  await page.locator('#assist-sources').click();
  await page.waitForFunction(() => document.querySelector('#assist-capture option[value^="screen:"]'));
  const sources = await page.evaluate(async () => (await window.recall.assistSources()).filter(source => source.kind === 'screen'));
  const displays = await app.evaluate(({screen}) => screen.getAllDisplays().map(({id,bounds,scaleFactor}) => ({id:String(id),bounds,scaleFactor})));
  const primary = await app.evaluate(({screen})=>String(screen.getPrimaryDisplay().id));
  const selected = sources.find(source=>source.display!==primary) ?? sources[0];
  const display = displays.find(item => item.id === selected?.display);
  assert.ok(display, 'Windows exposed no display with a capture source');
  await page.locator('#assist-capture').selectOption(selected.id);
  await page.waitForFunction(async selected => (await window.recall.assistSettings()).source?.display === selected, selected.display);
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  assert.equal(await page.evaluate(async () => (await window.recall.assistSettings()).source?.display), selected.display);
  await page.locator('#nav-english').click();
  await page.locator('[data-en-action="start"]').click();
  await page.locator('.en-route').waitFor();
  await page.waitForFunction(async () => !!(await window.recall.bootstrap()).english.attempt,undefined,{timeout:10_000});
  for(let retry=0;retry<100;retry++){
    const ready=await app.evaluate(()=>globalThis.__recallDesktopReady());
    if(ready)break;
    if(retry===99)throw Error('Recall did not finish entering the lesson.');
    await new Promise(resolve=>setTimeout(resolve,250));
  }

  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().includes('/index.html')).hide());

  const code = String.raw`
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName PresentationFramework
    Add-Type @"
using System;
using System.Runtime.InteropServices;
public class TestForeground {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint first, uint second, bool attach);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool LockSetForegroundWindow(uint operation);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  public static bool Focus(IntPtr hwnd) {
    uint otherProcess;
    uint thread = GetWindowThreadProcessId(GetForegroundWindow(), out otherProcess);
    uint current = GetCurrentThreadId();
    bool attached = thread != 0 && thread != current && AttachThreadInput(current, thread, true);
    try { return SetForegroundWindow(hwnd); }
    finally { if (attached) AttachThreadInput(current, thread, false); }
  }
}
"@
    $window = [Windows.Window]::new()
    $window.Title = 'Recall external editor fixture'
    $window.WindowStartupLocation = 'Manual'
    $window.Left = ${display.bounds.x + 40}
    $window.Top = ${display.bounds.y + 45}
    $window.Width = 560
    $window.Height = 320
    $window.Topmost = $true
    $field = [Windows.Controls.TextBox]::new()
    $field.AcceptsReturn = $true
    $field.Margin = [Windows.Thickness]::new(18)
    $field.FontSize = 18
    $field.Text = 'We may work longer and getting fewer results.'
    $window.Content = $field
    $window.Add_ContentRendered({
      $handle = [Windows.Interop.WindowInteropHelper]::new($window).Handle
      [void][TestForeground]::Focus($handle)
      [void]$window.Activate()
      [void][Windows.Input.Keyboard]::Focus($field)
      [Console]::WriteLine("ready " + $handle.ToInt64() + " " + [TestForeground]::GetForegroundWindow().ToInt64())
    })
    $settled = [Windows.Threading.DispatcherTimer]::new()
    $settled.Interval = [TimeSpan]::FromSeconds(2)
    $settled.Add_Tick({
      $settled.Stop()
      $handle = [Windows.Interop.WindowInteropHelper]::new($window).Handle
      [void][TestForeground]::Focus($handle)
      [void][Windows.Input.Keyboard]::Focus($field)
      if ([TestForeground]::GetForegroundWindow() -eq $handle) { [void][TestForeground]::LockSetForegroundWindow(1) }
    })
    $settled.Start()
    [void]$window.ShowDialog()
  `;
  fixture = spawn(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-STA','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')],{stdio:['ignore','pipe','pipe'],windowsHide:true});
  let fixtureOutput = '';
  fixture.stdout.on('data', data => { fixtureOutput += data.toString(); });
  let fixtureErrors = '';
  fixture.stderr.on('data', data => { fixtureErrors += data.toString(); });
  const pointerVisible=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(win=>win.getTitle()==='Recall AI Helper pointer'));

  const toast = app.windows().find(win=>win.url().includes('/study-assist.html')) ??
    await app.waitForEvent('window', { predicate: win => win !== page, timeout:25_000 }).catch(error=>{
      throw Error(error.message + '\n' + fixtureErrors + '\n' + fixtureOutput);
    });
  const message = toast.locator('#message');
  await message.filter({hasText:'Невеликий піт-стоп?'}).waitFor({timeout:10_000}).catch(async error=>{
    throw Error(error.message+' Actual reminder: '+(await message.textContent({timeout:1_000}).catch(()=>'')));
  });
  const toastDisplay = await app.evaluate(({BrowserWindow,screen}) => {
    const toast=BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().includes('/study-assist.html'));
    return String(screen.getDisplayMatching(toast.getBounds()).id);
  });
  assert.equal(toastDisplay, selected.display);
  await toast.locator('#close').click();
  assert.equal(await pointerVisible(),false);
  console.log('PASS neutral local reminder appeared on the restored display without activating a pointer.');

  const fixtureClosed=once(fixture,'exit');
  fixture.kill();
  await fixtureClosed;
  fixture = undefined;
  assert.equal(await pointerVisible(),false,'No desktop pointer when Live is off.');
} finally {
  fixture?.kill();
  if (app) {
    await app.evaluate(({app}) => {setTimeout(()=>app.exit(0),20);}).catch(()=>{});
    await app.close().catch(()=>{});
  }
  await rm(dataDir,{recursive:true,force:true});
}
