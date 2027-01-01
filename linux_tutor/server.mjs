import { serveRecallInterface } from '../shared/recall-interface-server.mjs';
import {spawn} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lessons,publicLessons} from './course.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const runner=await readFile(path.join(root,'runner.py'),'utf8');
const PYTHON='/usr/bin/python3';
const cliPayload={runner,course:{lessons:publicLessons}};
const sourceLimit=24_000;
const loader=String.raw`import json,os,pathlib,subprocess,sys,tempfile
job=json.load(sys.stdin)
with tempfile.TemporaryDirectory() as folder:
    script=pathlib.Path(folder)/"runner.py"
    script.write_text(job["runner"],encoding="utf-8")
    result=subprocess.run([sys.executable,"-I",str(script),job["action"],*job["args"]],
        input=json.dumps(job["data"]).encode("utf-8"),check=False)
    sys.exit(result.returncode)
`;
const assets={
  '/':['public/index.html','text/html'],
  '/app.js':['public/app.js','text/javascript'],
  '/chat':['public/chat.html','text/html'],
  '/chat.js':['public/chat.js','text/javascript'],
  '/style.css':['public/style.css','text/css'],
  '/luna-chat.js':['../shared/tutor-luna.js','text/javascript'],
  '/luna-chat.css':['../shared/tutor-luna.css','text/css'],
};
const distroName=/^[\p{L}\d_.][\p{L}\d._ -]{0,79}$/u;
const checksum=source=>createHash('sha256').update(source).digest('hex');
const knownLesson=id=>lessons.find(lesson=>lesson.id===id);
const withinLimit=value=>typeof value==='string'&&value.trim()&&Buffer.byteLength(value)<=sourceLimit&&!value.includes('\0');

function invokeWsl(args,input,timeout){
  return new Promise((resolve,reject)=>{
    const proc=spawn('wsl.exe',args,{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});
    const chunks=[],errors=[];
    let bytes=0;
    const limit=1024*1024;
    const deadline=setTimeout(()=>{
      proc.kill();
      reject(Error('WSL не відповів вчасно. Рішення можна перевірити ще раз.'));
    },timeout);
    const collect=list=>chunk=>{
      bytes+=chunk.length;
      if(bytes<=limit)list.push(chunk);
      else{
        proc.kill();
        reject(Error('WSL повернув завеликий вивід.'));
      }
    };
    proc.stdout.on('data',collect(chunks));
    proc.stderr.on('data',collect(errors));
    proc.stdin.on('error',()=>{});
    proc.once('error',error=>{
      clearTimeout(deadline);
      reject(Error('WSL не запустився. '+error.message));
    });
    proc.once('close',code=>{
      clearTimeout(deadline);
      const error=Buffer.concat(errors).toString('utf8').replaceAll('\0','').trim();
      if(code!==0)reject(Error(error.slice(-700)||'WSL завершив перевірку з помилкою.'));
      else resolve(Buffer.concat(chunks));
    });
    proc.stdin.end(input);
  });
}

export async function distros(){
  const list=await invokeWsl(['--list','--quiet'],undefined,10000);
  const encoding=list.includes(0)?'utf16le':'utf8';
  return list.toString(encoding).replace(/^\uFEFF/,'').split(/\r?\n/)
    .map(name=>name.trim()).filter(name=>distroName.test(name)&&!name.startsWith('docker-desktop'));
}

export async function wslJob(distro,action,args=[],data=null){
  if(!distroName.test(distro)||distro.startsWith('docker-desktop'))throw Error('Вибери дистрибутив WSL.');
  const input=JSON.stringify({runner,action,args,data});
  const result=await invokeWsl(['--distribution',distro,'--cd','~','--exec',PYTHON,'-I','-c',loader],input,90000);
  return JSON.parse(result.toString('utf8'));
}

const empty=()=>({version:1,distro:null,completed:{},reports:{}});
function checkedReport(row){
  return row&&typeof row.passed==='boolean'&&Array.isArray(row.checks)&&row.checks.length>0&&row.checks.length<=50&&
    row.checks.every(check=>typeof check?.passed==='boolean'&&[check.name,check.expected,check.actual].every(value=>typeof value==='string'&&value.length<=800))&&
    row.passed===row.checks.every(check=>check.passed);
}

