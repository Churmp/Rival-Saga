'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Dex}=require('pokemon-showdown');
const roster=require('../roster-commands'),undo=require('../undo-commands');
const rewards=require('../acquisition-reward-choices');
const market=require('./fighting-draw-market-fixture'),awards=require('./fighting-draw-awards-fixture');
const opening=require('../opening-flow-commands'),auction=require('../event-auction-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
let sequence=0;
function command(api,g,user,body,options){
  const result=api.execute(g,user,{...body,requestId:'flock-'+(++sequence),expectedVersion:g.version},options||'now');
  assert.ok(result.ok,result.error||result.reason);
  return reload(result.game);
}
function birdkeeper(game){
  game.state.players[0].trainerClass='Birdkeeper';
  game.state.classStateByPlayerId||={};
  game.state.classStateByPlayerId.a={className:'Birdkeeper',instanceId:'bird-a'};
  return game;
}
function verify(g,user){
  const [offer]=rewards.offers(g,'a',true);
  assert.ok(offer,'expected an owner choice for the actual acquisition');
  assert.ok(require('../private-gameplay-delivery').project(g,user).flockAcquisitionOffers.some(o=>o.pokemonId===offer.pokemonId));
  assert.ok(!require('../private-gameplay-delivery').project(g,'host').flockAcquisitionOffers.some(o=>o.playerId==='a'));
  const body={command:offer.command,sourceId:offer.sourceId,pokemonId:offer.pokemonId,playerId:'a'};
  const revert=game=>command(undo,game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id});
  const passed=command(roster,g,user,{...body,choice:'pass'});
  assert.ok(!rewards.offers(passed,'a',true).some(o=>o.pokemonId===offer.pokemonId));
  const restored=revert(passed);
  const taken=command(roster,restored,user,{...body,choice:'take'});
  const bonus=game=>game.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='flock-bonus');
  assert.ok(bonus(taken));assert.equal(rewards.offers(taken,'a',true).length,0);
  const undone=revert(taken);
  assert.deepEqual(undone.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(undone.state.rosterAcquisitions,g.state.rosterAcquisitions);
  assert.equal(bonus(command(roster,undone,user,{...body,choice:'take'})).name,bonus(taken).name);
  return undone;
}
const timing={now:'now',random:()=>0,draw:()=>0},gymKey='Kanto:G3';
const flying=pool=>pool.find(n=>Dex.species.get(n).types?.includes('Flying'));
test('a Flying Pokémon awarded by Fighting Draw can trigger the acquiring trainer’s Flock Bonus',t=>{
  let g=require('./fighting-draw-producer-fixture')('trade');
  g.state.gym=9;require('./double-major-test-fixture')(g.state,'a','Birdkeeper');
  const typed=require('../class-typed-acquisition-award'),award=typed.award;
  t.mock.method(typed,'award',(game,pokemon,args)=>{
    if(args.ability==='fighting-draw'&&pokemon.trainerId==='a'){
      const pool=require('../class-fighting-draw').pool(game.state,'a'),i=pool.findIndex(p=>Dex.species.get(p.name).types.includes('Flying'));
      assert.ok(i>=0);args={...args,random:()=>(i+.5)/pool.length};
    }
    return award(game,pokemon,args);
  });
  const api=require('../transaction-commands');
  g=command(api,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}});
  g=command(api,g,'bob',{command:'accept',playerId:'b',transactionId:g.state.transactions[0].id});
  const parent=g.undoFoundation.decisions.at(-1).id;
  const [offer]=rewards.offers(g,'a',true);assert.equal(g.state.pokemonRecords.find(p=>p.id===offer?.pokemonId)?.acquisitionMetadata?.ability,'fighting-draw');
  g=verify(g,'alice');g=command(undo,g,'host',{command:'undo',decisionId:parent});
  assert.equal(g.state.pokemonRecords.length,2);
});
for(const kind of ['direct','random','family-visit','restore','paint','series-starter'])test('Flock Bonus on '+kind+' roster entry',()=>{
  const timing=require('../provisional-declaration-runtime');
  let g=birdkeeper(require('./fighting-draw-producer-fixture')('trade')),s=g.state;
  s.actionServiceSessions=[];
  const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['a','b'];
  const p=s.pokemonRecords[0];p.name=p.currentSpecies='Pidgey';
  switch(kind){
    case 'direct':
    case 'random':{
      p.rosterType='Legacy';p.legacyPool='battle-box';
      s.players[0].inventory=[1,2].map(n=>({id:'ticket'+n,catalogId:'legacy-ticket',name:'Legacy Ticket',type:'TICKET'}));
      timing.reserveDestination(s,{playerId:'a',locationId:'legacy-access',serviceId:'legacy-access-visit',actionNumber:1,requestId:'reserve'},'now');
      const api=require('../legacy-commands');g=command(api,g,'alice',{command:'start',playerId:'a'});
      if(kind==='random')g=command(api,g,'alice',{command:'random',playerId:'a'});
      g=command(api,g,'alice',{command:kind==='direct'?kind:'choose',playerId:'a',pokemonId:p.id});break;
    }
    case 'family-visit':{
      p.rosterType='Legacy';p.legacyPool='battle-box';
      s.players[0].trainerClass=s.classStateByPlayerId.a.className='Winstrate Family';
      s.players[0].trainerClassInstanceId=s.classStateByPlayerId.a.instanceId;
      require('./double-major-test-fixture')(s,'a','Birdkeeper');
      const api=require('../class-family-visit');api.open(g,'a','route-op');
      g=command(require('../route-action-commands'),g,'alice',{command:'family-visit-choose',playerId:'a',opportunityId:'route-op',pokemonId:p.id});break;
    }
    case 'restore':{
      Object.assign(p,{name:'Skarmory',currentSpecies:'Skarmory',status:'Released',rosterType:'Released',releasedSeries:'Kanto',releasedGym:2});
      s.pokemonCenterSessions=[{id:'center',playerId:'a',series:s.series,gym:s.gym,status:'active',centerCredit:1000,actionVisitId:'visit',services:[]}];
      gym.actionOperations=[{id:'op',status:'resolving',playerId:'a',linkedFeatureSessionId:'center'}];gym.activeActionOperationId='op';
      g=command(require('../pokemon-center-commands'),g,'alice',{command:'restore',playerId:'a',pokemonId:p.id});break;
    }
    case 'paint':{
      g=require('./class-elemental-fixture')('Painter');s=g.state;
      require('./double-major-test-fixture')(s,'a','Birdkeeper');
      s.players.push({id:'b',inventory:[{id:'owned',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}]});
      s.pokemonRecords.push({id:'rival',name:'Pidgey',trainerId:'b',status:'Active',rosterType:'Active'});
      s.phaseState['Kanto:G3']={currentPhase:'action'};s.currentPhase='action';
      timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
      g=command(require('../temporary-action-commands'),g,'alice',{command:'paint',playerId:'a',targetPlayerId:'b',pokemonId:'rival',inventoryId:'owned'});break;
    }
    case 'series-starter':{
      const api=require('../series-starter');s.series='Alola';s.gym=1;s.currentPhase='start';
      s.classWindow={gymKey:'Alola:G1',status:'complete'};api.stage(s);
      const r=api.execute(g,'alice',{command:'roll',series:s.series,playerId:'a',requestId:'starter',expectedVersion:g.version},'now',()=>api.pool('Alola').indexOf('Rowlet'));
      assert.ok(r.ok,r.error);g=r.game;break;
    }
  }
  const parent=g.undoFoundation?.decisions.at(-1)?.id;
  g=verify(g,'alice');
  if(parent){g=command(undo,g,'host',{command:'undo',decisionId:parent});assert.equal(rewards.offers(g,'a',true).length,0);}
});
for(const kind of ['steal','forced','takeover','waiver','chairs','roulette','swap'])test('Flock Bonus follows the actual recipient through '+kind,t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const fixture=kind==='swap'?require('./fighting-draw-swap-fixture'):kind==='chairs'?require('./fighting-draw-chairs-fixture'):
    kind==='roulette'?require('./fighting-draw-roulette-fixture'):['waiver','takeover'].includes(kind)?require('./fighting-draw-roster-fixture'):
    require('./fighting-draw-transfers-fixture');
  let g=birdkeeper(['forced','steal'].includes(kind)?fixture.fixture(kind):fixture.fixture({}));
  if(kind==='steal')g.members=[{userId:'host',role:'owner'},{userId:'alice',role:'player'}];
  for(const p of g.state.pokemonRecords.filter(p=>p.trainerId!=='a'))p.name=p.currentSpecies='Pidgey';
  require('../team-rule-context').syncOwnershipLists(g.state);
  if(kind==='swap'){
    const result=require('../temporary-action-commands').execute(g,'alice',fixture.command(g),'now',{random:()=>.9});
    assert.ok(result.ok,result.error);g=reload(result.game);
  }else{
    if(kind!=='steal')g=fixture.open(g,kind==='roulette'?'roster':kind);
    g=require('./referee-response-fixture').passAll(g);
    const event=g.state.interactionEvents.find(e=>e.status==='open');
    const result=require('../referee-resolution-command').apply(g,{activityId:event.id,promptId:'event:'+event.id,playerId:event.actorPlayerId,requestId:'resolve',expectedVersion:g.version},'now');
    assert.ok(result.ok,result.error);g=reload(result.game);
    const pending=g.state.interactionEvents.find(e=>e.status==='open'&&e.id===event.id)?.payload;
    if(pending?.chairsPending||pending?.roulettePending||pending?.waiverPending){
      const fields=pending.chairsPending?{command:'choose-chairs',rollId:pending.chairsPending.rollId,swapPlayerIds:[]}:
        pending.roulettePending?{command:'choose-roulette',rollId:pending.roulettePending.rollId,groupId:'group-0'}:
        {command:'choose-waiver',rollId:pending.waiverPending.rollId,pokemonId:pending.waiverPlan.released.find(p=>p.ownerId!=='a').pokemonId};
      g=command(require('../victory-road-rewards'),g,'alice',{...fields,playerId:'a',activityId:event.id});
    }
  }
  const source=g.undoFoundation.decisions.at(-1).id;
  g=verify(g,'alice');
  g=command(undo,g,'host',{command:'undo',decisionId:source});
  assert.equal(rewards.offers(g,'a',true).length,0);
});
for(const mode of ['honey','quick-ball','pass-presence','protect','vulture-pass'])test('Flock Bonus on a completed encounter Token acquisition: '+mode,()=>{
  let g=birdkeeper(require('./route-encounter-test-fixture').fixture());
  const rival=g.state.players[1];
  rival.siteUserId='target';g.members.push({userId:'target'});
  g.state.pokemonRecords[1].name=rival.pokemon[0]='Pidgey';
  g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[1].revisions[0].displayName='Pidgey';
  if(mode==='vulture-pass'){rival.balance=3000;rival.perks=['Vulture'];}
  if(['pass-presence','protect'].includes(mode)){
    Object.assign(rival,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    g.state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'};
  }
  const honey=mode==='honey';
  g=command(require('../route-encounter-commands'),g,'actor',{command:honey?'honey':'quick-ball',tokenId:honey?'honey':'quick',playerId:'a',targetId:'b',releaseId:'a'});
  if(['pass-presence','protect','vulture-pass'].includes(mode)){
    assert.equal(rewards.offers(g,'a',true).length,0);
    const activityId=g.state.interactionEvents.find(e=>e.status==='open').id;
    g=mode==='vulture-pass'?command(require('../perk-vulture'),g,'target',{command:'pass',playerId:'b',activityId}):
      command(require('../class-presence-choice'),g,'target',{playerId:'b',activityId,protect:mode==='protect'});
  }
  if(mode==='protect'){assert.equal(rewards.offers(g,'a',true).length,0);return;}
  const parent=g.undoFoundation.decisions.at(-1).id;
  g=verify(g,'actor');const draws=g.flockBonusReplay;
  g=command(undo,g,'host',{command:'undo',decisionId:parent});
  assert.equal(rewards.offers(g,'a',true).length,0);
  if(honey){
    g=command(require('../route-encounter-commands'),g,'actor',{command:'honey',playerId:'a',targetId:'b',tokenId:'honey',releaseId:'a'});
    const [offer]=rewards.offers(g,'a',true);
    g=command(roster,g,'actor',{command:offer.command,sourceId:offer.sourceId,pokemonId:offer.pokemonId,choice:'take',playerId:'a'});
    assert.deepEqual(g.flockBonusReplay,draws);
  }
});
for(const kind of ['final-cut','roster-roulette'])test('owner choice after '+kind+' transfers a Flying Pokémon',()=>{
  const fixture=require('./fighting-draw-event-roster-fixture');
  let g=birdkeeper(fixture.fixture(kind));
  for(const p of g.state.pokemonRecords)p.name='Pidgey';
  require('../team-rule-context').syncOwnershipLists(g.state);
  g=command(opening,g,'host',{gymKey,command:'advance'},timing);
  if(kind==='final-cut')while(!g.gymEventEngine.procedures[0].rosterEvent.result){
    const pick=fixture.pick(g);g=command(opening,g,pick.playerId,{gymKey,...pick},timing);
  }
  g=verify(g,'a');
  g=command(opening,g,'host',{gymKey,command:'roster-restart'},timing);
  assert.equal(rewards.offers(g,'a',true).length,0);
});
for(const kind of ['draft','auction'])test('Flock Bonus owner choice and host correction for '+kind,()=>{
  let g=birdkeeper(market(kind)),row=g.gymEventEngine.procedures[0];
  const name=flying(require('../event-contest-rewards').speciesPool(g.state,1));assert.ok(name);
  row.market.pool[0]=name;
  if(kind==='draft')g=command(opening,g,'alice',{gymKey,command:'draft-pick',playerId:'a',targetId:name},timing);
  else{
    g=command(auction,g,'alice',{gymKey,command:'auction-bid',playerId:'a',amount:500},timing);
    g=command(auction,g,'bob',{gymKey,command:'auction-pass',playerId:'b'},timing);
  }
  g=verify(g,'alice');
  g=command(kind==='draft'?opening:auction,g,'host',{gymKey,command:kind+'-restart'},timing);
  assert.equal(rewards.offers(g,'a',true).length,0);
});
for(const kind of ['contest','adoption','weighted'])test('Flock Bonus owner choice and host correction for '+kind,()=>{
  let g=birdkeeper(awards(kind==='adoption'?'named':kind));
  const api=kind==='contest'?opening:require('../modifier-facility-commands');
  const body=kind==='contest'?{gymKey,command:'contest-pay'}:{gymKey,command:'apply',modifierId:'mystery-adoption'};
  if(kind==='contest')g.gymEventEngine.procedures[0].contest.draws.a=flying(require('../event-contest-rewards').speciesPool(g.state));
  else g.modifierEffectLedger.instances[0].adoptions[0].pokemon.name='Pidgey';
  const options=kind==='weighted'?{...timing,selectedInstanceId:'adoption-selection'}:timing;
  g=command(api,g,'host',body,options);
  g=verify(g,'alice');
  g=command(api,g,'host',{...body,command:kind==='contest'?'contest-restart':'undo'},options);
  assert.equal(rewards.offers(g,'a',true).length,0);
});
test('Modifier Roulette adoption retains its owner choice and reverses the award after host correction',()=>{
  let g=birdkeeper(awards('roulette'));
  const roulette=require('../modifier-roulette-effects');
  const patch=roulette.apply(g,{addModifierId:'mystery-adoption',instanceId:'roulette-adoption',
    grantSelections:g.state.players.map(p=>({playerId:p.id,name:'Pidgey'}))},'now');
  g=verify(reload(g),'alice');roulette.reverse(g,reload(patch));
  assert.equal(rewards.offers(g,'a',true).length,0);
});
