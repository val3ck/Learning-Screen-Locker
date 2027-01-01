import {extraTerms} from './extra-domains';
import type { Task } from '../../core/contracts';
import { describeCondition, describeExpression, type TaskPlan } from './ai-task-text';
import { domains, random, type Domain } from './fixtures';
import type { SQLPayload } from './types';

// Keep the request in the language of the business. The detailed contract is
// still available on task.brief and the checker always uses the original task.
const terms: Record<string, [string, string, string]> = {
  ...extraTerms,
  // One actor, many events, one event (genitive)
  shop: ['покупця', 'замовлень', 'замовлення'],
  library: ['учасника', 'покупок', 'покупки'],
  support: ['клієнта', 'рахунків', 'рахунку'],
  education: ['студента', 'записів на курси', 'запису на курс'],
  warehouse: ['постачальника', 'постачань', 'постачання'],
  booking: ['гостя', 'бронювань', 'бронювання'],
};

function localRequest(topic: string, variant: number, d: Domain, seed: number): string | null {
  const [actor, events, ofEvent] = terms[d.id];
  const { actorLabel: people, itemLabel: items, categories: [first, second, third] } = d;
  const choose = (a: string, b: string, c: string, e: string) => [a,b,c,e][variant];
  // Same draws as makeTask. No SQL parsing or access to the reference result.
  const next = random(seed);
  next(); // domain
  const n = [20,30,40,50][Math.floor(next()*4)];
  const status = choose('paid', 'pending', 'cancelled', '');
  switch (topic) {
    case 'select': return choose(
      `Потрібен повний каталог ${items} з усіма даними про кожну позицію.`,
      `Підготуй повну базу ${people} для перенесення. Збережи всі відомості.`,
      `Вивантаж повний журнал ${events} з усіма реквізитами.`,
      `Для звірки потрібні всі дані про кожен рядок ${events}.`);
    case 'columns': return choose(
      `Підготуй прайс ${items} з назвами й цінами.`,
      `Потрібен перелік ${items} з назвами та категоріями.`,
      `Підготуй контакти ${people} для розсилки за містами. Потрібні імена, міста й електронні адреси.`,
      `Для обліку ${events} потрібен журнал із датою, статусом і номером кожного запису.`);
    case 'calculations': return choose(
      `Покажи для кожної позиції назву та ціну з податком 20%.`,
      `Скільки коштує весь запас кожної позиції за поточною ціною? Підпиши позиції за назвою.`,
      'Покажи прогноз залишків за назвами, якщо кожної позиції надійде ще 10 одиниць. Фактичний облік збережи.',
      'Для акції підготуй перелік назв із цінами після знижки 15%.');
    case 'ordering': return choose(
      `У прайсі ${items} розмісти найдорожчі позиції першими. Потрібні назви та ціни.`,
      `У прайсі ${items} розмісти найдешевші позиції першими. Потрібні назви та ціни.`,
      `Підготуй список імен ${people} з містами. Розташуй міста за абеткою.`,
      'Покажи назви позицій та їхні залишки, починаючи з найбільшого запасу.');
    case 'where': return choose(
      `Покажи назви й ціни ${items}, які коштують щонайменше ${n}.`,
      `Покажи назви й ціни ${items}, які коштують менше ніж ${n}.`,
      'Для поповнення запасу потрібні назви позицій із нульовим залишком і сам залишок.',
      `Знайди в журналі ${events} записи зі статусом «pending». Потрібні дати й номери.`);
    case 'boolean': return choose(
      `Покажи назви всіх позицій категорії «${second}» та тих позицій із «${first}», які дешевші за ${n+60}.`,
      `Покажи назви доступних позицій із категорій «${first}» або «${second}».`,
      `Покажи назви позицій у наявності ціною до ${n+50} включно. Виключи категорію «${third}».`,
      `Потрібні назви всіх позицій без залишку, а також позицій категорії «${first}» за ціною від ${n+40} включно.`);
    case 'ranges': return choose(
      `Склади прайс із назвами й цінами від ${n} до ${n+60} включно.`,
      `Покажи назви та категорії позицій із розділів «${first}» і «${third}».`,
      `Для перевірки потрібні назви й ціни нижче ${n} або вище ${n+60}.`,
      `У журналі ${events} знайди записи «pending» або «cancelled». Вкажи статуси й номери.`);
    case 'patterns': return choose(
      `Знайди назви, які містять «${d.names[0].slice(1,3)}».`,
      `Знайди назви, які починаються з «${d.names[0].slice(0,2)}».`,
      `Знайди назви, які закінчуються на «${d.names[0].slice(-2)}».`,
      `Для ${people} з адресами на «@example.com» покажи імена й електронні адреси.`) + ' Регістр літер неважливий.';
    case 'nulls': return choose(
      `Кому з ${people} бракує електронної адреси? Потрібні імена.`,
      `Склади іменний список контактів ${people}. Замість відсутньої електронної адреси пиши «Немає контакту».`,
      `Для кожного з ${people} вкажи ім’я та електронну адресу. Якщо адреси немає, підстав місто.`,
      `Підготуй імена та електронні адреси ${people} для розсилки. Пропусти людей без адреси.`);
    case 'top': return choose(
      `Які три позиції найдорожчі? Покажи назви та ціни.`,
      `У яких містах є представники з бази ${people}? Кожне місто покажи раз.`,
      'Покажи дві найдешевші позиції з назвами й цінами.',
      `Які категорії є в каталозі ${items}? Кожну покажи один раз.`);
    case 'aggregates': return choose(
      `Скільки позицій у каталозі ${items} та яка їхня середня ціна?`,
      `Скільки записів у базі ${people} і в скількох із них є електронна адреса?`,
      `Які найнижча й найвища ціни в каталозі ${items}?`,
      `Який загальний запас ${items} та який найбільший залишок однієї позиції?`);
    case 'grouping': return choose(
      `Порахуй загальний запас ${items} у кожній категорії.`,
      `Скільки ${people} припадає на кожне місто?`,
      `Яка середня ціна ${items} у кожній категорії?`,
      `Порахуй кількість ${events} за кожним статусом.`);
    case 'having': return choose(
      `Покажи середні ціни за категоріями лише там, де середня ціна вища за ${n}.`,
      'Покажи розмір кожної категорії, у якій хоча б три позиції.',
      `Покажи сумарний запас за категоріями, у яких він становить щонайменше ${n+20}.`,
      `Скільки ${people} залишили електронну адресу в кожному місті? Пропусти міста без таких адрес.`);
    case 'case': return choose(
      'Для кожної назви вкажи цінову групу. Від 80 включно це «premium», для решти — «standard».',
      'Поряд із кожною назвою постав «available» за наявності запасу та «empty» за його відсутності.',
      'Підпиши назви за ціною. Нижче 30 — «budget», від 80 включно — «premium», решта — «standard».',
      'Підпиши назви за залишком. Нуль — «empty», від 1 до 15 включно — «low», більше — «ready».');
    case 'joins': return choose(
      `Для звірки ${events} покажи, на чиє ім’я оформлено кожен запис. Залиш його номер.`,
      `У журналі ${events} вкажи для кожного запису місто ${actor} та номер документа.`,
      `Для сповіщень про стан ${events} потрібні електронна адреса ${actor}, статус і номер документа.`,
      `Розпиши склад ${events}. Для кожного рядка вкажи назву позиції, кількість і номер документа.`);
    case 'left-join': return choose(
      `Знайди імена ${people}, на яких ще нічого не оформляли в журналі ${events}.`,
      `До імен усіх ${people} додай номери їхніх ${events}. Збережи й тих, хто нічого не оформлював.`,
      `До кожної назви з каталогу ${items} додай номери пов’язаних ${events}. Залиш і позиції без руху.`,
      `Які назви з каталогу ${items} жодного разу не траплялися в рядках ${events}?`);
    case 'line-totals': return choose(
      `Для звірки потрібна сума за кожним записом із журналу ${events} за цінами в документі. Вкажи його номер.`,
      `Підрахуй вартість усіх одиниць кожної позиції за цінами в документах. Вкажи код позиції.`,
      `Скільки рядків припадає на кожен документ у журналі ${events}? Вкажи номер документа.`,
      'Скільки одиниць кожної позиції пройшло через усі документи? Вкажи код позиції.');
    case 'join-counts': return choose(
      `Покажи кількість ${events} для кожного ${actor} за його номером, включно з нулем.`,
      `Покажи кількість ${events} біля імені кожного ${actor}, включно з нулем.`,
      `Скільки рядків ${events} містять кожну позицію каталогу? Вкажи її код навіть за нульового результату.`,
      `Скільки різних ${events} містять хоча б одну позицію?`);
    case 'create-table': return choose(
      'Потрібна порожня таблиця нотаток notes з автоматичним номером id та обов’язковим унікальним текстом body.',
      'Потрібна порожня таблиця міток labels з автоматичним номером id та обов’язковим унікальним текстом label.',
      'Підготуй порожній архів labels_archive з автоматичним номером id. Текст мітки label обов’язковий, непорожній і унікальний.',
      'Створи порожню таблицю snippets з автоматичним номером id та обов’язковим унікальним текстом body. Пріоритет priority — обов’язкове ціле число від нуля, типово 0.');
    case 'insert': return `Додай у базу ${people} ${choose(
      'новий запис №20. Данило з Києва, без електронної адреси.',
      'новий запис №21. Софія з Одеси, без електронної адреси.',
      'два записи однією дією. Назар із Києва під №22 і Віра зі Львова під №23, обидва без електронної адреси.',
      'новий запис №24. Марта з Луцька, адреса marta@example.com.') }`;
    case 'update': return choose(
      'Поповни запас позиції №1 на 5 одиниць.',
      'Поповни запас позиції №2 на 3 одиниці.',
      'Підвищ ціну позиції №3 на 10.',
      'Поповни запас позицій №1 і №2 на дві одиниці кожну.');
    case 'delete': return choose(
      `Прибери з бази ${people} запис №6 без пов’язаних ${events}.`,
      `Прибери позицію №8 з каталогу ${items} разом з її рядками в документах.`,
      `Прибери з бази ${people} запис №5 без пов’язаних ${events}.`,
      `Прибери з бази ${people} записи №5 і №6 без пов’язаних ${events}.`);
    case 'upsert': return `Внеси Софію з Полтави в базу ${people} під №${variant===1?20:1} з адресою ${variant<2?'sofia':'updated'}@example.com. Якщо номер зайнятий, онови тільки ${choose('місто','місто','електронну адресу','ім’я')}.`;
    case 'subquery': return choose(
      'Які позиції дорожчі за середню ціну каталогу? Вкажи назви та ціни.',
      'Які позиції дешевші за середню ціну каталогу? Вкажи назви та ціни.',
      'Покажи всі назви з найнижчою ціною в каталозі та саму ціну.',
      'Покажи всі назви з найбільшим запасом та розмір цього запасу.');
    case 'exists': return choose(
      `Назви імена ${people}, у яких є хоча б один запис «paid» у журналі ${events}.`,
      `Хто з ${people} ще не має ${events}? Потрібні імена.`,
      `Покажи назви позицій, що хоч раз траплялися в рядках ${events}.`,
      `Покажи назви позицій, які ще не траплялися в рядках ${events}.`);
    case 'cte': return choose(
      `Покажи номери й суми ${events} загальною вартістю понад ${n+60} за цінами в документах.`,
      `Покажи номери й суми ${events} загальною вартістю до ${n+60} включно за цінами в документах.`,
      'Покажи коди та загальні кількості позицій, для яких у документах разом понад дві одиниці.',
      'Покажи коди та загальні кількості позицій, для яких у документах разом не більше двох одиниць.');
    case 'ranking': return 'Додай до назви кожної позиції категорію і місце за ціною в цій категорії. ' + choose(
      'Найдорожчі на першому місці. За однакових цін місце спільне, без пропусків.',
      'Найдешевші на першому місці. За однакових цін місце спільне, без пропусків.',
      'Найдорожчі на першому місці. Після двох перших місць іде третє.',
      'Нумеруй від 1, починаючи з найдорожчої. За рівних цін менший код іде першим.');
    case 'running': return `Пройди каталог за зростанням коду. Біля кожного коду покажи ${choose(
      'суму цін', 'сумарний запас', 'кількість позицій', 'загальну вартість запасів')} від початку до цієї позиції включно.`;
    case 'dates': return variant===3
      ? `Відклади нагадування на 7 днів від дати кожного запису в журналі ${events}. Вкажи номер документа і дату нагадування.`
      : `Порахуй кількість ${events} за кожен ${choose('місяць','рік','квартал','')}. Познач періоди датою першого дня.`;
    case 'text': return choose(
      `Підготуй імена й електронні адреси ${people} для розсилки. Адреси запиши малими літерами, пропусти відсутні.`,
      `Покажи імена ${people} та кількість символів у кожному імені.`,
      `Для бейджів потрібні імена ${people} в оригіналі й великими літерами.`,
      `Для експорту потрібні імена ${people} з номерами записів у текстовому форматі.`);
    case 'jsonb': return `Покажи назви позицій, у характеристиках яких вказано ${choose(
      'колір «black»', 'рівень «beginner»', 'колір «white»', 'рівень «advanced»')}.`;
    case 'arrays': return `Покажи назви позицій ${variant===3?'без мітки':'з міткою'} «${choose('beginner','gift','popular','gift')}».`;
    case 'indexes': return choose(
      `Додай індекс events_customer_idx для пошуку ${events} за номером ${actor}.`,
      `Додай індекс items_category_idx для пошуку ${items} за категорією.`,
      `Додай індекс items_price_idx для пошуку ${items} за ціною.`,
      `Додай індекс events_status_idx для пошуку ${events} за статусом.`);
    case 'transactions': return choose(
      'Однією транзакцією перенеси дві одиниці запасу з позиції №1 на №2 та зафіксуй зміни.',
      'Перевір поповнення запасу позиції №1 на 5 одиниць і скасуй транзакцію.',
      'Однією транзакцією перенеси три одиниці запасу з позиції №2 на №1 та зафіксуй зміни.',
      'Перевір поповнення запасу позиції №2 на 7 одиниць і скасуй транзакцію.');
    case 'views': return choose(
      `Потрібне представлення order_totals з номерами й сумами ${events} за цінами в документах.`,
      'Потрібне представлення product_totals з кодами позицій та їхньою сумарною вартістю за цінами в документах.',
      `Потрібне представлення city_contacts із кількістю ${people} з електронною адресою в кожному місті.`,
      'Потрібне представлення category_prices із середньою ціною кожної категорії.');
    case 'customer-report': return `Підготуй список ${people} з іменами й номерами. Для кожного вкажи ${variant===3
      ? `кількість ${events}` : `загальну суму ${events} зі статусом «${status}»`}. Включи й нульові результати.`;
    case 'product-report': return `За кожною позицією каталогу ${items} вкажи назву, код, кількість одиниць і суму за документами ${variant===3
      ? 'усіх статусів' : `зі статусом «${status}»`}. Включи й нульові результати.`;
    default: return null;
  }
}

