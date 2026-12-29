'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const history = require('../acquisition-history');
const transactions = require('../transaction-commands');
const undo = require('../undo-commands');
const fixture = require('./fighting-draw-producer-fixture');

function hikers() {
  const game = fixture('trade');
  for (const player of game.state.players) {
    player.trainerClass = 'Hiker';
    player.trainerClassInstanceId = 'hiker-' + player.id;
  }
  for (const pokemon of game.state.pokemonRecords) pokemon.currentSpecies = pokemon.name = 'Geodude';
  return game;
}
function receive(game, id, name, owner, key) {
  const next = structuredClone(game);
  let pokemon = next.state.pokemonRecords.find(p => p.id === id);
  if (!pokemon) {
    pokemon = {id, name, status:'Active', rosterType:'Active'};
    next.state.pokemonRecords.push(pokemon);
  }
  pokemon.trainerId = owner;
  const decision = {id:key};
  next.updatedAt = '2026-12-14T12:00:00Z';
  history.record(game,next,'acquisition',decision);
  return {game:next,decision};
}
test('Steel Spark records the first qualifying acquisition per trainer and Gym; undo follows acquisition order',()=>{
  let game=hikers();
  for(const p of game.state.players)p.trainerClass='Mechanic';
  game.state.currentPhase='shop';
  game=receive(game,'water','Psyduck','a','water').game;
  assert.equal(game.state.rosterAcquisitions.at(-1).steelSpark,undefined);
  const first=receive(game,'steel','Skarmory','a','steel'),second=receive(first.game,'fire','Charmander','a','fire');
  const award=first.game.state.rosterAcquisitions.at(-1);
  assert.equal(award.phase,'shop');
  assert.equal(award.steelSpark.id,history.rewardKey(game.state,'a','steel','steel-spark'));
  assert.deepEqual(award.rewardKeys,[award.steelSpark.id]);
  assert.equal(second.game.state.rosterAcquisitions.at(-1).steelSpark,undefined);
  assert.throws(()=>history.peel(second.game,first.decision),/later qualifying/);
  assert.deepEqual(history.peel(first.game,first.decision).rosterAcquisitions,game.state.rosterAcquisitions);
  game=receive(second.game,'steel','Skarmory','b','trade').game;
  assert.ok(game.state.rosterAcquisitions.at(-1).steelSpark);
  game.state.gym++;
  game=receive(game,'steel','Skarmory','a','returned-trade').game;
  assert.ok(game.state.rosterAcquisitions.at(-1).steelSpark);
});
test('Steel Spark survives trade settlement reload and retry and reverses with the host trade undo',()=>{
  const initial=fixture('trade');
  const p=initial.state.players[0];
  p.trainerClass='Mechanic';p.trainerClassInstanceId='mechanic-a';
  const mon=initial.state.pokemonRecords[1];
  mon.currentSpecies=mon.name='Charizard';
  const offered=transactions.execute(initial,'alice',{command:'offer',playerId:'a',requestId:'offer',expectedVersion:initial.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:mon.id}]}}},'now');
  assert.ok(offered.ok,offered.error);
  const accept={command:'accept',playerId:'b',transactionId:offered.game.state.transactions[0].id,requestId:'accept',expectedVersion:offered.game.version};
  const result=transactions.execute(offered.game,'bob',accept,'now');
  assert.ok(result.ok,result.error);
  const loaded=JSON.parse(JSON.stringify(result.game));
  assert.equal(loaded.state.rosterAcquisitions.filter(r=>r.steelSpark).length,1);
  assert.equal(transactions.execute(loaded,'bob',accept,'later').duplicate,true);
  const correction=undo.execute(loaded,'host',{command:'undo',decisionId:loaded.undoFoundation.decisions.at(-1).id,
    requestId:'undo',expectedVersion:loaded.version},'later');
  assert.ok(correction.ok,correction.error);
  assert.equal(correction.game.state.rosterAcquisitions?.length||0,0);
});
test('Copied Mechanic earns Steel Spark in acquisition order; suppressed access and automatic returns are excluded',()=>{
  const game=hikers();
  const copy=require('./double-major-test-fixture')(game.state,'a','Mechanic');
  const next=structuredClone(game);
  for(const [id,name] of [['first','Charmander'],['second','Magnemite']]){
    next.state.pokemonRecords.push({id,trainerId:'a',name,status:'Active',rosterType:'Active'});
  }
  history.record(game,next,'discovery',{id:'batch'},['second','first']);
  const grants=next.state.rosterAcquisitions.filter(r=>r.steelSpark);
  assert.deepEqual(grants.map(r=>[r.pokemonId,r.steelSpark.classInstanceId]),[['second',copy.instanceId]]);
  game.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',
    payload:{suppressedSystem:'class',suppressedClassInstanceId:copy.instanceId}}];
  assert.equal(receive(game,'fire','Charmander','a','cold').game.state.rosterAcquisitions.at(-1).steelSpark,undefined);
  game.state.lingeringStatuses=[];
  game.state.rosterLoans=[{id:'loan',pokemonId:'mon-1',status:'active',originalLenderId:'a'}];
  const returned=structuredClone(game);
  returned.state.pokemonRecords[1].trainerId='a';
  returned.state.pokemonRecords[1].currentSpecies='Magnemite';
  Object.assign(returned.state.rosterLoans[0],{status:'completed',returnResult:'returned'});
  history.record(game,returned,'boundary',{id:'automatic-return'});
  assert.equal(returned.state.rosterAcquisitions,undefined);
});
test('Trail Experience compares rival species before acquisition and caps each exact reward independently', () => {
  let game = hikers();
  const acquire = (...args) => { game = receive(game,...args).game; return game.state.rosterAcquisitions.at(-1); };
  assert.equal(acquire('new','Geodude','a','1').novelty,undefined);
  assert.equal(acquire('other','Geodude','a','2').trailCounters,1);
  assert.equal(acquire('new','Geodude','b','3').trailCounters,1);
  assert.equal(acquire('new','Geodude','a','4').trailCounters,0);
  assert.equal(acquire('flying','Pidgey','a','5').novelty,true);
  assert.equal(acquire('novel','Onix','a','6').trailCounters,2);
  assert.equal(game.state.players[0].balance,11000);
  assert.deepEqual(history.classProgress(game.state,'a').trail,{counters:4,stoneEvsEarned:200,noveltyProgress:0});
  game.state.gym++;
  assert.equal(acquire('new','Geodude','b','7').trailCounters,1);
});

