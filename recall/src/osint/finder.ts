import {search} from './search';
import type {Source} from './types';

// Keep quoted phrases and lesson operators exact. Free text can be more
// forgiving because the training checker still uses search() directly.
const syntax=/["«»“”„()]|(?:^|\s)(?:[-‐‑–—−]|[a-z][\w.]*:|or(?:\s|$))/i;
const fillers=new Set('а в у на з із за до як і та де коли чи що хто про для це є від по біля'.split(' '));
const words=(text:string)=>text.match(/[\p{L}\p{N}]+(?:[-‐‑–—−’ʼ‘'][\p{L}\p{N}]+)*/gu)??[];
const normalize=(word:string)=>word.normalize('NFC').toLowerCase().replace(/[‐‑–—−]/g,'-').replace(/[’ʼ‘]/g,"'")
  .replace(/^t(?=-?\d)/,'т').replace(/^b(?=-?\d)/,'в');

// Only strip common case endings on Ukrainian words. Don't fuzz dates,
// handles or document IDs, which can distinguish contradictory sources.
function stem(value:string){
  if(!/^[а-яіїєґ']+$/u.test(value))return value;
  const adjective=/^(.{3,}?)(?:ього|ьому|ого|ому|ими|іми|ій|ий|их|іх)$/u.exec(value);
  if(adjective)return adjective[1];
  return value.replace(/(.{3})ці$/u,'$1ка')
    .replace(/^(.{4,}?)(?:ами|ями|ою|ею|ів|ах|ях|ам|ям|ом|ем|[аяиюіуїе])$/u,'$1');
}
function terms(text:string){
  return [...new Set(words(text).map(normalize).filter(w=>!fillers.has(w)))];
}

function positiveTerms(query:string){
  // Ignore excluded groups and field names when decorating a snippet.
  const visible:string[]=[];
  let depth=0;
  const tokens=/(-?)\(|\)|(-?)(?:[a-z][\w.]*:(?!\/\/))?("[^"]*"|[^"()\s]+)/gi;
  for(const [token,excludeGroup,exclude,value] of query.replace(/[«»“”„]/g,'"').replace(/[‐‑–—−]/g,'-').matchAll(tokens)){
    if(token===')'){if(depth)depth--;}
    else if(excludeGroup!==undefined){if(depth||excludeGroup)depth++;}
    else if(!depth&&!exclude&&!/^or$/i.test(value))visible.push(value);
  }
  return terms(visible.join(' '));
}

export function matchingWords(text:string,query:string):string[]{
  const wanted=new Set(positiveTerms(query).map(stem));
  return [...new Set(words(text).filter(word=>wanted.has(stem(normalize(word)))))];
}

// The same immutable documents are reused in every investigation.
const index=new WeakMap<Source,{exact:Map<string,number>;forms:Map<string,number>}>();
function indexSource(source:Source){
  const cached=index.get(source);
  if(cached)return cached;
  const exact=new Map<string,number>(), forms=new Map<string,number>();
  function add(text:string,weight:number){
    for(const word of terms(text)){
      const root=stem(word);
      exact.set(word,Math.max(weight,exact.get(word)??0));
      forms.set(root,Math.max(weight,forms.get(root)??0));
    }
  }
  add(source.title,10);
  add([source.kind,source.url,source.date].join(' '),5);
  add([source.body,...(source.rows??[]).flat(),...Object.values(source.fields??{})].join(' '),4);
  const entry={exact,forms};
  index.set(source,entry);
  return entry;
}

function relevance(source:Source,query:string[]){
  const {exact,forms}=indexSource(source);
  let score=0;
  for(const term of query){
    const points=Math.max(exact.get(term)??0,(forms.get(stem(term))??0)*0.8);
    if(!points)return 0;
    score+=points;
  }
  return score;
}

export function findPages(sources:Source[],query:string):{results:Source[];error?:string}{
  const q=query.trim();
  if(!q)return {results:[]};
  if(query.length>1024||syntax.test(q)){
    // Keep the keyboard aliases used in the press workshop. A path such
    // as inurl:/t7 must keep its exact spelling.
    const strict=query.replace(/(^|[\s(]-?)(t7|b-42)(?=[\s)]|$)/gi,(_,prefix,code)=>prefix+normalize(code));
    return search(sources,strict);
  }
  // A copied path must not match a longer, unrelated URL. Multiple
  // archived versions with the very same address remain discoverable.
  if(/^[\w.-]+\.[a-z]+\/\S*$/i.test(q))return search(sources,'https://'+q);
  const wanted=terms(q);
  if(!wanted.length)return {results:[]};
  return {results:sources.map(source=>({source,score:relevance(source,wanted)}))
    .filter(hit=>hit.score>0).sort((a,b)=>b.score-a.score).map(hit=>hit.source)};
}
