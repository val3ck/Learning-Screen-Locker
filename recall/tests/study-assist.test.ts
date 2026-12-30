import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { applyNodeReviewDecision, applyNodeReviewVote, NodeIdlePause, nodeHelperSettings } from '../src/core/node-helper';
import {AssistGate,AssistReminder,assistLineRange,assistTiming,reminderIntent,bitmapDiffRatio,defaultAssistFeatures,idleReminderText,normalizeAssistSettings,parseModelJson,StuckDetector,assistTargetSelector,assistOpenActionVisible,isAvailableCaptureChoice,captureModeForChoice,englishDraftHint,matchAssistDisplay,restoreAssistCaptureMode,recordObservedCheck,shouldNotifyCheckComplete} from '../src/core/study-assist';

test('Only notify about completed checks while the Recall window is in the background', () => {
  const active = {isVisible:()=>true, isMinimized:()=>false, isFocused:()=>true, isDestroyed:()=>false};
  assert.equal(shouldNotifyCheckComplete(active), false);
  assert.equal(shouldNotifyCheckComplete({...active, isFocused:()=>false}), true);
  assert.equal(shouldNotifyCheckComplete({...active, isMinimized:()=>true}), true);
  assert.equal(shouldNotifyCheckComplete({...active, isVisible:()=>false}), true);
  assert.equal(shouldNotifyCheckComplete({...active, isDestroyed:()=>true, isVisible:()=>false}), false);
  assert.equal(shouldNotifyCheckComplete(null), false);
});

test('Node auto-pause countdown starts when the reminder is visible and can be cancelled', () => {
  const pause = new NodeIdlePause();
  assert.equal(pause.due(299_000, 299), false);
  assert.equal(pause.due(300_000, 300), true);
  assert.equal(pause.expired(345_000), false);
  pause.shown(345_000, true);
  assert.equal(pause.expired(374_999), false);
  assert.equal(pause.expired(375_000), true);
  pause.answer('open', 374_999);
  assert.equal(pause.expired(375_000), false);
  assert.equal(pause.due(475_000, 475), false);
  assert.equal(pause.due(476_000, 0), false);
  assert.equal(pause.due(776_000, 300), true);
  assert.equal(nodeHelperSettings({autoPause:false, limit:0}).autoPause,false);
  assert.equal(nodeHelperSettings({limit:0}).limit,20);
});

test('assessment journal lets the learner correct a fairness mark and counts current votes only',()=>{
  const entries=[{id:'a',lessonId:'one',feedback:'fair'},{id:'b',lessonId:'two',feedback:'unfair'}];
  const corrected=applyNodeReviewVote(entries,'one','a','unfair');
  assert.equal(corrected.fair,0);assert.equal(corrected.unfair,2);assert.equal(entries[0].feedback,'fair');
  assert.throws(()=>applyNodeReviewVote(entries,'two','a','fair'));
});

test('applying an independent review updates the audit journal without mutating the prior entry',()=>{
  const entries=[{id:'a',lessonId:'one',finalScore:96,adjustment:{previousScore:96,proposedScore:65,applied:false}}];
  const updated=applyNodeReviewDecision(entries,'one','a');
  assert.equal(updated[0].finalScore,65);
  assert.deepEqual(updated[0].adjustment,{previousScore:96,proposedScore:65,applied:true});
  assert.equal(updated[0].learnerDecision,'applied-second-review');
  assert.equal(entries[0].finalScore,96);
  assert.throws(()=>applyNodeReviewDecision(updated,'one','a'));
});

const evidence={scope:'task1',revision:'first',problem:'column',course:'SQL',task:'Return names',detail:'columns differ',hint:'Check the requested names.'};

test('Study suggestions wait for a stable checked revision and ignore late responses',()=>{
  const gate=new AssistGate();
  gate.observe(evidence,0);
  assert.equal(gate.ready(assistTiming.grace-1),undefined);
  const edited={...evidence,revision:'second'};
  gate.observe(edited,assistTiming.grace-1);
  assert.equal(gate.matches(evidence),false);
  assert.equal(gate.ready(assistTiming.grace),undefined);
  assert.deepEqual(gate.ready(assistTiming.grace*2),edited);
  gate.consume(edited);
  assert.equal(gate.ready(assistTiming.grace*3),undefined);
  gate.reset();
  assert.equal(gate.matches(edited),false);
});

