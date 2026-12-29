'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
function fixture(id){
 const state={series:'Kanto',gym:3,currentPhase:'start',players:[{id:'a',siteUserId:'alice',inventory:[]}],pokemonRecords:[],modifierInstances:[],log:[]};
 if(['migration-shift','new-arrivals','cross-regional-migration','type-injection'].includes(id)){
  const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  state.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'opening-migration',pokemonCatalog:catalog})}};
  for(const route of state.v2.routeEncounterBySeriesId.Kanto.routes)route.publicDiscoveryResidentIds=[route.residents[0].residentId];
 }
 const generation=selection.create({id:'opening',gameId:'game',series:'Kanto',gym:3,context:adapters.context(state),now:'now'});
 assert.equal(selection.assess(selection.catalog.entries.find(r=>r.id===id),generation,adapters.providers).status,'eligible');
 generation.instances.push({instanceId:'selected',modifierId:id,gymKey:'Kanto:G3',source:'natural',status:'pending',parameters:{},activationOrder:1,contributesToLoad:true});
 return {version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}],state,openingFlowLedger:{gymKey:'Kanto:G3',stage:'modifiers',generation}};
}
const command=(g,command='apply',requestId=command)=>({command,requestId,expectedVersion:g.version,instanceId:'selected'});
test('selected Type Injection preserves private owner results through choice and source correction',()=>{
 const game=fixture('type-injection'),facility=require('../modifier-facility-commands');
 const applied=adapters.resolve(game,'host',command(game),{now:'now'});assert.ok(applied.ok,applied.reason);
 let saved=JSON.parse(JSON.stringify(applied.game));saved.state.currentPhase='action';
 require('../provisional-declaration-runtime').actionGymState(saved.state,{create:true}).turnOrderPlayerIds=['a'];
 const choice={command:'choose',modifierId:'type-injection',gymKey:'Kanto:G3',playerId:'a',routeNumber:1,optionId:'Water',requestId:'inject',expectedVersion:saved.version};
 assert.equal(facility.execute(saved,'host',choice).ok,false);
 const chosen=facility.execute(saved,'alice',choice,{now:'now'});assert.ok(chosen.ok,chosen.reason);
 saved=JSON.parse(JSON.stringify(chosen.game));
 assert.equal(facility.execute(saved,'alice',choice).duplicate,true);
 const pool=saved.state.personalRouteInjections['selected:a'].residents;assert.equal(pool.length,4);
 assert.deepEqual(require('../private-draft-snapshots').project({state:saved.state},saved,'outsider').state.personalRouteInjections,{});
 saved.state.currentPhase='start';
 assert.match(adapters.resolve(saved,'host',command(saved,'undo')).reason,/Type Injection choices/);
 saved.state.currentPhase='action';
 const dependent=structuredClone(saved);
 dependent.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities=[{temporaryResidents:pool}];
 const undoChoice={...choice,command:'undo-choice',requestId:'undo-choice',expectedVersion:saved.version};
 assert.match(facility.execute(dependent,'host',undoChoice).reason,/dependent encounters/);
 const reversed=facility.execute(saved,'host',undoChoice,{now:'later'});assert.ok(reversed.ok,reversed.reason);
 reversed.game.state.currentPhase='start';
 const undone=adapters.resolve(reversed.game,'host',command(reversed.game,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),{now:'later'});assert.ok(replay.ok,replay.reason);
 replay.game.state.currentPhase='action';
 const chosenAgain=facility.execute(replay.game,'alice',{...choice,requestId:'choose-again',expectedVersion:replay.game.version},{now:'later'});assert.ok(chosenAgain.ok,chosenAgain.reason);
 assert.deepEqual(chosenAgain.game.state.personalRouteInjections['selected:a'].residents,pool);
});
for(const id of ['new-arrivals','cross-regional-migration'])test(id+' selected population source preserves results and dependent undo',()=>{
 const game=fixture(id),before=structuredClone(game.state.v2.routeEncounterBySeriesId.Kanto.routes);
 const provider=adapters.providers[id];
 assert.equal(provider.inspect(adapters.context({...game.state,v2:{}})).status,'unsupported');
 const pending=structuredClone(game);pending.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities=[{status:'pending'}];
 assert.equal(provider.inspect(adapters.context(pending.state)).status,'unsupported');
 assert.equal(adapters.resolve(pending,'host',command(pending)).ok,false);
 assert.equal(adapters.resolve(game,'alice',command(game)).ok,false);
 const applied=adapters.resolve(game,'host',command(game),{now:'now'});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game)),instance=saved.modifierEffectLedger.instances[0];
 assert.equal(adapters.resolve(saved,'host',command(game)).duplicate,true);
 const routes=saved.state.v2.routeEncounterBySeriesId.Kanto.routes;
 for(let i=0;i<routes.length;i++){
  assert.deepEqual(routes[i].residents.slice(0,before[i].residents.length),before[i].residents);
  if(id==='new-arrivals')assert.equal(routes[i].residents.length,before[i].residents.length+1);
  else{
   assert.deepEqual(routes[i].residents,before[i].residents);
   assert.equal(instance.routeAdditions.visitors[routes[i].routeId].length,2);
  }
 }
 const dependent=structuredClone(saved),route=dependent.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
 if(id==='new-arrivals')route.publicDiscoveryResidentIds.push(instance.routeAdditions.arrivalIds[route.routeId]);
 else route.pendingEncounterOpportunities=[{temporaryResidents:instance.routeAdditions.visitors[route.routeId]}];
 assert.equal(adapters.resolve(dependent,'host',command(dependent,'undo')).ok,false);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.state.v2.routeEncounterBySeriesId.Kanto.routes,before);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),{now:'later'});assert.ok(replay.ok,replay.reason);
 assert.deepEqual(replay.game.modifierEffectLedger.instances[0].routeAdditions,instance.routeAdditions);
 assert.deepEqual(replay.game.state.v2.routeEncounterBySeriesId.Kanto.routes,routes);
});
test('selected Migration Shift retains discoveries, seed, retry and guarded correction',()=>{
 const game=fixture('migration-shift'),before=structuredClone(game.state.v2.routeEncounterBySeriesId.Kanto);
 assert.equal(adapters.resolve(game,'alice',command(game)).ok,false);
 const result=adapters.resolve(game,'host',command(game),{now:'now'});assert.ok(result.ok,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game)),after=saved.state.v2.routeEncounterBySeriesId.Kanto;
 assert.equal(adapters.resolve(saved,'host',command(game)).duplicate,true);
 assert.ok(saved.modifierEffectLedger.instances[0].migration.replaced.length>0);
 for(let i=0;i<after.routes.length;i++)assert.deepEqual(after.routes[i].residents[0],before.routes[i].residents[0]);
 const changed=structuredClone(saved);changed.state.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds.push(after.routes[0].residents[1].residentId);
 assert.equal(adapters.resolve(changed,'host',command(changed,'undo')).ok,false);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.state.v2.routeEncounterBySeriesId.Kanto.routes,before.routes);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),{now:'later'});assert.ok(replay.ok,replay.reason);
 assert.deepEqual(replay.game.state.v2.routeEncounterBySeriesId.Kanto.routes,after.routes);
});
test('migration eligibility distinguishes missing setup, open encounters and exhausted hidden residents',()=>{
 const state=fixture('migration-shift').state,acquisition=require('../modifier-route-acquisition');
 assert.equal(acquisition.migrationAvailability({...state,v2:{}}).status,'unsupported');
 const routes=state.v2.routeEncounterBySeriesId.Kanto.routes;
 routes[0].pendingEncounterOpportunities=[{status:'pending'}];
 assert.equal(acquisition.migrationAvailability(state).status,'unsupported');
 routes[0].pendingEncounterOpportunities=[];
 for(const route of routes)route.publicDiscoveryResidentIds=route.residents.map(r=>r.residentId);
 assert.equal(acquisition.migrationAvailability(state).status,'ineligible');
});
test('selected Loaner uses saved offers and owner authority through choice undo and replay',()=>{
 const game=fixture('loaner-program'),result=adapters.resolve(game,'host',command(game),{now:'now',draw:()=>0});assert.ok(result.ok,result.reason);
 let saved=JSON.parse(JSON.stringify(result.game));
 const pool=saved.modifierEffectLedger.instances[0].parameters.pool;
 assert.equal(new Set(pool.map(r=>r.name)).size,5);
 const facility=require('../modifier-facility-commands');
 const choice={command:'choose',modifierId:'loaner-program',gymKey:'Kanto:G3',playerId:'a',optionId:pool[0].id,requestId:'choice',expectedVersion:saved.version};
 assert.equal(facility.execute(saved,'host',choice,{now:'now'}).ok,false);
 const chosen=facility.execute(saved,'alice',choice,{now:'now'});assert.ok(chosen.ok,chosen.reason);
 saved=JSON.parse(JSON.stringify(chosen.game));
 assert.equal(facility.execute(saved,'alice',choice,{now:'now'}).duplicate,true);
 assert.equal(saved.state.loanerAssignments['selected:a'].instanceId,'selected');
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo')).ok,false);
 const reversed=facility.execute(saved,'host',{...choice,command:'undo-choice',requestId:'undo-choice',expectedVersion:saved.version},{now:'later'});assert.ok(reversed.ok,reversed.reason);
 const undone=adapters.resolve(reversed.game,'host',command(reversed.game,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),{now:'later',draw:()=>{throw Error('Unexpected redraw');}});assert.ok(replay.ok,replay.reason);
 assert.deepEqual(replay.game.modifierEffectLedger.instances[0].parameters.pool,pool);
});
