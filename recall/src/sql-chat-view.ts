import {chatIdentity,paintChatIdentity,lunaSendKey} from '../../shared/luna-chat';
import {LUNA_MAX,lunaQuestion,type LunaTurn} from '../../shared/luna-chat';
import {localLunaPreferences,lunaControls,showLunaBtw} from './luna-controls';
import {SQL_CHAT_QUESTION_LIMIT, type SQLChatReply, type SQLChatRequest, type SQLComparison} from './core/contracts';
import './sql-chat.css';
import '../../shared/tutor-luna.css';
import {chatMarkup} from './chat-markup';

type Message = {question:string}|SQLChatReply;
type Conversation = {
  sessionId:string;taskId:string;open:boolean;draft:string;pending:string;error:string;messages:Message[];
  feedback?:string;model?:string;btw?:{question:string;answer:string;model?:string};pendingBtw?:boolean;
};

export class SQLChatView {
  private prefs=localLunaPreferences('postgresql');
  private conversation:Conversation|null=null;
  private widget:HTMLDivElement|null=null;
  private update:()=>void=()=>{};

  constructor(
    private onSend:(sessionId:string,taskId:string,question:string,btw:boolean,history:LunaTurn[])=>Promise<SQLComparison|undefined>,
    private onEdit:(sessionId:string,taskId:string,edit:SQLChatReply)=>Promise<boolean>,
  ){}

  unmount(){
    this.widget?.remove();
    this.widget=null;
    this.update=()=>{};
  }

