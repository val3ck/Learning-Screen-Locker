import assert from 'node:assert/strict';
import test from 'node:test';
import {newBoard} from '../src/osint/board';
import {documents} from '../src/osint/dossier';
import {missions} from '../src/osint/missions';
import {boardContext,workshopContext} from '../src/osint/press-luna';

test('Press context contains the selected clue and player links, never the verdict or unrevealed cards',()=>{
  const board=newBoard();
  board.notes='Порівняти назви';
  board.links.rumor='artist';
  const state={selected:'rumor',tab:'file' as const,decisions:[],query:'',notice:'Перевір виділену картку.'};
  const copy=structuredClone(board);
  const ctx=boardContext(board,state);
  assert.deepEqual(ctx.sources,['rumor']);
  assert.deepEqual(ctx.pins,['rumor']);
  assert.equal(ctx.notes,board.notes);
  assert.match(ctx.details,/Ілюстраторка/);
  assert.ok(ctx.details.includes(state.notice));
  assert.equal(ctx.draft,'');
  for(const d of documents.filter(d=>d.id!=='rumor'))assert.ok(!JSON.stringify(ctx).includes(d.body));
  assert.deepEqual(board,copy);
  const votes=boardContext(board,{...state,tab:'verdict',decisions:['unknown','editor']});
  assert.deepEqual(votes.sources,[]);
  assert.match(votes.draft,/Не доведено/);
  assert.match(votes.draft,/Редакторка/);
  assert.doesNotMatch(votes.draft,/поширив макет/);
});

test('A press mission retains its scope across search, reading, comparison and puzzle steps',()=>{
  const b=newBoard();
  b.compare=['marta-l','d1-post'];
  const nodes=new Map<string,object>([
    ['#press-q',{value:'Лиманськ'}],['.press-label',{innerText:'Знайдено · 1'}],
    ['.disk-result',{innerText:'Private local path'}],
  ]);
  const surface={
    querySelector:(key:string)=>nodes.get(key)??null,
    querySelectorAll:(key:string)=>key==='.press-item[data-open]'?[{dataset:{open:'d1-post'}}]:[],
  } as unknown as HTMLElement;
  const search=workshopContext(b,surface,{area:'search',query:'Т7'},'draft','');
  assert.equal(search.query,'Лиманськ');
  assert.deepEqual(search.sources,[]);
  assert.deepEqual(search.results,['d1-post']);
  assert.doesNotMatch(search.details,/Private local path/);
  const page=workshopContext(b,surface,{page:'marta-l'},'draft','');
  assert.deepEqual(page.sources,['marta-l']);
  const pair=workshopContext(b,surface,{area:'compare'},'draft','');
  assert.deepEqual(pair.sources,b.compare);
  nodes.set('.work-advice',{innerText:'Звір час.'});
  const lab=workshopContext(b,surface,{page:'draft'},'draft','draft');
  assert.match(lab.details,/Звір час/);
  for(const ctx of [search,page,pair,lab]){
    assert.equal(ctx.scope,'press-draft');
    assert.equal(ctx.task,missions.draft.brief);
    assert.ok(!JSON.stringify(ctx).includes(missions.draft.hint));
  }
  assert.equal(workshopContext(b,surface,{page:'copy'},'','copy').scope,'press-copy');
  assert.equal(workshopContext(b,surface,{page:'copy'},'','').scope,'press-board');
});
