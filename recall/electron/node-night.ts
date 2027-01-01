import type {StudyTimeLog} from './study-time';
import {PracticeTimer} from '../src/core/practice-timer';
import { applyNodeReviewDecision, applyNodeReviewVote, NodeIdlePause, type NodeHelperSettings } from '../src/core/node-helper';
import type {LunaModel} from '../../shared/luna-chat';
import type {StudyAssist} from './study-assist';
import type {ExerciseContext} from '../src/core/study-assist';
import {NODE_OUTPUT_LIMIT} from '../../shared/node-chat-context';
import {applyIndependentReview,NODE_REVIEW_LIMIT,isReviewCode,makeCodeReviewPrompt,readCodeAssessment,type CodeAssessment} from '../../shared/node-code-review';
import {cleanLunaText} from '../../shared/luna-chat';
import { app, BrowserWindow, ipcMain, screen, shell, type IpcMainInvokeEvent } from 'electron';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { nightPlan } from '../../nodejs/src/lib/night-plan';
import { lessonById } from '../../nodejs/src/content/catalog';
import { parseProgress, type Progress as BackendProgress } from '../../nodejs/src/lib/progress';
import type {DifficultyItem} from '../src/core/difficulty';
import {nodeDifficulties} from '../../nodejs/src/lib/adaptive-review';
import {rankedDifficulties} from '../src/core/adaptive-practice';
import { defaultDuration, defaultStart, minuteMs } from '../src/core/tracks';
import { isClockTime, kyivDayKey, type ClockTime } from '../src/core/calendar';
import path from 'node:path';
import {
  nodeInvitationDay, nodeInvitationResolved, nightLessonGoal, reviewNightProgress, validNightDocument,
  type CourseNight, type NightDocument, type NightRun, type NightSection,
} from '../src/core/node-night';
import { FocusGuard } from './focus-guard';
import { NodeNightAI } from './node-night-ai';
import type { Store } from './store';

const defaultOrigin = 'http://127.0.0.1:5174';
const documentFile = 'modules/nodejs/night.json';
type Phase = 'loading' | 'learning' | 'editor' | 'wrap-up' | 'finished';
type Choice = 'learn' | 'sleep' | 'dismiss';

export function powerOffWindows(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') { reject(Error('Вимкнення доступне лише у Windows.')); return; }
    const program = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'shutdown.exe');
    execFile(program, ['/s', '/t', '0'], { windowsHide: true }, error => error
      ? reject(Error('Windows не змогла вимкнути ПК. Прогрес збережено.')) : resolve());
  });
}

function allowedPage(url: string, origin: string) {
  try { const page = new URL(url); return page.origin === origin && page.pathname === '/'; }
  catch { return false; }
}

export class NodeNight {
  private document: NightDocument = { version: 1, enabled: true, runs: [] };
  private invitation: BrowserWindow | null = null;
  private settingsWindow: BrowserWindow | null = null;
  private browser: BrowserWindow | null = null;
  private covers: BrowserWindow[] = [];
  private guard = new FocusGuard();
  private running: NightRun | null = null;
  private course: CourseNight | null = null;
  private phase: Phase = 'finished';
  private picking = false;
  private checking = false;
  private setupProbeAt = 0;
  private stateProbeAt = 0;
  private promptNight: string | null = null;
  private preview = false;
  private reviewPriority:string[]=[];
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  private timer:PracticeTimer|null=null;
  private readonly origin: string;
  private readonly ai: NodeNightAI;
  private readonly helperReviewCache=new Map<string,{assessment:CodeAssessment;model:string;reason:string}>();
  private assessmentJournalQueue:Promise<unknown>=Promise.resolve();
  private assistRevision=0;
  private idlePause = new NodeIdlePause();
  private latestAssistContext?:ExerciseContext;

  constructor(private options: {
    permitLiveMic?:(contents:Electron.WebContents)=>boolean;
    store: Store; studyTime:StudyTimeLog; coursePath: string; preloadRoot: string; englishAI: any;
    isolated: boolean; isAvailable: () => boolean; onStatus: () => void; report: (message: string) => void;
    beforeOffer: () => void; assist?:StudyAssist;
    onAssistContext?:(context:ExerciseContext)=>void;
    helper: () => NodeHelperSettings & {enabled:boolean};
    canOffer?: () => boolean;
    enabled: () => boolean;
    scheduledTime?: () => ClockTime|null|undefined;
    shutdown?: () => Promise<void>;
    pauseMinutes:()=>number; exerciseGuard?: boolean; testPort?: number; separateApiKey?: string; lunaModel?:()=>LunaModel|undefined; durationMinutes?: () => number;
  }) {
    this.ai = new NodeNightAI(options.store, options.englishAI, options.isolated, options.separateApiKey, options.lunaModel);
    const port = options.testPort;
    this.origin = options.isolated && Number.isInteger(port) && port! > 0 && port! <= 65535
      ? 'http://127.0.0.1:' + port : defaultOrigin;
  }

  get startTime():ClockTime|null {
    const configured=this.options.scheduledTime?.();
    if(configured!==undefined)return configured;
    const starting=defaultStart('nodejs');
    return this.document.enabled&&isClockTime(starting)?starting:null;
  }

  private get canSleep(){
    const hour=Number(this.startTime?.slice(0,2)??'12');
    return this.preview||hour>=22||hour<5;
  }

  async openCourse() {
    await this.ensureCourse();
    await shell.openExternal(this.origin+'/#/');
  }

  async startPractice() {
    if(!this.options.enabled())throw Error('Node.js вимкнено в налаштуваннях Recall.');
    if(this.picking||this.invitation||this.browser||!this.options.isAvailable())throw Error('Інша сесія вже триває.');
    this.picking=true;
    try{
      const health=await this.ensureCourse();
      if(!health.ready)throw Error('Спочатку відкрий Backend Path у звичному браузері та дочекайся синхронізації.');
      const course=await this.readCourse();
      if(!course.candidate)throw Error('Усі доступні уроки завершені. Відкрий Backend Path для повторення.');
      if(!this.options.enabled())return;
      if(!this.options.isAvailable())throw Error('Інша сесія вже триває.');
      this.course=course;
      this.preview=false;
      this.promptNight=kyivDayKey(new Date());
      this.options.beforeOffer();
      this.openStudy(course.candidate.lessonId);
    }finally{this.picking=false;}
  }

