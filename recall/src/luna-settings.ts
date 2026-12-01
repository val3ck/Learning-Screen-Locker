import {LUNA_EFFORTS,LUNA_PROVIDERS,lunaModel,type LunaEffort,type LunaModel,type LunaProvider} from '../../shared/luna-chat';
import {supportedEfforts as modelEfforts} from '../integration/ai-routing.mjs';
import type {Bootstrap} from './core/contracts';
import {LEARNING_TRACKS,type TrackId} from './core/tracks';

const go='opencode-go',defaultModel='gpt-6-luna';
export const providerName:Record<LunaProvider,string>={
  'opencode-go':'OpenCode Go',openai:'OpenAI',gemini:'Gemini',openrouter:'OpenRouter Free',xai:'Grok · xAI',groq:'Groq',
};
const effortName={none:'Вимкнено',minimal:'Мінімальний',low:'Низький',medium:'Середній',high:'Високий',xhigh:'Дуже високий',max:'Максимальний'};
type GoModel={id:string;name:string;efforts?:LunaEffort[];maxOutputTokens?:number;free?:boolean};
type KeyStatus={id:LunaProvider;configured:boolean;model:string;effort?:LunaEffort};
type AISettings={
  providers:KeyStatus[];order?:LunaProvider[];automaticFallback?:boolean;hybridRouting?:boolean;
  complimentaryEnrolled?:boolean;translationGroqFreeConfirmed?:boolean;cloudVoice?:boolean;
  openaiRegularModel?:string;openaiHeavyModel?:string;openaiMiniBudget?:number;openaiStandardBudget?:number;
  openaiUsage?:{used?:{mini:number;standard:number}};
};
type Meter={percent:number;resetsAt?:string;status?:'ok'|'rate-limited'};
type GoAccess={status:'available'|'limited'|'no-access'|'unknown';usage:Partial<Record<'rolling'|'weekly'|'monthly',Meter>>};
const periods=[['rolling','5 годин'],['weekly','Тиждень'],['monthly','Місяць']] as const;
let catalog:GoModel[]=[];
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const errorText=(error:unknown)=>String(error).replace(/^(?:Error: )?Error invoking remote method '[^']+': (?:Error: )?/,'');

export function supportedEfforts(provider:LunaProvider,model:string):readonly LunaEffort[]{
  return modelEfforts(provider,model,catalog);
}

export function effortMarkup(id:string,label='Рівень міркування',automatic='Авто'){
  return `<label class="ai-effort" id="${id}-label" hidden>${label} <output id="${id}-value" for="${id}">${automatic}</output>
    <input id="${id}" type="range" min="0" max="0" step="1" value="0">
  </label>`;
}
export function bindEffort(id:string,english=false){
  const input=element<HTMLInputElement>(id);
  let levels:readonly LunaEffort[]=[];
  const value=()=>levels[input.valueAsNumber-1];
  const update=()=>{
    const level=value(),label=level?(english?level:effortName[level]):english?'Auto':'Авто';
    input.dataset.effort=level??'';
    element(id+'-value').textContent=label;
    input.setAttribute('aria-valuetext',label);
  };
  input.oninput=update;
  return {value,set(next:readonly LunaEffort[],selected?:LunaEffort){
    levels=next;
    input.max=String(levels.length);
    input.value=String(selected?levels.indexOf(selected)+1:0);
    input.disabled=!levels.length;
    element(id+'-label').hidden=input.disabled;
    update();
  }};
}

function modelOptions(models:GoModel[]){
  return models.map(({id,name})=>`<option value="${escape(id)}">${escape(name)}</option>`).join('');
}
function courseProviders(choice?:LunaModel){
  return LUNA_PROVIDERS.map(p=>`<option value="${p}" ${choice?.provider===p?'selected':''}>${providerName[p]}</option>`).join('');
}

