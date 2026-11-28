import {LUNA_EFFORTS,LUNA_PROVIDERS,lunaModel,type LunaEffort,type LunaModel} from '../../shared/luna-chat';
import type {Bootstrap} from './core/contracts';
import {LEARNING_TRACKS,type TrackId} from './core/tracks';

const provider='opencode-go';
const defaultModel='gpt-6-luna';
const defaultModels=[defaultModel,'gpt-5.6-luna'];
type GoModel={id:string;name:string;efforts?:LunaEffort[];maxOutputTokens?:number};
type KeyStatus={id:string;configured:boolean;model:string};
type Meter={percent:number;resetsAt?:string};
const periods=[['rolling','5 годин'],['weekly','Тиждень'],['monthly','Місяць']] as const;
let catalog:GoModel[]=[];
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;

function keyStatus(settings: {providers?:KeyStatus[]}|undefined):KeyStatus|undefined{
  return settings?.providers?.find((item:KeyStatus)=>item.id===provider);
}

function modelsMarkup(){
  const models=new Map(defaultModels.map(id=>[id,id]));
  for(const entry of catalog)models.set(entry.id,entry.name);
  return [...models].map(([id,name])=>`<option value="${escape(id)}">${escape(name)}</option>`).join('');
}

export function lunaSettings(boot:Bootstrap){
  const key=keyStatus(boot.english?.aiSettings);
  return `<section class="panel settings-panel go-settings" aria-labelledby="go-title">
    <h2 id="go-title">OpenCode Go</h2>
    <p class="muted">Один ключ для всіх курсів. Щоб підключити Go, вибери його в потрібному курсі нижче.</p>
    <form id="go-key-form">
      <div class="luna-fields">
        <label>API-ключ<input id="go-api-key" type="password" autocomplete="off" maxlength="500" placeholder="oc_sk_…"></label>
        <label>Модель для тесту<input id="go-test-model" list="go-models" value="${escape(key?.model||defaultModel)}" maxlength="120" required></label>
      </div>
      <datalist id="go-models">${modelsMarkup()}</datalist>
      <div class="button-row">
        <button class="button primary" type="submit">Зберегти ключ</button>
        <button class="button secondary" type="button" id="go-test">Перевірити API</button>
        <button class="button secondary" type="button" id="go-catalog">Завантажити моделі</button>
        <button class="button secondary" type="button" id="go-usage">Перевірити квоту</button>
        <button class="button secondary" type="button" id="go-remove" ${key?.configured?'':'hidden'}>Видалити ключ</button>
      </div>
      <p id="go-status" role="status" class="muted">${key?.configured?'Ключ підключено.':'Ключ ще не додано.'}</p>
    </form>
  </section>
  <form id="luna-model-form" class="panel settings-panel">
    <h2>Моделі Luna</h2>
    <p class="muted">Модель для кожного курсу. Effort керує обсягом міркування. Вищий рівень може споживати більше квоти.</p>
    ${LEARNING_TRACKS.map(track=>{
      const id=track.id,current=boot.settings.lunaModels?.[id];
      return `<fieldset class="luna-track">
        <legend>${escape(track.title)}</legend>
        <div class="luna-fields">
          <label>Провайдер<select id="luna-provider-${id}" name="provider-${id}"><option value="">Автоматично</option>
            ${LUNA_PROVIDERS.map(p=>`<option value="${p}" ${current?.provider===p?'selected':''}>${p===provider?'OpenCode Go':p}</option>`).join('')}
          </select></label>
          <label>Модель<input id="luna-model-${id}" name="model-${id}" value="${escape(current?.model||'')}" maxlength="120" placeholder="gpt-6-luna"></label>
          <label id="luna-effort-label-${id}" hidden>Effort<select id="luna-effort-${id}" name="effort-${id}" data-saved="${escape(current?.effort)}"></select></label>
          <label id="luna-max-label-${id}" hidden>Макс. токенів відповіді<input id="luna-max-${id}" name="max-${id}" type="number" min="100" max="16000" step="1" value="${escape(current?.maxOutputTokens)}" placeholder="Автоматично"></label>
        </div>
      </fieldset>`;
    }).join('')}
    <button class="button primary" type="submit">Зберегти моделі</button>
    <p id="luna-model-status" class="muted" role="status"></p>
  </form>`;
}