  async scheduleChanged() {
    this.setupProbeAt=0;
    if(this.preview||!this.invitation||this.picking&&this.options.enabled())return;
    this.closeInvitation();
    if(!this.document.choice){
      this.document.offeredNight=undefined;
      await this.save();
    }
  }

  private get durationMinutes(){return this.options.durationMinutes?.()??defaultDuration('nodejs');}

  private async reviewDifficulty(saved?:BackendProgress):Promise<DifficultyItem[]>{
    const journal=await this.options.store.read<{entries:Record<string,unknown>[]}>(
      'modules/nodejs/assessment-journal.json',{entries:[]},raw=>{
        const doc=raw as {version?:number;entries?:unknown[]};
        return doc?.version===1&&Array.isArray(doc.entries);
      }).catch(()=>({entries:[]}));
    return nodeDifficulties(saved,journal.entries);
  }

  async progress(){
    if(this.options.isolated&&!this.options.testPort)return null;
    const summarize=async(course:CourseNight,saved?:BackendProgress)=>{
      const lessons=course.completed.filter(id=>id.endsWith('/check'));
      return {done:course.completedModules,total:course.totalModules,lessons:lessons.length,
        difficulty:await this.reviewDifficulty(saved),
        highlights:lessons.slice(-3).map(id=>lessonById.get(id.split('/')[0])?.title).filter((title):title is string=>!!title)};
    };
    if(!this.options.isolated){
      const localData=process.env.LOCALAPPDATA||path.join(homedir(),'AppData','Local');
      const file=path.join(process.env.BACKEND_PATH_DATA_DIR||path.join(localData,'Backend Path'),'progress-v1.json');
      for(const suffix of ['', '.bak']){
        try{
          const saved=JSON.parse(await readFile(file+suffix,'utf8'));
          if(saved.version===1&&Number.isInteger(saved.revision)&&saved.revision>0){
            const parsed=parseProgress(saved.progress);
            return summarize(this.running&&this.course?this.course:nightPlan(parsed),parsed);
          }
        }catch{/* Try the saved backup or the local bridge. */}
      }
    }
    if(this.running&&this.course)return summarize(this.course);
    try{return summarize(await this.readCourse(500));}catch{return null;}
  }

  get protected() { return this.guard.active; }
  get busy() { return this.picking||!!this.invitation && !this.preview || !!this.browser && ['loading','learning','editor'].includes(this.phase); }
  get canResume() { return !!this.browser && !this.browser.isDestroyed(); }

  async init() {
    this.document = await this.options.store.read(documentFile, this.document, validNightDocument);
    const unfinished = this.document.runs.filter(run => !run.endedAt);
    for (const run of unfinished) { run.endedAt = Date.now(); run.outcome = 'interrupted'; }
    if (unfinished.length) await this.save();
    await this.ai.load();
    this.installHandlers();
  }

  private save() { return this.options.store.write(documentFile, structuredClone(this.document)); }

  private async request(route: string, timeout = 1500) {
    const response = await fetch(this.origin + '/api/backend-path/' + route, {
      signal: AbortSignal.timeout(timeout), redirect: 'error', cache: 'no-store',
    });
    if (!response.ok) throw Error('Локальний Backend Path недоступний.');
    return response.json();
  }

  private async health() {
    const status = await this.request('health');
    if (status?.app !== 'backend-path' || status.protocol !== 1 || status.lessonGoal !== 1 || typeof status.ready !== 'boolean')
      throw Error('На порту 5174 потрібна оновлена версія Backend Path.');
    return status as { ready: boolean };
  }

  private async ensureCourse() {
    try { return await this.health(); } catch {}
    if (this.origin !== defaultOrigin) throw Error('Тестове сховище Backend Path недоступне.');
    const entry = path.join(this.options.coursePath, 'dist-server', 'recall.cjs');
    await access(entry).catch(() => { throw Error('Оновлений Backend Path не знайдено в ' + this.options.coursePath); });
    const child = spawn(process.execPath, [entry], {
      cwd: this.options.coursePath, detached: true, windowsHide: true,
      stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', RECALL_DESIGN_STATISTICS:this.options.store.root },
    });
    child.on('error', () => {});
    child.unref();
    for (let n = 0; n < 8; n++) {
      try { return await this.health(); }
      catch { await new Promise(resolve => setTimeout(resolve, 250)); }
    }
    throw Error('Backend Path не відкрився. Перевір локальний сервер на порту 5174.');
  }

  private async readCourse(timeout?:number) {
    const value = await this.request('night',timeout) as CourseNight | null;
    if (!value || !Array.isArray(value.completed) || !Number.isInteger(value.completedModules) ||
        !Number.isInteger(value.totalModules) || value.totalModules<1 || value.completedModules<0 || value.completedModules>value.totalModules || value.candidate &&
          (!/^[a-z0-9-]+$/.test(value.candidate.lessonId) ||
          !['lecture','practice','check'].includes(value.candidate.section) ||
          !Number.isFinite(value.candidate.minutes) || value.candidate.minutes<=0)) {
      throw Error('Спочатку відкрий Backend Path у звичному браузері та дочекайся синхронізації.');
    }
    return value;
  }

  assistReviewedContext() {
    const context = this.latestAssistContext;
    const win = this.browser;
    if (context && win && !win.isDestroyed() && context.lessonId === this.lessonIdFromUrl(win.webContents.getURL())) return context;
  }

  assistStatus() {
    if (!this.running || !this.timer || !this.browser || this.browser.isDestroyed() ||
        (this.phase !== 'learning' && this.phase !== 'editor')) return;
    const view = this.timer.view(this.options.pauseMinutes());
    return { sessionId: this.running.id, activeMs: view.activeMs, paused: view.pausedUntil !== undefined, timed: view.timed };
  }