// Count submissions, not individual checks or preview runs. Older installations
// have just the latest report, so seed the counters before replacing it.
function gradeTotals(doc,id,report){
  const saved=doc.gradeTotals?.[id],previous=doc.reports[id];
  let checks=0,misses=0;
  if(Number.isSafeInteger(saved?.checks)&&Number.isSafeInteger(saved.misses)&&
    saved.misses>=0&&saved.checks>=saved.misses){
    checks=saved.checks;
    misses=saved.misses;
  }else if(typeof previous?.passed==='boolean'&&!previous.technical){
    checks=1;
    misses=Number(!previous.passed);
  }
  if(!report.technical&&typeof report.passed==='boolean'){
    checks++;
    if(!report.passed)misses++;
  }
  return {...doc.gradeTotals,[id]:{checks,misses}};
}

export class CourseProgress {
  constructor(directory,job=wslJob,list=distros){
    this.directory=directory;
    this.file=path.join(directory,'progress.json');
    this.job=job;
    this.list=list;
  }
  async load(){
    try{
      const value=JSON.parse(await readFile(this.file,'utf8'));
      if(value?.version!==1||!value.completed||!value.reports)throw Error('Формат прогресу Linux пошкоджено.');
      this.document=value;
    }catch(error){
      if(error.code!=='ENOENT')throw error;
      this.document=empty();
    }
    return this;
  }
  async commit(next){
    const tmp=this.file+'.tmp';
    await writeFile(tmp,JSON.stringify(next),{mode:0o600});
    await rename(tmp,this.file);
    this.document=next;
  }
  view(){
    const {distro,completed,reports}=this.document;
    const available=lessons.findIndex(row=>!completed[row.id]);
    return {
      distro,available:available<0?lessons.length-1:available,
      lessons:publicLessons.map(({visible,revision,...lesson})=>({
        ...lesson,passed:!!completed[lesson.id],report:reports[lesson.id]??null,
      })),
    };
  }
  progress(){return {done:lessons.filter(row=>!!this.document.completed[row.id]).length,total:lessons.length};}
  async verify(distro,source,cases){
    const report=await this.job(distro,'_verify',[],{source,cases});
    if(!checkedReport(report))throw Error('Перевіряльник WSL повернув некоректний звіт.');
    return report;
  }
  async action(input){
    if(!input||typeof input.action!=='string')throw Error('Некоректний запит.');
    if(input.action==='state')return this.view();
    if(input.action==='distros')return {distros:await this.list()};
    if(input.action==='install'){
      if(typeof input.distro!=='string'||!(await this.list()).includes(input.distro))throw Error('Вибери встановлений навчальний WSL.');
      await this.job(input.distro,'_install',[],cliPayload);
      await this.commit({...this.document,distro:input.distro});
      return this.view();
    }
    const lesson=knownLesson(input.id),current=this.view();
    if(!lesson||lessons.indexOf(lesson)>current.available)throw Error('Спочатку заверши попереднє заняття.');
    const distro=this.document.distro;
    if(!distro)throw Error('Спочатку підключи свій WSL.');
    if(input.action==='prepare'){
      return this.job(distro,'_prepare',[],{...cliPayload,id:lesson.id,files:lesson.visible[0].files});
    }
    let source,tag;
    const importing=input.action==='import'||input.action==='poll';
    if(importing){
      const submission=await this.job(distro,'_inbox',[lesson.id]);
      if(!submission&&input.action==='poll')return null;
      if(!submission)throw Error('У черзі немає рішення. Скористайся кнопкою перевірки в Recall або виконай команди з розділу «Здача через CLI».');
      if(!withinLimit(submission.source)||submission.id!==lesson.id||
          submission.digest!==checksum(submission.source)||!/^[a-f0-9]{32}$/.test(submission.submission))
        throw Error('Подання пошкоджене. Запусти локальні тести й здай його повторно.');
      if(submission.revision!==lesson.revision)throw Error('Матеріали вправи оновилися. Натисни «Підготувати файли» й здай рішення ще раз.');
      source=submission.source;
      tag=submission.submission;
    }else if(input.action==='test-file'||input.action==='submit-file'){
      if(lesson.kind!=='script')throw Error('Для цієї вправи встав один рядок Bash.');
      source=await this.job(distro,'_solution',[lesson.id]);
      if(!withinLimit(source))throw Error('Збережи Bash-скрипт у solution.sh (до 24 КБ).');
    }else if(input.action==='test'||input.action==='submit'){
      if(lesson.kind!=='command'||!withinLimit(input.source)||input.source.includes('\n')||input.source.includes('\r'))
        throw Error('Введи один рядок Bash до 24 КБ.');
      source=input.source;
    }else throw Error('Невідома дія.');
    const digest=checksum(source);
    const existing=this.document.reports[lesson.id];
    if(importing&&existing?.tag===tag&&existing.digest===digest&&existing.revision===lesson.revision){
      if(input.action==='poll')return null;
      if(!existing.technical)return {view:current,report:existing};
    }
    // A manual submission replaces the displayed report, but the CLI inbox
    // can still contain the same previously graded submission on every poll.
    if(input.action==='poll'&&existing?.lastImportedTag===tag)return null;
    if(!importing){
      const report=await this.verify(distro,source,lesson.visible);
      if(input.action==='test'||input.action==='test-file'||!report.passed){
        if(!report.passed&&(input.action==='submit'||input.action==='submit-file')){
          await this.commit({...this.document,gradeTotals:gradeTotals(this.document,lesson.id,report)});
        }
        return {view:current,report:{...report,stage:'local',source}};
      }
    }
    let report;
    try{
      report={...await this.verify(distro,source,lesson.control),stage:'verified',source,digest,tag,revision:lesson.revision};
    }catch(error){
      report={technical:true,message:String(error.message||error),source,digest,tag,revision:lesson.revision};
    }
    if(importing&&!report.technical)report.lastImportedTag=tag;
    else if(existing?.lastImportedTag)report.lastImportedTag=existing.lastImportedTag;
    else if(existing?.tag&&!existing.technical)report.lastImportedTag=existing.tag;
    const duplicate=importing&&existing?.lastImportedTag===tag;
    const next={...this.document,reports:{...this.document.reports,[lesson.id]:report},
      gradeTotals:duplicate?this.document.gradeTotals:gradeTotals(this.document,lesson.id,report),
      completed:{...this.document.completed}};
    if(report.passed&&!next.completed[lesson.id])next.completed[lesson.id]=new Date().toISOString();
    await this.commit(next);
    return {view:this.view(),report};
  }
}

