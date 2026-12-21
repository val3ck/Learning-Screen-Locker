import {DesktopStudyAssist} from './desktop-study-assist';
import {desktopCapturer,nativeImage,ipcMain, type WebContents, type NativeImage} from 'electron';
import {GeminiConnection} from './gemini-connection';
import {liveReserve,tutorRules,type VisionRoute,FrameClock,livePrompt,sameDraft,type LiveContext,type LiveEvent} from '../src/core/live-help';
import {createHash} from 'node:crypto';

export type LiveOwner={contents:WebContents;session:string;paused:boolean;course:string};
type Access={redraw:()=>void;source:(node:boolean)=>{id:string;name:string}|null;owner:()=>LiveOwner|undefined;config:()=>any;enabled:()=>boolean;demo:boolean};
type Run={retryAsk?:boolean;grant?:number;voicing?:boolean;skipped?:number;bytes?:number;switches?:number;source:string;routes:VisionRoute[];reserve?:boolean;abort?:AbortController;owner:LiveOwner;conn?:GeminiConnection;ready:boolean;mic:boolean;sound:boolean;clock:FrameClock;
  frame?:Promise<void>;hash?:string;pending?:LiveContext;ctx?:LiveContext;question?:string;
  expire?:ReturnType<typeof setTimeout>;frames:number;tokens:number;paused:boolean;retry:number;generation:number};
