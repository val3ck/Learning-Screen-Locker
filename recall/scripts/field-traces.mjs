import assert from 'node:assert/strict';
import path from 'node:path';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {readFile,copyFile} from 'node:fs/promises';
import {tsImport} from 'tsx/esm/api';

const {textTraces}=await tsImport('../src/osint/traces-text.ts',import.meta.url);
const {tableTraces}=await tsImport('../src/osint/traces-tables.ts',import.meta.url);
const {mediaTraces}=await tsImport('../src/osint/traces-media.ts',import.meta.url);
const {intros}=await tsImport('../src/osint/trace-guide.ts',import.meta.url);
const {toolBins,labName}=await tsImport('../electron/osint-traces.ts',import.meta.url);
const traces={...textTraces,...tableTraces,...mediaTraces};
const tried=new Set();
const expected={rg:'802',csv:'Blue',exif:'City Archive',json:'18',compare:'plan-b.pdf'};

async function verifyTool(dir,exe,t,first){
  const bins=toolBins(exe?path.join(path.dirname(exe),'resources'):process.cwd(),!!exe);
  const env={...process.env,LC_ALL:'C',LANG:'C',LC_CTYPE:'C'};
  for(const key of Object.keys(env))if(key.toLowerCase()==='path')delete env[key];
  env.Path=bins.join(';')+';'+process.env.PATH;
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  // Only fixed, source-controlled fixtures are used as commands, never UI text.
  const invoke=async cmd=>{
    const {stdout}=await promisify(execFile)(shell,['-NoProfile','-NonInteractive','-Command',
      "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); "+cmd],
      {cwd:dir,env,timeout:20000,windowsHide:true});
    return stdout;
  };
  if(first)assert.ok((await invoke(intros[t.tool].demo)).includes(expected[t.tool]),'demo '+t.tool);
  const output=await invoke(t.solution);
  assert.ok(output.includes(t.answer),t.tool+' not found in '+output.slice(0,320));
  for(const name of Object.keys(t.media??{})){
    const bytes=await readFile(path.join(dir,name));
    assert.ok(bytes.length>3000,name+' small');
    if(name.endsWith('.jpg')){
      assert.equal(bytes.readUInt16BE(0),0xffd8);
      if(process.env.RECALL_OSINT_PREVIEW)await copyFile(path.join(dir,name),path.join(process.env.RECALL_OSINT_PREVIEW,'osint-proof-'+name));
    }
    else assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  }
}

export async function solveTrace(page,id,root,exe,shot){
  const modal=page.locator('.trace-dialog'),t=traces[id];
  const first=!tried.has(t.tool);
  await modal.waitFor();
  const guide=modal.locator('.trace-guide');
  assert.equal(await guide.evaluate(el=>el.open),first,'first encounter '+id);
  tried.add(t.tool);
  if(!first)await guide.locator('summary').click();
  assert.equal(await modal.locator('.trace-command code').textContent(),intros[t.tool].demo);
  const prev=page.viewportSize();
  await page.setViewportSize({width:410,height:820});
  if(first)await shot('osint-mobile-'+t.tool);
  const overflow=await modal.evaluate(el=>[el,...el.querySelectorAll('*')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth]));
  assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Trace '+id+' mobile overflow '+JSON.stringify(overflow).slice(0,300));
  await page.setViewportSize(prev);
  if(first)await shot('osint-tools-'+t.tool);
  const dir=path.join(root,'Recall OSINT - '+String(id).padStart(2,'0'),labName);
  await modal.locator('[data-terminal]').click();
  await modal.locator('[data-terminal]:enabled').waitFor({timeout:45000});
  const note=await modal.locator('.trace-note').innerText();
  assert.ok(note.endsWith(path.relative(root,dir)),'lab '+id+' not opened: '+note);
  await verifyTool(dir,exe,t,first);
  const input=modal.locator('input');
  await input.fill('no proof');
  await input.press('Enter');
  await modal.locator('.field-feedback:not(:empty)').waitFor();
  if(id===1){
    await modal.locator('[data-exit]').click();
    await page.locator('#field [data-act=trace]').click();
    assert.equal(await input.inputValue(),'no proof');
    assert.equal(await guide.evaluate(el=>el.open),false);
  }
  await input.fill(' '+t.answer.toUpperCase()+' ');
  await input.press('Enter');
  await modal.locator('[data-return]').click();
  await modal.waitFor({state:'detached'});
  await page.locator('#field [data-act=trace][data-solved=true]').waitFor();
  console.log('PASS OSINT Path · '+id+' real '+t.tool+' and evidence');
}