test('Collector reads types obtained and exact Action Phase acquisitions by either trainer',()=>{
  let game=hikers();
  game.state.players[0].trainerClass='Collector';
  game=receive(game,'mine','Geodude','a','e').game;
  game=receive(game,'theirs','Pidgey','b','trade').game;
  game=receive(game,'mine','Geodude','b','steal').game;
  let progress=history.classProgress(game.state,'a');
  assert.deepEqual(progress.obtainedTypes,['Ground','Rock']);
  assert.deepEqual(progress.appraiseCandidates.map(row=>[row.playerId,row.pokemonId]),[['b','theirs'],['b','mine']]);
  game.state.currentPhase='battle';
  progress=history.classProgress(game.state,'a');
  assert.deepEqual(progress.appraiseCandidates,[]);
  assert.deepEqual(progress.obtainedTypes,['Ground','Rock']);
});

test('Type Bounty respects permanent acquisition, while the exact reward limit survives different transaction IDs',()=>{
  const game=hikers(),s=game.state,p=s.players[0],mon=s.pokemonRecords[0];
  s.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Rock','Ground','Water']}}];
  const pay=id=>require('../modifier-type-bounty').award(s,p,mon,id,'now');
  s.rosterLoans=[{pokemonId:mon.id,status:'active'}];
  assert.equal(pay('loan'),null);
  s.rosterLoans=[];
  assert.equal(pay('trade').amount,1000);
  assert.equal(pay('retrieved-again'),null);
});
test('Trade settlement, reload, duplicate submission and host undo include both Hikers’ payments and history', () => {
  const initial = hikers();
  const offer = transactions.execute(initial,'alice',{command:'offer',playerId:'a',requestId:'offer',expectedVersion:initial.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}},'now');
  assert.equal(offer.ok,true,offer.error);
  const accept = {command:'accept',playerId:'b',transactionId:offer.game.state.transactions[0].id,requestId:'accept',expectedVersion:offer.game.version};
  const result = transactions.execute(offer.game,'bob',accept,'now');
  assert.equal(result.ok,true,result.error);
  const game = JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(game.state.rosterAcquisitions.map(r=>r.trailCounters),[1,1]);
  assert.ok(game.state.rosterAcquisitions.every(r=>!r.novelty));
  assert.equal(transactions.execute(game,'bob',accept,'later').duplicate,true);
  assert.equal(transactions.execute(game,'bob',{...accept,requestId:'concurrent'},'later').ok,false);
  const correction = undo.execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,
    requestId:'undo',expectedVersion:game.version},'later');
  assert.equal(correction.ok,true,correction.error);
  assert.deepEqual(correction.game.state.players.map(p=>p.balance),[10000,10000]);
  assert.equal(correction.game.state.rosterAcquisitions?.length||0,0);
});
test('Repeated swaps cap Hiker, Type Bounty and Middleman rewards and undo restores Advance Payment debt',()=>{
  let game=hikers();
  const s=game.state;
  s.players.push({id:'c',inventory:[],balance:-1200,perks:['Middleman']});
  s.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Rock','Ground','Ghost']}}];
  s.lingeringStatuses=['a','c'].map(id=>({type:'advance-payment',id:'advance-'+id,series:'Kanto',gym:2,
    sourceType:'victory-road',status:'active',targetPlayerId:id}));
  function send(playerId,fields) {
    const user=playerId==='a'?'alice':'bob';
    const command={...fields,playerId,expectedVersion:game.version,requestId:'swap-'+game.version};
    const result=transactions.execute(game,user,command,'now');
    assert.ok(result.ok,result.error);
    game=JSON.parse(JSON.stringify(result.game));
    assert.ok(transactions.execute(game,user,command,'retry').duplicate);
    return result.outcome.transactionId;
  }
  for(let i=0;i<6;i++){
    const transactionId=send('a',{command:'offer',draft:{fromPlayerId:'a',toPlayerId:'b',
      pokemon:[{pokemonRecordId:'mon-'+(i%2)}],requested:{pokemon:[{pokemonRecordId:'mon-'+(1-i%2)}]}}});
    send('b',{command:'accept',transactionId});
    assert.deepEqual(game.state.players.map(p=>p.balance),i===0?[10625,11250,-700]:[11250,12500,-700]);
    assert.equal(game.state.rosterAcquisitions.length,2*(i+1));
  }
  assert.equal(game.state.moneyLedger.length,9);
  for(let i=0;i<12;i++){
    const decision=game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
    const result=undo.execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'undo-'+i,expectedVersion:game.version},'later');
    assert.ok(result.ok,result.error);
    game=JSON.parse(JSON.stringify(result.game));
  }
  assert.deepEqual(game.state.players.map(p=>p.balance),[10000,10000,-1200]);
  assert.equal(game.state.moneyLedger.length,0);
  assert.equal(game.state.rosterAcquisitions?.length||0,0);
});
test('Automatic loan return across Series and uninterrupted carryover grant no acquisition or Field Work', () => {
  const game=hikers();
  game.state.rosterLoans=[{id:'loan',pokemonId:'mon-0',status:'active',originalLenderId:'b'}];
  const next=structuredClone(game);
  next.state.series='Johto';next.state.gym=1;
  Object.assign(next.state.rosterLoans[0],{status:'completed',returnResult:'returned'});
  next.state.pokemonRecords[0].trainerId='b';
  history.record(game,next,'boundary',{id:'series-change'});
  assert.equal(next.state.rosterAcquisitions,undefined);
  assert.equal(next.state.moneyLedger,undefined);
});

