'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const grit=require('../class-beginners-grit'),cmd=require('../player-team-commands'),undo=require('../undo-commands');
const now='2026-12-14T19:00:00Z';
function fixture(){
  const g=require('./family-business-fixture').fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
  const before={...s,battleRecords:[]};grit.capture(g,before);return g;
}
function choose(g,record='record',id='out',req='choose',user='actor'){
  return cmd.execute(g,user,{command:'beginners-grit',playerId:'a',recordId:record,pokemonId:id,requestId:req,expectedVersion:g.version},now);
}
test('two recorded losses can reward the same brought Pokémon; undo restores the exact loss and retry grants once',()=>{
  let g=fixture(),s=g.state;assert.deepEqual(grit.view(g,'a')[0].pokemon.map(p=>p.id),['out']);
  const initial=structuredClone(s),second=structuredClone(s.battleRecords[0]);second.id='second';second.scheduledBattleId='match2';
  s.battleRecords.unshift(second);s.battleSchedules['Kanto:G3'].generatedBattles.push({...s.battleSchedules['Kanto:G3'].generatedBattles[0],id:'match2',battleRecordId:'second'});
  grit.capture(g,initial);grit.capture(g,initial);assert.equal(g.gritLosses.length,2);
  assert.equal(choose(g,'record','other').status,409);assert.equal(choose(g,'record','out','host','host').status,403);
  const first=choose(g);assert.ok(first.ok,first.error);g=JSON.parse(JSON.stringify(first.game));
  assert.equal(choose(g).duplicate,true);const next=choose(g,'second','out','two');assert.ok(next.ok,next.error);g=next.game;
  assert.equal(g.state.pokemonRecords[0].effectBuffs.filter(b=>b.amount===1).length,2);assert.equal(grit.view(g,'a').length,0);
  assert.ok(grit.snapshotConflict(g,{...g.state,battleRecords:[]}));
  const d=g.undoFoundation.decisions.at(-1),u=undo.execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo'},now);assert.ok(u.ok,u.error);
  assert.deepEqual(grit.view(u.game,'a').map(o=>o.recordId),['second']);
  assert.equal(u.game.state.pokemonRecords[0].effectBuffs.length,1);
});
test('unearned, corrected or unverified loss produces no choice',()=>{
  const g=fixture(),s=g.state;assert.deepEqual(grit.view(g,'b'),[]);
  s.battleRecords[0].undone=true;assert.deepEqual(grit.view(g,'a'),[]);
  s.battleRecords[0].undone=false;g.gritLosses=[];s.battleRecords[0].player1Pokemon=[{pokemonId:'other'}];
  grit.capture(g,{...s,battleRecords:[]});assert.deepEqual(grit.view(g,'a'),[]);
});

test('saving a completed scheduled battle opens a private Grit choice only for the losing owner',async()=>{
  const testServer=require('./token-controller-test-fixture'),server=await testServer.startTemporaryServer('grit-capture');
  try{
    const id='grit-loss',account=await require('./school-of-fish-fixture').seed(server,id);
    const {host,owner,request,read,write}=account,g=read(),f=require('./family-business-fixture').fixture(),s=f.state;
    g.battlePreparationReceipts=f.battlePreparationReceipts;g.state={...g.state,...s};
    Object.assign(g.state.players[0],{siteUserId:owner.body.user.id,trainerClass:'Youngster'});
    g.state.classStateByPlayerId.a.className='Youngster';
    const record=g.state.battleRecords.shift(),match=g.state.battleSchedules['Kanto:G3'].generatedBattles[0];
    match.status='Not Started';delete match.battleRecordId;write(g);
    const base='/api/games/'+id,loaded=await request(base+'/state',null,host.cookie);
    const changed=loaded.body.state;changed.battleRecords.unshift(record);
    Object.assign(changed.battleSchedules['Kanto:G3'].generatedBattles[0],{battleRecordId:record.id,status:'Completed'});
    const saved=await request(base+'/state',{state:changed,expectedVersion:g.version},host.cookie,'PUT');
    assert.equal(saved.status,200,JSON.stringify(saved.body));assert.deepEqual(saved.body.beginnersGritOptions,[]);
    const ownView=(await request(base+'/player-view',null,owner.cookie)).body.private;
    assert.equal(ownView.beginnersGritOptions[0].recordId,'record');
    assert.deepEqual((await request(base+'/player-view',null,host.cookie)).body.private.beginnersGritOptions,[]);
    assert.equal(read().gritLosses.length,1);
  }finally{await testServer.stopTemporaryServer(server);}
});
test('Role Model and the MVP Race share the Gym score, KO and name order',()=>{
  const stats=require('../pokemon-mvp-stats'),g=fixture(),s=g.state;
  const ranked=[...stats.derivePokemonStats(s,{series:s.series,gym:s.gym}).values()].sort(stats.compareByMvp);
  for(const [playerId,mvp] of stats.gymMvps(s))assert.equal(mvp.id,ranked.find(p=>p.trainerId===playerId).id);
  const a={kills:1,battlesWon:1,gymsBrought:1,gymsOnRoster:1,deaths:0,battlesLost:0,gymsBenched:0,name:'Zubat'};
  assert.ok(stats.compareByMvp({...a,kills:3,deaths:3},a)<0);
  assert.ok(stats.compareByMvp({...a,name:'Abra'},a)<0);
});

test('Gym End freezes the exact brought Pokémon, rival MVP and ten-KO qualifying identity; phase undo restores the previous record',()=>{
 const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
 s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
 s.currentPhase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
 s.battleRecords[0].player1Pokemon[0].kos=10;
 s.battleRecords[0].player1Pokemon[1].kos=9;
 const prior=structuredClone(g),patch={};s.phaseState['Kanto:G3'].flowState='endGym';
 const end=require('../class-youngster-gym-end');end.settle(g,prior.state,patch,now);end.settle(g,prior.state,patch,now);
 assert.equal(patch.log.length,1);assert.deepEqual(s.youngsterGymRewards.a.broughtIds,['bug','ground']);
 assert.deepEqual(s.youngsterGymRewards.a.breakoutIds,['bug']);
 assert.deepEqual(s.youngsterGymRewards.a.rivalMvps,[{playerId:'b',pokemonId:'rival',name:'Scyther'}]);
 const boundary=require('../referee-boundary-undo'),loaded=JSON.parse(JSON.stringify(g));
 const d=boundary.capture(prior,loaded,{id:'end',type:'gameflow-advance'},patch);
 assert.ok(d);assert.equal(boundary.reason(loaded,d),'');boundary.reverse(loaded,d,now);
 assert.equal(loaded.state.youngsterGymRewards,undefined);
});
