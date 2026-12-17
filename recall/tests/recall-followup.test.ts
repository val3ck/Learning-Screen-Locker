import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scheduledRecallDay,validRecallCalendar} from '../src/core/calendar';
import {RecallMcp} from '../electron/recall-mcp';

test('Recall calendar applies Kyiv learning days and gives exact dates priority',()=>{
  const calendar={weekdays:[1,2,3,4,5],dates:{'2026-12-12':true,'2026-12-14':false}};
  assert.equal(validRecallCalendar(calendar),true);
  assert.equal(validRecallCalendar({...calendar,dates:{'2026-02-30':true}}),false);
  assert.equal(scheduledRecallDay(new Date('2026-12-13T02:59:00Z'),calendar),true);
  assert.equal(scheduledRecallDay(new Date('2026-12-13T03:00:00Z'),calendar),false);
  assert.equal(scheduledRecallDay(new Date('2026-12-14T12:00:00Z'),calendar),false);
  assert.equal(scheduledRecallDay(new Date('2026-12-15T12:00:00Z'),calendar),true);
});

test('local Recall MCP exposes typed tools and requires a bearer token',async()=>{
  let calls=0;
  const mcp=new RecallMcp(async(name,args)=>{calls++;return {name,args};});
  const {url,token}=await mcp.start();
  const post=(method:string,params?:unknown,authorized=true,origin?:string)=>fetch(url,{method:'POST',
    headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{})},
    body:JSON.stringify({jsonrpc:'2.0',id:4,method,params})});
  try{
    assert.equal((await post('tools/list',null,false)).status,401);
    assert.equal((await post('tools/list',null,true,'https://example.org')).status,403);
    const init=await (await post('initialize')).json();
    assert.equal(init.result.protocolVersion,'2025-11-25');
    const listing=await (await post('tools/list')).json();
    assert.equal(listing.result.tools.length,6);
    const result=await (await post('tools/call',{name:'recall_timer',arguments:{action:'pause',minutes:5}})).json();
    assert.equal(JSON.parse(result.result.content[0].text).args.minutes,5);
    const invalid=[
      {name:'recall_timer',arguments:{action:'pause',minutes:5,hack:true}},
      {name:'recall_timer',arguments:{action:'pause',minutes:99}},
      {name:'recall_timer',arguments:{action:'delete'}},
      {name:'recall_highlight_target',arguments:{targetId:'answer',confidence:2}},
      {name:'arbitrary_code',arguments:{}},
    ];
    for(const args of invalid){
      const response=await (await post('tools/call',args)).json();
      assert.equal(response.error?.code,-32602,args.name);
    }
    assert.equal(calls,1);
  }finally{await mcp.stop();}
});
