import {briefings,checkTrace} from './osint-traces';
import {openCaseDisk} from './osint-disk';
import {BrowserWindow,ipcMain,shell} from 'electron';
import {CaseSites} from './osint-sites';
import {prepareOsintQuestion} from './osint-context';
import {localClue} from '../src/osint/luna-context';
import {webById} from '../src/osint/web-index';
import type {SiteRequest} from '../src/osint/progress';
import path from 'node:path';
import {FocusClock} from '../src/core/learning';
import {lunaPracticeContext} from '../src/core/adaptive-practice';
import {osintDifficulty} from '../src/core/difficulty';
import {days} from '../src/osint/catalog';
import {fresh,validProgress,summary} from '../src/osint/progress';
import type {Store} from './store';
import type {StudyTimeLog} from './study-time';

const file='modules/osint-path/progress.json';
export const osintId='folder:osint-path';
export class OsintCourse {
  private win?:BrowserWindow;
  private sites?:CaseSites;
  private progress=fresh();
  private clock=new FocusClock();
  private reviewing:boolean|'board'=false;
  private mentorBusy=false;
  private asking=false;
  private pendingDraft?:Promise<void>;
  private writeDraft?:()=>void;
  // Keep the latest edit available across window closes. Coalesce disk writes during typing.
  private queueDraft(){
    if(!this.pendingDraft){
      this.pendingDraft=new Promise<void>((resolve,reject)=>{
        const flush=()=>{
          clearTimeout(timer);
          this.pendingDraft=undefined;
          this.writeDraft=undefined;
          this.options.store.write(file,this.progress).then(resolve,reject);
        };
        const timer=setTimeout(flush,250);
        this.writeDraft=flush;
      });
    }
    return this.pendingDraft;
  }
  constructor(private options:{
    store:Store; studyTime:StudyTimeLog; scheduled:()=>boolean; changed:()=>void;
    review:(context:string)=>Promise<string>;
    ask:(context:string)=>Promise<string>;
  }){}
  get stats(){return summary(this.progress,days,this.options.scheduled());}
  tick(active:boolean){
    this.options.studyTime.add(osintId,this.clock.sample(performance.now(),active&&!!this.win?.isFocused()));
  }
  async init(){
    this.progress=await this.options.store.read(file,fresh(),v=>validProgress(v,days));
    ipcMain.handle('recall:osint',async(event,action:unknown,value:unknown)=>{
      if(!this.win||event.sender!==this.win.webContents||event.senderFrame!==event.sender.mainFrame)throw Error('Відкрий OSINT Path у Recall.');
      if(action==='site'||action==='open-site'||action==='open-index'){
        const sites=this.sites??=new CaseSites();
        const address=await sites.address(value as SiteRequest);
        if(sites!==this.sites)throw Error('Вікно закрито.');
        if(action==='site')return address;
        return shell.openExternal(action==='open-index'?address.home:address.url);
      }
      if(action==='disk'){
        if(value===undefined)return openCaseDisk();
        const day=days.find(item=>item.id===value);
        if(!day)throw Error('Невідома справа.');
        return openCaseDisk(day);
      }
      if(action==='trace-folder'||action==='trace-terminal'||action==='trace-check'){
        const input=value as {day?:unknown;answer?:unknown};
        const day=days.find(d=>d.id===input?.day);
        if(!day)throw Error('Невідома справа.');
        if(action==='trace-check')return checkTrace(day.id,input.answer);
        return openCaseDisk(day,action==='trace-folder'?'folder':'terminal');
      }
      if(action==='load')return {progress:this.progress,review:this.reviewing,briefings};
      if(action==='save'||action==='draft'){
        if(!validProgress(value,days)||JSON.stringify(value).length>600000)throw Error('Перевір розмір нотаток.');
        this.progress=value;
        if(action==='draft')return this.queueDraft();
        if(this.pendingDraft){
          const pending=this.pendingDraft;
          this.writeDraft?.();
          await pending;
        }else await this.options.store.write(file,value);
        if(!this.win)this.options.changed();
        return;
      }
      if(action==='ask'){
        if(this.asking)throw Error('Luna ще відповідає.');
        const {json,context,question}=prepareOsintQuestion(value,lunaPracticeContext(osintDifficulty(this.progress,days)));
        this.asking=true;
        try{
          const text=await this.options.ask(json);
          if(text.trim())return {text,local:false};
        }catch{/* The investigator can keep working offline. */}
        finally{this.asking=false;}
        return {text:localClue(context,question),local:true};
      }
      if(action==='mentor'){
        const input=value as {day?:unknown;pins?:unknown;report?:unknown};
        const day=days.find(d=>d.id===input?.day);
        if(!day?.report||typeof input.report!=='string'||input.report.length>3200||!Array.isArray(input.pins))throw Error('Перевір текст висновку.');
        const pins=input.pins;
        if(pins.length>webById.size||new Set(pins).size!==pins.length||!pins.every(id=>typeof id==='string'&&webById.has(id)))
          throw Error('Перевір добірку джерел.');
        const sources=pins.map(id=>{
          const {title,url,date,body,rows}=webById.get(id)!;
          return {title,url,date,body,rows};
        });
        if(this.mentorBusy)throw Error('Перевірка триває.');
        this.mentorBusy=true;
        try{return await this.options.review(JSON.stringify({brief:day.brief,criteria:day.report.rubric,practiceFocus:lunaPracticeContext(osintDifficulty(this.progress,days)),sources,report:input.report}));}
        finally{this.mentorBusy=false;}
      }
      throw Error('Невідома дія.');
    });
  }
  async open(review:boolean|'board'=false){
    if(this.win&&!this.win.isDestroyed()){
      if(this.win.isMinimized())this.win.restore();
      this.win.webContents.send('recall:osint-review',review);
      this.win.show();this.win.focus();return;
    }
    this.reviewing=review;
    const win=this.win=new BrowserWindow({title:'OSINT Path · Recall',width:1430,height:925,minWidth:430,minHeight:540,
      backgroundColor:'#f5f5ef',autoHideMenuBar:true,show:false,
      webPreferences:{preload:path.join(__dirname,'osint-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    win.webContents.on('will-redirect',event=>event.preventDefault());
    win.on('closed',()=>{
      this.sites?.close();this.sites=undefined;
      this.writeDraft?.();
      this.win=undefined;this.clock.reset();
      void this.options.studyTime.checkpoint(Date.now(),true).catch(()=>{});
      this.options.changed();
    });
    try{
      await win.loadURL(new URL('osint.html',process.env.RECALL_DEV_URL||'recall://app/').href);
      if(!win.isDestroyed())win.show();
    }catch(e){if(!win.isDestroyed())win.destroy();throw e;}
  }
  close(){this.win?.close();}
}
