// Written into a temporary work tree during a check; the learner writes their own assertions.
export const observations = String.raw`
export async function observe(id, alternate = false) {
  if (id === 'pagination-fraction') {
    const {paginate} = await import('./src/paginate.ts');
    const result = paginate(alternate ? [1, 2, 3] : [1, 2], 1, alternate ? 0.8 : 0.5);
    return alternate ? result.pages === 3 && result.data.length === 1 ? 1 : 0 : result.data.length;
  }
  if (['pagination-current','pagination-links','json-404'].includes(id)) {
    const {createApp} = await import('./src/app.ts');
    const {Low,Memory} = await import('lowdb');
    const data = {posts:[{id:'1',tag:'work'},{id:'2',tag:'work'},{id:'3',tag:'home'}]};
    const db = new Low(new Memory(), data);
    const app = createApp(db);
    let server;
    await new Promise((resolve,reject) => {
      server = app.listen(0,resolve,'127.0.0.1');
      server.once('error',reject);
    });
    try {
      const url = 'http://127.0.0.1:' + server.address().port;
      if (id === 'pagination-current') {
        const response = await fetch(url + '/posts?tag=work&_page=' + (alternate ? '98' : '2') + '&_per_page=1');
        const body = await response.json();
        return body.current ?? 'missing';
      }
      if (id === 'pagination-links') {
        const response = await fetch(url + '/posts?tag=work&_sort=id&_page=' + (alternate ? '2' : '1') + '&_per_page=1');
        const link = response.headers.get('link') ?? '';
        const relation = alternate ? 'prev' : 'next';
        const found = link.split(',').find(part => part.includes('rel="' + relation + '"'));
        const target = found?.match(/<([^>]+)>/)?.[1];
        if (!target) return false;
        const next = new URL(target,url);
        const unpaged = await fetch(url + '/posts');
        await unpaged.text();
        return next.pathname === '/posts' && next.searchParams.get('_page') === (alternate ? '1' : '2') &&
          next.searchParams.get('_per_page') === '1' && next.searchParams.get('tag') === 'work' &&
          next.searchParams.get('_sort') === 'id' && !unpaged.headers.has('link');
      }
      const response = await fetch(url + '/posts/' + (alternate ? '2' : 'missing'));
      const body = await response.text();
      if (!response.headers.get('content-type')?.includes('application/json')) return false;
      const json = JSON.parse(body);
      return alternate ? response.status === 200 && json.id === '2' : response.status === 404 && json.error === 'Not Found';
    } finally {
      await new Promise(resolve=>server.close(resolve));
    }
  }
  const {Command,Option} = await import('./esm.mjs');
  if (id === 'help-empty') {
    const cmd = new Command().name('catalog').helpOption(false);
    if (alternate) {
      cmd.option('--format <name>');
      return cmd.helpInformation().includes('--format') && !cmd.helpInformation().includes('No options available.');
    }
    return cmd.helpInformation().includes('No options available.');
  }
  if (id === 'empty-choices') {
    const option = new Option('--format <name>');
    if (alternate) return option.choices(['json']).argChoices.includes('json');
    try { option.choices([]); return false; }
    catch (error) { if (error instanceof RangeError) return true; throw error; }
  }
  if (id === 'output-isolation') {
    const parent = new Command();
    const first = parent.command('first');
    const second = parent.command('second');
    const inherited = parent.configureOutput().writeOut;
    const own = () => {};
    first.configureOutput({writeOut:own});
    return first.configureOutput().writeOut === own && second.configureOutput().writeOut === inherited &&
      parent.configureOutput().writeOut === inherited;
  }
  throw new Error('Unknown ticket');
}
`;

export const ticketReporter = String.raw`
export default async function* report(events) {
  for await (const {type,data} of events) {
    if (type !== 'test:fail' && type !== 'test:pass') continue;
    const error = data.details?.error?.cause ?? data.details?.error;
    yield JSON.stringify({name:data.name, passed:type === 'test:pass' && !data.skip && !data.todo,
      code:error?.code, actual:error?.actual, expected:error?.expected, message:error?.message}) + '\n';
  }
}
`;