function updateTrack(id:TrackId){
  const selectedProvider=element<HTMLSelectElement>('luna-provider-'+id).value;
  const model=element<HTMLInputElement>('luna-model-'+id);
  const effort=element<HTMLSelectElement>('luna-effort-'+id);
  const limit=element<HTMLInputElement>('luna-max-'+id);
  const isGo=selectedProvider===provider;
  const info=isGo?catalog.find(item=>item.id===model.value.trim().replace(/^opencode-go\//,'')):undefined;
  const levels=info?.efforts??LUNA_EFFORTS;
  const previous=effort.value||effort.dataset.saved;
  model.disabled=!selectedProvider;
  model.required=!!selectedProvider;
  if(isGo)model.setAttribute('list','go-models');
  else model.removeAttribute('list');
  effort.innerHTML='<option value="">Автоматично</option>'+levels.map(level=>`<option value="${level}">${level}</option>`).join('');
  effort.value=previous&&levels.includes(previous as LunaEffort)?previous:'';
  effort.dataset.saved=effort.value;
  effort.disabled=!isGo||!levels.length;
  limit.disabled=!isGo;
  limit.max=String(Math.min(16000,info?.maxOutputTokens??16000));
  element('luna-effort-label-'+id).hidden=effort.disabled;
  element('luna-max-label-'+id).hidden=!isGo;
}

export function bindLunaSettings(updateKey:(config:{providers:KeyStatus[]})=>void,saveChoices:(choices:Partial<Record<TrackId,LunaModel>>)=>Promise<void>){
  const keyForm=element<HTMLFormElement>('go-key-form');
  const key=element<HTMLInputElement>('go-api-key');
  const testModel=element<HTMLInputElement>('go-test-model');
  const remove=element<HTMLButtonElement>('go-remove');
  const status=element('go-status');
  const keyButtons=Array.from(keyForm.querySelectorAll('button'));
  const api=window.recall.englishAI;
  const run=async (fn:()=>Promise<string>)=>{
    for(const button of keyButtons)button.disabled=true;
    status.textContent='Зачекай…';
    try{status.textContent=await fn();}
    catch(error){status.textContent=error instanceof Error?error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''):String(error);}
    finally{for(const button of keyButtons)button.disabled=false;}
  };
  const saveKey=async (deleting=false)=>{
    const result=await api({action:'settings',options:{provider,key:deleting?'':key.value,model:testModel.value.trim(),remove:deleting}});
    key.value='';
    updateKey(result.settings);
    const current=keyStatus(result.settings);
    remove.hidden=!current?.configured;
    return current?.configured?'Ключ підключено.':deleting?'Ключ видалено.':'Введи API-ключ.';
  };
  keyForm.onsubmit=event=>{event.preventDefault();void run(()=>saveKey());};
  remove.onclick=()=>void run(()=>saveKey(true));
  element('go-test').onclick=()=>void run(async()=>{
    if(!keyForm.reportValidity())return 'Вкажи модель для тесту.';
    await saveKey();
    const {connection}=await api({action:'test',provider});
    const result=connection.results[0];
    return result.ok?result.model+' відповіла. API працює.':result.model+' · '+result.message;
  });
  element('go-catalog').onclick=()=>void run(async()=>{
    const response=await api({action:'models',provider});
    catalog=response.catalog;
    element('go-models').innerHTML=modelsMarkup();
    for(const {id} of LEARNING_TRACKS)updateTrack(id);
    return `Моделей у каталозі · ${catalog.length}. Вибери модель у полі нижче або введи її ID.`;
  });
  element('go-usage').onclick=()=>void run(async()=>{
    const {usage}=await api({action:'go-usage'});
    const format=new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'short',timeStyle:'short'});
    const entries=periods.flatMap(([period,label])=>{
      const meter:Meter|undefined=usage[period];
      if(!meter)return [];
      const reset=Date.parse(meter.resetsAt||'');
      return [`${label} ${meter.percent}%${Number.isFinite(reset)?' (скидання '+format.format(reset)+')':''}`];
    });
    return entries.join(' · ')||'OpenCode Go не повернув даних про квоту.';
  });

  const form=element<HTMLFormElement>('luna-model-form');
  for(const {id} of LEARNING_TRACKS){
    const selectedProvider=element<HTMLSelectElement>('luna-provider-'+id);
    const model=element<HTMLInputElement>('luna-model-'+id);
    const effort=element<HTMLSelectElement>('luna-effort-'+id);
    selectedProvider.onchange=()=>{
      if(selectedProvider.value===provider)model.value=testModel.value.trim()||defaultModel;
      updateTrack(id);
    };
    model.oninput=()=>updateTrack(id);
    effort.onchange=()=>{effort.dataset.saved=effort.value;};
    updateTrack(id);
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    const data=new FormData(form),choices:Partial<Record<TrackId,LunaModel>>={};
    const feedback=element('luna-model-status');
    for(const track of LEARNING_TRACKS){
      const selected=data.get('provider-'+track.id);
      if(!selected)continue;
      const model=data.get('model-'+track.id)?.toString().trim(),effort=data.get('effort-'+track.id);
      const max=data.get('max-'+track.id);
      const choice=lunaModel({provider:selected,model,effort:effort||undefined,maxOutputTokens:max?Number(max):undefined});
      if(!choice){feedback.textContent='Перевір модель і параметри курсу '+track.title+'.';return;}
      choices[track.id]=choice;
    }
    try{await saveChoices(choices);}
    catch(error){feedback.textContent=String(error);}
  };
}
