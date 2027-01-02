import {webById} from '../src/osint/web-index';
import type {LunaRequest,LunaContext,LunaTurn} from '../src/osint/luna-context';

// Build the provider payload from an explicit allowlist. In particular, never serialize
// a whole day, puzzle, archive entry, progress snapshot or renderer-supplied HTML.
export function prepareOsintQuestion(input:unknown,practiceFocus?:unknown){
  function invalid():never{throw Error('Перевір запит до Luna.');}
  function text(value:unknown,max:number){
    if(typeof value!=='string'||value.length>24000)invalid();
    return value.trim().slice(0,max);
  }
  function ids(value:unknown,max:number){
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.length>webById.size||value.some(id=>typeof id!=='string'||!webById.has(id)))invalid();
    return [...new Set<string>(value)].slice(0,max);
  }
  const data=input as LunaRequest, c=data?.context;
  if(!c||!Array.isArray(data.history)||data.history.length>10)invalid();
  const question=text(data.question,1200),scope=text(c.scope,64);
  if(!question||!/^((case|review)-[\d.]+|review-done|press-[a-z-]+)$/.test(scope))invalid();
  const history:LunaTurn[]=data.history.slice(-6).map(item=>{
    if(item?.role!=='user'&&item?.role!=='assistant')invalid();
    return {role:item.role,text:text(item.text,750)};
  });
  const opened=ids(c.sources,3),pins=ids(c.pins,6);
  const context:LunaContext={
    scope,title:text(c.title,200),task:text(c.task,1400),details:text(c.details,2700),hint:text(c.hint,500),
    query:text(c.query,1000),draft:text(c.draft,3200),notes:text(c.notes,6000).slice(-1600),sources:opened,pins
  };
  if(c.selection&&opened.includes(c.selection.id))context.selection={id:c.selection.id,text:text(c.selection.text,900)};
  const results=ids(c.results,10).map(id=>{
    const {url,title,date}=webById.get(id)!;
    return {url,title,date};
  });
  const sources=[...new Set([...opened,...pins])].map(id=>{
    const {url,title,date,kind,body,rows}=webById.get(id)!;
    return {id,url,title,date,kind,body:body.slice(0,850),rows:rows?.slice(0,8),open:opened.includes(id),pinned:pins.includes(id)};
  });
  const payload={question,context,history,sources,results,practiceFocus};
  const encode=()=>JSON.stringify(payload);
  let json=encode();
  for(const list of [results,history,sources]){
    while(json.length>32000&&list.length){
      if(list===history)list.shift();else list.pop();
      json=encode();
    }
  }
  if(json.length>32000)invalid();
  return {json,context,question};
}
