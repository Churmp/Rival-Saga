'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),rules=require('../perk-development-rules');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
test('ordinary saves cannot invent a declaration or change its attached grant',()=>{
  const g=fixture('cool-ability'),guard=require('../perk-save-guard');
  const opened=ok(commands.execute(g,'alex',body(g,'cool-ability'),'now'));
  assert.match(guard.snapshotConflict(g,opened.state),/declaration/);
  const ready=passes(opened),done=ok(root.apply(ready,input(ready),'later')),changed=reload(done.state);
  changed.pokemonRecords[0].effectBuffs[0].abilityName='Wonder Guard';
  assert.match(guard.snapshotConflict(done,changed),/development/);
});
test('correcting a final use restores the exact assignment, owner mirror without charging Payday',()=>{
  for(const perk of ['cool-ability','cool-move']){
    const g=fixture(perk),name=rules.names[perk];
    g.state.players[0].perks=[{name,usesRemaining:1}];
    require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
    const opened=reload(ok(commands.execute(g,'alex',body(g,perk),'now')));
    assert.equal(opened.state.players[0].perks.length,0);
    assert.deepEqual(opened.state.players.map(p=>p.balance),[1000,2000]);
    const restored=ok(undo.execute(opened,'alex',{command:'undo',decisionId:opened.undoFoundation.decisions[0].id,
      requestId:'undo',expectedVersion:opened.version},'later'));
    assert.deepEqual(restored.state.players,g.state.players);
    assert.equal(rules.available(restored.state,'a',perk)[0].usesRemaining,1);
    assert.deepEqual(restored.state.interactionEvents,[]);
  }
});
test('rejects ambiguous recipients, unavailable records, locked recipients and stale versions before spending',()=>{
  for(const mode of ['duplicate','rental','facility','released','legacy','locked','suppressed','stale']){
    const g=fixture('cool-move'),target=g.state.pokemonRecords[0],cmd=body(g,'cool-move',target.id);
    if(mode==='duplicate')g.state.pokemonRecords.push({...target});
    if(mode==='rental')target.rental=true;
    if(mode==='facility')target.breederStatus={status:'training'};
    if(mode==='released')target.status='Released';
    if(mode==='legacy')target.rosterType='Legacy';
    if(mode==='locked')g.state.battleTeams={'Kanto:G1':{a:{locked:true}}};
    if(mode==='suppressed')require('../token-control-effects').resolveColdWave(g.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:1});
    if(mode==='stale')cmd.expectedVersion--;
    const before=structuredClone(g);
    assert.equal(commands.execute(g,'alex',cmd,'now').status,409,mode);
    assert.deepEqual(g,before);
  }
});
function fixture(id){
  return {version:1,members:[{userId:'alex',role:'owner'},{userId:'blair'}],state:{
    series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'action'}},
    players:[{id:'a',siteUserId:'alex',perks:[rules.names[id]],balance:1000},{id:'b',siteUserId:'blair',perks:[],balance:2000}],
    pokemonRecords:['a','b'].map(trainerId=>({id:trainerId+'-abra',name:'Abra',status:'Active',rosterType:'Active',trainerId,naturalTier:'Ultra'}))}};
}
function body(g,id,target='a-abra'){
  return {command:'declare-development-perk',requestId:'declare-'+g.version,playerId:'a',expectedVersion:g.version,perkId:id,
    targetPokemonId:target,trait:id==='cool-ability'?'Levitate':'Ice Beam',assignmentId:id==='coaching'?'':'legacy-perk:a:'+id};
}
function ok(r){assert.ok(r.ok,r.error);return r.game;}
function pending(g){return g.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='perk-activation');}
function input(g){
  const event=pending(g),step=priority.currentInteractionPromptStep(event);
  return {activityId:event.id,promptId:step.id,playerId:step.actorPlayerId,requestId:'decision-'+g.version,expectedVersion:g.version};
}
function passes(g){
  for(let i=0;i<5;i++){
    const event=pending(g),step=priority.currentInteractionPromptStep(event),p=priority.ensureInteractionPromptPriority(event,step,g.state);
    if(p.complete)return g;
    g=ok(pass.apply(g,{...input(g),playerId:p.currentPriorityPlayerId}));
  }
  throw Error('Priority did not advance.');
}
test('Snatch cannot redirect an Apex move to an ineligible Pokémon',()=>{
  const g=fixture('cool-move');
  g.state.pokemonRecords[0].naturalTier='Safari';
  g.state.players[1].inventory=[{id:'snatch',type:'TOKEN',tokenDefinitionId:'snatch',name:'Snatch'}];
  let opened=ok(commands.execute(g,'alex',{...body(g,'cool-move'),trait:'Geomancy'},'now'));
  opened=ok(pass.apply(opened,{...input(opened),playerId:'a'}));
  const result=require('../referee-response-command').apply(opened,{...input(opened),playerId:'b',inventoryRecordId:'snatch',targetPokemonId:'b-abra'},'now');
  assert.equal(result.ok,false);
  assert.match(result.error,/not legal/);
  assert.equal(opened.state.players[1].inventory[0].id,'snatch');
  const ready=passes(opened),done=ok(root.apply(ready,input(ready),'later'));
  assert.equal(done.state.pokemonRecords[0].effectBuffs[0].moveNames[0],'Geomancy');
  assert.ok(!done.state.pokemonRecords[1].effectBuffs?.length);
});
for(const id of Object.keys(rules.names)){
  test(id+' opens before lock, spends twice and persists its attached development',()=>{
    let g=fixture(id);
    Object.assign(g.state.players[1],{trainerClass:'Painter',trainerClassInstanceId:'paint'});
    for(const phase of ['start','shop','sabotage','teamPreview','rivalBattles','endBattlePhase']){
      const trial=reload(g);
      trial.state.phaseState['Kanto:G1']=['start','shop'].includes(phase)?{currentPhase:phase}:{currentPhase:'battle',flowState:phase,battlePhase:{substep:phase}};
      assert.equal(commands.execute(trial,'alex',body(trial,id)).status,409,phase);
    }
    const target='a-abra';
    assert.equal(commands.execute(g,'blair',body(g,id)).status,403);
    assert.equal(commands.execute(g,'alex',{...body(g,id),trait:id==='cool-ability'?'Wonder Guard':'Geomancy'}).status,409);
    assert.equal(commands.execute(g,'alex',body(g,id,'b-abra')).status,409);
    for(let i=0;i<2;i++){
      if(i===1){
        g.state.phaseState['Kanto:G1']={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
        const lock=reload(g);lock.serverLockedTeams={'Kanto:G1':['a']};
        assert.equal(commands.execute(lock,'alex',body(lock,id,target)).status,409);
      }
      const cmd=body(g,id,target);g=reload(ok(commands.execute(g,'alex',cmd,'now')));
      assert.ok(commands.execute(g,'alex',cmd,'retry').duplicate);
      assert.equal(commands.execute(g,'alex',{...cmd,trait:'Tackle'}).status,409);
      assert.ok(require('../referee-legacy-authority').hasAuthoritativeDeclaration(g,pending(g).id));
      assert.equal(g.state.pokemonRecords.find(p=>p.id===target).effectBuffs?.length||0,i);
      g=passes(g);const decision=input(g);g=reload(ok(root.apply(g,decision,'later')));
      assert.ok(root.apply(g,decision,'retry').duplicate);
      assert.equal(require('../trainer-coin-progress').readCustomizationProgress(g,'a').career.customizedPokemon,1);
      const offers=require('../class-copy-customization').offers(g,'b');
      assert.equal(offers.length,i+1);assert.ok(offers.every(o=>o.name===cmd.trait));
    }
    assert.equal(commands.execute(g,'alex',body(g,id,target)).status,409);
    const buffs=g.state.pokemonRecords.find(p=>p.id===target).effectBuffs;
    assert.equal(new Set(buffs.map(b=>b.id)).size,2);
    assert.ok(buffs.every(b=>require('../token-control-effects').classifyBeneficialEffect(b)==='Permanent Buff'));
    const lost=reload(g);lost.state.players[0].perks=[];
    assert.ok(buffs.every(b=>require('../team-rule-context').grantIsActive(lost.state,b)));
    assert.equal(g.state.tokenConsumptions?.length||0,0);
    assert.equal(g.state.actionPhaseState,undefined);
    assert.equal(g.state.players[0].perks.length,id==='coaching'?1:0);
    g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'action'};
    assert.equal(rules.available(g.state,'a',id)[0]?.usesRemaining||0,id==='coaching'?2:0);
  });
}
for(const id of Object.keys(rules.names)){
  test(id+' carries its first use into post–Victory Road Shopping and preserves completed battles',()=>{
    let g=fixture(id);
    g=passes(ok(commands.execute(g,'alex',body(g,id),'action')));
    g=ok(root.apply(g,input(g),'action'));
    g.state.phaseState['Kanto:G1']={currentPhase:'battle-results',flowState:'victoryRoad'};
    const result={id:'paid',series:'Kanto',gym:1,finalizedAt:'payout',paymentId:'payment',placements:[{playerId:'a',rank:1}]};
    g.state.gymResults=[result];
    g.state.battleRecords=[{id:'match',series:'Kanto',gym:1,winnerId:'a'}];
    g.state.battleTeams={'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'a-abra',setSnapshot:{moves:['Tackle'],ability:'Synchronize'}}]}}};
    g.serverLockedTeams={'Kanto:G1':['a','b']};
    g.latestCompletedBattleTargets={series:'Kanto',gym:1,battleRecordIds:['match'],playerIds:['a','b']};
    const history=game=>[game.state.gymResults,game.state.battleRecords,game.state.battleTeams,game.serverLockedTeams,game.latestCompletedBattleTargets];
    const completed=structuredClone(history(g));
    const shopping={...g.state,phaseState:{'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}}};
    g.victoryRoad={rolls:g.state.players.map(p=>({id:'victory-road:paid:'+p.id+':base',resultId:'paid',playerId:p.id,series:'Kanto',gym:1,stage:'completed',rewardStatus:'completed'}))};
    g.victoryRoad.rolls[1].rewardStatus='pending';
    const boundary=require('../post-payout-boundary');
    assert.match(boundary.snapshotConflict(g,shopping),/Victory Road/);
    assert.equal(commands.execute(g,'alex',body(g,id)).status,409);
    g.victoryRoad.rolls[1].rewardStatus='completed';
    assert.equal(boundary.snapshotConflict(g,shopping),'');
    g.state=shopping;
    assert.equal(rules.available(g.state,'a',id)[0].usesRemaining,1);
    g.state.players[1].perks=['Tax Collector'];
    g.state.taxCollectorGyms={'Kanto:G1':{owners:['b'],marks:[{id:'tax',playerId:'b',targetId:'a',status:'active'}],charges:[]}};
    const cmd=body(g,id);
    g=reload(ok(commands.execute(g,'alex',cmd,'shopping')));
    assert.equal(pending(g).phase,'shop');
    assert.equal(pending(g).gym,1);
    assert.equal(g.state.pokemonRecords[0].effectBuffs.length,1);
    assert.ok(commands.execute(g,'alex',cmd,'retry').duplicate);
    g=passes(g);
    const resolve=input(g);g=reload(ok(root.apply(g,resolve,'shopping')));
    assert.ok(root.apply(g,resolve,'retry').duplicate);
    assert.deepEqual(history(g),completed);
    assert.equal(g.state.pokemonRecords[0].effectBuffs.length,2);
    assert.equal(g.state.taxCollectorGyms['Kanto:G1'].charges.length,1);
    assert.deepEqual(g.state.players.map(p=>p.balance),[250,2750]);
    assert.equal(commands.execute(g,'alex',body(g,id),'third').status,409);
    const nextGym=reload(g);nextGym.state.gym=2;nextGym.state.phaseState['Kanto:G2']={currentPhase:'action'};
    assert.equal(rules.available(nextGym.state,'a',id)[0]?.usesRemaining||0,id==='coaching'?2:0);
    const d=g.undoFoundation.decisions.at(-1);
    g=ok(undo.execute(g,'alex',{command:'undo',decisionId:d.id,requestId:'undo-shop',expectedVersion:g.version},'undo'));
    assert.deepEqual(history(g),completed);
    assert.equal(g.state.pokemonRecords[0].effectBuffs.length,1);
    assert.deepEqual(g.state.players.map(p=>p.balance),[1000,2000]);
  });
}
test('Coaching waits for an Action destination to finish before opening a new Root',()=>{
  const game=fixture('coaching'),state=game.state;
  const gym=require('../provisional-declaration-runtime').actionGymState(state,{create:true});
  gym.destinationCommit={id:'committed',status:'accepted',playerId:'a'};
  const before=structuredClone(game);
  assert.deepEqual(rules.available(state,'a','coaching'),[]);
  const blocked=commands.execute(game,'alex',body(game,'coaching'),'now');
  assert.equal(blocked.ok,false);
  assert.match(blocked.error,/destination/i);
  assert.deepEqual(game,before);
  gym.destinationCommit.status='completed';
  assert.equal(rules.available(state,'a','coaching')[0].usesRemaining,2);
});

test('ordinary Class, Token and Perk declarations share the Shop window',()=>{
  const g=fixture('coaching'),publish=require('../perk-referee-declaration').publish;
  const token=()=>require('../referee-control-timing')(g.state,'rare-candy','','a',g.serverLockedTeams).open;
  const source={activityId:'ordinary-class',playerId:'a'},definition={sourceType:'class-activation',title:'Class ability',tokenId:'class-test',tokenName:'Class ability',payload:{},logType:'class-test',undoType:'test'};
  g.serverLockedTeams={'Kanto:G1':['a']};
  g.state.battleTeams={'Kanto:G1':{a:{locked:true}}};
  for(const [phase,flow] of [['battle','teamBuild'],['battle-results','victoryRoad'],['shop','marketWatcher'],['shop','endGym']]){
    g.state.phaseState['Kanto:G1']={currentPhase:phase,flowState:flow};
    assert.equal(token(),false);
    assert.deepEqual(rules.available(g.state,'a','coaching'),[]);
    assert.throws(()=>publish(g,source,g.state.pokemonRecords[0],definition,'now'),/Shopping/);
  }
  g.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'shopping'};
  assert.ok(token());
  assert.equal(rules.available(g.state,'a','coaching')[0].usesRemaining,2);
  publish(g,source,g.state.pokemonRecords[0],definition,'now');
  assert.equal(g.state.interactionEvents[0].phase,'shop');
  assert.equal(g.state.interactionEvents[0].status,'open');
});
test('a newly obtained Cool Move can spend both consumable uses in the outgoing Shop',()=>{
  let g=fixture('cool-move');
  const s=g.state;
  s.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'shopping'};
  s.perkSystem={assignments:[{id:'new-perk',perkId:'cool-move',perkName:'Cool Move',playerId:'a',
    status:'active',tier:'C',usesRemaining:2,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'shop'}]};
  for(const trait of ['Ice Beam','Tackle']){
    const cmd={...body(g,'cool-move'),assignmentId:'new-perk',trait};
    g=passes(ok(commands.execute(g,'alex',cmd,'shopping')));
    g=reload(ok(root.apply(g,input(g),'shopping')));
  }
  assert.equal(g.state.perkSystem.assignments[0].usesRemaining,0);
  assert.deepEqual(g.state.pokemonRecords[0].effectBuffs.map(b=>[b.gym,b.moveNames]),[[1,['Ice Beam']],[1,['Tackle']]]);
  assert.equal(commands.execute(g,'alex',{...body(g,'cool-move'),assignmentId:'new-perk'}).status,409);
});
for(const phase of ['action','shop'])for(const response of ['immunity','teleport','snatch','pass']){
  test('Cool Move during '+phase+', '+response+', payment, reload and correction',()=>{
    let g=fixture('cool-move');
    if(phase==='shop'){
      g.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'shopping'};
      g.serverLockedTeams={'Kanto:G1':['a','b']};
    }
    const target='a-abra',recipientIndex=response==='snatch'?1:0;
    for(const p of g.state.players)Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'class-'+p.id});
    const offers=game=>require('../class-copy-customization').offers(game,recipientIndex?'a':'b');
    const collector=g.state.players[1-recipientIndex],payer=g.state.players[recipientIndex];
    g.state.taxCollectorGyms={'Kanto:G1':{owners:[collector.id],marks:[{id:'mark',playerId:collector.id,targetId:payer.id,status:'active'}],charges:[]}};
    collector.perks.push('Tax Collector');
    g=ok(commands.execute(g,'alex',body(g,'cool-move',target),'now'));
    if(response!=='pass'){
      g.state.players[1].inventory=[{id:'item',type:'TOKEN',tokenDefinitionId:response,name:response}];
      g=ok(pass.apply(g,{...input(g),playerId:'a'}));
      g=ok(require('../referee-response-command').apply(g,{...input(g),playerId:'b',inventoryRecordId:'item',...(response==='snatch'?{targetPokemonId:'b-abra'}:{})},'now'));
      g=passes(g);g=ok(require('../referee-response-resolution').apply(g,input(g),'now'));
    }
    if(response==='teleport'){
      assert.deepEqual(offers(g),[]);
      assert.equal(g.state.interactionEvents[0].resolution,'delayed');
      assert.ok(!g.state.pokemonRecords[1].effectBuffs?.length);
      g=reload(g);g.state.gym=2;g.state.phaseState['Kanto:G2']={...g.state.phaseState['Kanto:G1']};
      if(phase==='shop')g.serverLockedTeams['Kanto:G2']=['a','b'];
      require('../referee-teleport').settle(g,{log:[],statuses:[]},'next');
      assert.ok(pending(g)?.payload.teleportReturn);
      g=passes(g);g=ok(root.apply(g,input(g),'next'));
      assert.deepEqual(offers(g).map(r=>r.name),['Ice Beam']);
      assert.equal(g.state.pokemonRecords[0].effectBuffs[0].moveNames[0],'Ice Beam');
      assert.equal(rules.available(g.state,'a','cool-move')[0].usesRemaining,1);return;
    }
    if(response==='immunity'){
      assert.deepEqual(offers(g),[]);
      assert.equal(g.state.interactionEvents[0].resolution,'negated');
      assert.equal(g.state.taxCollectorGyms['Kanto:G1'].charges.length,0);
      assert.equal(rules.available(g.state,'a','cool-move')[0].usesRemaining,1);
      assert.ok(!g.state.pokemonRecords.some(p=>p.effectBuffs?.length));return;
    }
    g=passes(g);g=reload(ok(root.apply(g,input(g),'now')));
    assert.deepEqual(offers(g).map(r=>r.name),['Ice Beam']);
    assert.deepEqual(require('../class-copy-customization').offers(g,payer.id),[]);
    assert.equal(g.state.pokemonRecords[recipientIndex].effectBuffs[0].sourcePlayerId,'a');
    const coin=require('../trainer-coin-progress');
    const ownerId=g.state.pokemonRecords[recipientIndex].trainerId;
    assert.equal(coin.readCustomizationProgress(g,ownerId).career.customizedPokemon,1);
    assert.deepEqual(g.state.players.map(p=>p.balance),recipientIndex===1?[1750,1250]:[250,2750]);
    assert.equal(g.state.taxCollectorGyms['Kanto:G1'].charges.length,1);
    const decision=g.undoFoundation.decisions.at(-1);
    const dependent=reload(g);
    dependent.state.actionPhaseState={selections:{'Kanto-G1':{series:'Kanto',gym:1,playerVisits:{a:[{id:'visit'}]},
      selectedLocationId:'frontier',turnOrderPlayerIds:['a','b'],actionOperations:[],activeActionOperationId:'',destinationCommit:null}}};
    assert.match(require('../referee-resolution-undo').reason(dependent,decision),/dependent/);
    g=ok(undo.execute(g,'alex',{command:'undo',decisionId:decision.id,requestId:'correct',expectedVersion:g.version},'later'));
    assert.deepEqual(offers(g),[]);
    assert.ok(!g.state.pokemonRecords[recipientIndex].effectBuffs?.length);
    assert.equal(coin.readCustomizationProgress(g,ownerId).career.customizedPokemon,0);
    assert.deepEqual(g.state.players.map(p=>p.balance),[1000,2000]);
  });
}
