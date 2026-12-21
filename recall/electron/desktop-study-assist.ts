import { BrowserWindow, screen, type Rectangle } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';

// One local worker, with no network access. Only phrases explicitly requested by Recall leave UI Automation.
const automation = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class RecallWindow {
  [StructLayout(LayoutKind.Sequential)]
  public struct Rect { public int left, top, right, bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
  private delegate bool WindowVisitor(IntPtr hwnd, IntPtr info);
  [DllImport("user32.dll")] private static extern bool EnumWindows(WindowVisitor visit, IntPtr info);
  public static IntPtr[] VisibleOnDisplay(int x, int y, int width, int height) {
    var windows = new System.Collections.Generic.List<IntPtr>();
    EnumWindows((hwnd, unused) => {
      Rect rect;
      if (IsWindowVisible(hwnd) && !IsIconic(hwnd) && GetWindowRect(hwnd, out rect)) {
        int w = Math.Min(x + width, rect.right) - Math.Max(x, rect.left);
        int h = Math.Min(y + height, rect.bottom) - Math.Max(y, rect.top);
        if (w > 100 && h > 70 && (long)w*h*2 >= (long)(rect.right-rect.left)*(rect.bottom-rect.top)) windows.Add(hwnd);
      }
      return windows.Count < 12;
    }, IntPtr.Zero);
    return windows.ToArray();
  }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct MonitorInfo { public int size; public Rect rect, work; public int flags; }
  public static bool FullScreen(IntPtr hwnd, Rect rect) {
    MonitorInfo info = new MonitorInfo();
    info.size = Marshal.SizeOf(typeof(MonitorInfo));
    return GetMonitorInfo(MonitorFromWindow(hwnd, 0), ref info) &&
      rect.left == info.rect.left && rect.top == info.rect.top &&
      rect.right == info.rect.right && rect.bottom == info.rect.bottom;
  }
}
"@
try { [void][RecallWindow]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch {}
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
function Get-Observation($request) {
  $handle = [RecallWindow]::GetForegroundWindow()
  if ($request.display) {
    $area = $request.display
    $handle = [IntPtr]::Zero
    foreach ($candidate in [RecallWindow]::VisibleOnDisplay($area.x,$area.y,$area.width,$area.height)) {
      [uint32]$candidateId = 0
      [void][RecallWindow]::GetWindowThreadProcessId($candidate,[ref]$candidateId)
      $name = (Get-Process -Id $candidateId -ErrorAction SilentlyContinue).ProcessName
      if ($name -and $name -notmatch '^(explorer|electron|applicationframehost|shellexperiencehost|startmenuexperiencehost|sql recall)$') {
        $handle = $candidate
        break
      }
    }
  }
  if ($handle -eq [IntPtr]::Zero) { return }
  [uint32]$processId = 0
  [void][RecallWindow]::GetWindowThreadProcessId($handle, [ref]$processId)
  if (!$processId) { return }
  $process = (Get-Process -Id $processId -ErrorAction Stop).ProcessName.ToLowerInvariant()
  $rect = New-Object RecallWindow+Rect
  if (![RecallWindow]::GetWindowRect($handle, [ref]$rect)) { return }
  $result = @{ window = $handle.ToInt64().ToString(); process = $process; fullScreen = [RecallWindow]::FullScreen($handle,$rect); bounds = @{x=$rect.left;y=$rect.top;width=$rect.right-$rect.left;height=$rect.bottom-$rect.top} }
  if (!$request.quotes -or $request.window -ne $result.window -or
      $process -notmatch '^(windowsterminal|openconsole|conhost|code|code-insiders|codium|notepad|notepad\+\+|powershell|pwsh|wezterm-gui|alacritty|kitty|wsl)$') { return $result }
  try {
    $element = [Windows.Automation.AutomationElement]::FocusedElement
    if (!$element -or $element.Current.IsPassword) { return $result }
    if ($element.Current.ProcessId -ne $processId) {
      $root = [Windows.Automation.AutomationElement]::FromHandle($handle)
      $walker = [Windows.Automation.TreeWalker]::RawViewWalker
      $parent = $element
      for ($depth = 0; $parent -and $depth -lt 24 -and !$root.Equals($parent); $depth++) {
        $parent = $walker.GetParent($parent)
      }
      if (!$parent -or !$root.Equals($parent)) { return $result }
    }
    $pattern = $null
    if (!$element.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern,[ref]$pattern)) { return $result }
    $visible = $pattern.GetVisibleRanges()
    foreach ($quote in $request.quotes) {
      $location = $null
      $matches = 0
      foreach ($range in $visible) {
        $rangeText = $range.GetText(24000)
        $matches += [regex]::Matches($rangeText, [regex]::Escape($quote), 'IgnoreCase').Count
        if ($matches -gt 1) { break }
        $match = $range.FindText($quote, $false, $true)
        if (!$match) { continue }
        $boxes = @($match.GetBoundingRectangles())
        if ($boxes.Count -eq 1 -and $boxes[0].Width -gt 0 -and $boxes[0].Height -gt 0) { $location = $boxes[0] }
      }
      if ($matches -eq 1 -and $location -and [RecallWindow]::GetForegroundWindow() -eq $handle) {
        $result.quote = $quote
        $result.target = @{x=[int]$location.X;y=[int]$location.Y;width=[int]$location.Width;height=[int]$location.Height}
        break
      }
    }
  } catch {}
  return $result
}
while ($null -ne ($line = [Console]::ReadLine())) {
  try {
    $request = ConvertFrom-Json -InputObject $line
    $observation = Get-Observation $request
    [Console]::WriteLine((ConvertTo-Json -InputObject @{id=$request.id; value=$observation} -Compress -Depth 4))
  } catch { [Console]::WriteLine('{}') }
}
`;

type Observation = { window: string; process: string; fullScreen: boolean; bounds: Rectangle; quote?: string; target?: Rectangle };
type Pending = { resolve: (value?: Observation) => void; timeout: ReturnType<typeof setTimeout> };

class ForegroundWindow {
  private worker?: ChildProcessWithoutNullStreams;
  private nextId = 0;
  private pending = new Map<number, Pending>();

  private start() {
    const executable = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const worker = spawn(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(automation, 'utf16le').toString('base64')], {
      windowsHide: true, stdio: 'pipe',
    });
    worker.stderr.resume();
    worker.stdin.on('error', () => {});
    this.worker = worker;
    const lines = createInterface({ input: worker.stdout });
    lines.on('line', line => {
      try {
        const { id, value } = JSON.parse(line) as { id: number; value?: Observation };
        const pending = this.pending.get(id);
        if (!pending) return;
        this.pending.delete(id);
        clearTimeout(pending.timeout);
        pending.resolve(value ?? undefined);
      } catch { /* Wait for the bounded request timeout. */ }
    });
    const stop = () => {
      lines.close();
      if (this.worker === worker) this.stop();
    };
    worker.once('error', stop);
    worker.once('exit', stop);
    return worker;
  }

  stop() {
    const worker = this.worker;
    this.worker = undefined;
    worker?.kill();
    for (const { timeout, resolve } of this.pending.values()) {
      clearTimeout(timeout);
      resolve();
    }
    this.pending.clear();
  }

  read(window?: string, quotes?: string[], display?: Rectangle): Promise<Observation | undefined> {
    if (process.platform !== 'win32') return Promise.resolve(undefined);
    const worker = this.worker ?? this.start();
    const id = ++this.nextId;
    return new Promise(resolve => {
      const timeout = setTimeout(() => this.stop(), 4_500);
      this.pending.set(id, { resolve, timeout });
      worker.stdin.write(JSON.stringify({ id, window, quotes, display }) + '\n');
    });
  }
}

const hints: Record<string, string> = {
  'may work longer and getting': 'Після may тримай work і get в однаковій формі. Перевір друге дієслово.',
  'does not manages': 'Після does not потрібне дієслово в базовій формі.',
  'could to check': 'Після could став дієслово в базовій формі без to.',
  'should checks': 'Після should потрібне дієслово в базовій формі.',
  'command not found': 'Звір назву команди й перевір, чи вона доступна в цій оболонці.',
  'No such file or directory': 'Перевір поточну папку та точне ім’я файлу або каталогу.',
  'Cannot find module': 'Звір шлях імпорту з розташуванням і назвою файлу.',
  'fatal: not a git repository': 'Перевір, чи твій термінал відкритий усередині потрібного Git-репозиторію.',
  'syntax error at or near': 'Переглянь конструкцію безпосередньо перед місцем, на яке вказав PostgreSQL.',
};
const englishQuotes = ['may work longer and getting', 'does not manages', 'could to check', 'should checks'];
const diagnosticQuotes = Object.keys(hints).filter(quote => !englishQuotes.includes(quote));
const quotesFor = (course: string) => course === 'English' ? englishQuotes : diagnosticQuotes;

type Watched = { scope: string; course: string; displayId: string; current: () => boolean; checkedSnippet: () => string | undefined };
const contains = (outer: Rectangle, inner: Rectangle) => inner.width > 0 && inner.height > 0 &&
  inner.x >= outer.x && inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

function allowedWindow(display: Electron.Display, observation?: Observation) {
  if (!observation) return false;
  const bounds = screen.screenToDipRect(null, observation.bounds);
  return screen.getDisplayMatching(bounds).id === display.id;
}

function classify(observation: Observation): string | undefined {
  const app = observation.process;
  if (/^(chrome|msedge|firefox|brave|vivaldi|opera|zen|arc)$/.test(app)) return 'відкрита вкладка браузера';
  if (/^(discord|telegram|slack|teams|ms-teams)$/.test(app)) return 'відкритий месенджер';
  if (/^(code|code-insiders|codium|notepad|notepad\+\+)$/.test(app)) return 'відкритий редактор';
  if (/^(windowsterminal|openconsole|conhost|powershell|pwsh|wezterm-gui|alacritty|kitty|wsl)$/.test(app)) return 'відкритий термінал';
  if (observation.fullScreen) return 'інша програма на весь екран';
}

export class DesktopStudyAssist {
  private readonly foreground = new ForegroundWindow();
  private next = 0;
  private busy = false;
  private watch?: Watched;
  private found?: { window: string; quote: string };
  private shown = new Set<string>();
  private sessionScope?: string;
  private pointer?: BrowserWindow;
  private pointerExpiry = 0;
  private pointerAnchor?: Rectangle;
  status = 'Очікує на активний урок і вибраний монітор.';

  constructor(private readonly timing = { scan: 90_000, confirm: 30_000, track: 700 }) {}

  reset() {
    this.clearLive();
    this.watch = undefined;
    this.found = undefined;
    this.next = 0;
    this.shown.clear();
    this.sessionScope = undefined;
    this.closePointer();
    this.foreground.stop();
  }

  private liveTimer?:ReturnType<typeof setTimeout>;
  private liveId=0;
  clearLive(){
    this.liveId++;clearTimeout(this.liveTimer);this.closePointer();
  }
  async trackLive(source:string,quote:string,hint:string,current:()=>boolean,unclear:()=>void){
    this.clearLive();
    const id=this.liveId,until=Date.now()+15000;
    const valid=()=>this.liveId===id&&current()&&Date.now()<until;
    const handle=source.split(':')[1];
    const scan=async()=>{
      if(!valid()){if(id===this.liveId)this.clearLive();return}
      const obs=await this.foreground.read(handle,[quote]);
      if(!valid())return;
      if(obs?.window!==handle||!obs.target||!obs.quote){
        this.clearLive();unclear();return;
      }
      const anchor=screen.screenToDipRect(null,obs.target);
      const display=screen.getDisplayMatching(anchor);
      if(!this.pointer)this.openPointer(display,anchor,hint.slice(0,150),valid);
      else this.positionPointer(display,anchor);
      this.liveTimer=setTimeout(()=>void scan(),450);
    };
    await scan();
  }
  async activity(displayId: string, current: () => boolean): Promise<string | undefined> {
    if (!current()) return;
    const display = screen.getAllDisplays().find(item => String(item.id) === displayId);
    if (!display || process.platform !== 'win32') return;
    const foreground = await this.foreground.read();
    if (!current()) return;
    if (foreground && allowedWindow(display, foreground)) {
      const activity = classify(foreground);
      if (activity) return activity;
    }
    const visible = await this.foreground.read(undefined, undefined, screen.dipToScreenRect(null, display.bounds));
    if (current() && visible && allowedWindow(display, visible)) return classify(visible);
  }

  tick(next?: Watched) {
    if (!next || !next.current()) {
      this.watch = undefined;
      this.found = undefined;
      this.next = 0;
      this.closePointer();
      return;
    }
    if (this.watch?.scope !== next.scope || this.watch.displayId !== next.displayId) {
      this.found = undefined;
      if (this.sessionScope !== next.scope) {
        this.shown.clear();
        this.sessionScope = next.scope;
      }
      this.closePointer();
      this.next = Date.now() + this.timing.scan;
    }
    this.watch = next;
    if (this.pointer && Date.now() >= this.pointerExpiry) this.closePointer();
    if (!this.busy && Date.now() >= this.next) {
      this.busy = true;
      void this.scan(next).catch(() => this.closePointer()).finally(() => { this.busy = false; });
    }
  }

  private async scan(watch: Watched) {
    this.next = Date.now() + this.timing.scan;
    const valid = () => this.watch?.scope === watch.scope && this.watch.displayId === watch.displayId && watch.current();
    const display = screen.getAllDisplays().find(item => String(item.id) === watch.displayId);
    const foreground = await this.foreground.read();
    if (!valid()) return;
    this.status = foreground ? 'Активне вікно знайдено: '+(classify(foreground)??'інша програма') : 'Windows не повернув активного вікна.';
    const previous = this.found;
    if (!display || !foreground || !allowedWindow(display, foreground) ||
        (this.pointer && previous?.window !== foreground.window)) {
      this.found = undefined;
      this.closePointer();
      return;
    }
    this.status = 'Перевіряє доступний текст на вибраному моніторі.';
    const snippet = watch.checkedSnippet();
    const quotes = quotesFor(watch.course);
    const observation = await this.foreground.read(foreground.window, snippet ? [snippet, ...quotes] : quotes);
    if (!valid()) return;
    if (!observation?.quote || !observation.target || (observation.quote === snippet && watch.checkedSnippet() !== snippet)) {
      this.status = 'У доступному тексті немає однозначного збігу.';
      this.found = undefined;
      this.closePointer();
      return;
    }
    this.status = 'Знайдено точний фрагмент у сторонньому вікні.';
    const anchor = screen.screenToDipRect(null, observation.target);
    if (!contains(display.bounds, anchor)) {
      this.found = undefined;
      this.closePointer();
      return;
    }
    const seen = previous?.window === observation.window && previous.quote === observation.quote;
    this.found = { window: observation.window, quote: observation.quote };
    const key = observation.quote;
    if (!seen) {
      this.closePointer();
      this.next = Date.now() + this.timing.confirm;
      return;
    }
    if (this.pointer) {
      this.positionPointer(display, anchor);
      this.next = Date.now() + this.timing.track;
    } else if (!this.shown.has(key)) {
      this.shown.add(key);
      const hint = key === snippet ? 'Рев’ю позначило цей рядок. Перевір, які значення сюди потрапляють у проблемному випадку.' : hints[key];
      this.openPointer(display, anchor, hint, valid);
      this.next = Date.now() + this.timing.track;
    }
  }

  private positionPointer(display: Electron.Display, anchor: Rectangle) {
    if (this.pointerAnchor && JSON.stringify(this.pointerAnchor) === JSON.stringify(anchor)) return;
    this.pointerAnchor = anchor;
    const panelWidth = Math.min(360, display.bounds.width);
    const panelHeight = 90;
    const area = display.bounds;
    const x = Math.min(anchor.x, area.x + area.width - panelWidth);
    const below = anchor.y + anchor.height + panelHeight <= area.y + area.height;
    const y = below ? anchor.y + anchor.height : Math.max(area.y, anchor.y - panelHeight);
    const targetX = Math.min(panelWidth - 20, Math.max(10, anchor.x - x + 10));
    this.pointer?.setBounds({ x, y, width: panelWidth, height: panelHeight });
    void this.pointer?.webContents.executeJavaScript(
      'document.body.classList.toggle("below", '+below+');document.body.style.setProperty("--anchor", "'+targetX+'px")',
    ).catch(() => {});
  }

  private openPointer(display: Electron.Display, anchor: Rectangle, hint: string, valid: () => boolean) {
    const win = new BrowserWindow({
      show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, resizable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    this.pointer = win;
    this.pointerExpiry = Date.now() + 8_000;
    win.setAlwaysOnTop(true, 'pop-up-menu');
    win.setIgnoreMouseEvents(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.once('ready-to-show', () => {
      if (this.pointer !== win || !valid()) return;
      this.positionPointer(display, anchor);
      win.showInactive();
    });
    const html = `<!DOCTYPE html><html lang="uk"><meta charset="utf-8"><title>Recall AI Helper pointer</title><style>
      body{--anchor:12px;margin:0;padding:1px 4px 11px;display:flex;flex-direction:column-reverse;gap:2px;color:#173d2d;font:14px/1.25 system-ui;user-select:none}
      body.below{flex-direction:column;padding:1px 4px 0}
      .pointer{margin-left:calc(var(--anchor) - 5px);width:14px;height:17px;background:#26794e;clip-path:polygon(0 0,0 100%,39% 73%,62% 100%,76% 86%,53% 65%,100% 65%);transform:rotate(180deg)}
      .below .pointer{transform:none}.hint{background:#f7fcf5;border:1px solid #59946b;border-radius:8px;padding:7px 10px}
      strong{display:block;margin-bottom:2px}.pointer,.hint{animation:appear .18s ease-out}@keyframes appear{from{opacity:0}}
      @media(prefers-reduced-motion:reduce){.pointer,.hint{animation:none}}
      </style><div class="pointer"></div><div class="hint"><strong>Recall · AI Helper</strong>${hint.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}</div></html>`;
    void win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(() => {
      if (this.pointer === win) this.closePointer();
    });
  }

  private closePointer() {
    const pointer = this.pointer;
    this.pointer = undefined;
    this.pointerAnchor = undefined;
    if (pointer && !pointer.isDestroyed()) pointer.destroy();
  }
}
