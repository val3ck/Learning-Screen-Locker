import {randomBytes} from 'node:crypto';
import {createServer,type Server} from 'node:http';
import {days} from '../src/osint/catalog';
import {webSources,webById} from '../src/osint/web-index';
import type {Source} from '../src/osint/types';
import type {SiteRequest} from '../src/osint/progress';
import {renderSite,siteAssets} from '../src/osint/site-document';

// The notebook belongs to a case, the address belongs to a publisher.
// Build lookup tables once. Only the pages a player requests are rendered.
const contexts=new Set([0,...days.map(day=>day.id)]);
const home=(s:Source)=>s.url.split('/')[0]+'/';
function routes(){
  const byPath=new Map<string,Source>();
  const pathById=new Map<string,string>();
  const domains=new Map<string,Source[]>();
  const urls=new Map<string,Source[]>();
  for(const source of webSources){
    const site=home(source);
    if(!domains.has(site))domains.set(site,[]);
    domains.get(site)!.push(source);
    const address=source.url+(source.url.endsWith('/')?'index.html':'');
    if(!urls.has(address))urls.set(address,[]);
    urls.get(address)!.push(source);
  }
  for(const pages of domains.values())pages.sort((a,b)=>b.date.localeCompare(a.date,'en')||a.title.localeCompare(b.title,'uk'));
  for(const [address,snapshots] of urls){
    const versions=new Map<string,number>();
    for(const source of snapshots){
      const version=(versions.get(source.date)??0)+1;
      versions.set(source.date,version);
      const path=address+(snapshots.length>1?'?date='+source.date:'')+(version>1?'&copy='+version:'');
      byPath.set(path,source);
      pathById.set(source.id,path);
    }
  }
  const path=(s:Source)=>pathById.get(s.id)!;
  return {byPath,domains,path,home,byId:webById};
}

// A single loopback listener per course window. No working directory, external
// proxy, account data, answer keys, or progress endpoints are exposed here.
export class CaseSites{
  private readonly prefix='/'+randomBytes(18).toString('hex')+'/';
  private server?:Server;
  private start?:Promise<string>;
  private host='';
  private closed=false;
  private network?:ReturnType<typeof routes>;
  private readonly cache=new Map<string,Buffer>();
  private listen(){
    if(this.closed)throw Error('Вікно закрито.');
    if(this.start)return this.start;
    const server=this.server=createServer((req,res)=>{
      const fail=(status:number)=>{res.writeHead(status,{'Cache-Control':'no-store'});res.end();};
      if(req.method!=='GET'&&req.method!=='HEAD')return fail(405);
      if(!this.host||req.headers.host!==this.host||!req.url?.startsWith(this.prefix)||req.url.length>1024)return fail(404);
      const key=req.url.slice(this.prefix.length);
      const asset=siteAssets[key as keyof typeof siteAssets];
      let body:Buffer|undefined;
      let mime='text/html';
      if(Object.hasOwn(siteAssets,key)){
        mime=asset.mime;
        body=asset.content;
      }else{
        body=this.cache.get(key);
        if(!body){
          const html=this.page(key);
          if(!html)return fail(404);
          body=Buffer.from(html);
          if(this.cache.size>=24)this.cache.delete(this.cache.keys().next().value!);
          this.cache.set(key,body);
        }
      }
      res.writeHead(200,{
        'Content-Type':mime+'; charset=utf-8','Content-Length':body.length,
        'Cache-Control':'private, max-age=900, immutable','X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors recall://app http://127.0.0.1:5173 http://localhost:5173"
      });
      res.end(req.method==='HEAD'?undefined:body);
    });
    server.keepAliveTimeout=3000;
    server.unref();
    this.start=new Promise<string>((resolve,reject)=>{
      server.on('error',err=>{this.start=undefined;reject(err);});
      server.listen(0,'127.0.0.1',()=>{
        const address=server.address();
        if(!address||typeof address==='string'||this.closed){
          server.close();reject(Error('Вікно закрито.'));return;
        }
        this.host='127.0.0.1:'+address.port;
        resolve('http://'+this.host+this.prefix);
      });
    });
    return this.start;
  }
  private page(key:string){
    const network=this.network;
    if(!network)return;
    const [path,comparison,extra]=key.split(/(?:\?|&)compare=/);
    if(extra!==undefined)return;
    const source=network.byPath.get(path);
    const first=source??network.domains.get(path)?.[0];
    if(!first)return;
    let other:Source|undefined;
    if(comparison!==undefined){
      if(!source)return;
      try{other=network.byPath.get(decodeURIComponent(comparison));}catch{return;}
      if(!other||other===source||key!==withComparison(path,network.path(other)))return;
    }
    return renderSite(this.prefix,network,first,!source,other);
  }
  async address(request:SiteRequest){
    if(!contexts.has(request?.day))throw Error('Невідома справа.');
    const source=webById.get(request.id);
    const other=request.compare===undefined?undefined:webById.get(request.compare);
    if(!source||request.compare!==undefined&&(!other||other===source))throw Error('Невідоме джерело.');
    const links=this.network??=routes();
    const root=await this.listen();
    const path=links.path(source);
    return {url:root+(other?withComparison(path,links.path(other)):path),home:root+links.home(source)};
  }
  close(){
    this.closed=true;
    this.host='';
    this.server?.close();
    this.server?.closeAllConnections();
    this.cache.clear();
    this.network=undefined;
  }
}
function withComparison(path:string,otherPath:string){
  return path+(path.includes('?')?'&':'?')+'compare='+encodeURIComponent(otherPath);
}
