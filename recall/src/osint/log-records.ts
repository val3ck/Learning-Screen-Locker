type Snapshot={
  issue:number; published:string; captured:string;
  credits:[code:string,task:string,author:string][];
};
const prior:Snapshot['credits']=[
  ['В-26','Місто · Новий сквер','Марія Коваль'],
  ['В-42','Транспорт · Нічний автобус','Лев Горін'],
];
export const frames:Record<string,Snapshot>={
  '06':{issue:35,published:'05.09',captured:'06.09 о 08:20',credits:prior},
  '12':{issue:35,published:'05.09',captured:'12.09 о 07:30',credits:prior},
  '13':{issue:36,published:'12.09',captured:'13.09 о 09:15',credits:[
    ['В-26','Місто · Пішохідний міст','Ольга Сосна'],
    ['В-42','Транспорт · Підпис до схеми Т7','Марта Коваль'],
    ['В-57','Розклад · Приміські рейси','Лев Горін'],
  ]},
  current:{issue:36,published:'12.09',captured:'',credits:[]},
};
export const dates=['06','12','13','current'];

export const logSnapshots:{date:string;body:string}[]=dates.map(key=>{
  const frame=frames[key];
  const date='2026-09-'+(key==='current'?'14':key);
  return {date,body:[
    'visnyk.example/team',
    frame.captured?'Архів міста · Збережено '+frame.captured:'Поточна сторінка · 14.09.2026',
    'Вісник · Випуск № '+frame.issue+' від '+frame.published+'.2026',
    'Хто працював над номером',
    ...frame.credits.map(row=>row.join(' · ')),
    ...(frame.captured?[]:['Із 14 вересня перелік редакторів доступний лише у друкованому номері.']),
  ].join('\n')};
});
