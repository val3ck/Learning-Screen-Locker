import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {EnglishMicrophone} from '../electron/english-microphone';

function profile(t:TestContext){
  const root=mkdtempSync(path.join(tmpdir(),'recall-mic-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return root;
}

test('Record reply asks once, remembers this profile and never opens the mic on its own',async t=>{
  const root=profile(t);
  const first=new EnglishMicrophone(root);
  let prompts=0;
  const allow=async()=>{prompts++;return true;};
  assert.equal(first.status(),'ask');
  assert.equal(first.consume('a'),false);
  assert.equal(await first.request('a',()=>undefined,allow),false);
  assert.equal(prompts,0);
  assert.equal(await first.request('a',()=>'a',allow),true);
  assert.equal(first.consume('a'),true);
  assert.equal(first.consume('a'),false);

  const restarted=new EnglishMicrophone(root);
  assert.equal(restarted.status(),'allowed');
  assert.equal(restarted.consume('b'),false);
  assert.equal(await restarted.request('b',()=>'b',allow),true);
  assert.equal(restarted.consume('b'),true);
  assert.equal(prompts,1);
  assert.equal(new EnglishMicrophone(profile(t)).status(),'ask');
});

test('Decline stays quiet until reset and revoking a grant invalidates its pending ticket',async t=>{
  const root=profile(t);
  const mic=new EnglishMicrophone(root);
  const current=()=>'lesson';
  assert.equal(await mic.request('lesson',current,async()=>false),false);
  assert.equal(mic.consume('lesson'),false);
  const restarted=new EnglishMicrophone(root);
  assert.equal(restarted.status(),'declined');
  assert.equal(await restarted.request('lesson',current,async()=>assert.fail('Repeated dialog')),false);
  restarted.reset();
  assert.equal(await restarted.request('lesson',current,async()=>true),true);
  restarted.reset();
  assert.equal(restarted.status(),'ask');
  assert.equal(restarted.consume('lesson'),false);
});

test('Overlapping attempts, changed lessons and expired or stale tickets cannot start recording',async t=>{
  let now=10,attempt:string|undefined='a';
  const mic=new EnglishMicrophone(profile(t),()=>now);
  const current=()=>attempt;
  const allow=async()=>true;
  const pending=mic.request('a',current,allow);
  assert.equal(await mic.request('a',current,async()=>assert.fail('Duplicate dialog')),false);
  assert.equal(await pending,true);
  now+=8001;
  assert.equal(mic.consume('a'),false);
  assert.equal(await mic.request('a',current,allow),true);
  assert.equal(mic.consume('b'),false);
  assert.equal(mic.consume('a'),false);
  mic.reset();
  const interrupted=mic.request('a',current,allow);
  attempt=undefined;
  assert.equal(await interrupted,false);
  assert.equal(mic.status(),'ask');
  attempt='a';
  const revoked=mic.request('a',current,allow);
  mic.reset();
  assert.equal(await revoked,false);
  assert.equal(mic.consume('a'),false);
});
