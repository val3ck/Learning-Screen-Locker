export const LUNA_MIN = 5;
export const LUNA_MAX = 20;
export const LUNA_PROVIDERS = ['opencode-go', 'openai', 'gemini', 'openrouter', 'xai', 'groq'] as const;
export type LunaProvider = typeof LUNA_PROVIDERS[number];
export const LUNA_EFFORTS = ['none','minimal','low','medium','high','xhigh','max'] as const;
export type LunaEffort = typeof LUNA_EFFORTS[number];
export type LunaModel = {provider: LunaProvider; model: string; effort?:LunaEffort; maxOutputTokens?:number};
export type LunaTurn = {role: 'user' | 'assistant'; text: string};
export type LunaPreferences = {limit: number; minimal: boolean};
export type LunaOptions = LunaPreferences & {history: LunaTurn[]};

export function lunaPreferences(input: unknown): LunaPreferences {
  const value = input as Partial<LunaPreferences> | undefined;
  const limit = Number.isInteger(value?.limit) ? value!.limit! : LUNA_MIN;
  return {limit: Math.min(LUNA_MAX, Math.max(LUNA_MIN, limit)), minimal: value?.minimal !== false};
}

export function lunaOptions(input: unknown): LunaOptions {
  const prefs = lunaPreferences(input);
  const history = (input as Partial<LunaOptions> | undefined)?.history;
  return {...prefs, history: Array.isArray(history) ? history.slice(1 - prefs.limit).flatMap(turn =>
    turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.text === 'string'
      ? [{role: turn.role, text: turn.text.slice(0, 450)}] : []
  ) : []};
}

export function lunaQuestion(raw: string, fallback: string) {
  const text = raw.trim();
  const command = /^\/(?:btw|бтв)(?=\s|$)/iu.exec(text);
  return {btw: !!command, question: command ? text.slice(command[0].length).trim() || fallback : text};
}

export function lunaModel(input: unknown): LunaModel | undefined {
  const value = input as Partial<LunaModel> | undefined;
  if (!value?.provider || !LUNA_PROVIDERS.includes(value.provider) || typeof value.model !== 'string') return;
  const model=value.provider==='opencode-go'?value.model.replace(/^opencode-go\//,''):value.model;
  if (!/^[a-z0-9][a-z0-9_.:@/-]{0,119}$/i.test(model)) return;
  if(value.provider==='openrouter'&&model!=='openrouter/free'&&!model.endsWith(':free'))return;
  if(value.effort!==undefined&&!LUNA_EFFORTS.includes(value.effort))return;
  const max=value.maxOutputTokens;
  if(max!==undefined&&(value.provider!=='opencode-go'||!Number.isInteger(max)||max<100||max>16000))return;
  return {provider:value.provider,model,...(value.effort!==undefined?{effort:value.effort}:{}),...(max!==undefined?{maxOutputTokens:max}:{})};
}

export function forLunaModel<T extends {models:Record<string,string>;order?:readonly string[];efforts?:Partial<Record<LunaProvider,LunaEffort>>;outputLimits?:Partial<Record<LunaProvider,number>>}>(config:T,choice?:LunaModel):T {
  if(!choice)return config;
  return {
    ...config,
    models:{...config.models,[choice.provider]:choice.model},
    order:[choice.provider,...(config.order??LUNA_PROVIDERS).filter(id=>id!==choice.provider)],
    ...(choice.effort?{efforts:{...config.efforts,[choice.provider]:choice.effort}}:{}),
    ...(choice.maxOutputTokens?{outputLimits:{...config.outputLimits,[choice.provider]:choice.maxOutputTokens}}:{}),
  };
}

export function chatModelName(model?:string,fallback='AI') {
  const id=typeof model==='string'?model.trim().split('/').at(-1)?.replace(/:free$/i,''):undefined;
  if(!id)return fallback;
  if(/(?:^|[-_])luna(?:[-_.]|$)/i.test(id))return 'Luna';
  if(/(?:^|[-_])fable(?:[-_.]|$)/i.test(id))return 'Fable';
  const names:Record<string,string>={gpt:'GPT',glm:'GLM',oss:'OSS',deepseek:'DeepSeek',minimax:'MiniMax',openrouter:'OpenRouter'};
  return id.split(/[-_]+/).map(part=>names[part.toLowerCase()]??part.charAt(0).toUpperCase()+part.slice(1)).join(' ');
}


export function chatIdentity(model?:string,fallback='AI'){
  const name=chatModelName(model,fallback);
  const id=typeof model==='string'?model.trim().toLowerCase().split('/').at(-1)??'':'';
  let hash=0;
  for(const letter of id)hash=(Math.imul(31,hash)+letter.charCodeAt(0))>>>0;
  const families=[
    [/^gpt-5\.6-luna\b/,'☽',283], [/\bluna\b/,'☾',265], [/\bfable\b/,'❧',33], [/^gemini/,'✦',208],
    [/^grok/,'⟐',312], [/^claude/,'◇',12], [/^gpt|^o[134]/,'◎',159],
    [/^kimi/,'◒',230], [/^qwen/,'✿',288], [/^deepseek/,'≋',194],
    [/^glm/,'▦',136], [/^minimax/,'⋈',349], [/^mistral/,'▤',57],
  ] as const;
  const family=families.find(([pattern])=>pattern.test(id));
  return {
    name,
    icon:family?.[1]??['◇','✧','◈','◉','⬡','❖'][hash%6],
    hue:family?(family[2]+hash%19-9+360)%360:id?hash%360:153,
  };
}

export type ChatIdentity=ReturnType<typeof chatIdentity>;

export function paintChatIdentity(element:HTMLElement,identity:ChatIdentity,label=identity.name){
  const icon=document.createElement('span');
  icon.className='chat-model-icon';
  icon.setAttribute('aria-hidden','true');
  icon.textContent=identity.icon;
  element.classList.add('chat-model-mark');
  element.style.setProperty('--chat-hue',String(identity.hue));
  element.replaceChildren(icon,document.createTextNode(label));
}

export function chatRouteModel(config:{keys:Record<string,string>;models:Record<string,string>;order:string[]}) {
  const provider=config.order.find(id=>config.keys[id]);
  return provider?config.models[provider]:undefined;
}

export function cleanLunaText(text: string, limit: number, keys: string[] = []) {
  for (const key of keys) if (key) text = text.split(key).join('[secret removed]');
  return text.replace(/\b(?:sk-[\w-]{12,}|gsk_[\w-]{12,}|oc_sk_[\w-]{12,}|xai-[\w-]{12,}|AIza[\w-]{20,})\b|\bBearer\s+[^\s,;]+/gi, '[secret removed]').trim().slice(0, limit);
}

export function lunaSendKey(event:Pick<KeyboardEvent,'key'|'shiftKey'|'ctrlKey'|'altKey'|'metaKey'|'isComposing'|'repeat'>,mode:'text'|'code'){
  return event.key==='Enter'&&!event.isComposing&&!event.repeat&&!event.shiftKey&&!event.altKey&&!event.metaKey
    &&event.ctrlKey===(mode==='text');
}
