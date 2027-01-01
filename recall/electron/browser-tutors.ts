import type {StudyTimeLog} from './study-time';
import {rankedDifficulties,type DifficultyItem} from '../src/core/adaptive-practice';
// @ts-expect-error Standalone browser course has no TypeScript declarations.
import {course as gitMissions} from '../../git_tutor/lib/course.mjs';
// @ts-expect-error Standalone browser course has no TypeScript declarations.
import {lessons as linuxLessons} from '../../linux_tutor/course.mjs';
import {PracticeTimer} from '../src/core/practice-timer';
import {BrowserWindow,WebContentsView,ipcMain,screen} from 'electron';
import {randomUUID} from 'node:crypto';
import {spawn,type ChildProcess} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {FocusGuard} from './focus-guard';
import {LinuxTerminalFocus} from './linux-terminal-focus';
import type {Store} from './store';
import {clockDue,kyivDayKey,type ClockTime} from '../src/core/calendar';
import {SNOOZE_MS} from '../src/core/scheduler';
import type {TrackMode} from '../src/core/tracks';
import type {AssistTarget,ExerciseContext} from '../src/core/study-assist';
import {dispatchAssistHighlight} from './assist-highlight';

export const BROWSER_TUTORS=['git','vim','linux'] as const;
export type BrowserTutorId=typeof BROWSER_TUTORS[number];
type Tutor={id:BrowserTutorId;title:string;root:string;data:string;initialTotal:number};
type Progress={done:number;total:number;difficulty?:DifficultyItem[]};

type CourseItem={id:string;title:string};
function tutorDifficulty(id:BrowserTutorId,doc:Record<string,any>):DifficultyItem[]{
  const rows:DifficultyItem[]=[];
  if(id==='git'){
    // attempts counts commands, not failed missions. Only terminal entries have
    // a reliable result, and the tutor retains at most 45 per workspace.
    for(const {id:taskId,title:label} of gitMissions as CourseItem[]){
      const mission=doc.missions?.[taskId];
      const history=Array.isArray(mission?.terminal)?mission.terminal.slice(-45).filter((r:unknown)=>
        typeof (r as {failed?:unknown})?.failed==='boolean'):[];
      const hints=Number.isSafeInteger(mission?.help)&&mission.help>0?mission.help:0;
      if(history.length||hints)rows.push({taskId,label,checks:history.length,
        misses:history.filter((r:{failed:boolean})=>r.failed).length,hints,recentSuccesses:mission?.completed?1:0,basis:'history'});
    }
  }else if(id==='linux'){
    for(const {id:taskId,title:label} of linuxLessons as CourseItem[]){
      const totals=doc.gradeTotals?.[taskId];
      if(Number.isSafeInteger(totals?.checks)&&totals.checks>0&&Number.isSafeInteger(totals.misses)&&
        totals.misses>=0&&totals.misses<=totals.checks){
        rows.push({taskId,label,checks:totals.checks,misses:totals.misses,hints:0,recentSuccesses:doc.reports?.[taskId]?.passed?1:0,basis:'history'});
        continue;
      }
      const report=doc.reports?.[taskId];
      if(typeof report?.passed!=='boolean'||report.technical)continue;
      rows.push({taskId,label,checks:1,misses:report.passed?0:1,hints:0,basis:'latest'});
    }
  }else{
    const chapters=doc.state?.examChecks;
    if(Array.isArray(chapters))chapters.slice(0,32).forEach((chapter,i)=>{
      if(Array.isArray(chapter))chapter.slice(0,3).forEach((stats,j)=>{
        if(!Number.isSafeInteger(stats?.checks)||stats.checks<1||!Number.isSafeInteger(stats.misses)||
          stats.misses<0||stats.misses>stats.checks)return;
        rows.push({taskId:'exam-'+(i+1)+'-'+(j+1),label:'Розділ '+(i+1)+' · Практика '+(j+1),
          checks:stats.checks,misses:stats.misses,hints:0,recentSuccesses:stats.successes??0,basis:'history'});
      });
    });
  }
  return rows;
}
type Endpoint={version:1;id:BrowserTutorId;pid:number;origin:string;token?:string};
type Offer={day:string;offered:boolean;snoozedUntil?:number};
type Schedule={version:1;offers:Partial<Record<BrowserTutorId,Offer>>};
type ChatContext={id:string;text:string;work?:string};
type LinuxChat={origin:string;window?:BrowserWindow;context?:ChatContext;loading?:Promise<void>};
type Session={id:string;tutor:Tutor;window:BrowserWindow;site:WebContentsView;timer:PracticeTimer;closing:boolean;ready:boolean;terminal?:LinuxTerminalFocus;linuxChat?:LinuxChat};
const file='schedules/browser-tutors.json';
const page='recall://app/browser-tutor.html';
const validOffer=(o:Offer)=>o&&/^\d{4}-\d{2}-\d{2}$/.test(o.day)&&typeof o.offered==='boolean'&&
  (o.snoozedUntil===undefined||Number.isFinite(o.snoozedUntil));

