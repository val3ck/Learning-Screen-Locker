export const ticketTrackTitle = 'Щоденні тікети';

type Ticket = {
  id: string;
  title: string;
  description: string;
  checks: string[];
  expected: string | number | boolean;
  historical?: {issue: number; pull: number; before: string; after: string};
};

type Project = {
  id: string;
  repo: string;
  revision: string;
  start: string;
  testCommand: string;
  tickets: Ticket[];
};

export const ticketProjects: Project[] = [
  {
    id: 'json-server',
    repo: 'typicode/json-server',
    revision: '8d42c4079342acd0a6bbc21c9575219235d4e493',
    start: 'node src/bin.ts fixtures/db.json --host 127.0.0.1',
    testCommand: 'corepack pnpm@10.30.3 test',
    tickets: [
      {
        id:'pagination-current', title:'Покажи номер поточної сторінки',
        description:'Фронтенд показує активну сторінку в списку дописів. Коли сервер виправляє номер сторінки, клієнт досі підсвічує номер із запиту.',
        checks:['У пагінованій відповіді є числове поле current із фактичним номером сторінки.', 'Запит сторінки за межами списку повертає номер останньої сторінки. Решта полів зберігаються.'],
        expected:2,
      },
      {
        id:'pagination-links', title:'Додай навігацію у заголовок Link',
        description:'Клієнт, який читає список дописів, має обходити сторінки за HTTP-посиланнями. Йому потрібен наступний або попередній URL.',
        checks:['Пагінована відповідь має заголовок Link із rel="next" або rel="prev", якщо відповідна сторінка є.', 'Посилання зберігають шлях, фільтр, сортування та розмір сторінки. Звичайний список залишається без Link.'],
        expected:true,
      },
      {
        id:'pagination-fraction', title:'Виправ дробовий розмір сторінки',
        description:'Споживач API випадково передав 0.5 як розмір сторінки. Для невеликого списку він отримав порожню сторінку та дивні метадані.',
        checks:['Для розміру від 0 до 1 повертається щонайменше один елемент на сторінку.', 'Кількість сторінок відповідає розміру 1. Коректні цілі розміри працюють як раніше.'],
        expected:1,
      },
      {
        id:'json-404', title:'Поверни JSON, коли запис не знайдено',
        description:'На старій версії клієнт намагається прочитати JSON із відповіді на GET /posts/missing. Для відсутнього запису сервер повертає текст.',
        checks:['Статус 404, тип application/json, тіло з полем error зі значенням Not Found.', 'Існуючий запис як і раніше повертає 200 та JSON.'],
        expected:true,
        historical:{issue:1738,pull:1738,before:'6ad7562b6aba175bec616d342e1319e8dbbad1af',after:'8d42c4079342acd0a6bbc21c9575219235d4e493'},
      },
    ],
  },
  {
    id: 'commander',
    repo: 'tj/commander.js',
    revision: '68199e64b31851839c03dff1567a81d7714baa08',
    start: 'node examples/options-common.js --help',
    testCommand: 'npm test',
    tickets: [
      {
        id:'help-empty',title:'Поясни, що в команди немає параметрів',
        description:'Користувач відкрив довідку команди без параметрів і без стандартного --help. Йому потрібен явний короткий рядок.',
        checks:['Для команди без параметрів довідка містить рядок No options available.', 'Команди з параметрами зберігають наявний список.'],
        expected:true,
      },
      {
        id:'empty-choices',title:'Захисти CLI від порожнього списку варіантів',
        description:'Автор CLI випадково передав порожній список допустимих значень. Помилка проявляється лише тоді, коли користувач запускає команду.',
        checks:['Під час налаштування параметра порожній список одразу викликає RangeError.', 'Список із принаймні одним значенням працює як раніше.'],
        expected:true,
      },
      {
        id:'output-isolation',title:'Ізолюй налаштування виводу команд',
        description:'Налаштування виводу дочірньої команди зачіпає її сусідню команду. Відтвори поведінку на старій версії Commander.',
        checks:['Зміна writeOut на першій команді зберігається для неї.', 'Друга команда і батьківська команда зберігають свій попередній writeOut.'],
        expected:true,
        historical:{issue:2342,pull:2350,before:'672e3806c68421f91b3a1f628f6207b8b26d1a2c',after:'68199e64b31851839c03dff1567a81d7714baa08'},
      },
    ],
  },
];

export type TicketProject = Project;
export type PracticeTicket = Ticket;
export type TicketReport = {history?:import('./check-history').CheckHistory; passed:boolean; rows:{label:string; ok:boolean; detail:string}[]};
export type LiveTicket = {repo:string; number:number; title:string; base:string; revision:string;
  status:'available'|'published'|'merged'|'closed'|'claimed'; pr?:number; verifiedCommit?:string;
  report?:TicketReport; issueState?:'open'|'closed'};
export type TicketState = {
  version:1; series:string[]; active?:{project:string; ticket:string}; results:Record<string,{report:TicketReport; assisted:boolean; at:string}>;
  assisted:string[]; invitation?:string; day?:string; elapsed:number; extended:boolean; live?:LiveTicket;
};
export type TicketView = {
  projects:Project[]; state:TicketState; minutes:number|null;
  folder?:string; branch?:string; busy?:boolean;
};