export function providerOrderRows(order:readonly LunaProvider[],hasKey:(id:LunaProvider)=>boolean,english=false){
  return order.map((id,index)=>`<li data-provider-order="${id}">
    <strong>${providerName[id]}</strong><small>${hasKey(id)?(english?'Connected':'Підключено'):(english?'No key':'Без ключа')}</small>
    <span>
      <button type="button" class="button secondary" data-order="${id}" data-offset="-1" aria-label="${english?'Move '+providerName[id]+' up':providerName[id]+' вище'}" ${index?'':'disabled'}>↑</button>
      <button type="button" class="button secondary" data-order="${id}" data-offset="1" aria-label="${english?'Move '+providerName[id]+' down':providerName[id]+' нижче'}" ${index+1<order.length?'':'disabled'}>↓</button>
    </span>
  </li>`).join('');
}

export function bindProviderOrder(list:HTMLOListElement,onChange:(order:LunaProvider[])=>void){
  list.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-offset]');
    const row=button?.closest<HTMLLIElement>('li[data-provider-order]');
    if(!row||!button||button.disabled)return;
    const up=button.dataset.offset==='-1';
    const neighbor=up?row.previousElementSibling:row.nextElementSibling;
    if(!neighbor)return;
    if(up)row.after(neighbor);
    else row.before(neighbor);
    const rows=[...list.querySelectorAll<HTMLLIElement>('li[data-provider-order]')];
    for(const [index,item] of rows.entries()){
      item.querySelector<HTMLButtonElement>('[data-offset="-1"]')!.disabled=index===0;
      item.querySelector<HTMLButtonElement>('[data-offset="1"]')!.disabled=index===rows.length-1;
    }
    onChange(rows.map(item=>item.dataset.providerOrder as LunaProvider));
    if(button.disabled)row.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    else button.focus();
  });
}

const providerMark:Record<LunaProvider,string>={
  'opencode-go':'◈',openai:'◎',gemini:'✦',openrouter:'◇',xai:'⟐',groq:'◉',
};
const fullOrder=(current:readonly LunaProvider[]=[])=>[...new Set([...current.filter(id=>LUNA_PROVIDERS.includes(id)),...LUNA_PROVIDERS])];

function routeRow(id:LunaProvider,index:number,status:KeyStatus|undefined){
  const limit=LUNA_PROVIDERS.length;
  return `<li class="ai-route" data-provider-order="${id}" data-provider="${id}">
    <label class="ai-route-rank">Пріоритет<select data-ai-rank aria-label="Пріоритет ${providerName[id]}">
      ${Array.from({length:limit},(_,i)=>`<option value="${i+1}" ${index===i?'selected':''}>${i+1}</option>`).join('')}
    </select></label>
    <div class="ai-route-identity">
      <span class="ai-provider-icon" aria-hidden="true">${providerMark[id]}</span>
      <div><strong>${providerName[id]}</strong><small data-ai-availability></small></div>
    </div>
    <label>Модель<input data-ai-model list="ai-model-list-${id}" value="${escape(status?.model||'')}" autocomplete="off" maxlength="160" required>
      <datalist id="ai-model-list-${id}"></datalist>
    </label>
    <label>Effort<select data-ai-effort aria-label="Effort ${providerName[id]}"><option value="">Авто</option></select></label>
    <button type="button" class="button secondary" data-ai-configure aria-label="Налаштувати ${providerName[id]}">Налаштувати</button>
  </li>`;
}

