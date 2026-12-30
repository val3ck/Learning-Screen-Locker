import {shell} from 'electron';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {resolveRustWorkshopPath} from './locations';

const origin = 'http://127.0.0.1:8000';
let opening: Promise<void> | undefined;

async function probe(expected: Buffer): Promise<'ready' | 'absent' | 'occupied'> {
  let response: Response;
  try {
    response = await fetch(origin + '/content.js',{
      signal:AbortSignal.timeout(1500),redirect:'manual',cache:'no-store',
    });
  } catch (error) {
    const cause = (error as {cause?: {code?: string}} | undefined)?.cause;
    return cause?.code === 'ECONNREFUSED' ? 'absent' : 'occupied';
  }
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) !== expected.length) {
    await response.body?.cancel().catch(()=>{});
    return 'occupied';
  }
  const reader = response.body.getReader();
  let offset = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) return offset === expected.length ? 'ready' : 'occupied';
      const end = offset + value.length;
      if (end > expected.length || !expected.subarray(offset,end).equals(value)) return 'occupied';
      offset = end;
    }
  } catch { return 'occupied'; }
  finally { await reader.cancel().catch(()=>{}); }
}

async function launch(projectRoot: string, packaged: boolean) {
  const root = await resolveRustWorkshopPath(projectRoot,packaged);
  if (!root) throw Error('Recall не знайшов Rust Workshop. Перевір папку PGM/rust із serve.mjs та сайтом у www.');
  const expected = await readFile(path.join(root,'www','content.js'));
  const running = await probe(expected);
  if (running === 'occupied') throw Error('На порту 8000 відповідає інший сайт або інша копія Rust Workshop. Звільни порт і відкрий курс знову.');
  if (running === 'absent') {
    const child = spawn(process.execPath,[path.join(root,'serve.mjs')],{
      cwd:root,detached:true,windowsHide:true,stdio:'ignore',
      env:{...process.env,ELECTRON_RUN_AS_NODE:'1',HOST:'127.0.0.1',PORT:'8000'},
    });
    let failed = false;
    child.once('error',()=>{failed = true;});
    child.once('exit',()=>{failed = true;});
    child.unref();
    const deadline = Date.now() + 7000;
    let ready = false;
    while (Date.now() < deadline) {
      await wait(170);
      const result = await probe(expected);
      if (result === 'ready') {
        ready = true;
        break;
      }
      if (result === 'occupied' || failed) break;
    }
    if (!ready) {
      if (!failed) child.kill();
      throw Error('Локальний сайт Rust Workshop не запустився. Перевір порт 8000 і спробуй відкрити курс ще раз.');
    }
  }
  await shell.openExternal(origin + '/?from=recall');
}

export function openRustWorkshop(projectRoot: string, packaged: boolean) {
  opening ??= launch(projectRoot,packaged).finally(()=>{opening = undefined;});
  return opening;
}
