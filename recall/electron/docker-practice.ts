import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {
  dockerUrl, images, projectName,
  type DockerCheck, type DockerDay, type DockerProgress, type DockerReport,
} from '../src/core/docker-course';
import {bookingService, initialMessage, starterFiles} from './docker-booking-source';

type Wsl = (args: string[], options?: {input?: string; timeout?: number}) => Promise<string>;
const distroPattern = /^[\p{L}\d_.][\p{L}\d._ -]{0,79}$/u;
const userDistro = (name: string) => distroPattern.test(name) && !name.toLowerCase().startsWith('docker-desktop');
const projectDir = 'recall-docker/booking';
const starterDir = '.recall-starter';
const imageId = /^sha256:[\da-f]{64}$/;
const containerId = /^[\da-f]{64}$/;

function wsl(args: string[], {input, timeout = 10_000}: {input?: string; timeout?: number} = {}) {
  return new Promise<string>((resolve, reject) => {
    const child = execFile('wsl.exe', args, {windowsHide:true, timeout, maxBuffer:256 * 1024, encoding:'buffer'}, (error, stdout, stderr) => {
      if (!error) return resolve(decode(stdout));
      const detail = (decode(stderr) || decode(stdout)).slice(-440);
      reject(Error(error.killed ? 'Команда у WSL не завершилася вчасно.' : detail || 'Не вдалося виконати команду у WSL.'));
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
}

const decode = (bytes: Buffer) => bytes.toString(bytes.includes(0) ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '').trim();

export function newDockerProgress(): DockerProgress {
  return {version:1, distro:null, directory:null, booking:'Recall-' + randomBytes(5).toString('hex'),
    day:null, completed:{}, reports:{}, prepared:false};
}

export function validDockerProgress(data: unknown): data is DockerProgress {
  const value = data as Partial<DockerProgress> | null;
  return !!value && value.version === 1 && /^Recall-[a-f0-9]{10}$/.test(value.booking ?? '') &&
    (value.distro === null || typeof value.distro === 'string' && userDistro(value.distro)) &&
    (value.directory === null || typeof value.directory === 'string' && value.directory.startsWith('/')) &&
    (value.day === null || value.day === 1 || value.day === 2 || value.day === 3) &&
    typeof value.prepared === 'boolean' && !!value.completed && !!value.reports &&
    (!value.prepared || !!value.directory && !!value.distro) &&
    ([1, 2, 3] as const).every(day => {
      const report = value.reports?.[day], completed = value.completed?.[day];
      return (completed === undefined || typeof completed === 'string') &&
        (report === undefined || typeof report.passed === 'boolean' && typeof report.checkedAt === 'string' &&
          Array.isArray(report.checks) && report.checks.every(check=>check && typeof check.label === 'string' &&
            typeof check.passed === 'boolean' && typeof check.detail === 'string'));
    });
}

const scaffold = Object.entries({
  ...starterFiles,
  [starterDir + '/server.mjs']:bookingService,
  [starterDir + '/message.txt']:initialMessage + '\n',
  [starterDir + '/Dockerfile']:starterFiles['Dockerfile.start'],
}).map(([file, content]) =>
  `if [ ! -e '${file}' ] && [ ! -L '${file}' ]; then
  cat > '${file}' <<'RECALL_FILE_END'
${content.trimEnd()}
RECALL_FILE_END
fi`).join('\n');
const setupScript = `set -eu
test ! -L recall-docker
test ! -L recall-docker/booking
mkdir -p '${projectDir}'
cd '${projectDir}'
test ! -L '${starterDir}'
mkdir -p '${starterDir}'
set -C
${scaffold}
pwd -P
`;

function wslIn(run: Wsl, distro: string, useProject = false): Wsl {
  if (!userDistro(distro)) throw Error('Вибери навчальний дистрибутив WSL.');
  const prefix = ['--distribution', distro, '--cd', useProject ? '~/' + projectDir : '~', '--exec'];
  return (args, options) => run([...prefix, ...args], options);
}

const check = (label:string, passed:boolean, detail:string): DockerCheck => ({label,passed,detail});

async function health(day: DockerDay) {
  try {
    const response = await fetch(dockerUrl(day) + '/health', {signal:AbortSignal.timeout(2800), redirect:'error'});
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.length;
      if (bytes > 4096) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return data?.service === 'recall-booking' && typeof data.message === 'string' ? data.message as string : null;
  } catch { return null; }
}

export class DockerPractice {
  constructor(private run: Wsl = wsl, private readHealth = health) {}

  async distros() {
    if (process.platform !== 'win32') return [];
    const names = await this.run(['--list','--quiet']);
    return names.split(/\r?\n/).map(name=>name.trim()).filter(userDistro);
  }

  private async engine(inDistro: Wsl) {
    const type = await inDistro(['docker','info','--format','{{.OSType}}']).catch(()=>null);
    return type === 'linux';
  }

  async prepare(distro: string) {
    if (!(await this.distros()).includes(distro)) throw Error('Цього дистрибутива вже немає у списку WSL.');
    const inDistro = wslIn(this.run,distro);
    if (!(await this.engine(inDistro))) throw Error('Docker у цьому WSL не відповідає. Запусти Docker Desktop і перевір, що інтеграція увімкнена для ' + distro + '. Потім виконай docker info у своєму WSL.');
    await inDistro(['docker','compose','version']).catch(()=>{throw Error('У цьому WSL не працює docker compose. Перевір інтеграцію або наявність Compose.');});
    const directory = await inDistro(['sh','-s'],{input:setupScript});
    const inProject = wslIn(this.run,distro,true);
    for (const image of [images.node,images.postgres]) {
      const loaded = await inProject(['docker','image','inspect','--format','{{.Id}}',image]).then(id=>imageId.test(id),()=>false);
      if (!loaded) await inProject(['docker','pull',image],{timeout:240_000}).catch((error:unknown)=>{
        const detail = error instanceof Error ? error.message : String(error);
        throw Error('Не вдалося завантажити ' + image + '. Docker повідомляє: ' + detail);
      });
    }
    const starterExists = await inProject(['docker','image','inspect','--format','{{.Id}}',images.starter]).then(id=>imageId.test(id),()=>false);
    if (!starterExists) await inProject(['docker','build','-t',images.starter,starterDir],{timeout:120_000});
    return directory;
  }

  async check(day: DockerDay, progress: DockerProgress): Promise<DockerReport> {
    const checks: DockerCheck[] = [];
    const report = () => ({checks,passed:checks.every(item=>item.passed),checkedAt:new Date().toISOString()});
    if (!progress.prepared || !progress.distro) {
      checks.push(check('Підготовка WSL',false,'Підготуй папку курсу на головній сторінці.'));
      return report();
    }
    const run = wslIn(this.run,progress.distro);
    if (!(await this.engine(run))) {
      checks.push(check('Docker у WSL',false,'Запусти Docker Desktop і перевір docker info у дистрибутиві ' + progress.distro + '.'));
      return report();
    }
    if (day === 3) checks.push(...await this.checkCompose(run,progress.booking));
    else checks.push(...await this.checkContainer(day,run,wslIn(this.run,progress.distro,true)));
    return report();
  }

  private async checkContainer(day: 1 | 2, run: Wsl, project: Wsl) {
    const image = day === 1 ? images.starter : images.student;
    const name = day === 1 ? 'recall-booking-start' : 'recall-booking-own';
    const id = await run(['docker','image','inspect','--format','{{.Id}}',image]).catch(()=>'');
    const built = imageId.test(id);
    const result = [check('Образ ' + image,built,built ? 'Образ доступний локально.' : 'Знайди цей тег у docker image ls та перевір результат збірки.')];
    const runtime = await run(['docker','container','inspect','--format','{{.State.Running}} {{.Image}}',name]).catch(()=>'');
    const running = built && runtime === 'true ' + id;
    result.push(check('Контейнер ' + name,running,running ? 'Контейнер працює з потрібного образу.' :
      'Перевір назву та образ через docker ps -a. Якщо контейнер створено раніше, створи навчальний контейнер з актуального образу.'));
    const expected = day === 1 ? initialMessage : await project(['head','-c','1024','message.txt']).catch(()=>'');
    if (day === 2) {
      const edited = !!expected && expected !== initialMessage;
      result.push(check('Власна зміна в message.txt',edited,edited ? 'У навчальній папці збережено новий напис.' : 'Збережи новий ненульовий напис у message.txt.'));
    }
    const message = running ? await this.readHealth(day) : null;
    const matches = message !== null && message === expected;
    result.push(check('Відповідь сервісу на ' + dockerUrl(day),matches,matches ? 'У браузері доступна потрібна версія сервісу.' :
      message === null ? 'Перевір, чи відкривається адреса вправи та чи опубліковано порт 3000 контейнера.' :
        'Сервіс відповідає, але віддає інший напис. Перевір, чи зібрано новий образ після зміни файлу.'));
    return result;
  }

  private async checkCompose(run: Wsl, booking: string) {
    const find = async (service: string) => {
      const id = await run(['docker','ps','--quiet','--no-trunc','--filter','label=com.docker.compose.project=' + projectName,
        '--filter','label=com.docker.compose.service=' + service]).catch(()=>'');
      return containerId.test(id) ? id : '';
    };
    const [web,db] = await Promise.all([find('web'),find('db')]);
    const result = [check('Сервіси web і db',!!web && !!db,web && db ? 'Обидва контейнери Compose працюють.' :
      'Відкрий навчальну папку й подивись docker compose ps. Перевір імена сервісів web і db та назву проєкту.')];
    const [built,running] = await Promise.all([
      run(['docker','image','inspect','--format','{{.Id}}',images.student]).catch(()=>''),
      web ? run(['docker','container','inspect','--format','{{.Image}}',web]).catch(()=>'') : '',
    ]);
    const own = imageId.test(built) && built === running;
    result.push(check('Власний образ у Compose',own,own ? 'web використовує твою збірку з дня 2.' : 'Перевір image сервісу web і запусти Compose зі збіркою дня 2.'));
    const message = web ? await this.readHealth(3) : null;
    result.push(check('Сторінка відкривається',message !== null,message !== null ? dockerUrl(3) : 'Перевір порт сервісу web та його логи.'));
    const ready = !!db && await run(['docker','exec',db,'pg_isready','-U','recall','-d','booking']).then(()=>true,()=>false);
    result.push(check('PostgreSQL приймає з’єднання',ready,ready ? 'Навчальна база доступна.' : 'Переглянь docker compose logs db. Якщо база ще запускається, спробуй перевірити знову.'));
    const safeBooking = /^Recall-[a-f0-9]{10}$/.test(booking);
    const found = ready && safeBooking && await run(['docker','exec',db,'psql','-X','-U','recall','-d','booking','-Atc',
      "SELECT name FROM bookings WHERE name = '" + booking + "'"]).then(value=>value === booking,()=>false);
    result.push(check('Бронювання ' + booking + ' у базі',found,found ? 'У PostgreSQL є запис, створений через форму бекенду.' :
      'Збережи цю назву у формі бекенду. Якщо форма повідомляє про помилку, перевір DATABASE_URL і логи web.'));
    return result;
  }
}
