const basic=['low','medium','high'];

export function supportedEfforts(provider,model,goModels=[]){
  const id=model.trim().replace(/^opencode-go\//,'');
  if(provider==='opencode-go')return goModels.find(item=>item.id===id)?.efforts??
    (/^gpt-(?:6|5\.6)-luna(?:-|$)/.test(id)?['none',...basic,'xhigh','max']:[]);
  if(provider==='openai'){
    if(/^gpt-6\.2-/.test(id))return [...basic,'xhigh','max'];
    if(/^gpt-(?:6|5\.6)(?:\.|-|$)/.test(id))return ['none',...basic,'xhigh','max'];
    if(/^gpt-5\.4(?:-|$)/.test(id))return ['none',...basic,'xhigh'];
    if(/^(gpt-5|o[134])(?:-|$)/.test(id))return basic;
  }
  if(provider==='gemini'){
    if(/^gemini-3.*pro/.test(id))return ['low','high'];
    if(/^gemini-3/.test(id))return ['minimal',...basic];
    if(/^gemini-2\.5-/.test(id))return basic;
  }
  if(provider==='groq'&&/^openai\/gpt-oss-(?:20b|120b)(?:-|$)/.test(id))return basic;
  if(provider==='xai'){
    if(/^grok-4\.3(?:-|$)/.test(id))return ['none','low','medium'];
    if(/^grok-4\.5(?:-|$)/.test(id))return basic;
    if(/^grok-4\.(?:6|7)(?:-|$)/.test(id))return [...basic,'xhigh'];
  }
  if(provider==='openrouter'&&id)return basic;
  return [];
}
