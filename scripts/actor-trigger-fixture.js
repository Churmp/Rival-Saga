'use strict';
const assert=require('node:assert/strict');
const trial='dragon-tamer.dragon-trial',fairy='fairy-tale-girl.fairy-tale-transformation';
const reload=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const gym=s=>s.series+':G'+s.gym;
function cast(game,playerId,abilityId){
  const s=game.state,gymId=gym(s),player=s.players.find(p=>p.id===playerId);
  game.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'},{userId:'other',role:'player'}];
  Object.assign(player,{trainerClass:'Actor',trainerClassInstanceId:'actor',siteUserId:'owner'});
  (s.classStateByPlayerId||={})[playerId]={className:'Actor',instanceId:'actor',spotlight:2};
  s.currentPhase=s.phase='start';
  s.phaseState={[gymId]:{currentPhase:'start',flowState:'preGym'}};
  return done(require('../player-team-commands').execute(game,'owner',{command:'casting-call',abilityId,playerId,
    gymId,requestId:'cast',expectedVersion:game.version},new Date().toISOString()));
}
function dragons(){
  const game=cast(require('./class-d-payout-fixture').fixture(),'ninja',trial),s=game.state;
  s.players[1].siteUserId='other';
  s.currentPhase=s.phase='shop';
  s.phaseState[gym(s)]={currentPhase:'shop',flowState:'shopping'};
  const team=s.battleTeams[gym(s)].ninja;
  for(const [i,name] of ['Dratini','Gible','Rayquaza'].entries()){
    const p=s.pokemonRecords[i];
    p.name=p.currentSpecies=p.acquiredSpecies=name;
    team.lockedSlots[i].selectedBattleSpecies=name;
    for(const b of s.battleRecords.filter(r=>r.player1Id==='ninja'))Object.assign(b.player1Pokemon[i],{kos:2,pokemonName:name});
  }
  return game;
}
function end(g,patch={}){
  const previous=reload(g.state);
  g.state.phaseState[gym(g.state)].flowState='endGym';
  require('../class-dragon-trial').settle(g,previous,patch,new Date().toISOString());
  return reload(g);
}
function silence({shield=false,second=false}={}){
  const base=require('./referee-response-fixture').undeclaredFixture(),b=base.state;
  const [event]=b.interactionEvents,[spent]=b.tokenConsumptions;
  b.interactionEvents=[];b.tokenConsumptions=[];b.liveTable={};base.activity=[];
  b.log=[];
  const g=cast(base,'b',fairy),s=g.state;
  s.phase=s.currentPhase='battle';
  s.phaseState[gym(s)]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation',
    revisionWindows:[],revisionOperations:[]}};
  s.players[0].siteUserId='other';
  for(const p of s.players){p.name='Trainer '+p.id;p.balance=5000;}
  s.pokemonRecords=['b',second?'b':'c'].map((trainerId,i)=>({trainerId,id:'gible'+i,name:'Gible',status:'Active',rosterType:'Active'}));
  require('../team-rule-context').syncOwnershipLists(s);
  Object.assign(event,{title:'Silencing',phase:'battle',targetPlayerId:'b'});
  Object.assign(event.payload,{tokenId:'silencing-curse',tokenName:'Silencing',targetPokemonId:'gible0',targetPlayerId:'b',speciesName:'Gible'});
  Object.assign(spent,{tokenDefinitionId:'silencing-curse',tokenName:'Silencing'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'silencing-curse',name:'Silencing'});
  s.interactionEvents=[event];s.tokenConsumptions=[spent];s.liveTable.currentPendingEventId=event.id;
  g.activity=[reload(event)];
  g.refereeDeclarationReceipts={[event.id]:{identity:JSON.stringify([event.id,spent.id,event.actorPlayerId])}};
  if(shield)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'gible0',sourceEffectId:'shield'},
    {series:s.series,gym:s.gym,makeId:()=>'shield'});
  return g;
}
function resolve(g){
  const ready=require('./referee-response-fixture').passAll(g);
  return done(require('../referee-resolution-command').apply(ready,{activityId:'root',promptId:'event:root',
    playerId:'a',requestId:'silence',expectedVersion:ready.version},new Date().toISOString()));
}
module.exports={trial,fairy,dragons,end,silence,resolve,done,reload};
