import test from 'node:test';
import assert from 'node:assert/strict';
import {NodeHelperModel} from '../electron/node-helper-model';
import {nodeHelperSettings} from '../src/core/node-helper';
import type {Store} from '../electron/store';

function fakeClient(){
  let chainCalls=0;
  const client={
    config:()=>({keys:{fallback:'key'},models:{fallback:'fallback/model'},order:['fallback']}),
    chain:async(work:(provider:string,cfg:any)=>Promise<{value:Record<string,unknown>;model:string}>,_ids:string[]|undefined,_kind:string,cfg:any)=>{
      chainCalls++;
      return work('fallback',cfg);
    },
    generate:async()=>({via:'shared-chain'}),
    chainCalls:()=>chainCalls,
  };
  return client;
}

function fakeStore(){
  let usage={day:'',count:0};
  const store={
    read:async(_name:string,fallback:any)=>usage.day?usage:structuredClone(fallback),
    write:async(_name:string,value:any)=>{usage=value;},
    usage:()=>usage,
  };
  return store as unknown as Store & {usage:()=>typeof usage};
}

const settings=nodeHelperSettings({limit:20,senior:'vendor/independent-model',effort:'high',paid:true});
const request=(model:NodeHelperModel,signal=new AbortController().signal,image?:string)=>
  model.request(settings,'senior','Review code', {code:'return value;'}, signal,image,700);

test('Node helper uses configured OpenRouter senior model and effort before the shared chain',async()=>{
  const original=globalThis.fetch,store=fakeStore(),client=fakeClient();let body:any;
  globalThis.fetch=(async(_input:any,init?:RequestInit)=>{
    body=JSON.parse(String(init?.body));
    return new Response(JSON.stringify({model:'vendor/independent-model',choices:[{message:{content:'{"ok":true}'}}]}),{status:200});
  }) as typeof fetch;
  try{
    const model=new NodeHelperModel(store,()=>({openrouter:'test-key'}),client as any);
    const result=await request(model);
    assert.deepEqual(result?.value,{ok:true});
    assert.equal(body.model,'vendor/independent-model');
    assert.deepEqual(body.reasoning,{effort:'high'});
    assert.equal(client.chainCalls(),0);
    assert.equal(store.usage().count,1);
  }finally{globalThis.fetch=original;}
});

test('Invalid OpenRouter output refunds that attempt and falls back to the shared text chain',async()=>{
  const original=globalThis.fetch,store=fakeStore(),client=fakeClient();
  globalThis.fetch=(async()=>new Response(JSON.stringify({choices:[{message:{content:'not valid json'}}]}),{status:200})) as typeof fetch;
  try{
    const model=new NodeHelperModel(store,()=>({openrouter:'test-key'}),client as any);
    const result=await request(model);
    assert.deepEqual(result?.value,{via:'shared-chain'});
    assert.equal(result?.model,'fallback/model');
    assert.equal(client.chainCalls(),1);
    assert.equal(store.usage().count,1,'only the successful fallback consumes the daily request budget');
  }finally{globalThis.fetch=original;}
});

test('Text requests use the provider chain without an OpenRouter key, while image requests stay OpenRouter-only',async()=>{
  const store=fakeStore(),client=fakeClient(),model=new NodeHelperModel(store,()=>({}),client as any);
  assert.deepEqual((await request(model))?.value,{via:'shared-chain'});
  assert.equal(client.chainCalls(),1);
  assert.equal(await request(model,new AbortController().signal,'data:image/png;base64,AA=='),undefined);
  assert.equal(client.chainCalls(),1);
});
