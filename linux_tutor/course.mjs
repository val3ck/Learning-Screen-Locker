import {createHash} from 'node:crypto';
import {guides} from './guide.mjs';

const text=(name,files,stdout,extra={})=>({name,files,stdout,...extra});
const state=(name,files,checks,extra={})=>({name,files,state:checks,...extra});
const output=stdoutFile=>({stdoutFile});
const exec=text=>({text,mode:'755'});
const log=(label,count=2)=>['INFO boot',...Array.from({length:count},(_,i)=>'ERROR '+label+' E'+(i+10)),
  'WARN '+label+' says ERROR is just a word','INFO done'].join('\n')+'\n';
const lesson=(id,title,kind,concept,example,task,visible,control)=>({id,title,kind,concept,example,task,
  visible:Array.isArray(visible)?visible:[visible],control:Array.isArray(control)?control:[control]});
const bash=text=>exec('#!/usr/bin/env bash\n'+text+'\n');
const files=(v)=>({'README.txt':'service='+v+'\nowner=clinic\n'});
const config=v=>({'clinic config/active.conf':'port='+v+'\n','old/active.conf':'port=1111\n'});
const formatLog=(a,b)=>['INFO core up','ERROR '+a+' timeout','ERROR '+b+' rejected','ERROR '+a+' missing','WARN '+b+' says ERROR'].join('\n')+'\n';
const panel=String.raw`import http.server
import os
from pathlib import Path
config = dict(line.split("=", 1) for line in Path(os.environ.get("RECALL_SETTINGS", "service.env")).read_text().splitlines() if "=" in line)
if os.environ.get("RECALL_CHECK_MODE") and not (Path("service.env").stat().st_mode & 0o040):
    raise SystemExit("configuration is not readable by the service group")
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        status = int(config.get("status", "200")) if self.path == "/health" else 404
        self.send_response(status)
        self.end_headers()
        self.wfile.write(b"ready\n" if status == 200 else b"unavailable\n")
    def log_message(self, format, *args):
        pass
http.server.HTTPServer(("127.0.0.1", int(config.get("port", "8123"))), Handler).serve_forever()
`;
const service=bash(String.raw`case "$1" in
  start)
    if [[ -f service.pid ]] && kill -0 "$(cat service.pid)" 2>/dev/null; then exit 0; fi
    python3 ./service.py > service.log 2>&1 &
    echo "$!" > service.pid
    sleep .25
    kill -0 "$(cat service.pid)" 2>/dev/null
    ;;
  stop)
    if [[ -f service.pid ]]; then
      kill "$(cat service.pid)" 2>/dev/null || true
      rm -f service.pid
    fi
    ;;
  restart) "$0" stop; "$0" start ;;
  status) [[ -f service.pid ]] && kill -0 "$(cat service.pid)" && printf 'running\n' ;;
  log) cat service.log ;;
  *) echo "start | stop | restart | status | log" >&2; exit 2 ;;
esac`);
const svcFiles=(settings,more={})=>({'service.py':panel,service,'service.env':settings,...more});
const probe=bash('[[ "$1" == good ]] || exit 7; printf "OK\n"');
const marker=bash('echo next > next.txt');
const processSetup=String.raw`bash -c 'trap "touch cleaned; exit 0" TERM; while :; do sleep .2; done' recall-worker &
worker=$!
bash -c 'while :; do sleep .2; done' recall-decoy &
decoy=$!
`;
const processAfter=String.raw`rm -f outcome.txt
for n in {1..10}; do
  if ! kill -0 "$worker" 2>/dev/null && kill -0 "$decoy" 2>/dev/null && test -f cleaned; then
    printf 'worker stopped; decoy running\n' > outcome.txt
    break
  fi
  sleep .15
done
`;
const countCase=(label,n,file)=>text(label,{[file]:log('booking',n)},String(n),{args:[file]});
const badFile=text('Відсутній файл',{},'',{args:['missing.log'],exit:2,stderr:'Cannot read log'});
const looping=(label,items)=>text(label,Object.fromEntries(items.map(([file,n])=>[file,log('booking',n)])),
  items.map(([file,n])=>file+': '+n).join('\n'),{args:items.map(([file])=>file)});
