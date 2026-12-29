'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../class-castform-forecast');
test('first game save accepts an empty roster and still rejects forged Forecast grants',()=>{
  const game={state:null};
  assert.equal(api.snapshotConflict(game,{pokemonRecords:[]}),'');
  assert.ok(api.snapshotConflict(game,{pokemonRecords:[{id:'first',effectBuffs:[{sourceType:'class-castform-forecast'}]}]}));
});
function fixture(secondary=false){
  const game=require('./burn-payout-fixture')(secondary),s=game.state;
  if(secondary)s.doubleMajor.byPlayerId.a.className='Parasol Lady';
  else s.players[0].trainerClass=s.classStateByPlayerId.a.className='Parasol Lady';
  for(const id of ['original','other'])s.pokemonRecords.push({id,trainerId:'a',name:'Castform',status:'Active',source:id==='original'?'Forecast Partner':'Route'});
  s.players.push({id:'c',name:'Third',inventory:[],balance:5000});
  s.pokemonRecords.push({id:'third',name:'Chikorita',trainerId:'c'});
  game.battlePreparationReceipts[0].broughtPokemonByPlayer.push({playerId:'c',pokemonIds:['third']});
  for(const owner of ['a','b'])s.battleRecords.push({id:owner+'-c',series:'Kanto',gym:3,player1Id:'c',player2Id:owner,winnerId:owner,
    player2Pokemon:structuredClone(s.battleRecords[0][owner==='a'?'player1Pokemon':'player2Pokemon']),player1Pokemon:[{pokemonId:'third',pokemonName:'Chikorita'}]});
  delete game.latestCompletedBattleTargets;
  assert.equal(require('../completed-battle-targets').recordCompletion(game,'Kanto',3).ok,true);
  return game;
}
const load=g=>JSON.parse(JSON.stringify(g));
function report(g){
  const {sourceId,instanceId}=api.context(g,'a');
  return {command:'castform-forecast',choice:'report',requestId:'report',playerId:'a',expectedVersion:g.version,sourceId,instanceId,pokemonId:'other',
    observations:[{battleId:'battle',weather:'raindance'},{battleId:'battle',weather:'sunnyday'},{battleId:'a-c',weather:'sandstorm'},{battleId:'a-c',weather:'raindance'}]};
}
const review=(g,choice='confirm')=>({command:'castform-forecast',playerId:'a',choice,requestId:choice,reportId:g.castformForecastReports[0].id,expectedVersion:g.version});
function run(g,c,user='owner'){
  const before=structuredClone(g),r=api.execute(g,user,c);
  assert.deepEqual(g,before);
  assert.equal(r.ok,true,r.error);
  return load(r.game);
}
function reverse(g){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  assert.equal(api.reason(g,d),'');
  api.reverse(g,d);d.status='undone';
}
for(const secondary of [false,true])test('Castform Forecast: exact benched recipient, own matchups, report review, persistence and undo '+secondary,()=>{
  const g=fixture(secondary),c=report(g);
  assert.equal(api.blocksExit(g),true);
  assert.deepEqual(api.view(g,'owner').choices[0].battles.map(b=>b.id),['battle','a-c']);
  assert.equal(api.view(g,'host').choices.length,0);
  assert.equal(api.execute(g,'host',c).status,403);
  for(const override of [{pokemonId:'bug'},{instanceId:'fake'},{expectedVersion:0},{observations:[{battleId:'b-c',weather:'raindance'}]},{observations:[{battleId:'battle',weather:'Rain'}]}])
    assert.equal(api.execute(g,'owner',{...c,...override}).ok,false);
  const pending=run(g,c),approve=review(pending);
  assert.equal(api.view(pending,'stranger').reports.length,0);
  assert.equal(api.execute(pending,'owner',c).duplicate,true);
  assert.equal(api.execute(pending,'owner',approve).status,403);
  const changed=load(pending);
  changed.state.pokemonRecords.find(p=>p.id==='other').trainerId='b';
  assert.equal(api.execute(changed,'host',approve).ok,false);
  const returned=run(changed,review(changed,'return'),'host');
  assert.equal(api.view(returned,'owner').choices[0].targets.length,1);
  const awarded=run(pending,approve,'host');
  assert.equal(api.blocksExit(awarded),false);
  assert.equal(api.execute(awarded,'host',approve).duplicate,true);
  assert.equal(api.execute(awarded,'owner',{...c,requestId:'new',expectedVersion:awarded.version}).ok,false);
  assert.equal(awarded.state.pokemonRecords.find(p=>p.id==='original').effectBuffs,undefined);
  const buffs=awarded.state.pokemonRecords.find(p=>p.id==='other').effectBuffs;
  assert.equal(buffs.length,1);assert.equal(buffs[0].amount,6);
  reverse(awarded);assert.equal(api.blocksExit(awarded),true);
  assert.deepEqual(awarded.state.pokemonRecords,g.state.pokemonRecords);
  reverse(awarded);assert.equal(api.view(awarded,'owner').choices.length,1);
});
test('One permanent Forecast application charges Tax Collector once and resists forged saves',()=>{
  const g=fixture(),tax=require('../perk-tax-collector');
  g.state.players[1].perks=['Tax Collector'];tax.open(g.state);
  tax.current(g.state).marks.push({id:'forecast-mark',playerId:'b',targetId:'a',status:'active'});
  const pending=run(g,report(g)),done=run(pending,review(pending),'host');
  const d=done.undoFoundation.decisions.at(-1);
  assert.equal(tax.current(done.state).charges.length,1);
  assert.equal(done.state.players[0].balance,4250);
  assert.ok(api.snapshotConflict(g,done.state));
  assert.ok(api.snapshotConflict(done,g.state));
  assert.equal(api.snapshotConflict(done,load(done.state)),'');
  tax.reverse(done,d.taxCollector);reverse(done);
  assert.equal(done.state.players[0].balance,5000);
  assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);
});
test('HTTP Forecast blocks early advancement, hides reports, rejects forged Levels and retries once',async()=>{
  const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('castform-http');
  try{
    const room=await require('./class-d-payout-fixture').seed(server,'castform-http','castform-http-');
    const game=room.read(),f=fixture();
    f.state.players[0].siteUserId=room.owner.body.user.id;
    f.state.players[1].siteUserId=room.other.body.user.id;
    Object.assign(game,{state:f.state,battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets});
    room.write(game);
    const post=(cmd,auth)=>room.request(room.base+'/player-teams',cmd,auth.cookie);
    const save=(state,g)=>room.request(room.base+'/state',{state,expectedVersion:g.version},room.host.cookie,'PUT');
    const cmd=report(game);
    assert.equal((await post(cmd,room.host)).status,403);
    const response=await post(cmd,room.owner);
    assert.equal(response.status,200,JSON.stringify(response.body));
    assert.equal((await post(cmd,room.owner)).body.duplicate,true);
    const pending=room.read(),advance=load(pending.state);
    advance.phaseState['Kanto:G3'].currentPhase='shop';
    assert.match((await save(advance,pending)).body.error,/Castform Forecast/);
    const rival=await room.request(room.base+'/state',null,room.other.cookie);
    assert.equal(rival.status,200);
    // The public Activity Log shares the decision ID. Matchup observations stay private.
    assert.doesNotMatch(JSON.stringify(rival.body),/castformForecastReports|castformForecastReceipts|"weather":"raindance"/);
    const confirm=review(room.read());
    assert.equal((await post({...confirm,expectedVersion:confirm.expectedVersion-1},room.host)).status,409);
    assert.equal((await post(confirm,room.owner)).status,403);
    const accepted=await post(confirm,room.host);
    assert.equal(accepted.status,200,JSON.stringify(accepted.body));
    assert.equal((await post(confirm,room.host)).body.duplicate,true);
    const done=room.read(),forged=load(done.state);
    forged.pokemonRecords.find(p=>p.id==='other').effectBuffs[0].amount=600;
    assert.equal((await save(forged,done)).status,409);
    assert.equal(room.read().state.pokemonRecords.find(p=>p.id==='other').effectBuffs[0].amount,6);
  }finally{await F.stopTemporaryServer(server);}
});

test('Castform Forecast: zero weather, no eligible Castform, suppression and phase boundary',()=>{
  const g=fixture(),pending=run(g,{...report(g),observations:[],pokemonId:''});
  const done=run(pending,review(pending),'host');
  assert.equal(api.blocksExit(done),false);
  assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);
  g.state.classStateByPlayerId.a.frozenAbilities=[{abilityId:'parasol-lady.castform-forecast',instanceId:'electric'}];
  assert.equal(api.blocksExit(g),false);
  delete g.state.classStateByPlayerId.a.frozenAbilities;
  g.state.phaseState['Kanto:G3'].currentPhase='shop';assert.equal(api.blocksExit(g),false);
  g.state.phaseState['Kanto:G3'].currentPhase='battle-results';
  for(const p of g.state.pokemonRecords)if(p.name==='Castform')p.status='Released';
  assert.equal(api.blocksExit(g),false);
});
