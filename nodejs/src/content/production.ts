import type { Lesson } from './schema';

export const productionLessons: Lesson[] = [
  {
    "id": "nest-modules",
    "moduleId": "nest",
    "title": "Модулі, провайдери та DI",
    "summary": "Побудувати Nest-модуль із замінюваною залежністю.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Побудувати Nest-модуль із замінюваною залежністю.",
      "TestingModule повертає сервіс."
    ],
    "task": "Реалізуй PricingModule з токеном RATES і PricingService.total(currency, count). Початкові тарифи UAH = 50 і EUR = 2 мають замінюватися через overrideProvider(RATES). Приймай невід’ємну цілу кількість. Для хибної валюти додай currency у повідомлення помилки, для хибної кількості — count.",
    "steps": [
      "Токен RATES та @Inject уже є в заготовці. Додай у providers словник тарифів через useValue, зареєструй PricingService й експортуй сервіс із PricingModule.",
      "Заміни заглушку total. Перевір валюту й кількість, обчисли вартість за переданим через конструктор тарифом.",
      "Створи два тестові модулі. У другому перед compile() перевизнач RATES через overrideProvider. Після перевірок закрий обидва модулі."
    ],
    "hints": [
      "Новий Symbol(\"rates\") не збігатиметься з експортованим RATES.",
      "Отримай сервіс через moduleRef.get(PricingService), щоб перевірити, що Nest сам підставляє словник.",
      "Нуль місць дозволено. Зістав окремо наявність коду валюти, цілісність числа та знак кількості."
    ],
    "criteria": [
      "Модуль надає PricingService з початковими тарифами UAH = 50, EUR = 2.",
      "Після підміни RATES сервіс читає нову ціну без змін у total.",
      "Невідома валюта й недопустима кількість спричиняють помилки з різними повідомленнями."
    ],
    "mistakes": [
      "new у контролері обходить контейнер.",
      "Повторна реєстрація може розділити стан."
    ],
    "reviewQuestions": [
      "Чому інтерфейс не є токеном?",
      "Для чого exports?"
    ],
    "extensions": [
      "Додай асинхронний useFactory і тест його помилки.",
      "Реалізуй репозиторій тарифів за токеном і дві незалежні конфігурації."
    ],
    "sources": [
      {
        "title": "Модулі, провайдери та DI — документація",
        "url": "https://docs.nestjs.com/providers"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що дозволяє замінювати залежність?",
      "options": [
        "Глобальна змінна",
        "Токен і провайдер",
        "Новий імпорт у кожному методі"
      ],
      "answer": 1,
      "explanation": "Контейнер звʼязує стабільний токен із реалізацією."
    },
    "lab": {
      "testCases": [
        "Зі звичайними тарифами total(\"UAH\", 3) → 150, total(\"EUR\", 0) → 0.",
        "Підміни RATES на { UAH: 7 } → total(\"UAH\", 2) повертає 14.",
        "Зі звичайними тарифами total(\"USD\", 1) → помилка, що містить currency.",
        "total(\"UAH\", -1) і total(\"UAH\", 1.5) → помилка, що містить count."
      ],
      "language": "ts",
      "starter": "import 'reflect-metadata';\nimport {Inject,Injectable,Module} from '@nestjs/common';\nexport const RATES=Symbol('rates');\n@Injectable()\nexport class PricingService {\n constructor(@Inject(RATES) private rates:Record<string,number>){}\n total(currency:string,count:number){throw new Error('Implement pricing');}\n}\n@Module({providers:[],exports:[]})\nexport class PricingModule {}\n",
      "solution": "import 'reflect-metadata';\nimport {Inject,Injectable,Module} from '@nestjs/common';\nexport const RATES=Symbol('rates');\n@Injectable()\nexport class PricingService {\n constructor(@Inject(RATES) private rates:Record<string,number>){}\n total(currency:string,count:number){\n  if(!Number.isInteger(count)||count<0)throw new Error('count');\n  const rate=this.rates[currency];if(rate===undefined)throw new Error('currency');\n  return rate*count;\n }\n}\n@Module({providers:[PricingService,{provide:RATES,useValue:{UAH:50,EUR:2}}],exports:[PricingService]})\nexport class PricingModule {}\n",
      "tests": "test('real module and dependency replacement',async()=>{\n const {Test}=await import('@nestjs/testing');\n const a=await Test.createTestingModule({imports:[subject.PricingModule]}).compile();\n try{const service=a.get(subject.PricingService);\n assert.equal(service.total('UAH',3),150);assert.equal(service.total('EUR',0),0);\n assert.throws(()=>service.total('USD',1),/currency/);assert.throws(()=>service.total('UAH',-1),/count/);assert.throws(()=>service.total('UAH',1.5),/count/);\n }finally{await a.close();}\n const b=await Test.createTestingModule({imports:[subject.PricingModule]}).overrideProvider(subject.RATES).useValue({UAH:7}).compile();\n try{assert.equal(b.get(subject.PricingService).total('UAH',2),14);}finally{await b.close();}\n});",
      "dependencies": {
        "@nestjs/common": "^11.1.0",
        "@nestjs/core": "^11.1.0",
        "@nestjs/testing": "^11.1.0",
        "reflect-metadata": "^0.2.2",
        "rxjs": "^7.8.2"
      }
    }
  },
  {
    "id": "nest-validation",
    "moduleId": "nest",
    "title": "DTO, ValidationPipe та Swagger",
    "summary": "Автоматично перевіряти HTTP-вхід на рівні NestJS через class-validator і ValidationPipe.",
    "lectureMinutes": 20,
    "practiceMinutes": 50,
    "goals": [
      "Описати DTO з декораторами class-validator і class-transformer.",
      "Налаштувати глобальний ValidationPipe (whitelist, forbidNonWhitelisted, transform).",
      "Підняти справжній NestJS контролер і перевірити HTTP 201 та 400."
    ],
    "task": "Заверши створення застосунку NestJS для POST /bookings. Контролер уже приймає й повертає CreateBookingDto. Успіх → 201 і лише { slotId, seats }. Вимагай обидва поля. slotId — непорожній рядок після trim(), seats — ціле число від 1 до 5 включно. Хибні типи, пропущені або зайві поля → 400. Поверни з createValidationApp() ініціалізований застосунок без виклику listen().",
    "steps": [
      "У CreateBookingDto задай правила для slotId через @Transform, @IsString і @IsNotEmpty. Для seats поєднай @IsInt, @Min і @Max.",
      "Перевір готовий маршрут у BookingsController. Імпортуй Test із @nestjs/testing і зареєструй контролер у тестовому модулі.",
      "У createValidationApp() створи Nest-застосунок із модуля, підключи глобальний ValidationPipe і дочекайся app.init(). Перевір відповіді сервера й закрий його після тесту."
    ],
    "hints": [
      "Перед trim() перевір, чи значення рядкове. Для числа або null діагностику має сформувати валідатор.",
      "Увімкни transform, щоб контролер побачив очищене поле. Уникай автоматичного перетворення рядка \"2\" у число.",
      "whitelist відкидає невідомі поля. Разом із forbidNonWhitelisted він відхиляє весь запит."
    ],
    "criteria": [
      "Коректний POST /bookings повертає 201 з обрізаним slotId і seats.",
      "Порожній slotId, seats='2', seats=0 або seats=6 дають HTTP 400.",
      "Зайве поле admin: true відхиляється з HTTP 400."
    ],
    "mistakes": [
      "Забути forbidNonWhitelisted: true, через що клієнт не знає про відкинуті поля.",
      "Плутати DTO-валідацію форми запиту з бізнес-перевіркою вільності слоту в БД."
    ],
    "reviewQuestions": [
      "Чим відрізняються whitelist і forbidNonWhitelisted?",
      "Як @nestjs/swagger використовує ті ж DTO для автогенерації OpenAPI?"
    ],
    "extensions": [
      "Додай @ApiProperty до CreateBookingDto і змонтуй Swagger UI на /docs.",
      "Напиши глобальний AllExceptionsFilter, який стандартизує всі 400/404/500 у єдиний JSON-контракт із requestId."
    ],
    "sources": [
      {
        "title": "NestJS Validation",
        "url": "https://docs.nestjs.com/techniques/validation"
      },
      {
        "title": "NestJS OpenAPI (Swagger)",
        "url": "https://docs.nestjs.com/openapi/introduction"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Яка опція ValidationPipe повертає 400 Bad Request, якщо клієнт передав незадеклароване в DTO поле?",
      "options": [
        "transform: true",
        "forbidNonWhitelisted: true (разом із whitelist: true)",
        "disableErrorMessages: true"
      ],
      "answer": 1,
      "explanation": "Сам whitelist лише тихо вирізає зайві поля; разом із forbidNonWhitelisted запит явно відхиляється зі статусом 400."
    },
    "lab": {
      "testCases": [
        "POST /bookings з { slotId: \" morning \", seats: 2 } → 201 і { slotId: \"morning\", seats: 2 }.",
        "{ slotId: \"am\", seats: 5 } → 201. Заміни 5 по черзі на 0, 6, 1.5 і \"2\" → щоразу 400.",
        "{ slotId: \"   \", seats: 1 } та { seats: 1 } → 400.",
        "{ slotId: \"am\", seats: 1, admin: true } → 400 навіть за правильних значень двох основних полів."
      ],
      "language": "ts",
      "dependencies": {
        "@nestjs/common": "^11.1.0",
        "@nestjs/core": "^11.1.0",
        "@nestjs/platform-express": "^11.1.0",
        "@nestjs/testing": "^11.1.0",
        "class-transformer": "0.5.1",
        "class-validator": "0.15.1",
        "reflect-metadata": "^0.2.2",
        "rxjs": "^7.8.2"
      },
      "starter": "import 'reflect-metadata';\nimport { Body, Controller, INestApplication, Post, ValidationPipe } from '@nestjs/common';\nimport { Transform } from 'class-transformer';\nimport { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';\n\nexport class CreateBookingDto {\n  slotId!: string;\n  seats!: number;\n}\n\n@Controller('bookings')\nexport class BookingsController {\n  @Post()\n  create(@Body() dto: CreateBookingDto) {\n    return dto;\n  }\n}\n\nexport async function createValidationApp(): Promise<INestApplication> {\n  throw new Error('Підніми NestJS app із ValidationPipe');\n}\n",
      "solution": "import 'reflect-metadata';\nimport { Body, Controller, INestApplication, Post, ValidationPipe } from '@nestjs/common';\nimport { Transform } from 'class-transformer';\nimport { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';\n\nexport class CreateBookingDto {\n  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))\n  @IsString()\n  @IsNotEmpty()\n  slotId!: string;\n\n  @IsInt()\n  @Min(1)\n  @Max(5)\n  seats!: number;\n}\n\n@Controller('bookings')\nexport class BookingsController {\n  @Post()\n  create(@Body() dto: CreateBookingDto) {\n    return { slotId: dto.slotId, seats: dto.seats };\n  }\n}\n\nexport async function createValidationApp(): Promise<INestApplication> {\n  const { Test } = await import('@nestjs/testing');\n  const mod = await Test.createTestingModule({ controllers: [BookingsController] }).compile();\n  const app = mod.createNestApplication();\n  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));\n  await app.init();\n  return app;\n}\n",
      "tests": "test('real NestJS HTTP ValidationPipe rejects bad payloads and trims DTO', async () => {\n  const app = await subject.createValidationApp();\n  await app.listen(0, '127.0.0.1');\n  const base = await app.getUrl();\n  const post = (body: unknown) => fetch(`${base}/bookings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });\n  try {\n    const ok = await post({ slotId: ' morning ', seats: 2 });\n    assert.equal(ok.status, 201);\n    assert.deepEqual(await ok.json(), { slotId: 'morning', seats: 2 });\n    const edge = await post({ slotId: 'x', seats: 5 });\n    assert.equal(edge.status, 201);\n    for (const bad of [{}, { slotId: '   ', seats: 1 }, { slotId: 'x', seats: '2' }, { slotId: 'x', seats: 0 }, { slotId: 'x', seats: 6 }, { slotId: 'x', seats: 1.5 }, { slotId: 'x', seats: 2, admin: true }]) {\n      const res = await post(bad);\n      assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(bad)}`);\n    }\n  } finally {\n    await app.close();\n  }\n});\n"
    }
  },
  {
    "id": "nest-lifecycle",
    "moduleId": "nest",
    "title": "Життєвий цикл запиту й сервісу",
    "summary": "Розрізняти guards, pipes, interceptors, filters і коректне завершення.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Розрізняти guards, pipes, interceptors, filters і коректне завершення.",
      "Кожен close викликається раз."
    ],
    "task": "Напиши createShutdown(resources), яка повертає асинхронну функцію stop(). resources — масив об’єктів із методом close() у порядку відкриття. Закрий їх по одному у зворотному порядку без зміни входу. Після помилки продовжуй. Поверни масив самих помилок у порядку виникнення. Одночасні та наступні stop() отримують той самий масив за посиланням без повторного закриття.",
    "steps": [
      "Створи три тестові ресурси. Нехай кожен close() додає свою назву в журнал викликів.",
      "Пройди масив із кінця, чекай завершення кожного close() та збирай винятки окремо для кожного ресурсу.",
      "Збережи спільний Promise у замиканні до першого очікування. Перевір одночасний і повторний виклик stop()."
    ],
    "hints": [
      "Виклик createShutdown лише готує функцію. Закриття запускає перший stop().",
      "Promise.all запускає очікування всіх операцій разом. Усередині циклу тобі потрібно завершити попередній close() до наступного.",
      "Порівняй два результати після await через assert.strictEqual. Порівняння за вмістом пропустить зайву копію масиву."
    ],
    "criteria": [
      "Навіть за двох одночасних stop() кожен close() викликається рівно один раз.",
      "Після збою решта ресурсів закриваються. Повторний stop() повертає той самий масив помилок.",
      "Ресурси закриваються послідовно від останнього до першого, початковий масив не змінюється."
    ],
    "mistakes": [
      "Порожній catch приховує збій.",
      "Закриття БД до завершення HTTP ламає запити."
    ],
    "reviewQuestions": [
      "Чим guard відрізняється від pipe?",
      "Навіщо ідемпотентність завершення?"
    ],
    "extensions": [
      "Підключи модель до OnApplicationShutdown і перевір активний HTTP-запит.",
      "Додай граничний час і звіт про ресурси, що не завершилися."
    ],
    "sources": [
      {
        "title": "Життєвий цикл запиту й сервісу — документація",
        "url": "https://docs.nestjs.com/fundamentals/lifecycle-events"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Де перевірити роль до контролера?",
      "options": [
        "Guard",
        "Pipe",
        "JSON-серіалізатор"
      ],
      "answer": 0,
      "explanation": "Guard приймає рішення про доступ."
    },
    "lab": {
      "testCases": [
        "Порожній список → await stop() дає [].",
        "Ресурси [db, queue, http] → журнал закриття [\"http\", \"queue\", \"db\"], результат [].",
        "Якщо queue.close() кидає failure, db усе одно закривається, а масив результату містить саме failure.",
        "Два паралельні stop() і ще один після завершення → однакові посилання на результат, кожен ресурс закритий рівно один раз."
      ],
      "language": "js",
      "starter": "export function createShutdown(resources){return async()=>{throw new Error(\"Implement shutdown\");};}",
      "solution": "export function createShutdown(resources){\n let pending;\n return function stop(){\n  if(!pending)pending=(async()=>{const errors=[];\n   for(const resource of [...resources].reverse()){\n    try{await resource.close();}catch(error){errors.push(error);}\n   }return errors;\n  })();return pending;\n };\n}",
      "tests": "test('ordered resilient idempotent shutdown',async()=>{\n const calls=[];const failure=new Error('queue');\n const stop=subject.createShutdown([{close:async()=>{calls.push('db');}},{close:async()=>{calls.push('queue');throw failure;}},{close:async()=>{calls.push('http');}}]);\n const [a,b]=await Promise.all([stop(),stop()]);assert.deepEqual(calls,['http','queue','db']);assert.deepEqual(a,[failure]);assert.strictEqual(a,b);\n await stop();assert.equal(calls.length,3);assert.deepEqual(await subject.createShutdown([])(),[]);\n});"
    }
  },
  {
    "id": "security-sessions",
    "moduleId": "security",
    "title": "JWT (jose), HttpOnly cookies та відкликання",
    "summary": "Видавати й криптографічно перевіряти JWT із jti, строком життя та відкликанням.",
    "lectureMinutes": 20,
    "practiceMinutes": 45,
    "goals": [
      "Підписувати та перевіряти JWT через бібліотеку jose з фіксованим алгоритмом HS256.",
      "Перевіряти claims (sub, iss, exp) та підтримувати відкликання через jti."
    ],
    "task": "Реалізуй createTokenService({ secret, issuer, ttlSeconds, now }) через jose. Сервіс має три методи. Асинхронний issueAccessToken(userId, roles) видає { token, jti }. Асинхронний verifyAccessToken(token) повертає { userId, jti, roles } лише для дійсного токена. Синхронний revoke(jti) відкликає конкретну видачу в цьому екземплярі сервісу.",
    "steps": [
      "Вимагай secret від 32 символів і додатне безпечне ціле ttlSeconds. Підготуй байти ключа через TextEncoder. Типові значення issuer і now — \"booking-api\" та Date.now.",
      "Для непорожнього userId та масиву ролей створи унікальний jti через randomUUID(). Через SignJWT підпиши claims sub, roles, iss, jti, iat і exp алгоритмом HS256.",
      "Передай jwtVerify очікуваний issuer, допустимий алгоритм і час. Вимагай sub, exp та jti. Перевір ролі та чи не входить jti до Set відкликаних."
    ],
    "hints": [
      "now() дає мілісекунди. iat та exp у JWT вимірюються в секундах. Пересувай тестовий годинник замість очікування через setTimeout.",
      "У jwtVerify передай algorithms: [\"HS256\"] і currentDate: new Date(now()). Для sub використовуй userId.",
      "Зберігай Set у замиканні сервісу. Дві видачі одному користувачеві повинні мати різні jti. У вправі вистачить пам’яті процесу."
    ],
    "criteria": [
      "Валідний JWT перевіряється та повертає userId, jti, roles.",
      "Прострочений, підроблений, alg: none чи виданий іншим issuer токен відхиляються.",
      "Відкликаний за jti токен більше не приймається навіть до спливу exp."
    ],
    "mistakes": [
      "Декодувати Base64 payload без перевірки криптографічного підпису.",
      "Видавати довгоживучий JWT без механізму відкликання або refresh rotation."
    ],
    "reviewQuestions": [
      "Чому access JWT роблять коротким (5–15 хв), а refresh тримають у HttpOnly cookie?",
      "Як організувати відкликання JWT між кількома інстансами NestJS?"
    ],
    "extensions": [
      "Додай сервіс хешування паролів через argon2 (або scrypt) та cookie-обмін refresh токена з ротацією в PostgreSQL/Redis.",
      "Підключи helmet() та строгий CORS allowlist у Express/NestJS застосунок."
    ],
    "sources": [
      {
        "title": "jose JWT documentation",
        "url": "https://github.com/panva/jose"
      },
      {
        "title": "OWASP JSON Web Token Cheat Sheet",
        "url": "https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Чи досить декодувати JWT через atob або JSON.parse?",
      "options": [
        "Так",
        "Ні, обовʼязково перевіряти підпис, дозволений alg і claims (exp, iss)",
        "Так, якщо токен передається в Authorization: Bearer"
      ],
      "answer": 1,
      "explanation": "Декодування лише читає Base64; будь-хто може підробити payload без перевірки підпису."
    },
    "lab": {
      "testCases": [
        "Для issuer \"app\", ttlSeconds 60 і фіксованого now видай токен для \"u1\", [\"user\"]. Перевірка → { userId: \"u1\", jti: виданий jti, roles: [\"user\"] }.",
        "Від моменту видачі пересунь годинник на 59 000 мс → успіх. Додай 1 000 мс → Promise відхилено.",
        "Видай два токени \"u1\", відклич перший за jti → перевірка першого відхилена, другий лишається дійсним.",
        "Передай дійсний токен сервісу з тим самим секретом та іншим issuer → Promise відхилено. Пошкоджений або непідписаний токен теж відхиляється."
      ],
      "language": "ts",
      "dependencies": {
        "jose": "6.2.17"
      },
      "starter": "import { SignJWT, jwtVerify } from 'jose';\nimport { randomUUID } from 'node:crypto';\n\nexport type TokenClaims = { userId: string; jti: string; roles: string[] };\n\nexport function createTokenService(options: { secret: string; issuer?: string; ttlSeconds: number; now?: () => number }) {\n  throw new Error('Реалізуй JWT сервіс на jose');\n}\n",
      "solution": "import { SignJWT, jwtVerify } from 'jose';\nimport { randomUUID } from 'node:crypto';\n\nexport type TokenClaims = { userId: string; jti: string; roles: string[] };\n\nexport function createTokenService({ secret, issuer = 'booking-api', ttlSeconds, now = Date.now }: { secret: string; issuer?: string; ttlSeconds: number; now?: () => number }) {\n  if (typeof secret !== 'string' || secret.length < 32) throw new Error('weak_secret');\n  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) throw new Error('invalid_ttl');\n  const key = new TextEncoder().encode(secret);\n  const revoked = new Set<string>();\n  return {\n    async issueAccessToken(userId: string, roles: string[]): Promise<{ token: string; jti: string }> {\n      if (typeof userId !== 'string' || !userId.trim() || !Array.isArray(roles)) throw new Error('invalid_subject');\n      const jti = randomUUID();\n      const iat = Math.floor(now() / 1000);\n      const token = await new SignJWT({ roles: [...roles] })\n        .setProtectedHeader({ alg: 'HS256' })\n        .setSubject(userId)\n        .setIssuer(issuer)\n        .setJti(jti)\n        .setIssuedAt(iat)\n        .setExpirationTime(iat + ttlSeconds)\n        .sign(key);\n      return { token, jti };\n    },\n    async verifyAccessToken(token: string): Promise<TokenClaims> {\n      const { payload } = await jwtVerify(token, key, { issuer, algorithms: ['HS256'], requiredClaims: ['sub', 'exp', 'jti'], currentDate: new Date(now()) });\n      if (typeof payload.sub !== 'string' || typeof payload.jti !== 'string' || !Array.isArray(payload.roles) || revoked.has(payload.jti)) {\n        throw new Error('unauthorized');\n      }\n      return { userId: payload.sub, jti: payload.jti, roles: payload.roles.map(String) };\n    },\n    revoke(jti: string): void {\n      revoked.add(jti);\n    },\n  };\n}\n",
      "tests": "test('JWT issue, expiry, tamper rejection and jti revocation', async () => {\n  let clock = 1_700_000_000_000;\n  const secret = 'super-secret-signing-key-32-chars-min';\n  const svc = subject.createTokenService({ secret, issuer: 'app', ttlSeconds: 60, now: () => clock });\n  const issued = await svc.issueAccessToken('user-1', ['user']);\n  const verified = await svc.verifyAccessToken(issued.token);\n  assert.deepEqual(verified, { userId: 'user-1', jti: issued.jti, roles: ['user'] });\n  const tampered = issued.token.slice(0, -4) + 'AAAA';\n  await assert.rejects(() => svc.verifyAccessToken(tampered));\n  const unsignedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');\n  const forgedPayload = Buffer.from(JSON.stringify({ sub: 'admin', iss: 'app', roles: ['admin'], jti: '1', exp: 1_700_000_999 })).toString('base64url');\n  await assert.rejects(() => svc.verifyAccessToken(`${unsignedHeader}.${forgedPayload}.`));\n  clock += 60_000;\n  await assert.rejects(() => svc.verifyAccessToken(issued.token));\n  const fresh = await svc.issueAccessToken('user-2', ['admin']);\n  svc.revoke(fresh.jti);\n  await assert.rejects(() => svc.verifyAccessToken(fresh.token));\n});\n"
    }
  },
  {
    "id": "security-authorization",
    "moduleId": "security",
    "title": "Ролі, власники та tenant",
    "summary": "Застосовувати правила до кожного ресурсу й забороняти невідомі дії.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Відокремлювати перевірену ідентичність від дозволу на конкретну дію.",
      "Застосовувати правила ролі, власника й tenant до кожного ресурсу.",
      "Забороняти невідомі дії та неповні дані за замовчуванням."
    ],
    "task": "Напиши canAccess(actor, document, action), яка завжди повертає boolean. actor має { id, tenantId, roles }, документ — { ownerId, tenantId }. Лише в одній організації власник та editor можуть виконувати read і update, а admin ще й delete. У решті випадків, зокрема за невідомої дії, відсутніх об’єктів, порожнього id або tenantId користувача чи поля roles іншого типу, ніж масив, поверни false.",
    "steps": [
      "Задай документ і двох користувачів однієї організації. Визнач власника за збігом actor.id із document.ownerId.",
      "Перевір наявність даних, збіг tenantId і належність дії до read, update, delete.",
      "Застосуй правила ролей і власника. Змінюй у тестах по одному полю, щоб розрізнити причини відмови."
    ],
    "hints": [
      "Масив roles: [] допустимий для власника. Значення null не є масивом.",
      "Роль admin діє лише для тієї самої організації та відомих дій.",
      "Передавай документ із перевіреного сховища. У реальному маршруті клієнт не повинен визначати свого ownerId."
    ],
    "criteria": [
      "За різних tenantId навіть admin не має доступу до документа.",
      "У своїй організації власник та editor можуть читати й редагувати. Видалення доступне лише admin.",
      "Невідома дія чи відсутність потрібних даних дає false."
    ],
    "mistakes": [
      "Роль не замінює перевірку ресурсу.",
      "Одного контролера недостатньо для всіх шляхів виклику."
    ],
    "reviewQuestions": [
      "Чому guard не замінює перевірку власника?",
      "Коли доречний 404?"
    ],
    "extensions": [
      "Інтегруй policy у два маршрути й batch-операцію.",
      "Додай аудит відмов без витоку сесії чи контенту."
    ],
    "sources": [
      {
        "title": "Ролі, власники та tenant — документація",
        "url": "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Editor tenant A знає ID документа B.",
      "options": [
        "Дозволити",
        "Відмовити через tenant",
        "Дозволити GET"
      ],
      "answer": 1,
      "explanation": "Межа організації незалежна від ролі."
    },
    "lab": {
      "testCases": [
        "Документ { ownerId: \"a\", tenantId: \"one\" }. Для { id: \"a\", tenantId: \"one\", roles: [] } → read і update дозволені, delete заборонено.",
        "Для того самого документа користувач \"b\" із \"one\" без ролей → read дає false. Додай роль \"editor\" → update дає true.",
        "Для документа з \"one\" роль \"admin\" у \"one\" дозволяє delete. Зміни організацію користувача на \"two\" → навіть read дає false.",
        "Для admin у своєму tenant дія \"publish\" → false. Для read окремо перевір null замість actor, порожній id і roles: null → false."
      ],
      "language": "js",
      "starter": "export function canAccess(actor,document,action){return true;}",
      "solution": "export function canAccess(actor,document,action){\n if(!actor||!document||typeof actor.id!=='string'||!actor.id||typeof actor.tenantId!=='string'||!actor.tenantId||actor.tenantId!==document.tenantId||!Array.isArray(actor.roles))return false;\n if(!['read','update','delete'].includes(action))return false;\n if(actor.roles.includes('admin'))return true;if(action==='delete')return false;\n return actor.roles.includes('editor')||document.ownerId===actor.id;\n}",
      "tests": "test('ownership and tenant isolation',()=>{\n const d={ownerId:'a',tenantId:'one'},a={id:'a',tenantId:'one',roles:[]},b={id:'b',tenantId:'one',roles:[]};\n assert.equal(subject.canAccess(a,d,'read'),true);assert.equal(subject.canAccess(a,d,'update'),true);assert.equal(subject.canAccess(a,d,'delete'),false);\n assert.equal(subject.canAccess(b,d,'read'),false);assert.equal(subject.canAccess({...b,roles:['editor']},d,'update'),true);assert.equal(subject.canAccess({...b,roles:['admin']},d,'delete'),true);\n assert.equal(subject.canAccess({...b,tenantId:'two',roles:['admin']},d,'read'),false);\n assert.equal(subject.canAccess(a,d,'publish'),false);assert.equal(subject.canAccess(null,d,'read'),false);assert.equal(subject.canAccess(a,null,'read'),false);\n});\ntest('unknown actions and incomplete actor fail closed',()=>{\n const document={ownerId:'a',tenantId:'one'}, admin={id:'a',tenantId:'one',roles:['admin']};\n for(const action of ['publish','',null]) assert.equal(subject.canAccess(admin,document,action),false);\n assert.equal(subject.canAccess({...admin,tenantId:'two'},document,'delete'),false);\n assert.equal(subject.canAccess({...admin,roles:null},document,'read'),false);\n assert.equal(subject.canAccess({...admin,id:''},document,'read'),false);\n});"
    }
  },
  {
    "id": "testing-unit",
    "moduleId": "testing",
    "title": "Unit-тести та детерміновані сценарії",
    "summary": "Перевіряти бізнес-поведінку, межі й відмови незалежно від зовнішніх ресурсів.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Перевіряти бізнес-поведінку, межі й відмови незалежно від зовнішніх ресурсів.",
      "Тести перевіряють результат, а не приватні виклики."
    ],
    "task": "Виправ quote(lines, discountPercent) і додай власний тест на порожній кошик. Позиція містить { price, quantity }. Ціна — невід’ємне безпечне ціле в копійках, кількість — додатне безпечне ціле, знижка — цілий відсоток від 0 до 100. Поверни { subtotal, discount, total } у копійках. Застосуй Math.round один раз до знижки за весь кошик. Хибні аргументи або небезпечна сума → помилка invalid_quote. Залиш вхід незмінним.",
    "steps": [
      "До виправлення напиши тест, у якому знижка в копійках відрізняється від числа відсотків. Переконайся, що стартовий код помиляється.",
      "Додай перевірку масиву, його позицій, відсотка та проміжної суми. Обчисли вартість усіх позицій, розмір знижки й залишок до сплати.",
      "Перевір порожній кошик, крайні значення відсотка, округлення і незмінність початкового списку."
    ],
    "hints": [
      "Перевір цілі копійки через Number.isSafeInteger.",
      "100% знижка дає нуль.",
      "Округлення кожного рядка змінює контракт."
    ],
    "criteria": [
      "Усі три суми збігаються із розрахунком за кошиком і тест на порожній масив повертає три нулі.",
      "Від’ємні ціни, дробові кількості, невалідні знижки та переповнення дають invalid_quote.",
      "Після виклику початкові елементи й порядок позицій не змінилися."
    ],
    "mistakes": [
      "Тест без await може завершитися до помилки.",
      "Перевірка тільки одного щасливого прикладу пропускає межі."
    ],
    "reviewQuestions": [
      "Що робить тест детермінованим?",
      "Коли mock корисний, а коли приховує проблему?"
    ],
    "extensions": [
      "Перенеси сценарії в Jest test.each та додай перевірку async rejects.",
      "Додай property-перевірки: total не відʼємний, total+discount=subtotal, вхід не змінюється."
    ],
    "sources": [
      {
        "title": "Unit-тести та детерміновані сценарії — документація",
        "url": "https://jestjs.io/docs/getting-started"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що краще перевіряє unit-тест?",
      "options": [
        "Назву приватного методу",
        "Спостережуваний результат і контракт",
        "Кількість рядків функції"
      ],
      "answer": 1,
      "explanation": "Рефакторинг може змінити реалізацію без зміни поведінки."
    },
    "lab": {
      "testCases": [
        "quote([{ price: 101, quantity: 3 }, { price: 200, quantity: 1 }], 10) → { subtotal: 503, discount: 50, total: 453 }.",
        "Дві позиції по 1 копійці з кількістю 1 та знижкою 50 % → { subtotal: 2, discount: 1, total: 1 }.",
        "quote([], 0) → { subtotal: 0, discount: 0, total: 0 }. Для будь-якого коректного кошика за 100 % total дорівнює 0.",
        "Окремо передай quantity: 0, discountPercent: 101 та ціну Number.MAX_SAFE_INTEGER із кількістю 2 → щоразу помилка invalid_quote."
      ],
      "language": "js",
      "starter": "export function quote(lines,discountPercent){\n const subtotal=lines.reduce((sum,line)=>sum+line.price*line.quantity,0);\n return {subtotal,discount:discountPercent,total:subtotal-discountPercent};\n}",
      "solution": "export function quote(lines,discountPercent){\n if(!Array.isArray(lines)||!Number.isInteger(discountPercent)||discountPercent<0||discountPercent>100)throw new Error('invalid_quote');\n let subtotal=0;\n for(const line of lines){\n  if(!line||!Number.isSafeInteger(line.price)||line.price<0||!Number.isSafeInteger(line.quantity)||line.quantity<=0)throw new Error('invalid_quote');\n  const next=subtotal+line.price*line.quantity;if(!Number.isSafeInteger(next))throw new Error('invalid_quote');subtotal=next;\n }\n const discount=Math.round(subtotal*discountPercent/100);\n return {subtotal,discount,total:subtotal-discount};\n}",
      "tests": "test('quote behavior, rounding and bad input',()=>{\n const lines=[{price:101,quantity:3},{price:200,quantity:1}];\n assert.deepEqual(subject.quote(lines,10),{subtotal:503,discount:50,total:453});\n assert.deepEqual(subject.quote([],0),{subtotal:0,discount:0,total:0});assert.equal(subject.quote(lines,100).total,0);\n assert.deepEqual(lines,[{price:101,quantity:3},{price:200,quantity:1}]);\n for(const bad of [-1,101,1.5,NaN])assert.throws(()=>subject.quote(lines,bad),/invalid_quote/);\n for(const bad of [{price:-1,quantity:1},{price:1,quantity:0},{price:1,quantity:1.2},{price:Number.MAX_SAFE_INTEGER,quantity:2}])assert.throws(()=>subject.quote([bad],0),/invalid_quote/);\n});"
    }
  },
  {
    "id": "testing-integration",
    "moduleId": "testing",
    "title": "Інтеграційні та контрактні перевірки",
    "summary": "Перевірити справжній HTTP-ланцюжок із контрольованим репозиторієм.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Перевірити справжній HTTP-ланцюжок із контрольованим репозиторієм.",
      "Запит проходить реальний Express routing і JSON serialization."
    ],
    "task": "Заверши createApp(repository). Поверни Express-застосунок без listen(). GET /items/:id допускає від 1 до 36 малих латинських літер, цифр або дефісів. Хибний id → 400 { error: \"invalid_id\" } без пошуку. await repository.find(id) повертає запис → 200 і лише { id, name }, null → 404 { error: \"not_found\" }. Помилка сховища → 500 { error: \"internal_error\" }.",
    "steps": [
      "Створи маршрут у застосунку та перевір req.params.id перед викликом repository.find(id).",
      "Для знайденого запису сформуй відповідь з дозволених полів. Оброби окремо null і відхилений Promise.",
      "Передай застосунок у Supertest. Перевір статус, JSON і кількість звернень до тестового сховища."
    ],
    "hints": [
      "Supertest працює з Express app.",
      "Не повертай повідомлення помилки бази клієнтові.",
      "Валідація має відбутися до виклику репозиторію."
    ],
    "criteria": [
      "HTTP-запит до GET /items/book-7 повертає 200 і JSON лише з id та name, якщо товар знайдено.",
      "Хибний id дає 400 без виклику find. Якщо find повертає null, клієнт отримує 404.",
      "Виняток сховища дає 500 та internal_error без внутрішніх подробиць."
    ],
    "mistakes": [
      "Mock самого контролера обходить те, що потрібно перевірити.",
      "Незакритий сервер або connection pool залишає runner активним."
    ],
    "reviewQuestions": [
      "Яку межу перевіряє цей тест?",
      "Що ще має перевірити контракт із реальною PostgreSQL?"
    ],
    "extensions": [
      "Підключи PostgreSQL через Testcontainers і перевір міграції, readiness, rollback та release.",
      "Збережи OpenAPI-контракт і додай перевірку, що всі відповіді маршруту йому відповідають."
    ],
    "sources": [
      {
        "title": "Інтеграційні та контрактні перевірки — документація",
        "url": "https://testcontainers.com/guides/getting-started-with-testcontainers-for-nodejs/"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Чи доводить тест із Map, що SQL-запит правильний?",
      "options": [
        "Так",
        "Ні, потрібен тест реального DB adapter",
        "Лише якщо є Supertest"
      ],
      "answer": 1,
      "explanation": "HTTP-тест із fake repository не виконує SQL."
    },
    "lab": {
      "testCases": [
        "GET /items/book-7, find повертає { id: \"book-7\", name: \"Book\", cost: 42 } → 200 і { id: \"book-7\", name: \"Book\" }.",
        "GET /items/BOOK або id із 37 літер → 400 { error: \"invalid_id\" }, find жодного разу не викликано.",
        "GET /items/missing, find повертає null → 404 { error: \"not_found\" }.",
        "GET /items/broken, find кидає виняток → 500 { error: \"internal_error\" } без тексту винятку."
      ],
      "language": "js",
      "starter": "import express from 'express';\nexport function createApp(repository){return express();}",
      "solution": "import express from 'express';\nexport function createApp(repository){\n const app=express();\n app.get('/items/:id',async(req,res)=>{\n  if(!/^[a-z0-9-]{1,36}$/.test(req.params.id)){res.status(400).json({error:'invalid_id'});return;}\n  try{const item=await repository.find(req.params.id);\n   if(!item){res.status(404).json({error:'not_found'});return;}\n   res.json({id:item.id,name:item.name});\n  }catch{res.status(500).json({error:'internal_error'});}\n });\n return app;\n}",
      "tests": "test('HTTP contract with controlled repository',async()=>{\n const request=(await import('supertest')).default;let calls=0;\n const app=subject.createApp({async find(id){calls++;if(id==='broken')throw new Error('password=secret');return id==='one'?{id,name:'Book',internalSecret:'hidden'}:null;}});\n assert.deepEqual((await request(app).get('/items/one').expect(200)).body,{id:'one',name:'Book'});\n assert.deepEqual((await request(app).get('/items/missing').expect(404)).body,{error:'not_found'});\n const before=calls;assert.deepEqual((await request(app).get('/items/INVALID').expect(400)).body,{error:'invalid_id'});assert.equal(calls,before);\n assert.deepEqual((await request(app).get('/items/broken').expect(500)).body,{error:'internal_error'});\n});",
      "dependencies": {
        "express": "^5.1.0",
        "supertest": "^7.1.0"
      },
      "instructions": "Для основної вправи потрібні Express, Supertest і тестовий об’єкт з асинхронним методом find(id). Реальна база й Docker потрібні лише для додаткового тесту адаптера через Testcontainers. Для розширення запусти PostgreSqlContainer, дочекайся start(), застосуй міграцію, виконай перевірку і звільни пул та контейнер у finally."
    }
  },
  {
    "id": "reliability-cache",
    "moduleId": "reliability",
    "title": "Кешування, TTL та інвалідація",
    "summary": "Реалізувати cache-aside з контрольованою свіжістю й захистом від одночасних промахів.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Реалізувати cache-aside з контрольованою свіжістю й захистом від одночасних промахів.",
      "Повторні читання до TTL не звертаються до load."
    ],
    "task": "Напиши createCache({ load, now, ttlMs }), що повертає { get, invalidate }. get(key) повертає Promise зі значенням load(key), зокрема null. now() дає мілісекунди, за замовчуванням Date.now. TTL відлічуй від успішного завантаження. На межі TTL запис уже застарів. Одночасні читання одного ключа ділять одне завантаження. Помилки не кешуй. Після invalidate(key) нове читання не повинно чекати старого запиту чи використовувати його результат.",
    "steps": [
      "Перевір, що ttlMs — додатне скінченне число, інакше кинь помилку ttl. Розділи сховища готових значень та активних Promise за ключами.",
      "Для get спершу перевір свіжість, потім наявність активного завантаження. Додай у кеш тільки успішний результат.",
      "Для invalidate прибери обидва записи цього ключа й познач зміну покоління. Перевір випадок, коли старе завантаження завершується останнім."
    ],
    "hints": [
      "Зберігай null усередині запису зі строком дії. Перевірка самого значення на істинність помилково спричинить повторне завантаження.",
      "Перед записом порівняй номер покоління на старті з поточним для цього ключа.",
      "У finally прибирай активний Promise тільки тоді, коли збережене посилання досі належить цьому запиту."
    ],
    "criteria": [
      "Повторні читання до TTL не звертаються до load.",
      "Два одночасні запити за одним відсутнім ключем викликають load лише раз.",
      "Помилка дозволяє повторити запит. Після invalidate попереднє завантаження не перезаписує нове значення."
    ],
    "mistakes": [
      "TTL не гарантує актуальність після запису в БД.",
      "Ключ без tenant може змішати дані різних користувачів."
    ],
    "reviewQuestions": [
      "Хто є джерелом істини?",
      "Що стається при invalidate під час load?"
    ],
    "extensions": [
      "Перенеси cache-aside в Redis із tenant-aware keys та метриками hit/miss.",
      "Відтвори cache stampede між двома інстансами та порівняй stale-while-revalidate з розподіленою координацією."
    ],
    "sources": [
      {
        "title": "Кешування, TTL та інвалідація — документація",
        "url": "https://redis.io/docs/latest/develop/use-cases/cache-aside/nodejs/"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що гарантує TTL?",
      "options": [
        "Значення завжди найновіше",
        "Верхню межу строку використання запису без повторного завантаження",
        "Відсутність одночасних miss"
      ],
      "answer": 1,
      "explanation": "Запис у джерелі може змінитися раніше за TTL."
    },
    "lab": {
      "testCases": [
        "ttlMs = 10, перше завантаження \"x\" завершилося при now() = 0. Повтор при 9 → старе значення, при 10 → новий виклик load(\"x\").",
        "Два паралельні get(\"x\"), load повертає null → обидва отримують null. Повтор до завершення TTL → досі один виклик load.",
        "Перше load(\"x\") кидає Error(\"down\"), наступне повертає 7 → перший get відхилений, другий дає 7.",
        "Перший get ще чекає. Виклич invalidate(\"x\"), почни другий get. Другий отримує \"new\", потім перший — \"old\". Наступний get до спливу TTL → \"new\" без третього load."
      ],
      "language": "js",
      "starter": "export function createCache(options){throw new Error(\"Implement cache\");}",
      "solution": "export function createCache({load,now=Date.now,ttlMs}){\n if(!Number.isFinite(ttlMs)||ttlMs<=0)throw new Error('ttl');\n const cache=new Map(),pending=new Map(),versions=new Map();\n return {\n  get(key){\n   const hit=cache.get(key);if(hit&&now()<hit.expiresAt)return Promise.resolve(hit.value);\n   if(pending.has(key))return pending.get(key);\n   const version=versions.get(key)||0;\n   const promise=Promise.resolve().then(()=>load(key)).then(value=>{\n    if((versions.get(key)||0)===version)cache.set(key,{value,expiresAt:now()+ttlMs});return value;\n   }).finally(()=>{if(pending.get(key)===promise)pending.delete(key);});\n   pending.set(key,promise);return promise;\n  },\n  invalidate(key){versions.set(key,(versions.get(key)||0)+1);cache.delete(key);pending.delete(key);}\n };\n}",
      "tests": "test('TTL, single-flight, null and failure',async()=>{\n let now=0,calls=0;const cache=subject.createCache({now:()=>now,ttlMs:10,load:async key=>{calls++;return key==='missing'?null:calls;}});\n assert.deepEqual(await Promise.all([cache.get('x'),cache.get('x')]),[1,1]);assert.equal(calls,1);\n now=9;assert.equal(await cache.get('x'),1);now=10;assert.equal(await cache.get('x'),2);\n await cache.get('missing');await cache.get('missing');assert.equal(calls,3);\n let attempts=0;const flaky=subject.createCache({ttlMs:10,load:async()=>{if(++attempts===1)throw new Error('down');return 7;}});\n await assert.rejects(()=>flaky.get('x'),/down/);assert.equal(await flaky.get('x'),7);\n});\ntest('invalidation fences an old in-flight fill',async()=>{\n let release;let calls=0;const cache=subject.createCache({ttlMs:100,load:()=>{calls++;return calls===1?new Promise(resolve=>{release=resolve;}):Promise.resolve('new');}});\n const old=cache.get('x');await Promise.resolve();cache.invalidate('x');\n assert.equal(await cache.get('x'),'new');release('old');assert.equal(await old,'old');assert.equal(await cache.get('x'),'new');assert.equal(calls,2);\n});"
    }
  },
  {
    "id": "reliability-jobs",
    "moduleId": "reliability",
    "title": "Черги, повтори та ідемпотентність",
    "summary": "Захистити бізнес-ефект від повторної доставки й зрозуміти межі однопроцесної моделі.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Захистити бізнес-ефект від повторної доставки й зрозуміти межі однопроцесної моделі.",
      "Duplicate delivery повертає перший результат."
    ],
    "task": "Реалізуй createJobProcessor(effect). Поверни функцію process(job), що дає Promise з результатом effect(job). Вимагай непорожні рядки id та accountId і додатне безпечне ціле amount. Хибні дані → invalid_job. Серіалізуй виклики в межах одного процесу. Після успіху для повтору з тими самими id, accountId та amount поверни збережений результат. Зміна accountId чи amount для вже виконаного id → conflict. Після збою effect дозволь повторну спробу.",
    "steps": [
      "Створи чергу та сховище результатів на рівні одного виклику createJobProcessor. До effect перевір усі поля роботи.",
      "У черзі звір дані роботи із записом за id. Розрізни точний повтор, конфлікт та нову роботу.",
      "Після успіху збережи дані й результат. Поверни помилку викликачу у разі збою та перевір, що черга приймає наступну роботу."
    ],
    "hints": [
      "Для порівняння даних достатньо пари accountId і amount у стабільному порядку.",
      "Збережи запис про результат тільки після await effect(job). Раніше збережений запис приховає збій.",
      "Окремо тримай Promise, який повертаєш клієнту, і внутрішній хвіст черги. Оброби відхилення хвоста перед новою роботою."
    ],
    "criteria": [
      "Точний повтор завдання повертає попередній результат без нового виклику effect.",
      "Той самий id з іншим accountId або amount після успіху дає conflict.",
      "Тимчасова помилка дозволяє наступну спробу."
    ],
    "mistakes": [
      "In-memory Map зникає після crash.",
      "attempts:3 означає три виконання загалом, а не три повтори після першого."
    ],
    "reviewQuestions": [
      "Чому acknowledgment не гарантує рівно один ефект?",
      "Що змінити, якщо effect успішний, але receipt не записався?"
    ],
    "extensions": [
      "Перенеси effect і receipt в одну PostgreSQL-транзакцію з UNIQUE(job_id).",
      "Підключи BullMQ, відтвори crash після commit до acknowledgment і доведи відсутність подвійного списання."
    ],
    "sources": [
      {
        "title": "Черги, повтори та ідемпотентність — документація",
        "url": "https://docs.bullmq.io/patterns/idempotent-jobs"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Worker зробив commit і впав до acknowledgment. Що можливе?",
      "options": [
        "Повторна доставка тієї ж роботи",
        "Черга автоматично відкочує БД",
        "Повтор неможливий"
      ],
      "answer": 0,
      "explanation": "Потрібна ідемпотентна бізнес-операція з durable deduplication."
    },
    "lab": {
      "testCases": [
        "Три паралельні виклики для { id: \"j1\", accountId: \"a\", amount: 10 } → один виклик effect, три однакові результати.",
        "Після успіху \"j1\" зміни тільки amount на 20 або тільки accountId на \"b\" → conflict без нового effect.",
        "amount: 0 або порожній id → invalid_job без виклику effect.",
        "effect спочатку кидає Error(\"temporary\"), потім повертає \"ok\". Три послідовні виклики того самого завдання → відмова, \"ok\", \"ok\". Спроб effect лише дві."
      ],
      "language": "js",
      "starter": "export function createJobProcessor(effect){throw new Error(\"Implement jobs\");}",
      "solution": "export function createJobProcessor(effect){\n const receipts=new Map();let tail=Promise.resolve();\n return function process(job){\n  const result=tail.then(async()=>{\n   if(!job||typeof job.id!=='string'||!job.id||typeof job.accountId!=='string'||!job.accountId||!Number.isSafeInteger(job.amount)||job.amount<=0)throw new Error('invalid_job');\n   const fingerprint=JSON.stringify([job.accountId,job.amount]);const previous=receipts.get(job.id);\n   if(previous){if(previous.fingerprint!==fingerprint)throw new Error('conflict');return previous.value;}\n   const value=await effect({...job});receipts.set(job.id,{fingerprint,value});return value;\n  });tail=result.catch(()=>{});return result;\n };\n}",
      "tests": "test('duplicate delivery, conflict and retry',async()=>{\n let effects=0;const process=subject.createJobProcessor(async job=>{effects++;return {accountId:job.accountId,amount:job.amount};});\n const job={id:'j1',accountId:'a',amount:10};const result=await Promise.all([process(job),process(job),process(job)]);\n assert.equal(effects,1);assert.deepEqual(result[0],result[1]);await assert.rejects(()=>process({...job,amount:20}),/conflict/);\n await assert.rejects(()=>process({...job,id:'bad',amount:0}),/invalid_job/);\n let attempts=0;const flaky=subject.createJobProcessor(async()=>{if(++attempts===1)throw new Error('temporary');return 'ok';});\n await assert.rejects(()=>flaky(job),/temporary/);assert.equal(await flaky(job),'ok');assert.equal(await flaky(job),'ok');assert.equal(attempts,2);\n});",
      "instructions": "Використай Map у пам’яті одного процесу. Під час перезапуску записи зникнуть, а збій після зовнішньої дії до запису її результату лишається можливим. Додаткова вправа з Redis є окремим розширенням. Для локального тесту запусти docker run --rm --name recall-jobs-redis -p 127.0.0.1:6379:6379 redis:7-alpine. У другому терміналі виконай docker exec recall-jobs-redis redis-cli ping, очікуй PONG. Після тесту виконай docker stop recall-jobs-redis."
    }
  },
  {
    "id": "operations-containers",
    "moduleId": "operations",
    "title": "Linux, Docker та конфігурація",
    "summary": "Запускати відтворюваний процес із явною конфігурацією й health check.",
    "lectureMinutes": 15,
    "practiceMinutes": 45,
    "goals": [
      "Запускати відтворюваний процес із явною конфігурацією й health check.",
      "Невалідна конфігурація завершує запуск явно."
    ],
    "task": "Виправ readConfig(env). За відсутніх значень або undefined використай PORT = \"3000\" і NODE_ENV = \"development\". Явний PORT — рядок лише з десяткових цифр, значення від 1 до 65535. NODE_ENV допускає development, test, production. Поверни { port, environment }, де port є числом. Для хибного значення кинь помилку invalid_config. Після тесту функції збери образ із наданого Dockerfile і перевір /healthz.",
    "steps": [
      "Застосуй типові значення лише для undefined. Перевір тип і формат кожного переданого параметра.",
      "Перетвори допустимий рядок порту в число, перевір межі. Запусти локальні тести.",
      "З каталогу вправи збери образ, запусти контейнер і звір відповідь /healthz та стан healthy. Після перевірки зупини контейнер."
    ],
    "hints": [
      "Number(\"\") дає 0, тому перевір формат.",
      "Контейнер слухає 0.0.0.0, не лише loopback.",
      "EXPOSE не публікує порт на host."
    ],
    "criteria": [
      "Хибні PORT або NODE_ENV спричиняють помилку invalid_config.",
      "Без параметрів отримуємо порт 3000 і режим development. Порти 1 і 65535 допустимі.",
      "GET /healthz на порту 8080 повертає 200, а Docker показує статус healthy."
    ],
    "mistakes": [
      "ENV із секретом у Dockerfile залишає його в образі.",
      "Контейнер не є віртуальною машиною з окремим ядром."
    ],
    "reviewQuestions": [
      "Чим image відрізняється від container?",
      "Що означає health check, а що readiness?"
    ],
    "extensions": [
      "Додай PostgreSQL у Compose з pg_isready, volume і явними startup retries клієнта.",
      "Перенеси реальний TS-сервіс у multi-stage build із npm ci, runtime-only залежностями та graceful shutdown."
    ],
    "sources": [
      {
        "title": "Linux, Docker та конфігурація — документація",
        "url": "https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/"
      }
    ],
    "quiz": {
      "kind": "choice",
      "question": "Що робить EXPOSE 3000?",
      "options": [
        "Публікує порт на host",
        "Документує порт образу",
        "Відкриває firewall"
      ],
      "answer": 1,
      "explanation": "Для host mapping потрібен -p або ports у Compose."
    },
    "lab": {
      "testCases": [
        "readConfig({}) → { port: 3000, environment: \"development\" }.",
        "{ PORT: \"65535\", NODE_ENV: \"production\" } → { port: 65535, environment: \"production\" }. Значення \"1\" теж допустиме.",
        "Окремі значення PORT \"0\", \"65536\", \"1e3\", \" 3000 \", \"\", null, 3000 або NODE_ENV \"prod\" → помилка invalid_config.",
        "У запущеному контейнері GET http://127.0.0.1:8080/healthz → 200 і { status: \"ok\" }."
      ],
      "language": "js",
      "starter": "export function readConfig(env){return {port:Number(env.PORT),environment:env.NODE_ENV};}",
      "solution": "export function readConfig(env){\n const raw=env.PORT===undefined?'3000':env.PORT;\n const environment=env.NODE_ENV===undefined?'development':env.NODE_ENV;\n if(typeof raw!=='string'||!/^\\d+$/.test(raw)||!['development','test','production'].includes(environment))throw new Error('invalid_config');\n const port=Number(raw);if(!Number.isInteger(port)||port<1||port>65535)throw new Error('invalid_config');\n return {port,environment};\n}",
      "tests": "test('configuration defaults and boundaries',()=>{\n assert.deepEqual(subject.readConfig({}),{port:3000,environment:'development'});\n assert.deepEqual(subject.readConfig({PORT:'65535',NODE_ENV:'production'}),{port:65535,environment:'production'});\n assert.equal(subject.readConfig({PORT:'1'}).port,1);\n for(const PORT of ['','0','65536','3.5','1e3',' 3000 ',null])assert.throws(()=>subject.readConfig({PORT}),/invalid_config/);\n assert.throws(()=>subject.readConfig({NODE_ENV:'prod'}),/invalid_config/);\n});",
      "files": {
        "Dockerfile": "FROM node:24-alpine\nWORKDIR /app\nCOPY package.json exercise.js server.js ./\nENV NODE_ENV=production\nEXPOSE 3000\nUSER node\nHEALTHCHECK --interval=10s --timeout=3s CMD node -e \"fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"\nCMD [\"node\",\"server.js\"]\n",
        "docker-compose.yml": "services:\n  api:\n    build: .\n    ports:\n      - \"3000:3000\"\n    environment:\n      PORT: \"3000\"\n      NODE_ENV: production\n      DATABASE_URL: postgres://app:secret@postgres:5432/app\n      REDIS_URL: redis://redis:6379\n    depends_on:\n      postgres:\n        condition: service_healthy\n      redis:\n        condition: service_healthy\n  postgres:\n    image: postgres:17-alpine\n    environment:\n      POSTGRES_USER: app\n      POSTGRES_PASSWORD: secret\n      POSTGRES_DB: app\n    volumes:\n      - pg_data:/var/lib/postgresql/data\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U app -d app\"]\n      interval: 5s\n      timeout: 3s\n      retries: 5\n  redis:\n    image: redis:7-alpine\n    healthcheck:\n      test: [\"CMD\", \"redis-cli\", \"ping\"]\n      interval: 5s\n      timeout: 3s\n      retries: 5\nvolumes:\n  pg_data:\n",
        ".github/workflows/ci.yml": "name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\njobs:\n  verify:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 24\n          cache: npm\n      - run: npm ci\n      - run: npm test\n      - run: docker build -t app-ci .\n",
        "server.js": "import { createServer } from 'node:http';\nimport { randomUUID } from 'node:crypto';\nimport { readConfig } from './exercise.js';\nconst config = readConfig(process.env);\nconst server = createServer((req, res) => {\n  const requestId = req.headers['x-request-id'] || randomUUID();\n  res.setHeader('content-type', 'application/json');\n  res.setHeader('x-request-id', String(requestId));\n  if (req.url === '/healthz') {\n    res.end(JSON.stringify({ status: 'ok' }));\n  } else {\n    res.statusCode = 404;\n    res.end(JSON.stringify({ error: 'not_found' }));\n  }\n  console.log(JSON.stringify({ level: 'info', ts: new Date().toISOString(), requestId, method: req.method, url: req.url, status: res.statusCode }));\n});\nserver.listen(config.port, '0.0.0.0');\nprocess.on('SIGTERM', () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 10000).unref(); });\n",
        ".dockerignore": "node_modules\n.git\n*.log\n"
      },
      "instructions": "Docker потрібен для контейнерної частини. Після npm test у каталозі з Dockerfile виконай docker build -t backend-config-lab . і docker run --rm --name backend-config-lab -p 127.0.0.1:8080:3000 backend-config-lab. У другому терміналі виконай curl -i http://127.0.0.1:8080/healthz. Перший HEALTHCHECK запускається через 10 с. Перевір стан командою docker inspect --format \"{{.State.Health.Status}}\" backend-config-lab і очікуй healthy. Завершення — docker stop backend-config-lab."
    }
  },
{
  "id": "career-delivery",
  "moduleId": "career",
  "title": "Доставка зміни: README, PR і рев’ю",
  "summary": "Команда має зрозуміти проблему, перевірити рішення і відтворити запуск.",
  "lectureMinutes": 15,
  "practiceMinutes": 45,
  "goals": [
    "Описати зміну через поведінку та доказ.",
    "Зібрати перевірки перед передачею коду.",
    "Знайти ризики в коді помічника за тестами та контрактом."
  ],
  "task": "Реалізуй redactLog(event) для даних у форматі JSON. Поверни очищену копію. За повного збігу назви поля з password, token чи secret без урахування регістру замінюй усе його значення рядком \"[REDACTED]\". Збережи написання ключів, інші значення, вкладеність і порядок елементів масивів. Початкові дані мають залишитися незмінними. Для null та інших окремих примітивів поверни саме значення.",
  "steps": [
    "Склади приклад із requestId, вкладеним паролем і масивом подій. Визнач очікуваний результат до реалізації.",
    "Оброби окремо примітиви, масиви й об’єкти. Перевір чутливість кожного ключа до переходу вглиб його значення.",
    "Переконайся, що оригінал не змінився. У README наведи приклад очищеного запису з вигаданими даними й команди перевірки."
  ],
  "hints": [
    "Почни з Array.isArray та перевірки простого об’єкта.",
    "Ключ порівнюй у нижньому регістрі.",
    "Створи новий об’єкт замість зміни оригіналу."
  ],
  "criteria": [
    "Значення password, token і secret стають [REDACTED] незалежно від регістру й вкладеності, зокрема в масивах.",
    "Збережено requestId, нецільові поля й порядок елементів масивів.",
    "Початковий об’єкт не змінюється."
  ],
  "mistakes": [
    "Очищати лише верхній рівень.",
    "Логувати весь HTTP body при авторизації."
  ],
  "reviewQuestions": [
    "Що має бути в описі PR?",
    "Як перевірити чужий або AI-згенерований код?"
  ],
  "extensions": [
    "Напиши README для власного API з командою чистого запуску та сценарієм відмови бази.",
    "Проведи рев’ю навчальної зміни: спочатку знайди проблему без тесту, потім доведи її регресійним тестом."
  ],
  "sources": [
    {
      "title": "OWASP: Logging cheat sheet",
      "url": "https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html"
    },
    {
      "title": "GitHub: About pull requests",
      "url": "https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests"
    }
  ],
  "quiz": {
    "kind": "choice",
    "question": "Що підтверджує, що виправлення справді усунуло баг?",
    "options": [
      "Лише опис зміни",
      "Тест, який падає на старій поведінці й проходить після виправлення",
      "Кількість змінених файлів"
    ],
    "answer": 1,
    "explanation": "Регресійний тест зв’язує проблему з вимірюваною новою поведінкою."
  },
  "lab": {
    "testCases": [
      "{ requestId: \"r1\", user: { password: \"demo\" } } → { requestId: \"r1\", user: { password: \"[REDACTED]\" } }.",
      "[{ Token: \"x\" }, { SECRET: { value: 1 } }] → [{ Token: \"[REDACTED]\" }, { SECRET: \"[REDACTED]\" }].",
      "{ tokenCount: 2, ok: false, detail: null } → усі поля без змін. Окремий null → null.",
      "Після обробки об’єкта з user.password: \"demo\" початкове user.password усе ще дорівнює \"demo\"."
    ],
    "language": "js",
    "starter": "export function redactLog(event){throw new Error('Реалізуй очищення');}\n",
    "solution": "export function redactLog(event){const sensitive=/^(password|token|secret)$/i;function clean(value){if(Array.isArray(value))return value.map(clean);if(value&&typeof value==='object'){const out={};for(const [key,item] of Object.entries(value))out[key]=sensitive.test(key)?'[REDACTED]':clean(item);return out;}return value;}return clean(event);}\n",
    "tests": "test('nested redaction without mutation',()=>{const input={requestId:'r1',user:{password:'p',name:'A'},items:[{Token:'t'}],secret:'s'};const original=JSON.stringify(input);assert.deepEqual(subject.redactLog(input),{requestId:'r1',user:{password:'[REDACTED]',name:'A'},items:[{Token:'[REDACTED]'}],secret:'[REDACTED]'});assert.equal(JSON.stringify(input),original);assert.equal(subject.redactLog(null),null);});"
  }
},
{
  "id": "career-capstone",
  "moduleId": "career",
  "title": "Фінальна робота: захист бронювання",
  "summary": "З’єднай контракт, транзакції, доступ, тести та зрозумілий технічний захист.",
  "lectureMinutes": 15,
  "practiceMinutes": 45,
  "goals": [
    "Захистити інваріант бронювання під час повтору.",
    "Відмовити без належного доступу.",
    "Пояснити тести, межі й шлях розгортання."
  ],
  "task": "Реалізуй async book(userId, slotId, key, store). Перед транзакцією відхили порожні, суто пробільні значення й аргументи іншого типу для userId, slotId та key з invalid_request. Усередині store.transaction повтор тієї самої пари userId і key для того самого слота повертає перший результат. Інший слот за цієї пари → idempotency_conflict. Для нового запиту на зайнятий слот → slot_taken. За успіху збережи й поверни { id, userId, slotId }, де id має формат slotId:userId.",
  "steps": [
    "Перевір аргументи. Передай у store.transaction асинхронну функцію з параметром tx. Її результат стане результатом транзакції.",
    "Дочекайся tx.findRequest(userId, key). Якщо запис існує, порівняй slotId до повторного резервування.",
    "Для нової спроби дочекайся tx.reserve(slotId, userId). За успіху створи бронювання й дочекайся tx.saveRequest(userId, key, booking) до повернення результату."
  ],
  "hints": [
    "Однаковий key у двох різних користувачів означає два незалежні запити. Сам слот водночас може належати лише одному з них.",
    "Метод reserve повертає boolean. У реальному сховищі перевірка доступності й резервування мають бути однією атомарною дією.",
    "У тесті передай той самий store повторним викликам. Окремі сховища не збережуть історію першої спроби."
  ],
  "criteria": [
    "Повтор того самого запиту не створює друге бронювання.",
    "Зайнятий слот і конфлікт ключа відхиляються.",
    "Перевірка повтору, резервування і запис відбуваються в одній транзакції. Хибний запит відхиляється до її початку."
  ],
  "mistakes": [
    "Робити check-then-write поза транзакцією.",
    "Вважати Map у процесі захистом між інстансами."
  ],
  "reviewQuestions": [
    "Який інваріант захищає база?",
    "Що поверне сервер після повторної доставки?"
  ],
  "extensions": [
    "Реалізуй PostgreSQL-адаптер з unique(slot_id), unique(user_id,key) і конкурентними інтеграційними тестами.",
    "Додай NestJS HTTP-шар, власність ресурсу, OpenAPI, Docker Compose, CI, README і технічний захист."
  ],
  "sources": [
    {
      "title": "PostgreSQL: Transaction isolation",
      "url": "https://www.postgresql.org/docs/current/transaction-iso.html"
    },
    {
      "title": "Node-postgres: Transactions",
      "url": "https://node-postgres.com/features/transactions"
    },
    {
      "title": "NestJS documentation",
      "url": "https://docs.nestjs.com/"
    }
  ],
  "quiz": {
    "kind": "choice",
    "question": "Що захищає від двох успішних конкурентних бронювань одного слота?",
    "options": [
      "Перевірка в Map процесу",
      "Транзакція та constraint у базі",
      "Вимкнена кнопка в React"
    ],
    "answer": 1,
    "explanation": "Інваріант треба забезпечити там, де одночасні запити змінюють спільні дані — у базі."
  },
  "lab": {
    "testCases": [
      "На порожньому сховищі book(\"a\", \"slot1\", \"k1\", store) → { id: \"slot1:a\", userId: \"a\", slotId: \"slot1\" }. Точний повтор → той самий результат без другого reserve.",
      "Після цієї спроби book(\"a\", \"slot2\", \"k1\", store) → idempotency_conflict.",
      "Для того самого сховища book(\"b\", \"slot1\", \"k2\", store) → slot_taken.",
      "book(\" \", \"slot1\", \"k3\", store) → invalid_request. Лічильник store.transaction не змінюється."
    ],
    "language": "js",
    "instructions": "Для власних тестів створи простий store з методом async transaction(work). Зберігай у двох Map зайняті слоти за slotId та бронювання за рядковим ключем JSON.stringify([userId, key]). Передай у work об’єкт tx з трьома асинхронними методами. findRequest(userId, key) повертає бронювання або undefined. reserve(slotId, userId) повертає false для зайнятого слота, інакше позначає його зайнятим і повертає true. saveRequest(userId, key, booking) записує результат. Працюй на копіях Map і перенось зміни до сховища тільки після успішного await work(tx). Поверни результат work. Для цієї моделі досить послідовних викликів без сервера й бази.",
    "starter": "export async function book(userId,slotId,key,store){throw new Error('Реалізуй бронювання');}\n",
    "solution": "export async function book(userId,slotId,key,store){if(![userId,slotId,key].every(x=>typeof x==='string'&&x.trim()))throw new Error('invalid_request');return store.transaction(async tx=>{const prior=await tx.findRequest(userId,key);if(prior){if(prior.slotId!==slotId)throw new Error('idempotency_conflict');return prior;}const saved=await tx.reserve(slotId,userId);if(!saved)throw new Error('slot_taken');const booking={id:slotId+':'+userId,userId,slotId};await tx.saveRequest(userId,key,booking);return booking;});}\n",
    "tests": "test('idempotent booking, slot conflict and validation',async()=>{let reservations=new Map(),requests=new Map(),calls=0;const store={async transaction(fn){calls++;const slots=new Map(reservations),reqs=new Map(requests);const result=await fn({findRequest:async(u,k)=>reqs.get(u+':'+k),reserve:async(s,u)=>{if(slots.has(s))return false;slots.set(s,u);return true;},saveRequest:async(u,k,b)=>reqs.set(u+':'+k,b)});reservations=slots;requests=reqs;return result;}};const first=await subject.book('a','slot1','k1',store);assert.deepEqual(first,{id:'slot1:a',userId:'a',slotId:'slot1'});assert.deepEqual(await subject.book('a','slot1','k1',store),first);await assert.rejects(()=>subject.book('b','slot1','k2',store),/slot_taken/);await assert.rejects(()=>subject.book('a','slot2','k1',store),/idempotency_conflict/);const before=calls;await assert.rejects(()=>subject.book('','slot2','k2',store),/invalid_request/);assert.equal(calls,before);});"
  }
}
];
