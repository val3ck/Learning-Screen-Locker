import {chatIdentity,paintChatIdentity,lunaSendKey} from '../../../../shared/luna-chat';
import {LUNA_MAX,lunaQuestion,type LunaOptions} from '../../../../shared/luna-chat';
import {localLunaPreferences,lunaControls,showLunaBtw} from '../../luna-controls';
import {chatMarkup} from '../../chat-markup';
import {LUNA_INPUT_LIMIT, type LunaMessage} from './dialogue';
import type {EnglishView} from './types';
import '../../sql-chat.css';
import {selectedText,type LessonSelection} from './translator-view';
import {LessonPointer,selectedAnchor,selectionKey,selectionRect} from './luna-pointer';
import './luna-selection.css';

export type LunaExcerpt={selection:string;selectionContext:string;selectionHelp:boolean};
type TutorReply={text:string;model?:string;local?:boolean;point?:{quote:string}};
type ShownMessage=LunaMessage&{model?:string;local?:boolean;quote?:string;quick?:boolean};
const selectionQuestion='Що означає виділений фрагмент у цьому контексті та як він має звучати англійською?';

export class EnglishLunaChat {
  private widget: HTMLDivElement;
  private select: HTMLSelectElement;
  private input: HTMLTextAreaElement;
  private scope = '';
  private area = '';
  private autoKey = '';
  private pending = false;
  private selected?:LessonSelection;
  private panel:HTMLElement;
  private launcher:HTMLButtonElement;
  private quick=document.createElement('button');
  private quickAnchor?:{selected:LessonSelection;left:number;top:number};
  private pointer=new LessonPointer();
  private events=new AbortController();
  private prefs=localLunaPreferences('english');
  private side=new Map<string,{question:string;answer:string;model?:string;name?:string}>();
  private models=new Map<string,string>();
  private disposed = false;
  private conversations = new Map<string, ShownMessage[]>();