test('A reminder waits five minutes, repeats once and respects session mute',()=>{
  const reminder=new AssistReminder();
  assert.equal(reminder.due(0,true,false),undefined);
  assert.equal(reminder.due(assistTiming.idle-1,true,false),undefined);
  assert.equal(reminder.due(assistTiming.idle,true,false),'first');
  assert.equal(reminder.due(assistTiming.idle+assistTiming.repeat,true,false),'repeat');
  assert.equal(reminder.due(3_000_000,true,false),undefined);
  reminder.mute();
  reminder.due(4_000_000,true,true);
  assert.equal(reminder.due(5_000_000,true,false),undefined);
  reminder.reset();
  reminder.due(6_000_000,true,false);
  assert.equal(reminder.due(7_000_000,false,false),undefined);
  assert.equal(reminder.due(8_000_000,true,false),undefined);
  assert.equal(reminderIntent('Не нагадуй до кінця заняття'),'mute');
  assert.equal(reminderIntent('Нагадай через 5 хв'),'snooze');
});

test('AI Helper parses plain, fenced, and embedded JSON but rejects malformed output',()=>{
  assert.deepEqual(parseModelJson('{"ok":true}'),{ok:true});
  assert.deepEqual(parseModelJson('```json\n{"ok":true}\n```'),{ok:true});
  assert.deepEqual(parseModelJson('Result: {"ok":true} thanks'),{ok:true});
  assert.equal(parseModelJson('not json'),undefined);
});

test('bitmap diff ignores a cursor blink and detects meaningful screen changes',()=>{
  const base=new Uint8Array(32*18*4),same=new Uint8Array(base),cursor=new Uint8Array(base),changed=new Uint8Array(base);
  cursor.set([255,255,255,255],4*100);
  for(let i=0;i<changed.length;i+=4)changed.set([255,255,255,255],i);
  assert.equal(bitmapDiffRatio(base,same),0);
  assert.ok(bitmapDiffRatio(base,cursor)<0.015);
  assert.ok(bitmapDiffRatio(base,changed)>0.015);
});

test('StuckDetector waits for repeated errors or sustained stagnation and applies hint cooldowns',()=>{
  const detector=new StuckDetector(),screen=new Uint8Array(32*18*4);
  assert.deepEqual(detector.recordCheck('task',false,'same error',0),{repeated:false,count:1});
  assert.equal(detector.observeFrame('task',screen,0).shouldAnalyze,false);
  assert.deepEqual(detector.recordCheck('task',false,'same error',1),{repeated:true,count:2});
  assert.deepEqual(detector.observeFrame('task',screen,2),{shouldAnalyze:true,reason:'repeated-error'});
  assert.equal(detector.observeFrame('task',screen,10).shouldAnalyze,false);

  detector.clearScope('task');
  assert.equal(detector.observeFrame('stagnant',screen,0).shouldAnalyze,false);
  assert.deepEqual(detector.observeFrame('stagnant',screen,45_000),{shouldAnalyze:true,reason:'stagnant-screen'});
  assert.equal(detector.observeFrame('stagnant',screen,60_000).shouldAnalyze,false);
  const next=new Uint8Array(screen);next[0]=255;
  assert.equal(detector.observeFrame('stagnant',next,90_000,{attemptRevision:'edited'}).shouldAnalyze,false);

  assert.equal(detector.canShow('task','same hint',0),true);
  detector.markShown('task','same hint',0);
  assert.equal(detector.canShow('task','same hint',1),false);
  assert.equal(detector.canShow('task','different hint',1),true);
  assert.equal(detector.canShow('task','same hint',assistTiming.cooldown),true);
});

test('Observed failures count once per check and deduplicate the coordinator copy',()=>{
  const detector=new StuckDetector();
  const direct={...evidence,problem:'AssertionError: expected 4'};
  assert.deepEqual(recordObservedCheck(detector,direct,0),{repeated:false,count:1});
  assert.deepEqual(recordObservedCheck(detector,direct,1),{repeated:true,count:2});
  const checked={...evidence,problem:'line 8',exercise:{course:'Node.js',lessonId:'lesson',taskId:'task',scope:'node:lesson',prompt:'Task',answer:'code',previousAttempts:[],updatedAt:'check-1',checkResult:{passed:false,summary:'review failed',problem:'same issue'}}};
  assert.deepEqual(detector.recordCheck('node:lesson',false,'same issue',2,'check-1'),{repeated:false,count:1});
  assert.deepEqual(recordObservedCheck(detector,checked,3),{repeated:false,count:1});
  assert.deepEqual(recordObservedCheck(detector,{...checked,exercise:{...checked.exercise,updatedAt:'check-2'}},4),{repeated:true,count:2});
});

