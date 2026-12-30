import {recallIcon} from '../../../../shared/recall-design.mjs';
import type {EnglishInsights,RubricKey,Section} from '../../core/english-insights';
import type {EnglishView} from './types';

const areas:Record<Section,string>={
  review:'Review',vocabulary:'Vocabulary',reading:'Reading',listening:'Listening',
  grammar:'Grammar',speaking:'Speaking',writing:'Writing',reinforcement:'Extra practice',
};
const rubric:Record<RubricKey,[string,string]>={
  task:['Task fulfilment','Underline each part of the question. Make sure your answer covers all of them.'],
  grammar:['Grammar','Read each sentence once for its subject, verb and tense.'],
  vocabulary:['Vocabulary','Replace a vague word in your answer with a more specific word from the lesson.'],
  clarity:['Clarity','Start with the main idea. Give one example in a separate sentence.'],
  coherence:['Coherence','Read two sentences together. Show how the second idea follows from the first.'],
};
const duration=(ms:number)=>{
  if(ms<60000)return ms>0?'&lt;1 min':'0 min';
  const minutes=Math.floor(ms/60000);
  return minutes<60?minutes+' min':Math.floor(minutes/60)+'h '+minutes%60+'m';
};
const signed=(n:number)=>(n>0?'+':'')+Number(n.toFixed(1));
const percentage=(n:number,d:number)=>Math.round(100*n/d)+'%';
const label=(n:number,unit:string)=>n+' '+unit+(n===1?'':'s');
const metric=(name:string,value:string,detail:string)=>`<div class="ei-metric"><span>${name}</span><b>${value}</b><small>${detail}</small></div>`;
const bar=(title:string,score:number,max:number,annotation:string)=>`<div class="ei-comparison">
  <span>${title}</span><span class="ei-track" aria-hidden="true"><i style="width:${score/max*100}%"></i></span>
  <b>${score.toFixed(1)}<span> / ${max}</span></b><small>${annotation}</small>
</div>`;

function rhythm(stats:EnglishInsights){
  const {timer}=stats;
  const highest=Math.max(1,...timer.map(d=>d.ms));
  const active=timer.filter(d=>d.ms>0).length;
  const week=timer.slice(7).reduce((total,d)=>total+d.ms,0);
  const previous=timer.slice(0,7).reduce((total,d)=>total+d.ms,0);
  const columns=timer.map(d=>{
    const date=new Date(d.day);
    const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getUTCDay()];
    const caption=d.day+' · '+duration(d.ms);
    return `<div class="ei-day" title="${caption}" role="img" aria-label="${caption}">
      <div><i style="height:${d.ms?Math.max(3,d.ms/highest*100):0}%"></i></div><span>${day.slice(0,1)}</span>
    </div>`;
  }).join('');
  return `<section class="ei-activity">
    <div class="ei-line"><h3>Daily practice</h3><small>${active} of 14 days</small></div>
    <div class="ei-chart">${columns}</div>
    <div class="ei-key"><span>Previous 7 days <b>${duration(previous)}</b></span><span>Last 7 days <b>${duration(week)}</b></span></div>
    <small>Time credited to the daily timer. Extra practice is included in total time.</small>
  </section>`;
}

function feedback(stats:EnglishInsights){
  if(!stats.skills.length)return '';
  const focus=stats.skills.reduce((a,b)=>b.average<a.average?b:a);
  return `<section class="ei-rubric">
    <div class="ei-line"><h3>Feedback by skill</h3><small>Average out of 4</small></div>
    ${stats.skills.map(s=>bar(rubric[s.id][0],s.average,4,label(s.count,'task'))).join('')}
    ${focus.average<4?`<div class="ei-tip">${recallIcon('hint')}<span><b>Practise ${rubric[focus.id][0].toLowerCase()}</b>${rubric[focus.id][1]}</span></div>`:''}
  </section>`;
}

function breakdown(stats:EnglishInsights){
  if(!stats.sections.length)return '';
  return `<section class="ei-sections">
    <div class="ei-line"><h3>Course sections</h3><small>Score · tasks passed</small></div>
    ${stats.sections.map(s=>bar(areas[s.id],s.average,100,`${s.passed}/${s.count} passed`)).join('')}
  </section>`;
}

type ProgressView=Pick<EnglishView,'completedLessons'|'totalLessons'>&{insights?:EnglishInsights};
export function renderEnglishInsights(v:ProgressView,compact=false){
  const s=v.insights;
  if(!s)return '';
  const {recent,lesson}=s;
  const short=compact&&lesson.count?`This lesson · ${lesson.passed}/${lesson.count} passed`:
    s.count?`${label(s.count,'task')} · ${percentage(s.passed,s.count)} passed`:'Study time and checks';
  const last=recent?`${recent.average} now · ${recent.previous} before`:'';
  const trend=recent?`<span class="ei-trend" title="Last ${recent.count} tasks and the previous ${recent.count}">${last}</span>`:'';
  return `<details class="en-insights${compact?' ei-compact':''}"${compact?'':' open'}>
    <summary>${recallIcon('progress')}<b>English progress</b><span>${short}</span></summary>
    <div class="ei-body">
      <div class="ei-metrics">
        ${metric('Total study time',duration(s.activeMs),`${v.completedLessons} of ${v.totalLessons} lessons complete`)}
        ${metric('AI estimate',s.count?`${s.average}<span> / 100</span>`:'—',s.count?`${label(s.count,'task')} · ${label(s.checks,'check')}`:'No graded answers yet')}
        ${metric('Pass rate',s.count?percentage(s.passed,s.count):'—',s.count?`${s.passed} passed · ${s.passedFirst} on first check`:'Check an answer to start')}
        ${metric('Change after edits',s.changed?`${signed(s.gain)}<span> pts</span>`:'—',s.changed?`${s.changed} revised · ${s.recovered} newly passed`:'No revised answers yet')}
      </div>
      <div class="ei-grid">
        <div>${rhythm(s)}
          ${recent?`<div class="ei-recent"><b>Recent scores</b>${trend}<small>Last ${recent.count} tasks compared with the previous ${recent.count}.</small></div>`:''}
          ${s.local?`<div class="ei-recent"><b>Local checks</b><span>${s.localCorrect} of ${s.local} correct</span></div>`:''}
        </div>
        ${breakdown(s)}${feedback(s)}
      </div>
      <small class="ei-note">${s.count?'Scores use the latest AI check per task in each lesson attempt. Edits compare the first and last drafts of the same task version.':'Your section scores and feedback by skill will appear after the first AI check.'}</small>
    </div>
  </details>`;
}
