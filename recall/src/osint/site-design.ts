type Page = {
  host:string; url:string; title:string; date:string; kind:string; body:string; publisher?:string;
  home:string; visual:string; details:string; related:string; index:string; isHome:boolean;
};

type Edition = {
  name:string; family:'transit'|'dispatch'|'feed'|'news'|'broadcast'|'archive'|'studio';
  ink:string; accent:string; ground:string; symbol:string;
};

const horizon='<path d="M3 26h34M3 32h23" fill="none" stroke="currentColor" stroke-width="3"/><path d="M5 22a15 15 0 1 1 30 0" fill="#ffca56"/>';
function imprint(name:string,family:Edition['family'],ink:string,accent:string,ground:string,path:string):Edition{
  const symbol=`<path d="${path}" fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>`;
  return {name,family,ink,accent,ground,symbol};
}
const editions:Record<string,Edition>={
  'bereh.example':imprint('Прибережна лінія','transit','#0e414f','#0c6576','#eaf5f4',
    'M4 14h7l8-7h16M6 28h8l9-8h12M4 35h14l8-7h9'),
  'ozerne.example':imprint('Озерне · транспорт','transit','#24396a','#334eaa','#f1f4fd',
    'M10 22a13 13 0 1 1 20 0M5 27q7-6 15 0t15 0M5 34q7-6 15 0t15 0M20 10v9'),
  'prystan.example':imprint('Переправа','dispatch','#193752','#195280','#edf3fa',
    'M4 21l16-5 16 5-7 10H11zM12 18V9h16v9M20 9V4M7 36h26'),
  'marshrut.example':imprint('Міські рейси','dispatch','#393049','#613b83','#f4eff7',
    'M5 9h30l-6-5M35 9l-6 5M35 29H5l6-5M5 29l6 5M6 19h28'),
  'kvartal.example':imprint('Наш квартал','feed','#223229','#246232','#edf6ed',
    'M5 5h11v11H5zM24 5h11v11H24zM5 24h11v11H5zM24 24h11v11H24z'),
  'hvylya.example':imprint('На хвилі','feed','#382735','#912f64','#f9f0f5',
    'M3 14h9l5-9 6 18 4-9h10M3 29h9l5-9 6 15 4-6h10'),
  'rankom.example':imprint('Ранком','news','#322c25','#9b4c0f','#fffcf4',
    'M3 29h34M9 29a11 11 0 0 1 22 0M20 6v6M5 13l5 5M35 13l-5 5M10 35h20'),
  'prostir.example':imprint('Простір','news','#172d36','#12655a','#f9fdfa',
    'M5 30V7h30v23M13 33V15h14v18'),
  'dzvin.example':imprint('Дзвін','news','#271e30','#753138','#fdf9f9',
    'M5 29h30l-4-6v-6a11 11 0 0 0-22 0v6zM20 6V3M16 34q4 5 8 0'),
  'rytm.example':imprint('Радіо Ритм','broadcast','#272045','#6d2972','#f6f2fb',
    'M16 17a4 4 0 1 1 8 0a4 4 0 1 1-8 0M12 9a11 11 0 0 0 0 16M28 9a11 11 0 0 1 0 16M16 35l4-14 4 14'),
  'plakat.example':imprint('Плакат','studio','#311d1b','#a5381b','#fff3ed',
    'M6 4h28v32H6zM13 28V11h8a6 6 0 0 1 0 12h-8'),
  'kadr.example':imprint('Другий кадр','studio','#18332e','#1b6853','#eff8ee',
    'M4 10h27v25H4zM10 4h27v25M4 28l8-8 6 6 5-5 8 7M23 15h1'),
  'mozaika.example':imprint('Мозаїка','studio','#222342','#60429a','#f4f2fc',
    'M4 20L20 4l16 16-16 16zM12 12l16 16M12 28l16-16M4 20h32'),
  'vystavka.example':imprint('Синій павільйон','studio','#193252','#224aa2','#ecf4ff',
    'M4 16L20 5l16 11H4M9 21v10M20 21v10M31 21v10M5 36h30'),
  'doky.example':imprint('Книга актів','archive','#413527','#815528','#fbf6eb',
    'M4 6q9-2 16 4 7-6 16-4v24q-9-2-16 4-7-6-16-4zM20 10v24M10 13l4 1M26 14l4-1'),
  'chas.example':imprint('Знімок часу','archive','#37343d','#5c4976','#f4f1f6',
    'M3 18a17 17 0 1 1 4 13M3 9v10h10M20 10v11l6 4'),
  'perelik.example':imprint('Перелік','archive','#243629','#386439','#f4f6ee',
    'M5 9h1m8 0h21M5 20h1m8 0h21M5 31h1m8 0h21'),
  'varta.example':imprint('Варта даних','archive','#1a2b43','#32589c','#edf3fa',
    'M20 3l14 5v11q0 10-14 18Q6 29 6 19V8zM13 19l5 5 9-10'),
  'uhol.example':imprint('Кут сонця','archive','#443521','#854e0e','#fdf6e9',
    'M4 34h32L4 9v25M15 34v-9M24 10a5 5 0 1 0 10 0a5 5 0 1 0-10 0'),
  'misko.example':imprint('Міські торги','archive','#213638','#12605f','#ebf4f3',
    'M4 35h32M8 28V16h7v12M15 28V6h10v22M25 28V12h7v16'),
  'scena.example':imprint('Мала сцена','archive','#3e2330','#86254d','#f8f2f1',
    'M4 5h32v30H4zM4 5q24 3 0 18M36 5Q12 8 36 23M11 28h18'),
  'stela.example':imprint('Атлас опор','archive','#243037','#34566b','#f1f4f6',
    'M13 35l7-31 7 31M7 14h26M10 23h20M16 35h8M4 35h5M31 35h5'),
  'obriy.example':{name:'Обрій',family:'transit',ink:'#103552',accent:'#086651',ground:'#f1f5f6',symbol:horizon},
  'archive.obriy.example':{name:'Обрій · Архів',family:'archive',ink:'#233949',accent:'#28627b',ground:'#eef2f3',symbol:horizon},
  'depo.example':{name:'Депо Лиманська',family:'dispatch',ink:'#13322e',accent:'#0b6757',ground:'#e9f1ee',
    symbol:'<rect x="5" y="5" width="30" height="27" rx="6" fill="currentColor"/><path d="M9 10h22v10H9z" fill="var(--ink)"/><path d="M11 31l-4 6m22-6 4 6" stroke="currentColor" stroke-width="3"/><circle cx="12" cy="26" r="2" fill="var(--ink)"/><circle cx="28" cy="26" r="2" fill="var(--ink)"/>'},
  'strichka.example':{name:'Стрічка',family:'feed',ink:'#182a46',accent:'#195bc4',ground:'#edf2fa',
    symbol:'<rect x="1" y="1" width="38" height="38" rx="12" fill="currentColor"/><path d="M10 13h20M10 20h13M10 27h8" stroke="white" stroke-width="3.4" stroke-linecap="round"/>'},
  'homin.example':{name:'Гомін',family:'feed',ink:'#31213c',accent:'#873184',ground:'#f5eff8',
    symbol:'<path fill="currentColor" d="M2 17a18 15 0 1 1 18 15L8 38l1-9a18 15 0 0 1-7-12"/><path d="M12 17h1m6 0h1m6 0h1" stroke="white" stroke-width="4" stroke-linecap="round"/>'},
  'gazeta.example':{name:'Газета',family:'news',ink:'#292622',accent:'#a23124',ground:'#fffdf7',
    symbol:'<path fill="currentColor" d="M3 6h34v28H3z"/><path d="M8 12h24M8 18h11m-11 5h11m-11 5h11" stroke="white" stroke-width="2.7"/><path d="M22 17h10v12H22z" fill="white"/>'},
  'visnyk.example':{name:'Вісник',family:'news',ink:'#182b40',accent:'#2a546e',ground:'#faf9f4',
    symbol:'<path d="M20 2v32M6 33h28M4 8l16 5 16-5v17l-16 5-16-5z" fill="none" stroke="currentColor" stroke-width="3"/>'},
  'khvylia.example':{name:'Хвиля',family:'news',ink:'#172e47',accent:'#006484',ground:'#fbfdfe',
    symbol:'<path d="M2 13q9-8 18 0t18 0M2 21q9-8 18 0t18 0M2 29q9-8 18 0t18 0" fill="none" stroke="currentColor" stroke-width="3.5"/>'},
  'radio.example':{name:'Радіо Затоки',family:'broadcast',ink:'#311940',accent:'#9b2550',ground:'#faf2f5',
    symbol:'<path d="M4 17v6m8-12v18m8-25v32m8-24v16m8-11v6" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>'},
  'kontur.example':{name:'Контур',family:'archive',ink:'#192c36',accent:'#225694',ground:'#f0f3f6',
    symbol:'<path d="M4 4h32v32H4zM10 10h20v20H10zM16 16h8v8h-8z" fill="none" stroke="currentColor" stroke-width="2.8"/>'},
  'arkhiv.example':{name:'Архів міста',family:'archive',ink:'#433727',accent:'#795232',ground:'#f5f1e8',
    symbol:'<path fill="currentColor" d="M2 5h36v9H2zM5 16h30v19H5z"/><path d="M14 22h12" stroke="white" stroke-width="3"/>'},
  'lihtar.example':{name:'Ліхтар',family:'studio',ink:'#312513',accent:'#9d4b12',ground:'#fff7df',
    symbol:'<path fill="currentColor" d="m20 0 4 12 11-7-7 11 12 4-12 4 7 11-11-7-4 12-4-12-11 7 7-11-12-4 12-4L5 5l11 7z"/>'},
  'linia.example':{name:'Лінія',family:'studio',ink:'#191927',accent:'#4637b5',ground:'#f1f0ff',
    symbol:'<path d="M2 33 18 6m-6 27L28 6m-6 27L38 6" stroke="currentColor" stroke-width="4"/>'},
  'druk.example':{name:'Друк',family:'studio',ink:'#262126',accent:'#992d5b',ground:'#fff3f5',
    symbol:'<g style="mix-blend-mode:multiply"><circle cx="13" cy="14" r="12" fill="#26bfe8"/><circle cx="27" cy="14" r="12" fill="#ff4384"/><circle cx="20" cy="26" r="12" fill="#ffcf00"/></g>'},
};