export class BrowserTutors {
  private schedule:Schedule={version:1,offers:{}};
  private session:Session|null=null;
  private invitation:{tutor:Tutor;window:BrowserWindow;day:string}|null=null;
  private readonly guard=new FocusGuard();
  private covers:BrowserWindow[]=[];
  private checking=false;
  private launching=false;
  private probeAt=0;
  private testServers=new Set<ChildProcess>();
  private asking=new WeakSet<Session>();

  constructor(private tutors:Partial<Record<BrowserTutorId,Tutor>>,private options:{
    store:Store;studyTime:StudyTimeLog;preloadRoot:string;isolated:boolean;testGuard:boolean;
    chat:(id:BrowserTutorId,value:unknown)=>Promise<unknown>;
    chatPreferences:(id:BrowserTutorId,value?:unknown)=>Promise<unknown>;
    pauseMinutes:()=>number;duration:(id:BrowserTutorId)=>number;startTime:(id:BrowserTutorId)=>ClockTime|null;
    enabled:(id:BrowserTutorId)=>boolean;isAvailable:()=>boolean;beforeStart:()=>void;update:()=>void;warn:(message:string)=>void;
    assistContext?:(context:ExerciseContext)=>void;assistContextEnabled?:()=>boolean;
    assistDisplay?:()=>string|undefined;
  }){}

  get busy(){return this.launching||!!this.session||!!this.invitation;}
  get protected(){return this.guard.active;}

