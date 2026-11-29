import {LUNA_EFFORTS,LUNA_PROVIDERS,lunaModel,type LunaEffort,type LunaModel,type LunaProvider} from '../../shared/luna-chat';
import type {Bootstrap} from './core/contracts';
import {LEARNING_TRACKS,type TrackId} from './core/tracks';

const go='opencode-go',defaultModel='gpt-6-luna';
export const providerName:Record<LunaProvider,string>={
  'opencode-go':'OpenCode Go',openai:'OpenAI',gemini:'Gemini',openrouter:'OpenRouter Free',xai:'Grok · xAI',groq:'Groq',
};
const effortName={none:'Вимкнено',minimal:'Мінімальний',low:'Низький',medium:'Середній',high:'Високий',xhigh:'Дуже високий',max:'Максимальний'};
const basic=['low','medium','high'] as const;
type GoModel={id:string;name:string;efforts?:LunaEffort[];maxOutputTokens?:number};
type KeyStatus={id:LunaProvider;configured:boolean;model:string;effort?:LunaEffort};
type AISettings={providers:KeyStatus[];order?:LunaProvider[];automaticFallback?:boolean};
type Meter={percent:number;resetsAt?:string};
const periods=[['rolling','5 годин'],['weekly','Тиждень'],['monthly','Місяць']] as const;
let catalog:GoModel[]=[];
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const errorText=(error:unknown)=>String(error).replace(/^(?:Error: )?Error invoking remote method '[^']+': (?:Error: )?/,'');

