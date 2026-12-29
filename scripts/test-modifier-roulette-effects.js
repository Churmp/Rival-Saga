'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const effects=require('../modifier-roulette-effects');
const {actionPrice}=require('../modifier-action-rules');
const {modifierLoad}=require('../modifier-selection');

const now='2026-12-06T12:00:00Z',gymKey='Kanto:G3';
const tierClauses=['restricted-division','tier-showcase','natural-league'];
for(const modifierId of [...tierClauses,'tera-festival','tera-embargo','move-embargo','ability-embargo',
 'open-books','open-teamsheets','partial-preview','scouting-report','torment'])test((tierClauses.includes(modifierId)?'Roulette tier clause ':'Roulette Party rule ')+modifierId+' reverses before lock and rejects locked mutations',()=>{
 const game=fixture(),before=structuredClone(game);
 const added=effects.apply(game,{addModifierId:modifierId,instanceId:'tier-source'},now);
 const removed=effects.apply(game,{removeId:'tier-source'},now);
 effects.reverse(game,JSON.parse(JSON.stringify(removed)));
 game.serverLockedTeams={[gymKey]:['one']};
 const locked=structuredClone(game);
 assert.throws(()=>effects.apply(game,{removeId:'tier-source'},now),/locked Battle Party/);
 assert.throws(()=>effects.reverse(game,added),/locked Battle Party/);
 assert.deepEqual(game,locked);
 delete game.serverLockedTeams;
 effects.reverse(game,JSON.parse(JSON.stringify(added)));
 assert.deepEqual(game,before);
 const cannotAdd=fixture();cannotAdd.serverLockedTeams={[gymKey]:['one']};
 assert.throws(()=>effects.apply(cannotAdd,{addModifierId:modifierId,instanceId:'late'},now),/locked Battle Party/);
});
test('Roulette validates and replays the exact five saved Item Rental offers',()=>{
 const game=fixture(),before=structuredClone(game);
 const rentalPool=require('../modifier-development-commands').itemPool().slice(0,5).map((row,index)=>({id:row.id,roll:index/10}));
 const operation={addModifierId:'item-rental',instanceId:'rentals'};
 for(const malformed of [undefined,rentalPool.slice(1),[rentalPool[0],...rentalPool.slice(0,4)]]){
  assert.throws(()=>effects.apply(game,{...operation,rentalPool:malformed},now),/five saved Item Rental offers/);
  assert.deepEqual(game,before);
 }
 const patch=effects.apply(game,{...operation,rentalPool},now);
 const saved=structuredClone(game);
 assert.deepEqual(game.modifierEffectLedger.instances[0].parameters.pool.map(({id,roll})=>({id,roll})),rentalPool);
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 effects.apply(game,{...operation,rentalPool},now);
 assert.deepEqual(game,saved);
});

for(const modifierId of ['ability-draft','move-draft'])test('Roulette '+modifierId+' replaces its Embargo and preserves private draws through correction',()=>{
 const game=fixture(),embargo=modifierId.replace('draft','embargo');
 effects.apply(game,{addModifierId:embargo,instanceId:'embargo'},now);
 const check=effects.preflight(game,now);
 assert.equal(check.add.excluded.find(row=>row.modifierId===modifierId)?.reason,'fully_suppressed');
 assert.ok(check.targets.find(row=>row.instanceId==='embargo').replacement.eligible.some(row=>row.modifierId===modifierId));
 const operation={removeId:'embargo',addModifierId:modifierId,instanceId:'draft'};
 const patch=effects.apply(game,operation,now);
 game.serverLockedTeams={[gymKey]:['one']};
 assert.throws(()=>effects.reverse(game,patch),/locked Battle Party/);
 assert.throws(()=>effects.apply(game,{removeId:'draft'},now),/locked Battle Party/);
 delete game.serverLockedTeams;
 const offers=modifierId==='move-draft'?['Tackle','Surf','Crunch','Charm','Ember']:['Static','Blaze','Torrent','Overgrow','Guts'];
 game.battleDraftLedger={draft:{offers:{one:offers},pools:{one:offers},receipts:[]}};
 for(const dependency of ['assignment','reroll']){
  game.state.gymBattleDraftAssignments=dependency==='assignment'?[{sourceId:'draft',modifierId,playerId:'one',pokemonId:'partner',option:offers[0]}]:[];
  game.postRollWindows=dependency==='reroll'?[{source:{kind:'battle-draft',sourceId:'draft'},status:'responding'}]:[];
  const before=structuredClone(game);
  assert.equal(effects.preflight(game,now).targets.find(row=>row.instanceId==='draft').reason,'dependent_draft_decision');
  assert.throws(()=>effects.apply(game,{removeId:'draft'},now),/draft Reroll or undo its assignment/);
  assert.throws(()=>effects.reverse(game,patch),/draft Reroll or undo its assignment/);
  assert.deepEqual(game,before);
 }
 game.postRollWindows=[];
 const removal=effects.apply(game,{removeId:'draft'},now);
 effects.reverse(game,JSON.parse(JSON.stringify(removal)));
 const restored=structuredClone(game);
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 effects.apply(game,operation,now);
 assert.deepEqual(game,restored);
 assert.equal(game.state.modifierInstances.some(row=>Object.hasOwn(row,'offers')),false);
});

test('Open Format correction waits for later customization grants',()=>{
 const game=fixture(),before=structuredClone(game);
 game.state.pokemonRecords=[{id:'custom',trainerId:'one',name:'Pikachu',effectBuffs:[]}];
 const patch=effects.apply(game,{addModifierId:'open-format',instanceId:'format'},now);
 game.state.pokemonRecords[0].effectBuffs.push({id:'ability',type:'abilityGrant',status:'active',series:'Kanto',gym:3,abilityName:'Huge Power'});
 const saved=structuredClone(game);
 assert.throws(()=>effects.reverse(game,patch),/Undo later Move or Ability grants/);
 assert.deepEqual(game,saved);
 game.state.pokemonRecords[0].effectBuffs=[];
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game.state.modifierInstances,before.state.modifierInstances);
});

function fixture(){
  return {state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{[gymKey]:{currentPhase:'action'}},
    players:[{id:'one',balance:4000},{id:'two',balance:4000}],moneyLedger:[{id:'earlier',playerId:'two',amount:-2000}]}};
}

