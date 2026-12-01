'use strict';
import {createHmac} from 'node:crypto';
const BASE='https://opencode.ai/inference/go';
const DEFAULT_MODEL='gpt-6-luna';
const EFFORTS=['none','minimal','low','medium','high','xhigh','max'];
const modelId=id=>String(id||'').replace(/^opencode-go\//,'');

function catalog(data){
  return (Array.isArray(data?.data)?data.data:[]).flatMap(model=>{
    if(typeof model?.id!=='string'||!/^[a-z0-9][a-z0-9_.:@/-]{0,119}$/i.test(model.id)||model.type&&model.type!=='chat')return [];
    const reasoning=model.capabilities?.reasoning;
    return [{
      id:model.id,name:typeof model.name==='string'?model.name.slice(0,120):model.id,
      ...(reasoning?.supported===false?{efforts:[]}:
        Array.isArray(reasoning?.effort)?{efforts:reasoning.effort.filter(effort=>EFFORTS.includes(effort))}:{}),
      ...(model.cost?.text?.input?.price===0&&model.cost?.text?.output?.price===0?{free:true}:{}),
      ...(Number.isSafeInteger(model.limit?.output)&&model.limit.output>0?{maxOutputTokens:model.limit.output}:{}),
    }];
  }).slice(0,300);
}

function request(prompt,config,installation){
  const key=config.keys['opencode-go'],model=modelId(config.models['opencode-go']);
  const effort=EFFORTS.includes(config.reasoningEffort)?config.reasoningEffort:undefined;
  const reserve=['high','xhigh','max'].includes(effort)?4096:effort==='medium'?2048:effort==='low'?1024:0;
  const tokens=Number.isInteger(config.maxOutputTokens)?config.maxOutputTokens:
    Math.max(reserve,Number.isInteger(prompt.maxOutputTokens)?prompt.maxOutputTokens:1600);
  const session='ses_'+createHmac('sha256',key).update(JSON.stringify([
    'recall',installation,model,prompt.sessionScope||config.sessionScope||'go-text',
  ])).digest('hex').slice(0,32);
  return {url:BASE+'/openai/v1/responses',options:{
    method:'POST',redirect:'error',signal:prompt.signal??AbortSignal.timeout(90000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','x-opencode-session':session},
    body:JSON.stringify({
      model,instructions:prompt.system,input:'Return only a JSON object.\n'+prompt.user,
      max_output_tokens:Math.max(100,Math.min(16000,tokens)),store:false,
      ...(/^gpt-(?:6|5\.6)-luna(?:-|$)/.test(model)?{text:{format:{type:'json_object'}}}:{}),
      ...(effort?{reasoning:{effort}}:{}),
    }),
  }};
}

export {BASE,DEFAULT_MODEL,catalog,modelId,request};