const buggy=bash('grep -c ERROR "$1"');
const testAfter=String.raw`
rm -f outcome.txt
bash regression.sh ./buggy.sh >/dev/null 2>&1; old=$?
bash regression.sh ./counter.sh >/dev/null 2>&1; new=$?
if (( old != 0 && new == 0 )) && [[ "$(bash counter.sh checked.log)" == 2 ]]; then
  echo reproduced > outcome.txt
fi
`;
const finishAfter=String.raw`
rm -f outcome.txt
if curl -fsS --max-time 2 http://127.0.0.1:8123/health >/dev/null; then
  bash health.sh http://127.0.0.1:8123/health >/dev/null 2>&1; healthy=$?
  ./service stop
  bash health.sh http://127.0.0.1:8123/health >/dev/null 2>&1; offline=$?
  if (( healthy == 0 && offline != 0 )); then echo recovered > outcome.txt; fi
fi
`;
const capstone=(name,settings)=>state(name,svcFiles(settings),{'outcome.txt':output('recovered')},
  {setup:'export RECALL_CHECK_MODE=1\n./service start || true',after:finishAfter});
const sshFiles=(port)=>({
  'ssh_config': 'Host clinic-lab\n  HostName 127.0.0.1\n  Port '+port+'\n  User technician\n  IdentityFile ~/.ssh/clinic-training\n',
  'remote-example.txt':'service=reminder\nlast_status=queued\n',
});
const sshExercise=(name,port)=>text(name,sshFiles(port),'technician 127.0.0.1 '+port+'\nservice=reminder');

