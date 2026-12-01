import type {LunaEffort} from '../../shared/luna-chat';
export function supportedEfforts(provider:string,model:string,goModels?:readonly {id:string;efforts?:readonly LunaEffort[]}[]):readonly LunaEffort[];
