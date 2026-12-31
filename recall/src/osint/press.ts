import {documents} from './dossier';
import {search} from './search';
import type {Source} from './types';

export type Section='people'|'sites'|'files';
export type RecordPage=Source&{section:Section; publisher:string; links:string[]};
function item(id:string,section:Section,publisher:string,url:string,day:number,title:string,body:string,links:string[]):RecordPage{
  return {id,section,publisher,url,date:'2026-09-'+String(day).padStart(2,'0'),title,body,links,kind:publisher};
}
const article=(id:string)=>documents.find(d=>d.id===id)!;
export const pages:RecordPage[]=[
  item('rumor','sites','Гомін','homin.example/posts/97',10,'Хто злив макет Т7?',article('rumor').body,['attachment','marta-v','marta-l','radio']),
  item('attachment','files','Додаток до допису','homin.example/media/97/scan_09.svg',10,'Додаток 01 · файл без підпису',
    'Збережена копія з допису «Гомону». Фото підписали «маршрут Т7 зникає». Назва SCAN_09 нічого не каже про походження.',['rumor','official']),
  item('visnyk','sites','Вісник','visnyk.example/',12,'Вісник · міська редакція',
    'У номері 36 — зміни на транспорті, ремонт пірса та афіша. До друку надходить окремо текст і рисунок. На сайті є бюро виправлень.',['marta-v','lev','olha','draft','team']),
  item('marta-v','people','Вісник','visnyk.example/authors/m-koval',8,'Марта Коваль',
    'Редакторка відділу транспорту. Готую підписи до схем і перевіряю назви зупинок за документами перевізника. Мої тексти виходять за підписом М. Коваль.',['visnyk','team','draft','old']),
  item('lev','people','Вісник','visnyk.example/authors/horin',5,'Лев Горін',
    'Редактор. У попередньому номері готував текст про нічні автобуси. Нумерація аркушів у кожному випуску починається заново.',['old','visnyk','team']),
  item('old','files','Вісник','visnyk.example/proofs/35/night.txt',5,'Коректура · нічний автобус',
    'Випуск 35. Аркуш В-42. Лев Горін уточнив розклад нічного автобуса Н2. Ілюстрацію зняли з друку.',['lev','team']),
  item('official','sites','Обрій','obriy.example/routes/t7',2,'Т7 · схема маршруту',
    'Від депо до центру через зупинку «Маяк». Це затверджена версія на початок вересня. Зафарбоване коло означає посадку, порожнє — проїзд без посадки.',['base','notice','visnyk']),
  item('base','files','Обрій','obriy.example/maps/t7.svg',2,'Затверджена схема Т7',
    'Схема до тимчасових змін у вересні. Оригінал перевізника.',['official','notice']),
  item('olha','people','Вісник','visnyk.example/authors/sosna',12,'Ольга Сосна',
    'Міська журналістка. Пишу про події в районі набережної. Роблю щотижневі огляди афіш і виставок.',['visnyk','team']),
  item('radio','sites','Радіо Затоки','radio.example/air/218',12,'Що пишуть про Т7',
    'В ефірі повторили повідомлення каналу «Хвиля» від 11 вересня. Перший допис редакція радіо не бачила. На зупинці «Маяк» виїзної перевірки не було.',['copy','official']),
  item('copy','sites','Хвиля','khvylia.example/news/218',11,'Скандал навколо схеми Т7',
    article('copy').body,['rumor','radio']),
  item('notice','files','Обрій','obriy.example/orders/17.txt',8,'Повідомлення ОБ-17 · зупинка «Маяк»',
    'З 14 до 18 вересня пасажири Т7 сідають за 120 м на схід від звичайної зупинки «Маяк». Решта зупинок працює як завжди. Просимо передати це в міську редакцію.',['official','visnyk']),
  item('draft','files','Вісник','visnyk.example/proofs/42.txt',9,'Коректура · підпис до схеми Т7',
    'Випуск 36. У гранках помилково написано «Маршрут закриють». Після звірки з ОБ-17 лишилися смужки нового тексту. Номер аркуша стоїть на нижньому полі.',['notice','marta-v','team']),
  item('linia','sites','Лінія','linia.example/',12,'Студія графіки «Лінія»',
    'Ми робимо схеми проїзду й навігацію. Дивись авторів на сторінці конкретної роботи. Номер на звороті проби збігається з кодом у каталозі.',['marta-l','roman','stamp','identity']),
  item('marta-l','people','Лінія','linia.example/people/marta',7,'Марта Коваль',
    'Ілюстраторка. Малюю міські карти, працюю з умовними знаками, підписую рисунки М. Коваль. Готові роботи публікує студія «Лінія».',['linia','stamp','identity']),
  item('roman','people','Лінія','linia.example/people/roman',8,'Роман Нечай',
    'Дизайнер піктограм. Збирав набір умовних позначень для пішохідної мапи порту. Моє ім’я є у складі студії.',['linia','identity']),
  item('identity','sites','Лінія','linia.example/works/81',7,'Порт · умовні позначення',
    'Марта Коваль підготувала обкладинку, Роман Нечай — піктограми. Замовлення Л-81. Набір для пішохідних прогулянок.',['marta-l','roman','linia']),
  item('druk','sites','Друк','druk.example/',10,'Друкарня Лиманська · проби',
    'На кожній пробі зберігається код замовника. У каталозі є пробні й остаточні версії. Спільна друкарня не означає спільне авторство.',['poster','sketch','linia']),
  item('sketch','sites','Друк','druk.example/proofs/80',4,'Перший ескіз · журнал друку',
    'Схема Т7 для перевірки кольору. Запис створено до отримання повідомлення ОБ-17. Легенда без змін.',['base','druk']),
  item('poster','sites','Друк','druk.example/proofs/83',9,'Пробний відбиток · Т7',
    'Контрольний відбиток після змін за ОБ-17. Друкарня опублікувала лицьовий бік і скан звороту. Оригінал для перевірки надав «Обрій».',['official','druk','notice']),
  item('team','sites','Вісник','visnyk.example/team',14,'Склад редакції',
    'Список авторів на оновленні. Старі випуски й аркуші перенесено до міського вебархіву.',['visnyk','log']),
  item('log','sites','Архів міста','arkhiv.example/press/visnyk/36',14,'Архів «Вісника» · знімки сторінки авторів',
    'Збережені копії visnyk.example/team. Номери 35 і 36. Покажчик аркушів В-26, В-42 і В-57. Дата збереження сторінки може бути пізнішою за публікацію.',['team','visnyk','old']),
  item('stamp','sites','Лінія','linia.example/works/83',12,'Схеми транспорту · галерея версій',
    'Портфоліо студії. Замовлення Л-83 та суміжні проби. Відомості про виконавців на звороті кожного відбитка.',['linia','marta-l','roman']),
];
export const pageById=(id:string)=>pages.find(p=>p.id===id)!;
export const people=pages.filter(p=>p.section==='people');
export const files=pages.filter(p=>p.section==='files');
export const directories=['rumor','radio','visnyk','official','linia','druk','log','copy'].map(pageById);
export const localSearch=(text:string)=>{
  const q=text.trim().replace(/\b[Tt]7\b/g,'Т7').replace(/\b[Bb]-42\b/g,'В-42');
  return search(pages,q);
};