const donorIds=game=>require('../team-rule-context').sharedMovepoolSlots(game.state,'a').map(p=>p?.id??null);
for(const secondary of [false,true])test('Shared Movepool private exact copies and server lock · secondary '+secondary,()=>{
  const g=require('./class-elemental-fixture')('Birdkeeper',1,secondary),s=g.state;
  g.members.push({userId:'watch',role:'spectator'},{userId:'bob',role:'player'});
  s.players.push({id:'b',name:'Bob',siteUserId:'bob',inventory:[]});
  s.pokemonRecords[0].name='Pidgey';
  for(const id of ['donor1','donor2'])s.pokemonRecords.push({...s.pokemonRecords[0],name:'Gyarados',id});
  s.rosterAcquisitions=s.pokemonRecords.map(p=>({playerId:'a',pokemonId:p.id,types:['Flying']}));
  s.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Aqua Tail'];
  const {project}=require('../effect-delivery'),full=user=>require('../private-gameplay-delivery').project(g,user).effectStatus;
  const abilityId='birdkeeper.shared-movepool';
  const row=()=>project(g,'alice').byPlayer[0].rows.find(r=>r.key==='class:'+abilityId);
  assert.deepEqual(project(g,'alice'),full('alice'));
  assert.equal(row().reason,'Newest first · Gyarados · Copy 2 / Gyarados · Copy 1 / Pidgey');
  for(const user of ['bob','host','watch']){
    assert.doesNotMatch(JSON.stringify([project(g,user),full(user)]),/Newest first|donor1|Copy 2/);
  }
  const lock={command:'submit-team',playerId:'a',gymId:'Kanto:G3',buildId:'draft',requestId:'lock',expectedVersion:g.version};
  const submit=(game,user='alice')=>require('../player-team-commands').execute(game,user,lock,new Date().toISOString());
  assert.equal(submit(g,'host').status,403);
  const accepted=submit(g);
  assert.ok(accepted.ok,accepted.error);
  assert.equal(submit(JSON.parse(JSON.stringify(accepted.game))).duplicate,true);
  const source=require('../class-ability-source').forNative(s,'a',abilityId);
  require('../class-permafrost').freeze(s,{playerId:'b',instanceId:'ice',targetId:'a',targetInstanceId:source.instanceId,abilityId},'freeze');
  assert.equal(row().status,'blocked');
  assert.doesNotMatch(row().reason,/Gyarados/);
  assert.equal(submit(g).ok,false);
});
test('Shared Movepool refreshes exact donors, retains vacant slots, and checks TM ownership', () => {
  let game=hikers();
  game.state.players[0].trainerClass='Birdkeeper';
  for(const name of ['Pidgey','Skarmory','Gyarados','Butterfree','Hoothoot'])game=receive(game,name,name,'a',name).game;
  const shared=()=>{
    const s=game.state,p=s.players[0],target=s.pokemonRecords.find(row=>row.id==='Pidgey');
    return require('../server-team-rules').createAccess(s).moveOptionsForPokemon(target,p)
      .filter(m=>m.sourceLabel?.startsWith('Shared Movepool'));
  };
  assert.ok(shared().some(m=>m.name==='Aqua Tail'&&m.assignable));
  const tm=shared().find(m=>m.source==='tm-unowned'&&!m.assignable);
  assert.ok(tm);
  const inventory=game.state.players[0].inventory;
  inventory.push({id:'shared-tm',type:'TM',name:tm.name,moveName:tm.name});
  assert.ok(shared().some(m=>m.name===tm.name&&m.assignable&&m.inventoryRecordId==='shared-tm'));
  inventory.pop();
  assert.ok(shared().some(m=>m.name===tm.name&&!m.assignable));
  game.state.players[0].trainerClass='Fisherman';
  assert.deepEqual(shared(),[]);
  game.state.players[0].trainerClass='Birdkeeper';
  game=receive(game,'Gyarados','Gyarados','b','leaves').game;
  assert.deepEqual(donorIds(game),['Hoothoot','Butterfree',null]);
  assert.ok(shared().every(m=>!m.sourceLabel.endsWith('Gyarados')&&!m.sourceLabel.endsWith('Skarmory')));
  game=receive(game,'Gyarados','Gyarados','a','returns').game;
  assert.deepEqual(donorIds(game),['Gyarados','Hoothoot','Butterfree']);
  assert.ok(shared().some(m=>m.name==='Aqua Tail'&&m.assignable));
  assert.ok(shared().some(m=>m.sourceLabel.endsWith('Butterfree')));
  assert.ok(shared().every(m=>!m.sourceLabel.endsWith('Skarmory')));
});

