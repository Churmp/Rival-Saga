'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const cache=require('../class-sailor-cache'),island=require('../class-sailor-island');
const teams=require('../player-team-commands'),timing=require('../provisional-declaration-runtime');
const now='2026-12-21T23:25:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  const g=require('./class-elemental-fixture')('Sailor'),s=g.state;
  s.currentPhase=s.phase='action';
  s.phaseState['Kanto:G3']={currentPhase:'action',flowState:'action'};
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
  s.players[0].inventory=['Silk Scarf','Flame Plate','Splash Plate','Flame Plate','Sky Plate','Pixie Plate'].map((name,i)=>({id:'i'+i,type:'ITEM',name}));
  return g;
}
const discover={command:'island-discover',playerId:'a',instanceId:'primary',gymId:'Kanto:G3',plateIds:['i0','i1','i2']};
const run=(g,c,user='alice')=>teams.execute(g,user,{expectedVersion:g.version,requestId:'r'+g.version,...c},now);
function success(r){assert.ok(r.ok,r.error);return reload(r.game);}
function choose(g){
  const {islandId,options}=island.view(g,'a');
  return {command:'island-claim',playerId:'a',instanceId:'primary',gymId:'Kanto:G3',islandId,speciesId:options[0].id};
}
test('all ten equal slots resolve exact live Token IDs and independently consumable copies',()=>{
  const slots=['extra-encounter-token extra-encounter-token extra-encounter-token','extra-encounter-token rare-candy rare-candy rare-candy rare-candy',
    'safeguard safeguard','follow-me haze-curse','foresight-curse haze-curse','restrict-token move-deleter',
    'silencing-curse move-deleter','arena-trap rare-candy','infestation','cold-wave'];
  assert.equal(cache.packages.length,10);
  for(const [index,names] of slots.entries()){
    const s=fixture().state,expected=names.split(' '),ids=expected.map((_,i)=>'token'+i);
    const items=cache.award(s,'a','reward',{index,ids},now);
    assert.deepEqual(items.map(i=>i.tokenDefinitionId),expected);
    assert.deepEqual(items.map(i=>i.catalogId),expected);
    assert.deepEqual(items.map(i=>i.id),ids);
    assert.throws(()=>cache.award(s,'a','reward',{index,ids},now));
  }
});
test('discovery requires authority, available unique typed Items and an idle Action Phase',()=>{
  const g=fixture();
  assert.equal(run(g,discover,'host').status,403);
  for(const patch of [{cache:1},{plateIds:['i1','i3','i0']},{plateIds:['i0','i0','i2']},{plateIds:['i0','i1','missing']},{instanceId:'other'},{expectedVersion:0}]){
    assert.equal(run(g,{...discover,...patch}).ok,false);
  }
  assert.deepEqual(g,fixture());
  g.state.v2={routeEffectOperationsBySeriesId:{Kanto:[{gym:3,settlementStatus:'pending-acquisition'}]}};
  assert.equal(run(g,discover).ok,false);
  delete g.state.v2;
  g.state.players[0].inventory[0].rental=true;
  assert.equal(run(g,discover).ok,false);
  g.state.players[0].inventory[0].rental=false;
  g.state.lingeringStatuses.push({type:'fully-paralyzed-resource',status:'active',targetPlayerId:'a',
    payload:{resourceId:'i0',useSeries:'Kanto',useGym:3,quantity:1}});
  assert.equal(run(g,discover).ok,false);
  g.state.lingeringStatuses=[];
  timing.actionGymState(g.state).destinationCommit={status:'resolving'};
  assert.equal(run(g,discover).ok,false);
  assert.equal(run(require('./class-elemental-fixture')('Sailor'),discover).ok,false);
});
test('Silk Scarf discovery spends zero Actions, survives reload, grants a permanent package once and can repeat',()=>{
  const g=fixture(),open=success(run(g,discover)),offer=island.view(open,'a');
  assert.equal(offer.options.length,6);
  assert.equal(new Set(offer.options.map(o=>o.id)).size,6);
  assert.ok(offer.options.every(o=>o.tier==='Safari Elite'&&['move','ability'].includes(o.trait.kind)&&!o.grantId));
  assert.equal(offer.cache,undefined);
  assert.equal(island.blocksAction(open,'route-action'),true);
  assert.equal(island.blocksAction(open,'undo'),false);
  assert.deepEqual(open.state.players[0].inventory.map(i=>i.id),['i3','i4','i5']);
  assert.ok(run(open,{...discover,requestId:'r1',expectedVersion:1}).duplicate);
  const second={...discover,plateIds:['i3','i4','i5']};
  assert.equal(run(open,second).ok,false);
  const c=choose(open);
  assert.equal(run(open,c,'host').status,403);
  for(const patch of [{cache:2},{speciesId:'bogus'},{islandId:'other'}])assert.equal(run(open,{...c,...patch}).ok,false);
  const paid=success(run(open,c)),d=paid.undoFoundation.decisions.at(-1);
  assert.equal(paid.state.players[0].balance,15000);
  assert.equal(paid.state.pokemonRecords.at(-1).effectBuffs[0].duration,'permanent');
  assert.deepEqual(paid.state.players[0].inventory.slice(3).map(t=>t.catalogId),cache.contents(d.cache.index));
  assert.equal(paid.state.rosterAcquisitions.length,1);
  assert.ok(run(paid,{...c,requestId:'r2',expectedVersion:2}).duplicate);
  assert.equal(run(paid,c).ok,false);
  const repeat=success(run(paid,second)),done=success(run(repeat,choose(repeat)));
  assert.equal(done.state.players[0].balance,20000);
  assert.deepEqual(timing.actionGymState(done.state),timing.actionGymState(g.state));
});

