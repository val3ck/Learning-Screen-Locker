import {execFile} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {access,cp,lstat,mkdir,mkdtemp,readFile,readdir,rename,rm,symlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {observations,ticketReporter} from './ticket-observations';
import type {PracticeTicket,TicketProject,TicketReport} from '../src/core/daily-tickets';

const run = promisify(execFile);
const omitted = new Set(['.git','node_modules','lib-build','.recall-tmp']);
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|USERPROFILE|LOCALAPPDATA|APPDATA|COMSPEC|PROGRAMFILES(?:\(X86\))?|TEMP|TMP)$/i.test(key)));
const exists = (file:string) => access(file).then(()=>true,()=>false);

async function command(binary:string,args:string[],cwd:string,timeout=25_000,isolated=false) {
  try {
    const result=await run(binary,args,{cwd,timeout,env:{...environment,
      ...(isolated?{TEMP:cwd,TMP:cwd,TMPDIR:cwd}:{}),CI:'1'},windowsHide:true,maxBuffer:1024*1024});
    return {ok:true,stdout:result.stdout,detail:''};
  } catch (failure) {
    const error=failure as Error & {stdout?:string;stderr?:string;killed?:boolean};
    const detail=error.killed?'Команда перевищила обмеження часу.':
      [error.stdout,error.stderr].filter(Boolean).join('\n').trim()||error.message;
    return {ok:false,stdout:error.stdout??'',detail:detail.slice(-2400)};
  }
}

async function must(binary:string,args:string[],cwd:string,timeout?:number) {
  const result=await command(binary,args,cwd,timeout);
  if(!result.ok)throw Error(`${binary} ${args.join(' ')}\n${result.detail}`);
  return result.stdout.trim();
}

function git(args:string[],cwd:string,timeout?:number) {
  return must('git',['-c','core.hooksPath=NUL',...args],cwd,timeout);
}

async function copyWorkspace(from:string,to:string,linkedDependencies?:string) {
  await cp(from,to,{recursive:true,filter:async file=>{
    if(path.relative(from,file).split(path.sep).some(part=>omitted.has(part)))return false;
    const stat=await lstat(file);
    return stat.isDirectory()||stat.isFile();
  }});
  if(linkedDependencies)await symlink(linkedDependencies,path.join(to,'node_modules'),'junction');
}

function testNode(copy:string,cache:string,args:string[]){
  const readPaths=[...new Set([copy,cache,realpathSync.native(copy),realpathSync.native(cache)])];
  return command('node',['--permission',...readPaths.map(folder=>'--allow-fs-read='+folder),
    '--allow-fs-write='+copy,'--allow-fs-write='+realpathSync.native(copy),...args],realpathSync.native(copy),45_000,true);
}

async function runUpstream(project:TicketProject,copy:string,cache:string){
  if(project.id==='commander')return testNode(copy,cache,[
    path.join(cache,'jest','bin','jest.js'),'--runInBand','--no-cache','--coverage=false',
    '--moduleNameMapper',JSON.stringify({'^\\.\\./$':'<rootDir>/index.js'}),'--runTestsByPath',
    'tests/command.help.test.js','tests/options.choices.test.js','tests/command.configureOutput.test.js',
  ]);
  const files=(await readdir(path.join(copy,'src'))).filter(file=>file.endsWith('.test.ts'));
  if(!files.length)return {ok:false,detail:'У src немає штатних тестів проєкту.',stdout:''};
  for(const file of files){
    const result=await testNode(copy,cache,['src/'+file]);
    if(!result.ok)return {...result,detail:file+'\n'+result.detail};
  }
  return {ok:true,detail:'',stdout:''};
}