async function jsonBody(req){
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>sourceLimit*6)throw Error('Запит завеликий.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function json(res,status,data){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
}

export async function startServer(directory){
  await mkdir(directory,{recursive:true});
  const course=await new CourseProgress(directory).load();
  const token=randomBytes(24).toString('hex');
  let host,queue=Promise.resolve();
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    if(req.headers.host!==host)return json(res,403,{error:'Потрібна локальна адреса Recall.'});
if(await serveRecallInterface(req,res,path.resolve(root,'../shared')))return;
    if(req.method==='GET'&&Object.hasOwn(assets,req.url)){
      const [file,mime]=assets[req.url];
      try{
        const body=await readFile(path.resolve(root,file));
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});
        res.end(body);
      }catch{json(res,500,{error:'Не вдалося завантажити матеріали курсу.'});}
      return;
    }
    if(req.headers['x-git-tutor-token']!==token)return json(res,403,{error:'Недійсний ключ сесії.'});
    if(req.method==='GET'&&req.url==='/api/recall/status')
      return json(res,200,{version:1,id:'linux',...course.progress()});
    if(req.method!=='POST'||req.url!=='/api')return json(res,404,{error:'Сторінку не знайдено.'});
    if(req.headers.origin!=='http://'+host||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
      return json(res,403,{error:'Відкрий курс із Recall.'});
    try{
      const request=await jsonBody(req);
      const next=queue.then(()=>course.action(request));
      queue=next.catch(()=>{});
      json(res,200,await next);
    }catch(error){json(res,400,{error:error.message});}
  });
  server.requestTimeout=100000;
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{
      host='127.0.0.1:'+server.address().port;
      resolve();
    });
  });
  return {server,token,origin:'http://'+host};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const directory=process.env.LINUX_TUTOR_DATA_DIR;
  if(!directory)throw Error('Запусти Linux і Bash через Recall.');
  const app=await startServer(directory);
  const endpoint=path.join(directory,'recall-endpoint.json');
  await writeFile(endpoint+'.tmp',JSON.stringify({version:1,id:'linux',pid:process.pid,origin:app.origin,token:app.token}));
  await rename(endpoint+'.tmp',endpoint);
}

