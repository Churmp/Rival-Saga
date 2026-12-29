'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {forOwner}=require('../effect-availability');
const routes=require('../route-encounter-commands');
const {fixture}=require('./route-encounter-test-fixture');
const now='2026-12-21T12:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const quick={playerId:'a',command:'quick-ball',tokenId:'quick',targetId:'b',releaseId:'a',expectedVersion:1,requestId:'play'};
function read(game,user,player,key){
  const before=structuredClone(game),view=forOwner(game,user,player,now);
  assert.deepEqual(game,before);
  assert.equal(view.version,game.version);
  assert.deepEqual(forOwner(reload(game),user,player,now),view);
  return view.rows.find(row=>row.key===key);
}
const ball=g=>read(g,'actor','a','token:quick-ball-token');
const presence=(g,user='target')=>read(g,user,'b','class:ace-trainer.untouchable');
function undo(g){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  const result=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},now);
  assert.ok(result.ok,result.error);
  return reload(result.game);
}
function ace(){
  const g=fixture();
  Object.assign(g.state.players[1],{siteUserId:'target',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.members.push({userId:'target'});
  g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presenceGymKey:'Kanto:G3',presence:2}};
  return g;
}
test('only the controller can inspect exact copies and private status',()=>{
  const g=ace();
  for(const user of ['','host','target','unknown'])assert.equal(forOwner(g,user,'a'),undefined);
  assert.equal(forOwner(g,'actor','b'),undefined);
  g.members.find(r=>r.userId==='actor').roomMode='spectator';
  assert.equal(forOwner(g,'actor','a'),undefined);
});
test('Quick Ball groups fresh copies and validates each exact instance',()=>{
  const g=fixture(),bag=g.state.players[0].inventory;
  bag[0].reserved=true;
  bag.push({id:'other',name:'Quick Ball'});
  assert.deepEqual(ball(g).tokenIds,['other']);
  assert.equal(routes.execute(g,'actor',quick,now).ok,false);
  assert.equal(routes.execute(g,'actor',{...quick,tokenId:'other'},now).ok,true);
  g.state.players[1].inventory.push({id:'other',name:'Quick Ball'});
  assert.equal(ball(g).available,false);
});
test('blocked phase, missing release, ambiguous target and Payday agree with commands',()=>{
  for(const change of [
    s=>s.currentPhase='teamBuild',
    s=>s.pokemonRecords[0].status='Released',
    s=>s.pokemonRecords.push({...s.pokemonRecords[1]}),
    s=>s.lingeringStatuses=[{id:'p',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3}]
  ]){
    const g=fixture();change(g.state);
    assert.equal(ball(g).available,false);
    assert.equal(routes.execute(g,'actor',quick,now).ok,false);
  }
});
for(const protect of [false,true])test('Quick Ball into Presence, reload, retry and host reversal '+protect,()=>{
  const g=ace();
  assert.equal(ball(g).status,'ready');
  assert.equal(presence(g).status,'waiting');
  const played=routes.execute(g,'actor',quick,now);
  assert.ok(played.ok,played.error);
  const saved=reload(played.game);
  assert.equal(ball(saved),undefined);
  assert.ok(routes.execute(saved,'actor',quick,now).duplicate);
  const row=presence(saved);
  assert.equal(row.status,'decision');
  assert.equal(row.remainingCharges,2);
  const input={playerId:'b',activityId:row.activityId,protect,requestId:'choice',expectedVersion:saved.version};
  const choose=require('../class-presence-choice').execute;
  assert.equal(choose(saved,'target',{...input,expectedVersion:-1},now).status,409);
  const done=choose(saved,'target',input,now);
  assert.ok(done.ok,done.error);
  assert.ok(choose(done.game,'target',input,now).duplicate);
  assert.equal(presence(done.game).remainingCharges,protect?1:2);
  assert.equal(done.game.state.pokemonRecords[1].trainerId,protect?'b':'a');
  const restored=undo(done.game);
  assert.deepEqual(ball(restored),ball(g));
  assert.deepEqual(presence(restored),presence(g));
});
test('passive EV bonuses mirror capacity and disappear on suppression or Class loss',()=>{
  const g=ace(),s=g.state,record=s.classStateByPlayerId.b;
  const readElite=()=>read(g,'target','b','class:ace-trainer.elite-conditioning');
  record.eliteConditioning={series:'Kanto',gym:2,bySpecies:{pikachu:100}};
  assert.deepEqual(readElite().bonuses,[{pokemonId:'b',amount:100}]);
  assert.equal(readElite().available,false);
  record.frozenAbilities=[{abilityId:'ace-trainer.elite-conditioning',instanceId:'ace'}];
  assert.equal(readElite().status,'blocked');
  assert.equal(readElite().bonuses,undefined);
  s.players[1].trainerClass='Sage';
  assert.equal(readElite(),undefined);
});
test('zero earned, exhausted, expired and stale counters are distinct',()=>{
  const g=ace(),record=g.state.classStateByPlayerId.b;
  Object.assign(record,{presencePreviousWins:0,presence:0});
  assert.equal(presence(g).status,'empty');
  record.presencePreviousWins=4;
  assert.equal(presence(g).status,'spent');
  record.presenceExpiredGymKey='Kanto:G3';
  assert.equal(presence(g).status,'expired');
  g.state.gym=4;
  assert.equal(presence(g).remainingCharges,undefined);
});
test('secondary Ace sees each Fully Paralyzed decision separately',()=>{
  let g=require('./paralysis-bounty-fixture')();
  Object.assign(g.state.players.find(p=>p.id==='b'),{siteUserId:'defender',inventory:[{id:'held',type:'ITEM',name:'Leftovers'}]});
  g.members.push({userId:'defender',role:'player'});
  Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
  const declaration=require('../class-fully-paralyzed-command').execute(g,'owner',{requestId:'declare',expectedVersion:g.version,playerId:'a',
    selections:[{playerId:'b',resources:{pokemon:'rival',item:'held'}}]});
  g=require('./referee-response-fixture').passAll(declaration.game);
  const activityId=g.state.interactionEvents[0].id;
  g=require('../referee-auto-resolution').advance(g,activityId).game;
  for(const protect of [false,true]){
    const row=presence(g,'defender');
    assert.equal(row.activityId,activityId);
    assert.match(row.reason,protect?/inventory/:/Pokémon/);
    const input={playerId:'b',activityId,protect,requestId:'answer'+protect,expectedVersion:g.version,...(protect?{}:{pokemonIds:[]})};
    g=reload(require('../class-presence-choice').execute(g,'defender',input).game);
  }
  assert.equal(presence(g,'defender').remainingCharges,0);
  assert.match(presence(undo(g),'defender').reason,/inventory/);
});
test('Appraise Collection uses native candidates, spend history, retry and undo',()=>{
  const g=require('./fighting-draw-producer-fixture')('trade'),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c'});
  s.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  const app=game=>read(game,'alice','a','class:collector.appraise-collection');
  s.rosterAcquisitions=[];
  assert.equal(app(g).available,false);
  for(const p of s.pokemonRecords)p.name=p.currentSpecies='Pikachu';
  s.rosterAcquisitions=s.pokemonRecords.map(p=>({playerId:p.trainerId,pokemonId:p.id,decisionId:'get'+p.id,
    types:['Electric'],species:'pikachu',series:'Kanto',gym:3,phase:'action',rewardKeys:[]}));
  assert.equal(app(g).status,'ready');
  const input={command:'appraise-collection',playerId:'a',sourceId:app(g).sourceId,pokemonId:'mon-1',owner:'b',
    choice:'cash',requestId:'use',expectedVersion:g.version};
  const execute=require('../player-team-commands').execute;
  const result=execute(g,'alice',input,now);
  assert.ok(result.ok,result.error);
  assert.equal(app(result.game).status,'spent');
  assert.ok(execute(reload(result.game),'alice',input,now).duplicate);
  assert.deepEqual(app(undo(result.game)),app(g));
});
