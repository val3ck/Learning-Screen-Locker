import {frames,dates} from './log-records';
import './log-puzzle.css';

export function mountLog(host:HTMLElement,onWin:()=>void,onMiss:(message:string)=>void):void{
  host.innerHTML=`<div class="vn-archive">
    <p>Хто редагував підпис до схеми Т7? Переглянь знімки сторінки. Знайди випуск <b>№ 36</b> за 12 вересня та прикріпи підпис до аркуша <b>В-42</b>.</p>
    <section class="vn-browser">
      <div class="vn-url"><strong>Архів міста</strong><span>visnyk.example/team</span></div>
      <div class="vn-calendar">
        <small>Знімки · вересень 2026</small>
        <div class="vn-timeline">${dates.map(key=>`<button type="button" data-snapshot="${key}">${key==='current'?'Зараз':key+'.09'}</button>`).join('')}</div>
      </div>
      <div class="vn-paper" aria-live="polite"></div>
    </section>
    <p class="vn-note">Архів фіксує стан сторінки в момент збереження. Дату випуску друкує сама редакція.</p>
  </div>`;
  const paper=host.querySelector<HTMLElement>('.vn-paper')!;
  const tabs=host.querySelectorAll<HTMLButtonElement>('[data-snapshot]');
  const note=host.querySelector<HTMLElement>('.vn-note')!;
  let won=false;
  function show(key:string){
    if(won)return;
    const frame=frames[key];
    tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.snapshot===key)));
    paper.innerHTML=`<div class="vn-head"><strong>Вісник</strong><span>Випуск № ${frame.issue}<br>від ${frame.published}.2026</span></div>
      <div class="vn-caption"><b>Хто працював над номером</b>
      <span>${frame.captured?'Збережено '+frame.captured:'Поточна сторінка'}</span></div>
      ${frame.credits.length ? frame.credits.map(([code,task,name])=>
        `<button type="button" data-credit="V${code.slice(2)}" title="Прикріпити підпис">
          <b>${code}</b><span>${task}</span><strong>${name}</strong><i aria-hidden="true">＋</i>
        </button>`).join(''):`
        <div class="vn-gap"><strong>Підписи перенесено</strong>
        <p>Із 14 вересня перелік редакторів доступний лише у друкованому номері.</p></div>`}`;
    paper.querySelectorAll<HTMLButtonElement>('[data-credit]').forEach(btn=>{
      btn.onclick=()=>{
        if(won)return;
        if(frame.issue!==36){
          onMiss('Відкрито випуск № 35. Коди аркушів повторюються щотижня. Перевір, коли архів устиг зберегти новий номер.');
          return;
        }
        if(btn.dataset.credit!=='V42'){
          onMiss('Випуск збігається, але цей підпис стосується іншого матеріалу. Звір код із коректури.');
          return;
        }
        won=true;
        btn.classList.add('vn-verified');
        btn.querySelector('i')!.textContent='✓';
        host.querySelectorAll('button').forEach(button=>button.disabled=true);
        note.textContent='13 вересня архів зберіг випуск за 12-те. Підпис засвідчує роботу Марти з текстом. Хто поширив макет, тут не вказано.';
        onWin();
      };
    });
  }
  tabs.forEach(tab=>tab.onclick=()=>show(tab.dataset.snapshot!));
  show('current');
}
