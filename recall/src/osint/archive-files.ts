import {directories,files,pageById,pages,people,type RecordPage} from './press';
import {logSnapshots} from './log-records';
import {stampRecord} from './stamp-records';
import {routeSvg} from './route-art';
import {portrait} from './portraits';

// The export is a small, script-free mirror. Keep .example addresses as plain
// provenance labels: opening a source must never leave this local collection.
const style=`
*{box-sizing:border-box}
body{margin:0;background:#f1efe7;color:#192f32;font:17px/1.6 "Segoe UI",sans-serif;overflow-wrap:anywhere}
main{max-width:960px;margin:auto;padding:clamp(14px,4vw,42px)}
header,footer,.meta{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}
header{padding-bottom:14px;border-bottom:3px double #405550}
header b,small,h2,footer{font:600 13px/1.5 Consolas,monospace;color:#47605a}
header b,h2{letter-spacing:.09em;text-transform:uppercase}
a{color:#115a4d;text-underline-offset:4px}
a:hover{color:#a33e1d}
a:focus-visible{outline:3px solid #a33e1d;outline-offset:3px}
h1{font:700 clamp(28px,5vw,48px)/1.1 Georgia,serif;letter-spacing:-.03em;margin:18px 0}
h2{margin:30px 0 12px}
p{max-width:65ch;white-space:pre-line}
article{margin-top:24px;background:#fffefa;border:1px solid #dbd9cd;border-top:5px solid #aa4728;padding:clamp(16px,4vw,36px);box-shadow:0 4px 16px #242d2409}
article.people{border-top-color:#48766a}
article.files{border-top-color:#957333}
.meta{font-size:14px;color:#576255}
.meta b{font-size:18px;color:#23463a}
nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:12px}
nav a{background:#fffefa;display:block;border:1px solid #d1d5c7;border-radius:6px;text-decoration:none;padding:14px 16px;font-weight:600}
nav a:hover{border-color:currentColor}
nav small,.original{display:block}
nav small{margin-bottom:5px}
.original{margin-top:12px}
img{display:block;width:100%;max-width:540px;margin:16px 0 8px}
.people img{max-width:124px}
footer{margin-top:36px;border-top:1px solid #bbc4bb;padding-top:13px}
`;

function esc(s:string){
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
const htmlPath=(page:RecordPage)=>page.section+'/'+page.id+'.html';
function documentHtml(title:string,content:string,prefix:string){
  return `<!doctype html>
<html lang="uk"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file: 'self'; style-src file: 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Архів Т7</title>
<link rel="stylesheet" href="${prefix}archive.css">
</head><body><main>
<header><a href="${prefix}index.html">Архів Т7</a><b>Вересень 2026 · Міська преса</b></header>
${content}
<footer><a href="${prefix}index.html">До покажчика</a>Recall · Навчальна справа · Усі персонажі й видання вигадані</footer>
</main></body></html>`;
}

function links(heading:string,items:RecordPage[],prefix=''){
  return `<h2>${heading}</h2><nav aria-label="${heading}">${items.map(p=>
    `<a href="${prefix}${htmlPath(p)}"><small>${esc(p.publisher)} · ${p.date}</small>${esc(p.title)}</a>`
  ).join('\n')}</nav>`;
}

function plainText(p:RecordPage){
  const fragments=p.id==='draft'?[
    '', 'Смужки до підпису', 'не буде висадки.', 'тимчасово', 'на всьому маршруті',
    'на зупинці «Маяк»', 'назавжди', 'не буде посадки.', '', 'Вісник · № 36 · В-42',
  ]:[];
  return [p.title,p.url,p.date,'',p.body,...fragments].join('\n');
}

export function caseFiles():Record<string,string>{
  const archive:Record<string,string>={
    'archive.css':style,
    'index.html':documentHtml('Покажчик',`
      <h1>Дві Марти · Справа Т7</h1>
      <p>У місті поширюють скан схеми маршруту. Почни з <a href="sites/rumor.html">допису «Гомону»</a>. Переходь за посиланнями між публікаціями, перевіряй дати й порівнюй оригінали файлів. Закріплюй знахідки на дошці в Recall.</p>
      ${links('Сайти',directories)}${links('Люди',people)}${links('Файли',files)}`,''),
  };
  const originals:Record<string,string[]>= {};
  function attach(id:string,path:string,body:string){
    archive[path]=body;
    (originals[id]??=[]).push(path);
  }
  attach('attachment','files/SCAN_09.svg',routeSvg(true));
  attach('base','files/t7.svg',routeSvg(false));
  attach('marta-v','people/marta-v.svg',portrait('editor'));
  attach('marta-l','people/marta-l.svg',portrait('artist'));
  attach('stamp','files/linia-83.txt',stampRecord);
  for(const copy of logSnapshots)attach('log','archive/'+copy.date+'.txt',copy.body);
  for(const file of files){
    if(file.url.endsWith('.txt'))attach(file.id,'files/'+file.url.split('/').pop(),plainText(file));
  }

  for(const p of pages){
    const media=(originals[p.id]??[]).map(path=>{
      const preview=path.endsWith('.svg')?`<img src="../${path}" alt="${esc(p.title)}">`:'';
      return `<a class="original" href="../${path}">${preview}Відкрити ${path.split('/').pop()}</a>`;
    }).join('\n');
    archive[htmlPath(p)]=documentHtml(p.title,`
      <article class="${p.section}">
        <div class="meta"><b>${esc(p.publisher)}</b><span>${esc(p.url)}</span><time>${p.date}</time></div>
        <h1>${esc(p.title)}</h1><p>${esc(p.body)}</p>
        ${media}
      </article>
      ${links('Пов’язані матеріали',p.links.map(pageById),'../')}`,'../');
  }
  return archive;
}