// Translate the validated plan instead of shortening generated prose. Retain
// literal values, required matches, grouping, and the ranking that selects a top N.
function aiRequest(task: Task, plan: TaskPlan, d: Domain): string | null {
  if (!plan?.select?.length) return null;
  const [actor, events, ofEvent] = terms[d.id];
  const sources = new Map([
    [d.actors, `база ${d.actorLabel}`], [d.items, `каталог ${d.itemLabel}`],
    [d.events, `журнал ${events}`], [d.lines, `позиції ${events}`],
  ]);
  const base = sources.get(plan.from);
  if (!base) return null;
  const names: Record<string,string> = {
    id:'номер', name:'назва', city:'місто', email:'електронна адреса', stock:'залишок',
    category:'категорія', price:'ціна', status:'статус', ordered_at:`дата ${ofEvent}`,
    customer_id:`номер ${actor}`, product_id:'код позиції', order_id:`номер ${ofEvent}`,
    quantity:'кількість одиниць', unit_price:'ціна одиниці', details:'характеристики', tags:'мітки',
  };
  const field = (table: string, key: string) => {
    if (key === 'id') {
      if (table === d.actors) return names.customer_id;
      if (table === d.items) return names.product_id;
      if (table === d.events) return names.order_id;
    }
    if (key === 'name' && table === d.actors) return `ім’я ${actor}`;
    return names[key] ?? key;
  };
  const labels = (text: string) => text.replace(/«[^»]*»|\b(?:([a-z_]+)\.)?([a-z_]+)\b/g,
    (raw,table,key) => key ? field(table ?? plan.from,key) : raw);
  const values = plan.select.map(item=>item==='*'?'усі відомості':labels(describeExpression(item.expr)));
  const intro = task.brief.split('Вимоги до результату\n\n')[0].split('\n\nТочні вимоги:')[0].trim();
  const context = intro && intro.length<=500 && !/\b(select|from|where|order by|join|group by|having|limit)\b/i.test(intro)
    ? intro + (/[.!?]$/.test(intro)?'':'.') : '';
  // A generated business request often already names both the subject and the
  // desired metric. Never repeat its schema, joins or grouping as instructions.
  const descriptive = context.length >= 32 &&
    /(?:учасник|покуп|клієнт|студент|постачальник|гост|замовлен|рахунк|бронюван|книж|книг|позиці|товар|матеріал|послуг|курс|міст|категор)/iu.test(context) &&
    /(?:кількіст|скільки|раху[йв]|середн|сум[ауи]|вартіст|ц[іе]н|список|перелік|залишк|імен|ім[’']|назв|адрес|дат[аиу]|статус|контакт|запас|міст[ао])/iu.test(context);
  const left = plan.joins?.some(j=>j.type==='LEFT');
  const includeUnmatched = left && !/(?:включ|усіх|всіх|кожн|навіть|також|нема|жодн|нічого|без )/iu.test(context);
  const details = values.filter((_,i)=>{
    const entry=plan.select[i];
    if (entry==='*' || typeof entry.expr==='string') return false;
    // A numeric or text value inside an expression can govern the result,
    // e.g. a discount, classification threshold or missing-contact fallback.
    return !('fn' in entry.expr) || entry.expr.fn==='COALESCE';
  });
  const sourcesUsed = [base,...(plan.joins??[]).map(j=>sources.get(j.table))];
  if (sourcesUsed.some(name=>!name)) return null;
  const ranking = plan.limit && plan.orderBy?.map(rule=>{
    const i = plan.select.findIndex(s=>s!=='*' && s.as===rule.column);
    return (i>=0 ? values[i] : labels(rule.column)) + (rule.direction==='DESC'?' за спаданням':' за зростанням');
  }).join(', далі ');
  return [
    context,
    !descriptive && `Підготуй звіт (${sourcesUsed.join(' і ')}). Потрібні відомості — ${values.join(', ')}.`,
    descriptive && details.length && `Врахуй також ${details.join(', ')}.`,
    includeUnmatched && 'Збережи також записи без відповідника.',
    plan.where && `Врахуй записи, де ${labels(describeCondition(plan.where))}.`,
    !descriptive && plan.groupBy?.length && `Окремий підсумок для кожної групи за полями ${plan.groupBy.map(labels).join(', ')}.`,
    plan.having && `Залиш групи, де ${labels(describeCondition(plan.having))}.`,
    plan.distinct && 'Прибери повтори.',
    ranking && `Потрібні перші ${plan.limit} за таким рейтингом — ${ranking}.`,
  ].filter(Boolean).join(' ');
}

export function reviewBrief(task: Task): string | null {
  if (task.moduleId !== 'postgresql' || task.learning) return null;
  const payload = task.payload as SQLPayload | undefined;
  if (payload?.bug) return null;
  if (payload?.scenario) return payload.scenario.kind==='report' ? task.brief.split('\n\n')[0] : null;
  const domain = domains.find(d=>d.id===payload?.domainId);
  if (!domain || !terms[domain.id]) return null;
  if (payload?.ai) {
    try { return aiRequest(task, payload.ai.plan as TaskPlan, domain); }
    catch { return null; } // Keep the original task for incomplete legacy records.
  }
  const [topic,variant,...extra] = task.templateId.split(':');
  if (!/^[0-3]$/.test(variant) || extra.some(x=>x!=='stock'&&x!=='sorted')) return null;
  const brief = localRequest(topic, Number(variant), domain, task.seed);
  if (!brief) return null;
  return brief + (extra.includes('stock')?' Врахуй лише позиції в наявності.':'');
}
