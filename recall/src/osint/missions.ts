import type {Board} from './board';

export const slots=['poster','rumor','draft','log','copy','stamp'];
export const missions:Record<string,{title:string;goal:string;brief:string;hint:string;needs?:string}> = {
  poster:{title:'Слід на схемі',goal:'Метадані та карти',brief:'Знайди вкладення «Гомону». Хто створив файл? Перевір його властивості й порівняй схему з оригіналом.',hint:'Відкрий SCAN_09.svg → Властивості. Перейди до джерела і перевір, яке коло біля затоки стало порожнім.'},
  draft:{title:'Зіпсований підпис',goal:'Пошук першоджерела',brief:'У редакції «Вісника» переплутали зміни на Т7. Знайди файл коректури й віднови підпис за повідомленням перевізника.',hint:'Шукай site:visnyk.example filetype:txt Т7. У повідомленні перевізника перевір, чи обмеження стосується посадки, чи висадки.'},
  log:{title:'Зниклий підпис',goal:'Вебархів',needs:'draft',brief:'Сайт «Вісника» оновили. Знайди стару сторінку авторів і перевір, хто здав аркуш В-42 для випуску 36.',hint:'Шукай В-42. Відкрий збережені копії. Номер аркуша є і в старому випуску, тож звір обидва номери.'},
  copy:{title:'Луна чутки',goal:'Ланцюг передруків',brief:'Радіо повторило новину про Т7. Знайди допис, який цитували в ефірі, та простеж, кому належить перше повідомлення.',hint:'Порівняй незвичне написання назви зупинки в «Гомоні» й «Хвилі». Звір дати та посилання.'},
  stamp:{title:'Дві тезки',goal:'Перевірка авторства',needs:'poster',brief:'М. Коваль є у двох командах. Порівняй профілі й знайди запис про роботу з кодом на звороті відбитка.',hint:'Перевір портфоліо студії. Зістав номер, дату й позначку зупинки. Не плутай ілюстрацію та підпис.'},
};

export function canPlay(pins:string[],id:string){
  const task=missions[id];
  return Object.hasOwn(missions,id)&&!pins.includes(id)&&(!task.needs||pins.includes(task.needs));
}

export function collect(b:Board,id:string){
  if(b.solved||!canPlay(b.pins,id))return false;
  b.pins.push(id);
  return true;
}