test('Prospect Showcase uses this recipient’s acquisition date after a trade or Legacy retrieval',()=>{
  const s=hikers().state,p=s.pokemonRecords[0];
  const eligible=()=>require('../modifier-party-history').recentAcquisition(s,p,'a');
  s.gym=4;s.rosterAcquisitions=[{series:s.series,gym:2,pokemonId:p.id,playerId:'a'}];
  assert.equal(eligible(),true);
  s.rosterAcquisitions.push({series:s.series,gym:4,pokemonId:p.id,playerId:'a'});
  assert.equal(eligible(),false);
});

test('Bug Catcher buys Web Harvest after a trade using owner authority and can undo the purchase',()=>{
  const game=hikers(),buyer=game.state.players[0];
  buyer.trainerClass='Bug Catcher';
  const trade=transactions.execute(game,'alice',{command:'offer',playerId:'a',requestId:'offer',expectedVersion:game.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}},'now').game;
  const settled=transactions.execute(trade,'bob',{command:'accept',playerId:'b',transactionId:trade.state.transactions[0].id,
    requestId:'accept',expectedVersion:trade.version},'now').game;
  const harvest=require('../acquisition-reward-choices');
  const [option]=harvest.offers(settled,'a');
  assert.equal(option?.pokemonId,'mon-1');
  const body={command:'acquisition-harvest',playerId:'a',choice:'take',pokemonId:option.pokemonId,sourceId:option.sourceId,
    expectedVersion:settled.version,requestId:'harvest'};
  const api=require('../roster-commands');
  assert.equal(api.execute(settled,'bob',body,'now').status,403);
  const taken=api.execute(settled,'alice',body,'now');
  assert.equal(taken.ok,true,taken.error);
  assert.equal(taken.game.state.players[0].balance,8000);
  const loaded=JSON.parse(JSON.stringify(taken.game));
  assert.equal(api.execute(loaded,'alice',body,'later').duplicate,true);
  assert.equal(harvest.offers(loaded,'a').length,0);
  const corrected=undo.execute(loaded,'host',{command:'undo',decisionId:loaded.undoFoundation.decisions.at(-1).id,
    expectedVersion:loaded.version,requestId:'correction'},'later');
  assert.equal(corrected.ok,true,corrected.error);
  assert.equal(corrected.game.state.players[0].balance,10000);
  assert.equal(harvest.offers(corrected.game,'a').length,1);
});