const authored=[
  lesson('shell','Перші команди в терміналі','command',
    'Навчися переходити до папки, бачити її файли та читати текст. Кожну команду спробуєш у своєму WSL.',
    'pwd\nls\ncat README.txt',
    'Покажи в терміналі весь вміст навчального README.txt однією командою.',
    text('README',files('booking'),files('booking')['README.txt'].trimEnd()),
    text('Інший сервіс',files('reminders'),files('reminders')['README.txt'].trimEnd())),
  lesson('paths','Шляхи, лапки й поточна папка','command',
    'Абсолютний шлях починається з /. Відносний залежить від поточного каталогу. Лапки тримають шлях із пробілом одним аргументом.',
    'pwd\nls "release notes"\ncat "/work/example file.txt"',
    'Прочитай clinic config/active.conf. У виводі має бути рівно вміст цього файлу.',
    text('Каталог із пробілом',config(8123),'port=8123'),text('Інший конфіг',config(9340),'port=9340')),
  lesson('files','Файли, каталоги й редактор','script',
    'Копіюй конфіг перед змінами. Відносні шляхи роблять вправу повторюваною. Обери будь-який звичний редактор.',
    'mkdir -p backup\ncp notes.txt backup/notes.txt',
    'Поклади копію settings.conf у staging/settings.conf та заміни в копії port на 8123. Збережи решту рядків і оригінал.',
    state('Копія конфігурації',{'settings.conf':'name=booking\nport=8000\n'},{'settings.conf':output('name=booking\nport=8000'),'staging/settings.conf':output('name=booking\nport=8123')}),
    state('Інший параметр і сервіс',{'settings.conf':'name=reminders\nport=9999\n'},{'settings.conf':output('name=reminders\nport=9999'),'staging/settings.conf':output('name=reminders\nport=8123')})),
  lesson('permissions','Власник і права доступу','script',
    'У ls -l три групи прав для власника, групи й решти. r — читання, w — запис, x — виконання або прохід у каталог.',
    'id\nls -l notes.txt\nchmod u=rw,g=r,o= notes.txt',
    'Сконфігуруй service.env так, щоб власник читав і писав, група читала, а інші не мали доступу. Для private.txt дозволь лише читання і запис власнику.',
    state('Відкриті файли',{'service.env':'port=8123\n','private.txt':'training only\n'},{'service.env':{mode:'640'},'private.txt':{mode:'600'}}),
    state('Різні початкові права',{'service.env':{text:'port=8123\n',mode:'777'},'private.txt':{text:'note\n',mode:'440'}},{'service.env':{mode:'640'},'private.txt':{mode:'600'}})),
  lesson('environment','Змінні середовища й PATH','script',
    'PATH — список каталогів, де оболонка шукає команди. export передає змінну дочірнім процесам. Потренуйся на зміні для поточної сесії.',
    'export PATH="$PWD/tools:$PATH"\nNAME=example env | grep "^NAME="',
    'У tools є утиліта recall-health. Зроби її доступною за іменем, передай RECALL_MODE=practice у дочірній Bash і виконай там цю команду.',
    text('Локальна утиліта',{'tools/recall-health':bash('printf "booking:%s\n" "$RECALL_MODE"')},'booking:practice'),
    text('Утиліта змінена',{'tools/recall-health':bash('printf "reminders:%s\n" "$RECALL_MODE"')},'reminders:practice')),
  lesson('find','Пошук файлів за ознаками','command',
    'find обходить дерево за умовами. Поєднай тип файлу, назву й ознаку потрібного каталогу.',
    'find . -type f -name "*.conf"',
    'Виведи вміст active.conf із каталогу live. Папки містяться в різних місцях. Файл із archive не підходить.',
    text('Поточний і старий конфіг',{'x/live/active.conf':'booking-live\n','x/archive/active.conf':'old\n'},'booking-live'),
    text('Інше дерево',{'rollout/b/live/active.conf':'reminders-live\n','live/archive/active.conf':'old\n'},'reminders-live')),
  lesson('read-log','Перший невдалий запит','command',
    'Рівень на початку рядка відрізняється від слів у повідомленні. Знайди відповідні рядки й вибери перший у початковому порядку.',
    'head -n 3 sample.log\n grep "^WARN " sample.log',
    'Виведи перший рядок рівня ERROR з clinic.log. Попередження, яке лише згадує слово ERROR, не враховуй.',
    text('Журнал клініки',{'clinic.log':'WARN contains ERROR\n'+log('booking')},'ERROR booking E10'),
    text('Інший журнал',{'clinic.log':'INFO start\nWARN contains ERROR\nERROR queue R44\nERROR booking B91\n'},'ERROR queue R44')),
  lesson('streams','Вивід, помилки й перенаправлення','script',
    'Стандартний вивід і діагностика йдуть різними потоками. > створює або перезаписує, >> дописує.',
    'some-command > report.txt 2> diagnostics.txt\nsome-command >> report.txt',
    'Запусти ./run-check двічі. У report.txt має лишитися початковий рядок і два нових результати. У diagnostics.txt збережи два повідомлення stderr.',
    state('Два потоки',{'report.txt':'header\n','run-check':bash('echo ready; echo check >&2')},{'report.txt':output('header\nready\nready'),'diagnostics.txt':output('check\ncheck')}),
    state('Інша діагностика',{'report.txt':'summary\n','run-check':bash('echo done; echo trace >&2')},{'report.txt':output('summary\ndone\ndone'),'diagnostics.txt':output('trace\ntrace')})),
  lesson('pipes','Звіт через конвеєр','command',
    'Конвеєр передає вивід далі. Перевір кожен крок окремо. Можливо спершу відфільтрувати рядки, потім витягнути поле й підрахувати повтори.',
    'cut -d " " -f2 sample.txt | sort | uniq -c',
    'Виведи по рядку «компонент кількість» для справжніх ERROR у clinic.log. Відсортуй за назвою компонента. Звичайний пробіл між полями.',
    text('Два компоненти',{'clinic.log':formatLog('booking','mail')},'booking 2\nmail 1'),
    text('Ті ж правила на іншому журналі',{'clinic.log':formatLog('web','cache')},'cache 1\nweb 2')),
  lesson('processes','Процеси, PID і сигнали','script',
    'PID належить конкретному процесу і змінюється між запусками. TERM дає процесу можливість коректно завершитись.',
    'ps -eo pid,args\nkill -TERM PID',
    'У лабораторії працюють recall-worker і recall-decoy. Знайди PID першого та коректно зупини його через TERM. Другий має продовжити роботу.',
    state('Два процеси',{}, {'outcome.txt':output('worker stopped; decoy running')},{setup:processSetup,after:processAfter}),
    state('Ті самі ролі, нові PID',{}, {'outcome.txt':output('worker stopped; decoy running')},{setup:'sleep .1 &\n'+processSetup,after:processAfter})),
  lesson('http','Ім’я хоста, порт і HTTP','command',
    'Ім’я перетворюється на адресу. Порт знаходить процес, а HTTP повертає статус відповіді. Відмова з’єднання та HTTP 503 виникають на різних етапах.',
    'ss -ltn\ncurl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8123/health',
    'Перевір /health на http://127.0.0.1:8123. Виведи HTTP-код. Якщо з’єднання не встановилось, виведи 000.',
    text('Сервіс відповідає помилкою',svcFiles('port=8123\nstatus=503\n'),'503',{setup:'./service start'}),
    text('Порт закритий',svcFiles('port=8123\n'),'000')),
  lesson('service','Стан служби, журнал і перезапуск','script',
    'На Linux служби часто керуються через systemctl, а журнали доступні через journalctl. У лабораторії готову службу запускає ізольована утиліта ./service з командами status, log і restart.',
    'systemctl status NAME\njournalctl -u NAME -n 20\n./service status',
    'Прочитай service.log. Виправ порт у service.env на 8123 і перезапусти службу. endpoint /health має відповідати текстом ready.',
    state('Помилка налаштування',svcFiles('port=broken\n'),{'health.txt':output('ready')},
      {setup:'./service start || true',after:'curl -fsS http://127.0.0.1:8123/health > health.txt || true'}),
    state('Служба слухає інший порт',svcFiles('port=8124\n'),{'health.txt':output('ready')},
      {setup:'./service start',after:'curl -fsS http://127.0.0.1:8123/health > health.txt || true'})),
  lesson('disk','Диск і розмір файлів','script',
    'df показує доступне місце у файловій системі. du оцінює місце, яке займають файли й каталоги.',
    'df -h .\ndu -ah logs | sort -h',
    'У logs знайди найбільший файл, видали його, а current.log та менший архів залиш. Умову відтворено маленькими навчальними файлами.',
    state('Великий архів',{'logs/old.log':'x'.repeat(9000),'logs/older.log':'trace\n','logs/current.log':'keep\n'},
      {'logs/old.log':{absent:true},'logs/older.log':output('trace'),'logs/current.log':output('keep')}),
    state('Назва великого архіву змінилась',{'logs/old.log':'trace\n','logs/older.log':'x'.repeat(9000),'logs/current.log':'keep\n'},
      {'logs/older.log':{absent:true},'logs/old.log':output('trace'),'logs/current.log':output('keep')})),
  lesson('ssh','SSH, ключі й файли віддаленого вузла','script',
    'SSH з’єднує користувача, хост, порт та ключ. Типово scp використовує ту ж конфігурацію. Відпрацюй читання SSH-конфігу й перевірку отриманого звіту на навчальних даних.',
    'ssh -G -F ssh_config clinic-lab\nscp -F ssh_config clinic-lab:/path/report.txt .',
    'За ssh_config виведи одним рядком «користувач хост порт». Потім виведи рядок service з прикладу віддаленого звіту remote-example.txt. Якщо OpenSSH встановлено, звір конфіг через ssh -G.',
    sshExercise('Клінічний вузол',2222),sshExercise('Порт стенда змінився',2290)),
  lesson('exit-codes','Коди завершення','script',
    'Код 0 повідомляє про успіх. Ненульовий код повідомляє, що команда не змогла завершити свою задачу. && запускає наступну команду після успіху.',
    'some-check && echo "можна продовжити"\nprintf "%s\n" "$?"',
    'Запусти ./probe з переданим параметром. Після успіху запусти ./mark. У разі збою передай початковий код завершення.',
    state('Успішна перевірка',{probe,mark:marker},{'next.txt':output('next')},{args:['good']}),
    state('Перевірка впала',{probe,mark:marker},{'next.txt':{absent:true}},{args:['bad'],exit:7})),
  lesson('arguments','Перший Bash-скрипт і аргументи','script',
    '$1 містить перший аргумент. "$1" захищає пробіли. Скрипт можна повторно запускати на різних даних.',
    'file=$1\nhead -n 1 "$file"',
    'У solution.sh прийми шлях до журналу першим аргументом і виведи кількість записів рівня ERROR. Один рядок з числом.',
    countCase('Звичайний шлях',2,'clinic.log'),countCase('Шлях із пробілом',4,'clinic day.log')),
  lesson('conditions','Умови, порожній файл і помилка','script',
    'if вибирає гілку за кодом команди. [[ -r "$file" ]] перевіряє можливість читання. Повідомлення про збій можна спрямувати в stderr.',
    'if [[ -r "$1" ]]; then\n  head -n 1 "$1"\nelse\n  printf "%s\n" "Cannot read file" >&2\n  exit 2\nfi',
    'Виведи кількість ERROR у журналі. Для порожнього файлу виведи 0 з кодом 0. Для відсутнього виведи Cannot read log у stderr і поверни код 2.',
    [countCase('Журнал',3,'clinic.log'),badFile],
    [text('Порожній журнал',{'empty.log':''},'0',{args:['empty.log']}),badFile]),
  lesson('loops','Цикли й повторювані дії','script',
    'for file in "$@" проходить усі аргументи й зберігає імена з пробілами. Функція доречна, коли одну перевірку треба повторити.',
    'for file in "$@"; do\n  printf "%s\n" "$file"\ndone',
    'Прийми кілька шляхів і виведи для кожного рядок «шлях: кількість ERROR» у порядку аргументів.',
    looping('Два журнали',[['a.log',1],['b.log',3]]),
    [looping('Один файл',[['single.log',2]]),looping('Шляхи із пробілами',[['a short.log',2],['a.log',4]])]),
  lesson('regression','Власний тест і виправлення','script',
    'Тест відтворення спершу падає на старій версії. Після виправлення має пройти той самий тест і звичайна перевірка.',
    'actual=$(bash "$1" demo.log)\n[[ "$actual" == 3 ]]',
    'Збережи counter.sh з виправленим підрахунком ERROR і regression.sh, який приймає шлях до скрипту та перевіряє граничний випадок із WARN. У solution.sh запиши кроки відтворення цих двох файлів.',
    state('Помилка відтворюється',{'buggy.sh':buggy,'checked.log':log('booking')},{'outcome.txt':output('reproduced')},{after:testAfter}),
    state('Та сама помилка в інших даних',{'buggy.sh':buggy,'checked.log':log('mail')},{'outcome.txt':output('reproduced')},{after:testAfter})),
  lesson('incident','Фінал · відновити сервіс','script',
    'Почни зі спостереження. Перевір процес, порт і журнал, віднови сервіс і підтвердь зміни. Зафіксуй перевірку, яку можна повторити завтра.',
    './service status\n./service log\nss -ltn\ncurl -i http://127.0.0.1:8123/health',
    'Сервіс перестав відповідати на :8123. Віднови його та створи health.sh, який приймає URL і повертає 0 лише для успішної HTTP-відповіді. Додай коротку причину в поясненні до рев’ю.',
    capstone('Неправильний порт','port=8124\n'),
    [capstone('Неправильне значення порту','port=broken\n'),capstone('У конфігурації немає доступу для групи',{text:'port=8123\n',mode:'600'})]),
];

export const lessons=authored.map(row=>({...row,steps:guides[row.id],revision:createHash('sha256').update(JSON.stringify(row)).digest('hex')}));
export const publicLessons=lessons.map(({control,...row})=>row);