const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");

export function siteLayout(p:Page):string{
  const e=Object.hasOwn(editions,p.host)?editions[p.host]:editions['arkhiv.example'];
  const home=esc(p.home);
  const heading=esc(p.title);
  const stamp=p.date?`<time datetime="${esc(p.date)}">${esc(p.date.split('-').reverse().join('.'))}</time>`:'';
  const byline=[...new Set([p.publisher,p.kind].filter((v):v is string=>!!v&&v!==e.name))].map(esc).join(' · ');
  const meta=byline||stamp?`<div class="site-meta">${byline?`<b>${byline}</b>`:''}${stamp}</div>`:'';
  const logo=`<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">${e.symbol}</svg>`;
  const url=esc(p.isHome?p.host:p.url);
  const title=`<h1>${heading}</h1>`;
  const article=`<article>
    ${e.family==='news'||e.family==='broadcast'?title+meta:meta+title}
    <p class="site-text">${esc(p.body)}</p>
    ${p.visual}${p.details}
  </article>`;
  return `<div class="site site-${e.family}" style="--ink:${e.ink};--accent:${e.accent};--ground:${e.ground}">
    <header class="site-bar"><div class="site-wrap">
      <a href="${home}" class="site-brand">${logo}<span>${esc(e.name)}</span></a>
      ${p.isHome?'':`<a href="${home}" class="site-home">Усі матеріали</a>`}
    </div></header>
    <main class="site-wrap">
      ${p.isHome?`<section class="site-index"><h1>Усі матеріали</h1>${p.index}</section>`:article}
      ${p.related?`<section class="site-related"><h2>За темою</h2>${p.related}</section>`:''}
    </main>
    <footer class="site-wrap"><span>${url}</span><span>Навчальний архів Recall · локальна копія</span></footer>
  </div>`;
}