for(const kind of ['primary','secondary'])for(const modifierId of ['identity-crisis','classless-gym'])test('Roulette '+modifierId+' validates '+kind+' Presence choices and reverses the exact spend',()=>{
 const game=fixture(),state=game.state;
 state.classStateByPlayerId={};
 for(const [index,player] of state.players.entries()){
  player.trainerClass=index?'Ranger':kind==='secondary'?'Scientist':'Ace Trainer';
  player.trainerClassInstanceId='owned-'+player.id;
  state.classStateByPlayerId[player.id]={className:player.trainerClass,instanceId:player.trainerClassInstanceId,
   lifetimeGyms:9,classAge:1,...(!index&&kind==='primary'?{presence:2,presenceGymKey:gymKey}:{})};
 }
 if(kind==='secondary')Object.assign(require('./double-major-test-fixture')(state,'one','Ace Trainer'),
  {presence:2,presenceGymKey:gymKey});
 state.openingClassPresenceExemptions={earlier:['two']};
 const before=structuredClone(game),counter=require('../class-presence-counter');
 const offer=counter.offer(state,'one');
 assert.ok(offer);
 const target={...offer,pokemonId:''};
 const operation={addModifierId:modifierId,instanceId:'protected',classSeed:'saved-draw'};
 assert.throws(()=>effects.apply(game,operation,now),/must choose Presence protection/);
 assert.throws(()=>effects.apply(game,{...operation,presenceChoices:{one:{target:{...target,count:1},protect:true}}},now),
  /must choose Presence protection/);
 assert.deepEqual(game,before);
 const patch=effects.apply(game,{...operation,presenceChoices:{one:{target,protect:true}}},now);
 const balance=()=>(kind==='secondary'?state.doubleMajor.byPlayerId.one:state.classStateByPlayerId.one).presence;
 assert.equal(balance(),1);
 assert.equal(state.players[0].trainerClassInstanceId,'owned-one');
 if(modifierId==='identity-crisis')assert.equal(state.players[1].trainerClassInstanceId,'protected:two');
 else{
  const {playerSystemSuppressed}=require('../token-control-effects');
  assert.equal(playerSystemSuppressed(state,'one','class'),false);
  assert.equal(playerSystemSuppressed(state,'two','class'),true);
 }
 const removed=effects.apply(game,{removeId:'protected'},now);
 assert.equal(balance(),1);
 assert.deepEqual(state.openingClassPresenceExemptions,{earlier:['two']});
 effects.reverse(game,JSON.parse(JSON.stringify(removed)));
 assert.deepEqual(state.openingClassPresenceExemptions,{earlier:['two'],protected:['one']});
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game,before);
});

test('Double Major replaces earlier copies, preserves newer copies on removal and reverses the exact Class sources',()=>{
 const game=fixture(),state=game.state;
 state.players.forEach((player,index)=>Object.assign(player,{trainerClass:['Scientist','Veteran'][index],trainerClassInstanceId:'primary-'+player.id}));
 const copied={instanceId:'first-copy',className:'Ace Trainer',presence:2,copiedAccess:{series:'Kanto',gym:2,durationGyms:2}};
 state.doubleMajor={sourceId:'older-reward',gymKey:'Kanto:G2',byPlayerId:{one:copied}};
 const before=structuredClone(game);
 const operation={addModifierId:'double-major',instanceId:'major',classSeed:'secondary-seed'};
 assert.throws(()=>effects.apply(game,{...operation,classSeed:''},now),/saved Double Major draw/);
 assert.throws(()=>effects.apply(game,{...operation,addModifierId:'open-enrollment'},now),/closed at Gym Start/);
 assert.deepEqual(game,before);
 const activation=effects.apply(game,operation,now);
 const drawn=structuredClone(state.doubleMajor);
 assert.equal(new Set(Object.values(drawn.byPlayerId).map(row=>row.className)).size,2);
 assert.ok(Object.values(drawn.byPlayerId).every(row=>!['Ace Trainer','Scientist','Veteran'].includes(row.className)));
 const newer={...copied,instanceId:'newer-reward',className:'Sage'};
 state.doubleMajor.byPlayerId.one=newer;
 assert.throws(()=>effects.reverse(game,activation),/later Class decisions/);
 const removal=effects.apply(game,{removeId:'major'},now);
 assert.deepEqual(state.doubleMajor.byPlayerId,{one:newer});
 assert.ok(!JSON.stringify(state.doubleMajor).includes('first-copy'));
 effects.reverse(game,JSON.parse(JSON.stringify(removal)));
 assert.deepEqual(state.doubleMajor.byPlayerId,{...drawn.byPlayerId,one:newer});
 state.doubleMajor=structuredClone(drawn);
 effects.reverse(game,JSON.parse(JSON.stringify(activation)));
 assert.deepEqual(game,before);
});

test('Type Draft validates its saved types and first Route Action timing',()=>{
 const game=fixture(),state=game.state;
 state.gymResults=[{key:'Kanto:G2',finalizedAt:'then'}];
 state.players.forEach((player,i)=>{player.seriesPerformance=[{label:'Kanto',sagaPoints:i}];});
 const types=['Water','Fire','Grass','Rock','Ground'];
 const operation={addModifierId:'type-draft',instanceId:'draft',parameters:{types},routeSeed:'private-draft'};
 assert.throws(()=>effects.apply(game,{...operation,parameters:{types:['Water',...types.slice(0,4)]}},now),/five different/);
 assert.throws(()=>effects.apply(game,{...operation,routeSeed:''},now),/private Type Draft Route draw/);
 const added=effects.apply(game,operation,now);
 assert.deepEqual(state.modifierInstances[0].parameters,{types,order:['one','two'],placements:{one:2,two:1},picks:[]});
 const removed=effects.apply(game,{removeId:'draft'},now);
 const first={playerId:'one',type:'route-exploration',gym:3,status:'completed'};
 state.v2={actionPhaseBySeriesId:{Kanto:{actions:[{...first,routePassParentId:'bonus'}]}}};
 effects.reverse(game,removed);
 effects.reverse(game,added);
 state.v2.actionPhaseBySeriesId.Kanto.actions.push(first);
 assert.equal(effects.preflight(game,now).add.excluded.find(row=>row.modifierId==='type-draft').reason,'first_route_already_started');
 assert.throws(()=>effects.apply(game,operation,now),/first Route Action to be available/);
});

test('Rule Echo requires the current opening and rechecks the target after removing the replacement source',()=>{
 const game=fixture(),state=game.state,key='Kanto:G4';
 state.gym=4;state.phaseState={[key]:{currentPhase:'action'}};
 effects.apply(game,{addModifierId:'prize-money',instanceId:'prize'},now);
 const operation={addModifierId:'rule-echo',instanceId:'echo',parameters:{targetInstanceId:'prize'}};
 assert.throws(()=>effects.apply(game,operation,now),/completed current Gym opening/);
 game.openingFlowLedger={stage:'complete',generation:{gymKey:key,instances:[]}};
 const before=structuredClone(game);
 assert.throws(()=>effects.apply(game,{...operation,removeId:'prize'},now),/not eligible/);
 assert.deepEqual(game,before);
 game.openingFlowLedger.generation.instances.push({
  modifierId:'rule-echo',instanceId:'natural-echo',gymKey:key,status:'active',parameters:operation.parameters,contributesToLoad:true
 });
 const removed=effects.apply(game,{removeId:'natural-echo'},now);
 assert.equal(game.openingFlowLedger.generation.instances[0].status,'canceled');
 effects.reverse(game,JSON.parse(JSON.stringify(removed)));
 assert.equal(game.openingFlowLedger.generation.instances[0].status,'active');
});

