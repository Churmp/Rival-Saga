'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fixture,gymKey}=require('./class-d-payout-fixture');
const payment=require('../gym-payment-commands');
const effects=require('../token-control-effects');

test('Scientist Lab previews only eligible owned participants across Control windows',()=>{
  const g=require('./class-elemental-fixture')('Scientist',2),s=g.state;
  const options=()=>require('../class-scientist').labOptions(g,'a');
  s.pokemonRecords.push({id:'reserve',name:'Ditto',trainerId:'a',rosterType:'Active',status:'Active'});
  for(const extra of [{rosterType:'Legacy'},{rosterType:'Battle Box'},{rental:true},{paintedCopy:{}},
    {classLease:{}},{trainerId:'other'},{fusionHistory:{role:'host'}}]){
    s.pokemonRecords.push({...s.pokemonRecords[0],id:'excluded'+s.pokemonRecords.length,...extra});
  }
  assert.deepEqual(options().hosts,['mon0','mon1','reserve']);
  assert.deepEqual(options().donors,['reserve']);
  s.battleTeams={[gymKey]:{a:{locked:true,selected:['mon0','mon1']}}};
  assert.equal(options(),undefined);
  s.currentPhase=s.phase='shop';s.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
  s.players[0].balance=2999;
  assert.deepEqual(options().donors,['mon0','mon1','reserve']);
  assert.equal(options().affordable,false);assert.equal(options().cost,3000);
  assert.equal(s.battleTeams[gymKey].a.locked,true);
});

for(const choice of ['claim','pass'])test('Rescue Shelter '+choice+' spends exactly one Protocol use and host undo reopens the decision',()=>{
  const game=setup(),s=game.state;
  const breeder=s.players[1];
  Object.assign(breeder,{trainerClass:'Breeder',siteUserId:'bob'});
  s.classStateByPlayerId[breeder.id].className='Breeder';
  game.members.push({userId:'bob',role:'player'});
  const cost={id:'reserve',name:'Eevee',trainerId:'ninja',status:'Active',rosterType:'Active'};
  s.pokemonRecords.push(cost);
  s.interactionEvents=[{id:'harm',status:'open',payload:{}}];
  s.liveTable={currentPendingEventId:'harm'};
  const shelter=require('../class-shelter-release'),scientist=require('../class-scientist');
  assert.ok(shelter.open(game,{command:'contingency-protocol',requestId:'use'},cost,'alice','use','now',{fusionId:'n-2'}));
  const activityId=s.liveTable.currentPendingEventId;
  const cmd={command:'shelter-response',activityId,requestId:'respond',playerId:breeder.id,choice,expectedVersion:game.version};
  const r=shelter.respond(game,'bob',cmd,'now');
  assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.ok(shelter.respond(saved,'bob',cmd,'later').duplicate);
  assert.equal(scientist.contingencyUses(saved.state,'ninja').length,1);
  assert.equal(saved.state.pokemonRecords.find(p=>p.id===cost.id).rosterType,choice==='claim'?'Daycare':'Released');
  assert.throws(()=>scientist.validateContingency(saved.state,{playerId:'ninja',effectId:'harm',fusionId:'n-2'},cost),/already/);
  const threats=[{trainerId:'ninja',pokemonId:'n-2'}];
  const defense=require('../universal-defense').resolve(saved.state,{effect:{effectType:'steal',sourceEffectId:'harm'},threats});
  assert.equal(defense.remaining.length,choice==='claim'?1:0);
  const decision=saved.undoFoundation.decisions.at(-1);
  const undone=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:decision.id,requestId:'correct',expectedVersion:saved.version},'later');
  assert.ok(undone.ok,undone.error);
  assert.equal(scientist.contingencyUses(undone.game.state,'ninja').length,0);
  assert.equal(undone.game.state.liveTable.currentPendingEventId,activityId);
  assert.deepEqual(undone.game.state.pokemonRecords.find(p=>p.id===cost.id),cost);
});

function setup(){
  const game=fixture(),s=game.state;
  game.members=[{userId:'host',role:'owner'}];
  for(const [i,p] of s.players.entries()){
    p.trainerClass=i===0?'Scientist':'Ranger';
    s.classStateByPlayerId[p.id].className=p.trainerClass;
  }
  s.pokemonRecords[0].fusionHistory={role:'host',partnerId:'old-donor'};
  s.pokemonRecords[1].paintedCopy={fusion:true,sourcePokemonId:'rival-fusion'};
  return game;
}

