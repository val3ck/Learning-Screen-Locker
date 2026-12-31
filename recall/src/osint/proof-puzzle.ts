import './proof-puzzle.css';

const strips={
  stop:'на зупинці «Маяк»', temp:'тимчасово', boarding:'не буде посадки.',
  all:'на всьому маршруті', forever:'назавжди', exit:'не буде висадки.',
};
type Strip=keyof typeof strips;
const correct:Strip[]=['stop','temp','boarding'];
const prompts=['Де?','На який час?','Що зміниться?'];
const feedback=[
  'Звір назву зупинки. Що вказано про решту маршруту?',
  'У плані є дата закінчення робіт. Як передати це одним словом?',
  'Пасажирам указали, де сісти. Про яку саме дію йдеться?',
];

export function mountProof(host:HTMLElement,onWin:()=>void,onMiss:(message:string)=>void):void{
  const pool=Object.keys(strips) as Strip[];
  for(let i=pool.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [pool[i],pool[j]]=[pool[j],pool[i]];
  }
  const chosen:(Strip|undefined)[]=[undefined,undefined,undefined];
  host.innerHTML=`<div class="proof-lab">
    <p>Віднови підпис зі смужок. Звір кожну деталь із планом перевізника.</p>
    <div class="proof-sheet">
      <div class="proof-mast">Вісник <span>№ 36　/　Коректура</span></div>
      <div class="proof-brief"><b>Т7</b><div><small>План робіт · «Обрій»</small>
        З 14 до 18 вересня сідайте на Т7 за 120 м на схід від «Маяка». Решта зупинок працює як завжди.</div>
      </div>
      <div class="proof-old">Старий підпис　<del>Маршрут закриють.</del></div>
      <div class="proof-slots" aria-label="Новий підпис">${prompts.map((text,i)=>
        `<div><small>${i+1}. ${text}</small><button type="button" data-proof-slot="${i}" disabled>＋</button></div>`
      ).join('')}</div>
    </div>
    <div class="proof-tray">${pool.map(k=>`<button type="button" data-strip="${k}">${strips[k]}</button>`).join('')}</div>
    <div class="proof-foot"><span aria-live="polite">Обери першу смужку.</span>
      <button type="button" class="primary" data-proof-check>Звірити підпис</button>
    </div>
  </div>`;
  const lab=host.querySelector<HTMLElement>('.proof-lab')!;
  const slots=Array.from(lab.querySelectorAll<HTMLButtonElement>('[data-proof-slot]'));
  const pieces=Array.from(lab.querySelectorAll<HTMLButtonElement>('[data-strip]'));
  const foot=lab.querySelector<HTMLElement>('.proof-foot')!;
  const check=lab.querySelector<HTMLButtonElement>('[data-proof-check]')!;
  const status=foot.querySelector('span')!;
  function update(){
    const open=chosen.indexOf(undefined);
    slots.forEach((button,i)=>{
      const k=chosen[i];
      button.textContent=k?strips[k]:'＋';
      button.disabled=!k;
      button.setAttribute('aria-label',k?'Повернути смужку «'+strips[k]+'»':prompts[i]);
      button.classList.toggle('proof-next',open===i);
      button.removeAttribute('aria-invalid');
    });
    pieces.forEach((button,i)=>{button.disabled=open===-1||chosen.includes(pool[i]);});
    status.textContent=(open===-1?'Підпис зібрано. ':'Далі — '+prompts[open].toLowerCase()+' ')+
      'Натисни смужку в підписі, щоб повернути її.';
  }
  pieces.forEach((button,i)=>{button.onclick=()=>{
    const slot=chosen.indexOf(undefined);
    if(slot===-1)return;
    chosen[slot]=pool[i];
    update();
    (pieces.find(b=>!b.disabled)??check).focus({preventScroll:true});
  };});
  slots.forEach((button,i)=>{button.onclick=()=>{
    const k=chosen[i];if(!k)return;
    chosen[i]=undefined;
    update();
    pieces[pool.indexOf(k)].focus({preventScroll:true});
  };});
  check.onclick=()=>{
    const missing=chosen.indexOf(undefined);
    if(missing!==-1){onMiss('Заповни всі три місця. Ще бракує смужки №'+(missing+1)+'.');return;}
    const wrong=correct.findIndex((k,i)=>k!==chosen[i]);
    if(wrong!==-1){
      slots[wrong].setAttribute('aria-invalid','true');
      slots[wrong].focus({preventScroll:true});
      onMiss(feedback[wrong]);return;
    }
    lab.querySelector('.proof-tray')!.remove();
    lab.querySelector('.proof-slots')!.outerHTML='<strong class="proof-final">На зупинці «Маяк» тимчасово не буде посадки.</strong>';
    foot.innerHTML='<span>Правки до тексту внесла <b>М. Коваль</b></span><b data-proof-seal>Аркуш В-42</b>';
    onWin();
  };
  update();
}
