import type {LunaEffort} from '../../shared/luna-chat';
export const DEFAULT_MODEL: string;
export function request(
  prompt:{system:string;user:string;maxOutputTokens?:number;sessionScope?:string},
  config:{keys:Record<string,string>;models:Record<string,string>;reasoningEffort?:LunaEffort;maxOutputTokens?:number},
  installation:string,
):{url:string;options:RequestInit};