  constructor(private root:HTMLElement, private ask:(area:string,key:string,question:string,options:LunaOptions,excerpt?:LunaExcerpt)=>Promise<TutorReply>,private modelForArea:(area:string)=>string|undefined) {
    this.widget=document.createElement('div');
    this.widget.className='sql-chat-widget en-luna-widget chat-themed';
    this.widget.hidden=true;
    this.widget.innerHTML=`<button type="button" class="sql-chat-launcher" aria-expanded="false" aria-controls="en-luna-panel">AI</button>
      <section class="sql-chat" id="en-luna-panel" aria-labelledby="en-luna-title" hidden>
        <header class="sql-chat-header en-luna-header">
          <div class="en-luna-header-row"><h2 id="en-luna-title"><b data-chat-name>AI</b> <span>Task help</span></h2><button type="button" class="en-luna-expand" hidden>Full chat</button><button type="button" class="sql-chat-close" aria-label="Close chat">×</button></div>
          <div class="en-luna-quote" hidden><span></span><button type="button" aria-label="Remove selected text">×</button></div>
          <label for="en-luna-target">Which task?</label><select id="en-luna-target" aria-describedby="en-luna-context"></select>
          <p class="sql-chat-note en-luna-context" id="en-luna-context"></p>
        </header>
        <div class="sql-chat-content">
          <div class="sql-chat-messages" role="log" aria-label="Task help" hidden></div>
          <div class="luna-btw" role="status" hidden></div>
          <form><label for="en-luna-question">Your question</label><textarea id="en-luna-question" rows="2" maxlength="${LUNA_INPUT_LIMIT}" placeholder="What should I clarify in my answer?"></textarea>
            <div class="sql-chat-actions"><p class="sql-chat-status" role="status"></p><button type="submit" class="button primary" title="Ctrl + Enter — send · Enter — new line" aria-keyshortcuts="Control+Enter">Ask</button></div></form>
        </div>
      </section>`;
    this.select=this.widget.querySelector('select')!;
    this.input=this.widget.querySelector('textarea')!;
    this.launcher=this.widget.querySelector<HTMLButtonElement>('.sql-chat-launcher')!;
    this.panel=this.widget.querySelector<HTMLElement>('#en-luna-panel')!;
    this.launcher.addEventListener('click',()=>this.open(this.panel.hidden));
    this.widget.querySelector('.sql-chat-close')!.addEventListener('click',()=>this.open(false));
    this.widget.querySelector('.en-luna-expand')!.addEventListener('click',()=>{this.open(true);});
    this.widget.querySelector('.en-luna-quote button')!.addEventListener('click',()=>{this.clearAnchor();this.updateQuote();this.input.focus();});
    this.widget.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!this.panel.hidden){event.preventDefault();event.stopPropagation();this.open(false);}
    });
    this.select.addEventListener('change',()=>{this.clearAnchor();this.input.value='';this.status('');this.update();});
    const form=this.widget.querySelector('form')!;
    this.input.addEventListener('keydown',event=>{if(lunaSendKey(event,'text')){event.preventDefault();form.requestSubmit();}});
    form.before(lunaControls(this.prefs,value=>{this.prefs=localLunaPreferences('english',value);this.update();},()=>{
      if(this.pending)return;
      this.clearAnchor();this.conversations.delete(this.thread());this.side.delete(this.thread());this.models.delete(this.thread());this.input.value='';this.status('');this.update();
    },()=>{
      if(this.pending)return;
      this.input.value='/btw '+this.input.value.replace(/^\/(?:btw|бтв)\s*/iu,'');this.input.focus();
    },true));
    form.addEventListener('submit',event=>{event.preventDefault();void this.send();});
    this.quick.type='button';this.quick.className='en-luna-ask en-luna-quick';
    this.quick.textContent='Ask Luna';this.quick.hidden=true;
    this.quick.onpointerdown=event=>event.preventDefault();
    const {signal}=this.events;
    this.root.addEventListener('pointerup',this.trackSelection,{signal});
    this.root.addEventListener('keyup',event=>{
      if(event.shiftKey||event.key==='a'&&(event.ctrlKey||event.metaKey))this.trackSelection(event);
    },{signal});
    this.root.addEventListener('focusin',this.trackFocus,{signal});
    this.root.addEventListener('input',()=>{this.clearAnchor();this.updateQuote();},{signal});
    document.addEventListener('pointerdown',this.dismiss,{capture:true,signal});
    document.addEventListener('contextmenu',this.hideQuick,{capture:true,signal});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'){this.hideQuick();this.pointer.clear();}},{signal});
    window.addEventListener('scroll',()=>{
      // An unrelated scroll or a queued scroll from before the selection must not dismiss the action.
      const placed=this.quickAnchor;
      if(!placed)return;
      const anchor=selectedAnchor(placed.selected),now=anchor&&selectionRect(anchor);
      if(!now||Math.abs(now.left-placed.left)>1||Math.abs(now.top-placed.top)>1)this.hideQuick();
    },{capture:true,passive:true,signal});
    window.addEventListener('resize',this.hideQuick,{signal});
    document.body.append(this.widget,this.quick);
  }

  private open(open:boolean,excerpt=false){
    this.panel.hidden=!open;
    this.panel.toggleAttribute('data-excerpt',open&&excerpt);
    this.launcher.setAttribute('aria-expanded',String(open));
    this.hideQuick();
    if(!open)this.pointer.clear();
    this.update();
    this.input.placeholder=excerpt?'Ask a follow-up…':'What should I clarify in my answer?';
    (open?this.input:this.launcher).focus({preventScroll:true});
  }

  private clearAnchor(){
    this.hideQuick();this.pointer.clear();this.selected=undefined;
  }
  private hideQuick=()=>{this.quickAnchor=undefined;this.quick.hidden=true;this.quick.onclick=null;};
  private dismiss=(event:Event)=>{
    if(event.target===this.quick)return;
    this.hideQuick();
    if(event.target instanceof Node&&this.root.contains(event.target))this.pointer.clear();
  };
  private trackSelection=(event:PointerEvent|KeyboardEvent)=>{
    if(this.widget.hidden||this.pending||('button' in event&&event.button!==0))return;
    const target=event.target;
    if(!(target instanceof HTMLElement))return;
    const selected=selectedText(this.root,target);
    const action=selected&&this.selectionAction(selected);
    if(!selected||!action){this.clearAnchor();this.updateQuote();return;}
    const key=selectionKey(selected.target);
    if(key&&this.select.value==='auto'&&key!==this.autoKey){
      this.autoKey=key;this.update();
    }
    this.selected=!key||key===this.key()?selected:undefined;
    this.updateQuote();
    const anchor=selectedAnchor(selected),rect=anchor&&selectionRect(anchor);
    if(!rect){this.hideQuick();return;}
    this.quickAnchor={selected,left:rect.left,top:rect.top};
    this.quick.onclick=action;
    this.quick.hidden=false;
    const top=rect.top>this.quick.offsetHeight+14?rect.top-this.quick.offsetHeight-7:rect.bottom+7;
    this.quick.style.top=Math.max(6,Math.min(innerHeight-this.quick.offsetHeight-6,top))+'px';
    this.quick.style.left=Math.max(6,Math.min(innerWidth-this.quick.offsetWidth-6,rect.left+rect.width/2-this.quick.offsetWidth/2))+'px';
  };

  selectionAction=(selected:LessonSelection)=>{
    if(this.disposed||this.widget.hidden||!selected.target.closest('.en-screen')||!selected.selection.text||
       selected.selection.text.length>1200||selected.target.closest('.en-dictionary-toolbar,#en-ai-settings,.sql-ai-settings'))return;
    if(this.pending)return;
    const key=selectionKey(selected.target),scope=this.scope;
    return ()=>{
      if(this.disposed||this.widget.hidden||this.scope!==scope||!this.root.contains(selected.target))return;
      if(this.pending){this.open(true);return;}
      this.select.value=key&&[...this.select.options].some(o=>o.value===key)?key:'__block__';
      this.selected=selected;
      this.open(true,true);
      this.pointer.show(this.root,this.panel,this.key(),selected.selection.text,this.name(),selected);
      void this.send(selected);
    };
  };
  private name(){return chatIdentity(this.models.get(this.thread())??this.modelForArea(this.area)).name;}

  private trackFocus=(event:FocusEvent)=>{
    const field=event.target as HTMLElement|null;
    const key=field?.dataset.enAnswer;
    if(!key||![...this.select.options].some(option=>option.value===key))return;
    if(key!==this.autoKey&&this.select.value==='auto')this.clearAnchor();
    this.autoKey=key;
    if(this.select.value==='auto')this.update();
  };

  sync(view:EnglishView) {
    const run=view.run,attempt=view.attempt;
    const active=run?.status==='active'&&!run.endedAt&&run.payload.pauseUntil===undefined&&!view.readonly;
    const area=run?.payload.phase==='reinforcement'?'practice':run?.payload.phase==='lesson'&&attempt?view.lesson.blocks[attempt.blockIndex]?.id:'';
    this.widget.classList.toggle('is-speaking',area==='speaking');
    this.widget.hidden=!active||!area||area==='summary';
    this.clearAnchor();
    if(this.widget.hidden){this.panel.removeAttribute('data-excerpt');this.panel.hidden=true;this.launcher.setAttribute('aria-expanded','false');return;}
    const scope=(attempt?.id||run!.id)+':'+area+(area==='practice'?':'+run!.payload.practice?.id:'');
    const manual=scope===this.scope?this.select.value:'auto';
    if(scope!==this.scope){this.panel.removeAttribute('data-excerpt');this.scope=scope;this.autoKey='';this.input.value='';this.status('');}
    this.area=area;
    const options=new Map<string,string>();
    for(const field of this.root.querySelectorAll<HTMLElement>('[data-en-answer]')){
      const key=field.dataset.enAnswer!;
      const card=field.closest('.en-prompt-card, .en-reading-question');
      const prompt=card?.querySelector('h3')?.textContent;
      const label=field.id&&this.root.querySelector(`label[for="${CSS.escape(field.id)}"]`)?.textContent;
      const taskLabel=prompt||label;
      options.set(key,(taskLabel||key).trim().slice(0,92));
    }
    const selected=attempt?.lastAnswerKey;
    if(!options.has(this.autoKey))this.autoKey=typeof selected==='string'&&options.has(selected)?selected:options.keys().next().value||'';
    this.select.replaceChildren(new Option('Focused task · automatic','auto'),new Option('Whole block','__block__'),
      ...[...options].map(([key,label])=>new Option(label,key)));
    this.select.value=options.has(manual)||manual==='__block__'?manual:'auto';
    this.update();
  }

  private key(){return this.select.value==='auto'?this.autoKey||'__block__':this.select.value;}
  private thread(){return this.scope+':'+this.key();}
  private status(text:string){this.widget.querySelector('.sql-chat-status')!.textContent=text;}
  private updateQuote(){
    const box=this.panel.querySelector<HTMLElement>('.en-luna-quote')!;
    box.hidden=!this.selected;
    box.querySelector('span')!.textContent=this.selected?.selection.text??'';
    this.panel.querySelector<HTMLButtonElement>('.en-luna-expand')!.hidden=!this.panel.hasAttribute('data-excerpt');
  }
  private update(){
    this.updateQuote();
    const log=this.widget.querySelector<HTMLElement>('.sql-chat-messages')!;
    const identity=chatIdentity(this.models.get(this.thread())??this.modelForArea(this.area));
    this.widget.style.setProperty('--chat-hue',String(identity.hue));
    paintChatIdentity(this.widget.querySelector<HTMLElement>('.sql-chat-launcher')!,identity);
    paintChatIdentity(this.widget.querySelector<HTMLElement>('[data-chat-name]')!,identity);
    const excerpt=this.panel.hasAttribute('data-excerpt');
    this.widget.querySelector<HTMLButtonElement>('[type=submit]')!.textContent=excerpt?'Ask':'Ask '+identity.name;
    log.setAttribute('aria-label',identity.name+' · Task help');
    const messages=(this.conversations.get(this.thread())||[]).slice(-this.prefs.limit);
    this.widget.querySelector<HTMLButtonElement>('[data-luna-clear]')!.disabled=this.pending;
    showLunaBtw(this.widget.querySelector('.luna-btw')!,this.side.get(this.thread()));
    const lastQuestion=messages.map(m=>m.quick).lastIndexOf(true);
    const displayed=excerpt&&lastQuestion>=0?messages.slice(lastQuestion+1):messages;
    log.replaceChildren(...displayed.map(message=>{
      const row=document.createElement('div'),label=document.createElement('strong'),content=document.createElement('div');
      if(message.role==='user')row.className='sql-chat-user';
      if(message.role==='user')label.textContent='You';
      else paintChatIdentity(label,chatIdentity(message.model,message.local?'Task help':'AI'));
      content.className='sql-chat-answer';
      if(message.role==='user')content.textContent=message.text;else content.innerHTML=chatMarkup(message.text);
      row.append(label,content);
      if(message.quote){
        const reveal=document.createElement('button');
        reveal.type='button';reveal.className='en-luna-reveal';reveal.textContent='Show in lesson';
        reveal.onclick=()=>{
          const ok=this.pointer.show(this.root,this.panel,this.key(),message.quote!,identity.name,this.selected,true);
          this.status(ok?'':'The text has moved or occurs more than once. Select it again.');
        };
        row.append(reveal);
      }
      return row;
    }));
    log.hidden=!displayed.length;
    log.scrollTop=log.scrollHeight;
    const option=[...this.select.options].find(o=>o.value===this.key());
    this.widget.querySelector('.en-luna-context')!.textContent=this.area==='speaking'?'Uses the current question and speaking recap.':this.select.value==='auto'
      ?`Active: ${option?.text||'Whole block'}`
      :this.select.value==='__block__'?'Context: all tasks in this block':'Pinned to this task';
    this.widget.querySelector<HTMLButtonElement>('[type=submit]')!.disabled=this.pending;
  }

  private async send(quick?:LessonSelection) {
    const selected=quick??this.selected;
    const text=quick?selectionQuestion:this.input.value.trim();
    const excerpt=selected?{selection:selected.selection.text,selectionContext:selected.selection.context.slice(0,600),selectionHelp:!!quick}:undefined;
    if(!text||this.pending)return;
    const key=this.key(),thread=this.thread();
    const history=this.conversations.get(thread)||[];
    const parsed=lunaQuestion(text,'Share one useful English tip related to this exercise.');
    this.pending=true;
    this.status(quick?'Explaining the selection…':'Waiting for a reply…');
    this.update();
    if(quick)this.panel.querySelector<HTMLElement>('.sql-chat-messages')!.hidden=true;
    try {
      const response=await this.ask(this.area,key,text,{...this.prefs,history:parsed.btw||this.area==='speaking'?[]:history.slice(1-this.prefs.limit).map(({role,text})=>({role,text}))},excerpt);
      if(this.disposed)return;
      if(response.model&&!response.local){
        this.models.set(thread,response.model);
        if(this.models.size>40)this.models.delete(this.models.keys().next().value!);
      }
      if(parsed.btw){
        this.side.set(thread,{question:parsed.question,answer:response.text,name:response.local?'Task help':undefined,model:response.local?undefined:response.model});
        if(this.side.size>40)this.side.delete(this.side.keys().next().value!);
      }else{
        const quote=response.point?.quote||selected?.selection.text;
        const userText=quick?'«'+quick.selection.text+'»\n'+text:text;
        this.conversations.set(thread,[...history,{role:'user',text:userText,quick:!!quick},{role:'assistant',quote,text:response.text.trim().slice(0,LUNA_INPUT_LIMIT)||'Try asking about a specific part of the task.',model:response.model,local:response.local}].slice(-LUNA_MAX) as ShownMessage[]);
      }
      if(this.conversations.size>40)this.conversations.delete(this.conversations.keys().next().value!);
      if(!quick&&thread===this.thread()&&this.input.value.trim()===text)this.input.value='';
      this.status('');
      if(thread===this.thread()&&!this.panel.hidden&&!this.widget.hidden&&!parsed.btw&&this.selected===selected){
        const quote=response.point?.quote||selected?.selection.text;
        if(quote)this.pointer.show(this.root,this.panel,key,quote,this.name(),selected);
      }
    }catch(error){if(!this.disposed)this.status(String(error).replace(/^.*?Error: /,''));}
    finally{this.pending=false;if(!this.disposed)this.update();}
  }

  dispose(){this.disposed=true;this.events.abort();this.clearAnchor();this.widget.remove();this.quick.remove();}
}