  mount(sessionId:string,taskId:string,feedback?:string,model?:string){
    if(this.conversation?.sessionId!==sessionId||this.conversation.taskId!==taskId){
      this.unmount();
      this.conversation={sessionId,taskId,open:false,draft:'',pending:'',error:'',messages:[]};
    }
    const chat=this.conversation;
    chat.feedback=feedback?.slice(0,1200);
    if(this.widget){this.update();return;}

    const widget=document.createElement('div');
    widget.className='sql-chat-widget chat-themed';
    widget.innerHTML=`<button class="sql-chat-launcher" type="button" aria-expanded="false" aria-controls="sql-chat-panel">AI</button>
      <section class="sql-chat" id="sql-chat-panel" aria-labelledby="sql-chat-title" hidden>
        <header class="sql-chat-header">
          <h2 id="sql-chat-title"><b data-chat-name>AI</b> <span>Поточна вправа</span></h2>
          <button class="sql-chat-close" type="button" aria-label="Згорнути чат">×</button>
        </header>
        <div class="sql-chat-content">
          <p class="sql-chat-note">Питання про розв’язання рахується як підказка. Luna бачить умову, схему, твій SQL і зразки результатів. Напиши «Додай цей синтаксис в умову» або уточни, який текст змінити.</p>
          <div class="sql-chat-messages" role="log" aria-label="Діалог із тренером" hidden></div>
          <div class="luna-btw" role="status" hidden></div>
          <form>
            <div class="sql-edit-actions"><label for="sql-chat-question">Твоє запитання</label><button type="button" class="text-button" data-edit-brief>Змінити умову</button></div>
            <textarea id="sql-chat-question" rows="2" maxlength="${SQL_CHAT_QUESTION_LIMIT}" placeholder="Наприклад, чому в результаті дублікати?"></textarea>
            <div class="sql-chat-actions"><p class="sql-chat-status" role="status"></p><button class="button primary" type="submit" title="Enter — надіслати · Shift+Enter — новий рядок" aria-keyshortcuts="Enter">Запитати</button></div>
          </form>
        </div>
      </section>`;
    document.body.append(widget);
    this.widget=widget;
    const panel=widget.querySelector<HTMLElement>('#sql-chat-panel')!;
    const launcher=widget.querySelector<HTMLButtonElement>('.sql-chat-launcher')!;
    const log=panel.querySelector<HTMLElement>('.sql-chat-messages')!;
    const form=panel.querySelector<HTMLFormElement>('form')!;
    const question=form.querySelector('textarea')!;
    question.addEventListener('keydown',event=>{if(lunaSendKey(event,'code')){event.preventDefault();form.requestSubmit();}});
    const button=form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const edit=form.querySelector<HTMLButtonElement>('[data-edit-brief]')!;
    edit.onclick=()=>{
      const prefix='Зміни текст умови. ';
      if(!chat.draft.startsWith(prefix))chat.draft=prefix+chat.draft;
      this.update();
      question.focus();
      question.setSelectionRange(question.value.length,question.value.length);
    };
    const status=form.querySelector<HTMLElement>('[role="status"]')!;
    const side=panel.querySelector<HTMLElement>('.luna-btw')!;
    form.before(lunaControls(this.prefs,value=>{this.prefs=localLunaPreferences('postgresql',value);this.update();},()=>{
      if(chat.pending)return;
      chat.messages=[];chat.btw=undefined;chat.model=undefined;chat.draft='';chat.error='';this.update();
    },()=>{
      if(chat.pending)return;
      chat.draft='/btw '+chat.draft.replace(/^\/(?:btw|бтв)\s*/iu,'');this.update();question.focus();
    }));
    question.value=chat.draft;
    const setOpen=(open:boolean,moveFocus=false)=>{
      chat.open=open;
      panel.hidden=!open;
      launcher.setAttribute('aria-expanded',String(open));
      if(open)log.scrollTop=log.scrollHeight;
      if(moveFocus)(open?question:launcher).focus({preventScroll:true});
    };
    setOpen(chat.open);
    launcher.addEventListener('click',()=>setOpen(!chat.open,true));
    panel.querySelector('.sql-chat-close')!.addEventListener('click',()=>setOpen(false,true));
    widget.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&chat.open){event.preventDefault();event.stopPropagation();setOpen(false,true);}
    });
    question.addEventListener('input',()=>{chat.draft=question.value;button.disabled=!chat.draft.trim()||!!chat.pending;});
    this.update=()=>{
      if(!panel.isConnected)return;
      const identity=chatIdentity(chat.model??model);
      widget.style.setProperty('--chat-hue',String(identity.hue));
      paintChatIdentity(launcher,identity);
      paintChatIdentity(panel.querySelector<HTMLElement>('[data-chat-name]')!,identity);
      log.setAttribute('aria-label','Діалог · '+identity.name);
      const messages=(chat.pending&&!chat.pendingBtw?[...chat.messages,{question:chat.pending}]:chat.messages).slice(-this.prefs.limit);
      panel.querySelector<HTMLButtonElement>('[data-luna-clear]')!.disabled=!!chat.pending;
      showLunaBtw(side,chat.pendingBtw?{question:chat.pending,answer:'Чекаємо на відповідь…'}:chat.btw);
      log.replaceChildren(...messages.map(message=>{
        const row=document.createElement('div');
        const label=document.createElement('strong');
        const text=document.createElement('div');
        text.className='sql-chat-answer';
        if('question' in message){row.className='sql-chat-user';label.textContent='Ти';text.textContent=message.question;}
        else{const identity=chatIdentity(message.model);
          paintChatIdentity(label,identity,identity.name+(message.provider==='demo'?' · демо':''));text.innerHTML=chatMarkup(message.answer);}
        row.append(label,text);
        return row;
      }));
      log.hidden=!messages.length;
      log.scrollTop=log.scrollHeight;
      question.readOnly=!!chat.pending;
      edit.disabled=!!chat.pending;
      if(question.value!==chat.draft)question.value=chat.draft;
      button.disabled=!chat.draft.trim()||!!chat.pending;
      status.textContent=chat.pending?'Чекаємо на відповідь…':chat.error;
    };
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!chat.pending&&chat.draft.trim())void this.ask(chat,{sessionId,taskId,question:chat.draft.trim(),feedback:chat.feedback});
    });
    this.update();
  }

  private async ask(chat:Conversation,request:SQLChatRequest){
    const parsed=lunaQuestion(request.question,'Дай одну практичну пораду з цієї SQL-теми.');
    chat.pending=parsed.question;
    chat.pendingBtw=parsed.btw;
    chat.error='';
    this.update();
    try {
      const history:LunaTurn[]=parsed.btw?[]:chat.messages.slice(1-this.prefs.limit).map(message=>
        'question' in message?{role:'user',text:message.question}:{role:'assistant',text:message.answer}
      );
      const output=await this.onSend(request.sessionId,request.taskId,parsed.question,parsed.btw,history);
      if(this.conversation!==chat)return;
      const reply=await window.recall.sqlChat({...request,output,luna:{...this.prefs,history}});
      if((reply.wording||reply.syntaxTopic!==undefined||reply.showLearningExample!==undefined)&&!(await this.onEdit(request.sessionId,request.taskId,reply))){
        throw Error('Вправа вже змінилася. Текст залишився без змін.');
      }
      chat.model=reply.model;
      if(parsed.btw)chat.btw={question:parsed.question,answer:reply.answer,model:reply.model};
      else chat.messages=[...chat.messages,{question:parsed.question},reply].slice(-LUNA_MAX);
      chat.draft='';
    } catch(error) {
      chat.error=error instanceof Error?error.message.replace(/^Error invoking remote method .*?: Error: /,''):'Чат тимчасово недоступний.';
    } finally {
      chat.pending='';
      chat.pendingBtw=false;
      if(this.conversation===chat)this.update();
    }
  }
}
