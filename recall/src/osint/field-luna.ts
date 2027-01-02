// Only read visible evidence in the active exercise. The dialog also contains
// hidden hints and solutions, tool paths, and potentially Luna's own panel.
function visible(el:HTMLElement){
  return !el.closest('[hidden],[aria-hidden="true"],details:not([open])')
    && el.checkVisibility({visibilityProperty:true,opacityProperty:true});
}
const compact=(text:string,limit=200)=>text.replace(/\s+/g,' ').trim().slice(0,limit);
const join=(items:string[],limit:number)=>items.filter(Boolean).join(' · ').slice(0,limit);

function currentChoices(work:HTMLElement){
  const entries:string[]=[];
  for(const el of work.querySelectorAll<HTMLInputElement|HTMLSelectElement>(
    '.field-host input, .field-host select, .trace-answer input')){
    if(!visible(el))continue;
    const label=el.getAttribute('aria-label')||el.labels?.[0]?.firstChild?.textContent||'Значення';
    const value=el instanceof HTMLSelectElement?el.selectedOptions[0]?.text
      :el.type==='checkbox'?(el.checked?'так':'ні'):el.value;
    if(value)entries.push(compact(label)+' = '+compact(value));
  }
  for(const el of work.querySelectorAll<HTMLElement>(
    '.field-host [aria-pressed="true"], .field-host [data-switch]')){
    if(!visible(el))continue;
    const name=el.hasAttribute('data-switch')?el.previousElementSibling?.textContent:'';
    const value=el.getAttribute('aria-label')||el.innerText;
    entries.push(compact(name?name+' = '+value:value));
  }
  return join(entries,800);
}

export function getFieldLunaContext(){
  const modal=document.querySelector<HTMLElement>('dialog.field-dialog[open]');
  const work=modal?.querySelector<HTMLElement>('.field-work');
  if(!modal||!work)return;
  const read=(selector:string,limit=400,count=8)=>{
    const items:string[]=[];
    for(const el of work.querySelectorAll<HTMLElement>(selector)){
      if(visible(el))items.push(compact(el.innerText,limit));
      if(items.length>=count)break;
    }
    return join(items,limit);
  };
  const title=compact(modal.querySelector<HTMLElement>('.field-header h2')?.innerText||'Польове завдання');
  const task=read('.field-goal',500);
  const next=read('.field-end button');
  if(next)return {title,task,details:'Завдання виконано. Далі — '+next,draft:'',hint:'Доказ уже перевірено. Натисни «'+next+'».'};

  const trace=modal.classList.contains('trace-dialog');
  const feedback=read('.field-feedback');
  const tip=read('.field-tip span');
  const guide=read('.field-walk p,.trace-guide p',320);
  const result=trace?read('.trace-files code,.trace-answer label'):join([
    // Search / archive / metadata / editorial desk. No raw DOM, SVG
    // layers, IDs of expected articles, or unrevealed photograph text.
    read('.fs-command,.fs-track,.lm-slots,.lm-wire,.lm-seal,.lm-strip output,.lm-strip output ~ span,.ed-diff,.ed-network .ed-caption'),
    read('.field-host [role="status"],.fm-pairs,.fm-current,.fm-caption,.ed-owner,.ed-branches output'),
    read('.fs-hits [data-hit],.lm-kicker,.lm-address,.ed-raw,.ed-paths section > b,.ed-matchlist small',360,3)
  ],950);
  const hint=feedback||tip||(trace
    ?'Звір назву файлу в умові. Розгорни інструкцію до інструмента й підстав у приклад файл справи замість демонстраційного.'
    :read('.fs-track')?'Перечитай напрямок і відстань у документі. Скільки кроків шкали потрібно відлічити від старої зупинки?'
    :guide||'Розгорни «Як працює інструмент». Спробуй перший крок і перевір, що змінилося.');
  return {title,task,details:join([feedback&&'Відгук перевірки — '+feedback,tip,result,guide],1500),draft:currentChoices(work),hint};
}
