import {bindEffort,bindProviderOrder,effortMarkup,providerOrderRows,supportedEfforts} from '../../luna-settings';
import {LUNA_PROVIDERS,type LunaProvider} from '../../../../shared/luna-chat';
import {renderBlockConclusion,isLessonCompleteForPrompt,completedPromptBox} from './conclusion-view';
import {scoreBadge,scorePattern,scoreTone} from './answer-enhancements';
import * as Learning from './vendor/learning';
import type {EnglishReadingStep,EnglishView} from './types';
import {renderLiveSpeaking} from './live-speaking-view';
import {creditedSpeaking,topicConnection} from './dialogue';
import {answerCorrections,renderCheckedText} from './correction-highlights';
const e=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const button=(action:string,text:string,attrs='')=>`<button class="button secondary" data-en-action="${action}" ${attrs}>${text}</button>`;
export function providerSwitchMessage(result:any,kind?:string){const main=result?.routing||result?.assessment?.routing||result?.hint?.routing||result?.transcript?.routing;const transcripts=result?.transcripts||(kind==='transcribe'?result?.view?.attempt?.proposedTranscripts:null);const routes=[main,...Object.values(transcripts||{}).map((t:any)=>t?.routing)];return [...new Set(routes.filter(r=>r?.switched&&typeof r.notice==='string').map(r=>(r.cached?'Cached result from a previous fallback. ':'')+r.notice))].join(' ');}
function routingPanel(routing:any){const message=providerSwitchMessage({routing});return message?`<aside class="en-provider-switch" role="status"><strong>AI · provider fallback</strong><p>${e(message)}</p></aside>`:'';}
function feedbackState(v:EnglishView,report:any,row:any){let originals:Record<string,string>={};try{originals=Object.fromEntries(JSON.parse(report.snapshot));}catch{}const revised=report.taskRevision!==v.attempt?.taskRevisions?.[report.area];const edited=revised||!!(v.attempt as any)?.recordingNeedsTranscript?.[row.key]||!!v.attempt?.answers&&v.attempt.answers[row.key]!==originals[row.key];return {originals,edited,revised,status:revised?'Task updated · check your answer against the new instructions':edited?'Edited — previous feedback kept; resubmit this answer':row.passed?'✓ Passed':row.relevance==='off_task'?'Needs work: answer the specific task':row.scores.task<3?'Needs work: task fulfilment '+row.scores.task+'/4 (needs 3/4)':'Needs work: total '+row.score+'/100 (needs 50/100)'};}
function miniLesson(c:any){return c?`<section class="en-mini-lesson"><details><summary>Rule and short practice</summary><p>${e(c.rule)}</p><p><strong>Another example:</strong> ${e(c.example)}</p><p><strong>Try it:</strong> ${e(c.practice)}</p><details><summary>Check your work</summary><p>${e(c.solution)}</p></details><small>A correct answer with help counts as guided practice.</small></details></section>`:'';}
function blockLearning(v:EnglishView,area:string){return renderBlockConclusion(v,area);}
function coachingTools(v:EnglishView,area?:string){const s=v.attempt as any;if(!s||!isLessonCompleteForPrompt(s))return '';const prompt=Learning.handoffPrompt(s,undefined);if(s.status==='completed')return completedPromptBox(prompt);return `<details class="en-coaching-tools"><summary>Full lesson · review prompt</summary><p>This prompt includes the tasks, your answers and feedback. Paste it into an AI assistant and import the practice JSON below.</p><label>Review prompt<textarea readonly data-en-coaching-prompt rows="7">${e(prompt)}</textarea></label>${button('copy-coaching','Copy prompt')}<label>Practice from another AI (JSON)<textarea data-en-personal-review rows="5" maxlength="18000" placeholder='{"version":1,"items":[…]}'></textarea></label><p>New practice is added for the next learning day. Your current work is saved.</p>${button('import-personal-review','Add to review')}</details>`;}
function feedbackDetails(row:any){return `<p>${e(row.summary)}</p>${row.strengths.map((t:string)=>`<p>✓ ${e(t)}</p>`).join('')}${row.corrections.map((c:any)=>`<p><strong>${e(c.kind==='style'?'Optional wording':'Correction')}:</strong> “${e(c.original)}” → “${e(c.replacement)}”<br>${e(c.explanation)}</p>`).join('')}<p><strong>Next step:</strong> ${e(row.nextStep)}</p>`;}
export function renderTaskFeedback(row:any){
  return row.taskFeedback?`<p><strong>Task requirements</strong><br>${e(row.taskFeedback)}</p>`:'';
}
export function renderFeedbackCorrections(row:any,checked:string,linked=false){
  const corrections=answerCorrections(checked,row.corrections);
  const format=(items:any[])=>items.map(c=>`<article class="en-local-correction"><p><del>${e(c.original)}</del><br>→ <ins>${e(c.replacement)}</ins></p><p class="en-correction-reason">${e(c.explanation)}</p>${linked&&c.ranges.length?`<a class="en-correction-link" href="#en-${e(row.key)}" data-en-show-correction="${c.index}" data-en-original-length="${c.original.length}" aria-label="Show ${e(c.original)} in your answer">${c.ranges.length===1?"Show in answer":"Show "+c.ranges.length+" matches in answer"}</a>`:''}</article>`).join('');
  const fixes=corrections.filter((c:any)=>c.kind==='error'),style=corrections.filter((c:any)=>c.kind==='style');
  return (fixes.length?`<strong>Local corrections</strong>${format(fixes)}`:'')+
    (style.length?`<details><summary>Optional wording</summary>${format(style)}</details>`:'');
}
function quickFixes(row:any,checked:string){
  return `<div class="en-quick-fixes"><strong>Feedback</strong><p>${e(row.summary)}</p>${renderTaskFeedback(row)}${renderFeedbackCorrections(row,checked,true)}${row.passed?row.strengths.slice(0,2).map((t:string)=>'<p>✓ '+e(t)+'</p>').join(''):''}${row.nextStep?'<p class="en-feedback-next"><strong>Next:</strong> '+e(row.nextStep)+'</p>':''}</div>`;
}
function rubric(row:any){const labels:Record<string,[string,string]>={task:['Task fulfilment','How well your answer meets the task requirements.'],grammar:['Grammar','Accuracy of word forms and sentence structure.'],vocabulary:['Vocabulary','Precision and suitability of your word choices.'],clarity:['Clarity','How easy it is to understand your point.'],coherence:['Coherence','How logically your ideas and sentences connect.']};return '<p class="en-rubric-legend">0 — not demonstrated · 1 — needs support · 2 — partly met · 3 — mostly met · 4 — strong for this task.</p><dl class="en-ai-rubric">'+Object.entries(row.scores).map(([key,value])=>'<div><dt><strong>'+e(labels[key]?.[0]||key)+'</strong><small>'+e(labels[key]?.[1]||'')+'</small></dt><dd>'+e(value)+'/4</dd></div>').join('')+'</dl>';}
function textLevel(row:any){const c=row.textLevel;if(!c)return '<div class="en-text-level en-text-level-pending"><small>CEFR · available after the next check</small></div>';if(c.band==='insufficient')return '<div class="en-text-level"><small title="'+e(c.reason)+'">CEFR · too little text to estimate</small></div>';return '<div class="en-text-level"><span>Estimate for this text</span><strong class="en-cefr-band">'+e(c.band)+'</strong><details><summary>How was the CEFR level estimated?</summary><p>'+e(c.reason)+'</p>'+(c.evidence||[]).map((x:string)=>'<blockquote>'+e(x)+'</blockquote>').join('')+'<small>This estimate applies to the checked draft.</small></details></div>';}
function renderRevisedGrade(v:EnglishView,key:string){
  const grade=v.attempt?.revisedGrades?.[key];
  return grade?'<p class="muted">Previous score '+e(grade.old)+'/100 · revised '+e(grade.next)+'/100</p>':'';
}
function answerFeedback(v:EnglishView,key:string){const area=key.startsWith('review-')?'review':key.startsWith('vocab-')?'vocabulary':key==='retell'||key.startsWith('reading-')?'reading':key.startsWith('listening-')?'listening':key.startsWith('grammar-')?'grammar':key==='writing'?'writing':key==='monologue'||key==='retry'||key.startsWith('turn-')?'speaking':'';if(!area||key==='vocab-example')return '';const report=(v.attempt as any)?.aiAssessments?.[area],row=report?.answers?.find((r:any)=>r.key===key);if(!row)return renderRevisedGrade(v,key)+`<aside class="en-inline-feedback en-feedback-pending" aria-label="Feedback for ${e(answerName(v,key))}"><strong>Feedback</strong><p>Not checked yet. Submit this block to see this answer’s score and corrections here.</p></aside>`;const state=feedbackState(v,report,row),pattern=scorePattern(row.score,v.attempt?.id||'history',key),auditId=typeof row.auditId==='string'?row.auditId:'';return `<aside class="en-inline-feedback en-score-${scoreTone(row.score)} ${state.edited?'is-stale':''}" aria-label="Feedback for ${e(answerName(v,key))}" data-en-report-key="${e(key)}"${auditId?` data-grade-record-id="${e(auditId)}" data-original-score="${Number(row.score)}"`:''}${pattern?` data-score-pattern="${pattern}"`:''}><div class="en-feedback-heading">${scoreBadge(row.score,(v.attempt?.id||'history')+':'+report.checkedAt+':'+key,!state.edited&&!row.cached&&Date.now()-Date.parse(report.checkedAt)<120000)}${row.cached?'<small>Cached</small>':''}</div><p class="en-answer-status ${row.passed&&!state.edited?'passed':'needs-work'}">${e(state.status)}</p>${state.revised?'<details><summary>Feedback for the earlier task</summary>':!state.edited&&v.attempt?.revisedGrades?.[key]?.revision===report.taskRevision?renderRevisedGrade(v,key):''}${textLevel(row)}${quickFixes(row,state.originals[key]||'')}${row.provider?`<small class="en-feedback-provider">${e(row.provider)} · ${e(row.model)}</small>`:''}<details class="en-score-criteria"><summary>Scoring criteria</summary>${rubric(row)}</details>${miniLesson(row.conclusion)}<details class="en-checked-draft"><summary>Actual answer · checked draft</summary><blockquote>${renderCheckedText(state.originals[key]||'',answerCorrections(state.originals[key]||'',row.corrections))}</blockquote></details>${auditId?`<section class="en-grade-audit" data-grade-audit="${e(auditId)}"><button class="button secondary" type="button" data-en-action="grade-second-review" data-record-id="${e(auditId)}">Перевірити справедливість оцінки</button><div data-grade-review-result aria-live="polite"></div></section>`:''}${state.revised?'</details>':''}</aside>`;}
function answer(v:EnglishView,key:string,label:string,voice=false){const s=v.attempt as any,t=s.proposedTranscripts?.[key];const field=`<div class="en-field"><label for="en-${key}">${e(label)}</label><div class="en-answer-editor"><textarea lang="en" id="en-${key}" rows="${key==='writing'||key==='retell'||key==='monologue'?6:3}" data-en-autosize="${key==='writing'||key==='retell'||key==='monologue'?'long':'short'}" maxlength="12000" data-en-answer="${key}" data-ai-target="${key}">
${e(s.answers[key]||'')}</textarea><div class="en-answer-overlay" aria-hidden="true"></div></div>${voice?`<small class="en-response-mode">${s.sources?.[key]==='voice'?'Confirmed speech transcript · pronunciation not assessed':'Written alternative · spoken ability not assessed'}</small>`+button('record','Record / stop',`data-key="${key}"`)+'<div data-en-audio="'+key+'"></div>':''}${t?`<div class="en-hint"><strong>ASR draft · ${e(t.provider)}${t.cached?' · cached':''}</strong><p>${e(t.text)}</p>${routingPanel(t.routing)}${t.error?'<p>'+e(t.error)+'</p>':''}<p>Listen to your recording. ASR may mishear words. Review the draft before grading.</p>${button('use-transcript','Use this transcript',`data-key="${key}" ${t.text?.trim()?'':'disabled'}`)}</div>`:''}</div>`;const feedback=answerFeedback(v,key);return feedback?`<div class="en-answer-container"><div class="en-answer-row">${field}${feedback}</div></div>`:field;}
export function getListeningRate(){try{const rate=Number(localStorage.getItem('english-listening-rate'));return [0.75,0.85,1].includes(rate)?rate:0.85;}catch{return 0.85;}}
function choices(v:EnglishView,area:'reading'|'listening'|'grammar'){const l=v.lesson,s=v.attempt!,qs=area==='grammar'?l.grammar.exercises:l[area].questions;return qs.map((q,i)=>`<fieldset class="en-question" id="en-${area}-${i}" tabindex="-1"><legend>${e(q.prompt)}</legend>${q.options.map((text,j)=>`<label><input type="radio" data-en-answer="${area}-${i}" name="${area}-${i}" value="${j}" ${s.answers[area+'-'+i]===String(j)?'checked':''}>${e(text)}</label>`).join('')}${button('check','Check answer',`data-key="${area}-${i}"`)}${s.results[area+'-'+i]?`<p>${s.results[area+'-'+i].correct?'Correct.':'Read / listen again and reconsider this answer.'}</p>`:''}</fieldset>`).join('');}
function referencePanel(reference:any,label?:string){
 if(!reference)return '';const earlier=reference.kind==='earlier-work';
 return `<details class="en-task-source"><summary>${e(label||(earlier?'Earlier task + your answer — open here':'Source task + text — open here'))}${reference.title?' · '+e(reference.title):''}</summary><div><strong>${earlier?'Earlier task':'Source task'}</strong><p>${e(reference.task||'')}</p>${reference.text?'<strong>Text for that task</strong><p class="en-preserve-lines">'+e(reference.text)+'</p>':''}${reference.answer?'<strong>Your saved answer</strong><blockquote>'+e(reference.answer)+'</blockquote>':''}<small>This is reference material. Complete the new task above; you do not need to search another block.</small></div></details>`;
}
function answerName(v:EnglishView,key:string){const index=Number(key.split('-')[1]);if(key.startsWith('review-'))return (v.attempt as any)?.reviews?.[index]?.answerLabel||'Review answer '+(index+1);if(key.startsWith('vocab-')&&Number.isInteger(index))return 'Sentence with “'+(v.lesson?.vocabulary?.[index]?.en||'lesson word')+'”';if(key.startsWith('reading-')&&Number.isInteger(index))return 'Reading task '+(index+1);if(key.startsWith('listening-')&&Number.isInteger(index))return 'Listening task '+(index+1);if(key.startsWith('grammar-')&&Number.isInteger(index))return 'Grammar sentence '+(index+1);return ({retell:'Your summary',monologue:'Your first explanation',retry:'Your improved explanation',writing:'Your message'} as Record<string,string>)[key]||key;}
function checkSummary(v:EnglishView,a:any,edited:(row:any)=>boolean,count:number,stale:boolean){
  const run=v.run;
  const canGoNext=!stale&&a.passed&&count>0&&count===a.answers.length&&v.canAdvance&&!v.readonly&&
    v.attempt&&v.lesson.blocks[v.attempt.blockIndex]?.id===a.area&&run?.status==='active'&&!run.endedAt&&
    run.payload.phase==='lesson'&&run.payload.pauseUntil===undefined&&run.payload.overtimeBlock===undefined;
  const date=new Date(a.checkedAt);
  const time=Number.isFinite(date.getTime())?date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'';
  const rows=a.answers.map((row:any,index:number)=>{
    const changed=edited(row),state=changed?'Edited':row.passed?'Passed':'Review';
    return `<button type="button" data-en-action="jump-feedback" data-key="${e(row.key)}"
      title="${e(answerName(v,row.key))}" class="en-jump ${state.toLowerCase()}">
      <span>${a.answers.length>1?'#'+(index+1):'Feedback'}</span><b>${e(row.score)}/100</b><small>${state}</small></button>`;
  }).join('');
  return `<section class="en-ai-report en-check-report">
    <div class="en-check-heading">
      <h3>${a.taskRevision!==v.attempt?.taskRevisions?.[a.area]?'Task updated · check again':stale?'Draft changed · check again':canGoNext?count+'/'+a.answers.length+' passed':a.passed?'Ready for the next block':count+' of '+a.answers.length+' answers passed'}</h3>
      ${canGoNext?'<button type="button" class="button primary en-check-next" data-en-action="advance">Next block →</button>':''}
    </div>
    <div class="en-check-summary"><strong>${e(a.score)}<small> / 100</small></strong>
      <div>Last block average${time?' · '+e(time):''}
      ${typeof a.previousScore==='number'?'<span>Previous average '+e(a.previousScore)+'/100</span>':''}
      ${a.cache?'<span>'+e(a.cache.checked)+' checked · '+e(a.cache.reused)+' reused from saved feedback</span>':''}</div></div>
    <div class="en-jumps" aria-label="View individual feedback">${rows}</div>
    ${a.cache?.warning?'<p>'+e(a.cache.warning)+'</p>':''}
    <details><summary>Check details</summary><p>${e(a.provider)} · ${e(a.model)}</p>${routingPanel(a.routing)}</details>
  </section>`;
}
function assessment(v:EnglishView,area:string,summaryOnly=false){const a=(v.attempt as any)?.aiAssessments?.[area];if(!a)return '';let originals:Record<string,string>={};try{originals=Object.fromEntries(JSON.parse(a.snapshot));}catch{}const edited=(r:any)=>a.taskRevision!==v.attempt?.taskRevisions?.[area]||!!(v.attempt as any)?.recordingNeedsTranscript?.[r.key]||!!v.attempt?.answers&&v.attempt.answers[r.key]!==originals[r.key];const count=a.answers.filter((r:any)=>r.passed&&!edited(r)).length;const stale=a.answers.some(edited);if(summaryOnly&&v.insights)return checkSummary(v,a,edited,count,stale);return `<section class="en-ai-report"><h3>${a.passed&&!stale?'✓ Ready for the next block':count+' of '+a.answers.length+' answers passed'}</h3><p>Block average: ${a.score}/100. Each answer must pass separately; this is not your overall English level.</p>${typeof a.previousScore==='number'?`<p>Previous block average: ${a.previousScore}/100</p>`:''}<p>${e(a.provider)} · ${e(a.model)}</p>${routingPanel(a.routing)}${a.cache?`<p class="en-cache-status">${a.cache.reused} reused from cache · ${a.cache.checked} checked now${a.cache.warning?' · '+e(a.cache.warning):''}</p>`:''}<p class="en-pass-rule">${area==='listening'&&v.lesson.listening.version===2?'Details need 50/100 and task fulfilment 3/4. The main idea needs 3/4 for understanding.':'Pass rule: 50/100 or more AND task fulfilment 3/4 or more for every answer. Style suggestions are optional.'}</p>${summaryOnly?'<p>Scores and explanations appear beside each answer above.</p>':a.answers.map((r:any)=>`<article class="en-ai-answer" data-en-report-key="${e(r.key)}"><h4>${e(answerName(v,r.key))} · ${r.score}/100</h4><p class="en-answer-status ${r.passed&&!edited(r)?'passed':'needs-work'}">${edited(r)?'Edited — previous feedback kept; resubmit this answer':r.passed?'✓ Passed':r.relevance==='off_task'?'Needs work: answer the specific task':r.scores.task<3?'Needs work: task fulfilment '+r.scores.task+'/4 (needs 3/4)':'Needs work: total '+r.score+'/100 (needs 50/100)'}</p>${r.cached?'<small>Cached result</small>':''}<a class="en-answer-link" href="#en-${e(r.key)}">Go to this answer ↑</a><blockquote>${e(originals[r.key]||'')}</blockquote><p>${e(r.summary)}</p><dl class="en-ai-rubric">${Object.entries(r.scores).map(([key,value])=>`<div><dt>${e(key)}</dt><dd>${e(value)}/4</dd></div>`).join('')}</dl>${r.strengths.map((t:string)=>`<p>✓ ${e(t)}</p>`).join('')}${renderTaskFeedback(r)}${renderFeedbackCorrections(r,originals[r.key]||'')}<p><strong>Next step:</strong> ${e(r.nextStep)}</p>${typeof r.auditId==='string'?`<section class="en-grade-audit" data-grade-audit="${e(r.auditId)}"><button class="button secondary" type="button" data-en-action="grade-second-review" data-record-id="${e(r.auditId)}">Перевірити справедливість оцінки</button><div data-grade-review-result aria-live="polite"></div></section>`:''}</article>`).join('')}</section>`;}
function savedReviewDrafts(session:any){
  const archives=Array.isArray(session.reviewMergeArchive)?session.reviewMergeArchive:[];
  const drafts=archives.flatMap((archive:any)=>(Array.isArray(archive.duplicateIndices)?archive.duplicateIndices:[]).map((index:number)=>({id:archive.reviews?.[index]?.id,text:archive.answers?.['review-'+index]}))).filter((draft:any)=>typeof draft.text==='string'&&draft.text.trim());
  return drafts.length?'<details class="en-review-archive"><summary>Earlier drafts from merged duplicate tasks (saved)</summary><p>These are saved drafts, not more tasks to complete.</p>'+drafts.map((draft:any)=>'<blockquote>'+e(draft.text)+'</blockquote>').join('')+'</details>':'';
}
function taskCard(v:EnglishView,key:string,prompt:string,context:string,label:string,options:{contextLabel:string;length:string;instruction?:string;gradingCriteria?:string[];example?:string;number?:number;reference?:any;teaching?:any}) {
  return `<section class="en-prompt-card" aria-labelledby="task-${e(key)}"><div class="en-prompt-meta"><span>${options.number===undefined?'YOUR TASK':'TASK '+options.number}</span><span>${e(options.length)}</span></div><h3 id="task-${e(key)}">${e(prompt)}</h3>${options.instruction?`<p class="en-task-instruction">${e(options.instruction)}</p>`:''}${context?`<aside class="en-prompt-hint"><strong>${e(options.contextLabel)}</strong><p>${e(context)}</p></aside>`:''}${options.gradingCriteria?.length?`<aside class="en-prompt-hint en-grading-criteria"><strong>Grading criteria</strong>${options.gradingCriteria.map(point=>`<p>${e(point)}</p>`).join('')}</aside>`:''}${referencePanel(options.reference)}${options.teaching?button('hint','Rule and another example',`data-key="${key}"`)+((v.attempt as any).revealed?.[key]?`<div class="en-study-rule"><p>${e(options.teaching.rule)}</p><p><strong>Another example:</strong> ${e(options.teaching.example)}</p><small>Try the task above. Answers completed with help return for review.</small></div>`:''):''}${answer(v,key,label)}${options.example?`<details class="en-prompt-example"><summary>See an example (optional)</summary><p>${e(options.example)}</p><small>This is an example. Write your own sentence above.</small></details>`:''}</section>`;
}
function readingExcerpt(step:EnglishReadingStep){
  const terms=[...(step.glossary??[])].sort((a,b)=>b.term.length-a.term.length);
  if(!terms.length)return e(step.text);
  const byTerm=new Map(terms.map(item=>[item.term.toLowerCase(),item.definition]));
  const names=terms.map(({term})=>term.replace(/[.*+?^$\u007b\u007d()|[\]\\]/g,'\\$&')).join('|');
  const matcher=new RegExp('(?<![\\p{L}\\p{N}_])('+names+')(?![\\p{L}\\p{N}_])','giu');
  return step.text.split(matcher).map((part,index)=>{
    const definition=index%2?byTerm.get(part.toLowerCase()):undefined;
    return definition?`<details class="en-reading-term"><summary>${e(part)}</summary><span>${e(definition)}</span></details>`:e(part);
  }).join('');
}
function renderReadingSteps(v:EnglishView){
  const steps=v.lesson.reading.steps||[];
  const index=Math.max(0,steps.findIndex(step=>step.id===v.attempt?.readingStepId));
  const step=steps[index];
  if(!step)return '';
  const question=v.lesson.reading.questions[step.questionIndex];
  const previous=index?button('reading-prev','← Previous excerpt'):'';
  const next=index<steps.length-1?button('reading-next','Next excerpt →'):'<p class="en-reading-finish">Check your answers together below.</p>';
  return `<section class="en-reading-step" aria-labelledby="en-reading-step-title">
    <h2 class="en-reading-step-title" id="en-reading-step-title" tabindex="-1">Reading · ${index+1} of ${steps.length}</h2>
    <div class="en-reading-excerpt" lang="en">${readingExcerpt(step)}</div>
    <section class="en-reading-question" aria-labelledby="task-${e(step.answerKey)}">
      <h3 id="task-${e(step.answerKey)}">${e(question.openPrompt||question.prompt)}</h3>
      <p class="en-task-instruction">${e(question.instruction)}</p>
      ${answer(v,step.answerKey,'Your answer in English')}
    </section>
    <nav class="en-reading-navigation" aria-label="Reading excerpts">${previous}${next}</nav>
  </section>`;
}
type WritingCard=NonNullable<EnglishView['lesson']['writing']['brief']>&{task:string};
function writingCard(v:EnglishView,b:WritingCard){
  const writing=v.lesson.writing;
  const changed=v.attempt?.lessonAdaptations?.at(-1)?.area==='writing';
  const facts=changed
    ?b.situation.split(/(?<=[.!?])\s+(?=[A-Z])/).map(s=>`<li>${e(s)}</li>`).join('')
    :'';
  return `<section class="en-writing-card">
    <header><h3 id="task-writing">${e(b.task)}</h3>
      ${!changed&&v.insights?button('clarify-writing','Clarify task') : ''}</header>
    <div class="en-writing-pair">
      <section><strong>What happened</strong>${facts?'<ul>'+facts+'</ul>':'<p>'+e(b.situation)+'</p>'}</section>
      <section><strong>What to include</strong><ol>${b.requirements.map(point=>'<li>'+e(point)+'</li>').join('')}</ol></section>
    </div>
    <div class="en-writing-footer"><span>Suggested length · ${e(writing.targetWords)} words</span>
      <details><summary>Optional sentence starters</summary>${writing.frames?.map(f=>'<p>'+e(f.label)+' · '+e(f.phrase)+'</p>').join('')||''}</details>
    </div>
  </section>`+answer(v,'writing','Your message to '+b.recipient);
}
function framesBox(title:string,frames:any[]|undefined,subtitle='Use one or two of these patterns in your answer.'){if(!frames?.length)return '';return `<aside class="en-native-frames"><strong>${e(title)}</strong><p>${e(subtitle)}</p><div class="en-frames-grid">${frames.map(f=>`<article class="en-frame-item"><span class="en-frame-label">${e(f.label)}</span><code>${e(f.phrase)}</code><p><em>Example:</em> ${e(f.example)}</p></article>`).join('')}</div></aside>`;}
function catchWordsBox(words:any[]|undefined,includeQuote=true){if(!words?.length)return '';return `<section class="en-catch-words"><h3>Words and phrases in the dialogue</h3><p>Listen to each item, read its meaning, then try to hear it in the dialogue.</p><div class="en-catch-grid">${words.map((w,i)=>`<article class="en-catch-card"><div class="en-catch-top"><strong>${e(w.word)}</strong><span class="en-pos-tag">${e(w.pos)}</span>${button('speak-catch-word','🔊 Listen',`data-index="${i}"`)}</div><p class="en-catch-meaning">${e(w.meaning)}</p>${includeQuote?`<blockquote class="en-catch-quote">“${e(w.quote)}”</blockquote>`: ''}</article>`).join('')}</div></section>`;}
function speakingCase(l:any){if(l.speaking?.scenario){const sc=l.speaking.scenario;return `<div class="en-writing-brief"><strong>${e(sc.layerTitle)}</strong><p>${e(sc.context)}</p><strong>What to explain</strong><p>${e(sc.task)}</p><strong>Key points to cover</strong><ol>${sc.pointsToCover.map((p:string)=>`<li>${e(p)}</li>`).join('')}</ol></div>`;}const c=l.communication;if(!c)return '';return '<div class="en-writing-brief"><strong>Situation for your explanation</strong><p>'+e(c.scene+' '+c.problem)+'</p><strong>A colleague proposes</strong><p>'+e(c.proposal)+'</p><strong>Technical note to consider</strong><p>'+e(c.limitation)+'</p>'+(c.allowOwnScenario?'<small>You may keep your own coherent situation from your earlier draft.</small>':'')+'</div>';}
function speakingOutline(l:any){if(l.speaking?.scenario?.pointsToCover?.length)return l.speaking.scenario.pointsToCover;return l.progressionStage===0?['What is happening in this layer of the concept?','How does the mechanism or fix work?','How would you verify or diagnose it?']:l.progressionStage===1?['What caused the problem?','What should we do next, and why?','How would you check the result?']:l.speaking.outline;}
export function renderAIBlock(v:EnglishView,recordingKey:string){const s=v.attempt as any,l=v.lesson,area=l.blocks[s.blockIndex].id;let html='';if(area==='review')html='<p>Do the task on each card. A labelled hint explains the meaning or situation. Type your answer in the box below it.</p>'+s.reviews.map((r:any,i:number)=>taskCard(v,'review-'+i,r.prompt,r.context||'',r.answerLabel||'Your reply',{number:i+1,contextLabel:(r.focusSkill?'Luna · Extra '+r.focusSkill+' practice · ':'')+(r.contextLabel||'Context — hint'),length:r.responseLength||'Short reply',instruction:r.instruction,example:r.exampleAnswer,reference:r.sourceReference,teaching:r.teaching})).join('')+savedReviewDrafts(s);
 if(area==='vocabulary')html='<p>Write one sentence per word. Use the suggested situation or choose your own.</p>'+l.vocabulary.map((w,i)=>taskCard(v,'vocab-'+i,w.conceptPrompt||('Write ONE sentence using “'+w.en+'” to explain part of '+l.title.toLowerCase()+'.'),(w.pos?'['+w.pos+'] ':'')+(w.definition||''),'Your sentence with “'+w.en+'”',{number:i+1,contextLabel:'Word meaning',length:'1 sentence',instruction:w.idea?'Optional idea · '+w.idea:'Use the word naturally in your own example.',example:w.example})+`<div class="en-inline">${button('speak-word','🔊 Listen to “'+e(w.en)+'”',`data-index="${i}"`)}</div>`).join('')+'<details class="en-optional"><summary>Optional: combine two words in one mini-explanation</summary><p>Write a short paragraph using at least two words from this lesson.</p>'+answer(v,'vocab-example','Your optional paragraph')+'</details>';
  if(area==='reading')html=l.reading.version===2&&l.reading.steps?.length
    ?renderReadingSteps(v)
    :`<p class="en-topic-connection">${e(topicConnection(l))}</p><aside class="en-reading-guide"><strong>${e(l.reading.title||'Layer 1 · How the Concept Works Under the Hood')}${l.reading.genre?' · '+e(l.reading.genre):''}</strong><p>${e(l.reading.guide||'Read how this mechanism works inside a real system, then answer each question below in your own words using the text inputs.')}</p></aside><div class="en-reading">${l.reading.text.split('\n\n').map(p=>'<p>'+e(p)+'</p>').join('')}</div>`+l.reading.questions.map((q,i)=>taskCard(v,'reading-'+i,q.openPrompt||q.prompt,q.hint||q.explanation,'Your answer in English',{number:i+1,contextLabel:q.targetForm?'Target form / concept clue: '+q.targetForm:'Concept clue from the passage',length:'1–2 sentences',instruction:q.instruction||'Answer in your own words using facts from the passage above.',example:q.example})).join('')+taskCard(v,'retell',l.reading.retell,l.concept.summary||l.concept.explanation,'Your synthesis of Layer 1',{number:l.reading.questions.length+1,contextLabel:'Core concept reminder',length:'2–4 sentences',instruction:'Connect the core mechanism and why it matters in your own words.',reference:{kind:'lesson-material',title:l.title,task:l.reading.retell,text:l.reading.text}});
 if(area==='listening'){
   const listening=l.listening;
   const controls=`<div class="en-listening-controls"><label class="en-listening-speed">Playback speed<select data-en-listening-rate>${[0.75,0.85,1].map(rate=>`<option value="${rate}" ${rate===getListeningRate()?'selected':''}>${rate===1?'1× · normal':rate+'× · slower'}</option>`).join('')}</select><small>Cached audio</small></label>${button('listen','▶ Listen to the dialogue')}${button('stop-speech','■ Stop')}${button('audio-unavailable','Use text alternative')}<span class="en-listen-count">Completed listens: <strong>${s.listens} / 1 required</strong></span>${(s.listens>=1||s.listeningUnavailable)&&(!l.connectedPilot||s.listeningUnavailable||Learning.listeningGistPassed(s))?button('transcript','Show transcript'):''}</div>`+(s.transcriptVisible?`<div class="en-reading">${l.listening.dialogue.map(t=>'<p><strong>'+e(t.speaker)+':</strong> '+e(t.text)+'</p>').join('')}</div>`:'')+(s.listeningUnavailable?'<p>Text alternative active: you can read the dialogue transcript above.</p>':'');
   if(listening.version===2){
     const gist=listening.questions[0];
     const ready=Learning.listeningGistPassed(s);
     const saved=s.listeningGist;
     const row=saved?.answers[0];
     const reportMatches=saved?.taskRevision===s.taskRevisions?.listening&&saved?.snapshot===JSON.stringify([['listening-0',s.answers['listening-0']||'']]);
     html=`<aside class="en-reading-guide"><strong>Listen for the main idea</strong><p>Sum up what happens after your first listen. You can replay the dialogue for details.</p></aside>`
       +controls+(listening.catchWords?.length?`<details class="en-optional"><summary>Words from the dialogue</summary>${catchWordsBox(listening.catchWords,false)}</details>`:'');
     const help=l.connectedPilot?s.pilotListening:undefined;
     if(help?.helpOpen){
       const turns=(listening.gistHelpTurns??[]).map(turn=>listening.dialogue[turn-1]).filter(Boolean);
       return html+`<aside class="en-reading-guide">
         <h3>Listen again</h3><p>${e(gist.openPrompt||gist.prompt)}</p>
         ${turns.map(turn=>`<blockquote><strong>${e(turn.speaker)}</strong> ${e(turn.text)}</blockquote>`).join('')}
         ${button('pilot-listening-retry','Try on my own')}
       </aside>`;
     }
     const mainIdea=taskCard(v,'listening-0',gist.openPrompt||gist.prompt,'','Your short summary',{
       contextLabel:'',length:'1–2 short sentences',instruction:gist.instruction||'Summarise the main point in your own words.'
     });
     if(!ready){
       const feedback=row&&reportMatches
         ?`<p class="en-pass-rule" role="status"><strong>Understanding ${e(row.scores.task)}/4.</strong> ${e(row.taskFeedback||row.summary)}</p>`
         :'';
       const clue=help?.failedDrafts.length===2?button('pilot-listening-help','Review the dialogue clue'):'';
       const retryNote=help?.helpedDraft!==undefined?'<p>Write a fresh summary with the clue closed. You can replay the dialogue.</p>':'';
       return html+mainIdea+`<section class="en-section-results"><p>Get at least 3/4 for understanding to open the detail cards.</p>${retryNote}${feedback}${clue}${button('ai-grade','Check my summary',`data-area="listening" ${s.listens||s.listeningUnavailable?'':'disabled'}`)}</section>`;
     }
     html+=`<details class="en-optional"><summary>✓ Main idea · Understanding ${e(row.scores.task)}/4</summary>${mainIdea}</details>`
       +listening.questions.slice(1).map((q,i)=>taskCard(v,'listening-'+(i+1),q.openPrompt||q.prompt,q.hint||'','Your answer',{
         number:i+1,contextLabel:'Where to listen',length:'One short answer',instruction:q.instruction||'Answer with what the speakers said.'
       })).join('');
   }else{
     html=`<aside class="en-reading-guide"><strong>Layer 2 · Live Engineering Troubleshooting in Action</strong><p>${e(listening.context||'Listen to two engineers discussing a practical problem, then answer in your own words.')}</p></aside>`
       +catchWordsBox(listening.catchWords)+controls+listening.questions.map((q,i)=>taskCard(v,'listening-'+i,q.openPrompt||q.prompt,q.hint||q.explanation,'Your answer based on the dialogue',{number:i+1,contextLabel:q.targetForm?'Target expression / form: '+q.targetForm:'Listening clue',length:'1–2 sentences',instruction:q.instruction||'Write your answer in complete English sentences based on what the engineers discussed.',example:q.example})).join('');
   }
 }
 if(area==='grammar'){
   const grammar=l.grammar;
   const introduction=`<aside class="en-reading-guide"><strong>${e(grammar.title)}</strong><p>${e(grammar.explanation)}</p>${grammar.context?`<strong>Today's case</strong><p>${e(grammar.context)}</p>`:''}</aside>`;
   html=introduction+(grammar.exercises.some(q=>q.openPrompt)
     ?grammar.exercises.map((q,i)=>{
       const response=q.responseKind==='question'?'question':'sentence';
       return taskCard(v,'grammar-'+i,q.openPrompt||q.prompt,q.targetForm||q.hint||q.explanation,'Your '+response,{
         number:i+1,contextLabel:'Use this form',length:'1 '+response,
         instruction:q.instruction||'Write one complete '+response+'.',gradingCriteria:q.gradingCriteria,example:q.example,
       });
     }).join('')
     :'<p>Choose one option for each gap, then check your answer.</p>'+choices(v,'grammar'));
 }
 if(area==='speaking')return renderLiveSpeaking(v,recordingKey);
 if(area==='writing'){const b=Learning.writingBrief(l);html=b?.version===2?writingCard(v,b):'<h3>Layer 5 · Practical Implementation &amp; Workflow in English</h3>'+(b?'<p>'+e(b.task)+'</p><div class="en-writing-brief"><strong>'+e(b.layerTitle||'Practical engineering workflow & commands')+'</strong><p>'+e(b.situation)+'</p>'+(b.proposal?'<strong>Practical approach / commands to describe</strong><p>'+e(b.proposal)+'</p>':'')+((l as any).progressionStage>=2&&b.alternative?'<strong>Alternative to compare</strong><p>'+e(b.alternative)+'</p>':'')+'<p><em>'+e(b.purpose)+'</em></p></div><strong>Include these points in your explanation:</strong><ol>'+b.requirements.map((q:string)=>'<li>'+e(q)+'</li>').join('')+'</ol>':'<p>'+e(l.writing.prompt)+'</p>')+framesBox('Writing patterns',l.writing.frames,'Use these patterns to connect the steps in your explanation.')+'<p>Suggested length: '+e(l.writing.targetWords)+' words. Write in your own words.</p>'+answer(v,'writing','Your practical explanation to '+(b?.recipient||'the team'));}
 if(area==='summary'){const dialogue=creditedSpeaking(s);const reports=Object.values(s.aiAssessments||{}) as any[];return '<h3>Your lesson review</h3>'+(dialogue?.status==='ready'?'<p>✓ Speaking goal reached · '+e(dialogue.feedback)+'</p>':dialogue?.status==='wrapped'?'<p>✓ Speaking completed with feedback · '+e(dialogue.feedback)+'</p>':'')+reports.filter(a=>a.taskRevision===s.taskRevisions?.[a.area]&&(a.area!=='speaking'||!dialogue)).map(a=>`<p>${e(a.area)}: ${a.score}/100 · ${a.passed?'requirements met':'revision needed'}</p>`).join('')+'<p>AI grades are estimates of this work. Review the individual feedback; there is no automatic CEFR certification.</p>'+reports.map(a=>blockLearning(v,a.area)).join('')+coachingTools(v);}
 const graded=['review','vocabulary','reading','listening','grammar','speaking','writing'].includes(area)&&
   (area!=='grammar'||l.grammar.exercises.some(q=>q.openPrompt));
 return html+(graded?`<section class="en-section-results"><p class="en-pass-rule">${area==='listening'&&l.listening.version===2?'Each detail needs at least 50/100 and task fulfilment 3/4.':'Every answer needs at least 50/100 and task fulfilment 3/4.'}</p>${button('ai-grade','Check new or edited answers',`data-area="${area}"`)}${assessment(v,area,true)}</section>`:'')+blockLearning(v,area);
}
export function renderAISettings(config:any){const ids=LUNA_PROVIDERS,order=[...new Set<LunaProvider>([...(config?.order||[]).filter((id:LunaProvider)=>ids.includes(id)),...ids])],selected=order[0];return `<section class="en-screen panel" id="en-ai-settings" lang="en"><details><summary>AI settings · shared with Recall</summary><p>Keys stay on this PC and are shared with the browser. Only submitted work and recordings chosen for transcription go to configured providers.</p><p>${config?.providers?.map((p:any)=>e(p.id)+': '+(p.configured?'key saved':'no key yet')+' · '+e(p.model)).join(' · ')||'Add your provider key and select a model.'}</p><section class="en-connection-status" aria-label="API connection status"><h3>Connection check</h3><p>The test checks the selected provider and its saved models directly.</p>${config?.providers?.filter((p:any)=>p.configured).map((p:any)=>(p.checks||[{model:p.model}]).map((c:any)=>`<p><strong>${e(p.id)} · ${e(c.model)}: ${c.ok===true?'✓ Connected':c.ok===false?'✗ Failed':'Untested'}</strong>${c.checkedAt?'<br><small>'+e(new Date(c.checkedAt).toLocaleString())+'</small>':''}${c.message?'<br>'+e(c.message):''}</p>`).join('')).join('')||'<p>Save the API key first.</p>'}</section><label>Provider<select id="en-ai-provider">${ids.map(id=>`<option value="${id}" ${id===selected?'selected':''}>${id==='openai'?'OpenAI · GPT / Luna':id==='opencode-go'?'OpenCode Go':id==='xai'?'Grok · xAI':id}</option>`).join('')}</select></label><label>API key (leave blank to keep saved key)<input type="password" id="en-ai-key" autocomplete="off"></label><label>Text model<input id="en-ai-model" list="en-ai-model-options" value="${e(config?.providers?.find((p:any)=>p.id===selected)?.model||'')}" placeholder="OpenAI default: gpt-6-luna"></label><datalist id="en-ai-model-options">${(selected==='openai'?['gpt-6-luna','gpt-5.4-mini','gpt-5.6-luna','gpt-5.6-terra','gpt-5.6-sol','gpt-6.1-terra','gpt-6.1-sol','gpt-6-astra']:[config?.providers?.find((p:any)=>p.id===selected)?.model||'']).filter(Boolean).map(id=>`<option value="${id}"></option>`).join('')}</datalist>${effortMarkup('en-ai-effort','Reasoning effort','Auto')}${button('ai-models','List available models')}<pre id="en-ai-models"></pre><fieldset class="en-provider-order"><legend>Text provider order</legend><p>Move providers up or down. Recall starts with the first connected provider in the list.</p><ol id="en-ai-provider-order" class="ai-provider-order">${providerOrderRows(order,id=>!!config?.providers?.find((provider:any)=>provider.id===id)?.configured,true)}</ol><input id="en-ai-order" type="hidden" value="${e(order.join(','))}"></fieldset><p>For Luna on Go, select OpenCode Go, save your Go key and choose gpt-6-luna.</p><section class="en-hybrid-settings"><h3>Hybrid routing · regular and complex tasks</h3><label><input type="checkbox" id="en-ai-hybrid" ${config?.hybridRouting?'checked':''}> Use a promotional model for regular checks and Luna for speaking, writing and weekly simulations</label><label>Model for regular checks<input id="en-ai-regular-model" value="${e(config?.openaiRegularModel||'gpt-5.4-mini')}" list="en-ai-regular-options"></label><datalist id="en-ai-regular-options">${['gpt-5.4-mini','gpt-5-mini','gpt-4.1-mini','gpt-4o-mini'].map(id=>`<option value="${id}"></option>`).join('')}</datalist><label>Model for complex checks<input id="en-ai-heavy-model" value="${e(config?.openaiHeavyModel||'gpt-6-luna')}"></label><label><input type="checkbox" id="en-ai-enrolled" ${config?.complimentaryEnrolled?'checked':''}> My OpenAI project is enrolled in the promotional token program</label><p>Confirm enrollment after setting it up with OpenAI. This checkbox records that confirmation in Recall.</p><details><summary>Local daily token budgets</summary><label>Mini group budget<input type="number" id="en-ai-mini-budget" min="1000" max="2500000" value="${e(config?.openaiMiniBudget||2000000)}"></label><label>Standard group budget, including Luna 6<input type="number" id="en-ai-standard-budget" min="1000" max="250000" value="${e(config?.openaiStandardBudget||200000)}"></label><p>Tokens used by Recall today: mini — ${e(config?.openaiUsage?.used?.mini??0)}, standard — ${e(config?.openaiUsage?.used?.standard??0)} tokens. Resets at 00:00 UTC.</p><p>Recall counts its own requests. Other apps can use the same promotional quota, and OpenAI may charge for usage beyond it. Recall reserves tokens for each reply and stops OpenAI requests at the local limit.</p></details><p>Hybrid routing chooses the OpenAI model when OpenAI is reached in the provider order. Multiple-choice checks run locally.</p></section><label><input type="checkbox" id="en-ai-fallback" ${config?.automaticFallback!==false?'checked':''}> Try the next configured text provider after a limit or error</label><p>Recall shows why it switched and which model replied. Each provider has its own rates and limits.</p><label><input type="checkbox" id="en-ai-cloud" ${config?.cloudVoice!==false?'checked':''}> Use cloud listening voices (Gemini, then Groq; local fallback)</label><p>Text grading and task hints use the configured provider order. Transcription and listening use their own audio providers.</p>${button('ai-save','Save keys and settings')}${button('ai-test','Test connection')}${button('ai-status','Refresh status')}<p>Save your changes first. The test uses a short request without your lesson answers and uses tokens. Hybrid mode tests both OpenAI models.</p>${config?.browser?button('ai-import-legacy','Import previous browser keys'):''}<label><input type="checkbox" id="en-translation-groq-free" ${config?.translationGroqFreeConfirmed?'checked':''}> I confirm that my Groq account is on the free tier. Enable it for selected text.</label><small>The Dictionary checks local entries first. Selected-text tools follow the text provider order. OpenAI uses promotional Luna within the local budget. Groq requires free-tier confirmation and OpenRouter uses a zero-price route.</small><p>OpenRouter accepts only openrouter/free or :free models. Keys are excluded from learning progress exports.</p></details></section>`;}

