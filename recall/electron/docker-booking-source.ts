import {images} from '../src/core/docker-course';

// These files are placed in the learner's WSL folder once.
export const initialMessage = 'Booking service is ready';
export const bookingService = String.raw`import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';

const message = readFileSync(new URL('./message.txt', import.meta.url), 'utf8').trim();
const databaseUrl = process.env.DATABASE_URL;
const sql = databaseUrl ? (await import('postgres')).default(databaseUrl, {
  connect_timeout: 3,
}) : null;

const page = \`<!doctype html><html lang="uk"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Навчальні бронювання</title>
<style>
body{max-width:40rem;margin:4rem auto;padding:0 1.25rem;background:#f2f7f4;color:#173b33;font:1.06rem/1.55 system-ui}
main{background:white;border:1px solid #c6dbd0;border-radius:1rem;padding:1.4rem}
input,button{font:inherit;padding:.55rem .75rem;margin:.25rem 0}button{background:#21594a;color:white;border:0;border-radius:.35rem}
</style><main><h1>Навчальні бронювання</h1><p>__MESSAGE__</p>__FORM__</main></html>\`;
const form = '<form method="post" action="/bookings"><label>Назва бронювання <input name="name" required maxlength="80"></label> <button>Зберегти</button></form>';
const escape = text => text.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function json(response, status, value) {
  response.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
  response.end(JSON.stringify(value));
}

createServer(async (request, response) => {
  try {
    if (request.method === 'GET' && request.url === '/health') {
      return json(response, 200, {service:'recall-booking', message});
    }
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      const content = sql ? form : '<p>Форма бронювання з’явиться після підключення бази.</p>';
      return response.end(page.replace('__MESSAGE__', () => escape(message)).replace('__FORM__', () => content));
    }
    if (request.method === 'POST' && request.url === '/bookings' && sql) {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 1024) return json(response, 413, {error:'Request too large'});
        chunks.push(chunk);
      }
      const name = new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('name')?.trim();
      if (!name || name.length > 80) return json(response, 400, {error:'Enter a booking name'});
      await sql.unsafe('CREATE TABLE IF NOT EXISTS bookings (name text PRIMARY KEY)');
      await sql.unsafe('INSERT INTO bookings (name) VALUES ($1) ON CONFLICT DO NOTHING', [name]);
      response.writeHead(303, {Location:'/saved'});
      return response.end();
    }
    if (request.method === 'GET' && request.url === '/saved') {
      response.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      return response.end('<meta charset="utf-8"><p>Бронювання збережено.</p><a href="/">Повернутись</a>');
    }
    json(response, 404, {error:'Page not found'});
  } catch (error) {
    console.error(error.code || error.name);
    json(response, 503, {error:'Could not save the booking. Check the database connection.'});
  }
}).listen(3000, '0.0.0.0');
`.replaceAll('\\`', '`');

export const starterFiles = {
  'server.mjs': bookingService,
  'message.txt': initialMessage + '\n',
  'package.json': JSON.stringify({private:true, type:'module', dependencies:{postgres:'3.4.7'}},null,2) + '\n',
  '.dockerignore': 'node_modules\n.recall-starter\n.git\n',
  'Dockerfile.start': 'FROM ' + images.node + '\nWORKDIR /app\nCOPY server.mjs message.txt ./\nCMD ["node","server.mjs"]\n',
};