test('Loaner Program rechecks the entire saved offer pool against the replacement tier',()=>{
 const game=fixture(),acquisition=require('../modifier-route-acquisition');
 const loanerPool=acquisition.loanerPool(game.state,()=>0);
 const operation={addModifierId:'loaner-program',instanceId:'loaners',loanerPool};
 effects.apply(game,{addModifierId:'power-creep',instanceId:'shift'},now);
 const before=structuredClone(game);
 assert.throws(()=>effects.apply(game,operation,now),/five saved natural-tier Loaner offers/);
 for(const malformed of [loanerPool.slice(1),[loanerPool[0],...loanerPool.slice(0,4)],
   [{...loanerPool[0],name:'Not an obtainable Pokémon'},...loanerPool.slice(1)]]){
  assert.throws(()=>effects.apply(game,{...operation,removeId:'shift',loanerPool:malformed},now),
   /five saved natural-tier Loaner offers/);
  assert.deepEqual(game,before);
 }
 const patch=effects.apply(game,{...operation,removeId:'shift'},now);
 assert.deepEqual(game.state.modifierInstances.at(-1).parameters.pool,loanerPool);
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game,before);
});

test('City Festival keeps distinct eligible venues, exact child sources and a private Seller’s Market baseline',()=>{
 const game=fixture();
 game.openingFlowLedger={generation:{gymKey,instances:[]}};
 const operation={addModifierId:'city-festival',instanceId:'festival',parameters:{bonusIds:['center-subsidy','sellers-market']}};
 assert.equal(effects.preflight(game,now).add.unresolved.find(row=>row.modifierId==='city-festival').reason,'missing_gym_start_inventory');
 assert.throws(()=>effects.apply(game,operation,now),/saved Gym Start inventory/);
 game.facilityGymStart={gymKey,inventory:[{playerId:'one',itemId:'owned',product:'Potion'}]};
 const before=structuredClone(game);
 for(const bonusIds of [['center-subsidy','rescue-week'],['center-subsidy','center-subsidy'],['center-subsidy']]){
  assert.throws(()=>effects.apply(game,{...operation,parameters:{bonusIds}},now),/parameters are no longer eligible/);
  assert.deepEqual(game,before);
 }
 const patch=effects.apply(game,operation,now);
 const active=structuredClone(game),state=game.state;
 assert.equal(modifierLoad(state.modifierInstances,gymKey),1);
 const market=state.modifierInstances.at(-1);
 assert.equal(market.parentInstanceId,'festival');
 assert.equal(market.startingInventory,undefined);
 assert.deepEqual(game.modifierEffectLedger.instances.at(-1).startingInventory,game.facilityGymStart.inventory);
 const preflight=effects.preflight(game,now);
 assert.deepEqual(preflight.targets.map(row=>row.instanceId),['festival']);
 assert.ok(preflight.targets[0].replacement.eligible.some(row=>row.modifierId==='center-subsidy'));
 const removed=effects.apply(game,{removeId:'festival',addModifierId:'center-subsidy',instanceId:'replacement'},now);
 assert.ok(game.openingFlowLedger.generation.instances.slice(0,3).every(row=>row.status==='canceled'));
 assert.equal(modifierLoad(state.modifierInstances,gymKey),1);
 effects.reverse(game,JSON.parse(JSON.stringify(removed)));
 assert.deepEqual(game,active);
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game,before);
});

test('Inventory Purge preflight and activation use the frozen opening Token pools',()=>{
 const game=fixture(),state=game.state,key='Kanto:G4';
 state.gym=4;state.phaseState={[key]:{currentPhase:'action'}};
 const operation={addModifierId:'inventory-purge',instanceId:'purge'};
 const pool=()=>effects.preflight(game,now).add;
 assert.equal(pool().unresolved.find(row=>row.modifierId==='inventory-purge').reason,'missing_opening_inventory');
 assert.throws(()=>effects.apply(game,operation,now),/saved Gym Start Tokens/);
 const capturedAt='2026-12-06T10:00:00Z';
 game.facilityGymStart={gymKey:key,openingConsumables:{one:[],two:[]},capturedAt};
 state.players[0].inventory=[{id:'later',name:'Reroll',type:'TOKEN'}];
 assert.equal(pool().excluded.find(row=>row.modifierId==='inventory-purge').reason,'no_markable_tokens');
 const createdAt='2026-12-06T11:00:00Z';
 game.openingFlowLedger={generation:{gymKey:key,createdAt,instances:[],
  context:{openingConsumables:{one:['a','b','c'],two:['d']}}}};
 assert.ok(pool().eligible.some(row=>row.modifierId==='inventory-purge'));
 const before=structuredClone(game);
 for(const markedTokenIds of [undefined,['a','b'],['a','a','d'],['a','b','c'],['a','later','d']]){
  assert.throws(()=>effects.apply(game,{...operation,markedTokenIds},now),/exact legal Inventory Purge marks/);
  assert.deepEqual(game,before);
 }
 const markedTokenIds=['a','c','d'];
 const patch=effects.apply(game,{...operation,markedTokenIds},now);
 assert.deepEqual(state.modifierInstances[0].parameters,{markedTokenIds});
 assert.equal(game.modifierEffectLedger.instances[0].markedSince,createdAt);
 assert.deepEqual(state.players,before.state.players);
 effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game,before);
});

test('Ceasefire removal and correction change future declarations and replacement eligibility',()=>{
 const game=fixture(),state=game.state,control=require('../token-control-effects');
 const before=structuredClone(game);
 const added=effects.apply(game,{addModifierId:'ceasefire',instanceId:'ceasefire'},now);
 assert.match(control.ceasefireTokenReason(state,'restrict-token'),/Ceasefire/);
 assert.equal(control.ceasefireTokenReason(state,'snatch'),'');
 const preflight=effects.preflight(game,now);
 assert.equal(preflight.add.excluded.find(row=>row.modifierId==='trade-deadline').reason,'fully_suppressed');
 assert.ok(preflight.targets.find(row=>row.instanceId==='ceasefire').replacement.eligible
  .some(row=>row.modifierId==='trade-deadline'));
 const changed=effects.apply(game,{removeId:'ceasefire',addModifierId:'trade-deadline',instanceId:'deadline'},now);
 assert.equal(control.ceasefireTokenReason(state,'restrict-token'),'');
 effects.reverse(game,JSON.parse(JSON.stringify(changed)));
 assert.match(control.ceasefireTokenReason(state,'restrict-token'),/Ceasefire/);
 effects.reverse(game,JSON.parse(JSON.stringify(added)));
 assert.deepEqual(game,before);
});

