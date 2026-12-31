import type {ToolId} from './traces';

type Intro={use:string;demo:string;effect:string;next:string};
export const intros:Record<ToolId,Intro>={
  rg:{
    use:'ripgrep шукає точну фразу в багатьох файлах. Перевіримо окремий журнал тренувального рейсу.',
    demo:'rg -n -F "07:15" demo/train.log',
    effect:'Побачиш рядок 1 із рейсом R2. Параметр -n показує номер рядка, а -F шукає текст буквально.',
    next:'Заміни час на свою зачіпку. Замість шляху до одного файла вкажи крапку для пошуку в усій теці. Додай -C 1 для сусідніх рядків або -g "*.log" для журналів.',
  },
  csv:{
    use:'Import-Csv читає таблицю. Перший рядок дає назви стовпців. Перед відбором даних спробуй просто Import-Csv та назву файла.',
    demo:"Import-Csv demo/train.csv -Encoding UTF8 | Where-Object { $_.Status -eq 'ready' }",
    effect:'Залишиться один запис — map зі статусом ready. Символ | передає рядки далі. $_ означає поточний рядок, .Status — його стовпець, -eq — «дорівнює».',
    next:"Заміни файл, стовпець і значення. Умови можна поєднати через -and. Для сортування допиши | Sort-Object Team, підставивши свій стовпець. Розгорнути обрізані поля допоможе | Format-List.",
  },
  exif:{
    use:'ExifTool показує поля, записані всередині документа чи фотографії. Перевіримо автора навчальної карти.',
    demo:'exiftool -Subject -Author demo/sample.pdf',
    effect:'Побачиш Park map та City Archive. Дефіс перед назвою поля вибирає тег. Без переліку тегів отримаєш усі доступні властивості.',
    next:'Для порівняння додай кілька імен файлів через пробіл. Параметри -G1 -s покажуть групи та короткі назви тегів. Дата на диску може відрізнятися від дати зйомки.',
  },
  compare:{
    use:'Compare-Object порівнює два списки рядків. Спочатку передай стару версію, потім нову.',
    demo:'Compare-Object (Get-Content -Encoding UTF8 demo/old.txt) (Get-Content -Encoding UTF8 demo/new.txt)',
    effect:'Біля plan-b.pdf побачиш => (тільки в новій версії), біля plan-a.pdf — <= (тільки в старій). Незмінні рядки приховано.',
    next:'Підстав свої файли, збережи порядок версій. Для читання всього документа виконай окремо Get-Content -Encoding UTF8 та ім’я файла.',
  },
  json:{
    use:'ConvertFrom-Json перетворює текст JSON на об’єкт. Спочатку прочитай файл через Get-Content, щоб побачити назви полів.',
    demo:'(Get-Content demo/train.json -Raw -Encoding UTF8 | ConvertFrom-Json).station.routes',
    effect:'Отримаєш рядки A і B з числами 18 та 12. -Raw читає файл як одне ціле. Кожна крапка після дужки спускається на рівень у структурі.',
    next:"Підстав файл і назви полів. Для вкладених записів допиши | ConvertTo-Json -Depth 8. Для відбору одного рядка спробуй | Where-Object line -eq 'B'.",
  },
};
