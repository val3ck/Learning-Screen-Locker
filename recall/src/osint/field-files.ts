import type {Day,Source} from './types';
import {illustrations,layerViews} from './illustrations';
import {practices} from './practices';

const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const csv=(rows:string[][])=>'\ufeff'+rows.map(r=>r.map(value=>'"'+value.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
export const numberOf=(d:Day)=>String(d.id).padStart(2,'0');
const rowData=(s:Source)=>[...(s.rows||[]),...Object.entries(s.fields||{}).filter(([k])=>!s.rows?.some(([key])=>key===k))];

function wrap(title:string,body:string){
  return `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'">
    <title>${esc(title)}</title><style>
    body{margin:2em auto;max-width:850px;padding:0 4%;background:#f5f4ed;color:#1b3b33;font:17px/1.55 'Segoe UI',sans-serif;overflow-wrap:anywhere}
    h1,h2{font-family:Georgia,serif;line-height:1.2} a{color:#1b574a} small{color:#496758} article{border-top:3px solid #478269;background:#fffef7;padding:1em 1.25em;margin:1em 0}
    img{max-width:100%;max-height:400px} pre{white-space:pre-wrap} li{padding:.3em}
    @media print{body,article{margin:0;padding:0;background:white}article{padding:1em 0}.web{display:none}}
    </style><body><small>RECALL　/　OSINT PATH　 ·　НАВЧАЛЬНА КОПІЯ</small>
    <h1>${esc(title)}</h1>${body}<p><small>Лиманськ · Усі персонажі та джерела вигадані. Дати збереження файлів на диску не є датами подій.</small></p></body></html>`;
}

// Export only the fixed catalog. Answers, notes and real account information
// are never used to build the training folder.
export function fieldFiles(d:Day){
  const output:Record<string,string>={};
  const fields=[['id','документ','поле','значення']];
  const list=[['id','дата','тип','назва','адреса','текст']];
  const practice=practices[d.id];
  if(d.id===11){output['before.svg']=layerViews[0];output['after.svg']=layerViews[1];}
  const items=d.sources.map(s=>{
    const files:string[]=[];
    const add=(suffix:string,body:string)=>{const key=s.id+'.'+suffix;output[key]=body;files.push(key);};
    list.push([s.id,s.date,s.kind,s.title,s.url,s.body]);
    const rows=rowData(s);
    for(const [k,v] of rows)fields.push([s.id,s.title,k,v]);
    add('txt',[s.title,s.url,s.date,'',s.body,...rows.map(row=>row.join(' · '))].join('\r\n'));
    if(s.raw)add(s.kind==='HTML'?'html.txt':'json',s.raw);
    if(illustrations[s.id])add('svg',illustrations[s.id]);
    if(s.kind==='PDF')files.push(s.id+'.pdf');
    if(s.id==='d11-layers')files.push('before.svg','after.svg');
    const links=files.map(f=>`<a href="${f}">${f}</a>`).join('　');
    const heading=`<small>${esc(s.kind)}　/　${s.date}　/　${esc(s.url)}</small>`;
    output[s.id+'.html']=wrap(s.title,`${heading}<article><p>${esc(s.body)}</p>
      ${illustrations[s.id]?`<img src="${s.id}.svg" alt="${esc(s.title)}">`:''}
      ${rows.map(([k,v])=>`<p><b>${esc(k)}</b>　${esc(v)}</p>`).join('')}
      ${s.raw?`<pre>${esc(s.raw)}</pre>`:''}</article>
      <div class="web">${links}<p>${(s.links||[]).map(id=>`<a href="${id}.html">${esc(d.sources.find(x=>x.id===id)!.title)}</a>`).join('　')}</p>
      <a href="index.html">← До покажчика</a></div>`);
    return `<article>${heading}<h2><a href="${s.id}.html">${esc(s.title)}</a></h2><p>${esc(s.body)}</p>${links}</article>`;
  }).join('');
  output['sources.csv']=csv(list);
  if(fields.length>1)output['fields.csv']=csv(fields);
  output['index.html']=wrap(numberOf(d)+' · '+d.title,`<p>${esc(d.brief)}</p><article><strong>Практика з файлами</strong><p>У теці <code>lab-v1</code> лежать матеріали для розслідування. У Recall відкрий «Доказ із файлів» і запусти PowerShell з інструментами. Папка <code>demo</code> містить окремий приклад.</p></article><h2>${esc(practice[0])}</h2>
    <p>${esc(practice[1])}</p><a href="sources.csv">Таблиця джерел</a>　${fields.length>1?'<a href="fields.csv">Таблиця полів</a>':''}${items}`);
  return output;
}