for(const next of ['migration-shift','new-arrivals'])test('Roulette replaces Native Season with '+next+' against the restored residents',()=>{
 const game=fixture(),state=game.state;
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 state.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'season',pokemonCatalog:catalog})}};
 const routes=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes;
 const baseline=structuredClone(game);
 const add={addModifierId:'native-season',instanceId:'season',routeSeed:'winter'};
 const incoming={addModifierId:next,instanceId:'next',routeSeed:'spring'};
 const before=effects.apply(game,add,now);
 const seasonal=structuredClone(routes(game));
 const report=effects.preflight(game,now);
 assert.ok(report.targets.find(row=>row.instanceId==='season').replacement.eligible.some(row=>row.modifierId===next));
 const saved=structuredClone(game);
 assert.throws(()=>effects.apply(game,{...incoming,removeId:'season',routeSeed:''},now),/private Route draw/);
 assert.deepEqual(game,saved);
 const change=effects.apply(game,{...incoming,removeId:'season'},now);
 effects.apply(baseline,incoming,now);
 assert.deepEqual(routes(game),routes(baseline));
 const reversed=JSON.parse(JSON.stringify(change));
 effects.reverse(game,reversed);
 assert.deepEqual(routes(game),seasonal);
 const {routeId,seasonal:resident}=game.modifierEffectLedger.instances.find(row=>row.id==='season').season.replaced[0];
 const route=routes(game).find(row=>row.routeId===routeId);
 (route.privateKnowledgeByPlayerId.one||=[]).push(resident.residentId);
 const known=structuredClone(game);
 assert.throws(()=>effects.reverse(game,before),/later Route discoveries/);
 assert.deepEqual(game,known);
 const remove=effects.apply(game,{removeId:'season'},now);
 const prior=known.modifierEffectLedger.instances.find(row=>row.id==='season').season.replaced[0].prior;
 routes(game).find(row=>row.routeId===routeId).privateKnowledgeByPlayerId.one.push(prior.residentId);
 assert.throws(()=>effects.reverse(game,remove),/later Route discoveries/);
});

test('Roulette corrects sequential permanent Route changes and recognizes older completed sources',()=>{
 const game=fixture(),s=game.state;
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 s.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'sequence',pokemonCatalog:catalog})}};
 const routes=()=>s.v2.routeEncounterBySeriesId.Kanto.routes;
 const initial=structuredClone(routes());
 const migrate={addModifierId:'migration-shift',instanceId:'migrate',routeSeed:'migration'};
 const arrive={addModifierId:'new-arrivals',instanceId:'arrive',routeSeed:'arrival'};
 const missing={...arrive,routeSeed:''};
 assert.throws(()=>effects.apply(game,missing,now),/private Route draw/);
 const first=effects.apply(game,migrate,now);
 const migrated=structuredClone(routes());
 routes()[0].pendingEncounterOpportunities.push({status:'pending'});
 const pending=structuredClone(game);
 assert.throws(()=>effects.apply(game,arrive,now),/not eligible/);
 assert.deepEqual(game,pending);
 routes()[0].pendingEncounterOpportunities.pop();
 const second=effects.apply(game,arrive,now);
 routes()[0].pendingEncounterOpportunities.push({status:'pending'});
 assert.throws(()=>effects.reverse(game,second),/pending Route encounter/);
 routes()[0].pendingEncounterOpportunities.pop();
 effects.reverse(game,second);
 assert.deepEqual(routes(),migrated);
 effects.reverse(game,first);
 assert.deepEqual(routes(),initial);
 for(const modifierId of ['migration-shift','new-arrivals']){
  const old={id:modifierId,instanceId:modifierId,gymKey,modifierId,status:'active',contributesToLoad:true};
  (s.modifierInstances||=[]).push(old);
 }
 const report=effects.preflight(game,now);
 assert.equal(report.emptyGym,true);
 for(const old of s.modifierInstances){
  assert.ok(report.add.excluded.some(row=>row.modifierId===old.modifierId&&row.reason==='already_active_nonstackable'));
  assert.throws(()=>effects.apply(game,{removeId:old.id},now),/removal lifecycle/);
 }
});

test('Roulette reassesses disclosure after a suppressor is removed and protects Open Teamsheets records',()=>{
 const game=fixture();
 effects.apply(game,{addModifierId:'no-held-items',instanceId:'no-items'},now);
 const before=structuredClone(game);
 const report=effects.preflight(game,now);
 assert.ok(report.add.excluded.some(row=>row.modifierId==='open-books'&&row.reason==='fully_suppressed'));
 assert.ok(report.targets.find(row=>row.instanceId==='no-items').replacement.eligible.some(row=>row.modifierId==='open-books'));
 const change=effects.apply(game,{removeId:'no-items',addModifierId:'open-books',instanceId:'books'},now);
 assert.equal(game.state.modifierInstances.find(row=>row.id==='books').status,'active');
 effects.reverse(game,change);
 assert.deepEqual(game,before);
 const projected=structuredClone(game.state);
 projected.modifierInstances.push({id:'forged-sheets',gymKey,modifierId:'open-teamsheets',status:'active'});
 assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,projected),/requires server commands/);
});

for(const [first,replacement] of [['short-match','long-match'],['free-agency','late-registration']])test('Roulette changes '+first+' to '+replacement+' and reverses before Team Lock',()=>{
 const game=fixture();
 game.state.pokemonRecords=game.state.players.flatMap(player=>{
  player.badgePoints=40;
  return Array.from({length:8},(_,i)=>({id:player.id+i,trainerId:player.id,name:'Pikachu',rosterType:'Active',status:'Active'}));
 });
 const roster=require('../team-rule-context');
 const added=effects.apply(game,{addModifierId:first,instanceId:'original'},now);
 const previous=structuredClone(game);
 assert.ok(roster.gymPartyModifier(game.state,first));
 if(first==='short-match')assert.throws(()=>effects.apply(game,{addModifierId:replacement,instanceId:'conflict'},now),/not eligible/);
 const change=effects.apply(game,{removeId:'original',addModifierId:replacement,instanceId:'replacement'},now);
 assert.ok(roster.gymPartyModifier(game.state,replacement));
 game.serverLockedTeams={[gymKey]:['one']};
 assert.throws(()=>effects.reverse(game,change),/locked Battle Party/);
 assert.throws(()=>effects.apply(game,{removeId:'replacement'},now),/locked Battle Party/);
 delete game.serverLockedTeams;
 effects.reverse(game,JSON.parse(JSON.stringify(change)));
 assert.deepEqual(game,previous);
 effects.reverse(game,added);
 assert.equal(roster.lineupSize(game.state),6);
});

