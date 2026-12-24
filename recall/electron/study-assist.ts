import { BrowserWindow, desktopCapturer, ipcMain, Notification, powerMonitor, screen } from 'electron';
import path from 'node:path';
import { cleanLunaText } from '../../shared/luna-chat';
import type { Store } from './store';
import type { NodeHelperModel } from './node-helper-model';
import {
  normalizeAssistSettings,
  matchAssistDisplay,
  idleReminderText,
  isAvailableCaptureChoice,
  recordObservedCheck,
  restoreAssistCaptureMode,
  reminderIntent,
  StuckDetector,
  type AssistCaptureMode,
  type AssistEvidence,
  type AssistMessage,
  type AssistSettings,
  type AssistTarget,
  type SavedAssistDisplay,
} from '../src/core/study-assist';

const clean = (value: unknown, limit: number) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');

type Capture = { id: string; kind: 'screen' | 'window'; name: string; display?: string };
type CaptureChoice = Capture | 'lesson';
const displayIdentity = (d: Electron.Display): SavedAssistDisplay => ({ id: String(d.id), label: d.label ?? '', width: d.size.width, height: d.size.height });
type ToastAction = 'mute' | 'snooze' | 'review' | 'open' | 'close' | 'pause';

export class StudyAssist {
  private window?: BrowserWindow;
  private message?: AssistMessage;
  private openTarget?: (target?: AssistTarget) => Promise<void>;
  private respond?: (command: ToastAction) => void;
  private countdownScope?: string;
  private stillCurrent?: () => boolean;
  private readonly detector = new StuckDetector();
  private timer?: ReturnType<typeof setTimeout>;
  private source?: CaptureChoice = 'lesson';
  private nodeSource?: CaptureChoice = 'lesson';
  private available = new Map<string, Capture>();
  private captureRefresh?: Promise<void>;
  private pendingReminder?: { scope: string };

  constructor(private options: {
    preloadRoot: string;
    settings: () => AssistSettings;
    active: () => boolean;
    config: () => any;
    demo: boolean;
    testDesktop?: boolean;
    nodeModel: NodeHelperModel;
    store: Store;
  }) {
    const initial = this.normalized;
    this.applyCaptureMode(restoreAssistCaptureMode(initial.captureMode));
    this.applyCaptureMode(restoreAssistCaptureMode(initial.nodeCaptureMode), true);

    const onlyToast = (event: Electron.IpcMainInvokeEvent) => {
      if (event.sender !== this.window?.webContents || event.senderFrame !== event.sender.mainFrame) {
        throw Error('Вікно підказки закрито.');
      }
    };
    ipcMain.handle('recall:assist-message', event => { onlyToast(event); return this.message; });
    ipcMain.handle('recall:assist-action', async (event, action: unknown, text?: unknown) => {
      onlyToast(event);
      if (action === 'focus') {
        clearTimeout(this.timer);
        this.window?.setFocusable(true);
        this.window?.focus();
        return;
      }
      if (action === 'open') {
        const open = this.openTarget;
        const target = this.message?.target;
        if (this.countdownScope) this.respond?.('open');
        this.closeToast();
        await open?.(target);
        return;
      }
      if (action === 'close' || action === 'pause') {
        if (this.countdownScope) this.respond?.(action);
        this.closeToast();
        return;
      }
      if (action === 'snooze') {
        this.respond?.('snooze');
        this.closeToast();
        return;
      }
      if (action === 'reply' && this.respond) {
        const reply = clean(text, 200), intent = reminderIntent(reply);
        if (intent === 'snooze') {
          this.respond('snooze');
          if (this.countdownScope) this.closeToast();
          else this.armCloseTimer(3_500);
          return 'Нагадаю через 5 хв.';
        }
        if (intent === 'mute' && (this.countdownScope || /(?:до |сьогодні|взагалі|більше|this session)/iu.test(reply))) {
          this.respond('mute');
          if (this.countdownScope) this.closeToast();
          else this.armCloseTimer(3_500);
          return 'Нагадування приглушено до кінця заняття.';
        }
        if (intent === 'mute') {
          this.respond('review');
          this.armCloseTimer(4_000);
          return 'Врахую це перед наступним нагадуванням.';
        }
        return 'Можеш написати «ще 5 хв» або «не нагадуй до кінця заняття».';
      }
    });
  }

