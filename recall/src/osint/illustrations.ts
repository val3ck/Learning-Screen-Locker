// Static artwork for the fictional Лиманськ archive. Only trusted constants
// enter these SVG fragments. Case notes and user input are rendered elsewhere.
function board(title:string,h:number,scene:string){
  return `<svg viewBox="0 0 600 ${h}" width="100%" role="img" aria-label="${title}" style="display:block;border-radius:12px;background:#f3f5eb;font-family:system-ui,sans-serif" xmlns="http://www.w3.org/2000/svg"><title>${title}</title>${scene}</svg>`;
}
const group=(x:number,y:number,content:string,scale=1)=>`<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;
const label=(x:number,y:number,t:string,size=16,fill='#203f39')=>`<text x="${x}" y="${y}" text-anchor="middle" fill="${fill}" font-size="${size}" font-weight="650">${t}</text>`;
const box=(x:number,y:number,w:number,h:number,fill:string,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const path=(d:string,color:string,w=2)=>`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const circle=(x:number,y:number,r:number,fill:string)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const tree=(x:number,y:number)=>group(x,y,circle(2,5,13,'#93aa92')+circle(0,0,13,'#699574')+circle(-3,-4,8,'#87b080'));
const chimney=box(0,0,16,100,'#ab624c')+box(9,0,7,100,'#804635')+box(0,16,16,16,'#f4d9b4')+box(0,48,16,16,'#f4d9b4')+box(-2,-3,20,5,'#364f52');
const north=path('M0 45V22M-6 30L0 22 6 30','#183e37',2.4)+label(0,14,'Пн',15);
const panorama=board('Кадр P-09. Панорама з рівня тротуару',320,
  box(0,0,600,180,'#c2dfdf')+circle(446,51,29,'#fff5cc')+
  path('M0 128Q90 80 188 114T381 118T600 97V161H0Z','#95bbac',36)+
  group(42,46,chimney)+group(72,46,chimney)+box(12,127,163,45,'#ae8870')+
  Array.from({length:7},(_,i)=>box(21+22*i,134,13,20,'#476269')).join('')+
  box(0,166,600,154,'#a5ccd6')+path('M416 185h57m38 17h59m-82 32h38m-42 32h90m-88 23h41','#e9faf7',4)+
  '<path d="M0 166H367L483 320H0" fill="#ded6b9"/><path d="M0 169H150L66 320H0" fill="#838b84"/>'+
  path('M369 169L477 320M385 165V190M423 206V246M475 260V317M385 165L475 260','#466463',4)+
  box(173,110,168,131,'#6bafbc')+box(184,113,146,116,'#b1dbd8')+
  path('M191 195l62-72m-43 86l67-79m6 66l42-51','#d2eae4',7)+
  box(168,99,14,165,'#306272')+box(166,99,191,14,'#235575')+box(327,100,18,164,'#226488')+
  box(146,77,223,26,'#267bbb',5)+box(146,95,223,9,'#184f7c',3)+
  box(204,118,106,38,'#1e383a',4)+label(258,144,'Т7   •   08',20,'#f5df86')+
  path('M200 240v-25h98v25','#546960',6)+box(192,202,116,16,'#c68048',3)+
  box(307,177,58,30,'#fffae5',3)+label(336,198,'М-17',18)+
  path('M139 279H369','#e7ad42',6)+box(14,12,137,25,'#214742',4)+label(83,30,'P-09   /   КАДР',13,'white')
);
function site(n:number){
  const west=n===1;
  return box(0,0,180,172,'#dbe6cf',8)+box(west?9:148,0,23,172,'#84bed0',3)+
    path('M77 0V172M0 128H180','#fcf9ea',17)+
    group(west?120:22,28,chimney,0.49)+(n===3?'':group(west?138:40,28,chimney,0.49))+
    box(91,85,39,23,'#2178ac',4)+tree(west?117:42,148)+tree(west?54:110,34)+
    label(90,201,'Сектор '+n,17);
}
const map=board('Схема трьох секторів з орієнтацією на північ',289,
  label(243,36,'ЛИМАНСЬК   /   ЗУПИНКИ Т7',17)+group(553,6,north)+
  [1,2,3].map((n,i)=>group(14+i*196,62,site(n))).join(''));