test('Roulette replaces opposing tier shifts and restores their exact source on correction',()=>{
 const game=fixture(),forms=require('../team-form-rules');
 const original=structuredClone(game);
 const added=effects.apply(game,{addModifierId:'power-creep',instanceId:'higher'},now);
 const higher=structuredClone(game);
 assert.equal(forms.gymNaturalTier(game.state),'Safari Elite');
 assert.throws(()=>effects.apply(game,{addModifierId:'power-recession',instanceId:'lower'},now),/not eligible/);
 const options=effects.preflight(game,now);
 assert.ok(options.add.excluded.some(row=>row.modifierId==='power-recession'&&row.reason==='hard_conflict'));
 assert.ok(options.targets.find(row=>row.instanceId==='higher').replacement.eligible.some(row=>row.modifierId==='power-recession'));
 const change=effects.apply(game,{removeId:'higher',addModifierId:'power-recession',instanceId:'lower'},now);
 assert.equal(forms.gymNaturalTier(game.state),'LC Elite');
 const removed=effects.apply(game,{removeId:'lower'},now);
 assert.equal(forms.gymNaturalTier(game.state),'Safari');
 effects.reverse(game,JSON.parse(JSON.stringify(removed)));
 game.serverLockedTeams={[gymKey]:['one']};
 assert.throws(()=>effects.reverse(game,change),/locked Battle Party/);
 assert.throws(()=>effects.apply(game,{removeId:'lower'},now),/locked Battle Party/);
 delete game.serverLockedTeams;
 effects.reverse(game,JSON.parse(JSON.stringify(change)));
 assert.deepEqual(game,higher);
 effects.reverse(game,added);
 assert.deepEqual(game,original);
});

test('Roulette replaces Tera Festival with Tera Embargo and restores Festival on correction',()=>{
 const game=fixture(),permissions=require('../team-permission-rules');
 effects.apply(game,{addModifierId:'tera-festival',instanceId:'festival'},now);
 const festival=structuredClone(game);
 assert.throws(()=>effects.apply(game,{addModifierId:'tera-embargo',instanceId:'conflict'},now),/not eligible/);
 assert.deepEqual(game,festival);
 const change=effects.apply(game,{removeId:'festival',addModifierId:'tera-embargo',instanceId:'embargo'},now);
 assert.equal(permissions.effectiveTeraType(game.state,'Fire'),'');
 assert.equal(modifierLoad(game.state.modifierInstances,gymKey),1);
 effects.reverse(game,JSON.parse(JSON.stringify(change)));
 assert.deepEqual(game,festival);
 assert.equal(permissions.effectiveTeraType(game.state,'Fire'),'Fire');
});

test('Roulette pricing Add, Change and Remove change global quotes and preserve saved payments',()=>{
  const game=fixture();
  game.openingFlowLedger={generation:{gymKey,instances:[]}};
  const before=structuredClone(game);
  const add=effects.apply(game,{addModifierId:'cost-of-living',instanceId:'first'},now);
  assert.equal(actionPrice(game.state,2000).finalPrice,2500);
  assert.equal(modifierLoad(game.state.modifierInstances,gymKey),1);
  assert.deepEqual(actionPrice(game.state,2000).modifierIds,['first']);
  const change=effects.apply(game,{removeId:'first',addModifierId:'sale-week',instanceId:'second'},now);
  assert.equal(actionPrice(game.state,2000).finalPrice,1500);
  assert.deepEqual(actionPrice(game.state,2000).modifierIds,['second']);
  assert.equal(modifierLoad(game.state.modifierInstances,gymKey),1);
  assert.equal(game.openingFlowLedger.generation.instances[0].status,'canceled');
  const remove=effects.apply(game,{removeId:'second'},now);
  assert.equal(actionPrice(game.state,2000).finalPrice,2000);
  assert.equal(modifierLoad(game.state.modifierInstances,gymKey),0);
  assert.deepEqual(game.state.players,before.state.players);
  assert.deepEqual(game.state.moneyLedger,before.state.moneyLedger);
  const reloaded=JSON.parse(JSON.stringify(game));
  for(const patch of [remove,change,add])effects.reverse(reloaded,JSON.parse(JSON.stringify(patch)));
  assert.deepEqual(reloaded,before);
});

test('Roulette pricing retains compatible rules and validates the exact current target before writing',()=>{
  const game=fixture();
  effects.apply(game,{addModifierId:'cost-of-living',instanceId:'first'},now);
  effects.apply(game,{addModifierId:'sale-week',instanceId:'second'},now);
  assert.equal(actionPrice(game.state,2000).finalPrice,2000);
  assert.deepEqual(actionPrice(game.state,2000).modifierIds,['first','second']);
  for(const [operation,message] of [
    [{addModifierId:'sale-week',instanceId:'duplicate'},/not eligible/],
    [{removeId:'first',addModifierId:'cost-of-living',instanceId:'same'},/different Modifier/],
    [{removeId:'foreign',addModifierId:'sale-week',instanceId:'third'},/removal lifecycle/],
    [{removeId:'first',addModifierId:'double-major',instanceId:'third'},/saved Double Major draw/],
    [{removeId:'first',addModifierId:'unknown-modifier',instanceId:'third'},/activation lifecycle/]
  ]){
    const saved=structuredClone(game);
    assert.throws(()=>effects.apply(game,operation,now),message);
    assert.deepEqual(game,saved);
  }
  const missing=fixture();
  missing.state.modifierInstances=structuredClone(game.state.modifierInstances);
  assert.throws(()=>effects.apply(missing,{removeId:'first'},now),/Restore the current Gym Modifier history/);
});

test('Roulette pricing correction waits for later decisions and rejects use outside Action',()=>{
  const game=fixture();
  const patch=effects.apply(game,{addModifierId:'sale-week',instanceId:'source'},now);
  game.state.moneyLedger.unshift({id:'later',playerId:'two',amount:-1500,gymModifierIds:['source']});
  assert.throws(()=>effects.reverse(game,patch),/Undo later Modifier or payment decisions/);
  const projected=structuredClone(game.state);
  projected.modifierInstances[0].status='canceled';
  assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,projected),/server-owned/);
  game.state.phaseState[gymKey].currentPhase='battle';
  assert.throws(()=>effects.apply(game,{removeId:'source'},now),/requires the Action Phase/);
});

test('Roulette changes Battle Party clauses before the current Gym lock and protects saved clauses',()=>{
  const game=fixture();
  game.serverLockedTeams={'Kanto:G2':['one']};
  game.state.battleTeams={[gymKey]:{one:{locked:false}}};
  const apply=operation=>effects.apply(game,operation,now);
  const before=structuredClone(game);
  const add=apply({addModifierId:'no-recovery',instanceId:'moves'});
  const change=apply({removeId:'moves',addModifierId:'item-clause',instanceId:'items'});
  const remove=apply({removeId:'items'});
  effects.reverse(game,remove);
  const active=structuredClone(game);
  for(const usePrivateLock of [true,false]){
    if(usePrivateLock)game.serverLockedTeams[gymKey]=['two'];
    else game.state.battleTeams[gymKey].one.locked=true;
    const locked=structuredClone(game);
    const preflight=effects.preflight(game,now);
    assert.ok(preflight.add.excluded.some(row=>row.modifierId==='priority-ban'&&row.reason==='team_already_locked'));
    assert.deepEqual(preflight.targets.find(row=>row.instanceId==='items'),
      {instanceId:'items',modifierId:'item-clause',reason:'team_already_locked',replacement:null});
    for(const operation of [{addModifierId:'priority-ban',instanceId:'new'},{removeId:'items'},
      {removeId:'items',addModifierId:'sale-week',instanceId:'new'}]){
      assert.throws(()=>apply(operation),/already has a locked Battle Party/);
    }
    assert.throws(()=>effects.reverse(game,change),/already has a locked Battle Party/);
    assert.deepEqual(game,locked);
    game.serverLockedTeams=structuredClone(active.serverLockedTeams);
    game.state.battleTeams=structuredClone(active.state.battleTeams);
  }
  effects.reverse(game,change);
  effects.reverse(game,add);
  assert.deepEqual(game,before);
  for(const modifierId of ['all-out-offense','technical-battle','item-clause','ability-clause','no-setup',
    'tier-diversity','weather-license','terrain-license']){
    const projected={...game.state,modifierInstances:[{id:'invented',gymKey,modifierId,status:'active'}]};
    assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,projected),/requires? server commands/);
  }
});