test('Gym payment counts both brought Fusions once, retries and refunds after reload',()=>{
  const g=setup(),pay={command:'pay',requestId:'science',gymKey,expectedVersion:g.version};
  const r=payment.execute(g,'host',pay,'2026-12-15T17:00:00Z');
  assert.ok(r.ok,r.reason);
  const saved=JSON.parse(JSON.stringify(r.game)),receipt=saved.gymPayments.payments[0];
  const award=receipt.result.placements.find(p=>p.playerId==='ninja').classPayout.find(p=>p.name==='Field Research');
  assert.deepEqual(award.pokemonIds.sort(),['n-1','n-2']);
  assert.equal(award.amount,1000);
  assert.ok(payment.execute(saved,'host',pay,'later').duplicate);
  const undone=payment.execute(saved,'host',{command:'undo',gymKey,expectedVersion:saved.version,requestId:'refund',paymentId:receipt.id},'later');
  assert.ok(undone.ok,undone.reason);
  assert.equal(undone.game.state.players[0].balance,g.state.players[0].balance);
});

test('existing Haze and new Clear Smog respect current Scientist access on a Painted Fusion',()=>{
  const {state}=setup(),p=state.pokemonRecords[1],opts=require('../server-team-rules').ruleOptions(state);
  const haze={type:'curse-haze',targetPokemonId:p.id,status:'active',duration:'permanent',id:'haze'};
  p.effectBuffs=[{id:'power',type:'levelBonus',amount:2,status:'active',duration:'permanent',clearable:true}];
  assert.equal(effects.statusAffectsPokemon(haze,p,opts),false);
  assert.equal(effects.resolveClearSmog(state,{targetPokemonId:p.id}).result,'noEffect');
  state.players[0].trainerClass='Sage';
  assert.equal(effects.statusAffectsPokemon(haze,p,opts),true);
  assert.equal(effects.resolveClearSmog(state,{targetPokemonId:p.id}).result,'resolved');
  assert.ok(effects.isFusion(p));
});

function labGame(){
  const game=require('./type-package-training-fixture')(true),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Scientist';
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Plasma Grunt';
  return game;
}
for(const outcome of ['resolve','immunity','dirty-trick'])test('Confirm Fusion · '+outcome+' and undo after reload',t=>{
  const g=labGame(),now='2026-12-15T17:00:00Z',lab=require('../class-scientist-lab');
  const cmd={command:'scientist-lab',playerId:'a',hostId:'p0',donorId:'p1',requestId:'lab',expectedVersion:g.version};
  g.state.players[1].inventory=[{type:'TOKEN',id:'immune',name:'Immunity',tokenDefinitionId:'immunity'}];
  const send=(game,c,user='alice')=>require('../player-team-commands').execute(game,user,c,now);
  assert.equal(send(g,cmd,'bob').status,403);
  assert.equal(send(g,{...cmd,hostId:'p1'}).ok,false);
  let result=send(g,cmd);
  assert.ok(result.ok,result.error);
  const reload=g=>JSON.parse(JSON.stringify(g));
  const declared=reload(result.game),d=declared.undoFoundation.decisions.at(-1);
  assert.equal(declared.state.players[0].balance,27000);
  assert.ok(send(declared,cmd).duplicate);
  assert.equal(lab.reason(declared,d),'');
  const undo=require('../undo-commands');
  const correct=(g,id)=>{
    const result=undo.execute(g,'host',{command:'undo',requestId:'undo:'+id,decisionId:id,expectedVersion:g.version},now);
    assert.ok(result.ok,result.error);return result.game;
  };
  const corrected=correct(reload(declared),d.id);

  assert.equal(corrected.state.players[0].balance,30000);
  assert.equal(require('../class-scientist').labOptions(corrected,'a').used,false);
  const event=declared.state.interactionEvents[0],priority=require('../referee-priority');
  const pass=require('./referee-response-fixture').passAll;
  const prompt=(game,playerId,requestId)=>({activityId:event.id,promptId:priority.currentInteractionPromptStep(game.state.interactionEvents[0]).id,playerId,requestId,expectedVersion:game.version});
  let game=declared;
  if(outcome!=='resolve'){
    t.mock.method(require('node:crypto'),'randomInt',()=>0);
    result=require('../referee-response-command').apply(game,{...prompt(game,'b','respond'),...(outcome==='immunity'?{inventoryRecordId:'immune'}:{classAbility:'dirty-trick',call:'heads'})},now);
    assert.ok(result.ok,result.error);game=result.game;
  }
  game=pass(game);
  const resolution=outcome==='resolve'?require('../referee-resolution-command'):require('../referee-response-resolution');
  const input=prompt(game,outcome==='resolve'?'a':'b','settle');
  result=resolution.apply(game,input,now);
  assert.ok(result.ok,result.error);
  const settled=reload(result.game),s=settled.state,won=outcome==='resolve';
  assert.equal(s.players[0].balance,27000);
  assert.equal(s.pokemonRecords[1].rosterType,won?'Released':'Active');
  assert.equal(!!s.pokemonRecords[0].fusionHistory,won);
  assert.equal(s.pokemonRecords.length,g.state.pokemonRecords.length+Number(won));
  assert.equal(require('../class-scientist').labOptions(settled,'a').used,true);
  assert.ok(resolution.apply(settled,input,now).duplicate);
  const reversed=correct(settled,settled.undoFoundation.decisions.at(-1).id);
  assert.equal(reversed.state.pokemonRecords[1].rosterType,'Active');
  assert.equal(reversed.state.pokemonRecords.length,g.state.pokemonRecords.length);
  assert.equal(reversed.state.players[0].balance,27000);
  if(won){
    const replay=resolution.apply(reversed,{...input,expectedVersion:reversed.version,requestId:'again'},now);
    assert.ok(replay.ok,replay.error);
    assert.equal(replay.game.state.pokemonRecords.at(-1).name,s.pokemonRecords.at(-1).name);
    let rolledBack=reversed;
    for(const decision of [...rolledBack.undoFoundation.decisions].reverse()){
      if(decision.status==='available')rolledBack=correct(rolledBack,decision.id);
    }
    assert.equal(rolledBack.state.players[0].balance,30000);
    assert.equal(require('../class-scientist').labOptions(rolledBack,'a').used,false);
  }
});