  private get normalized() { return normalizeAssistSettings(this.options.settings()); }

  private armCloseTimer(ms: number) {
    clearTimeout(this.timer);
    const win = this.window;
    if (!win) return;
    this.timer = setTimeout(() => {
      if (this.window === win && !win.isDestroyed()) {
        if (win.isFocused()) this.armCloseTimer(5_000);
        else win.destroy();
      }
    }, ms);
  }

  isReminderToastActive(scope: string): boolean {
    return this.countdownScope === scope && !!this.window && !this.window.isDestroyed();
  }

  isToastInteracting(): boolean {
    const win = this.window;
    if (!win || win.isDestroyed()) return false;
    if (win.isFocused()) return true;
    try {
      const cursor = screen.getCursorScreenPoint();
      const b = win.getBounds();
      const pad = 24;
      return cursor.x >= b.x - pad && cursor.x <= b.x + b.width + pad &&
        cursor.y >= b.y - pad && cursor.y <= b.y + b.height + pad;
    } catch {
      return false;
    }
  }

  applyCaptureMode(mode: AssistCaptureMode, node = false) {
    const current = node ? this.nodeSource : this.source;
    const next = mode === 'none' ? undefined : mode === 'recall-window' ? 'lesson' : current === 'lesson' ? undefined : current;
    if (node) {
      this.nodeSource = next;
    } else {
      this.source = next;
    }
  }

  savedDisplayFor(source: Capture | { id: string } | null): SavedAssistDisplay | undefined {
    if (!source || !('kind' in source) || source.kind !== 'screen') return;
    const displays=screen.getAllDisplays().map(displayIdentity);
    const display=displays.find(item=>item.id===source.display);
    return display?{...display,identifiable:!!display.label&&displays.filter(item=>
      item.label===display.label&&item.width===display.width&&item.height===display.height).length===1}:undefined;
  }

  async ready(){await this.refreshCaptureSources();}

  refreshCaptureSources(): Promise<void> {
    if (this.captureRefresh) return this.captureRefresh;
    const prefs = this.normalized;
    if(!prefs.selectedDisplay&&!prefs.nodeSelectedDisplay)return Promise.resolve();
    const refresh = async () => {
      const displays = screen.getAllDisplays().map(displayIdentity);
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
      const current = this.normalized;
      for (const node of [false, true]) {
        const mode = node ? prefs.nodeCaptureMode : prefs.captureMode;
        const saved = node ? prefs.nodeSelectedDisplay : prefs.selectedDisplay;
        const nextMode = node ? current.nodeCaptureMode : current.captureMode;
        const nextSaved = node ? current.nodeSelectedDisplay : current.selectedDisplay;
        if (mode !== 'selected-screen' || !saved || nextMode !== mode || JSON.stringify(nextSaved) !== JSON.stringify(saved)) continue;
        const match = matchAssistDisplay(saved, displays);
        const matches = match ? sources.filter(source => source.display_id === match.id) : [];
        const next: Capture | undefined = matches.length === 1
          ? { id: matches[0].id, kind: 'screen', name: matches[0].name, display: matches[0].display_id }
          : undefined;
        const previous = node ? this.nodeSource : this.source;
        if (previous !== 'lesson' && previous?.id === next?.id && previous?.display === next?.display) continue;
        if (node) {
          this.nodeSource = next;
        } else {
          this.source = next;
        }
      }
    };
    this.captureRefresh = refresh().finally(() => { this.captureRefresh = undefined; });
    return this.captureRefresh;
  }

  recordCheckResult(scope: string, passed: boolean, problem?: string, eventId?: string) {
    if (!this.normalized.enabled) return { repeated: false, count: 0 };
    return this.detector.recordCheck(scope, passed, problem, Date.now(), eventId);
  }