export class LiveHost{
  private run?:Run;
  private pointer=new DesktopStudyAssist();
  private async windows(){
    const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:0,height:0}});
    return sources.filter(w=>w.name&&w.name!=='Recall AI Helper pointer').map(w=>({id:w.id,name:w.name.slice(0,110)}));
  }
  private point(s:Run,quote:string|undefined,text:string){
    if(s.source==='lesson'||!quote||quote.length>100)return;
    void this.pointer.trackLive(s.source,quote,text,()=>this.valid(s),()=>{
      this.notify(s,{type:'status',text:text+' · Покажи фрагмент ще раз або опиши словами.'});
    });
  }
  constructor(private access:Access){
    ipcMain.handle('recall:live',async(e,op:string,input:any)=>{
      if(e.senderFrame!==e.sender.mainFrame)return false;
      const owner=access.owner();
      const run=this.run;
      if(run&&e.sender===run.owner.contents&&op==='stop'){this.stop();return true}
      if(!owner||owner.contents!==e.sender||owner.paused||!access.enabled())return false;
      if(op==='refreshEnglish'&&run&&owner.course==='English'){access.redraw();return true}
      if(op==='available')return true;
      if(op==='sources')return {course:owner.course,current:access.source(owner.course==='Node.js')?.id,
        windows:await this.windows()};
      if(op==='start'){
        const source=String(input?.source??'');
        if(source!=='lesson'&&(!source.startsWith('window:')||!(await this.windows()).some(w=>w.id===source)))return false;
        if(access.owner()?.contents!==e.sender)return false;
        if(run)this.stop();
        const s:Run={source,routes:access.demo?[]:liveReserve(access.config(),Array.isArray(input?.allowed)?input.allowed:[]),owner,ready:false,mic:false,sound:false,clock:new FrameClock(),frames:0,tokens:0,paused:false,retry:0,generation:0};
        this.run=s;
        this.connect(s);
        return true;
      }
      if(!run||!this.valid(run))return false;
      if(run.reserve&&['sound','mic','audio','speak','frame','speechFrame'].includes(op))return false;
      if(op==='sound'){run.sound=input===true;return true}
      if(op==='grant'){if(!run.ready||run.reserve)return false;run.grant=Date.now()+8000;return true}
      if(op==='mic'){
        run.mic=input===true;run.grant=undefined;
        if(!run.mic&&run.voicing){run.conn?.activity(false);run.voicing=false}
        return true
      }
      if(op==='context'&&this.context(input)){
        if(run.ctx&&run.ctx.scope!==input.scope){this.stop('Вправа змінилася. Увімкни Live для нової вправи.');return false}
        if(run.source==='lesson'&&run.pending&&!sameDraft(run.pending,input)){this.cancel(run);run.conn?.close();run.ready=false;if(!run.reserve)this.connect(run);else run.ready=true}
        run.ctx=input;return true;
      }
      if(!run.ready)return false;
      if(op==='frame'){await this.frame(run,false);return true}
      if(op==='end'&&run.pending&&run.voicing){run.voicing=false;run.conn?.activity(false);return true}
      if(op==='audio'&&run.mic&&input instanceof Uint8Array&&input.length<=32768&&run.pending){
        if(!run.voicing)return false;
        run.bytes=(run.bytes??0)+input.length;return run.conn?.audio(input)??false;
      }
      if((op==='ask'||op==='speak')&&this.context(input?.context)){
        if(run.pending||op==='speak'&&!run.mic)return false;
        const question=typeof input.text==='string'?input.text.trim().slice(0,1600):'';
        if(op==='ask'&&!question)return false;
        const ctx:LiveContext=run.source==='lesson'?input.context:{key:'',task:'External application',scope:input.context.scope,answer:''};
        this.pointer.clearLive();
        run.ctx=input.context;run.pending=ctx;run.question=question;
        this.notify(run,{type:'busy',text:'Аналізую запитання…'});
        run.expire=setTimeout(()=>{if(this.run===run&&run.pending===ctx)this.stop('Час очікування вичерпано. Запусти Live ще раз.')},65000);
        if(run.reserve){void this.askReserve(run,ctx,question);return true}
        await this.frame(run,true);
        if(!this.valid(run)||run.pending!==ctx)return false;
        if(op==='ask')run.conn?.text(livePrompt(ctx,question));else if(run.mic)run.voicing=run.conn?.activity(true);else{this.cancel(run);this.notify(run,{type:'ready',text:'Мікрофон вимкнено',provider:'Gemini Live'});return false}
        return true;
      }
      if(op==='speechFrame'&&run.mic&&run.pending){if(run.source==='lesson'&&this.context(input)&&sameDraft(run.pending,input)){run.pending.xy=input.xy;run.pending.point=input.point??run.pending.point}await this.frame(run,true);return true}
      return false;
    });
    setInterval(()=>this.tick(),400).unref();
  }
  private context(c:any):c is LiveContext{
    return c&&['key','scope','answer','task'].every(k=>typeof c[k]==='string'&&c[k].length<=20000)
      &&(!c.point||typeof c.point.word==='string'&&Number.isSafeInteger(c.point.offset));
  }
  matches(key:string,answer:string){const s=this.run;return !!s&&this.valid(s)&&s.source==='lesson'&&s.ctx?.key===key&&s.ctx.answer===answer}
  get active(){return !!this.run}
  permits(w:WebContents){
    const run=this.run;
    if(!run||run.owner.contents!==w||!this.valid(run)||!run.ready||!run.grant||Date.now()>run.grant)return false;
    run.grant=undefined;return true;
  }
  private valid(s:Run){
    const o=this.access.owner();
    return this.run===s&&!s.paused&&!s.owner.contents.isDestroyed()&&this.access.enabled()&&
      o?.contents===s.owner.contents&&o.session===s.owner.session&&!o.paused;
  }
  private notify(s:Run,msg:LiveEvent){
    if(this.run===s&&!s.owner.contents.isDestroyed())s.owner.contents.send('recall:live-event',msg);
  }
  private cancel(s:Run){s.retryAsk=false;s.voicing=false;s.abort?.abort();clearTimeout(s.expire);s.pending=undefined;s.question=''}
  stop(text='Live вимкнено'){
    const s=this.run;if(!s)return;
    this.notify(s,{type:'stop',text});
    this.pointer.reset();this.run=undefined;this.cancel(s);s.conn?.close();
    console.info('[Live]',s.owner.course,'frames',s.frames,'duplicates',s.skipped??0,'audio seconds',(s.bytes??0)/32000,'switches',s.switches??0,'reported tokens',s.tokens);
  }
  pauseNow(){this.tick()}
  private tick(){
    const s=this.run;if(!s)return;
    const owner=this.access.owner();
    if(!owner||owner.session!==s.owner.session||owner.contents!==s.owner.contents||owner.contents.isDestroyed()||!this.access.enabled()){this.stop();return}
    if(owner.paused&&!s.paused){
      this.pointer.reset();s.mic=false;s.grant=undefined;s.paused=true;s.ready=false;s.conn?.close();this.cancel(s);this.notify(s,{type:'pause',text:'Перерва'});return
    }
    if(!owner.paused&&s.paused&&owner.contents.isFocused()){
      if(s.reserve){s.paused=false;this.fallback(s);return}
      s.paused=false;s.hash=undefined;s.clock=new FrameClock();this.connect(s);
    }
  }
  private connect(s:Run,resume?:string){
    const key=this.access.demo?(process.env.RECALL_LIVE_TEST==='1'?process.env.GEMINI_API_KEY:''):this.access.config().keys?.gemini;
    if(!key){this.stop('Додай ключ Gemini в налаштуваннях ШІ.');return}
    const generation=++s.generation;
    s.conn=new GeminiConnection(key,(type,value)=>{
      if(!this.valid(s)||generation!==s.generation)return;
      switch(type){
        case 'ready': {
          s.ready=true;
          const pending=s.pending;
          if(s.retryAsk&&pending&&s.question){
            s.retryAsk=false;
            void this.frame(s,true).then(()=>{
              if(this.valid(s)&&s.generation===generation&&s.pending===pending&&s.question)s.conn?.text(livePrompt(pending,s.question));
            });
          }else this.notify(s,{type:'ready',provider:'Gemini Live',text:'Готовий до запитання'});
          break;
        }
        case 'usage':s.tokens+=Number(value.totalTokenCount)||0;break;
        case 'failed':{
          s.ready=false;
          if(value.reason==='quota'){this.fallback(s);return}
          if(value.reason==='network'&&s.retry++<1){
            s.retryAsk=!!(s.pending&&s.question&&!s.voicing);
            if(!s.retryAsk)this.cancel(s);
            this.notify(s,{type:'status',text:'Відновлюю Live…'});
            setTimeout(()=>{if(this.valid(s)&&generation===s.generation)this.connect(s,s.retryAsk?undefined:value.handle)},1400);
            return;
          }
          this.stop(value.reason==='quota'?'Квота Live вичерпана':value.reason==='key'?'Перевір ключ Gemini':value.reason==='format'?'Gemini відхилив формат Live':'З’єднання Live перервано');break;
        }
        case 'audio':if(s.sound&&s.pending)this.notify(s,{type:'audio',audio:value});break;
        case 'question':if(s.pending){s.question=value;this.notify(s,{type:'question',text:value})}break;
        case 'answer':{
          const context=s.pending,question=s.question;
          if(!context)return;
          this.cancel(s);
          const text=String(value||'Не вдалося прочитати відповідь. Уточни місце.').slice(0,1000);
          const quote=text.match(/["“«「](.{1,90}?)["”»」]/u)?.[1];
          this.point(s,quote,text);this.notify(s,{type:'answer',context,text,quote,question});
          break;
        }
      }
    },resume);
  }
  private fallback(s:Run){
    const route=s.routes[0];
    if(!route){this.stop('Квота вичерпана. Доступного резерву немає. Чат Luna залишається доступним.');return}
    s.switches=(s.switches??0)+1;s.conn?.close();s.conn=undefined;s.reserve=true;s.ready=true;s.mic=s.sound=false;
    this.notify(s,{type:'micOff',provider:route.id,text:'Кадри та текст · '+route.id});
    const ctx=s.pending;
    if(ctx&&s.question)void this.askReserve(s,ctx,s.question);
    else{this.cancel(s);this.notify(s,{type:'status',text:'Продовжуй текстом · '+route.id})}
  }
  private async askReserve(s:Run,ctx:LiveContext,text:string){
    const route=s.routes[0];if(!route)return;
    const valid=()=>this.valid(s)&&s.pending===ctx&&s.routes[0]===route;
    const image=await this.capture(s).catch(()=>undefined);
    if(!valid())return;
    if(!image||image.isEmpty()){this.stop('Вікно недоступне.');return}
    const data=(image.getSize().width>1280?image.resize({width:1280}):image).toJPEG(78);
    s.abort=new AbortController();
    try{
      const config=this.access.config();
      if(!liveReserve(config,[route.id]).some(r=>r.model===route.model))throw Error();
      const r=await fetch(route.url,{method:'POST',redirect:'error',signal:AbortSignal.any([s.abort.signal,AbortSignal.timeout(22000)]),
        headers:{Authorization:'Bearer '+config.keys[route.id],'Content-Type':'application/json'},
        body:JSON.stringify({model:route.model,...(route.id==='openrouter'?{provider:{max_price:{prompt:0,completion:0,image:0,request:0}}}:{}),
          messages:[{role:'system',content:tutorRules},{role:'user',content:[{type:'text',text:livePrompt(ctx,text)},
            {type:'image_url',image_url:{url:'data:image/jpeg;base64,'+data.toString('base64')}}]}]})});
      if(!r.ok)throw Error();
      const body=await r.json() as any;
      const answer=body.choices?.[0]?.message?.content;
      if(typeof answer!=='string'||!answer.trim())throw Error();
      if(valid()){
        s.frames++;s.tokens+=Number(body.usage?.total_tokens)||0;
        this.cancel(s);this.point(s,answer.match(/[“«\x22](.{1,90}?)[”»\x22]/u)?.[1],answer);
        this.notify(s,{type:'answer',question:text,text:answer.slice(0,900),context:ctx,quote:answer.match(/["“«](.{1,90}?)["”»]/u)?.[1]});
      }
    }catch{if(valid()){s.routes.shift();this.fallback(s)}}
  }
  private async capture(s:Run):Promise<NativeImage|undefined>{
    if(s.source==='lesson'){
      const hidden=await s.owner.contents.executeJavaScript("Array.from(document.querySelectorAll('input[type=password]')).some(el=>el.getClientRects().length)");
      if(hidden||!this.valid(s))return;
      return s.owner.contents.capturePage();
    }
    const list=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:1280,height:800}});
    const win=list.find(w=>w.id===s.source);
    if(!win||win.thumbnail.isEmpty())throw Error('Window missing');
    return win.thumbnail;
  }
  private async frame(s:Run,active:boolean){
    if(s.frame){await s.frame;if(!active)return}
    if(!this.valid(s)||!s.ready||s.frame)return;
    const gen=s.generation;
    s.frame=(async()=>{
      const wait=1000-(Date.now()-s.clock.sent);
      if(active&&wait>0)await new Promise(r=>setTimeout(r,wait));
      if(!this.valid(s)||gen!==s.generation||!s.clock.due(Date.now(),active))return;
      const image=await this.capture(s);
      if(!this.valid(s)||gen!==s.generation||!image||image.isEmpty())return;
      const resized=image.getSize().width>1280?image.resize({width:1280}):image;
      const pos=active&&s.source==='lesson'?s.pending?.xy:undefined;
      let frame=resized;
      if(Array.isArray(pos)&&pos.length===2&&pos.every(v=>Number.isFinite(v)&&v>=0&&v<=100)){
        const {width,height}=resized.getSize(),bits=resized.toBitmap();
        const cx=Math.round(width*pos[0]/100),cy=Math.round(height*pos[1]/100);
        if(bits.length===width*height*4){
          for(let y=Math.max(0,cy-12);y<Math.min(height,cy+13);y++)
            for(let x=Math.max(0,cx-12);x<Math.min(width,cx+13);x++){
              const d=Math.hypot(x-cx,y-cy);
              if(d>=9&&d<12)bits.writeUInt32LE(0xff7733cc,4*(y*width+x));
            }
          frame=nativeImage.createFromBitmap(bits,{width,height});
        }
      }
      const data=frame.toJPEG(78);
      const hash=createHash('sha256').update(data).digest('hex');
      if(!s.clock.accept(Date.now(),active,s.hash!==hash)){s.skipped=(s.skipped??0)+1;return}
      if(s.conn?.image(data)){s.hash=hash;s.frames++}
    })().catch(()=>{if(this.valid(s))this.stop('Вікно недоступне. Вибери його ще раз.')}).finally(()=>{s.frame=undefined});
    await s.frame;
  }
}
