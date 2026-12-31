import test from 'node:test';
import assert from 'node:assert/strict';
import Coaching from '../integration/english-coaching.cjs';
import P from '../integration/english-ai-prompts.cjs';
import {EnglishController} from '../src/modules/english/controller';
import * as Course from '../src/modules/english/vendor/course';
import type {EnglishLesson} from '../src/modules/english/types';
import {areaItems} from '../src/modules/english/vendor/learning';
import {dialogueKey} from '../src/modules/english/dialogue';
import {speakWithLuna} from '../electron/english-dialogue';

const lessons:EnglishLesson[]=Course.lessons;
const question='Глянь тепер';
function input(context:any,opts={},q=question){
  return JSON.parse(P.helpPrompt({...context,...opts},q).user);
}

test('Across all English lessons, a short follow-up includes precisely the selected draft or the entire requested block',()=>{
  const controller=new EnglishController();
  controller.start('demo');
  const s=controller.document.course.activeSession!;
  assert.equal(lessons.length,84);
  for(const lesson of lessons){
    s.lesson=structuredClone(lesson);
    s.lessonId=lesson.id;
    for(const area of ['review','vocabulary','reading','listening','grammar','writing']){
      const items=areaItems(s,area).map((a:{key:string})=>({...a,text:'draft['+a.key+']'}));
      assert.ok(items.length>0,lesson.id+' '+area);
      const context=(key:string)=>Coaching.tutorContext(P.context(lesson,area,items),s,key);
      const all=context('__block__');
      assert.deepEqual(input(all,{lunaMinimal:true}).instructions.map((a:any)=>a.draft),items.map((a:any)=>a.text));
      for(const item of items){
        const focused=input(context(item.key));
        assert.equal(focused.coaching.currentDraft,item.text);
        assert.deepEqual(focused.instructions.map((a:any)=>a.key),[item.key]);
        assert.equal(focused.instructions[0].draft,undefined);
      }
    }
  }
});

test('Whole-block chat reflects edits and keeps drafts out of selection-only and side questions',()=>{
  const s={lesson:lessons[7],answers:{}};
  const items=areaItems(s,'grammar').map((a:{key:string})=>({...a,text:'private-answer-'+a.key}));
  const block=()=>Coaching.tutorContext(P.context(s.lesson,'grammar',items),s,'__block__');
  const before=input(block());
  items[1].text='private-answer-edited';
  assert.notEqual(before.instructions[1].draft,input(block()).instructions[1].draft);
  for(const opts of [{selectionHelp:true,selectedLessonText:'report'},{lunaBtw:true}]){
    assert.ok(!JSON.stringify(input(block(),opts,'Review my answer')).includes('private-answer-'));
  }
});

test('Speaking chat distinguishes a saved reply from the next draft and forgets it on restart',async()=>{
  const lesson=lessons[7],reply='I would test a copy of the calendar before changing the release.';
  const liveSpeaking=await speakWithLuna({},lesson,reply,undefined,true);
  const session={lesson,liveSpeaking,answers:{'live-speaking-0':reply}};
  const context=(s:any,text:string)=>{
    const key=dialogueKey(s.liveSpeaking,s.speakingTurnOffset);
    return Coaching.tutorContext(P.context(lesson,'speaking',[{key,task:'What next?',text}]),s,text?key:'__block__');
  };
  const completed=context(session,'');
  const turn=input(completed).coaching.lastSpeakingTurn;
  assert.equal(turn.reply,reply);
  assert.equal(turn.review.score,liveSpeaking.messages.at(-2)?.review?.score);
  assert.ok(!('grading' in turn.review));
  assert.equal(P.validateHint({clarification:'“I would test” explains your plan.',hint:'',nextStep:'',point:{quote:'I would test'}},completed).point.quote,'I would test');
  const edited=input(context(session,'I will check the release.'));
  assert.equal(edited.coaching.currentDraft,'I will check the release.');
  assert.equal(edited.coaching.lastSpeakingTurn.reply,reply);
  for(const opts of [{lunaBtw:true},{selectionHelp:true,selectedLessonText:'test'}]){
    assert.equal(input(completed,opts).coaching.lastSpeakingTurn,undefined);
  }
  const finished=await speakWithLuna({},lesson,'I would verify that the calendar opens correctly.',liveSpeaking,true);
  const restarted=context({lesson,completedSpeaking:finished,speakingTurnOffset:finished.turn+1,answers:session.answers},'');
  assert.equal(input(restarted).coaching.lastSpeakingTurn,undefined);
  assert.ok(!JSON.stringify(input(restarted)).includes(reply));
});