  async init(){
    this.schedule=await this.options.store.read(file,this.schedule,value=>{
      const s=value as Schedule;
      return s?.version===1&&!!s.offers&&BROWSER_TUTORS.every(id=>s.offers[id]===undefined||validOffer(s.offers[id]!));
    });
    ipcMain.handle('recall:tutor-chat',async(event,value:unknown)=>{
      const run=this.session;
      if(!run||!this.isTutorSender(run,event)||!run.ready||run.closing)
        throw Error('Відкрий активну вправу в Recall.');
      if(this.asking.has(run))throw Error('Дочекайся попередньої відповіді Luna.');
      this.asking.add(run);
      try{return await this.options.chat(run.tutor.id,value);}
      finally{this.asking.delete(run);}
    });
    ipcMain.handle('recall:tutor-practice',async event=>{
      const run=this.session;
      if(!run||!this.isTutorSender(run,event)||run.closing)return [];
      const stats=await this.progress(run.tutor.id);
      if(this.session!==run||run.closing)return [];
      return rankedDifficulties(stats?.difficulty??[]).map(row=>row.taskId);
    });
    ipcMain.handle('recall:tutor-chat-preferences',async(event,value:unknown)=>{
      const run=this.session;
      if(!run||!this.isTutorSender(run,event)||run.closing)
        throw Error('Відкрий тренажер у Recall.');
      return this.options.chatPreferences(run.tutor.id,value);
    });
    ipcMain.handle('recall:tutor-assist-context',(event,value:unknown)=>{
      const run=this.session;if(!run||!this.isTutorSender(run,event)||event.sender!==run.site.webContents||!run.ready||run.closing)throw Error('Відкрий активну вправу в Recall.');
      if(!this.options.assistContextEnabled?.())return {saved:false};
      const c=value as any;if(!c||typeof c!=='object'||Array.isArray(c)||typeof c.lessonId!=='string'||c.lessonId.length>120||typeof c.taskId!=='string'||c.taskId.length>120||
        typeof c.scope!=='string'||c.scope.length>220||typeof c.prompt!=='string'||c.prompt.length>6000||typeof c.answer!=='string'||c.answer.length>12000||
        c.checkResult!==undefined&&(!c.checkResult||typeof c.checkResult!=='object'||typeof c.checkResult.passed!=='boolean'||typeof c.checkResult.summary!=='string'||c.checkResult.summary.length>500))throw Error('Некоректний контекст вправи.');
      const previous=Array.isArray(c.previousAttempts)?c.previousAttempts.slice(-5).filter((item:any)=>item&&typeof item.at==='string'&&typeof item.status==='string'&&typeof item.summary==='string').map((item:any)=>({at:item.at.slice(0,100),status:item.status.slice(0,60),summary:item.summary.slice(0,500)})):[];
      const context:ExerciseContext={course:run.tutor.title,lessonId:c.lessonId,lessonTitle:typeof c.lessonTitle==='string'?c.lessonTitle.slice(0,240):undefined,taskId:c.taskId,scope:c.scope,prompt:c.prompt,answer:c.answer,previousAttempts:previous,...(c.checkResult?{checkResult:{passed:c.checkResult.passed,summary:c.checkResult.summary.slice(0,500),...(typeof c.checkResult.problem==='string'?{problem:c.checkResult.problem.slice(0,300)}:{})}}:{})};
      this.options.assistContext?.(context);return {saved:true};
    });
    ipcMain.handle('recall:linux-chat',async(event,action:unknown,value?:unknown,review?:unknown)=>{
      const run=this.session;
      const chat=run?.linuxChat;
      if(!run||!chat||!this.isTutorSender(run,event)||!run.ready||run.closing)
        throw Error('Спершу відкрий заняття Linux і Bash.');
      if(event.sender===chat.window?.webContents){
        if(action==='state')return chat.context;
        if(action==='hide'){chat.window.hide();return;}
      }else if(action==='context'||action==='open'){
        const payload=value as Partial<ChatContext>|undefined;
        if(typeof payload?.id!=='string'||!/^[a-z0-9][a-z0-9-]{0,80}$/.test(payload.id)||
           typeof payload.text!=='string'||payload.text.length>5000||
           payload.work!==undefined&&(typeof payload.work!=='string'||payload.work.length>5000))throw Error('Некоректний контекст вправи.');
        chat.context={id:payload.id,text:payload.text,work:payload.work};
        if(action==='open')await this.showLinuxChat(run,chat,review===true);
        else this.publishChatContext(chat,false);
        return;
      }
      throw Error('Невідома дія чату Linux.');
    });
    ipcMain.handle('recall:linux-window',(event,action:unknown)=>{
      const run=this.session;
      if(!run?.terminal||!run.ready||run.closing||event.sender!==run.site.webContents||event.senderFrame!==run.site.webContents.mainFrame)
        throw Error('Відкрий активне заняття Linux і Bash.');
      if(action==='choose')run.terminal.choose();
      else if(action!=='state')throw Error('Невідома дія термінала.');
      return run.terminal.state();
    });
    ipcMain.handle('recall:vim-session',async(event,action:unknown)=>{
      const run=this.session;
      if(run?.tutor.id!=='vim'||event.sender!==run.site.webContents||
          event.senderFrame!==run.site.webContents.mainFrame||!run.ready||run.closing)
        throw Error('Відкрий активну сесію Neovim Quest.');
      if(action==='state')return run.timer.view(this.options.pauseMinutes());
      if(action==='finish')return this.finish();
      if(action==='pause'||action==='resume')return this.pause(run,action==='resume');
      throw Error('Невідома дія Neovim Quest.');
    });
    ipcMain.handle('recall:tutor-state',event=>{
      if(event.sender===this.session?.window.webContents)return {
        mode:'session',courseId:this.session.tutor.id,title:this.session.tutor.title,light:this.session.tutor.id==='linux',...this.session.timer.view(this.options.pauseMinutes()),showBar:this.session.tutor.id!=='vim',
      };
      if(event.sender===this.invitation?.window.webContents)return {mode:'invite',title:this.invitation.tutor.title,light:this.invitation.tutor.id==='linux'};
      throw Error('Невідоме вікно тренажера.');
    });
    ipcMain.handle('recall:tutor-action',async(event,action:unknown)=>{
      const run=this.session;
      if(run&&event.sender===run.window.webContents){
        if(action==='finish')return this.finish();
        if(action==='pause'||action==='resume')return this.pause(run,action==='resume');
      }
      if(event.sender!==this.invitation?.window.webContents||action!=='start'&&action!=='snooze')throw Error('Невідома дія тренажера.');
      const {tutor,day}=this.invitation;
      this.closeInvitation();
      if(!this.options.enabled(tutor.id)||!this.options.startTime(tutor.id))return;
      if(action==='snooze'){
        this.schedule.offers[tutor.id]={day,offered:false,snoozedUntil:Date.now()+SNOOZE_MS};
        await this.save();
        return;
      }
      await this.open(tutor.id).catch(error=>this.options.warn(String(error)));
    });
  }