  private assertAssistSession(sessionId: unknown) {
    const state = this.assistStatus();
    if (!state || state.sessionId !== sessionId) throw Error('Заняття змінилося. Онови статус Recall.');
    return state;
  }

  assistHelp(text: string, sessionId: unknown) {
    this.assertAssistSession(sessionId);
    if (!this.options.helper().enabled || !this.options.helper().hints) throw Error('Підказки AI Helper вимкнено.');
    const shown = this.options.assist?.nodeHelp(this.browser!, text, () =>
      this.assistStatus()?.sessionId === sessionId && this.options.helper().enabled);
    if (!shown) throw Error('Зараз немає вільного вікна підказки.');
    return { shown };
  }

  assistTimer(resume: boolean, minutes: number, sessionId: unknown) {
    const state = this.assertAssistSession(sessionId);
    if (!state.timed) throw Error('Це заняття без таймера.');
    this.timer!.pause(resume, minutes);
    this.invalidateAssist();
    this.publish();
    const until = this.timer!.view(this.options.pauseMinutes()).pausedUntil;
    return {paused:until !== undefined, minutes:until ? Math.ceil((until-Date.now())/60_000) : 0};
  }

  invalidateAssist() {
    this.assistRevision++;
    this.idlePause.cancel();

    this.options.assist?.clear('node');
    if (this.running) this.options.assist?.dismissNodeReminder(this.running.id);
  }

  private lessonIdFromUrl(raw: string): string | undefined {
    try { return new URL(raw).hash.split('/')[2] || undefined; }
    catch { return undefined; }
  }

  assistWindow() { return this.browser && !this.browser.isDestroyed() ? this.browser : null; }

  private focusEditorLine(line: number) {
    const win = this.assistWindow();
    if (!win || !Number.isInteger(line) || line < 1 || line > 100_000) return;
    win.webContents.send('recall:node-assist-target', { line });
  }

  private checkIdle(now: number, idle: number, available: boolean) {
    const state = this.assistStatus(), options = this.options.helper();
    const valid = () => !!state && this.assistStatus()?.sessionId === state.sessionId &&
      !this.assistStatus()?.paused && this.options.helper().enabled && this.options.helper().reminders;
    if (!state?.timed || !available || !options.enabled || !options.reminders || !valid()) {
      this.idlePause.cancel();
      if (state) this.options.assist?.dismissNodeReminder(state.sessionId);
      return;
    }
    const toastActive = this.options.assist?.isReminderToastActive(state.sessionId) ?? false;
    const toastInteracting = this.options.assist?.isToastInteracting() ?? false;
    if (idle < 300) {
      if (toastActive && (toastInteracting || !this.browser?.isFocused())) {
        if (toastInteracting) this.idlePause.cancel();
        return;
      }
      this.idlePause.returned();
      this.options.assist?.dismissNodeReminder(state.sessionId);
      return;
    }
    if (this.idlePause.expired(now) && options.autoPause) {
      this.assistTimer(false, this.options.pauseMinutes(), state.sessionId);
      return;
    }
    if (!this.idlePause.due(now, idle)) return;
    const title = this.course?.candidate?.title;
    this.options.assist?.nodeReminder(state.sessionId, this.browser!, title,
      options.autoPause, valid, () => this.idlePause.shown(Date.now(), options.autoPause), action => {
        if (!valid()) return;
        if (action === 'pause') this.assistTimer(false, this.options.pauseMinutes(), state.sessionId);
        if (action !== 'review') this.idlePause.answer(action, Date.now());
      });
  }
  async tick(now: Date, active: boolean, idle = 0, available = true) {
    if(this.running&&this.timer){
      const ms=this.timer.tick(now.getTime(),active&&this.phase!=='finished'&&(this.phase==='editor'||!!this.browser?.isFocused()));
      if(!this.preview)this.options.studyTime.add('nodejs',ms);
      this.checkIdle(now.getTime(), idle, available);
      this.applyDeadline();
      this.publish();
    }
    if (this.checking) return;
    const start=this.startTime,night=nodeInvitationDay(now,start);
    if (this.invitation && !this.preview && (night !== this.promptNight || this.options.canOffer?.()===false) && !this.picking) this.closeInvitation();
    this.checking = true;
    try {
      if (this.running && now.getTime() >= this.stateProbeAt) {
        this.stateProbeAt = now.getTime() + 2500;
        await this.refresh();
      }
      if (this.options.isolated || !this.options.enabled() || this.busy || this.browser || !night ||
          !active || !this.options.isAvailable() || this.options.canOffer?.()===false || nodeInvitationResolved(this.document,night) || now.getTime() < this.setupProbeAt) return;
      this.setupProbeAt = now.getTime() + 30_000;
      const canOffer=()=>this.options.enabled()&&this.startTime===start&&nodeInvitationDay(new Date(),start)===night&&this.options.isAvailable()&&this.options.canOffer?.()!==false;
      const status = await this.ensureCourse();
      if (!status.ready || !canOffer()) return;
      const course = await this.readCourse();
      if (!course.candidate || !canOffer()) return;
      this.options.beforeOffer();
      this.openInvitation(night,canOffer);
    } catch {
      // A temporarily unavailable course won't lock the screen or stop other schedules.
    } finally { this.checking = false; }
  }

  openSettings() {
    if (this.settingsWindow && !this.settingsWindow.isDestroyed()) { this.settingsWindow.focus(); return; }
    const win = this.trustedWindow({ width: 570, height: 510 });
    this.settingsWindow = win;
    win.on('closed', () => { if (this.settingsWindow === win) this.settingsWindow = null; });
    win.once('ready-to-show',()=>{if(!win.isDestroyed())win.show();});
    void win.loadURL('recall://app/node-night-settings.html').catch(()=>{if(!win.isDestroyed())win.destroy();});
  }

