export const stops = [
  {id:'depot',name:'Депо',x:30,y:148,below:true},
  {id:'park',name:'Парк',x:74,y:104},
  {id:'port',name:'Порт',x:120,y:104,below:true,open:true},
  {id:'mayak',name:'Маяк',x:165,y:59},
  {id:'market',name:'Ринок',x:215,y:59,below:true},
  {id:'pier',name:'Пірс',x:260,y:104,below:true,open:true},
  {id:'center',name:'Центр',x:309,y:104},
];

export const printMeta={creator:'Друкарня Лиманська',issued:'2026-09-09',source:'druk.example/proofs/83'};
export function routeSvg(proof:boolean){
  const alt=proof?'Пробний відбиток':'Затверджена схема';
  const route = stops.map(s=>s.x+','+s.y).join(' ');
  const markers = stops.map(s=>{
    const hollow=s.open || (proof && s.id==='mayak');
    return `<g transform="translate(${s.x} ${s.y})">
      <circle r="9" fill="#fffdf4"/><circle r="6.7" stroke-width="2.6" stroke="#243a36" fill="${hollow?'#fffdf4':'#243a36'}"/>
      <text y="${s.below?24:-15}">${s.name}</text>
    </g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="t7-art" viewBox="0 0 340 190" role="img" aria-label="${alt}">
        <metadata>${proof?JSON.stringify(printMeta):'{"creator":"Обрій","issued":"2026-09-02"}'}</metadata>
        <style>svg.t7-art text{font:700 12px sans-serif;text-anchor:middle;fill:#243a36;paint-order:stroke;stroke:#fffdf4;stroke-width:3px}</style>
        <rect width="340" height="190" fill="#f3f0dd"/>
        <path fill="#d2dfbe" d="M0 48l26-19 40 21 0 33-44 16L0 89ZM133 159l25-46 32 10-10 47ZM256 10h55v40h-55Z"/>
        <g fill="none" stroke="#fffdf4" stroke-width="4">
          <path d="M23 0v190M58 0v107l46 83M96 0v190M135 0v190M194 0v190M233 0v190M273 0v190M315 0v190"/>
          <path d="M0 16h340M0 46h340M0 76h340M0 113h340M0 144h340M0 173h340"/>
          <path d="M-10 134L90 15l47 29 47 73 95 79M64 196L272 -9M340 11l-84 91-24 91" stroke-width="7"/>
        </g>
        <path d="M0 0H232C188 10 124 6 114 41S33 23 0 62ZM49 190C132 149 162 173 200 130S268 166 340 119V190Z" fill="#b0d6da"/>
        <g fill="none" stroke="#fff" opacity=".76" stroke-width="1.5">
          <path d="M8 46Q29 34 62 39T106 31M65 190Q90 178 126 175M183 157q28-35 46-23M271 149q33 6 53-11"/>
          <path d="M42 19h23m4 0h6M9 28h10m4 0h10M239 177h26m5 0h17M173 174h21"/>
        </g>
        <g transform="translate(13 8)" fill="#246052">
          <rect width="34" height="21" rx="5"/>
          <text x="17" y="15" style="fill:white;stroke:none">Т7</text>
        </g>
        <g transform="translate(299 21)" fill="#517064"><path d="M0 -12L7 10 0 7 -7 10Z"/><path d="M0 -8V5L5 8Z" fill="#faf6e3"/></g>
        <g stroke-linecap="round" stroke-linejoin="round" fill="none">
          <polyline points="${route}" stroke="#fffdf4" stroke-width="10"/>
          <polyline points="${route}" stroke="#c05138" stroke-width="5"/>
        </g>
        ${markers}
      </svg>`;
}