  private save(){return this.options.store.write(file,this.schedule);}
  private async endpoint(tutor:Tutor):Promise<Endpoint|null>{
    try{
      const value=JSON.parse(await readFile(path.join(tutor.data,'recall-endpoint.json'),'utf8')) as Endpoint;
      if(value.version!==1||value.id!==tutor.id||!Number.isSafeInteger(value.pid)||value.pid<=0||
          !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(value.origin)||tutor.id!=='vim'&&!/^[a-f0-9]{48}$/.test(value.token||''))return null;
      const response=await fetch(value.origin+'/api/recall/status',{redirect:'error',signal:AbortSignal.timeout(600),
        headers:value.token?{'X-Git-Tutor-Token':value.token}:{}});
      const status=await response.json() as {version:number;id:string};
      return response.ok&&status.version===1&&status.id===tutor.id?value:null;
    }catch{return null;}
  }

  private async ensureEndpoint(tutor:Tutor){
    const existing=await this.endpoint(tutor);
    if(existing)return existing;
    const env={...process.env,RECALL_DESIGN_STATISTICS:this.options.store.root,...(tutor.id==='git'?{GIT_TUTOR_DATA_DIR:tutor.data}:tutor.id==='linux'?{LINUX_TUTOR_DATA_DIR:tutor.data}:{VIM_TUTOR_DATA_DIR:tutor.data}),
      ...(this.options.isolated&&tutor.id==='vim'?{VIM_TUTOR_EPHEMERAL:'1'}:{})};
    const owned=this.options.isolated||tutor.id==='linux';
    const server=spawn('node',[path.join(tutor.root,'server.mjs')],{
      cwd:tutor.root,env,windowsHide:true,detached:!owned,stdio:'ignore',
    });
    let failed=false;
    server.on('error',()=>{failed=true;});
    if(owned){
      this.testServers.add(server);
      server.once('exit',()=>this.testServers.delete(server));
    }
    server.unref();
    for(let attempt=0;attempt<26&&!failed;attempt++){
      const endpoint=await this.endpoint(tutor);
      if(endpoint)return endpoint;
      await wait(150);
    }
    throw Error(`${tutor.title} не відповів. Перевір, чи встановлено Node.js${tutor.id==='git'?' і Git':''} та чи закритий сервер попередньої версії тренажера.`);
  }

