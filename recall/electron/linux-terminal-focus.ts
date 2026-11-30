import {spawn,type ChildProcessWithoutNullStreams} from 'node:child_process';
import {createInterface} from 'node:readline';

type TerminalWindow={handle:string;pid:number;title:string};
const terminalProcesses=new Set(['windowsterminal','openconsole','conhost','wezterm-gui','alacritty','mintty']);
const watcher=String.raw`
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class RecallForeground {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder title, int capacity);
}
'@
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
while ($true) {
  $hwnd = [RecallForeground]::GetForegroundWindow()
  [uint32]$ownerId = 0
  $null = [RecallForeground]::GetWindowThreadProcessId($hwnd, [ref]$ownerId)
  $process = Get-Process -Id $ownerId -ErrorAction Ignore
  $label = [Text.StringBuilder]::new(250)
  if ($process -and $process.ProcessName -in @('WindowsTerminal','OpenConsole','conhost','wezterm-gui','Alacritty','mintty')) {
    $null = [RecallForeground]::GetWindowText($hwnd,$label,$label.Capacity)
  }
  [Console]::WriteLine((@{handle=$hwnd.ToInt64().ToString();pid=$ownerId;process=[string]$process.ProcessName;title=$label.ToString()} | ConvertTo-Json -Compress))
  Start-Sleep -Milliseconds 400
}
`;

export class LinuxTerminalFocus {
  private worker:ChildProcessWithoutNullStreams|null=null;
  private selected?:TerminalWindow;
  private focused?:TerminalWindow;
  private sampleTime=0;
  private selectUntil=0;

  start(){
    if(process.platform!=='win32'||this.worker)return;
    const encoded=Buffer.from(watcher,'utf16le').toString('base64');
    const worker=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],
      {windowsHide:true,stdio:'pipe'});
    this.worker=worker;
    worker.stdin.end();
    worker.stderr.resume();
    const lines=createInterface({input:worker.stdout});
    lines.on('line',line=>{
      try{
        const row=JSON.parse(line);
        if(!/^\d{1,20}$/.test(row.handle)||!Number.isInteger(row.pid))return;
        this.sampleTime=Date.now();
        this.focused=terminalProcesses.has(String(row.process).toLowerCase())
          ? {handle:row.handle,pid:row.pid,title:String(row.title||'Термінал').slice(0,200)}
          : undefined;
        if(this.focused&&this.selectUntil>Date.now()){
          this.selected=this.focused;
          this.selectUntil=0;
        }
      }catch{/* Ignore malformed or incomplete samples. */}
    });
    const ended=()=>{if(this.worker===worker)this.worker=null;this.focused=undefined;this.sampleTime=0;lines.close();};
    worker.once('error',ended);
    worker.once('exit',ended);
  }

  choose(){
    this.start();
    if(!this.worker)throw Error('Облік фокусу термінала доступний у Windows.');
    this.selected=undefined;
    this.selectUntil=Date.now()+12000;
  }

  get active(){
    return Date.now()-this.sampleTime<1100&&!!this.selected&&!!this.focused&&
      this.selected.handle===this.focused.handle&&this.selected.pid===this.focused.pid;
  }

  state(){return {selecting:this.selectUntil>Date.now(),title:this.selected?.title};}

  close(){
    this.worker?.kill();
    this.worker=null;
    this.focused=this.selected=undefined;
    this.selectUntil=0;
  }
}
