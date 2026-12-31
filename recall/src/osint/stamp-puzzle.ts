import './stamp-puzzle.css';
import {credits,prints} from './stamp-records';

function clipping(print:typeof prints[number],i:number){
  const circle=print.hollow?'#fffdf4':'#243a36';
  return `<button type="button" data-imprint="${print.id}" aria-pressed="false">
    <span class="stamp-top"><b>0${i+1}</b> ${print.number}</span>
    <svg viewBox="0 0 242 126" role="img" aria-label="Т7. Біля Маяка ${print.hollow?'порожнє':'зафарбоване'} коло.">
      <rect width="242" height="126" fill="#f4eedb"/>
      <path d="M0 0h242v11l-42 8-35-5-64 20-38 4L0 81ZM180 126l62-52v52" fill="${print.color}"/>
      <path d="M4 32L38 7l37 17-26 21zm51 80 34-33 23 25-17 18zM183 37l35-9 23 11-31 34z" fill="#c6d8aa"/>
      <g stroke="#fffdf6" stroke-width="4" fill="none">
        <path d="M0 88L55 38l51-6 60-21 35 5 41-8M28 126l87-93 61 10 37 42 31 5M0 117l96-12 40 21M173 9l-14 118M112 0L85 126M46 24l16 102M22 66h220M12 85l51 43"/>
        <path d="M-6 99h74l51-51h54l51 51h20" stroke-width="10"/>
        <path d="M-6 99h74l51-51h54l51 51h20" stroke-width="5" stroke="#bc5032"/>
      </g>
      <g stroke="#243a36" stroke-width="3" fill="#fffdf4">
        <circle cx="68" cy="99" r="6"/><circle cx="119" cy="48" r="7" fill="${circle}"/>
        <circle cx="173" cy="48" r="6" fill="#243a36"/><circle cx="224" cy="99" r="6"/>
      </g>
      <rect x="12" y="10" width="40" height="23" rx="4" fill="#214d42"/>
      <g text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="700" font-size="15" fill="#21352e">
        <text x="32" y="27" fill="white">Т7</text>
        <g stroke="#fffdf4" stroke-width="4" stroke-linejoin="round" paint-order="stroke">
          <text x="119" y="32">Маяк</text><text x="68" y="87">Порт</text><text x="173" y="74">Ринок</text>
        </g>
      </g>
    </svg>
    <span class="stamp-sign">${print.label} · М. Коваль</span>
  </button>`;
}

export function mountStamp(host:HTMLElement,onWin:()=>void,onMiss:(message:string)=>void){
  host.innerHTML=`<section class="stamp-lab">
    <div class="stamp-goal">Знайди в портфоліо фрагмент свого відбитка. Звір дві ознаки з дошки.</div>
    <div class="stamp-note"><b>Т7 · Л-83</b><span>«Маяк» позначено порожнім колом.</span><i>Рисунок М. Коваль</i></div>
    <div class="stamp-prints">${prints.map(clipping).join('')}</div>
    <div class="stamp-sources" hidden>
      <div class="stamp-goal">Під одним іменем є дві різні роботи. Який запис підтверджує авторство рисунка?</div>
      <div class="stamp-credits">${credits.map(([id,url,work,author])=>
        `<button type="button" data-credit="${id}"><small>${url}</small><b>${work}</b><span>${author}</span></button>`).join('')}</div>
    </div>
    <p class="stamp-summary" role="status"></p>
  </section>`;
  const sources=host.querySelector<HTMLElement>('.stamp-sources')!;
  const summary=host.querySelector<HTMLElement>('.stamp-summary')!;
  const cards=Array.from(host.querySelectorAll<HTMLButtonElement>('[data-imprint]'));
  let verified=false;
  for(const card of cards)card.onclick=()=>{
    if(verified)return;
    if(card.dataset.imprint==='early')return onMiss('Номер той самий, але на цій версії коло біля «Маяка» ще зафарбоване.');
    if(card.dataset.imprint==='other')return onMiss('Зображення збігається. Перевір порядок цифр у номері замовлення.');
    verified=true;
    onMiss('');
    card.setAttribute('aria-pressed','true');
    for(const c of cards)c.disabled=true;
    sources.hidden=false;
    sources.querySelector('button')!.focus();
  };
  for(const card of host.querySelectorAll<HTMLButtonElement>('[data-credit]'))card.onclick=()=>{
    if(!verified||summary.textContent)return;
    if(card.dataset.credit==='editor')return onMiss('Це редакторка підпису. Ім’я збігається, але йдеться про іншу частину роботи.');
    if(card.dataset.credit==='printer')return onMiss('Друкарня підтверджує виготовлення відбитка. Де вказано, хто намалював схему?');
    card.setAttribute('aria-pressed','true');
    for(const c of sources.querySelectorAll('button'))c.disabled=true;
    summary.textContent='Портфоліо «Лінії» пов’язує Л-83 з ілюстраторкою Мартою Коваль. Хто першим поширив макет, цей запис не встановлює.';
    onWin();
  };
}
