import test from 'node:test';
import assert from 'node:assert/strict';
import {AssistGate,AssistReminder,assistTiming,reminderIntent} from '../src/core/study-assist';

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
