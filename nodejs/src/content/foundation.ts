import type { Lesson } from './schema';

export const foundationLessons: Lesson[] = [
  {
    "id": "setup-tools",
    "moduleId": "setup",
    "title": "Середовище, npm і перший модуль",
    "summary": "Відтворюваний запуск, аргументи процесу та зрозумілі команди проєкту.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Пояснювати, що саме запускає Node та які аргументи отримує програма.",
      "Розрізняти package.json, lockfile, вихідний код і встановлені залежності.",
      "Перевіряти CLI-параметри до використання."
    ],
    "task": "Реалізуй readOptions(args) для масиву рядків після імені скрипту. Наприклад, ['--port', '4000', '--verbose'] → { port: 4000, verbose: true }. Для [] поверни { port: 3000, verbose: false }.",
    "steps": [
      "Прийми прапорці в будь-якому порядку. --verbose не бере значення, а --port займає ще один елемент масиву.",
      "Приймай порт лише як рядок із цифр, що задає число від 1 до 65535 включно. Для невідомого чи повторного прапорця, відсутнього або хибного значення та зайвого аргументу кидай Error. Якщо args не є масивом, кидай TypeError.",
      "Запусти npm test у папці з package.json. Якщо тест упав, виведи індекс і поточний аргумент через console.log. Після виправлення прибери діагностичний вивід."
    ],
    "hints": [
      "Пройди масив за індексом. Випиши на папері, який елемент треба прочитати наступним після кожного прапорця.",
      "Виклич /^\\d+$/.test(raw) для рядка, а тоді перевір діапазон Number(raw).",
      "Збережи окремо дві ознаки «вже бачив». Наприклад, початкове значення portSeen дорівнює false."
    ],
    "criteria": [
      "Результат містить числовий port і логічний verbose, навіть якщо обидва прапорці пропущено.",
      "Повтор відхиляється й тоді, коли перший порт збігається з типовим 3000.",
      "Вхідний масив лишається без змін. Число 4000 замість рядка в аргументах командного рядка відхиляється."
    ],
    "mistakes": [
      "Покладатися на parseInt: він прийме початок рядка 4000oops.",
      "Додавати node_modules у Git.",
      "Перетворювати порожній рядок на нуль без перевірки."
    ],
    "reviewQuestions": [
      "Що означає ненульовий код завершення команди?",
      "Навіщо lockfile, якщо є package.json?",
      "Чому CLI отримує рядок, навіть коли користувач увів число?"
    ],
    "extensions": [
      "Додай --help та окреме форматування помилок у CLI-обгортці; перевір код завершення дочірнього процесу.",
      "Створи мінімальний репозиторій із npm scripts, .gitignore та README; відтвори запуск у новій папці."
    ],
    "sources": [
      {
        "title": "Node.js: process.argv",
        "url": "https://nodejs.org/api/process.html#processargv"
      },
      {
        "title": "npm: package.json",
        "url": "https://docs.npmjs.com/cli/v11/configuring-npm/package-json"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Які аргументи належать програмі після запуску node app.mjs --port 4000?",
      "options": [
        "Увесь process.argv",
        "process.argv.slice(2)",
        "Лише process.argv[0]"
      ],
      "answer": 1,
      "explanation": "Node та шлях до файла займають перші дві позиції."
    },
    "lab": {
      "language": "js",
      "starter": "export function readOptions(args) {\n  throw new Error('Реалізуй перевірку аргументів');\n}\n",
      "solution": "export function readOptions(args) {\n  if (!Array.isArray(args)) throw new TypeError('Очікується масив');\n  const result = { port: 3000, verbose: false };\n  const seen = new Set();\n  for (let i = 0; i < args.length; i += 1) {\n    const flag = args[i];\n    if (seen.has(flag)) throw new Error('Повторний прапорець');\n    seen.add(flag);\n    if (flag === '--verbose') result.verbose = true;\n    else if (flag === '--port') {\n      const raw = args[++i];\n      if (typeof raw !== 'string' || !/^\\d+$/.test(raw)) throw new Error('Некоректний порт');\n      const port = Number(raw);\n      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Некоректний порт');\n      result.port = port;\n    } else throw new Error('Невідомий прапорець');\n  }\n  return result;\n}\n",
      "tests": "test('defaults and valid combinations', () => {\n  assert.deepEqual(subject.readOptions([]), { port: 3000, verbose: false });\n  assert.deepEqual(subject.readOptions(['--verbose','--port','65535']), { port: 65535, verbose: true });\n  assert.equal(subject.readOptions(['--port','1']).port, 1);\n});\ntest('reject malformed or ambiguous input', () => {\n  for (const args of [['--port'],['--port',''],['--port','3.5'],['--port','4000oops'],['--port','0'],['--port','65536'],['--wat'],['3000'],['--verbose','--verbose'],['--port','2','--port','3']]) {\n    assert.throws(() => subject.readOptions(args));\n  }\n});\ntest('does not consume the caller array', () => {\n  const args = Object.freeze(['--port','4000']);\n  assert.equal(subject.readOptions(args).port,4000);\n});\ntest('readOptions accepts string tokens in either order', () => {\n  assert.deepEqual(subject.readOptions(['--port','4000','--verbose']), { port: 4000, verbose: true });\n  assert.throws(() => subject.readOptions(['--port',4000]), Error);\n  assert.throws(() => subject.readOptions(['--port','3000','--port','3000']), Error);\n  assert.throws(() => subject.readOptions('--verbose'), TypeError);\n});\n",
      "testCases": [
        "Порожній масив дає порт 3000 і verbose зі значенням false. З --verbose та --port 65535 отримуємо 65535 і true. Нижня межа 1 також дозволена.",
        "--port без значення, порти 0, 65536, 3.5, 4000oops, невідомі й повторні прапорці та окреме число без --port спричиняють помилку.",
        "Для замороженого масиву ['--port', '4000'] результат містить число 4000. Зміна вхідного масиву зламає цей тест. Число 4000 замість рядка або рядок замість масиву відхиляються."
      ]
    }
  },
  {
    "id": "setup-debug",
    "moduleId": "setup",
    "title": "Debugger і перший тест",
    "summary": "Відтворюй помилку, досліджуй значення та перевіряй виправлення.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Відтворювати баг мінімальним прикладом.",
      "Користуватися breakpoint, call stack та перевіркою типів.",
      "Закріплювати виправлення поведінковим тестом."
    ],
    "task": "Виправ totalCents(items). Для кожної позиції кошика помнож ціну в копійках на кількість і додай до суми. Наприклад, [{ priceCents: 125, quantity: 2 }] → число 250. Зараз код повертає рядок '0250'.",
    "steps": [
      "Запусти npm test до виправлення. Постав точку зупинки на додаванні та порівняй typeof sum перед цим рядком і після нього.",
      "Якщо items не є масивом або позиція некоректна, кидай TypeError. priceCents має бути невід’ємним безпечним цілим числом, quantity — додатним безпечним цілим числом.",
      "Перевір добуток і нову суму. Якщо вони виходять за безпечний цілий діапазон, кидай RangeError. Для [] поверни 0. Повтори npm test."
    ],
    "hints": [
      "Рядок і число з оператором + можуть дати рядок.",
      "Number.isSafeInteger перевіряє і цілісність, і безпечний діапазон.",
      "Перевір не лише окреме множення, а й нову загальну суму."
    ],
    "criteria": [
      "Сума має числовий тип і точне значення в копійках.",
      "Помилка відтворена тестом до виправлення.",
      "Некоректна позиція та переповнення відхиляються."
    ],
    "mistakes": [
      "Виправляти лише конкретні дані замість загального правила.",
      "Порівнювати очікуване значення нестрого.",
      "Ігнорувати помилки в порожньому catch."
    ],
    "reviewQuestions": [
      "Що показує call stack?",
      "Чому Number.isInteger недостатньо для великих сум?",
      "Який тест доводить, що початковий баг усунено?"
    ],
    "extensions": [
      "Додай знижку в базисних пунктах і явно опиши правило округлення; перевір граничні суми.",
      "Додай тест помилки в іншому модулі, запиши короткий звіт: відтворення, гіпотеза, доказ, виправлення."
    ],
    "sources": [
      {
        "title": "Node.js: debugging",
        "url": "https://nodejs.org/en/learn/getting-started/debugging"
      },
      {
        "title": "Node.js: test runner",
        "url": "https://nodejs.org/api/test.html"
      }
    ],
    "quiz": {
      "kind": "input",
      "question": "Який результат має правильний підрахунок 199 копійок × 3?",
      "accepted": [
        "597"
      ],
      "explanation": "Множимо цілі копійки; результат — число 597."
    },
    "lab": {
      "language": "js",
      "starter": "export function totalCents(items) {\n  let sum = 0;\n  for (const item of items) sum = String(sum) + item.priceCents * item.quantity;\n  return sum;\n}\n",
      "solution": "export function totalCents(items) {\n  if (!Array.isArray(items)) throw new TypeError('Очікується масив');\n  let sum = 0;\n  for (const item of items) {\n    if (!item || !Number.isSafeInteger(item.priceCents) || item.priceCents < 0 ||\n        !Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new TypeError('Некоректна позиція');\n    const part = item.priceCents * item.quantity;\n    if (!Number.isSafeInteger(part) || !Number.isSafeInteger(sum + part)) throw new RangeError('Переповнення');\n    sum += part;\n  }\n  return sum;\n}\n",
      "tests": "test('totals use numeric addition', () => {\n  assert.equal(subject.totalCents([]),0);\n  assert.equal(subject.totalCents([{priceCents:199,quantity:3},{priceCents:50,quantity:2}]),697);\n});\ntest('invalid quantities and prices fail explicitly', () => {\n  for(const item of [{priceCents:'100',quantity:1},{priceCents:-1,quantity:1},{priceCents:2,quantity:0},{priceCents:2,quantity:1.5},null]) {\n    assert.throws(()=>subject.totalCents([item]),TypeError);\n  }\n});\ntest('reject overflow of either multiplication or sum', () => {\n  assert.throws(()=>subject.totalCents([{priceCents:Number.MAX_SAFE_INTEGER,quantity:2}]),RangeError);\n  assert.throws(()=>subject.totalCents([{priceCents:Number.MAX_SAFE_INTEGER,quantity:1},{priceCents:1,quantity:1}]),RangeError);\n});\ntest('free items are valid, non-array input is not', () => {\n  assert.equal(subject.totalCents([{priceCents:0,quantity:3}]),0);\n  assert.throws(() => subject.totalCents(''),TypeError);\n});\n",
      "testCases": [
        "Порожній кошик дає 0. Три товари по 199 і два по 50 дають число 697. Нульова ціна дозволена, а рядок замість масиву дає TypeError.",
        "Рядок '100' замість ціни, від’ємна ціна, нульова або дробова кількість і позиція null спричиняють TypeError.",
        "Позиція з ціною Number.MAX_SAFE_INTEGER і кількістю 2 спричиняє RangeError. Така сама помилка виникає, якщо додати ще 1 до максимальної безпечної суми."
      ]
    }
  },
  {
    "id": "javascript-values",
    "moduleId": "javascript",
    "title": "Типи, перетворення та рівність",
    "summary": "Приймай зовнішні значення за чітким контрактом і керуй перетвореннями.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Розрізняти примітиви та об’єкти.",
      "Пояснювати ===, truthy/falsy, || і ??.",
      "Нормалізувати значення відповідно до явного контракту."
    ],
    "task": "Реалізуй normalizeLimit(value, fallback = 20). Приймай ціле число 1–100 або рядок із цифр у цьому діапазоні. Наприклад, normalizeLimit('001') → 1. Тільки для value === undefined бери запасне число. normalizeLimit(undefined, 40) → 40.",
    "steps": [
      "Для рядка перевір усі символи до перетворення. Порожній рядок, пробіли, '1.5', '1x', null та інші недозволені типи дають TypeError.",
      "Перевір ціле число від 1 до 100 включно. Для числового дробу, NaN, Infinity або виходу за межі кидай RangeError.",
      "Якщо потрібен fallback, приймай тільки число з тими самими межами. Для решти типів кидай TypeError. Експортуй normalizeLimit з exercise.js та імпортуй її у власному тесті."
    ],
    "hints": [
      "Перевір value === undefined окремо.",
      "Для рядка використай перевірку від початку до кінця, а не parseInt.",
      "Number.isInteger відхиляє NaN, Infinity та дроби."
    ],
    "criteria": [
      "Результат завжди число від 1 до 100.",
      "За відсутності обох аргументів повертається 20. Явний нуль спричиняє RangeError.",
      "Хибний тип або формат рядка дає TypeError. Число поза допустимим діапазоном дає RangeError. Якщо value задано, невикористаний fallback не перевіряється."
    ],
    "mistakes": [
      "Приймати Boolean('false') за false.",
      "Підміняти перевірку значення умовою if (!value).",
      "Вважати const гарантією незмінності об’єкта."
    ],
    "reviewQuestions": [
      "Чим відрізняються null та undefined у цьому контракті?",
      "Чому Number('') небезпечний без попередньої перевірки?",
      "Коли ?? та || дають різний результат?"
    ],
    "extensions": [
      "Напиши normalizeBoolean для query-параметра з явними дозволеними написами та тестами неправильних значень.",
      "Побудуй таблицю перетворень для null, undefined, '', '0', 0, NaN; перед запуском передбач кожний результат."
    ],
    "sources": [
      {
        "title": "MDN: equality comparisons",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness"
      },
      {
        "title": "MDN: nullish coalescing",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Nullish_coalescing"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що поверне вираз 0 ?? 25?",
      "options": [
        "25",
        "0",
        "undefined"
      ],
      "answer": 1,
      "explanation": "?? підставляє правий операнд лише для null або undefined."
    },
    "lab": {
      "language": "js",
      "starter": "function normalizeLimit(value, fallback = 20) {\n  throw new Error('Реалізуй нормалізацію за контрактом');\n}\n\n// Експортуй normalizeLimit для своїх тестів.\n",
      "testCases": [
        "Перевір '001' → 1 та 100 → 100. Рядок '1.5' дає TypeError, а число 1.5 — RangeError.",
        "Без аргументів очікуй 20. Для (undefined, 40) очікуй 40, для (undefined, '5') — TypeError, для (undefined, 0) — RangeError.",
        "Виклик (5, 'bad') повертає 5. Вхід (null, 5) дає TypeError, а (101, 5) — RangeError. Помилкове значення не замінюється запасним."
      ],
      "refactor": {
        "file": "refactor.js",
        "goal": "У refactor.js спрости formatLimit, зберігши її поведінку. Це окрема функція форматування. Спершу зафіксуй у тестах три рядки результату — для undefined очікуй 'Limit: 20', для 0 — 'Limit: 0', для null — 'Limit: null'. Прибери зайві гілки й повтори тести. Покажи Luna код і тести після змін."
      },
      "files": {
        "refactor.js": "export function formatLimit(value) {\n  let isMissing = false;\n  if (value === undefined) {\n    isMissing = true;\n  } else {\n    isMissing = false;\n  }\n  if (isMissing) {\n    const label = 'Limit: ' + 20;\n    return label;\n  } else {\n    const label = 'Limit: ' + value;\n    return label;\n  }\n}\n"
      },
      "solution": "export function normalizeLimit(value, fallback = 20) {\n  if (value === undefined && typeof fallback !== 'number') throw new TypeError('Очікується числовий fallback');\n  const raw = value === undefined ? fallback : value;\n  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\\d+$/.test(raw))) throw new TypeError('Очікується ціле число');\n  const result = Number(raw);\n  if (!Number.isInteger(result) || result < 1 || result > 100) throw new RangeError('Межі 1…100');\n  return result;\n}\n",
      "tests": "test('valid numeric forms and default', () => {\n  assert.equal(subject.normalizeLimit(undefined),20);\n  assert.equal(subject.normalizeLimit(undefined,40),40);\n  assert.equal(subject.normalizeLimit(undefined,undefined),20);\n  assert.equal(subject.normalizeLimit(5,'ignored'),5);\n  assert.throws(()=>subject.normalizeLimit(undefined,'5'),TypeError);\n  assert.throws(()=>subject.normalizeLimit('1.5'),TypeError);\n  assert.throws(()=>subject.normalizeLimit(1.5),RangeError);\n  assert.equal(subject.normalizeLimit('001'),1);\n  assert.equal(subject.normalizeLimit(100),100);\n});\ntest('no accidental coercion or partial parsing', () => {\n  for(const value of [null,true,false,'',' ','1x','1.5',0,101,-1,NaN,Infinity,{},[]]) {\n    assert.throws(()=>subject.normalizeLimit(value));\n  }\n});\ntest('an invalid default also fails', () => {\n  assert.throws(()=>subject.normalizeLimit(undefined,0));\n  assert.throws(()=>subject.normalizeLimit(undefined,Infinity));\n});\ntest('fallback is used only for undefined', () => {\n  assert.throws(() => subject.normalizeLimit(null,5),TypeError);\n  assert.throws(() => subject.normalizeLimit(101,5),RangeError);\n  assert.throws(() => subject.normalizeLimit(undefined,0),RangeError);\n});\n"
    }
  },
  {
    "id": "javascript-functions",
    "moduleId": "javascript",
    "title": "Функції, область видимості й замикання",
    "summary": "Використовуй функції як значення та ізолюй стан у лексичній області.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Передавати й повертати функції без передчасного виклику.",
      "Пояснювати лексичну область видимості та замикання.",
      "Проєктувати невеликий контрольований стан."
    ],
    "task": "Створи createCounter(initial = 0, step = 1). Вона повертає об’єкт із трьома методами. Для createCounter(5, 2) послідовні виклики value(), increment(), increment(), reset(), value() дають 5, 7, 9, 5, 5.",
    "steps": [
      "Перевір initial і step через Number.isSafeInteger. Для хибного аргументу кидай TypeError. Крок може бути нульовим або від’ємним.",
      "Збережи стан у локальній змінній фабрики. increment додає крок і повертає нове значення, value читає поточне, reset відновлює і повертає initial.",
      "Якщо сума виходить за безпечний діапазон, кидай RangeError до оновлення стану. Експортуй createCounter та імпортуй її у власному тесті."
    ],
    "hints": [
      "Методи можуть замикати локальну змінну без this.",
      "Перед присвоєнням обчисли candidate та перевір Number.isSafeInteger.",
      "Порівняй два виклики фабрики й два посилання на один результат."
    ],
    "criteria": [
      "Результати двох викликів createCounter мають незалежний стан.",
      "Кожен метод працює окремо від об’єкта. Після reset наступний increment знову рахує від initial.",
      "Після переповнення value повертає попереднє число."
    ],
    "mistakes": [
      "Створювати count у глобальній області.",
      "Передавати increment() замість increment як callback.",
      "Міняти стан до перевірки діапазону."
    ],
    "reviewQuestions": [
      "Чому локальна змінна доступна після повернення фабрики?",
      "Чим незалежні екземпляри відрізняються від двох посилань на один?",
      "Коли чиста функція простіша за об’єкт зі станом?"
    ],
    "extensions": [
      "Зроби фабрику обмежувача кількості операцій із reset та ін’єкцією годинника; протестуй незалежність екземплярів.",
      "Реалізуй compose для довільного числа чистих функцій і порівняй порядок викликів із pipeline."
    ],
    "sources": [
      {
        "title": "MDN: closures",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures"
      },
      {
        "title": "MDN: functions",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions"
      }
    ],
    "quiz": {
      "kind": "input",
      "question": "Що виведе третій виклик у прикладі makeCounter: first(), first(), second()?",
      "accepted": [
        "1"
      ],
      "explanation": "second має окреме лексичне середовище, тому його стан починається з нуля."
    },
    "lab": {
      "language": "js",
      "starter": "function createCounter(initial = 0, step = 1) {\n  throw new Error('Реалізуй фабрику незалежних лічильників');\n}\n\n// Експортуй createCounter для своїх тестів.\n",
      "testCases": [
        "Зміни перший із двох нових лічильників двічі. Для кроку за замовчуванням очікуй 2 у першому й 0 у другому.",
        "Для createCounter(5, 2) збережи const inc = counter.increment. Виклик inc() поверне 7, reset() — 5, наступний inc() — 7.",
        "Перевір крок -1 та хибний крок 0.5. На межі Number.MAX_SAFE_INTEGER з кроком 1 очікуй RangeError, а потім те саме число через value()."
      ],
      "solution": "export function createCounter(initial = 0, step = 1) {\n  if (!Number.isSafeInteger(initial) || !Number.isSafeInteger(step)) throw new TypeError('Потрібні безпечні цілі');\n  let current = initial;\n  return {\n    increment() {\n      const candidate = current + step;\n      if (!Number.isSafeInteger(candidate)) throw new RangeError('Переповнення');\n      current = candidate;\n      return current;\n    },\n    value: () => current,\n    reset: () => { current = initial; return current; }\n  };\n}\n",
      "tests": "test('closure state and detached operations', () => {\n  const counter=subject.createCounter(5,2);\n  const increment=counter.increment;\n  assert.equal(increment(),7);\n  assert.equal(increment(),9);\n  assert.equal(counter.value(),9);\n  assert.equal(counter.reset(),5);\n});\ntest('factories do not share state', () => {\n  const a=subject.createCounter(), b=subject.createCounter();\n  a.increment(); a.increment();\n  assert.equal(b.value(),0);\n  assert.equal(a.value(),2);\n});\ntest('invalid input and overflow leave state intact', () => {\n  assert.throws(()=>subject.createCounter(0,0.5),TypeError);\n  const counter=subject.createCounter(Number.MAX_SAFE_INTEGER,1);\n  assert.throws(()=>counter.increment(),RangeError);\n  assert.equal(counter.value(),Number.MAX_SAFE_INTEGER);\n});\ntest('detached reset and value work with non-positive steps', () => {\n  const {increment,reset,value}=subject.createCounter(2,-1);\n  assert.equal(increment(),1);\n  assert.equal(reset(),2);\n  assert.equal(value(),2);\n  assert.equal(subject.createCounter(4,0).increment(),4);\n});\n"
    }
  },
  {
    "id": "javascript-collections",
    "moduleId": "javascript",
    "title": "Масиви, об’єкти та посилання",
    "summary": "Перетворюй колекції, групуй дані й контролюй мутації.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Пояснювати поверхневе копіювання та спільні вкладені посилання.",
      "Обирати між map, filter, reduce та циклом.",
      "Групувати дані без зміни вхідної колекції."
    ],
    "task": "Реалізуй groupTotals(orders). Один запис має вигляд { customer: 'a', amountCents: 200 }. Для замовлень a на 200, b на 0 та a на 150 поверни { byCustomer, totalCents: 350 }, де byCustomer — Map із парами 'a' → 350 і 'b' → 0.",
    "steps": [
      "За один прохід перевір масив та кожен запис. Якщо customer не є рядком із хоча б одним непробільним символом або amountCents не є невід’ємним безпечним цілим числом, кидай TypeError. Для входу іншого типу замість масиву теж кидай TypeError.",
      "Накопичуй суми за вихідними ключами customer у порядку першої появи. Збережи клієнтів із нульовою сумою.",
      "Якщо сума окремого клієнта або загальна сума виходить за межі безпечних цілих чисел, кидай RangeError. Експортуй groupTotals для власних тестів."
    ],
    "hints": [
      "Початкове значення групи — map.get(customer) ?? 0.",
      "Додавання до Map не потребує зміни об’єктів замовлень.",
      "Нуль є допустимою сумою, тому перевірка if (!amount) не підходить."
    ],
    "criteria": [
      "Кожен клієнт має один запис у Map, навіть якщо його ключ — '__proto__'.",
      "Порожній список дає порожню Map і нуль. Загальна сума дорівнює сумі всіх груп.",
      "Вхідний масив і його об’єкти залишаються без змін."
    ],
    "mistakes": [
      "Змінювати вхідний масив через sort.",
      "Вважати spread глибоким копіюванням.",
      "Плутати get/set у Map зі звичайними властивостями об’єкта."
    ],
    "reviewQuestions": [
      "Які посилання залишаються спільними після {...object}?",
      "Коли цикл читабельніший за reduce?",
      "Чому перевірка нульової суми через !value некоректна?"
    ],
    "extensions": [
      "Додай групування за клієнтом і місяцем; сформуй новий звіт, не змінюючи джерело.",
      "Побудуй відтворення помилки shallow copy та виправ його копіюванням лише зміненого вкладеного шляху."
    ],
    "sources": [
      {
        "title": "MDN: Array",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array"
      },
      {
        "title": "MDN: spread syntax",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що буде з original.user.name після зміни copy.user.name у прикладі?",
      "options": [
        "Залишиться Іра",
        "Стане Оля",
        "Виникне помилка через const"
      ],
      "answer": 1,
      "explanation": "Spread копіює верхній рівень; вкладений user лишається спільним об’єктом."
    },
    "lab": {
      "language": "js",
      "starter": "function groupTotals(orders) {\n  throw new Error('Реалізуй групування без мутації');\n}\n\n// Експортуй groupTotals для своїх тестів.\n",
      "testCases": [
        "Перевір приклад із повторним клієнтом. Очікуй [...result.byCustomer] зі значеннями [['a', 350], ['b', 0]] та result.totalCents === 350.",
        "Збережи structuredClone(orders) і порівняй його з orders після виклику. Окремо перевір [] і клієнта '__proto__'.",
        "Пробільний ключ і NaN дають TypeError. Суми Number.MAX_SAFE_INTEGER і 1 у двох різних клієнтів дають RangeError через загальний підсумок."
      ],
      "solution": "export function groupTotals(orders) {\n  if (!Array.isArray(orders)) throw new TypeError('Очікується масив');\n  const byCustomer = new Map();\n  let totalCents = 0;\n  for (const order of orders) {\n    if (!order || typeof order.customer !== 'string' || order.customer.trim() === '' ||\n        !Number.isSafeInteger(order.amountCents) || order.amountCents < 0) throw new TypeError('Некоректне замовлення');\n    const group = (byCustomer.get(order.customer) ?? 0) + order.amountCents;\n    const total = totalCents + order.amountCents;\n    if (!Number.isSafeInteger(group) || !Number.isSafeInteger(total)) throw new RangeError('Переповнення');\n    byCustomer.set(order.customer, group);\n    totalCents = total;\n  }\n  return { byCustomer, totalCents };\n}\n",
      "tests": "test('groups duplicates and preserves input', () => {\n  const rows=Object.freeze([Object.freeze({customer:'a',amountCents:200}),Object.freeze({customer:'b',amountCents:0}),Object.freeze({customer:'a',amountCents:150})]);\n  const result=subject.groupTotals(rows);\n  assert.ok(result.byCustomer instanceof Map);\n  assert.deepEqual([...result.byCustomer],[['a',350],['b',0]]);\n  assert.equal(result.totalCents,350);\n  assert.equal(rows[0].amountCents,200);\n});\ntest('empty and unusual customer keys', () => {\n  const empty=subject.groupTotals([]);\n  assert.equal(empty.totalCents,0);\n  assert.equal(empty.byCustomer.size,0);\n  assert.equal(subject.groupTotals([{customer:'__proto__',amountCents:5}]).byCustomer.get('__proto__'),5);\n});\ntest('invalid amounts and overflow', () => {\n  assert.throws(()=>subject.groupTotals([{customer:'a',amountCents:NaN}]),TypeError);\n  assert.throws(()=>subject.groupTotals([{customer:' ',amountCents:1}]),TypeError);\n  assert.throws(()=>subject.groupTotals([{customer:'a',amountCents:Number.MAX_SAFE_INTEGER},{customer:'b',amountCents:1}]),RangeError);\n});\ntest('an invalid container and overflowing customer group fail', () => {\n  assert.throws(() => subject.groupTotals({}),TypeError);\n  assert.throws(() => subject.groupTotals([{customer:'a',amountCents:Number.MAX_SAFE_INTEGER},{customer:'a',amountCents:1}]),RangeError);\n});\n"
    }
  },
  {
    "id": "objects-this",
    "moduleId": "objects",
    "title": "this і передавання методів",
    "summary": "Зрозумій контекст виклику та зроби callback із передбачуваною поведінкою.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Пояснювати залежність this від способу виклику.",
      "Відрізняти стрілку, звичайний метод і bind.",
      "Створювати безпечний callback для зовнішнього викликача."
    ],
    "task": "Реалізуй клас Reporter(prefix, write). Виклик reporter.log('ready') для префікса 'api' має один раз передати рядок '[api] ready' функції write. Метод має працювати і як окрема функція без reporter перед крапкою.",
    "steps": [
      "У конструкторі перевір, що prefix є рядком із хоча б одним непробільним символом, а write є функцією. Інакше кидай TypeError.",
      "Прив’яжи метод log до екземпляра. Для кожного виклику читай поточне значення reporter.prefix.",
      "Приймай у log тільки рядки. Для інших значень кидай TypeError до виклику write."
    ],
    "hints": [
      "Використай bind у конструкторі. Збережи повернену функцію, щоб її отримував і зовнішній код.",
      "Прив’язка фіксує об’єкт. Якщо зберегти лише початковий текст префікса в замиканні, подальші зміни загубляться.",
      "Для перевірки передай у write функцію line => lines.push(line). Після хибного виклику довжина lines має лишитися тією самою."
    ],
    "criteria": [
      "Після const log = reporter.log виклик log('ready') працює без додаткового bind.",
      "Чужий call не підміняє префікс. Пряме оновлення reporter.prefix впливає на наступний запис.",
      "Екземпляри незалежні та використовують власний write."
    ],
    "mistakes": [
      "Очікувати, що const { log } = reporter збереже this.",
      "Ставити стрілку в літерал об’єкта й очікувати його контекст.",
      "Використовувати повторний bind для видалення раніше доданого listener."
    ],
    "reviewQuestions": [
      "Що визначає this у звичайному методі?",
      "Чим bind відрізняється від call?",
      "Чому дві послідовні операції bind дають різні посилання?"
    ],
    "extensions": [
      "Реалізуй аналогічний reporter через замикання та порівняй поведінку й розміщення методів.",
      "Зроби міні-шину подій із subscribe/unsubscribe й перевір видалення прив’язаного обробника."
    ],
    "sources": [
      {
        "title": "MDN: this",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this"
      },
      {
        "title": "MDN: Function.bind",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/bind"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що повертає bind?",
      "options": [
        "Одразу результат виклику оригіналу",
        "Нову функцію із зафіксованим this",
        "Той самий об’єкт після зміни прототипу"
      ],
      "answer": 1,
      "explanation": "bind створює функцію; саме виконання відбудеться під час її наступного виклику."
    },
    "lab": {
      "language": "js",
      "starter": "export class Reporter {\n  constructor(prefix, write) {\n    throw new Error('Реалізуй прив’язаний callback');\n  }\n}\n",
      "solution": "export class Reporter {\n  constructor(prefix, write) {\n    if (typeof prefix !== 'string' || prefix.trim() === '' || typeof write !== 'function') throw new TypeError('Некоректна конфігурація');\n    this.prefix = prefix;\n    this.write = write;\n    this.log = this.log.bind(this);\n  }\n  log(message) {\n    if (typeof message !== 'string') throw new TypeError('Повідомлення має бути рядком');\n    this.write('[' + this.prefix + '] ' + message);\n  }\n}\n",
      "tests": "test('method survives detachment and foreign call', () => {\n  const output=[];\n  const reporter=new subject.Reporter('api',line=>output.push(line));\n  const {log}=reporter;\n  log('ready');\n  log.call({prefix:'wrong'},'again');\n  reporter.prefix='worker';\n  log('done');\n  assert.deepEqual(output,['[api] ready','[api] again','[worker] done']);\n});\ntest('independent reporters and invalid input', () => {\n  const a=[], b=[];\n  new subject.Reporter('a',line=>a.push(line)).log('one');\n  new subject.Reporter('b',line=>b.push(line)).log('two');\n  assert.deepEqual(a,['[a] one']);\n  assert.deepEqual(b,['[b] two']);\n  assert.throws(()=>new subject.Reporter('',()=>{}),TypeError);\n  const reporter=new subject.Reporter('a',()=>assert.fail('write must not run'));\n  assert.throws(()=>reporter.log(null),TypeError);\n});\ntest('configuration rejects whitespace and missing writers', () => {\n  assert.throws(() => new subject.Reporter(' ',()=>{}),TypeError);\n  assert.throws(() => new subject.Reporter('api'),TypeError);\n});\n",
      "testCases": [
        "Збережи log окремо й виклич log.call({ prefix: 'wrong' }, 'ready'). Для початкового префікса 'api' очікуй '[api] ready'.",
        "Зміни reporter.prefix на 'worker'. Виклик збереженого log('done') має дати '[worker] done'. Другий Reporter пише у свій масив.",
        "Для пробільного префікса, відсутнього write або log(null) очікуй TypeError. Переконайся, що хибне повідомлення не потрапило до масиву."
      ]
    }
  },
  {
    "id": "objects-prototypes",
    "moduleId": "objects",
    "title": "Прототипи, класи та інваріанти",
    "summary": "Розбери спільні методи й захищений стан на прикладі обліку залишків.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Пояснювати пошук властивості вздовж прототипного ланцюжка.",
      "Відрізняти спільні методи від стану екземпляра.",
      "Захищати інваріант через приватний стан і перевірені операції."
    ],
    "task": "Реалізуй клас Inventory із методами add(sku, quantity), sell(sku, quantity), snapshot() та гетером size. Для нового складу add('pen', 3) → 3, sell('pen', 2) → 1, snapshot() → [{ sku: 'pen', quantity: 1 }]. У цей момент stock.size дорівнює 1.",
    "steps": [
      "Створи для кожного складу власну приватну Map. Код товару sku має бути непорожнім рядком, а quantity — додатним безпечним цілим числом. Для хибних аргументів, зокрема пробільного коду, кидай TypeError.",
      "Обидва методи зміни повертають новий залишок. Продаж відсутнього товару, нестача та переповнення спричиняють RangeError без зміни стану.",
      "Коли залишок дорівнює нулю, видали ключ. size рахує коди наявних товарів. snapshot() щоразу створює масив нових об’єктів { sku, quantity }."
    ],
    "hints": [
      "Приватне поле #stock створюй для кожного екземпляра.",
      "Спочатку обчисли кандидат нового залишку, потім змінюй Map.",
      "Копія масиву зі старими об’єктами не ізолює вкладені зміни."
    ],
    "criteria": [
      "Залишок ніколи не стає від’ємним або небезпечним цілим.",
      "Зміна snapshot не змінює Inventory.",
      "Два Inventory мають незалежний стан."
    ],
    "mistakes": [
      "Розміщувати змінну Map на прототипі й ділити її між усіма екземплярами.",
      "Повертати внутрішню Map користувачу.",
      "Змінювати залишок перед перевіркою доступної кількості."
    ],
    "reviewQuestions": [
      "Де лежить метод класу, якщо він не оголошений полем?",
      "Яку гарантію надає приватне поле, а яку — ні?",
      "Чому snapshot має копіювати записи?"
    ],
    "extensions": [
      "Додай transfer між двома складами: визнач порядок перевірок і доведи, що невдала операція не змінює жоден склад.",
      "Реалізуй той самий публічний контракт через фабрику з замиканням та порівняй API й тестованість."
    ],
    "sources": [
      {
        "title": "MDN: inheritance and prototype chain",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Inheritance_and_the_prototype_chain"
      },
      {
        "title": "MDN: classes",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Чому a.increment === b.increment у прикладі дорівнює true?",
      "options": [
        "Обидва екземпляри мають спільний #value",
        "Метод знайдено на спільному прототипі",
        "Конструктор повернув один і той самий об’єкт"
      ],
      "answer": 1,
      "explanation": "Методи прототипу можуть бути спільними, хоча приватний стан кожного екземпляра окремий."
    },
    "lab": {
      "language": "js",
      "starter": "export class Inventory {\n  add(sku, quantity) { throw new Error('Реалізуй add'); }\n  sell(sku, quantity) { throw new Error('Реалізуй sell'); }\n  get size() { return 0; }\n  snapshot() { return []; }\n}\n",
      "solution": "function validate(sku, quantity) {\n  if (typeof sku !== 'string' || sku.trim() === '' || !Number.isSafeInteger(quantity) || quantity < 1) throw new TypeError('Некоректна позиція');\n}\nexport class Inventory {\n  #stock = new Map();\n  add(sku, quantity) {\n    validate(sku, quantity);\n    const next = (this.#stock.get(sku) ?? 0) + quantity;\n    if (!Number.isSafeInteger(next)) throw new RangeError('Переповнення');\n    this.#stock.set(sku, next);\n    return next;\n  }\n  sell(sku, quantity) {\n    validate(sku, quantity);\n    const next = (this.#stock.get(sku) ?? 0) - quantity;\n    if (next < 0) throw new RangeError('Недостатній залишок');\n    if (next === 0) this.#stock.delete(sku);\n    else this.#stock.set(sku, next);\n    return next;\n  }\n  get size() { return this.#stock.size; }\n  snapshot() {\n    return [...this.#stock].map(([sku, quantity]) => ({ sku, quantity }));\n  }\n}\n",
      "tests": "test('stock updates and zero removal', () => {\n  const stock=new subject.Inventory();\n  assert.equal(stock.add('book',3),3);\n  assert.equal(stock.add('book',2),5);\n  assert.equal(stock.sell('book',4),1);\n  assert.equal(stock.size,1);\n  assert.equal(stock.sell('book',1),0);\n  assert.equal(stock.size,0);\n});\ntest('failed sale and exported snapshot do not corrupt stock', () => {\n  const stock=new subject.Inventory();\n  stock.add('pen',2);\n  assert.throws(()=>stock.sell('pen',3),RangeError);\n  const view=stock.snapshot();\n  view[0].quantity=99;\n  view.push({sku:'fake',quantity:10});\n  assert.deepEqual(stock.snapshot(),[{sku:'pen',quantity:2}]);\n  assert.equal(new subject.Inventory().size,0);\n});\ntest('validate values before mutation', () => {\n  const stock=new subject.Inventory();\n  assert.throws(()=>stock.add('',1),TypeError);\n  assert.throws(()=>stock.add('a',1.5),TypeError);\n  assert.throws(()=>stock.sell('missing',1),RangeError);\n  stock.add('a',Number.MAX_SAFE_INTEGER);\n  assert.throws(()=>stock.add('a',1),RangeError);\n  assert.equal(stock.snapshot()[0].quantity,Number.MAX_SAFE_INTEGER);\n});\n",
      "testCases": [
        "Додай 3 та ще 2 книги з одним кодом. sell('book', 4) поверне 1, а після продажу останньої книги size дорівнюватиме 0.",
        "Залиши 2 ручки й спробуй продати 3. Після RangeError у звіті мають залишитися 2. Зміна звіту не впливає на наступний snapshot().",
        "Кількість 1.5 дає TypeError. Після додавання Number.MAX_SAFE_INTEGER одиниць ще одна спричинить RangeError без втрати запасу. Окремий новий склад залишається порожнім."
      ]
    }
  },
  {
    "id": "objects-composition",
    "moduleId": "objects",
    "title": "Композиція та ін’єкція залежностей",
    "summary": "Поєднуй бізнес-правила без прихованих глобальних залежностей.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Виділяти бізнес-правила від вводу/виводу.",
      "Передавати залежності через явні аргументи.",
      "Обирати композицію для незалежних можливостей."
    ],
    "task": "Реалізуй createPricing({ getPrice, discount }). Фабрика повертає об’єкт із методом quote(lines). Якщо книга коштує 100 копійок і знижка на все замовлення дорівнює 20, то quote([{ sku: 'book', quantity: 2 }]) дає { subtotalCents: 200, discountCents: 20, totalCents: 180 }.",
    "steps": [
      "Приймай функцію getPrice(sku) та необов’язкову функцію discount(subtotalCents). Типова знижка — 0. Для хибних залежностей кидай TypeError.",
      "У quote приймай масив. Для кожного непорожнього рядкового sku отримай ціну та помнож її на quantity. Ціна має бути невід’ємним безпечним цілим числом, кількість — додатним безпечним цілим числом. Для помилки у вхідних даних, пробільного коду чи невалідної ціни кидай TypeError.",
      "Після підрахунку виклич discount один раз. Вона повертає суму знижки в копійках, ціле число від 0 до subtotalCents включно. Хибна знижка, переповнення добутку чи суми дають RangeError."
    ],
    "hints": [
      "Збережи передані функції через замикання. У тесті каталог можна замінити на sku => prices.get(sku), де prices — Map.",
      "Щоб надати знижку 10 % у цілих копійках з округленням униз, тестова функція може повертати Math.floor(sum / 10).",
      "Використай масив аргументів виклику discount. Для двох позицій по 100 і 50 він має містити лише [150]."
    ],
    "criteria": [
      "Заміна каталогу або правила знижки не вимагає змін у quote. Вхідний кошик залишається без змін.",
      "totalCents дорівнює subtotalCents мінус discountCents. Порожній кошик зі стандартним правилом дає три нулі.",
      "Якщо функція каталогу чи знижки кинула помилку, викликач отримує той самий об’єкт помилки."
    ],
    "mistakes": [
      "Викликати мережу безпосередньо в обчисленні, не залишивши точки підміни.",
      "Створювати успадкування для кожної комбінації незалежних правил.",
      "Приховувати відсутній товар через price || 0."
    ],
    "reviewQuestions": [
      "Яку залежність можна підмінити без зміни бізнес-правила?",
      "Чим композиція відрізняється від успадкування?",
      "Чому fallback 0 для невідомої ціни може бути бізнес-помилкою?"
    ],
    "extensions": [
      "Додай податок і доставку як незалежні політики; опиши порядок застосування та перевір округлення.",
      "Оформи CLI-адаптер навколо quote, залишивши модуль розрахунку без process, console та файлових операцій."
    ],
    "sources": [
      {
        "title": "MDN: functions",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions"
      },
      {
        "title": "NestJS: providers and dependency injection",
        "url": "https://docs.nestjs.com/providers"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Як найпростіше протестувати розрахунок без справжньої бази?",
      "options": [
        "Приховати помилки бази в catch",
        "Передати getPrice як тестову функцію",
        "Переписати весь розрахунок окремо для тесту"
      ],
      "answer": 1,
      "explanation": "Явна залежність дозволяє контролювати вхід і помилки без зовнішньої інфраструктури."
    },
    "lab": {
      "language": "js",
      "starter": "export function createPricing({ getPrice, discount = () => 0 }) {\n  throw new Error('Реалізуй розрахунок із явними залежностями');\n}\n",
      "solution": "export function createPricing({ getPrice, discount = () => 0 }) {\n  if (typeof getPrice !== 'function' || typeof discount !== 'function') throw new TypeError('Потрібні функції');\n  return {\n    quote(lines) {\n      if (!Array.isArray(lines)) throw new TypeError('Потрібен масив');\n      let subtotalCents = 0;\n      for (const line of lines) {\n        if (!line || typeof line.sku !== 'string' || line.sku.trim() === '' ||\n            !Number.isSafeInteger(line.quantity) || line.quantity < 1) throw new TypeError('Некоректна позиція');\n        const price = getPrice(line.sku);\n        if (!Number.isSafeInteger(price) || price < 0) throw new TypeError('Некоректна ціна');\n        const part = price * line.quantity;\n        if (!Number.isSafeInteger(part) || !Number.isSafeInteger(subtotalCents + part)) throw new RangeError('Переповнення');\n        subtotalCents += part;\n      }\n      const discountCents = discount(subtotalCents);\n      if (!Number.isSafeInteger(discountCents) || discountCents < 0 || discountCents > subtotalCents) throw new RangeError('Некоректна знижка');\n      return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents };\n    }\n  };\n}\n",
      "tests": "test('different injected catalogs and policies', () => {\n  const catalog=new Map([['book',100],['pen',50]]);\n  const pricing=subject.createPricing({getPrice:sku=>catalog.get(sku),discount:sum=>Math.floor(sum/10)});\n  const lines=Object.freeze([Object.freeze({sku:'book',quantity:2}),Object.freeze({sku:'pen',quantity:1})]);\n  assert.deepEqual(pricing.quote(lines),{subtotalCents:250,discountCents:25,totalCents:225});\n  assert.deepEqual(subject.createPricing({getPrice:()=>7}).quote([{sku:'x',quantity:2}]),{subtotalCents:14,discountCents:0,totalCents:14});\n});\ntest('empty cart and invalid data', () => {\n  assert.equal(subject.createPricing({getPrice:()=>0}).quote([]).totalCents,0);\n  assert.throws(()=>subject.createPricing({getPrice:()=>undefined}).quote([{sku:'missing',quantity:1}]),TypeError);\n  assert.throws(()=>subject.createPricing({getPrice:()=>100,discount:()=>101}).quote([{sku:'x',quantity:1}]),RangeError);\n  assert.throws(()=>subject.createPricing({getPrice:()=>100}).quote([{sku:'x',quantity:0}]),TypeError);\n});\ntest('dependency failures stay visible', () => {\n  const error=new Error('catalog offline');\n  const pricing=subject.createPricing({getPrice:()=>{throw error;}});\n  assert.throws(()=>pricing.quote([{sku:'x',quantity:1}]),value=>value===error);\n});\ntest('discount sees the whole basket once and arithmetic stays safe', () => {\n  const calls=[];\n  const service=subject.createPricing({getPrice:sku=>sku==='a'?100:50,discount:sum=>{calls.push(sum);return 0;}});\n  service.quote([{sku:'a',quantity:1},{sku:'b',quantity:1}]);\n  assert.deepEqual(calls,[150]);\n  const large=subject.createPricing({getPrice:()=>Number.MAX_SAFE_INTEGER});\n  assert.throws(() => large.quote([{sku:'a',quantity:2}]),RangeError);\n  assert.throws(() => subject.createPricing({getPrice:null}),TypeError);\n});\n",
      "testCases": [
        "Для двох книг по 100 і ручки за 50 знижка 10 % дає 250, 25 та 225 копійок відповідно. Без discount дві позиції по 7 дають підсумок 14.",
        "Для порожнього кошика зі стандартною знижкою очікуй три нулі. Ціна undefined спричиняє TypeError, а знижка 101 на суму 100 — RangeError.",
        "Нехай getPrice кидає створену в тесті помилку. Перевір, що quote передасть її без заміни. Окремо перевір переповнення при множенні."
      ]
    }
  },
  {
    "id": "structures-maps",
    "moduleId": "structures",
    "title": "Map, Set та індекси",
    "summary": "Прибирай повторні сканування й явно обробляй дублікати ключів.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Вибирати Map для динамічних індексів і Set для унікальних значень.",
      "Визначати політику повторних ключів.",
      "Оцінювати підготовку індексу та його життєвий цикл."
    ],
    "task": "Реалізуй indexUnique(rows, keyOf) і groupBy(rows, keyOf). Обидві повертають Map. Для записів a та b зі складом 'X' виклик indexUnique([a, b]).get(a.id) має повернути сам запис a, а groupBy([a, b], row => row.depot).get('X') — масив [a, b].",
    "steps": [
      "За замовчуванням keyOf(row) повертає row.id. Для входу, що не є масивом, хибного callback або ключа, що не є непорожнім рядком, кидай TypeError. Рядок із самих пробілів теж відхиляй.",
      "У indexUnique збережи за кожним ключем посилання на вхідний запис. Якщо ключ повторився, кидай RangeError.",
      "У groupBy збережи всі вхідні записи за відповідними ключами. Створи власний масив для кожної групи."
    ],
    "hints": [
      "Порожній індекс — new Map(), а не {}.",
      "Set перевіряє унікальність об’єктів за посиланням, тому самі записи не замінюють бізнес-ключ.",
      "У groupBy додавай запис у масив конкретної групи."
    ],
    "criteria": [
      "Ключі зберігають порядок першої появи. Ключ '__proto__' обробляється як звичайний рядок.",
      "Обидві функції зберігають посилання на початкові об’єкти й залишають їх та масив rows без змін.",
      "Повтор ключа дає RangeError у indexUnique, а в groupBy додає запис у кінець групи. Для [] обидві функції повертають порожню Map."
    ],
    "mistakes": [
      "Читати map[key] замість map.get(key).",
      "Очікувати дедуплікації різних об’єктів із однаковими полями через Set.",
      "Не враховувати, що індекс утримує посилання на джерело."
    ],
    "reviewQuestions": [
      "Коли вартість побудови Map окупається?",
      "Чому два об’єкти з однаковими id не рівні для Set?",
      "Яка політика повторних ключів потрібна конкретній предметній області?"
    ],
    "extensions": [
      "Побудуй join двох колекцій через індекс; перевір відсутні відповідності та дублікати.",
      "Реалізуй дедуплікацію подій за складеним ключем джерело+id, пояснивши строк життя індексу та обмеження пам’яті."
    ],
    "sources": [
      {
        "title": "MDN: Map",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map"
      },
      {
        "title": "MDN: Set",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Який розмір має new Set([{id: 1}, {id: 1}])?",
      "options": [
        "1",
        "2",
        "Створення Set завершиться помилкою"
      ],
      "answer": 1,
      "explanation": "Це два окремі об’єкти з різними посиланнями."
    },
    "lab": {
      "language": "js",
      "starter": "export function indexUnique(rows, keyOf = row => row.id) {\n  throw new Error('Реалізуй унікальний індекс');\n}\nexport function groupBy(rows, keyOf = row => row.id) {\n  throw new Error('Реалізуй групування');\n}\n",
      "solution": "function validate(rows, keyOf) {\n  if (!Array.isArray(rows) || typeof keyOf !== 'function') throw new TypeError('Некоректні аргументи');\n}\nfunction keyFor(row, keyOf) {\n  const key = keyOf(row);\n  if (typeof key !== 'string' || key.trim() === '') throw new TypeError('Потрібен непорожній рядковий ключ');\n  return key;\n}\nexport function indexUnique(rows, keyOf = row => row.id) {\n  validate(rows, keyOf);\n  const result = new Map();\n  for (const row of rows) {\n    const key = keyFor(row, keyOf);\n    if (result.has(key)) throw new RangeError('Повторний ключ');\n    result.set(key, row);\n  }\n  return result;\n}\nexport function groupBy(rows, keyOf = row => row.id) {\n  validate(rows, keyOf);\n  const result = new Map();\n  for (const row of rows) {\n    const key = keyFor(row, keyOf);\n    if (!result.has(key)) result.set(key, []);\n    result.get(key).push(row);\n  }\n  return result;\n}\n",
      "tests": "test('index uses keys safely and preserves records', () => {\n  const a=Object.freeze({id:'__proto__',group:'x'});\n  const b=Object.freeze({id:'b',group:'x'});\n  const index=subject.indexUnique(Object.freeze([a,b]));\n  assert.equal(index.get('__proto__'),a);\n  assert.equal(index.get('b'),b);\n  assert.equal(subject.indexUnique([]).size,0);\n});\ntest('duplicates and invalid keys are explicit', () => {\n  assert.throws(()=>subject.indexUnique([{id:'a'},{id:'a'}]),RangeError);\n  assert.throws(()=>subject.indexUnique([{id:''}]),TypeError);\n  assert.throws(()=>subject.groupBy([{id:4}]),TypeError);\n});\ntest('grouping preserves order and all rows', () => {\n  const rows=[{id:'a',group:'x'},{id:'b',group:'y'},{id:'c',group:'x'}];\n  const grouped=subject.groupBy(rows,row=>row.group);\n  assert.deepEqual([...grouped.keys()],['x','y']);\n  assert.deepEqual(grouped.get('x'),[rows[0],rows[2]]);\n  assert.equal(grouped.get('y')[0],rows[1]);\n  assert.equal(rows.length,3);\n});\n",
      "testCases": [
        "Створи a = { id: '__proto__', depot: 'X' } і b = { id: 'b', depot: 'Y' }. Перевір через assert.strictEqual, що indexUnique([a, b]).get('b') повертає b.",
        "Додай c = { id: 'c', depot: 'X' }. Для групування за depot очікуй ключі ['X', 'Y'], записи [a, c] у першій групі та [b] у другій.",
        "Однаковий id у двох записів дає RangeError в indexUnique. Числовий або пробільний ключ дає TypeError в обох функціях."
      ]
    }
  },
  {
    "id": "async-loop",
    "moduleId": "async",
    "title": "Event loop і керовані порції роботи",
    "summary": "Відрізняй синхронне виконання, microtasks і повернення керування середовищу.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Пояснювати порядок синхронного коду й microtasks.",
      "Розуміти, чому async не робить CPU-код паралельним.",
      "Повертати керування event loop між порціями роботи."
    ],
    "task": "Реалізуй processInBatches(items, batchSize, visit, yieldNow). Поверни проміс із масивом результатів. Для [2, 4, 6], порції 2 і visit, що подвоює число, очікуй [4, 8, 12]. Пауза потрібна лише між 4 і 6.",
    "steps": [
      "Приймай масив і функції visit та yieldNow. Для хибного типу цих аргументів відхили проміс із TypeError. Для batchSize поза додатними цілими числами очікується RangeError.",
      "Запускай visit(value, index) по черзі з індексу 0. Дочекайся кожного результату, навіть якщо обробник асинхронний.",
      "Між порціями дочекайся yieldNow(). Готовий параметр за замовчуванням у стартовому файлі дає змогу Node.js обробити інші події через setImmediate."
    ],
    "hints": [
      "Перевір межу порції через (index + 1) % batchSize.",
      "Переконайся, що після поточної позиції є ще елементи.",
      "forEach не очікує повернених async-callbacks; використовуй цикл із await."
    ],
    "criteria": [
      "Кожен visit викликається один раз для своєї позиції. Порядок результатів відповідає входу.",
      "Після останньої порції паузи немає навіть тоді, коли вона повна. Для [] очікується [] без викликів.",
      "Помилка visit або yieldNow відхиляє проміс із початковою причиною. Наступні елементи вже не обробляються."
    ],
    "mistakes": [
      "Вважати await Promise.resolve() гарантованим пропуском I/O-фази.",
      "Очікувати, що async відправить обчислення в окремий потік.",
      "Залежати від точного часу setTimeout(...,0)."
    ],
    "reviewQuestions": [
      "Коли виконуються microtasks у наведеному прикладі?",
      "Чим порціонування відрізняється від worker thread?",
      "Чому тестування ін’єктованого yield стабільніше за вимірювання мілісекунд?"
    ],
    "extensions": [
      "Створи CPU-приклад із порціонуванням і без нього та виміряй затримку незалежного HTTP-запиту; відокрем загальний час від чутливості сервера.",
      "Перенеси незалежне обчислення в worker thread і додай протокол результату, помилки та завершення worker."
    ],
    "sources": [
      {
        "title": "Node.js: event loop",
        "url": "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick"
      },
      {
        "title": "MDN: microtask guide",
        "url": "https://developer.mozilla.org/en-US/docs/Web/API/HTML_DOM_API/Microtask_guide"
      }
    ],
    "quiz": {
      "kind": "order",
      "question": "Упорядкуй вивід із прикладу лекції.",
      "items": [
        {
          "id": "a",
          "text": "A: синхронний початок"
        },
        {
          "id": "b",
          "text": "B: Promise.then"
        },
        {
          "id": "c",
          "text": "C: queueMicrotask"
        },
        {
          "id": "d",
          "text": "D: синхронне продовження"
        },
        {
          "id": "t",
          "text": "T: таймер"
        }
      ],
      "answer": [
        "a",
        "d",
        "b",
        "c",
        "t"
      ],
      "explanation": "Синхронна частина завершується перед microtasks; таймер у цьому прикладі виконається після них."
    },
    "lab": {
      "language": "js",
      "starter": "export async function processInBatches(items, batchSize, visit, yieldNow = () => new Promise(resolve => setImmediate(resolve))) {\n  throw new Error('Реалізуй послідовну обробку порціями');\n}\n",
      "solution": "export async function processInBatches(items, batchSize, visit, yieldNow = () => new Promise(resolve => setImmediate(resolve))) {\n  if (!Array.isArray(items) || typeof visit !== 'function' || typeof yieldNow !== 'function') throw new TypeError('Некоректні аргументи');\n  if (!Number.isInteger(batchSize) || batchSize < 1) throw new RangeError('Некоректна порція');\n  const results = [];\n  for (let index = 0; index < items.length; index += 1) {\n    results.push(await visit(items[index], index));\n    if ((index + 1) % batchSize === 0 && index + 1 < items.length) await yieldNow();\n  }\n  return results;\n}\n",
      "tests": "test('ordered work with yields only between batches', async () => {\n  const events=[];\n  const result=await subject.processInBatches([1,2,3,4,5],2,async(value,index)=>{events.push('v'+index); return value*2;},async()=>{events.push('yield');});\n  assert.deepEqual(result,[2,4,6,8,10]);\n  assert.deepEqual(events,['v0','v1','yield','v2','v3','yield','v4']);\n});\ntest('empty input, exact batch and invalid size', async () => {\n  const fail=()=>assert.fail('unexpected callback');\n  assert.deepEqual(await subject.processInBatches([],2,fail,fail),[]);\n  assert.deepEqual(await subject.processInBatches([1,2],2,value=>value,fail),[1,2]);\n  await assert.rejects(()=>subject.processInBatches([1],0,value=>value),RangeError);\n});\ntest('failure stops later elements', async () => {\n  const visited=[];\n  await assert.rejects(()=>subject.processInBatches([1,2,3],2,value=>{visited.push(value); if(value===2)throw new Error('bad'); return value;},async()=>{}),/bad/);\n  assert.deepEqual(visited,[1,2]);\n});\ntest('a rejected yield stops the next batch', async () => {\n  const reason=new Error('cannot yield'), visited=[];\n  await assert.rejects(() => subject.processInBatches([1,2,3],2,value=>visited.push(value),async()=>{throw reason;}),error=>error===reason);\n  assert.deepEqual(visited,[1,2]);\n  await assert.rejects(() => subject.processInBatches([],1,null),TypeError);\n});\n",
      "testCases": [
        "Записуй у масив індекси й слово 'пауза'. Для п’яти чисел із розміром порції 2 очікуй [0, 1, 'пауза', 2, 3, 'пауза', 4]. Окремо звір масив результатів.",
        "Рівно два числа за розміру порції 2 не потребують паузи. Для [] не чекай жодних викликів. Нульова порція дає RangeError.",
        "Кинь помилку в другому visit, а потім в окремому тесті у першій паузі після двох елементів. В обох випадках третій visit не повинен початися."
      ]
    }
  },
  {
    "id": "async-promises",
    "moduleId": "async",
    "title": "Promise, помилки та обмежена конкурентність",
    "summary": "Обирай послідовність або конкурентність і зберігай контракт результату.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Відрізняти послідовний запуск від конкурентного.",
      "Обирати комбінатор Promise за політикою помилок.",
      "Обмежувати активні операції, зберігаючи порядок результатів."
    ],
    "task": "Реалізуй mapLimit(items, limit, worker). Запускай незалежні worker(value, index) конкурентно в межах ліміту. Для [3, 1, 2], limit = 2 і множення на 10 проміс має повернути [30, 10, 20], навіть якщо друга операція завершилася першою.",
    "steps": [
      "Для входу, що не є масивом, або worker, що не є функцією, відхили проміс із TypeError. Ліміт має бути додатним цілим числом, інакше очікується RangeError.",
      "Організуй до Math.min(limit, items.length) виконавців зі спільним індексом. Після завершення операції вільний виконавець може одразу брати наступну позицію.",
      "Щойно виявлено помилку, припини видавати нові позиції й відхили спільний проміс із тією самою причиною. Уже розпочаті операції можуть завершитися."
    ],
    "hints": [
      "Результат записуй у results[index], а не push за часом завершення.",
      "Отримай індекс і збільш next до await worker(...).",
      "Окремий прапорець stopped дозволяє виконавцям не брати нових позицій після помилки."
    ],
    "criteria": [
      "Коли вистачає роботи й limit більший за 1, кілька асинхронних операцій мають виконуватися одночасно. Їх кількість не перевищує limit.",
      "Кожна позиція обробляється один раз, з індексом від 0. Порядок результатів відповідає входу.",
      "За limit = 1 робота йде послідовно. Порожній список дає [] без викликів worker."
    ],
    "mistakes": [
      "Використовувати Promise.all(items.map(worker)) і вважати це обмеженням.",
      "Плутати ліміт конкурентності з кількістю запитів на секунду.",
      "Очікувати автоматичного скасування від Promise.all."
    ],
    "reviewQuestions": [
      "Який порядок результатів повертає Promise.all?",
      "Що відбувається з іншими операціями після його відхилення?",
      "Чим allSettled відрізняється від catch навколо all?"
    ],
    "extensions": [
      "Додай AbortSignal і явну політику скасування вже запущених worker; протестуй припинення видачі роботи.",
      "Побудуй окремий rate limiter з ін’єктованим годинником і порівняй його поведінку з mapLimit під короткими та довгими запитами."
    ],
    "sources": [
      {
        "title": "MDN: Promise.all",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all"
      },
      {
        "title": "MDN: using promises",
        "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що гарантує Promise.all при відхиленні одного з елементів?",
      "options": [
        "Усі інші операції автоматично скасовано",
        "Спільний Promise відхиляється; інші операції можуть продовжуватися",
        "Помилки завжди перетворюються на undefined"
      ],
      "answer": 1,
      "explanation": "Комбінатор визначає результат очікування, але не має універсального механізму скасування операцій."
    },
    "lab": {
      "language": "js",
      "starter": "export async function mapLimit(items, limit, worker) {\n  throw new Error('Реалізуй обмежену конкурентність');\n}\n",
      "solution": "export async function mapLimit(items, limit, worker) {\n  if (!Array.isArray(items) || typeof worker !== 'function') throw new TypeError('Некоректні аргументи');\n  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Некоректний ліміт');\n  const results = new Array(items.length);\n  let next = 0, stopped = false;\n  async function run() {\n    while (!stopped) {\n      const index = next++;\n      if (index >= items.length) return;\n      try { results[index] = await worker(items[index], index); }\n      catch (error) { stopped = true; throw error; }\n    }\n  }\n  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));\n  return results;\n}\n",
      "tests": "test('bounded concurrency and stable output order', async () => {\n  let active=0, maxActive=0;\n  const items=Array.from({length:12},(_,i)=>i);\n  const result=await subject.mapLimit(items,3,async(value)=>{\n    active++; maxActive=Math.max(maxActive,active);\n    await Promise.resolve();\n    if(value%2===0)await Promise.resolve();\n    active--;\n    return value*10;\n  });\n  assert.deepEqual(result,items.map(value=>value*10));\n  assert.ok(maxActive<=3);\n  assert.ok(maxActive>1,'Independent work should run concurrently');\n  assert.equal(active,0);\n});\ntest('empty input, sequential limit and invalid limit', async () => {\n  assert.deepEqual(await subject.mapLimit([],2,()=>assert.fail('unexpected')),[]);\n  const order=[];\n  assert.deepEqual(await subject.mapLimit([3,2,1],1,async value=>{order.push(value); return value;}),[3,2,1]);\n  assert.deepEqual(order,[3,2,1]);\n  await assert.rejects(()=>subject.mapLimit([1],0,x=>x),RangeError);\n  await assert.rejects(()=>subject.mapLimit([1],1.5,x=>x),RangeError);\n});\ntest('original failure is propagated', async () => {\n  const reason=new Error('worker failed');\n  await assert.rejects(()=>subject.mapLimit([1,2,3],1,async value=>{if(value===2)throw reason; return value;}),error=>error===reason);\n});\ntest('a failure stops new work and the worker receives each index', async () => {\n  const reason=new Error('stop'), visited=[];\n  await assert.rejects(() => subject.mapLimit(['x','x','x'],1,async(value,index)=>{\n    visited.push(index);\n    if(index===1) throw reason;\n    return value;\n  }),error=>error===reason);\n  assert.deepEqual(visited,[0,1]);\n  await assert.rejects(() => subject.mapLimit([],2,null),TypeError);\n});\n",
      "testCases": [
        "Для трьох елементів і limit = 2 порахуй пік активних worker із паузою всередині. Очікуй 2. Перевір також значення за початковими індексами.",
        "За limit = 1 запиши порядок стартів. Для [] worker не викликається. Ліміти 0 і 1.5 дають RangeError.",
        "За limit = 1 нехай другий worker кине створену в тесті помилку. Перевір тотожність помилки та відсутність старту третього виклику."
      ]
    }
  },
  {
    "id": "async-cancellation",
    "moduleId": "async",
    "title": "Скасування, таймаути та очищення ресурсів",
    "summary": "Передавай AbortSignal до операції та відокремлюй зупинку очікування від зупинки роботи.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Розрізняти завершення очікування та реальне скасування.",
      "Об’єднувати timeout і зовнішній AbortSignal.",
      "Очищати власні ресурси через finally."
    ],
    "task": "Реалізуй runWithTimeout(operation, milliseconds, parentSignal). Передай в operation спільний AbortSignal для таймера й необов’язкового батьківського сигналу. Наприклад, await runWithTimeout(async () => 42, 1000) поверне 42. Сама операція має реагувати на скасування.",
    "steps": [
      "Для operation, що не є функцією, або заданого parentSignal іншого типу, ніж AbortSignal, відхили проміс із TypeError. Для milliseconds поза цілими 0…2147483647 очікується RangeError.",
      "Якщо батьківський сигнал уже скасовано, передай причину без запуску operation. Інакше передай операції сигнал, який реагує на перше скасування від батьківського сигналу чи таймера.",
      "При спливі часу скасуй внутрішній сигнал із причиною DOMException на ім’я TimeoutError. Поверни результат або передай оригінальну помилку операції. Прибери таймер і власні підписки після завершення."
    ],
    "hints": [
      "Створи окремий AbortController для timeout.",
      "AbortSignal.any поєднує parentSignal і сигнал таймера; перед викликом перевір throwIfAborted.",
      "Обгорни await operation(signal) у try/finally з clearTimeout."
    ],
    "criteria": [
      "Операція отримує AbortSignal. Батьківська причина зберігається і при скасуванні до старту, і під час очікування.",
      "Якщо операція після скасування відхиляє проміс із signal.reason, при спливі часу отримаєш TimeoutError. Помилки самої операції не замінюються.",
      "Успіх, скасування та звичайна помилка не лишають активного таймера."
    ],
    "mistakes": [
      "Вважати Promise.race механізмом скасування роботи.",
      "Повторно використовувати вже скасований сигнал для нової операції.",
      "Створювати таймер без очищення в finally."
    ],
    "reviewQuestions": [
      "Що саме має зробити операція, яка отримала AbortSignal?",
      "Навіщо перевіряти aborted до додавання listener?",
      "Чому finally потрібний і після успішного завершення?"
    ],
    "extensions": [
      "Реалізуй abortableDelay з очищенням timer і listener; перевір скасування до та під час очікування.",
      "Додай загальний deadline до mapLimit: припини нові задачі й передай спільний сигнал активним; перевір відсутність прихованої фонової роботи."
    ],
    "sources": [
      {
        "title": "MDN: AbortSignal",
        "url": "https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal"
      },
      {
        "title": "Node.js: AbortController",
        "url": "https://nodejs.org/api/globals.html#class-abortcontroller"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що станеться з мережевим запитом, якщо лише Promise таймера виграє Promise.race?",
      "options": [
        "Запит гарантовано зупиниться",
        "Запит може продовжити роботу",
        "Його результат перетвориться на HTTP 408"
      ],
      "answer": 1,
      "explanation": "Promise.race визначає результат очікування; скасування треба передати підтримуваній операції."
    },
    "lab": {
      "language": "js",
      "starter": "export async function runWithTimeout(operation, milliseconds, parentSignal) {\n  throw new Error('Передай сигнал і забезпеч очищення таймера');\n}\n",
      "solution": "export async function runWithTimeout(operation, milliseconds, parentSignal) {\n  if (typeof operation !== 'function') throw new TypeError('Потрібна функція');\n  if (!Number.isInteger(milliseconds) || milliseconds < 0 || milliseconds > 2147483647) throw new RangeError('Некоректний timeout');\n  if (parentSignal !== undefined && !(parentSignal instanceof AbortSignal)) throw new TypeError('Потрібен AbortSignal');\n  const controller = new AbortController();\n  const signal = parentSignal ? AbortSignal.any([parentSignal, controller.signal]) : controller.signal;\n  signal.throwIfAborted();\n  const timer = setTimeout(() => controller.abort(new DOMException('Час вичерпано', 'TimeoutError')), milliseconds);\n  try { return await operation(signal); }\n  finally { clearTimeout(timer); }\n}\n",
      "tests": "function untilAborted(signal) {\n  return new Promise((resolve,reject)=>{\n    if(signal.aborted) { reject(signal.reason); return; }\n    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});\n  });\n}\ntest('success and original error with timer cleanup', async () => {\n  assert.equal(await subject.runWithTimeout(async signal=>{assert.ok(signal instanceof AbortSignal); return 42;},10000),42);\n  const reason=new Error('ordinary failure');\n  await assert.rejects(()=>subject.runWithTimeout(async()=>{throw reason;},10000),error=>error===reason);\n});\ntest('timeout actually reaches the cooperative operation', async () => {\n  await assert.rejects(()=>subject.runWithTimeout(untilAborted,0),error=>error.name==='TimeoutError');\n});\ntest('parent cancellation before and during execution', async () => {\n  const before=new AbortController(), reason=new Error('stop');\n  before.abort(reason);\n  await assert.rejects(()=>subject.runWithTimeout(()=>assert.fail('must not start'),10000,before.signal),error=>error===reason);\n  const during=new AbortController();\n  const pending=subject.runWithTimeout(untilAborted,10000,during.signal);\n  during.abort(reason);\n  await assert.rejects(()=>pending,error=>error===reason);\n  await assert.rejects(()=>subject.runWithTimeout(async()=>1,-1),RangeError);\n  await assert.rejects(()=>subject.runWithTimeout(async()=>1,2147483648),RangeError);\n});\ntest('bad operations and signals are rejected before execution', async () => {\n  await assert.rejects(() => subject.runWithTimeout(null,10),TypeError);\n  await assert.rejects(() => subject.runWithTimeout(async()=>1,10,{}),TypeError);\n});\n",
      "testCases": [
        "Перевір швидке повернення 42 та звичайну помилку за тривалого таймера. Звір ту саму помилку за посиланням.",
        "Створи операцію, яка чекає події abort і відхиляє проміс із signal.reason. Для 0 мс перевір error.name === 'TimeoutError'.",
        "Скасуй батьківський сигнал до виклику й перевір нуль запусків. Окремо скасуй під час очікування. Для -1 і 2147483648 мс очікуй RangeError."
      ]
    }
  }
];
