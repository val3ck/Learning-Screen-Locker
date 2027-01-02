import test from 'node:test';
import assert from 'node:assert/strict';
import {CaseSites} from '../electron/osint-sites';
import {days} from '../src/osint/catalog';
import {webSources,webById} from '../src/osint/web-index';

const privateNotes=days.flatMap(day=>[
  ...[...day.checks,...day.cards].flatMap(c=>[c.why,c.hint]),
  ...(day.report?.rubric??[])
]);

// Read actual links as the browser would, regardless of their labels and layout.
function links(html:string,base:string){
  const urls=new Set<string>();
  for(const match of html.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/gi)){
    const url=new URL(match[1].replaceAll('&amp;','&'),base);
    url.hash='';
    urls.add(url.href);
  }
  return urls;
}

async function page(url:string){
  const res=await fetch(url,{redirect:'error'});
  assert.equal(res.status,200,url);
  assert.match(res.headers.get('content-type')??'',/^text\/html\b/i);
  const html=await res.text();
  const text=html.replace(/<[^>]*>/g,' ').replaceAll('&quot;','"').replaceAll('&#39;',"'")
    .replaceAll('&amp;','&').replace(/\s+/g,' ');
  assert.doesNotMatch(html,/"(?:answers|rubric|checks)"\s*:/);
  assert.ok(!privateNotes.some(note=>text.includes(note)),`answer key leaked on ${url}`);
  return {text,html,urls:links(html,url)};
}

test('one network serves the same articles, links and complete publisher indexes from every case',async t=>{
  const sites=new CaseSites();
  t.after(()=>sites.close());
  assert.equal(webSources.length,webById.size);
  const routes=await Promise.all(webSources.map(async source=>({
    source,...await sites.address({day:1,id:source.id})
  })));
  const urls=new Map(routes.map(r=>[r.source.id,r.url]));
  const indexes=new Set(routes.map(r=>r.home));
  const allowed=new Set([...indexes,...urls.values()]);
  assert.equal(allowed.size,indexes.size+webSources.length,'distinct source and index URLs');
  assert.equal(new Set(routes.map(route=>new URL(route.url).origin)).size,1);
  for(const {source,url,home} of routes){
    const address=new URL(url);
    assert.equal(address.protocol,'http:');
    assert.equal(address.hostname,'127.0.0.1');
    assert.equal(new URL(home).origin,address.origin);
    const parts=address.pathname.split('/');
    assert.equal(parts[2],source.url.split('/')[0],'the publisher follows the session path directly');
    assert.equal((await sites.address({day:0,id:source.id})).url,url);
    const article=await page(url);
    assert.match(article.html,/\bsite-text\b/);
    assert.ok(article.text.includes(source.body.replace(/\s+/g,' ')),source.id);
    for(const id of source.links??[]){
      assert.ok(article.urls.has(urls.get(id)!),`${source.id} must link to ${id}`);
    }
    for(const link of article.urls)assert.ok(allowed.has(link),`unexpected link from ${url} to ${link}`);
  }
  const brands=new Set<string>();
  for(const home of indexes){
    const index=await page(home);
    const domain=routes.find(r=>r.home===home)!.source.url.split('/')[0];
    const brand=index.html.match(/class="site-brand">.*?<span>([^<]+)<\/span>/s)?.[1];
    assert.ok(brand&&!brands.has(brand),'missing or duplicate publisher identity on '+domain);
    brands.add(brand);
    for(const {source,url} of routes){
      const belongs=source.url.split('/')[0]===domain;
      assert.equal(index.urls.has(url),belongs,`${home} domain index for ${source.id}`);
    }
    for(const link of index.urls)assert.ok(allowed.has(link),`unknown link on ${home}`);
  }
});

test('archive dates stay distinct and a comparison keeps the requested source in view',async t=>{
  const sites=new CaseSites();
  t.after(()=>sites.close());
  const [old,mid]=await Promise.all(['d5-old','d5-mid'].map(id=>sites.address({day:5,id})));
  assert.equal(new URL(old.url).pathname,new URL(mid.url).pathname);
  assert.notEqual(old.url,mid.url);
  assert.equal(old.home,mid.home);
  const pair=await sites.address({day:5,id:'d5-old',compare:'d5-mid'});
  assert.equal(new URL(pair.url).searchParams.get('compare'),'obriy.example/signs?date=2024-06-14');
  const comparison=await page(pair.url);
  for(const source of days.find(d=>d.id===5)!.sources.filter(s=>s.url==='obriy.example/signs')){
    assert.equal(comparison.text.includes(source.body),source.id==='d5-old',source.id);
  }
});

test('a publisher exposes snapshots across cases before they have been opened, and supports cross-case comparisons',async t=>{
  const sites=new CaseSites();
  t.after(()=>sites.close());
  const initial=await sites.address({day:1,id:'d1-order'});
  const index=await page(initial.home);
  const updated=await sites.address({day:0,id:'d16-order'});
  assert.equal(initial.home,updated.home);
  assert.notEqual(initial.url,updated.url);
  assert.ok(index.urls.has(initial.url));
  assert.ok(index.urls.has(updated.url));
  const pair=await sites.address({day:4,id:'d1-order',compare:'d16-order'});
  assert.doesNotMatch(pair.url,/d1-order|d16-order/);
  const comparison=await page(pair.url);
  assert.ok(comparison.text.includes(webById.get('d1-order')!.body));
  assert.ok(!comparison.text.includes(webById.get('d16-order')!.body));
});

test('invalid contexts, non-catalog routes and requests after shutdown stay closed',async t=>{
  const sites=new CaseSites();
  t.after(()=>sites.close());
  const current={day:1,id:'d1-post'};
  for(const bad of [{...current,day:99},{...current,id:'invalid'},{...current,day:-1},
    {...current,compare:'d1-post'},{...current,compare:'invalid'}]){
    await assert.rejects(sites.address(bad));
  }
  const {url}=await sites.address(current);
  const root=new URL('../..',url);
  for(const invalid of ['/',new URL('/index.html',url),new URL('progress.json',root),
    new URL('case/1/'+webById.get(current.id)!.url,root),url+'?compare=d2-copy',
    url+'?compare=%',url+'?compare='+encodeURIComponent(webById.get(current.id)!.url),url+'?date=bogus']){
    const response=await fetch(new URL(invalid,url),{redirect:'manual'});
    assert.equal(response.status,404,String(invalid));
    assert.equal(await response.text(),'');
  }
  assert.equal((await fetch(url,{method:'POST'})).status,405);
  const head=await fetch(url,{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
  sites.close();
  await assert.rejects(sites.address(current));
  await assert.rejects(fetch(url));
});