export const siteCss=`
body{margin:0}
.site,.site *,.site *::before,.site *::after{box-sizing:border-box}
.site{
  --line:#cbd5db;--muted:#516170;
  --line:color-mix(in srgb,var(--ink) 19%,white);
  --muted:color-mix(in srgb,var(--ink) 74%,white);
  --pad:clamp(13px,3.9vw,38px);--mono:Consolas,"Courier New",monospace;
  color:var(--ink);background:var(--ground);overflow-wrap:anywhere;
  font:16px/1.58 "Segoe UI",system-ui,sans-serif;display:flow-root;
}
.site ::selection{background:#fce19d;color:#1f2430}
.site-wrap{width:min(100%,920px);margin-inline:auto;padding-inline:var(--pad)}
.site a{color:var(--accent);text-decoration:none}
.site a:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.site-bar{background:#fff;border-bottom:1px solid var(--line)}
.site-bar .site-wrap,.site-brand,.site-meta,.site footer{display:flex;align-items:center;gap:8px 15px}
.site-bar .site-wrap,.site-meta,.site footer{flex-wrap:wrap;justify-content:space-between}
.site-bar .site-wrap{padding-block:clamp(11px,2vw,20px)}
.site-bar .site-brand{color:inherit;line-height:1.08;font-size:clamp(19px,3.6vw,28px);letter-spacing:-.045em;font-weight:750;gap:9px}
.site-brand span{min-width:0;overflow-wrap:anywhere}
.site-brand svg{width:clamp(27px,5vw,39px);height:auto;color:var(--accent);flex:none}
.site-bar .site-home{font-size:14px;font-weight:600;text-underline-offset:4px}
.site-home:hover,.site-index a:hover strong,.site-related a:hover strong{text-decoration:underline}
.site main{padding-block:clamp(16px,3vw,32px)}
.site h1,.site h2,.site .site-text{margin:0}
.site h1{font-size:clamp(22px,4.1vw,36px);line-height:1.16;letter-spacing:-.03em;text-wrap:balance}
.site h2{font-size:19px;line-height:1.3}
.site .site-text{font-size:clamp(16px,2.25vw,19px);white-space:pre-line;max-width:72ch}
.site-meta{font-size:14px;color:var(--muted)}
.site-meta b{color:var(--accent);font-weight:650}
.site-meta time{font-variant-numeric:tabular-nums}
.site article>*+*{margin-top:clamp(12px,2.2vw,20px)}
.site-related{margin-top:28px}
.site-related h2,.site-index h1{margin-bottom:14px}
.site-index>a,.site-related>a{display:grid;gap:3px;padding:15px 4px;border-top:1px solid var(--line);line-height:1.4}
.site-index>a:last-child,.site-related>a:last-child{border-bottom:1px solid var(--line)}
.site a small{font-size:13px;color:var(--muted)}
.site a strong{text-underline-offset:3px;font-size:17px}
.site footer{color:var(--muted);font-size:12px;padding-block:0 18px;gap:4px 14px}
.site footer span:first-child{font:12px/1.35 var(--mono)}
.site-transit .site-bar,.site-dispatch .site-bar,.site-broadcast .site-bar{background:var(--ink);border:0;color:white}
.site-transit .site-bar{border-bottom:4px solid #ffca56}
.site-bar .site-home,.site-bar .site-brand{color:inherit}
.site-transit .site-brand svg,.site-dispatch .site-brand svg{color:white}
.site-transit article,.site-transit .site-index,.site-dispatch article,.site-feed article,.site-archive article,.site-feed .site-index,.site-archive .site-index,.site-broadcast article{
  padding:clamp(14px,3.3vw,34px);background:#fff;border:1px solid var(--line)
}
.site-transit article,.site-transit .site-index{border-radius:5px}
.site-transit .site-meta{border-bottom:1px solid var(--line);padding-bottom:12px}
.site-transit .site-meta b,.site-dispatch .site-meta b,.site-archive .site-meta b{
  text-transform:uppercase;letter-spacing:.075em;font-size:12px;font-weight:700
}
.site-dispatch .site-bar{background:repeating-linear-gradient(-60deg,#f9c653 0 11px,var(--ink) 11px 22px) left bottom/100% 5px no-repeat var(--ink);padding-bottom:4px}
.site-dispatch h1,.site-dispatch time,.site-dispatch .site-details{font-family:var(--mono)}
.site-dispatch .site-meta{background:var(--ground);padding:7px 11px}
.site-dispatch .site-details dd{font-size:1.22em;font-weight:bold;color:var(--accent)}
.site-feed .site-wrap,.site-broadcast .site-wrap{max-width:750px}
.site-feed .site-brand{color:var(--accent)}
.site-feed article,.site-feed .site-index,.site-broadcast article{border-radius:16px;box-shadow:0 4px 14px #15234808}
.site-feed .site-meta{justify-content:flex-start;gap:6px 10px}
.site-feed .site-meta b{background:var(--ground);border-radius:18px;padding:4px 12px}
.site-feed h1{font-size:clamp(20px,3.8vw,28px)}
.site-feed .site-text{font-size:17px}
.site-news .site-bar{background:transparent;border-bottom:4px double var(--ink)}
.site-news .site-wrap{max-width:815px}
.site-news h1,.site-news .site-text,.site-news .site-brand,.site-news a strong{font-family:Georgia,"Times New Roman",serif}
.site-news .site-brand{font-size:clamp(29px,6vw,47px);letter-spacing:-.055em}
.site-news h1{font-size:clamp(26px,5.2vw,46px);line-height:1.1}
.site-news .site-meta{justify-content:flex-start;border-bottom:1px solid var(--line);padding-bottom:11px}
.site-news .site-text{font-size:clamp(18px,2.7vw,22px);line-height:1.55}
.site-news a strong{font-size:20px}
.site-broadcast .site-brand svg{color:#ff87af}
.site-broadcast .site-bar{border-bottom:4px solid #ff87af}
.site-broadcast .site-meta{font-family:var(--mono)}
.site-archive .site-brand{font-weight:600}
.site-archive article,.site-archive .site-index{border-top:3px solid var(--accent)}
.site-archive .site-meta{font-family:var(--mono)}
.site-archive h1{font-weight:650;font-size:clamp(21px,3.5vw,30px)}
.site-archive .site-text{font-size:16px}
.site-studio .site-bar{background:transparent;border-bottom:2px solid var(--ink)}
.site-studio .site-brand{font-size:clamp(25px,4.5vw,39px);letter-spacing:-.07em}
.site-studio .site-meta{font-family:var(--mono)}
.site-studio h1{color:var(--accent);font-size:clamp(28px,5.8vw,52px);line-height:1.05;letter-spacing:-.05em}
.site-studio .site-details{border-top:1px solid var(--ink)}
@media(max-width:390px){
  .site-transit article,.site-dispatch article,.site-feed article,.site-archive article,.site-broadcast article,
  .site .site-index{margin-inline:calc(5px - var(--pad));padding:12px}
  .site-bar .site-home{font-size:13px}
  .site-meta{font-size:13px}
  .site-bar .site-wrap{gap:8px}
}
`;
