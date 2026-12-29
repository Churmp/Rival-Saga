'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const marked = require('./cursed-mark-fixture');
const {passAll} = require('./referee-response-fixture');
const {seed} = require('./class-d-payout-fixture');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const root = require('../referee-resolution-command');
const effects = require('../token-control-effects');
const now = '2026-12-13T16:30:00.000Z';

function command(game){return {activityId:'root',promptId:'event:root',playerId:'a',requestId:'apply-root',expectedVersion:game.version};}
function sourced(state) {return state.lingeringStatuses.filter(row=>row.isCurse&&row.sourceEffectId==='root');}

function use(game, id, name, extra) {
  const s=game.state, activity=s.interactionEvents[0], consumption=s.tokenConsumptions[0];
  Object.assign(activity.payload,{tokenId:id,tokenName:name,...extra});
  Object.assign(consumption,{tokenDefinitionId:id,tokenName:name});
  Object.assign(consumption.inventoryItem,{tokenDefinitionId:id,name});
  return activity;
}

test('successful Curse extends to an active Mark only and reverses with the original application',()=>{
  const game=passAll(marked()), result=root.apply(game,command(game),now);
  assert.ok(result.ok,result.error);
  const s=result.game.state, statuses=sourced(s);
  assert.equal(statuses.length,2);
  const context={state:s,series:s.series,gym:s.gym,phase:'action'};
  const affected=id=>statuses.some(row=>effects.statusAffectsPokemon(row,s.pokemonRecords.find(mon=>mon.id===id),context));
  assert.equal(affected('abra'),true);
  assert.equal(affected('marked'),true);
  assert.equal(affected('same-species'),false);
  assert.equal(statuses[0].expiresAtGym,statuses[1].expiresAtGym);
  const undo=require('../referee-resolution-undo'), decision=result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game,decision),'');
  undo.reverse(result.game,decision);
  assert.deepEqual(sourced(result.game.state),[]);
  assert.equal(result.game.state.lingeringStatuses.find(row=>row.id==='mark').status,'active');
});

test('the source must resolve successfully and a protected Mark stays unaffected',()=>{
  const blocked=marked(), both=marked();
  effects.resolveSubstitutePlacement(blocked.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,now});
  effects.resolveSubstitutePlacement(both.state,{targetPokemonId:'marked'},{series:'Kanto',gym:1,now});
  for(const [game,originalFailed] of [[blocked,true],[both,false]]){
    const ready=passAll(game), result=root.apply(ready,command(ready),now);
    assert.ok(result.ok,result.error);
    assert.equal(sourced(result.game.state).some(row=>row.targetPokemonId==='marked'),false);
    assert.equal(result.resolution.result,originalFailed?'noEffect':'resolved');
  }
  const lost=marked();
  lost.state.players[0].trainerClassInstanceId='different';
  const passed=passAll(lost), result=root.apply(passed,command(passed),now);
  assert.ok(result.ok,result.error);
  assert.equal(sourced(result.game.state).length,1);
});

test('Devolve creates the marked overlay without changing another copy of the same species',()=>{
  const game=marked(), s=game.state;
  for(const mon of s.pokemonRecords.filter(row=>['marked','same-species'].includes(row.id)))mon.name='Raticate';
  s.pokemonRecords.find(row=>row.id==='abra').name='Kadabra';
  use(game,'devolve-token','Devolve',{speciesName:'Kadabra',selectedRosterInstanceIds:['abra'],targetPokemonName:'Kadabra'});
  const ready=passAll(game), result=root.apply(ready,command(ready),now);
  assert.ok(result.ok,result.error);
  const roster=result.game.state.pokemonRecords;
  assert.equal(roster.find(row=>row.id==='abra').temporarySpeciesOverlay.speciesName,'Abra');
  assert.equal(roster.find(row=>row.id==='marked').temporarySpeciesOverlay.speciesName,'Rattata');
  assert.equal(roster.find(row=>row.id==='same-species').temporarySpeciesOverlay,undefined);
  const undo=require('../referee-resolution-undo'), decision=result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game,decision),'');
  undo.reverse(result.game,decision);
  assert.ok(result.game.state.pokemonRecords.every(row=>!row.temporarySpeciesOverlay));
});

test('ordinary Foresight retains five declaration targets and adds only marked exact private set evidence',()=>{
  const game=marked(), s=game.state;
  s.pokemonRecords.push({id:'fifth',name:'Pikachu',trainerId:'c',status:'Active',rosterType:'Active'});
  const targets=['abra','other','same-species','fifth','sixth'];
  s.pokemonRecords.push({id:'sixth',name:'Ekans',trainerId:'c',status:'Active',rosterType:'Active'});
  const activity=use(game,'foresight-curse','Foresight',{targetPokemonIds:targets});
  const ready=passAll(game), result=root.apply(ready,command(ready),now);
  assert.ok(result.ok,result.error);
  const marker=result.game.privateGameplayRecords.find(row=>row.kind==='foresight-marker');
  assert.deepEqual(marker.selectedRosterInstanceIds,targets);
  assert.deepEqual(marker.markedRosterInstanceIds,['marked']);
  const next=result.game, nextState=next.state;
  nextState.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'teamPreview',teamPreviewRevealedAt:now}};
  nextState.battleTeams={'Kanto:G1':{c:{locked:true,lockedSlots:[{pokemonRecordId:'marked',selectedBattleSpecies:'Rattata',setSnapshot:{ability:'Run Away'}}]}}};
  next.serverLockedTeams={'Kanto:G1':['c']};
  const disclosure=require('../foresight-private').settlePreview(next,now);
  assert.ok(disclosure.ok,disclosure.error);
  const report=require('../foresight-private').project(next,'host')[0];
  assert.deepEqual(report.targets.map(row=>row.pokemonRecordId),['marked']);
  assert.equal(require('../foresight-private').project(next,'third').length,0);
  assert.equal(activity.payload.targetPokemonIds.length,5);
});

