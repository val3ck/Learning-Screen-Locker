import {BrowserWindow,ipcMain,shell} from 'electron';
import path from 'node:path';
import {dockerDays,dockerUrl,isDockerDay,type DockerProgress} from '../src/core/docker-course';
import {FocusClock} from '../src/core/learning';
import {DockerPractice,newDockerProgress,validDockerProgress} from './docker-practice';
import {AssistReminder} from '../src/core/study-assist';
import type {StudyAssist} from './study-assist';
import {LinuxTerminalFocus} from './linux-terminal-focus';
import type {Store} from './store';
import type {StudyTimeLog} from './study-time';

const progressFile = 'modules/docker-compose/practice.json';

export class DockerCourseWindow {
  private window: BrowserWindow | undefined;
  private progress = newDockerProgress();
  private readonly practice = new DockerPractice();
  private readonly clock = new FocusClock();
  private readonly terminal = new LinuxTerminalFocus();
  private changing = false;
  private asking = false;
  private readonly reminder=new AssistReminder();
  private repeatNeedsReview=false;
  private revision=0;
  private seenCheck=false;

  constructor(private options: {
    store: Store; studyTime: StudyTimeLog; preloadRoot: string; motion: () => boolean;
    chat: (value: unknown) => Promise<unknown>; preferences: (value?: unknown) => Promise<unknown>;
    updated: () => void; assist?:StudyAssist;
  }) {}

  get done() { return Object.values(this.progress.completed).length; }

  async init() {
    this.progress = await this.options.store.read(progressFile,this.progress,validDockerProgress);
    ipcMain.handle('recall:docker-course',async (event,action:unknown,value:unknown)=>{
      if (event.sender !== this.window?.webContents || event.senderFrame !== event.sender.mainFrame) throw Error('Відкрий курс Docker у Recall.');
      if (action === 'progress') return this.progress;
      if (action === 'distros') return this.practice.distros();
      if (action === 'motion') return {enabled:this.options.motion()};
      if (action === 'terminal') return this.terminal.state();
      if (action === 'choose-terminal') return this.terminal.choose();
      if (action === 'preferences') return this.options.preferences(value);
      if (action === 'chat') {
        if (this.asking) throw Error('Дочекайся відповіді помічника.');
        this.asking = true;
        try { return await this.options.chat(value); }
        finally { this.asking = false; }
      }
      if (action === 'open-site' && isDockerDay(value)) {
        if (this.progress.prepared && this.progress.day === value) return shell.openExternal(dockerUrl(value));
        throw Error('Відкрий цю вправу після підготовки.');
      }
      if (this.changing) throw Error('Дочекайся завершення поточної перевірки.');
      this.changing = true;
      try {
        if (action === 'prepare' && typeof value === 'string') {
          const directory = await this.practice.prepare(value);
          await this.save({...this.progress, distro:value, directory, prepared:true, day:null});
        } else if (action === 'select' && (value === null || isDockerDay(value))) {
          if (value && (!this.progress.prepared || value === 2 && !this.progress.completed[1] || value === 3 && !this.progress.completed[2])) {
            throw Error('Спочатку заверши підготовку та попередню вправу.');
          }
          this.clock.reset();this.reminder.reset();this.seenCheck=false;this.revision++;this.repeatNeedsReview=false;this.options.assist?.clear('docker');
          await this.save({...this.progress,day:value});
        } else if (action === 'check' && isDockerDay(value) && this.progress.day === value) {
          const report = await this.practice.check(value,this.progress);
          const completed = {...this.progress.completed};
          if (report.passed) completed[value] ??= report.checkedAt;
          await this.save({...this.progress,reports:{...this.progress.reports,[value]:report},completed});
          this.seenCheck=true;this.revision++;
          const win=this.window,failed=report.checks.find(check=>!check.passed),revision=this.revision;
          if(win&&failed&&!report.passed){
            this.options.assist?.observe('docker',{scope:'docker-'+value,revision:String(revision),problem:failed.label,course:'Docker',
              task:dockerDays[value-1].outcome,detail:failed.detail,hint:'Звір крок «'+failed.label+'». Почни з результату останньої перевірки.'},win,
              ()=>this.window===win&&this.revision===revision&&!this.changing,()=>this.focusReport());
          }else this.options.assist?.clear('docker');
          this.options.updated();
        } else throw Error('Невідома дія курсу.');
        return this.progress;
      } finally { this.changing = false; }
    });
  }

  private async save(progress: DockerProgress) {
    await this.options.store.write(progressFile,progress);
    this.progress = progress;
  }

  async open() {
    if (this.window && !this.window.isDestroyed()) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      this.window.focus();
      return;
    }
    const win = new BrowserWindow({title:'Docker за 3 дні · Recall',width:980,height:850,minWidth:360,minHeight:440,
      backgroundColor:'#f4f7f3',autoHideMenuBar:true,show:false,
      webPreferences:{preload:path.join(this.options.preloadRoot,'docker-course-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
    this.window = win;
    const url = new URL('docker-course.html',process.env.RECALL_DEV_URL || 'recall://app/');
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    win.webContents.on('will-redirect',event=>event.preventDefault());
    win.on('closed',()=>{
      if (this.window !== win) return;
      this.window = undefined;
      this.clock.reset();
      this.terminal.close();this.reminder.reset();this.seenCheck=false;this.revision++;this.repeatNeedsReview=false;this.options.assist?.clear('docker');
      void this.options.studyTime.checkpoint(Date.now(),true).catch(()=>{});
      this.options.updated();
    });
    try {
      await win.loadURL(url.href);
      if (!win.isDestroyed()) win.show();
    } catch (error) {
      if (!win.isDestroyed()) win.destroy();
      throw error;
    }
  }

  private focusReport(){
    void this.open().then(()=>this.window?.webContents.send('recall:docker-assist-target')).catch(()=>{});
  }

  tick(active: boolean,available=active) {
    const focused = !!this.window && !this.window.isMinimized() && (this.window.isFocused() || this.terminal.active);
    const elapsed = this.clock.sample(performance.now(),active && focused && !!this.progress.day);
    this.options.studyTime.add('folder:docker-compose',elapsed);
    const win=this.window,day=this.progress.day,revision=this.revision;
    const eligible=!!win&&!!day&&available&&!this.changing&&!this.progress.completed[day];
    const due=this.reminder.due(Date.now(),eligible,elapsed>0);
    if(!win||!day||!eligible||(!due&&!active))return;
    const failed=this.seenCheck?this.progress.reports[day]?.checks.find(check=>!check.passed):undefined;
    void this.options.assist?.external(win,{scope:'docker-'+day,revision:String(revision),problem:failed?.label??'active',course:'Docker',
      task:dockerDays[day-1].outcome,detail:failed?failed.label+': '+failed.detail:'',
      hint:'Docker ще відкритий. Хочеш повернутися до вправи?'},
      ()=>this.window===win&&this.progress.day===day&&this.revision===revision&&!this.changing&&
        (!due||!win.isFocused()&&!this.terminal.active),()=>this.focusReport(),due,command=>{
        if(command==='mute')this.reminder.mute();
        else if(command==='snooze')this.reminder.snooze(Date.now());
        else this.repeatNeedsReview=true;
      },this.repeatNeedsReview);
    if(elapsed>0)this.repeatNeedsReview=false;
  }

  close() { this.window?.destroy(); }
}