  repeatedFailureCount(scope: string): number {
    return this.detector.repeatedFailureCount(scope);
  }

  observe(id: string, evidence: AssistEvidence, window: BrowserWindow, current: () => boolean, open: (target?: AssistTarget) => void | Promise<void>) {
    const prefs = this.normalized;
    if (!prefs.enabled || !prefs.features.hints) return;
    recordObservedCheck(this.detector, evidence, Date.now());
  }

  clear(_id:string) { /* No pending background analysis. */ }

  reset() {
    this.pendingReminder = undefined;
    this.detector.reset();
    this.closeToast();
  }

  async listSources() {
    const result = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    this.available.clear();
    for (const source of result) {
      const kind = source.id.startsWith('screen:') ? 'screen' : 'window';
      const item: Capture = { id: source.id, kind, name: source.name.slice(0, 140), display: source.display_id };
      this.available.set(source.id, item);
    }
    return [...this.available.values()];
  }

  chooseSource(id: unknown, node = false) {
    const chosen = typeof id === 'string' ? this.available.get(id) : undefined;
    if (!isAvailableCaptureChoice(id, chosen?.id)) {
      throw Error('Спочатку онови список вікон та екранів.');
    }
    const next: CaptureChoice | undefined = id === 'lesson' ? 'lesson' : chosen;
    if (node) {
      this.nodeSource = next;
      return this.nodeCapture;
    }
    this.source = next;
    return this.captureSource;
  }

  get captureSource() {
    return this.source === 'lesson' ? { id: 'lesson', name: 'Лише вікно Recall' } : this.source ?? null;
  }

  get nodeCapture() {
    return this.nodeSource === 'lesson' ? { id: 'lesson', name: 'Вікно поточного уроку' } : this.nodeSource ?? null;
  }

  captureModeFor(node: boolean): AssistCaptureMode {
    const active = node ? this.nodeSource : this.source;
    if (!active) return 'none';
    return active === 'lesson' ? 'recall-window' : 'selected-screen';
  }

  desktopDisplay(node: boolean) {
    const source = node ? this.nodeSource : this.source;
    return source && source !== 'lesson' && source.kind === 'screen' ? source.display : undefined;
  }

  nodeModel() { return this.options.nodeModel; }

  notify(origin: BrowserWindow | null, course: string, text: string) {
    if (origin && !origin.isDestroyed() && !this.window && !this.options.demo) {
      this.present({ course, text }, origin, () => { origin.show(); origin.focus(); });
    } else if (!this.options.demo) {
      new Notification({ title: course, body: text, silent: !this.normalized.sound }).show();
    }
  }

  preview(origin: BrowserWindow) { this.present({ course: 'Звук', text: 'Так звучить сповіщення Recall.', preview: true }, origin); }

  courseReminder(
    scope: string,
    course: string,
    origin: BrowserWindow,
    lessonTitle: string | undefined,
    autoPause: boolean,
    current: () => boolean,
    shown: () => void,
    respond: (action: ToastAction) => void,
  ) {
    const available = () => this.options.active() && this.normalized.enabled && this.normalized.features.reminders &&
      (!this.options.demo || this.options.testDesktop === true) && !origin.isDestroyed() && current();
    if (!available() || this.window || this.pendingReminder) return;
    const ticket = { scope };
    this.pendingReminder = ticket;
    const node = course === 'Node.js';
    const displayId = this.desktopDisplay(node);
    const authorized = () => this.pendingReminder === ticket && available();
    const activity = Promise.resolve(undefined);
    void activity.catch(() => undefined).then(visibleActivity => {
      if (!authorized() || this.window) return;
      const countdown = autoPause && this.normalized.features.autoPause;
      const text = idleReminderText(this.captureModeFor(node), course, lessonTitle, visibleActivity, countdown);
      this.countdownScope = scope;
      const opened = this.present(
        { course, text, reminder: true, countdown }, origin,
        () => { if (origin.isMinimized()) origin.restore(); origin.show(); origin.focus(); }, respond, available, shown, displayId,
      );
      if (!opened) this.countdownScope = undefined;
    }).finally(() => {
      if (this.pendingReminder === ticket) this.pendingReminder = undefined;
    });
  }

