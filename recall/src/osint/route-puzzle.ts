import './route-puzzle.css';

import {stops,routeSvg} from './route-art';

function map(proof:boolean){
  const controls = proof?stops.map(s=>`<button type="button" data-stop="${s.id}"
    aria-label="${s.name}, ${s.open||s.id==='mayak'?'порожнє':'зафарбоване'} коло"
    style="left:${100*s.x/340}%;top:${100*s.y/190}%"></button>`).join(''):'';
  const alt=proof?'Пробний відбиток. Обери зупинку':
    'Затверджена схема. '+stops.map(s=>s.name+' — '+(s.open?'порожнє':'зафарбоване')+' коло').join('. ');
  return `<div class="t7-sheet">
    <div class="t7-label"><span>${proof?'02':'01'}</span>${proof?'Пробний відбиток':'Затверджена схема'}</div>
    <div class="t7-map" role="group" aria-label="${alt}">
      ${routeSvg(proof)}${controls}
    </div>
  </div>`;
}

export function mountRoute(host:HTMLElement,onWin:()=>void,onMiss:(message:string)=>void):void{
  host.innerHTML=`<div class="t7-scene">
    <p>Порівняй позначки на двох схемах. На пробному відбитку вибери зупинку, де змінилося коло.</p>
    <div class="t7-pair">${map(false)}${map(true)}</div>
    <div class="t7-found" hidden>
      <span role="status">На «Маяку» коло стало порожнім. Хто підписав цей відбиток?</span>
      <button type="button" data-route-flip class="primary">Перевернути відбиток ↻</button>
    </div></div>`;
  const proof=host.querySelector<HTMLElement>('.t7-sheet:last-child')!;
  const found=host.querySelector<HTMLElement>('.t7-found')!;
  const flip=host.querySelector<HTMLButtonElement>('[data-route-flip]')!;
  for(const btn of proof.querySelectorAll<HTMLButtonElement>('[data-stop]')){
    btn.onclick=()=>{
      if(!found.hidden)return;
      if(btn.dataset.stop!=='mayak'){
        btn.classList.add('t7-excluded');
        const stop=stops.find(s=>s.id===btn.dataset.stop)!;
        onMiss(`«${stop.name}» має ${stop.open?'порожнє':'зафарбоване'} коло на обох схемах. Порівняй решту зупинок.`);
        return;
      }
      btn.classList.add('t7-matched');
      found.hidden=false;
      proof.querySelectorAll('button').forEach(el=>el.disabled=true);
      flip.focus();
    };
  }
  flip.onclick=()=>{
    if(found.hidden || flip.disabled)return;
    flip.disabled=true;
    host.querySelector('.t7-scene')!.innerHTML=`<div class="t7-back" data-route-back tabindex="-1">
      <div>Друкарня Лиманська · Т7</div>
      <b>Замовлення Л-83</b>
      <span>Пробний відбиток · 09.09.2026</span>
      <em>М. Коваль</em>
    </div>`;
    host.querySelector<HTMLElement>('[data-route-back]')!.focus({preventScroll:true});
    onWin();
  };
}
