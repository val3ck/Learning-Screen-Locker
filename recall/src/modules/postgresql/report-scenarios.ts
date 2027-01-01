import {expandSkills} from './catalog';
import {extraNouns} from './extra-domains';
import type {Domain} from './fixtures';
import type {SQLDefinition} from './types';

type Report=SQLDefinition & {title:string; key:string};
const nouns:Record<string,[string,string,string]>={
  ...extraNouns,
  shop:['покупця','замовлень','товару'],
  library:['учасника','покупок','видання'],
  support:['клієнта','рахунків','виду послуг'],
  education:['студента','записів на курси','курсу'],
  warehouse:['постачальника','постачань','матеріалу'],
  booking:['гостя','бронювань','номера'],
};

export function reportScenario(topic:string,variant:number,d:Domain,known:Set<string>):Report|undefined{
  if(!['aggregates','grouping','having','ordering','joins','left-join','join-counts','line-totals'].includes(topic))return;
  const ready=(...ids:string[])=>expandSkills(ids).every(id=>known.has(id));
  if(!ready(topic))return;
  const [actor,events,item]=nouns[d.id];
  const sorted=ready('ordering'), filter=ready('where'), grouped=ready('grouping'), linked=ready('joins');
  const left=topic==='left-join'||topic==='join-counts'||(topic!=='having'&&variant===0&&ready('join-counts'));
  const limit=topic==='having'||(variant===1&&ready('having')&&!left);
  const report=(title:string,key:string,skills:string[],request:string,output:string,query:string,sort:string,order:string):Report|undefined=>{
    const extraSkills=[...skills,...(limit?['having']:[]),...(sorted?['ordering']:[])];
    if(!ready(...extraSkills)||!extraSkills.some(id=>id!==topic))return;
    return {title,key:key+(limit?'-threshold':'')+(sorted?'-sorted':''),extraSkills,
      brief:request+'\n\n'+output+(sorted?' '+sort:''),
      solution:query+(sorted?' ORDER BY '+order:'')+';',ordered:sorted};
  };

  if(topic==='aggregates'&&variant===1&&grouped&&linked){
    return report('Обсяг за категоріями','category-volume',['grouping','joins'],
      `Для кожної категорії ${d.itemLabel} підсумуй кількість одиниць в операціях усіх статусів. `+
      (limit?'Покажи лише категорії із сумою від трьох одиниць.':'Покажи лише категорії, що зустрічаються в операціях.'),
      `Колонки по черзі — category, units. Категорію бери з ${d.items}, кількість одиниць — з ${d.lines}.quantity.`,
      `SELECT p.category,SUM(l.quantity) AS units FROM ${d.items} p JOIN ${d.lines} l ON l.product_id=p.id GROUP BY p.category`+
      (limit?' HAVING SUM(l.quantity)>=3':''),
      'Спочатку більша кількість. При рівності — category за зростанням.','units DESC,category');
  }

  if(topic==='aggregates'&&variant>=2&&grouped&&linked){
    const range=variant===2;
    const metric=range?'max_price':'average_price';
    const fields=range?'MIN(l.unit_price) AS min_price,MAX(l.unit_price) AS max_price':'AVG(l.unit_price) AS average_price';
    return report(range?'Ціни в операціях':'Середня ціна в операціях',range?'booked-range':'booked-average',['grouping','joins'],
      `Для кожної категорії ${d.itemLabel} знайди ${range?'найменшу й найбільшу ціну':'середню ціну'} за одиницю в рядках операцій. Врахуй усі рядки, кожен один раз, незалежно від кількості одиниць. Пропусти категорії без операцій.`,
      `Колонки по черзі — category, ${range?'min_price, max_price':'average_price'}. Категорію бери з ${d.items}, ціну — з ${d.lines}.unit_price.`,
      `SELECT p.category,${fields} FROM ${d.items} p JOIN ${d.lines} l ON l.product_id=p.id GROUP BY p.category`,
      `Спочатку більша ${range?'максимальна':'середня'} ціна. При рівності — category за зростанням.`,metric+' DESC,category');
  }

  // The billed price in a line may differ from today's catalog price.
  if(topic==='line-totals'||(!left&&variant>=2&&linked&&ready('line-totals'))){
    const byItem=linked&&variant%2===1,paid=linked&&filter&&variant>=2;
    const skills=['line-totals',...(linked?['joins']:[]),...(paid?['where']:[])];
    const id=byItem?'product_id':linked?'customer_id':'order_id';
    const person=byItem?item:actor;
    const request=linked
      ?`Для кожного ${person} обчисли загальну вартість операцій за рядками ${d.lines}. `+
        (paid?"Врахуй лише оплачені операції (статус 'paid'). ":"Врахуй усі статуси. ")+
        'Покажи тільки результати, для яких є відповідні рядки.'
      :`Підготуй до звірки суми операцій за рядками ${d.lines}. Кожна операція має потрапити до звіту один раз.`;
    const joins=linked&&(!byItem||paid)?` JOIN ${d.events} e ON e.id=l.order_id`:'';
    const entity=linked?` JOIN ${byItem?d.items:d.actors} a ON a.id=${byItem?'l.product_id':'e.customer_id'}`:'';
    const total='SUM(l.quantity*l.unit_price)';
    return report('Звірка сум за рядками',`totals-${id}${paid?'-paid':''}`,skills,
      request+' Вартість рядка — кількість, помножена на ціну в момент операції.'+(limit?' Залиш суми від 100 включно.':''),
      `Колонки по черзі — ${id}, ${linked?'name, ':''}total. Для суми використовуй quantity та unit_price.`,
      `SELECT ${linked?'a.id AS '+id+',a.name':'l.order_id'},${total} AS total FROM ${d.lines} l${joins}${entity}`+
      (paid?" WHERE e.status='paid'":'')+' GROUP BY '+(linked?'a.id,a.name':'l.order_id')+(limit?' HAVING '+total+'>=100':''),
      `Спочатку більші суми. При рівності — менший ${id}.`,`total DESC,${id}`);
  }

  if(grouped&&linked){
    const city=variant%2===1;
    const paid=variant>=2&&filter&&(!left||ready('boolean'));
    const scope=city?`кожного міста зі списку ${d.actorLabel}`:`кожного ${actor}`;
    const key=(city?'city':'person')+(left?'-all':'-active')+(paid?'-paid':'');
    const skills=['joins','grouping',...(left?['left-join']:[]),...(left&&ready('join-counts')?['join-counts']:[]),
      ...(paid?['where']:[]),...(paid&&left?['boolean']:[])];
    const match=paid?"e.status='paid'":'';
    const group=city?'a.city':'a.id,a.name',tie=city?'city':'customer_id';
    return report(city?'Активність за містами':`Активність ${d.actorLabel}`,key,skills,
      `Порахуй кількість ${events} для ${scope}. `+
      (paid?"Врахуй лише статус 'paid'. ":'Врахуй усі статуси. ')+
      (limit?'Залиш тільки групи з кількістю від двох.':left?'Покажи й нульові результати.':'Покажи тільки ненульові результати.'),
      `Колонки по черзі — ${city?'city':'customer_id, name'}, order_count. Кожен запис ${d.events} рахуй один раз.`,
      `SELECT ${city?group:'a.id AS customer_id,a.name'},COUNT(e.id) AS order_count FROM ${d.actors} a`+
      `${left?' LEFT':''} JOIN ${d.events} e ON e.customer_id=a.id`+
      (paid?(left?' AND ':' WHERE ')+match:'')+' GROUP BY '+group+(limit?' HAVING COUNT(e.id)>=2':''),
      `Спочатку більша кількість. При рівності — ${tie} за зростанням.`,`order_count DESC,${tie}`);
  }

  if(grouped&&['aggregates','grouping','having','ordering'].includes(topic)){
    const stock=filter&&variant>=2;
    const [title,goal,measure,columns,metric]=[
      ['Розмір категорій','кількість позицій і середню ціну','COUNT(*) AS item_count,AVG(price) AS average_price','item_count, average_price','item_count'],
      ['Запаси за категоріями','загальний запас','SUM(stock) AS total_stock','total_stock','total_stock'],
      ['Цінові межі категорій','найнижчу й найвищу ціну','MIN(price) AS min_price,MAX(price) AS max_price','min_price, max_price','max_price'],
      ['Середня ціна в каталозі','середню ціну','AVG(price) AS average_price','average_price','average_price'],
    ][variant];
    return report(title,metric+(stock?'-available':''),['grouping',...(stock?['where']:[])],
      `Для каталогу ${d.itemLabel} визнач ${goal} у кожній категорії.`+
      (stock?' Врахуй тільки позиції з додатним запасом.':'')+(limit?' Покажи категорії, де після відбору є щонайменше дві позиції.':''),
      `Колонки по черзі — category, ${columns}.`,
      `SELECT category,${measure} FROM ${d.items}`+(stock?' WHERE stock>0':'')+' GROUP BY category'+(limit?' HAVING COUNT(*)>=2':''),
      `Сортуй за ${metric} від більшого до меншого, за однакових значень — за category за зростанням.`,metric+' DESC,category');
  }

  if(linked&&['joins','left-join','ordering'].includes(topic)){
    const paid=!left&&filter&&variant%2===1;
    const field=variant<2?'name':'city';
    return report('Реєстр операцій',`registry-${field}${left?'-all':paid?'-paid':''}`,
      ['joins',...(left?['left-join']:[]),...(paid?['where']:[])],
      `Для реєстру ${events} додай ${field==='name'?'ім’я':'місто'} відповідного ${actor} до кожної операції.`+
      (left?' Для кожного, хто не має операцій, додай один рядок із порожнім номером операції.':paid?" Врахуй лише статус 'paid'.":''),
      `Колонки по черзі — customer_id, ${field}, order_id (номер операції).`,
      `SELECT a.id AS customer_id,a.${field},e.id AS order_id FROM ${d.actors} a${left?' LEFT':''} JOIN ${d.events} e ON e.customer_id=a.id`+
      (paid?" WHERE e.status='paid'":''),'Сортуй за customer_id, потім за order_id, обидва за зростанням.','customer_id,order_id');
  }
  return undefined;
}