export function supportedEfforts(provider:LunaProvider,model:string):readonly LunaEffort[]{
  const id=model.trim().replace(/^opencode-go\//,'');
  if(provider===go)return catalog.find(item=>item.id===id)?.efforts??(/^gpt-(?:6|5\.6)-luna/.test(id)?['none',...basic,'xhigh','max']:[]);
  if(provider==='openai'){
    if(/^gpt-6\.2-/.test(id))return [...basic,'xhigh','max'];
    if(/^gpt-(?:6|5\.6)(?:\.|-|$)/.test(id))return ['none',...basic,'xhigh','max'];
    if(/^gpt-5\.4(?:-|$)/.test(id))return ['none',...basic,'xhigh'];
    if(/^(gpt-5|o[134])(?:-|$)/.test(id))return basic;
  }
  if(provider==='gemini'){
    if(/^gemini-3.*pro/.test(id))return ['low','high'];
    if(/^gemini-3/.test(id))return ['minimal',...basic];
    if(/^gemini-2\.5-/.test(id))return basic;
  }
  if(provider==='groq'&&/^openai\/gpt-oss-(?:20b|120b)(?:-|$)/.test(id))return basic;
  if(provider==='xai'){
    if(/^grok-4\.3(?:-|$)/.test(id))return ['none','low','medium'];
    if(/^grok-4\.5(?:-|$)/.test(id))return basic;
    if(/^grok-4\.(?:6|7)(?:-|$)/.test(id))return [...basic,'xhigh'];
  }
  if(provider==='openrouter'&&id)return basic;
  return [];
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

export function lunaSettings(boot:Bootstrap){
  return `<section class="panel settings-panel go-settings ai-settings" id="ai-settings" aria-labelledby="ai-settings-title">
    <h2 id="ai-settings-title">Налаштування ШІ</h2>
    <p>Ключі, моделі й резерв спільні для SQL, English, Node.js, Git Tutor і Neovim Quest.</p>
    <form id="go-key-form" class="ai-settings-block">
      <h3>Підключення провайдера</h3>
      <div class="luna-fields ai-provider-fields">
        <label>Провайдер<select id="ai-key-provider">${courseProviders()}</select></label>
        <label>API-ключ<input id="go-api-key" type="password" autocomplete="off" maxlength="500" placeholder="Встав ключ"></label>
        <label>Модель<input id="go-test-model" list="go-models" maxlength="120" required></label>
        ${effortMarkup('ai-provider-effort')}
      </div>
      <datalist id="go-models"></datalist>
      <div class="button-row">
        <button class="button primary" type="submit">Зберегти ключ</button>
        <button class="button secondary" type="button" id="go-test">Перевірити API</button>
        <button class="button secondary" type="button" id="go-catalog">Завантажити моделі</button>
        <button class="button secondary" type="button" id="go-usage">Перевірити квоту</button>
        <button class="button secondary" type="button" id="go-remove" hidden>Видалити ключ</button>
      </div>
      <p id="go-status" role="status"></p>
    </form>
    <form id="ai-routing-form" class="ai-settings-block">
      <h3>Черга провайдерів</h3>
      <p>Recall пропускає провайдерів без ключа. Резерв підхоплює запит після помилки або вичерпаної квоти.</p>
      <ol id="ai-provider-order" class="ai-provider-order"></ol>
      <label class="ai-routing-check"><input type="checkbox" id="ai-auto-fallback" ${boot.english?.aiSettings?.automaticFallback!==false?'checked':''}> Перемикатися на наступного провайдера</label>
      <div class="button-row"><button type="submit" class="button primary">Зберегти чергу</button><button type="button" class="button secondary" id="ai-reset-order">Типова черга</button></div>
      <p id="ai-routing-status" role="status"></p>
    </form>
  </section>
  <form id="luna-model-form" class="panel settings-panel ai-settings">
    <h2>Моделі для курсів</h2>
    <p>«Спільна черга» використовує налаштування вище. Вибір провайдера тут ставить його першим для цього курсу.</p>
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
    <button class="button primary" type="submit">Зберегти моделі</button>
    <p id="luna-model-status" role="status"></p>
  </form>`;
}

export function bindLunaSettings(boot:Bootstrap,updateKey:(config:AISettings)=>void,saveChoices:(choices:Partial<Record<TrackId,LunaModel>>)=>Promise<void>){
  let settings:AISettings=boot.english?.aiSettings??{providers:[]};
  const api=window.recall.englishAI;
  const form=element<HTMLFormElement>('go-key-form');
  const key=element<HTMLInputElement>('go-api-key');
  const provider=element<HTMLSelectElement>('ai-key-provider');
  const model=element<HTMLInputElement>('go-test-model');
  const effort=bindEffort('ai-provider-effort');
  const remove=element<HTMLButtonElement>('go-remove');
  const status=element('go-status');
  const orderList=element<HTMLOListElement>('ai-provider-order');
  const fallback=element<HTMLInputElement>('ai-auto-fallback');
  const ordering=element<HTMLFormElement>('ai-routing-form');
  const orderStatus=element('ai-routing-status');
  const preferred=()=>provider.value as LunaProvider;
  const saved=(id:LunaProvider)=>settings.providers.find(p=>p.id===id);
  let order=[...new Set([...(settings.order??[]),...LUNA_PROVIDERS])];
  const modelsByProvider=new Map<LunaProvider,GoModel[]>();
  const setOptions=()=>{element('go-models').innerHTML=modelOptions(modelsByProvider.get(preferred())??(preferred()===go?[{id:defaultModel,name:defaultModel},{id:'gpt-5.6-luna',name:'gpt-5.6-luna'}]:[]));};
  const refreshProvider=()=>{
    const id=preferred(),item=saved(id);
    model.value=item?.model??(id===go||id==='openai'?defaultModel:'');
    key.value='';
    key.placeholder=item?.configured?'Збережено · введи новий для заміни':'Встав ключ';
    remove.hidden=!item?.configured;
    element('go-usage').hidden=id!==go;
    effort.set(supportedEfforts(id,model.value),item?.effort);
    setOptions();
    status.textContent=item?.configured?'Ключ підключено.':'Ключ ще не додано.';
  };
  const paintOrder=()=>{orderList.innerHTML=providerOrderRows(order,id=>!!saved(id)?.configured);};
  const accept=(config:AISettings)=>{settings=config;updateKey(config);paintOrder();};
  bindProviderOrder(orderList,next=>{order=next;orderStatus.textContent='';});
  element('ai-reset-order').onclick=()=>{order=[...LUNA_PROVIDERS];paintOrder();orderStatus.textContent='Типова черга готова до збереження.';};
  ordering.onsubmit=async event=>{
    event.preventDefault();
    const submit=ordering.querySelector<HTMLButtonElement>('[type="submit"]')!;
    submit.disabled=true;
    try{const result=await api({action:'settings',options:{order,automaticFallback:fallback.checked}});accept(result.settings);orderStatus.textContent='Чергу збережено.';}
    catch(error){orderStatus.textContent=errorText(error);}
    finally{submit.disabled=false;}
  };

  const run=async(fn:()=>Promise<string>)=>{
    const controls=[...form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')].filter(field=>!field.disabled);
    for(const field of controls)field.disabled=true;
    status.textContent='Зачекай…';
    try{status.textContent=await fn();}
    catch(error){status.textContent=errorText(error);}
    finally{for(const field of controls)if(field.id!=='ai-provider-effort')field.disabled=false;effort.set(supportedEfforts(preferred(),model.value),effort.value());}
  };
  const saveKey=async(deleting=false)=>{
    const id=preferred(),result=await api({action:'settings',options:{provider:id,key:deleting?'':key.value,model:model.value.trim(),remove:deleting,effort:effort.value()??''}});
    accept(result.settings);
    refreshProvider();
    return saved(id)?.configured?'Ключ підключено.':deleting?'Ключ видалено.':'Введи API-ключ.';
  };
  form.onsubmit=event=>{event.preventDefault();void run(()=>saveKey());};
  provider.onchange=refreshProvider;
  model.oninput=()=>effort.set(supportedEfforts(preferred(),model.value),effort.value());
  remove.onclick=()=>void run(()=>saveKey(true));
  element('go-test').onclick=()=>{if(form.reportValidity())void run(async()=>{
    await saveKey();
    const {connection}=await api({action:'test',provider:preferred()});
    return connection.results.map((item:{ok:boolean;model:string;message:string})=>item.ok?item.model+' відповіла. API працює.':item.model+' · '+item.message).join(' ');
  });};
  const refreshCourses:(()=>void)[]=[];
  element('go-catalog').onclick=()=>void run(async()=>{
    const id=preferred(),response=await api({action:'models',provider:id});
    const entries:GoModel[]=id===go?response.catalog:response.models.map((model:string)=>({id:model,name:model}));
    modelsByProvider.set(id,entries);
    if(id===go)catalog=entries;
    setOptions();
    refreshCourses.forEach(refresh=>refresh());
    return `Моделей у каталозі · ${entries.length}.`;
  });
  element('go-usage').onclick=()=>void run(async()=>{
    const {usage}=await api({action:'go-usage'});
    const format=new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'short',timeStyle:'short'});
    return periods.flatMap(([period,label])=>{
      const meter:Meter|undefined=usage[period];
      if(!meter)return [];
      const reset=Date.parse(meter.resetsAt||'');
      return [`${label} ${meter.percent}%${Number.isFinite(reset)?' (скидання '+format.format(reset)+')':''}`];
    }).join(' · ')||'OpenCode Go не повернув даних про квоту.';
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
  paintOrder();
}
