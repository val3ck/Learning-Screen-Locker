import assert from 'node:assert/strict';
import test from 'node:test';
import {DockerPractice,newDockerProgress,validDockerProgress} from '../electron/docker-practice';
import {images} from '../src/core/docker-course';

const old = 'sha256:' + 'a'.repeat(64);
const current = 'sha256:' + 'b'.repeat(64);
const progress = {...newDockerProgress(),distro:'archlinux',directory:'/home/student/recall-docker/booking',prepared:true};

test('reports unavailable Docker without trying to read an unrelated container', async()=>{
  const commands: string[][] = [];
  const lab = new DockerPractice(async args=>{commands.push(args); throw Error('daemon unavailable');});
  const result = await lab.check(1,progress);
  assert.equal(result.passed,false);
  assert.equal(result.checks[0].label,'Docker у WSL');
  assert.equal(commands.length,1);
  assert.equal(commands[0][1],'archlinux');
});

test('does not pass a stale container when the learner builds a new image', async()=>{
  let runtime = old;
  const lab = new DockerPractice(async args=>{
    const command = args.slice(args.indexOf('--exec')+1);
    if (command[1]==='info') return 'linux';
    if (command.at(-1)===images.student) return current;
    if (command[1]==='container') return 'true ' + runtime;
    if (command[0]==='head') return 'My booking backend';
    throw Error('Unexpected command ' + command.join(' '));
  },async()=> 'My booking backend');
  assert.equal((await lab.check(2,progress)).passed,false);
  runtime = current;
  assert.equal((await lab.check(2,progress)).passed,true);
});

test('requires the unique booking in the course PostgreSQL service', async()=>{
  let booking = '';
  const lab = new DockerPractice(async args=>{
    const command = args.slice(args.indexOf('--exec')+1);
    if (command[1]==='info') return 'linux';
    if (command[1]==='ps') return command.at(-1)?.endsWith('=web') ? 'a'.repeat(64) : 'b'.repeat(64);
    if (command[1]==='image'||command[1]==='container') return current;
    if (command[3]==='pg_isready') return '';
    assert.equal(command[2],'b'.repeat(64));
    assert.ok(command.at(-1)?.includes(progress.booking));
    return booking;
  },async()=> 'My booking backend');
  const missing = await lab.check(3,progress);
  assert.equal(missing.passed,false);
  assert.deepEqual(missing.checks.map(item=>item.passed),[true,true,true,true,false]);
  booking = progress.booking;
  const passed = await lab.check(3,progress);
  assert.equal(passed.passed,true);
  assert.equal(validDockerProgress({...progress, reports:{3:passed}}),true);
});