export class TicketWorkspace {
  constructor(readonly root:string) {}
  folder(project:TicketProject,ticket?:PracticeTicket) {
    return path.join(this.root,ticket?.historical?'history':'projects',project.id,...(ticket?.historical?[ticket.id]:[]));
  }
  private baseline(project:TicketProject,ticket:PracticeTicket) {
    return path.join(this.root,'baselines',project.id,ticket.id);
  }
  private dependencyFolder(project:TicketProject,ticket?:PracticeTicket) {
    const revision=ticket?.historical?.before??project.revision;
    return path.join(this.root,'dependencies',project.id,revision);
  }
  private async clone(project:TicketProject,revision:string,folder:string,branch:string) {
    const parent=path.dirname(folder);
    await mkdir(parent,{recursive:true});
    const staging=await mkdtemp(path.join(parent,'.setup-'));
    try {
      await git(['init','-b',branch],staging);
      await git(['remote','add','origin','https://github.com/'+project.repo+'.git'],staging);
      await git(['fetch','--depth=1','origin',revision],staging,90_000);
      await git(['checkout','-B',branch,'FETCH_HEAD'],staging);
      if(await git(['rev-parse','HEAD'],staging)!==revision)throw Error('Git повернув іншу версію проєкту.');
      await rename(staging,folder);
    } finally {
      await rm(staging,{recursive:true,force:true});
    }
  }
  private async dependencies(project:TicketProject,ticket?:PracticeTicket) {
    const folder=this.dependencyFolder(project,ticket);
    const marker=path.join(folder,'recall-installed');
    if(!await exists(marker)){
      if(!await exists(path.join(folder,'package.json')))await this.clone(project,ticket?.historical?.before??project.revision,folder,'recall-dependencies');
      const install=project.id==='json-server'
        ? 'corepack pnpm@10.30.3 install --frozen-lockfile --ignore-scripts'
        : 'npm ci --ignore-scripts --no-audit --no-fund';
      await must('cmd.exe',['/d','/c',install],folder,180_000);
      await writeFile(marker,'ok\n');
    }
    return path.join(folder,'node_modules');
  }
  async prepare(project:TicketProject,ticket:PracticeTicket) {
    const folder=this.folder(project,ticket);
    const cache=await this.dependencies(project,ticket);
    if(!await exists(folder))await this.clone(project,ticket.historical?.before??project.revision,folder,'recall/'+(ticket.historical?ticket.id:project.id));
    if(!await exists(path.join(folder,'node_modules')))await symlink(cache,path.join(folder,'node_modules'),'junction');
    const baseline=this.baseline(project,ticket);
    if(!await exists(baseline)){
      await mkdir(path.dirname(baseline),{recursive:true});
      const staging=await mkdtemp(path.join(path.dirname(baseline),'.snapshot-'));
      try {await copyWorkspace(folder,staging);await rename(staging,baseline);}
      finally {await rm(staging,{recursive:true,force:true});}
    }
    if(!await exists(path.join(folder,'recall-observe.mjs')))await writeFile(path.join(folder,'recall-observe.mjs'),observations,{flag:'wx'});
    return folder;
  }
  async branch(folder:string) {return git(['branch','--show-current'],folder);}
  async check(project:TicketProject,ticket:PracticeTicket,previous:PracticeTicket[]):Promise<TicketReport> {
    const folder=this.folder(project,ticket);
    const filename='recall-'+ticket.id+'.test.mjs';
    const pathname=path.join(folder,filename);
    if(!await exists(pathname))throw Error(`Створи власний тест у ${filename}, збережи файл і повернися до перевірки.`);
    const metadata=await lstat(pathname);
    if(!metadata.isFile()||metadata.size>256_000)throw Error('Файл тесту має бути звичайним текстовим файлом.');
    const test=await readFile(pathname);
    const cache=await this.dependencies(project,ticket);
    await mkdir(this.root,{recursive:true});
    const temp=await mkdtemp(path.join(this.root,'.check-'));
    try{
      const before=path.join(temp,'before'),after=path.join(temp,'after');
      await Promise.all([copyWorkspace(this.baseline(project,ticket),before,cache),copyWorkspace(folder,after,cache)]);
      for(const copy of [before,after]){
        await writeFile(path.join(copy,filename),test);
        await writeFile(path.join(copy,'recall-observe.mjs'),observations);
        await writeFile(path.join(copy,'recall-reporter.mjs'),ticketReporter);
      }
      const node=(copy:string,args:string[])=>testNode(copy,cache,args);
      const args=['--test','--test-isolation=none','--test-reporter=./recall-reporter.mjs',filename];
      const initial=await node(before,args),fixed=await node(after,args);
      function outcome(result:Awaited<ReturnType<typeof command>>){
        for(const line of result.stdout.split(/\r?\n/)){
          try {
            const entry=JSON.parse(line) as {name:string;passed:boolean;code?:string;actual?:unknown;expected?:unknown;message?:string};
            if(entry.name===ticket.id)return entry;
          } catch {/* A learner's diagnostic output is not a test event. */}
        }
      }
      const initialTest=outcome(initial),fixedTest=outcome(fixed);
      const probe=async(copy:string,caseTicket:PracticeTicket,alternate=false)=>{
        const expr=`import {observe} from './recall-observe.mjs'; console.log(JSON.stringify(await observe(${JSON.stringify(caseTicket.id)},${alternate})))`;
        const result=await node(copy,['--input-type=module','-e',expr]);
        if(!result.ok)throw Error(result.detail);
        return JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1)!) as unknown;
      };
      const beforeValue=await probe(before,ticket);
      const originalOk=!initial.ok && initialTest?.code==='ERR_ASSERTION'&&
        initialTest.actual===beforeValue&&initialTest.expected===ticket.expected&&beforeValue!==ticket.expected;
      const fixedOk=fixed.ok&&fixedTest?.passed===true;
      const rows:TicketReport['rows']=[
        {label:'Твій тест до виправлення',ok:originalOk,detail:originalOk?`Отримав ${JSON.stringify(beforeValue)}, очікував ${JSON.stringify(ticket.expected)}.`:
          initialTest?.message||initial.detail||`Потрібен тест із назвою «${ticket.id}», що падає через описану поведінку.`},
        {label:'Твій тест після виправлення',ok:fixedOk,detail:fixedOk?'Тест пройшов.':fixedTest?.message||fixed.detail||'Перевір назву й умову тесту.'},
      ];
      for(const item of [ticket,...previous]){
        const actual=await probe(after,item),alternate=await probe(after,item,true);
        const ok=actual===item.expected&&alternate===item.expected;
        rows.push({label:item.title,ok,detail:ok?'Обидва контрольні випадки проходять.':
          `Очікується ${JSON.stringify(item.expected)}. Результати — ${JSON.stringify(actual)} і ${JSON.stringify(alternate)}.`});
      }
      for(const item of previous){
        const testFile='recall-'+item.id+'.test.mjs';
        const result=await node(after,['--test','--test-isolation=none',testFile]);
        rows.push({label:'Твій попередній тест · '+item.title,ok:result.ok,detail:result.ok?'Тест пройшов.':result.detail});
      }
      const upstream=await runUpstream(project,after,cache);
      rows.push({label:'Штатні тести проєкту',ok:upstream.ok,detail:upstream.ok?'Штатна перевірка пройшла.':upstream.detail});
      return {passed:rows.every(row=>row.ok),rows};
    }finally{await rm(temp,{recursive:true,force:true});}
  }
  liveFolder(project:TicketProject,number:number) {return path.join(this.root,'contributions',project.id,String(number));}
  async prepareLive(project:TicketProject,revision:string,number:number) {
    const folder=this.liveFolder(project,number);
    const cache=await this.dependencies({...project,revision});
    if(!await exists(folder))await this.clone(project,revision,folder,'issue-'+number);
    if(!await exists(path.join(folder,'node_modules')))await symlink(cache,path.join(folder,'node_modules'),'junction');
    return folder;
  }
  async checkLive(project:TicketProject,revision:string,number:number) {
    const folder=this.liveFolder(project,number),head=await this.head(folder);
    const dirty=await git(['status','--porcelain'],folder);
    if(dirty||head===revision)throw Error('Збережи зміни й зроби коміт із виправленням у робочій гілці.');
    const cache=await this.dependencies({...project,revision});
    const test='recall-issue-'+number+'.test.mjs';
    if(!await exists(path.join(folder,test)))throw Error('Додай власний тест '+test+' до коміту.');
    const temp=await mkdtemp(path.join(this.root,'.live-check-'));
    try{
      await copyWorkspace(folder,temp,cache);
      await writeFile(path.join(temp,'recall-reporter.mjs'),ticketReporter);
      const authored=await testNode(temp,cache,['--test','--test-isolation=none','--test-reporter=./recall-reporter.mjs',test]);
      const expected='issue-'+number;
      const passed=authored.ok&&authored.stdout.split(/\r?\n/).some(line=>{
        try {const event=JSON.parse(line);return event.name===expected&&event.passed===true;}
        catch{return false;}
      });
      const upstream=await runUpstream(project,temp,cache);
      const rows=[
        {label:'Твій тест для відкритої задачі',ok:passed,detail:passed?'Тест пройшов.':authored.detail||'Дай тесту назву '+expected+'.'},
        {label:'Штатні тести проєкту',ok:upstream.ok,detail:upstream.ok?'Штатна перевірка пройшла.':upstream.detail},
      ];
      return {head,report:{passed:rows.every(row=>row.ok),rows}};
    }finally{await rm(temp,{recursive:true,force:true});}
  }
  async remoteBranch(folder:string,repo:string,branch:string) {
    const output=await git(['ls-remote','--heads','https://github.com/'+repo+'.git','refs/heads/'+branch],folder,20_000);
    return output.split(/\s+/)[0]||null;
  }
  async head(folder:string) {return git(['rev-parse','HEAD'],folder);}
}