test('island reversal restores exact items, rolls and acquisition history, guarding dependent changes',()=>{
  const g=fixture();
  g.state.players[0].inventory[0].quantity=2;
  const open=success(run(g,discover)),paid=success(run(open,choose(open)));
  assert.equal(open.state.players[0].inventory[0].quantity,1);
  const [start,d]=paid.undoFoundation.decisions;
  assert.match(island.reason(paid,start),/later/);
  const changed=reload(paid);
  changed.state.players[0].inventory.pop();
  assert.match(island.reason(changed,d),/Tokens/);
  paid.state=require('../acquisition-history').peel(paid,d);
  island.reverse(paid,d);d.status='undone';
  assert.equal(paid.state.players[0].balance,10000);
  assert.deepEqual(paid.state.players[0].inventory,open.state.players[0].inventory);
  assert.deepEqual(island.view(paid,'a'),island.view(open,'a'));
  assert.equal(paid.state.rosterAcquisitions?.length||0,0);
  island.reverse(paid,start);start.status='undone';
  assert.deepEqual(paid.state.players[0].inventory,g.state.players[0].inventory);
  const again=success(run(paid,discover));
  assert.deepEqual(island.view(again,'a').options,island.view(open,'a').options);
  const replay=success(run(again,choose(again)));
  assert.deepEqual(replay.undoFoundation.decisions.at(-1).cache,d.cache);
});
const voyage=require('../class-sailor-voyage');
test('18 Heading rewards use canonical Items, Silk Scarf stays an ordinary type boost',()=>{
  assert.equal(voyage.headings.length,18);
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  for(const heading of voyage.headings){
    const s=fixture().state,op={kind:'normal-route-action',playerId:'a',voyage:{heading,gym:3,instanceId:'primary'}};
    const pokemon={id:'m',trainerId:'a',name:catalog.find(r=>r.types.includes(heading)).displayName};
    const acq={acquisitionId:'reward',rosterPokemonId:'m',playerId:'a'};
    const item=voyage.settle(s,op,pokemon,acq,now);
    assert.equal(item?.name,require('../team-rule-context').sailorPlates[heading],heading);
    if(heading==='Normal'){assert.equal(item.name,'Silk Scarf');assert.deepEqual(item.tags,['type-boost']);}
    assert.throws(()=>voyage.settle(s,op,pokemon,acq,now));
  }
});
test('standard, Extra, Wheel and Passage use final natural typing, independent encounters leave the voyage unchanged',()=>{
  let s=fixture().state;
  const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  s.v2={actionPhaseBySeriesId:{Kanto:{actions:[]}},routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:'Kanto'})}};
  for(const [i,kind] of ['normal-route-action','extra-encounter-token','collector-wheel','normal-route-action'].entries()){
    const created=engine.createRouteEncounterOpportunity(s.v2.routeEncounterBySeriesId.Kanto,{routeNumber:1,kind,playerId:'a',currentGym:3});
    s.v2.routeEncounterBySeriesId.Kanto=created.state;
    const op=created.opportunity;
    s.v2.actionPhaseBySeriesId.Kanto.actions.push({playerId:'a',gym:3,opportunityId:op.opportunityId});
    const offer=voyage.offer(s,'a',op);
    if(i===3){assert.equal(offer,null);break;}
    assert.equal(offer.optional,i===0);
    if(i)assert.throws(()=>voyage.declare(s,'a',op.opportunityId,''));
    assert.throws(()=>voyage.declare(s,'b',op.opportunityId,'Normal'));
    const chosen=voyage.declare(s,'a',op.opportunityId,'Normal','voyage-test');
    assert.equal(chosen.temporaryResidents.length,4);
    assert.equal(voyage.offer(s,'a',chosen),null);
    const route=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
    const acq={playerId:'a',acquisitionId:'acq'+i,rosterPokemonId:'p'+i};
    const mon={id:'p'+i,trainerId:'a',name:i===2?'Pikachu':'Pidgey'};
    for(const independent of ['fly','dragon-calling','treasure-island']){
      assert.equal(voyage.settle(s,{...chosen,kind:independent},mon,acq,now),undefined);
      assert.equal(acq.voyage,undefined);
    }
    chosen.status='consumed';
    route.encounterResults.push({opportunityId:chosen.opportunityId,finalizedAcquisitionId:acq.acquisitionId,revisions:[{name:'Pikachu'},{name:mon.name,reason:i?'passage':'reroll'}]});
    route.finalizedAcquisitions.push(acq);
    const item=voyage.settle(s,chosen,mon,acq,now);
    assert.equal(item?.name,i===2?undefined:'Silk Scarf');
    s=reload(s);
  }
});
const undo=require("../undo-commands");
const back=game=>success(undo.execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1).id,requestId:'u'+game.version,expectedVersion:game.version},now));
function routeFixture(){
  const api=require('../route-action-commands');
  const g=fixture(),s=g.state;
  const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  s.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:'Kanto'})}};
  const r=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  r.residents=r.residents.filter(p=>p.types.includes('Normal'));
  function runRoute(game,command,details,user='alice'){
    return api.execute(game,user,{command,playerId:'a',requestId:'route-'+game.version,expectedVersion:game.version,...details},now);
  }
  return {g,s,r,api,runRoute};
}
for(const extra of [false,true])test('real Route declaration, exact reward undo and replay · '+(extra?'Extra Encounter':'standard'),()=>{
  const {g,s,r,api,runRoute}=routeFixture();
  if(extra)s.players[0].inventory.push({id:'extra',name:'Extra Encounter Token',type:'TOKEN'});
  const start=game=>success(extra?runRoute(game,'extra-encounter',{routeNumber:1,tokenId:'extra'}):runRoute(game,'explore',{routeNumber:1}));
  const operation=game=>extra?game.state.v2.routeEffectOperationsBySeriesId.Kanto.at(-1):game.state.v2.actionPhaseBySeriesId.Kanto.actions.at(-1);
  const opened=start(g);
  const {opportunityId,actionId}=operation(opened);
  const choice={opportunityId,heading:'Normal'};
  assert.equal(runRoute(opened,'draw',choice,'host').status,403);
  assert.equal(runRoute(opened,'draw',{opportunityId,heading:'Bogus'}).ok,false);
  const rolled=success(runRoute(opened,'draw',choice));
  assert.ok(runRoute(opened,'draw',{opportunityId}).ok===false);
  assert.ok(runRoute(rolled,'draw',{...choice,requestId:'route-'+opened.version,expectedVersion:opened.version}).duplicate);
  const acquired=success(runRoute(rolled,'acquire',{actionId}));
  const gift=acquired.state.players[0].inventory.at(-1);
  assert.equal(gift.name,'Silk Scarf');
  assert.equal(gift.sourceType,'sailor-voyage');
  const undone=back(acquired);
  assert.deepEqual(undone.state.players[0].inventory,opened.state.players[0].inventory);
  const original=back(undone);
  const replay=start(original);
  const retry=success(runRoute(replay,'draw',{opportunityId:operation(replay).opportunityId,heading:'Normal'}));
  const result=state=>state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.at(-1).revisions[0].speciesId;
  assert.equal(result(retry.state),result(rolled.state));
});
test('Collector Wheel continues a successful voyage and restores the preceding reward on undo',()=>{
  const {g,s,r,api,runRoute}=routeFixture();
  require('./double-major-test-fixture')(s,'a','Collector');
  const key=JSON.stringify([s.series,s.gym,'a',r.routeId,'route-exploration',0,0]);
  g.collectorWheelReplay={[JSON.stringify([key,1])]:true,[JSON.stringify([key,2])]:false};
  const opened=success(runRoute(g,'explore',{routeNumber:1}));
  const {opportunityId,actionId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const rolled=success(runRoute(opened,'draw',{opportunityId,heading:'Normal'}));
  const acquired=success(runRoute(rolled,'acquire',{actionId}));
  const wheel=acquired.state.v2.routeEffectOperationsBySeriesId.Kanto.at(-1);
  const overlays=game=>require('../modifier-route-injection').residents(game.state,'a');
  const wheelPool=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities
    .find(p=>p.opportunityId===wheel.opportunityId).temporaryResidents;
  assert.deepEqual(wheelPool(acquired).map(r=>r.speciesId),overlays(rolled).map(r=>r.speciesId));
  const offer=voyage.options(acquired.state,'a').find(o=>o.opportunityId===wheel.opportunityId);
  assert.equal(offer.optional,false);
  const second=success(runRoute(acquired,'draw',{opportunityId:wheel.opportunityId,heading:'Normal'}));
  assert.equal(wheelPool(second).length,8);
  assert.equal(overlays(second).length,8);
  assert.equal(new Set(overlays(second).map(r=>r.source.sourceEffectId)).size,2);
  assert.deepEqual(overlays(second).slice(0,4),overlays(rolled));
  const result=success(runRoute(second,'acquire',{actionId:wheel.actionId}));
  assert.equal(result.state.players[0].inventory.filter(i=>i.sourceType==='sailor-voyage').length,2);
  const undone=back(result);
  const beforeSecond=back(undone);
  assert.deepEqual(overlays(beforeSecond),overlays(rolled));
  assert.deepEqual(undone.state.players[0].inventory,acquired.state.players[0].inventory);
});
test('Find a Passage uses the original voyage, replays its result, and host undo restores both decisions',()=>{
  const {g,api,runRoute}=routeFixture();
  const opened=success(runRoute(g,"explore",{routeNumber:1}));
  const {opportunityId,actionId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const choice={opportunityId,heading:'Normal'};
  assert.equal(runRoute(opened,'draw',choice,'host').status,403);
  assert.equal(runRoute(opened,'draw',{opportunityId,heading:'Bogus'}).ok,false);
  const rolled=success(runRoute(opened,'draw',choice));
  assert.ok(runRoute(opened,'draw',{opportunityId}).ok===false);
  assert.ok(runRoute(rolled,'draw',{...choice,requestId:'route-'+opened.version,expectedVersion:opened.version}).duplicate);

  const result=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.at(-1);
  const details={resultId:result(rolled).resultId,passageType:'Normal'};
  assert.equal(runRoute(rolled,'find-passage',details,'host').status,403);
  assert.equal(runRoute(rolled,'find-passage',{...details,passageType:'Illegal'}).ok,false);
  const revised=success(runRoute(rolled,'find-passage',details));
  assert.ok(runRoute(revised,'find-passage',{...details,requestId:'route-'+rolled.version,expectedVersion:rolled.version}).duplicate);
  assert.equal(runRoute(revised,'find-passage',details).ok,false);
  assert.equal(result(revised).revisions.at(-1).reason,'find-passage');
  const acq=success(runRoute(revised,'acquire',{actionId}));
  assert.equal(acq.state.players[0].inventory.at(-1).name,'Silk Scarf');
  const original=back(back(acq));
  assert.deepEqual(result(original).revisions,result(rolled).revisions);
  const replay=success(runRoute(original,'find-passage',details));
  assert.deepEqual(result(replay).revisions,result(revised).revisions);
  const forged=reload(revised.state);
  forged.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].voyage.heading='Fire';
  assert.match(api.snapshotConflict(revised,forged),/Life on the Seas/);
});

for(const fly of [false,true])test((fly?'Fly':'Dragon Calling')+' leaves the first voyage choice open',()=>{
  const {g,s,runRoute}=routeFixture();
  require('./double-major-test-fixture')(s,'a',fly?'Birdkeeper':'Dragon Tamer');
  s.pokemonRecords=['Pidgey','Fearow'].map((name,i)=>({name,id:'p'+i,trainerId:'a',status:'Active',rosterType:'Active'}));
  s.teambuilder={};require('../team-rule-context').syncOwnershipLists(s,'a');
  const opened=success(runRoute(g,'explore',{routeNumber:2,...(fly?{flyMaterialIds:['p0','p1']}:{dragonType:'Dragon'})}));
  assert.deepEqual(voyage.options(opened.state,'a'),[]);
  const visit=Object.values(fly?opened.flyVisits:opened.dragonCallingVisits)[0];
  const acquired=success(runRoute(opened,fly?'fly-claim':'dragon-claim',{opportunityId:visit.opportunityId,
    ...(fly?{residentIds:[visit.options[0].id]}:{speciesId:visit.options[0].id})}));
  const normal=success(runRoute(acquired,'explore',{routeNumber:1}));
  assert.equal(voyage.options(normal.state,'a')[0]?.optional,true);
});

for(const begin of [true,false])test('Discover leaves an existing voyage '+(begin?'active':'declined')+' and does not require an Action',()=>{
  const {g,runRoute}=routeFixture();
  const opened=success(runRoute(g,'explore',{routeNumber:1}));
  const {opportunityId,actionId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  assert.equal(run(opened,discover).ok,false);
  const rolled=success(runRoute(opened,'draw',{opportunityId,heading:begin?'Normal':''}));
  const result=success(runRoute(rolled,'acquire',{actionId}));
  const before=timing.actionDecisionContext(result.state).actionNumber;
  const discovered=success(run(result,discover)),paid=success(run(discovered,choose(discovered)));
  assert.equal(timing.actionDecisionContext(paid.state).actionNumber,before);
  const next=success(runRoute(paid,'explore',{routeNumber:2}));
  const offers=voyage.options(next.state,'a');
  assert.equal(offers.length,begin?1:0);
  if(begin)assert.equal(offers[0].optional,false);
});
test('an exhausted Sailor can discover, but a non-Sailor cannot, and an expired version cannot spend Items',()=>{
  const game=fixture(),s=game.state;
  timing.actionGymState(s).playerVisits={a:[{actionCost:3,status:'completed'}]};
  assert.equal(timing.actionDecisionContext(s).allComplete,true);
  const opened=success(run(game,discover));
  assert.equal(run(opened,{...choose(opened),expectedVersion:game.version}).ok,false);
  assert.equal(timing.actionDecisionContext(opened.state).allComplete,true);
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
  assert.equal(run(game,discover).ok,false);
});

test('Heading residents stay personal across Routes and Extra encounters, expire and replay with their source',()=>{
  const {g,s,runRoute}=routeFixture();
  const pool=(game,id='a')=>require('../modifier-route-injection').residents(game.state,id);
  s.players[0].inventory.push({id:'extra',name:'Extra Encounter Token',type:'TOKEN'});
  const opened=success(runRoute(g,'explore',{routeNumber:1}));
  const {opportunityId,actionId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const started=success(runRoute(opened,'draw',{opportunityId,heading:'Normal'}));
  const first=pool(started);
  assert.equal(first.length,4);
  assert.deepEqual(pool(started,'b'),[]);
  const acquired=success(runRoute(started,'acquire',{actionId}));
  const next=success(runRoute(acquired,'extra-encounter',{routeNumber:2,tokenId:'extra'}));
  const op=next.state.v2.routeEncounterBySeriesId.Kanto.routes[1].pendingEncounterOpportunities.at(-1);
  assert.deepEqual(op.temporaryResidents.map(r=>r.speciesId),first.map(r=>r.speciesId));
  const project=require('../route-private-runtime').project;
  assert.deepEqual(project(op,next,'host').temporaryResidents,[]);
  assert.equal(project(op,next,'alice').temporaryResidents.length,4);
  const again=success(runRoute(next,'draw',{opportunityId:op.opportunityId,heading:'Water'}));
  assert.equal(pool(again).length,8);
  const later=reload(again);
  later.state.phaseState['Kanto:G3'].currentPhase='battle';
  assert.deepEqual(pool(later),[]);
  later.state.gym=4;later.state.phaseState['Kanto:G4']={currentPhase:'action'};
  assert.deepEqual(pool(later),[]);
  const previous=back(again);
  assert.deepEqual(pool(previous),first);
  const reopened=success(runRoute(previous,'extra-encounter',{routeNumber:2,tokenId:'extra'}));
  const replayId=reopened.state.v2.routeEffectOperationsBySeriesId.Kanto.at(-1).opportunityId;
  const retry=success(runRoute(reopened,'draw',{opportunityId:replayId,heading:'Water'}));
  assert.deepEqual(pool(retry),pool(again));
});
test('Route Festival bonus created before a Heading inherits its four residents exactly once',()=>{
  const {g,s,runRoute}=routeFixture();
  s.modifierInstances=[{id:'festival',gymKey:'Kanto:G3',modifierId:'route-festival',status:'active',parameters:{routeNumber:1}}];
  const opened=success(runRoute(g,'explore',{routeNumber:1}));
  const {opportunityId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const rolled=success(runRoute(opened,'draw',{opportunityId,heading:'Normal'}));
  const [first,child]=rolled.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities;
  assert.deepEqual(child.temporaryResidents,first.temporaryResidents);
  assert.equal(voyage.residents(rolled.state,'a').length,4);
});

test('Gym Modifier and Heading pools stack independently and host undo preserves the prior pool',()=>{
  const {g,s,runRoute}=routeFixture(),modifier=require('../modifier-route-injection');
  s.modifierInstances=[{id:'free',modifierId:'type-injection',gymKey:'Kanto:G3',status:'active'}];
  g.modifierEffectLedger={instances:reload(s.modifierInstances),receipts:[],events:[]};
  const c={command:'choose',modifierId:'type-injection',gymKey:'Kanto:G3',playerId:'a',routeNumber:1,optionId:'Normal',
    requestId:'free',expectedVersion:g.version};
  const m=modifier.execute(g,'alice',c,{now});
  assert.ok(m.ok,m.reason);
  const first=modifier.residents(m.game.state,'a');
  assert.equal(first.length,4);
  const opened=success(runRoute(reload(m.game),'explore',{routeNumber:1}));
  const {opportunityId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const rolled=success(runRoute(opened,'draw',{opportunityId,heading:'Normal'}));
  const pool=modifier.residents(rolled.state,'a');
  assert.equal(pool.length,8);
  assert.deepEqual(pool.slice(0,4),first);
  assert.equal(new Set(pool.map(p=>p.speciesId)).size,8);
  const restored=back(rolled);
  assert.deepEqual(modifier.residents(restored.state,'a'),first);
});

test('Lucky Break · Find a Passage keeps Water, voyage, tier, discovery, allowance and private draw through correction',()=>{
  const {g,s,runRoute}=routeFixture();
  s.players[0].perks=['Lucky Break'];
  const opened=success(runRoute(g,'explore',{routeNumber:1}));
  const {opportunityId,actionId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0],result=g=>route(g).encounterResults.at(-1);
  const rolled=success(runRoute(opened,'draw',{opportunityId,heading:'Water'}));
  const details={resultId:result(rolled).resultId,passageType:'Water'};
  const windows=require('../post-roll-window'),openedRoll=windows.open(rolled,{kind:'route',actionId});
  const revised=success(runRoute(openedRoll.game,'find-passage',details)),first=result(revised).revisions.at(-1);
  const rolls=require('../route-roll-commands');
  function roll(game,command,residentId){
    const c={command,playerId:'a',actionId,residentId,requestId:'lucky-'+game.version,expectedVersion:game.version};
    const after=success(rolls.execute(game,'alice',c,now));
    assert.ok(rolls.execute(after,'alice',c,now).duplicate);
    return after;
  }
  const compared=roll(revised,'lucky-break',first.residentId),pending=result(compared).luckyBreak.pending;
  assert.notEqual(pending.reroll.residentId,first.residentId);
  const chosen=roll(compared,'lucky-break-choose',pending.reroll.residentId),winner=result(chosen).revisions.at(-1);
  assert.deepEqual(winner.source,first.source);
  assert.equal(windows.windowFor(chosen,openedRoll.window.id).window.revision,winner.revisionNumber);
  assert.ok(winner.types.includes('Water'));
  assert.ok(require('../team-form-rules').tierIndex(winner.battleTier.label)<=first.source.cap);
  assert.equal(winner.permanentResident,false);
  assert.deepEqual(route(chosen).residents,route(rolled).residents);
  assert.deepEqual(route(chosen).publicDiscoveryResidentIds,route(rolled).publicDiscoveryResidentIds);
  assert.equal(runRoute(chosen,'find-passage',details).ok,false);
  const acquired=success(runRoute(chosen,'acquire',{actionId}));
  assert.ok(acquired.state.pokemonRecords.some(p=>p.name===winner.displayName));
  assert.equal(acquired.state.players[0].inventory.at(-1).name,'Splash Plate');
  assert.equal(require('../perk-lucky-break').availableForPlayer(acquired.state,'a'),false);
  const restored=back(back(acquired));
  assert.deepEqual(result(restored).luckyBreak.pending,pending);
  assert.equal(windows.windowFor(restored,openedRoll.window.id).window.revision,first.revisionNumber);
  const replay=roll(back(restored),'lucky-break',first.residentId);
  assert.deepEqual(result(replay).luckyBreak.pending,pending);
  const kept=roll(replay,'lucky-break-choose',first.residentId);
  assert.deepEqual(result(kept).revisions,result(revised).revisions);
  assert.deepEqual(result(back(back(back(kept)))).revisions,result(rolled).revisions);
});

test('Treasure Island keeps all six packages and the Cache locked while the subsequent Fighting Draw can use Lucky Break',()=>{
 const original=fixture(),s=original.state,picks=require('../class-bonus-choice');
 s.players[0].perks=['Lucky Break'];
 s.players[0].inventory[0].name='Fist Plate';
 require('./double-major-test-fixture')(s,'a','Blackbelt');
 const open=success(run(original,discover)),source=open.undoFoundation.decisions.at(-1);
 const option={id:'throh',name:'Throh',tier:'Safari Elite',grantId:'saved-throh'};
 const legal=require('../frontier-training-commands').options(s,{name:option.name,naturalTier:option.tier},{reward:'silph'});
 option.trait=legal.moves[0];
 const index=source.draw.options.findIndex(p=>p.id===option.id);
 source.draw.options[Math.max(0,index)]=option;
 assert.equal(picks.pending(open.state),undefined);
 const c={...choose(open),speciesId:option.id};
 let g=success(run(open,c)),d=g.undoFoundation.decisions.at(-1);
 const first=picks.view(g,['a']).name,inventory=reload(g.state.players[0].inventory);
 for(const choice of ['compare','reroll']){
   const cmd={command:picks.type,choice,playerId:'a',stepId:picks.view(g,['a']).stepId,expectedVersion:g.version,requestId:choice};
   g=success(require('../roster-commands').execute(g,'alice',cmd,now));
 }
 assert.deepEqual(g.state.players[0].inventory,inventory);
 assert.deepEqual(g.undoFoundation.decisions.find(row=>row.id===d.id).cache,d.cache);
 assert.deepEqual(g.state.pokemonRecords.find(p=>p.id===d.pokemon.id),d.pokemon);
 assert.notEqual(g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw').name,first);
 for(let i=0;i<3;i++){
   const step=g.undoFoundation.decisions.findLast(row=>row.status==='available');
   g=success(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:step.id,requestId:'back-'+i,expectedVersion:g.version},now));
 }
 assert.deepEqual(island.view(g,'a').options,island.view(open,'a').options);
 const repeated=success(run(g,c));
 assert.equal(picks.view(repeated,['a']).name,first);
 assert.deepEqual(repeated.undoFoundation.decisions.at(-1).cache,d.cache);
});
