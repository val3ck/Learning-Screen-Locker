export const prints=[
  {id:'early',number:'Л-83',hollow:false,label:'Ескіз',color:'#b4d2c5'},
  {id:'final',number:'Л-83',hollow:true,label:'Відбиток',color:'#accfdd'},
  {id:'other',number:'Л-38',hollow:true,label:'Відбиток',color:'#eacb93'},
];

export const credits=[
  ['editor','visnyk.example','Підпис під схемою','Редакторка Марта Коваль · «Вісник»'],
  ['artist','linia.example','Рисунок до замовлення Л-83','Ілюстраторка Марта Коваль · «Лінія»'],
  ['printer','druk.example','Пробний друк Л-83','Друкарня «Друк» · відділ кольору'],
];

export const stampRecord:string=[
  'Лінія · Портфоліо міського транспорту',
  'linia.example/works/83 · 12.09.2026',
  '',
  ...prints.map((p,i)=>`0${i+1}. Маршрут Т7 · ${p.label} · ${p.number} · «Маяк» — ${p.hollow?'порожнє':'зафарбоване'} коло · рисунок М. Коваль`),
  '',
  'Вихідні дані до випуску Т7',
  ...credits.map(([,url,work,author])=>`${url} · ${work} · ${author}`),
].join('\n');