test('AI Helper settings default to the Recall window and validate subfeatures and version limits',()=>{
  const defaults=normalizeAssistSettings({});
  assert.equal(defaults.captureMode,'recall-window');
  assert.equal(defaults.nodeCaptureMode,'recall-window');
  assert.deepEqual(defaults.features,defaultAssistFeatures);
  assert.equal(normalizeAssistSettings({versions:1,captureMode:'none',features:{hints:false}}).versions,1);
  assert.equal(normalizeAssistSettings({versions:20}).versions,20);
  assert.equal(normalizeAssistSettings({versions:21}).versions,5);
  assert.equal(normalizeAssistSettings({features:{hints:false}}).features.hints,false);
  assert.equal(normalizeAssistSettings({features:{hints:false}}).features.mcp,true);
});

test('Assist highlighting resolves only safe targets and reports actionable toasts',()=>{
  assert.equal(assistTargetSelector({key:'feedback'}),'[data-ai-target="feedback"],[data-en-answer="feedback"]');
  assert.equal(assistTargetSelector({selector:'.feedback'}),'.feedback');
  assert.equal(assistTargetSelector({selector:'body > *'}),undefined);
  assert.equal(assistTargetSelector({line:12}),'[data-review-line="12"],[data-ai-target="answer"],[data-ai-target="editor"],textarea,[contenteditable="true"],.monaco-editor');
  assert.equal(assistOpenActionVisible({preview:false,hasAction:true}),true);
  assert.equal(assistOpenActionVisible({preview:false}),false);
  assert.equal(assistOpenActionVisible({preview:true,target:{key:'feedback'},hasAction:true}),false);
});

