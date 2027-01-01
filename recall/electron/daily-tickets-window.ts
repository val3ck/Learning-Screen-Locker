import {BrowserWindow,Notification,ipcMain,shell} from 'electron';
import path from 'node:path';
import {clockDue,kyivDayKey,type ClockTime} from '../src/core/calendar';
import {FocusClock} from '../src/core/learning';
import {ticketProjects,ticketTrackTitle,type TicketView,type TicketState} from '../src/core/daily-tickets';
import {ticketDifficulty} from '../src/core/difficulty';
import {recordCheck} from '../src/core/check-history';
import {TicketWorkspace} from './ticket-workspace';
import {liveSuggestions,pullForm,recheckIssue,refreshLive,takeLive,verifyFork} from './ticket-github';
import type {Store} from './store';
import type {StudyTimeLog} from './study-time';
import type {ExerciseContext} from '../src/core/study-assist';

const file='modules/tickets/progress.json';
const initial:TicketState={version:1,series:[ticketProjects[0].id],results:{},assisted:[],elapsed:0,extended:false};
function valid(value:unknown):value is TicketState {
  const state=value as TicketState;
  return !!state&&state.version===1&&Array.isArray(state.series)&&state.series.length>0&&
    state.series.every(id=>ticketProjects.some(p=>p.id===id))&&!!state.results&&typeof state.results==='object'&&
    Array.isArray(state.assisted)&&Number.isFinite(state.elapsed)&&state.elapsed>=0&&typeof state.extended==='boolean'&&
    (!state.active||ticketProjects.some(p=>p.id===state.active?.project&&p.tickets.some(t=>t.id===state.active?.ticket)))&&
    (!state.live||ticketProjects.some(p=>p.repo===state.live?.repo)&&Number.isSafeInteger(state.live.number)&&
      state.live.number>0&&/^[a-f\d]{40}$/.test(state.live.revision));
}

export class DailyTicketsWindow {
  private win?:BrowserWindow;
  private readonly workspace:TicketWorkspace;
  private state=structuredClone(initial);
  private clock=new FocusClock();
  private working=false;
  private lastSave=0;
  private invitation?:Notification;
  private asking=false;
  private assistPauseUntil=0;

  constructor(private options:{
    store:Store;studyTime:StudyTimeLog;preloadRoot:string;enabled:()=>boolean;motion:()=>boolean;
    minutes:()=>number|null;start:()=>ClockTime|null;canInvite:()=>boolean;
    updated:()=>void;chat:(value:unknown)=>Promise<unknown>;preferences:(value?:unknown)=>Promise<unknown>;assistContext?:(context:ExerciseContext)=>void;assistContextEnabled?:()=>boolean;
  }){
    this.workspace=new TicketWorkspace(path.join(options.store.root,'ticket-workspaces'));
  }

  get difficulty(){return ticketDifficulty(this.state);}
  get progress(){
    return {done:ticketProjects.flatMap(p=>p.tickets).filter(t=>this.state.results[t.id]?.report.passed).length,
      total:ticketProjects.reduce((sum,p)=>sum+p.tickets.length,0)};
  }
  get highlights(){return ticketProjects.flatMap(p=>p.tickets).filter(t=>this.state.results[t.id]?.report.passed).map(t=>t.title).slice(-3);}
  assistStatus(){
    const win=this.win,active=this.state.active;
    if(!win||win.isDestroyed()||!active)return;
    return {course:'Daily Tickets',sessionId:'ticket-'+active.project+'-'+active.ticket,active:true,activeMs:this.state.elapsed,paused:Date.now()<this.assistPauseUntil,timed:false,ticketId:active.ticket};
  }
  assistWindow(){return this.win&&!this.win.isDestroyed()?this.win:null;}
  setAssistContextEnabled(enabled:boolean){const win=this.win;if(win&&!win.isDestroyed())win.webContents.send('recall:assist-context-enabled',enabled);}
  assistPause(minutes=5){if(!this.assistStatus())throw Error('Немає активного тікета.');this.assistPauseUntil=Date.now()+minutes*60_000;this.clock.reset();return this.assistStatus();}
  assistResume(){if(!this.assistStatus())throw Error('Немає активного тікета.');this.assistPauseUntil=0;this.clock.reset();return this.assistStatus();}
  assistFocus(){const win=this.assistWindow();if(!win)throw Error('Вікно тікета недоступне.');if(win.isMinimized())win.restore();win.show();win.focus();}
  private project(){return ticketProjects.find(p=>p.id===this.state.series.at(-1))!;}
  private current(){
    const project=this.project();
    return {project,ticket:project.tickets.find(t=>t.id===this.state.active?.ticket)};
  }

