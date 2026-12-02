import {dockerPorts,images,projectName,type DockerDay} from '../core/docker-course';

interface Step {
  title: string;
  description: string;
  command?: string;
  result?: string;
}

export const composeStarter = `name: ${projectName}
services:
  web:
    image: FILL_APP_IMAGE
    ports:
      - "127.0.0.1:${dockerPorts[2]}:3000"
    environment:
      DATABASE_URL: postgres://recall:booking-training@FILL_DB_HOST:5432/booking
  db:
    image: ${images.postgres}
    environment:
      POSTGRES_USER: recall
      POSTGRES_PASSWORD: booking-training
      POSTGRES_DB: booking
    volumes:
      - booking-data:/var/lib/postgresql/data
volumes:
  booking-data:
`;

export const lessons: Record<DockerDay,{task:string; steps:Step[]; diagnosis:string; prompt:string}> = {
  1:{
    task:'Запусти готовий образ і відкрий сторінку стану. Після перевірки залиш контейнер запущеним або зупини його, коли закінчиш.',
    steps:[
      {title:'Образ і контейнер',description:'Образ містить файли та інструкцію запуску. Контейнер — запущений екземпляр цього образу. Створи один із готового образу курсу.',
        command:`docker run -d --name recall-booking-start -p 127.0.0.1:${dockerPorts[0]}:3000 ${images.starter}`,
        result:'Docker надрукує довгий ідентифікатор. -d залишає контейнер у фоні, --name задає назву, а -p з’єднує порт 4180 на ПК із портом 3000 всередині контейнера.'},
      {title:'Знайди контейнер',description:'Ця команда показує контейнери, які зараз працюють.',
        command:'docker ps',result:'Знайди recall-booking-start. У STATUS має бути Up, а в PORTS — 127.0.0.1:4180->3000/tcp.'},
      {title:'Побач результат у браузері',description:'Відкрий сторінку кнопкою нижче. Якщо хочеш побачити, що станеться після зупинки, виконай обидві команди по черзі й оновлюй сторінку між ними.',
        command:'docker stop recall-booking-start\ndocker start recall-booking-start',
        result:'Після stop сторінка недоступна. Після start той самий контейнер працює знову.'},
    ],
    diagnosis:'Якщо Docker пише, що ім’я вже зайняте, контейнер створено під час попередньої спроби. Знайди його через docker ps -a. Якщо він зупинений, запусти його командою docker start recall-booking-start.',
    prompt:'Покажи учневі різницю між образом, контейнером і портом на його поточному кроці.',
  },
  2:{
    task:'Зміни напис у message.txt, створи Dockerfile і запусти нову збірку. Сторінка має показати твою версію напису.',
    steps:[
      {title:'Зміни текст відповіді',description:'Відкрий message.txt у своїй навчальній папці. Заміни початковий текст одним коротким рядком і збережи файл.',result:'У message.txt є твій напис. Перший контейнер усе ще показує початковий, бо був створений з іншого образу.'},
      {title:'Напиши Dockerfile',description:'Створи файл Dockerfile без розширення. Dockerfile.start — приклад з першого дня. Перенеси з нього базовий образ, робочу папку та запуск. Перед копіюванням server.mjs і message.txt додай встановлення залежностей для дня 3.',
        command:'COPY package.json ./\nRUN npm install --omit=dev',
        result:'Збірка матиме код, напис і клієнт PostgreSQL. CMD має й далі запускати node server.mjs.'},
      {title:'Збери образ',description:'Виконай команду з папки, де лежить Dockerfile. -t дає образу назву й тег, а крапка вказує, з якої папки Docker бере файли.',
        command:`docker build -t ${images.student} .`,result:'Після успішної збірки у docker image ls є recall-booking з тегом local.'},
      {title:'Запусти свою збірку',description:'Скористайся docker run з першого дня. Задай ім’я recall-booking-own, порт 127.0.0.1:4181:3000 та свій тег recall-booking:local.',
        result:'У браузері на 4181 видно новий напис із message.txt.'},
    ],
    diagnosis:'Якщо збірка пройшла, але браузер показує старий напис, контейнер міг залишитися на попередньому образі. Видали лише навчальний контейнер через docker rm -f recall-booking-own і створи його з актуальної збірки.',
    prompt:'Допоможи відрізнити файли у WSL, зібраний образ і контейнер, який досі може працювати зі старого образу.',
  },
  3:{
    task:'Запусти власний бекенд разом із PostgreSQL. У браузері створи бронювання з назвою, яку показано нижче.',
    steps:[
      {title:'Опиши два сервіси',description:'Створи compose.yaml у папці з Dockerfile. Візьми шаблон нижче й заповни два пропуски. У web потрібен тег твого образу з попереднього дня. Хост у DATABASE_URL — ім’я сервісу PostgreSQL під services. Усередині web адреса localhost означає сам контейнер web.',
        result:'У compose.yaml є web і db. Том booking-data зберігає файли бази після перестворення контейнера.'},
      {title:'Запусти проєкт',description:'Команда читає compose.yaml, готує спільну мережу й запускає сервіси у фоні. Перший запуск бази може тривати кілька секунд.',
        command:'docker compose up -d\ndocker compose ps',result:'У списку видно web і db. Порт web з’єднує 4182 на ПК з 3000 усередині контейнера.'},
      {title:'Створи бронювання',description:'Відкрий сторінку кнопкою нижче. Скопіюй свою назву бронювання в поле форми й збережи.',
        result:'Браузер підтвердить збереження. Кнопка «Перевірити» прочитає цей рядок у PostgreSQL.'},
    ],
    diagnosis:'Якщо сторінка є, а форма не зберігає запис, почни з docker compose logs web. Якщо база ще не готова, подивись docker compose logs db і повтори спробу. За бажанням перевір том: виконай docker compose down, потім docker compose up -d і ще раз натисни «Перевірити».',
    prompt:'З’ясуй, на якому етапі виникла проблема: образ web, порт, готовність PostgreSQL чи адреса db. Поясни одну дію, яка допоможе перевірити здогад.',
  },
};
