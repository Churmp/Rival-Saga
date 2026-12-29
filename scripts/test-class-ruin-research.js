'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const research=require('../class-ruin-research'),payment=require('../gym-payment-commands');
const {researchGame}=require('./ruin-research-fixture');
const pay=(g,command='pay',extra={})=>payment.execute(g,'host',{command,requestId:command+g.version,expectedVersion:g.version,gymKey:'Kanto:G3',...extra},new Date().toISOString());
for(const count of [0,1,2,3])test('Ruin Maniac payout for '+count+' qualifying brought Pokémon',()=>{
  let g=researchGame(count);
  const original=structuredClone(g.state),option=research.view(g,'ninja');
  assert.equal(!!option,count>=2);
  let pick;
  if(option){
    assert.equal(pay(g).ok,false);
    pick={command:'ruin-research',playerId:'ninja',requestId:'pick',expectedVersion:g.version,levelId:'n-1',moveId:count===3?'n-2':'',move:count===3?option.pokemon[1].moves[0]:''};
    assert.equal(research.execute(g,'host',pick).status,403);
    assert.equal(research.execute(g,'owner',{...pick,levelId:'a-1'}).ok,false);
    assert.equal(research.execute(g,'owner',{...pick,move:'illegal'}).ok,false);
    const picked=research.execute(g,'owner',pick);assert.ok(picked.ok,picked.error);
    g=JSON.parse(JSON.stringify(picked.game));assert.ok(research.execute(g,'owner',pick).duplicate);
  }
  const r=pay(g);assert.ok(r.ok,r.reason);const saved=JSON.parse(JSON.stringify(r.game));
  assert.deepEqual(saved.state.battleTeams,original.battleTeams);
  const items=s=>s.players[0].inventory.filter(i=>i.sourceType==='class-ruin-research');
  assert.equal(items(saved.state).length,count);
  assert.ok(items(saved.state).every(i=>['Red','Blue','Green'].includes(i.color)));
  assert.equal(new Set(items(saved.state).map(i=>i.id)).size,count);
  const buffs=(s,id)=>s.pokemonRecords.find(p=>p.id===id).effectBuffs?.filter(b=>b.sourceType==='class-ruin-research')||[];
  assert.equal(buffs(saved.state,'n-1').length,count>=2?1:0);
  if(count===3)assert.deepEqual(buffs(saved.state,'n-2')[0].moveNames,[pick.move]);
  const paid=saved.gymPayments.payments[0];
  if(count){
    const changed=structuredClone(saved);
    changed.state.players[0].inventory=changed.state.players[0].inventory.filter(i=>i.id!==items(saved.state)[0].id);
    assert.equal(pay(changed,'undo',{paymentId:paid.id}).ok,false);
  }
  const undone=pay(saved,'undo',{paymentId:paid.id});assert.ok(undone.ok,undone.reason);
  assert.equal(items(undone.game.state).length,0);assert.deepEqual(buffs(undone.game.state,'n-1'),[]);assert.deepEqual(buffs(undone.game.state,'n-2'),[]);
  const replay=pay(undone.game,'pay',{requestId:'repay'});assert.ok(replay.ok,replay.reason);
  assert.deepEqual(items(replay.game.state).map(i=>i.color),items(saved.state).map(i=>i.color));
});
test('Own development bypasses hostile protections and supports the same recipient',()=>{
 const g=researchGame();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'n-1'},{gym:3,series:'Kanto',makeId:()=>'shield'});
 const o=research.view(g,'ninja').pokemon[0],c={requestId:'same',playerId:'ninja',expectedVersion:g.version,levelId:o.id,moveId:o.id,move:o.moves[0]};
 const result=pay(research.execute(g,'owner',c).game);assert.ok(result.ok,result.reason);
 assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==='shield').status,'active');
 assert.equal(result.game.state.pokemonRecords[0].effectBuffs.filter(b=>b.sourceType==='class-ruin-research').length,2);
 assert.deepEqual(result.game.state.interactionEvents,g.state.interactionEvents);
});

