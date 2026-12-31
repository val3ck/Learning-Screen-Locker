import test from 'node:test';
import assert from 'node:assert/strict';
import {newBoard,inspectBoard,validBoard,score,type Subject} from '../src/osint/board';
import {documents,leads,headlines,hints} from '../src/osint/dossier';
import {search} from '../src/osint/search';
import {days} from '../src/osint/catalog';
import {fresh,validProgress} from '../src/osint/progress';

test('the six evidence cards are discoverable from the pinned tip, including two independent trails',()=>{
  const ids=new Set(newBoard().pins);
  for(const id of ids){
    assert.ok(hints[id]&&headlines[id]);
    for(const q of leads[id]){
      const hits=search(documents,q).results;
      assert.ok(hits.length>=2);
      for(const hit of hits)ids.add(hit.id);
    }
  }
  assert.equal(ids.size,6);
  assert.equal(search(documents,'Т7').results.length,4);
  assert.deepEqual(search(documents,'В-42').results.map(d=>d.id),['draft','log']);
  assert.deepEqual(search(documents,'Л-83').results.map(d=>d.id),['poster','stamp']);
});

test('publication needs correct evidence and a supported conclusion, records survive a replay',()=>{
  const g=newBoard();
  const answers:Subject[]=['artist','editor','unknown'];
  assert.ok(inspectBoard(g,answers).message);
  g.pins=documents.map(x=>x.id);
  assert.equal(inspectBoard(g,answers).focus,'draft');
  g.links={draft:'editor',poster:'artist',stamp:'artist',copy:'unknown',rumor:'artist',log:'editor'};
  assert.equal(inspectBoard(g,answers).focus,'rumor');
  g.links.rumor='unknown';
  assert.ok(inspectBoard(g,['artist','editor','artist']).message);
  assert.equal(inspectBoard(g,answers).message,'');
  g.solved=true;g.best=score(g);
  assert.equal(g.best,3);assert.ok(validBoard(g));
  const replay=newBoard(g.best);
  assert.equal(replay.best,3);assert.equal(replay.solved,false);
  replay.attempts++;replay.hints.push('rumor');assert.equal(score(replay),1);
});

test('legacy saves load and bad board positions or forged links do not',()=>{
  const p=fresh(), b=newBoard();
  assert.ok(validProgress(p,days));
  b.layout.rumor=[0.17,0.85];
  assert.ok(validProgress({...p,board:b},days));
  for(const patch of [{layout:{rumor:[0,2]}},{pins:['rumor','rumor']},{links:{draft:'editor'}},{links:{rumor:'bad'}},{solved:true},{notes:'a'.repeat(1201)}]){
    assert.equal(validProgress({...p,board:{...b,...patch}},days),false);
  }
});