function providerExtras(id:LunaProvider,s:AISettings){
  if(id===go)return '<p id="go-allowance" role="status"></p>';
  if(id==='openrouter')return '<p>Доступні моделі з позначкою <code>:free</code> та <code>openrouter/free</code>.</p>';
  if(id==='gemini')return `<label class="ai-routing-check"><input name="cloudVoice" type="checkbox" ${s.cloudVoice!==false?'checked':''}> Хмарна озвучка English</label>`;
  if(id==='groq')return `<label class="ai-routing-check"><input name="translationGroqFreeConfirmed" type="checkbox" ${s.translationGroqFreeConfirmed?'checked':''}> Мій ключ Groq використовує безкоштовний тариф</label>`;
  if(id!=='openai')return '';
  return `<fieldset class="ai-provider-extra">
    <legend>Акційні токени OpenAI</legend>
    <label class="ai-routing-check"><input name="complimentaryEnrolled" type="checkbox" ${s.complimentaryEnrolled?'checked':''}> Мій проєкт бере участь в акційній програмі</label>
    <label class="ai-routing-check"><input name="hybridRouting" type="checkbox" ${s.hybridRouting?'checked':''}> Вибирати акційні моделі для English за складністю</label>
    <div class="luna-fields">
      <label>Звичайні перевірки English<input name="openaiRegularModel" value="${escape(s.openaiRegularModel||'gpt-5.4-mini')}" maxlength="160" required></label>
      <label>Складні перевірки English<input name="openaiHeavyModel" value="${escape(s.openaiHeavyModel||defaultModel)}" maxlength="160" required></label>
      <label>Ліміт mini на день<input name="openaiMiniBudget" type="number" min="1000" max="2500000" value="${escape(s.openaiMiniBudget||2000000)}" required></label>
      <label>Ліміт standard на день<input name="openaiStandardBudget" type="number" min="1000" max="250000" value="${escape(s.openaiStandardBudget||200000)}" required></label>
    </div>
    <p>Сьогодні Recall використав ${escape(s.openaiUsage?.used?.mini??0)} mini і ${escape(s.openaiUsage?.used?.standard??0)} standard токенів. Облік скидається опівночі UTC.</p>
  </fieldset>`;
}

export function lunaSettings(boot:Bootstrap){
  const s:AISettings=boot.english?.aiSettings??{providers:[]};
  const order=fullOrder(s.order);
  return `<section class="panel settings-panel go-settings ai-settings" id="ai-settings" aria-labelledby="ai-settings-title">
    <h2 id="ai-settings-title">Налаштування ШІ</h2>
    <form id="ai-routing-form">
      <h3>Черга провайдерів</h3>
      <p>Пріоритет 1 найвищий. Recall починає з першого доступного провайдера.</p>
      <p id="ai-current-route" class="ai-current-route" aria-live="polite"></p>
      <ol id="ai-provider-order" class="ai-route-list">${order.map((id,index)=>routeRow(id,index,s.providers.find(item=>item.id===id))).join('')}</ol>
      <label class="ai-routing-check"><input type="checkbox" id="ai-auto-fallback" ${s.automaticFallback!==false?'checked':''}> Перемикатися на резерв при помилці або вичерпаному ліміті</label>
      <div class="button-row"><button type="submit" class="button primary">Зберегти чергу</button><button type="button" class="button secondary" id="ai-reset-order">Типова черга</button></div>
      <p id="ai-routing-status" role="status"></p>
    </form>
    <details id="ai-provider-panel" class="ai-settings-block">
      <summary>Ключі й параметри провайдерів</summary>
      <form id="go-key-form">
        <div class="luna-fields ai-provider-fields">
          <label>Провайдер<select id="ai-key-provider">${courseProviders()}</select></label>
          <label>API-ключ<input id="go-api-key" type="password" autocomplete="off" maxlength="500" placeholder="Встав ключ"></label>
        </div>
        <div id="ai-provider-extra"></div>
        <div class="button-row">
          <button class="button primary" type="submit">Зберегти ключ</button>
          <button class="button secondary" type="button" id="go-test">Перевірити API</button>
          <button class="button secondary" type="button" id="go-catalog">Завантажити моделі</button>
          <button class="button secondary" type="button" id="go-usage">Оновити квоту</button>
          <button class="button secondary" type="button" id="go-remove" hidden>Видалити ключ</button>
        </div>
        <p id="go-status" role="status"></p>
      </form>
    </details>
  </section>
  <details class="panel settings-panel ai-settings" id="ai-course-overrides">
    <summary>Налаштування окремих курсів <span class="ai-course-count">· ${Object.keys(boot.settings.lunaModels??{}).length} з вручну обраним провайдером</span></summary>
    <form id="luna-model-form">
      <p>Типово курси використовують спільну чергу. Ручний вибір тут ставить провайдера першим для цього курсу.</p>
    ${LEARNING_TRACKS.map(track=>{
      const id=track.id,current=boot.settings.lunaModels?.[id];
      return `<fieldset class="luna-track">
        <legend>${escape(track.title)}</legend>
        <div class="luna-fields">
          <label>Провайдер<select id="luna-provider-${id}" name="provider-${id}"><option value="">Спільна черга</option>${courseProviders(current)}</select></label>
          <label>Модель<input id="luna-model-${id}" name="model-${id}" value="${escape(current?.model||'')}" maxlength="120" placeholder="${defaultModel}"></label>
          ${effortMarkup('luna-effort-'+id)}
          <label id="luna-max-label-${id}" hidden>Ліміт відповіді<input id="luna-max-${id}" name="max-${id}" type="number" min="100" max="16000" step="1" value="${escape(current?.maxOutputTokens)}" placeholder="Автоматично"></label>
        </div>
      </fieldset>`;
    }).join('')}
    <div class="button-row"><button class="button primary" type="submit">Зберегти моделі</button>
      <button class="button secondary" type="button" id="luna-use-shared">Спільна черга для всіх</button></div>
    <p id="luna-model-status" role="status"></p>
    </form></details>`;
}

