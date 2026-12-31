import './echo-puzzle.css';
import {documents} from './dossier';
import {date,esc} from './ui';

const channels={copy:'Хвиля',rumor:'Гомін'};
type Channel=keyof typeof channels;
const order:Channel[]=['copy','rumor'];
const token=/^[\p{L}\p{N}’']+$/u;

function clipping(id:Channel,linked:boolean){
  const doc=documents.find(d=>d.id===id)!;
  const avatar=id==='copy'?'M3 8q4-5 9 0t9 0M3 14q4-5 9 0t9 0M3 20q4-5 9 0t9 0':'M3 10h4l12-6v16L7 14H3zm4 4 2 6h3l-2-5';
  const text=doc.body.split(/([\p{L}\p{N}’']+)/u).map(part=>{
    if(!token.test(part))return esc(part);
    if(linked)return part==='Маякк'?'<mark>Маякк</mark>':esc(part);
    return `<button type="button" data-word="${esc(part)}" aria-pressed="false">${esc(part)}</button>`;
  }).join('');
  return `<article data-echo="${id}" aria-label="${channels[id]}">
    <div class="echo-head"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${avatar}"/></svg>
      <div><strong>${channels[id]}</strong><small>${doc.url}</small></div>
      <time datetime="${doc.date}">${date(doc.date)}</time>
    </div>
    <div class="echo-text">${text}</div>
    ${linked?`<button type="button" data-order="${id}" aria-pressed="false" aria-label="Додати канал «${channels[id]}» у хронологію">＋ У хронологію</button>`:''}
  </article>`;
}

export function mountEcho(host:HTMLElement,onWin:()=>void,onMiss:(message:string)=>void):void{
  const picked=new Map<Channel,HTMLButtonElement>();
  let first:Channel|undefined;
  const scene=document.createElement('div');
  scene.className='echo-game';
  host.replaceChildren(scene);
  function draw(linked:boolean){
    scene.innerHTML=`<div class="echo-step"><b>${linked?'02':'01'} / 02</b>
      ${linked?'Побудуй ланцюжок. Натисни спочатку на джерело повідомлення, потім на канал, що його повторив.':'Знайди спільну друкарську помилку. Натисни на слово в кожному дописі, щоб зіставити їх.'}
      </div><div class="echo-board">${order.map(id=>clipping(id,linked)).join('')}</div>
      <div class="echo-chain" role="status"></div>`;
    updateChain();
  }
  function updateChain(){
    const track=scene.querySelector<HTMLElement>('.echo-chain')!;
    track.innerHTML=first?`<b>${channels[first]}</b> <span>⟶</span> Хто повторив?`:
      picked.size===2?'<b>Джерело</b> <span>⟶</span> Перепост':
      order.map(id=>`<b>${esc(picked.get(id)?.innerText??channels[id])}</b>`).join('<span> ↔ </span>');
  }
  function chooseWord(channel:Channel,el:HTMLButtonElement){
    const previous=picked.get(channel);
    previous?.setAttribute('aria-pressed','false');
    if(previous===el)picked.delete(channel);
    else {el.setAttribute('aria-pressed','true');picked.set(channel,el);}
    updateChain();
    if(picked.size!==2)return;
    const [a,b]=Array.from(picked.values(),x=>x.dataset.word!);
    if(a==='Маякк'&&b===a){
      draw(true);
      scene.querySelector<HTMLButtonElement>('[data-order]')?.focus({preventScroll:true});
      return;
    }
    for(const word of picked.values())word.setAttribute('aria-pressed','false');
    picked.clear();
    updateChain();
    onMiss(a===b?'Слово збігається, але написане правильно. Пошукай однакову описку.':'Написання різне. Перевір обидва слова ще раз.');
  }
  function connect(channel:Channel,el:HTMLButtonElement){
    if(!first){
      first=channel;
      el.setAttribute('aria-pressed','true');
      el.textContent='1 · Джерело  ×';
      updateChain();
      return;
    }
    if(first===channel||first!=='rumor'){
      const same=first===channel;
      first=undefined;draw(true);
      if(!same)onMiss('Джерело має бути ранішим. Звір дати й перевір, на кого посилається другий канал.');
      return;
    }
    scene.querySelector('.echo-chain')!.innerHTML='<b>10.09 · Гомін</b><span>⟶</span><b>11.09 · Хвиля</b>';
    for(const control of scene.querySelectorAll('[data-order]'))control.remove();
    scene.querySelector('.echo-step')!.textContent='Описка повторилася, а «Хвиля» прямо послалася на «Гомін». Два дописи ведуть до одного джерела чутки.';
    onWin();
  }
  scene.onclick=e=>{
    const el=(e.target as Element).closest<HTMLButtonElement>('button');
    if(!el)return;
    const channel=el.closest<HTMLElement>('[data-echo]')!.dataset.echo as Channel;
    if(el.dataset.word)chooseWord(channel,el);
    else if(el.dataset.order)connect(channel,el);
  };
  draw(false);
}