export function renderSharedAISettings(){
  return `<section class="en-screen panel" id="en-ai-settings" lang="en">
    ${button('shared-ai-settings','Open shared AI settings')}
  </section>`;
}

export function renderAIPractice(v:EnglishView){const p=v.run!.payload.practice as any;if(!p)return '';return '<h3>Use it in your own words</h3><p>'+e(p.prompt)+'</p><textarea rows="6" data-en-answer="practice" maxlength="12000">'+e(p.value)+'</textarea>'+button('ai-grade','Review my response','data-area="practice"')+assessment({...v,attempt:{aiAssessments:{practice:p.aiAssessment}}} as any,'practice')+(p.result?.correct?button('practice-next','Next practice'):'');}

export function renderAIReport(a:any){return assessment({attempt:{aiAssessments:{[a.area]:a}}} as any,a.area);}


export function renderCompletedCoaching(attempt:any){return attempt?.status==='completed'?coachingTools({attempt} as EnglishView):'';}

export function bindEnglishReasoning(root:HTMLElement,config:any){
  const orderList=root.querySelector<HTMLOListElement>('#en-ai-provider-order');
  const orderField=root.querySelector<HTMLInputElement>('#en-ai-order');
  if(orderList&&orderField)bindProviderOrder(orderList,order=>{orderField.value=order.join(',');});
  const provider=root.querySelector<HTMLSelectElement>('#en-ai-provider');
  const model=root.querySelector<HTMLInputElement>('#en-ai-model');
  if(!provider||!model)return;
  const slider=bindEffort('en-ai-effort',true);
  const update=(useSaved=false)=>{
    const id=provider.value as LunaProvider;
    slider.set(supportedEfforts(id,model.value),useSaved?config?.providers?.find((entry:any)=>entry.id===id)?.effort:slider.value());
  };
  provider.addEventListener('change',()=>{
    const id=provider.value as LunaProvider;
    const selected=config?.providers?.find((entry:any)=>entry.id===id);
    const key=root.querySelector<HTMLInputElement>('#en-ai-key');
    if(key)key.value='';
    model.value=selected?.model??(id==='opencode-go'||id==='openai'?'gpt-6-luna':'');
    const examples=id==='opencode-go'?['gpt-6-luna','gpt-5.6-luna']:id==='openai'?['gpt-6-luna','gpt-5.4-mini','gpt-5.6-luna']:[model.value];
    const options=root.querySelector('#en-ai-model-options');
    if(options)options.replaceChildren(...examples.filter(Boolean).map(name=>new Option(name,name)));
    update(true);
  });
  model.addEventListener('input',()=>update());
  update(true);
}