test('Docker, Daily Tickets and SQL renderers subscribe to highlights and expose stable task targets',()=>{
  const docker=readFileSync(new URL('../src/docker-course/app.ts',import.meta.url),'utf8');
  const dockerWindow=readFileSync(new URL('../electron/docker-course-window.ts',import.meta.url),'utf8');
  const tickets=readFileSync(new URL('../src/daily-tickets/app.ts',import.meta.url),'utf8');
  const sql=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
  const bridge=readFileSync(new URL('../electron/assist-preload-bridge.ts',import.meta.url),'utf8');
  const nodePreload=readFileSync(new URL('../electron/node-night-preload.ts',import.meta.url),'utf8');
  for(const app of [docker,tickets]){
    assert.match(app,/showAssistHighlight/);
    assert.match(app,/onAssistHighlight\(/);
  }
  assert.match(docker,/onAssistTarget\?\.\(target=>\{[\s\S]*showAssistHighlight\(target\?\?fallback\)/);
  assert.match(dockerWindow,/target=>this\.focusReport\(target\)/);
  assert.match(sql,/data-ai-target="prompt"/);
  assert.match(sql,/data-ai-target="feedback"/);
  assert.match(bridge,/if\(listeners\.size\).*listener\(target\).*else draw\(target\)/);
  assert.match(nodePreload,/createAssistPageBridge\(\)/);
  assert.match(nodePreload,/recall:node-assist-target/);
});

test('Node line targets select the requested line and capture modes do not leak between courses',()=>{
  assert.deepEqual(assistLineRange('const first = 1;\nreturn first;\n',2),{start:17,end:30});
  assert.deepEqual(assistLineRange('one\n\nthree',2),{start:4,end:4});
  assert.equal(assistLineRange('one',2),undefined);
  const nodeNight=readFileSync(new URL('../electron/node-night.ts',import.meta.url),'utf8');
  const coordinator=readFileSync(new URL('../electron/assist-coordinator.ts',import.meta.url),'utf8');
  const preload=readFileSync(new URL('../electron/node-night-preload.ts',import.meta.url),'utf8');
  const bridge=readFileSync(new URL('../electron/assist-preload-bridge.ts',import.meta.url),'utf8');
  assert.match(nodeNight,/assist\?\.nodeReminder\(state\.sessionId, this\.browser!, title,/);
  assert.doesNotMatch(nodeNight,/\.inspectNode\(/);
  assert.match(nodeNight,/webContents\.send\('recall:node-assist-target',\{line\}\)/);
  assert.match(coordinator,/\.courseReminder\(/);
  const assist=readFileSync(new URL('../electron/study-assist.ts',import.meta.url),'utf8');
  assert.match(assist,/this\.courseReminder\(scope, 'Node\.js'/);
  assert.doesNotMatch(assist,/capturePage\(|watchDesktop\(|inspectEnglishDraft\(|fetch\(/);
  assert.match(assist,/this\.desktopDisplay\(node\)/);
  assert.match(assist,/const node = course === 'Node\.js'/);
  assert.match(preload,/setSelectionRange\(range\.start,range\.end\)/);
  assert.match(bridge,/assistLineRange\(element\.value,target\.line\)/);
});

test('Settings expose a manual assist-version form wired to the existing commit API',()=>{
  const main=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
  assert.match(main,/id="assist-version-form"/);
  assert.match(main,/contentLabel\.textContent=kind\.value==='prompt'\?'Текст промпта ШІ':kind\.value==='hint'\?'Текст підказки':'Умова вправи'/);
  assert.match(main,/id="assist-version-kind"[\s\S]*value="prompt"[\s\S]*value="hint"[\s\S]*value="exercise"/);
  assert.match(main,/assistVersionsCommit\(\{\.\.\.content,scope,changeNote:/);
  assert.match(main,/Створи першу у формі вище/);
});

test('Capture source choice accepts listed windows and screens while keeping course modes separate',()=>{
  assert.equal(isAvailableCaptureChoice('window:one','window:one'),true);
  assert.equal(isAvailableCaptureChoice('screen:one','screen:one'),true);
  assert.equal(isAvailableCaptureChoice('window:missing','screen:one'),false);
  assert.equal(captureModeForChoice('lesson'),'recall-window');
  assert.equal(captureModeForChoice(null),'none');
  assert.equal(restoreAssistCaptureMode('selected-screen'),'selected-screen');
  assert.equal(restoreAssistCaptureMode('none'),'none');
  const settings=normalizeAssistSettings({captureMode:'none',nodeCaptureMode:'selected-screen'});
  assert.equal(settings.captureMode,'none');
  assert.equal(settings.nodeCaptureMode,'selected-screen');
});

test('Only AssistCoordinator owns the five-minute external-course idle reminder',()=>{
  const docker=readFileSync(new URL('../electron/docker-course-window.ts',import.meta.url),'utf8');
  const main=readFileSync(new URL('../electron/main.ts',import.meta.url),'utf8');
  const assist=readFileSync(new URL('../electron/study-assist.ts',import.meta.url),'utf8');
  assert.doesNotMatch(docker,/AssistReminder|reminder\.due\(/);
  assert.doesNotMatch(main,/folderReminder|folderDue/);
  assert.match(main,/assistCoordinator\?\.tickIdle\(\)/);
  assert.match(assist,/recordObservedCheck\(this\.detector, evidence, Date\.now\(\)\)/);
});

test('Idle nudges stay neutral in Recall and use selected-screen context only when allowed',()=>{
  const neutral=idleReminderText('recall-window','SQL','Joins');
  assert.match(neutral,/SQL/);
  assert.doesNotMatch(neutral,/Бачу, що відволікся/);
  assert.match(idleReminderText('none','English'),/English/);
  assert.match(idleReminderText('selected-screen','Docker','Volumes','граєш'),/граєш/);
  assert.match(idleReminderText('selected-screen','Docker'),/Docker/);
  assert.doesNotMatch(idleReminderText('recall-window','Docker',undefined,'відкритий термінал',false),/термінал|паузу/);
});


test('Restoring an authorized screen ignores source order and refuses ambiguous replacement',()=>{
  const saved={id:'21',label:'Test secondary',width:1920,height:1080,identifiable:true};
  assert.deepEqual(matchAssistDisplay(saved,[{...saved,id:'22',label:'Main'},saved]),saved);
  const renamedId={...saved,id:'23'};
  assert.deepEqual(matchAssistDisplay(saved,[renamedId]),renamedId);
  assert.equal(matchAssistDisplay(saved,[renamedId,{...saved,id:'24'}]),undefined);
  assert.equal(matchAssistDisplay({...saved,identifiable:false},[renamedId]),undefined);
  assert.equal(matchAssistDisplay(saved,[{...saved,label:'Other display'}]),undefined);
  assert.deepEqual(normalizeAssistSettings({captureMode:'selected-screen',selectedDisplay:saved}).selectedDisplay,saved);
  assert.equal(normalizeAssistSettings({captureMode:'none',selectedDisplay:saved}).selectedDisplay,undefined);
});

test('The English draft hint anchors the exact repeated word to its current card',()=>{
  const draft='We are getting feedback. We may work longer and getting fewer results.';
  const hint=englishDraftHint(draft,'vocab-1')!;
  assert.equal(hint.target.key,'vocab-1');
  assert.equal(hint.target.offset,draft.lastIndexOf('getting'));
  assert.equal(englishDraftHint('We may work longer and get fewer results.','vocab-1'),undefined);
  assert.equal(englishDraftHint('We may work longer, and getting feedback helps.','vocab-1'),undefined);
});