  private trustedWindow(options: Electron.BrowserWindowConstructorOptions) {
    const win = new BrowserWindow({
      backgroundColor: '#1c241f', ...options, show: false, autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(this.options.preloadRoot, 'node-night-controls-preload.cjs'),
        sandbox: true, contextIsolation: true, nodeIntegration: false,
      },
    });
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
    win.webContents.on('will-navigate', event => event.preventDefault());
    return win;
  }

  private openInvitation(night: string | null,canShow=()=>true) {
    if (this.invitation || this.browser) return;
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const width = Math.min(area.width - 24, 340);
    const height = 168;
    const win = this.trustedWindow({
      width, height, x: area.x + area.width - width - 16, y: area.y + area.height - height - 16,
      frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
      resizable: false, minimizable: false, maximizable: false, skipTaskbar: true,
    });
    this.promptNight = night;
    this.invitation = win;
    win.on('close', event => { if (this.picking) event.preventDefault(); });
    win.on('closed', () => {
      if (this.invitation !== win) return;
      this.invitation = null;
      if (night&&this.document.offeredNight===night) { this.document.choice = 'dismiss'; void this.save().catch(() => {}); }
      this.preview = false;
      this.options.onStatus();
    });
    const closeIfCurrent=()=>{
      if(this.invitation!==win)return;
      if(night===null&&!this.browser)this.preview=false;
      this.closeInvitation();
    };
    const loadTimeout=setTimeout(closeIfCurrent,8000);
    win.once('closed',()=>clearTimeout(loadTimeout));
    win.webContents.once('render-process-gone',closeIfCurrent);
    void win.loadURL('recall://app/node-night.html').then(async()=>{
      clearTimeout(loadTimeout);
      if(this.invitation!==win||win.isDestroyed())return;
      if(!canShow()){this.closeInvitation();return;}
      win.showInactive();
      win.setAlwaysOnTop(true,'screen-saver');
      if(!win.isVisible()||!win.isAlwaysOnTop()){closeIfCurrent();return;}
      if(night){
        this.document.offeredNight=night;
        this.document.choice=undefined;
        await this.save();
      }
    }).catch(closeIfCurrent);
    this.options.onStatus();
  }

  private closeInvitation() {
    const win = this.invitation;
    this.invitation = null;
    if (win && !win.isDestroyed()) win.destroy();
    this.options.onStatus();
  }

  private async select(choice: Choice) {
    if (this.picking) return;
    if (!this.preview&&!this.options.enabled()) { this.closeInvitation(); return; }
    if (!this.preview && !this.options.isAvailable()) throw Error('Інша сесія вже почалася.');
    if (!this.preview && nodeInvitationDay(new Date(),this.startTime) !== this.promptNight) { this.closeInvitation(); return; }
    if(choice==='sleep'&&!this.canSleep)throw Error('Для цього запрошення доступна дія «Пропустити».');
    this.picking = true;
    try {
      if (!this.preview) { this.document.choice = choice; await this.save(); }
      if (choice === 'sleep') {
        await this.options.store.flush();
        if(!this.preview&&!this.options.enabled())return;
        if (this.preview || this.options.isolated) {
          if (this.options.shutdown) await this.options.shutdown();
          this.closeInvitation();
        } else {
          await (this.options.shutdown ?? powerOffWindows)();
          this.closeInvitation();
        }
      } else if (choice === 'dismiss') {
        this.closeInvitation();
      } else {
        const health = await this.ensureCourse();
        if (!health.ready) throw Error('Спочатку відкрий Backend Path у звичному браузері та дочекайся синхронізації.');
        this.course = await this.readCourse();
        if(!this.preview&&!this.options.enabled())return;
        if (!this.course.candidate) throw Error('Усі доступні уроки завершені. Відкрий сайт для повторення.');
        this.openStudy(this.course.candidate.lessonId);
        this.closeInvitation();
        return;
      }
      this.preview = false;
    } finally { this.picking = false; this.options.onStatus(); }
  }

  private openStudy(lessonId: string) {
    const win = new BrowserWindow({
      show: false, width: 1280, height: 880, autoHideMenuBar: true, backgroundColor: '#191d21',
      webPreferences: {
        partition: this.options.isolated ? 'node-night-test' : 'persist:backend-path-recall',
        sandbox: true, nodeIntegration: false, contextIsolation: true, webSecurity: true,
        preload: path.join(this.options.preloadRoot, 'node-night-preload.cjs'),
      },
    });
    this.browser = win;
    this.phase = 'loading';
    this.ai.newSession();
    win.setMenu(null);
    win.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => callback(permission==='media'&&(details as any).mediaTypes?.join(',')==='audio'&&!!this.options.permitLiveMic?.(contents)));
    win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
    win.webContents.on('will-navigate', (event, url) => { if (!allowedPage(url, this.origin)) event.preventDefault(); });
    win.webContents.on('before-input-event', (event, input) => this.guard.preventExitKey(event, input));
    win.on('close', event => {
      if (this.guard.active||this.phase==='editor'&&!this.timer?.canExit) event.preventDefault();
    });
    win.on('leave-full-screen', () => { if (this.guard.active && !win.isDestroyed()) win.setFullScreen(true); });
    const restore = () => {
      if (this.guard.active && !win.isDestroyed()) { win.restore(); win.show(); }
    };
    win.on('minimize', restore);
    win.on('hide', restore);
    win.on('query-session-end', () => this.stop('interrupted'));
    win.on('session-end', () => this.stop('interrupted'));
    win.on('unresponsive', () => this.fail('Вікно Backend Path перестало відповідати.'));
    win.webContents.on('render-process-gone', () => this.fail('Сторінку Backend Path закрито через збій.'));
    win.on('closed', () => {
      if (this.browser !== win) return;
      this.browser = null;
      this.stop('partial');
    });
    this.loadTimer = setTimeout(() => this.fail('Backend Path не завантажився.'), 12_000);
    void win.loadURL(this.origin + '/#/lesson/' + lessonId).catch(() => {
      if (this.browser === win && !win.isDestroyed()) this.fail('Backend Path не завантажився.');
    });
  }

  private async ready() {
    if (this.running) return this.view();
    if (!this.course?.candidate || !this.browser || this.phase !== 'loading' || !this.options.isAvailable()) {
      this.fail('Нічний урок не готовий або інша сесія вже триває.');
      throw Error('Нічний урок не готовий.');
    }
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = null;
    const now = Date.now(), budget = this.durationMinutes*minuteMs;
    const run: NightRun = {
      id: randomUUID(), night: this.promptNight || 'demo', startedAt: now, deadline: now + budget,
      steps: [this.course.candidate], passed: [],
    };
    this.latestAssistContext=undefined;
    this.reviewPriority=[];
    this.running = run;
    this.stateProbeAt = 0;
    this.timer=new PracticeTimer(this.durationMinutes);
    if (!this.preview && !this.options.isolated) {
      this.document.runs = [...this.document.runs.slice(-365), run];
      try { await this.save(); } catch {
        this.fail('Не вдалося зберегти нічну сесію.'); throw Error('Не вдалося зберегти нічну сесію.');
      }
    }
    const progress=await this.progress().catch(()=>null);
    if (!this.browser || this.running !== run) throw Error('Сесію вже закрито.');
    this.reviewPriority=rankedDifficulties(progress?.difficulty??[]).map(row=>row.taskId);
    this.phase = 'learning';
    this.resume();
    this.publish();
    return this.view();
  }

  private view() {
    const run = this.running!;
    const start = run.steps[0];
    const course = this.course!;
    const goal = nightLessonGoal(run, course);
    const section: NightSection = goal.lectureRead ? 'practice' : 'lecture';
    const step = {...start, section, title:goal.lectureRead?'Виконай критерії практики й заверши урок':'Прочитай лекцію'};
    return {deadline:run.deadline,phase:this.phase,step,...goal,reviewPriority:this.reviewPriority,chatModel:this.ai.selectedModel(),practice:this.timer?.view(this.options.pauseMinutes())};
  }

  private publish() {
    if (this.running && this.browser && !this.browser.isDestroyed())
      this.browser.webContents.send('recall:node-state', this.view());
  }

  async creditTest(ms:number){
    const credited=this.timer?.credit(ms)??0;
    if(!this.preview)this.options.studyTime.add('nodejs',credited);
    this.applyDeadline();await this.refresh();this.publish();
  }

  private applyDeadline() {
    if (!this.running || !this.timer?.expired ||
        this.phase === 'wrap-up' || this.phase === 'finished') return;
    this.phase = 'wrap-up';
    this.releaseScreens();
    this.publish();
    this.options.onStatus();
  }

  private serializeAssessmentJournal<T>(work:()=>Promise<T>){
    const next=this.assessmentJournalQueue.catch(()=>undefined).then(work);
    this.assessmentJournalQueue=next.then(()=>undefined,()=>undefined);
    return next;
  }

  private logAssessment(entry:Record<string,unknown>){
    return this.serializeAssessmentJournal(async()=>{
      const file='modules/nodejs/assessment-journal.json';
      const journal=await this.options.store.read<{version:1;entries:Record<string,unknown>[]}>(file,{version:1,entries:[]},value=>{
        const item=value as {version?:unknown;entries?:unknown};
        return item?.version===1&&Array.isArray(item.entries)&&item.entries.length<=1000&&item.entries.every(row=>row&&typeof row==='object'&&
          typeof (row as Record<string,unknown>).checkedAt==='string'&&typeof (row as Record<string,unknown>).lessonId==='string');
      });
      await this.options.store.write(file,{version:1,entries:[...journal.entries,entry].slice(-100)});
    });
  }

  private assessmentFeedback(lessonId:string,id:string,feedback:'fair'|'unfair'){
    return this.serializeAssessmentJournal(async()=>{
      const file='modules/nodejs/assessment-journal.json';
      const journal=await this.options.store.read<{version:1;entries:Record<string,unknown>[]}>(file,{version:1,entries:[]},value=>{
        const item=value as {version?:unknown;entries?:unknown};
        return item?.version===1&&Array.isArray(item.entries)&&item.entries.length<=1000&&item.entries.every(row=>row&&typeof row==='object'&&
          typeof (row as Record<string,unknown>).checkedAt==='string'&&typeof (row as Record<string,unknown>).lessonId==='string');
      });
      const updated=applyNodeReviewVote(journal.entries,lessonId,id,feedback);
      await this.options.store.write(file,{version:1,entries:updated.entries});
      return {feedback,fair:updated.fair,unfair:updated.unfair};
    });
  }

  private assessmentApply(lessonId:string,id:string){
    return this.serializeAssessmentJournal(async()=>{
      const file='modules/nodejs/assessment-journal.json';
      const journal=await this.options.store.read<{version:1;entries:Record<string,unknown>[]}>(file,{version:1,entries:[]},value=>{
        const item=value as {version?:unknown;entries?:unknown};
        return item?.version===1&&Array.isArray(item.entries)&&item.entries.length<=1000&&item.entries.every(row=>row&&typeof row==='object'&&
          typeof (row as Record<string,unknown>).checkedAt==='string'&&typeof (row as Record<string,unknown>).lessonId==='string');
      });
      const entries=applyNodeReviewDecision(journal.entries,lessonId,id);
      await this.options.store.write(file,{version:1,entries});
      const entry=entries.find(row=>row.id===id&&row.lessonId===lessonId);
      return {score:entry?.finalScore};
    });
  }

  private async disputedReviewHistory(lessonId:string,keys:string[]){
    const file='modules/nodejs/assessment-journal.json';
    const journal=await this.options.store.read<{version:1;entries:Record<string,unknown>[]}>(file,{version:1,entries:[]},value=>{
      const item=value as {version?:unknown;entries?:unknown};
      return item?.version===1&&Array.isArray(item.entries)&&item.entries.length<=1000&&item.entries.every(row=>row&&typeof row==='object'&&
        typeof (row as Record<string,unknown>).checkedAt==='string'&&typeof (row as Record<string,unknown>).lessonId==='string');
    });
    return journal.entries.filter(entry=>entry.lessonId===lessonId&&entry.feedback==='unfair').slice(-3).map(entry=>{
      const primary=entry.primary&&typeof entry.primary==='object'?entry.primary as Record<string,unknown>:{};
      const findings=Array.isArray(primary.findings)?primary.findings.slice(0,3).flatMap(raw=>{
        if(!raw||typeof raw!=='object')return [];
        const item=raw as Record<string,unknown>;
        if(typeof item.severity!=='string'||typeof item.explanation!=='string')return [];
        const location=item.location&&typeof item.location==='object'?item.location as Record<string,unknown>:{};
        return [{severity:item.severity.slice(0,20),line:Number.isInteger(location.line)?Number(location.line):null,
          explanation:cleanLunaText(item.explanation,220,keys)}];
      }):[];
      return {summary:cleanLunaText(typeof primary.summary==='string'?primary.summary:'',240,keys),findings};
    });
  }

  private async refresh() {
    const run = this.running;
    if (!run || run.endedAt) return;
    const current = await this.readCourse();
    if (run !== this.running) return;
    const before = run.passed.length;
    this.course = current;
    reviewNightProgress(run, current);
    if (this.phase !== 'finished' && nightLessonGoal(run,current).lessonDone) {
      this.phase = 'finished';
      this.releaseScreens();
      this.options.onStatus();
    }
    if (run.passed.length !== before && !this.preview && !this.options.isolated) await this.save();
    this.publish();
  }

  private coverDisplays() {
    this.removeCovers();
    if (!this.guard.active || !this.options.exerciseGuard && (this.preview || this.options.isolated)) return;
    const primary = screen.getPrimaryDisplay();
    const externalDisplay = this.options.helper().enabled ? this.options.assist?.desktopDisplay(true) : undefined;
    for (const display of screen.getAllDisplays().filter(d => d.id !== primary.id && String(d.id) !== externalDisplay)) {
      const cover = new BrowserWindow({
        ...display.bounds, show: false, frame: false, resizable: false, focusable: false,
        skipTaskbar: true, closable: false, minimizable: false, alwaysOnTop: true, backgroundColor: '#102d29',
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      cover.setAlwaysOnTop(true, 'screen-saver');
      cover.once('ready-to-show', () => { if (this.guard.active && !cover.isDestroyed()) cover.showInactive(); });
      this.covers.push(cover);
      void cover.loadURL('recall://app/cover.html').catch(() => {
        if (this.guard.active && this.covers.includes(cover) && !cover.isDestroyed())
          this.fail('Не вдалося відкрити другий екран.');
      });
    }
  }

  displaysChanged() { if (this.guard.active) this.coverDisplays(); }

  resume() {
    const win = this.browser;
    if (!win || win.isDestroyed() || !this.running) return;
    this.applyDeadline();
    if (this.phase === 'editor') this.phase = 'learning';
    if (this.phase === 'learning' && (this.options.exerciseGuard || !this.preview && !this.options.isolated)) {
      win.setBounds(screen.getPrimaryDisplay().bounds);
      this.guard.enter(win,this.options.helper().enabled&&!!this.options.assist?.desktopDisplay(true));
      this.coverDisplays();
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    this.publish();
    this.options.onStatus();
  }

  private removeCovers() {
    const retiring = this.covers;
    this.covers = [];
    for (const cover of retiring) if (!cover.isDestroyed()) cover.destroy();
  }

  private releaseScreens() {
    this.guard.leave(this.browser);
    this.removeCovers();
  }

  stop(outcome: NightRun['outcome'] = 'interrupted') {
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = null;
    this.invalidateAssist();
    this.idlePause = new NodeIdlePause();
    this.timer=null;
    this.releaseScreens();
    const run = this.running;
    const win = this.browser;
    this.browser = null;
    this.running = null;
    this.phase = 'finished';
    if(run&&!this.preview)void this.options.studyTime.checkpoint(Date.now(),true).catch(()=>this.options.report('Не вдалося зберегти час Node.js.'));
    if (run && !this.preview && !this.options.isolated && !run.endedAt) {
      run.endedAt = Date.now();
      run.outcome = outcome;
      void this.save().catch(() => this.options.report('Не вдалося зберегти підсумок Node.js.'));
    }
    this.closeInvitation();
    this.preview = false;
    if (win && !win.isDestroyed()) win.destroy();
    this.options.onStatus();
  }

  private fail(message: string) { this.stop('technical'); this.options.report(message); }

  private async act(action: unknown) {
    const run = this.running;
    if (!run || !this.browser || !this.course) throw Error('Нічна сесія закрита.');
    this.applyDeadline();
    if(action==='pause'||action==='resume'){
      const state = this.assistStatus();
      if (state?.timed) this.assistTimer(action === 'resume', this.options.pauseMinutes(), state.sessionId);
      return;
    }
    if (action === 'editor') {
      if (this.phase !== 'learning' || this.timer?.view(this.options.pauseMinutes()).pausedUntil || !nightLessonGoal(run,this.course).lectureRead) return;
      this.phase = 'editor';
      this.releaseScreens();
      this.browser.minimize();
      this.publish();
      return;
    }
    if (action !== 'exit') throw Error('Невідома дія Node.js.');
    await this.refresh().catch(() => {});
    if (this.running !== run) return;
    this.applyDeadline();
    if(this.phase!=='finished'&&!this.timer?.canExit)
      throw Error('Вийти можна після 15 активних хвилин або після завершення уроку.');
    this.stop(nightLessonGoal(run,this.course!).lessonDone ? 'finished' : 'partial');
  }

  private control(event: IpcMainInvokeEvent, settings = false) {
    const win = settings ? this.settingsWindow : this.invitation;
    const expected = settings ? 'recall://app/node-night-settings.html' : 'recall://app/node-night.html';
    if (!win || event.sender !== win.webContents || event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame.url !== expected) throw Error('Ця дія доступна лише у вікні Recall.');
  }

  private site(event: IpcMainInvokeEvent) {
    if (!this.browser || event.sender !== this.browser.webContents || event.senderFrame !== event.sender.mainFrame ||
        !allowedPage(event.senderFrame.url, this.origin)) throw Error('Ця дія доступна лише в нічній сесії Backend Path.');
  }

  private installHandlers() {
    const state = () => ({ durationMinutes:this.durationMinutes, canSleep:this.canSleep, demo: this.preview || this.options.isolated, ...this.ai.settings() });
    ipcMain.handle('recall:node-control-state', event => {
      this.control(event, event.sender === this.settingsWindow?.webContents); return state();
    });
    ipcMain.handle('recall:node-choice', (event, choice) => {
      this.control(event);
      if (!['learn','sleep','dismiss'].includes(choice)) throw Error('Невідома дія.');
      return this.select(choice);
    });
    ipcMain.handle('recall:node-config', async (event, value) => {
      this.control(event, true);
      if (!value || typeof value.shared !== 'boolean' ||
          typeof value.key !== 'string' || value.key.length > 500) throw Error('Некоректні налаштування.');
      await this.ai.configure(value.key, value.shared);
      return state();
    });
    ipcMain.handle('recall:node-open-course', async event => {
      this.control(event, true);
      await this.ensureCourse();
      await shell.openExternal(this.origin + '/');
    });
    ipcMain.handle('recall:node-preview', async event => {
      this.control(event, true);
      if (this.busy || this.invitation || this.browser || !this.options.isAvailable()) throw Error('Інша сесія вже триває.');
      if(!this.options.enabled())throw Error('Node.js вимкнено в налаштуваннях Recall.');
      this.preview = true;
      this.openInvitation(null);
    });
    ipcMain.handle('recall:node-ready', event => { this.site(event); return this.ready(); });
    ipcMain.handle('recall:node-act', (event, action) => { this.site(event); return this.act(action); });
    ipcMain.handle('recall:node-assist-clear', event=>{this.site(event);this.assistRevision++;this.options.assist?.clear('node');});
    ipcMain.handle('recall:node-test-output',(event,input:unknown)=>{
      this.site(event);
      const win=this.browser,run=this.running,lessonId=this.lessonIdFromUrl(event.senderFrame!.url);
      const lesson=lessonById.get(lessonId??'');
      if(!win||!run||!lesson||typeof input!=='string'||input.length>4000||!this.options.helper().hints||this.assistStatus()?.paused)return;
      const failure=input.replace(/\u001b\[[0-9;]*m/g,'').split(/\r?\n/).find(line=>/^(?:\s*(?:not ok\b|✖|AssertionError|TypeError|ReferenceError|SyntaxError))/i.test(line));
      if(!failure){this.options.assist?.clear('node');return;}
      this.options.assist?.observe('node',{scope:'node:'+lessonId,revision:input,problem:failure.slice(0,140),course:'Node.js',task:lesson.task,
        detail:failure.slice(0,140),hint:'Візьми перший тест, що впав. Звір фактичний результат з очікуваним і простеж цей ввід у своїй функції.',
        target:{key:'feedback',confidence:0.95,label:'Результат тестів'}},win,
        ()=>this.running===run&&this.browser===win&&this.lessonIdFromUrl(win.webContents.getURL())===lessonId,
        ()=>win.webContents.send('recall:node-assist-target',{test:true}));
    });
    ipcMain.handle('recall:node-review' , async (event, input) => {
      this.site(event);
      const visibleLesson = this.lessonIdFromUrl(event.senderFrame!.url);
      if (!visibleLesson) throw Error('Відкрий потрібний урок Node.js.');
      const lesson = lessonById.get(visibleLesson ?? '');
      if (!this.running || !input || !lesson ||
          input.lesson !== visibleLesson || !isReviewCode(input.code)) {
        throw Error('Відкрий потрібний урок і встав код для оцінювання в межах ліміту.');
      }
      if (this.preview || this.options.isolated) throw Error('Оцінювання коду доступне у звичайній сесії Node.js.');
      const win=this.browser,run=this.running,revision=this.assistRevision;
      const helper=this.options.helper();
      const keys=[...Object.values(this.options.englishAI.config().keys??{}),this.options.separateApiKey??''].filter((key:unknown):key is string=>typeof key==='string');
      const reviewHistory=helper.instructions?await this.disputedReviewHistory(visibleLesson,keys):[];
      const reviewPrompt=this.ai.reviewPrompt(input.code,lesson,reviewHistory);
      const primary=await this.ai.review(input.code,lesson,reviewHistory);
      let result=primary,secondTrace:Record<string,unknown>|undefined;
      if(result.score!==null&&helper.enabled&&helper.secondReview&&this.options.assist){
        const cacheKey=createHash('sha256').update(JSON.stringify([visibleLesson,input.code,result.score,result.findings,helper.senior,helper.effort,helper.paid])).digest('hex');
        let independent=this.helperReviewCache.get(cacheKey);
        if(!independent){
          const controller=new AbortController();
          try{
            const system=reviewPrompt.system+' This is an independent second review. Recheck the code against the exact task and criteria; do not accept the first assessment automatically. Correct unsupported findings and add any important omitted defect only when you can cite its exact code line and criterion. Keep the same JSON fields and add a short Ukrainian reason field explaining the score change or agreement.';
            const data={taskAndCode:JSON.parse(reviewPrompt.user),firstAssessment:{score:result.score,summary:result.summary,findings:result.findings}};
            secondTrace={system,user:data,requestedModel:helper.senior,effort:helper.effort};
            const response=await this.options.assist.nodeModel().request(helper,'senior',
              system,data,
              controller.signal,undefined,1800);
            if(response?.value.assessable===true){
              const assessment=readCodeAssessment(response.value,input.code,keys);
              const reason=cleanLunaText(typeof response.value.reason==='string'?response.value.reason:assessment.summary,320,keys);
              if(assessment.score!==null){
                independent={assessment,model:response.model,reason};
                secondTrace={...secondTrace,response:{score:assessment.score,summary:assessment.summary,findings:assessment.findings,reason},model:response.model};
                this.helperReviewCache.set(cacheKey,independent);
                if(this.helperReviewCache.size>64)this.helperReviewCache.delete(this.helperReviewCache.keys().next().value!);
              }
            }
          }catch(error){secondTrace={...secondTrace,error:error instanceof Error?error.message.slice(0,240):'second review failed'};}
        }
        if(independent){
          if(!secondTrace)secondTrace={cached:true,model:independent.model,response:{score:independent.assessment.score,summary:independent.assessment.summary,findings:independent.assessment.findings,reason:independent.reason}};
          result=applyIndependentReview(result,independent.assessment,independent.model,independent.reason,helper.applyReview);
        }
      }
      const auditId=randomUUID();
      const auditSaved=await this.logAssessment({id:auditId,checkedAt:new Date().toISOString(),lessonId:visibleLesson,task:lesson.task,answer:input.code,
        primary:{system:reviewPrompt.system,user:JSON.parse(reviewPrompt.user),score:primary.score,summary:primary.summary,findings:primary.findings,model:this.ai.selectedModel(),cached:primary.cached===true},
        second:secondTrace??null,finalScore:result.score,adjustment:result.reviewAdjustment??null}).then(()=>true).catch(()=>false);
      if(auditSaved)result={...result,auditId};
      const issue=result.findings.find((finding:any)=>finding.deduction>0&&finding.location);
      const exerciseContext:ExerciseContext={course:'Node.js',lessonId:visibleLesson,lessonTitle:lesson.title,taskId:visibleLesson,scope:'node:'+visibleLesson,
        prompt:lesson.task,answer:input.code,previousAttempts:reviewHistory.slice(-5).map((item:any)=>({at:item.checkedAt||new Date().toISOString(),status:item.finalScore>=70?'reviewed':'needs-work',summary:String(item.summary||'Previous code review'),problem:item.findings?.[0]?.explanation})),
        checkResult:{passed:result.score!==null&&result.score>=70,summary:result.summary,problem:issue?.explanation,line:issue?.location?.line}};
      this.latestAssistContext=exerciseContext;this.options.onAssistContext?.(exerciseContext);
      if(revision!==this.assistRevision)return result;
      if(win&&issue?.location&&this.options.helper().hints&&!this.assistStatus()?.paused){
        const line:number=issue.location.line;
        this.options.assist?.observe('node',{scope:'node:'+visibleLesson,revision:input.code,problem:issue.severity+':'+line,course:'Node.js',
          task:lesson.task,detail:issue.explanation,hint:'Глянь рядок '+line+'. Простеж, яке значення сюди приходить у випадку, що не відповідає умові.',
          exercise:exerciseContext,target:{line,confidence:0.95,label:'Рядок '+line}},win,
          ()=>this.running===run&&this.browser===win&&this.lessonIdFromUrl(win.webContents.getURL())===visibleLesson,
          ()=>win.webContents.send('recall:node-assist-target',{line}));
      }else this.options.assist?.clear('node');
      return result;
    });
    ipcMain.handle('recall:node-review-feedback',(event,input:unknown)=>{
      this.site(event);
      const entry=input as {auditId?:unknown;feedback?:unknown;lessonId?:unknown};
      const visibleLesson=this.lessonIdFromUrl(event.senderFrame!.url);
      if(!this.running||!visibleLesson||typeof entry?.auditId!=='string'||!/^[a-f0-9-]{36}$/i.test(entry.auditId)||
        (entry.feedback!=='fair'&&entry.feedback!=='unfair')||entry.lessonId!==visibleLesson)
        throw Error('Не вдалося прив’язати відгук до цієї перевірки.');
      return this.assessmentFeedback(visibleLesson,entry.auditId,entry.feedback);
    });
    ipcMain.handle('recall:node-review-apply',(event,input:unknown)=>{
      this.site(event);
      const entry=input as {auditId?:unknown;lessonId?:unknown};
      const visibleLesson=this.lessonIdFromUrl(event.senderFrame!.url);
      if(!this.running||!visibleLesson||typeof entry?.auditId!=='string'||!/^[a-f0-9-]{36}$/i.test(entry.auditId)||entry.lessonId!==visibleLesson)
        throw Error('Не вдалося прив’язати рішення до цієї перевірки.');
      return this.assessmentApply(visibleLesson,entry.auditId);
    });
    ipcMain.handle('recall:node-ask', async (event, input) => {
      this.site(event);
      if (!this.running || !input || typeof input.lesson !== 'string' || !/^[a-z0-9-]{1,100}$/.test(input.lesson) ||
          !['lecture','practice','check'].includes(input.section) || typeof input.question !== 'string' ||
          input.question.length > 1100 || typeof input.code !== 'string' || input.code.length > NODE_REVIEW_LIMIT ||
          input.testOutput !== undefined && (typeof input.testOutput !== 'string' || input.testOutput.length > NODE_OUTPUT_LIMIT) ||
          input.btw !== undefined && typeof input.btw !== 'boolean' ||
          !input.question.trim() && input.btw !== true)
        throw Error('Введи коротке запитання.');
      const visible = this.lessonIdFromUrl(event.senderFrame!.url);
      const lesson = visible === input.lesson ? input.lesson : this.running.steps.at(-1)!.lessonId;
      const context = await this.request('context?lesson=' + encodeURIComponent(lesson) + '&section=' + input.section);
      const plan = this.running.steps.map(step => step.lesson + ': ' + step.title).join(' → ');
      if(this.preview)return {answer:'Демо Luna. Скористайся підказками до поточного завдання та перевір один приклад.',provider:'demo',model:this.ai.selectedModel()};
      if (input.lesson !== lesson && (input.code || input.testOutput)) throw Error('Відкрий урок із цією чернеткою.');
      return this.ai.ask(input.question, input.code, context, plan, lesson, input.btw === true, input.luna, this.options.helper().adaptive,
        input.section === 'check' ? input.testOutput : undefined,async()=>
          (await this.progress().catch(()=>null))?.difficulty??[]);
    });
    app.on('before-quit', () => this.closeInvitation());
  }
}