test('Copied access, suppression, changed tenure and forged rewards respect the source',()=>{
 const g=researchGame(),s=g.state;
 s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Ranger';
 const secondary=require('./double-major-test-fixture')(s,'ninja','Ruin Maniac');
 const o=research.view(g,'ninja').pokemon[0],cmd={requestId:'copy',playerId:'ninja',expectedVersion:g.version,levelId:o.id,moveId:o.id,move:o.moves[0]};
 const picked=research.execute(g,'owner',cmd);assert.ok(picked.ok,picked.error);
 const old=structuredClone(picked.game);old.state.doubleMajor.byPlayerId.ninja.instanceId='new-tenure';
 assert.ok(research.view(old,'ninja'));assert.equal(pay(old).ok,false);
 s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'ninja',payload:{suppressedSystem:'class',suppressedClassInstanceId:secondary.instanceId}});
 assert.equal(research.view(g,'ninja'),undefined);
 const suppressed=pay(g);assert.ok(suppressed.ok,suppressed.reason);
 assert.equal(suppressed.game.state.players[0].inventory.some(i=>i.sourceType==='class-ruin-research'),false);
 const fake=structuredClone(s);fake.players[0].inventory.push({id:'field-research:fake',name:'Red Shard'});
 assert.match(research.snapshotConflict(g,fake),/authoritative/);
});
test('Ancient Power without Field Research records the grant, Painter offer and payment inverse',()=>{
 const g=researchGame(),s=g.state,record=s.classStateByPlayerId.ninja;
 record.frozenAbilities=[{instanceId:record.instanceId,abilityId:'ruin-maniac.field-research'}];
 s.players[2].trainerClass=s.classStateByPlayerId.third.className='Painter';
 const offer=research.view(g,'ninja'),p=offer.pokemon[0];
 assert.equal(offer.shards,0);
 const chosen=research.execute(g,'owner',{requestId:'grant',playerId:'ninja',expectedVersion:g.version,
   levelId:p.id,moveId:p.id,move:p.moves[0]});
 assert.ok(chosen.ok,chosen.error);
 const paid=pay(chosen.game);
 assert.ok(paid.ok,paid.reason);
 const saved=JSON.parse(JSON.stringify(paid.game)),payment=saved.gymPayments.payments[0];
 assert.equal(saved.state.pokemonRecords[0].effectBuffs.filter(b=>b.sourceType==='class-ruin-research').length,2);
 assert.deepEqual(payment.ruinResearch?.items,[]);
 assert.equal(saved.painterCopyOffers[0].name,p.moves[0]);
 const back=pay(saved,'undo',{paymentId:payment.id});
 assert.ok(back.ok,back.reason);
 assert.deepEqual(back.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.deepEqual(back.game.painterCopyOffers,[]);
 assert.deepEqual(back.game.ruinResearchChoices,chosen.game.ruinResearchChoices);
});
test('Correcting research removes pending Painter offers and waits for dependent decisions',()=>{
 const g=researchGame();g.state.players[2].trainerClass=g.state.classStateByPlayerId.third.className='Painter';
 const o=research.view(g,'ninja').pokemon[0];
 const r=research.execute(g,'owner',{requestId:'choice',playerId:'ninja',expectedVersion:g.version,levelId:o.id,moveId:o.id,move:o.moves[0]});
 const paid=pay(r.game);assert.ok(paid.ok,paid.reason);
 const saved=paid.game,offer=saved.painterCopyOffers[0],id=saved.gymPayments.payments[0].id;
 assert.equal(offer.name,o.moves[0]);assert.equal(offer.status,'pending');
 const blocked=structuredClone(saved);blocked.painterCopyOffers[0].status='purchased';
 assert.match(pay(blocked,'undo',{paymentId:id}).reason,/Painter/);
 const undone=pay(saved,'undo',{paymentId:id});assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.painterCopyOffers,[]);
});
