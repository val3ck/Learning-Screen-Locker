import {lstat,mkdir,mkdtemp,realpath,rename,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';

import {prepareTrace,startCaseTerminal} from './osint-traces';
import type {Day} from '../src/osint/types';
import {fieldFiles,numberOf} from '../src/osint/field-files';
const folder='Recall OSINT - Дві Марти';
type Copy=Record<string,string|Buffer>;

function partsFor(name:string){
  const parts=name.split('/');
  if(parts.some(part=>!part||/[. ]$/.test(part)||/[<>:"|?*\\\x00-\x1f]/.test(part)||
    /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))){
    throw Error('Некоректна назва навчального файла.');
  }
  return parts;
}

// Only populate a freshly created directory. Once published, its contents belong
// to the player. Never follow, repair or replace individual entries on reopen.
export async function prepareCaseCopy(root:string,files:Copy,day?:Day){
  await mkdir(root,{recursive:true});
  const parent=await realpath(root);
  const destination=path.join(parent,day?'Recall OSINT - '+numberOf(day):folder);
  const existing=await lstat(destination).catch((error:NodeJS.ErrnoException)=>{
    if(error.code!=='ENOENT')throw error;
  });
  if(existing){
    if(existing.isSymbolicLink()||!existing.isDirectory()||await realpath(destination)!==destination)
      throw Error('Шлях до теки справи зайнятий файлом або посиланням.');
    return destination;
  }
  if(day?.sources.some(s=>s.kind==='PDF')){
    const {BrowserWindow}=await import('electron');
    const window=new BrowserWindow({show:false,webPreferences:{javascript:false,sandbox:true,nodeIntegration:false,contextIsolation:true}});
    try{
      for(const s of day.sources.filter(s=>s.kind==='PDF')){
        const html=String(files[s.id+'.html']);
        await window.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
        files[s.id+'.pdf']=await window.webContents.printToPDF({pageSize:'A4',printBackground:true});
      }
    }finally{window.destroy();}
  }
  const entries=Object.entries(files).map(([key,text])=>({parts:partsFor(key),text}));
  const staging=await mkdtemp(path.join(parent,'.recall-osint-'));
  try{
    for(const {parts,text} of entries){
      const target=path.join(staging,...parts);
      await mkdir(path.dirname(target),{recursive:true});
      await writeFile(target,text,{encoding:'utf8',flag:'wx'});
    }
    await rename(staging,destination);
  }catch(error){
    await rm(staging,{recursive:true,force:true}).catch(()=>{});
    throw error;
  }
  return destination;
}

async function createDisk(day?:Day){
  const {app}=await import('electron');
  const {caseFiles}=await import('../src/osint/archive-files');
  const preview=process.argv.includes('--demo')||process.argv.includes('--smoke');
  const root=preview?(process.env.RECALL_DEMO_DATA_DIR||app.getPath('userData')):app.getPath('downloads');
  const dir=await prepareCaseCopy(path.resolve(root),day?fieldFiles(day):caseFiles(),day);
  return {root:dir,lab:day?await prepareTrace(dir,day):dir};
}

const opening=new Map<number,ReturnType<typeof createDisk>>();
async function disk(day?:Day){
  const key=day?.id??0;
  const current=opening.get(key);
  if(current)return current;
  const result=createDisk(day).finally(()=>opening.delete(key));
  opening.set(key,result);
  return result;
}
export async function openCaseDisk(day?:Day,mode:'root'|'folder'|'terminal'='root'){
  const {shell}=await import('electron');
  const {root,lab}=await disk(day);
  const dir=mode==='root'?root:lab;
  if(!process.argv.includes('--demo')&&!process.argv.includes('--smoke')){
    if(mode==='terminal')await startCaseTerminal(dir);
    else if(await shell.openPath(dir))throw Error('Не вдалося відкрити теку. Її збережено в '+dir);
  }
  return dir;
}