test('Teleport returns the declared pair next Gym without charging a second use',()=>{
  const game=labGame(),now='2026-12-15T18:00:00Z';
  game.state.players[1].inventory=[{id:'delay',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'}];
  const result=require('../class-scientist-lab').execute(game,'alice',{playerId:'a',requestId:'fusion',hostId:'p0',donorId:'p1',expectedVersion:game.version},now);
  assert.ok(result.ok,result.error);
  const priority=require('../referee-priority'),pass=require('./referee-response-fixture').passAll;
  const prompt=(g,id,requestId)=>{
    const event=g.state.interactionEvents[0];
    return {requestId,activityId:event.id,promptId:priority.currentInteractionPromptStep(event).id,playerId:id,expectedVersion:g.version};
  };
  const response=require('../referee-response-command').apply(result.game,{...prompt(result.game,'b','delay'),inventoryRecordId:'delay'},now);
  assert.ok(response.ok,response.error);
  const ready=pass(response.game);
  const delayed=require('../referee-response-resolution').apply(ready,prompt(ready,'b','delay-resolve'),now);
  assert.ok(delayed.ok,delayed.error);
  const next=JSON.parse(JSON.stringify(delayed.game));
  next.state.gym=4;next.state.phaseState['Kanto:G4']={currentPhase:'action',flowState:'action'};
  require('../referee-teleport').settle(next,{log:[]},now);
  assert.ok(next.state.interactionEvents[0].payload.teleportReturn);
  const returned=pass(next);
  const settled=require('../referee-resolution-command').apply(returned,prompt(returned,'a','return-resolve'),now);
  assert.ok(settled.ok,settled.error);
  assert.equal(settled.game.state.players[0].balance,27000);
  assert.equal(settled.game.state.pokemonRecords[1].rosterType,'Released');
  assert.equal(settled.game.state.pokemonRecords.length,7);
  assert.equal(require('../class-scientist').labOptions(settled.game,'a').used,false);
});

test('Lucky Break on a personal Fusion compares only Safari specimens and preserves payment and source undo',()=>{
 const original=labGame(),picks=require('../class-bonus-choice'),s=original.state,now='2026-12-15T17:00:00Z';
 s.players[0].perks=['Lucky Break'];
 const checked=r=>{assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));};
 const declared=checked(require('../player-team-commands').execute(original,'alice',{command:'scientist-lab',playerId:'a',
   hostId:'p0',donorId:'p1',requestId:'lab',expectedVersion:original.version},now));
 const passed=require('./referee-response-fixture').passAll(declared),event=passed.state.interactionEvents[0];
 const resolve=g=>checked(require('../referee-resolution-command').apply(g,{activityId:event.id,playerId:'a',
   promptId:'event:'+event.id,requestId:'claim-'+g.version,expectedVersion:g.version},now));
 let g=resolve(passed);
 const first=picks.view(g,['a']).name;
 assert.equal(picks.pending(g.state).title,'Specimen Procurement');
 assert.equal(picks.view(g,['b']),undefined);
 assert.equal(g.state.pokemonRecords.length,s.pokemonRecords.length);
 const pick=choice=>g=checked(require('../roster-commands').execute(g,'alice',{command:picks.type,stepId:picks.view(g,['a']).stepId,choice,playerId:'a',requestId:choice+g.version,expectedVersion:g.version},now));
 pick('compare');
 const extra=picks.view(g,['a']).reroll;
 assert.notEqual(first,extra);
 const eligible=require('../class-scientist').specimenPool(g.state,'a');
 for(const name of [first,extra])assert.ok(eligible.some(p=>p.name===name&&['Safari','Safari Elite'].includes(p.tier)));
 pick('reroll');
 assert.equal(g.state.pokemonRecords.at(-1).name,extra);
 assert.equal(g.state.players[0].balance,27000);
 const undo=()=>g=checked(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,
   requestId:'undo-'+g.version,expectedVersion:g.version},now));
 undo();undo();undo();
 assert.deepEqual(g.state.pokemonRecords,passed.state.pokemonRecords);
 g=resolve(g);assert.equal(picks.view(g,['a']).name,first);
 pick('compare');assert.equal(picks.view(g,['a']).reroll,extra);
});
