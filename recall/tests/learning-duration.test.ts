import {PracticeTimer} from '../src/core/practice-timer';
import {lunaSendKey} from '../../shared/luna-chat';
import assert from 'node:assert/strict';
import test from 'node:test';
import {LEARNING_TRACKS,minuteMs,trackDuration,trackMode,validDurations,validTrackModes} from '../src/core/tracks';
import {canSurrender} from '../src/core/session';
import type {SessionRecord} from '../src/core/contracts';
import {EnglishController,newEnglishDocument,validateEnglishDocument} from '../src/modules/english/controller';

test('Learning tracks have independent defaults and validate whole-minute settings',()=>{
  assert.deepEqual(LEARNING_TRACKS.map(({id})=>trackDuration(id)),[15,55,60,20,20,45,30]);
  const configured={postgresql:12,english:75,nodejs:25};
  assert.equal(validDurations(configured),true);
  assert.deepEqual(LEARNING_TRACKS.map(({id})=>trackDuration(id,configured)),[12,75,25,20,20,45,30]);
  assert.equal(trackDuration('postgresql',{english:75}),15);
  for(const invalid of [{postgresql:0},{nodejs:121},{english:'55'},{english:30.5},{unknown:40},[]]){
    assert.equal(validDurations(invalid),false);
  }
});

test('SQL early exit always requires 15 active minutes, independent of the practice target',()=>{
  const session={activeMs:12*minuteMs-1,durationMinutes:12} as SessionRecord;
  assert.equal(canSurrender(session),false);
  session.activeMs++;
  assert.equal(canSurrender(session),false);
  delete session.durationMinutes;
  assert.equal(canSurrender(session),false);
  session.activeMs=15*minuteMs;
  assert.equal(canSurrender(session),true);
});

test('English applies the setting to new sessions and preserves the ongoing budget across restart',()=>{
  let now=new Date('2026-11-21T17:30:00Z'),configured=75;
  const first=new EnglishController(newEnglishDocument(now),()=>now,()=>configured);
  first.start();
  assert.equal(first.view().targetMs,75*minuteMs);
  first.day().activeMs=60*minuteMs;
  first.dispatch({type:'answer',key:'review-0',value:'My saved answer.'});
  first.pause();
  configured=35;
  const resumed=new EnglishController(validateEnglishDocument(first.document),()=>now,()=>configured);
  resumed.start();
  assert.equal(resumed.view().targetMs,75*minuteMs);
  assert.equal(resumed.snapshot()?.payload.overtimeBlock,undefined);
  resumed.day().activeMs=75*minuteMs-1000;
  resumed.tick(1000,{active:true});
  assert.equal(resumed.snapshot()?.payload.overtimeBlock,0);
  resumed.dispatch({type:'save-and-exit'});
  now=new Date(now.getTime()+24*60*minuteMs);
  resumed.start();
  assert.equal(resumed.view().targetMs,35*minuteMs);
  assert.equal(resumed.view().attempt?.answers['review-0'],'My saved answer.');
});

test('A shared practice timer hides exit until 15 active minutes and skips time spent paused',()=>{
  const timer=new PracticeTimer(5);
  timer.credit(14*minuteMs);
  assert.equal(timer.view(10).canExit,false);
  timer.pause(false,10,1000);
  assert.equal(timer.view(10).pausedUntil,601000);
  timer.credit(30*minuteMs);
  assert.equal(timer.view(10).activeMs,14*minuteMs);
  timer.tick(601000,true);
  assert.equal(timer.view(10).pausedUntil,undefined);
  assert.equal(timer.view(10).activeMs,14*minuteMs);
  timer.credit(minuteMs);
  assert.equal(timer.view(10).canExit,true);
  assert.equal(timer.expired,true);
});

test('Luna uses Ctrl+Enter for text and Enter for code, with IME and newline shortcuts preserved',()=>{
  const event={key:'Enter',shiftKey:false,ctrlKey:false,altKey:false,metaKey:false,isComposing:false,repeat:false};
  assert.equal(lunaSendKey(event,'code'),true);
  assert.equal(lunaSendKey(event,'text'),false);
  assert.equal(lunaSendKey({...event,ctrlKey:true},'text'),true);
  assert.equal(lunaSendKey({...event,ctrlKey:true},'code'),false);
  assert.equal(lunaSendKey({...event,shiftKey:true},'code'),false);
  assert.equal(lunaSendKey({...event,isComposing:true},'code'),false);
});


test('Recall defaults to four scheduled tracks and three self-paced courses',()=>{
  assert.deepEqual(LEARNING_TRACKS.map(({id})=>trackMode(id)),['daily','daily','daily','course','course','course','daily']);
  assert.equal(trackMode('git',{git:'daily'}),'daily');
  assert.equal(trackMode('english',{english:'course'}),'course');
  assert.equal(validTrackModes({git:'daily',english:'course'}),true);
  assert.equal(validTrackModes({git:'automatic'}),false);
  assert.equal(validTrackModes({invalid:'course'}),false);
});

test('self-paced practice records time and can close immediately without a countdown',()=>{
  const timer=new PracticeTimer(null);
  assert.equal(timer.canExit,true);
  assert.equal(timer.view(10).timed,false);
  timer.pause(false,10,1000);
  assert.equal(timer.view(10).pausedUntil,undefined);
  assert.equal(timer.credit(3*60*minuteMs),3*60*minuteMs);
  assert.equal(timer.view(10).activeMs,3*60*minuteMs);
  assert.equal(timer.expired,false);
});
