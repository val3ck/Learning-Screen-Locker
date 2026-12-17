import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createServer,type Server} from 'node:http';
const str=(v:unknown,n:number,re?:RegExp)=>typeof v==='string'&&v.length<=n&&(!re||re.test(v)),int=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max,only=(a:Record<string,unknown>,keys:string[])=>Object.keys(a).every(k=>keys.includes(k));
export const recallTools=[
{name:'recall_status',description:'Read the active Recall course and timer state.',inputSchema:{type:'object',additionalProperties:false}},
{name:'recall_timer',description:'Pause the current lesson for 1–20 minutes or resume it.',inputSchema:{type:'object',properties:{action:{type:'string',enum:['pause','resume']},minutes:{type:'integer',minimum:1,maximum:20},sessionId:{type:'string',maxLength:100}},required:['action'],additionalProperties:false}},
{name:'recall_show_help',description:'Show a short explanation in Recall.',inputSchema:{type:'object',properties:{text:{type:'string',minLength:1,maxLength:1200},sessionId:{type:'string',maxLength:100}},required:['text'],additionalProperties:false}},
{name:'recall_exercise_context',description:'Read current exercise context without answer keys.',inputSchema:{type:'object',properties:{sessionId:{type:'string',maxLength:100}},additionalProperties:false}},
{name:'recall_open_exercise',description:'Focus the current exercise window.',inputSchema:{type:'object',properties:{sessionId:{type:'string',maxLength:100}},additionalProperties:false}},
{name:'recall_highlight_target',description:'Highlight a stable target by id or line/offset.',inputSchema:{type:'object',properties:{targetId:{type:'string',pattern:'^[\\\\w:-]{1,100}$'},line:{type:'integer',minimum:1,maximum:100000},offset:{type:'integer',minimum:0,maximum:100000},label:{type:'string',maxLength:120},confidence:{type:'number',minimum:0,maximum:1},sessionId:{type:'string',maxLength:100}},additionalProperties:false}}
] as const;
export function validRecallToolArguments(name:string,value:unknown):value is Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;const a=value as Record<string,unknown>;
 switch(name){
 case 'recall_status':return only(a,[]);
 case 'recall_exercise_context':case 'recall_open_exercise':return only(a,['sessionId'])&&(a.sessionId===undefined||str(a.sessionId,100));
 case 'recall_timer':return only(a,['action','minutes','sessionId'])&&(a.action==='pause'||a.action==='resume')&&(a.minutes===undefined||int(a.minutes,1,20))&&(a.sessionId===undefined||str(a.sessionId,100));
 case 'recall_show_help':return only(a,['text','sessionId'])&&typeof a.text==='string'&&str(a.text,1200)&&a.text.trim().length>0&&(a.sessionId===undefined||str(a.sessionId,100));
 case 'recall_highlight_target':return only(a,['targetId','line','offset','label','confidence','sessionId'])&&(a.targetId===undefined||str(a.targetId,100,/^[\w:-]{1,100}$/))&&(a.line===undefined||int(a.line,1,100000))&&(a.offset===undefined||int(a.offset,0,100000))&&(a.label===undefined||str(a.label,120))&&(a.confidence===undefined||typeof a.confidence==='number'&&Number.isFinite(a.confidence)&&a.confidence>=0&&a.confidence<=1)&&(a.sessionId===undefined||str(a.sessionId,100))&&(a.targetId!==undefined||a.line!==undefined||a.offset!==undefined);
 default:return false;
 }}
export class RecallMcp{
 private server?:Server;private connection?:{url:string;token:string};private pending?:Promise<{url:string;token:string}>;
 constructor(private call:(name:string,args:Record<string,unknown>)=>Promise<unknown>){}
 start(){if(this.pending)return this.pending;if(this.connection)return Promise.resolve(this.connection);this.pending=this.listen().finally(()=>{this.pending=undefined;});return this.pending;}
 private async listen(){const token=randomBytes(32).toString('base64url'),expected=Buffer.from('Bearer '+token);const server=createServer(async(req,res)=>{
 const end=(code:number,v?:unknown)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(v===undefined?undefined:JSON.stringify(v));};const addr=server.address();if(!addr||typeof addr==='string'||req.headers.host!=='127.0.0.1:'+addr.port||req.headers.origin||req.url!=='/mcp'){end(403);return;}const auth=Buffer.from(req.headers.authorization??'');if(auth.length!==expected.length||!timingSafeEqual(auth,expected)){end(401);return;}if(req.method!=='POST'){res.setHeader('Allow','POST');end(405);return;}
 let msg:any;try{const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192){end(413);return;}chunks.push(chunk);}msg=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{end(400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}});return;}
 const id=msg?.id??null,reply=(result:unknown)=>end(200,{jsonrpc:'2.0',id,result}),error=(code:number,message:string)=>end(200,{jsonrpc:'2.0',id,error:{code,message}});
 if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string'){error(-32600,'Invalid request');return;}if(msg.id===undefined){end(202);return;}if(msg.method==='initialize'){reply({protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'Recall',version:'1.0.0'}});return;}if(msg.method==='ping'){reply({});return;}if(msg.method==='tools/list'){reply({tools:recallTools});return;}if(msg.method!=='tools/call'){error(-32601,'Unknown method');return;}
 const params=msg.params,name=params?.name,args=params?.arguments??{};if(typeof name!=='string'||!validRecallToolArguments(name,args)){error(-32602,'Invalid tool arguments');return;}
 try{reply({content:[{type:'text',text:JSON.stringify(await this.call(name,args))}]});}catch{reply({isError:true,content:[{type:'text',text:'Recall could not complete that action.'}]});}
 });server.requestTimeout=12000;this.server=server;await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});const addr=server.address();if(!addr||typeof addr==='string')throw Error('Не вдалося відкрити MCP.');return this.connection={url:'http://127.0.0.1:'+addr.port+'/mcp',token};}
 async stop(){await this.pending?.catch(()=>{});this.connection=undefined;this.server?.close();this.server?.closeAllConnections();this.server=undefined;}
}