function layer(after:boolean){
  return box(0,0,274,201,'#d8e1bf',10)+box(224,0,35,201,'#83bacc')+
    path('M0 128H224M95 201V0','#fffbed',27)+path('M0 128H224M95 201V0','#9eaa9f',21)+
    '<path d="M0 128H220M95 201V0" stroke="#fff" stroke-dasharray="9 7"/>'+
    box(0,11,47,58,'#cea785',3)+box(19,164,41,37,'#cea785',3)+
    tree(66,41)+tree(42,80)+tree(172,26)+tree(198,42)+tree(143,173)+tree(204,182)+
    box(126,84,41,26,'#78c4ef',3)+
    (after?box(179,91,24,19,'#215784',2):circle(178,100,6,'#e9a61e')+circle(203,100,6,'#e9a61e'))+
    label(137,230,after?'10.09   ·   18:00':'06.09   ·   08:00');
}
export const layerViews=[false,true].map(after=>
  '<svg viewBox="0 0 274 201" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+layer(after)+'</svg>');
const layers=board('Два шари ділянки М-17 в однаковому масштабі',264,group(17,16,layer(false))+group(309,16,layer(true)));
const shadow=board('Опора та її тінь на плані, 10 вересня',250,
  box(20,16,560,218,'#ebdfc6',10)+
  Array.from({length:8},(_,i)=>path('M'+(50+i*70)+' 16v218','#ded0b4',1)).join('')+
  Array.from({length:4},(_,i)=>path('M20 '+(51+i*51)+'h560','#ded0b4',1)).join('')+
  '<path d="M250 186L392 44L406 53L266 200Z" fill="#536360" opacity=".76"/>'+
  circle(259,192,18,'#fffefd')+circle(259,192,11,'#1e5856')+
  label(137,199,'Основа опори')+path('M207 192h29','#1e5856')+
  label(461,52,'Тінь')+path('M415 47h19','#1e5856')+group(64,36,north,1.3)+label(528,209,'10.09'));
function histogram(series:string,peaks:number[],color:string){
  return label(32,51,series,24,color)+path('M66 82H573','#90a59c',1.5)+
    Array.from({length:24},(_,i)=>{
      const height=peaks.includes(i)?72:peaks.includes(i+1)||peaks.includes(i-1)?22:(i%5===0?8:3);
      return box(69+i*21,82-height,15,height,height===72?color:'#c4d3ce',3)+
        (i%3===0||peaks.includes(i)?label(76+i*21,104,String(i).padStart(2,'0'),13):'');
    }).join('');
}
const graph=board('Публікації двох ботів за годинами від 00 до 23',300,
  label(300,30,'ПУБЛІКАЦІЇ   /   ГОДИНИ',17)+
  group(0,48,histogram('A',[6,14],'#267964'))+group(0,172,histogram('C',[9,17],'#bd6436')));
const companies=board('Частки фонду H-7 в юридичних особах',282,
  box(202,22,196,68,'#184b49',12)+label(300,49,'Фонд «Хвиля»',18,'#fff')+label(300,73,'H-7',15,'#b5e4d1')+
  path('M300 90V118H149V187M300 118H451V187M141 179L149 187 157 179M443 179L451 187 459 179','#387661',3)+
  label(201,158,'50%',20)+label(503,158,'40%',20)+
  box(36,194,226,69,'#dbead4',12)+box(338,194,226,69,'#e6dec7',12)+
  label(149,221,'Ліхтар · L-01',18)+label(451,221,'Контур · K-02',18)+
  label(149,246,'Постачальник',15)+label(451,246,'Аудитор',15));

// A cropped notice and a route diagram share the same stop and landmarks.
const notice=board('Фрагмент оголошення на зупинці',290,`
  <rect width="600" height="290" fill="#78968b"/>
  <path d="M0 240L600 32V0H0" fill="#719186"/>
  <g transform="rotate(-4 302 145)">
    <rect x="52" y="8" width="504" height="312" rx="4" fill="#2a493c" opacity=".4"/>
    <rect x="46" y="4" width="504" height="312" rx="4" fill="#fcf6df"/>
    <path d="M95 10L156 10M446 10L511 10" stroke="#dbd7bb" stroke-width="29" opacity=".85"/>
    <rect x="76" y="37" width="72" height="48" rx="8" fill="#184c41"/>
    <text x="111" y="71" fill="white" text-anchor="middle" font-size="30" font-weight="700">Т7</text>
    <text x="167" y="73" fill="#193c31" font-size="31" font-weight="750">Зупинка «Маяк»</text>
    <path d="M76 104H520M76 196H520" stroke="#697b65" stroke-width="2"/>
    <text x="77" y="158" font-size="25" fill="#2f4b42">закрити</text>
    <text x="395" y="158" font-size="25" fill="#2f4b42">посадки</text>
    <path d="M195 116L393 119 382 182 192 178 184 150Z" fill="#d9d4c5"/>
    <text x="76" y="244" fill="#315947" font-size="22">Обрій · <tspan font-weight="700">ОБ-17</tspan></text>
    <circle cx="445" cy="240" r="30" stroke="#507c9e" stroke-width="2" fill="none"/>
    <path d="M425 242h39m-33-7h27m-27 14h27" stroke="#507c9e" stroke-width="2"/>
  </g>`);
const stopMap=board('Схема тимчасової посадки на маршруті Т7',247,`
  <rect width="600" height="247" fill="#eaf0df"/>
  <path d="M134 0V247M446 0V247" stroke="#fffdf2" stroke-width="44"/>
  <path d="M0 127H600" stroke="#c9d6c8" stroke-width="45"/>
  <path d="M0 127H600" stroke="#216150" stroke-width="6"/>
  <circle cx="134" cy="127" r="14" fill="#fafaf4" stroke="#b16b38" stroke-width="4"/>
  <path d="m127 120 14 14m-14 0 14-14" fill="none" stroke="#b16b38" stroke-width="3"/>
  <circle cx="446" cy="127" r="14" fill="#fff" stroke="#216150" stroke-width="5"/>
  <path d="M154 85H426l-10-7m10 7-10 7" fill="none" stroke="#416455" stroke-width="3"/>
  <rect x="384" y="156" width="124" height="20" rx="3" fill="#2b70ab"/>
  <path d="M395 176v19M497 176v19" stroke="#204965" stroke-width="6"/>
  ${label(290,70,'120 м на схід',18)}
  ${label(134,181,'Стара зупинка',15)}
  ${label(446,220,'Синій павільйон',15)}
  ${label(102,32,'14–18.09.2026',16)}
  <path d="M548 85V30l-7 16m7-16 7 16" stroke="#3b6454" fill="none" stroke-width="3"/>
  ${label(548,21,'Пн',14)}`);

export const illustrations:Record<string,string>={
  'd1-post':notice, 'd1-order':stopMap,
  'd9-original':panorama, 'd10-photo':panorama, 'd10-map':map,
  'd11-layers':layers, 'd11-shadow':shadow, 'd12-graph':graph, 'd13-graph':companies
};