  async init(){
    this.state=await this.options.store.read(file,this.state,valid);
    ipcMain.handle('recall:daily-tickets',async(event,action:unknown,value:unknown)=>{
      if(event.sender!==this.win?.webContents||event.senderFrame!==event.sender.mainFrame||!this.options.enabled())
        throw Error('Відкрий щоденні тікети в Recall.');
      if(action==='assist-context'&&!this.options.assistContextEnabled?.())return {saved:false};
      if(action==='motion')return {enabled:this.options.motion()};
      if(action==='view') return this.view();
      if(action==='assist-context'){
        const c=value as any,{project,ticket}=this.current();if(!c||typeof c!=='object'||!ticket||typeof c.lessonId!=='string'||c.lessonId!==project.id||typeof c.taskId!=='string'||c.taskId!==ticket.id||
          typeof c.scope!=='string'||c.scope.length>220||typeof c.prompt!=='string'||c.prompt.length>6000||typeof c.answer!=='string'||c.answer.length>12000)throw Error('Некоректний контекст тікета.');
        this.options.assistContext?.({course:'Daily Tickets',lessonId:project.id,lessonTitle:ticket.title,taskId:ticket.id,scope:c.scope,prompt:c.prompt,answer:c.answer,previousAttempts:Array.isArray(c.previousAttempts)?c.previousAttempts.slice(-5):[]});return {saved:true};
      }
      if(action==='preferences')return this.options.preferences(value);
      if(action==='live-search'){
        const project=this.project();
        if(!this.eligible(project))throw Error('Спочатку підтвердь самостійне виправлення власним тестом.');
        return liveSuggestions(project);
      }
      if(action==='chat'){
        if(this.asking)throw Error('Дочекайся відповіді Luna.');
        this.asking=true;
        const {ticket}=this.current();
        try{
          const reply=await this.options.chat(value) as {assisted?:boolean};
          if(ticket&&reply.assisted===true&&!this.state.assisted.includes(ticket.id)){
            this.state.assisted.push(ticket.id);
            await this.save();
          }
          return reply;
        }finally{this.asking=false;}
      }
      if(this.working)throw Error('Дочекайся завершення поточної дії.');
      this.working=true;
      try{await this.change(action,value);return await this.view();}
      finally{this.working=false;}
    });
  }

