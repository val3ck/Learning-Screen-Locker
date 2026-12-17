import test from 'node:test';
import assert from 'node:assert/strict';
import { applyNodeReviewDecision, applyNodeReviewVote, NodeIdlePause, nodeHelperSettings } from '../src/core/node-helper';
import {AssistGate,AssistReminder,assistTiming,reminderIntent,bitmapDiffRatio,defaultAssistFeatures,idleReminderText,normalizeAssistSettings,parseModelJson,StuckDetector} from '../src/core/study-assist';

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

test('AI Helper settings default to the Recall window and validate subfeatures and version limits',()=>{
  const defaults=normalizeAssistSettings({});
  assert.equal(defaults.captureMode,'recall-window');
  assert.deepEqual(defaults.features,defaultAssistFeatures);
  assert.equal(normalizeAssistSettings({versions:1,captureMode:'none',features:{hints:false}}).versions,1);
  assert.equal(normalizeAssistSettings({versions:20}).versions,20);
  assert.equal(normalizeAssistSettings({versions:21}).versions,5);
  assert.equal(normalizeAssistSettings({features:{hints:false}}).features.hints,false);
  assert.equal(normalizeAssistSettings({features:{hints:false}}).features.mcp,true);
});

test('Idle nudges stay neutral in Recall and use selected-screen context only when allowed',()=>{
  const neutral=idleReminderText('recall-window','SQL','Joins');
  assert.match(neutral,/SQL/);
  assert.doesNotMatch(neutral,/Бачу, що відволікся/);
  assert.match(idleReminderText('none','English'),/English/);
  assert.match(idleReminderText('selected-screen','Docker','Volumes','граєш'),/граєш/);
  assert.match(idleReminderText('selected-screen','Docker'),/Docker/);
});