  async progress(id:BrowserTutorId):Promise<Progress|null>{
    const tutor=this.tutors[id];
    if(!tutor)return null;
    const name=path.join(tutor.data,id==='vim'?'progress-v1.json':'progress.json');
    let damaged=false;
    for(const suffix of ['', '.bak'])try{
      const value=JSON.parse(await readFile(name+suffix,'utf8'));
      if(value.version===1){
        if(id==='git'&&value.missions&&typeof value.missions==='object'&&!Array.isArray(value.missions)){
          return {difficulty:tutorDifficulty(id,value),done:Math.min(tutor.initialTotal,Object.values(value.missions).filter(row=>(row as {completed?:boolean})?.completed===true).length),total:tutor.initialTotal};
        }
        if(id==='linux'&&value.completed&&typeof value.completed==='object'&&!Array.isArray(value.completed)){
          return {difficulty:tutorDifficulty(id,value),done:Math.min(tutor.initialTotal,Object.values(value.completed).filter(value=>typeof value==='string'&&Number.isFinite(Date.parse(value))).length),total:tutor.initialTotal};
        }
        const s=value.summary;
        if(id==='vim'&&Number.isInteger(s?.done)&&Number.isInteger(s.total)&&s.done>=0&&s.done<=s.total&&s.total>0)return {done:s.done,total:s.total,difficulty:tutorDifficulty(id,value)};
      }
      damaged=true;
    }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')damaged=true;}
    return damaged?null:{done:0,total:tutor.initialTotal};
  }

  async tick(now:Date,active:boolean){
    const run=this.session;
    if(run?.ready&&!run.closing){
      this.options.studyTime.add(run.tutor.id,run.timer.tick(now.getTime(),active&&(run.window.isFocused()||!!run.terminal?.active||!!run.linuxChat?.window?.isFocused())));
      if(this.guard.active&&run.timer.expired)this.release();
    }
    const day=kyivDayKey(now);
    if(this.invitation&&(this.invitation.day!==day||!this.options.isAvailable()))this.closeInvitation();
    if(this.options.isolated||this.checking||!active||this.busy||!this.options.isAvailable()||now.getTime()<this.probeAt)return;
    const tutor=BROWSER_TUTORS.map(id=>this.tutors[id]).find(t=>{
      if(!t)return false;
      const start=this.options.startTime(t.id),status=this.schedule.offers[t.id];
      return !!start&&clockDue(now,start)&&(status?.day!==day||!status.offered&&(!status.snoozedUntil||status.snoozedUntil<=now.getTime()));
    });
    if(!tutor)return;
    this.checking=true;this.probeAt=now.getTime()+5000;
    try{
      this.schedule.offers[tutor.id]={day,offered:true};await this.save();
      const start=this.options.startTime(tutor.id);
      if(this.busy||!this.options.isAvailable()||!start||!clockDue(new Date(),start)){
        this.schedule.offers[tutor.id]={day,offered:false};await this.save();return;
      }
      this.invite(tutor,day);
    }finally{this.checking=false;}
  }

  async settingChanged(id:BrowserTutorId){
    this.probeAt=0;
    if(this.invitation?.tutor.id!==id)return;
    const {day}=this.invitation;
    this.closeInvitation();
    this.schedule.offers[id]={day,offered:false};await this.save();
  }

