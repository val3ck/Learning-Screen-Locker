import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {lstat,mkdir,mkdtemp,realpath,rename,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {textTraces} from '../src/osint/traces-text';
import {tableTraces} from '../src/osint/traces-tables';
import {mediaTraces} from '../src/osint/traces-media';
import {fieldFiles} from '../src/osint/field-files';
import {illustrations,layerViews} from '../src/osint/illustrations';
import type {Day} from '../src/osint/types';
import type {Trace,TraceBook,TraceResult} from '../src/osint/traces';

const traces:Record<number,Trace>={...textTraces,...tableTraces,...mediaTraces};
export const briefings:TraceBook=Object.fromEntries(Object.entries(traces).map(([id,t])=>[
  id,{tool:t.tool,task:t.task,label:t.label,hint:t.hint,names:[...Object.keys(t.files),...Object.keys(t.media??{})]}
]));
const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').replace(/[‐‑–−]/g,'-').toLowerCase();
export function checkTrace(id:number,input:unknown):TraceResult{
  const t=traces[id];
  if(!t||typeof input!=='string'||input.length>120||normalize(input)!==normalize(t.answer))return {ok:false};
  return {ok:true,answer:t.answer,lesson:t.lesson};
}

// The example is deliberately unrelated to any evidence in the active case.
const examples:Record<string,Record<string,string>>={
  rg:{'train.log':'07:15 | R2 | east | 802\r\n07:40 | R3 | west | 149\r\n'},
  csv:{'train.csv':'Item,Status,Team\r\nmap,ready,Blue\r\nphoto,waiting,Gold\r\n'},
  compare:{'old.txt':'map.png\r\nplan-a.pdf\r\n','new.txt':'map.png\r\nplan-b.pdf\r\n'},
  json:{'train.json':'{"station":{"name":"Park","routes":[{"line":"A","count":18},{"line":"B","count":12}]}}'},
};
export const labName='lab-v1';
const execute=promisify(execFile);
export function toolBins(base:string,packaged:boolean){
  return packaged?[path.join(base,'osint-tools','exif','bin'),path.join(base,'osint-tools','rg','bin')]:
    [path.join(base,'node_modules','exiftool-vendored.exe','bin'),path.join(base,'node_modules','@vscode','ripgrep-win32-x64','bin')];
}
async function installedBins(){
  const {app}=await import('electron');
  return toolBins(app.isPackaged?process.resourcesPath:app.getAppPath(),app.isPackaged);
}

// The renderer supplies only a day number. No command, file name, tag or path
// comes from a learner, notes, HTML in Downloads or a local shell profile.
export async function startCaseTerminal(dir:string){
  const bins=await installedBins();
  const env:NodeJS.ProcessEnv={...process.env,LANG:'C',LC_ALL:'C',LC_CTYPE:'C'};
  for(const key of Object.keys(env))if(key.toLowerCase()==='path')delete env[key];
  env.Path=[...bins,process.env.PATH].join(path.delimiter);
  const shell=path.join(process.env.SystemRoot!,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const init="[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $OutputEncoding=[Console]::OutputEncoding; Write-Host 'Recall  /  OSINT Path' -ForegroundColor Green; Get-ChildItem -Name";
  // Give the interactive shell its own console, independent of the Electron process.
  env.RECALL_LAB_INIT=init;
  const launch=`Start-Process -FilePath (Join-Path $PSHOME powershell.exe) -WorkingDirectory ([Environment]::CurrentDirectory) -ArgumentList @('-NoProfile','-NoLogo','-NoExit','-Command',$env:RECALL_LAB_INIT) -ErrorAction Stop`;
  await execute(shell,['-NoProfile','-NonInteractive','-Command',launch],{cwd:dir,env,windowsHide:true,timeout:12000});
}

async function createMedia(dir:string,day:Day,t:Trace){
  const {BrowserWindow}=await import('electron');
  const [bin]=await installedBins();
  const win=new BrowserWindow({show:false,width:1080,height:700,useContentSize:true,webPreferences:{
    javascript:false,nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false,
  }});
  const load=(html:string)=>win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
  const kit=fieldFiles(day);
  try{
    const media={...t.media,'demo/sample.pdf':{source:'demo',tags:{'PDF:Author':'City Archive','PDF:Subject':'Park map'}}};
    for(const [name,{source,tags}] of Object.entries(media)){
      const target=path.join(dir,name);
      if(name.endsWith('.pdf')){
        const html=source==='demo'?'<h1>City Archive</h1><p>Training copy / Park map</p>':kit[source+'.html'];
        if(!html)throw Error('Немає джерела PDF');
        await load(html);
        await writeFile(target,await win.webContents.printToPDF({pageSize:'A4',printBackground:true}),{flag:'wx'});
      }else{
        const svg=source==='before'?layerViews[0]:source==='after'?layerViews[1]:illustrations[source];
        const size=/viewBox="0 0 (\d+) (\d+)"/.exec(svg);
        if(!size)throw Error('Невідома ілюстрація');
        const h=Math.round(1080*Number(size[2])/Number(size[1]));
        win.setContentSize(1080,h);
        await load('<style>body{margin:0;background:#f3f5eb}svg{display:block;width:100vw;height:100vh}</style>'+svg);
        const shot=await win.webContents.capturePage();
        if(shot.isEmpty())throw Error('Не створено ілюстрацію');
        await writeFile(target,shot.toJPEG(94),{flag:'wx'});
      }
      const values=Object.entries(tags).map(([key,value])=>'-'+key+'='+value);
      await execute(path.join(bin,'exiftool.exe'),['-overwrite_original','-sep','|',...values,name],
        {cwd:dir,windowsHide:true,timeout:20000,env:{...process.env,LANG:"C",LC_ALL:"C",LC_CTYPE:"C"}});
    }
  }finally{win.destroy();}
}

// Publish a new subfolder atomically, including on top of pre-lab exports.
// Never parse or rewrite files the player has already received.
export async function prepareTrace(dir:string,day:Day){
  // Windows may expose the same parent by its short (8.3) name.
  const parent=await lstat(dir);
  if(parent.isSymbolicLink()||!parent.isDirectory())throw Error('Тека справи зайнята посиланням або файлом.');
  const root=await realpath(dir);
  const t=traces[day.id],dest=path.join(root,labName);
  const existing=await lstat(dest).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='ENOENT')throw e;});
  if(existing){
    if(existing.isSymbolicLink()||!existing.isDirectory()||await realpath(dest)!==dest)
      throw Error('Тека для практики зайнята посиланням або файлом.');
    return dest;
  }
  const staging=await mkdtemp(path.join(root,'.recall-lab-'));
  try{
    await mkdir(path.join(staging,'demo'));
    for(const [name,text] of Object.entries(t.files)){
      await writeFile(path.join(staging,name),text,{encoding:'utf8',flag:'wx'});
    }
    for(const [name,text] of Object.entries(examples[t.tool]??{})){
      await writeFile(path.join(staging,'demo',name),text,{encoding:'utf8',flag:'wx'});
    }
    if(t.media)await createMedia(staging,day,t);
    await rename(staging,dest);
  }catch(error){
    await rm(staging,{recursive:true,force:true}).catch(()=>{});
    throw error;
  }
  return dest;
}