test('A traded Flying Pokémon opens the Birdkeeper’s own Flock choice; host undo restores the allowance and replay',()=>{
  const original=hikers(),buyer=original.state.players[0];
  buyer.trainerClass='Birdkeeper';
  original.state.pokemonRecords[1].currentSpecies=original.state.pokemonRecords[1].name='Pidgey';
  const trade=transactions.execute(original,'alice',{command:'offer',playerId:'a',requestId:'o',expectedVersion:original.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}},'now').game;
  let game=transactions.execute(trade,'bob',{command:'accept',playerId:'b',transactionId:trade.state.transactions[0].id,
    requestId:'a',expectedVersion:trade.version},'now').game;
  const offers=g=>require('../acquisition-reward-choices').offers(g,'a',true);
  const api=require('../roster-commands'),[option]=offers(game);
  assert.equal(option?.pokemonId,'mon-1');
  const beforeBonus=donorIds(game);
  assert.equal(beforeBonus[0],'mon-1');
  const claim={command:'acquisition-flock',playerId:'a',sourceId:option.sourceId,pokemonId:option.pokemonId,choice:'take',requestId:'claim',expectedVersion:game.version};
  assert.equal(api.execute(game,'bob',claim,'now').status,403);
  const result=api.execute(game,'alice',claim,'now');assert.equal(result.ok,true,result.error);
  game=JSON.parse(JSON.stringify(result.game));
  const bonus=game.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='flock-bonus');
  assert.ok(bonus);
  assert.equal(game.state.rosterAcquisitions.at(-1).pokemonId,bonus.id);
  assert.equal(donorIds(game)[0],bonus.id);
  assert.equal(api.execute(game,'alice',claim,'now').duplicate,true);
  assert.equal(offers(game).length,0);
  const correction=undo.execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'undo',
    expectedVersion:game.version},'later');
  assert.equal(correction.ok,true,correction.error);
  assert.equal(offers(correction.game).length,1);
  assert.deepEqual(donorIds(correction.game),beforeBonus);
  const replay=api.execute(correction.game,'alice',{...claim,requestId:'replay',expectedVersion:correction.game.version},'later');
  assert.equal(replay.ok,true,replay.error);
  assert.equal(replay.game.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='flock-bonus').name,bonus.name);
});

test('Actor Steel Spark starts at an actual acquisition and cannot be reset by changing Roles',()=>{
 let g=hikers();
 const p=g.state.players[0],roles=require('../class-actor-roles');
 p.trainerClass='Actor';
 g.state.classStateByPlayerId={a:{className:'Actor',instanceId:p.trainerClassInstanceId}};
 g=receive(g,'old','Steelix','a','old').game;
 roles.replace(g.state,'a','mechanic.steel-spark',false,'casting:test');
 assert.equal(g.state.rosterAcquisitions.at(-1).steelSpark,undefined);
 g=receive(g,'first','Charmander','a','first').game;
 assert.equal(g.state.rosterAcquisitions.at(-1).steelSpark.classInstanceId,p.trainerClassInstanceId);
 roles.replace(g.state,'a','mechanic.scrap-metal',false,'steal:test');
 roles.replace(g.state,'a','mechanic.steel-spark',false,'steal:2');
 g=receive(g,'second','Skarmory','a','second').game;
 assert.equal(g.state.rosterAcquisitions.at(-1).steelSpark,undefined);
});
