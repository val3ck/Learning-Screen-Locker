import type {Check, Source} from './types';

type Filter = (source:Source)=>boolean;
type Token = Filter | '(' | ')' | '-' | 'or';
type Result = {results:Source[]; error?:string};

const normalize = (s:string)=>s.normalize('NFC').replace(/[‐‑–—−]/g,'-').replace(/[’ʼ‘]/g,"'").replace(/[«»“”„]/g,'"')
  .replace(/\s+/gu,' ').trim().toLowerCase();

function match(field:string, value:string, keys:Set<string>):Filter {
  switch (field) {
    case '':
      if(/^https?:\/\//.test(value)) return s=>s.url.toLowerCase()===value.replace(/^https?:\/\//,'');
      return s=>[s.title,s.url,s.body,...(s.rows??[]).flat(),...Object.values(s.fields??{})]
        .some(part=>normalize(part).includes(value));
    case 'site': return s=>{
      const host=s.url.toLowerCase().split('/')[0];
      return host===value || host.endsWith('.'+value);
    };
    case 'filetype': return s=>s.url.split(/[?#]/)[0].toLowerCase().endsWith('.'+value.replace(/^\./,''));
    case 'intitle': return s=>normalize(s.title).includes(value);
    case 'inurl': return s=>normalize(s.url).includes(value);
    case 'before':
    case 'after': {
      const day=Date.parse(value);
      if (!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==value)
        throw Error('Перевір дату. Формат — РРРР-ММ-ДД.');
      return field==='before'?s=>s.date<value:s=>s.date>value;
    }
    default:
      if(!keys.has(field)) throw Error('Невідомий фільтр. Перевір назву поля у джерелах цієї справи.');
      return s=>Object.entries(s.fields??{}).some(([k,v])=>k.toLowerCase()===field&&normalize(v)===value);
  }
}

// The only searchable index is the set of documents supplied by this lesson.
function parse(sources:Source[], input:string, used:Set<string>):Filter {
  if(input.length>1024) throw Error('Скороти запит до 1024 символів.');
  const query=normalize(input);
  const keys=new Set(sources.flatMap(s=>Object.keys(s.fields??{}).map(k=>k.toLowerCase())));
  const tokens:Token[]=[];
  let i=0;
  while(i<query.length){
    const c=query[i];
    if(c===' '){ i++; continue; }
    if(c==='('||c===')'||c==='-'){ tokens.push(c); i++; continue; }
    const field=/^([a-z][\w.]*):(?!\/\/)/.exec(query.slice(i))?.[1]??'';
    if(field) { i+=field.length+1; used.add(field); }
    const quoted=query[i]==='"';
    let value:string;
    if(quoted){
      const end=query.indexOf('"',i+1);
      if(end===-1) throw Error('Закрий лапки навколо точної фрази.');
      value=query.slice(i+1,end).trim();
      used.add('quotes');
      i=end+1;
    }else{
      value=/^[^" ()]+/.exec(query.slice(i))?.[0]??'';
      i+=value.length;
    }
    if(!value) throw Error(field?'Додай значення одразу після двокрапки.':'Лапки мають містити текст.');
    // A lab can require a specific operand (for instance the words in a
    // quoted phrase), so an unrelated exclusion cannot pass by chance.
    if(tokens.at(-1)==='-') used.add('minus:'+(field?field+':':'')+value);
    else {
      if(field) used.add(field+':'+value);
      if(quoted) used.add('quotes:'+value);
    }
    tokens.push(!field&&!quoted&&value==='or'?'or':match(field,value,keys));
  }
  if(!tokens.length) return ()=>true;

  // Parentheses bind first, followed by exclusion, implicit AND, then OR.
  let pos=0;
  function group(depth:number):Filter {
    if(depth>16) throw Error('Зменш кількість вкладених дужок.');
    const alternatives:Filter[][]=[[]];
    while(pos<tokens.length&&tokens[pos]!==')'){
      const terms=alternatives.at(-1)!;
      if(tokens[pos]==='or'){
        if(!terms.length) throw Error('Додай умову перед OR.');
        used.add('or');
        alternatives.push([]);
        pos++;
        continue;
      }
      const negative=tokens[pos]==='-';
      if(negative){ used.add('minus'); pos++; }
      const token=tokens[pos++];
      let filter:Filter;
      if(token==='('){
        used.add('group');
        filter=group(depth+1);
        if(tokens[pos++]!==')') throw Error('Закрий дужку після групи умов.');
      }else if(typeof token==='function') filter=token;
      else throw Error('Після мінуса потрібне слово або фільтр.');
      terms.push(negative?s=>!filter(s):filter);
    }
    if(!alternatives.at(-1)!.length) throw Error(alternatives.length>1?'Додай умову після OR.':'Перевір дужки навколо умов.');
    return s=>alternatives.some(terms=>terms.every(filter=>filter(s)));
  }
  const filter=group(0);
  if(pos!==tokens.length) throw Error('У запиті зайва закрита дужка.');
  return filter;
}

function run(sources:Source[], query:string, used:Set<string>):Result {
  try { return {results:sources.filter(parse(sources,query,used))}; }
  catch(error){ return {results:[],error:error instanceof Error?error.message:'Перевір запит.'}; }
}

export function search(sources:Source[], query:string):Result {
  return run(sources,query,new Set());
}

const syntax:Record<string,string>={quotes:'лапки навколо точної фрази',minus:'мінус перед зайвим терміном',group:'дужки навколо групи умов',or:'OR між альтернативами'};
const same=(a:string[],b:string[])=>a.length===b.length&&b.every(value=>a.includes(value));

export function evaluate(check:Check, value:string[], sources:Source[]){
  const good={ok:true,message:check.why};
  const fail=(message:string)=>({ok:false,message});
  const answer=value[0]?.trim()??'';
  if(check.query){
    if(!answer) return fail('Введи пошуковий запит.');
    const ops=new Set<string>();
    const {ids:expected,operators}=check.query;
    const {results,error}=run(sources,answer,ops);
    if(error) return fail(error);
    for(const op of operators??[]){
      const key=normalize(op).replace(/:$/,'');
      const [name]=key.split(':');
      if(!ops.has(name)) return fail('Додай '+(syntax[name]??('фільтр '+name+':'))+'.');
      if(!ops.has(key)){
        if(name==='quotes') return fail('Звір текст у лапках з точною фразою в завданні.');
        if(name==='minus') return fail('Перевір, яке саме слово треба виключити з пошуку.');
        return fail('Звір значення фільтра '+name+' з умовою завдання.');
      }
    }
    const ids=results.map(s=>s.id);
    if(same(ids,expected)) return good;
    const extra=ids.some(id=>!expected.includes(id));
    const missing=expected.some(id=>!ids.includes(id));
    const issue=extra&&missing?'Збіглися інші джерела.':extra?'У видачі є зайві джерела.':'Бракує потрібного джерела.';
    return fail(issue+' '+check.hint);
  }
  if(check.choices) return same(value,check.answers)?good:fail(check.hint);
  return answer&&check.answers.some(a=>normalize(a)===normalize(answer))?good:fail(check.hint);
}