test('Roulette respects Exhibition suppression and reassesses a replacement without the removed Embargo',()=>{
  const game=fixture();
  const add=(modifierId,removeId)=>effects.apply(game,{addModifierId:modifierId,instanceId:modifierId,removeId},now);
  add('move-embargo');
  add('ability-embargo');
  const before=structuredClone(game);
  const report=effects.preflight(game,now);
  for(const modifierId of ['stabmons-exhibition','alphabet-cup-exhibition','aaa-exhibition','inheritance-exhibition']){
    assert.ok(report.add.excluded.some(row=>row.modifierId===modifierId&&row.reason==='fully_suppressed'));
    assert.throws(()=>add(modifierId),/not eligible for this Gym/);
  }
  assert.deepEqual(game,before);
  const replace=report.targets.find(row=>row.modifierId==='move-embargo').replacement;
  assert.ok(replace.eligible.some(row=>row.modifierId==='stabmons-exhibition'));
  assert.ok(replace.eligible.some(row=>row.modifierId==='inheritance-exhibition'));
  const change=add('stabmons-exhibition','move-embargo');
  assert.ok(game.state.modifierInstances.some(row=>row.modifierId==='stabmons-exhibition'&&row.status==='active'));
  effects.reverse(game,change);
  assert.deepEqual(game,before);
});

test('Roulette validates rolled Party permissions and restores the exact selected parameter on correction',()=>{
  const game=fixture();
  game.openingFlowLedger={generation:{gymKey,instances:[]}};
  const add=(modifierId,parameters,removeId)=>effects.apply(game,
    {addModifierId:modifierId,instanceId:modifierId,parameters,removeId},now);
  const before=structuredClone(game);
  for(const [modifierId,parameters] of [['type-specialization',{type:'Electric'}],
    ['weather-license',{weather:'Sand'}],['terrain-license',{terrain:'Psychic'}]]){
    const eligible=effects.preflight(game,now).add.eligible.find(row=>row.modifierId===modifierId);
    assert.ok(eligible.legalParameters.some(option=>JSON.stringify(option)===JSON.stringify(parameters)));
    assert.throws(()=>add(modifierId,{...parameters,extra:true}),/parameters are no longer eligible/);
    assert.deepEqual(game,before);
  }
  add('weather-license',{weather:'Sand'});
  const saved=structuredClone(game);
  const change=add('terrain-license',{terrain:'Psychic'},'weather-license');
  for(const rows of [game.state.modifierInstances,game.modifierEffectLedger.instances,game.openingFlowLedger.generation.instances]){
    assert.equal(rows[0].status,'canceled');
    assert.deepEqual(rows[1].parameters,{terrain:'Psychic'});
  }
  effects.reverse(game,change);
  assert.deepEqual(game,saved);
});

test('Roulette Party payouts preserve the exact selected pair through Change, Remove and correction',()=>{
  const game=fixture();
  const apply=operation=>effects.apply(game,operation,now);
  const before=structuredClone(game);
  const taxOptions=effects.preflight(game,now).add.eligible.find(row=>row.modifierId==='type-tax').legalParameters;
  const tax=taxOptions[0],sponsor=taxOptions.at(-1);
  assert.throws(()=>apply({addModifierId:'type-tax',instanceId:'tax',parameters:{types:[tax.types[0],tax.types[0]]}}),
    /parameters are no longer eligible/);
  assert.deepEqual(game,before);
  const add=apply({addModifierId:'type-tax',instanceId:'tax',parameters:tax});
  const change=apply({removeId:'tax',addModifierId:'sponsored-types',instanceId:'sponsor',parameters:sponsor});
  const remove=apply({removeId:'sponsor'});
  const saved=JSON.parse(JSON.stringify(game));
  effects.reverse(saved,remove);
  assert.deepEqual(saved.state.modifierInstances.find(row=>row.status==='active').parameters,sponsor);
  effects.reverse(saved,change);
  assert.deepEqual(saved.state.modifierInstances.find(row=>row.status==='active').parameters,tax);
  effects.reverse(saved,add);
  assert.deepEqual(saved,before);
  for(const modifierId of ['type-tax','sponsored-types','clean-sweep','restricted-division','tier-showcase','natural-league',
    'tera-festival','tera-embargo','move-embargo','ability-embargo']){
    const projected={...game.state,modifierInstances:[...game.state.modifierInstances,{id:'invented',gymKey,modifierId,status:'active'}]};
    assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,projected),/requires server commands/);
  }
});

test('A saved Gym with complete history has a ready Roulette pool before and after each final Modifier',()=>{
 const game=fixture(),state=game.state,previous='Kanto:G2';
 state.classStateByPlayerId={};state.pokemonRecords=[];
 const teams={},lineups=[];
 for(const [i,p] of state.players.entries()){
  const pokemonId='partner-'+p.id;
  Object.assign(p,{name:p.id,trainerClass:i?'Ranger':'Scientist',trainerClassInstanceId:'class-'+p.id,
   badgePoints:6,inventory:[],seriesPerformance:[{label:'Kanto',sagaPoints:i}]});
  state.classStateByPlayerId[p.id]={instanceId:p.trainerClassInstanceId,className:p.trainerClass};
  state.pokemonRecords.push({id:pokemonId,trainerId:p.id,name:'Pikachu',status:'Active',rosterType:'Active'});
  teams[p.id]={locked:true,lockedSlots:[{pokemonRecordId:pokemonId}]};lineups.push([{pokemonId}]);
 }
 state.phaseState[previous]={currentPhase:'shop'};
 state.battleTeams={[previous]:teams};
 state.battleRecords=[{id:'last-match',series:'Kanto',gym:2,player1Id:'one',player2Id:'two',winnerId:'one',
  player1Pokemon:lineups[0],player2Pokemon:lineups[1]}];
 game.battlePreparationReceipts=[{gymId:previous,requestId:'preview',broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(state,previous)}];
 state.gymResults=[{key:previous,series:'Kanto',gym:2,finalizedAt:now,placements:state.players.map(p=>({playerId:p.id,wins:1}))}];
 require('../route-action-commands').ensureRoutes(state);
 game.facilityGymStart={gymKey,capturedAt:now,openingOwnership:{one:[],two:[]},openingConsumables:{one:[],two:[]},inventory:[]};
 game.openingFlowLedger={stage:'complete',generation:{gymKey,context:{},instances:[]}};
 const pool=effects.preflight(game,now);
 assert.deepEqual(pool.add.unresolved,[]);assert.equal(pool.ready,true);assert.equal(pool.emptyGym,true);
 for(const modifierId of ['restricted-list','identity-crisis','classless-gym']){
  assert.ok(pool.add.eligible.some(row=>row.modifierId===modifierId));
  const staged=structuredClone(game);
  effects.apply(staged,{addModifierId:modifierId,instanceId:'last-modifier',classSeed:'final-draw'},now);
  const persisted=JSON.parse(JSON.stringify(staged)),report=effects.preflight(persisted,now);
  assert.equal(report.targets[0].reason,'');
  assert.deepEqual(report.targets[0].replacement.unresolved,[]);
  assert.equal(report.ready,true);assert.equal(report.emptyGym,false);
 }
});

