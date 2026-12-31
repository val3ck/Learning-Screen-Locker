export type ToolId='rg'|'exif'|'json'|'csv'|'compare';
export type Trace={
  tool:ToolId;
  files:Record<string,string>;
  media?:Record<string,{source:string;tags:Record<string,string>}>;
  task:string; label:string; hint:string; lesson:string;
  answer:string; solution:string;
};
export type TraceBrief=Pick<Trace,'tool'|'task'|'label'|'hint'> & {names:string[]};
export type TraceBook=Record<number,TraceBrief>;
export type TraceResult={ok:false}|{ok:true;lesson:string;answer:string};

export const toolNames:Record<ToolId,string>={
  rg:'ripgrep',csv:'Import-Csv',exif:'ExifTool',json:'ConvertFrom-Json',compare:'Compare-Object',
};
