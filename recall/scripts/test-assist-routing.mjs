import {_electron as electron} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const dataDir=await mkdtemp(path.join(tmpdir(),'recall-assist-route-'));
await mkdir(path.join(dataDir,'private'));
await writeFile(path.join(dataDir,'private','english-ai.json'),JSON.stringify({keys:{gemini:'fixture-gemini',openrouter:'fixture-free'}}));
const env={...process.env,RECALL_DEMO_DATA_DIR:dataDir};
delete env.ELECTRON_RUN_AS_NODE;
const executablePath=createRequire(import.meta.url)('electron');
const launch=()=>electron.launch({executablePath,args:['.','--demo'],env,timeout:60000});
const wire=app=>app.evaluate(()=>{
  const original=globalThis.fetch;
  globalThis.assistRouteCalls=[];
  globalThis.fetch=async(url,request)=>{
    const name=String(url);
    if(!name.startsWith('https://generativelanguage.googleapis.com/')&&!name.startsWith('https://openrouter.ai/'))
      return original(url,request);
    const body=JSON.parse(request.body);
    globalThis.assistRouteCalls.push({route:name.includes('googleapis')?'gemini':'openrouter',body});
    if(name.includes('googleapis'))return new Response('{}',{status:429,headers:{'retry-after':'300'}});
    return Response.json({model:'fixture-vision:free',choices:[{message:{content:'{"left":"red"}'}}]});
  };
});
let app=await launch();
try{
  let page=await app.firstWindow();
  await wire(app);
  await page.evaluate(()=>window.recall.assistSettings({enabled:true,sound:false,geminiFreeConfirmed:true,dailyRequestLimit:3}));
  const result=await page.evaluate(()=>window.recall.assistTest());
  assert.match(result,/fixture-vision:free/);
  const calls=await app.evaluate(()=>globalThis.assistRouteCalls);
  assert.deepEqual(calls.map(call=>call.route),['gemini','openrouter']);
  assert.equal(calls[0].body.contents[0].parts[1].inlineData.mimeType,'image/png');
  assert.equal(calls[1].body.model,'openrouter/free');
  assert.deepEqual(calls[1].body.provider.max_price,{prompt:0,completion:0,image:0,request:0});
  const count=JSON.parse(await readFile(path.join(dataDir,'assist','request-budget.json'),'utf8'));
  assert.equal(count.requests,2);
  assert.equal(count.successes,1);
  await app.close();

  app=await launch();
  page=await app.firstWindow();
  await wire(app);
  await page.evaluate(()=>window.recall.assistTest());
  const next=await app.evaluate(()=>globalThis.assistRouteCalls);
  assert.deepEqual(next.map(call=>call.route),['openrouter']);
  const after=await page.evaluate(()=>window.recall.assistTest());
  assert.match(after,/ліміт Recall вичерпано/);
  assert.equal((await app.evaluate(()=>globalThis.assistRouteCalls)).length,1);
  console.log('PASS simulated Gemini 429, zero-price OpenRouter fallback, persisted cooldown and total request limit.');
}finally{
  await app.close().catch(()=>{});
}