test('Roulette preflight retains the full catalog and blocks incomplete save context before any draw or charge',()=>{
  const game=fixture(),before=structuredClone(game);
  const report=effects.preflight(game,now);
  const tagged=[...report.add.eligible,...report.add.excluded,...report.add.unresolved];
  assert.deepEqual(tagged.map(row=>row.modifierId).sort(),require('../modifier-selection').catalog.entries.map(row=>row.id).sort());
  assert.ok(report.add.eligible.some(row=>row.modifierId==='hazard-pay'&&row.weight>0));
  assert.ok(report.add.excluded.some(row=>row.modifierId==='gate-breach'&&row.reason==='gym_eligibility'));
  assert.ok(report.add.unresolved.some(row=>row.modifierId==='identity-crisis'&&row.reason==='missing_owned_class_history'));
  assert.equal(report.emptyGym,true);assert.equal(report.ready,false);
  assert.deepEqual(game,before);
  game.state.phaseState[gymKey].currentPhase='battle';
  assert.deepEqual(effects.preflight(game,now),{ready:false,reason:'action_phase_required'});
});

test('Roulette rejects elapsed opening outcomes for Add, Change and Remove while preserving settlement',()=>{
  const game=fixture(),ids=[...require('../opening-event-modifiers').supported,'modifier-jackpot'];
  const instances=ids.map(modifierId=>({id:modifierId,instanceId:modifierId,modifierId,gymKey,status:'active',contributesToLoad:true}));
  game.state.modifierInstances=structuredClone(instances.slice(0,2));
  game.openingFlowLedger={stage:'complete',generation:{gymKey,instances,
    context:{eventRules:{prevented:true}},jackpot:{load:4,entries:[{id:'jackpot-payment',amount:2000}]}}};
  game.gymEventEngine={evaluations:[{gymKey,status:'complete'}],procedures:[]};
  effects.apply(game,{addModifierId:'sale-week',instanceId:'sale'},now);
  const before=structuredClone(game),report=effects.preflight(game,now);
  assert.deepEqual(report.targets.map(row=>row.instanceId),['sale']);
  for(const [index,modifierId] of ids.entries()){
    const jackpot=modifierId==='modifier-jackpot';
    const expectedReason=jackpot?'opening_modifier_load_finalized':'event_evaluation_complete';
    const message=jackpot?/opening Modifier Load has already been finalized/:/Event evaluation has already closed/;
    for(const pool of [report.add,report.targets[0].replacement]){
      assert.equal(pool.excluded.find(row=>row.modifierId===modifierId).reason,expectedReason);
      assert.ok(!pool.unresolved.some(row=>row.modifierId===modifierId));
    }
    for(const operation of [{addModifierId:modifierId,instanceId:'new-'+index},
      {removeId:'sale',addModifierId:modifierId,instanceId:'new-'+index},
      {removeId:modifierId},{removeId:modifierId,addModifierId:'cost-of-living',instanceId:'new-'+index}]){
      assert.throws(()=>effects.apply(game,operation,now),message);
      assert.deepEqual(game,before);
    }
  }
});

test('Roulette preflight preserves blocked removal targets and reassesses each viable replacement',()=>{
  const game=fixture();
  effects.apply(game,{addModifierId:'cost-of-living',instanceId:'cost-source'},now);
  game.openingFlowLedger={generation:{gymKey,instances:[
    {instanceId:'cost-source',modifierId:'cost-of-living',gymKey,status:'active'},
    {instanceId:'sale-opening',modifierId:'sale-week',gymKey,status:'active'},
    {instanceId:'festival',modifierId:'city-festival',gymKey,status:'active'},
    {instanceId:'festival-child',modifierId:'frontier-vip',gymKey,status:'active',parentInstanceId:'festival'}
  ]}};
  const report=effects.preflight(game,now);
  const target=id=>report.targets.find(row=>row.instanceId===id);
  const exclusion=(pool,id)=>pool.excluded.find(row=>row.modifierId===id)?.reason;
  assert.equal(report.ready,false);
  assert.equal(report.emptyGym,false);
  assert.equal(exclusion(report.add,'cost-of-living'),'already_active_nonstackable');
  assert.equal(exclusion(target('cost-source').replacement,'cost-of-living'),'same_modifier');
  assert.equal(exclusion(target('cost-source').replacement,'sale-week'),'already_active_nonstackable');
  assert.equal(target('sale-opening').reason,'missing_source_history');
  assert.equal(target('festival').reason,'missing_source_history');
  assert.equal(target('festival-child'),undefined);
});

test('Roulette transit parameters respect closures and release the old destination for a replacement',()=>{
  const game=fixture();
  game.state.modifierInstances=[{id:'closed',modifierId:'maintenance-day',gymKey,status:'active',
    parameters:{closedLocationIds:['graveyard']}}];
  const add=(modifierId,locationId,instanceId,removeId)=>effects.apply(game,
    {removeId,addModifierId:modifierId,parameters:{locationId},instanceId},now);
  assert.throws(()=>add('transit-strike','graveyard','closed-source'),/parameters are no longer eligible/);
  add('transit-strike','gamecorner','strike');
  const preflight=effects.preflight(game,now);
  const prevents=pool=>pool.eligible.find(row=>row.modifierId==='express-service')
    .legalParameters.some(option=>option.locationId==='gamecorner');
  assert.equal(prevents(preflight.add),false);
  assert.equal(prevents(preflight.targets.find(row=>row.instanceId==='strike').replacement),true);
  const history=require('../provisional-declaration-runtime').actionGymState(game.state,{create:true});
  history.playerVisits.one=[{id:'charged',locationId:'gamecorner',actionCost:2,actionModifierId:'strike'}];
  effects.apply(game,{removeId:'strike'},now);
  const forged=structuredClone(game.state);
  require('../provisional-declaration-runtime').actionGymState(forged).playerVisits.one[0].actionCost=1;
  assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,forged),/Action costs and visits require server commands/);
});