export function bindLunaSettings(boot:Bootstrap,updateKey:(config:AISettings)=>void,saveChoices:(choices:Partial<Record<TrackId,LunaModel>>)=>Promise<void>){
  let settings:AISettings=boot.english?.aiSettings??{providers:[]};
  const api=window.recall.englishAI;
  const form=element<HTMLFormElement>('go-key-form');
  const panel=element<HTMLDetailsElement>('ai-provider-panel');
  const key=element<HTMLInputElement>('go-api-key');
  const provider=element<HTMLSelectElement>('ai-key-provider');
  const remove=element<HTMLButtonElement>('go-remove');
  const check=element<HTMLButtonElement>('go-test');
  const quota=element<HTMLButtonElement>('go-usage');
  const load=element<HTMLButtonElement>('go-catalog');
  const extra=element('ai-provider-extra');
  const status=element('go-status');
  const orderList=element<HTMLOListElement>('ai-provider-order');
  const fallback=element<HTMLInputElement>('ai-auto-fallback');
  const ordering=element<HTMLFormElement>('ai-routing-form');
  const orderStatus=element('ai-routing-status');
  const preferred=()=>provider.value as LunaProvider;
  const saved=(id:LunaProvider)=>settings.providers.find(p=>p.id===id);
  let order=fullOrder(settings.order);
  let goAccess:GoAccess|undefined;
  const models=new Map<LunaProvider,GoModel[]>();
  const loading=new Map<LunaProvider,Promise<GoModel[]>>();
  const refreshCourses:(()=>void)[]=[];
  const rows=new Map(LUNA_PROVIDERS.map(id=>{
    const row=orderList.querySelector<HTMLLIElement>(`[data-provider-order="${id}"]`)!;
    return [id,{row,
      rank:row.querySelector<HTMLSelectElement>('[data-ai-rank]')!,
      model:row.querySelector<HTMLInputElement>('[data-ai-model]')!,
      effort:row.querySelector<HTMLSelectElement>('[data-ai-effort]')!,
      availability:row.querySelector<HTMLElement>('[data-ai-availability]')!,
    }] as const;
  }));

  function rankRows(){
    for(const [index,id] of order.entries()){
      const {row,rank}=rows.get(id)!;
      rank.value=String(index+1);
      orderList.append(row);
    }
    paintAvailability();
  }

  function routeStatus(id:LunaProvider){
    if(!saved(id)?.configured)return {label:'Без ключа',state:'disconnected',blocked:true};
    if(id===go){
      const modelId=rows.get(id)!.model.value.trim().replace(/^opencode-go\//,'');
      const known=models.get(id);
      const entry=known?.find(item=>item.id===modelId);
      if(goAccess?.status==='no-access')return {label:'Ключ без доступу до Go',state:'unavailable',blocked:true};
      if(known?.length&&!entry)return {label:'Модель поза каталогом ключа',state:'unavailable',blocked:true};
      if(goAccess?.status==='limited'&&!entry?.free)return {label:'Ліміт підписки вичерпано',state:'limited',blocked:true};
      if(entry?.free)return {label:'Безкоштовна модель Go',state:'ready',blocked:false};
      if(goAccess?.status==='available')return {label:'Підписка активна',state:'ready',blocked:false};
      return {label:'Ключ збережено',state:'ready',blocked:false};
    }
    return {label:'Ключ збережено',state:'ready',blocked:false};
  }

  function paintAvailability(){
    for(const id of order){
      const {label,state}=routeStatus(id),row=rows.get(id)!;
      row.availability.textContent=label;
      row.row.dataset.routeState=state;
    }
    const firstKey=order.find(id=>saved(id)?.configured);
    const first=fallback.checked?order.find(id=>!routeStatus(id).blocked):firstKey;
    element('ai-current-route').textContent=first
      ?routeStatus(first).blocked?providerName[first]+' · '+routeStatus(first).label:
        `Перший за чергою · ${providerName[first]} · ${rows.get(first)!.model.value.trim()}`
      :'Підключи провайдера, щоб почати.';
    const allowance=document.getElementById('go-allowance');
    if(allowance){
      const format=new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'short',timeStyle:'short'});
      const meters=periods.flatMap(([period,label])=>{
        const meter=goAccess?.usage[period];
        if(!meter)return [];
        const reset=Date.parse(meter.resetsAt||'');
        return [`${label} · ${meter.percent}% використано${Number.isFinite(reset)?' (скидання '+format.format(reset)+')':''}`];
      });
      allowance.textContent=meters.join(' · ')||routeStatus(go).label;
    }
  }

  function paintEffort(id:LunaProvider,selected=rows.get(id)!.effort.value){
    const {model,effort}=rows.get(id)!;
    const levels=supportedEfforts(id,model.value);
    effort.replaceChildren(new Option('Авто',''),...levels.map(level=>new Option(effortName[level],level)));
    effort.value=levels.includes(selected as LunaEffort)?selected:'';
    effort.disabled=!levels.length;
    effort.title=levels.length?'':'Модель використовує автоматичний рівень.';
  }

  function fetchModels(id:LunaProvider,refresh=false):Promise<GoModel[]>{
    const pending=loading.get(id);
    if(pending)return pending;
    const previous=models.get(id);
    if(previous&&!refresh)return Promise.resolve(previous);
    const request=api({action:'models',provider:id}).then(response=>{
      const entries:GoModel[]=(id===go?response.catalog:response.models?.map((name:string)=>({id:name,name})))??[];
      models.set(id,entries);
      if(id===go)catalog=entries;
      element('ai-model-list-'+id).innerHTML=modelOptions(entries);
      const effort=rows.get(id)!.effort;
      paintEffort(id,effort.dataset.edited?effort.value:effort.value||saved(id)?.effort);
      paintAvailability();
      refreshCourses.forEach(update=>update());
      return entries;
    }).finally(()=>loading.delete(id));
    loading.set(id,request);
    return request;
  }

  async function refreshGo(refresh=false){
    if(!saved(go)?.configured){goAccess=undefined;paintAvailability();return;}
    const response=await api({action:'go-access',options:{refresh}});
    goAccess=response.access;
    paintAvailability();
  }

  function refreshProvider(){
    const id=preferred(),item=saved(id),connected=!!item?.configured;
    panel.dataset.provider=id;
    key.value='';
    key.placeholder=connected?'Збережено · введи новий для заміни':'Встав ключ';
    remove.hidden=!connected;
    check.disabled=!connected;
    quota.hidden=id!==go;
    quota.disabled=!connected;
    load.disabled=id!==go&&!connected;
    extra.innerHTML=providerExtras(id,settings);
    status.textContent=connected?'Ключ підключено.':'Ключ ще не додано.';
    paintAvailability();
  }

  function accept(config:AISettings){
    settings=config;
    updateKey(config);
    paintAvailability();
  }

  for(const [id,fields] of rows){
    const {row,rank,model}=fields;
    paintEffort(id,saved(id)?.effort);
    rank.onchange=()=>{
      order.splice(order.indexOf(id),1);
      order.splice(Number(rank.value)-1,0,id);
      rankRows();
      rank.focus({preventScroll:true});
      orderStatus.textContent='Зміни ще не збережено.';
    };
    model.oninput=()=>{fields.effort.dataset.edited='true';paintEffort(id);paintAvailability();orderStatus.textContent='Зміни ще не збережено.';};
    model.addEventListener('focus',()=>{if(saved(id)?.configured)void fetchModels(id).catch(()=>{});});
    fields.effort.onchange=()=>{fields.effort.dataset.edited='true';orderStatus.textContent='Зміни ще не збережено.';};
    row.querySelector<HTMLButtonElement>('[data-ai-configure]')!.onclick=()=>{
      if(preferred()!==id)provider.value=id;
      refreshProvider();
      panel.open=true;
      panel.scrollIntoView({block:'nearest',behavior:'instant'});
      key.focus({preventScroll:true});
    };
  }
  fallback.onchange=paintAvailability;
  element('ai-reset-order').onclick=()=>{order=[...LUNA_PROVIDERS];rankRows();orderStatus.textContent='Зміни ще не збережено.';};

  ordering.onsubmit=async event=>{
    event.preventDefault();
    const controls=[...ordering.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,button')].filter(control=>!control.disabled);
    const routes=Object.fromEntries([...rows].map(([id,{model,effort}])=>[id,{model:model.value.trim(),effort:effort.value}]));
    controls.forEach(control=>{control.disabled=true;});
    try{
      const result=await api({action:'settings',options:{order,routes,automaticFallback:fallback.checked}});
      accept(result.settings);
      for(const [id,{model}] of rows){
        model.value=saved(id)?.model??model.value;
      }
      orderStatus.textContent='Чергу збережено.';
    }catch(error){orderStatus.textContent=errorText(error);}
    finally{
      controls.forEach(control=>{control.disabled=false;});
      for(const [id,{effort}] of rows)paintEffort(id,effort.value);
      paintAvailability();
    }
  };

  async function run(fn:()=>Promise<string>){
    const controls=[...form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,button,select')].filter(field=>!field.disabled);
    controls.forEach(field=>{field.disabled=true;});
    status.textContent='Зачекай…';
    try{status.textContent=await fn();}
    catch(error){status.textContent=errorText(error);}
    finally{
      controls.forEach(field=>{field.disabled=false;});
      const connected=!!saved(preferred())?.configured;
      check.disabled=!connected;
      quota.disabled=!connected;
      load.disabled=preferred()!==go&&!connected;
    }
  }

  function providerOptions(id:LunaProvider){
    const data=new FormData(form);
    if(id==='gemini')return {cloudVoice:data.has('cloudVoice')};
    if(id==='groq')return {translationGroqFreeConfirmed:data.has('translationGroqFreeConfirmed')};
    if(id!=='openai')return {};
    return {
      hybridRouting:data.has('hybridRouting'),complimentaryEnrolled:data.has('complimentaryEnrolled'),
      openaiRegularModel:data.get('openaiRegularModel'),openaiHeavyModel:data.get('openaiHeavyModel'),
      openaiMiniBudget:Number(data.get('openaiMiniBudget')),openaiStandardBudget:Number(data.get('openaiStandardBudget')),
    };
  }

  async function saveKey(deleting=false){
    const id=preferred();
    const parameters=deleting?{}:providerOptions(id);
    const changingKey=deleting||!!key.value.trim();
    await run(async()=>{
      const result=await api({action:'settings',options:{...parameters,provider:id,key:deleting?'':key.value,remove:deleting}});
      accept(result.settings);
      if(changingKey){
        models.delete(id);
        element('ai-model-list-'+id).replaceChildren();
        if(id===go){catalog=[];goAccess=undefined;}
      }
      refreshProvider();
      if(id===go&&changingKey){
        void refreshGo().catch(()=>{});
        if(saved(go)?.configured)void fetchModels(go,true).catch(()=>{});
      }
      return saved(id)?.configured?'Ключ підключено.':deleting?'Ключ видалено.':'Ключ ще не додано.';
    });
  }
  form.onsubmit=event=>{event.preventDefault();void saveKey();};
  provider.onchange=refreshProvider;
  remove.onclick=()=>void saveKey(true);
  check.onclick=()=>void run(async()=>{
    if(key.value.trim())return 'Спочатку збережи новий ключ.';
    const {connection}=await api({action:'test',provider:preferred()});
    return connection.results.map((item:{ok:boolean;model:string;message:string})=>item.ok?item.model+' відповіла. API працює.':item.model+' · '+item.message).join(' ');
  });
  load.onclick=()=>void run(async()=>{
    const id=preferred();
    const entries=await fetchModels(id,true);
    return `Доступних моделей · ${entries.length}. Вибір моделі є в рядку ${providerName[id]}.`;
  });
  quota.onclick=()=>void run(async()=>{
    await refreshGo(true);
    return goAccess?.status==='unknown'?'OpenCode Go не повернув даних про квоту.':'Квоту оновлено.';
  });

  const courseForm=element<HTMLFormElement>('luna-model-form');
  const getEfforts=new Map<TrackId,ReturnType<typeof bindEffort>>();
  for(const {id} of LEARNING_TRACKS){
    const select=element<HTMLSelectElement>('luna-provider-'+id);
    const field=element<HTMLInputElement>('luna-model-'+id);
    const slider=bindEffort('luna-effort-'+id);
    const max=element<HTMLInputElement>('luna-max-'+id);
    getEfforts.set(id,slider);
    const update=(selected=slider.value())=>{
      const route=select.value as LunaProvider;
      field.disabled=!route;
      field.required=!!route;
      if(route)field.setAttribute('list','ai-model-list-'+route);
      else field.removeAttribute('list');
      slider.set(route?supportedEfforts(route,field.value):[],selected);
      max.disabled=route!==go;
      max.max=String(Math.min(16000,catalog.find(entry=>entry.id===field.value)?.maxOutputTokens??16000));
      element('luna-max-label-'+id).hidden=max.disabled;
    };
    update(boot.settings.lunaModels?.[id]?.effort);
    select.onchange=()=>{const route=select.value as LunaProvider;field.value=saved(route)?.model||(route===go||route==='openai'?defaultModel:'');update();};
    field.oninput=()=>update();
    refreshCourses.push(()=>update());
  }
  element('luna-use-shared').onclick=()=>{
    for(const select of courseForm.querySelectorAll<HTMLSelectElement>('select[name^="provider-"]')){
      select.value='';
      select.dispatchEvent(new Event('change'));
    }
    element('luna-model-status').textContent='Збережи моделі, щоб застосувати спільну чергу для всіх.';
  };
  courseForm.onsubmit=async event=>{
    event.preventDefault();
    const data=new FormData(courseForm),choices:Partial<Record<TrackId,LunaModel>>={};
    const feedback=element('luna-model-status');
    for(const {id,title} of LEARNING_TRACKS){
      const selected=data.get('provider-'+id);
      if(!selected)continue;
      const model=data.get('model-'+id)?.toString().trim(),effort=getEfforts.get(id)?.value();
      const max=data.get('max-'+id);
      const choice=lunaModel({provider:selected,model,effort,maxOutputTokens:max?Number(max):undefined});
      if(!choice){feedback.textContent='Перевір модель і параметри курсу '+title+'.';return;}
      choices[id]=choice;
    }
    try{await saveChoices(choices);}
    catch(error){feedback.textContent=errorText(error);}
  };
  refreshProvider();
  paintAvailability();
  if(saved(go)?.configured){
    void refreshGo().catch(()=>{});
    void fetchModels(go).catch(()=>{});
  }
}