  private save(){
    this.lastSave=Date.now();
    return this.options.store.write(file,structuredClone(this.state));
  }
  private async view():Promise<TicketView>{
    const {project,ticket}=this.current();
    const folder=ticket?this.workspace.folder(project,ticket):undefined;
    return {projects:ticketProjects,state:structuredClone(this.state),minutes:this.options.minutes(),folder,
      branch:folder?await this.workspace.branch(folder).catch(()=>undefined):undefined,busy:this.working};
  }
  private async change(action:unknown,value:unknown){
    const {project,ticket}=this.current();
    if(action==='take'){
      const next=project.tickets.find(t=>!this.state.results[t.id]?.report.passed);
      if(!next||next.id!==value||ticket&&ticket.id!==next.id&&!this.state.results[ticket.id]?.report.passed)
        throw Error('Спочатку заверши поточний тікет.');
      await this.workspace.prepare(project,next);
      this.state.active={project:project.id,ticket:next.id};
      this.options.assistContext?.({course:'Daily Tickets',lessonId:project.id,lessonTitle:next.title,taskId:next.id,scope:'ticket:'+project.id+':'+next.id,
        prompt:next.description,answer:'',previousAttempts:[]});
    }else if(action==='folder'&&ticket){
      await this.openFolder(this.workspace.folder(project,ticket));
      return;
    }else if(action==='project-folder'){
      await this.openFolder(this.workspace.folder(project));
      return;
    }else if(action==='check'&&ticket){
      const previous=this.state.results[ticket.id];
      const earlier=ticket.historical?[]:project.tickets.slice(0,project.tickets.indexOf(ticket)).filter(t=>!t.historical);
      const report=await this.workspace.check(project,ticket,earlier);
      const at=new Date().toISOString();
      const history=recordCheck(previous?.report,report.passed,at);
      // A failed recheck counts as practice but must not undo a completed ticket.
      this.state.results[ticket.id]=previous?.report.passed&&!report.passed
        ? {...previous,report:{...previous.report,history}}
        : {report:{...report,history},assisted:this.state.assisted.includes(ticket.id),at};
      const failed=report.rows.find(row=>!row.ok);
      this.options.assistContext?.({course:'Daily Tickets',lessonId:project.id,lessonTitle:ticket.title,taskId:ticket.id,scope:'ticket:'+project.id+':'+ticket.id,
        prompt:ticket.description,answer:report.rows.map(row=>`${row.label}: ${row.detail}`).join('\n').slice(0,12000),
        previousAttempts:previous?[{at:new Date().toISOString(),status:previous.report.passed?'passed':'failed',summary:previous.report.rows.map(row=>`${row.label}: ${row.ok?'ok':'failed'}`).join('; ').slice(0,500)}]:[],
        checkResult:{passed:report.passed,summary:report.passed?'Ticket tests passed.':failed?.detail||'One or more ticket checks failed.',problem:failed?.label}});
    }else if(action==='next-series'){
      if(project.tickets.some(t=>!this.state.results[t.id]?.report.passed))throw Error('У цій серії ще є тікети.');
      const remaining=ticketProjects.filter(p=>!this.state.series.includes(p.id));
      if(!remaining.length)throw Error('Ти завершив усі серії пілота.');
      this.state.series.push(remaining[Math.floor(Math.random()*remaining.length)].id);
      this.state.active=undefined;
    }else if(action==='continue')this.state.extended=true;
    else if(action==='stop'){
      await this.save();
      this.win?.hide();
      return;
    }else if(action==='live-take'&&typeof value==='number'&&Number.isSafeInteger(value)&&value>0){
      if(!this.eligible(project))throw Error('Спочатку підтвердь самостійне виправлення власним тестом.');
      const live=await takeLive(project,value);
      await this.workspace.prepareLive(project,live.revision,live.number);
      this.state.live=live;
    }else if(action==='live-refresh'&&this.state.live){
      if(value!==undefined&&!(typeof value==='number'&&Number.isSafeInteger(value)&&value>0))throw Error('Вкажи номер PR.');
      this.state.live=await refreshLive(this.state.live,value as number|undefined);
    }else if(action==='live-folder'&&this.state.live){
      const live=this.state.live,source=ticketProjects.find(p=>p.repo===live.repo)!;
      await this.openFolder(this.workspace.liveFolder(source,live.number));
      return;
    }else if(action==='live-check'&&this.state.live){
      const live=this.state.live,source=ticketProjects.find(p=>p.repo===live.repo)!;
      const result=await this.workspace.checkLive(source,live.revision,live.number);
      const history=recordCheck(live.report,result.report.passed,new Date().toISOString());
      this.state.live={...live,report:{...result.report,history},verifiedCommit:result.report.passed?result.head:undefined};
    }else if(action==='live-pr'&&this.state.live&&typeof value==='string'){
      const live=this.state.live,source=ticketProjects.find(p=>p.repo===live.repo)!;
      const folder=this.workspace.liveFolder(source,live.number);
      const {status}=await recheckIssue(live.repo,live.number);
      if(status!=='available')throw Error('Задача вже зайнята або закрита. Твої зміни збережені у робочій папці.');
      await verifyFork(value,live.repo);
      const branch=await this.workspace.branch(folder),head=await this.workspace.head(folder);
      if(branch!=='issue-'+live.number||head===live.revision)throw Error('Зроби коміт із виправленням у гілці issue-'+live.number+'.');
      if(live.verifiedCommit!==head)throw Error('Перевір поточний коміт кнопкою «Перевірити локально».');
      if(await this.workspace.remoteBranch(folder,value,branch)!==head)throw Error('Спочатку відправ цей коміт у свою копію репозиторію.');
      await shell.openExternal(pullForm(live,value,branch));
      return;
    }else if(action==='source'&&value==='project')return shell.openExternal('https://github.com/'+project.repo);
    else if(action==='source'&&value==='issue'&&ticket?.historical){
      const num=ticket.historical.issue;
      return shell.openExternal(`https://github.com/${project.repo}/${num===ticket.historical.pull?'pull':'issues'}/${num}`);
    }else if(action==='source'&&value==='solution'&&ticket?.historical&&this.state.results[ticket.id]?.report.passed)
      return shell.openExternal(`https://github.com/${project.repo}/pull/${ticket.historical.pull}/files`);
    else if(action==='source'&&value==='live'&&this.state.live)
      return shell.openExternal(`https://github.com/${this.state.live.repo}/issues/${this.state.live.number}`);
    else throw Error('Ця дія зараз недоступна.');
    await this.save();
    this.options.updated();
  }
  private eligible(project:ReturnType<DailyTicketsWindow['project']>){
    return project.tickets.some(t=>{const result=this.state.results[t.id];return result?.report.passed&&!result.assisted;});
  }
  private async openFolder(folder:string) {
    const error=await shell.openPath(folder);
    if(error)throw Error(error);
  }
  async open(){
    if(!this.options.enabled())throw Error('Увімкни щоденні тікети в налаштуваннях.');
    const today=kyivDayKey(new Date());
    if(this.state.day!==today){this.state.day=today;this.state.elapsed=0;this.state.extended=false;this.clock.reset();}
    this.state.invitation=today;
    this.invitation?.close();
    await this.save();
    if(this.win&&!this.win.isDestroyed()){
      if(this.win.isMinimized())this.win.restore();
      this.win.show();this.win.focus();return;
    }
    const win=new BrowserWindow({title:ticketTrackTitle+' · Recall',width:1100,height:820,minWidth:390,minHeight:460,
      backgroundColor:'#f4f7f3',autoHideMenuBar:true,show:false,
      webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,preload:path.join(this.options.preloadRoot,'daily-tickets-preload.cjs')}});
    this.win=win;
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    win.webContents.on('will-redirect',event=>event.preventDefault());
    win.on('closed',()=>{
      if(this.win!==win)return;
      this.win=undefined;
      this.clock.reset();
      void this.save().catch(()=>{});
      void this.options.studyTime.checkpoint(Date.now(),true).catch(()=>{});
    });
    try{await win.loadURL(new URL('daily-tickets.html',process.env.RECALL_DEV_URL||'recall://app/').href);if(!win.isDestroyed()){win.webContents.send('recall:assist-context-enabled',this.options.assistContextEnabled?.()===true);win.show();}}
    catch(error){if(!win.isDestroyed())win.destroy();throw error;}
  }
  tick(now:Date,active:boolean){
    const today=kyivDayKey(now),start=this.options.start();
    const minuteLimit=this.options.minutes();
    if(this.assistPauseUntil&&now.getTime()>=this.assistPauseUntil){this.assistPauseUntil=0;this.clock.reset();}
    const studying=active&&now.getTime()>=this.assistPauseUntil&&!!this.win?.isVisible()&&!!this.state.active&&
      (minuteLimit===null||this.state.extended||this.state.elapsed<minuteLimit*60_000);
    const elapsed=this.clock.sample(performance.now(),studying);
    if(elapsed){
      this.state.elapsed+=elapsed;
      this.options.studyTime.add('tickets',elapsed);
      this.win?.webContents.send('recall:ticket-clock',this.state.elapsed);
    }
    if(elapsed&&now.getTime()-this.lastSave>10_000)void this.save().catch(()=>{});
    if(active&&this.options.canInvite()&&start&&clockDue(now,start)&&this.state.invitation!==today&&!this.win?.isVisible()){
      this.state.invitation=today;
      void this.save().catch(()=>{});
      const icon=new Notification({title:ticketTrackTitle,body:this.state.active?'Повернись до тікета в роботі.':'Відкрий наступну задачу.',silent:false});
      this.invitation=icon;
      icon.once('click',()=>void this.open().catch(()=>{}));
      icon.show();
    }
  }
  settingChanged(){this.invitation?.close();if(!this.options.enabled())this.win?.close();}
  close(){this.invitation?.close();this.win?.destroy();}
}