test('Roulette rechecks the replacement Gate and rejects changes once this Gym has a saved roll',()=>{
  const game=fixture();
  game.state.gym=4;
  const add=(addModifierId,instanceId,gateId,removeId)=>effects.apply(game,
    {removeId,addModifierId,instanceId,parameters:gateId?{gateId}:{}},now);
  add('gate-closure','closed','training');
  assert.throws(()=>add('gate-spotlight','blocked','training'),/parameters are no longer eligible/);
  assert.throws(()=>add('gate-breach','not-shared','chaos'),/parameters are no longer eligible/);
  game.victoryRoad={rolls:[{series:'Kanto',gym:3,id:'previous'}]};
  const replaced=add('gate-spotlight','spotlight','training','closed');
  assert.ok(require('../victory-road-runtime').gatePool(1,game.state).some(row=>row.id==='training'&&row.weight===36));
  game.victoryRoad.rolls.push({series:'Kanto',gym:4,id:'current'});
  const before=structuredClone(game);
  assert.throws(()=>add('golden-road','golden'),/results have already been drawn/);
  assert.throws(()=>effects.apply(game,{removeId:'spotlight'},now),/results have already been drawn/);
  assert.throws(()=>effects.reverse(game,replaced),/results have already been drawn/);
  const readiness=effects.preflight(game,now);
  assert.equal(readiness.targets.find(row=>row.instanceId==='spotlight').reason,'gate_roll_already_started');
  assert.equal(readiness.add.excluded.find(row=>row.modifierId==='golden-road').reason,'gate_roll_already_started');
  assert.deepEqual(game,before);
});

test('Roulette Seller’s Market requires and privately retains the real Gym Start inventory',()=>{
  const game=fixture();
  game.state.players[0].inventory=[{id:'mid-gym-item',type:'ITEM',catalogId:'item'}];
  const operation={addModifierId:'sellers-market',instanceId:'market'};
  const before=structuredClone(game);
  assert.equal(effects.preflight(game,now).add.unresolved.find(row=>row.modifierId==='sellers-market').reason,'missing_gym_start_inventory');
  assert.throws(()=>effects.apply(game,operation,now),/saved Gym Start inventory/);
  assert.deepEqual(game,before);
  game.facilityGymStart={gymKey,inventory:[{playerId:'one',itemId:'old',product:'item'}]};
  assert.ok(effects.preflight(game,now).add.eligible.some(row=>row.modifierId==='sellers-market'));
  effects.apply(game,operation,now);
  assert.deepEqual(game.modifierEffectLedger.instances[0].startingInventory,game.facilityGymStart.inventory);
  assert.equal(game.state.modifierInstances[0].startingInventory,undefined);
});

test('Roulette closure replacements release only the chosen source’s destinations',()=>{
  const game=fixture();
  effects.apply(game,{addModifierId:'transit-strike',instanceId:'strike',parameters:{locationId:'ranger-base'}},now);
  effects.apply(game,{addModifierId:'maintenance-day',instanceId:'closed',parameters:{closedLocationIds:['gamecorner']}},now);
  const option={removeId:'closed',addModifierId:'power-outage',instanceId:'outage'};
  const before=structuredClone(game);
  assert.throws(()=>effects.apply(game,{...option,parameters:{closedLocationIds:['gamecorner','ranger-base']}},now),/parameters are no longer eligible/);
  assert.throws(()=>effects.apply(game,{...option,parameters:{closedLocationIds:['gamecorner','gamecorner']}},now),/parameters are no longer eligible/);
  assert.deepEqual(game,before);
  const report=effects.preflight(game,now);
  const choices=report.targets.find(row=>row.instanceId==='closed').replacement.eligible.find(row=>row.modifierId==='power-outage').legalParameters;
  assert.ok(choices.some(row=>row.closedLocationIds.includes('gamecorner')));
  assert.ok(choices.every(row=>!row.closedLocationIds.includes('ranger-base')&&!row.closedLocationIds.includes('routes')));
  const parameters=choices.find(row=>row.closedLocationIds.includes('gamecorner'));
  effects.apply(game,{...option,parameters},now);
  assert.deepEqual(game.state.modifierInstances.find(row=>row.id==='outage').parameters,parameters);
});

test('Roulette Trail Closure pauses when a legal target has an undrawn encounter',()=>{
  const game=fixture();
  game.state.v2={routeEncounterBySeriesId:{Kanto:{routes:[
    {routeNumber:1,routeId:'route-1',residents:[],pendingEncounterOpportunities:[{status:'pending'}]},
    {routeNumber:2,routeId:'route-2',residents:[],pendingEncounterOpportunities:[]}
  ]}}};
  const operation={addModifierId:'trail-closure',instanceId:'closure',parameters:{routeNumber:1}};
  const report=effects.preflight(game,now);
  assert.equal(report.add.unresolved.find(row=>row.modifierId==='trail-closure').reason,'pending_encounter_on_eligible_route');
  assert.throws(()=>effects.apply(game,operation,now),/Resolve the pending encounter/);
  game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].status='consumed';
  effects.apply(game,operation,now);
  assert.throws(()=>effects.apply(game,{addModifierId:'route-festival',instanceId:'conflict',parameters:{routeNumber:1}},now),/parameters are no longer eligible/);
  effects.apply(game,{removeId:'closure',addModifierId:'route-festival',instanceId:'festival',parameters:{routeNumber:1}},now);
  assert.equal(require('../modifier-action-rules').routeFestival(game.state,1).id,'festival');
});

test('Roulette acquisition checks require real opening ownership and use the current Type Bounty pool',()=>{
  const game=fixture();
  const discovery={addModifierId:'discovery-bonus',instanceId:'discovery'};
  assert.equal(effects.preflight(game,now).add.unresolved.find(row=>row.modifierId==='discovery-bonus').reason,'missing_gym_start_ownership');
  assert.throws(()=>effects.apply(game,discovery,now),/saved Gym Start ownership/);
  game.openingFlowLedger={generation:{gymKey,instances:[],context:{openingOwnership:{one:['abra'],two:[]}}}};
  effects.apply(game,discovery,now);
  assert.deepEqual(game.state.modifierInstances[0].parameters.openingOwnership,{one:['abra'],two:[]});
  const bounty=()=>effects.preflight(game,now).add.eligible.find(row=>row.modifierId==='type-bounty').legalParameters;
  const normal=bounty();
  assert.equal(normal.length,816);
  assert.equal(new Set(normal.map(row=>row.types.join())).size,816);
  assert.ok(normal.every(row=>new Set(row.types).size===3));
  game.openingFlowLedger.generation.campaign={active:true,focusTypes:['Water','Water']};
  assert.deepEqual(bounty(),[{types:['Water','Water']}]);
  const addition={addModifierId:'type-bounty',instanceId:'type'};
  assert.throws(()=>effects.apply(game,{...addition,parameters:normal[0]},now),/parameters are no longer eligible/);
  effects.apply(game,{...addition,parameters:{types:['Water','Water']}},now);
  assert.deepEqual(game.state.modifierInstances.find(row=>row.id==='type').parameters,{types:['Water','Water']});
});