  nodeReminder(
    scope: string,
    origin: BrowserWindow,
    lessonTitle: string | undefined,
    autoPause: boolean,
    current: () => boolean,
    shown: () => void,
    respond: (action: ToastAction) => void,
  ) {
    this.courseReminder(scope, 'Node.js', origin, lessonTitle, autoPause, current, shown, respond);
  }

  dismissNodeReminder(scope: string) {
    if (this.pendingReminder?.scope === scope) this.pendingReminder = undefined;
    if (this.countdownScope === scope) this.closeToast();
  }

  nodeHelp(origin: BrowserWindow, text: string, current: () => boolean, open?: (target?: AssistTarget) => void | Promise<void>, model?: string, target?: AssistTarget) {
    const prefs = this.normalized;
    if (this.options.demo || !current() || !prefs.enabled || !prefs.features.hints) return false;
    return this.present({ course: 'Node.js', text, model, target }, origin, open, undefined, current);
  }

  showHelp(origin: BrowserWindow, course: string, text: string, current: () => boolean, open?: (target?: AssistTarget) => void | Promise<void>, model?: string, target?: AssistTarget) {
    const prefs = this.normalized;
    if (this.options.demo || !current() || !prefs.enabled || !prefs.features.hints) return false;
    return this.present({ course, text, model, target }, origin, open, undefined, current);
  }

  private present(
    content: Omit<AssistMessage, 'sound'>,
    origin: BrowserWindow,
    open?: (target?: AssistTarget) => void | Promise<void>,
    respond?: StudyAssist['respond'],
    current?: () => boolean,
    shown?: () => void,
    displayId?: string,
  ) {
    if (this.window || origin.isDestroyed()) return false;
    const display = screen.getAllDisplays().find(item => String(item.id) === displayId) ?? (content.reminder
      ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      : screen.getDisplayMatching(origin.getBounds()));
    const area = display.workArea, width = Math.min(390, area.width - 24), height = 195;
    const win = new BrowserWindow({
      width, height, x: area.x + area.width - width - 14, y: area.y + area.height - height - 14,
      frame: false, resizable: false, focusable: false, skipTaskbar: true, show: false, alwaysOnTop: true, backgroundColor: '#f7faf4',
      webPreferences: {
        preload: path.join(this.options.preloadRoot, 'study-assist-preload.cjs'),
        sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required',
      },
    });
    this.window = win;
    this.message = { ...content, hasAction: !!open, sound: content.preview || this.normalized.sound };
    this.openTarget = async target => {
      if (current && !current()) return;
      await open?.(target ?? content.target);
      const highlight = target ?? content.target;
      if (highlight && !origin.isDestroyed()) origin.webContents.send('recall:assist-highlight', highlight);
    };
    this.respond = respond;
    this.stillCurrent = current;
    win.setAlwaysOnTop(true, 'pop-up-menu');
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      if (current && !current()) { win.destroy(); return; }
      win.showInactive();
      if (shown) {
        shown();
        this.armCloseTimer(content.countdown ? 32_000 : 20_000);
      }
    });
    win.on('closed', () => {
      if (this.window === win) {
        this.window = undefined;
        this.message = undefined;
        this.openTarget = undefined;
        this.respond = undefined;
        this.stillCurrent = undefined;
        this.countdownScope = undefined;
        clearTimeout(this.timer);
      }
    });
    if (!shown) this.armCloseTimer(20_000);
    const url = new URL('study-assist.html', process.env.RECALL_DEV_URL || 'recall://app/');
    void win.loadURL(url.href).catch(() => { if (!win.isDestroyed()) win.destroy(); });
    return true;
  }

  private closeToast() { this.window?.destroy(); }
}