  private trusted(options:Electron.BrowserWindowConstructorOptions){
    const win=new BrowserWindow({show:false,backgroundColor:'#f7f8f3',autoHideMenuBar:true,...options,
      webPreferences:{preload:path.join(this.options.preloadRoot,'browser-tutor-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    return win;
  }

  private invite(tutor:Tutor,day:string){
    const area=screen.getPrimaryDisplay().workArea;
    const win=this.trusted({width:330,height:155,x:area.x+area.width-350,y:area.y+area.height-175,frame:false,alwaysOnTop:true,skipTaskbar:true});
    this.invitation={tutor,window:win,day};
    win.once('closed',()=>{
      if(this.invitation?.window===win)this.invitation=null;
      this.options.update();
    });
    win.once('ready-to-show',()=>{if(!win.isDestroyed())win.showInactive();});
    void win.loadURL(page+'?invite').catch(()=>this.closeInvitation());
    this.options.update();
  }

  private closeInvitation(){
    const win=this.invitation?.window;
    this.invitation=null;
    if(win&&!win.isDestroyed())win.destroy();
    this.options.update();
  }

  async open(id:BrowserTutorId,mode:TrackMode='daily'){
    if(!this.options.enabled(id))throw Error('Тренажер вимкнено в налаштуваннях Recall.');
    const tutor=this.tutors[id];
    if(!tutor)throw Error('Не знайдено локальний тренажер. Перевір папку курсу.');
    if(this.busy||!this.options.isAvailable())throw Error('Спочатку заверши іншу сесію.');
    this.launching=true;
    try{
      const endpoint=await this.ensureEndpoint(tutor);
      if(!this.options.enabled(id))return;
      if(!this.options.isAvailable())throw Error('Інша сесія вже почалася.');
      this.options.beforeStart();
      const fullscreen=mode==='daily'&&id!=='linux'&&(!this.options.isolated||this.options.testGuard);
      const area=screen.getPrimaryDisplay().workArea;
      const geometry=fullscreen?screen.getPrimaryDisplay().bounds:id==='linux'
        ?{width:Math.max(560,Math.min(880,Math.floor(area.width*.55))),height:Math.min(850,area.height)}
        :{width:1280,height:850};
      const win=this.trusted({...geometry,frame:false,minWidth:560,minHeight:480,title:tutor.title});
      const site=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
        preload:path.join(this.options.preloadRoot,'browser-tutor-site-preload.cjs'),partition:this.options.isolated?'tutor-test-'+id:'persist:recall-tutor-'+id}});
      const run:Session={id:randomUUID(),tutor,window:win,site,timer:new PracticeTimer(mode==='daily'?this.options.duration(id):null),closing:false,ready:false,...(id==='linux'?{terminal:new LinuxTerminalFocus(),linuxChat:{origin:endpoint.origin}}:{})};
      this.session=run;
      win.contentView.addChildView(site);
      const layout=()=>{
        if(win.isDestroyed())return;
        const {width,height}=win.getContentBounds();
        const y=id==='vim'?0:52;
        site.setBounds({x:0,y,width,height:Math.max(1,height-y)});
      };
      win.on('resize',layout);win.on('enter-full-screen',layout);
      win.on('leave-full-screen',()=>{
        if(this.session===run&&this.guard.active&&!win.isDestroyed())win.setFullScreen(true);
        layout();
      });
      win.on('minimize',()=>{if(this.session===run&&this.guard.active&&!win.isDestroyed())win.restore();});
      layout();
      site.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      site.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==endpoint.origin)event.preventDefault();});
      site.webContents.on('will-redirect',(event,url)=>{if(new URL(url).origin!==endpoint.origin)event.preventDefault();});
      site.webContents.on('before-input-event',(event,input)=>{
        if(this.guard.active&&(input.key==='F11'||input.alt&&input.key==='F4'))event.preventDefault();
      });
      site.webContents.on('render-process-gone',()=>{if(this.session===run){this.dispose();this.options.warn(tutor.title+': вікно тренажера завершилося через збій.');}});
      win.on('query-session-end',()=>{if(this.session===run){this.release();void this.flush(run).catch(()=>{});}});
      win.on('close',event=>{
        if(this.session!==run||run.closing)return;
        event.preventDefault();
        if(!this.guard.active)void this.finish().catch(error=>this.options.warn(String(error)));
      });
      win.on('closed',()=>{if(this.session===run)this.dispose();});
      const load=new AbortController();
      try{
        await Promise.race([
          Promise.all([win.loadURL(page),site.webContents.loadURL(endpoint.origin+'/'+(endpoint.token?'#'+endpoint.token:''))]),
          wait(12000,undefined,{signal:load.signal}).then(()=>{throw Error('Тренажер не завантажився вчасно.');}),
        ]);
      }finally{load.abort();}
      if(this.session!==run||win.isDestroyed())return;
      run.ready=true;
      site.webContents.send('recall:assist-context-enabled',this.options.assistContextEnabled?.()===true);
      if(mode==='daily'&&!this.options.isolated){this.schedule.offers[id]={day:kyivDayKey(new Date()),offered:true};await this.save();}
      if(this.session!==run||win.isDestroyed())return;
      if(fullscreen)win.setBounds(screen.getPrimaryDisplay().bounds);
      win.show();
      if(fullscreen){this.guard.enter(win,!!this.options.assistDisplay?.());layout();this.coverDisplays();}
      site.webContents.focus();
    }catch(error){if(this.session)this.dispose();throw error;}
    finally{this.launching=false;this.options.update();}
  }

  resume(){
    const run=this.session;
    if(!run||run.window.isDestroyed())return;
    run.window.show();run.window.focus();run.site.webContents.focus();
  }

  private isTutorSender(run:Session,event:Electron.IpcMainInvokeEvent){
    const popup=run.linuxChat?.window;
    const sender=event.sender;
    if(event.senderFrame!==sender.mainFrame)return false;
    return sender===run.site.webContents||!!popup&&!popup.isDestroyed()&&sender===popup.webContents;
  }

  private publishChatContext(chat:LinuxChat,review:boolean){
    const win=chat.window;
    if(win&&!win.isDestroyed()&&!chat.loading)win.webContents.send('recall:linux-chat-context',chat.context,review);
  }

  private async showLinuxChat(run:Session,chat:LinuxChat,review:boolean){
    if(!chat.window||chat.window.isDestroyed()){
      const work=screen.getDisplayMatching(run.window.getBounds()).workArea;
      const lesson=run.window.getBounds();
      const width=Math.min(422,work.width);
      const height=Math.min(550,work.height);
      const preferredX=lesson.x+lesson.width+8<=work.x+work.width-width
        ?lesson.x+lesson.width+8:work.x+work.width-width-12;
      const win=new BrowserWindow({width,height,show:false,frame:false,resizable:false,
        transparent:true,backgroundColor:'#00000000',alwaysOnTop:true,skipTaskbar:true,
        x:Math.max(work.x,preferredX),y:Math.max(work.y,Math.min(lesson.y+42,work.y+work.height-height)),
        webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
          preload:path.join(this.options.preloadRoot,'browser-tutor-site-preload.cjs')}});
      chat.window=win;
      win.setMenu(null);
      win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      win.webContents.on('will-navigate',event=>event.preventDefault());
      win.webContents.on('will-redirect',event=>event.preventDefault());
      win.on('close',event=>{event.preventDefault();win.hide();});
      win.on('closed',()=>{if(chat.window===win)chat.window=undefined;});
      chat.loading=win.loadURL(chat.origin+'/chat').catch(error=>{
        if(!win.isDestroyed())win.destroy();
        throw error;
      }).finally(()=>{chat.loading=undefined;});
    }
    await chat.loading;
    const win=chat.window;
    if(this.session!==run||!win||win.isDestroyed())return;
    win.show();
    win.setAlwaysOnTop(true,'screen-saver');
    this.publishChatContext(chat,review);
  }

  private async flush(run:Session){
    if(!run.ready||run.site.webContents.isDestroyed())return;
    const result=await Promise.race([run.site.webContents.executeJavaScript('typeof window.recallSaveTutor === "function" ? window.recallSaveTutor() : false'),
      wait(7500,false)]);
    if(result!==true)throw Error('Збереження не підтверджено. Спробуй ще раз після завершення дії в тренажері.');
  }

  creditTest(ms:number){
    const run=this.session;
    if(!run)return;
    this.options.studyTime.add(run.tutor.id,run.timer.credit(ms));
    if(run.timer.expired)this.release();
  }

  assistStatus(){
    const run=this.session;
    if(!run?.ready||run.closing||run.window.isDestroyed())return;
    const view=run.timer.view(this.options.pauseMinutes());
    return {sessionId:run.id,activeMs:view.activeMs,working:run.window.isFocused()||!!run.terminal?.active||!!run.linuxChat?.window?.isFocused(),paused:view.pausedUntil!==undefined,timed:view.timed,course:run.tutor.title};
  }
  setAssistContextEnabled(enabled:boolean){const site=this.session?.site.webContents;if(site&&!site.isDestroyed())site.send('recall:assist-context-enabled',enabled);}
  assistHighlight(target:AssistTarget){
    const run=this.session;if(!run?.ready||run.closing||run.site.webContents.isDestroyed())return {highlighted:false,needsClarification:true,reason:'Вікно курсу недоступне.'};
    return dispatchAssistHighlight(run.site.webContents,target);
  }
  assistContents(){const contents=this.session?.site.webContents;return contents&&!contents.isDestroyed()?contents:undefined;}
  assistWindow(){const win=this.session?.window;return win&&!win.isDestroyed()?win:null;}
  assistPause(minutes=5){const run=this.session;if(!run)throw Error('Немає активної вправи.');run.timer.pause(false,minutes);return this.assistStatus();}
  assistResume(){const run=this.session;if(!run)throw Error('Немає активної вправи.');run.timer.pause(true,this.options.pauseMinutes());return this.assistStatus();}
  assistFocus(){const win=this.assistWindow();if(!win)throw Error('Вікно вправи недоступне.');if(win.isMinimized())win.restore();win.show();win.focus();}

  private pause(run:Session,resume:boolean,minutes=this.options.pauseMinutes()){
    if(!run.ready||run.closing)throw Error('Сесія ще не готова.');
    run.timer.pause(resume,minutes);
    return run.timer.view(this.options.pauseMinutes());
  }

  private async finish(){
    const run=this.session;
    if(!run||run.closing)return;
    if(!run.timer.canExit)throw Error('Вийти можна після 15 активних хвилин.');
    run.closing=true;
    try{await this.flush(run);if(this.session===run)this.dispose();
      await this.options.studyTime.checkpoint(Date.now(),true);}
    finally{run.closing=false;}
  }

  private release(){
    const win=this.session?.window;
    this.guard.leave(win&&!win.isDestroyed()?win:null);
    for(const cover of this.covers)if(!cover.isDestroyed())cover.destroy();
    this.covers=[];
    this.options.update();
  }

  coverDisplays(){
    for(const cover of this.covers)if(!cover.isDestroyed())cover.destroy();
    this.covers=[];
    if(!this.guard.active||this.options.isolated&&!this.options.testGuard)return;
    const primary=screen.getPrimaryDisplay();
    const externalDisplay=this.options.assistDisplay?.();
    for(const display of screen.getAllDisplays().filter(d=>d.id!==primary.id&&String(d.id)!==externalDisplay)){
      const cover=new BrowserWindow({...display.bounds,show:false,frame:false,skipTaskbar:true,focusable:false,alwaysOnTop:true,backgroundColor:'#102d29',
        webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
      cover.setAlwaysOnTop(true,'screen-saver');
      this.covers.push(cover);
      cover.once('ready-to-show',()=>{if(this.guard.active&&!cover.isDestroyed())cover.showInactive();});
      void cover.loadURL('recall://app/cover.html').catch(()=>{if(!cover.isDestroyed())cover.destroy();});
    }
  }

  private dispose(){
    const run=this.session;
    this.release();this.session=null;
    if(run){
      run.terminal?.close();
      run.linuxChat?.window?.destroy();
      if(!run.site.webContents.isDestroyed())run.site.webContents.close();
      if(!run.window.isDestroyed())run.window.destroy();
    }
    this.options.update();
  }

  async close(){
    this.closeInvitation();
    await this.finish().catch(()=>this.dispose());
    for(const server of this.testServers)server.kill();
  }
}