test('a Mark does not reapply Foresight to an original target whose Substitute blocked it',()=>{
  const game=marked(), s=game.state;
  s.pokemonRecords.push({id:'fifth',name:'Pikachu',trainerId:'c',status:'Active',rosterType:'Active'});
  const targets=['abra','other','same-species','marked','fifth'];
  effects.resolveSubstitutePlacement(s,{targetPokemonId:'marked'},{series:'Kanto',gym:1,now});
  use(game,'foresight-curse','Foresight',{targetPokemonIds:targets});
  const ready=passAll(game), result=root.apply(ready,command(ready),now);
  assert.ok(result.ok,result.error);
  assert.equal(result.resolution.result,'resolved');
  const marker=result.game.privateGameplayRecords.find(row=>row.kind==='foresight-marker');
  assert.deepEqual(marker.excludedRosterInstanceIds,['marked']);
  assert.ok(!marker.markedRosterInstanceIds?.includes('marked'));
});

test('production Presence applies to the exact marked addition and undo restores the charge',async()=>{
  const server=await startTemporaryServer('cursed-mark-http');
  try {
    const {request,base,host,owner,other,read,write}=await seed(server,'cursed-mark-http');
    const setup=marked(), party={a:host,b:owner,c:other};
    setup.state.players.forEach(player=>{player.siteUserId=party[player.id].body.user.id;});
    Object.assign(setup.state.players[2],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    setup.state.classStateByPlayerId.c={className:'Ace Trainer',instanceId:'ace',presence:1,presenceGymKey:'Kanto:G1'};
    const ready=passAll(setup), saved={...read(),...ready,id:'cursed-mark-http'};
    saved.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'},{userId:other.body.user.id,role:'player'}];
    write(saved);
    const post=async (route,input,account,status=200)=>{
      const r=await request(base+route,input,account.cookie);
      assert.equal(r.status,status,JSON.stringify(r.body));return r.body;
    };
    const input=command(read());
    await post('/referee/resolve',input,host);
    const pending=read().state.interactionEvents[0];
    assert.deepEqual(pending.payload.presencePending?.pokemonIds,['marked']);
    assert.deepEqual(sourced(read().state),[]);
    const heldVersion=read().version;
    const repeat=await post('/referee/resolve',{...input,requestId:'retry-stage',expectedVersion:heldVersion},host);
    assert.equal(repeat.duplicate,true);
    assert.equal(read().version,heldVersion);
    const choose={activityId:'root',playerId:'c',protect:true,pokemonIds:['marked'],requestId:'protect',expectedVersion:read().version};
    await post('/presence-choice',choose,owner,403);
    await post('/presence-choice',choose,other);
    assert.equal((await post('/presence-choice',choose,other)).duplicate,true);
    assert.equal(sourced(read().state).length,1);
    assert.equal(read().state.classStateByPlayerId.c.presence,0);
    const decision=read().undoFoundation.decisions.at(-1);
    await post('/undo',{command:'undo',decisionId:decision.id,requestId:'reverse',expectedVersion:read().version},host);
    assert.equal(read().state.classStateByPlayerId.c.presence,1);
    assert.deepEqual(sourced(read().state),[]);
  }finally{await stopTemporaryServer(server);}
});

for(const protect of [true,false])test('Cursed Mark recipient chooses Guardian before Substitute, protect '+protect,()=>{
 const game=marked(),s=game.state;
 s.players.find(p=>p.id==='c').siteUserId='marked-owner';
 s.seriesOrder=['Previous',s.series];
 s.lingeringStatuses.push(require('../guardian-angel').apply({...s,series:'Previous',gym:9},{id:'angel',playerId:'c'},now).effect);
 effects.resolveSubstitutePlacement(s,{targetPokemonId:'marked'},{series:s.series,gym:s.gym,makeId:()=>'marked-sub',now});
 const ready=passAll(game),staged=root.apply(ready,command(ready),now);
 assert.equal(staged.resolution.result,'guardianChoice');
 assert.equal(staged.resolution.guardianChoice.stage,'cursed-mark');
 const reloaded=JSON.parse(JSON.stringify(staged.game));
 const result=require('../guardian-choice').execute(reloaded,'marked-owner',{activityId:'root',playerId:'c',requestId:'protect-mark',expectedVersion:reloaded.version,pokemonIds:protect?['marked']:[]},now);
 assert.ok(result.ok,result.error);
 assert.equal(result.game.state.lingeringStatuses.find(row=>row.id==='marked-sub').status,protect?'active':'consumed');
 assert.equal(require('../guardian-angel').available(result.game.state,'c').length,protect?0:1);
 assert.ok(!sourced(result.game.state).some(row=>row.targetPokemonId==='marked'));
 require('../referee-resolution-undo').reverse(result.game,result.game.undoFoundation.decisions.at(-1));
 assert.equal(result.game.state.lingeringStatuses.find(row=>row.id==='marked-sub').status,'active');
 assert.equal(require('../guardian-angel').available(result.game.state,'c').length,1);
});
