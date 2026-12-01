const api = window.recallTutorChat;

export function tutorChat(context, onName, {rememberScopes=false}={}) {
  if (!api) return null;

  const root = document.createElement('section');
  root.className = 'tutor-luna chat-themed';
  root.setAttribute('aria-label', 'AI');
  root.innerHTML = `
    <h2><span data-chat-title>AI</span></h2>
    <div class="tutor-luna-log" role="log"></div>
    <aside class="tutor-luna-side" aria-label="Побічне запитання" hidden></aside>
    <form>
      <label>Твоє запитання<textarea rows="3" maxlength="1400" placeholder="Що робить ця команда?"></textarea></label>
      <div class="tutor-luna-actions">
        <button type="button" data-chat="btw">/btw</button>
        <label>Контекст <select aria-label="Кількість повідомлень у контексті"></select></label>
        <button type="button" data-chat="clear">Очистити чат</button>
        <button type="button" data-chat="minimal" title="Стислі відповіді" aria-label="Стисло" aria-pressed="true">Стисло · увімкнено</button>
        <button type="submit" title="Enter — надіслати · Shift+Enter — новий рядок" aria-keyshortcuts="Enter">Запитати</button>
      </div>
      <p class="tutor-luna-status" role="status"></p>
    </form>`;

  const form = root.querySelector('form');
  const input = form.querySelector('textarea');
  const limit = form.querySelector('select');
  const concise = form.querySelector('[data-chat="minimal"]');
  const clear = form.querySelector('[data-chat="clear"]');
  const send = form.querySelector('[type="submit"]');
  const log = root.querySelector('.tutor-luna-log');
  const side = root.querySelector('.tutor-luna-side');
  const status = root.querySelector('[role="status"]');
  for (let n = 5; n <= 20; n++) limit.add(new Option(String(n), String(n)));
  let prefs = {limit: 5, minimal: true};
  let configured={name:'AI',icon:'◇',hue:153};
  const scopes=new Map();
  const fresh=()=>({messages:[],draft:'',identity:undefined,sideReply:undefined,status:''});
  let conversation=fresh(),scope='',pending=false,savedOnce=false;
  function paint(element,identity){
    const icon=document.createElement('span');
    icon.className='chat-model-icon';
    icon.setAttribute('aria-hidden','true');
    icon.textContent=identity.icon;
    element.classList.add('chat-model-mark');
    element.style.setProperty('--chat-hue',identity.hue);
    element.replaceChildren(icon,document.createTextNode(identity.name));
  }
  function updateName(){
    const identity=conversation.identity??configured;
    root.style.setProperty('--chat-hue',identity.hue);
    paint(root.querySelector('[data-chat-title]'),identity);
    root.setAttribute('aria-label',identity.name);
    onName?.(identity,paint);
  }
  limit.value = String(prefs.limit);

  function showLog() {
    log.replaceChildren(...conversation.messages.slice(-prefs.limit).map(turn => {
      const row = document.createElement('div'), label = document.createElement('strong'), answer = document.createElement('p');
      if(turn.role==='user')label.textContent='Ти';
      else paint(label,turn.identity);
      answer.textContent = turn.text;
      row.append(label, answer);
      return row;
    }));
    log.hidden = !conversation.messages.length;
    log.scrollTop = log.scrollHeight;
  }

  function apply(next) {
    prefs = {limit:next.limit,minimal:next.minimal};
    if(next.identity)configured=next.identity;
    updateName();
    limit.value = String(prefs.limit);
    concise.setAttribute('aria-pressed', String(prefs.minimal));
    concise.textContent = 'Стисло · ' + (prefs.minimal ? 'увімкнено' : 'вимкнено');
    showLog();
  }

  let saving = Promise.resolve();
  function save(next) {
    savedOnce = true;
    apply(next);
    saving = saving.then(() => api.preferences(next)).catch(() => {status.textContent = 'Налаштування чату не збережено.';});
  }
  api.preferences().then(next => {if (!savedOnce) apply(next);}).catch(() => {});
  limit.addEventListener('change', () => save({...prefs, limit: Number(limit.value)}));
  concise.addEventListener('click', () => save({...prefs, minimal: !prefs.minimal}));

  function showConversation() {
    input.value=conversation.draft;
    status.textContent=conversation.status;
    side.replaceChildren();
    side.hidden=!conversation.sideReply;
    if(conversation.sideReply){
      const title=document.createElement('strong'), label=document.createElement('b'), answer=document.createElement('p');
      const {question,reply}=conversation.sideReply;
      title.textContent=question;
      answer.textContent=reply.answer;
      paint(label,reply.identity??configured);
      side.append(title,label,answer);
    }
    updateName();
    showLog();
  }
  clear.addEventListener('click',()=>{
    conversation=fresh();
    if(rememberScopes)scopes.set(scope,conversation);
    showConversation();
    input.focus();
  });
  const prefix = /^\/(?:btw|бтв)(?=\s|$)/iu;
  root.querySelector('[data-chat="btw"]').addEventListener('click', () => {
    input.value = '/btw ' + input.value.replace(prefix, '').trimStart();
    conversation.draft=input.value;
    input.focus();
  });
  input.addEventListener('input',()=>{conversation.draft=input.value;});
  function refresh() {
    const current = context();
    if(scope!==current.id){
      scope=current.id;
      conversation=rememberScopes?(scopes.get(scope)??fresh()):fresh();
      if(rememberScopes)scopes.set(scope,conversation);
      showConversation();
    }
    return current;
  }
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.shiftKey&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.isComposing&&!event.repeat){
      event.preventDefault();form.requestSubmit();
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const current = refresh();
    const question = input.value.trim();
    if (!question || pending) return;
    const sent=conversation;
    const isBtw = prefix.test(question);
    send.disabled = clear.disabled = pending = true;
    input.readOnly = true;
    sent.status='Чекаємо на відповідь…';
    status.textContent=sent.status;
    try {
      const reply = await api.ask({question,context:current.text.slice(0,5000),
        luna:{...prefs,history:isBtw?[]:sent.messages.slice(1-prefs.limit).map(({role,text})=>({role,text:text.slice(0,450)}))}});
      sent.identity=reply.identity??configured;
      if(isBtw)sent.sideReply={question,reply};
      else sent.messages=[...sent.messages,{role:'user',text:question},{role:'assistant',text:reply.answer,identity:sent.identity}].slice(-20);
      sent.draft='';
      sent.status='';
    } catch (error) {
      sent.status=error.message.replace(/^Error invoking remote method .*?: Error: /,'');
    } finally {
      send.disabled = clear.disabled = pending = false;
      input.readOnly = false;
      if(sent===conversation)showConversation();
    }
  });
  return {root,refresh,paintTab(tab){paint(tab,conversation.identity??configured);},
    prefill(value){
      if(!input.value&&!pending){conversation.draft=value;input.value=value;}
      input.focus();
    },
  };
}
