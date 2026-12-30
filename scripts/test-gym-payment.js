'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Game Master late-Gym preparation uses verified Parties and standings and persists five compatible offers',async()=>{
 const id='master-late',api='/api/games/'+id;
 seed(id,4,g=>{
  const s=g.state;s.gym=5;s.currentPhase='start';s.phaseState={'Kanto:G4':{currentPhase:'shop'},'Kanto:G5':{currentPhase:'start'}};
  s.gymResults=[{key:'Kanto:G4',series:'Kanto',gym:4,finalizedAt:'now'}];
  for(const p of s.players)p.seriesPerformance=[{label:'Kanto',sagaPoints:5-Number(p.id.slice(1))}];
  const brought=s.players.map(p=>({playerId:p.id,pokemonIds:[p.id+'-mon']}));
  g.battlePreparationReceipts=[{requestId:'preview',gymId:'Kanto:G4',broughtPokemonByPlayer:brought}];
  s.battleTeams={'Kanto:G4':Object.fromEntries(brought.map(p=>[p.playerId,{locked:true,lockedSlots:p.pokemonIds.map(pokemonRecordId=>({pokemonRecordId}))}]))};
  for(const b of s.battleRecords)for(const side of [1,2])b['player'+side+'Pokemon']=[{pokemonId:b['player'+side+'Id']+'-mon'}];
  g.latestCompletedBattleTargets=require('../completed-battle-targets').completionCandidate(g,'Kanto',4).source;assert.ok(g.latestCompletedBattleTargets);
  const award=require('../victory-road-game-master').apply({...s,gym:4},{id:'late',playerId:'p0',gateId:'chaos',sliceId:'game-master',sliceAcceptedAt:'now'},undefined,'now');s.lingeringStatuses=award.state.lingeringStatuses;s.temporaryActionGrants=award.cityGrants;
  require('../route-action-commands').ensureRoutes(s);
 });
 const body={command:'prepare',effectId:read(id).state.lingeringStatuses[0].id,playerId:'p0',requestId:'prepare',expectedVersion:read(id).version};
 const prepared=await request(api+'/game-master',body);assert.equal(prepared.status,200,JSON.stringify(prepared.body));
 const saved=read(id).state.lingeringStatuses[0].payload.setup;assert.equal(saved.modifierOffers.length,5);
 assert.equal((await request(api+'/game-master',body)).body.duplicate,true);
 assert.deepEqual(read(id).state.lingeringStatuses[0].payload.setup,saved);
});
test('Game Master HTTP confirmation resolves its Modifier and Event before Action Phase',async()=>{
 const id='master-opening-http',gymKey='Kanto:G1',api='/api/games/'+id;
 seed(id,1,g=>{
  const s=g.state;s.currentPhase='start';s.phaseState={[gymKey]:{currentPhase:'start'}};s.seriesOrder=['Johto','Kanto'];
  s.testingTools={freeMode:true};s.classWindow={gymKey,status:'complete'};
  const award=require('../victory-road-game-master').apply({...s,series:'Johto',gym:9},{id:'master-http',playerId:'p0',gateId:'chaos',sliceId:'game-master',sliceAcceptedAt:'now'},undefined,'now');
  s.lingeringStatuses=award.state.lingeringStatuses;s.temporaryActionGrants=award.cityGrants;
  Object.assign(s.lingeringStatuses[0].payload.setup,{gymKey,modifierOffers:[{modifierId:'extended-hours',parameters:{}}]});
 });
 const send=(route,body,user='host')=>request(api+'/'+route,{...body,expectedVersion:read(id).version},user);
 const confirm={command:'confirm',effectId:read(id).state.lingeringStatuses[0].id,playerId:'p0',eventId:'great-reset',modifierIds:['extended-hours'],requestId:'confirm'};
 const result=await send('game-master',confirm);assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await send('game-master',confirm)).body.duplicate,true);
 const start=await send('opening-flow',{command:'start',profile:'weighted',gymKey,requestId:'open'});assert.equal(start.status,200,JSON.stringify(start.body));
 for(let i=0;i<12&&read(id).openingFlowLedger.stage!=='pre-gym';i++){
  const flow=read(id).openingFlowLedger;
  const pending=['modifiers','setup'].includes(flow.stage)&&flow.generation.instances.find(r=>r.source==='game-master'&&r.status==='pending');
  const body=pending?{command:'resolve-selected-modifier',instanceId:pending.instanceId,gymKey,requestId:'modifier'+i}:{command:'advance',gymKey,requestId:'advance'+i};
  const r=await send('opening-flow',body);assert.equal(r.status,200,JSON.stringify(r.body));
  if(pending){
   const reverse=await send('opening-flow',{...body,command:'undo-selected-modifier',requestId:'reverse-modifier'+i});assert.equal(reverse.status,200,JSON.stringify(reverse.body));
   const again=await send('opening-flow',{...body,requestId:'reapply-modifier'+i});assert.equal(again.status,200,JSON.stringify(again.body));
  }
 }
 let g=read(id);assert.equal(g.openingFlowLedger.stage,'pre-gym');assert.deepEqual(g.gymEventEngine.procedures.map(p=>[p.eventId,p.status]),[['great-reset','completed']]);
 assert.equal(g.openingFlowLedger.generation.attempts.length,0);assert.equal(require('../provisional-declaration-runtime').actionAllowance(g.state,'p0'),5);
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 for(let i=0;i<5;i++){g=read(id);const r=await send('opening-flow',{command:'pass',gymKey,playerId:g.openingFlowLedger.order[g.openingFlowLedger.cursor],requestId:'pass'+i});assert.equal(r.status,200,JSON.stringify(r.body));}
 assert.equal(read(id).state.currentPhase,'action');
});
test('Game Master production City visit spends an Action, closes at its normal limit and reverses exactly',async()=>{
 const id='master-city-http',api='/api/games/'+id,timing=require('../provisional-declaration-runtime');
 seed(id,3,g=>{
  const s=g.state;s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};
  const awarded=require('../victory-road-game-master').apply({...s,gym:2},{id:'master-city',gateId:'chaos',sliceId:'game-master',sliceAcceptedAt:'now',playerId:'p0'},undefined,'now');
  s.lingeringStatuses=awarded.state.lingeringStatuses;s.temporaryActionGrants=awarded.cityGrants;
  s.lingeringStatuses.at(-1).payload.setup.status='completed';
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=s.players.map(p=>p.id);
 });
 const send=(route,body)=>request(api+'/'+route,{...body,expectedVersion:read(id).version});
 const grant=read(id).state.temporaryActionGrants.find(g=>g.type==='black-market');
 const reserve=await send('action-destination-commits',{locationId:'black-market',serviceId:'black-market-visit',playerId:'p0',actionNumber:1,requestId:'reserve'});assert.equal(reserve.status,201,reserve.body.reason);
 const body={command:'visit',playerId:'p0',grantId:grant.id,requestId:'visit'};
 const visit=await send('temporary-action',body);assert.equal(visit.status,200,JSON.stringify(visit.body));
 assert.equal((await send('temporary-action',body)).body.duplicate,true);
 let g=read(id);assert.equal(g.state.temporaryActionGrants.find(r=>r.id===grant.id).status,'closed');
 assert.equal(timing.actionUsed(timing.actionGymState(g.state),'p0',g.state),1);
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 const d=g.undoFoundation.decisions.find(d=>d.type==='undoTemporaryAction');
 const undo=await send('undo',{command:'undo',decisionId:d.id,requestId:'undo'});assert.equal(undo.status,200,JSON.stringify(undo.body));
 g=read(id);assert.deepEqual(g.state.temporaryActionGrants.find(r=>r.id===grant.id),grant);assert.equal(timing.actionUsed(timing.actionGymState(g.state),'p0',g.state),0);
});
test('Tunnel Vision production visit grants once, rejects another location and undo restores capacity',async()=>{
 const id='tunnel-http',api='/api/games/'+id,timing=require('../provisional-declaration-runtime');
 seed(id,3,g=>{
  const s=g.state;s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};s.players[0].perks=['Tunnel Vision'];
  const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=s.players.map(p=>p.id);
  for(const p of s.players)gym.playerVisits[p.id]=Array.from({length:p.id==='p0'?2:3},(_,i)=>({id:p.id+i,playerId:p.id,locationId:'ranger-base',actionCost:1}));
 });
 const send=(route,body)=>request(api+'/'+route,{...body,expectedVersion:read(id).version});
 const reserved=await send('action-destination-commits',{locationId:'ranger-base',serviceId:'ranger-base-visit',requestId:'third',playerId:'p0',actionNumber:3});assert.equal(reserved.status,201,reserved.body.reason);
 const start={command:'start',playerId:'p0',requestId:'start'};assert.equal((await send('ranger',start)).status,200);
 assert.equal((await send('ranger',start)).body.duplicate,true);
 let g=read(id);assert.equal(timing.actionAllowance(g.state,'p0'),4);assert.equal(timing.tunnelVision(g.state,'p0').spent,false);
 const decision=g.undoFoundation.decisions.find(d=>d.type==='undoRangerVisit');
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 const reversed=await send('undo',{command:'undo',decisionId:decision.id,requestId:'undo-open'});
 assert.equal(reversed.status,200,JSON.stringify(reversed.body));
 assert.equal(timing.actionAllowance(read(id).state,'p0'),3);assert.equal(timing.tunnelVision(read(id).state,'p0'),null);
 const replay=await send('action-destination-commits',{locationId:'ranger-base',serviceId:'ranger-base-visit',requestId:'third-again',playerId:'p0',actionNumber:3});assert.equal(replay.status,201);
 assert.equal((await send('ranger',{...start,requestId:'start-again'})).status,200);
 g=read(id);const op=timing.activeActionOperation(timing.actionGymState(g.state));
 assert.equal((await send('action-destination-commits/'+replay.body.commit.id+'/complete',{operationId:op.id})).status,200);
 const wrong=await send('action-destination-commits',{locationId:'gamecorner',serviceId:'gamecorner-visit',requestId:'wrong',playerId:'p0',actionNumber:4});assert.equal(wrong.status,409);
 assert.equal(timing.actionAllowanceForLocation(read(id).state,'p0','gamecorner'),3);
 const completed=read(id).undoFoundation.decisions.findLast(d=>d.type==='undoActionCompletion');assert.ok(completed);
 const reopen=await send('undo',{command:'undo',decisionId:completed.id,requestId:'undo-completion'});assert.equal(reopen.status,200,JSON.stringify(reopen.body));
 const root=read(id).undoFoundation.decisions.findLast(d=>d.type==='undoRangerVisit');
 assert.equal((await send('undo',{command:'undo',decisionId:root.id,requestId:'undo-completed-root'})).status,200);
 assert.equal(timing.actionAllowance(read(id).state,'p0'),3);
});

test('Free Exploration encounter remains usable after five Actions spent with retry and undo',async()=>{
 const id='free-at-cap',api='/api/games/'+id,timing=require('../provisional-declaration-runtime');
 seed(id,3,g=>{
  const s=g.state;s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};s.players[0].balance=0;
  s.lingeringStatuses=[1,2].map(n=>({id:'master'+n,type:'victory-road-game-master',status:'active',targetPlayerId:'p0',series:'Kanto',gym:2,durationGyms:4,persistsAcrossSeries:true,payload:{setup:{status:'completed'}}}));
  s.modifierInstances=[{id:'free',modifierId:'free-exploration',status:'active',gymKey:'Kanto:G3'}];
  s.v2={routeEncounterBySeriesId:{Kanto:require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({seriesId:'Kanto',seed:'free-cap',pokemonCatalog:require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog})}};
  const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['p0'];gym.playerVisits.p0=Array.from({length:5},(_,i)=>({id:'spent'+i,playerId:'p0',locationId:'routes',actionCost:1}));
 });
 const send=(route,body)=>request(api+'/'+route,{...body,expectedVersion:read(id).version});
 const buy={command:'purchase-extra',playerId:'p0',requestId:'free-buy'};
 const purchased=await send('route-action',buy);assert.equal(purchased.status,200,purchased.body.error);
 assert.equal((await send('route-action',buy)).body.duplicate,true);
 const token=read(id).state.players[0].inventory.find(r=>r.canonicalId==='extra-encounter-token');assert.ok(token);
 const encounter=await send('route-action',{command:'extra-encounter',playerId:'p0',tokenId:token.id,routeNumber:1,requestId:'extra'});assert.equal(encounter.status,200,encounter.body.error);
 const g=read(id);assert.equal(g.state.players[0].balance,0);assert.equal(timing.actionUsed(timing.actionGymState(g.state),'p0',g.state),5);
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 const decision=g.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');assert.ok(decision);
 assert.equal((await send('undo',{command:'undo',decisionId:decision.id,requestId:'undo-free'})).status,200);
 assert.equal(read(id).state.players[0].inventory.some(r=>r.id===token.id),true);
});
test('Global Action cap permits the fifth paid visit, rejects a sixth and retains excess perk claims through undo',async()=>{
 const id='global-action-cap',api='/api/games/'+id,timing=require('../provisional-declaration-runtime');
 seed(id,3,g=>{
  const s=g.state;s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};
  s.lingeringStatuses=[1,2].map(n=>({id:'gm'+n,type:'victory-road-game-master',status:'active',targetPlayerId:'p0',series:'Kanto',gym:2,durationGyms:4,persistsAcrossSeries:true,payload:{setup:{status:'completed'}}}));
  const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=s.players.map(p=>p.id);
  for(const p of s.players)gym.playerVisits[p.id]=Array.from({length:p.id==='p0'?4:3},(_,i)=>({id:p.id+i,playerId:p.id,locationId:'routes',actionCost:1}));
  const defs=require('../team-access-context').perkDefinitions.filter(d=>['extra-action','competitive-battler','move-maniac'].includes(d.id));
  s.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices:defs.map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses})),claimed:false}]};
 });
 const send=(route,body)=>request(api+'/'+route,{...body,expectedVersion:read(id).version});
 const claim={command:'claim',playerId:'p0',rollId:'offer',perkId:'extra-action',requestId:'excess-claim'};
 const claimed=await send('perk',claim);assert.equal(claimed.status,200,claimed.body.error);
 assert.equal((await send('perk',claim)).body.duplicate,true);
 assert.equal(timing.actionAllowance(read(id).state,'p0'),5);
 const decision=read(id).undoFoundation.decisions.find(d=>d.type==='undoPerkDecision');
 assert.equal((await send('undo',{command:'undo',decisionId:decision.id,requestId:'undo-excess'})).status,200);
 assert.equal(timing.actionAllowance(read(id).state,'p0'),5);
 const reserve=n=>send('action-destination-commits',{locationId:'ranger-base',serviceId:'ranger-base-visit',requestId:'reserve'+n,playerId:'p0',actionNumber:n});
 const reserved=await reserve(5);assert.equal(reserved.status,201,reserved.body.reason);
 const start={command:'start',playerId:'p0',requestId:'fifth'};
 assert.equal((await send('ranger',start)).status,200);
 assert.equal((await send('ranger',start)).body.duplicate,true);
 let s=read(id).state;const op=timing.activeActionOperation(timing.actionGymState(s));
 assert.equal(timing.actionUsed(timing.actionGymState(s),'p0',s),5);
 assert.equal((await send('action-destination-commits/'+reserved.body.commit.id+'/complete',{operationId:op.id})).status,200);
 const reload=await request(api+'/state',null,'host','GET');assert.equal(reload.status,200);
 assert.equal((await reserve(6)).status,409);
 assert.equal((await send('perk',{...claim,requestId:'late-excess'})).status,200);
 assert.equal((await reserve(6)).status,409);
 assert.equal(timing.actionDecisionContext(read(id).state).allComplete,true);
});
test('Rule Echo impossible Monotype Cup expires instead of creating a Campaign',async()=>{
 const id='echo-cup-impossible',gymKey='Kanto:G5';
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.pokemonRecords=[];
  seedPreviousEcho(g,'monotype-cup',{campaignRequired:false});
 });
 const result=await request('/api/games/'+id+'/opening-flow',{command:'start',profile:'weighted',gymKey,requestId:'cup-expire',expectedVersion:read(id).version});
 assert.equal(result.status,200,result.body.error);
 assert.equal(read(id).openingFlowLedger.generation.startingLoad,0);
 assert.equal(read(id).openingFlowLedger.generation.campaign,null);
 assert.ok(!(read(id).state.modifierInstances||[]).some(r=>['monotype-cup','monotype-campaign'].includes(r.modifierId)));
});
test('Rule Echo Roster Audit expires without replacing transferred marks',async()=>{
 const id='echo-audit-empty',gymKey='Kanto:G5';
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.pokemonRecords=[{id:'marked',trainerId:'p1',name:'Pikachu',status:'Active',rosterType:'Active'},
   {id:'unmarked',trainerId:'p0',name:'Bulbasaur',status:'Active',rosterType:'Active'}];
  seedPreviousEcho(g,'roster-audit',{markedByPlayerId:{p0:['marked']}});
 });
 const before=structuredClone(read(id).state.pokemonRecords);
 const body={command:'start',profile:'weighted',gymKey,requestId:'empty-audit',expectedVersion:read(id).version};
 const result=await request('/api/games/'+id+'/opening-flow',body);
 assert.equal(result.status,200,result.body.error);
 assert.equal(read(id).openingFlowLedger.generation.startingLoad,0);
 assert.ok(!(read(id).state.modifierInstances||[]).some(r=>r.modifierId==='roster-audit'));
 assert.equal((await request('/api/games/'+id+'/opening-flow',body)).body.duplicate,true);
 assert.deepEqual(read(id).state.pokemonRecords,before);
});
function givePainterOffer(game,ownerId){
 const player=game.state.players.find(p=>p.id===ownerId);
 Object.assign(player,{trainerClass:'Painter',trainerClassInstanceId:player.trainerClassInstanceId||'paint-'+ownerId});
 const donor=game.state.pokemonRecords.find(p=>p.trainerId!==ownerId);
 const buff={id:'original-painter-grant',type:'moveGrant',moveNames:['Surf'],status:'active',duration:'permanent'};
 (donor.effectBuffs||=[]).push(buff);
 const copy=require('../class-copy-customization');
 copy.capture(game,[{pokemonId:donor.id,buff}],'now');
 assert.equal(copy.offers(game,ownerId).length,1);
}
for(const modifierId of ['ability-draft','move-draft'])test('Rule Echo draft '+modifierId+' preserves offers and renews private assignments',async()=>{
 const id='echo-draft-'+modifierId,gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const offers=modifierId==='ability-draft'?['Blaze','Torrent','Overgrow','Swarm','Static']:['Flamethrower','Surf','Ice Beam','Energy Ball','Earth Power'];
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';g.state.players[0].siteUserId='host';
  g.state.pokemonRecords=[{id:'new-target',trainerId:'p0',name:'Pikachu',status:'Active',rosterType:'Active',buffs:['+1 Level']}];
  seedPreviousEcho(g,modifierId);
  g.battleDraftLedger={original:{offers:{p0:offers},pools:{p0:offers},sealed:{p0:true},receipts:[{requestId:'prior'}]}};
  g.state.gymBattleDraftAssignments=[{sourceId:'original',modifierId,playerId:'p0',pokemonId:'old-target',option:offers[0]}];
 });
 const original=structuredClone(read(id).battleDraftLedger.original);await startEchoOpening(id,gymKey);
 let g=read(id),source=g.state.modifierInstances[0];
 assert.deepEqual(g.battleDraftLedger[source.id].offers.p0,offers);assert.deepEqual(g.battleDraftLedger[source.id].sealed,{});
 g.state.pokemonRecords.push({id:'donor',trainerId:'p1',name:'Abra'});givePainterOffer(g,'p0');
 g.openingFlowLedger.stage='complete';g.state.currentPhase='battle';g.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};store.write(file,g);
 const get=user=>request(api+'/state',null,user,'GET');
 const view=(await get('host')).body.privateGameplay.battleDrafts.offers.find(r=>r.playerId==='p0');
 assert.deepEqual(view.choices,offers);assert.equal(view.assignment,undefined);
 assert.ok((await get('guest')).body.privateGameplay.battleDrafts.offers.every(r=>r.playerId==='p1'&&r.choices.length===0));
 const optionId=view.targets.find(r=>r.pokemonId==='new-target').options[0];assert.ok(optionId);
 const body={command:'choose',modifierId,gymKey,playerId:'p0',pokemonId:'new-target',optionId,requestId:'choice',expectedVersion:read(id).version};
 assert.equal((await request(api+'/gym-modifiers',body,'guest')).status,403);
 const chosen=await request(api+'/gym-modifiers',body);assert.equal(chosen.status,200,chosen.body.error);
 assert.equal((await request(api+'/gym-modifiers',body)).body.duplicate,true);
 const reopen=await request(api+'/gym-modifiers',{...body,command:'undo-choice',requestId:'reopen',expectedVersion:read(id).version});assert.equal(reopen.status,200,reopen.body.error);
 assert.deepEqual(chosen.body.painterCopyOffersForOwner,[]);
 assert.deepEqual(reopen.body.painterCopyOffersForOwner.map(r=>r.name),['Surf']);
 assert.deepEqual(read(id).battleDraftLedger[source.id].offers.p0,offers);
 assert.deepEqual(read(id).battleDraftLedger.original,original);
 assert.deepEqual(read(id).state.pokemonRecords[0].buffs,['+1 Level']);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 const undone=await undo(id);assert.equal(undone.status,200,undone.body.error);assert.deepEqual(read(id).battleDraftLedger[source.id].offers.p0,offers);
});
for(const mode of ['echo','roulette'])for(const modifierId of ['item-rental','move-tutor-day','battle-ready-week'])test(
 (mode==='echo'?'Rule Echo':'Roulette')+' owner choice '+modifierId+' survives reload and payout correction',async()=>{
 const roulette=mode==='roulette',id=mode+'-choice-'+modifierId,gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const dev=require('../modifier-development-commands');
 const pool=dev.itemPool().slice(0,5).map(({id,name,tier},index)=>({id,name,tier,...(roulette?{roll:index/10}:{})}));
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.pokemonRecords=[{id:'mon',trainerId:'p0',name:'Bulbasaur',rosterType:'Active',status:'Active'},
   {id:'prior-mon',trainerId:'p0',name:'Pikachu',rosterType:'Active',status:'Active',effectBuffs:[{
    id:'prior-tutor',type:'moveGrant',status:'active',duration:'permanent',sourceName:'Move Tutor Day',sourceEffectId:'original',mode:'specific-moves',moveNames:['Surf'],pokemonRecordId:'prior-mon'}]}];
  g.members.push({userId:'guest',role:'player'});g.state.players[0].siteUserId='host';g.state.players[1].siteUserId='guest';
  if(roulette){
   g.state.players[0].badgePoints=20;g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
   if(modifierId==='battle-ready-week')g.state.pokemonRecords[0].name='Dragonite';
   require('../modifier-roulette-effects').apply(g,{addModifierId:modifierId,instanceId:'roulette-'+modifierId,rentalPool:pool},'2026-12-09T12:00:00Z');return;
  }
  seedPreviousEcho(g,modifierId);
  g.openingFlowLedger.generation.instances[0].completedPlayerIds=['p0'];
  g.openingFlowLedger.generation.instances[0].choices=[{playerId:'p0',pokemonId:'prior-mon',buffId:'prior-tutor'}];
  if(modifierId==='move-tutor-day')g.openingFlowLedger.generation.instances[0].usedPlayerIds=['p0'];
  if(modifierId==='item-rental')g.modifierEffectLedger={schemaVersion:1,receipts:[],events:[],instances:[{
    id:'original',modifierId,gymKey:'Kanto:G4',status:'expired',parameters:{pool},choices:[{playerId:'p0',inventoryId:'old-rental'}]}]};
 });
 if(!roulette&&modifierId==='item-rental'){
  const blocked=read(id);blocked.modifierEffectLedger.instances[0].parameters.pool[0].id='retired-product';
  const opened=require('../opening-flow-commands').execute(blocked,'host',{command:'start',profile:'weighted',gymKey,
    requestId:'invalid-pool',expectedVersion:blocked.version},{now:'2026-12-01T00:00:00Z'});
  assert.ok(opened.ok,opened.reason);assert.equal(opened.game.openingFlowLedger.generation.startingLoad,0);
 }
 if(!roulette)await startEchoOpening(id,gymKey);
 let g=read(id);const source=g.state.modifierInstances[0];
 const tax=require('../perk-tax-collector');
 g.state.players[1].perks=['Tax Collector'];tax.open(g.state);
 tax.current(g.state).marks.push({id:'reward-designation',playerId:'p1',targetId:'p0',status:'active'});
 const balances=g.state.players.slice(0,2).map(p=>p.balance),fee=modifierId==='move-tutor-day'?750:0;
 const previousReward=structuredClone(g.state.pokemonRecords.find(p=>p.id==='prior-mon').effectBuffs);
 assert.deepEqual(source.completedPlayerIds,[]);
 if(modifierId==='item-rental')assert.deepEqual(source.parameters.pool,pool);
 (g.state.testingTools||={}).freeMode=false;store.write(file,g);
 const painterCase=roulette&&modifierId==='move-tutor-day';
 if(painterCase){
   for(const p of g.state.players.slice(0,2))Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'painter-'+p.id});
   const buff={id:'original-custom',type:'abilityGrant',status:'active',duration:'permanent',abilityName:'Blaze'};
   g.state.pokemonRecords.push({id:'custom-source',trainerId:'p2',name:'Vulpix',effectBuffs:[buff]});
   require('../class-copy-customization').capture(g,[{pokemonId:'custom-source',buff}],'now');store.write(file,g);
 }
 const move=dev.tutorCandidates(g.state,'p0','mon')[0];
 const body={command:'choose',modifierId,gymKey,playerId:'p0',expectedVersion:g.version,requestId:'choose',
  ...(modifierId==='item-rental'?{optionId:pool[0].id}:{pokemonId:'mon',moveName:move})};
 const choose=(data,user)=>request(api+'/gym-modifiers',data,user);
 assert.equal((await choose(body,'guest')).status,403);
 if(painterCase)assert.equal(require('../class-copy-customization').offers(read(id),'p0').length,1);
 const chosen=await choose(body,'host');assert.equal(chosen.status,200,chosen.body.error);
 if(painterCase){
   const saved=read(id),copy=require('../class-copy-customization');
   assert.deepEqual(copy.offers(saved,'p0'),[]);
   assert.deepEqual(copy.offers(saved,'p1').map(r=>r.name),['Blaze']);
 }
 assert.equal((await choose(body,'host')).body.duplicate,true);
 g=read(id);assert.equal((await choose({...body,requestId:'again',expectedVersion:g.version},'host')).status,409);
 const charges=structuredClone(tax.current(g.state).charges);
 assert.deepEqual(charges.map(c=>c.effectName),fee?['Move Tutor Day']:[]);
 assert.deepEqual(g.state.players.slice(0,2).map(p=>p.balance),[balances[0]-fee,balances[1]+fee]);
 const reward=game=>modifierId==='item-rental'?game.state.players[0].inventory.find(item=>item.rental):game.state.pokemonRecords[0].effectBuffs[0];
 const before=structuredClone(reward(g));assert.ok(before);
 if(modifierId==='move-tutor-day')assert.deepEqual(before.moveNames,[move]);
 if(modifierId==='battle-ready-week')assert.equal(before.sourceEffectId,source.id);
 let activeId=source.id;
 if(roulette&&modifierId==='move-tutor-day'){
  const effects=require('../modifier-roulette-effects'),now='2026-12-09T12:00:00Z';
  effects.apply(g,{removeId:source.id},now);
  assert.deepEqual(reward(g),before);
  activeId='replacement-tutor';effects.apply(g,{addModifierId:modifierId,instanceId:activeId},now);
  assert.deepEqual(g.state.modifierInstances.find(row=>row.id===activeId).completedPlayerIds,['p0']);
  store.write(file,g);
  const again=await choose({...body,requestId:'new-source',expectedVersion:g.version},'host');
  assert.equal(again.status,409);assert.match(again.body.error,/already used/);
  const rules=require('../server-team-rules'),slot={pokemonRecordId:'mon',moves:[move],ability:'Overgrow'};
  slot.assignedBadgePoints=rules.createValidationContext(g.state).teambuilderRequiredBadgePointsForSlot(slot);
  const build={id:'tutored',playerId:'p0',series:'Kanto',gym:5,slots:[slot]};
  g.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
  prepareOtherTrainers(g.state);
  g.state.currentPhase='battle';g.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  store.write(file,g);
  const lock=await request(api+'/player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id,
   requestId:'tutor-lock',expectedVersion:g.version});assert.equal(lock.status,200,lock.body.error);
  await confirmOtherTrainers(id,gymKey);
  g=read(id);
 }
 if(roulette&&modifierId!=='move-tutor-day'){
  const effects=require('../modifier-roulette-effects'),now='2026-12-09T12:00:00Z';
  if(modifierId==='item-rental'){
   const trade=await request(api+'/transaction',{command:'offer',playerId:'p0',draft:{fromPlayerId:'p0',toPlayerId:'p1',items:[{itemId:before.id}]},
    requestId:'trade-rental',expectedVersion:g.version});
   assert.equal(trade.status,409);assert.match(trade.body.error,/rental items cannot be traded/);
  }
  const rules=require('../server-team-rules'),slot={pokemonRecordId:'mon',
   ...(modifierId==='battle-ready-week'?{ability:'Inner Focus',moves:['Wrap']}:{ability:'Overgrow',moves:['Tackle']}),
   ...(modifierId==='item-rental'?{item:before.name,itemInventoryItemId:before.id}:{})};
  const required=()=>rules.createValidationContext(g.state).teambuilderRequiredBadgePointsForSlot(slot);
  const beforeCost=required();
  const removed=effects.apply(g,{removeId:source.id},now);
  assert.equal(reward(g),undefined);
  if(modifierId==='battle-ready-week')assert.equal(required(),beforeCost+1);
  effects.reverse(g,JSON.parse(JSON.stringify(removed)));
  assert.deepEqual(reward(g),before);
  slot.assignedBadgePoints=required();
  const build={id:'temporary-reward',playerId:'p0',series:'Kanto',gym:5,slots:[slot]};
  g.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
  g.state.currentPhase='battle';g.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  prepareOtherTrainers(g.state);store.write(file,g);
  const lock=await request(api+'/player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id,
   requestId:'temporary-lock',expectedVersion:g.version});assert.equal(lock.status,200,lock.body.error);
  await confirmOtherTrainers(id,gymKey);
  g=read(id);
  if(modifierId==='item-rental')assert.equal(g.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.itemInventoryItemId,before.id);
 }
 if(g.openingFlowLedger)g.openingFlowLedger.stage='complete';
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);g=read(id);
 assert.equal(g.state.modifierInstances.find(row=>row.id===activeId).status,'expired');
 if(modifierId==='item-rental')assert.equal(reward(g),undefined);
 if(modifierId==='move-tutor-day')assert.deepEqual(reward(g),before);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(reward(read(id)),before);
 assert.deepEqual(read(id).state.pokemonRecords.find(p=>p.id==='prior-mon').effectBuffs,previousReward);
 const restored=read(id).state;
 assert.deepEqual(tax.current(restored).charges,charges);
 assert.deepEqual(restored.players.slice(0,2).map(p=>p.balance),[balances[0]-fee,balances[1]+fee]);
});
test('Rule Echo Badge Grant awards once from current balances and reverses receiving payout',async()=>{
 const id='echo-badge-grant',gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players.forEach((p,i)=>p.badgePoints=10+i);
  seedPreviousEcho(g,'badge-grant');
  g.openingFlowLedger.generation.instances[0].grants=[{playerId:'p0',before:0,after:1,amount:1}];
 });
 const before=read(id).state.players.map(p=>p.badgePoints);
 const body={command:'start',profile:'weighted',gymKey,requestId:'carry',expectedVersion:read(id).version};
 assert.equal((await request(api+'/opening-flow',body,'guest')).status,403);
 const started=await request(api+'/opening-flow',body);assert.equal(started.status,200,started.body.error);
 assert.equal((await request(api+'/opening-flow',body)).body.duplicate,true);
 let g=read(id);assert.deepEqual(g.state.players.map(p=>p.badgePoints),before.map(n=>n+1));
 const source=g.modifierEffectLedger.instances.find(r=>r.modifierId==='badge-grant');
 assert.deepEqual(source.grants.map(r=>r.before),before);assert.equal(source.grants.length,g.state.players.length);
 assert.equal(g.openingFlowLedger.generation.startingLoad,1);
 const view=(await request(api+'/state',null,'host','GET')).body.state;
 assert.deepEqual(view.players.map(p=>p.badgePoints),before.map(n=>n+1));
 g.openingFlowLedger.stage='complete';g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).modifierEffectLedger.instances.find(r=>r.id===source.id).status,'expired');
 const after=read(id).state.players.map(p=>p.badgePoints);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.deepEqual(read(id).state.players.map(p=>p.badgePoints),before.map(n=>n+1));
 const replay=await pay(id,{requestId:'repay'});assert.equal(replay.status,200,replay.body.error);
 assert.deepEqual(read(id).state.players.map(p=>p.badgePoints),after);
});
for(const blocked of [false,true])test('Rule Echo City Festival preserves nested bonuses and receiving inventory '+blocked,async()=>{
 const id='echo-festival-'+blocked,gymKey='Kanto:G5',file=path.join(root,'games',id+'.json');
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].inventory=[{id:'current-item',type:'ITEM',name:'Potion'}];
  seedPreviousEcho(g,'city-festival',{bonusIds:['center-subsidy','sellers-market']});
  g.openingFlowLedger.generation.instances[0].festivalInventory=[{playerId:'p0',itemId:'old-item',product:'Potion'}];
  if(blocked)g.state.modifierInstances=[{id:'closed',instanceId:'closed',modifierId:'maintenance-day',gymKey,status:'active',parameters:{closedLocationIds:['pokemon-center']},contributesToLoad:true}];
 });
 const body={command:'start',profile:'weighted',gymKey,requestId:'carry',expectedVersion:read(id).version};
 const r=await request('/api/games/'+id+'/opening-flow',body);assert.equal(r.status,200,r.body.error);
 assert.equal((await request('/api/games/'+id+'/opening-flow',body)).body.duplicate,true);
 let g=read(id);const festival=g.state.modifierInstances.find(r=>r.modifierId==='city-festival');
 if(blocked){assert.equal(festival,undefined);assert.equal(g.state.modifierInstances.length,1);return;}
 const children=g.state.modifierInstances.filter(r=>r.parentInstanceId===festival.id);
 assert.deepEqual(children.map(r=>r.modifierId),['center-subsidy','sellers-market']);
 assert.ok(children.every(r=>r.contributesToLoad===false));assert.equal(g.openingFlowLedger.generation.startingLoad,1);
 const market=g.modifierEffectLedger.instances.find(r=>r.modifierId==='sellers-market');
 assert.deepEqual(market.startingInventory.map(r=>r.itemId),['current-item']);
 assert.equal(festival.festivalInventory,undefined);
 assert.equal(require('../modifier-facilities').centerRules(g.state).freeTreatmentLimit,2);
 g.openingFlowLedger.stage='complete';g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(r=>r.status==='expired'));
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(require('../modifier-facilities').centerRules(read(id).state).freeTreatmentLimit,2);
 assert.deepEqual(read(id).modifierEffectLedger.instances.find(r=>r.id===market.id).startingInventory,market.startingInventory);
});
for(const roulette of [false,true])for(const modifierId of ['move-embargo','ability-embargo'])test((roulette?'M15.2 Roulette customization ':'Rule Echo customization ')+modifierId+' enforces Team Lock without deleting development',async()=>{
 const id=(roulette?'roulette-customization-':'echo-customization-')+modifierId,gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const rules=require('../server-team-rules');
 seed(id,5,g=>{
  const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};s.testingTools={freeMode:true};
  s.players=s.players.slice(0,3);s.battleRecords=s.battleRecords.filter(r=>[r.player1Id,r.player2Id].every(id=>['p0','p1','p2'].includes(id)));
  s.players[0].badgePoints=20;
  s.pokemonRecords=[{id:'custom',name:'Pikachu',trainerId:'p0',naturalTier:'Great',status:'Active',rosterType:'Active',effectBuffs:[
   {type:'moveGrant',status:'active',duration:'permanent',sourceName:'Beast Ball',mode:'specific-moves',moveNames:['Fishious Rend'],pokemonRecordId:'custom'},
   {type:'abilityGrant',status:'active',duration:'permanent',abilityName:'Huge Power'}]}];
  s.gymResults.push({key:'Kanto:G4',finalizedAt:'prior',placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))});
  if(roulette){applyRoulettePartyClause(g,gymKey,modifierId);return;}
  const target={id:'original',instanceId:'original',modifierId,gymKey:'Kanto:G4',status:'active',parameters:{},contributesToLoad:true};
  g.openingFlowLedger={id:'prior',gymKey:'Kanto:G4',stage:'complete',receipts:[],history:[],generation:{gymKey:'Kanto:G4',instances:[target,
   {instanceId:'echo',modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'original'}}]}};
 });
 if(!roulette){
 const body={command:'start',profile:'weighted',gymKey,requestId:'carry',expectedVersion:read(id).version};
 assert.equal((await request(api+'/opening-flow',body,'guest')).status,403);
 const carried=await request(api+'/opening-flow',body);assert.equal(carried.status,200,carried.body.error);
 assert.equal((await request(api+'/opening-flow',body)).body.duplicate,true);
 }
 let g=read(id);const pokemon=structuredClone(g.state.pokemonRecords[0]);
 const build={id:'custom-build',playerId:'p0',series:'Kanto',gym:5,slots:[{pokemonRecordId:'custom',moves:['Fishious Rend'],ability:'Huge Power'}]};
 build.slots[0].assignedBadgePoints=rules.createValidationContext(g.state).teambuilderRequiredBadgePointsForSlot(build.slots[0]);
 const original=structuredClone(build);
 if(!roulette){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 g.state.currentPhase='battle';g.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 g.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};store.write(file,g);
 let seq=0;const lock=()=>request(api+'/player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id,requestId:'lock-'+(++seq),expectedVersion:read(id).version});
 const denied=await lock();assert.equal(denied.status,409);assert.match(denied.body.error,modifierId==='move-embargo'?/Move Embargo/:/Ability Embargo/);
 if(modifierId==='move-embargo')build.slots[0].moves=['Quick Attack'];else build.slots[0].ability='Static';
 store.write(file,g);const accepted=await lock();assert.equal(accepted.status,200,accepted.body.error);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(rules.validateTeam(read(id).state,'p0',original).valid,true);
 assert.deepEqual(read(id).state.pokemonRecords[0],pokemon);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(rules.validateTeam(read(id).state,'p0',original).valid,false);
 assert.deepEqual(read(id).state.pokemonRecords[0],pokemon);
});
for(const modifierId of ['torment','public-inventory','open-leads','open-teamsheets'])test('Rule Echo presentation carryover '+modifierId+' persists, expires and reverses',async()=>{
 const id='echo-presentation-'+modifierId,gymKey='Kanto:G5',api='/api/games/'+id;
 seed(id,5,g=>{
  const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};s.testingTools={freeMode:true};
  s.gymResults.push({key:'Kanto:G4',finalizedAt:'prior',placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))});
  const target={id:'original',instanceId:'original',modifierId,gymKey:'Kanto:G4',status:'active',parameters:{},contributesToLoad:true};
  g.openingFlowLedger={id:'prior',gymKey:'Kanto:G4',stage:'complete',receipts:[],history:[],generation:{gymKey:'Kanto:G4',instances:[target,
   {instanceId:'echo',modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'original'}}]}};
 });
 const body={command:'start',profile:'weighted',gymKey,requestId:'carry',expectedVersion:read(id).version};
 const first=await request(api+'/opening-flow',body);assert.equal(first.status,200,first.body.error);
 assert.equal((await request(api+'/opening-flow',body)).body.duplicate,true);
 const g=read(id),source=g.state.modifierInstances.find(r=>r.modifierId===modifierId);
 assert.equal(source.carryoverOrigin,'original');assert.equal(source.gymKey,gymKey);
 assert.equal(g.openingFlowLedger.generation.startingLoad,1);
 assert.ok(require('../team-rule-context').gymPartyModifier(g.state,modifierId));
 const delivered=(await request(api+'/state',null,'host','GET')).body.state;
 assert.equal(delivered.modifierInstances.find(r=>r.id===source.id).source,'rule-echo');
 if(modifierId==='public-inventory')assert.ok(require('../modifier-public-inventory').project(delivered));
 // Battle outcomes use the existing finalized fixture; only setup advances here.
 g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(path.join(root,'games',id+'.json'),g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.modifierInstances.find(r=>r.id===source.id).status,'expired');
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 const restored=read(id),publicSource=restored.state.modifierInstances.find(r=>r.id===source.id);
 for(const field of ['id','instanceId','modifierId','gymKey','source','status','parameters'])assert.deepEqual(publicSource[field],source[field]);
 assert.equal(restored.modifierEffectLedger.instances.find(r=>r.id===source.id).carryoverOrigin,'original');
});
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'saga-payment-'));fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','guest'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:[],passwordSalt:'test',passwordHash:createHash('sha256').update('test:password').digest('hex')}))}));
process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore();
let origin;const cookies={};
const read=id=>require('../game-record-store').createStore().read(path.join(root,'games',id+'.json'));
// These payout scenarios exercise one private build. The other four seats
// still need legal teams before the server can commit the collective lock.
function prepareOtherTrainers(s,subject='p0'){
 const builder=s.teambuilder??={activeBuildByPlayerId:{},buildsByPlayerId:{}};
 for(const {id} of s.players.filter(p=>p.id!==subject)){
  if(builder.activeBuildByPlayerId[id])continue;
  const pokemonRecordId=id+'-partner',buildId=id+'-party';
  if(!s.pokemonRecords.some(p=>p.id===pokemonRecordId))
   s.pokemonRecords.push({id:pokemonRecordId,name:'Bulbasaur',trainerId:id,status:'Active',rosterType:'Active'});
  builder.activeBuildByPlayerId[id]=buildId;
  builder.buildsByPlayerId[id]=[{id:buildId,playerId:id,series:s.series,gym:s.gym,
   slots:[{pokemonRecordId,ability:'Overgrow',moves:['Tackle','Vine Whip'],assignedBadgePoints:0}]}];
 }
}
async function confirmOtherTrainers(id,gymId,subject='p0'){
 const game=read(id);
 assert.deepEqual(game.state.teamReadiness.playerIds,[subject]);
 assert.ok(!game.state.battleTeams?.[gymId]?.[subject]?.locked);
 const result=await request('/api/games/'+id+'/player-teams',{command:'ready-all',gymId,playerId:'p0',
  requestId:'confirm-others-'+gymId,expectedVersion:game.version});
 assert.equal(result.status,200,result.body.error);
 const saved=read(id).state;
 for(const player of saved.players.filter(p=>result.body.blocked?.includes(p.name))){
  const draft=saved.teambuilder.buildsByPlayerId[player.id][0];
  const check=require('../server-team-rules').buildLockedTeam(saved,player.id,draft,new Date().toISOString());
  assert.fail(player.name+' could not confirm '+id+' — '+check.error);
 }
 assert.ok(saved.players.every(p=>saved.battleTeams[gymId][p.id].locked));
 assert.equal(saved.phaseState[gymId].battlePhase.substep,'sabotage');
}
function seed(id,gym=1,modify=()=>{}) {
  const players=Array.from({length:5},(_,i)=>({id:'p'+i,name:'Player '+i,balance:1000,sagaPoints:0,momentum:0,badgePoints:2,inventory:[],siteUserId:i===0?'host':''}));
  const g={id,name:id,version:1,status:'active',activity:[],members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym,currentPhase:'battle-results',phaseState:{[`Kanto:G${gym}`]:{currentPhase:'battle-results',flowState:'gymPayout'}},players,battleRecords:[],gymResults:[],pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],moneyLedger:[],log:[],transactions:[]}};
  for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)g.state.battleRecords.push({id:`b${i}${j}`,series:'Kanto',gym,player1Id:'p'+i,player2Id:'p'+j,winnerId:'p'+i,player1Differential:2,player2Differential:-2});
  modify(g);store.write(path.join(root,'games',id+'.json'),g);return g;
}
async function request(route,body,user='host',method='POST') {
  const r=await fetch(origin+route,{method,headers:{'content-type':'application/json',...(cookies[user]?{cookie:cookies[user]}:{})},body:body?JSON.stringify(body):undefined});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};
}
const pay=(id,extra={},user='host')=>{const g=read(id);return request(`/api/games/${id}/gym-payment`,{command:'pay',gymKey:`Kanto:G${g.state.gym}`,requestId:'payment',expectedVersion:g.version,...extra},user);};
test('Anti-Carry precedes payment and Spotlight Battle follows it exactly once',async()=>{
 const id='battle-finish';
 seed(id,1,g=>{
   const s=g.state;
   s.players[0].perks=['Anti-Carry'];
   s.spotlightChallenges=[{id:'challenge',gymId:'Kanto:G1',actor:'p1',rival:'p0',status:'accepted'}];
   s.battleRecords[0].player2Pokemon=[{pokemonId:'leader',kos:2}];
   s.pokemonRecords=[{id:'leader',name:'Abra',trainerId:'p1',status:'Active',rosterType:'Active',
     effectBuffs:[{type:'badgeReduction',amount:1,clearable:true,status:'active'}]}];
 });
 const command=action=>request('/api/games/'+id+'/perk',{command:'battle-finish',playerId:'p0',action,gymId:'Kanto:G1',
   targetPokemonId:'leader',requestId:action,expectedVersion:read(id).version});
 assert.match(JSON.stringify((await pay(id)).body),/Anti-Carry/);
 assert.equal((await command('pass')).status,200);
 const paid=await pay(id);
 assert.equal(paid.status,200);
 assert.equal(paid.body.battleFinish.p0.steal[0].pokemonId,'leader');
 assert.match(require('../post-payout-boundary').pendingReason(read(id)),/Spotlight/);
 assert.equal((await command('steal')).status,200);
 assert.equal((await command('steal')).status,200);
 assert.equal(read(id).state.interactionEvents.filter(e=>e.payload?.perkId==='spotlight-battle').length,1);
});
for(const defend of [false,true])test('Grudge Match pays the losing owner, collects only for the bank and supports correction, defense='+defend,async()=>{
 const id='grudge-'+defend;
 seed(id,1,g=>{
   const s=g.state;
   s.battlePerkChoices={};
   for(const [actor,target] of [['p0','p1'],['p1','p0']]){
     s.battlePerkChoices[JSON.stringify(['Kanto:G1',actor,'grudge-match'])]={id:actor,playerId:actor,targetPlayerId:target,perkId:'grudge-match',pokemonIds:[]};
   }
   if(defend){
     Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',siteUserId:'other'});
     s.classStateByPlayerId={p1:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
   }
 });
 const r=await pay(id);assert.equal(r.status,200,r.body.error);
 assert.equal((await pay(id)).status,200);
 const saved=read(id),s=saved.state,loss=s.moneyLedger.filter(row=>row.sourceType==='grudge-match');
 assert.equal(s.moneyLedger.find(row=>row.playerId==='p1'&&row.sourceType==='gym-payout').perkPayout[0].amount,1000);
 assert.equal(loss.length,defend?0:1);
 if(defend){
   const event=s.interactionEvents.find(e=>e.sourceType==='grudge-match');
   const reply=require('../class-presence-choice').execute(saved,'other',{playerId:'p1',activityId:event.id,protect:true,requestId:'protect',expectedVersion:saved.version});
   assert.ok(reply.ok,reply.error);assert.equal(reply.game.state.classStateByPlayerId.p1.presence,1);
   assert.equal(reply.game.state.players[1].balance,s.players[1].balance);
   const decision=reply.game.undoFoundation.decisions.at(-1);
   const back=require('../undo-commands').execute(reply.game,'host',{command:'undo',decisionId:decision.id,requestId:'undo-choice',expectedVersion:reply.game.version},'2026-12-28T18:00:00Z');
   assert.ok(back.ok,back.error||back.reason);
   assert.equal(back.game.state.classStateByPlayerId.p1.presence,2);
   const pass=require('../class-presence-choice').execute(saved,'other',{playerId:'p1',activityId:event.id,protect:false,requestId:'pass',expectedVersion:saved.version});
   assert.ok(pass.ok,pass.error);
   assert.equal(pass.game.state.players[1].balance,s.players[1].balance-1500);
 }else{
   assert.equal(loss[0].playerId,'p1');assert.equal(loss[0].amount,-1500);
   assert.equal(s.players[0].balance,s.moneyLedger.find(row=>row.playerId==='p0').balanceAfter);
 }
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.players[1].balance,1000);
});
test('Old Reliable and Cursed Blessing settle once, survive reload and undo with the payment',async()=>{
 const id='history-perks';
 seed(id,3,g=>{
   const s=g.state;
   s.players[0].perks=['Old Reliable','Cursed Blessing'];
   s.pokemonRecords=['one','two'].map(id=>({id,name:'Abra',trainerId:'p0',status:'Active',rosterType:'Active'}));
   s.battleTeams=Object.fromEntries([1,2,3].map(n=>['Kanto:G'+n,{p0:{locked:true,lockedSlots:s.pokemonRecords.map(p=>({pokemonRecordId:p.id}))}}]));
   for(const b of s.battleRecords)b.createdAt='2026-12-28T16:00:00Z';
   for(const p of s.pokemonRecords)s.lingeringStatuses.push({id:'curse-'+p.id,type:'curse-toxic',isCurse:true,status:'cleared',
     actorPlayerId:'p1',targetPlayerId:'p0',targetPokemonId:p.id,series:'Kanto',gym:3,createdAt:'2026-12-28T13:00:00Z'});
 });
 const response=await pay(id);
 assert.equal(response.status,200,response.body.error);
 assert.equal((await pay(id)).status,200);
 const saved=read(id),s=saved.state;
 assert.deepEqual(s.moneyLedger.find(r=>r.playerId==='p0').perkPayout,[{perkId:'cursed-blessing',name:'Cursed Blessing',amount:2000}]);
 assert.deepEqual(s.lingeringStatuses.filter(r=>r.type==='old-reliable').map(r=>r.targetPokemonId),['one','two']);
 assert.match(s.log[0].item,/Old Reliable/);
 const forged=structuredClone(s);forged.lingeringStatuses.pop();
 assert.match(require('../gym-payment-commands').snapshotConflict(saved,forged),/Old Reliable/);
 const reverse=await undo(id);
 assert.equal(reverse.status,200,reverse.body.error);
 assert.equal(read(id).state.lingeringStatuses.length,2);
 assert.equal(read(id).state.players[0].balance,1000);
});
test('Powder Trail uses distinct finalized wins, caps Frost, retries and reverses on disk',async()=>{
 const id='powder-trail',trainerClass='Snowboarder Skier';
 seed(id,1,g=>{
  const s=g.state;
  Object.assign(s.players[1],{trainerClass,trainerClassInstanceId:'snow'});
  s.classStateByPlayerId={p1:{className:trainerClass,instanceId:'snow',stance:'Skier',frostCounters:{settledGym:'previous',counts:{p2:3,p4:1}}}};
 });
 const before=read(id).state.classStateByPlayerId.p1;
 const response=await pay(id);assert.equal(response.status,200,response.body.error);
 assert.deepEqual(read(id).state.classStateByPlayerId.p1.frostCounters,{settledGym:'Kanto:G1',counts:{p2:3,p3:1,p4:2}});
 assert.equal((await pay(id)).status,200);
 assert.equal(read(id).state.classStateByPlayerId.p1.frostCounters.counts.p3,1);
 const reverse=await undo(id);assert.equal(reverse.status,200,reverse.body.error);
 assert.deepEqual(read(id).state.classStateByPlayerId.p1,before);
});
const undo=(id,extra={},user='host')=>pay(id,{command:'undo',paymentId:read(id).gymPayments.payments[0].id,requestId:'reverse',...extra},user);

test('Badge Offering blocks result Badges only, preserving Momentum, other players, retry and payout undo',async()=>{
 const id='badge-offering',key='Kanto:G2';
 seed(id,2,g=>{
   const s=g.state;
   s.badgeOfferings={};
   for(const playerId of ['p0','p4'])s.badgeOfferings[JSON.stringify(['Kanto',2,playerId])]={playerId,slotIndex:0,bonusTiers:3};
   Object.assign(s.players[0],{perks:['Beatdown','Punching Up','Badge Master'],trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
   s.classStateByPlayerId={p0:{className:'Ace Trainer',instanceId:'ace'}};
   s.players[4].perks=['Comeback Kid'];
   s.phaseState[key].teamBuildingTotals=Object.fromEntries(s.players.map((p,i)=>[p.id,{badges:i===1?3:i===0?2:1,rank:1}]));
   s.beatdownChoices={[key]:{p0:{targetPlayerId:'p3'}}};
 });
 const before=read(id).state;
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal((await pay(id)).status,200);
 const s=read(id).state,rows=s.gymResults.find(r=>r.paymentId).placements;
 const first=rows.find(r=>r.playerId==='p0'),last=rows.find(r=>r.playerId==='p4');
 assert.equal(first.classPayout.find(a=>a.name==='Badge Case').badges,0);
 for(const perk of ['beatdown','punching-up','badge-master'])assert.equal(first.perkPayout.find(a=>a.perkId===perk).badges,0);
 const comeback=last.perkPayout.find(a=>a.perkId==='comeback-kid');
 assert.equal(comeback.badges,0);assert.equal(comeback.momentum,1);
 assert.deepEqual(s.players.map(p=>p.badgePoints),[2,3,3,3,2]);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,before.players);
 assert.deepEqual(read(id).state.badgeOfferings,before.badgeOfferings);
});
function giveAvailablePresence(state,playerId='p0'){
 const instanceId='presence-test-'+playerId,gymKey=`${state.series}:G${state.gym}`;
 Object.assign(state.players.find(p=>p.id===playerId),{trainerClass:'Ace Trainer',trainerClassInstanceId:instanceId});
 (state.classStateByPlayerId||={})[playerId]={className:'Ace Trainer',instanceId,presence:2,presenceGymKey:gymKey,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1};
 assert.equal(require('../class-presence-counter').offer(state,playerId).count,2);
}

test('M15.3 Game Corner HTTP persists Rigged Wheel choice and the next facility consumes its Modifier',async t=>{
 const id='m153-live-corner',gymKey='Kanto:G1',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 t.mock.method(require('../event-engine-commands'),'random',()=>0.98);
 seed(id,1,g=>{
  const s=g.state;
  s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};
  require('../route-action-commands').ensureRoutes(s);
  require('../modifier-facilities').captureGymStart(g);
  s.currentPhase='action';s.phaseState[gymKey]={currentPhase:'action'};
  s.players[0].balance=20000;
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['p0'];
 });
 const send=(path,body,user='host')=>request(api+'/'+path,{playerId:'p0',expectedVersion:read(id).version,...body},user);
 const reserve=(locationId,serviceId,actionNumber)=>send('action-destination-commits',{locationId,serviceId,actionNumber,requestId:'reserve-'+actionNumber});
 const corner=await reserve('gamecorner','gamecorner-visit',1);
 assert.equal(corner.status,201,corner.body.reason);
 const visit=await send('game-corner',{command:'start',requestId:'visit'});
 assert.equal(visit.status,200,visit.body.error);
 const spin={command:'modifier-roulette-start',requestId:'spin',expectedVersion:read(id).version};
 const rolled=await send('game-corner',spin);assert.equal(rolled.status,200,rolled.body.error);
 assert.equal((await send('game-corner',spin)).body.duplicate,true);
 const reloaded=await request(api+'/state',null,'host','GET');
 assert.equal(reloaded.body.state.actionServiceSessions[0].modifierRoulette.step,'modifier');
 assert.equal(JSON.stringify(reloaded.body).includes('modifierRouletteReplay'),false);
 assert.equal(read(id).state.actionServiceSessions[0].houseCredit,1000);
 const operationId=require('../provisional-declaration-runtime').actionDecisionContext(read(id).state).operation.id;
 const finish=key=>send('action-destination-commits/'+corner.body.commit.id+'/complete',{operationId,requestId:key});
 assert.equal((await finish('early-finish')).status,409);
 const choice={command:'modifier-roulette-choose',choiceId:'department-store-vip',requestId:'rigged',expectedVersion:read(id).version};
 assert.equal((await send('game-corner',choice,'guest')).status,403);
 const chosen=await send('game-corner',choice);assert.equal(chosen.status,200,chosen.body.error);
 assert.equal((await send('game-corner',choice)).body.duplicate,true);
 const settled=read(id),source=settled.state.modifierInstances.find(row=>row.modifierId==='department-store-vip');
 assert.equal(source.source,'modifier-roulette');
 assert.equal(settled.state.moneyLedger.filter(row=>row.sourceLabel==='Gym Modifier Roulette').length,1);
 const finished=await finish('leave-corner');assert.equal(finished.status,200,finished.body.error);
 const second=await reserve('department-store','department-store-primary',2);
 assert.equal(second.status,201,second.body.reason);
 const storeVisit=await send('department-store',{command:'start',requestId:'store'});
 assert.equal(storeVisit.status,200,storeVisit.body.error);
 const service=read(id).state.departmentStoreVisits[0];
 assert.equal(service.modifierInstanceId,source.id);
 assert.equal(service.normalDiscountRate,0.4);
 const product=require('../shop-data').itemShopData.find(row=>!row.cannotPurchase&&row.price>=2000&&(!row.type||row.type==='ITEM'));
 const bought=await send('department-store',{command:'buy',selection:'items:'+product.id,visitId:service.id,requestId:'buy'});
 assert.equal(bought.status,200,bought.body.error);
 assert.equal(read(id).state.players[0].balance,20000-product.price+Math.round(product.price*0.4));
 const roulette=read(id).undoFoundation.decisions.find(row=>row.type==='undoModifierRoulette');
 assert.equal((await send('undo',{command:'undo',decisionId:roulette.id,requestId:'too-early-undo'})).status,409);
});

test('M15.3 Game Corner HTTP refunds the exact discounted payment and revokes a saved Token grant',async t=>{
 const id='m153-refund-corner',gymKey='Kanto:G1',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 t.mock.method(require('../event-engine-commands'),'random',()=>0.98);
 seed(id,1,g=>{
  const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};
  require('../route-action-commands').ensureRoutes(s);
  require('../modifier-facilities').captureGymStart(g);
  applyRoulettePartyClause(g,gymKey,'city-pass');
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['p0'];
 });
 const send=(route,body)=>request(api+'/'+route,{playerId:'p0',expectedVersion:read(id).version,...body});
 const reservation=await send('action-destination-commits',{locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'});
 assert.equal(reservation.status,201,reservation.body.reason);
 const visit=await send('game-corner',{command:'start',requestId:'visit'});assert.equal(visit.status,200,visit.body.error);
 const before=read(id);
 before.state.actionServiceSessions[0].houseCredit=400;
 store.write(file,before);
 const spin=await send('game-corner',{command:'modifier-roulette-start',requestId:'spin'});assert.equal(spin.status,200,spin.body.error);
 const add=await send('game-corner',{command:'modifier-roulette-choose',choiceId:'add',requestId:'rigged-add'});
 assert.equal(add.status,200,add.body.error);
 const choice=await send('game-corner',{command:'modifier-roulette-choose',choiceId:'reroll-grant',requestId:'rigged'});
 assert.equal(choice.status,200,choice.body.error);
 const applied=read(id),record=applied.undoFoundation.decisions.find(row=>row.type==='undoModifierRoulette');
 assert.equal(record.payment.amount,-100);
 assert.equal(record.payment.facilityDiscount.city,500);
 assert.ok(applied.state.players.every(player=>player.inventory.some(item=>item.catalogId==='reroll-token')));
 const body={command:'undo',decisionId:record.id,requestId:'refund',expectedVersion:applied.version};
 const restored=await send('undo',body);assert.equal(restored.status,200,restored.body.error);
 assert.equal((await send('undo',body)).body.duplicate,true);
 const reloaded=read(id);
 assert.deepEqual(reloaded.state.players,before.state.players);
 assert.deepEqual(reloaded.state.moneyLedger,before.state.moneyLedger);
 assert.deepEqual(reloaded.state.modifierInstances,before.state.modifierInstances);
 assert.equal(reloaded.state.actionServiceSessions[0].houseCredit,400);
});

test('M15.3 every offered Rigged Wheel addition applies and refunds through the HTTP undo guard',async t=>{
 const id='m153-rigged-add',gym=6,key='Kanto:G6',prev='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 t.mock.method(require('../event-engine-commands'),'random',()=>0.98);
 seed(id,gym,game=>{
  const state=game.state;
  state.currentPhase='start';state.phaseState[key]={currentPhase:'start'};state.phaseState[prev]={currentPhase:'shop'};
  state.classStateByPlayerId={};state.battleTeams={[prev]:{}};
  const classes=['Scientist','Ranger','Breeder','Gambler','Sage'];
  for(const [i,p] of state.players.entries()){
   const pokemonId='partner-'+p.id;
   Object.assign(p,{trainerClass:classes[i],trainerClassInstanceId:'class-'+p.id,seriesPerformance:[{label:'Kanto',sagaPoints:i}]});
   state.classStateByPlayerId[p.id]={className:p.trainerClass,instanceId:p.trainerClassInstanceId};
   state.pokemonRecords.push({id:pokemonId,name:'Pikachu',trainerId:p.id,status:'Active',rosterType:'Active'});
   state.battleTeams[prev][p.id]={locked:true,lockedSlots:[{pokemonRecordId:pokemonId}]};
  }
  state.battleRecords=state.battleRecords.map(row=>({...row,gym:5,
   player1Pokemon:[{pokemonId:'partner-'+row.player1Id}],player2Pokemon:[{pokemonId:'partner-'+row.player2Id}]}));
  game.battlePreparationReceipts=[{gymId:prev,requestId:'previous-preview',broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(state,prev)}];
  state.gymResults=[{key:prev,series:'Kanto',gym:5,finalizedAt:'previous',placements:state.players.map(p=>({playerId:p.id,wins:1}))}];
  game.openingFlowLedger={stage:'complete',gymKey:key,history:[],receipts:[],generation:{gymKey:key,context:{},instances:[]}};
  require('../route-action-commands').ensureRoutes(state);require('../modifier-facilities').captureGymStart(game);
  state.currentPhase='action';state.phaseState[key]={currentPhase:'action'};
  require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 const send=(route,command)=>request(api+'/'+route,{playerId:'p0',expectedVersion:read(id).version,...command});
 const hold=await send('action-destination-commits',{locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'});
 assert.equal(hold.status,201,hold.body.reason);
 const visit=await send('game-corner',{command:'start',requestId:'visit'});assert.equal(visit.status,200,visit.body.error);
 const pool=require('../modifier-roulette-effects').preflight(read(id),new Date().toISOString());
 assert.deepEqual(pool.add.unresolved,[]);
 const spin=await send('game-corner',{command:'modifier-roulette-start',requestId:'spin'});assert.equal(spin.status,200,spin.body.error);
 const saved=read(id),play=saved.state.actionServiceSessions[0].modifierRoulette;
 assert.ok(play.options.some(row=>row.id==='restricted-list'));
 const failures=[];
 for(const {id:choiceId} of play.options){
  store.write(file,saved);
  const chosen=await send('game-corner',{command:'modifier-roulette-choose',choiceId,requestId:'pick'});
  if(chosen.status!==200){failures.push([choiceId,'choose',chosen.body.error]);continue;}
  const wholeVisit=choiceId==='league-stimulus'||choiceId==='mystery-adoption';
  const visitDecision=saved.undoFoundation.decisions.find(row=>row.type==='undoGameCornerVisit');
  const correction=await send('undo',wholeVisit?{command:'undo-action',decisionId:visitDecision.id,requestId:'correct'}:
    {command:'undo',decisionId:play.id,requestId:'correct'});
  if(correction.status!==200){failures.push([choiceId,'undo',correction.body.error]);continue;}
  const restored=read(id).state;
  if(wholeVisit)assert.equal(restored.actionServiceSessions.length,0,choiceId);
  else assert.equal(restored.actionServiceSessions[0].houseCredit,2000,choiceId);
  assert.equal(restored.moneyLedger.length,0,choiceId);
  assert.deepEqual(restored.modifierInstances||[],[],choiceId);
 }
 t.diagnostic(play.options.length+' eligible Modifiers');
 assert.deepEqual(failures,[]);
});

for(const modifierId of ['maintenance-day','power-outage','trail-closure','gate-closure'])test('Presence cannot bypass global availability: '+modifierId,async()=>{
 const id='presence-closure-'+modifierId,gymKey='Kanto:G3',api='/api/games/'+id;
 const gate=modifierId==='gate-closure',route=modifierId==='trail-closure';
 seed(id,3,g=>{
  if(gate)g.gymEventEngine={evaluations:[],procedures:[{id:'gate-choice',eventId:'victory-road-choice',series:'Kanto',gym:3,timing:'victory-road',status:'scheduled'}]};
 });
 if(gate)assert.equal((await pay(id)).status,200);
 const g=read(id),s=g.state;
 s.currentPhase=gate?'battle-results':'action';s.phaseState[gymKey]={currentPhase:s.currentPhase,...(gate?{flowState:'victoryRoad'}:{})};
 Object.assign(s.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 s.classStateByPlayerId={p0:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymKey,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1}};
 s.modifierInstances=[{id:'closure',modifierId,status:'active',gymKey,parameters:{closedLocationIds:modifierId==='power-outage'?['gamecorner','ranger-base']:['gamecorner'],routeNumber:1,gateId:'training'}}];
 if(!gate)require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['p0'];
 if(route)s.v2={...s.v2,routeEncounterBySeriesId:{Kanto:require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({seriesId:'Kanto',seed:id,pokemonCatalog:require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog})}};
 store.write(path.join(root,'games',id+'.json'),g);
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 const before=read(id);
 assert.equal(require('../class-presence-counter').offer(before.state,'p0').count,2);
 const send=(endpoint,body)=>request(api+'/'+endpoint,{playerId:'p0',requestId:'blocked',expectedVersion:read(id).version,...body});
 const endpoint=gate?'victory-road':route?'route-action':'action-destination-commits';
 const body=gate?{command:'choose-event-gate',gateId:'training'}:route?{command:'explore',routeNumber:1}:{locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1};
 for(let attempt=0;attempt<2;attempt++){
  const result=await send(endpoint,body);assert.equal(result.status,409,JSON.stringify(result.body));
  assert.match(result.body.reason||result.body.error,gate?/eligible Gate/:route?/Trail Closure/:/closed this Gym/);
 }
 const noChoice=await send('presence-choice',{activityId:'opening-class-presence:closure',protect:true,requestId:'force-presence'});
 assert.equal(noChoice.status,409,JSON.stringify(noChoice.body));
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 const after=read(id);
 assert.deepEqual(after.state.classStateByPlayerId,before.state.classStateByPlayerId);
 for(const field of ['players','modifierInstances','interactionEvents','moneyLedger','log','v2','actionServiceSessions'])assert.deepEqual(after.state[field],before.state[field],field);
 assert.deepEqual(after.undoFoundation,before.undoFoundation);
 assert.equal(after.version,before.version);
 const openBody=gate?{...body,gateId:'discovery'}:route?{...body,routeNumber:2}:{...body,locationId:'graveyard',serviceId:'graveyard-visit'};
 const allowed=await send(endpoint,{...openBody,requestId:'open-option'});
 assert.equal(allowed.status,gate||route?200:201,JSON.stringify(allowed.body));
 assert.equal(read(id).state.classStateByPlayerId.p0.presence,2);
});

async function finishTemporaryClassBattles(id,game,gymKey){
 const s=game.state,history=require('../completed-battle-targets');
 const teams=(s.battleTeams||={})[gymKey]||={};
 for(const p of s.players){
  if(!teams[p.id]?.lockedSlots?.length){
   const pokemonRecordId=p.id+'-temporary-party';
   s.pokemonRecords.push({id:pokemonRecordId,name:'Pikachu',trainerId:p.id,status:'Active',rosterType:'Active'});
   teams[p.id]={locked:true,lockedSlots:[{pokemonRecordId,selectedBattleSpecies:'Pikachu',setSnapshot:{item:''}}]};
  }
 }
 for(const battle of s.battleRecords.filter(b=>b.series===s.series&&b.gym===s.gym)){
  for(const side of [1,2])battle['player'+side+'Pokemon']=teams[battle['player'+side+'Id']].lockedSlots.filter(slot=>slot.pokemonRecordId)
   .map(slot=>({pokemonId:slot.pokemonRecordId,kos:0}));
 }
 s.currentPhase='battle-results';s.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 (game.battlePreparationReceipts||=[]).push({gymId:gymKey,requestId:'temporary-preview',broughtPokemonByPlayer:history.capturePreview(s,gymKey)});
 const completed=history.recordCompletion(game,s.series,s.gym);assert.ok(completed.ok,completed.reason);
 store.write(path.join(root,'games',id+'.json'),game);
 for(const player of s.players){
  const blessing=require('../class-sage-blessing').view(game,player.id);
  if(blessing){
   assert.ok(!blessing.unavailable,blessing.unavailable);
   const recipient=blessing.pokemon[0];
   const picked=await request('/api/games/'+id+'/player-teams',{command:'sage-blessing',playerId:player.id,
    pokemonId:recipient.id,reward:recipient.options[0]||'',requestId:'bless-'+player.id,expectedVersion:read(id).version},player.siteUserId||'host');
   assert.equal(picked.status,200,picked.body.error);
  }
  const option=require('../class-aroma-rewards').view(game,player.id);
  if(!option)continue;
  assert.ok(!option.unavailable,option.unavailable);
  const chosen=await request('/api/games/'+id+'/player-teams',{command:'aroma-rewards',playerId:player.id,
   berryPokemonId:option.berries[0]?.pokemonId||'',gardenPokemonIds:option.rivals.map(()=>option.pokemon[0].id),
   requestId:'garden-'+player.id,expectedVersion:read(id).version},player.siteUserId||'host');
  assert.equal(chosen.status,200,chosen.body.error);
 }
 for(const player of s.players.filter(p=>require('../class-ability-source').forClass(s,p.id,'Ninja'))){
  const send=(args,user)=>request('/api/games/'+id+'/player-teams',{command:'ninja-hazard-pay',playerId:player.id,
   requestId:args.choice+'-'+player.id,expectedVersion:read(id).version,...args},user);
  const reported=await send({choice:'report',statuses:[]},player.siteUserId||'host');assert.equal(reported.status,200,reported.body.error);
  const reportId=read(id).ninjaHazardPayReports.find(r=>r.playerId===player.id).id;
  const confirmed=await send({choice:'confirm',reportId},'host');assert.equal(confirmed.status,200,confirmed.body.error);
 }
}

for(const scenario of ['ordinary primary','identity-crisis','open-enrollment','later classless-gym','saved opening','echo','roulette','career-counselor'])test(`M12.3c Double Major keeps a separate secondary Class through End Shopping and correction (${scenario})`,async()=>{
 const roulette=scenario==='roulette';
 const carried=scenario==='echo',gym=carried?5:3;
 const id='double-major-'+scenario.split(' ').join('-'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const counselor=scenario==='career-counselor';
 const primaryModifier=counselor?'identity-crisis':['identity-crisis','open-enrollment'].includes(scenario)?scenario:'';
 const primaryNames=['Sage','Veteran','Scientist','Breeder','Ranger'];
 const selected=scenario==='saved opening';
 seed(id,gym,game=>{
  if(counselor)game.state.perkSystem={assignments:[{id:'cc',playerId:'p0',perkId:'career-counselor',status:'active'}]};
  const state=game.state;state.currentPhase='start';state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
  state.testingTools={freeMode:true};state.classWindow={gymKey,status:'complete'};game.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  state.classStateByPlayerId=Object.fromEntries(state.players.map((player,index)=>{
   player.siteUserId='host';player.trainerClass=primaryNames[index];player.trainerClassInstanceId='original-'+player.id;
   player.seriesPerformance=[{label:state.series,sagaPoints:0}];
   return [player.id,{instanceId:player.trainerClassInstanceId,className:player.trainerClass,classAge:2,lifetimeGyms:9,
    obtainedAt:'then',obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',savedCounter:77}];
  }));
  state.gymResults=[{key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:'then',placements:state.players.map(player=>({playerId:player.id,wins:0}))}];
  if(carried){
   seedPreviousEcho(game,'double-major');
   Object.assign(state.gymResults[0],{series:'Kanto',gym:gym-1});state.gymResults[0].placements.forEach(row=>row.wins=0);
   game.modifierEffectLedger={instances:[{id:'original',gymKey:'Kanto:G4',modifierId:'double-major',status:'expired',doubleMajorSeed:'saved-secondary-seed'}],receipts:[],events:[]};
  }
  if(selected||roulette){
   if(selected)seedRouteSelections(game,['double-major']);
   game.members.push({userId:'guest',role:'player'});
   state.players[1].siteUserId='guest';
  }
  if(roulette){
   state.players[0].badgePoints=20;
   state.pokemonRecords=[{id:'roulette-gible',name:'Gible',trainerId:'p0',status:'Active',rosterType:'Active'}];
  }
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const mod=(modifierId,command,extra={})=>send('gym-modifiers',{command,modifierId,gymKey,...extra});
 const view=(user='host')=>request(api+'/state',null,user,'GET').then(response=>response.body);
 const save=state=>request(api+'/state',{state,expectedVersion:read(id).version},'host','PUT');
 const forged=(await view()).state;
 (forged.modifierInstances||=[]).push({id:'fake',modifierId:'double-major',gymKey,status:'active'});
 assert.equal((await save(forged)).status,409);
 if(primaryModifier){
  const staged=await mod(primaryModifier,'apply');assert.equal(staged.status,200,staged.body.error);
  if(primaryModifier==='open-enrollment')for(const player of read(id).state.players){
   const choice=await mod(primaryModifier,'choose',{playerId:player.id,className:player.id==='p0'?'Bug Catcher':''});
   assert.equal(choice.status,200,choice.body.error);
  }
 }
 const stage=(reverse,extra)=>selected
  ?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-double-major',...extra})
  :mod('double-major',reverse?'undo':'apply',extra);
 if(scenario==='ordinary primary'){
  assert.equal((await mod('classless-gym','apply')).status,200);
  assert.equal((await stage(false)).status,409);
  assert.equal((await mod('classless-gym','undo')).status,200);
 }
 if(carried)await startEchoOpening(id,gymKey);
 else if(!roulette){const applied=await stage(false,{requestId:'stage-double-major'});assert.equal(applied.status,200,applied.body.error);}
 let source=read(id).state.modifierInstances?.find(row=>row.modifierId==='double-major'&&row.status==='active');
 const savedSource=()=>read(id).modifierEffectLedger.instances.find(row=>row.id===source.id);
 const eligible=roulette?require('../rebrand-acquisition').unoccupiedClasses(read(id).state):[];
 const seedValue=roulette?Array.from({length:256},(_,i)=>'roulette-secondary-'+i)
  .find(seed=>eligible[require('../modifier-class-draw')(seed)(eligible.length)]==='Bug Catcher'):savedSource().doubleMajorSeed;
 assert.ok(seedValue);
 if(carried)assert.equal(seedValue,'saved-secondary-seed');
 else if(!roulette){
 assert.equal((await stage(false,{requestId:'stage-double-major'})).body.duplicate,true);
 assert.equal((await stage(true)).status,200);
 assert.equal((await stage(false)).status,200);
 assert.equal(savedSource().doubleMajorSeed,seedValue);
 }
 if(scenario==='later classless-gym'){
  const suppressed=await mod('classless-gym','apply');assert.equal(suppressed.status,200,suppressed.body.error);
 }
 let game=read(id);
 if(selected||carried){Object.assign(game.openingFlowLedger,{stage:'pre-gym',order:['p0'],cursor:0});store.write(file,game);}
 const original=structuredClone(game.state.classStateByPlayerId);
 const chosen=[];
 if(counselor){
  for(const modifierId of ['identity-crisis','double-major']){
   const early=(await view()).state;early.currentPhase='action';early.phaseState[gymKey]={currentPhase:'action',flowState:'action'};
   const blocked=await save(early);
   assert.equal(blocked.status,409);
   assert.match(blocked.body.error,/Career Counselor/);
   const {pending}=require('../temporary-career-counselor').viewForUser(read(id),'host');
   assert.equal(pending.modifierId,modifierId);
   const pick=await mod(modifierId,'choose-career',{sourceId:pending.sourceId,playerId:'p0',optionIndex:1});
   assert.equal(pick.status,200,pick.body.error);
   chosen.push(pending.options[1]);
   assert.equal(JSON.stringify((await view('guest')).state).includes('careerSelections'),false);
  }
 }
 const entry=(await view()).state;entry.currentPhase='action';entry.phaseState[gymKey]={currentPhase:'action',flowState:'action'};
 const entered=selected||carried?await send('opening-flow',{command:'pass',gymKey,playerId:'p0'}):await save(entry);
 assert.equal(entered.status,200,entered.body.error);
 game=read(id);
 if(roulette){
  const effects=require('../modifier-roulette-effects');
  const operation={addModifierId:'double-major',instanceId:'roulette-major',classSeed:seedValue};
  const applied=effects.apply(game,operation,'now'),first=structuredClone(game.state.doubleMajor);
  const removal=effects.apply(game,{removeId:operation.instanceId},'later');
  assert.equal(game.state.doubleMajor,null);
  effects.reverse(game,JSON.parse(JSON.stringify(removal)));assert.deepEqual(game.state.doubleMajor,first);
  effects.reverse(game,JSON.parse(JSON.stringify(applied)));
  effects.apply(game,operation,'now');assert.deepEqual(game.state.doubleMajor,first);
  store.write(file,game);source=game.state.modifierInstances.find(row=>row.id===operation.instanceId);
  assert.equal(savedSource().doubleMajorSeed,seedValue);
 }
 const effective=game.state.players.map(player=>player.trainerClass),assignment=game.state.doubleMajor;
 if(counselor)assert.deepEqual([effective[0],assignment.byPlayerId.p0.className],chosen);
 if(primaryModifier==='open-enrollment')assert.equal(effective[0],'Bug Catcher');
 if(!primaryModifier)assert.deepEqual(effective,primaryNames);
 assert.equal(assignment.sourceId,source.id);
 const names=Object.values(assignment.byPlayerId).map(row=>row.className);
 assert.equal(new Set(names).size,game.state.players.length);
 assert.ok(names.every(name=>!effective.includes(name)&&!primaryNames.includes(name)));
 for(const player of game.state.players){
  const row=assignment.byPlayerId[player.id];
  assert.notEqual(row.instanceId,player.trainerClassInstanceId);assert.deepEqual(row.counters,{});
  assert.deepEqual(player.inventory,[]);
 }
 assert.deepEqual(game.state.classAcquisitions||[],[]);assert.deepEqual(game.state.classChangeRecords||[],[]);
 const snapshot=await view(),publicState=snapshot.state;assert.equal(publicState.doubleMajor,undefined);
 const model=snapshot.secondaryClassView;
 if(!roulette)assert.deepEqual(entered.body.secondaryClassView,model);
 assert.deepEqual(Object.values(model.byPlayerId).map(row=>row.className),names);
 assert.ok(Object.values(model.byPlayerId).every(row=>row.suppressed===(scenario==='later classless-gym')));
 assert.equal(model.byPlayerId.p0.instanceId,assignment.byPlayerId.p0.instanceId);
 assert.equal(model.byPlayerId.p0.counters,undefined);
 assert.equal(model.byPlayerId.p0.assignedAt,undefined);
 if(selected||roulette){
  assert.equal(model.byPlayerId.p1.instanceId,undefined);
  const guest=(await view('guest')).secondaryClassView;
  assert.equal(guest.byPlayerId.p0.instanceId,undefined);
  assert.equal(guest.byPlayerId.p1.instanceId,assignment.byPlayerId.p1.instanceId);
 }
 assert.equal(publicState.modifierInstances.find(row=>row.id===source.id).doubleMajorSeed,undefined);
 assert.equal((await save({...publicState,doubleMajor:{...assignment,gymKey:'Kanto:G9'}})).status,409);
 assert.equal((await save({...publicState,secondaryClassView:model})).status,409);
 assert.equal((await save(publicState)).status,200);
 assert.deepEqual(read(id).state.doubleMajor,assignment);
 if(roulette){
  const battle=read(id);
  battle.state.currentPhase='battle';battle.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  const build={id:'roulette-web',playerId:'p0',series:'Kanto',gym,slots:[{pokemonRecordId:'roulette-gible',moves:['Sticky Web'],ability:'Sand Veil'}]};
  battle.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
  prepareOtherTrainers(battle.state);
  store.write(file,battle);
  const locked=await send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
  assert.equal(locked.status,200,locked.body.error);
  await confirmOtherTrainers(id,gymKey);
  assert.deepEqual(read(id).state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.moves,['Sticky Web']);
 }
 await finishTemporaryClassBattles(id,read(id),gymKey);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 game=read(id);
 assert.deepEqual(Object.values(game.state.doubleMajor.byPlayerId).map(row=>row.className),names);
 // Stand in for an authoritative secondary ability counter when testing the lifecycle inverse.
 game.state.doubleMajor.byPlayerId.p0.counters.uses=1;
 const atExpiry=structuredClone(game.state.doubleMajor);
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 for(const result of game.state.gymResults)for(const reward of result.momentumRewards||[])reward.status='completed';
 game.gymPayments.payments[0].result=structuredClone(game.state.gymResults.find(result=>result.key===gymKey));store.write(file,game);
 const ending=(await view()).state;ending.phaseState[gymKey].flowState='endGym';
 ending.log.unshift({id:'expire-secondary-class',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const ended=await save(ending);assert.equal(ended.status,200,ended.body.error);
 assert.equal(ended.body.tokenLifecycle.doubleMajor,undefined);
 assert.equal(ended.body.secondaryClassView,null);
 assert.equal((await view()).secondaryClassView,null);
 const expired=read(id);assert.equal(expired.state.doubleMajor,null);
 assert.equal(expired.modifierEffectLedger.instances.find(row=>row.id===source.id).status,'expired');
 assert.deepEqual(expired.state.players.map(player=>player.trainerClass),primaryNames);
 assert.equal(expired.state.classStateByPlayerId.p0.savedCounter,original.p0.savedCounter);
 assert.deepEqual(expired.state.classStateByPlayerId.p0.pausedGymKeys,primaryModifier?[gymKey]:undefined);
 const reversed=await send('undo',{command:'undo',decisionId:'expire-secondary-class'});assert.equal(reversed.status,200,reversed.body.error);
 assert.deepEqual(read(id).state.doubleMajor,atExpiry);
 assert.deepEqual(Object.values((await view()).secondaryClassView.byPlayerId).map(row=>row.className),names);
 assert.deepEqual(read(id).state.players.map(player=>player.trainerClass),effective);
});

for(const mode of ['named','saved','echo','roulette'])test('M12.4 Open Enrollment saves owner decisions and restores the exact original Class '+mode,async()=>{
 const weighted=mode==='saved',carried=mode==='echo',gym=carried?5:3;
 const id='open-enrollment-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,gym,game=>{
  const state=game.state;state.currentPhase='start';state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
  state.testingTools={freeMode:true};state.classWindow={gymKey,status:'complete'};game.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  game.members.push({userId:'guest',role:'player'});
  const names=['Sage','Veteran','Painter','Scientist','Breeder'];
  state.classStateByPlayerId=Object.fromEntries(state.players.map((player,index)=>{
   player.siteUserId=index===1?'guest':'host';player.trainerClass=names[index];player.trainerClassInstanceId='original-'+player.id;
   const owned={instanceId:player.trainerClassInstanceId,className:player.trainerClass,classAge:2,lifetimeGyms:9,
    obtainedAt:'then',obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',savedCounter:77};
   return [player.id,owned];
  }));
  state.pokemonRecords=[{id:'web-test-mon',trainerId:'p0',name:'Gible',status:'Active',rosterType:'Active'}];
  if(carried){
   seedPreviousEcho(game,'open-enrollment');
   game.openingFlowLedger.generation.instances[0].choices=[{playerId:'p0',className:'Gambler'}];
  }
  if(weighted)seedRouteSelections(game,['open-enrollment']);
 });
 let seq=0;
 const send=(route,body,user='host')=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},user);
 const mod=(command,extra={},user='host')=>send('gym-modifiers',{command,modifierId:'open-enrollment',gymKey,...extra},user);
 const stage=reverse=>weighted?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-open-enrollment'}):mod(reverse?'undo':'apply');
 const other=(modifierId,command)=>send('gym-modifiers',{command,modifierId,gymKey});
 if(mode==='named'){
  assert.equal((await other('classless-gym','apply')).status,200);
  assert.match((await stage(false)).body.error,/Classless Gym suppresses Open Enrollment/);
  assert.equal((await other('classless-gym','undo')).status,200);
 }
 if(carried)await startEchoOpening(id,gymKey);
 else{const selected=await stage(false);assert.equal(selected.status,200,selected.body.error);}
 if(!weighted)assert.match((await other('identity-crisis','apply')).body.error,/cannot coexist/);
 let game=read(id);if(weighted||carried){Object.assign(game.openingFlowLedger,{stage:'pre-gym',order:['p0'],cursor:0});store.write(file,game);}
 const model=async user=>(await request(api+'/state',null,user,'GET')).body.privateGameplay.openEnrollment;
 assert.deepEqual((await model('guest')).choices.map(row=>row.playerId),['p1']);
 assert.ok(!(await model('host')).remaining.includes('p2'),'Legacy Painter needs verified lock history');
 const choose=(playerId,className,user='host',extra={})=>mod('choose',{playerId,className,...extra},user);
 assert.equal((await choose('p0','Bug Catcher','guest')).status,403);
 assert.equal((await choose('p0','Veteran')).status,409);
 assert.equal((await choose('p2','Gambler')).status,409);
 const pick={requestId:'saved-web-spinner'};
 assert.equal((await choose('p0','Bug Catcher','host',pick)).status,200);
 assert.equal((await choose('p0','Bug Catcher','host',pick)).body.duplicate,true);
 assert.equal((await stage(true)).status,409);
 assert.equal((await choose('p1','Bug Catcher','guest')).status,409);
 assert.equal((await mod('undo-choice',{playerId:'p0'})).status,200);
 assert.ok((await model('guest')).choices[0].options.includes('Bug Catcher'));
 assert.equal((await choose('p0','Bug Catcher')).status,200);
 assert.equal((await choose('p1','','guest')).status,200);
 assert.equal((await choose('p3','Gambler')).status,200);
 const save=async mutate=>{
  const view=(await request(api+'/state',null,'host','GET')).body;
  mutate(view.state);
  return request(api+'/state',{state:view.state,expectedVersion:read(id).version},'host','PUT');
 };
 const start=state=>{state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action',flowState:'action'};};
 const enter=()=>weighted||carried?send('opening-flow',{command:'pass',gymKey,playerId:'p0'}):save(start);
 assert.match((await enter()).body.error,/Finish Open Enrollment/);
 assert.equal((await choose('p4','')).status,200);
 const original=read(id).state.classStateByPlayerId.p0,started=await enter();
 assert.equal(started.status,200,started.body.error);
 game=read(id);
 assert.equal(game.state.players[0].trainerClass,'Bug Catcher');
 assert.equal(game.state.players[1].trainerClass,'Veteran');
 assert.equal(game.state.players[3].inventory.length,0,'A temporary Gambler has no on-obtain Tokens');
 const moves=state=>require('../server-team-rules').createAccess(state).legalMoveOptionsForPokemon(state.pokemonRecords[0],state.players[0]).map(row=>row.name);
 assert.ok(moves(game.state).includes('Sticky Web'));
 const temporaryId=game.state.players[0].trainerClassInstanceId;
 if(mode==='roulette'){
  const effects=require('../modifier-roulette-effects'),sourceId=game.state.identityCrisis.sourceId;
  const report=effects.preflight(game,'2026-12-10T12:00:00Z');
  assert.equal(report.add.excluded.find(row=>row.modifierId==='open-enrollment').reason,'gym_start_choice_closed');
  assert.ok(report.targets.find(row=>row.instanceId===sourceId).replacement.eligible.some(row=>row.modifierId==='double-major'));
  const enrolled=structuredClone(game.state.identityCrisis);
  const change=effects.apply(game,{removeId:sourceId,addModifierId:'double-major',instanceId:'from-enrollment',classSeed:'replacement'},'now');
  store.write(file,game);
  const delivered=(await request(api+'/state',null,'guest','GET')).body;
  assert.equal(delivered.state.players[0].trainerClassInstanceId,original.instanceId);
  assert.deepEqual(delivered.state.classStateByPlayerId.p0,{...original,pausedGymKeys:[gymKey]});
  assert.equal(delivered.secondaryClassView.byPlayerId.p0.instanceId,undefined);
  assert.equal(delivered.state.players[0].trainerClass,'Sage');
  game=read(id);const assigned=game.state.doubleMajor.byPlayerId;
  assert.ok(Object.values(assigned).every(row=>!game.state.players.some(player=>player.trainerClass===row.className)));
  assigned.p0.counters.spent=1;
  assert.throws(()=>effects.reverse(game,change),/later Class decisions/);delete assigned.p0.counters.spent;
  effects.reverse(game,JSON.parse(JSON.stringify(change)));store.write(file,game);
  assert.deepEqual(read(id).state.identityCrisis,enrolled);assert.ok(moves(read(id).state).includes('Sticky Web'));
 }
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 game=read(id);assert.equal(game.state.players[0].trainerClassInstanceId,temporaryId);
 for(const result of game.state.gymResults)for(const reward of result.momentumRewards||[])reward.status='completed';
 game.gymPayments.payments[0].result=structuredClone(game.state.gymResults.find(result=>result.key===gymKey));
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,game);
 const ended=await save(state=>{
  state.phaseState[gymKey].flowState='endGym';state.log.unshift({id:'enrollment-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 });
 assert.equal(ended.status,200,ended.body.error);assert.ok(!moves(read(id).state).includes('Sticky Web'));
 assert.deepEqual(read(id).state.classStateByPlayerId.p0,{...original,pausedGymKeys:[gymKey]});
 const reversed=await send('undo',{command:'undo',decisionId:'enrollment-end'});
 assert.equal(reversed.status,200,reversed.body.error);assert.equal(read(id).state.players[0].trainerClassInstanceId,temporaryId);
});

for(const mode of ['named','saved','Rule Echo','roulette'])test('M12.2 Classless Gym defers Class grants and owner choices until reversible End Shopping '+mode,async()=>{
 const weighted=mode==='saved',carried=mode==='Rule Echo',roulette=mode==='roulette';
 const id='classless-'+mode.replace(' ','-'),gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const rouletteEffects=require('../modifier-roulette-effects'),now='2026-12-10T12:00:00Z',sourceId='roulette-classless';
 let activation;
 seed(id,5,game=>{
  const state=game.state;state.currentPhase='start';state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
  state.testingTools={freeMode:true};state.interactionEvents=[];state.liveTable={};
  game.members.push({userId:'guest',role:'player'});state.players[1].siteUserId='guest';state.players[2].siteUserId='host';
  state.classStateByPlayerId={};
  const names=['Bug Catcher','Sage','Scientist','Ranger','Breeder'];
  for(const [index,player] of state.players.entries()){
   player.trainerClass=names[index];player.trainerClassInstanceId='original-'+player.id;
   state.classStateByPlayerId[player.id]={className:player.trainerClass,instanceId:player.trainerClassInstanceId,
    classAge:4,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'then'};
  }
  if(weighted)seedRouteSelections(game,['classless-gym']);
  if(carried)seedPreviousEcho(game,'classless-gym');
  if(roulette){
   state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
   activation=rouletteEffects.apply(game,{addModifierId:'classless-gym',instanceId:sourceId},now);
  }
 });
 let seq=0;
 const send=(route,body,user='host')=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},user);
 const stage=reverse=>weighted?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-classless-gym'}):
  send('gym-modifiers',{command:reverse?'undo':'apply',modifierId:'classless-gym',gymKey});
 const suppression=()=>require('../token-control-effects').playerSystemSuppressed(read(id).state,'p0','class');
 if(carried)await startEchoOpening(id,gymKey);
 else if(!roulette){const staged=await stage(false);assert.equal(staged.status,200,staged.body.error);}
 assert.equal(suppression(),true);
 const open=(playerId,className)=>{
  const current=read(id),rebrand=require('../rebrand-acquisition');
  let fixture;
  if(roulette){
   const event={id:'action-class-change-'+playerId,actorPlayerId:playerId,status:'resolved',
    payload:{tokenId:'class-change',targetPlayerId:playerId,consumptionRecordId:'spent-'+playerId}};
   current.state.interactionEvents.push(event);
   (current.refereeDeclarationReceipts||={})[event.id]={identity:JSON.stringify([event.id,event.payload.consumptionRecordId,playerId])};
   fixture=rebrand.open(current,event,now);
  }else fixture=rebrand.openPreGymClass(current,playerId,'free','fixture');
  Object.assign(fixture.session,{status:'review',rolls:[{id:'saved-result',result:className}]});
  store.write(file,fixture.game);return fixture.session.id;
 };
 const lock=(playerId,sessionId,user='host')=>send('rebrand',{command:'lock',playerId,sessionId},user);
 const discarded='earlier-class';
 {
  const earlier=read(id),session={id:discarded,sourceEventId:'earlier-source',targetPlayerId:'p0'};
  require('../class-change').finalize(earlier,'p0','Guitarist',session,{sourceEventId:'earlier-source',phase:roulette?'action':'start',now:'earlier'});
  (earlier.state.classAcquisitions||=[]).push(session);
  (earlier.rebrandOrigins||={})[discarded]={sourceEventId:'earlier-source',targetPlayerId:'p0',controllerPlayerId:'p0'};
  store.write(file,earlier);
 }
 const automatic=open('p0','Gambler');
 let locked=await lock('p0',automatic);assert.equal(locked.status,200,locked.body.error);
 assert.equal(read(id).state.players[0].inventory.length,0);
 if(roulette)assert.throws(()=>rouletteEffects.reverse(read(id),activation),/Undo later Class/);
 else assert.equal((await stage(true)).status,409);
 const correction=read(id).state.log.find(row=>row.type==='rebrand-lock').id;
 const reversed=await send('undo',{command:'undo',decisionId:correction});assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.classAcquisitions.find(row=>row.id===discarded).deferredAcquisition.status,'pending');
 assert.ok(!read(id).state.classAcquisitions.find(row=>row.id===automatic).deferredAcquisition);
 locked=await lock('p0',automatic);assert.equal(locked.status,200,locked.body.error);
 const choice=open('p1','Youngster');
 locked=await lock('p1',choice,'guest');assert.equal(locked.status,200,locked.body.error);
 const research=open('p2','Professor');
 locked=await lock('p2',research);assert.equal(locked.status,200,locked.body.error);
 const pending=read(id);assert.equal(pending.state.classAcquisitions.find(row=>row.id===discarded).deferredAcquisition.status,'cancelled');
 assert.ok(pending.state.classAcquisitions.filter(row=>row.id!==discarded).every(session=>session.deferredAcquisition?.status==='pending'));
 assert.ok(!require('../rebrand-save-guard').pending(pending));
 const options=(user)=>request(api+'/rebrand',null,user,'GET');
 assert.deepEqual((await options('guest')).body.choices,[]);
 const pick=speciesId=>send('rebrand',{command:'choose-partner',sessionId:choice,playerId:'p1',speciesId},'guest');
 assert.equal((await pick('pikachu')).status,409);
 if(roulette){
  const before=structuredClone(pending),report=rouletteEffects.preflight(pending,now);
  assert.deepEqual(pending,before);
  assert.ok(report.add.excluded.some(row=>row.modifierId==='restricted-list'));
  const replacements=report.targets.find(row=>row.instanceId===sourceId).replacement;
  assert.ok(replacements.eligible.some(row=>row.modifierId==='restricted-list'),'deferred Professor starters supply opposing targets');
  assert.ok(replacements.excluded.some(row=>row.modifierId==='identity-crisis'&&row.reason==='pending_primary_class_choice'));
  assert.throws(()=>rouletteEffects.apply(pending,{removeId:sourceId,addModifierId:'identity-crisis',instanceId:'pending-identity',classSeed:'fixture'},now),/pending Class reward choice/);
  assert.deepEqual(pending,before);
  const broken=structuredClone(pending);delete broken.rebrandOrigins[research];
  assert.equal(rouletteEffects.preflight(broken,now).targets.find(row=>row.instanceId===sourceId).reason,'unresolved_deferred_class_acquisition');
  const changed=structuredClone(pending);
  const change=rouletteEffects.apply(changed,{removeId:sourceId,addModifierId:'restricted-list',instanceId:'released-list'},now);
  const startersFromChange=changed.state.pokemonRecords.map(row=>[row.id,row.name]);
  const tokensFromChange=changed.state.players[0].inventory.map(row=>row.id);
  rouletteEffects.reverse(changed,JSON.parse(JSON.stringify(change)));
  assert.deepEqual(changed.state.classAcquisitions,pending.state.classAcquisitions);
  const staged=read(id),patch=rouletteEffects.apply(staged,{removeId:sourceId},now);
  assert.deepEqual(staged.state.pokemonRecords.map(row=>[row.id,row.name]),startersFromChange);
  assert.deepEqual(staged.state.players[0].inventory.map(row=>row.id),tokensFromChange);
  assert.equal(staged.state.players[0].inventory.filter(row=>row.sourceType==='class-acquisition').length,5);
  const resumed=staged.state.classAcquisitions.find(row=>row.id===choice);
  assert.equal(resumed.phase,'action');assert.equal(resumed.status,'awaiting-on-obtain');
  const released=structuredClone(staged);released.state.players[0].inventory.pop();
  assert.throws(()=>rouletteEffects.reverse(released,patch),/Undo later Class acquisitions or reward uses/);
  store.write(file,staged);
  const partner=(await options('guest')).body.choices.find(row=>row.kind==='partner-pokemon').options[0];
  const taken=await pick(partner.id);assert.equal(taken.status,200,taken.body.error);
  const afterPick=read(id);
  assert.throws(()=>rouletteEffects.reverse(afterPick,patch),/Undo later Class/);
  const pickedDecision=afterPick.state.log.find(row=>row.type==='rebrand-choose-partner').id;
  const undone=await send('undo',{command:'undo',decisionId:pickedDecision});assert.equal(undone.status,200,undone.body.error);
  const corrected=read(id);
  rouletteEffects.reverse(corrected,JSON.parse(JSON.stringify(patch)));
  assert.deepEqual(corrected.state.players,pending.state.players);
  assert.deepEqual(corrected.state.classAcquisitions,pending.state.classAcquisitions);
  store.write(file,corrected);
 }
 let game=read(id);if(weighted||carried)game.openingFlowLedger.stage='complete';
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(suppression(),true);
 game=read(id);game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 for(const result of game.state.gymResults)for(const reward of result.momentumRewards||[])reward.status='completed';
 game.gymPayments.payments[0].result=structuredClone(game.state.gymResults.find(result=>result.key===gymKey));store.write(file,game);
 const end=async decisionId=>{
  const view=(await request(api+'/state',null,'host','GET')).body;
  view.state.phaseState[gymKey].flowState='endGym';view.state.log.unshift({id:decisionId,type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
  return request(api+'/state',{state:view.state,expectedVersion:read(id).version},'host','PUT');
 };
 let ended=await end('classless-end-one');assert.equal(ended.status,200,ended.body.error);assert.equal(suppression(),false);
 const tokens=()=>read(id).state.players[0].inventory.filter(item=>item.sourceType==='class-acquisition');
 assert.equal(tokens().length,5);
 const starters=()=>read(id).state.pokemonRecords.filter(row=>row.trainerId==='p2').map(row=>[row.id,row.name]);
 const originalStarters=starters();assert.equal(originalStarters.length,3);
 assert.deepEqual((await options('host')).body.choices,[]);
 const choices=(await options('guest')).body.choices;assert.equal(choices[0].kind,'partner-pokemon');
 const speciesId=choices[0].options[0].id;
 const taken=await pick(speciesId);assert.equal(taken.status,200,taken.body.error);
 assert.equal((await send('undo',{command:'undo',decisionId:'classless-end-one'})).status,409);
 const choiceDecision=read(id).state.log.find(row=>row.type==='rebrand-choose-partner').id;
 const undoChoice=await send('undo',{command:'undo',decisionId:choiceDecision});assert.equal(undoChoice.status,200,undoChoice.body.error);
 const undoEnd=await send('undo',{command:'undo',decisionId:'classless-end-one'});assert.equal(undoEnd.status,200,undoEnd.body.error);
 assert.equal(tokens().length,0);assert.equal(suppression(),true);assert.deepEqual((await options('guest')).body.choices,[]);
 assert.deepEqual(starters(),[]);
 ended=await end('classless-end-two');assert.equal(ended.status,200,ended.body.error);assert.equal(tokens().length,5);
 assert.deepEqual(starters(),originalStarters);
 const command={command:'choose-partner',sessionId:choice,playerId:'p1',speciesId,requestId:'stable-partner'};
 assert.equal((await send('rebrand',command,'guest')).status,200);
 assert.equal((await send('rebrand',command,'guest')).body.duplicate,true);
 assert.equal(read(id).state.pokemonRecords.filter(row=>row.trainerId==='p1').length,1);
});

for(const mode of ['named','saved','echo','roulette'])test('M12.1 Identity Crisis preserves original Classes through temporary assignment, expiry and correction '+mode,async t=>{
 const crisis=require('../modifier-identity-crisis'),stage=crisis.stage;
 // Exercise source replay with repeatable Class assignments and their corresponding payout evidence.
 t.mock.method(crisis,'stage',(instance,prior)=>stage(instance,prior?.identityCrisisSeed?prior:{identityCrisisSeed:'prior-class-seed'}));
 const weighted=mode==='saved',carried=mode==='echo',roulette=mode==='roulette',gym=carried?5:3;
 const id='identity-crisis-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const names=['Sage','Veteran','Painter','Rich Kid','Scientist'];
 seed(id,gym,game=>{
  const state=game.state;state.currentPhase='start';state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};state.testingTools={freeMode:true};
  game.members.push({userId:'guest',role:'player'});state.players[1].siteUserId='guest';
  state.classWindow={gymKey,status:'complete'};game.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  state.classStateByPlayerId={};
  for(const [index,player] of state.players.entries()){
   player.trainerClass=names[index];player.trainerClassInstanceId='original-'+player.id;
   state.classStateByPlayerId[player.id]={instanceId:player.trainerClassInstanceId,className:player.trainerClass,classAge:index===2?1:2,lifetimeGyms:9,
    obtainedAt:'2026-11-01',obtainedSeries:'Kanto',obtainedGym:index===2?gym-1:gym-2,obtainedPhase:'start',retainedCounter:20+index,
    ...(index===3?{premiumSelectionCharges:2}:{})};
  }
  const painter=state.classStateByPlayerId.p2;painter.classLock={status:'active',source:'artists-toolkit',classInstanceId:painter.instanceId,obtainedSeries:'Kanto',obtainedGym:gym-1,durationGyms:2};
  state.gymResults=[{key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:'old',placements:state.players.map(player=>({playerId:player.id,wins:0}))}];
  if(carried){
   seedPreviousEcho(game,'identity-crisis');
   Object.assign(state.gymResults[0],{series:'Kanto',gym:gym-1});state.gymResults[0].placements.forEach(row=>row.wins=0);
   game.modifierEffectLedger={instances:[{id:'original',modifierId:'identity-crisis',gymKey:'Kanto:G4',status:'expired',identityCrisisSeed:'prior-class-seed'}],receipts:[],events:[]};
  }
  if(weighted){
   seedRouteSelections(game,['identity-crisis']);
   state.testingTools.freeMode=true;
  }
 });
 let sequence=0;
 const command=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++sequence),expectedVersion:read(id).version,...body});
 const source=(reverse,requestId,user='host')=>request(api+'/'+(weighted?'opening-flow':'gym-modifiers'),{
  requestId,expectedVersion:read(id).version,...(weighted?{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-identity-crisis'}:
  {command:reverse?'undo':'apply',modifierId:'identity-crisis',gymKey})
 },user);
 assert.equal((await source(false,'guest-attempt','guest')).status,403);
 let originalSeed;
 if(carried){
  await startEchoOpening(id,gymKey);
  const game=read(id),row=game.state.modifierInstances[0];assert.equal(row.identityCrisisSeed,undefined);
  assert.equal(game.modifierEffectLedger.instances.find(r=>r.id===row.id).identityCrisisSeed,'prior-class-seed');
 }else if(!roulette)for(const reverse of [false,true,false]){
  const requestId='opening-'+(++sequence),result=await source(reverse,requestId);assert.equal(result.status,200,result.body.error);
  const version=read(id).version;assert.equal((await source(reverse,requestId)).body.duplicate,true);assert.equal(read(id).version,version);
  const seed=read(id).modifierEffectLedger.instances.find(row=>row.modifierId==='identity-crisis').identityCrisisSeed;
  originalSeed??=seed;assert.equal(seed,originalSeed);
 }
 let game=read(id);
 if(carried){
  Object.assign(game.openingFlowLedger,{stage:'pre-gym',order:['p0'],cursor:0});
  game.state.players[0].siteUserId='host';
 }else if(weighted){
  game.openingFlowLedger.stage='complete';
  if(game.state.openingFlow)game.state.openingFlow.stage='complete';
 }
 store.write(file,game);
 const original=structuredClone(game.state.classStateByPlayerId),originalRoster=structuredClone(game.state.pokemonRecords);
 const save=state=>request(api+'/state',{state,expectedVersion:read(id).version},'host','PUT');
 const start=structuredClone(game.state);start.currentPhase='action';start.phaseState[gymKey]={currentPhase:'action',flowState:'action'};
 if(roulette){
  game.state=start;
  const effects=require('../modifier-roulette-effects'),now='2026-12-10T12:00:00Z';
  const mutation={addModifierId:'identity-crisis',instanceId:'roulette-crisis',classSeed:'identity-draw'};
  const added=effects.apply(game,mutation,now);
  const saved=structuredClone(game.state.identityCrisis);
  const namesAfter=game.state.players.map(player=>player.trainerClass);
  assert.ok(namesAfter.every((name,index)=>index===2||!names.includes(name)));
  const removed=effects.apply(game,{removeId:mutation.instanceId},now);
  assert.deepEqual(game.state.players.map(player=>player.trainerClass),names);
  effects.reverse(game,JSON.parse(JSON.stringify(removed)));
  assert.deepEqual(game.state.identityCrisis,saved);
  effects.reverse(game,JSON.parse(JSON.stringify(added)));
  assert.deepEqual(game.state.classStateByPlayerId,original);
  effects.apply(game,mutation,now);
  assert.deepEqual(game.state.players.map(player=>player.trainerClass),namesAfter);
  store.write(file,game);
 }else {
  const started=carried?await request(api+'/opening-flow',{command:'pass',playerId:'p0',gymKey,requestId:'enter-crisis',expectedVersion:game.version}):await save(start);
  assert.equal(started.status,200,started.body.error);
 }
 game=read(id);const temporary=game.state.players.map(player=>player.trainerClass);
 assert.equal(new Set(temporary).size,5);assert.equal(temporary[2],names[2]);
 assert.ok(temporary.every((name,index)=>index===2||names[index]!==name));
 for(const [playerId,record] of Object.entries(game.state.identityCrisis.originals))assert.deepEqual(record.owned,original[playerId]);
 assert.deepEqual(game.state.pokemonRecords,originalRoster);assert.deepEqual(game.state.classAcquisitions||[],[]);assert.deepEqual(game.state.classChangeRecords||[],[]);
 const visible=(await request(api+'/state',null,'host','GET')).body.state;
 assert.equal(visible.identityCrisis,undefined);assert.equal(visible.classStateByPlayerId.p0.temporaryModifierId,game.state.identityCrisis.sourceId);
 const forged=structuredClone(visible);forged.players[0].trainerClass=names[0];
 assert.equal((await save(forged)).status,409);
 await finishTemporaryClassBattles(id,game,gymKey);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).modifierEffectLedger.instances.find(row=>row.modifierId==='identity-crisis'&&row.gymKey===gymKey).status,'active');
 game=read(id);game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 // Isolate End Shopping from the separate post-payout rewards in this fixture.
 for(const result of game.state.gymResults)for(const reward of result.momentumRewards||[])reward.status='completed';
 game.gymPayments.payments[0].result=structuredClone(game.state.gymResults.find(result=>result.key===gymKey));
 store.write(file,game);
 const ending=(await request(api+'/state',null,'host','GET')).body.state;ending.phaseState[gymKey].flowState='endGym';
 ending.log.unshift({id:'restore-temp-classes',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const ended=await save(ending);assert.equal(ended.status,200,ended.body.error);
 assert.equal(ended.body.tokenLifecycle.identityCrisis,undefined);
 const restored=read(id);assert.deepEqual(restored.state.players.map(player=>player.trainerClass),names);
 assert.deepEqual(restored.state.classStateByPlayerId.p0,{...original.p0,pausedGymKeys:[gymKey]});
 assert.deepEqual(restored.state.classStateByPlayerId.p3,{...original.p3,pausedGymKeys:[gymKey]});
 assert.equal(require('../class-lifecycle').inspect({...restored.state,gym:gym+1},'p0').ageAtGymStart,3);
 const reversed=await command('undo',{command:'undo',decisionId:'restore-temp-classes'});assert.equal(reversed.status,200,reversed.body.error);
 assert.deepEqual(read(id).state.players.map(player=>player.trainerClass),temporary);
});

test('M10.12 restores the canonical Move name for a saved offer with different punctuation',()=>{
 const game=require('./format-team-test-fixture').fixture(),gymKey='Kanto:G2',modifierId='move-draft';
 game.state.lingeringStatuses=[];
 game.state.modifierInstances=[{id:'move-offer',modifierId,gymKey,status:'active'}];
 game.battleDraftLedger={'move-offer':{offers:{a:["Land's Wrath"]},receipts:[]}};
 const drafts=require('../modifier-battle-drafts'),rules=require('../server-team-rules');
 assert.deepEqual(drafts.project(game,'a').offers[0].choices,['Land’s Wrath']);
 const assigned=drafts.execute(game,'a',{command:'choose',modifierId,gymKey,playerId:'a',pokemonId:'a0',optionId:'Land’s Wrath',requestId:'pick',expectedVersion:game.version},'2026-12-04T00:00:00Z');
 assert.equal(assigned.ok,true,assigned.reason);
 assert.equal(rules.validateTeam(assigned.game.state,'a',{slots:[{pokemonRecordId:'a0',assignedBadgePoints:2,moves:['Land’s Wrath']}]}).valid,true);
});

for(const saved of [false,true])test('M10.11 Ability Draft and M10.12 Move Draft grant private, exact temporary access through Team Lock and payout '+(saved?'saved':'named'),async()=>{
 const id='battle-drafts-'+saved,gymKey='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const sources=['ability-draft','move-draft'],teamRules=require('../server-team-rules');
 seed(id,2,game=>{
  game.members.push({userId:'guest',role:'player'});game.state.currentPhase='start';game.state.phaseState[gymKey]={currentPhase:'start'};
  game.state.testingTools={freeMode:true};
  game.state.players[1].siteUserId='guest';
  if(saved)seedRouteSelections(game,sources);
  for(const player of game.state.players.slice(0,2)){
   player.badgePoints=20;
   game.state.pokemonRecords.push(...[0,1].map(n=>({id:`${player.id}-draft-${n}`,name:'Pikachu',trainerId:player.id,status:'Active',rosterType:'Active'})));
  }
 });
 let seq=0;
 const send=(route,body,actor='host')=>request(api+'/'+route,{gymKey,requestId:`${id}-${++seq}`,expectedVersion:read(id).version,...body},actor);
 const change=(modifierId,reverse=false)=>saved?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-'+modifierId}):
  send('gym-modifiers',{command:reverse?'undo':'apply',modifierId});
 for(const modifierId of sources)for(const reverse of [false,true,false]){
   const result=await change(modifierId,reverse);assert.equal(result.status,200,result.body.error);
 }
 const cmd=(modifierId,command,body={},actor='host')=>send('gym-modifiers',{modifierId,command,playerId:'p0',...body},actor);
 const view=actor=>request(api+'/state',null,actor,'GET').then(result=>result.body);
 assert.equal((await cmd('ability-draft','draw')).status,409);
 let game=read(id);const originalResults=structuredClone(game.state.battleRecords),originalRoster=structuredClone(game.state.pokemonRecords);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 game.state.battleRecords=[];store.write(file,game);
 assert.equal((await cmd('ability-draft','draw',{},'guest')).status,403);
 const choices={};
 for(const [index,modifierId] of sources.entries()){
  const input={requestId:'draw-'+modifierId},draw=await cmd(modifierId,'draw',input);
  assert.equal(draw.status,200,draw.body.error);
  const retry=await cmd(modifierId,'draw',{...input,expectedVersion:1});assert.equal(retry.body.duplicate,true);
  const owns=await view('host'),others=await view('guest');
  const offer=owns.privateGameplay.battleDrafts.offers.find(row=>row.modifierId===modifierId&&row.playerId==='p0');
  assert.equal(new Set(offer.choices).size,5);
  assert.equal(others.battleDraftLedger,undefined);assert.equal(others.state.gymBattleDraftAssignments,undefined);
  assert.ok(others.privateGameplay.battleDrafts.offers.every(row=>row.playerId==='p1'&&row.choices.length===0));
  const pokemonId=`p0-draft-${index}`,target=offer.targets.find(row=>row.pokemonId===pokemonId);
  const state=read(id).state,pokemon=state.pokemonRecords.find(row=>row.id===pokemonId),access=teamRules.createAccess(state);
  const normally=index?access.legalMoveOptionsForPokemon(pokemon,state.players[0]).map(row=>row.name):access.teambuilderAbilityOptionsForPokemon(pokemon);
  const optionId=target.options.find(name=>!normally.includes(name));assert.ok(optionId);
  assert.equal((await cmd(modifierId,'choose',{optionId:'__wrong__',pokemonId})).status,409);
  assert.equal((await cmd(modifierId,'choose',{optionId,pokemonId:'p1-draft-0'})).status,409);
  assert.equal((await cmd(modifierId,'choose',{optionId,pokemonId})).status,200);
  assert.equal((await cmd(modifierId,'undo-choice')).status,200);
  assert.deepEqual((await view('host')).privateGameplay.battleDrafts.offers.find(row=>row.modifierId===modifierId&&row.playerId==='p0').choices,offer.choices);
  assert.equal((await cmd(modifierId,'choose',{optionId,pokemonId})).status,200);
  choices[modifierId]=optionId;
 }
 const current=await view('host');
 const forged={...current.state,gymBattleDraftAssignments:[]};
 assert.match((await request(api+'/state',{state:forged,expectedVersion:read(id).version},'host','PUT')).body.error,/draft command/);
 assert.equal(current.privateGameplay.battleDrafts.assignments.length,2);
 assert.deepEqual((await view('guest')).privateGameplay.battleDrafts.assignments,[]);
 game=read(id);
 assert.deepEqual(game.state.pokemonRecords,originalRoster);
 const draft={id:'host-draft',playerId:'p0',series:'Kanto',gym:2,slots:[
  {pokemonRecordId:'p0-draft-0',assignedBadgePoints:2,ability:choices['ability-draft'],moves:['Thunder Shock']},
  {pokemonRecordId:'p0-draft-1',assignedBadgePoints:2,ability:'Static',moves:[choices['move-draft']]}]};
 const wrong=structuredClone(draft);[wrong.slots[0].pokemonRecordId,wrong.slots[1].pokemonRecordId]=['p0-draft-1','p0-draft-0'];
 assert.equal(teamRules.validateTeam(game.state,'p0',wrong).valid,false);
 const embargoed=structuredClone(game.state);embargoed.modifierInstances.push(...['move-embargo','ability-embargo'].map(modifierId=>({id:modifierId,modifierId,gymKey,status:'active'})));
 assert.equal(teamRules.validateTeam(embargoed,'p0',draft).valid,false);
 prepareOtherTrainers(game.state);
 game=chooseOtherDrafts(game,gymKey,sources);
 store.write(file,game);
 const stored=await send('player-drafts',{command:'save-draft',playerId:'p0',draft});assert.equal(stored.status,200,stored.body.error);
 const lock=await send('player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:draft.id});assert.equal(lock.status,200,lock.body.error);
 await confirmOtherTrainers(id,gymKey);
 assert.equal((await cmd('ability-draft','undo-choice')).status,409);
 game=read(id);
 assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.ability,choices['ability-draft']);
 assert.deepEqual(game.state.battleTeams[gymKey].p0.lockedSlots[1].setSnapshot.moves,[choices['move-draft']]);
 game.state.battleRecords=originalResults;game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual((await view('host')).privateGameplay.battleDrafts.assignments,[]);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual((await view('host')).privateGameplay.battleDrafts.assignments,current.privateGameplay.battleDrafts.assignments);
});

for(const mode of ['named','saved','Rule Echo','Roulette'])test('M10.8 Short Match keeps distinct private battle fours and corrects payout '+mode,async()=>{
 const carried=mode==='Rule Echo',weighted=mode==='saved',gym=carried?5:2;
 const id='short-match-'+mode.replace(' ','-'),gymId='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const ids=playerId=>Array.from({length:6},(_,i)=>`${playerId}-short-${i}`);
 const user=playerId=>playerId==='p4'?'guest':'host';
 seed(id,gym,game=>{
  const state=game.state;game.members.push({userId:'guest',role:'player'});
  state.currentPhase='start';state.phaseState[gymId]={currentPhase:'start'};state.testingTools={freeMode:true};
  if(carried)seedPreviousEcho(game,'short-match');
  if(weighted)seedRouteSelections(game,['short-match','open-leads']);
  state.teambuilder={buildsByPlayerId:{},activeBuildByPlayerId:{}};
  for(const player of state.players){
   player.siteUserId=user(player.id);player.badgePoints=40;
   state.pokemonRecords.push(...ids(player.id).map(pokemonId=>({id:pokemonId,trainerId:player.id,name:'Pikachu',status:'Active',rosterType:'Active'})));
   const draft={id:'draft-'+player.id,playerId:player.id,series:'Kanto',gym,slots:ids(player.id).map(pokemonRecordId=>({pokemonRecordId,assignedBadgePoints:2,ability:'Static',moves:['Thunderbolt']}))};
   state.teambuilder.buildsByPlayerId[player.id]=[draft];state.teambuilder.activeBuildByPlayerId[player.id]=draft.id;
  }
 });
 let sequence=0;
 const send=(route,body,actor='host')=>request(api+'/'+route,{gymId,requestId:`${id}-${++sequence}`,expectedVersion:read(id).version,...body},actor);
 const modifier=(modifierId,reverse=false)=>weighted?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-'+modifierId}):
  send('gym-modifiers',{command:reverse?'undo':'apply',modifierId,gymKey:gymId});
 if(carried)await startEchoOpening(id,gymId);
 else if(mode!=='Roulette')for(const reverse of [false,true,false]){const applied=await modifier('short-match',reverse);assert.equal(applied.status,200,applied.body.error);}
 if(weighted)assert.equal((await modifier('open-leads')).status,200);
 else assert.equal((await modifier('hidden-information')).status,200);
 let game=read(id),state=game.state;
 if(mode==='Roulette')applyRoulettePartyClause(game,gymId,'short-match');
 const results=structuredClone(state.battleRecords);
 state.currentPhase='battle';state.phaseState[gymId]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 state.battleRecords=[];state.battleSchedules={[gymId]:{generatedBattles:results.map(({id,player1Id,player2Id})=>({id,player1Id,player2Id,status:'Not Started'}))}};
 const slots=state.teambuilder.buildsByPlayerId.p0[0].slots,last=slots.pop();store.write(file,game);
 const shortParty=await send('player-teams',{command:'submit-team',playerId:'p0',buildId:'draft-p0'});
 assert.match(shortParty.body.error,/exactly 6 Pokémon/);slots.push(last);store.write(file,game);
 for(const {id:playerId} of state.players){const lock=await send('player-teams',{command:'submit-team',playerId,buildId:'draft-'+playerId},user(playerId));assert.equal(lock.status,200,lock.body.error);}
 const prepare=(command,body={},actor='host')=>send('battle-preparation',{command,...body},actor);
 const choose=(battleId,playerId,pokemonIds,actor=user(playerId),extra={})=>send('player-teams',{command:'choose-short-lineup',battleId,playerId,pokemonIds,...extra},actor);
 assert.equal((await prepare('open-short-match')).status,409);
 assert.equal((await prepare('reveal-preview')).status,200);
 if(weighted){
  assert.match((await prepare('open-short-match')).body.error,/Gym leads/);
  assert.equal((await prepare('open-lead-selection')).status,200);
  for(const {id:playerId} of state.players)assert.equal((await send('player-teams',{command:'choose-open-lead',playerId,pokemonId:ids(playerId)[5]},user(playerId))).status,200);
 }
 assert.equal((await prepare('open-short-match',{},'guest')).status,403);
 assert.equal((await prepare('open-short-match')).status,200);
 const guest=()=>request(api+'/state',null,'guest','GET').then(result=>result.body);
 const lineup=(playerId,index)=>{const pool=ids(playerId);return [pool[index%2],pool[2],pool[3],pool[5]];};
 const first=results[0];
 assert.equal((await choose(first.id,'p0',lineup('p0',0),'guest')).status,403);
 assert.equal((await choose(first.id,'p4',lineup('p4',0))).status,409);
 assert.equal((await choose(first.id,'p0',Array(4).fill(ids('p0')[0]))).status,409);
 if(weighted)assert.match((await choose(first.id,'p0',ids('p0').slice(0,4))).body.error,/Gym lead/);
 const initial=await choose(first.id,'p0',lineup('p0',0),'host',{requestId:'short-retry'});
 assert.equal(initial.status,200,initial.body.error);
 assert.equal((await choose(first.id,'p0',lineup('p0',0),'host',{requestId:'short-retry',expectedVersion:1})).body.duplicate,true);
 const hidden=await guest();assert.equal(hidden.shortMatchLedger,undefined);
 assert.deepEqual(hidden.privateGameplay.shortMatch.battles[0].trainers[0],{playerId:'p0',ready:true});
 assert.deepEqual(hidden.privateGameplay.shortMatch.startedLineups,{});
 assert.match((await prepare('start-battle',{battleId:first.id})).body.error,/Both Trainers/);
 for(const [index,battle] of results.entries()){
  for(const playerId of [battle.player1Id,battle.player2Id]){
   const picked=await choose(battle.id,playerId,lineup(playerId,index));assert.equal(picked.status,200,picked.body.error);
  }
  const started=await prepare('start-battle',{battleId:battle.id});assert.equal(started.status,200,started.body.error);
  if(!weighted&&index===0){
   const viewed=(await guest()).state.battleTeams[gymId];
   assert.deepEqual(viewed.p0.lockedSlots.map(slot=>slot.pokemonRecordId),lineup('p0',0));
   assert.deepEqual(viewed.p2.lockedSlots,[]);
  }
 }
 assert.equal((await choose(first.id,'p0',lineup('p0',1))).status,409);
 const visible=(await guest()).privateGameplay.shortMatch.startedLineups;
 assert.notDeepEqual(visible[results[0].id].p0,visible[results[1].id].p0);
 if(weighted)assert.equal(visible[first.id].p0[0],ids('p0')[5]);
 game=read(id);state=game.state;
 assert.ok(Object.values(state.battleTeams[gymId]).every(team=>team.lockedSlots.length===6));
 const reports=results.map(result=>({...result,scheduledBattleId:result.id,
  player1Pokemon:visible[result.id][result.player1Id].map(pokemonId=>({pokemonId})),
  player2Pokemon:visible[result.id][result.player2Id].map(pokemonId=>({pokemonId}))}));
 const forged=structuredClone(state);forged.battleRecords=[{...reports[0],player1Pokemon:ids('p0').map(pokemonId=>({pokemonId}))}];
 assert.match(require('../gameplay-visibility').snapshotRevealConflict(game,forged),/Report only/);
 state.battleRecords=reports;state.currentPhase='battle-results';state.phaseState[gymId].currentPhase='battle-results';state.phaseState[gymId].flowState='gymPayout';
 const parties=require('../completed-battle-targets').completionCandidate(game,'Kanto',gym);
 assert.equal(parties.ok,true,parties.reason);assert.ok(parties.partyByPlayer.every(row=>row.pokemonIds.length===6));
 const saved=structuredClone(game.shortMatchLedger);store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.modifierInstances.find(row=>row.modifierId==='short-match').status,'expired');
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.modifierInstances.find(row=>row.modifierId==='short-match').status,'active');assert.deepEqual(read(id).shortMatchLedger,saved);
});

for(const mode of ['named','saved','Rule Echo','roulette'])test('M10.7 Open Leads privately chooses final Party leads, starts matchups and corrects payout '+mode,async()=>{
 const carried=mode==='Rule Echo',weighted=mode==='saved',roulette=mode==='roulette',gym=carried?5:2;
 const id='open-leads-'+mode.replace(' ','-'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const ids=p=>Array.from({length:6},(_,i)=>p+'-lead-'+i);
 seed(id,gym,g=>{
  g.members.push({userId:'guest',role:'player'});g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
  if(carried)seedPreviousEcho(g,'open-leads');
  if(weighted)seedRouteSelections(g,['open-leads']);
  g.state.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
  for(const p of g.state.players){p.siteUserId=p.id==='p4'?'guest':'host';p.badgePoints=40;
   g.state.pokemonRecords.push(...ids(p.id).map(id=>({id,trainerId:p.id,name:'Pikachu',status:'Active',rosterType:'Active'})));
   const b={id:'draft-'+p.id,playerId:p.id,series:'Kanto',gym,slots:ids(p.id).map(pokemonRecordId=>({pokemonRecordId,assignedBadgePoints:2,moves:['Thunderbolt'],ability:'Static'}))};
   g.state.teambuilder.buildsByPlayerId[p.id]=[b];g.state.teambuilder.activeBuildByPlayerId[p.id]=b.id;
  }
 });
 let seq=0;
 const send=(route,body,user='host')=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},user);
 if(carried)await startEchoOpening(id,gymKey);
 else if(roulette){
  const game=read(id);
  applyRoulettePartyClause(game,gymKey,'open-leads');
  store.write(path.join(root,'games',id+'.json'),game);
 }
 else for(const reverse of [false,true,false]){const r=weighted?await send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-open-leads'}):await send('gym-modifiers',{command:reverse?'undo':'apply',modifierId:'open-leads',gymKey});assert.equal(r.status,200,r.body.error);}
 let game=read(id);const results=structuredClone(game.state.battleRecords);game.state.battleRecords=[];
 game.state.battleSchedules={[gymKey]:{generatedBattles:results.map(b=>({id:b.id,player1Id:b.player1Id,player2Id:b.player2Id,status:'Not Started'}))}};
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};store.write(file,game);
 for(const p of game.state.players){const r=await send('player-teams',{command:'submit-team',gymId:gymKey,playerId:p.id,buildId:'draft-'+p.id},p.siteUserId);assert.equal(r.status,200,r.body.error);}
 assert.equal((await send('battle-preparation',{command:'open-lead-selection',gymId:gymKey})).status,409);
 assert.equal((await send('battle-preparation',{command:'reveal-preview',gymId:gymKey})).status,200);
 assert.equal(require('../referee-control-timing')(read(id).state,'parting-shot').open,true);
 assert.equal((await send('battle-preparation',{command:'start-battle',gymId:gymKey,battleId:results[0].id})).status,409);
 assert.equal((await send('battle-preparation',{command:'open-lead-selection',gymId:gymKey},'guest')).status,403);
 const opened=await send('battle-preparation',{command:'open-lead-selection',gymId:gymKey});assert.equal(opened.status,200,opened.body.error);
 for(const p of game.state.players){
  const r=await send('player-teams',{command:'choose-open-lead',gymId:gymKey,playerId:p.id,pokemonId:ids(p.id)[5]},p.siteUserId);assert.equal(r.status,200,r.body.error);
  if(p.id==='p0'){const view=(await request(api+'/state',null,'guest','GET')).body;assert.equal(view.openLeadLedger,undefined);assert.deepEqual(view.privateGameplay.openLeads.leads,[]);assert.equal(view.privateGameplay.openLeads.trainers[0].selected,undefined);}
 }
 const view=(await request(api+'/state',null,'guest','GET')).body;assert.equal(view.privateGameplay.openLeads.leads.length,5);
 assert.equal(require('../referee-control-timing')(read(id).state,'parting-shot').open,false);
 const publicView=() => request(api+'/player-view',null,'guest','GET').then(response=>response.body.public.gymLeads);
 const revealed=await publicView();assert.deepEqual(revealed,game.state.players.map(p=>({playerId:p.id,species:'Pikachu'})));
 for(const {id:battleId} of results.slice(0,2)){
  const started=await send('battle-preparation',{command:'start-battle',gymId:gymKey,battleId});assert.equal(started.status,200,started.body.error);
  assert.equal((await request(api+'/state',null,'guest','GET')).body.privateGameplay.openLeads.startedLineups[battleId].p0[0],ids('p0')[5]);
 }
 game=read(id);const receipt=game.battlePreparationReceipts.find(r=>r.battleId===results[0].id);
 assert.equal(receipt.lineups.p0[0],ids('p0')[5]);assert.equal(receipt.lineups.p1[0],ids('p1')[5]);
 const saved=structuredClone(game.openLeadLedger);
 const forged=structuredClone(game.state);forged.battleRecords=[{...results[0],scheduledBattleId:results[0].id,
  player1Pokemon:ids('p0').map(pokemonId=>({pokemonId})),player2Pokemon:receipt.lineups.p1.map(pokemonId=>({pokemonId}))}];
 assert.match(require('../gameplay-visibility').snapshotRevealConflict(game,forged),/lead first/);
 game.state.battleRecords=results.map(b=>({...b,player1Pokemon:ids(b.player1Id).map(pokemonId=>({pokemonId})),player2Pokemon:ids(b.player2Id).map(pokemonId=>({pokemonId}))}));
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey].currentPhase='battle-results';game.state.phaseState[gymKey].flowState='gymPayout';store.write(file,game);
 assert.equal((await pay(id)).status,200);assert.equal(await publicView(),null);
 assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).openLeadLedger,saved);assert.deepEqual(await publicView(),revealed);
});

for(const mode of ['named','saved','roulette'])test('M11.1 manual Torment uses authoritative setup, expiry and payout correction '+mode,async()=>{
 const weighted=mode==='saved',roulette=mode==='roulette';
 const id='manual-torment-'+mode,gymKey='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,2,g=>{g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
  g.members.push({userId:'guest',role:'player'});if(weighted)seedRouteSelections(g,['torment']);});
 let seq=0;
 const body=reverse=>({command:weighted?(reverse?'undo-selected-modifier':'resolve-selected-modifier'):(reverse?'undo':'apply'),
  ...(weighted?{instanceId:'selected-torment'}:{modifierId:'torment',gymKey}),requestId:id+'-'+(++seq),expectedVersion:read(id).version});
 const endpoint=api+'/'+(weighted?'opening-flow':'gym-modifiers');
 if(!roulette)assert.equal((await request(endpoint,body(false),'guest')).status,403);
 const forged=structuredClone(read(id).state);
 (forged.modifierInstances||=[]).push({id:'forged-torment',modifierId:'torment',gymKey,status:'active'});
 assert.match((await request(api+'/state',{state:forged,expectedVersion:read(id).version},'host','PUT')).body.error,/Modifier setup requires server commands/);
 if(roulette){
  const game=read(id);
  applyRoulettePartyClause(game,gymKey,'torment');store.write(file,game);
 }else for(const reverse of [false,true,false]){const c=body(reverse),r=await request(endpoint,c);assert.equal(r.status,200,r.body.error);
  assert.equal(Boolean(require('../team-rule-context').gymPartyModifier(read(id).state,'torment')),!reverse);
  assert.equal((await request(endpoint,c)).body.duplicate,true);}
 const view=()=>request(api+'/state',null,'guest','GET').then(result=>result.body.state);
 assert.ok(require('../team-rule-context').gymPartyModifier(await view(),'torment'));
 const g=read(id),roster=structuredClone(g.state.pokemonRecords);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(Boolean(require('../team-rule-context').gymPartyModifier(read(id).state,'torment')),false);
 assert.equal(require('../team-rule-context').gymPartyModifier(await view(),'torment'),undefined);
 assert.equal((await undo(id)).status,200);assert.ok(require('../team-rule-context').gymPartyModifier(read(id).state,'torment'));
 assert.deepEqual(read(id).state.pokemonRecords,roster);
});

for(const mode of ['named','saved','Rule Echo','roulette'])test('M10.6 Public Inventory exposes only Token counts through reload and payout correction '+mode,async()=>{
 const carried=mode==='Rule Echo',weighted=mode==='saved',roulette=mode==='roulette',gym=carried?5:2;
 const id='public-tokens-'+mode.replace(' ','-'),gymKey='Kanto:G'+gym,api='/api/games/'+id;
 seed(id,gym,g=>{
  g.members.push({userId:'guest',role:'player'});g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
  g.state.testingTools={freeMode:true};g.state.players[0].inventory=[{id:'exact-secret',type:'Token',name:'Immunity',quantity:2},{id:'ditto-secret',type:'Token',name:'Ditto'},{id:'held',type:'Item',name:'Flame Orb'}];
  if(carried)seedPreviousEcho(g,'public-inventory');
  if(weighted)seedRouteSelections(g,['public-inventory']);
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const activate=reverse=>weighted?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-public-inventory'}):
  send('gym-modifiers',{command:reverse?'undo':'apply',modifierId:'public-inventory',gymKey});
 const view=async()=>(await request(api+'/state',null,'guest','GET')).body.privateGameplay.publicTokenInventories;
 assert.equal(await view(),null);
 if(carried)await startEchoOpening(id,gymKey);
 else if(roulette){
  const game=read(id);
  applyRoulettePartyClause(game,gymKey,'public-inventory');
  store.write(path.join(root,'games',id+'.json'),game);
 }
 else for(const reverse of [false,true,false]){const r=await activate(reverse);assert.equal(r.status,200,r.body.error);assert.equal(Boolean(await view()),!reverse);}
 assert.deepEqual((await view())[0],{playerId:'p0',tokens:[{name:'Ditto',quantity:1},{name:'Immunity',quantity:2}]});
 if(carried){
  const game=read(id);
  game.openingFlowLedger.stage='complete';game.state.openingFlow.stage='complete';
  store.write(path.join(root,'games',id+'.json'),game);
 }
 // Ditto needs ordinary control timing after the opening procedure.
 const action=read(id);
 action.state.currentPhase='action';
 action.state.phaseState[gymKey]={currentPhase:'action',flowState:'action'};
 store.write(path.join(root,'games',id+'.json'),action);
 const use=await send('inventory',{command:'ditto',playerId:'p0',inventoryId:'ditto-secret',definitionId:'immunity'});
 assert.equal(use.status,200,use.body.error);
 const updated=await view();
 assert.deepEqual(updated[0],{playerId:'p0',tokens:[{name:'Immunity',quantity:3}]});
 assert.deepEqual((await request(api+'/player-view',null,'guest','GET')).body.public.tokenInventories,updated);
 const game=read(id),inventory=structuredClone(game.state.players[0].inventory);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(path.join(root,'games',id+'.json'),game);
 assert.equal((await pay(id)).status,200);assert.equal(await view(),null);
 assert.equal((await undo(id)).status,200);assert.equal((await view())[0].tokens[0].quantity,3);
 assert.deepEqual(read(id).state.players[0].inventory,inventory);
});

for(const sheets of [false,true])for(const mode of ['named','saved','roulette',...(sheets?['open-teamsheets']:['open-books','partial-preview'])])test((sheets?'M10.10 Open Teamsheets':'M10.5')+' keeps hidden slots private, publishes only authorized fields, and freezes independent Scouting Reports '+mode,async()=>{
 const weighted=mode==='saved',roulette=mode==='roulette',carried=!['named','saved','roulette'].includes(mode);
 const gym=carried?5:sheets?3:2,id='preview-disclosures-'+sheets+'-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const modifiers=['open-books','scouting-report','partial-preview'],ids=playerId=>[0,1,2].map(index=>playerId+'-preview-'+index);
 if(sheets)modifiers.push('open-teamsheets');
 seed(id,gym,g=>{
  g.members.push({userId:'guest',role:'player'});g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.testingTools={freeMode:true};
  if(carried)seedPreviousEcho(g,mode);
  if(weighted)seedRouteSelections(g,modifiers);
  const builds=g.state.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
  for(const player of g.state.players){
   const playerId=player.id;
   player.siteUserId=playerId==='p4'?'guest':'host';player.badgePoints=40;
   if(playerId==='p4' && !sheets && mode==='named')player.perks=['Weak Spot'];
   player.inventory=[{id:playerId+'-leftovers',name:'Leftovers',type:'ITEM'}];
   g.state.pokemonRecords.push(...ids(playerId).map(id=>({id,trainerId:playerId,name:'Pikachu',status:'Active',rosterType:'Active'})));
   const draft={id:'pool-'+playerId,playerId,series:'Kanto',gym,slots:ids(playerId).map(pokemonRecordId=>({
    pokemonRecordId,assignedBadgePoints:2,ability:'Static',item:'Leftovers',moves:['Thunderbolt']
   }))};
   builds.activeBuildByPlayerId[playerId]=draft.id;builds.buildsByPlayerId[playerId]=[draft];
  }
  if(roulette)for(const modifierId of modifiers)applyRoulettePartyClause(g,gymKey,modifierId);
 });
 let seq=0;
 const send=(route,body,actor='host')=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},actor);
 const stage=(modifierId,reverse=false)=>weighted?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-'+modifierId}):
  send('gym-modifiers',{command:reverse?'undo':'apply',modifierId,gymKey});
 if(carried)await startEchoOpening(id,gymKey);
 if(!roulette)for(const modifierId of modifiers.filter(id=>id!==mode))for(const reverse of [false,true,false]){
  const result=await stage(modifierId,reverse);assert.equal(result.status,200,result.body.error);
 }
 let game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 game.state.battleSchedules={[gymKey]:{generatedBattles:game.state.battleRecords.map(({id,player1Id,player2Id})=>({
  id,player1Id,player2Id,status:'Not Started'
 }))}};
 const results=structuredClone(game.state.battleRecords);game.state.battleRecords=[];
 store.write(file,game);
 const guest=async()=>(await request(api+'/state',null,'guest','GET')).body;
 const trainerCommand=(playerId,body)=>send('player-teams',{...body,playerId,gymId:gymKey},playerId==='p4'?'guest':'host');
 for(const player of game.state.players){
  const result=await trainerCommand(player.id,{command:'submit-team',buildId:'pool-'+player.id});
  assert.equal(result.status,200,result.body.error);
 }
 let projected=await guest();
 const report=projected.privateGameplay.scoutingReports;
 assert.equal(report.length,1);assert.equal(report[0].playerId,'p4');
 assert.equal(report[0].targets.length,4);
 for(const target of report[0].targets){
  assert.deepEqual(Object.keys(target).sort(),['ability','moves','playerId','species']);
  assert.deepEqual(target.moves,['Thunderbolt']);assert.equal(target.ability,'Static');
 }
 assert.equal(projected.privateGameplayRecords,undefined);
 assert.deepEqual(projected.state.battleTeams[gymKey].p0.lockedSlots,[]);
 const reveal=()=>send('battle-preparation',{command:'reveal-preview',gymId:gymKey});
 assert.match((await reveal()).body.error,/Partial Preview/);
 const pick=(playerId,pokemonIds)=>trainerCommand(playerId,{command:'choose-partial-preview',pokemonIds});
 assert.equal((await pick('p4',ids('p0').slice(0,2))).status,409);
 assert.equal((await pick('p0',ids('p0'))).status,409);
 for(const player of game.state.players){
  const result=await pick(player.id,player.id==='p0'?ids(player.id).slice(0,2):[]);
  assert.equal(result.status,200,result.body.error);
 }
 const before=await guest();
 if(!sheets && mode==='named')assert.deepEqual(before.privateGameplay.weakSpotReports,[]);
 assert.equal(before.partialPreviewLedger,undefined);
 const choice=before.privateGameplay.partialPreview.trainers.find(row=>row.playerId==='p0');
 assert.equal(choice.ready,true);assert.equal(choice.selected,undefined);
 const showed=await reveal();assert.equal(showed.status,200,showed.body.error);
 projected=await guest();
 if(!sheets && mode==='named'){
  const reports=projected.privateGameplay.weakSpotReports;
  assert.equal(reports.length,1);assert.equal(reports[0].playerId,'p4');
  assert.deepEqual(reports[0].targets.map(r=>r.playerId).sort(),['p0','p1','p1','p1','p2','p2','p2','p3','p3','p3']);
  assert.ok(reports[0].targets.every(r=>r.species==='Pikachu' && r.item==='Leftovers' && r.ability==='Static'));
  assert.deepEqual((await request(api+'/state',null,'host','GET')).body.privateGameplay.weakSpotReports,[]);
 }
 const p0=projected.state.battleTeams[gymKey].p0.lockedSlots;
 assert.deepEqual(p0.map(slot=>[slot.pokemonRecordId,slot.previewHeldItem]),[[ids('p0')[2],'Leftovers']]);
 assert.equal(p0[0].setSnapshot,undefined);
 if(sheets)assert.deepEqual(p0[0].previewSheet,{moves:['Thunderbolt'],ability:'Static',item:'Leftovers'});
 else assert.equal(p0[0].previewSheet,undefined);
 assert.equal((await pick('p0',[])).status,409);
 assert.deepEqual(projected.privateGameplay.scoutingReports,report);
 const start=await send('battle-preparation',{command:'start-hidden-battle',gymId:gymKey,battleId:results[0].id});
 assert.equal(start.status,200,start.body.error);
 const started=(await guest()).state.battleTeams[gymKey].p0.lockedSlots;
 assert.deepEqual(started.map(slot=>slot.pokemonRecordId),ids('p0'));
 assert.deepEqual(started.map(slot=>slot.previewHeldItem),[undefined,undefined,'Leftovers']);
 assert.equal(started[0].previewSheet,undefined);assert.equal(started[1].previewSheet,undefined);
 if(sheets)assert.deepEqual(started[2].previewSheet,p0[0].previewSheet);
 game=read(id);game.state.battleRecords=results.map(result=>({...result,player1Pokemon:ids(result.player1Id).map(pokemonId=>({pokemonId})),
  player2Pokemon:ids(result.player2Id).map(pokemonId=>({pokemonId}))}));
 if(roulette){
  assert.equal(game.partialPreviewLedger[gymKey].sourceId,'roulette-partial-preview');
  assert.ok(game.privateGameplayRecords.filter(row=>row.kind==='scouting-report').every(row=>row.sourceEffectId==='roulette-scouting-report'));
 }
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey].currentPhase='battle-results';game.state.phaseState[gymKey].flowState='gymPayout';
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.deepEqual(read(id).privateGameplayRecords.filter(row=>row.kind==='scouting-report'),game.privateGameplayRecords.filter(row=>row.kind==='scouting-report'));
});

for(const mode of ['weighted','Roulette'])for(const modifierId of ['ability-draft','move-draft'])test(modifierId+' keeps five private offers through correction, Team Lock, reload and payout undo '+mode,async()=>{
 const id='private-'+modifierId+'-'+mode,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,3,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.members.push({userId:'guest',role:'player',playerId:'p1'});
  g.state.players[1].siteUserId='guest';g.state.players[0].badgePoints=40;
  g.state.pokemonRecords=['a','b'].map(pokemonId=>({id:pokemonId,trainerId:'p0',name:'Pikachu',status:'Active',rosterType:'Active'}));
  if(mode==='weighted')seedRouteSelections(g,[modifierId]);
  else applyRoulettePartyClause(g,gymKey,modifierId);
 });
 let seq=0;
 const send=(route,body,user='host')=>request(api+'/'+route,{requestId:id+(++seq),expectedVersion:read(id).version,...body},user);
 const opening=command=>send('opening-flow',{command,instanceId:'selected-'+modifierId});
 if(mode==='weighted')for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
  const result=await opening(command);assert.equal(result.status,200,result.body.error);
 }
 let game=read(id);
 if(mode==='weighted')game.openingFlowLedger.stage='complete';
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slot={pokemonRecordId:'a',moves:[]};slot.assignedBadgePoints=require('../server-team-rules').createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 game.state.teambuilder={activeBuildByPlayerId:{p0:'draft'},buildsByPlayerId:{p0:[{id:'draft',gym:3,series:'Kanto',playerId:'p0',slots:[slot]}]}};
 writeTeamFixture(file,game);
 const draft=(command,extra={},user='host')=>send('gym-modifiers',{command,modifierId,gymKey,playerId:'p0',...extra},user);
 const lock=()=>send('player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:'draft'});
 assert.match((await lock()).body.error,/choice before locking/);
 assert.equal((await draft('draw',{},'guest')).status,403);
 const drawn=await draft('draw',{requestId:'draw'});assert.equal(drawn.status,200,drawn.body.error);
 assert.equal((await draft('draw',{requestId:'draw'})).body.duplicate,true);
 const entries=read(id).state.log.filter(row=>row.modifierId===modifierId&&row.item?.endsWith('drew offers'));assert.equal(entries.length,1);assert.equal(entries[0].optionId,undefined);
 const preview=read(id);preview.state.phaseState[gymKey].battlePhase.substep='teamPreview';preview.formatTeamLedger={[gymKey]:{stage:'selection',participants:[{playerId:'p0',kind:'open-roster'}],choices:{}}};
 const projected=()=>require('../modifier-battle-drafts').project(preview,'host').offers.some(row=>row.playerId==='p0');assert.equal(projected(),true);preview.formatTeamLedger[gymKey].choices.p0={};assert.equal(projected(),false);
 const offers=drawn.body.battleDrafts.offers.find(r=>r.playerId==='p0').choices;assert.equal(new Set(offers).size,5);
 const guest=(await request(api+'/state',null,'guest','GET')).body;
 assert.ok(!guest.privateGameplay.battleDrafts.offers.some(row=>row.playerId==='p0'));assert.equal(guest.state.gymBattleDraftAssignments,undefined);
 const owner=(await request(api+'/state',null,'host','GET')).body;
 assert.deepEqual(owner.privateGameplay.battleDrafts.offers.find(row=>row.playerId==='p0').choices,offers);
 const access=(s,pokemonId)=>{
  const {createAccess}=require('../server-team-rules'),a=createAccess(s),p=s.pokemonRecords.find(row=>row.id===pokemonId);
  return modifierId==='ability-draft'?a.teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p}):a.legalMoveOptionsForPokemon(p,s.players[0],{pokemonRecord:p}).map(row=>row.name);
 };
 const choice=offers.find(o=>!access(read(id).state,'a').includes(o))||offers[0];
 assert.equal((await draft('choose',{optionId:'invalid'})).status,409);
 assert.equal((await draft('choose',{optionId:choice,pokemonId:'outside'})).status,409);
 const saved=await draft('choose',{optionId:choice,pokemonId:''});assert.equal(saved.status,200,saved.body.error);
 assert.equal(saved.body.battleDrafts.assignments[0].pokemonId,'');
 const undoChoice=await draft('undo-choice');assert.equal(undoChoice.status,200,undoChoice.body.error);assert.deepEqual(undoChoice.body.battleDrafts.offers.find(row=>row.playerId==='p0').choices,offers);
 const assigned=await draft('choose',{optionId:choice,pokemonId:'a'});assert.equal(assigned.status,200,assigned.body.error);
 game=read(id);assert.ok(access(game.state,'a').includes(choice));assert.deepEqual(access(game.state,'b'),access({...game.state,gymBattleDraftAssignments:[]},'b'));
 const picked=game.state.teambuilder.buildsByPlayerId.p0[0].slots[0];if(modifierId==='move-draft')picked.moves=[choice];else picked.ability=choice;
 store.write(file,chooseOtherDrafts(game,gymKey,[modifierId]));
 const locked=await lock();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);assert.equal((await draft('undo-choice')).status,409);
 game=read(id);game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);game=read(id);
 assert.deepEqual(access(game.state,'a'),access({...game.state,gymBattleDraftAssignments:[]},'a'));
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);assert.ok(access(read(id).state,'a').includes(choice));
});
for(const roulette of [false,true])test('M10.9 Long Match requires affordable eights through Team Lock, battle reporting and payout undo '+(roulette?'Roulette':'weighted'),async()=>{
 const id=roulette?'roulette-long-match':'long-match',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const roster=require('../team-rule-context'),rules=require('../server-team-rules'),selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 const pokemon=(owner,i)=>({id:owner+i,trainerId:owner,name:'Pikachu',status:'Active',rosterType:'Active'});
 seed(id,3,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  for(const p of g.state.players){
   p.badgePoints=40;p.siteUserId='host';
   g.state.pokemonRecords.push(...Array.from({length:p.id==='p4'?7:8},(_,i)=>pokemon(p.id,i)));
  }
  if(!roulette)seedRouteSelections(g,['long-match']);
 });
 let seq=0;const send=(route,body)=>request(api+'/'+route,{requestId:id+(++seq),expectedVersion:read(id).version,...body});
 const act=(reverse=false)=>send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-long-match'});
 const inspect=g=>selection.assess(selection.catalog.entries.find(d=>d.id==='long-match'),{gym:3,gymKey,context:adapters.context(g.state),instances:[]},adapters.providersFor(g.state,new Date().toISOString(),g));
 let game=read(id);assert.equal(inspect(game).status,'ineligible');if(roulette)assert.throws(()=>applyRoulettePartyClause(structuredClone(game),gymKey,'long-match'),/eligible/);else assert.equal((await act()).status,409);
 game.state.pokemonRecords.push(pokemon('p4',7));game.state.players[4].badgePoints=0;store.write(file,game);
 game.state.pokemonRecords.find(p=>p.id==='p47').name='Rayquaza';store.write(file,game);assert.equal(inspect(game).status,'ineligible');
 game.state.players[4].badgePoints=40;store.write(file,game);assert.equal(inspect(game).status,'eligible');
 if(roulette)applyRoulettePartyClause(game,gymKey,'long-match');
 else{
  for(const reverse of [false,true,false]){const r=await act(reverse);assert.equal(r.status,200,r.body.error);}
  game=read(id);game.openingFlowLedger.stage='complete';
 }
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const s=game.state,ctx=rules.createValidationContext(s),results=s.battleRecords;
 s.battleRecords=[];s.battleSchedules={[gymKey]:{generatedBattles:results.map(({id,player1Id,player2Id})=>({id,player1Id,player2Id,status:'Not Started'}))}};
 s.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
 for(const p of s.players){
  const slots=s.pokemonRecords.filter(r=>r.trainerId===p.id).map((r,i)=>{const slot={slotIndex:i,pokemonRecordId:r.id,...(r.name==='Rayquaza'?{ability:'Air Lock',moves:['Twister']}:{ability:'Static',moves:['Quick Attack']})};return {...slot,assignedBadgePoints:ctx.teambuilderRequiredBadgePointsForSlot(slot)};});
  s.teambuilder.activeBuildByPlayerId[p.id]=p.id;s.teambuilder.buildsByPlayerId[p.id]=[{id:p.id,series:s.series,gym:s.gym,playerId:p.id,slots}];
 }
 const slots=s.teambuilder.buildsByPlayerId.p0[0].slots,eighth=slots.pop();store.write(file,game);
 const lock=playerId=>send('player-teams',{command:'submit-team',gymId:gymKey,playerId,buildId:playerId});
 assert.match((await lock('p0')).body.error,/exactly eight/);slots.push(eighth);store.write(file,game);
 for(const p of s.players){const result=await lock(p.id);assert.equal(result.status,200,result.body.error);}
 game=read(id);assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots.filter(s=>s.pokemonRecordId).length,8);
 const preview=await send('battle-preparation',{command:'reveal-preview',gymId:gymKey});assert.equal(preview.status,200,preview.body.error);
 game=read(id);
 const next=structuredClone(game.state),record={...results[0],scheduledBattleId:results[0].id};next.battleRecords.push(record);
 for(const side of ['player1','player2'])record[side+'Pokemon']=next.battleTeams[gymKey][record[side+'Id']].lockedSlots.map(slot=>({pokemonId:slot.pokemonRecordId}));
 const guard=require('../battle-preparation-commands').longMatchResultConflict;
 assert.equal(guard(game,next),'');const missing=record.player1Pokemon.pop();assert.match(guard(game,next),/eight locked/);
 const invalid=await request(api+'/state',{state:next,expectedVersion:game.version},'host','PUT');
 assert.equal(invalid.status,409);assert.match(invalid.body.error,/eight locked/);
 record.player1Pokemon.push(missing);
 const premature=await request(api+'/state',{state:next,expectedVersion:game.version},'host','PUT');
 assert.match(premature.body.error,/Start the matchup/);
 for(const result of results){
  const start=await send('battle-preparation',{command:'start-battle',gymId:gymKey,battleId:result.id});
  assert.equal(start.status,200,start.body.error);
 }
 game=read(id);const scored=structuredClone(game.state);
 scored.battleRecords=results.map(result=>{
  const {lineups}=game.battlePreparationReceipts.find(row=>row.battleId===result.id);
  assert.equal(lineups[result.player1Id].length,8);assert.equal(lineups[result.player2Id].length,8);
  return {...result,scheduledBattleId:result.id,player1Pokemon:lineups[result.player1Id].map(pokemonId=>({pokemonId})),
   player2Pokemon:lineups[result.player2Id].map(pokemonId=>({pokemonId}))};
 });
 const accepted=await request(api+'/state',{state:scored,expectedVersion:game.version},'host','PUT');
 assert.equal(accepted.status,200,accepted.body.error);game=read(id);
 game.state.currentPhase='battle-results';Object.assign(game.state.phaseState[gymKey],{currentPhase:'battle-results',flowState:'gymPayout'});
 assert.equal(require('../completed-battle-targets').completionCandidate(game,'Kanto',3).ok,true);store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(roster.lineupSize(read(id).state),6);
 assert.equal((await undo(id)).status,200);assert.equal(roster.lineupSize(read(id).state),8);
});
for(const mode of ['named','saved','late-registration','free-agency','Roulette'])test('M10.3 and M10.4 accept an affordable eight, reveal six together, then publish Free Agency together '+mode,async()=>{
 const weighted=mode==='saved',roulette=mode==='Roulette',carried=!['named','saved','Roulette'].includes(mode);
 const id='late-agency-'+mode,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const pokemon=(playerId,i)=>({id:playerId+'-late-'+i,trainerId:playerId,name:'Pikachu',status:'Active',rosterType:'Active'});
 const rosterIds=id=>Array.from({length:8},(_,i)=>pokemon(id,i).id);
 const selected=id=>rosterIds(id).slice(1,7);
 const user=id=>id==='p4'?'guest':'host';
 seed(id,3,g=>{
  g.members.push({userId:'guest',role:'player'});
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
  g.state.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
  for(const player of g.state.players){
   player.siteUserId=user(player.id);player.badgePoints=40;
   g.state.pokemonRecords.push(...Array.from({length:player.id==='p4'?7:9},(_,i)=>pokemon(player.id,i)));
   const draft={id:'pool-'+player.id,playerId:player.id,series:'Kanto',gym:3,
    slots:rosterIds(player.id).map(pokemonRecordId=>({pokemonRecordId,assignedBadgePoints:0,ability:'Static',moves:['Quick Attack']}))};
   g.state.teambuilder.activeBuildByPlayerId[player.id]=draft.id;g.state.teambuilder.buildsByPlayerId[player.id]=[draft];
  }
  if(carried)seedPreviousEcho(g,mode);
  if(weighted)seedRouteSelections(g,['late-registration','free-agency']);
 });
 let seq=0;
 const send=(route,body,actor='host')=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},actor);
 const activate=(modifierId,undo=false)=>weighted?send('opening-flow',{command:undo?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-'+modifierId}):
  send('gym-modifiers',{command:undo?'undo':'apply',modifierId,gymKey});
 const assertIneligible=async()=>{
  if(roulette)assert.throws(()=>applyRoulettePartyClause(read(id),gymKey,'late-registration'),/not eligible/);
  else{const response=await activate('late-registration');assert.equal(response.status,409);assert.match(response.body.error,/eight-Pokémon pool/);}
 };
 await assertIneligible();
 let game=read(id);game.state.pokemonRecords.push(pokemon('p4',7),pokemon('p4',8));
 game.state.players[4].badgePoints=0;
 game.state.pokemonRecords.filter(row=>row.trainerId==='p4'&&Number(row.id.split('-').at(-1))>=6).forEach(row=>{row.name='Rayquaza';});
 store.write(file,game);
 await assertIneligible();
 game=read(id);game.state.players[4].badgePoints=40;
 game.state.pokemonRecords.filter(row=>row.trainerId==='p4').forEach(row=>{row.name='Pikachu';});
 store.write(file,game);
 if(carried)await startEchoOpening(id,gymKey);
 if(roulette){
  for(const modifierId of ['late-registration','free-agency'])applyRoulettePartyClause(game,gymKey,modifierId);
  store.write(file,game);
 }else for(const id of ['late-registration','free-agency'].filter(id=>id!==mode))for(const reverse of [false,true,false]){
  const r=await activate(id,reverse);assert.equal(r.status,200,r.body.error);
 }
 game=read(id);game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const rules=require('../server-team-rules'),ctx=rules.createValidationContext(game.state);
 for(const drafts of Object.values(game.state.teambuilder.buildsByPlayerId))for(const slot of drafts[0].slots)slot.assignedBadgePoints=ctx.teambuilderRequiredBadgePointsForSlot(slot);
 const pool=game.state.teambuilder.buildsByPlayerId.p0[0];
 const eighth=pool.slots.pop();store.write(file,game);
 const lock=id=>send('player-teams',{command:'submit-team',gymId:gymKey,playerId:id,buildId:'pool-'+id},user(id));
 assert.match((await lock('p0')).body.error,/exactly eight/);
 pool.slots.push(eighth);store.write(file,game);
 for(const player of game.state.players){
  const r=await lock(player.id);assert.equal(r.status,200,r.body.error);
 }
 const opened=await send('battle-preparation',{command:'reveal-preview',gymId:gymKey});
 assert.equal(opened.status,200,opened.body.error);
 const choose=(id,command,extra={})=>send('player-teams',{command,gymId:gymKey,playerId:id,...extra},user(id));
 const visibility=require('../gameplay-visibility');
 assert.equal(visibility.publicSlots(read(id),gymKey,'p0').length,8);
 const notYet=await choose('p0','format-keep-party');assert.equal(notYet.status,409);
 for(const playerId of ['p0','p1','p2','p3']){
  const r=await choose(playerId,'format-party',{pokemonIds:selected(playerId)});assert.equal(r.status,200,r.body.error);
 }
 const waiting=(await request(api+'/player-teams',null,'guest','GET')).body.format;
 assert.equal(waiting.trainers.find(player=>player.playerId==='p0').selected,undefined);
 assert.equal(visibility.publicSlots(read(id),gymKey,'p0').length,8);
 const last=await choose('p4','format-party',{pokemonIds:selected('p4')});assert.equal(last.status,200,last.body.error);
 assert.deepEqual(visibility.publicSlots(read(id),gymKey,'p0').map(slot=>slot.pokemonRecordId),selected('p0'));
 game=read(id);
 for(const playerId of ['p0','p4']){
  const current=game.state.battleTeams[gymKey][playerId].lockedSlots;
  const draft={id:'swap-'+playerId,playerId,series:'Kanto',gym:3,slots:current.map(slot=>({
   ...slot.setSnapshot,pokemonRecordId:slot.pokemonRecordId,selectedBattleSpecies:slot.selectedBattleSpecies,
   assignedBadgePoints:slot.assignedBadgePoints
  }))};
  draft.slots[0].pokemonRecordId=pokemon(playerId,8).id;
  game.state.teambuilder.buildsByPlayerId[playerId].push(draft);game.state.teambuilder.activeBuildByPlayerId[playerId]=draft.id;
 }
 store.write(file,game);
 const firstSwap=await choose('p0','format-free-agent',{buildId:'swap-p0',requestId:'agency-p0'});
 assert.equal(firstSwap.status,200,firstSwap.body.error);
 assert.equal((await choose('p0','format-free-agent',{buildId:'swap-p0',requestId:'agency-p0',expectedVersion:0})).body.duplicate,true);
 const mid=(await request(api+'/state',null,'guest','GET')).body;
 assert.equal(mid.formatTeamLedger,undefined);
 assert.deepEqual(mid.state.battleTeams[gymKey].p0.selected,selected('p0'));
 for(const playerId of ['p1','p2','p3']){
  const r=await choose(playerId,'format-keep-party');assert.equal(r.status,200,r.body.error);
 }
 const joint=await choose('p4','format-free-agent',{buildId:'swap-p4'});assert.equal(joint.status,200,joint.body.error);
 game=read(id);
 assert.equal(game.formatTeamLedger[gymKey].stage,'completed');
 for(const playerId of ['p0','p4'])assert.deepEqual(visibility.publicSlots(game,gymKey,playerId).map(slot=>slot.pokemonRecordId),
  [pokemon(playerId,8).id,...selected(playerId).slice(1)]);
 assert.equal(game.battlePreparationReceipts[0].broughtPokemonByPlayer[0].pokemonIds[0],pokemon('p0',8).id);
 for(const battle of game.state.battleRecords)for(const side of [1,2]){
  battle['player'+side+'Pokemon']=game.state.battleTeams[gymKey][battle['player'+side+'Id']].selected.map(pokemonId=>({pokemonId}));
 }
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey].currentPhase='battle-results';game.state.phaseState[gymKey].flowState='gymPayout';
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 const restored=await undo(id);assert.equal(restored.status,200,restored.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.deepEqual(read(id).state.battleTeams[gymKey],game.state.battleTeams[gymKey]);
});

for(const mode of ['named','saved','Rule Echo','roulette'])test('M10.2 Hidden Information keeps blind Preview, starts matchups authoritatively and expires at payout '+mode,async()=>{
 const carried=mode==='Rule Echo',weighted=mode==='saved',roulette=mode==='roulette',gym=carried?5:2;
 const id='hidden-information-'+mode.replace(' ','-'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,gym,g=>{
  g.members.push({userId:'guest',role:'player'});
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
  if(carried)seedPreviousEcho(g,'hidden-information');
  if(weighted)seedRouteSelections(g,['hidden-information']);
  for(const player of g.state.players){
   player.siteUserId=player.id==='p4'?'guest':'host';player.badgePoints=30;
  }
 });
 let seq=0;
 const send=(route,body,user='host')=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},user);
 const activate=reverse=>weighted?send('opening-flow',{command:reverse?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-hidden-information'}):
  send('gym-modifiers',{command:reverse?'undo':'apply',modifierId:'hidden-information',gymKey});
 if(carried)await startEchoOpening(id,gymKey);
 else if(roulette){
  const game=read(id);
  applyRoulettePartyClause(game,gymKey,'hidden-information');
  store.write(path.join(root,'games',id+'.json'),game);
 }
 else for(const reverse of [false,true,false]){
  const r=await activate(reverse);assert.equal(r.status,200,r.body.error);
 }
 let game=read(id);
 const records=structuredClone(game.state.battleRecords);
 game.state.battleRecords=[];
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 game.state.battleSchedules={[gymKey]:{generatedBattles:records.map(row=>({
  id:row.id,player1Id:row.player1Id,player2Id:row.player2Id,status:'Not Started'
 }))}};
 const rules=require('../server-team-rules');
 const builders=game.state.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
 for(const player of game.state.players){
  const pokemonRecordId=player.id+'-hidden';
  game.state.pokemonRecords.push({id:pokemonRecordId,trainerId:player.id,name:'Gible',status:'Active',rosterType:'Active'});
  const slot={pokemonRecordId,selectedBattleSpecies:'Gabite',moves:['Tackle'],ability:'Sand Veil',assignedBadgePoints:12};
  const build={id:'draft-'+player.id,playerId:player.id,series:'Kanto',gym,slots:[slot]};
  builders.buildsByPlayerId[player.id]=[build];builders.activeBuildByPlayerId[player.id]=build.id;
 }
 store.write(file,game);
 for(const player of game.state.players){
  const r=await send('player-teams',{command:'submit-team',gymId:gymKey,playerId:player.id,buildId:'draft-'+player.id},player.siteUserId);
  assert.equal(r.status,200,r.body.error);
 }
 const open=await send('battle-preparation',{command:'reveal-preview',gymId:gymKey});
 assert.equal(open.status,200,open.body.error);
 game=read(id);
 assert.equal(game.state.phaseState[gymKey].battlePhase.substep,'teamPreview');
 assert.equal(game.state.phaseState[gymKey].battlePhase.teamPreviewRevealedAt,undefined);
 assert.ok(game.state.pokemonRecords.every(p=>p.name==='Gible'));
 const guestView=async()=>(await request(api+'/state',null,'guest','GET')).body;
 let guest=await guestView();
 assert.deepEqual(guest.state.battleTeams[gymKey].p0.lockedSlots,[]);
 assert.deepEqual(guest.state.battleTeams[gymKey].p4.lockedSlots[0].setSnapshot.moves,['Tackle']);
 const start=record=>send('battle-preparation',{command:'start-hidden-battle',gymId:gymKey,battleId:record.id});
 const forged=(await request(api+'/state',null,'host','GET')).body.state;
 forged.battleSchedules[gymKey].generatedBattles[0].status='In Progress';
 const denied=await request(api+'/state',{state:forged,expectedVersion:read(id).version},'host','PUT');
 assert.equal(denied.status,409);assert.match(denied.body.error,/Start the matchup/);
 const first=await start(records[0]);assert.equal(first.status,200,first.body.error);
 guest=await guestView();
 assert.equal(guest.state.battleTeams[gymKey].p0.lockedSlots[0].selectedBattleSpecies,'Gabite');
 assert.equal(guest.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot,undefined);
 assert.deepEqual(guest.state.battleTeams[gymKey].p2.lockedSlots,[]);
 const recorder=(await request(api+'/state',null,'host','GET')).body;
 const score={...records[0],scheduledBattleId:records[0].id,player1Pokemon:[{pokemonId:'p0-hidden'}],player2Pokemon:[{pokemonId:'p1-hidden'}]};
 recorder.state.battleRecords.push(score);
 const matchup=recorder.state.battleSchedules[gymKey].generatedBattles[0];
 matchup.status='Completed';matchup.battleRecordId=score.id;
 const recorded=await request(api+'/state',{state:recorder.state,expectedVersion:recorder.version},'host','PUT');
 assert.equal(recorded.status,200,recorded.body.error);
 for(const record of records.slice(1)){
  const started=await start(record);assert.equal(started.status,200,started.body.error);
 }
 game=read(id);
 game.state.battleRecords=records.map(record=>({...record,player1Pokemon:[{pokemonId:record.player1Id+'-hidden'}],player2Pokemon:[{pokemonId:record.player2Id+'-hidden'}]}));
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey].currentPhase='battle-results';game.state.phaseState[gymKey].flowState='gymPayout';
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'expired');
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'active');
 assert.equal(read(id).state.phaseState[gymKey].battlePhase.blindBattleStarts.length,records.length);
 assert.equal(rules.createValidationContext(read(id).state).findPokemonRecord('p0-hidden').name,'Gabite');
});

for(const mode of ['named','saved','Rule Echo','roulette'])test('M10.1 Open Preparation hides identities until all five lock and requires the same six at Team Lock '+mode,async()=>{
 const carried=mode==='Rule Echo',weighted=mode==='saved',roulette=mode==='roulette',gym=carried?5:2;
 const id='open-preparation-'+mode.replace(' ','-'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const draftId=playerId=>'draft-'+playerId,pokemonIds=playerId=>Array.from({length:6},(_,i)=>playerId+'-early-'+i);
 seed(id,gym,g=>{
  g.members.push({userId:'guest',role:'player'});
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.testingTools={freeMode:true};
  if(carried)seedPreviousEcho(g,'open-preparation');
  if(weighted)seedRouteSelections(g,['open-preparation']);
  g.state.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
  for(const player of g.state.players){
   player.siteUserId=player.id==='p4'?'guest':'host';player.badgePoints=80;
   g.state.pokemonRecords.push(...[...pokemonIds(player.id),player.id+'-spare'].map((id,index)=>({
    id,name:index===6?'Geodude':'Pikachu',trainerId:player.id,status:'Active',rosterType:'Active'
   })));
   const build={id:draftId(player.id),playerId:player.id,series:'Kanto',gym,slots:pokemonIds(player.id).map(pokemonRecordId=>({
    pokemonRecordId,assignedBadgePoints:4,ability:'Static',moves:['Quick Attack']
   }))};
   g.state.teambuilder.activeBuildByPlayerId[player.id]=build.id;
   g.state.teambuilder.buildsByPlayerId[player.id]=[build];
  }
 });
 let sequence=0;
 const send=(path,body,user='host')=>request(api+'/'+path,{requestId:id+'-'+(++sequence),expectedVersion:read(id).version,...body},user);
 const activate=undo=>weighted?send('opening-flow',{command:undo?'undo-selected-modifier':'resolve-selected-modifier',instanceId:'selected-open-preparation'}):
  send('gym-modifiers',{command:undo?'undo':'apply',modifierId:'open-preparation',gymKey});
 if(carried)await startEchoOpening(id,gymKey);
 else if(roulette){
  const game=read(id);
  applyRoulettePartyClause(game,gymKey,'open-preparation');store.write(file,game);
 }
 else for(const reverse of [false,true,false]){
  const result=await activate(reverse);assert.equal(result.status,200,result.body.error);
 }
 let game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 store.write(file,game);
 const submit=playerId=>send('player-teams',{command:'submit-team',gymId:gymKey,playerId,buildId:draftId(playerId)},playerId==='p4'?'guest':'host');
 const lock=(playerId,user=playerId==='p4'?'guest':'host',extra={})=>send('player-teams',{command:'lock-preparation-party',gymId:gymKey,playerId,pokemonIds:pokemonIds(playerId),...extra},user);
 assert.match((await submit('p0')).body.error,/All Trainers/);
 assert.equal((await lock('p0','guest')).status,403);
 const first=await lock('p0','host',{requestId:'fixed-party'});
 assert.equal(first.status,200,first.body.error);
 if(roulette){
  const staged=read(id);
  staged.state.currentPhase='action';staged.state.phaseState[gymKey].currentPhase='action';
  assert.throws(()=>require('../modifier-roulette-effects').apply(staged,{removeId:'roulette-open-preparation'},'2026-12-08T12:00:00Z'),/locked Battle Party/);
 }
 const retry=await lock('p0','host',{requestId:'fixed-party',expectedVersion:0});
 assert.equal(retry.body.duplicate,true);
 let guest=(await request(api+'/state',null,'guest','GET')).body;
 assert.equal(guest.openPreparationLedger,undefined);
 assert.equal(guest.privateGameplay.openPreparation.trainers[0].pokemonIds,null);
 assert.equal(guest.privateGameplay.openPreparation.trainers[0].species,undefined);
 let host=(await request(api+'/state',null,'host','GET')).body;
 const forged=structuredClone(host.state);forged.openPreparationLedger={};
 assert.equal((await request(api+'/state',{state:forged,expectedVersion:read(id).version},'host','PUT')).status,409);
 for(const playerId of ['p1','p2','p3','p4']){
  const result=await lock(playerId);assert.equal(result.status,200,result.body.error);
 }
 guest=(await request(api+'/state',null,'guest','GET')).body;
 assert.equal(guest.privateGameplay.openPreparation.revealed,true);
 assert.deepEqual(guest.privateGameplay.openPreparation.trainers[0].species,Array(6).fill('Pikachu'));
 assert.deepEqual(Object.keys(guest.privateGameplay.openPreparation.trainers[0]).sort(),['locked','playerId','pokemonIds','species']);
 assert.equal(guest.state.teambuilder.buildsByPlayerId.p0,undefined);
 game=read(id);
 const build=game.state.teambuilder.buildsByPlayerId.p0[0];
 Object.assign(build.slots[0],{pokemonRecordId:'p0-spare',ability:'Sturdy',moves:['Tackle']});store.write(file,game);
 assert.match((await submit('p0')).body.error,/same six/);
 build.slots[0].pokemonRecordId=pokemonIds('p0')[0];
 build.slots[0].ability='Static';
 build.slots[0].moves=['Thunderbolt'];
 build.slots.reverse();store.write(file,game);
 for(const playerId of ['p0','p1','p2','p3','p4']){
  const result=await submit(playerId);assert.equal(result.status,200,result.body.error);
 }
 game=read(id);
 assert.deepEqual(game.state.battleTeams[gymKey].p0.lockedSlots.at(-1).setSnapshot.moves,['Thunderbolt']);
 const preview=await send('battle-preparation',{command:'reveal-preview',gymId:gymKey});assert.equal(preview.status,200,preview.body.error);
 game=read(id);
 const ledger=structuredClone(game.openPreparationLedger);
 for(const battle of game.state.battleRecords){
  battle.player1Pokemon=pokemonIds(battle.player1Id).map(pokemonId=>({pokemonId}));
  battle.player2Pokemon=pokemonIds(battle.player2Id).map(pokemonId=>({pokemonId}));
 }
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal(require('../open-preparation-authority').project(read(id),'guest'),null);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'active');
 assert.deepEqual(read(id).openPreparationLedger,ledger);
});

for(const mode of ['weighted','campaign','echo','roulette'])test('M14.5 Monotype Cup enforces Team Lock and reverses expiry '+mode,async t=>{
 const fromCampaign=mode==='campaign',carried=mode==='echo',roulette=mode==='roulette';
 t.mock.method(require('../event-engine-commands'),'random',()=>0.99);
 const id='m145-'+mode,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 const ids=playerId=>Array.from({length:6},(_,index)=>playerId+'-cup-'+index);
 seed(id,4,g=>{
  const {state}=g;
  state.testingTools={freeMode:true};state.currentPhase='start';state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
  state.gymResults=[{key:'Kanto:G3',finalizedAt:'prior',placements:state.players.map((player,index)=>({playerId:player.id,rank:index+1}))}];
  for(const [index,player] of state.players.entries()){
   player.badgePoints=80;
   const typeNames=['Pikachu','Charmander','Squirtle','Bulbasaur','Geodude'];
   state.pokemonRecords.push(...ids(player.id).map(id=>({id,trainerId:player.id,name:typeNames[index],status:'Active',rosterType:'Active'})));
  }
  state.pokemonRecords.push({id:'p0-off-type',trainerId:'p0',name:'Charmander',status:'Active',rosterType:'Active'});
  if(roulette){
   seedRouteSelections(g,[]);g.openingFlowLedger.stage='complete';
   state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
   const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
   const operation={addModifierId:'monotype-cup',instanceId:'roulette-cup',parameters:{campaignRequired:false}};
   const ineligible=structuredClone(g);
   ineligible.state.pokemonRecords=ineligible.state.pokemonRecords.filter(row=>row.id!==ids('p0')[0]);
   assert.equal(effects.preflight(ineligible,now).add.excluded.find(row=>row.modifierId==='monotype-cup').reason,
    'monotype_campaign_requires_opening');
   assert.throws(()=>effects.apply(ineligible,operation,now),/Campaign starts during Gym opening/);
   const added=effects.apply(g,operation,now);
   const removed=effects.apply(g,{removeId:operation.instanceId},now);
   const missing=structuredClone(g);missing.state.pokemonRecords=ineligible.state.pokemonRecords;
   assert.throws(()=>effects.reverse(missing,removed),/Restore a legal Monotype Cup Party/);
   effects.reverse(g,JSON.parse(JSON.stringify(removed)));
   effects.reverse(g,JSON.parse(JSON.stringify(added)));
   effects.apply(g,operation,now);
  }else if(carried)seedPreviousEcho(g,'monotype-cup',{campaignRequired:false});
  else if(fromCampaign){
   state.modifierInstances=[{id:'previous-campaign',instanceId:'previous-campaign',modifierId:'monotype-campaign',gymKey:'Kanto:G3',
    status:'expired',contributesToLoad:true,parameters:{active:true,remainingGyms:3,focusTypes:state.players.map(()=> 'Water')}}];
  }else{
   const now='2026-12-06T12:00:00Z';
   const active=adapters.providersFor(state,now,g);
   const providers=Object.fromEntries(selection.catalog.entries.map(row=>[row.id,row.id==='monotype-cup'?active[row.id]
    :{...active['monotype-cup'],inspect:()=>({status:'ineligible',reason:'fixture'})}]));
   const generation=selection.step(selection.create({id:'cup',gameId:id,series:state.series,gym:4,...adapters.openingInputs(state),now}),{providers,random:()=>0,now});
   assert.equal(generation.instances[0].modifierId,'monotype-cup');
   g.openingFlowLedger={id:'cup',gymKey,profile:'weighted',stage:'modifiers',order:state.players.map(p=>p.id),cursor:0,generation,receipts:[],history:[],draws:[]};
  }
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 if(!roulette){
  const opened=await send('opening-flow',{command:fromCampaign||carried?'start':'advance',gymKey,profile:'weighted'});
  assert.equal(opened.status,200,opened.body.error);
 }
 let game=read(id);
 const source=game.state.modifierInstances.find(row=>row.modifierId==='monotype-cup');
 assert.ok(source);
 assert.equal(source.source,roulette?'modifier-roulette':carried?'rule-echo':fromCampaign?'campaign':'natural');
 assert.equal(game.openingFlowLedger.generation.campaign,null);
 assert.equal(selection.modifierLoad(game.openingFlowLedger.generation.instances,gymKey),1);
 const reload=(await request(api+'/state',null,'host','GET')).body;
 assert.ok(reload.state.modifierInstances.some(row=>row.id===source.id&&row.status==='active'));
 game=read(id);
 game.openingFlowLedger.stage='complete';
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const rules=require('../server-team-rules'),context=rules.createValidationContext(game.state);
 const slot=pokemonRecordId=>({pokemonRecordId,moves:[],assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot({pokemonRecordId})});
 const mixed=[...ids('p0').slice(0,-1),'p0-off-type'].map(slot);
 const build={id:'cup-party',playerId:'p0',series:'Kanto',gym:4,slots:mixed};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 writeTeamFixture(file,game,ids);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const rejected=await submit();
 assert.equal(rejected.status,409);assert.match(rejected.body.error,/Monotype Cup/);
 build.slots=ids('p0').map(slot);writeTeamFixture(file,game);
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 assert.deepEqual(game.state.battleTeams[gymKey].p0.lockedSlots.map(row=>row.pokemonRecordId),ids('p0'));
 for(const battle of game.state.battleRecords){
  battle.player1Pokemon=ids(battle.player1Id).map(pokemonId=>({pokemonId}));
  battle.player2Pokemon=ids(battle.player2Id).map(pokemonId=>({pokemonId}));
 }
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 game=read(id);
 assert.equal(game.state.modifierInstances.find(row=>row.id===source.id).status,'active');
 const result=game.state.gymResults.find(row=>row.key===gymKey);
 for(const reward of result.momentumRewards||[])reward.status='completed';
 game.gymPayments.payments[0].result=structuredClone(result);
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,game);
 const shopping=(await request(api+'/state',null,'host','GET')).body;
 shopping.state.phaseState[gymKey].flowState='endGym';
 shopping.state.log.unshift({id:'cup-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const ended=await request(api+'/state',{state:shopping.state,expectedVersion:shopping.version},'host','PUT');
 assert.equal(ended.status,200,ended.body.error);
 const expired=read(id);
 assert.equal(expired.modifierEffectLedger.instances.find(row=>row.id===source.id).status,'expired');
 assert.deepEqual(rules.createValidationContext(expired.state).formatTeamErrors({slots:mixed},'p0'),[]);
 const undone=await send('undo',{command:'undo',decisionId:'cup-end'});assert.equal(undone.status,200,undone.body.error);
 const restored=read(id);
 assert.deepEqual(restored.state.modifierInstances.find(row=>row.id===source.id),source);
 assert.match(rules.createValidationContext(restored.state).formatTeamErrors({slots:mixed},'p0')[0].message,/Monotype Cup/);
});

for(const typing of ['half-monotype','type-clause'])test('M9.12 '+typing+' and Inheritance Exhibition validate Team Lock and reverse payout',async()=>{
 const id='m912-'+typing,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const rules=require('../server-team-rules'),half=typing==='half-monotype';
 const names=['Pikachu','Pikachu','Pikachu','Geodude','Pidgey','Eevee','Charmander','Squirtle','Bulbasaur'];
 const pokemon=(playerId,index)=>({id:playerId+'-'+index,trainerId:playerId,name:names[index],status:'Active',rosterType:'Active'});
 seed(id,4,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players.forEach(player=>{
   player.badgePoints=80;
   const indices=player.id==='p4'?(half?[0,3,4,6,7,8]:[0,1,2,3,4,5]):names.map((_,index)=>index);
   g.state.pokemonRecords.push(...indices.map(index=>pokemon(player.id,index)));
  });
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const stage=(modifierId,command='apply')=>send('gym-modifiers',{command,modifierId,gymKey});
 const short=await stage(typing);assert.equal(short.status,409);assert.match(short.body.error,/legal Party for Player 4/);
 let game=read(id);
 game.state.pokemonRecords.push(...(half?[1,2]:[6,7,8]).map(index=>pokemon('p4',index)));
 if(!half){
  seedRouteSelections(game,[typing,'inheritance-exhibition']);
  game.state.testingTools.freeMode=true;
 }
 store.write(file,game);
 const opening=(modifierId,command='resolve-selected-modifier')=>send('opening-flow',{command,instanceId:'selected-'+modifierId});
 for(const modifier of [typing,'inheritance-exhibition']){
  const result=await (half?stage(modifier):opening(modifier));assert.equal(result.status,200,result.body.error);
 }
 const conflict=await stage(half?'type-clause':'half-monotype');
 assert.equal(conflict.status,409);assert.match(conflict.body.error,/cannot coexist/);
 game=read(id);
 const originalDonor=structuredClone(game.state.pokemonRecords.find(row=>row.id==='p0-6'));
 const opts={partySlotIndex:3,inheritanceDonorId:originalDonor.id};
 const recipient=pokemon('p0',3),player=game.state.players[0];
 const overlay=modifierId=>({...game.state,modifierInstances:[...game.state.modifierInstances,{modifierId,gymKey,status:'active'}]});
 const allowed=(state,kind)=>kind==='move'
  ?rules.createAccess(state).legalMoveOptionsForPokemon(recipient,player,opts).map(row=>row.name)
  :rules.createAccess(state).teambuilderAbilityOptionsForPokemon(recipient,opts);
 assert.ok(allowed(game.state,'move').includes('Ember'));
 assert.ok(allowed(game.state,'ability').includes('Blaze'));
 assert.ok(!allowed(overlay('move-embargo'),'move').includes('Ember'));
 assert.ok(allowed(overlay('move-embargo'),'ability').includes('Blaze'));
 assert.ok(allowed(overlay('ability-embargo'),'move').includes('Ember'));
 assert.ok(!allowed(overlay('ability-embargo'),'ability').includes('Blaze'));
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const context=rules.createValidationContext(game.state);
 const withIds=ids=>ids.map(index=>{
  const slot={pokemonRecordId:'p0-'+index,moves:[]};
  if(index===3)Object.assign(slot,{inheritanceDonorId:originalDonor.id,moves:['Ember'],ability:'Blaze'});
  return {...slot,assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot(slot)};
 });
 const legal=half?[0,1,2,3,4,7]:[0,7,8,3,4,6];
 const build={id:'m912',playerId:'p0',series:'Kanto',gym:4,slots:withIds(half?[0,1,4,3,2,7]:[0,7,8,3,4,5])};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 writeTeamFixture(file,game,id=>legal.map(i=>id+'-'+i));
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const illegal=await submit();assert.equal(illegal.status,409);assert.match(illegal.body.error,half?/Half-Monotype/:/Type Clause: Normal/);
 build.slots=withIds(legal);
 build.slots[0].inheritanceDonorId='p1-6';writeTeamFixture(file,game);
 assert.match((await submit()).body.error,/currently owned roster donor/);
 build.slots[0].inheritanceDonorId='p0-7';store.write(file,game);
 assert.match((await submit()).body.error,/one recipient/);
 delete build.slots[0].inheritanceDonorId;store.write(file,game);
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const team=structuredClone(game.state.battleTeams[gymKey].p0);
 const lockedRecipient=team.lockedSlots[3];
 assert.equal(lockedRecipient.selectedBattleSpecies,'Geodude');
 assert.equal(lockedRecipient.setSnapshot.inheritanceDonorId,originalDonor.id);
 assert.equal(lockedRecipient.setSnapshot.ability,'Blaze');
 assert.deepEqual(game.state.pokemonRecords.find(row=>row.id===originalDonor.id),originalDonor);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 assert.match(rules.validateTeam(read(id).state,'p0',build).issues.map(issue=>issue.message).join(' '),/Ember/);
 const restored=await undo(id);assert.equal(restored.status,200,restored.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.equal(rules.validateTeam(read(id).state,'p0',build).valid,true);
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,team);
});

for(const weighted of [false,true])test('M9.11 exhibitions enforce move positions and bind one temporary Ability through Team Lock and payout undo '+(weighted?'weighted':'named'),async()=>{
 const id='m911-exhibitions-'+weighted,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const rules=require('../server-team-rules'),modifiers=['bluntmons-exhibition','alphabet-cup-exhibition','aaa-exhibition'];
 const pokemon=(playerId,index,name='Pikachu')=>({id:`${playerId}-party-${index}`,name,trainerId:playerId,status:'Active',rosterType:'Active'});
 seed(id,3,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players.forEach(player=>{
   player.badgePoints=80;
   g.state.pokemonRecords.push(...Array.from({length:player.id==='p4'?5:6},(_,index)=>pokemon(player.id,index)));
  });
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'m911-'+(++sequence),expectedVersion:read(id).version,...body});
 let selected=false;
 const apply=modifierId=>selected?send('opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-'+modifierId}):send('gym-modifiers',{command:'apply',modifierId,gymKey});
 const denied=await apply(modifiers[0]);assert.equal(denied.status,409);assert.match(denied.body.error,/legal Party for Player 4/);
 let game=read(id);
 const forged=structuredClone(game.state);
 (forged.modifierInstances||=[]).push({id:'forged-aaa',modifierId:'aaa-exhibition',gymKey,status:'active'});
 assert.equal((await request(api+'/state',{state:forged,expectedVersion:game.version},'host','PUT')).status,409);
 game.state.pokemonRecords.push(pokemon('p4',5));
 if(weighted){
  seedRouteSelections(game,modifiers);selected=true;
  const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
  const assessment=selection.assess(selection.catalog.entries.find(r=>r.id===modifiers[0]),{...game.openingFlowLedger.generation,instances:[]},adapters.providersFor(game.state,new Date().toISOString(),game));
  assert.equal(assessment.status,'eligible',assessment.detail);
 }
 store.write(file,game);
 for(const modifier of modifiers){
  const result=weighted?await send('opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-'+modifier}):await apply(modifier);
  assert.equal(result.status,200,result.body.error);
 }
 game=read(id);
 const forgedHolder=structuredClone(game.state);
 forgedHolder.battleTeams={...forgedHolder.battleTeams,[gymKey]:{p0:{locked:false,aaaExhibitionPokemonId:'p0-party-1'}}};
 assert.equal((await request(api+'/state',{state:forgedHolder,expectedVersion:game.version},'host','PUT')).status,409);
 const withModifiers=(state,...ids)=>({...state,modifierInstances:[...state.modifierInstances,...ids.map(modifierId=>({modifierId,gymKey,status:'active'}))]});
 const moves=(state,record,partySlotIndex)=>rules.createAccess(state).legalMoveOptionsForPokemon(record,state.players[0],{partySlotIndex}).map(row=>row.name);
 const a=pokemon('p0',0),eevee=pokemon('p0',7,'Eevee');
 assert.ok(moves(game.state,a,0).includes('Poison Jab'));
 assert.ok(!moves(game.state,a,0).some(name=>['Parabolic Charge','Thunderbolt'].includes(name)));
 assert.ok(moves(game.state,a,2).includes('Thunderbolt'));
 assert.ok(!moves(game.state,a,2).includes('Poison Jab'));
 assert.ok(!moves(game.state,eevee,0).includes('Embargo'));
 const moveEmbargo=withModifiers(game.state,'move-embargo');
 assert.ok(!moves(moveEmbargo,a,0).some(name=>['Poison Jab','Thunderbolt'].includes(name)));
 assert.ok(moves(moveEmbargo,a,2).includes('Thunderbolt'));
 const abilityEmbargo=withModifiers(game.state,'ability-embargo');
 assert.ok(moves(abilityEmbargo,a,0).includes('Poison Jab'));
 assert.deepEqual(rules.createAccess(abilityEmbargo).teambuilderAbilityOptionsForPokemon(a),['Lightning Rod','Static']);
 const abilities=rules.createAccess(withModifiers(game.state,'open-format')).teambuilderAbilityOptionsForPokemon(a);
 assert.ok(abilities.includes('Huge Power'));assert.ok(!abilities.includes('Wonder Guard'));
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const context=rules.createValidationContext(game.state);
 const build={id:'m911',playerId:'p0',series:'Kanto',gym:3,slots:Array.from({length:6},(_,index)=>{
  const slot={pokemonRecordId:pokemon('p0',index).id,moves:index===0?['Poison Jab']:index===2?['Thunderbolt']:['Quick Attack'],ability:index===0?'Intimidate':'Static'};
  return {...slot,assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot(slot)};
 })};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const licensed=withModifiers(game.state,'weather-license');
 licensed.modifierInstances.at(-1).parameters={weather:'Rain'};
 const rain=structuredClone(build);rain.slots[0].ability='Drizzle';rain.slots[1].ability='Drizzle';
 const shared=rules.validateTeam(licensed,'p0',rain);
 assert.equal(shared.valid,true,JSON.stringify(shared.issues));
 assert.deepEqual(new Set(Object.values(shared.abilityLicenseAssignments)),new Set([a.id,'p0-party-1']));
 rain.slots[2].ability='Drizzle';assert.equal(rules.validateTeam(licensed,'p0',rain).valid,false);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 build.slots[0].moves=['Parabolic Charge'];build.slots[1].ability='Levitate';
 // The first slots must also respect Bluntmons on the other four teams.
 writeTeamFixture(file,game,id=>[pokemon(id,0).id]);
 const illegal=await submit();assert.equal(illegal.status,409);assert.match(illegal.body.error,/Parabolic Charge[\s\S]*AAA Exhibition/);
 build.slots[0].moves=['Poison Jab'];build.slots[1].ability='Static';store.write(file,game);
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const lock=structuredClone(game.state.battleTeams[gymKey].p0);
 assert.equal(lock.aaaExhibitionPokemonId,a.id);
 assert.deepEqual(lock.lockedSlots[0].setSnapshot.moves,['Poison Jab']);
 assert.equal(lock.lockedSlots[0].setSnapshot.ability,'Intimidate');
 assert.ok(!rules.createAccess(game.state).teambuilderAbilityOptionsForPokemon(pokemon('p0',1)).includes('Levitate'));
 const forgedLock=structuredClone(game.state);forgedLock.battleTeams[gymKey].p0.aaaExhibitionPokemonId='p0-party-1';
 assert.equal((await request(api+'/state',{state:forgedLock,expectedVersion:game.version},'host','PUT')).status,409);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 assert.ok(moves(read(id).state,a,0).includes('Thunderbolt'));
 assert.match(rules.validateTeam(read(id).state,'p0',build).issues.map(issue=>issue.message).join(' '),/Poison Jab[\s\S]*Intimidate/);
 const restored=await undo(id);assert.equal(restored.status,200,restored.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.equal(rules.validateTeam(read(id).state,'p0',build).valid,true);
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,lock);
});

for(const weighted of [false,true])test('M9.10 rolls a feasible Type Lock, grants free Battle Ready once, and limits injected STAB to the first two Party slots '+(weighted?'selected-permissions':'named'),async()=>{
 const id='m910-party-'+weighted,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const rules=require('../server-team-rules'),ids=['type-lock','battle-ready-week','stabmons-exhibition'];
 seed(id,4,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players.forEach(player=>{
   player.badgePoints=80;
   g.state.pokemonRecords.push(...Array.from({length:player.id==='p4'?5:6},(_,index)=>({
    id:`${player.id}-slot-${index}`,name:'Raikou',trainerId:player.id,status:'Active',rosterType:'Active'
   })));
  });
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'m910-'+(++seq),expectedVersion:read(id).version,...body});
 let selectedOpening=false;
 const stage=(modifierId,command='apply',extras={})=>selectedOpening&&['apply','undo'].includes(command)?
  send('opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId}):
  send('gym-modifiers',{command,modifierId,gymKey,...extras});
 const blocked=await stage('type-lock');
 assert.equal(blocked.status,409);assert.match(blocked.body.error,/No nine-Type roll/);
 let game=read(id);
 game.state.pokemonRecords.push({id:'p4-slot-5',name:'Raikou',trainerId:'p4',status:'Active',rosterType:'Active'});
 if(weighted){
  seedRouteSelections(game,ids);
  const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
  const legal=selection.assess(selection.catalog.entries.find(r=>r.id==='type-lock'),{...game.openingFlowLedger.generation,instances:[]},adapters.providersFor(game.state,new Date().toISOString(),game));
  assert.equal(legal.status,'eligible',legal.detail);
  game.openingFlowLedger.generation.instances.find(r=>r.modifierId==='type-lock').parameters=legal.legalParameters.at(-1);
  selectedOpening=true;
 }
 store.write(file,game);
 for(const modifierId of ids){
  const activated=await stage(modifierId);assert.equal(activated.status,200,activated.body.error);
 }
 const roll=()=>read(id).state.modifierInstances.find(row=>row.modifierId==='type-lock').parameters.types;
 const types=roll();assert.equal(new Set(types).size,9);assert.ok(types.includes('Electric'));
 assert.equal((await stage('type-lock','undo')).status,200);
 assert.equal((await stage('type-lock')).status,200);assert.deepEqual(roll(),types);
 const p0={playerId:'p0',pokemonId:'p0-slot-0'};
 const needed=()=>rules.createValidationContext(read(id).state).teambuilderRequiredBadgePointsForSlot({pokemonRecordId:p0.pokemonId});
 const before=needed();
 assert.equal((await stage('battle-ready-week','choose',{...p0,pokemonId:'p1-slot-0'})).status,409);
 assert.equal((await stage('battle-ready-week','choose',p0)).status,200);assert.equal(needed(),before-1);
 assert.equal((await stage('battle-ready-week','choose',{...p0,pokemonId:'p0-slot-1'})).status,409);
 assert.equal((await stage('battle-ready-week','undo-choice',p0)).status,200);assert.equal(needed(),before);
 assert.equal((await stage('battle-ready-week','choose',p0)).status,200);assert.equal(needed(),before-1);
 game=read(id);
 assert.deepEqual(game.state.moneyLedger,[]);
 const target=game.state.pokemonRecords.find(row=>row.id===p0.pokemonId);
 assert.equal(target.effectBuffs[0].duration,'gym');
 assert.equal(rules.createAccess(game.state).legalMoveOptionsForPokemon(target,game.state.players[0],{partySlotIndex:0})
  .find(row=>row.name==='Thunder Cage').sourceLabel,'STABMons Exhibition');
 const standard={...game.state,modifierInstances:[...game.state.modifierInstances,{modifierId:'move-embargo',gymKey,status:'active'}]};
 assert.ok(!rules.createAccess(standard).legalMoveOptionsForPokemon(target,game.state.players[0],{partySlotIndex:0}).some(row=>row.name==='Thunder Cage'));
 const {Dex}=require('pokemon-showdown');
 const knownTier=rules.createValidationContext(game.state).battleTierForSpecies;
 const offType=Dex.species.all().find(form=>form.exists&&form.num>0&&!form.forme&&form.types.length===1&&!types.includes(form.types[0])
  &&knownTier(form.name)).name;
 game.state.pokemonRecords.push({id:'off-type',name:offType,trainerId:'p0',status:'Active',rosterType:'Active'});
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const build={id:'exhibition-build',playerId:'p0',series:'Kanto',gym:4,slots:[]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=rules.createValidationContext(game.state);
 const save=(illegal=false)=>{
  build.slots=Array.from({length:6},(_,index)=>{
   const slot={pokemonRecordId:illegal&&index===5?'off-type':'p0-slot-'+index,moves:index===(illegal?2:1)?['Thunder Cage']:[]};
   return {...slot,assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot(slot)};
  });
  writeTeamFixture(file,game,id=>[0,1,2,3,4,5].map(i=>id+'-slot-'+i));
 };
 save(true);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const denied=await submit();assert.equal(denied.status,409);assert.match(denied.body.error,/Thunder Cage[\s\S]*Type Lock/);
 save();
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const snapshot=structuredClone(game.state.battleTeams[gymKey].p0);
 assert.deepEqual(snapshot.lockedSlots[1].setSnapshot.moves,['Thunder Cage']);
 assert.equal(snapshot.lockedSlots[0].assignedBadgePoints,before-1);
 assert.equal((await stage('battle-ready-week','undo-choice',p0)).status,409);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const paidState=read(id).state;
 assert.ok(paidState.modifierInstances.every(row=>row.status==='expired'));
 assert.match(rules.validateTeam(paidState,'p0',build).issues.map(issue=>issue.message).join(' '),/Thunder Cage/);
 assert.equal(rules.createValidationContext({...paidState,gym:5}).teambuilderRequiredBadgePointsForSlot({pokemonRecordId:p0.pokemonId}),
  rules.createValidationContext({...paidState,gym:5,pokemonRecords:paidState.pokemonRecords.map(row=>({...row,effectBuffs:[]}))}).teambuilderRequiredBadgePointsForSlot({pokemonRecordId:p0.pokemonId}));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,snapshot);
 assert.deepEqual(roll(),types);
});

for(const mode of ['named','weighted','roulette'])for(const creep of [true,false])test(`M9.9 Power ${creep?'Creep':'Recession'} changes Badge costs at Team Lock and reverses at End Shopping (${mode})`,async()=>{
 const weighted=mode==='weighted';
 const id=(creep?'m99-creep':'m99-recession')+'-'+mode,gymKey='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const modifierId=creep?'power-creep':'power-recession';
 const forms=require('../team-form-rules'),rules=require('../server-team-rules');
 seed(id,2,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players=g.state.players.slice(0,3);
  g.state.battleRecords=g.state.battleRecords.filter(row=>[row.player1Id,row.player2Id].every(id=>['p0','p1','p2'].includes(id)));
  if(weighted)seedRouteSelections(g,[modifierId]);
  g.state.pokemonRecords=[{id:'tier-pokemon',name:creep?'Pikachu':'Ivysaur',trainerId:'p0',status:'Active',rosterType:'Active'}];
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'power-'+(++seq),expectedVersion:read(id).version,...body});
 const apply=which=>weighted&&which===modifierId?
  send('opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-'+which}):
  send('gym-modifiers',{command:'apply',gymKey,modifierId:which});
 if(mode==='roulette'){
  const staged=read(id);
  applyRoulettePartyClause(staged,gymKey,modifierId);
  store.write(file,staged);
 }else{
  assert.equal((await apply(modifierId)).status,200);
  if(!weighted)assert.equal((await apply(creep?'power-recession':'power-creep')).status,409);
 }
 let game=read(id);
 assert.equal(forms.gymNaturalTier(game.state),creep?'Safari':'LC');
 const forged=structuredClone(game.state);forged.modifierInstances.push({id:'bogus',modifierId:creep?'power-recession':'power-creep',gymKey,status:'active'});
 assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,forged),/server commands/);
 if(weighted)game.openingFlowLedger.stage='complete';
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slot={pokemonRecordId:'tier-pokemon',assignedBadgePoints:0,moves:[]};
 const build={id:'tier-build',playerId:'p0',series:'Kanto',gym:2,slots:[slot]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 writeTeamFixture(file,game);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 assert.equal(rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot),creep?0:1);
 if(!creep){
  const denied=await submit();assert.equal(denied.status,409);assert.match(denied.body.error,/Badge/);
  slot.assignedBadgePoints=1;store.write(file,game);
 }
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].effectiveTierCap,creep?'Safari':'LC Elite');
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 game=read(id);
 assert.equal(forms.gymNaturalTier(game.state),creep?'Safari':'LC');
 assert.equal(require('../metamorphosis-authority').replacements(game.state).ceiling,creep?'Safari Elite':'LC Elite');
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 store.write(file,game);
 const end=structuredClone(game.state);end.phaseState[gymKey].flowState='endGym';
 end.log.unshift({id:'m99-tier-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const settled=await request(api+'/state',{state:require('../route-private-runtime').project(end,game,'host'),expectedVersion:game.version},'host','PUT');
 assert.equal(settled.status,200,settled.body.error);
 assert.equal(forms.gymNaturalTier(read(id).state),'LC Elite');
 const corrected=await send('undo',{command:'undo',decisionId:'m99-tier-end'});assert.equal(corrected.status,200,corrected.body.error);
 assert.equal(forms.gymNaturalTier(read(id).state),creep?'Safari':'LC');
});

// Linked rooms must have finished Actions before the later transition gates run.
function seedCompletedActions(state){
  const timing=require('../provisional-declaration-runtime'),gym=timing.actionGymState(state,{create:true});
  for(const {id} of state.players){
    const remaining=timing.actionAllowance(state,id)-timing.actionUsed(gym,id,state);
    for(let i=0;i<remaining;i++)(gym.playerVisits[id]??=[]).push({id:id+'-visit-'+i,playerId:id,locationId:'routes',actionCost:1});
  }
  assert.equal(timing.actionDecisionContext(state).allComplete,true);
}
for(const mode of ['named','roulette','resumed'])test('M9.9 Restricted List locks private picks, reveals exact targets together and expires reversibly '+mode,async()=>{
 const roulette=mode==='roulette',inAction=mode!=='named';
 const id='m99-restricted-'+mode,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../token-control-effects'),options={series:'Kanto',gym:3,phase:'start'};
 seed(id,3,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
  g.state.pokemonRecords=g.state.players.flatMap(player=>['Pikachu','Pikachu','Pikachu'].map((name,index)=>({
   id:`${player.id}-pk-${index}`,trainerId:player.id,name,status:'Active',rosterType:'Active'
  })));
  effects.resolveSubstitutePlacement(g.state,{sourceEffectId:'m99-substitute',targetPokemonId:'p1-pk-1',requiredOwnerPlayerId:'p1'},options);
  if(roulette)applyRoulettePartyClause(g,gymKey,'restricted-list');
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(route,body,user='host')=>request(api+'/'+route,{requestId:'list-'+(++seq),expectedVersion:read(id).version,...body},user);
 const modifier=(command,modifierId='restricted-list')=>send('gym-modifiers',{command,modifierId,gymKey});
 const choose=(playerId,pokemonIds,user='host')=>send('gym-modifiers',{command:'choose',modifierId:'restricted-list',gymKey,playerId,pokemonIds},user);
 if(!roulette){
  assert.equal((await modifier('apply','ceasefire')).status,200);
  assert.equal((await modifier('apply')).status,200);
  const suppressed=await choose('p0',['p1-pk-0','p1-pk-1']);
  assert.equal(suppressed.status,409);assert.match(suppressed.body.error,/Ceasefire/);
  if(mode==='resumed'){
   const view=(await request(api+'/state',null,'host','GET')).body.state;
   view.currentPhase='action';view.phaseState[gymKey]={currentPhase:'action'};
   const enter=await request(api+'/state',{state:view,expectedVersion:read(id).version},'host','PUT');
   assert.equal(enter.status,200,enter.body.error);
   const game=read(id),ceasefire=game.state.modifierInstances.find(row=>row.modifierId==='ceasefire');
   require('../modifier-roulette-effects').apply(game,{removeId:ceasefire.id},'2026-12-10T12:00:00Z');
   seedCompletedActions(game.state);
   store.write(file,game);
  }else assert.equal((await modifier('undo','ceasefire')).status,200);
 }
 const pending=read(id);
 const moved=structuredClone(pending.state);moved.currentPhase=inAction?'battle':'action';moved.phaseState[gymKey].currentPhase=moved.currentPhase;
 const blocked=await request(api+'/state',{state:require('../route-private-runtime').project(moved,pending,'host'),expectedVersion:pending.version},'host','PUT');
 assert.equal(blocked.status,409);assert.match(blocked.body.error,/Complete Restricted List/);
 assert.equal((await choose('p0',['p0-pk-0','p1-pk-1'])).status,409);
 assert.equal((await choose('p0',['p1-pk-0','p1-pk-0'])).status,409);
 assert.equal((await choose('p1',['p2-pk-0','p2-pk-1'])).status,403);
 assert.equal((await choose('p0',['p1-pk-0','p1-pk-1'])).status,200);
 let guest=await request(api+'/state',null,'guest','GET');
 assert.equal(guest.body.privateGameplay.restrictedList.submitted,1);
 assert.equal(guest.body.privateGameplay.restrictedList.reveal,undefined);
 assert.deepEqual(guest.body.privateGameplay.restrictedList.owners.map(row=>[row.playerId,row.pokemonIds]),[['p1',[]]]);
 assert.ok(!read(id).state.lingeringStatuses.some(row=>row.payload?.restrictedList));
 assert.equal((await send('gym-modifiers',{command:'reopen',modifierId:'restricted-list',gymKey,playerId:'p0'})).status,200);
 const selections=[
  ['p0',['p1-pk-0','p1-pk-1'],'host'],['p1',['p2-pk-0','p2-pk-1'],'guest'],
  ['p2',['p1-pk-0','p0-pk-0'],'host'],['p3',['p4-pk-0','p4-pk-1'],'host'],['p4',['p3-pk-0','p3-pk-1'],'host']
 ];
 for(const [playerId,pokemonIds,user] of selections){
  const chosen=await choose(playerId,pokemonIds,user);assert.equal(chosen.status,200,chosen.body.error);
 }
 guest=await request(api+'/state',null,'guest','GET');
 const revealed=guest.body.state.modifierInstances.find(row=>row.modifierId==='restricted-list').parameters.reveal;
 assert.deepEqual(revealed.find(row=>row.pokemonId==='p1-pk-0').voters,['p0','p2']);
 assert.equal(revealed.find(row=>row.pokemonId==='p1-pk-1').prevented,true);
 let game=read(id);
 const statuses=state=>state.lingeringStatuses.filter(row=>row.payload?.restrictedList);
 assert.equal(statuses(game.state).filter(row=>row.targetPokemonId==='p1-pk-0').length,1);
 assert.equal(statuses(game.state).some(row=>row.targetPokemonId==='p1-pk-2'),false);
 if(inAction){
  const before=structuredClone(game.state.lingeringStatuses),rouletteEffects=require('../modifier-roulette-effects');
  const source=game.state.modifierInstances.find(row=>row.modifierId==='restricted-list');
  const removed=rouletteEffects.apply(game,{removeId:source.id},'2026-12-10T12:00:00Z');
  assert.ok(statuses(game.state).every(row=>row.status==='expired'));
  assert.deepEqual(game.state.lingeringStatuses.filter(row=>!row.payload?.restrictedList),before.filter(row=>!row.payload?.restrictedList));
  rouletteEffects.reverse(game,JSON.parse(JSON.stringify(removed)));
  assert.deepEqual(game.state.lingeringStatuses,before);
  store.write(file,game);
 }else{
  const reversal=require('../modifier-facility-commands').execute(game,'host',{
   command:'undo',modifierId:'restricted-list',gymKey,requestId:'m99-reverse-opening',expectedVersion:game.version
  },{now:'later'});
  assert.equal(reversal.ok,true,reversal.reason);
  assert.deepEqual(reversal.game.state.lingeringStatuses,pending.state.lingeringStatuses);
 }
 const forged=structuredClone(game.state);forged.lingeringStatuses=forged.lingeringStatuses.filter(row=>!row.payload?.restrictedList);
 assert.match(require('../modifier-restricted-list').snapshotConflict(game,forged),/server commands/);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const build={id:'list-build',playerId:'p0',series:'Kanto',gym:3,slots:[{pokemonRecordId:'p0-pk-0',moves:[]}]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 writeTeamFixture(file,game);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const denied=await submit();assert.equal(denied.status,409);assert.match(denied.body.error,/restricted/);
 build.slots[0].pokemonRecordId='p0-pk-2';store.write(file,game);
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(statuses(read(id).state).every(row=>row.status==='expired'));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(statuses(read(id).state),statuses(game.state));
});

for(const missing of [false,true])test('Rule Echo Restricted List rechecks nominations and protections '+(missing?'with no surviving targets':'through Team Lock and payout correction'),async()=>{
 const id='echo-restricted-'+missing,gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,5,g=>{
  seedPreviousEcho(g,'restricted-list');
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=40;
  g.state.pokemonRecords=['marked','spare','shielded'].map((id,i)=>({id,name:'Pikachu',trainerId:i===2?'p1':'p0',status:missing&&i!==1?'Released':'Active',rosterType:'Active'}));
  const ballots=[{playerId:'p0',pokemonIds:['shielded','gone']},{playerId:'p1',pokemonIds:['marked']},{playerId:'p2',pokemonIds:['marked']},
    {playerId:'p3',pokemonIds:[]},{playerId:'p4',pokemonIds:[]}];
  g.modifierEffectLedger={instances:[{id:'original',modifierId:'restricted-list',gymKey:'Kanto:G4',status:'expired',ballots,
    reveal:[{pokemonId:'shielded',voters:['p0']},{pokemonId:'gone',voters:['p0']},{pokemonId:'marked',voters:['p1','p2']}]}],receipts:[],events:[]};
  if(!missing)require('../token-control-effects').resolveSubstitutePlacement(g.state,{sourceEffectId:'shield',targetPokemonId:'shielded',requiredOwnerPlayerId:'p1'},{series:'Kanto',gym:5,phase:'start'});
 });
 const send=(route,body)=>request(api+'/'+route,{requestId:body.command,expectedVersion:read(id).version,...body});
 const body={command:'start',profile:'weighted',gymKey};
 const opened=await send('opening-flow',body);assert.equal(opened.status,200,opened.body.error);
 assert.equal((await send('opening-flow',body)).body.duplicate,true);
 let g=read(id);assert.equal(g.openingFlowLedger.generation.startingLoad,missing?0:1);
 if(missing){assert.ok(!g.state.modifierInstances?.some(r=>r.modifierId==='restricted-list'));return;}
 const source=g.state.modifierInstances.find(r=>r.modifierId==='restricted-list');
 assert.equal(source.ballots,undefined);assert.equal(source.restrictionChanges,undefined);
 assert.deepEqual(source.parameters.reveal.map(r=>[r.pokemonId,r.voters,r.prevented]),[['shielded',['p0'],true],['marked',['p1','p2'],false]]);
 const statuses=g=>g.state.lingeringStatuses.filter(row=>row.sourceEffectId===source.id&&row.payload?.restrictedList);
 assert.deepEqual(statuses(g).map(row=>row.targetPokemonId),['marked']);
 g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';
 g.state.currentPhase='battle';g.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const build={id:'list-build',playerId:'p0',series:'Kanto',gym:5,slots:[{pokemonRecordId:'marked',moves:[]}]};
 g.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};writeTeamFixture(file,g);
 const lock=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const denied=await lock();assert.equal(denied.status,409);assert.match(denied.body.error,/restricted/);
 build.slots[0].pokemonRecordId='spare';store.write(file,g);const locked=await lock();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 g=read(id);const active=statuses(g);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(statuses(read(id))[0].status,'expired');
 const undone=await undo(id);assert.equal(undone.status,200,undone.body.error);assert.deepEqual(statuses(read(id)),active);
});

test('M9.9 Restricted List takes the one available target and counts empty seats as submitted',async()=>{
 const id='m99-shortfall',gymKey='Kanto:G3',api='/api/games/'+id;
 seed(id,3,g=>{
  g.state.players=g.state.players.slice(0,2);
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.pokemonRecords=[{id:'only-target',trainerId:'p1',name:'Pikachu',status:'Active',rosterType:'Active'}];
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const stage=body=>request(api+'/gym-modifiers',{modifierId:'restricted-list',gymKey,requestId:'short-'+(++seq),expectedVersion:read(id).version,...body});
 const open=await stage({command:'apply'});assert.equal(open.status,200,open.body.error);
 assert.equal(open.body.restrictedList.submitted,1);
 assert.equal(open.body.restrictedList.owners.find(row=>row.playerId==='p0').required,1);
 assert.equal((await stage({command:'choose',playerId:'p0',pokemonIds:[]})).status,409);
 const chosen=await stage({command:'choose',playerId:'p0',pokemonIds:['only-target']});assert.equal(chosen.status,200,chosen.body.error);
 assert.deepEqual(chosen.body.restrictedList.reveal.map(row=>row.pokemonId),['only-target']);
});

for(const mode of ['named','weighted','roulette'])test('M9.8 Open Format grants Apex customization under both Embargoes and preserves it past Gym end '+mode,async()=>{
 const weighted=mode==='weighted',roulette=mode==='roulette';
 const id='m98-customization-'+mode,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const policy=require('../encounter-customization-rules'),rules=require('../server-team-rules');
 const training=require('../frontier-training-commands'),timing=require('../provisional-declaration-runtime');
 const modifiers=['open-format','move-embargo','ability-embargo'];
 seed(id,3,g=>{
  g.state.testingTools={freeMode:true};if(weighted)seedRouteSelections(g,modifiers);g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players=g.state.players.slice(0,3);
  g.state.battleRecords=g.state.battleRecords.filter(row=>[row.player1Id,row.player2Id].every(id=>['p0','p1','p2'].includes(id)));
  Object.assign(g.state.players[0],{badgePoints:20,balance:20000});
  g.state.pokemonRecords=[{id:'custom-party',name:'Pikachu',trainerId:'p0',naturalTier:'Great',status:'Active',rosterType:'Active'}];
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'customization-'+(++sequence),expectedVersion:read(id).version,...body});
 const stage=(modifierId,command='apply')=>weighted?
   send('opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId}):
   send('gym-modifiers',{command,gymKey,modifierId});
 const offers=require('../frontier-training-data');
 const rewardOptions=(g,offerId)=>training.options(g.state,g.state.pokemonRecords[0],offers.find(offer=>offer.id===offerId));
 assert.ok(!rewardOptions(read(id),'ability-injection').some(row=>row.name==='Huge Power'));
 assert.ok(!rewardOptions(read(id),'move-injection').some(row=>row.name==='Fishious Rend'));
 if(!roulette)for(const modifierId of modifiers){
  assert.equal((await stage(modifierId)).status,200);
  assert.equal((await stage(modifierId,'undo')).status,200);
  assert.equal((await stage(modifierId)).status,200);
 }
 let game=read(id);
 if(roulette)for(const modifierId of modifiers)applyRoulettePartyClause(game,gymKey,modifierId);
 assert.ok(!rewardOptions(game,'ability-injection').some(row=>row.name==='Wonder Guard'));
 assert.ok(!rewardOptions(game,'move-injection').some(row=>row.name==='Helping Hand'));
 // This fixture resumes in Action Phase after opening setup has finished.
 if(weighted)game.openingFlowLedger.stage='complete';
 game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
 timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['p0'];
 assert.equal(timing.reserveDestination(game.state,{playerId:'p0',locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,requestId:'frontier'},'now').ok,true);
 game.frontierReplay={[JSON.stringify(['Kanto',3,'p0',1])]:['ability-injection','move-injection','day-care']};
 store.write(file,game);
 const frontier=(command,body={})=>send('frontier',{command,playerId:'p0',...body});
 const entered=await frontier('enter',{pokemonId:'custom-party'});assert.equal(entered.status,200,entered.body.error);
 for(const [offerId,name] of [['ability-injection','Huge Power'],['move-injection','Fishious Rend']]){
  const purchased=await frontier('purchase',{offerId,useCredit:false,category:''});assert.equal(purchased.status,200,purchased.body.error);
  const index=read(id).state.actionServiceSessions[0].pending.choices[0].options.findIndex(row=>row.name===name);
  assert.ok(index>=0,name);
  const granted=await frontier('resolve',{choiceIndex:index});assert.equal(granted.status,200,granted.body.error);
 }
 game=read(id);
 const grants=game.state.pokemonRecords[0].effectBuffs.filter(row=>['moveGrant','abilityGrant'].includes(row.type));
 assert.ok(grants.every(row=>row.duration==='permanent'));
 if(roulette){
  const effects=require('../modifier-roulette-effects');
  const removed=effects.apply(game,{removeId:'roulette-open-format'},'2026-12-10T12:00:00Z');
  assert.ok(!rewardOptions(game,'ability-injection').some(row=>row.name==='Huge Power'));
  assert.deepEqual(game.state.pokemonRecords[0].effectBuffs.filter(row=>['moveGrant','abilityGrant'].includes(row.type)),grants);
  effects.reverse(game,JSON.parse(JSON.stringify(removed)));
 }
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym:3,slots:[{pokemonRecordId:'custom-party',moves:['Fishious Rend'],ability:'Huge Power'}]};
 build.slots[0].assignedBadgePoints=rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(build.slots[0]);
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 store.write(file,game);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const denied=await submit();assert.equal(denied.status,409);assert.match(denied.body.error,/Move Embargo[\s\S]*Ability Embargo/);
 assert.deepEqual(read(id).state.teambuilder.buildsByPlayerId.p0[0],build);
 const custom=structuredClone(build);
 Object.assign(build.slots[0],{moves:['Quick Attack'],ability:'Static'});store.write(file,game);
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 game=read(id);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 game=read(id);
 assert.ok(policy.active(game.state,'open-format'));
 assert.ok(!policy.embargoed(game.state,'move')&&!policy.embargoed(game.state,'ability'));
 assert.equal(rules.validateTeam(game.state,'p0',custom).valid,true);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.ok(policy.embargoed(read(id).state,'move')&&policy.embargoed(read(id).state,'ability'));
 const repaid=await pay(id,{requestId:'payout-after-undo'});assert.equal(repaid.status,200,repaid.body.error);
 game=read(id);
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,game);
 const end=structuredClone(game.state);end.phaseState[gymKey].flowState='endGym';
 end.log.unshift({id:'m98-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const settled=await request(api+'/state',{state:require('../route-private-runtime').project(end,game,'host'),expectedVersion:game.version},'host','PUT');
 assert.equal(settled.status,200,settled.body.error);
 game=read(id);
 assert.ok(!policy.active(game.state,'open-format'));
 assert.ok(!rewardOptions(game,'ability-injection').some(row=>row.name==='Huge Power'));
 assert.equal(rules.validateTeam(game.state,'p0',custom).valid,true);
 assert.deepEqual(game.state.pokemonRecords[0].effectBuffs.filter(row=>['moveGrant','abilityGrant'].includes(row.type)),grants);
 const reversed=await send('undo',{command:'undo',decisionId:'m98-end'});
 assert.equal(reversed.status,200,reversed.body.error);
 assert.ok(policy.active(read(id).state,'open-format'));
});

for(const mode of ['named','weighted','echo','roulette'])for(const fresh of [true,false])test(`M9.7 ${fresh?'Fresh Faces':'Old Reliables'} uses exact prior Party records and Prospect Showcase pays once from lineups (${mode})`,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',roulette=mode==='roulette';
 const id=(fresh?'m97-fresh':'m97-old')+'-'+mode,previousGymKey='Kanto:G3',gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const modifierId=fresh?'fresh-faces':'old-reliables';
 const names=['Pikachu','Eevee','Oddish','Squirtle','Charmander','Gastly','Pikachu','Eevee','Pidgey','Gible'];
 const ids=(playerId,indices)=>indices.map(index=>playerId+'-party-'+index);
 const slots=selected=>selected.map(pokemonRecordId=>({pokemonRecordId}));
 const oldIndices=[0,1,2,3,4,5];
 const rosterIndices=[...oldIndices,6,7,8,9];
 const ownerLineup=(playerId,indices)=>ids(playerId,indices).map(pokemonId=>({pokemonId}));
 const lineupRecords=(players,gym,indices)=>players.flatMap((player,index)=>players.slice(index+1).map(other=>({
  id:`g${gym}-${player.id}-${other.id}`,series:'Kanto',gym,player1Id:player.id,player2Id:other.id,winnerId:player.id,
  player1Differential:2,player2Differential:-2,player1Pokemon:ownerLineup(player.id,indices(player.id)),
  player2Pokemon:ownerLineup(other.id,indices(other.id))
 })));
 seed(id,4,g=>{
  const state=g.state;
  state.testingTools={freeMode:true};state.currentPhase=roulette?'action':'start';state.phaseState[gymKey]={currentPhase:state.currentPhase};
  state.phaseState[previousGymKey]={currentPhase:'shop'};
  state.gymResults=[{key:previousGymKey,series:'Kanto',gym:3,finalizedAt:'2026-11-30'}];
  state.battleRecords.push(...lineupRecords(state.players,3,()=>oldIndices));
  state.battleTeams={[previousGymKey]:Object.fromEntries(state.players.map(player=>[player.id,{locked:true,lockedSlots:slots(ids(player.id,oldIndices))}]))};
  state.players.forEach(player=>{
   player.badgePoints=30;
   state.pokemonRecords.push(...names.map((name,index)=>({id:ids(player.id,[index])[0],name,trainerId:player.id,
    status:'Active',rosterType:'Active',firstCaughtSeries:'Kanto',firstCaughtGym:index===6&&player.id!=='p4'?2:index===9?4:1})));
  });
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'party-history-'+(++sequence),expectedVersion:read(id).version,...body});
 let historySelected=false;
 const stage=(which,command='apply')=>historySelected&&which===modifierId?send('opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+which}):send('gym-modifiers',{command,gymKey,modifierId:which});
 const effects=require('../modifier-roulette-effects'),effectNow='2026-12-08T12:00:00Z';
 const addRoulette=(game,modifierId,options={})=>effects.apply(game,{addModifierId:modifierId,instanceId:'roulette-'+modifierId,...options},effectNow);
 const expectRejected=(game,modifierId,error=/not eligible for this Gym/,options)=>{
  const before=structuredClone(game);
  assert.throws(()=>addRoulette(game,modifierId,options),error);
  assert.deepEqual(game,before);
 };
 if(roulette)expectRejected(read(id),modifierId);
 else{
  const missing=await stage(modifierId);
  assert.equal(missing.status,409);assert.match(missing.body.error,/verified previous Battle Party/);
 }
 const adapters=require('../opening-modifier-adapters');
 const prospectEligibility=state=>adapters.providers['prospect-showcase'].inspect(adapters.context(state)).status;
 assert.equal(prospectEligibility(read(id).state),'ineligible');
 if(roulette)expectRejected(read(id),'prospect-showcase');
 else{
  const noProspect=await stage('prospect-showcase');
  assert.equal(noProspect.status,409);assert.match(noProspect.body.error,/every Trainer to own/);
 }
 let game=read(id);
 game.battlePreparationReceipts=[{gymId:previousGymKey,requestId:'previous-preview',broughtPokemonByPlayer:game.state.players
  .map(player=>({playerId:player.id,pokemonIds:ids(player.id,oldIndices)}))}];
 game.state.pokemonRecords.find(row=>row.id==='p4-party-6').firstCaughtGym=3;
 const blockedIds=ids('p4',fresh?[9]:[0,1,2,3]);
 game.state.pokemonRecords.filter(row=>blockedIds.includes(row.id)).forEach(row=>{row.ruleStatus='Banned';});
 store.write(file,game);
 const engine=require('../modifier-selection');
 const assessHistory=g=>engine.assess(engine.catalog.entries.find(row=>row.id===modifierId),
   {gym:4,gymKey,context:adapters.context(g.state),instances:[]},adapters.providersFor(g.state,new Date().toISOString(),g));
 assert.equal(assessHistory(game).status,'ineligible');
 if(carried){
   const blocked=structuredClone(game);
   seedPreviousEcho(blocked,modifierId,{previousGymKey:'Kanto:G2'});
   Object.assign(blocked.state.gymResults[0],{series:'Kanto',gym:3});
   const started=require('../opening-flow-commands').execute(blocked,'host',{command:'start',profile:'weighted',gymKey,
     requestId:'blocked-echo',expectedVersion:blocked.version},{now:'2026-12-01T00:00:00Z'});
   assert.ok(started.ok,started.reason);
   assert.ok(!started.game.openingFlowLedger.generation.instances.some(row=>row.modifierId===modifierId));
 }
 if(roulette)expectRejected(game,modifierId);
 else{
  const impossible=await stage(modifierId);
  assert.equal(impossible.status,409);assert.match(impossible.body.error,new RegExp(fresh?'Fresh Faces':'Old Reliables'));
 }
 game.state.pokemonRecords.filter(row=>blockedIds.includes(row.id)).forEach(row=>{delete row.ruleStatus;});
 store.write(file,game);
 if(weighted){
   assert.equal(assessHistory(game).status,'eligible');
   seedRouteSelections(game,[modifierId,'prospect-showcase']);game.state.testingTools.freeMode=true;store.write(file,game);historySelected=true;
 }
 if(carried){
   seedPreviousEcho(game,modifierId,{previousGymKey:'Kanto:G2'});
   Object.assign(game.state.gymResults[0],{series:'Kanto',gym:3});store.write(file,game);
   await startEchoOpening(id,gymKey);
 }
 const opposite=fresh?'old-reliables':'fresh-faces';
 if(roulette){
  expectRejected(game,modifierId,/parameters are no longer eligible/,{parameters:{previousGymKey:'Kanto:G2'}});
  addRoulette(game,modifierId);
  expectRejected(game,opposite);
  const beforeChange=structuredClone(game);
  const change=addRoulette(game,opposite,{removeId:'roulette-'+modifierId});
  assert.deepEqual(game.state.modifierInstances.find(row=>row.modifierId===opposite).parameters,{previousGymKey});
  effects.reverse(game,JSON.parse(JSON.stringify(change)));
  assert.deepEqual(game,beforeChange);
  addRoulette(game,'prospect-showcase');
  store.write(file,game);
 }else{
  for(const which of (carried?['prospect-showcase']:[modifierId,'prospect-showcase'])){
   let result;
   if(weighted&&which==='prospect-showcase'){
    game=read(id);assert.equal(prospectEligibility(game.state),'eligible');
    result=await send('opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-'+which});
   }else result=await stage(which);
   assert.equal(result.status,200,result.body.error);
  }
  const conflict=await stage(opposite);
  assert.equal(conflict.status,409);assert.match(conflict.body.error,/cannot coexist/);
  if(!carried){
   assert.equal((await stage(modifierId,'undo')).status,200);
   assert.equal((await stage(modifierId)).status,200);
  }
 }
 game=read(id);
 assert.deepEqual(game.state.modifierInstances.find(row=>row.modifierId===modifierId).parameters,{previousGymKey});
 if(roulette){
  assert.deepEqual(game.modifierEffectLedger.instances.find(row=>row.modifierId===modifierId).parameters,{previousGymKey});
  const projected=structuredClone(game.state);
  projected.modifierInstances.find(row=>row.modifierId===modifierId).parameters.previousGymKey='Kanto:G2';
  assert.match(require('../modifier-resource-grant-commands').snapshotConflict(game,projected),/requires server commands/);
 }
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym:4,slots:[]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=require('../server-team-rules').createValidationContext(game.state);
 const saveBuild=indices=>{
  build.slots=slots(ids('p0',indices));build.slots.forEach(slot=>{slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot);});
  writeTeamFixture(file,game,id=>ids(id,indices));
 };
 saveBuild(fresh?[0,1,2,6,7,8]:[0,1,6,7,8,9]);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const illegal=await submit();assert.equal(illegal.status,409);assert.match(illegal.body.error,/returning Pokémon/);
 const selected=fresh?[0,1,6,7,8,9]:[0,1,2,6,7,8];
 saveBuild(selected);
 const locked=await submit();assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 assert.deepEqual(game.state.battleTeams[gymKey].p0.selected,ids('p0',selected));
 const forged=structuredClone(game.state);
 forged.pokemonRecords.find(row=>row.id==='p0-party-0').firstCaughtGym=2;
 assert.match(require('../roster-commands').snapshotConflict(game,forged),/acquisition history/);
 const finalIndices=playerId=>playerId==='p0'?selected:oldIndices;
 for(const player of game.state.players.slice(1)){
  const party=player.id==='p1'?[...oldIndices,6]:finalIndices(player.id);
  game.state.battleTeams[gymKey][player.id]={locked:true,lockedSlots:slots(ids(player.id,party))};
 }
 game.state.battleRecords=game.state.battleRecords.filter(row=>row.gym===3).concat(lineupRecords(game.state.players,4,finalIndices));
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const keptMoney=game.state.players.map(player=>player.balance);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const settled=read(id);
 const awards=settled.gymPayments.payments[0].result.placements;
 assert.equal(awards.find(row=>row.playerId==='p0').modifierMoney,750);
 assert.equal(awards.find(row=>row.playerId==='p1').modifierMoney,0);
 assert.equal(settled.state.moneyLedger.find(row=>row.playerId==='p0').modifierPayout[0].amount,750);
 if(roulette)assert.equal(awards.find(row=>row.playerId==='p0').modifierPayout[0].modifierId,'roulette-prospect-showcase');
 assert.ok(settled.state.modifierInstances.every(row=>row.status==='expired'));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 const restored=read(id);
 assert.deepEqual(restored.state.players.map(player=>player.balance),keptMoney);
 assert.ok(restored.state.modifierInstances.every(row=>row.status==='active'));
 assert.deepEqual(restored.state.battleTeams[gymKey].p0.selected,ids('p0',selected));
});

test('M9.7 Prospect Showcase uses actual old-route acquisition timing and excludes this Gym and recalled Legacy records',()=>{
 const playerId='p0',id='prospect',gymKey='Kanto:G4';
 const pokemon={id,trainerId:playerId,firstCaughtSeries:'Kanto',firstCaughtGym:1,
  routeEncounterMetadata:{seriesId:'Kanto',routeNumber:1,acquiredGym:2}};
 const state={series:'Kanto',gym:4,pokemonRecords:[pokemon],battleTeams:{[gymKey]:{p0:{locked:true,lockedSlots:[{pokemonRecordId:id}]}}}};
 const bonus=()=>require('../modifier-party-history').prospectBonus(state,[{player1Id:playerId,player1Pokemon:[{pokemonId:id}]}],playerId);
 assert.equal(bonus(),750);
 pokemon.routeEncounterMetadata.acquiredGym=3;assert.equal(bonus(),750);
 pokemon.routeEncounterMetadata.acquiredGym=4;assert.equal(bonus(),0);
 pokemon.routeEncounterMetadata={seriesId:'Kanto',acquiredGym:3,legacyPokemonId:id,previousRouteEncounterMetadata:null};
 assert.equal(bonus(),0);
});

for(const mode of ['weighted','Rule Echo','Roulette'])test(mode+' Clean Sweep pays only qualifying wins and restores balances on payout undo',async()=>{
 const gym=mode==='Rule Echo'?5:1,id=(mode==='Rule Echo'?'echo':mode.toLowerCase())+'-clean-sweep',gymKey='Kanto:G'+gym,file=path.join(root,'games',id+'.json');
 seed(id,gym,g=>{
   g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
   if(mode==='Rule Echo')seedPreviousEcho(g,'clean-sweep');
   else if(mode==='weighted')seedRouteSelections(g,['clean-sweep']);
   else applyRoulettePartyClause(g,gymKey,'clean-sweep');
   for(const b of g.state.battleRecords){
     const losses=b.player1Id==='p0'&&b.player2Id==='p1'?2:3;
     b.player1Pokemon=Array.from({length:6},(_,i)=>({pokemonId:b.player1Id+'-'+i,alive:i>=losses}));
   }
 });
 if(mode==='Rule Echo')await startEchoOpening(id,gymKey);
 if(mode==='weighted'){
  const r=await request('/api/games/'+id+'/opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-clean-sweep',requestId:'activate',expectedVersion:1});
  assert.equal(r.status,200,r.body.error);
 }
 const g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 if(g.openingFlowLedger)g.openingFlowLedger.stage='complete';
 store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'expired');
 const rows=read(id).gymPayments.payments[0].result.placements;
 for(const row of rows){
   const award=row.modifierPayout.find(p=>p.modifierId===g.state.modifierInstances[0].id);
   assert.equal(award.amount,row.playerId==='p0'?1000:0);
 }
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
 assert.equal(read(id).state.modifierInstances[0].status,'active');
 const replay=await pay(id,{requestId:'clean-sweep-replay'});assert.equal(replay.status,200,replay.body.error);
 assert.deepEqual(read(id).gymPayments.payments.find(payment=>!payment.undone).result.placements,rows);
});
for(const weighted of [false,true])test('M9.6 validates live roster eligibility and final Party typing, then pays and reverses Clean Sweep '+(weighted?'weighted':'named'),async()=>{
 const id='m96-party-'+weighted,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const roster=['Venusaur','Sableye','Pawmot','Abomasnow','Garchomp','Kingambit','Eevee'];
 const ids=['type-diversity','type-rivalry','clean-sweep'];
 seed(id,3,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players.forEach((player,i)=>{
   player.badgePoints=40;
   g.state.pokemonRecords.push(...(i===4?['Eevee']:roster).map((name,index)=>({
    id:player.id+'-party-'+index,name,trainerId:player.id,status:'Active',rosterType:'Active'
   })));
  });
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'party-types-'+(++sequence),expectedVersion:read(id).version,...body});
 const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
 let selected=false;
 const stage=(modifierId,command='apply')=>selected?
   send('opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId}):
   send('gym-modifiers',{command,gymKey,modifierId});
 const legal=(game,id,generation)=>selection.assess(selection.catalog.entries.find(row=>row.id===id),generation,
   adapters.providersFor(game.state,new Date().toISOString()));
 for(const modifierId of ids.slice(0,2))assert.equal((await stage(modifierId)).status,409);
 assert.equal(read(id).state.modifierInstances?.length || 0,0);
 let game=read(id);
 game.state.pokemonRecords=game.state.pokemonRecords.filter(row=>row.trainerId!=='p4');
 game.state.pokemonRecords.push(...roster.slice(0,6).map((name,index)=>({
  id:'p4-party-'+index,name,trainerId:'p4',status:'Active',rosterType:'Active'
 })));
 game.state.modifierInstances=[{id:'cup',modifierId:'monotype-cup',gymKey,status:'active'}];
 store.write(file,game);
 const conflict=await stage('type-diversity');
 assert.equal(conflict.status,409);assert.match(conflict.body.error,/cannot coexist with Monotype Cup/);
 game.state.modifierInstances=[];
 let selectedPair;
 if(weighted){
   seedRouteSelections(game,ids);
   const generation=game.openingFlowLedger.generation;
   for(const [i,row] of generation.instances.entries()){
     const options=legal(game,row.modifierId,{...generation,instances:generation.instances.slice(0,i)});
     assert.equal(options.status,'eligible',options.detail);
     row.parameters=options.legalParameters.at(-1);
     if(row.modifierId==='type-rivalry')selectedPair=row.parameters.types;
   }
   selected=true;
 }
 store.write(file,game);
 for(const modifierId of ids){
  const result=await stage(modifierId);assert.equal(result.status,200,result.body.error);
 }
 const pair=()=>read(id).state.modifierInstances.find(row=>row.modifierId==='type-rivalry'&&row.status==='active').parameters.types;
 const rolled=pair();
 if(weighted)assert.deepEqual(rolled,selectedPair);
 assert.equal(new Set(rolled).size,2);
 assert.ok(!rolled.includes('Normal'));
 assert.equal((await stage('type-rivalry','undo')).status,200);
 assert.equal((await stage('type-rivalry')).status,200);
 assert.deepEqual(pair(),rolled);
 game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const context=require('../server-team-rules').createValidationContext(game.state);
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym:3,slots:[]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const slots=indexes=>indexes.map(index=>{
  const slot={pokemonRecordId:'p0-party-'+index,moves:[]};
  return {...slot,assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot(slot)};
 });
 build.slots=slots([6]);
 writeTeamFixture(file,game,id=>[0,1,2,3,4,5].map(i=>id+'-party-'+i));
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const invalid=await submit();
 assert.equal(invalid.status,409);assert.match(invalid.body.error,/Type Diversity[\s\S]*Type Rivalry/);
 build.slots=slots([0,1,2,3,4,5]);writeTeamFixture(file,game);
 const accepted=await submit();assert.equal(accepted.status,200,accepted.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const locked=structuredClone(game.state.battleTeams[gymKey].p0);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 const lineup=(playerId,losses)=>Array.from({length:6},(_,index)=>({
  pokemonId:playerId+'-party-'+index,deaths:Number(index<losses),alive:index>=losses
 }));
 for(const battle of game.state.battleRecords){
  const losses=battle.player1Id==='p0'&&['p1','p2'].includes(battle.player2Id)?2:3;
  battle.player1Pokemon=lineup(battle.player1Id,losses);battle.player2Pokemon=lineup(battle.player2Id,losses+2);
 }
 // A qualifying win also works when the winner is the second recorded side.
 const reversed=game.state.battleRecords.find(battle=>battle.player1Id==='p0'&&battle.player2Id==='p1');
 [reversed.player1Id,reversed.player2Id]=[reversed.player2Id,reversed.player1Id];
 [reversed.player1Pokemon,reversed.player2Pokemon]=[reversed.player2Pokemon,reversed.player1Pokemon];
 [reversed.player1Differential,reversed.player2Differential]=[reversed.player2Differential,reversed.player1Differential];
 const winningStats=reversed.player2Pokemon;delete reversed.player2Pokemon;
 store.write(file,game);
 const missing=await pay(id,{requestId:'missing-lineup'});
 assert.equal(missing.status,409);assert.match(missing.body.error,/winning lineup/);
 reversed.player2Pokemon=winningStats;store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const settled=read(id),row=settled.gymPayments.payments[0].result.placements.find(entry=>entry.playerId==='p0');
 assert.equal(row.modifierPayout.find(entry=>entry.type==='clean-sweep').wins,2);
 assert.equal(row.modifierMoney,2000);
 assert.equal(settled.state.moneyLedger.find(entry=>entry.playerId==='p0').modifierMoney,2000);
 assert.ok(settled.state.modifierInstances.every(entry=>entry.status==='expired'));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 const restored=read(id);
 assert.equal(restored.state.players[0].balance,game.state.players[0].balance);
 assert.deepEqual(restored.state.battleTeams[gymKey].p0,locked);
 assert.deepEqual(pair(),rolled);
 assert.ok(restored.state.modifierInstances.every(entry=>entry.status==='active'));
});

for(const weighted of [false,true])test('M9.5 saves both type rolls, locks Terrain and Weather separately, and reverses Party payouts from '+(weighted?'weighted selection':'named setup'),async()=>{
 const id='m95-party-'+weighted,gymKey='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const permissions=require('../team-permission-rules'),rules=require('../server-team-rules');
 const ids=['type-tax','sponsored-types','terrain-license','weather-license'];
 const selectedParameters={};
 seed(id,2,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=20;
  g.state.pokemonRecords=['Pikachu','Eevee'].map((name,index)=>({id:'party-'+index,name,trainerId:'p0',status:'Active',rosterType:'Active'}));
  if(weighted){
    seedRouteSelections(g,ids);
    const gen=g.openingFlowLedger.generation,engine=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
    gen.instances.forEach((row,i)=>{
      const def=engine.catalog.entries.find(entry=>entry.id===row.modifierId);
      const options=engine.assess(def,{...gen,instances:gen.instances.slice(0,i)},adapters.providers);
      assert.equal(options.status,'eligible');
      row.parameters=selectedParameters[row.modifierId]=options.legalParameters.at(-1-i);
    });
  }
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'terrain-types-'+(++sequence),expectedVersion:read(id).version,...body});
 const stage=(modifierId,command='apply')=>weighted?send('opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId}):send('gym-modifiers',{command,gymKey,modifierId});
 const active=modifierId=>permissions.activeModifier(read(id).state,modifierId);
 for(const modifierId of ids){
  assert.equal((await stage(modifierId)).status,200);
  const parameters=active(modifierId).parameters;
  if(weighted)assert.deepEqual(parameters,selectedParameters[modifierId]);
  if(parameters.types)assert.equal(new Set(parameters.types).size,2);
  assert.equal((await stage(modifierId,'undo')).status,200);
  assert.equal(active(modifierId),undefined);
  assert.equal((await stage(modifierId)).status,200);
  assert.deepEqual(active(modifierId).parameters,parameters);
 }
 let game=read(id);
 const [weather,terrain]=permissions.abilityLicenses(game.state,'p0');
 assert.equal(terrain.parameter,'terrain');
 assert.ok(terrain.ability.endsWith(' Surge'));
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slots=['party-0','party-1'].map(pokemonRecordId=>({pokemonRecordId,ability:terrain.ability,moves:[]}));
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym:2,slots};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=rules.createValidationContext(game.state);
 slots.forEach(slot=>slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot));
 writeTeamFixture(file,game);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const invalid=await submit();
 assert.equal(invalid.status,409);assert.match(invalid.body.error,/Terrain License/);
 slots[1].ability=weather.ability;store.write(file,game);
 const signed=await submit();assert.equal(signed.status,200,signed.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const locked=structuredClone(game.state.battleTeams[gymKey].p0);
 assert.equal(locked.terrainLicensePokemonId,'party-0');
 assert.equal(locked.weatherLicensePokemonId,'party-1');
 assert.deepEqual(locked.lockedSlots.slice(0,2).map(slot=>slot.setSnapshot.ability),[terrain.ability,weather.ability]);
 const forged=structuredClone(game.state);
 forged.battleTeams[gymKey].p0.terrainLicensePokemonId='party-1';
 assert.match(require('../player-team-commands').snapshotConflict(game,forged),/Server-locked/);
 const viewer=require('../private-team-snapshots').publicTeam(locked,game,gymKey,'p0');
 assert.equal(viewer.terrainLicensePokemonId,undefined);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 delete game.state.battleTeams[gymKey].p4; // Deliberately remove a finalized Party for the payout guard.
 store.write(file,game);
 const premature=await pay(id,{requestId:'missing-party'});assert.equal(premature.status,409);assert.match(premature.body.error,/Finalize every Battle Party/);
 const {Dex}=require('pokemon-showdown');
 const taxTypes=active('type-tax').parameters.types,sponsorTypes=active('sponsored-types').parameters.types;
 const species=types=>Dex.species.all().find(form=>form.num>0&&!form.forme&&form.types.some(type=>types.includes(type))).name;
 const party=(playerId,name,size)=>({locked:true,lockedSlots:Array.from({length:size},(_,index)=>({
  pokemonRecordId:playerId+'-party-'+index,selectedBattleSpecies:name,setSnapshot:{teraType:sponsorTypes[0]}
 }))});
 Object.assign(game.state.battleTeams[gymKey],{p1:party('p1',species(taxTypes),6),p2:party('p2',species(sponsorTypes),6),
  p3:party('p3','Pikachu',1),p4:party('p4','Eevee',1)});
 // These reported participants neither add to nor replace the final Party.
 game.state.battleRecords[0].player2Pokemon=[{pokemonId:'different-lineup',pokemonName:'Eevee'}];
 store.write(file,game);
 const before=game.state.players.map(player=>player.balance);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const settled=read(id);
 const payoutRows=playerId=>settled.gymPayments.payments[0].result.placements.find(row=>row.playerId===playerId).modifierPayout;
 assert.equal(payoutRows('p1').find(row=>row.type==='type-tax').amount,-2000);
 assert.equal(payoutRows('p1').find(row=>row.type==='type-tax').matches,6);
 assert.equal(payoutRows('p2').find(row=>row.type==='sponsored-types').amount,3000);
 assert.deepEqual(settled.state.moneyLedger.find(row=>row.playerId==='p2').modifierPayout,payoutRows('p2'));
 assert.deepEqual(permissions.abilityLicenses(settled.state,'p0'),[]);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.players.map(player=>player.balance),before);
 assert.deepEqual(permissions.abilityLicenses(read(id).state,'p0').map(row=>row.pokemonId),['party-1','party-0']);
 assert.ok(ids.every(id=>active(id)));
 const repaid=await pay(id,{requestId:'payment-after-correction'});assert.equal(repaid.status,200,repaid.body.error);
 assert.deepEqual(read(id).state.players.map(player=>player.balance),settled.state.players.map(player=>player.balance));
});

for(const mode of ['Rule Echo','Roulette'])for(const modifierId of ['type-tax','sponsored-types'])test(mode+' preserves the saved pair and settles '+modifierId+' once per final Party member',async()=>{
 const carried=mode==='Rule Echo',id=(carried?'echo':'roulette')+'-'+modifierId,gymKey='Kanto:G5';
 const types=['Ghost','Fire'];
 const parameters={types:carried?types:require('../modifier-type-bounty').types.filter(type=>types.includes(type))};
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(carried)seedPreviousEcho(g,modifierId,parameters);
  else applyRoulettePartyClause(g,gymKey,modifierId,parameters);
 });
 if(carried)await startEchoOpening(id,gymKey);
 const game=read(id),balances=game.state.players.map(p=>p.balance);
 assert.deepEqual(game.state.modifierInstances[0].parameters,parameters);
 game.state.battleTeams={[gymKey]:Object.fromEntries(game.state.players.map(p=>[p.id,{locked:true,lockedSlots:[{
  pokemonRecordId:p.id+'-party',selectedBattleSpecies:p.id==='p0'?'Typhlosion-Hisui':'Eevee',setSnapshot:{teraType:'Fire'}
 }]}]))};
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 if(modifierId==='type-tax')giveAvailablePresence(game.state);
 store.write(path.join(root,'games',id+'.json'),game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const settled=read(id);
 if(modifierId==='type-tax'){
  assert.equal(settled.state.classStateByPlayerId.p0.presence,2);
  assert.deepEqual(settled.state.interactionEvents,game.state.interactionEvents);
  const winner=settled.gymPayments.payments[0].result.placements.find(p=>p.playerId==='p0');
  assert.equal(settled.state.players[0].balance,balances[0]+winner.totalGymPayout);
  assert.equal((await pay(id)).status,200);
  assert.equal((await request('/api/games/'+id+'/state',null,'host','GET')).status,200);
  assert.deepEqual(read(id).state.players,settled.state.players);
 }
 for(const placement of settled.gymPayments.payments[0].result.placements){
  const row=placement.modifierPayout.find(r=>r.type===modifierId),matched=placement.playerId==='p0';
  assert.deepEqual(row.types,parameters.types);
  assert.equal(row.modifierId,game.state.modifierInstances[0].id);
  assert.equal(row.matches,matched?1:0);assert.equal(row.amount,matched?(modifierId==='type-tax'?-500:500):0);
 }
 assert.equal(settled.state.modifierInstances[0].status,'expired');
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.players.map(p=>p.balance),balances);
 assert.deepEqual(read(id).state.modifierInstances[0].parameters,parameters);
 if(modifierId==='type-tax')assert.equal(read(id).state.classStateByPlayerId.p0.presence,2);
 const again=await pay(id,{requestId:'replay'});assert.equal(again.status,200,again.body.error);
 assert.deepEqual(read(id).state.players.map(p=>p.balance),settled.state.players.map(p=>p.balance));
 if(modifierId==='type-tax')assert.equal(read(id).state.classStateByPlayerId.p0.presence,2);
});
test('M9.5 counts a selected dual-type form once and ignores an unrelated Tera Type',()=>{
 const gymKey='Kanto:G2';
 const state={series:'Kanto',gym:2,modifierInstances:[
  {id:'tax',modifierId:'type-tax',gymKey,status:'active',parameters:{types:['Fire','Ghost']}},
  {id:'sponsor',modifierId:'sponsored-types',gymKey,status:'active',parameters:{types:['Water','Normal']}}
 ],battleTeams:{[gymKey]:{p0:{locked:true,lockedSlots:[{pokemonRecordId:'one',pokemonName:'Cyndaquil',
  selectedBattleSpecies:'Typhlosion-Hisui',setSnapshot:{teraType:'Water'}}]}}}};
 const payout=require('../modifier-economy').payout(state,[],'p0');
 assert.deepEqual(payout.rows.map(row=>[row.matches,row.amount]),[[1,-500],[0,0]]);
});

for(const embargo of [false,true])for(const weighted of [false,true])test(`M9.4 ${embargo?'Tera Embargo':'Tera Festival'} and Weather License through Team Lock and payout undo (${weighted?'weighted':'named'})`,async()=>{
 const id=(embargo?'m94-embargo':'m94-festival')+'-'+weighted,gymKey='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const permission=require('../team-permission-rules'),rules=require('../server-team-rules');
 const tera=embargo?'tera-embargo':'tera-festival',opposite=embargo?'tera-festival':'tera-embargo';
 seed(id,2,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=20;
  if(embargo)g.state.players[0].inventory=[{id:'fire',name:'Fire Tera Type',type:'ITEM',teraType:'Fire'}];
  if(weighted){
    seedRouteSelections(g,[tera,'weather-license']);
    g.openingFlowLedger.generation.instances[1].parameters={weather:'Rain'};
  }
  g.state.pokemonRecords=['Pikachu','Eevee'].map((name,index)=>({id:'party-'+index,name,trainerId:'p0',status:'Active',rosterType:'Active'}));
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'permissions-'+(++sequence),expectedVersion:read(id).version,...body});
 const stage=(modifierId,command='apply')=>weighted?send('opening-flow',{
   command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId}):send('gym-modifiers',{command,gymKey,modifierId});
 assert.equal((await stage(tera)).status,200);
 if(weighted){
   const engine=require('../modifier-selection'),gen=read(id).openingFlowLedger.generation;
   assert.equal(engine.assess(engine.catalog.entries.find(r=>r.id===opposite),gen,require('../opening-modifier-adapters').providers).reason,'hard_conflict');
 }else assert.equal((await stage(opposite)).status,409);
 assert.equal((await stage('weather-license')).status,200);
 const roll=permission.activeModifier(read(id).state,'weather-license').parameters.weather;
 const ability=permission.weatherOptions[roll];
 assert.ok(ability);
 assert.equal((await stage('weather-license','undo')).status,200);
 assert.equal(permission.weatherLicense(read(id).state,'p0'),null);
 assert.equal((await stage('weather-license')).status,200);
 let game=read(id);
 assert.equal(permission.activeModifier(game.state,'weather-license').parameters.weather,roll);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slots=['Fire','Water'].map((teraType,index)=>({pokemonRecordId:'party-'+index,ability,teraType,moves:[]}));
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym:2,slots};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=rules.createValidationContext(game.state);
 slots.forEach(slot=>slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot));
 writeTeamFixture(file,game);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const rejected=await submit();
 assert.equal(rejected.status,409);assert.match(rejected.body.error,/Weather License/);
 assert.equal(read(id).state.battleTeams?.[gymKey]?.p0,undefined);
 slots[1].ability='Run Away';
 store.write(file,game);
 const accepted=await submit();assert.equal(accepted.status,200,accepted.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const locked=structuredClone(game.state.battleTeams[gymKey].p0);
 assert.equal(locked.weatherLicensePokemonId,'party-0');
 assert.deepEqual(locked.lockedSlots.slice(0,2).map(slot=>slot.setSnapshot.teraType),embargo?['','']:['Fire','Water']);
 assert.equal(locked.lockedSlots[0].setSnapshot.ability,ability);
 assert.equal(game.state.teambuilder.buildsByPlayerId.p0[0].slots[0].teraType,'Fire');
 const forged=structuredClone(game.state);
 forged.battleTeams[gymKey].p0.weatherLicensePokemonId='party-1';
 assert.match(require('../player-team-commands').snapshotConflict(game,forged),/Server-locked/);
 slots[0].ability='Static';slots[1].ability=ability;
 assert.ok(rules.validateTeam(game.state,'p0',build).issues.some(issue=>/Weather License/.test(issue.message)));
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const paidState=read(id).state;
 assert.equal(permission.activeModifier(paidState,tera),undefined);
 assert.equal(permission.weatherLicense(paidState,'p0'),null);
 assert.deepEqual(paidState.battleTeams[gymKey].p0,locked);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 const restored=read(id).state;
 assert.equal(permission.activeModifier(restored,tera).status,'active');
 assert.deepEqual(permission.weatherLicense(restored,'p0'),{ability,pokemonId:'party-0'});
 assert.deepEqual(restored.battleTeams[gymKey].p0,locked);
});

for(const roulette of [false,true])for(const modifierId of ['tera-festival','tera-embargo'])test((roulette?'M15.2 Roulette ':'Rule Echo ')+modifierId+' preserves the requested Tera Type and freezes the legal type at Team Lock',async()=>{
 const id=(roulette?'roulette-':'echo-')+modifierId,gymKey='Kanto:G5',file=path.join(root,'games',id+'.json'),embargo=modifierId==='tera-embargo';
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(roulette)applyRoulettePartyClause(g,gymKey,modifierId);else seedPreviousEcho(g,modifierId);
  g.state.pokemonRecords=[{id:'pika',name:'Pikachu',trainerId:'p0',status:'Active',rosterType:'Active'}];
  if(embargo)g.state.players[0].inventory=[{id:'fire',name:'Fire Tera Type',type:'ITEM',teraType:'Fire'}];
 });
 if(!roulette)await startEchoOpening(id,gymKey);
 let game=read(id);
 const engine=require('../modifier-selection'),opposite=embargo?'tera-festival':'tera-embargo';
 if(roulette)assert.throws(()=>require('../modifier-roulette-effects').apply(game,{addModifierId:opposite,instanceId:'conflicting-tera'},'now'),/not eligible/);
 else assert.equal(engine.assess(engine.catalog.entries.find(row=>row.id===opposite),game.openingFlowLedger.generation,require('../opening-modifier-adapters').providers).reason,'hard_conflict');
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slot={pokemonRecordId:'pika',teraType:'Fire',moves:[]};
 slot.assignedBadgePoints=require('../server-team-rules').createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 const build={id:'tera',series:'Kanto',gym:5,playerId:'p0',slots:[slot]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};writeTeamFixture(file,game);
 const locked=await request('/api/games/'+id+'/player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id,requestId:'lock',expectedVersion:game.version});
 assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);const team=game.state.battleTeams[gymKey].p0;
 assert.equal(team.lockedSlots[0].setSnapshot.teraType,embargo?'':'Fire');
 assert.equal(game.state.teambuilder.buildsByPlayerId.p0[0].slots[0].teraType,'Fire');
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal((await undo(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'active');
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,team);
});
const tierRuleNames={'natural-league':'Natural League','restricted-division':'Restricted Division','tier-showcase':'Tier Showcase'};
for(const entry of ['named-league','named-party',...Object.keys(tierRuleNames),...Object.keys(tierRuleNames).map(id=>'roulette:'+id)])test('M9.3 '+entry+' through Team Lock and payout undo',async()=>{
 const roulette=entry.startsWith('roulette:'),scenario=roulette?entry.slice(9):entry;
 const carried=!scenario.startsWith('named'),league=scenario==='named-league'||scenario==='natural-league',gym=carried?5:3;
 const id='m93-'+(roulette?'roulette-':'')+scenario,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const ids=carried?[scenario]:league?['natural-league']:['restricted-division','tier-showcase'];
 seed(id,gym,g=>{
  if(carried&&!roulette)seedPreviousEcho(g,scenario);
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=40;
  const species=carried?['Venusaur','Tentacruel','Venomoth','Crobat','Arcanine','Eevee']:['Pikachu','Pidgeot','Raichu','Gengar','Arcanine','Eevee'];
  g.state.pokemonRecords=species.map((name,index)=>({
   id:'party-'+index,name,trainerId:'p0',status:'Active',rosterType:'Active',
   ...(league&&index===2?{effectBuffs:[{id:'waiver',type:'badgeWaiver',status:'active'}]}:{})
  }));
  if(roulette)applyRoulettePartyClause(g,gymKey,scenario);
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'natural-tier-'+(++sequence),expectedVersion:read(id).version,...body});
 if(!roulette){
  if(carried)await startEchoOpening(id,gymKey);
  else for(const modifierId of ids)assert.equal((await send('gym-modifiers',{command:'apply',gymKey,modifierId})).status,200);
 }
 let game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym,slots:[]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=require('../server-team-rules').createValidationContext(game.state);
 const saveBuild=(party,extraBadges=0)=>{
  build.slots=party.map((index,slotIndex)=>{
   const slot={pokemonRecordId:'party-'+index,slotIndex,moves:[]};
   slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot)+extraBadges;
   return slot;
  });
  if(!league)giveRivalsSpecies(game.state,party.map(i=>game.state.pokemonRecords.find(p=>p.id==='party-'+i).name));
  writeTeamFixture(file,game);
 };
 saveBuild(league?[0,2]:[0,2,3,4],league?5:0);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const rejected=await submit();
 assert.equal(rejected.status,409);
 for(const modifierId of ids)assert.match(rejected.body.error,new RegExp(tierRuleNames[modifierId]));
 assert.equal(read(id).state.battleTeams?.[gymKey]?.p0,undefined);
 saveBuild(league?[0,1,5]:[0,1,2,3],league?2:0);
 const accepted=await submit();assert.equal(accepted.status,200,accepted.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const locked=structuredClone(game.state.battleTeams[gymKey].p0);
 if(league){
  assert.equal(locked.lockedSlots[0].assignedBadgePoints,2);
  assert.equal(locked.lockedSlots[0].effectiveTierCap,carried?'Poke':'Safari');
 }
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,locked);
});

const clauseNames={'ability-clause':'Ability Clause','no-setup':'No Setup','tier-diversity':'Tier Diversity'};
const battleRuleIds=Object.keys(clauseNames);
const battleRuleScenarios=[['named'],...battleRuleIds.map(id=>['echo',id]),...battleRuleIds.map(id=>['roulette',id])];
for(const [mode,clause] of battleRuleScenarios)test('M9.2 '+(clause||'all three clauses')+(mode==='roulette'?' via Roulette':'')+' at Team Lock and payout undo',async()=>{
 const gym=mode==='echo'?5:3,id='m92-'+mode+'-'+(clause||'party'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const ids=clause?[clause]:battleRuleIds;
 seed(id,gym,g=>{
  if(mode==='echo')seedPreviousEcho(g,clause);
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=20;
  g.state.pokemonRecords=['Pikachu','Pikachu','Eevee'].map((name,index)=>({id:'party-'+index,name,trainerId:'p0',status:'Active',rosterType:'Active'}));
  if(mode==='roulette')applyRoulettePartyClause(g,gymKey,clause);
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'clauses-'+(++sequence),expectedVersion:read(id).version,...body});
 const stage=(modifierId,command='apply')=>send('gym-modifiers',{command,gymKey,modifierId});
 if(mode==='echo')await startEchoOpening(id,gymKey);
 if(mode==='named'){
  for(const modifier of ids)assert.equal((await stage(modifier)).status,200);
  assert.equal((await stage('no-setup','undo')).status,200);
  assert.equal((await stage('no-setup')).status,200);
 }
 let game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slots=[{pokemonRecordId:'party-0',moves:['Agility'],ability:'Static'}, {pokemonRecordId:'party-1',moves:[],ability:'Static'},
  {pokemonRecordId:'party-2',moves:['Tackle'],ability:'Run Away'}];
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym,slots};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=require('../server-team-rules').createValidationContext(game.state);
 giveRivalsSpecies(game.state,['Pikachu','Raichu','Eevee']);
 for(const rival of game.state.players.slice(1)){
  const [pikachu,raichu]=game.state.teambuilder.buildsByPlayerId[rival.id][0].slots;
  pikachu.ability='Static';
  raichu.ability='Lightning Rod';
 }
 const saveBuild=()=>{slots.forEach(slot=>slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot));writeTeamFixture(file,game);};
 saveBuild();
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const rejected=await submit();
 assert.equal(rejected.status,409);
 for(const modifierId of ids)assert.match(rejected.body.error,new RegExp(clauseNames[modifierId]));
 assert.equal(read(id).state.battleTeams?.[gymKey]?.p0,undefined);
 slots[0].moves=['Thunderbolt'];
 Object.assign(slots[1],{selectedBattleSpecies:'Raichu',moves:[],ability:'Lightning Rod'});
 saveBuild();
 const accepted=await submit();assert.equal(accepted.status,200,accepted.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const locked=structuredClone(game.state.battleTeams[gymKey].p0);
 assert.deepEqual(locked.lockedSlots.slice(0,3).map(slot=>slot.setSnapshot.ability),['Static','Lightning Rod','Run Away']);
 assert.equal(locked.lockedSlots[1].selectedBattleSpecies,'Raichu');
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,locked);
});

const rosterPartyScenarios=[
 {modifierId:'half-monotype',bad:[0,1,4,3,2,7],good:[0,1,2,3,4,7],error:/Half-Monotype/},
 {modifierId:'type-clause',bad:[0,7,8,3,4,5],good:[0,7,8,3,4,6],error:/Type Clause/},
 {modifierId:'type-diversity',bad:[5],good:[0,7,8,3,4,6],error:/Type Diversity/},
 {modifierId:'type-rivalry',types:['Grass','Fire'],bad:[5],good:[6,8],error:/Type Rivalry/},
 {modifierId:'type-lock',types:['Water','Fire','Rock','Grass','Electric','Dragon','Dark','Ground','Steel'],bad:[0,1,2,3,5,6],good:[0,1,2,3,7,6],error:/Type Lock/},
 {modifierId:'bluntmons-exhibition',bad:[0,1,2,3,4,5],good:[0,1,2,3,4,5],error:/Thunderbolt/},
 {modifierId:'long-match',bad:[0,1,2,3,4,5,6],good:[0,1,2,3,4,5,6,7],error:/exactly eight/}
];
const rouletteRosterPartyIds=new Set(['half-monotype','type-clause','type-diversity','type-rivalry','type-lock','bluntmons-exhibition']);
for(const [mode,{modifierId,bad,good,error,types}] of [
 ...rosterPartyScenarios.map(row=>['Rule Echo',row]),
 ...rosterPartyScenarios.filter(row=>rouletteRosterPartyIds.has(row.modifierId)).map(row=>['Roulette',row])
])test(mode+' rechecks every roster for '+modifierId+' and enforces the Party rule',async()=>{
 const carried=mode==='Rule Echo';
 const gymKey='Kanto:G5',names=['Pikachu','Pikachu','Pikachu','Geodude','Pidgey','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const short of [true,false]){
  const id=(carried?'echo':'roulette')+'-'+modifierId+'-'+short,file=path.join(root,'games',id+'.json');
  seed(id,5,g=>{
   g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
   if(carried)seedPreviousEcho(g,modifierId,types?{types}:{});
   else{g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};}
   for(const player of g.state.players){
    player.badgePoints=80;
    const shortRoster=types?Array(6).fill(modifierId==='type-rivalry'?'Geodude':'Ditto'):['Ditto'];
    const roster=short&&player.id==='p4'?shortRoster:names;
    roster.forEach((name,i)=>g.state.pokemonRecords.push({
     id:player.id+'-'+i,name,trainerId:player.id,status:'Active',rosterType:'Active'}));
   }
  });
  if(!carried){
   const game=read(id),before=structuredClone(game);
   const parameters=types?{types}:{};
   if(short){
    assert.throws(()=>applyRoulettePartyClause(game,gymKey,modifierId,parameters),/not eligible for this Gym/);
    assert.deepEqual(game,before);
    if(types){
     const alternate=modifierId==='type-rivalry'?['Ground','Rock']:['Normal',...types.slice(1)];
     const report=require('../modifier-roulette-effects').preflight(game,'2026-12-08T12:00:00Z').add;
     const candidate=report.eligible.find(row=>row.modifierId===modifierId);
     assert.ok(candidate,JSON.stringify([...report.excluded,...report.unresolved].find(row=>row.modifierId===modifierId)));
     const options=candidate.legalParameters;
     const hasTypes=expected=>options.some(option=>expected.every(type=>option.types.includes(type)));
     assert.equal(hasTypes(types),false);
     assert.equal(hasTypes(alternate),true);
     applyRoulettePartyClause(game,gymKey,modifierId,{types:alternate});
     assert.deepEqual(game.state.modifierInstances[0].parameters.types,alternate);
    }
    continue;
   }
   if(types){
    const malformed=[{types:[types[0],...types.slice(0,-1)]},{types,extra:true},{}];
    for(const value of malformed)assert.throws(()=>applyRoulettePartyClause(game,gymKey,modifierId,value),/parameters are no longer eligible/);
    assert.deepEqual(game,before);
   }
   applyRoulettePartyClause(game,gymKey,modifierId,parameters);
   if(types){
    const effects=require('../modifier-roulette-effects');
    const active=structuredClone(game);
    const replacement=effects.apply(game,{removeId:'roulette-'+modifierId,addModifierId:'sale-week',instanceId:'replacement'},'2026-12-08T12:00:00Z');
    effects.reverse(game,JSON.parse(JSON.stringify(replacement)));
    assert.deepEqual(game,active);
   }
   store.write(file,game);
  }else if(short){
   const r=await request('/api/games/'+id+'/opening-flow',{command:'start',profile:'weighted',gymKey,requestId:'start',expectedVersion:1});
   assert.equal(r.status,200,r.body.error);
   const skipped=read(id);
   assert.equal(skipped.openingFlowLedger.generation.startingLoad,0);
   if(types){
    const alternate=modifierId==='type-rivalry'?['Ground','Rock']:['Normal',...types.slice(1)];
    assert.equal(require('../modifier-party-types').legalTargets(skipped.state,modifierId,{types:alternate}).length,1);
   }
   continue;
  }
  if(carried)await startEchoOpening(id,gymKey);
  let game=read(id);
  if(types)assert.deepEqual(game.state.modifierInstances[0].parameters.types,types);
  game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  const build={id:'party',gym:5,series:'Kanto',playerId:'p0'};
  game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
  const context=require('../server-team-rules').createValidationContext(game.state);
  async function submit(indices,requestId){
   build.slots=indices.map((i,index)=>{
    const useThunderbolt=modifierId==='bluntmons-exhibition'&&index===(requestId==='invalid'?0:2);
    const slot={pokemonRecordId:'p0-'+i,moves:useThunderbolt?['Thunderbolt']:[]};
    return {...slot,assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot(slot)};
   });
   writeTeamFixture(file,game,id=>good.map(i=>id+'-'+i));
   return request('/api/games/'+id+'/player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id,requestId,expectedVersion:game.version});
  }
  const rejected=await submit(bad,'invalid');
  assert.equal(rejected.status,409);assert.match(rejected.body.error,error);
  const locked=await submit(good,'legal');assert.equal(locked.status,200,locked.body.error);
  await confirmOtherTrainers(id,gymKey);
  game=read(id);const team=game.state.battleTeams[gymKey].p0;
  game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
  assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
  assert.equal((await undo(id)).status,200);
  const restored=read(id);
  assert.equal(restored.state.modifierInstances[0].status,'active');
  if(types)assert.deepEqual(restored.state.modifierInstances[0].parameters.types,types);
  assert.deepEqual(restored.state.battleTeams[gymKey].p0,team);
 }
});
for(const modifierId of ['center-subsidy','rescue-week','city-pass','loyalty-program','curse-bounty'])test('Rule Echo '+modifierId+' prices a Center service and restores its allowance on undo',async()=>{
 const id='echo-center-'+modifierId,gymKey='Kanto:G5',base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,5,g=>{
  const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};seedPreviousEcho(g,modifierId);
  if(modifierId==='curse-bounty')g.openingFlowLedger.generation.instances[0].awardedPlayerIds=['p0'];
  Object.assign(s.players[0],{balance:20000,pokemonCenterCredit:0,nerfs:['Curse one','Restricted','Curse two']});
  s.pokemonRecords=[{id:'released',name:'Rotom-Wash',trainerId:'p0',status:'Released',rosterType:'Released',releasedSeries:'Kanto',releasedGym:4}];
 });
 await startEchoOpening(id,gymKey);
 let game=read(id),s=game.state;
 game.openingFlowLedger.stage='complete';s.openingFlow.stage='complete';s.currentPhase='action';s.phaseState[gymKey]={currentPhase:'action'};
 const actions=require('../provisional-declaration-runtime').actionGymState(s,{create:true});
 actions.turnOrderPlayerIds=['p0'];actions.playerVisits.p0=[{id:'prior-center',playerId:'p0',locationId:'pokemon-center',actionCost:1}];store.write(file,game);
 const send=(route,body,requestId)=>request(base+'/'+route,{...body,requestId,expectedVersion:read(id).version});
 const reserve=await send('action-destination-commits',{locationId:'pokemon-center',serviceId:'pokemon-center-visit',playerId:'p0',actionNumber:2},'reserve');
 assert.equal(reserve.status,201,reserve.body.reason);
 const center=(command,requestId,extra={})=>send('pokemon-center',{command,playerId:'p0',...extra},requestId);
 const started=await center('start','start');assert.equal(started.status,200,started.body.error);
 const subsidy=modifierId==='center-subsidy',restore=modifierId==='rescue-week';
 if(subsidy){
  for(const [i,treatmentType] of ['curse','restrict'].entries()){
   const free=await center('treat','free-'+i,{treatmentType,targetId:'player::0'});assert.equal(free.status,200,free.body.error);
  }
  assert.equal(read(id).state.players[0].balance,20000);
 }
 const service=key=>subsidy||modifierId==='curse-bounty'?center('treat',key,{treatmentType:'curse',targetId:'player::0'}):
  restore?center('restore',key,{pokemonId:'released'}):center('immunity',key);
 const before=read(id).state;
 const first=await service('purchase');assert.equal(first.status,200,first.body.error);
 const retry=await service('purchase');assert.equal(retry.body.duplicate,true);
 game=read(id);
 const charge={'center-subsidy':1000,'rescue-week':1500,'city-pass':3500,'loyalty-program':3000,'curse-bounty':-1500}[modifierId];
 assert.equal(game.state.players[0].balance,20000-charge);
 if(restore)assert.equal(game.state.pokemonRecords[0].status,'Active');
 const decision=game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
 const undone=await send('undo',{command:'undo',decisionId:decision.id},'reverse');assert.equal(undone.status,200,undone.body.error);
 const corrected=read(id).state;
 assert.equal(corrected.players[0].balance,20000);assert.deepEqual(corrected.moneyLedger,before.moneyLedger);
 assert.deepEqual(corrected.players[0].nerfs,before.players[0].nerfs);
 if(restore)assert.equal(corrected.pokemonRecords[0].status,'Released');
 const replay=await service('replay');assert.equal(replay.status,200,replay.body.error);
 assert.equal(read(id).state.players[0].balance,20000-charge);
 if(modifierId==='curse-bounty'){
  const second=await center('treat','second-curse',{treatmentType:'curse',targetId:'player::1'});assert.equal(second.status,200,second.body.error);
  assert.equal(read(id).state.moneyLedger.filter(row=>row.sourceLabel==='Curse Bounty').length,1);
 }
});
for(const [modifierId,route,location,serviceId] of [
 ['department-store-vip','department-store','department-store','department-store-primary'],
 ['sellers-market','department-store','department-store','department-store-primary'],
 ['ranger-mobilization','ranger','ranger-base','ranger-base-visit'],
 ['casino-night','game-corner','gamecorner','gamecorner-visit'],['dark-moon','graveyard','graveyard','graveyard-visit']
])for(const roulette of ['sellers-market','dark-moon'].includes(modifierId)?[false,true]:[false])
test((roulette?'M15.2 Roulette ':'Rule Echo ')+modifierId+' applies receiving visit terms and reverses the service',async()=>{
 const id=(roulette?'roulette':'echo')+'-visit-'+modifierId,base='/api/games/'+id,gymKey='Kanto:G5',file=path.join(root,'games',id+'.json');
 const product=require('../shop-data').itemShopData.find(p=>!p.cannotPurchase&&p.price>0&&(!p.type||p.type==='ITEM'));
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 const mutation={addModifierId:modifierId,instanceId:'roulette-'+modifierId};
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.players[0].balance=30000;
  if(route==='graveyard'){
   g.state.pokemonRecords=['a','b','c'].map(id=>({id,name:'Rotom-Wash',trainerId:'p0',status:'Active',rosterType:'Active',log:[]}));
   g.state.players[0].pokemonIds=['a','b','c'];g.state.players[0].pokemon=g.state.pokemonRecords.map(p=>p.name);
  }
  if(!roulette)seedPreviousEcho(g,modifierId);
  if(modifierId==='sellers-market'){
   const item={id:'owned',type:'ITEM',name:product.name,catalogId:product.id};
   g.state.players[0].inventory=[item];require('../modifier-facilities').captureGymStart(g);
   g.state.players[0].inventory.push({...item,id:'later'});
  }
 });
 if(!roulette)await startEchoOpening(id,gymKey);
 const g=read(id);
 if(!roulette){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 const patch=roulette?effects.apply(g,mutation,now):null;
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];store.write(file,g);
 const send=(endpoint,body,key)=>request(base+'/'+endpoint,{...body,requestId:key,expectedVersion:read(id).version});
 const reserve=await send('action-destination-commits',{locationId:location,serviceId,playerId:'p0',actionNumber:1},'reserve');assert.equal(reserve.status,201,reserve.body.reason);
 const act=(command,key,extra={})=>send(route,{command,playerId:'p0',...extra},key);
 const start=await act('start','start');assert.equal(start.status,200,start.body.error);
 const reverse=async key=>{
  const decision=read(id).undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
  const r=await send('undo',{command:'undo',decisionId:decision.id},key);assert.equal(r.status,200,r.body.error);
 };
 if(route==='ranger'){
  for(const [mechanic,expected] of [['tera',30000],['z-move',28000]]){
   const result=await act('permit',mechanic,{mechanic});assert.equal(result.status,200,result.body.error);
   assert.equal(read(id).state.players[0].balance,expected);
  }
  await reverse('undo-paid');await reverse('undo-free');
  assert.equal(read(id).state.actionServiceSessions[0].freeFieldServiceUsed,false);
 }else if(route==='game-corner'){
  const visit=()=>read(id).state.actionServiceSessions[0];
  assert.equal(visit().houseCredit,4000);
  const play=await act('roulette-start','play');assert.equal(play.status,200,play.body.error);
  assert.equal(visit().houseCredit,1000);
  await reverse('undo-play');assert.equal(visit().houseCredit,4000);
 }else if(route==='graveyard'){
  const offer=key=>act('sacrifice',key,{pokemonIds:['a','b','c']});
  const sacrificed=await offer('sacrifice');assert.equal(sacrificed.status,200,sacrificed.body.error);
  const visit=()=>read(id).state.actionServiceSessions[0];
  const rites=visit().rites;assert.equal(visit().destroyValue,10500);assert.equal(rites.length,1);
  assert.ok(rites[0].options.every(o=>[2,3].includes(o.tier)));
  if(roulette)assert.throws(()=>effects.reverse(read(id),patch),/Undo later Graveyard sacrifices/);
  await reverse('undo-sacrifice');assert.ok(read(id).state.pokemonRecords.every(p=>p.status==='Active'));
  if(roulette){
   const corrected=read(id);effects.reverse(corrected,patch);store.write(file,corrected);
   const ordinary=await offer('ordinary');assert.equal(ordinary.status,200,ordinary.body.error);
   assert.equal(visit().destroyValue,10500);assert.equal(visit().darkMoonId,undefined);
   await reverse('undo-ordinary');
   const restored=read(id);effects.apply(restored,mutation,now);store.write(file,restored);
  }
  const replay=await offer('replay');assert.equal(replay.status,200,replay.body.error);assert.deepEqual(visit().rites[0].options,rites[0].options);
 }else if(modifierId==='sellers-market'){
  assert.equal(g.state.modifierInstances[0].startingInventory,undefined);
  assert.equal(g.modifierEffectLedger.instances[0].startingInventory.length,1);
  const visitId=read(id).state.departmentStoreVisits[0].id;
  for(const [selection,value] of [['owned',product.price],['later',Math.floor(product.price*.75)]]){
   const sale=await act('sell','sell-'+selection,{visitId,selection});assert.equal(sale.status,200,sale.body.error);
   assert.equal(read(id).state.players[0].balance,30000+value);
   if(roulette)assert.throws(()=>effects.reverse(read(id),patch),/Undo later Modifier or payment decisions/);
   await reverse('undo-'+selection);
   assert.deepEqual(read(id).state.players[0].inventory,g.state.players[0].inventory);
  }
  if(roulette){
   const corrected=read(id);effects.reverse(corrected,patch);store.write(file,corrected);
   const sale=await act('sell','sell-without-market',{visitId,selection:'owned'});assert.equal(sale.status,200,sale.body.error);
   assert.equal(read(id).state.players[0].balance,30000+Math.floor(product.price*.75));
   await reverse('undo-without-market');
  }
 }else{
  const visit=read(id).state.departmentStoreVisits[0];assert.equal(visit.normalSavingsCap,8000);
  const result=await act('buy','buy',{selection:'items:'+product.id,visitId:visit.id});assert.equal(result.status,200,result.body.error);
  assert.equal(read(id).state.players[0].balance,30000-product.price+Math.round(product.price*.4));
  await reverse('undo-buy');assert.equal(read(id).state.departmentStoreVisits[0].normalPurchases.length,0);
 }
 assert.equal(read(id).state.players[0].balance,30000);
});
for(const modifierId of ['move-research-grant','ability-research-grant','frontier-vip','research-breakthrough','intensive-training'])for(const roulette of [false,true])
test((roulette?'M15.2 Roulette ':'Rule Echo ')+modifierId+' applies to Frontier training and retains offers on undo',async()=>{
 const id=(roulette?'roulette':'echo')+'-frontier-'+modifierId,gymKey='Kanto:G5',file=path.join(root,'games',id+'.json'),api='/api/games/'+id;
 const catalog=require('../frontier-training-data'),facilities=require('../modifier-facilities');
 const effects=require('../modifier-roulette-effects'),now='2026-12-06T12:00:00Z';
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(!roulette)seedPreviousEcho(g,modifierId);
  g.state.pokemonRecords=[{id:'trainee',name:'Rotom-Wash',trainerId:'p0',status:'Active',rosterType:'Active',effectBuffs:[]}];
 });
 if(!roulette)await startEchoOpening(id,gymKey);
 const g=read(id),source=roulette?'roulette-'+modifierId:g.state.modifierInstances[0].id;
 if(!roulette){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 const mutation={addModifierId:modifierId,instanceId:source};
 const patch=roulette?effects.apply(g,mutation,now):null;
 if(modifierId==='intensive-training'){
  // Exercise the saved Day Care offer without depending on a random visit.
  g.frontierReplay={[JSON.stringify(['Kanto',5,'p0',1,source])]:['day-care','group-training','badge-training']};
 }
 store.write(file,g);
 const send=(route,body,key)=>request(api+'/'+route,{...body,requestId:key,expectedVersion:read(id).version});
 const ready=key=>send('frontier',{playerId:'p0',command:'ready',pokemonId:'trainee'},key);
 const session=()=>read(id).state.actionServiceSessions[0];
 const undoLast=async key=>{
  const d=read(id).undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
  const r=await send('undo',{command:'undo',decisionId:d.id},key);assert.equal(r.status,200,r.body.error);
 };
 const start=async key=>{
  const reserve=await send('action-destination-commits',{locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,playerId:'p0'},'reserve-'+key);
  assert.equal(reserve.status,201,reserve.body.reason);
  const started=await send('frontier',{command:'start',playerId:'p0'},'start-'+key);assert.equal(started.status,200,started.body.error);
 };
 await start('initial');
 assert.deepEqual(session().offers,[]);
 const revealed=await ready('ready');assert.equal(revealed.status,200,revealed.body.error);
 const s=session(),offers=s.offers.map(offer=>catalog.find(row=>row.id===offer));
 assert.deepEqual(s.modifierInstanceIds,[source]);
 assert.equal(offers.length,modifierId==='frontier-vip'?4:3);assert.equal(s.trainingCredit,modifierId==='frontier-vip'?3500:2500);
 if(modifierId==='move-research-grant')assert.ok(offers.some(facilities.moveFocused));
 if(modifierId==='ability-research-grant')assert.ok(offers.some(facilities.abilityFocused));
 if(modifierId==='research-breakthrough'){
  assert.equal(s.researchBreakthroughId,source);
  const rules=facilities.frontierRules(read(id).state);
  const hasRare=threshold=>{let calls=0;return require('../frontier-commands').rollOffers(false,rules,()=>calls++===3?threshold:0).some(id=>catalog.find(o=>o.id===id).rare);};
  assert.deepEqual([0,1,2].map(hasRare),[true,true,false]);
 }
 if(modifierId==='intensive-training'){
  const buy=await send('frontier',{command:'purchase',playerId:'p0',offerId:'day-care',useCredit:true,category:'Special'},'purchase');
  assert.equal(buy.status,200,buy.body.error);
  assert.equal(read(id).state.pokemonRecords[0].effectBuffs.find(row=>row.modifierInstanceId===source).amount,4);
  await undoLast('undo-purchase');assert.equal(session().trainingCredit,2500);
  assert.ok(!read(id).state.pokemonRecords[0].effectBuffs.some(row=>row.modifierInstanceId===source));
 }
 await undoLast('undo-ready');assert.deepEqual(session().offers,[]);
 const replay=await ready('replay');assert.equal(replay.status,200,replay.body.error);assert.deepEqual(session().offers,s.offers);
 if(roulette){
  assert.throws(()=>effects.reverse(read(id),patch),/Undo later visits/);
  await undoLast('undo-revealed-replay');
  await undoLast('undo-visit');
  const corrected=read(id);
  effects.reverse(corrected,patch);store.write(file,corrected);
  await start('ordinary');
  assert.deepEqual(session().modifierInstanceIds,[]);
  assert.equal(session().trainingCredit,2500);
  await undoLast('undo-ordinary-visit');
  const restored=read(id);
  effects.apply(restored,mutation,now);store.write(file,restored);
  await start('restored');
  const resumed=await ready('ready-restored');assert.equal(resumed.status,200,resumed.body.error);
  assert.deepEqual(session().offers,s.offers);
 }
});
function seedPreviousEcho(game,modifierId,parameters={}){
 const s=game.state,previousKey=s.series+':G'+(s.gym-1);
 s.testingTools={freeMode:true};
 s.gymResults=[{key:previousKey,finalizedAt:'prior',placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
 const target={instanceId:'original',gymKey:previousKey,modifierId,status:'resolved',parameters,contributesToLoad:true};
 const echo={instanceId:'echo',modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'original'},contributesToLoad:true,gymKey:previousKey};
 game.openingFlowLedger={id:'old',profile:'weighted',stage:'complete',gymKey:previousKey,receipts:[],history:[],generation:{gymKey:previousKey,instances:[target,echo]}};
}
async function startEchoOpening(id,gymKey){
 const r=await request('/api/games/'+id+'/opening-flow',{command:'start',profile:'weighted',gymKey,requestId:'start-echo',expectedVersion:read(id).version});
 assert.equal(r.status,200,r.body.error);assert.equal(read(id).state.modifierInstances[0].carryoverOrigin,'original');
}
function applyRoulettePartyClause(game,gymKey,modifierId,parameters={}){
 game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
 require('../modifier-roulette-effects').apply(game,{addModifierId:modifierId,instanceId:'roulette-'+modifierId,parameters},'2026-12-07T12:00:00Z');
}

for(const [modifierId,label,blocked,species] of [['no-recovery','No Recovery','Aqua Ring','Vaporeon'],
 ['priority-ban','Priority Ban','Quick Attack','Eevee'],['protect-embargo','Protect Embargo','Protect','Squirtle']]){
 for(const mode of ['weighted','echo','roulette'])test('M9.13 '+label+' validates '+mode+' at Team Lock and reverses payout',async()=>{
  const gym=mode==='echo'?5:2,id=mode+'-'+modifierId,gymKey='Kanto:G'+gym,file=path.join(root,'games',id+'.json');
  seed(id,gym,g=>{
   g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.players[0].badgePoints=20;
   g.state.pokemonRecords=[{id:'move-user',name:species,trainerId:'p0',status:'Active',rosterType:'Active'}];
   if(mode==='echo')seedPreviousEcho(g,modifierId);else if(mode==='weighted')seedRouteSelections(g,[modifierId]);
   else applyRoulettePartyClause(g,gymKey,modifierId);
  });
  let seq=0;
  const send=(route,body)=>request('/api/games/'+id+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
  if(mode==='echo')await startEchoOpening(id,gymKey);
  else if(mode==='weighted')for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
   const r=await send('opening-flow',{command,instanceId:'selected-'+modifierId});assert.equal(r.status,200,r.body.error);
  }
  let game=read(id);
  game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  const slot={pokemonRecordId:'move-user',moves:[blocked]},build={id:'move-rule',playerId:'p0',series:'Kanto',gym,slots:[slot]};
  const rules=require('../server-team-rules');
  assert.ok(rules.createAccess(game.state).legalMoveOptionsForPokemon(game.state.pokemonRecords[0],game.state.players[0])
   .some(move=>move.name===blocked));
  slot.assignedBadgePoints=require('../server-team-rules').createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
  game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};writeTeamFixture(file,game);
  const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
  const denied=await submit();assert.equal(denied.status,409);assert.match(denied.body.error,new RegExp(label+' prohibits '+blocked));
  slot.moves=['Tackle'];store.write(file,game);
  const locked=await submit();assert.equal(locked.status,200,locked.body.error);
  await confirmOtherTrainers(id,gymKey);
  game=read(id);assert.deepEqual(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.moves,['Tackle']);
  game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
  const blockedBuild={...build,slots:[{...slot,moves:[blocked]}]};
  assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
  assert.equal(rules.validateTeam(read(id).state,'p0',blockedBuild).valid,true);
  assert.equal((await undo(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'active');
  assert.match(rules.validateTeam(read(id).state,'p0',blockedBuild).issues.map(issue=>issue.message).join(' '),new RegExp(label));
 });
}

// These payout fixtures exercise Gate selection, not the chosen slice's
// separate reward procedure. Stage its completion only after checking priority.
function finishFirstGateFixture(id,file){
 const saved=read(id),roll=saved.victoryRoad.rolls[0];
 assert.equal(roll.playerId,'p0');assert.ok(roll.gateAcceptedAt);
 Object.assign(roll,{stage:'completed',rewardStatus:'completed',shinyStatus:roll.shiny?'completed':'not-earned'});
 store.write(file,saved);
}

test('M15.2 Roulette Victory Road changes reach payout, Gate draws, Road Toll and End Shopping correction',async t=>{
 const priorDraft=process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT;
 process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT='1';
 t.after(()=>{
  if(priorDraft===undefined)delete process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT;
  else process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT=priorDraft;
 });
 const id='m152-victory-road',gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),runtime=require('../victory-road-runtime');
 const sources={'gate-closure':'token','gate-spotlight':'training',detour:'discovery','gate-breach':'mastery',
  'victory-road-festival':null,'golden-road':null,'road-toll':null};
 seed(id,4,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.players[1].siteUserId='host';
  state.pokemonRecords=state.players.flatMap(player=>['Pikachu','Eevee','Gible'].map((name,index)=>({
   id:player.id+'-vr-'+index,trainerId:player.id,name,status:'Active',rosterType:'Active'
  })));
  const add=(modifierId,gateId,removeId,instanceId='roulette-'+modifierId)=>effects.apply(game,{
   removeId,addModifierId:modifierId,instanceId,parameters:gateId?{gateId}:{}
  },'2026-12-06T12:00:00Z');
  add('gate-closure','training',undefined,'replaced-closure');
  add('gate-spotlight','training','replaced-closure');
  for(const [modifierId,gateId] of Object.entries(sources))if(modifierId!=='gate-spotlight')add(modifierId,gateId);
  state.currentPhase='battle-results';state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 });
 let seq=0;
 const send=(route,body,requestId)=>request(api+'/'+route,{requestId:requestId||id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const game=read(id),bySource=modifierId=>game.state.modifierInstances.find(row=>row.id==='roulette-'+modifierId);
 for(const modifierId of Object.keys(sources))assert.equal(bySource(modifierId).status,'active');
 const pool=runtime.gatePool(1,game.state);
 assert.ok(!pool.some(row=>row.id==='token'));
 assert.equal(pool.find(row=>row.id==='training').weight,36);
 assert.equal(pool.find(row=>row.id==='discovery').weight,8.5);
 assert.equal(runtime.shinyChance(game.state),0.30);
 const shopping=structuredClone(game);
 game.state.phaseState[gymKey].flowState='victoryRoad';store.write(file,game);
 const start=(playerId,requestId)=>send('victory-road',{command:'start',playerId},requestId);
 const startPlayer=async playerId=>{
  const result=await start(playerId,'roll-'+playerId);assert.equal(result.status,201,result.body.error);
  const {personalGateIds,breachedGateId}=result.body.roll;
  assert.equal(new Set(personalGateIds).size,2);assert.ok(!personalGateIds.includes('token'));assert.equal(breachedGateId,'mastery');
 };
 await startPlayer('p0');
 assert.equal((await start('p0','roll-p0')).body.duplicate,true);
 assert.equal((await start('p1','early-p1')).status,409);
 const roll=read(id).victoryRoad.rolls[0],spin=(command,extra={})=>send('victory-road',{command,rollId:roll.id,playerId:'p0',spinStage:'gate',...extra});
 const beforeToll=read(id).state.players[0].balance;
 const tolled=await spin('pay-road-toll',{optionIndex:0});assert.equal(tolled.status,200,tolled.body.error);
 const updated=read(id),replacement=updated.victoryRoad.rolls[0];
 assert.equal(updated.state.players[0].balance,beforeToll-2000);
 assert.equal(replacement.personalGateIds[1],roll.personalGateIds[1]);assert.equal(replacement.shiny,roll.shiny);
 assert.ok(!replacement.personalGateIds.includes('token'));
 const shared=await spin('accept-spin',{optionIndex:runtime.gateChoices(replacement).indexOf('mastery')});
 assert.equal(shared.status,200,shared.body.error);
 assert.equal(read(id).victoryRoad.rolls[0].gateId,'mastery');
 finishFirstGateFixture(id,file);
 await startPlayer('p1');
 assert.equal(read(id).victoryRoad.rolls[1].gateAcceptedAt,undefined);

 const paidResult=shopping.state.gymResults.find(row=>row.key===gymKey);
 for(const reward of paidResult.momentumRewards||[])reward.status='completed';
 shopping.gymPayments.payments[0].result=structuredClone(paidResult);
 shopping.state.currentPhase='shop';shopping.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,shopping);
 const snapshot=(await request(api+'/state',null,'host','GET')).body;
 snapshot.state.phaseState[gymKey].flowState='endGym';
 snapshot.state.log.unshift({id:'roulette-vr-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const ended=await request(api+'/state',{state:snapshot.state,expectedVersion:snapshot.version},'host','PUT');
 assert.equal(ended.status,200,ended.body.error);
 const expired=read(id);
 assert.deepEqual(runtime.gatePool(1,expired.state),runtime.gatePool(1));
 assert.equal(runtime.shinyChance(expired.state),0.15);
 assert.equal(expired.modifierEffectLedger.instances.filter(row=>row.status==='expired').length,Object.keys(sources).length);
 const corrected=await send('undo',{command:'undo',decisionId:'roulette-vr-end'});
 assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.modifierInstances,shopping.state.modifierInstances);
});

for(const festival of [false,true])test('M13 Gate Breach gives independent choices '+(festival?'with Festival':'without Festival'),async()=>{
 const id='gate-breach-'+festival,gymKey='Kanto:G4',file=path.join(root,'games',id+'.json'),api='/api/games/'+id;
 const runtime=require('../victory-road-runtime'),engine=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 const ids=['gate-breach',...(festival?['victory-road-festival']:[])];
 seed(id,4,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[1].siteUserId='host';seedRouteSelections(g,ids);
  g.state.pokemonRecords=[{id:'breach-pokemon',trainerId:'p0',name:'Pikachu',rosterType:'Active',status:'Active'}];
  const gen=g.openingFlowLedger.generation,def=engine.catalog.entries.find(row=>row.id==='gate-breach');
  const result=engine.assess(def,{...gen,instances:[]},adapters.providers);
  assert.ok(result.legalParameters.every(({gateId})=>[1,2,3,4,5].every(n=>runtime.gatePool(n).some(g=>g.id===gateId))));
  gen.instances[0].parameters=result.legalParameters.find(row=>row.gateId==='mastery');
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{...body,requestId:id+'-'+(++seq),expectedVersion:read(id).version});
 for(const modifierId of ids){
  for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
   const r=await send('opening-flow',{command,instanceId:'selected-'+modifierId});assert.equal(r.status,200,r.body.error);
  }
 }
 let game=read(id);game.openingFlowLedger.stage='complete';game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 assert.equal((await pay(id)).status,200);game=read(id);game.state.phaseState[gymKey].flowState='victoryRoad';
 const shopping=structuredClone(game);
 for(const playerId of ['p0','p1']){
  const result=require('../victory-road-ledger').start(game,{playerId,expectedVersion:game.version,requestId:'start-'+playerId},{now:'now',random:()=>0});
  assert.ok(result.ok,result.reason);game.victoryRoad=result.ledger;
  assert.equal(result.roll.personalGateIds.length,festival?2:1);assert.equal(result.roll.breachedGateId,'mastery');
 }
 store.write(file,game);
 const [first,second]=game.victoryRoad.rolls;
 const command=(roll,op,index)=>send('victory-road',{command:op,rollId:roll.id,playerId:roll.playerId,spinStage:'gate',optionIndex:index});
 const shared=runtime.gateChoices(first).indexOf('mastery');
 assert.equal((await command(first,'pay-road-toll',shared)).status,409);
 const chose=await command(first,'accept-spin',shared);assert.equal(chose.status,200,chose.body.error);
 assert.equal(read(id).victoryRoad.rolls[1].gateAcceptedAt,undefined);
 assert.equal((await command(second,'accept-spin',0)).status,409);
 const reward=await command(first,'draw-reward');assert.equal(reward.status,200,reward.body.error);
 assert.ok(runtime.gateById('mastery').slices.some(row=>row.id===read(id).victoryRoad.rolls[0].sliceId));
 assert.equal((await command(first,'reopen-festival-gates')).status,409);
 finishFirstGateFixture(id,file);
 const personal=await command(second,'accept-spin',0);
 assert.equal(personal.status,200,personal.body.error);
 assert.deepEqual(read(id).victoryRoad.rolls.map(r=>r.gateId),['mastery','training']);
 assert.deepEqual(runtime.gateChoices({...second,breachedGateId:second.personalGateIds[0]}),second.personalGateIds);

 const paidResult=shopping.state.gymResults.find(result=>result.key===gymKey);
 for(const reward of paidResult.momentumRewards||[])reward.status='completed';
 shopping.gymPayments.payments[0].result=structuredClone(paidResult);
 shopping.state.currentPhase='shop';shopping.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,shopping);
 const snapshot=(await request(api+'/state',null,'host','GET')).body,ending=snapshot.state;
 ending.phaseState[gymKey].flowState='endGym';
 ending.log.unshift({id:'breach-festival-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const expired=await request(api+'/state',{state:ending,expectedVersion:snapshot.version},'host','PUT');
 assert.equal(expired.status,200,expired.body.error);
 const after=read(id);
 for(const modifierId of ids){
  assert.equal(after.state.modifierInstances.find(row=>row.modifierId===modifierId).status,'expired');
  assert.equal(after.modifierEffectLedger.instances.find(row=>row.modifierId===modifierId).status,'expired');
 }
 const rollAtVictoryRoad=state=>{
  const inWindow={...state,currentPhase:'battle-results',phaseState:{...state.phaseState,[gymKey]:{currentPhase:'battle-results',flowState:'victoryRoad'}}};
  return runtime.startRoll(inWindow,runtime.baseEntitlement(inWindow,'p0'),()=>0);
 };
 const ordinary=rollAtVictoryRoad(after.state);
 assert.equal(runtime.gateChoices(ordinary),null);
 assert.equal(ordinary.breachedGateId,undefined);
 const reversed=await send('undo',{command:'undo',decisionId:'breach-festival-end'});
 assert.equal(reversed.status,200,reversed.body.error);
 const restored=read(id);
 assert.deepEqual(restored.state.modifierInstances,shopping.state.modifierInstances);
 const reopened=rollAtVictoryRoad(restored.state);
 assert.equal(reopened.personalGateIds.length,festival?2:1);
 assert.equal(reopened.breachedGateId,'mastery');
});

for(const festival of [false,true])test('M13 weighted Gate targets and Road Toll through End Shopping '+(festival?'with Festival':'without Festival'),async()=>{
 const runtime=require('../victory-road-runtime'),engine=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 const id='weighted-road-'+festival,gymKey='Kanto:G3',file=path.join(root,'games',id+'.json'),api='/api/games/'+id;
 const targets={'gate-spotlight':'training','gate-closure':'token',detour:'discovery','golden-road':null,'road-toll':null,...(festival?{}:{'equal-road':null}),...(festival?{'victory-road-festival':null}:{})};
 seed(id,3,g=>{
  g.state.players=g.state.players.slice(0,3);
  const seats=new Set(g.state.players.map(p=>p.id));g.state.battleRecords=g.state.battleRecords.filter(row=>seats.has(row.player1Id)&&seats.has(row.player2Id));
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};seedRouteSelections(g,Object.keys(targets));
  const gen=g.openingFlowLedger.generation;
  for(const [i,row] of gen.instances.entries()){
   const def=engine.catalog.entries.find(e=>e.id===row.modifierId);
   const assessment=engine.assess(def,{...gen,instances:gen.instances.slice(0,i)},adapters.providers);
   assert.equal(assessment.status,'eligible');
   const pool=assessment.legalParameters;
   if(row.modifierId==='gate-closure')assert.ok(!pool.some(p=>p.gateId==='training'));
   if(row.modifierId==='detour')assert.ok(!pool.some(p=>p.gateId==='token'));
   row.parameters=pool.find(p=>(p.gateId||null)===targets[row.modifierId]);assert.ok(row.parameters);
  }
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 for(const modifierId of Object.keys(targets)){
  for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
   const response=await send('opening-flow',{command,instanceId:'selected-'+modifierId});assert.equal(response.status,200,response.body.error);
  }
 }
 let game=read(id);game.openingFlowLedger.stage='complete';game.state.currentPhase='battle-results';
 game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);game=read(id);
 game.state.phaseState[gymKey].flowState='victoryRoad';
 for(let rank=1;rank<=5;rank++){
  const pool=runtime.gatePool(rank,game.state);
  for(const base of runtime.gatePool(festival?rank:4)){
   const entry=pool.find(row=>row.id===base.id);
   if(base.id==='token')assert.equal(entry,undefined);
   else assert.equal(entry.weight,base.weight*(base.id==='training'?2:base.id==='discovery'?0.5:1));
  }
  assert.ok(Math.abs(pool.reduce((sum,row)=>sum+row.probability,0)-1)<1e-10);
 }
 const entitlement=runtime.baseEntitlement(game.state,'p0');
 assert.throws(()=>runtime.startRoll(game.state,entitlement,()=>0,'token'),/unavailable/);
 for(const [roll,shiny] of [[0.299,true],[0.30,false]]){
  const values=festival?[0,0,roll]:[0,roll];
  const result=require('../victory-road-ledger').start(game,{playerId:'p0',expectedVersion:game.version,requestId:'road-start'},
    {now:'now',random:()=>values.shift()});
  assert.ok(result.ok,result.reason);assert.equal(result.roll.shiny,shiny);assert.equal(result.roll.gateId,'training');
  assert.equal(result.roll.placement,entitlement.placement);
  assert.equal(result.roll.wheelPlacement,festival?entitlement.placement:4);
  const reward=runtime.selectSlice({...JSON.parse(JSON.stringify(result.roll)),gateAcceptedAt:'now'},id=>id!==runtime.slicePool('training',4)[0].id,()=>0);
  assert.deepEqual(reward.slicePool,runtime.slicePool('training',festival?entitlement.placement:4).filter(row=>row.id!==runtime.slicePool('training',4)[0].id).map(({id,weight})=>({id,weight})));
 }
 const shoppingFixture=structuredClone(game);
 const started=require('../victory-road-ledger').start(game,{playerId:'p0',expectedVersion:game.version,requestId:'start-toll'},{now:'now',random:()=>0});
 assert.ok(started.ok,started.reason);game.victoryRoad=started.ledger;
 game.state.players[0].balance=2500;store.write(file,game);
 const toll=(command,requestId,index=1)=>send('victory-road',{command,rollId:started.roll.id,playerId:'p0',spinStage:'gate',requestId,...(festival?{optionIndex:index}:{})});
 if(festival){
  assert.equal(new Set(started.roll.personalGateIds).size,2);
  assert.equal((await toll('accept-spin','bad-choice',2)).status,409);
  assert.equal((await toll('draw-reward','too-early')).status,409);
 }
 const unauthorized=await request(api+'/victory-road',{command:'pay-road-toll',rollId:started.roll.id,playerId:'p0',spinStage:'gate',requestId:'foreign-toll',expectedVersion:game.version},'guest');
 assert.ok([401,403].includes(unauthorized.status));
 const poor=structuredClone(game);poor.state.players[0].balance=1999;store.write(file,poor);
 assert.equal((await toll('pay-road-toll','insufficient')).status,409);
 assert.equal(read(id).state.players[0].balance,1999);store.write(file,game);
 const paidToll=await toll('pay-road-toll','first-toll');assert.equal(paidToll.status,200,paidToll.body.error);
 const charged=read(id),replacement=charged.victoryRoad.rolls[0];
 const coin=require('../trainer-coin-progress');
 assert.equal(coin.readSpendingProgress(charged,'p0').career.spending,2000);
 assert.equal(charged.state.moneyLedger.find(entry=>entry.sourceType==='road-toll').amount,-2000);
 assert.equal(charged.state.players[0].balance,500);assert.equal(Boolean(replacement.gateAcceptedAt),!festival);
 if(festival){assert.equal(new Set(replacement.personalGateIds).size,2);assert.equal(replacement.personalGateIds[0],started.roll.personalGateIds[0]);}
 assert.equal(replacement.shiny,started.roll.shiny);assert.notEqual(replacement.gateId,'token');
 assert.equal((await toll('pay-road-toll','first-toll')).body.duplicate,true);
 assert.equal((await toll('pay-road-toll','twice')).status,409);
 const refunded=await toll('undo-road-toll','refund');assert.equal(refunded.status,200,refunded.body.error);
 assert.equal(coin.readSpendingProgress(read(id),'p0').career.spending,0);
 assert.equal(read(id).state.players[0].balance,2500);assert.equal(read(id).victoryRoad.rolls[0].gateId,started.roll.gateId);
 assert.equal((await toll('pay-road-toll','replay-toll')).status,200);
 assert.equal(coin.readSpendingProgress(read(id),'p0').career.spending,2000);
 assert.equal(read(id).victoryRoad.rolls[0].gateId,replacement.gateId);
 if(festival){
  assert.deepEqual(read(id).victoryRoad.rolls[0].personalGateIds,replacement.personalGateIds);
  assert.equal((await toll('reroll-spin','locked-slot',1)).status,409);
  const choice=await toll('accept-spin','choose-second',1);assert.equal(choice.status,200,choice.body.error);
  assert.equal(read(id).victoryRoad.rolls[0].gateId,replacement.personalGateIds[1]);
  assert.equal((await toll('accept-spin','choose-second',1)).body.duplicate,true);
  assert.equal((await toll('undo-road-toll','after-choice')).status,409);
  assert.equal((await toll('reopen-festival-gates','reopen')).status,200);
  assert.deepEqual(read(id).victoryRoad.rolls[0].personalGateIds,replacement.personalGateIds);
  assert.equal((await toll('accept-spin','choose-first',0)).status,200);
  assert.equal(read(id).victoryRoad.rolls[0].gateId,replacement.personalGateIds[0]);
  const drawn=await toll('draw-reward','festival-reward');assert.equal(drawn.status,200,drawn.body.error);
  assert.equal(read(id).victoryRoad.rolls[0].gateId,replacement.personalGateIds[0]);
  assert.equal((await toll('reopen-festival-gates','after-reward')).status,409);
 }
 // Resume the separate End Shopping boundary from the paid Gym fixture.
 game=shoppingFixture;
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,game);
 const end=structuredClone(game.state);end.phaseState[gymKey].flowState='endGym';
 end.log.unshift({id:'gate-modifiers-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const settled=await request(api+'/state',{state:require('../route-private-runtime').project(end,game,'host'),expectedVersion:game.version},'host','PUT');
 assert.equal(settled.status,200,settled.body.error);
 assert.deepEqual(runtime.gatePool(1,read(id).state),runtime.gatePool(1));assert.equal(runtime.shinyChance(read(id).state),0.15);
 const reversed=await send('undo',{command:'undo',decisionId:'gate-modifiers-end'});assert.equal(reversed.status,200,reversed.body.error);
 assert.deepEqual(runtime.gatePool(1,read(id).state),runtime.gatePool(1,game.state));assert.equal(runtime.shinyChance(read(id).state),0.30);
});

const partyPermissionScenarios=[
 ['berry-season',{},{item:'Oran Berry'}],
 ['level-equalizer',{},{}],
 ['type-specialization',{type:'Electric'},{moves:['Parabolic Charge']}],
 ['weather-license',{weather:'Sand'},{ability:'Sand Stream'}],
 ['terrain-license',{terrain:'Psychic'},{ability:'Psychic Surge'}]
];
const exhibitionPermissionScenarios=[
 ['alphabet-cup-exhibition',{},{moves:['Poison Jab']}],
 ['stabmons-exhibition',{},{moves:['Thunder Cage']}],
 ['aaa-exhibition',{},{ability:'Intimidate'}],
 ['inheritance-exhibition',{},{ability:'Run Away',moves:['Quick Attack'],inheritanceDonorId:'holder-1'}]
];
for(const [mode,modifierId,parameters,set] of [
 ...[...partyPermissionScenarios,...exhibitionPermissionScenarios].map(row=>['Rule Echo',...row]),
 ...[...partyPermissionScenarios,...exhibitionPermissionScenarios].map(row=>['Roulette',...row])
])test(mode+' restores '+modifierId+' permissions through Team Lock, payout and correction',async()=>{
 const carried=mode==='Rule Echo',id=(carried?'echo':'roulette')+'-set-'+modifierId,gym=5,gymKey='Kanto:G5';
 const file=path.join(root,'games',id+'.json'),rules=require('../server-team-rules');
 seed(id,gym,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=40;
  g.state.pokemonRecords=['Pikachu','Eevee'].map((name,i)=>({id:'holder-'+i,name,trainerId:'p0',status:'Active',rosterType:'Active',
   effectBuffs:[{id:'bonus-'+i,type:'levelBonus',amount:3,status:'active',duration:'permanent'}]}));
  if(carried)seedPreviousEcho(g,modifierId,parameters);
  else applyRoulettePartyClause(g,gymKey,modifierId,parameters);
 });
 if(carried)await startEchoOpening(id,gymKey);
 let game=read(id);
 assert.deepEqual(game.state.modifierInstances[0].parameters??{},parameters);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const context=rules.createValidationContext(game.state);
 const slots=game.state.pokemonRecords.map((p,i)=>{
  const slot={pokemonRecordId:p.id,moves:[],...(!i||set.item?set:{})};
  slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot);return slot;
 });
 const build={id:'carried-set',gym,series:'Kanto',playerId:'p0',slots};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const submit=async requestId=>{
  writeTeamFixture(file,game);
  return request('/api/games/'+id+'/player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id,requestId,expectedVersion:game.version});
 };
 if(set.ability&&!set.inheritanceDonorId){
  slots[1].ability=set.ability;
  const denied=await submit('two-holders');assert.equal(denied.status,409);assert.match(denied.body.error,/License|AAA Exhibition/);
  delete slots[1].ability;
 }
 if(set.inheritanceDonorId){
  slots[0].inheritanceDonorId=slots[0].pokemonRecordId;
  const denied=await submit('self-donor');assert.equal(denied.status,409);
  slots[0].inheritanceDonorId=set.inheritanceDonorId;
 }
 const signed=await submit('lock');assert.equal(signed.status,200,signed.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const team=game.state.battleTeams[gymKey].p0,locked=team.lockedSlots[0].setSnapshot;
 if(set.item)assert.equal(team.lockedSlots[1].setSnapshot.itemInventoryItemId,'berry-season:oran-berry');
 if(set.moves)assert.deepEqual(locked.moves,set.moves);
 if(set.ability)assert.equal(locked.ability,set.ability);
 if(set.inheritanceDonorId)assert.equal(locked.inheritanceDonorId,set.inheritanceDonorId);
 if(parameters.weather||parameters.terrain)assert.equal(team[Object.keys(parameters)[0]+'LicensePokemonId'],'holder-0');
 if(modifierId==='aaa-exhibition')assert.equal(team.aaaExhibitionPokemonId,'holder-0');
 const equalized=modifierId==='level-equalizer';
 assert.equal(locked.level,equalized?100:103);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const verify=(state,active)=>{
  assert.equal(state.modifierInstances[0].status,active?'active':'expired');
  if(equalized)assert.equal(require('../team-set-rules').create(rules.createValidationContext(state)).teambuilderEffectiveLevelForPokemon(state.pokemonRecords[0]),active?100:103);
  else assert.equal(rules.validateTeam(state,'p0',build).valid,active);
  assert.deepEqual(state.battleTeams[gymKey].p0,team);
 };
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);verify(read(id).state,false);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);verify(read(id).state,true);
});
test('M9.15 Berry Season, Level Equalizer and Type Specialization survive selected setup, Team Lock and payout correction',async()=>{
 const id='berry-level-opening',gymKey='Kanto:G3',file=path.join(root,'games',id+'.json');
 const modifiers=['berry-season','level-equalizer','type-specialization'],rules=require('../server-team-rules');
 seed(id,3,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.players[0].badgePoints=40;
  g.state.pokemonRecords=[3,-2].map((amount,i)=>({id:'holder-'+i,name:i?'Eevee':'Pikachu',trainerId:'p0',status:'Active',rosterType:'Active',
   effectBuffs:[{id:'candy-'+i,type:'levelBonus',amount,duration:'permanent',status:'active'}]}));
  seedRouteSelections(g,modifiers);
  const gen=g.openingFlowLedger.generation,engine=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
  const options=engine.assess(engine.catalog.entries.find(row=>row.id==='type-specialization'),{...gen,instances:[]},adapters.providers);
  assert.equal(options.legalParameters.length,new Set(options.legalParameters.map(row=>row.type)).size);
  gen.instances.at(-1).parameters=options.legalParameters.find(row=>row.type==='Electric');

 });
 let seq=0;
 const send=(route,body)=>request('/api/games/'+id+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const levels=state=>state.pokemonRecords.filter(p=>p.trainerId==='p0').map(p=>require('../team-set-rules').create(rules.createValidationContext(state)).teambuilderEffectiveLevelForPokemon(p));
 const options=state=>rules.createPermissions(state).legalHeldItemOptionsForPlayer(state.players[0]);
 const initial=read(id).state;assert.deepEqual(levels(initial),[103,98]);
 for(const modifier of modifiers){
  for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
   const r=await send('opening-flow',{command,instanceId:'selected-'+modifier});assert.equal(r.status,200,r.body.error);
  }
 }
 let game=read(id);
 assert.deepEqual(levels(game.state),[100,100]);
 const moves=(state,p)=>rules.createAccess(state).legalMoveOptionsForPokemon(p,state.players[0],{partySlotIndex:4}).map(row=>row.name);
 const special='Parabolic Charge',pikachu=game.state.pokemonRecords[0],eevee=game.state.pokemonRecords[1];
 assert.ok(!moves(initial,pikachu).includes(special));
 assert.ok(moves(game.state,pikachu).includes(special));assert.ok(!moves(game.state,eevee).includes(special));
 assert.ok(!rules.createAccess(game.state).legalMoveOptionsForPokemon(pikachu,game.state.players[0]).some(m=>m.name===special));
 const inheritance={...game.state,modifierInstances:[...game.state.modifierInstances,{modifierId:'inheritance-exhibition',status:'active',gymKey}]};
 assert.ok(!rules.createAccess(inheritance).legalMoveOptionsForPokemon(eevee,game.state.players[0],{
  partySlotIndex:1,inheritanceDonorId:pikachu.id
 }).some(m=>m.name===special));
 const embargo={...game.state,modifierInstances:[...game.state.modifierInstances,{modifierId:'move-embargo',status:'active',gymKey}]};
 assert.ok(!moves(embargo,pikachu).includes(special));
 const dual={...pikachu,name:'Lanturn',currentSpecies:'Lanturn'};
 const before=new Set(moves(initial,dual)),added=moves(game.state,dual).filter(name=>!before.has(name));
 const moveTypes=new Map(Object.values(require('../pokemon-build-data').moves).map(move=>[move.name,move.type]));
 assert.ok(added.length);assert.ok(added.every(name=>moveTypes.get(name)==='Electric'));
 const equipment={...game.state,modifierInstances:[...game.state.modifierInstances,{modifierId:'open-equipment',status:'active',gymKey}]};
 assert.equal(options(equipment).find(item=>item.name==='Oran Berry').source,'berry-season');
 assert.equal(options(equipment).find(item=>item.name==='Leftovers').source,'open-equipment');
 const items=options(game.state);assert.ok(items.some(i=>i.name==='Oran Berry'&&i.source==='berry-season'));
 assert.ok(!items.some(i=>['Leftovers','Berry Juice'].includes(i.name)));
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const context=rules.createValidationContext(game.state);
 const slots=game.state.pokemonRecords.map(p=>{
  const slot={pokemonRecordId:p.id,item:'Oran Berry',moves:p.id===pikachu.id?[special]:[]};
  slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot);return slot;
 });
 const build={id:'berry-build',playerId:'p0',gym:3,series:'Kanto',slots};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const submit=()=>{
  writeTeamFixture(file,game);
  return send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 };
 slots[1].moves=[special];slots[1].teraType='Electric';
 const illegal=await submit();assert.equal(illegal.status,409);assert.match(illegal.body.error,/Parabolic Charge/);
 slots[1].moves=[];delete slots[1].teraType;
 const locked=await submit();
 assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const frozen=game.state.battleTeams[gymKey].p0.lockedSlots.filter(s=>s.pokemonRecordId);
 assert.deepEqual(frozen.map(s=>[s.setSnapshot.item,s.setSnapshot.itemInventoryItemId,s.setSnapshot.level]),[
  ['Oran Berry','berry-season:oran-berry',100],['Oran Berry','berry-season:oran-berry',100]
 ]);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 assert.equal((await pay(id)).status,200);const paid=read(id).state;
 assert.ok(!moves(paid,pikachu).includes(special));assert.deepEqual(levels(paid),[103,98]);assert.ok(!options(paid).some(i=>i.source==='berry-season'));
 const expired=rules.validateTeam(paid,'p0',build);
 assert.equal(expired.valid,false);
 assert.match(expired.issues.map(issue=>issue.message).join(' '),/Oran Berry requires current held-item permission/);
 assert.equal((await undo(id)).status,200);const restored=read(id).state;
 assert.deepEqual(levels(restored),[100,100]);assert.equal(rules.validateTeam(restored,'p0',build).valid,true);
 const buffs=s=>s.pokemonRecords.filter(p=>p.trainerId==='p0').map(p=>p.effectBuffs);
 assert.deepEqual(buffs(restored),buffs(initial));
 assert.deepEqual(restored.players[0].inventory,initial.players[0].inventory);
});

for(const modifierId of ['no-held-items','choice-embargo','open-equipment']){
 for(const mode of ['weighted','echo','roulette'])test('M9.14 '+modifierId+' via '+mode+' enforces held items at Team Lock and reverses at payout',async()=>{
 const gym=mode==='echo'?5:2,id=mode+'-'+modifierId,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const borrow=modifierId==='open-equipment';
 const noItems=modifierId==='no-held-items';
 seed(id,gym,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=20;
  g.state.players[0].inventory=['Choice Band','Choice Specs','Choice Scarf','Leftovers'].map(name=>({id:name,name,type:'ITEM'}));
  g.state.pokemonRecords=[{id:'holder',name:'Pikachu',trainerId:'p0',status:'Active',rosterType:'Active'}];
  if(borrow)g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'second',name:'Eevee'});
  if(mode==='echo')seedPreviousEcho(g,modifierId);else if(mode==='weighted')seedRouteSelections(g,[modifierId]);
  else applyRoulettePartyClause(g,gymKey,modifierId);
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const opening=command=>send('opening-flow',{command,instanceId:'selected-'+modifierId});
 if(mode==='echo')await startEchoOpening(id,gymKey);
 else if(mode==='weighted')for(const command of ['resolve-selected-modifier','undo-selected-modifier','resolve-selected-modifier']){
  const r=await opening(command);assert.equal(r.status,200,r.body.error);
 }
 let game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slot={pokemonRecordId:'holder',moves:[],assignedBadgePoints:0},build={id:'held-build',series:'Kanto',gym,playerId:'p0',slots:[slot]};
 slot.assignedBadgePoints=require('../server-team-rules').createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const submit=item=>{
  slot.item=item;writeTeamFixture(file,game);
  return send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 };
 if(borrow){
  build.slots.push({pokemonRecordId:'second',moves:[],item:'Life Orb',assignedBadgePoints:2});
  const denied=await submit('Focus Sash');assert.equal(denied.status,409);assert.match(denied.body.error,/Open Equipment covers one/);
  build.slots[1].item='Leftovers';
  const forged=await submit('Made Up Item');assert.equal(forged.status,409);assert.match(forged.body.error,/permission/);
 }
 for(const item of borrow?[]:noItems?['Leftovers','Choice Band']:['Choice Band','Choice Specs','Choice Scarf']){
  const denied=await submit(item);assert.equal(denied.status,409);
  assert.match(denied.body.error,noItems?/No Held Items/:/Choice Embargo/);
  assert.equal(read(id).state.battleTeams?.[gymKey]?.p0,undefined);
 }
 const legal=borrow?'Focus Sash':noItems?'':'Leftovers';
 const locked=await submit(legal);assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.item,legal);
 if(borrow)assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.itemInventoryItemId,'open-equipment:focus-sash');
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 if(borrow){
  assert.match(require('../server-team-rules').validateTeam(read(id).state,'p0',build).issues.map(issue=>issue.message).join(' '),/held-item permission/);
 }
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'active');
 if(borrow)assert.equal(require('../server-team-rules').validateTeam(read(id).state,'p0',build).valid,true);
 assert.deepEqual(read(id).state.players[0].inventory,game.state.players[0].inventory);
 });
}

const partyClauses={'all-out-offense':'All-Out Offense','technical-battle':'Technical Battle','item-clause':'Item Clause'};
const partyClauseIds=Object.keys(partyClauses);
const partyScenarios=[['named'],...partyClauseIds.map(id=>['echo',id]),...partyClauseIds.map(id=>['roulette',id])];
for(const [mode,clause] of partyScenarios)test('M9.1 Party clauses via '+mode+(clause?' '+clause:'')+' reject an illegal Team Lock, preserve the legal set, and reverse with payout',async()=>{
 const gym=mode==='echo'?5:2,id='m91-party-'+mode+(clause?'-'+clause:''),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const ids=clause?[clause]:partyClauseIds;
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].badgePoints=20;g.state.players[0].inventory=[{id:'leftovers',name:'Leftovers',type:'ITEM'}];
  g.state.pokemonRecords=['Pikachu','Eevee'].map((name,index)=>({id:'party-'+index,name,trainerId:'p0',status:'Active',rosterType:'Active'}));
  if(mode==='echo')seedPreviousEcho(g,clause);
  if(mode==='roulette')applyRoulettePartyClause(g,gymKey,clause);
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:'clauses-'+(++sequence),expectedVersion:read(id).version,...body});
 const stage=(modifierId,command='apply')=>send('gym-modifiers',{command,gymKey,modifierId});
 if(mode==='echo')await startEchoOpening(id,gymKey);
 if(mode==='named'){
  for(const modifier of ids)assert.equal((await stage(modifier)).status,200);
  assert.equal((await stage('item-clause','undo')).status,200);
  assert.equal((await stage('item-clause')).status,200);
 }
 let game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const slots=[{pokemonRecordId:'party-0',moves:['Thunder','Thunder'],item:'Leftovers'},
  {pokemonRecordId:'party-1',moves:['Tackle','Quick Attack'],item:'leftovers'}];
 const build={id:'test-build',playerId:'p0',series:'Kanto',gym,slots};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 const context=require('../server-team-rules').createValidationContext(game.state);
 slots.forEach(slot=>slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot));
 writeTeamFixture(file,game);
 const submit=()=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:gymKey,buildId:build.id});
 const rejected=await submit();
 assert.equal(rejected.status,409);
 for(const modifier of ids)assert.match(rejected.body.error,new RegExp(partyClauses[modifier]));
 assert.equal(read(id).state.battleTeams?.[gymKey]?.p0,undefined);
 slots[0].moves=['Thunderbolt','Quick Attack'];slots[1].item='';
 store.write(file,game);
 const accepted=await submit();assert.equal(accepted.status,200,accepted.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);
 assert.deepEqual(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.moves,['Thunderbolt','Quick Attack']);
 assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.item,'Leftovers');
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 assert.deepEqual(read(id).state.battleTeams[gymKey].p0,game.state.battleTeams[gymKey].p0);
});

test('M15.2 Roulette Token Holiday retains one Ditto across sources and waits for dependent Token undo',async()=>{
 const id='roulette-token-holiday',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-08T12:00:00Z';
 seed(id,3,game=>{
  game.state.players[0].inventory=[{id:'ditto',name:'Ditto',type:'TOKEN'}];
  applyRoulettePartyClause(game,gymKey,'token-holiday');
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const use=()=>send('inventory',{command:'ditto',playerId:'p0',inventoryId:'ditto',definitionId:'rare-candy'});
 let game=read(id);
 effects.apply(game,{addModifierId:'token-embargo',instanceId:'embargo'},now);store.write(file,game);
 const blocked=await use();assert.equal(blocked.status,409);assert.match(blocked.body.error,/Embargo/);
 game=read(id);
 const lift=effects.apply(game,{removeId:'embargo'},now);store.write(file,game);
 const first=await use();assert.equal(first.status,200,first.body.error);
 game=read(id);
 assert.throws(()=>effects.reverse(game,lift),/Undo later Token uses/);
 assert.equal(game.state.tokenConsumptions[0].status,'holiday-retained');
 assert.equal(game.state.tokenHolidayUses.length,1);
 effects.apply(game,{removeId:'roulette-token-holiday'},now);
 const reactivate=effects.apply(game,{addModifierId:'token-holiday',instanceId:'next-holiday'},now);
 store.write(file,game);
 const second=await use();assert.equal(second.status,200,second.body.error);
 game=read(id);
 assert.equal(game.state.tokenConsumptions[0].status,'consumed');
 assert.equal(game.state.tokenHolidayUses.length,1);
 assert.throws(()=>effects.reverse(game,reactivate),/Undo later Token uses/);
 const decisionId=game.undoFoundation.decisions.at(-1).id;
 const reversed=await send('undo',{command:'undo',decisionId});assert.equal(reversed.status,200,reversed.body.error);
 game=read(id);
 effects.reverse(game,JSON.parse(JSON.stringify(reactivate)));
 assert.equal(game.state.tokenHolidayUses.length,1);
 effects.apply(game,{addModifierId:'token-holiday',instanceId:'final-holiday'},now);
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,game);
 const loaded=await request(api+'/state',null,'host','GET');assert.equal(loaded.status,200);
 game=read(id);
 const end=structuredClone(game.state);end.phaseState[gymKey].flowState='endGym';
 end.log.unshift({id:'holiday-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const settled=await request(api+'/state',{state:require('../route-private-runtime').project(end,game,'host'),expectedVersion:game.version},'host','PUT');
 assert.equal(settled.status,200,settled.body.error);
 assert.equal(read(id).state.modifierInstances.find(row=>row.id==='final-holiday').status,'expired');
 const undoEnd=await send('undo',{command:'undo',decisionId:'holiday-end'});assert.equal(undoEnd.status,200,undoEnd.body.error);
 assert.equal(read(id).state.modifierInstances.find(row=>row.id==='final-holiday').status,'active');
 assert.equal(read(id).state.tokenHolidayUses.length,1);
});

for (const [modifierId,mode] of [['token-embargo','named'],['ceasefire','named'],['token-embargo','weighted'],['ceasefire','weighted'],['ceasefire','echo'],['token-embargo','roulette'],['ceasefire','roulette']]) test(`M8.5 ${modifierId} from ${mode} through End Shopping`,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',roulette=mode==='roulette',embargo=modifierId==='token-embargo';
 const gym=carried?5:3,gymKey='Kanto:G'+gym,id='m85-'+modifierId+'-'+mode,api='/api/games/'+id;
 const file=path.join(root,'games',id+'.json'),effectId=embargo?'rare-candy':'restrict-token';
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].inventory=[{id:'blocked-token',type:'TOKEN',name:embargo?'Rare Candy':'Restrict',tokenDefinitionId:effectId},
   {id:'extra',type:'TOKEN',name:'Extra Encounter',tokenDefinitionId:'extra-encounter-token'}];
  g.state.pokemonRecords=[{id:'trade-pokemon',name:'Pikachu',trainerId:'p0',status:'Active',rosterType:'Active',
   effectBuffs:[{id:'prior-candy',type:'levelBonus',amount:1,status:'active',duration:'permanent'}]}];
  if(weighted){seedRouteSelections(g,embargo?['token-holiday','token-embargo']:['trade-deadline','ceasefire']);g.state.players[1].siteUserId='host';}
  if(carried){seedPreviousEcho(g,modifierId);g.state.players[1].siteUserId='host';}
  if(roulette){
   applyRoulettePartyClause(g,gymKey,embargo?'token-holiday':'trade-deadline');
   applyRoulettePartyClause(g,gymKey,modifierId);
  }
 });
 await request(api+'/state',null,'host','GET');
 let sequence=0;
 const command=(route,body)=>request(api+'/'+route,{requestId:'m85-'+(++sequence),expectedVersion:read(id).version,...body});
 const stage=(id,op)=>weighted?command('opening-flow',{command:op==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+id}):
   command('gym-modifiers',{command:op,gymKey,modifierId:id});
 const apply=id=>stage(id,'apply');
 if(!roulette){
  if(embargo)assert.equal((await apply('token-holiday')).status,200);
  if(weighted&&!embargo)assert.equal((await apply('trade-deadline')).status,200);
  if(carried)await startEchoOpening(id,gymKey);else assert.equal((await apply(modifierId)).status,200);
  if(embargo){
   assert.equal((await stage('token-holiday','undo')).status,200);
   const suppressed=await apply('token-holiday');assert.equal(suppressed.status,409);assert.match(suppressed.body.error,/suppresses/);
   assert.equal((await stage(modifierId,'undo')).status,200);
   assert.equal((await apply('token-holiday')).status,200);
   assert.equal((await apply(modifierId)).status,200);
  }else if(!weighted&&!carried)assert.equal((await apply('trade-deadline')).status,200);
 }
 let game=read(id);
 game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
 if(weighted||carried){game.openingFlowLedger.stage='complete';if(game.state.openingFlow)game.state.openingFlow.stage='complete';}
 require('../provisional-declaration-runtime').actionGymState(game.state,{create:true}).turnOrderPlayerIds=['p0','p1','p2','p3','p4'];
 if(embargo)giveAvailablePresence(game.state);
 store.write(file,game);
 const claim=await command('provisional-declarations',{declarationId:'m85-root',claimKey:'m85-root',declaringPlayerId:'p0',inventoryRecordId:'blocked-token',effectContractId:effectId});
 assert.equal(claim.status,409);assert.match(claim.body.reason,embargo?/Token Embargo/:/Ceasefire/);
 if(embargo){
  const before=read(id);
  assert.equal(before.state.classStateByPlayerId.p0.presence,2);
  const repeat=await command('provisional-declarations',{declarationId:'m85-root',claimKey:'m85-root',declaringPlayerId:'p0',inventoryRecordId:'blocked-token',effectContractId:effectId});
  assert.equal(repeat.status,409);assert.match(repeat.body.reason,/Token Embargo/);
  const forced=await command('presence-choice',{playerId:'p0',activityId:'opening-class-presence:'+game.state.modifierInstances.find(m=>m.modifierId===modifierId).id,protect:true});
  assert.equal(forced.status,409);
  assert.equal((await request(api+'/state',null,'host','GET')).status,200);
  const reloaded=read(id);
  for(const field of ['players','classStateByPlayerId','interactionEvents','moneyLedger','log'])assert.deepEqual(reloaded.state[field],before.state[field],field);
  assert.equal(reloaded.version,before.version);
  const extra=await command('route-action',{command:'extra-encounter',playerId:'p0',routeNumber:1,tokenId:'extra'});
  assert.equal(extra.status,409);assert.match(extra.body.error,/Embargo/);
 }
 const offer=await command('transaction',{command:'offer',playerId:'p0',draft:{fromPlayerId:'p0',toPlayerId:'p1',pokemon:[{pokemonRecordId:'trade-pokemon'}]}});
 assert.equal(offer.status,200,offer.body.error);
 const accepted=await command('transaction',{command:'accept',playerId:'p1',transactionId:offer.body.outcome.transactionId});
 assert.equal(accepted.status,200,accepted.body.error);
 game=read(id);
 assert.equal(game.state.pokemonRecords[0].trainerId,'p1');
 assert.equal(game.state.pokemonRecords[0].effectBuffs[0].id,'prior-candy');
 assert.equal(game.state.players[0].inventory.length,2);
 assert.equal(game.state.tokenConsumptions?.length||0,0);
 if(embargo)assert.equal(game.state.classStateByPlayerId.p0.presence,2);
 game.state.currentPhase='shop';game.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 store.write(file,game);
 const end=structuredClone(game.state);end.phaseState[gymKey].flowState='endGym';
 end.log.unshift({id:'m85-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const settled=await request(api+'/state',{state:require('../route-private-runtime').project(end,game,'host'),expectedVersion:game.version},'host','PUT');
 assert.equal(settled.status,200,settled.body.error);
 game=read(id);
 assert.equal(game.state.modifierInstances.find(row=>row.modifierId===modifierId).status,'expired');
 assert.equal(game.state.moneyLedger.length,0);
 if(embargo)assert.equal(game.state.classStateByPlayerId.p0.presence,0); // Normal Gym-end expiry, not protection spending.
 const undone=await command('undo',{command:'undo',decisionId:'m85-end'});
 assert.equal(undone.status,200,undone.body.error);
 assert.equal(read(id).state.modifierInstances.find(row=>row.modifierId===modifierId).status,'active');
 if(roulette&&!embargo)assert.equal(require('../token-control-effects').ceasefireActive(read(id).state),true);
 if(embargo)assert.equal(read(id).state.classStateByPlayerId.p0.presence,2);
});

for (const [suppressed,mode] of [[false,'named'],[true,'named'],[false,'weighted'],[false,'echo'],[false,'roulette']]) test(`M8.3 Trade Deadline ${suppressed?'is suppressed by Ceasefire':'settles qualifying trades and reverses at End Shopping'} (${mode})`,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',roulette=mode==='roulette';
 const id=suppressed?'deadline-ceasefire':'trade-deadline-'+mode,gym=carried?5:suppressed?2:4,gymKey=`Kanto:G${gym}`;
 const api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[4].inventory=[{id:'marked',name:'Reroll',type:'TOKEN'}];
  g.state.pokemonRecords=[{id:'gift',trainerId:'p1',name:'Abra',status:'Active',rosterType:'Active'},
   {id:'pending',trainerId:'p4',name:'Ralts',status:'Active',rosterType:'Active'}];
  if(suppressed)g.state.modifierInstances=[{id:'ceasefire',instanceId:'ceasefire',modifierId:'ceasefire',gymKey,status:'active',source:'victory-road',contributesToLoad:true}];
  if(weighted){seedRouteSelections(g,['trade-deadline','inventory-purge']);g.state.players.forEach(p=>p.siteUserId='host');}
  if(carried){seedPreviousEcho(g,'trade-deadline');g.state.players.forEach(p=>p.siteUserId='host');}
  if(roulette)applyRoulettePartyClause(g,gymKey,'trade-deadline');
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 async function command(route,body) {
  const result=await request(api+'/'+route,{...body,requestId:id+'-'+(++seq),expectedVersion:read(id).version});
  assert.equal(result.status,200,result.body.error);return result.body;
 }
 const modifier=modifierId=>weighted?command('opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-'+modifierId}):command('gym-modifiers',{command:'apply',modifierId,gymKey});
 if(carried)await startEchoOpening(id,gymKey);else if(!roulette)await modifier('trade-deadline');
 if(!suppressed&&!roulette)await modifier('inventory-purge');
 const g=read(id);if(weighted||carried){g.openingFlowLedger.stage='complete';if(g.state.openingFlow)g.state.openingFlow.stage='complete';}
 g.state.currentPhase='shop';g.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};store.write(file,g);
 const offer=async (from,to,details)=> (await command('transaction',{command:'offer',playerId:from,draft:{fromPlayerId:from,toPlayerId:to,...details}})).outcome.transactionId;
 const accept=(playerId,transactionId)=>command('transaction',{command:'accept',playerId,transactionId});
 const trade=await offer('p0','p1',{requested:{pokemon:[{pokemonRecordId:'gift'}]}});
 await accept('p1',trade);
 assert.equal(read(id).state.pokemonRecords.find(row=>row.id==='gift').trainerId,'p0');
 const tradeDecision=read(id).undoFoundation.decisions.find(row=>row.tradeId===trade && row.after.trade.status==='completed');
 await accept('p3',await offer('p2','p3',{moneyAmount:100}));
 await offer('p4','p0',{pokemon:[{pokemonRecordId:'pending'}]});
 const before=read(id).state;
 const save=state=>{
  const game=read(id);
  return request(api+'/state',{state:require('../route-private-runtime').project(state,game,'host'),expectedVersion:game.version},'host','PUT');
 };
 const end=async()=>{
  const next=structuredClone(read(id).state);
  next.phaseState[gymKey].flowState='endGym';
  next.log.unshift({id:'end-shopping-'+(++seq),type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
  const response=await save(next);assert.equal(response.status,200,response.body.error);return response.body.tokenLifecycle;
 };
 const patch=await end(), ended=read(id);
 const deadlineRows=state=>state.moneyLedger.filter(row=>row.sourceType==='modifier-trade-deadline');
 assert.deepEqual((patch.cash||[]).map(row=>[row.playerId,row.amount]),suppressed?[]:[['p2',-3000],['p3',-3000],['p4',-3000]]);
 assert.deepEqual(ended.state.players.map(player=>player.balance),suppressed?[1000,1000,900,1100,1000]:[1000,1000,-2100,-1900,-2000]);
 assert.equal(ended.modifierEffectLedger.instances.find(row=>row.modifierId==='trade-deadline').status,'expired');
 assert.equal(ended.state.players[4].inventory.length,suppressed||roulette?1:0);
 if(roulette)assert.ok(deadlineRows(ended.state).every(row=>row.modifierInstanceId==='roulette-trade-deadline'));
 assert.equal(ended.state.log.find(row=>row.title==='Trade Deadline').summary.includes('Ceasefire'),suppressed);
 if(!suppressed){
  const forged=structuredClone(ended.state);forged.moneyLedger=forged.moneyLedger.filter(row=>row.sourceType!=='modifier-trade-deadline');
  assert.equal((await save(forged)).status,409);
 }
 assert.equal((await save(ended.state)).status,200);
 assert.equal(deadlineRows(read(id).state).length,suppressed?0:3);
 const boundary=read(id).undoFoundation.decisions.find(row=>row.gymEndModifierExpiries);
 assert.equal(boundary.gymEndModifierExpiries.length,suppressed||roulette?1:2);
 await command('undo',{command:'undo',decisionId:boundary.id});
 const reopened=read(id);
 assert.deepEqual(reopened.state.players,before.players);
 assert.deepEqual(reopened.state.moneyLedger,before.moneyLedger);
 assert.ok(reopened.modifierEffectLedger.instances.every(row=>row.status==='active'));
 await command('undo',{command:'undo',decisionId:tradeDecision.id});
 await end();
 assert.equal(deadlineRows(read(id).state).length,suppressed?0:5);
});

for(const mode of ['named','echo','roulette'])test(mode+' Inventory Purge marks opening Tokens and settles once at End Shopping with undo',async()=>{
 const carried=mode==='echo',roulette=mode==='roulette';
 const gym=carried?5:4,id='inventory-purge-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const token=(id,name='Reroll')=>({id,name,type:'TOKEN'});
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].inventory=[token('a'),token('b'),{id:'ticket',name:'Legacy Ticket',type:'TICKET'}];
  g.state.players[1].inventory=[token('c'),token('restored')];
  if(carried){
   seedPreviousEcho(g,'inventory-purge');
   g.modifierEffectLedger={instances:[{id:'original',modifierId:'inventory-purge',gymKey:'Kanto:G4',status:'expired',
     parameters:{markedTokenIds:['a','b','c','restored','missing']},markedSince:'2026-01-01T00:00:00Z'}],receipts:[],events:[]};
   g.state.tokenConsumptions=[{id:'old-use',tokenId:'b',status:'restored',consumedAt:'2026-01-02T00:00:00Z'}];
  }
  if(roulette){
   require('../modifier-facilities').captureGymStart(g);
   g.facilityGymStart.capturedAt='2026-12-07T12:00:00Z';
   g.state.players[3].inventory.push(token('later'));
   g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
   const effects=require('../modifier-roulette-effects');
   const added=effects.apply(g,{addModifierId:'inventory-purge',instanceId:'roulette-purge',
    markedTokenIds:['a','b','c','restored']},'2026-12-07T13:00:00Z');
   const active=structuredClone(g.state.modifierInstances);
   const removed=effects.apply(g,{removeId:'roulette-purge'},'2026-12-07T14:00:00Z');
   assert.equal(g.state.modifierInstances[0].status,'canceled');
   effects.reverse(g,JSON.parse(JSON.stringify(removed)));
   assert.deepEqual(g.state.modifierInstances,active);
   effects.reverse(g,JSON.parse(JSON.stringify(added)));
   effects.apply(g,{addModifierId:'inventory-purge',instanceId:'roulette-purge',
    markedTokenIds:['a','b','c','restored']},'2026-12-07T13:00:00Z');
  }
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const mod=command=>request(api+'/gym-modifiers',{command,modifierId:'inventory-purge',gymKey,expectedVersion:read(id).version,requestId:'inventory-purge-'+(++seq)});
 if(carried){
  const missing=read(id);missing.modifierEffectLedger.instances[0].parameters.markedTokenIds=['gone'];
  const opened=require('../opening-flow-commands').execute(missing,'host',{profile:'weighted',command:'start',gymKey,requestId:'no-marks',expectedVersion:missing.version},{now:'2026-12-06T00:00:00Z'});
  assert.ok(opened.ok,opened.reason);assert.equal(opened.game.openingFlowLedger.generation.startingLoad,0);
  assert.ok(!opened.game.state.modifierInstances?.some(row=>row.modifierId==='inventory-purge'));
  await startEchoOpening(id,gymKey);
 }
 else if(!roulette)assert.equal((await mod('apply')).status,200);
 const marks=()=>read(id).state.modifierInstances[0].parameters.markedTokenIds;
 assert.deepEqual(new Set(marks()),new Set(['a','b','c','restored']));
 if(!carried&&!roulette){
 const selected=marks();assert.equal((await mod('undo')).status,200);
 assert.equal((await mod('apply')).status,200);assert.deepEqual(marks(),selected);
 }
 let g=read(id);
 if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);
 // Continue from the paid save, including the server's completed Echo opening load.
 g=read(id);
 assert.equal(g.state.modifierInstances[0].status,'active');
 // This fixture jumps to Shopping after the intervening reward windows.
 const paidResult=g.state.gymResults.find(row=>row.key===gymKey);
 for(const reward of paidResult.momentumRewards||[])if(reward.kind==='momentum-wheel')reward.status='completed';
 g.gymPayments.payments[0].result=structuredClone(paidResult);
 g.state.currentPhase='shop';g.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 g.state.players[0].inventory=g.state.players[0].inventory.filter(item=>item.id!=='a');
 g.state.players[3].inventory.unshift(g.state.players[1].inventory.shift());
 if(!roulette)g.state.players[3].inventory.push(token('later'));
 const owner=g.state.players[1], inventoryItem=owner.inventory.pop();
 g.state.tokenConsumptions=[...(g.state.tokenConsumptions||[]),{id:'used-mark',tokenId:inventoryItem.id,playerId:owner.id,inventoryItem,status:'consumed',
  consumedAt:roulette?'2026-12-07T12:30:00Z':carried?g.state.modifierInstances[0].markedSince:g.modifierEffectLedger.instances[0].createdAt}];
 require('../token-inventory-runtime').restoreConsumedToken(g.state,{consumptionId:'used-mark',ownerPlayerId:owner.id,
  restoringResponseId:'counterspell',phase:'action',series:'Kanto',gym});
 store.write(file,g);
 const stateBefore=read(id).state;
 const end=()=>{
  const next=structuredClone(read(id).state);
  next.phaseState[gymKey].flowState='endGym';
  next.log.unshift({id:'end-shopping-'+(++seq),type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
  return next;
 };
 const save=state=>{
  const game=read(id);
  return request(api+'/state',{state:require('../route-private-runtime').project(state,game,'host'),expectedVersion:game.version},'host','PUT');
 };
 const forged=structuredClone(stateBefore);forged.players[0].inventory=forged.players[0].inventory.filter(item=>item.id!=='b');
 assert.equal((await save(forged)).status,409);
 if(carried){
  assert.equal(stateBefore.openingFlow.modifierLoad,1);
  const stale=end();delete stale.openingFlow.modifierLoad;
  const denied=await save(stale);
  assert.equal(denied.status,409);assert.match(denied.body.error,/Opening progression is server-owned/);
  assert.deepEqual(read(id).state.openingFlow,stateBefore.openingFlow);
 }
 const ended=await save(end());assert.equal(ended.status,200,ended.body.error);
 assert.deepEqual(ended.body.tokenLifecycle.items.map(row=>row.id).sort(),['b','c']);
 g=read(id);assert.equal(g.state.modifierInstances[0].status,'expired');
 assert.equal(g.modifierEffectLedger.instances.at(-1).status,'expired');
 const winnerReward=stateBefore.players[0].inventory.find(row=>row.id.startsWith('gym-winner:'));
 assert.ok(winnerReward);
 const retained=[['ticket',winnerReward.id],['restored'],[],['later'],[]];
 assert.deepEqual(g.state.players.map(p=>p.inventory.map(row=>row.id)),retained);
 const replay=await save(g.state);assert.equal(replay.status,200,replay.body.error);assert.equal(replay.body.tokenLifecycle.items.length,0);
 const decision=read(id).undoFoundation.decisions.find(row=>row.gymEndModifierExpiries?.some(change=>change.before.modifierId==='inventory-purge'));
 const reversed=await request(api+'/undo',{command:'undo',decisionId:decision.id,requestId:'undo-purge',expectedVersion:read(id).version});
 assert.equal(reversed.status,200,reversed.body.error);
 g=read(id);assert.equal(g.state.phaseState[gymKey].flowState,'shopping');
 assert.deepEqual(g.state.players.map(p=>p.inventory),stateBefore.players.map(p=>p.inventory));
 assert.equal(g.modifierEffectLedger.instances.at(-1).status,'active');
 assert.equal((await save(end())).status,200);
 assert.deepEqual(read(id).state.players.map(p=>p.inventory.map(row=>row.id)),retained);
});

for(const mode of ['named','weighted','echo','roulette'])test('M8.2 Roster Audit saves legal marks, handles shortfalls and restores the same selection '+mode,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',roulette=mode==='roulette',gym=carried?5:3;
 const id='roster-audit-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  const put=(id,name,trainerId,extra={})=>({id,name,trainerId,status:'Active',...extra});
  g.state.pokemonRecords=[
    put('a','Gible','p0'),put('b','Shinx','p0'),put('c','Starly','p0'),put('d','Bidoof','p0'),
    put('banned','Pikachu','p0'),put('daycare','Ralts','p0',{breederStatus:{status:'active'}}),
    put('rental','Abra','p0',{rental:true}),put('sole','Abra','p1')
  ];
  g.state.globalPokemonRules={pikachu:{status:'Banned'}};
  if(carried)seedPreviousEcho(g,'roster-audit',{markedByPlayerId:{p0:['a','banned','rental'],p1:['sole']}});
  if(weighted){
    seedRouteSelections(g,['roster-audit']);
    const adapters=require('../opening-modifier-adapters'),engine=require('../modifier-selection');
    const gen={...g.openingFlowLedger.generation,instances:[]};
    assert.equal(engine.assess(engine.catalog.entries.find(row=>row.id==='roster-audit'),gen,adapters.providersFor(g.state,new Date().toISOString())).status,'eligible');
  }
 });
 let seq=0;
 const mod=command=>weighted?
   request(api+'/opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-roster-audit',expectedVersion:read(id).version,requestId:'audit-'+(++seq)}):
   request(api+'/gym-modifiers',{command,modifierId:'roster-audit',gymKey,expectedVersion:read(id).version,requestId:'audit-'+(++seq)});
 if(carried)await startEchoOpening(id,gymKey);
 else if(roulette){
  const game=read(id),effects=require('../modifier-roulette-effects'),now='2026-12-10T12:00:00Z';
  const operation={addModifierId:'roster-audit',instanceId:'roulette-audit',markedByPlayerId:{p0:['a','b','c'],p1:['sole'],p2:[],p3:[],p4:[]}};
  game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
  const before=structuredClone(game);
  assert.throws(()=>effects.apply(game,{...operation,markedByPlayerId:{...operation.markedByPlayerId,p0:['a','banned','rental']}},now),/legal Roster Audit marks/);
  assert.deepEqual(game,before);
  effects.apply(game,operation,now);
  const removed=effects.apply(game,{removeId:'roulette-audit'},now);
  const transferred=structuredClone(game);
  transferred.state.pokemonRecords.find(row=>row.id==='a').trainerId='p1';
  assert.throws(()=>effects.reverse(transferred,removed),/Restore the marked Pokémon/);
  effects.reverse(game,JSON.parse(JSON.stringify(removed)));store.write(file,game);
 }
 else{const application=await mod('apply');assert.equal(application.status,200,application.body.error);}
 const audit=()=>read(id).state.modifierInstances.find(row=>row.modifierId==='roster-audit');
 const marks=audit().parameters.markedByPlayerId;
 if(carried)assert.deepEqual(marks.p0,['a']);
 else assert.equal(new Set(marks.p0).size,3);assert.ok(marks.p0.every(id=>['a','b','c','d'].includes(id)));
 assert.deepEqual(marks.p1,['sole']);assert.deepEqual(marks.p2,[]);
 if(carried||roulette){
  const state=read(id).state;
  const issues=pokemonRecordId=>require('../server-team-rules').validateTeam(state,'p0',{slots:[{pokemonRecordId}]}).issues.map(row=>row.message).join(' ');
  assert.match(issues(roulette?'d':'b'),/Roster Audit/);assert.doesNotMatch(issues('a'),/Roster Audit/);
 }else{
  assert.equal((await mod('undo')).status,200);assert.equal((await mod('apply')).status,200);
 }
 assert.deepEqual(audit().parameters.markedByPlayerId,marks);
 if(roulette){
  const game=read(id),rules=require('../server-team-rules');
  const slot={pokemonRecordId:'d',moves:[]},build={id:'audit-party',playerId:'p0',series:'Kanto',gym,slots:[slot]};
  game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
  const submit=()=>{
   slot.assignedBadgePoints=rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
   prepareLockDrafts(game.state);
   game.state.teambuilder.buildsByPlayerId.p1[0].slots=[{pokemonRecordId:'sole',ability:'Synchronize',moves:['Confusion']}];
   store.write(file,game);
   return request(api+'/player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id,
    requestId:'audit-lock-'+(++seq),expectedVersion:game.version});
  };
  const denied=await submit();assert.equal(denied.status,409);assert.match(denied.body.error,/Roster Audit/);
  Object.assign(slot,{pokemonRecordId:'a',ability:'',moves:[]});const locked=await submit();assert.equal(locked.status,200,locked.body.error);
  await confirmOtherTrainers(id,gymKey);
 }
 const g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(audit().status,'expired');
 assert.equal((await undo(id)).status,200);assert.equal(audit().status,'active');
});

for(const mode of ['named','weighted','Rule Echo'])test('M8.2 Total Amnesty expires at payout and payout undo restores the Battle exception '+mode,async()=>{
 const weighted=mode==='weighted',carried=mode==='Rule Echo',gym=carried?5:3;
 const id='total-amnesty-'+mode.replace(' ','-'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const original=seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};if(weighted)seedRouteSelections(g,['total-amnesty']);g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.globalPokemonRules={gible:{status:'Banned'}};
  g.state.lingeringStatuses=[{id:'ban',type:'ban',targetPokemonName:'Gible',status:'active',series:'Kanto',gym:2}];
  if(carried)seedPreviousEcho(g,'total-amnesty');
 });
 let seq=0;
 const mod=(command,user='host')=>weighted?
   request(api+'/opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-total-amnesty',expectedVersion:read(id).version,requestId:'amnesty-'+(++seq)},user):
   request(api+'/gym-modifiers',{command,modifierId:'total-amnesty',gymKey,expectedVersion:read(id).version,requestId:'amnesty-'+(++seq)},user);
 assert.equal((await mod('apply','guest')).status,403);
 if(carried)await startEchoOpening(id,gymKey);
 else {const applied=await mod('apply');assert.equal(applied.status,200,applied.body.error);}
 const suspended=()=>require('../token-control-effects').banListSuspended(read(id).state);
 assert.equal(suspended(),true);
 if(!carried){assert.equal((await mod('undo')).status,200);assert.equal(suspended(),false);assert.equal((await mod('apply')).status,200);}
 let g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(suspended(),false);
 assert.equal((await undo(id)).status,200);assert.equal(suspended(),true);
 g=read(id);assert.deepEqual(g.state.globalPokemonRules,original.state.globalPokemonRules);
 assert.deepEqual(g.state.lingeringStatuses,original.state.lingeringStatuses);
});

for(const modifierId of ['roster-amnesty','total-amnesty'])test('M15.2 Roulette '+modifierId+' changes Battle eligibility and corrects exact restrictions',async()=>{
 const id='roulette-'+modifierId,gym=4,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const roulette=require('../modifier-roulette-effects'),control=require('../token-control-effects');
 const rules=require('../server-team-rules'),now='2026-12-09T12:00:00Z',roster=modifierId==='roster-amnesty';
 seed(id,gym,game=>{
  const s=game.state;
  s.currentPhase='action';s.phaseState[gymKey]={currentPhase:'action'};s.players[0].badgePoints=30;
  s.pokemonRecords=[{id:'amnesty-mon',trainerId:'p0',name:roster?'Abra':'Gible',status:'Active',rosterType:'Active',
   ruleStatus:roster?'Restricted':'Banned'}];
  s.globalPokemonRules=roster?{abra:{status:'Restricted'},mew:{status:'Banned'}}:{gible:{status:'Banned'}};
  s.lingeringStatuses=roster?[{id:'legacy-restrict',type:'instance-restrict',targetPokemonId:'amnesty-mon',
   status:'active',series:'Kanto',gym:3}]:[];
 });
 let game=read(id);
 const slot={pokemonRecordId:'amnesty-mon',moves:[]};
 const build={id:'amnesty-build',playerId:'p0',series:'Kanto',gym,slots:[slot]};
 const original=structuredClone(game);
 assert.equal(rules.validateTeam(game.state,'p0',build).valid,false);
 const add=()=>roulette.apply(game,{addModifierId:modifierId,instanceId:id},now);
 const added=add();
 if(roster){
  assert.equal(game.state.modifierInstances[0].statusPatch,undefined);
  assert.equal(game.state.lingeringStatuses[0].removedByEffectId,id);
  assert.deepEqual(game.state.globalPokemonRules,{mew:{status:'Banned'}});
  assert.match(control.resolveRestrict(structuredClone(game.state),{speciesName:'Abra'}).reason,/Roster Amnesty/);
 }else{
  assert.deepEqual(game.state.globalPokemonRules,original.state.globalPokemonRules);
  const dependent=structuredClone(game);
  dependent.state.modifierInstances.push({id:'audit',modifierId:'roster-audit',gymKey,status:'active',
   parameters:{markedByPlayerId:{p0:['amnesty-mon']}}});
  const saved=structuredClone(dependent);
  assert.throws(()=>roulette.apply(dependent,{removeId:id},now),/Undo Roster Audit/);
  assert.deepEqual(dependent,saved);
 }
 roulette.reverse(game,JSON.parse(JSON.stringify(added)));
 assert.deepEqual(game,original);
 add();
 const removed=roulette.apply(game,{removeId:id},now);
 if(roster){
  assert.equal(game.state.lingeringStatuses[0].status,'removed');
  const absent=structuredClone(game);
  const result=control.resolveRestrict(game.state,{speciesName:'Abra'},{series:'Kanto',gym,phase:'action',now});
  assert.equal(result.result,'resolved');
  assert.throws(()=>roulette.reverse(game,removed),/Undo later Restricts/);
  game=absent;
 }else assert.equal(control.banListSuspended(game.state),false);
 roulette.reverse(game,JSON.parse(JSON.stringify(removed)));
 slot.assignedBadgePoints=rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 writeTeamFixture(file,game);
 const lock=await request(api+'/player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id,
  requestId:'amnesty-lock',expectedVersion:game.version});assert.equal(lock.status,200,lock.body.error);
  await confirmOtherTrainers(id,gymKey);
 game=read(id);
 const locked=structuredClone(game.state.battleTeams[gymKey].p0);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 assert.equal((await pay(id)).status,200);
 const settled=read(id);
 assert.equal(settled.state.modifierInstances[0].status,'expired');
 assert.deepEqual(settled.state.lingeringStatuses,game.state.lingeringStatuses);
 assert.equal((await undo(id)).status,200);
 const corrected=read(id);
 assert.equal(corrected.state.modifierInstances[0].status,'active');
 assert.deepEqual(corrected.state.battleTeams[gymKey].p0,locked);
 assert.deepEqual(corrected.state.globalPokemonRules,game.state.globalPokemonRules);
});

for(const modifierId of ['lingering-curses','roster-amnesty'])test('Rule Echo applies '+modifierId+' to receiving statuses once and corrects payout',async()=>{
 const id='echo-status-'+modifierId,gymKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../token-control-effects'),curse=modifierId==='lingering-curses';
 seed(id,5,g=>{
  seedPreviousEcho(g,modifierId,{affectedCount:99});
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  const active={status:'active',series:'Kanto',gym:4};
  g.state.lingeringStatuses=[
   {...active,id:'finite',type:'curse-haze',isCurse:true,durationGyms:3,expiresAtSeries:'Kanto',expiresAtGym:7,expiresAtPhase:'start',lingeringCurseModifierIds:['original']},
   {...active,id:'indefinite',type:'curse-indefinite',isCurse:true},
   {...active,id:'restricted',type:'instance-restrict'}, {...active,id:'banned',type:'ban'}];
  g.state.globalPokemonRules={abra:{status:'Restricted'},mew:{status:'Banned'}};
  g.state.pokemonRecords=[{id:'mon',trainerId:'p0',name:'Abra',status:'Active',ruleStatus:'Restricted'}];
  if(curse)giveAvailablePresence(g.state);
 });
 const initial=read(id),body={command:'start',profile:'weighted',gymKey,requestId:'carry',expectedVersion:initial.version};
 const result=await request(api+'/opening-flow',body);assert.equal(result.status,200,result.body.error);
 assert.equal((await request(api+'/opening-flow',body)).body.duplicate,true);
 let game=read(id);const source=game.state.modifierInstances[0],rows=game.state.lingeringStatuses;
 assert.equal(source.source,'rule-echo');assert.equal(source.parameters.affectedCount,curse?1:3);
 assert.equal(source.statusPatch,undefined);const ledger=game.modifierEffectLedger.instances.find(row=>row.id===source.id);
 assert.equal(ledger.statusPatch.length,source.parameters.affectedCount);
 assert.deepEqual(rows[1],initial.state.lingeringStatuses[1]);assert.deepEqual(rows[3],initial.state.lingeringStatuses[3]);
 if(curse){
  assert.equal(game.state.classStateByPlayerId.p0.presence,2);
  assert.deepEqual(game.state.interactionEvents,initial.state.interactionEvents);
  assert.equal(rows[0].durationGyms,4);assert.equal(rows[0].expiresAtGym,8);assert.deepEqual(rows[0].lingeringCurseModifierIds,['original',source.id]);
  assert.equal(effects.createStatus(structuredClone(game.state),{type:'curse-test',isCurse:true,durationGyms:1},{now:'now'}).durationGyms,2);
 }else{
  assert.equal(rows[2].removedByEffectId,source.id);assert.equal(game.state.pokemonRecords[0].ruleStatus,'Normal');
  assert.deepEqual(game.state.globalPokemonRules,{mew:{status:'Banned'}});
  assert.match(effects.resolveRestrict(structuredClone(game.state),{speciesName:'Abra'}).reason,/Roster Amnesty/);
 }
 game.openingFlowLedger.stage='complete';game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 if(curse)game.state.battleTeams={[gymKey]:{p0:{locked:true,lockedSlots:[{pokemonRecordId:'mon'}]}}};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.modifierInstances[0].status,'expired');
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 game=read(id);assert.equal(game.state.modifierInstances[0].status,'active');assert.deepEqual(game.state.lingeringStatuses,rows);
 if(curse)assert.equal(game.state.classStateByPlayerId.p0.presence,2);
 if(!curse)assert.match(effects.rosterAmnestyReason(game.state),/Roster Amnesty/);
});

test('M15.2 Roulette Lingering Curses and Curse Purge use current Curse records and survive payout correction',async()=>{
 const id='roulette-curse-status',gym=4,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const control=require('../token-control-effects'),roulette=require('../modifier-roulette-effects'),now='2026-12-10T12:00:00Z';
 seed(id,gym,game=>{
  const s=game.state,active={status:'active',series:'Kanto',gym:3};
  s.currentPhase='action';s.phaseState[gymKey]={currentPhase:'action'};s.players[0].badgePoints=30;
  s.pokemonRecords=[{id:'devolved',trainerId:'p0',name:'Charmeleon',status:'Active',rosterType:'Active',
   temporarySpeciesOverlay:{species:'Charmander',sourceStatusId:'devolve'}}];
  s.lingeringStatuses=[{...active,id:'devolve',type:'curse-devolve',isCurse:true,durationGyms:2,
   expiresAtSeries:'Kanto',expiresAtGym:5,expiresAtPhase:'start',payload:{restorationSnapshots:[{rosterInstanceId:'devolved'}]}},
   {...active,id:'indefinite',type:'curse-indefinite',isCurse:true},{...active,id:'restrict',type:'restrict',targetPokemonName:'Abra'}];
  giveAvailablePresence(s);
 });
 let game=read(id);
 const original=structuredClone(game),status=id=>game.state.lingeringStatuses.find(row=>row.id===id);
 const add=(modifierId,instanceId)=>roulette.apply(game,{addModifierId:modifierId,instanceId},now);
 const newCurse=()=>control.createStatus(game.state,{type:'curse-test',isCurse:true,durationGyms:1},
  {series:'Kanto',gym,phase:'action',now});
 const lingering=add('lingering-curses','lingering');
 assert.deepEqual([status('devolve').durationGyms,status('devolve').expiresAtGym],[3,6]);
 assert.equal(status('indefinite').durationGyms,undefined);
 const active=structuredClone(game);
 assert.equal(newCurse().durationGyms,2);
 assert.throws(()=>roulette.reverse(game,lingering),/later Curses extended/);
 game=active;
 const removed=roulette.apply(game,{removeId:'lingering'},now),absent=structuredClone(game);
 assert.equal(newCurse().durationGyms,1);
 assert.throws(()=>roulette.reverse(game,removed),/Undo later Curses/);
 game=absent;
 roulette.reverse(game,JSON.parse(JSON.stringify(removed)));
 roulette.reverse(game,JSON.parse(JSON.stringify(lingering)));
 assert.deepEqual(game,original);
 add('lingering-curses','lingering');
 roulette.apply(game,{removeId:'lingering'},now);
 add('lingering-curses','lingering-again');
 assert.equal(status('devolve').durationGyms,3);
 assert.equal(newCurse().durationGyms,2);
 assert.deepEqual(game.state.classStateByPlayerId,original.state.classStateByPlayerId);
 assert.deepEqual(game.state.interactionEvents,original.state.interactionEvents);
 const beforePurge=structuredClone(game),purge=add('curse-purge','purge');
 assert.equal(status('devolve').expiredAtPhase,'action');
 assert.equal(status('indefinite').status,'expired');
 assert.equal(status('restrict').status,'active');
 assert.equal(game.state.pokemonRecords[0].temporarySpeciesOverlay,null);
 assert.equal(game.state.modifierInstances.find(row=>row.id==='purge').status,'resolved');
 roulette.reverse(game,JSON.parse(JSON.stringify(purge)));assert.deepEqual(game,beforePurge);
 add('curse-purge','purge');
 const rules=require('../server-team-rules'),slot={pokemonRecordId:'devolved',selectedBattleSpecies:'Charmeleon',moves:[]};
 slot.assignedBadgePoints=rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 const build={id:'purged-build',playerId:'p0',series:'Kanto',gym,slots:[slot]};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};writeTeamFixture(file,game);
 const lock=await request(api+'/player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id,
  requestId:'purged-lock',expectedVersion:game.version});assert.equal(lock.status,200,lock.body.error);
  await confirmOtherTrainers(id,gymKey);
 game=read(id);assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].selectedBattleSpecies,'Charmeleon');
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances.find(row=>row.id==='lingering-again').status,'expired');
 assert.equal((await undo(id)).status,200);const restored=read(id);
 assert.equal(restored.state.modifierInstances.find(row=>row.id==='lingering-again').status,'active');
 assert.deepEqual(restored.state.lingeringStatuses,game.state.lingeringStatuses);
 assert.deepEqual(restored.state.pokemonRecords,game.state.pokemonRecords);
});

for(const weighted of [false,true])test('M8.1 Curse and Restrict history survives correction from '+(weighted?'weighted selections':'named setup'),async()=>{
 const id='status-modifiers-'+weighted,gymKey='Kanto:G9',api='/api/games/'+id;
 const effects=require('../token-control-effects');
 const active={status:'active',series:'Kanto',gym:8};
 seed(id,9,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.lingeringStatuses=[
    {...active,id:'curse',type:'curse-haze',isCurse:true,durationGyms:2,duration:'2 Gyms',expiresAtSeries:'Johto',expiresAtGym:1,expiresAtPhase:'start'},
    {...active,id:'indefinite',type:'curse-indefinite',isCurse:true},
    {...active,id:'devolve',type:'curse-devolve',isCurse:true,durationGyms:2,payload:{restorationSnapshots:[{rosterInstanceId:'devolved'}]}},
    {...active,id:'restrict',type:'restrict',durationGyms:2},
    {...active,id:'instance',type:'instance-restrict',durationGyms:2},
    {...active,id:'ban',type:'ban'}
  ];
  g.state.globalPokemonRules={abra:{status:'Restricted'},mew:{status:'Banned'}};
  g.state.pokemonRecords=[{id:'devolved',trainerId:'p0',name:'Charmeleon',status:'Active',ruleStatus:'Restricted',
    temporarySpeciesOverlay:{species:'Charmander',sourceStatusId:'devolve'}}];
  if(weighted)seedRouteSelections(g,['curse-bounty','lingering-curses','curse-purge','roster-amnesty']);
  giveAvailablePresence(g.state);
 });
 let seq=0;
 const send=(modifierId,command='apply')=>weighted?
   request(api+'/opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId,expectedVersion:read(id).version,requestId:'status-'+(++seq)}):
   request(api+'/gym-modifiers',{modifierId,command,gymKey,expectedVersion:read(id).version,requestId:'status-'+(++seq)});
 const inspect=()=>read(id).state;
 const status=id=>inspect().lingeringStatuses.find(row=>row.id===id);
 const original=inspect();
 for(const modifierId of ['curse-bounty','lingering-curses']){
  const applied=await send(modifierId);assert.equal(applied.status,200,applied.body.error);
 }
 assert.deepEqual([status('curse').durationGyms,status('curse').expiresAtSeries,status('curse').expiresAtGym],[3,'Johto',2]);
 assert.equal(inspect().classStateByPlayerId.p0.presence,2);
 assert.deepEqual(inspect().interactionEvents,original.interactionEvents);
 assert.equal((await request(api+'/state',null,'host','GET')).status,200);
 assert.equal(status('indefinite').durationGyms,undefined);
 const g=read(id);
 const newCurse=effects.createStatus(g.state,{type:'curse-test',isCurse:true,durationGyms:1},{now:'now'});
 assert.equal(newCurse.durationGyms,2);
 assert.equal(g.state.classStateByPlayerId.p0.presence,2);
 assert.deepEqual(g.state.interactionEvents,original.interactionEvents);
 if(weighted){
   const dependent=structuredClone(g);
   if(!dependent.state.lingeringStatuses.some(r=>r.id===newCurse.id))dependent.state.lingeringStatuses.push(newCurse);
   const undo=require('../opening-modifier-adapters').resolve(dependent,'host',{command:'undo',instanceId:'selected-lingering-curses',requestId:'dependent',expectedVersion:g.version},{now:'later'});
   assert.match(undo.reason,/later Curses/);
 }
 assert.equal(effects.extendFiniteCurse(newCurse,g.state.modifierInstances.find(row=>row.modifierId==='lingering-curses').id),false);
 const applied=await send('curse-purge');assert.equal(applied.status,200,applied.body.error);
 assert.equal(status('curse').status,'expired');assert.equal(status('indefinite').status,'expired');
 assert.equal(inspect().pokemonRecords[0].temporarySpeciesOverlay,null);
 assert.equal(status('restrict').status,'active');assert.deepEqual(inspect().moneyLedger,[]);
 assert.equal((await send('lingering-curses','undo')).status,409);
 assert.equal((await send('curse-purge','undo')).status,200);assert.equal(status('curse').durationGyms,3);
 assert.deepEqual(inspect().pokemonRecords[0].temporarySpeciesOverlay,original.pokemonRecords[0].temporarySpeciesOverlay);
 assert.equal((await send('lingering-curses','undo')).status,200);assert.deepEqual(status('curse'),original.lingeringStatuses[0]);
 assert.equal((await send('roster-amnesty')).status,200);
 assert.equal(status('instance').status,'removed');assert.equal(status('restrict').status,'removed');assert.equal(status('ban').status,'active');
 assert.deepEqual(inspect().globalPokemonRules,{mew:{status:'Banned'}});
 assert.equal(inspect().pokemonRecords[0].ruleStatus,'Normal');
 const amnesty=inspect();
 assert.match(effects.resolveRestrict(amnesty,{speciesName:'Abra'}).reason,/Roster Amnesty/);
 assert.match(effects.createInstanceRestriction(amnesty,{}).reason,/Roster Amnesty/);
 assert.equal((await send('roster-amnesty','undo')).status,200);
 assert.deepEqual(inspect().lingeringStatuses,original.lingeringStatuses);
 assert.deepEqual(inspect().globalPokemonRules,original.globalPokemonRules);
 assert.equal(inspect().pokemonRecords[0].ruleStatus,'Restricted');
 assert.equal((await send('lingering-curses')).status,200);
 assert.equal((await send('roster-amnesty')).status,200);
 const payout=read(id);
 payout.state.currentPhase='battle-results';payout.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 payout.state.battleTeams={[gymKey]:{p0:{locked:true,lockedSlots:[{pokemonRecordId:'devolved'}]}}};
 store.write(path.join(root,'games',id+'.json'),payout);
 assert.equal((await pay(id)).status,200);
 assert.equal(effects.rosterAmnestyReason(inspect()),'');assert.equal(status('curse').durationGyms,3);
 assert.equal((await undo(id)).status,200);assert.match(effects.rosterAmnestyReason(inspect()),/Roster Amnesty/);
 assert.equal(inspect().classStateByPlayerId.p0.presence,2);
});

for(const mode of ['named','echo','roulette'])test((mode==='roulette'?'M15.2 Roulette ':mode==='echo'?'M7.12 Rule Echo ':'M7.12 ')+'Catch & Release pays once for the current acquisition and follows Route Action undo',async()=>{
 const roulette=mode==='roulette',carried=mode==='echo',gym=carried?5:2,id='catch-release-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 seed(id,gym,g=>{
  if(carried)seedPreviousEcho(g,'catch-release');
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.pokemonRecords=[{id:'original',trainerId:'p0',name:'Mew',status:'Active',rosterType:'Active',firstCaughtGym:2,firstCaughtSeries:'Kanto'}];
  g.members.push({userId:'guest',role:'player',playerId:'p1'});g.state.players[1].siteUserId='guest';
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(path,body,user='host')=>request(api+path,{expectedVersion:read(id).version,requestId:'release-'+(++seq),...body},user);
 if(carried)await startEchoOpening(id,gymKey);
 else if(!roulette){const staged=await send('/gym-modifiers',{modifierId:'catch-release',command:'apply',gymKey});assert.equal(staged.status,200,staged.body.error);}
 let g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 const patch=roulette?effects.apply(g,{addModifierId:'catch-release',instanceId:'roulette-release'},now):null;
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];store.write(file,g);
 const release=(pokemonId,extra={},user)=>send('/roster',{command:'catch-release',pokemonId,playerId:'p0',...extra},user);
 assert.equal((await release('original')).status,409);
 const route=(command,extra)=>send('/route-action',{command,playerId:'p0',...extra});
 const explored=await route('explore',{routeNumber:1});assert.equal(explored.status,200,explored.body.error);
 const decisionId=read(id).undoFoundation.decisions.at(-1).id;
 const caught=await route('acquire',{actionId:explored.body.outcome.actionId});assert.equal(caught.status,200,caught.body.error);
 const pokemonId=caught.body.outcome.pokemonRecordId;
 g=read(id);
 const pokemon=g.state.pokemonRecords.find(row=>row.id===pokemonId), offer=pokemon.catchReleaseOffer;
 assert.ok(offer);
 const forged=structuredClone(g.state);delete forged.pokemonRecords.find(row=>row.id===pokemonId).catchReleaseOffer;
 assert.match(require('../roster-commands').snapshotConflict(g,forged),/Catch & Release/);
 const laterAction=structuredClone(g);laterAction.state.log.unshift({id:'later',type:'shop',playerId:'p0',timestamp:'2099-01-01T00:00:00.000Z'});
 store.write(file,laterAction);assert.equal((await release(pokemonId)).status,409);store.write(file,g);
 assert.equal((await release(pokemonId,{},'guest')).status,403);
 if(roulette){
  assert.throws(()=>effects.reverse(g,patch),/Undo later acquisitions/);
  const removal=effects.apply(g,{removeId:'roulette-release'},now);store.write(file,g);
  assert.equal((await release(pokemonId)).status,409);
  g=read(id);
  assert.deepEqual(g.state.pokemonRecords.find(row=>row.id===pokemonId).catchReleaseOffer,offer);
  const replacement=effects.apply(g,{addModifierId:'catch-release',instanceId:'replacement-release'},now);store.write(file,g);
  assert.equal((await release(pokemonId)).status,409);
  g=read(id);effects.reverse(g,replacement);effects.reverse(g,removal);store.write(file,g);
 }
 const redeemed=await release(pokemonId,{requestId:'redeem-once'});assert.equal(redeemed.status,200,redeemed.body.error);
 assert.equal((await release(pokemonId,{requestId:'redeem-once'})).status,200);
 assert.equal((await release(pokemonId)).status,409);
 g=read(id);assert.equal(g.state.players[0].balance,2000);
 assert.equal(g.state.pokemonRecords.find(row=>row.id===pokemonId).status,'Released');
 assert.equal(g.state.moneyLedger[0].acquisitionId,offer.acquisitionId);
 const releaseDecision=g.undoFoundation.decisions.at(-1);
 const restored=await send('/undo',{command:'undo',decisionId:releaseDecision.id});assert.equal(restored.status,200,restored.body.error);
 assert.equal(read(id).state.players[0].balance,1000);
 assert.equal((await release(pokemonId)).status,200);
 const reverse=await send('/undo',{command:'undo-action',decisionId});assert.equal(reverse.status,200,reverse.body.error);
 g=read(id);assert.equal(g.state.pokemonRecords.length,1);assert.equal(g.state.moneyLedger.length,0);assert.equal(g.state.players[0].balance,1000);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
});

for(const source of [null,'trail-closure','route-festival','roulette'])test((source==='roulette'?'M15.2 Roulette Trail Closure and Route Festival':'M7.11 '+(source?'Rule Echo '+source:'named Route Festival'))+' keeps two sequential encounters in one reversible paid Action',async()=>{
 const roulette=source==='roulette',carried=roulette?null:source;
 const gym=carried?5:2,id='festival-'+(source||'named'),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(carried)seedPreviousEcho(g,carried,{routeNumber:2});
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(path,body)=>request(api+path,{expectedVersion:read(id).version,requestId:'festival-'+(++seq),...body});
 const mod=(modifierId,command='apply')=>send('/gym-modifiers',{modifierId,command,gymKey});
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 if(carried)await startEchoOpening(id,gymKey);
 if(!roulette)for(const modifierId of ['trail-closure','route-festival']){
  if(modifierId===carried)continue;
  const staged=await mod(modifierId);assert.equal(staged.status,200,staged.body.error);
 }
 const selected=modifierId=>read(id).state.modifierInstances.find(row=>row.modifierId===modifierId).parameters.routeNumber;
 const routeNumber=roulette?1:selected('route-festival');
 if(!roulette)assert.notEqual(routeNumber,selected('trail-closure'));
 if(!carried&&!roulette){
  assert.equal((await mod('route-festival','undo')).status,200);
  assert.equal((await mod('route-festival')).status,200);assert.equal(selected('route-festival'),routeNumber);
  assert.equal((await mod('trail-closure','undo')).status,200);
  assert.equal((await mod('trail-closure')).status,200);assert.notEqual(routeNumber,selected('trail-closure'));
 }else if(carried)assert.equal(selected(carried),2);
 let g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 const timing=require('../provisional-declaration-runtime');
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 g.state.temporaryVendingEffects=[{type:'upgrade',playerId:'p0',locationId:'routes',series:'Kanto',gym,status:'active'}];
 let festivalPatch;
 if(roulette){
  effects.apply(g,{addModifierId:'trail-closure',instanceId:'roulette-closure',parameters:{routeNumber:2}},now);
  festivalPatch=effects.apply(g,{addModifierId:'route-festival',instanceId:'roulette-festival',parameters:{routeNumber}},now);
 }
 store.write(file,g);
 const route=(command,extra)=>send('/route-action',{command,playerId:'p0',...extra});
 const blocked=await route('explore',{routeNumber:selected('trail-closure')});assert.equal(blocked.status,409);assert.match(blocked.body.error,/Trail Closure/);
 if(roulette){
  const reopened=effects.apply(g,{removeId:'roulette-closure'},now);store.write(file,g);
  const normal=await route('explore',{routeNumber:2});assert.equal(normal.status,200,normal.body.error);
  g=read(id);
  assert.throws(()=>effects.reverse(g,reopened),/Undo later Route decisions/);
  const normalUndo=g.undoFoundation.decisions.at(-1);
  const undone=await send('/undo',{command:'undo-action',decisionId:normalUndo.id});assert.equal(undone.status,200,undone.body.error);
  g=read(id);effects.reverse(g,reopened);store.write(file,g);
  assert.equal((await route('explore',{routeNumber:2})).status,409);
 }
 const start=await route('explore',{routeNumber});assert.equal(start.status,200,start.body.error);
 const startDecision=read(id).undoFoundation.decisions.at(-1);
 const actions=()=>read(id).state.v2.actionPhaseBySeriesId?.Kanto?.actions||[];
 assert.equal(actions().length,2);
 const child=actions()[1];
 let removedFestival;
 if(roulette){
  g=read(id);removedFestival=effects.apply(g,{removeId:'roulette-festival'},now);store.write(file,g);
 }
 assert.equal((await route('draw',{opportunityId:child.opportunityId})).status,409);
 const first=await route('acquire',{actionId:start.body.outcome.actionId});
 assert.equal(first.status,200,first.body.error);assert.equal(first.body.outcome.nextActionId,child.actionId);
 const second=await route('draw',{opportunityId:child.opportunityId});assert.equal(second.status,200,second.body.error);
 assert.equal((await route('acquire',{actionId:child.actionId})).status,200);
 g=read(id);assert.equal(g.state.pokemonRecords.length,2);
 assert.equal(timing.actionUsed(timing.actionGymState(g.state),'p0',g.state),1);
 if(roulette){effects.reverse(g,removedFestival);store.write(file,g);}
 const revealed=()=>read(id).state.v2.routeEncounterBySeriesId.Kanto.routes.find(row=>row.routeNumber===routeNumber).encounterResults.map(row=>row.revisions[0].residentId);
 const species=revealed();
 if(roulette)assert.throws(()=>effects.reverse(read(id),festivalPatch),/Undo later Route decisions/);
 const reversed=await send('/undo',{command:'undo-action',decisionId:startDecision.id});assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(actions().length,0);assert.equal(read(id).state.pokemonRecords.length,0);
 if(roulette){
  g=read(id);effects.reverse(g,festivalPatch);
  assert.equal(require('../modifier-action-rules').routeFestival(g.state,routeNumber),undefined);
  effects.apply(g,{addModifierId:'route-festival',instanceId:'roulette-festival',parameters:{routeNumber}},now);
  store.write(file,g);
 }
 const replay=await route('explore',{routeNumber});assert.equal(replay.status,200,replay.body.error);
 assert.equal((await route('acquire',{actionId:replay.body.outcome.actionId})).status,200);
 assert.equal((await route('draw',{opportunityId:actions()[1].opportunityId})).status,200);assert.deepEqual(revealed(),species);
 assert.equal((await route('acquire',{actionId:actions()[1].actionId})).status,200);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances.find(row=>row.modifierId==='route-festival').status,'expired');
 assert.equal((await undo(id)).status,200);assert.equal(selected('route-festival'),routeNumber);
});

for(const mode of ['named','echo','roulette'])test((mode==='roulette'?'M15.2 Roulette':mode==='echo'?'Rule Echo':'M7.10')+' Discovery Bonus skips a released opening species, pays once and reverses with the catch',async()=>{
 const roulette=mode==='roulette',carried=mode==='echo',gym=carried?5:2,id='discovery-bonus-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 seed(id,gym,g=>{
  if(carried)seedPreviousEcho(g,'discovery-bonus',{openingOwnership:{p0:['charmander']}});
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.pokemonRecords=[{id:'old-abra',name:'Abra',trainerId:'p0',status:'Active',rosterType:'Active'}];
  g.state.players[0].inventory=[{id:'extra',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'}];
 });
 await request(api+'/state',null,'host','GET');
 let g=read(id);
 const routes=g.state.v2.routeEncounterBySeriesId.Kanto.routes;
 for(const [i,name] of ['Abra','Charmander','Squirtle'].entries()){
  Object.assign(routes[i].residents[0],{displayName:name,speciesId:name.toLowerCase(),encounterWeight:1});
  routes[i].residents.splice(1);
 }
 g.modifierGenerationLedger={sessions:[{gymKey,campaign:{active:true,focusTypes:['Fire','Psychic','Water','Rock','Grass']}}]};
 store.write(file,g);
 let seq=0;
 const send=(path,body)=>request(api+path,{expectedVersion:read(id).version,requestId:'discovery-'+(++seq),...body});
 if(carried)await startEchoOpening(id,gymKey);
 for(const modifierId of (roulette?[]:carried?['type-bounty']:['discovery-bonus','type-bounty'])){
  const staged=await send('/gym-modifiers',{modifierId,command:'apply',gymKey});assert.equal(staged.status,200,staged.body.error);
 }
 g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 store.write(file,g);
 const previewRelease=await send('/host-controls',{command:'preview',action:'force-release',playerId:'p0',recordId:'old-abra',reason:'Release opening Abra',requestId:'release-opening-abra'});assert.equal(previewRelease.status,200,previewRelease.body.error);
 const released=await send('/host-controls',{command:'apply',requestId:'release-opening-abra'});assert.equal(released.status,200,released.body.error);
 if(roulette){
  g=read(id);
  effects.apply(g,{addModifierId:'discovery-bonus',instanceId:'roulette-discovery'},now);
  effects.apply(g,{addModifierId:'type-bounty',instanceId:'roulette-type',parameters:{types:['Fire','Psychic','Water','Rock','Grass']}},now);
  assert.deepEqual(g.state.modifierInstances[0].parameters.openingOwnership.p0,['abra']);
  store.write(file,g);
 }
 const route=(command,extra)=>send('/route-action',{command,playerId:'p0',...extra});
 const catchOn=async routeNumber=>{
  const explored=await route('explore',{routeNumber});assert.equal(explored.status,200,explored.body.error);
  const body={actionId:explored.body.outcome.actionId,requestId:'catch-'+routeNumber};
  const caught=await route('acquire',body);assert.equal(caught.status,200,caught.body.error);
  assert.equal((await route('acquire',body)).status,200);
  return body.actionId;
 };
 const earned=()=>read(id).state.moneyLedger.filter(row=>row.sourceType==='discovery-bonus'&&!row.undone);
 await catchOn(1);assert.equal(earned().length,0);
 const actionId=await catchOn(2);assert.equal(earned().length,1);assert.equal(earned()[0].speciesKey,'charmander');
 if(carried)assert.equal(earned()[0].modifierInstanceId,'original:echo:'+gymKey);
 g=read(id);assert.equal(g.state.players[0].balance,4000);
 const d=g.undoFoundation.decisions.at(-1);
 const reversed=await send('/undo',{command:'undo',decisionId:d.id});assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.players[0].balance,2000);assert.equal(earned().length,0);
 assert.equal((await route('acquire',{actionId})).status,200);assert.equal(earned().length,1);
 g=read(id);
 if(roulette){
  effects.apply(g,{removeId:'roulette-discovery'},now);
  effects.apply(g,{addModifierId:'discovery-bonus',instanceId:'roulette-discovery-later'},now);
 }
 const currentRoutes=g.state.v2.routeEncounterBySeriesId.Kanto.routes;
 currentRoutes[1].residents.push({...currentRoutes[2].residents[0],routeId:currentRoutes[1].routeId});
 store.write(file,g);
 const extra=await route('extra-encounter',{routeNumber:2,tokenId:'extra'});assert.equal(extra.status,200,extra.body.error);
 assert.equal((await route('acquire',{actionId:extra.body.outcome.actionId})).status,200);
 assert.equal(earned().length,1);assert.equal(read(id).state.players[0].balance,5000);
 g=read(id);
 g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};g.state.currentPhase='battle-results';store.write(file,g);
 assert.equal((await pay(id)).status,200);
 assert.equal(read(id).state.modifierInstances.find(row=>row.modifierId==='discovery-bonus'&&row.status!=='canceled').status,'expired');
 assert.equal(earned().length,1);
});

test('City Festival reserves two distinct facilities, counts once, and restores bonuses after correction',async()=>{
 const id='weighted-city-festival',gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters'),facilities=require('../modifier-facilities');
 let parentId;
 seed(id,4,g=>{
   const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};seedRouteSelections(g,[]);
   const gen=g.openingFlowLedger.generation,def=selection.catalog.entries.find(d=>d.id==='city-festival');
   const options=selection.assess(def,gen,adapters.providers).legalParameters;
   const idx=options.findIndex(o=>o.bonusIds.includes('department-store-vip')&&o.bonusIds.includes('center-subsidy'));
   assert.ok(idx>=0);
   for(const {bonusIds} of options)assert.equal(new Set(bonusIds.map(id=>selection.catalog.entries.find(d=>d.id===id).facilityId)).size,2);
   const providers=Object.fromEntries(selection.catalog.entries.map(d=>[d.id,d===def?adapters.providers[d.id]:{inspect:()=>({status:'ineligible',reason:'fixture'}),activateRules(){}}]));
   const draws=[0,0,(idx+0.5)/options.length];
   const rolled=selection.step(gen,{providers,random:()=>draws.shift(),now:'now'});
   assert.equal(selection.modifierLoad(rolled.instances,gymKey),1);
   assert.deepEqual(rolled.instances.slice(1).map(r=>r.modifierId),options[idx].bonusIds);
   assert.equal(selection.assess(selection.catalog.entries.find(d=>d.id==='center-subsidy'),rolled,adapters.providers).reason,'already_active_nonstackable');
   parentId=rolled.instances[0].instanceId;g.openingFlowLedger.generation=rolled;
 });
 const send=(command,requestId,user='host')=>request(api+'/opening-flow',{command,requestId,instanceId:parentId,expectedVersion:read(id).version},user);
 const apply='resolve-selected-modifier',reverse='undo-selected-modifier';
 assert.equal((await send(apply,'foreign','guest')).status,403);
 const result=await send(apply,'apply');assert.equal(result.status,200,result.body.error);
 assert.equal((await send(apply,'apply')).body.duplicate,true);
 const before=read(id),check=state=>{
   assert.equal(facilities.departmentRules(state).discountRate,0.4);assert.equal(facilities.centerRules(state).freeTreatmentLimit,2);
   assert.equal(selection.modifierLoad(state.modifierInstances,gymKey),1);
 };
 check(before.state);const child=before.state.modifierInstances.find(r=>r.parentInstanceId===parentId);
 const used=structuredClone(before);used.state.moneyLedger.push({gymModifierIds:[child.id]});store.write(file,used);
 assert.equal((await send(reverse,'used')).status,409);store.write(file,before);
 assert.equal((await send(reverse,'undo')).status,200);assert.deepEqual(read(id).state.modifierInstances,[]);
 assert.equal((await send(apply,'replay')).status,200);let g=read(id);check(g.state);
 assert.deepEqual(g.state.modifierInstances.map(r=>r.id),before.state.modifierInstances.map(r=>r.id));
 g.openingFlowLedger.stage='complete';g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(facilities.centerRules(read(id).state).freeTreatmentLimit,1);
 assert.equal((await undo(id)).status,200);check(read(id).state);
});
function seedRouteSelections(game,ids){
 const {state}=game,gymKey=state.series+':G'+state.gym;
 const generation=require('../modifier-selection').create({id:'opening',gameId:game.id,series:state.series,gym:state.gym,
   context:require('../opening-modifier-adapters').context(state),now:'opening'});
 generation.instances=ids.map((modifierId,index)=>({instanceId:'selected-'+modifierId,modifierId,gymKey,source:'natural',
   status:'pending',parameters:{},contributesToLoad:true,activationOrder:index+1}));
 game.openingFlowLedger={stage:'setup',gymKey,generation,history:[],receipts:[]};
 state.testingTools={ignoreTurnOrder:true};
}
// Ownership alone leaves duplicates enabled. Seed private knowledge and use the
// normal switch so these fixtures constrain only the drawing Trainer's pool.
function disableOwnedRouteDuplicates(game, playerId, residents) {
  const engine = require('../versions/next-action-phase/implementation/route-encounter-engine');
  const ownedPokemon = require('../random-acquisition-pool').owned(game.state, playerId);
  const series = game.state.v2.routeEncounterBySeriesId;
  for (const {residentId} of residents) {
    const known = engine.revealResidentToPlayer(series.Kanto, 1, residentId, playerId);
    series.Kanto = engine.setRouteDuplicatePreference(known, {
      routeNumber: 1, playerId, residentId, ownedPokemon, enabled: false
    }).state;
  }
}

for(const mode of ['named','weighted','Rule Echo','roulette'])test((mode==='roulette'?'M15.2 Roulette':'M7.9')+' Explorer’s Luck reveals, acquires and replays from '+mode,async()=>{
 const roulette=mode==='roulette',weighted=mode==='weighted',carried=mode==='Rule Echo',gym=carried?5:2,id='explorers-luck-'+(carried?'echo':mode),gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.members.push({userId:'guest',role:'player',playerId:'p1'});g.state.players[1].siteUserId='guest';
  if(weighted)seedRouteSelections(g,['explorers-luck']);
  if(carried)seedPreviousEcho(g,'explorers-luck');
 });
 let seq=0;
 const send=(path,body,user='host')=>request(api+path,{expectedVersion:read(id).version,requestId:'luck-'+(++seq),...body},user);
 if(carried)await startEchoOpening(id,gymKey);
 else if(!roulette){const staged=weighted?await send('/opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-explorers-luck'}):
   await send('/gym-modifiers',{command:'apply',modifierId:'explorers-luck',gymKey});assert.equal(staged.status,200,staged.body.error);}
 await request(api+'/state',null,'host','GET');
 let g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 const mutation={addModifierId:'explorers-luck',instanceId:'roulette-explorer'};
 const patch=roulette?effects.apply(g,mutation,now):null;
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0','p1'];store.write(file,g);
 const route=()=>read(id).state.v2.routeEncounterBySeriesId.Kanto.routes[0];
 const op=()=>route().pendingEncounterOpportunities.at(-1);
 const run=(command,extra={},user)=>send('/route-action',{command,playerId:'p0',...extra},user);
 const start=()=>run('explore',{routeNumber:1});
 const explored=await start();assert.equal(explored.status,200,explored.body.error);
 const candidates=op().explorerCandidates;
 assert.equal(op().explorerModifierId,read(id).state.modifierInstances[0].id);
 if(weighted){
   const correction=read(id);
   correction.state.currentPhase='start';correction.state.phaseState[gymKey].currentPhase='start';
   const result=require('../opening-modifier-adapters').resolve(correction,'host',{command:'undo',instanceId:op().explorerModifierId,
     requestId:'premature',expectedVersion:correction.version},{now:'later'});
   assert.match(result.reason,/Undo the Explorer’s Luck encounter/);
 }
 assert.equal(new Set(candidates.map(c=>c.residentId)).size,2);
 assert.equal(route().encounterResults.length,0);
 assert.ok(candidates.every(c=>route().publicDiscoveryResidentIds.includes(c.residentId)));
 const choice={opportunityId:op().opportunityId,residentId:candidates[1].residentId,requestId:'choose-once'};
 assert.equal((await run('choose-explorer',choice,'guest')).status,403);
 assert.equal((await run('draw',{opportunityId:op().opportunityId})).status,409);
 assert.equal((await run('choose-explorer',{...choice,residentId:'forged'})).status,409);
 let removal;
 if(roulette){
  g=read(id);assert.throws(()=>effects.reverse(g,patch),/Undo later Route decisions/);
  removal=effects.apply(g,{removeId:mutation.instanceId},now);store.write(file,g);
 }
 const selected=await run('choose-explorer',choice);assert.equal(selected.status,200,selected.body.error);
 assert.equal((await run('choose-explorer',choice)).status,200);
 assert.equal((await run('choose-explorer',{...choice,residentId:candidates[0].residentId})).status,409);
 assert.equal(route().encounterResults[0].revisions[0].residentId,candidates[1].residentId);
 if(roulette){g=read(id);effects.reverse(g,removal);store.write(file,g);}
 const decision=read(id).undoFoundation.decisions.at(-1);
 const reverse=await send('/undo',{command:'undo',decisionId:decision.id});assert.equal(reverse.status,200,reverse.body.error);
 assert.ok(candidates.every(c=>route().publicDiscoveryResidentIds.includes(c.residentId)));
 if(roulette){g=read(id);effects.reverse(g,patch);effects.apply(g,mutation,now);store.write(file,g);}
 const replay=await start();assert.equal(replay.status,200,replay.body.error);assert.deepEqual(op().explorerCandidates,candidates);
 assert.equal((await run('choose-explorer',{opportunityId:op().opportunityId,residentId:candidates[1].residentId})).status,200);
 const acquired=await run('acquire',{actionId:replay.body.outcome.actionId});assert.equal(acquired.status,200,acquired.body.error);
 assert.equal(read(id).state.pokemonRecords.length,1);
 assert.ok(route().residents.find(r=>r.residentId===candidates[0].residentId));
 const second=await start();assert.equal(second.status,200,second.body.error);assert.ok(second.body.outcome.resultId);assert.equal(op().explorerCandidates,undefined);
 assert.equal((await run('acquire',{actionId:second.body.outcome.actionId})).status,200);
 g=read(id);
 const residents=route().residents;
 g.state.pokemonRecords.push(...residents.slice(1).map(row=>({id:'owned-'+row.residentId,name:row.displayName,trainerId:'p1',status:'Active'})));
 disableOwnedRouteDuplicates(g,'p1',residents.slice(1));
 store.write(file,g);
 const single=await run('explore',{playerId:'p1',routeNumber:1},'guest');
 assert.equal(single.status,200,single.body.error);assert.ok(single.body.outcome.resultId);
 assert.equal(op().explorerCandidates,undefined);
 assert.equal(route().encounterResults.at(-1).revisions[0].residentId,residents[0].residentId);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal((await undo(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'active');
});

for(const mode of ['named','weighted','echo','roulette','roulette-plain'])test('M7.8 seasonal slots restore under a permanent catch from '+mode,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',roulette=mode.startsWith('roulette'),festival=mode!=='roulette-plain',gym=carried?5:2;
 const id='season-closure-'+mode,gymKey='Kanto:G'+gym,api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(festival)g.state.modifierInstances=[{id:'festival',instanceId:'festival',contributesToLoad:true,gymKey,status:'active',modifierId:'route-festival',parameters:{routeNumber:1}}];
 });
 await request(api+'/state',null,'host','GET');
 const routes=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes;
 let g=read(id);for(const r of routes(g))r.privateKnowledgeByPlayerId.p0=[r.residents[0].residentId];
 if(weighted){
   seedRouteSelections(g,['trail-closure','native-season']);
   g.openingFlowLedger.generation.instances[0].parameters={routeNumber:2};
 }
 let priorSeason;
 if(carried){
  const priorState=structuredClone(g.state);priorState.gym=4;
  priorSeason=require('../modifier-route-acquisition').migrate(priorState,null,'original');
  seedPreviousEcho(g,'native-season');
  g.modifierEffectLedger={instances:[{id:'original',modifierId:'native-season',gymKey:'Kanto:G4',status:'expired',season:priorSeason}],events:[],receipts:[]};
 }
 store.write(file,g);const original=routes(g);
 let seq=0;
 const send=(path,body)=>request(api+path,{...body,expectedVersion:read(id).version,requestId:'season-'+(++seq)});
 let seasonPatch;
 const sendModifier=(modifierId,command)=>weighted?send('/opening-flow',{
  command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-'+modifierId}):send('/gym-modifiers',{modifierId,command,gymKey});
 const mod=async(modifierId,command='apply')=>{
  if(roulette){
   const game=read(id);
   game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
   const roulette=require('../modifier-roulette-effects');
   if(command==='undo')roulette.reverse(game,JSON.parse(JSON.stringify(seasonPatch)));
   else{
    const patch=roulette.apply(game,{addModifierId:modifierId,instanceId:'roulette-'+modifierId,
     parameters:modifierId==='trail-closure'?{routeNumber:2}:{},routeSeed:'native-season-http'},'2026-12-10T12:00:00Z');
    if(modifierId==='native-season')seasonPatch=patch;
   }
   store.write(file,game);return;
  }
  const response=await sendModifier(modifierId,command);
  assert.equal(response.status,200,response.body.error);
 };
 if(carried){
  const clash=structuredClone(g),slot=priorSeason.replaced[0];
  routes(clash).find(r=>r.routeId===slot.routeId).privateKnowledgeByPlayerId.p0.push(slot.prior.residentId);
  const result=require('../opening-flow-commands').execute(clash,'host',{command:'start',profile:'weighted',gymKey,expectedVersion:g.version,requestId:'clash'},{now:'2026-12-07T00:00:00Z'});
  assert.ok(result.ok,result.reason);assert.ok(!result.game.state.modifierInstances.some(row=>row.modifierId==='native-season'));
  const started=await send('/opening-flow',{command:'start',profile:'weighted',gymKey});assert.equal(started.status,200,started.body.error);
  const received=read(id),source=received.state.modifierInstances.find(row=>row.modifierId==='native-season');
  assert.equal(source.source,'rule-echo');assert.equal(source.season,undefined);
  const patch=received.modifierEffectLedger.instances.find(row=>row.id===source.id).season;
  assert.deepEqual(patch.replaced.map(r=>[r.routeId,r.prior.residentId,r.seasonal.speciesId]),priorSeason.replaced.map(r=>[r.routeId,r.prior.residentId,r.seasonal.speciesId]));
 }
 for(const modifierId of (carried?['trail-closure']:['trail-closure','native-season']))await mod(modifierId);
 const seasonal=routes(read(id)),closedRoute=read(id).state.modifierInstances.find(r=>r.modifierId==='trail-closure').parameters.routeNumber;
 assert.notEqual(closedRoute,1);
 seasonal.forEach((route,i)=>{
  assert.deepEqual(route.residents[0],original[i].residents[0]);
  const overlay=route.residents.find((r,j)=>r.residentId!==original[i].residents[j].residentId);
  assert.equal(overlay.generationProvenance.regionalVariance.featuredPoolShare,0.85);
  assert.equal(route.residents.filter((r,j)=>r.residentId!==original[i].residents[j].residentId).length,Math.round((route.residents.length-1)/2));
 });
 if(!carried){
 await mod('native-season','undo');assert.deepEqual(routes(read(id)),original);
 if(weighted){
   const undone=read(id),changed=structuredClone(undone);
   const slot=changed.modifierEffectLedger.instances.find(r=>r.modifierId==='native-season').season.replaced[0];
   routes(changed).find(r=>r.routeId===slot.routeId).privateKnowledgeByPlayerId.p0.push(slot.prior.residentId);
   store.write(file,changed);
   const stale=await sendModifier('native-season','apply');assert.equal(stale.status,409);assert.deepEqual(read(id),changed);
   store.write(file,undone);
 }
 await mod('native-season');assert.deepEqual(routes(read(id)),seasonal);
 }
 g=read(id);if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 const acquisitionRules=require('../pokemon-acquisition-rules');
 const target=seasonal[0].residents.find((r,i)=>r.residentId!==original[0].residents[i].residentId
  &&!acquisitionRules.isBattleOnly(r.displayName)&&!acquisitionRules.isBattleOnly(r.speciesId));
 assert.ok(target);
 routes(g)[0].privateKnowledgeByPlayerId.p0.push(target.residentId);
 g.state.players[0].inventory.push({id:'season-master-ball',name:'Master Ball',type:'TOKEN'});
 store.write(file,g);
 const route=(command,extra)=>send('/route-action',{command,playerId:'p0',...extra});
 const beforeBlocked=read(id);
 const closed=await route('explore',{routeNumber:closedRoute});assert.equal(closed.status,409);assert.match(closed.body.error,/Trail Closure/);assert.deepEqual(read(id),beforeBlocked);
 const explore=await route('explore',{routeNumber:1});assert.equal(explore.status,200,explore.body.error);
 if(roulette){
  const saved=read(id),before=structuredClone(saved),source='roulette-native-season';
  const delivered=(await request(api+'/state',null,'host','GET')).body;
  assert.equal(delivered.state.modifierInstances.find(row=>row.id===source).season,undefined);
  assert.equal(delivered.modifierEffectLedger,undefined);
  assert.throws(()=>require('../modifier-roulette-effects').apply(saved,{removeId:source},'now'),/Finish open Route encounters/);
  assert.deepEqual(saved,before);
 }
 const chosen=await route('master-ball',{opportunityId:explore.body.outcome.opportunityId,residentId:target.residentId,tokenId:'season-master-ball'});
 assert.equal(chosen.status,200,chosen.body.error);
 const caught=await route('acquire',{actionId:explore.body.outcome.actionId});assert.equal(caught.status,200,caught.body.error);
 if(roulette){
  if(festival){
   const afterCatch=read(id),rouletteEffects=require('../modifier-roulette-effects');
   const bonus=routes(afterCatch)[0].pendingEncounterOpportunities.find(row=>row.source?.festivalModifierId&&row.status==='pending');
   assert.ok(bonus);
   assert.throws(()=>rouletteEffects.apply(afterCatch,{removeId:'roulette-native-season'},'now'),/Finish open Route encounters/);
   const drawn=await route('draw',{opportunityId:bonus.opportunityId});assert.equal(drawn.status,200,drawn.body.error);
   if(routes(read(id))[0].encounterResults.some(row=>row.status==='unresolved')){
    const bonusCatch=await route('acquire',{actionId:drawn.body.outcome.actionId});
    assert.equal(bonusCatch.status,200,bonusCatch.body.error);
   }
  }
  const game=read(id),roulette=require('../modifier-roulette-effects'),seasonIds=routes(game).map(row=>row.residents);
  const roster=structuredClone(game.state.pokemonRecords);
  const history=g=>routes(g).map(row=>[row.pendingEncounterOpportunities,row.encounterResults,row.finalizedAcquisitions]);
  const encounters=structuredClone(history(game));
  assert.throws(()=>roulette.reverse(game,seasonPatch),/Undo later Route/);
  const patch=roulette.apply(game,{removeId:'roulette-native-season'},'now');
  store.write(file,game);
  const reloaded=read(id);
  assert.deepEqual(routes(reloaded).map(row=>row.residents),original.map(row=>row.residents));
  assert.deepEqual(reloaded.state.pokemonRecords,roster);
  assert.deepEqual(history(reloaded),encounters);
  assert.ok(reloaded.state.pokemonRecords.some(row=>row.id===caught.body.outcome.pokemonRecordId&&row.name===target.displayName));
  roulette.reverse(reloaded,JSON.parse(JSON.stringify(patch)));
  assert.deepEqual(routes(reloaded).map(row=>row.residents),seasonIds);
  store.write(file,reloaded);
 }
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual(routes(read(id)).map(r=>r.residents),original.map(r=>r.residents));
 assert.equal(read(id).state.pokemonRecords.find(r=>r.id===caught.body.outcome.pokemonRecordId).name,target.displayName);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(routes(read(id)).map(r=>r.residents),seasonal.map(r=>r.residents));
});

test('M7.7 shared placement permits either tied Trainer to pick first',async()=>{
 const id='draft-shared-placement',gymKey='Kanto:G2';
 seed(id,2,g=>{
  g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.gymResults=[{key:'Kanto:G1',finalizedAt:'then'}];
  g.state.players.forEach((p,i)=>p.seriesPerformance=[{label:'Kanto',sagaPoints:i<2?0:i}]);
 });
 let seq=0;
 const cmd=(command,extra)=>request('/api/games/'+id+'/gym-modifiers',{modifierId:'type-draft',gymKey,command,...extra,requestId:'tie-'+(++seq),expectedVersion:read(id).version});
 assert.equal((await cmd('apply')).status,200);
 const {types}=read(id).state.modifierInstances[0].parameters;
 assert.equal((await cmd('choose',{playerId:'p1',optionId:types[0]})).status,403);
 const take=await request('/api/games/'+id+'/trainer-control',{command:'take',playerId:'p1',expectedVersion:read(id).version,requestId:'take-draft'});
 assert.equal(take.status,200,take.body.error);
 assert.equal((await cmd('choose',{playerId:'p1',optionId:types[0]})).status,200);
 assert.equal((await cmd('choose',{playerId:'p2',optionId:types[1]})).status,409);
 assert.equal((await cmd('choose',{playerId:'p0',optionId:types[1]})).status,200);
});

for(const mode of ['weighted','named','echo','roulette'])test('M7.7 reverse Series draft and first Route Action from '+mode,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',roulette=mode==='roulette',gym=carried?5:2;
 const savedTypes=['Water','Fire','Grass','Rock','Ground'];
 const id='type-draft-'+mode,gymKey='Kanto:G'+gym,base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 const operation={addModifierId:'type-draft',instanceId:'roulette-draft',parameters:{types:savedTypes},routeSeed:'draft-seed'};
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.gymResults=[{key:'Kanto:G1',series:'Kanto',gym:1,finalizedAt:'then'}];
  g.state.players.forEach((p,i)=>p.seriesPerformance=[{label:'Kanto',sagaPoints:i}]);
  if(carried){
   seedPreviousEcho(g,'type-draft');
   g.modifierEffectLedger={instances:[{id:'original',modifierId:'type-draft',gymKey:'Kanto:G4',status:'expired',injectionSeed:'old-seed',
     parameters:{types:savedTypes,order:['p4','p3','p2','p1','p0'],placements:{p4:5},picks:[{playerId:'p4',type:'Water'}]}}],receipts:[],events:[]};
  }
  if(weighted){seedRouteSelections(g,['type-draft']);g.state.players.forEach(p=>p.siteUserId='host');}
  if(roulette){
   g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
   g.state.players.forEach(p=>p.siteUserId='host');
   const add=effects.apply(g,operation,now);
   const remove=effects.apply(g,{removeId:operation.instanceId},now);
   assert.equal(g.state.modifierInstances[0].status,'canceled');
   effects.reverse(g,JSON.parse(JSON.stringify(remove)));
   effects.reverse(g,JSON.parse(JSON.stringify(add)));
   effects.apply(g,operation,now);
   assert.deepEqual(g.state.modifierInstances[0].parameters.types,savedTypes);
   assert.equal(g.state.modifierInstances[0].injectionSeed,undefined);
  }
 });
 let seq=0;
 const mod=(command,extra={},user='host')=>weighted&&['apply','undo'].includes(command)?
   request(base+'/opening-flow',{command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-type-draft',expectedVersion:read(id).version,requestId:'draft-'+(++seq)},user):
   request(base+'/gym-modifiers',{modifierId:'type-draft',gymKey,command,expectedVersion:read(id).version,requestId:'draft-'+(++seq),...extra},user);
 const params=()=>read(id).state.modifierInstances.find(p=>p.modifierId==='type-draft').parameters;
 if(carried){
  const source=read(id),broken=structuredClone(source);broken.modifierEffectLedger.instances[0].parameters.types=['Water','Water','Fire','Rock','Grass'];store.write(file,broken);
  const rejected=await request(base+'/opening-flow',{command:'start',profile:'weighted',gymKey,expectedVersion:broken.version,requestId:'bad-roll'});
  assert.equal(rejected.status,409);assert.match(rejected.body.error,/five saved Type Draft types/);assert.deepEqual(read(id),broken);
  store.write(file,source);
  await startEchoOpening(id,gymKey);assert.deepEqual(params().types,savedTypes);assert.deepEqual(params().picks,[]);
  assert.equal(read(id).state.modifierInstances[0].injectionSeed,undefined);
 }else if(!roulette){const first=await mod('apply');assert.equal(first.status,200,first.body.error);}
 const {types,order}=params();assert.equal(new Set(types).size,5);assert.deepEqual(order,['p0','p1','p2','p3','p4']);
 if(!carried&&!roulette){assert.equal((await mod('undo')).status,200);assert.equal((await mod('apply')).status,200);assert.deepEqual(params().types,types);}
 const pick=types.find(t=>['Grass','Water','Fire','Normal','Bug','Ground','Rock','Poison','Fighting','Electric','Psychic','Dark','Fairy','Steel','Ice','Ghost','Dragon'].includes(t));
 const picks=[pick,...types.filter(type=>type!==pick)];
 assert.equal((await mod('choose',{playerId:'p1',optionId:pick})).status,409);
 assert.equal((await mod('choose',{playerId:'p0',optionId:pick},'guest')).status,403);
 for(const [i,playerId] of order.entries()){
  const result=await mod('choose',{playerId,optionId:picks[i]});assert.equal(result.status,200,result.body.error);
  if(!i)assert.equal((await mod('choose',{playerId:'p1',optionId:pick})).status,409);
 }
 assert.equal((await mod('undo-choice',{playerId:'p0'})).status,409);
 assert.equal((await mod('undo-choice',{playerId:'p4'})).status,200);
 assert.equal((await mod('choose',{playerId:'p4',optionId:picks[4]})).status,200);
 let g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 if(roulette)assert.throws(()=>effects.apply(g,{removeId:operation.instanceId},now),/Undo Type Draft picks/);
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 store.write(file,g);
 const route=(command,extra={})=>request(base+'/route-action',{command,playerId:'p0',requestId:'route-'+(++seq),expectedVersion:read(id).version,...extra});
 assert.equal((await request(base+'/state',null,'host','GET')).status,200);
 const added=()=>read(id).state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities.at(-1).temporaryResidents;
 g=read(id);g.state.players[0].balance=3000;store.write(file,g);
 const bought=await route('purchase-extra');assert.equal(bought.status,200,bought.body.error);
 const extra=await route('extra-encounter',{routeNumber:1,tokenId:bought.body.outcome.tokenId});
 assert.equal(extra.status,200,extra.body.error);assert.deepEqual(added(),[]);
 assert.equal((await route('acquire',{actionId:extra.body.outcome.actionId})).status,200);
 let explored=await route('explore',{routeNumber:1});assert.equal(explored.status,200,explored.body.error);
 const residents=added();assert.ok(residents.length>0 && residents.length<=4);
 assert.ok(residents.every(row=>row.types[0]===pick&&!row.permanent));
 const d=read(id).undoFoundation.decisions.at(-1);
 const reversed=await request(base+'/undo',{command:'undo',decisionId:d.id,expectedVersion:read(id).version,requestId:'undo-first'});
 assert.equal(reversed.status,200,reversed.body.error);
 explored=await route('explore',{routeNumber:1});assert.equal(explored.status,200,explored.body.error);
 assert.deepEqual(added(),residents);
 assert.equal((await route('acquire',{actionId:explored.body.outcome.actionId})).status,200);
 const second=await route('explore',{routeNumber:1});assert.equal(second.status,200,second.body.error);assert.deepEqual(added(),[]);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal((await undo(id)).status,200);assert.deepEqual(params().picks.map(p=>p.type),picks);
});

for(const canceled of [false,true])test('M15.2 Roulette Rule Echo uses the exact saved source at the next opening '+canceled,async()=>{
 const id='roulette-rule-echo-'+canceled,gymKey='Kanto:G4',nextKey='Kanto:G5',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 seed(id,4,g=>{
  applyRoulettePartyClause(g,gymKey,'prize-money');
  g.openingFlowLedger={id:'opening',gymKey,stage:'complete',profile:'weighted',receipts:[],history:[],
   generation:{gymKey,instances:[]}};
  const operation={addModifierId:'rule-echo',instanceId:'roulette-echo',parameters:{targetInstanceId:'roulette-prize-money'}};
  const added=effects.apply(g,operation,now);
  const removed=effects.apply(g,{removeId:'roulette-echo'},now);
  effects.reverse(g,JSON.parse(JSON.stringify(removed)));
  effects.reverse(g,JSON.parse(JSON.stringify(added)));
  assert.deepEqual(g.openingFlowLedger.generation.instances,[]);
  effects.apply(g,operation,now);
  if(canceled)effects.apply(g,{removeId:'roulette-prize-money'},now);
  g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 });
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 let g=read(id);
 assert.equal(g.openingFlowLedger.generation.instances.find(row=>row.instanceId==='roulette-prize-money').status,canceled?'canceled':'active');
 g.state.gym=5;g.state.currentPhase='start';g.state.phaseState[nextKey]={currentPhase:'start',flowState:'preGym'};
 g.state.testingTools={freeMode:true};
 store.write(file,g);
 const body={command:'start',profile:'weighted',gymKey:nextKey,expectedVersion:g.version,requestId:'next-opening'};
 const started=await request(api+'/opening-flow',body);assert.equal(started.status,200,started.body.error);
 assert.equal((await request(api+'/opening-flow',body)).body.duplicate,true);
 g=read(id);
 assert.equal(g.openingFlowLedger.generation.startingLoad,canceled?0:1);
 const carry=g.state.modifierInstances.filter(row=>row.gymKey===nextKey);
 assert.deepEqual(carry.map(({id,modifierId,carryoverOrigin})=>({id,modifierId,carryoverOrigin})),canceled?[]:[
  {id:'roulette-prize-money:echo:'+nextKey,modifierId:'prize-money',carryoverOrigin:'roulette-prize-money'}
 ]);
});

for(const mode of ['named','weighted','echo-roll','echo-focus','roulette-roll','roulette-focus'])test((mode.startsWith('roulette')?'M15.2 Roulette':'M7.6')+' Type Bounty pays a dual-type Route acquisition once from '+mode,async()=>{
 const roulette=mode.startsWith('roulette'),weighted=mode==='weighted',carried=mode.startsWith('echo'),gym=carried?5:2;
 const id='m76-bounty-'+mode,gymKey='Kanto:G'+gym,file=path.join(root,'games',id+'.json'),api='/api/games/'+id;
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 const focus=mode.endsWith('-roll')?['Fire','Grass','Poison']:['Grass','Poison','Water','Grass','Poison'];
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(!carried&&mode!=='roulette-roll')g.modifierGenerationLedger={sessions:[{gymKey,campaign:{active:true,focusTypes:focus}}]};
  const routes=engine.createV2RouteSeriesState({seriesId:'Kanto',seed:id,pokemonCatalog:catalog});
  Object.assign(routes.routes[0].residents[0],{displayName:'Bulbasaur',speciesId:'bulbasaur',types:['Grass','Poison'],encounterWeight:1});
  routes.routes[0].residents.splice(1);
  g.state.v2={routeEncounterBySeriesId:{Kanto:routes}};
  if(carried){
    seedPreviousEcho(g,'type-bounty');
    g.modifierEffectLedger={schemaVersion:1,receipts:[],events:[],instances:[{id:'original',gymKey:'Kanto:G4',
      modifierId:'type-bounty',status:'expired',parameters:{types:focus}}]};
  }
  if(weighted)seedRouteSelections(g,['type-bounty']);
 });
 let seq=0;
 const send=(path,command,extra={})=>request(api+path,{command,expectedVersion:read(id).version,requestId:'bounty-'+(++seq),...extra});
 if(carried){
   if(mode==='echo-roll'){
     const intact=read(id),missing=structuredClone(intact);
     missing.modifierEffectLedger.instances=[];store.write(file,missing);
     const rejected=await send('/opening-flow','start',{profile:'weighted',gymKey});
     assert.equal(rejected.status,409);assert.match(rejected.body.error,/saved Type Bounty types/);
     assert.deepEqual(read(id),missing);store.write(file,intact);
   }
   await startEchoOpening(id,gymKey);
 }else if(!roulette){
   const started=weighted?await send('/opening-flow','resolve-selected-modifier',{instanceId:'selected-type-bounty'}):await send('/gym-modifiers','apply',{modifierId:'type-bounty',gymKey});
   assert.equal(started.status,200,started.body.error);
 }
 let g=read(id);
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 if(roulette)require('../modifier-roulette-effects').apply(g,{
  addModifierId:'type-bounty',instanceId:'roulette-type',parameters:{types:focus}
 },'2026-12-07T12:00:00Z');
 assert.deepEqual(g.state.modifierInstances[0].parameters.types,focus);
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];store.write(file,g);
 const explore=await send('/route-action','explore',{playerId:'p0',routeNumber:1});assert.equal(explore.status,200,explore.body.error);
 const catchBody={playerId:'p0',actionId:explore.body.outcome.actionId,requestId:'catch-bounty'};
 const caught=await send('/route-action','acquire',catchBody);assert.equal(caught.status,200,caught.body.error);
 assert.equal((await send('/route-action','acquire',catchBody)).status,200);
 g=read(id);assert.equal(g.state.players[0].balance,2000);assert.equal(g.state.moneyLedger.length,1);
 const entry=g.state.moneyLedger[0];assert.equal(entry.sourceType,'type-bounty');assert.equal(entry.pokemonId,caught.body.outcome.pokemonRecordId);
 if(carried)assert.equal(entry.modifierInstanceId,'original:echo:'+gymKey);
 if(weighted)assert.equal(entry.modifierInstanceId,'selected-type-bounty');
 if(roulette)assert.equal(entry.modifierInstanceId,'roulette-type');
 const decision=g.undoFoundation.decisions.at(-1);
 const reverse=await send('/undo','undo',{decisionId:decision.id});assert.equal(reverse.status,200,reverse.body.error);
 g=read(id);assert.equal(g.state.players[0].balance,1000);assert.equal(g.state.moneyLedger[0].undone,true);
 assert.equal(g.state.pokemonRecords.length,0);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.modifierInstances[0].parameters.types,focus);
});

test('M15.2 Roulette League Stimulus pays each Trainer once and corrects after a dependent purchase',async()=>{
 const effects=require('../modifier-roulette-effects'),gymKey='Kanto:G3',id='roulette-stimulus',api='/api/games/'+id;
 const file=path.join(root,'games',id+'.json');
 seed(id,3,g=>{
  g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};g.state.testingTools={freeMode:true};
  require('./advance-payment-fixture')(g.state,'p1');
  require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
  effects.apply(g,{addModifierId:'sale-week',instanceId:'sale'},'setup');
 });
 await request(api+'/state',null,'host','GET');
 let game=read(id);
 const before=structuredClone(game),draw={removeId:'sale',addModifierId:'league-stimulus',instanceId:'stimulus'};
 const previous=structuredClone(game);
 previous.gymOpeningLedger={instances:[{gymKey,modifierId:'league-stimulus',status:'resolved'}]};
 assert.throws(()=>effects.apply(previous,draw,'now'),/not eligible/);
 const invalid=structuredClone(game);invalid.state.players.at(-1).balance=Number.MAX_SAFE_INTEGER;
 const intact=structuredClone(invalid);assert.throws(()=>effects.apply(invalid,draw,'now'),/balance/);assert.deepEqual(invalid,intact);
 const patch=effects.apply(game,draw,'now');
 const payments=game.state.moneyLedger.filter(r=>r.sourceType==='league-stimulus');
 assert.deepEqual(payments.map(r=>r.amount),[3000,1500,3000,3000,3000]);
 assert.equal(payments[1].grossAmount,3000);
 assert.throws(()=>effects.apply(game,{...draw,removeId:null,instanceId:'duplicate'},'now'),/not eligible/);
 store.write(file,game);
 const forged=structuredClone(game.state);forged.moneyLedger.pop();
 const edit=await request(api+'/state',{state:forged,expectedVersion:game.version},'host','PUT');assert.equal(edit.status,409);
 const buy=await request(api+'/route-action',{command:'purchase-extra',playerId:'p0',requestId:'buy',expectedVersion:read(id).version});
 assert.equal(buy.status,200,buy.body.error);
 game=read(id);assert.throws(()=>effects.reverse(game,patch),/later Modifier or payment/);
 const reverted=await request(api+'/undo',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'refund',expectedVersion:game.version});
 assert.equal(reverted.status,200,reverted.body.error);
 game=read(id);effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game.state.players.map(p=>p.balance),before.state.players.map(p=>p.balance));
 assert.equal(game.state.moneyLedger.some(r=>r.sourceType==='league-stimulus'),false);
 assert.equal(game.state.modifierInstances.find(r=>r.id==='sale').status,'active');
 effects.apply(game,draw,'again');
 assert.deepEqual(game.state.moneyLedger.filter(r=>r.sourceType==='league-stimulus').map(r=>[r.id,r.amount]),payments.map(r=>[r.id,r.amount]));
});

test('M15.2 Roulette Mystery Adoption replays exact grants and reverses only after dependent roster use',async()=>{
 const effects=require('../modifier-roulette-effects'),adoption=require('../modifier-mystery-adoption');
 const id='roulette-mystery-adoption',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,3,g=>{
  g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
  g.state.players.at(-1).siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p4'});
  effects.apply(g,{addModifierId:'sale-week',instanceId:'replace-me'},'now');
  g.facilityGymStart={gymKey,openingOwnership:Object.fromEntries(g.state.players.map(p=>[p.id,[]]))};
  effects.apply(g,{addModifierId:'discovery-bonus',instanceId:'bonus'},'now');
 });
 await request(api+'/state',null,'host','GET');
 let game=read(id);
 const first=structuredClone(game);
 const grantSelections=adoption.drawSelections(game.state,size=>size-1);
 const draw={removeId:'replace-me',addModifierId:'mystery-adoption',instanceId:'adopt',grantSelections};
 const bad=structuredClone(draw);bad.grantSelections.at(-1).name='Invalid Pokémon';
 assert.throws(()=>effects.apply(game,bad,'now'),/eligibility/);assert.deepEqual(game,first);
 const patch=effects.apply(game,draw,'now');
 const awards=game.state.pokemonRecords.map(row=>[row.trainerId,row.id,row.name]);
 assert.deepEqual(awards.map(([playerId,,name])=>({playerId,name})),grantSelections);
 assert.equal(game.state.modifierInstances.find(r=>r.id==='adopt').status,'resolved');
 assert.deepEqual(game.state.players.map(p=>p.balance),first.state.players.map(p=>p.balance+1000));
 store.write(file,game);
 const [owner,pokemonId]=awards.at(-1);
 const previewRelease=await request(api+'/host-controls',{command:'preview',action:'force-release',playerId:owner,recordId:pokemonId,reason:'Release adopted Pokémon',requestId:'release-adoptee',expectedVersion:game.version});
 assert.equal(previewRelease.status,200,previewRelease.body.error);
 const release=await request(api+'/host-controls',{command:'apply',requestId:'release-adoptee'});
 assert.equal(release.status,200,release.body.error);
 game=read(id);const changed=structuredClone(game);
 assert.throws(()=>effects.reverse(game,patch));assert.deepEqual(game,changed);
 const decision=game.undoFoundation.decisions.at(-1);
 const correction=await request(api+'/undo',{command:'undo',decisionId:decision.id,requestId:'undo-release',expectedVersion:game.version});
 assert.equal(correction.status,200,correction.body.error);
 game=read(id);effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(game.state.pokemonRecords,first.state.pokemonRecords);
 assert.deepEqual(game.state.players,first.state.players);
 assert.equal(game.state.modifierInstances.find(r=>r.id==='replace-me').status,'active');
 effects.apply(game,draw,'replay');
 assert.deepEqual(game.state.pokemonRecords.map(row=>[row.trainerId,row.id,row.name]),awards);
 assert.equal(game.state.moneyLedger.filter(row=>row.sourceType==='discovery-bonus'&&!row.undone).length,awards.length);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual(read(id).state.pokemonRecords.map(row=>[row.trainerId,row.id,row.name]),awards);
 const unpaid=await undo(id);assert.equal(unpaid.status,200,unpaid.body.error);
 assert.deepEqual(read(id).state.pokemonRecords.map(row=>[row.trainerId,row.id,row.name]),awards);
});

for(const weighted of [false,true])test('M7.6 Mystery Adoption grants and replays one eligible Pokémon per seat from '+(weighted?'weighted selection':'named setup'),async()=>{
 const id='m76-adoption-'+weighted,gymKey='Kanto:G2',file=path.join(root,'games',id+'.json');
 seed(id,2,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
 });
 let sequence=0;
 if(weighted){const g=read(id);seedRouteSelections(g,['mystery-adoption']);store.write(file,g);}
 const cmd=(command,extra={},user='host')=>weighted?request('/api/games/'+id+'/opening-flow',{
   command:command==='apply'?'resolve-selected-modifier':'undo-selected-modifier',instanceId:'selected-mystery-adoption',
   expectedVersion:read(id).version,requestId:'adopt-'+(++sequence),...extra},user):request('/api/games/'+id+'/gym-modifiers',{modifierId:'mystery-adoption',command,gymKey,
  expectedVersion:read(id).version,requestId:'adopt-'+(++sequence),...extra},user);
 assert.equal((await cmd('apply',{},'guest')).status,403);
 assert.equal((await cmd('apply',{requestId:'first'})).status,200);
 assert.equal((await cmd('apply',{requestId:'first'})).body.duplicate,true);
 const first=read(id), awards=first.state.pokemonRecords;
 const forged=structuredClone(first.state);
 forged.pokemonRecords[0].acquisitionMetadata.acquisitionId='fabricated';
 assert.match(require('../modifier-resource-grant-commands').snapshotConflict(first,forged),/Mystery Adoption/);
 assert.equal(awards.length,first.state.players.length);
 for(const p of first.state.players){
  const owned=awards.filter(row=>row.trainerId===p.id);assert.equal(owned.length,1);
  assert.deepEqual(p.pokemonIds,[owned[0].id]);assert.equal(owned[0].status,'Active');
  assert.ok(require('../team-form-rules').atOrBelow(owned[0].acquisitionTier,'LC Elite'));
 }
 assert.equal((await cmd('undo')).status,200);assert.deepEqual(read(id).state.pokemonRecords,[]);
 const prior=read(id),changed=structuredClone(prior);
 changed.state.pokemonRecords.push({...awards.at(-1),id:'other-record'});store.write(file,changed);
 assert.equal((await cmd('apply')).status,409);assert.deepEqual(read(id),changed);
 const recipient=prior.state.players.find(p=>p.id===awards[0].trainerId);
 recipient.perks=['Insurance Fraud'];
 const originalBalance=recipient.balance;
 (prior.state.lingeringStatuses||=[]).push({id:'adoption-orb',sourceEffectId:'original-orb',actorPlayerId:prior.state.players.find(p=>p.id!==recipient.id).id,isCurse:true,type:'curse-toxic-orb',status:'active',series:'Kanto',gym:2,durationGyms:2,targetPokemonName:awards[0].name,applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']});
 store.write(file,prior);
 assert.equal((await cmd('apply')).status,200);
 let g=read(id);assert.deepEqual(g.state.pokemonRecords.map(p=>[p.id,p.name]),awards.map(p=>[p.id,p.name]));
 assert.deepEqual(g.state.moneyLedger.filter(row=>row.sourceType==='insurance-fraud').map(row=>[row.playerId,row.sourceEffectId,row.amount]),[[recipient.id,'original-orb',3000]]);
 assert.equal(g.state.players.find(p=>p.id===recipient.id).balance,originalBalance+3000);
 assert.equal((await cmd('undo')).status,200);
 const restored=read(id);
 assert.equal(restored.state.players.find(p=>p.id===recipient.id).balance,originalBalance);
 assert.ok(!restored.state.moneyLedger.some(row=>row.sourceType==='insurance-fraud'));
 assert.equal((await cmd('apply')).status,200);g=read(id);
 assert.equal(g.state.players.find(p=>p.id===recipient.id).balance,originalBalance+3000);
 g.state.pokemonRecords.at(-1).kills++;store.write(file,g);assert.equal((await cmd('undo')).status,409);
 assert.deepEqual(read(id),g);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.deepEqual(read(id).state.pokemonRecords,g.state.pokemonRecords);
});

for(const mode of ['named','weighted','echo','roulette'])test('M7.5 Trainer Route choices retain privacy and replay from '+mode,async()=>{
 const weighted=mode==='weighted',carried=mode==='echo',gym=carried?5:2;
 const id='route-choices-http-'+mode,gymKey='Kanto:G'+gym,base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 seed(id,gym,g=>{
  g.state.testingTools={freeMode:true};g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',playerId:'p1'});
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:id,pokemonCatalog:catalog})}};
  const second=g.state.v2.routeEncounterBySeriesId.Kanto.routes[1];
  second.publicDiscoveryResidentIds=second.residents.slice(3).map(row=>row.residentId);
  if(carried){
    seedPreviousEcho(g,'repel-grant');
    Object.assign(g.openingFlowLedger.generation.instances[0],{completedPlayerIds:['p1']});
  }
  if(weighted)seedRouteSelections(g,['route-survey','repel-grant']);
 });
 let seq=0;
 const send=(modifierId,command,extras={},user='host')=>request(base+'/gym-modifiers',{modifierId,command,gymKey,expectedVersion:read(id).version,requestId:'choice-'+(++seq),...extras},user);
 const roulette=mode==='roulette';
 const roulettePatches=[];
 if(carried)await startEchoOpening(id,gymKey);
 if(!roulette)for(const effect of (carried?['route-survey']:['route-survey','repel-grant'])){
   const r=weighted?await request(base+'/opening-flow',{command:'resolve-selected-modifier',instanceId:'selected-'+effect,requestId:'resolve-'+effect,expectedVersion:read(id).version}):await send(effect,'apply');
   assert.equal(r.status,200,r.body.error);
 }
 let g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 if(roulette){
  g.state.testingTools.freeMode=false;
  for(const effect of ['route-survey','repel-grant']){
   const draw={addModifierId:effect,instanceId:'roulette-'+effect};
   roulettePatches.push({draw,patch:require('../modifier-roulette-effects').apply(g,draw,'now')});
  }
 }
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p1'];
 store.write(file,g);
 const route=()=>read(id).state.v2.routeEncounterBySeriesId.Kanto.routes[0], original=route().residents;
 const extras={playerId:'p1',routeNumber:1};
 assert.equal((await send('route-survey','choose',extras)).status,403);
 const survey=()=>send('route-survey','choose',extras,'guest');
 const first={command:'choose',modifierId:'route-survey',gymKey,...extras,expectedVersion:read(id).version,requestId:'survey-retry'};
 assert.equal((await request(base+'/gym-modifiers',first,'guest')).status,200);
 assert.equal((await request(base+'/gym-modifiers',first,'guest')).body.duplicate,true);
 const known=route().privateKnowledgeByPlayerId.p1;
 assert.equal(new Set(known).size,5);assert.deepEqual(route().residents,original);
 assert.equal((await survey()).status,409);
 const visible=async user=>(await request(base+'/state',null,user,'GET')).body.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
 assert.deepEqual((await visible('guest')).privateKnowledgeByPlayerId.p1,known);
 assert.equal((await visible('host')).privateKnowledgeByPlayerId.p1,undefined);
 assert.ok((await visible('host')).residents.filter(row=>known.includes(row.residentId)).every(row=>!row.speciesId));
 if(roulette){
  assert.match((await send('route-survey','choose',{playerId:'p0',routeNumber:2})).body.error,/open Action turn/);
  const active=read(id);require('../provisional-declaration-runtime').actionGymState(active.state).turnOrderPlayerIds=['p0'];store.write(file,active);
 }
 assert.equal((await send('route-survey','choose',{playerId:'p0',routeNumber:2})).status,200);
 if(roulette){
  const active=read(id);require('../provisional-declaration-runtime').actionGymState(active.state).turnOrderPlayerIds=['p1'];store.write(file,active);
 }
 assert.equal(read(id).state.v2.routeEncounterBySeriesId.Kanto.routes[1].privateKnowledgeByPlayerId.p0.length,3);
 const tier=original.find(row=>original.filter(r=>r.battleTier.id===row.battleTier.id).length>=5).battleTier.id;
 const repel=(optionId=tier)=>send('repel-grant','choose',{...extras,optionId},'guest');
 assert.equal((await repel('invalid')).status,409);
 assert.equal((await repel()).status,200);
 const suppressed=route().suppressions.at(-1).residentIds;
 assert.equal(new Set(suppressed).size,5);
 assert.ok(suppressed.every(id=>original.find(r=>r.residentId===id).battleTier.id===tier));
 const eligible=(playerId,gym,phase)=>engine.getEligibleRouteResidents({...read(id).state.v2.routeEncounterBySeriesId.Kanto,encounterContext:{gym,phase}},{routeNumber:1,playerId}).map(row=>row.residentId);
 assert.ok(suppressed.every(id=>!eligible('p1',gym,'action').includes(id)));
 assert.ok(suppressed.every(id=>eligible('p0',gym,'action').includes(id)));
 assert.ok(suppressed.every(id=>eligible('p1',gym+1,'action').includes(id)));
 assert.equal((await repel()).status,409);
 assert.equal((await send('route-survey','undo-choice',extras)).status,409);
 const reverse=effect=>send(effect,'undo-choice',extras);
 assert.equal((await reverse('repel-grant')).status,200);
 assert.equal((await reverse('route-survey')).status,200);
 assert.deepEqual(route().privateKnowledgeByPlayerId.p1||[],[]);
 if(roulette){
  assert.equal((await send('route-survey','undo-choice',{playerId:'p0',routeNumber:2})).status,200);
  const saved=read(id),effects=require('../modifier-roulette-effects');
  for(const {patch} of [...roulettePatches].reverse())effects.reverse(saved,JSON.parse(JSON.stringify(patch)));
  for(const {draw} of roulettePatches)effects.apply(saved,draw,'again');
  store.write(file,saved);
 }
 if(weighted){
   // Restore the opening correction window after reversing the later Trainer decisions.
   assert.equal((await send('route-survey','undo-choice',{playerId:'p0',routeNumber:2})).status,200);
   const back=read(id);back.state.currentPhase='start';back.state.phaseState[gymKey].currentPhase='start';store.write(file,back);
   for(const command of ['undo-selected-modifier','resolve-selected-modifier'])for(const effect of ['repel-grant','route-survey']){
     const r=await request(base+'/opening-flow',{command,instanceId:'selected-'+effect,requestId:command+effect,expectedVersion:read(id).version});
     assert.equal(r.status,200,r.body.error);
   }
   const resumed=read(id);resumed.state.currentPhase='action';resumed.state.phaseState[gymKey].currentPhase='action';store.write(file,resumed);
 }
 assert.equal((await survey()).status,200);assert.deepEqual(route().privateKnowledgeByPlayerId.p1,known);
 assert.equal((await repel()).status,200);assert.deepEqual(route().suppressions.at(-1).residentIds,suppressed);
 if(roulette){
  const effects=require('../modifier-roulette-effects'),now='2026-12-09T12:00:00Z';
  for(const [modifierId,choose] of [['route-survey',survey],['repel-grant',repel]]){
   const game=read(id),saved=structuredClone(game),instanceId='replacement-'+modifierId;
   const remove=effects.apply(game,{removeId:'roulette-'+modifierId},now);
   const add=effects.apply(game,{addModifierId:modifierId,instanceId},now);store.write(file,game);
   assert.ok(game.state.modifierInstances.find(row=>row.id===instanceId).completedPlayerIds.includes('p1'));
   const denied=await choose();assert.equal(denied.status,409);assert.match(denied.body.error,/already used/);
   assert.deepEqual(route().privateKnowledgeByPlayerId.p1,known);
   assert.deepEqual(route().suppressions.at(-1).residentIds,suppressed);
   effects.reverse(game,JSON.parse(JSON.stringify(add)));effects.reverse(game,JSON.parse(JSON.stringify(remove)));
   assert.deepEqual(game,saved);store.write(file,game);
  }
 }
 g=read(id);assert.deepEqual(g.state.players[1].inventory,[]);assert.deepEqual(g.state.pokemonRecords,[]);
 assert.deepEqual(g.state.v2.actionPhaseBySeriesId?.Kanto?.spends||[],[]);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
 assert.deepEqual(route().privateKnowledgeByPlayerId.p1,known);
 assert.equal((await undo(id)).status,200);
 assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'&&row.completedPlayerIds.includes('p1')));
});

for(const carried of [false,true])test('M7.5 '+(carried?'Rule Echo ':'')+'Conservation Order preserves stored Extras and permits normal exploration',async()=>{
 const gym=carried?5:2,id='conservation-http-'+gym,gymKey='Kanto:G'+gym,base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const token={id:'stored',canonicalId:'extra-encounter-token',name:'Extra Encounter Token'};
 seed(id,gym,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.testingTools={freeMode:true};g.state.players[0].inventory=[token];
  if(carried)seedPreviousEcho(g,'conservation-order');
 });
 let seq=0;
 const send=(path,body)=>request(base+path,{...body,expectedVersion:read(id).version,requestId:'conserve-'+(++seq)});
 const mod=(command,modifierId='conservation-order')=>send('/gym-modifiers',{command,modifierId,gymKey});
 if(carried)await startEchoOpening(id,gymKey);
 else{
  assert.equal((await mod('apply')).status,200);
  assert.equal((await mod('undo')).status,200);
  assert.equal((await mod('apply')).status,200);
 }
 assert.equal((await mod('apply','free-exploration')).status,200);
 let g=read(id);g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 store.write(file,g);
 const route=(command,extra={})=>send('/route-action',{command,playerId:'p0',...extra});
 for(const response of [await route('purchase-extra'),await route('extra-encounter',{tokenId:'stored',routeNumber:1})]){
  assert.equal(response.status,409);assert.match(response.body.error,/Conservation Order/);
 }
 assert.deepEqual(read(id),g);
 const explored=await route('explore',{routeNumber:1});assert.equal(explored.status,200,explored.body.error);
 g=read(id);assert.deepEqual(g.state.players[0].inventory,[token]);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);
 const active=()=>require('../modifier-action-rules').conservationOrder(read(id).state);
 assert.equal(active(),false);assert.equal((await undo(id)).status,200);assert.equal(active(),true);
});

for(const modifierId of ['encounter-grant','reroll-grant','token-drop'])test('M15.2 Roulette '+modifierId+' awards exact Tokens used by the normal Route commands',async()=>{
 const id='roulette-grant-'+modifierId,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const now='2026-12-09T12:00:00Z',instanceId='roulette-'+modifierId;
 seed(id,3,game=>{
  game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
  timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const action=(command,extra)=>send('route-action',{command,playerId:'p0',...extra});
 let actionId;
 if(modifierId==='reroll-grant'){
  const explore=await action('explore',{routeNumber:1});assert.equal(explore.status,200,explore.body.error);
  const [started]=read(id).state.v2.actionPhaseBySeriesId.Kanto.actions;
  actionId=started.actionId;
  assert.ok(started.resultId);
 }
 let game=read(id);
 const before=structuredClone(game),pool=require('../modifier-resource-grant-commands').tokenDropPool();
 const grantSelections=game.state.players.map((player,index)=>{
  const position=index===0?pool.findIndex(row=>row.id==='extra-encounter-token'):index-1;
  return {playerId:player.id,catalogId:pool[position].id,roll:(position+0.5)/pool.length};
 });
 if(modifierId==='token-drop'){
  assert.throws(()=>effects.apply(game,{addModifierId:modifierId,instanceId,grantSelections:grantSelections.slice(1)},now),/saved Token Drop/);
  assert.deepEqual(game,before);
 }
 const command={addModifierId:modifierId,instanceId,...(modifierId==='token-drop'?{grantSelections}:{})};
 const added=effects.apply(game,command,now);
 const saved=structuredClone(game);
 assert.equal(saved.state.modifierInstances.at(-1).status,'resolved');
 assert.equal(saved.state.modifierInstances.at(-1).grants,undefined);
 const projected=structuredClone(before.state);
 projected.modifierInstances=[...(projected.modifierInstances||[]),saved.state.modifierInstances.at(-1)];
 assert.match(require('../modifier-resource-grant-commands').snapshotConflict(before,projected),/grants are server-owned/);
 const grants=saved.modifierEffectLedger.instances.at(-1).grants;
 assert.deepEqual(grants.map(row=>[row.playerId,row.catalogId,row.roll]),modifierId==='token-drop'
  ?grantSelections.map(row=>[row.playerId,row.catalogId,row.roll])
  :game.state.players.map(row=>[row.id,modifierId==='reroll-grant'?'reroll-token':'extra-encounter-token',undefined]));
 assert.throws(()=>effects.apply(game,{removeId:instanceId},now),/removal lifecycle/);
 effects.reverse(game,JSON.parse(JSON.stringify(added)));
 assert.deepEqual(game,before);
 assert.deepEqual(effects.apply(game,command,now),added);
 assert.deepEqual(game,saved);
 store.write(file,game);
 const tokenId=instanceId+':p0';
 const spent=modifierId==='reroll-grant'?await send('route-roll',{command:'token-reroll',playerId:'p0',actionId,tokenId})
  :await action('extra-encounter',{routeNumber:1,tokenId});
 assert.equal(spent.status,200,spent.body.error);
 game=read(id);
 assert.ok(!game.state.players[0].inventory.some(row=>row.id===tokenId));
 assert.throws(()=>effects.reverse(game,added),/uses or transfers of the granted Tokens/);
 let reverseCommand;
 if(modifierId==='reroll-grant'){
  const ready=require('./referee-response-fixture').passAll(game);
  const event=ready.state.interactionEvents.find(row=>row.payload?.consumedTokenId===tokenId);
  store.write(file,ready);
  const resolved=await send('referee/resolve',{activityId:event.id,promptId:'event:'+event.id,playerId:'p0'});
  assert.equal(resolved.status,200,resolved.body.error);
  reverseCommand={command:'undo-referee-use',decisionId:read(id).undoFoundation.decisions.findLast(row=>row.activityId===event.id).id};
 }else reverseCommand={command:'undo',decisionId:game.undoFoundation.decisions.findLast(row=>row.type==='undoRouteStart').id};
 const undone=await send('undo',reverseCommand);assert.equal(undone.status,200,undone.body.error);
 game=read(id);
 effects.reverse(game,added);
 assert.ok(game.state.players.every(player=>!(player.inventory||[]).some(row=>row.sourceId===instanceId)));
});

test('M15.2 Roulette TM Giveaway preserves the exact saved TM and unlocks its move at Team Lock',async()=>{
 const id='roulette-tm-giveaway',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const now='2026-12-09T12:00:00Z',effects=require('../modifier-roulette-effects');
 const dev=require('../modifier-development-commands'),rules=require('../server-team-rules');
 seed(id,3,game=>{
  game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
  game.state.pokemonRecords=[{id:'tm-user',name:'Bulbasaur',trainerId:'p0',status:'Active',rosterType:'Active'}];
  game.state.players[0].badgePoints=20;
 });
 let game=read(id),seq=0;
 const move=dev.tutorCandidates(game.state,'p0','tm-user')[0],pool=dev.tmPool();
 const picked=pool.findIndex(row=>row.name===move);assert.ok(picked>=0);
 const grantSelections=game.state.players.map((player,index)=>{
  const position=index===0?picked:index;
  return {playerId:player.id,catalogId:pool[position].id,roll:(position+0.5)/pool.length};
 });
 const slot={pokemonRecordId:'tm-user',moves:[move]};
 slot.assignedBadgePoints=rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 const build={id:'tm-build',playerId:'p0',series:'Kanto',gym:3,slots:[slot]};
 assert.equal(rules.validateTeam(game.state,'p0',build).valid,false);
 const command={addModifierId:'tm-giveaway',instanceId:'tm-gift',grantSelections};
 const apply=effects.apply(game,command,now),saved=structuredClone(game);
 effects.reverse(game,JSON.parse(JSON.stringify(apply)));
 assert.deepEqual(effects.apply(game,command,now),apply);
 assert.deepEqual(game,saved);
 assert.equal(game.state.modifierInstances[0].status,'resolved');
 assert.deepEqual(game.modifierEffectLedger.instances[0].grants.map(({inventoryId,...row})=>row),grantSelections);
 const item=game.state.players[0].inventory.find(row=>row.id==='tm-gift:p0');
 store.write(file,game);
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const proposal=await send('transaction',{command:'offer',playerId:'p0',draft:{fromPlayerId:'p0',toPlayerId:'p1',tms:[{moveId:item.id}]}});
 assert.equal(proposal.status,200,proposal.body.error);
 game=read(id);assert.throws(()=>effects.reverse(game,apply),/uses or transfers of the granted TMs/);
 const decisionId=game.undoFoundation.decisions.findLast(row=>row.type==='undoServerTransaction').id;
 const undone=await send('undo',{command:'undo',decisionId});assert.equal(undone.status,200,undone.body.error);
 game=read(id);
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};writeTeamFixture(file,game);
 const locked=await send('player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id});
 assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);assert.deepEqual(game.state.battleTeams[gymKey].p0.lockedSlots[0].setSnapshot.moves,[move]);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 assert.equal((await pay(id)).status,200);
 assert.deepEqual(read(id).state.players[0].inventory.find(row=>row.id===item.id),item);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players[0].inventory.find(row=>row.id===item.id),item);
});

test('M15.2 Roulette Badge Grant supports Team Lock and temporary Badge correction',async()=>{
 const id='roulette-badge-grant',gymKey='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const now='2026-12-09T12:00:00Z',effects=require('../modifier-roulette-effects'),rules=require('../server-team-rules');
 seed(id,2,game=>{
  game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
  game.state.pokemonRecords=[{id:'badge-user',name:'Charizard',trainerId:'p0',status:'Active',rosterType:'Active'}];
  game.state.players.forEach((player,index)=>{player.badgePoints=10+index;});
 });
 let game=read(id),seq=0;
 const slot={pokemonRecordId:'badge-user',moves:[]};
 const cost=rules.createValidationContext(game.state).teambuilderRequiredBadgePointsForSlot(slot);
 assert.ok(cost>0);slot.assignedBadgePoints=cost;
 game.state.players[0].badgePoints=cost-1;
 const build={id:'badge-build',playerId:'p0',series:'Kanto',gym:2,slots:[slot]};
 assert.match(rules.validateTeam(game.state,'p0',build).issues.map(row=>row.message).join(' '),/Badge Points/);
 const badgeCount=()=>game.state.players.map(player=>player.badgePoints);
 const original=badgeCount();
 const added=effects.apply(game,{addModifierId:'badge-grant',instanceId:'badges'},now);
 assert.deepEqual(badgeCount(),original.map(value=>value+1));
 assert.deepEqual(game.modifierEffectLedger.instances[0].grants.map(row=>row.before),original);
 const replacement=effects.apply(game,{removeId:'badges',addModifierId:'sale-week',instanceId:'new-pricing'},now);
 assert.deepEqual(badgeCount(),original);
 effects.reverse(game,JSON.parse(JSON.stringify(replacement)));
 assert.deepEqual(badgeCount(),original.map(value=>value+1));
 game.state.players[0].badgePoints++;
 assert.throws(()=>effects.reverse(game,added),/later Badge Point changes/);
 game.state.players[0].badgePoints--;
 game.state.teambuilder={activeBuildByPlayerId:{p0:build.id},buildsByPlayerId:{p0:[build]}};
 game.state.currentPhase='battle';game.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 writeTeamFixture(file,game);
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const locked=await send('player-teams',{command:'submit-team',gymId:gymKey,playerId:'p0',buildId:build.id});
 assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,gymKey);
 game=read(id);assert.equal(game.state.battleTeams[gymKey].p0.lockedSlots[0].assignedBadgePoints,cost);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const settled=read(id);
 assert.equal(settled.state.modifierInstances[0].status,'expired');
 const awards=settled.gymPayments.payments[0].result.placements;
 assert.deepEqual(settled.state.players.map(player=>player.badgePoints),settled.state.players.map((player,index)=>{
  const award=awards.find(row=>row.playerId===player.id);
  return original[index]+1+award.perkBadgePoints+award.classBadgePoints;
 }));
 assert.equal((await undo(id)).status,200);
 game=read(id);
 assert.deepEqual(badgeCount(),original.map(value=>value+1));
 assert.equal(game.state.modifierInstances[0].status,'active');
});

test('M15.2 Roulette Extra Encounter rules preserve earlier purchases and stored Extra Encounters',async()=>{
 const id='m152-extra-routes',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const stored={id:'stored',canonicalId:'extra-encounter-token',name:'Extra Encounter Token'};
 const beast={id:'beast',canonicalId:'beast-ball',name:'Beast Ball'};
 seed(id,3,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.testingTools={ignoreTurnOrder:true};
  state.players[0].inventory=[stored,beast];
  state.players.slice(0,2).forEach(row=>{row.balance=15000;row.siteUserId='host';});
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0','p1'];
 });
 await request(api+'/state',null,'host','GET');
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const route=(command,playerId,extra={})=>send('route-action',{command,playerId,...extra});
 const apply=operation=>{
  const game=read(id),patch=effects.apply(game,operation,'2026-12-06T12:00:00Z');store.write(file,game);return patch;
 };
 const buy=async(playerId,amount)=>{
  const result=await route('purchase-extra',playerId);assert.equal(result.status,200,result.body.error);
  const row=read(id).state.moneyLedger[0];assert.equal(row.amount,amount);return row;
 };
 const prior=await buy('p0',-2500);
 apply({addModifierId:'open-season',instanceId:'season'});
 apply({addModifierId:'free-exploration',instanceId:'free-one'});
 assert.deepEqual((await buy('p0',-1500)).gymModifierIds,['season']);
 assert.equal((await buy('p1',0)).freeExplorationId,'free-one');
 apply({removeId:'free-one'});
 apply({addModifierId:'free-exploration',instanceId:'free-two'});
 assert.deepEqual((await buy('p1',-1500)).gymModifierIds,['season']);
 apply({addModifierId:'conservation-order',instanceId:'conserve'});
 const spend=()=>route('extra-encounter','p0',{tokenId:stored.id,routeNumber:1});
 for(const denied of [await route('purchase-extra','p0'),await spend()]){
  assert.equal(denied.status,409);assert.match(denied.body.error,/Conservation Order/);
 }
 assert.ok(read(id).state.players[0].inventory.some(row=>row.id===stored.id));
 const removed=apply({removeId:'conserve'});
 const opened=await spend();assert.equal(opened.status,200,opened.body.error);
 let game=read(id);
 assert.throws(()=>effects.reverse(game,removed),/Undo later Route decisions/);
 const decision=game.undoFoundation.decisions.at(-1);
 assert.equal(decision.type,'undoRouteStart');
 const corrected=await send('undo',{command:'undo',decisionId:decision.id});
 assert.equal(corrected.status,200,corrected.body.error);
 game=read(id);
 effects.reverse(game,removed);
 assert.ok(game.state.players[0].inventory.some(row=>row.id===stored.id));
 assert.deepEqual(game.state.moneyLedger.at(-1),prior);
 assert.equal(game.state.modifierInstances.find(row=>row.id==='conserve').status,'active');
});

test('M15.2 Roulette Route Rush funds the first ordinary Route Action and waits for its correction',async()=>{
 const id='m152-route-rush',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 seed(id,3,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.players[0].inventory=[{id:'beast',canonicalId:'beast-ball',name:'Beast Ball'}];
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 await request(api+'/state',null,'host','GET');
 const initial=read(id),patch=effects.apply(initial,{addModifierId:'route-rush',instanceId:'rush'},'2026-12-06T12:00:00Z');
 store.write(file,initial);
 const explored=await request(api+'/route-action',{command:'explore',playerId:'p0',routeNumber:1,requestId:'rush-visit',expectedVersion:initial.version});
 assert.equal(explored.status,200,explored.body.error);
 const live=read(id),action=live.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
 assert.equal(action.actionCost,0);assert.equal(action.actionModifierId,'rush');
 assert.equal(timing.actionUsed(timing.actionGymState(live.state),'p0',live.state),0);
 assert.deepEqual(require('../modifier-action-rules').routeCost(live.state,'p0'),{actionCost:1});
 assert.throws(()=>effects.reverse(live,patch),/Undo later Route decisions/);
 const undone=await request(api+'/undo',{command:'undo',decisionId:live.undoFoundation.decisions.at(-1).id,requestId:'undo-rush-visit',expectedVersion:live.version});
 assert.equal(undone.status,200,undone.body.error);
 const after=read(id);
 effects.reverse(after,patch);
 assert.equal(require('../modifier-action-rules').routeCost(after.state,'p0').actionCost,1);
});

test('M15.2 Roulette Buyback Program keeps its Gym limit across sources and restores the exact released Pokémon',async()=>{
 const id='m152-buyback',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 seed(id,3,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.pokemonRecords=['Kadabra','Alakazam','Haunter','Abra'].map((name,index)=>({
   id:'pokemon-'+index,name,trainerId:'p0',status:'Active',rosterType:'Active'
  }));
  state.pokemonTierOverrides={kadabra:{balanceTier:'Safari'},alakazam:{balanceTier:'Great'},haunter:{balanceTier:'Safari Elite'}};
  effects.apply(game,{addModifierId:'buyback-program',instanceId:'buyback-first'},now);
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const roster=(index,command='buyback',extra={})=>send('roster',{command,playerId:'p0',pokemonId:'pokemon-'+index,...extra});
 const reverse=async()=>{
  const decision=read(id).undoFoundation.decisions.at(-1);
  const corrected=await send('undo',{command:'undo',decisionId:decision.id});assert.equal(corrected.status,200,corrected.body.error);
 };
 assert.equal((await roster(0,'buyback',{requestId:'first-buyback'})).status,200);
 assert.equal((await roster(0,'buyback',{requestId:'first-buyback'})).body.duplicate,true);
 let game=read(id);
 const first=game.state.moneyLedger[0];
 assert.equal(first.modifierInstanceId,'buyback-first');assert.equal(first.amount,1000);
 const removal=effects.apply(game,{removeId:'buyback-first'},now);store.write(file,game);
 assert.equal((await roster(1)).status,409);
 assert.equal((await send('host-controls',{command:'preview',action:'force-release',playerId:'p0',recordId:'pokemon-3',reason:'Release Abra',requestId:'release-abra'})).status,200);
 assert.equal((await send('host-controls',{command:'apply',requestId:'release-abra'})).status,200);
 assert.throws(()=>effects.reverse(read(id),removal),/Undo later acquisitions or roster transactions/);
 await reverse();
 game=read(id);
 effects.apply(game,{addModifierId:'buyback-program',instanceId:'buyback-second'},now);store.write(file,game);
 assert.equal((await roster(1)).status,200);
 assert.equal(read(id).state.moneyLedger[0].amount,3000);
 assert.match((await roster(2)).body.error,/two different Pokémon/);
 await reverse();
 assert.equal(read(id).state.pokemonRecords.find(p=>p.id==='pokemon-1').status,'Active');
 assert.equal((await roster(2)).status,200);
 game=read(id);
 assert.deepEqual(game.state.moneyLedger.map(row=>[row.pokemonId,row.modifierInstanceId]),[
  ['pokemon-2','buyback-second'],['pokemon-0','buyback-first']
 ]);
 assert.deepEqual(game.state.moneyLedger[1],first);
});

test('M15.2 Roulette Trading Season retains earlier bonuses and pays an eligible new partner after reactivation',async()=>{
 const id='m152-trading-season',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z';
 seed(id,3,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.players[1].siteUserId='guest';state.players[2].siteUserId='host';
  game.members.push({userId:'guest',role:'player',playerId:'p1'});
  state.pokemonRecords=[{id:'trade-pokemon',name:'Abra',trainerId:'p0',status:'Active',rosterType:'Active'}];
  effects.apply(game,{addModifierId:'trading-season',instanceId:'trade-first'},now);
 });
 let seq=0;
 const send=(endpoint,body,user='host')=>request(api+'/'+endpoint,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body},user);
 const run=(playerId,body)=>send('transaction',{playerId,...body},playerId==='p1'?'guest':'host');
 const awards=()=>read(id).state.moneyLedger.filter(row=>row.sourceType==='modifier-trading-season');
 const trade=async(from,to,withPokemon=true)=>{
  const offer=await run(from,{command:'offer',draft:{fromPlayerId:from,toPlayerId:to,moneyAmount:withPokemon?0:1,
   pokemon:withPokemon?[{pokemonRecordId:'trade-pokemon'}]:[]}});
  assert.equal(offer.status,200,offer.body.error);
  const transactionId=offer.body.outcome.transactionId;
  const accepted=await run(to,{command:'accept',transactionId});
  assert.equal(accepted.status,200,accepted.body.error);return transactionId;
 };
 await trade('p0','p1',false);assert.deepEqual(awards(),[]);
 await trade('p0','p1');
 const first=awards();
 assert.deepEqual(new Set(first.map(row=>row.playerId)),new Set(['p0','p1']));
 assert.ok(first.every(row=>row.modifierInstanceId==='trade-first'&&row.amount===1000));
 let game=read(id);
 const removal=effects.apply(game,{removeId:'trade-first'},now);store.write(file,game);
 await trade('p1','p0');assert.deepEqual(awards(),first);
 assert.throws(()=>effects.reverse(read(id),removal),/Undo later acquisitions or roster transactions/);
 game=read(id);effects.apply(game,{addModifierId:'trading-season',instanceId:'trade-later'},now);store.write(file,game);
 await trade('p0','p1');assert.deepEqual(awards(),first);
 const transactionId=await trade('p1','p2');
 const fresh=awards()[0];
 assert.equal(fresh.playerId,'p2');assert.equal(fresh.modifierInstanceId,'trade-later');assert.equal(fresh.transactionId,transactionId);
 assert.deepEqual(awards().slice(1),first);
 const decision=read(id).undoFoundation.decisions.at(-1);
 const undone=await send('undo',{command:'undo',decisionId:decision.id});assert.equal(undone.status,200,undone.body.error);
 assert.equal(read(id).state.pokemonRecords[0].trainerId,'p1');
 assert.deepEqual(awards(),first);
 assert.equal((await run('p2',{command:'accept',transactionId})).status,200);
 assert.deepEqual(awards().map(row=>row.modifierInstanceId),['trade-later','trade-first','trade-first']);
});

test('M15.2 Roulette Curse Bounty preserves the Gym limit through removal, reactivation, and Center correction',async()=>{
 const id='m152-curse-bounty',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const now='2026-12-06T12:00:00Z';
 seed(id,3,game=>{
  const {state}=game;
  state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  Object.assign(state.players[0],{balance:20000,nerfs:['Curse one','Curse two','Curse three']});
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
  effects.apply(game,{addModifierId:'curse-bounty',instanceId:'first-bounty'},now);
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const command=(command,extra={})=>send('pokemon-center',{command,playerId:'p0',...extra});
 const reservation=await send('action-destination-commits',{locationId:'pokemon-center',serviceId:'pokemon-center-visit',playerId:'p0',actionNumber:1});
 assert.equal(reservation.status,201,reservation.body.reason);
 assert.equal((await command('start')).status,200);
 const treat=()=>command('treat',{treatmentType:'curse',targetId:'player::0'});
 const awards=game=>game.state.moneyLedger.filter(row=>row.sourceLabel==='Curse Bounty'&&!row.undone);
 const correct=async()=>{
  const decision=read(id).undoFoundation.decisions.filter(row=>row.status==='available').at(-1);
  const r=await send('undo',{command:'undo',decisionId:decision.id});assert.equal(r.status,200,r.body.error);
 };
 assert.equal((await treat()).status,200);
 assert.equal(awards(read(id))[0].modifierInstanceId,'first-bounty');
 let game=read(id);
 const removal=effects.apply(game,{removeId:'first-bounty'},now);
 store.write(file,game);
 assert.equal((await treat()).status,200);
 assert.equal(awards(read(id)).length,1);
 await correct();
 game=read(id);
 const readded=effects.apply(game,{addModifierId:'curse-bounty',instanceId:'second-bounty'},now);
 store.write(file,game);
 assert.equal((await treat()).status,200);
 game=read(id);
 assert.deepEqual(awards(game).map(row=>row.modifierInstanceId),['first-bounty']);
 assert.deepEqual(game.modifierEffectLedger.instances.find(row=>row.id==='second-bounty').awardedPlayerIds,[]);
 await correct();
 game=read(id);
 effects.reverse(game,readded);effects.reverse(game,removal);store.write(file,game);
 await correct();
 assert.equal(awards(read(id)).length,0);
 assert.equal((await treat()).status,200);
 assert.deepEqual(awards(read(id)).map(row=>row.modifierInstanceId),['first-bounty']);
});

for(const [modifierId,route,locationId,serviceId] of [
 ['department-store-vip','department-store','department-store','department-store-primary'],
 ['ranger-mobilization','ranger','ranger-base','ranger-base-visit'],
 ['city-festival','department-store','department-store','department-store-primary']
])test('M15.2 Roulette '+modifierId+' saves visit benefits and requires service and visit corrections first',async()=>{
 const id='m152-'+modifierId,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const ranger=route==='ranger',festival=modifierId==='city-festival',instanceId='roulette-visit-benefit';
 const now='2026-12-06T12:00:00Z';
 const parameters=festival?{bonusIds:['department-store-vip','center-subsidy']}:{};
 const product=require('../shop-data').itemShopData.find(row=>!row.cannotPurchase&&row.price>=2000&&(!row.type||row.type==='ITEM'));
 seed(id,3,game=>{
  const {state}=game;
  state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.players[0].balance=20000;
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 const game=read(id),operation={addModifierId:modifierId,instanceId,parameters},patch=effects.apply(game,operation,now);
 store.write(file,game);
 let seq=0;
 const send=(endpoint,body)=>request(api+'/'+endpoint,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const command=(command,extra={})=>send(route,{command,playerId:'p0',...extra});
 const currentVisit=state=>ranger?state.actionServiceSessions[0]:state.departmentStoreVisits[0];
 const start=async()=>{
  const reserve=await send('action-destination-commits',{locationId,serviceId,playerId:'p0',actionNumber:1});
  assert.equal(reserve.status,201,reserve.body.reason);
  const opened=await command('start');assert.equal(opened.status,200,opened.body.error);
  return currentVisit(read(id).state);
 };
 const buy=async visit=>{
  const purchased=ranger?await command('permit',{mechanic:'tera'}):await command('buy',{selection:'items:'+product.id,visitId:visit.id});
  assert.equal(purchased.status,200,purchased.body.error);
  return read(id);
 };
 const undoLast=async()=>{
  const decision=read(id).undoFoundation.decisions.filter(row=>row.status==='available').at(-1);
  const corrected=await send('undo',{command:'undo',decisionId:decision.id});assert.equal(corrected.status,200,corrected.body.error);
 };
 const withBenefit=await start();
 assert.equal(withBenefit.modifierInstanceId,festival?instanceId+':department-store-vip':instanceId);
 if(ranger)assert.equal(withBenefit.battleReport.status,'available-at-preview');
 else {assert.equal(withBenefit.normalDiscountRate,0.4);assert.equal(withBenefit.normalSavingsCap,8000);}
 const spent=await buy(withBenefit);
 assert.equal(spent.state.players[0].balance,ranger?20000:20000-product.price+Math.round(product.price*0.4));
 if(ranger)assert.equal(currentVisit(spent.state).freeFieldServiceUsed,true);
 assert.throws(()=>effects.reverse(spent,patch),/Undo later Modifier or payment decisions/);
 await undoLast();
 assert.throws(()=>effects.reverse(read(id),patch),/Undo later visits/);
 await undoLast();
 const corrected=read(id);
 if(festival){
  const facilities=require('../modifier-facilities');
  assert.equal(facilities.centerRules(corrected.state).freeTreatmentLimit,2);
  const removed=effects.apply(corrected,{removeId:instanceId},now);
  assert.equal(facilities.centerRules(corrected.state).freeTreatmentLimit,1);
  assert.ok(corrected.state.modifierInstances.every(row=>row.status==='canceled'));
  effects.reverse(corrected,JSON.parse(JSON.stringify(removed)));
  assert.equal(facilities.centerRules(corrected.state).freeTreatmentLimit,2);
 }
 effects.reverse(corrected,patch);store.write(file,corrected);
 const ordinary=await start();
 assert.equal(ordinary.modifierInstanceId,'');
 if(ranger)assert.equal(ordinary.battleReport.status,'available-at-preview');
 else {
  assert.equal(ordinary.normalDiscountRate,0.25);assert.equal(ordinary.normalSavingsCap,5000);
  assert.deepEqual(ordinary.clearanceProducts,withBenefit.clearanceProducts);
 }
 assert.equal((await buy(ordinary)).state.players[0].balance,ranger?18000:20000-product.price+Math.round(product.price*0.25));
 if(festival){
  await undoLast();await undoLast();
  const replay=read(id);effects.apply(replay,operation,now);
  const savedIds=replay.state.modifierInstances.map(row=>row.id);
  replay.state.currentPhase='battle-results';replay.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
  store.write(file,replay);
  const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
  assert.ok(read(id).state.modifierInstances.every(row=>row.status==='expired'));
  const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
  assert.deepEqual(read(id).state.modifierInstances.map(row=>row.id),savedIds);
  assert.ok(read(id).state.modifierInstances.every(row=>row.status==='active'));
 }
});

test('M15.2 Roulette Center benefits preserve the saved visit terms and spent facility credits',async()=>{
 const id='m152-center-benefits',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const now='2026-12-06T12:00:00Z';
 seed(id,3,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  Object.assign(state.players[0],{balance:20000,pokemonCenterCredit:0,nerfs:['Curse one','Curse two','Curse three']});
  state.pokemonRecords=['one','two'].map(id=>({id,name:'Rotom-Wash',trainerId:'p0',status:'Released',rosterType:'Released',releasedSeries:'Kanto',releasedGym:2}));
  const gym=timing.actionGymState(state,{create:true});
  gym.turnOrderPlayerIds=['p0'];gym.playerVisits.p0=[{id:'prior-center',playerId:'p0',locationId:'pokemon-center',actionCost:1}];
  for(const modifierId of ['center-subsidy','rescue-week','city-pass','loyalty-program'])
   effects.apply(game,{addModifierId:modifierId,instanceId:modifierId},now);
 });
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const center=(command,extra={})=>send('pokemon-center',{command,playerId:'p0',...extra});
 const reserve=await send('action-destination-commits',{locationId:'pokemon-center',serviceId:'pokemon-center-visit',playerId:'p0',actionNumber:2});
 assert.equal(reserve.status,201,reserve.body.reason);
 assert.equal((await center('start')).status,200);
 assert.equal(read(id).state.pokemonCenterSessions[0].freeTreatmentLimit,2);
 const treat=()=>center('treat',{treatmentType:'curse',targetId:'player::0'});
 for(let index=0;index<2;index++)assert.equal((await treat()).status,200);
 assert.equal(read(id).state.moneyLedger.length,0);
 const first=await center('restore',{pokemonId:'one'});assert.equal(first.status,200,first.body.error);
 let game=read(id);
 const firstPayment=game.state.moneyLedger[0];
 assert.equal(firstPayment.amount,0);
 assert.deepEqual(firstPayment.facilityDiscount,{locationId:'pokemon-center',city:500,loyalty:1000});
 assert.deepEqual(firstPayment.gymModifierIds,['rescue-week','city-pass','loyalty-program']);
 effects.apply(game,{removeId:'rescue-week'},now);
 for(const modifierId of ['city-pass','loyalty-program']){
  effects.apply(game,{removeId:modifierId},now);
  effects.apply(game,{addModifierId:modifierId,instanceId:modifierId+'-replacement'},now);
 }
 store.write(file,game);
 const second=await center('restore',{pokemonId:'two'});assert.equal(second.status,200,second.body.error);
 assert.equal(read(id).state.moneyLedger[0].amount,-3000);
 const paid=await treat();assert.equal(paid.status,200,paid.body.error);
 game=read(id);
 assert.equal(game.state.moneyLedger[0].amount,-1000);
 assert.deepEqual(game.state.moneyLedger.at(-1),firstPayment);
 assert.equal(game.state.players[0].balance,16000);
});

test('M15.2 Roulette Casino Night issues credit at visit start and waits for visit correction',async()=>{
 const id='m152-casino-night',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 seed(id,3,game=>{
  const {state}=game;state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 const game=read(id),patch=effects.apply(game,{addModifierId:'casino-night',instanceId:'bonus-credit'},'2026-12-06T12:00:00Z');
 store.write(file,game);
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const visit=async()=>{
  const reserved=await send('action-destination-commits',{locationId:'gamecorner',serviceId:'gamecorner-visit',playerId:'p0',actionNumber:1});
  assert.equal(reserved.status,201,reserved.body.reason);
  const opened=await send('game-corner',{command:'start',playerId:'p0'});assert.equal(opened.status,200,opened.body.error);
  return read(id);
 };
 const bonus=await visit();
 assert.equal(bonus.state.actionServiceSessions[0].houseCredit,4000);
 assert.equal(bonus.state.actionServiceSessions[0].casinoNightId,'bonus-credit');
 assert.throws(()=>effects.reverse(bonus,patch),/Undo later visits/);
 const undo=await send('undo',{command:'undo',decisionId:bonus.undoFoundation.decisions.at(-1).id});
 assert.equal(undo.status,200,undo.body.error);
 const corrected=read(id);
 effects.reverse(corrected,patch);store.write(file,corrected);
 const normal=await visit();
 assert.equal(normal.state.actionServiceSessions[0].houseCredit,2000);
 assert.equal(normal.state.actionServiceSessions[0].casinoNightId,undefined);
});

for(const [modifierId,closedLocationIds] of [['maintenance-day',['gamecorner']],['power-outage',['gamecorner','ranger-base']]])
test('M15.2 Roulette '+modifierId+' closes future use and preserves the visit that produced it',async()=>{
 const id='m152-'+modifierId,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const now='2026-12-07T12:00:00Z',instanceId='roulette-closure';
 seed(id,3,game=>{
  const {state}=game;
  state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.players[0].balance=10000;
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 let seq=0;
 const send=(endpoint,body)=>request(api+'/'+endpoint,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const reserve=(locationId,actionNumber)=>send('action-destination-commits',{locationId,serviceId:locationId+'-visit',playerId:'p0',actionNumber});
 const start=endpoint=>send(endpoint,{command:'start',playerId:'p0'});
 const first=await reserve('gamecorner',1);assert.equal(first.status,201,first.body.reason);
 const corner=await start('game-corner');assert.equal(corner.status,200,corner.body.error);
 let game=read(id);
 const operation=timing.activeActionOperation(timing.actionGymState(game.state));
 effects.apply(game,{addModifierId:modifierId,instanceId,parameters:{closedLocationIds}},now);
 store.write(file,game);
 const unavailable=await send('game-corner',{command:'roulette-start',playerId:'p0'});
 assert.equal(unavailable.status,409);assert.match(unavailable.body.error,/closed this Gym/);
 assert.equal(read(id).state.actionServiceSessions[0].houseCredit,2000);
 const finished=await send('action-destination-commits/'+first.body.commit.id+'/complete',{operationId:operation.id});
 assert.equal(finished.status,200,finished.body.error);
 const earlier=structuredClone(timing.actionGymState(read(id).state).playerVisits.p0);
 assert.equal(earlier.length,1);assert.equal(earlier[0].actionCost,1);
 for(const location of closedLocationIds){
  const closed=await reserve(location,2);assert.equal(closed.status,409);assert.match(closed.body.reason,/closed this Gym/);
 }
 game=read(id);
 const open=effects.apply(game,{removeId:instanceId},now);store.write(file,game);
 const location=closedLocationIds.at(-1);
 const later=await reserve(location,2);assert.equal(later.status,201,later.body.reason);
 assert.throws(()=>effects.reverse(read(id),open),/Release the later reservation/);
 const reopened=await start(location==='ranger-base'?'ranger':'game-corner');assert.equal(reopened.status,200,reopened.body.error);
 game=read(id);
 assert.throws(()=>effects.reverse(game,open),/Undo later visits/);
 const decision=game.undoFoundation.decisions.at(-1);
 const corrected=await send('undo',{command:'undo',decisionId:decision.id});assert.equal(corrected.status,200,corrected.body.error);
 game=read(id);effects.reverse(game,open);store.write(file,game);
 assert.deepEqual(timing.actionGymState(game.state).playerVisits.p0,earlier);
 assert.deepEqual(game.state.modifierInstances.find(row=>row.id===instanceId).parameters.closedLocationIds,closedLocationIds);
 assert.equal((await reserve(location,2)).status,409);
});

for(const modifierId of ['extended-hours','public-transit'])test('M15.2 Roulette '+modifierId+' updates remaining Actions and preserves visits already spent',async()=>{
 const id='m152-actions-'+modifierId,gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const now='2026-12-07T12:00:00Z',instanceId='roulette-allowance';
 const priorVisits=['battle-tent','pokemon-center','ranger-base'].map((locationId,index)=>({
  id:'earlier-'+index,playerId:'p0',locationId,actionCost:1,status:'completed'
 }));
 seed(id,3,game=>{
  const {state}=game;
  state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.testingTools={ignoreTurnOrder:true};
  const gym=timing.actionGymState(state,{create:true});
  gym.turnOrderPlayerIds=['p0','p1'];gym.playerVisits.p0=priorVisits;
 });
 let seq=0;
 const send=(endpoint,body)=>request(api+'/'+endpoint,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const reserve=()=>send('action-destination-commits',{locationId:'gamecorner',serviceId:'gamecorner-visit',playerId:'p0',actionNumber:4});
 assert.equal((await reserve()).status,409);
 const game=read(id),patch=effects.apply(game,{addModifierId:modifierId,instanceId},now);
 const allowance=(game,playerId='p0')=>timing.actionAllowance(game.state,playerId);
 const used=game=>timing.actionUsed(timing.actionGymState(game.state),'p0',game.state);
 assert.equal(allowance(game),4);
 assert.equal(allowance(game,'p1'),modifierId==='extended-hours'?4:3);
 store.write(file,game);
 const reserved=await reserve();assert.equal(reserved.status,201,reserved.body.reason);
 assert.throws(()=>effects.reverse(read(id),patch),/Undo or release the Action/);
 const started=await send('game-corner',{command:'start',playerId:'p0'});assert.equal(started.status,200,started.body.error);
 const spent=read(id);
 assert.equal(used(spent),4);assert.equal(allowance(spent),4);
 assert.throws(()=>effects.reverse(spent,patch),/Undo or release the Action/);
 const removal=effects.apply(spent,{removeId:instanceId},now);
 assert.equal(allowance(spent),3);assert.equal(used(spent),4);
 assert.deepEqual(timing.actionGymState(spent.state).playerVisits.p0.slice(0,3),priorVisits);
 effects.reverse(spent,removal);store.write(file,spent);
 const decision=spent.undoFoundation.decisions.at(-1);
 const undone=await send('undo',{command:'undo',decisionId:decision.id});assert.equal(undone.status,200,undone.body.error);
 const corrected=read(id);
 effects.reverse(corrected,patch);store.write(file,corrected);
 assert.equal(allowance(corrected),3);assert.equal(used(corrected),3);
 assert.deepEqual(timing.actionGymState(corrected.state).playerVisits.p0,priorVisits);
 assert.equal((await reserve()).status,409);
});

test('M15.2 Roulette transit pricing applies to future Game Corner visits and reverses after visit correction',async()=>{
 const id='m152-visit-pricing',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const locationId='gamecorner',serviceId='gamecorner-visit',parameters={locationId};
 const earlier={id:'earlier-corner',playerId:'p0',locationId,actionCost:1,status:'completed'};
 seed(id,3,game=>{
  const {state}=game;
  state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.testingTools={ignoreTurnOrder:true};
  state.players[1].siteUserId='host';
  const gym=timing.actionGymState(state,{create:true});
  gym.turnOrderPlayerIds=['p0','p1'];gym.playerVisits.p0=[earlier];
 });
 const apply=operation=>{
  const current=read(id),patch=effects.apply(current,operation,'2026-12-06T12:00:00Z');
  store.write(file,current);
  return patch;
 };
 let seq=0;
 const send=(route,body)=>request(api+'/'+route,{requestId:id+'-'+(++seq),expectedVersion:read(id).version,...body});
 const visit=async(playerId,actionNumber)=>{
  const reserved=await send('action-destination-commits',{locationId,serviceId,playerId,actionNumber});
  assert.equal(reserved.status,201,reserved.body.error||reserved.body.reason);
  const started=await send('game-corner',{command:'start',playerId});
  assert.equal(started.status,200,started.body.error);
  return timing.actionGymState(read(id).state).playerVisits[playerId].at(-1);
 };
 const undoVisit=async()=>{
  const decision=read(id).undoFoundation.decisions.at(-1);
  const undone=await send('undo',{command:'undo',decisionId:decision.id});
  assert.equal(undone.status,200,undone.body.error);
 };
 const strike=apply({addModifierId:'transit-strike',instanceId:'strike',parameters});
 const charged=await visit('p0',2);
 assert.equal(charged.actionCost,2);assert.equal(charged.actionModifierId,'strike');
 assert.throws(()=>effects.reverse(read(id),strike),/Undo later visits/);
 await undoVisit();
 const express=apply({removeId:'strike',addModifierId:'express-service',instanceId:'express',parameters});
 const regular=await visit('p0',2);
 assert.equal(regular.actionCost,1);assert.equal(regular.actionModifierId,undefined);
 await undoVisit();
 const free=await visit('p1',1);
 assert.equal(free.actionCost,0);assert.equal(free.actionModifierId,'express');
 assert.deepEqual(timing.actionGymState(read(id).state).playerVisits.p0,[earlier]);
 assert.throws(()=>effects.reverse(read(id),express),/Undo later visits/);
 await undoVisit();
 const corrected=read(id);
 effects.reverse(corrected,express);
 assert.equal(corrected.state.modifierInstances.find(row=>row.id==='strike').status,'active');
 assert.deepEqual(timing.actionGymState(corrected.state).playerVisits.p0,[earlier]);
});

test('M15.1 Roulette pricing mutations reach ordinary Route purchases without repricing earlier charges',async()=>{
 const id='m151-route-pricing',gymKey='Kanto:G3',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 seed(id,3,game=>{
  const {state}=game;
  state.currentPhase='action';state.phaseState[gymKey]={currentPhase:'action'};
  state.players[0].balance=10000;
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['p0'];
 });
 await request(api+'/state',null,'host','GET');
 let game=read(id);
 const writeChange=operation=>{
  const current=read(id),patch=effects.apply(current,operation,'2026-12-06T12:00:00Z');
  store.write(file,current);
  return patch;
 };
 const buy=async(requestId,amount,modifierIds)=>{
  const response=await request(api+'/route-action',{command:'purchase-extra',playerId:'p0',requestId,expectedVersion:read(id).version});
  assert.equal(response.status,200,response.body.error);
  const row=read(id).state.moneyLedger[0];
  assert.equal(row.amount,amount);
  assert.deepEqual(row.gymModifierIds,modifierIds);
  return row;
 };
 writeChange({addModifierId:'cost-of-living',instanceId:'prices-up'});
 const first=await buy('buy-high',-3000,['prices-up']);
 const replaced=writeChange({removeId:'prices-up',addModifierId:'sale-week',instanceId:'prices-down'});
 const second=await buy('buy-low',-2000,['prices-down']);
 game=read(id);
 assert.throws(()=>effects.reverse(game,replaced),/Undo later Modifier or payment decisions/);
 const removed=writeChange({removeId:'prices-down'});
 const third=await buy('buy-base',-2500,[]);
 assert.deepEqual(read(id).state.moneyLedger,[third,second,first]);
 assert.equal(read(id).state.players[0].balance,2500);
 const lastPurchase=read(id);
 const undone=await request(api+'/undo',{command:'undo',decisionId:lastPurchase.undoFoundation.decisions.at(-1).id,
  requestId:'undo-base-purchase',expectedVersion:lastPurchase.version});
 assert.equal(undone.status,200,undone.body.error);
 game=read(id);
 effects.reverse(game,removed);
 assert.equal(game.state.modifierInstances.find(row=>row.id==='prices-down').status,'active');
 assert.deepEqual(game.state.moneyLedger.filter(row=>!row.undone),[second,first]);
});

for(const modifierId of ['free-exploration','open-season','route-rush','cost-of-living','sale-week'])test('Rule Echo applies '+modifierId+' to receiving Gym Route Actions and restores it on payout undo',async()=>{
 const id='echo-route-cost-'+modifierId,gymKey='Kanto:G5',base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  g.state.players[0].balance=10000;seedPreviousEcho(g,modifierId);
 });
 await request(base+'/state',null,'host','GET');await startEchoOpening(id,gymKey);
 let g=read(id);g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 const timing=require('../provisional-declaration-runtime');
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];store.write(file,g);
 const send=(command,requestId,extra={})=>request(base+'/route-action',{command,requestId,playerId:'p0',expectedVersion:read(id).version,...extra});
 if(modifierId==='route-rush'){
  for(const [i,routeNumber] of [1,2].entries()){
   const result=await send('explore','start-'+i,{routeNumber});assert.equal(result.status,200,result.body.error);
   assert.equal((await send('acquire','take-'+i,{actionId:result.body.outcome.actionId})).status,200);
   const state=read(id).state;assert.equal(timing.actionUsed(timing.actionGymState(state),'p0',state),i);
  }
 }else{
  for(const key of ['first','second']){
   const got=await send('purchase-extra',key);assert.equal(got.status,200,got.body.error);
  }
  const amounts=read(id).state.moneyLedger.map(row=>row.amount);
  const charges={'free-exploration':[-2500,0],'open-season':[-1500,-1500],'cost-of-living':[-3000,-3000],'sale-week':[-2000,-2000]};
  assert.deepEqual(amounts,charges[modifierId]);
  if(['cost-of-living','sale-week'].includes(modifierId)){
   const purchased=read(id),decisionId=purchased.undoFoundation.decisions.at(-1).id;
   const reversed=await request(base+'/undo',{command:'undo',decisionId,requestId:'undo-purchase',expectedVersion:purchased.version});
   assert.equal(reversed.status,200,reversed.body.error);
   assert.equal(read(id).state.players[0].balance,10000+amounts[1]);
   assert.equal((await send('purchase-extra','buy-again')).status,200);
   assert.equal(read(id).state.players[0].balance,purchased.state.players[0].balance);
  }
 }
 g=read(id);const before=g.state.players[0].balance;
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal((await undo(id)).status,200);const restored=read(id).state;
 assert.equal(restored.modifierInstances[0].status,'active');assert.equal(restored.players[0].balance,before);
});
for(const personal of [false,true])test('M15.2 Roulette temporary Route pools '+(personal?'retain a private Type Injection after removal':'hide regional visitors and preserve the caught visitor'),async()=>{
 const effects=require('../modifier-roulette-effects'),timing=require('../provisional-declaration-runtime');
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 const modifierId=personal?'type-injection':'cross-regional-migration',id='roulette-'+modifierId;
 const file=path.join(root,'games',id+'.json'),api='/api/games/'+id,gymKey='Kanto:G3';
 const draw={addModifierId:modifierId,instanceId:'source',routeSeed:'private-regional-seed'};
 const routes=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes;
 seed(id,3,g=>{
  g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};g.state.testingTools={freeMode:true};
  g.state.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:id,pokemonCatalog:catalog})}};
  g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
  timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0','p1'];
 });
 let serial=0;
 const send=(path,body,user='host')=>request(api+'/'+path,{playerId:'p0',requestId:'pool-'+(++serial),expectedVersion:read(id).version,...body},user);
 const view=user=>request(api+'/state',null,user,'GET');
 const choice={modifierId,gymKey,command:'choose',routeNumber:1,optionId:'Water'};
 await view('host');
 let game=read(id);
 let addition=effects.apply(game,draw,'first');store.write(file,game);
 let pool;
 if(personal){
  assert.equal((await send('gym-modifiers',choice,'guest')).status,403);
  const pick={...choice,requestId:'choose-water',expectedVersion:game.version};
  const granted=await send('gym-modifiers',pick);assert.equal(granted.status,200,granted.body.error);
  assert.equal((await send('gym-modifiers',pick)).body.duplicate,true);
  game=read(id);pool=game.state.personalRouteInjections['source:p0'].residents;
  assert.equal(pool.length,4);assert.throws(()=>effects.reverse(game,addition),/Type Injection choices/);
  assert.deepEqual((await view('guest')).body.state.personalRouteInjections,{});
  assert.equal((await send('gym-modifiers',{...choice,command:'undo-choice'})).status,200);
  game=read(id);effects.reverse(game,addition);effects.apply(game,draw,'again');store.write(file,game);
  assert.equal((await send('gym-modifiers',choice)).status,200);
  game=read(id);assert.deepEqual(game.state.personalRouteInjections['source:p0'].residents,pool);
  const removal=effects.apply(game,{removeId:'source'},'remove');
  const canceledOnly=structuredClone(game);
  const development=require('../modifier-development-commands');
  const earned=structuredClone(canceledOnly.state.personalRouteInjections);
  const settlement=development.settleAtPayout(canceledOnly,'payout');
  assert.deepEqual(canceledOnly.state.personalRouteInjections,{});
  development.reversePayout(canceledOnly,settlement.patch);
  assert.deepEqual(canceledOnly.state.personalRouteInjections,earned);
  store.write(file,game);
  assert.equal((await send('gym-modifiers',{...choice,command:'undo-choice'})).status,200);
  game=read(id);effects.reverse(game,removal);store.write(file,game);
  assert.equal((await send('gym-modifiers',choice)).status,200);
  game=read(id);assert.deepEqual(game.state.personalRouteInjections,earned);
  effects.apply(game,{removeId:'source'},'remove-again');
  effects.apply(game,{...draw,instanceId:'second'},'re-add');store.write(file,game);
  assert.equal((await send('gym-modifiers',choice)).status,409);
  assert.equal((await send('gym-modifiers',{...choice,playerId:'p1'},'guest')).status,200);
  game=read(id);
  assert.deepEqual(require('../modifier-route-injection').residents(game.state,'p0'),pool);
  assert.ok(!(await view('guest')).body.state.personalRouteInjections['source:p0']);
 }else{
  const visitors=g=>g.modifierEffectLedger.instances.find(r=>r.id==='source').routeAdditions.visitors;
  const before=structuredClone(visitors(game));
  const variance=require('../versions/next-action-phase/implementation/route-regional-variance');
  for(const pair of Object.values(before)){
   assert.equal(pair.length,2);
   assert.ok(pair.every(r=>!r.permanent&&variance.regionalVarianceClass('Kanto',r.regionalIdentity)==='other-region'));
  }
  effects.reverse(game,addition);addition=effects.apply(game,draw,'again');
  assert.deepEqual(visitors(game),before);pool=before[routes(game)[0].routeId];
  assert.ok(!JSON.stringify((await view('guest')).body).includes(draw.routeSeed));
 }
 // Disable the owned permanent residents to isolate the temporary pool.
 game.state.pokemonRecords=routes(game)[0].residents.map((r,i)=>({id:'owned-'+i,name:r.displayName,trainerId:'p0',status:'Active',rosterType:'Active'}));
 disableOwnedRouteDuplicates(game,'p0',routes(game)[0].residents);
 store.write(file,game);
 const entered=await send('route-action',{command:'explore',routeNumber:1});assert.equal(entered.status,200,entered.body.error);
 game=read(id);
 const opportunity=routes(game)[0].pendingEncounterOpportunities.at(-1);
 assert.deepEqual(opportunity.temporaryResidents.map(r=>r.speciesId),pool.map(r=>r.speciesId));
 assert.deepEqual(routes((await view('guest')).body)[0].pendingEncounterOpportunities.at(-1).temporaryResidents,[]);
 if(!personal){
  assert.deepEqual(routes((await view('host')).body)[0].pendingEncounterOpportunities.at(-1).temporaryResidents,[]);
  assert.throws(()=>effects.reverse(game,addition),/Route decisions/);
  const removal=effects.apply(game,{removeId:'source',addModifierId:'type-injection',instanceId:'replacement'},'changed');
  assert.deepEqual(require('../modifier-route-acquisition').regionalVisitors(game,opportunity.routeId),[]);
  assert.deepEqual(routes(game)[0].pendingEncounterOpportunities.at(-1).temporaryResidents,opportunity.temporaryResidents);
  effects.reverse(game,removal);store.write(file,game);
 }
 const caught=await send('route-action',{command:'acquire',actionId:entered.body.outcome.actionId});
 assert.equal(caught.status,200,caught.body.error);
 game=read(id);const pokemonId=caught.body.outcome.pokemonRecordId;
 const name=game.state.pokemonRecords.find(r=>r.id===pokemonId).name;
 assert.ok(pool.some(r=>r.displayName===name));
 const assignments=structuredClone(game.state.personalRouteInjections||{});
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual(read(id).state.personalRouteInjections||{},{});
 assert.equal(read(id).state.modifierInstances.find(r=>r.id===(personal?'second':'source')).status,'expired');
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.personalRouteInjections||{},assignments);
 assert.equal(read(id).state.pokemonRecords.find(r=>r.id===pokemonId).name,name);
});

for(const modifierId of ['new-arrivals','migration-shift'])test('M15.2 Roulette '+modifierId+' replays its private population and supplies a permanent catch',async()=>{
 const effects=require('../modifier-roulette-effects'),engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 const id='roulette-route-'+modifierId,file=path.join(root,'games',id+'.json'),api='/api/games/'+id,gymKey='Kanto:G3';
 const population=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes;
 seed(id,3,g=>{
  g.state.testingTools={freeMode:true};g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
  g.state.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:id,pokemonCatalog:catalog})}};
  for(const route of population(g)){
   route.publicDiscoveryResidentIds=[route.residents[0].residentId];
   route.privateKnowledgeByPlayerId={p0:[route.residents[1].residentId]};
  }
  require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
  effects.apply(g,{addModifierId:'sale-week',instanceId:'sale'},'now');
 });
 await request(api+'/state',null,'host','GET');
 let game=read(id);
 const original=structuredClone(population(game));
 const draw={removeId:'sale',addModifierId:modifierId,instanceId:'population',routeSeed:'private-population-seed'};
 const patch=effects.apply(game,draw,'now');
 const changed=structuredClone(population(game));
 const arrival=modifierId==='new-arrivals';
 for(const [i,route] of changed.entries()){
  const previous=original[i].residents;
  if(arrival){
   assert.deepEqual(route.residents.slice(0,-1),previous);
   assert.equal(route.residents.at(-1).source.sourceEffectId,'population');
  }else{
   assert.deepEqual(route.residents.slice(0,2),previous.slice(0,2));
   assert.equal(route.residents.filter((row,j)=>row.speciesId!==previous[j].speciesId).length,Math.round((previous.length-2)*0.7));
  }
 }
 const target=arrival?changed[0].residents.at(-1):changed[0].residents.find((row,i)=>row.speciesId!==original[0].residents[i].speciesId);
 store.write(file,game);
 const view=await request(api+'/state',null,'host','GET');assert.equal(view.status,200);
 assert.equal(population(view.body)[0].residents.find(row=>row.residentId===target.residentId).speciesId,undefined);
 assert.ok(!JSON.stringify(view.body).includes(draw.routeSeed));
 game=read(id);effects.reverse(game,JSON.parse(JSON.stringify(patch)));
 assert.deepEqual(population(game),original);
 assert.equal(game.state.modifierInstances.find(row=>row.id==='sale').status,'active');
 const replay=effects.apply(game,draw,'later');
 assert.deepEqual(population(game),changed);
 assert.equal(game.state.modifierInstances.find(row=>row.id==='population').status,'resolved');
 assert.throws(()=>effects.apply(game,{removeId:'population'},'later'),/removal lifecycle/);
 // Leave only the changed resident eligible for this Trainer's actual Route encounter.
 game.state.pokemonRecords=changed[0].residents.filter(row=>row.residentId!==target.residentId)
  .map((row,i)=>({id:'owned-'+i,name:row.displayName,currentSpecies:row.displayName,trainerId:'p0',status:'Active',rosterType:'Active'}));
 disableOwnedRouteDuplicates(game,'p0',changed[0].residents.filter(row=>row.residentId!==target.residentId));
 store.write(file,game);
 const route=(command,extra)=>request(api+'/route-action',{command,playerId:'p0',requestId:command,expectedVersion:read(id).version,...extra});
 const explored=await route('explore',{routeNumber:1});assert.equal(explored.status,200,explored.body.error);
 const acquire=await route('acquire',{actionId:explored.body.outcome.actionId});assert.equal(acquire.status,200,acquire.body.error);
 game=read(id);
 assert.equal(population(game)[0].encounterResults.at(-1).revisions[0].residentId,target.residentId);
 const unchanged=structuredClone(game);
 assert.throws(()=>effects.reverse(game,replay),/discoveries|knowledge changed/);
 assert.deepEqual(game,unchanged);
 game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,game);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual(population(read(id)).map(r=>r.residents),changed.map(r=>r.residents));
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(population(read(id)).map(r=>r.residents),changed.map(r=>r.residents));
 assert.equal(read(id).state.pokemonRecords.find(row=>row.id===acquire.body.outcome.pokemonRecordId).name,target.displayName);
});

for(const carried of [false,true])test((carried?'Rule Echo':'M7.4')+' New Arrivals, visitors and Open Season flow through Route Actions and payout',async()=>{
 const gym=carried?5:3,id='modifier-route-additions-'+gym,gymKey='Kanto:G'+gym,base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const variance=require('../versions/next-action-phase/implementation/route-regional-variance');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 const original=seed(id,gym,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
  g.state.players[0].balance=5000;
  g.state.v2={routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'m74-routes',pokemonCatalog:catalog})}};
 });
 let seq=0;
 const mod=(modifierId,command='apply')=>request(base+'/gym-modifiers',{command,modifierId,gymKey,requestId:'m74-'+(++seq),expectedVersion:read(id).version});
 const population=save=>save.state.v2.routeEncounterBySeriesId.Kanto.routes;
 assert.equal((await mod('new-arrivals')).status,200);
 const arrived=population(read(id));
 for(const [i,route] of arrived.entries()){
  assert.equal(route.residents.length,population(original)[i].residents.length+1);
  assert.deepEqual(route.residents.slice(0,-1),population(original)[i].residents);
  assert.equal(route.residents.at(-1).generationProvenance.regionalVariance.rulesId,engine.REGIONAL_VARIANCE_RULES.id);
 }
 assert.equal((await mod('new-arrivals','undo')).status,200);
 assert.deepEqual(population(read(id)),population(original));
 assert.equal((await mod('new-arrivals')).status,200);
 assert.deepEqual(population(read(id)),arrived);
 let originalVisitors;
 if(carried){
  const g=read(id);seedPreviousEcho(g,'cross-regional-migration');
  const prior={id:'original',modifierId:'cross-regional-migration',gymKey:'Kanto:G4',status:'expired'};
  prior.routeAdditions=require('../modifier-route-acquisition').routeAdditions(g.state,prior,{seed:'prior-visitors'});
  originalVisitors=prior.routeAdditions.visitors;g.modifierEffectLedger.instances.push(prior);
  const conflict=structuredClone(g),route=population(conflict)[0];
  route.residents.push(structuredClone(originalVisitors[route.routeId][0]));
  const result=require('../opening-flow-commands').execute(conflict,'host',{profile:'weighted',command:'start',gymKey,requestId:'conflict',expectedVersion:g.version},{now:'2026-12-01T00:00:00Z'});
  assert.ok(result.ok,result.reason);assert.ok(!result.game.openingFlowLedger.generation.instances.some(row=>row.modifierId==='cross-regional-migration'));
  store.write(file,g);
 }
 const visitStage=carried?await request(base+'/opening-flow',{profile:'weighted',command:'start',gymKey,requestId:'carry',expectedVersion:read(id).version}):await mod('cross-regional-migration');assert.equal(visitStage.status,200,visitStage.body.error);
 assert.ok(!JSON.stringify(visitStage.body).includes('"visitors":'));
 const visitors=save=>save.modifierEffectLedger.instances.find(row=>row.modifierId==='cross-regional-migration'&&row.gymKey===gymKey).routeAdditions.visitors;
 const rolled=visitors(read(id));
 for(const route of arrived){
  const pair=rolled[route.routeId];
  assert.equal(pair.length,2);
  if(carried){
    assert.deepEqual(pair.map(r=>r.speciesId),originalVisitors[route.routeId].map(r=>r.speciesId));
    assert.ok(pair.every(r=>r.source.sourceEffectId==='original:echo:'+gymKey));
  }
  assert.equal(new Set([...route.residents,...pair].map(row=>row.speciesId)).size,route.residents.length+2);
  assert.ok(pair.every(row=>!row.permanent&&variance.regionalVarianceClass('Kanto',row.regionalIdentity)==='other-region'));
 }
 if(!carried){
 assert.equal((await mod('cross-regional-migration','undo')).status,200);
 assert.equal((await mod('cross-regional-migration')).status,200);
 assert.deepEqual(visitors(read(id)),rolled);
 }
 assert.equal((await mod('open-season')).status,200);
 assert.equal((await mod('free-exploration')).status,200);
 let g=read(id);
 if(carried){g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';}
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 // Only visitors remain enabled on Route 1.
 g.state.pokemonRecords=arrived[0].residents.map((row,i)=>({id:'owned-'+i,name:row.displayName,currentSpecies:row.displayName,trainerId:'p0',status:'Active',rosterType:'Active'}));
 disableOwnedRouteDuplicates(g,'p0',arrived[0].residents);
 require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 store.write(file,g);
 const routeCommand=(command,extra={})=>request(base+'/route-action',{command,playerId:'p0',requestId:'route-'+(++seq),expectedVersion:read(id).version,...extra});
 assert.equal((await routeCommand('purchase-extra')).status,200);
 const beforePaid=read(id),paid=await routeCommand('purchase-extra');
 assert.equal(paid.status,200,paid.body.error);
 g=read(id);
 assert.deepEqual(g.state.moneyLedger.map(row=>row.amount),[-1500,0]);
 const d=g.undoFoundation.decisions.at(-1);
 const reversed=await request(base+'/undo',{command:'undo',decisionId:d.id,requestId:'undo-paid',expectedVersion:g.version});
 assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.players[0].balance,beforePaid.state.players[0].balance);
 const encounter=await routeCommand('explore',{routeNumber:1});
 assert.equal(encounter.status,200,encounter.body.error);
 const route=population(read(id))[0],op=route.pendingEncounterOpportunities.at(-1);
 assert.deepEqual(op.temporaryResidents,rolled[route.routeId]);
 assert.ok(rolled[route.routeId].some(row=>row.residentId===route.encounterResults.at(-1).revisions[0].residentId));
 const view=await request(base+'/state',null,'host','GET');
 assert.deepEqual(population(view.body)[0].pendingEncounterOpportunities.at(-1).temporaryResidents,[]);
 const acquired=await routeCommand('acquire',{actionId:encounter.body.outcome.actionId});
 assert.equal(acquired.status,200,acquired.body.error);
 assert.ok(acquired.body.outcome.pokemonRecordId);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(file,g);
 assert.equal((await pay(id)).status,200);
 g=read(id);
 assert.equal(require('../modifier-action-rules').extraEncounterBase(g.state).amount,2500);
 assert.equal(g.state.modifierInstances.find(row=>row.modifierId==='cross-regional-migration').status,'expired');
 assert.equal(g.state.pokemonRecords.find(row=>row.id===acquired.body.outcome.pokemonRecordId)?.status,'Active');
 assert.deepEqual(population(g).map(route=>route.residents),arrived.map(route=>route.residents));
 assert.equal((await undo(id)).status,200);assert.deepEqual(visitors(read(id)),rolled);
 assert.equal(require('../modifier-action-rules').extraEncounterBase(read(id).state).amount,1500);
});

test('M7.1 Migration Shift changes only hidden permanent residents, preserves knowledge and replays its saved migration',async()=>{
 const id='migration-shift-http',gymKey='Kanto:G3',api='/api/games/'+id+'/gym-modifiers';
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
 const original=seed(id,3,g=>{
  const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};s.testingTools={freeMode:true};
  const routes=engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'m71-fixture',pokemonCatalog:catalog});
  s.v2={routeEncounterBySeriesId:{Kanto:routes}};
  for(const route of routes.routes){
   route.publicDiscoveryResidentIds=[route.residents[0].residentId];
   route.privateKnowledgeByPlayerId={p0:[route.residents[1].residentId]};
  }
 });
 const move=(command,requestId)=>request(api,{command,modifierId:'migration-shift',gymKey,requestId,expectedVersion:read(id).version});
 const result=await move('apply','migration');assert.equal(result.status,200,result.body.error);
 const changed=read(id).state.v2.routeEncounterBySeriesId.Kanto;
 assert.ok(!JSON.stringify(result.body).includes('"replaced":'));
 for(const [index,route] of changed.routes.entries()){
  const before=original.state.v2.routeEncounterBySeriesId.Kanto.routes[index];
  assert.deepEqual(route.residents.slice(0,2),before.residents.slice(0,2));
  assert.equal(route.residents.filter((r,i)=>r.speciesId!==before.residents[i].speciesId).length,Math.round((before.residents.length-2)*.7));
  assert.equal(new Set(route.residents.map(r=>r.speciesId)).size,route.residents.length);
  assert.deepEqual(route.premiumResidentIds,before.premiumResidentIds);
 }
 assert.equal((await move('apply','migration')).body.duplicate,true);
 assert.equal((await move('undo','reverse-migration')).status,200);
 assert.deepEqual(read(id).state.v2.routeEncounterBySeriesId.Kanto.routes,original.state.v2.routeEncounterBySeriesId.Kanto.routes);
 assert.equal((await move('apply','replay-migration')).status,200);
 assert.deepEqual(read(id).state.v2.routeEncounterBySeriesId.Kanto.routes,changed.routes);
 const g=read(id),altered=structuredClone(g);
 altered.state.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds.push(changed.routes[0].residents[2].residentId);
 assert.match(require('../modifier-facility-commands').execute(altered,'host',{command:'undo',modifierId:'migration-shift',gymKey,requestId:'dependent-undo',expectedVersion:g.version}).reason,/knowledge changed/);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(path.join(root,'games',id+'.json'),g);
 assert.equal((await pay(id)).status,200);
 assert.deepEqual(read(id).state.v2.routeEncounterBySeriesId.Kanto.routes,changed.routes);
});

for(const mode of ['named','echo','roulette'])test(mode+' Loaner choices share five natural-tier offers, remain private and expire through Battle Payout',async()=>{
 const carried=mode==='echo',roulette=mode==='roulette';
 const gym=carried?5:3,id='loaner-program-http-'+mode,gymKey='Kanto:G'+gym,base='/api/games/'+id;
 const effects=require('../modifier-roulette-effects'),now='2026-12-07T12:00:00Z',instanceId='roulette-loaner';
 let patch;
 seed(id,gym,g=>{
  if(carried){
   seedPreviousEcho(g,'loaner-program');
   const prior={...g.state,gym:gym-1,modifierInstances:[{modifierId:'power-creep',status:'active',gymKey:'Kanto:G4'}]};
   const pool=require('../modifier-route-acquisition').loanerPool(prior,()=>0);
   g.modifierEffectLedger={instances:[{id:'original',modifierId:'loaner-program',gymKey:'Kanto:G4',status:'expired',parameters:{pool}}],receipts:[],events:[]};
  }
  g.members.push({userId:'guest',role:'player',playerId:'p1'});
  g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  if(roulette){
   g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
   const loanerPool=require('../modifier-route-acquisition').loanerPool(g.state,()=>0);
   patch=effects.apply(g,{addModifierId:'loaner-program',instanceId,loanerPool},now);
   const removed=effects.apply(g,{removeId:instanceId},now);
   assert.equal(g.state.modifierInstances[0].status,'canceled');
   effects.reverse(g,JSON.parse(JSON.stringify(removed)));
   assert.deepEqual(g.state.modifierInstances[0].parameters.pool,loanerPool);
  }
 });
 const send=(command,requestId,extra={},user='host')=>request(base+'/gym-modifiers',{command,modifierId:'loaner-program',gymKey,requestId,expectedVersion:read(id).version,...extra},user);
 if(carried){
  const previous=read(id),pool=previous.modifierEffectLedger.instances[0].parameters.pool;
  const blocked=structuredClone(previous);
  blocked.state.pokemonTierOverrides={[require('../pokemon-identity').getPokemonIndexKey(pool[0].name)]:{balanceTier:'Ultra'}};
  const opening=require('../opening-flow-commands').execute(blocked,'host',{profile:'weighted',command:'start',gymKey,requestId:'blocked',expectedVersion:blocked.version},{now:'2026-12-01T00:00:00Z'});
  assert.ok(opening.ok,opening.reason);assert.equal(opening.game.openingFlowLedger.generation.startingLoad,0);
  await startEchoOpening(id,gymKey);
  assert.deepEqual(read(id).state.modifierInstances[0].parameters.pool,pool);
 }else if(!roulette){
  const staged=await send('apply','loaners');assert.equal(staged.status,200,staged.body.error);
 }
 const pool=read(id).state.modifierInstances[0].parameters.pool;
 assert.equal(new Set(pool.map(row=>row.name)).size,5);
 assert.ok(pool.every(row=>row.tier===require('../team-form-rules').naturalTier(gym)));
 assert.equal((await send('choose','impersonate',{playerId:'p1',optionId:pool[0].id})).status,403);
 assert.equal((await send('choose','forged',{playerId:'p0',optionId:'made-up'})).status,409);
 const ownerPick={playerId:'p0',optionId:pool[0].id},guestPick={playerId:'p1',optionId:pool[0].id};
 assert.equal((await send('choose','owner-pick',ownerPick)).status,200);
 assert.equal((await send('choose','owner-pick',ownerPick)).body.duplicate,true);
 assert.equal((await send('choose','guest-pick',guestPick,'guest')).status,200);
 const get=(user)=>request(base+'/state',null,user,'GET');
 assert.deepEqual(Object.values((await get('guest')).body.state.loanerAssignments).map(row=>row.playerId),['p1']);
 let g=read(id),team=require('../team-rule-context');
 assert.equal(team.battleRoster(g.state,'p0')[0].name,team.battleRoster(g.state,'p1')[0].name);
 assert.equal(g.state.pokemonRecords.length,0);
 const forged=structuredClone(g.state);
 Object.values(forged.loanerAssignments)[0].pokemon.effectBuffs.push({type:'levelBonus',amount:999});
 assert.match(require('../modifier-resource-grant-commands').snapshotConflict(g,forged),/Loaners require server commands/);
 const locked=structuredClone(g);
 locked.state.phaseState[gymKey]={currentPhase:'battle',battlePhase:{substep:'rivalBattles'}};
 assert.match(require('../modifier-facility-commands').execute(locked,'host',{command:'undo-choice',modifierId:'loaner-program',
  gymKey,playerId:'p0',requestId:'late-undo',expectedVersion:locked.version}).reason,/locks their team/);
 assert.equal((await send('undo','blocked-undo')).status,409);
 if(roulette){
  assert.throws(()=>effects.apply(g,{removeId:instanceId},now),/Undo Trainer Loaner choices/);
  assert.throws(()=>effects.reverse(g,JSON.parse(JSON.stringify(patch))),/Undo Trainer Loaner choices/);
  assert.equal(effects.preflight(g,now).targets.find(row=>row.instanceId===instanceId).reason,'dependent_loaner_choice');
 }
 assert.equal((await send('undo-choice','reverse-pick',{playerId:'p0'})).status,200);
 assert.equal(team.battleRoster(read(id).state,'p0').length,0);
 g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(path.join(root,'games',id+'.json'),g);
 assert.equal((await pay(id)).status,200);
 assert.deepEqual(read(id).state.loanerAssignments,{});
 assert.equal((await undo(id)).status,200);
 assert.equal(team.battleRoster(read(id).state,'p1').length,1);
});

test('All In completed-Gym timer persists through payment, retry and exact correction',async()=>{
 const initial=seed('all-in-payment',3,g=>{
  g.state.gymResults=[{id:'prior',series:'Kanto',gym:2,finalizedAt:'earlier'}];
  g.state.lingeringStatuses=[{id:'all',type:'arena-trap',status:'active',series:'Kanto',gym:1,sourceType:'victory-road',payload:{allIn:true,coveredGyms:2,completedGymKeys:['Kanto:G2']}}];
 });
 assert.equal((await pay('all-in-payment')).status,200);let g=read('all-in-payment');
 assert.equal(g.state.lingeringStatuses[0].status,'expired');
 assert.deepEqual(g.state.lingeringStatuses[0].payload.completedGymKeys,['Kanto:G2','Kanto:G3']);
 assert.equal((await pay('all-in-payment')).body.duplicate,true);
 assert.equal((await undo('all-in-payment')).status,200);g=read('all-in-payment');
 assert.deepEqual(g.state.lingeringStatuses,initial.state.lingeringStatuses);
 assert.equal((await undo('all-in-payment')).body.duplicate,true);
});

test('Risk challenges settle in authoritative payment and correction refunds exactly once',async()=>{
 const tax=require('../perk-tax-collector');
 const initial=seed('risk-challenges',2,g=>{
  g.state.players[1].perks=['Tax Collector'];tax.open(g.state);
  tax.current(g.state).marks.push({id:'contract-mark',playerId:'p1',targetId:'p0',status:'active'});
  g.state.lingeringStatuses=['bounty-hunter','ironman-contract'].map(type=>({id:type,type,status:'active',sourceType:'victory-road',sourceEffectId:type,targetPlayerId:'p0',series:'Kanto',gym:1,payload:{rivalPlayerId:'p1'}}));
  g.state.pokemonRecords=[0,1,2].map(i=>({id:'iron'+i,trainerId:'p0',effectBuffs:[]}));
  g.state.battleTeams={'Kanto:G2':{p0:{locked:true,lockedSlots:g.state.pokemonRecords.map(p=>({pokemonRecordId:p.id}))}}};
 });
 assert.equal((await pay('risk-challenges')).status,200);let g=read('risk-challenges');
 assert.equal(g.state.players[0].balance,14250);assert.equal(g.state.players[0].badgePoints,4);assert.ok(g.state.pokemonRecords.every(p=>p.effectBuffs.length===1));
 assert.deepEqual(tax.current(g.state).charges.map(c=>[c.effectName,c.status]),[['Ironman Contract','paid']]);
 assert.equal((await pay('risk-challenges')).body.duplicate,true);
 const correction=await undo('risk-challenges');assert.equal(correction.status,200,JSON.stringify(correction.body));g=read('risk-challenges');
 assert.deepEqual(tax.current(g.state),tax.current(initial.state));
 assert.equal(g.state.players[1].balance,initial.state.players[1].balance);
 assert.equal(g.state.players[0].balance,initial.state.players[0].balance);assert.equal(g.state.players[0].badgePoints,2);
 assert.deepEqual(g.state.pokemonRecords,initial.state.pokemonRecords);assert.deepEqual(g.state.lingeringStatuses,initial.state.lingeringStatuses);
 assert.equal((await undo('risk-challenges')).body.duplicate,true);
});
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;for(const id of ['host','guest'])cookies[id]=(await request('/api/users/login',{loginId:id,password:'password'},'')).cookie.split(';')[0];});
test.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});});
test('payment auth, stale version, incomplete battles and pending inputs reject atomically',async()=>{
  seed('auth');assert.equal((await pay('auth',{},'')).status,401);assert.equal((await pay('auth',{},'guest')).status,403);assert.equal((await pay('auth',{expectedVersion:0})).status,409);
  for(const [id,change] of [['missing',g=>g.state.battleRecords.pop()],['pending',g=>g.state.interactionEvents.push({id:'open',status:'open'})],['input',g=>g.state.postPayoutProcedures=[{timing:'payout-input',status:'pending'}]],['money',g=>g.state.players[4].balance=Number.MAX_SAFE_INTEGER]]) {
    const before=seed(id,1,change);assert.equal((await pay(id)).status,409);assert.deepEqual(read(id),before);
  }
});
function configurePurge(g,missing=false){
    const gymKey='Kanto:G3';
    const engine=require('../event-pressure-engine');
    const now='2026-12-01T19:00:00Z';
    const options={gameId:g.id,series:'Kanto',gym:3,now,random:()=>0};
    const eligibility=Object.fromEntries(engine.catalog.entries.filter(row=>row.id!=='the-purge').map(row=>
      [row.id,{status:'ineligible',reason:'isolated test'}]));
    g.gymEventEngine=engine.evaluate(engine.begin(undefined,options),{gymKey,now,random:options.random,eligibility});
    configureBattleParties(g,missing);
}
function configureBattleParties(g,missing=false){
    const gymKey='Kanto:G3';
    const participants=g.state.players.map((p,i)=>({playerId:p.id,pokemonIds:['brought'+i]}));
    g.battlePreparationReceipts=[{requestId:'preview',gymId:gymKey,broughtPokemonByPlayer:participants}];
    g.state.players.forEach((p,i)=>{p.pokemonIds=['brought'+i];});
    g.state.pokemonRecords=participants.slice(1,missing?4:5).map(p=>({
      id:p.pokemonIds[0],trainerId:p.playerId,status:'Active',rosterType:'Active',
      effectBuffs:[{type:'substitute'}]
    }));
    g.state.pokemonRecords.push({id:'bench',trainerId:'p1',status:'Active',rosterType:'Active'});
    g.state.actionServiceSessions=[{id:'ranger',locationId:'ranger-base',series:'Kanto',gym:3,
      rental:{pokemon:{id:'brought0',status:'Active'}}}];
    for(const battle of g.state.battleRecords)for(const side of [1,2]){
      const player=participants.find(p=>p.playerId===battle[`player${side}Id`]);
      battle[`player${side}Pokemon`]=player.pokemonIds.map(pokemonId=>({pokemonId}));
    }
}
test('older paid Victory Road saves keep their original base rolls and only outstanding Trainers choose Gates',async()=>{
  const id='legacy-gate-choice',gymKey='Kanto:G1',api='/api/games/'+id+'/victory-road';
  seed(id,1,g=>g.state.players.forEach(p=>p.siteUserId='host'));
  assert.equal((await pay(id)).status,200);
  const g=read(id),result=g.state.gymResults[0],runtime=require('../victory-road-runtime');
  g.state.phaseState[gymKey].flowState='victoryRoad';
  const start=require('../victory-road-ledger').start(g,{command:'start',requestId:'original',playerId:'p0',expectedVersion:g.version},{now:'original',random:()=>0});
  assert.ok(start.ok,start.reason);
  g.victoryRoad=start.ledger;
  delete g.victoryRoad.entitlements;
  g.gymEventEngine={procedures:[{id:'choice',eventId:'victory-road-choice',series:'Kanto',gym:1,timing:'victory-road',status:'scheduled'}],evaluations:[]};
  store.write(path.join(root,'games',id+'.json'),g);
  const send=(command,playerId,requestId)=>request(api,{command,playerId,requestId,expectedVersion:read(id).version,
    gateId:runtime.gatePool(runtime.qualification(g.state,playerId).placement)[0].id});
  assert.equal((await send('choose-event-gate','p0','retroactive')).status,409);
  for(const p of g.state.players.slice(1)){
    const response=await send('choose-event-gate',p.id,p.id);
    assert.equal(response.status,200,response.body.error);
  }
  const saved=read(id);
  assert.equal(saved.gymEventEngine.procedures[0].status,'completed');
  assert.deepEqual(saved.victoryRoad.rolls,[start.roll]);
  assert.equal((await send('restart-event-gates','p1','restart')).status,200);
  assert.deepEqual(read(id).state.victoryRoadChoice.participants,['p1','p2','p3','p4']);
  assert.deepEqual(read(id).victoryRoad.rolls,[start.roll]);
  // A fully played older Gym can reach Shopping without a new decision to save the projection.
  g.victoryRoad.rolls=g.state.players.map(p=>({...start.roll,id:'victory-road:'+result.id+':'+p.id+':base',
    playerId:p.id,stage:'completed',rewardStatus:'completed',shinyStatus:'not-earned'}));
  const boundary=require('../post-payout-boundary');
  assert.match(boundary.shopReason(g),/Momentum Wheel/);
  for(const reward of result.momentumRewards)if(reward.kind==='momentum-wheel')reward.status='completed';
  assert.equal(boundary.shopReason(g),'');
  g.victoryRoad.rolls[0].stage='started';
  assert.match(boundary.shopReason(g),/base Victory Road reward/);
});
test('mixed Gym opening, payout and Victory Road Events preserve their draws through phase-specific restarts',async t=>{
  const id='mixed-correction',gymKey='Kanto:G3';
  seed(id,3,g=>{
    configureBattleParties(g);
    g.state.players.forEach(p=>p.siteUserId='host');
    g.state.currentPhase='start';
    g.state.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
    g.state.testingTools={freeMode:true};
    g.state.gymResults=[{id:'prior',series:'Kanto',gym:2,finalizedAt:'earlier',
      placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
  });
  let seq=0;
  const auction=(command,extra={})=>request('/api/games/'+id+'/pokemon-auction',{
    command,gymKey,requestId:'auction-'+(++seq),expectedVersion:read(id).version,...extra});
  const ok=async promise=>{const r=await promise;assert.equal(r.status,200,r.body.error);};
  const opening=(command,extra={})=>request('/api/games/'+id+'/opening-flow',{
    command,gymKey,requestId:'opening-'+(++seq),expectedVersion:read(id).version,...extra});
  await ok(opening('start',{profile:'forecasts'}));
  for(const stage of ['gym-start','modifiers','events']){
    await ok(opening('advance'));
    assert.equal(read(id).openingFlowLedger.stage,stage);
  }
  // A high-draw rehearsal supplies the actual eligible order. Override only RNG for the HTTP evaluation.
  const game=read(id),engine=require('../event-pressure-engine'),random=()=>0.999999;
  const begun=engine.begin(undefined,{gameId:id,series:'Kanto',gym:3,now:'fixture',random});
  const dry=engine.evaluate(begun,{gymKey,now:'fixture',random,eligibility:require('../event-roster').eligibility(game),
    rules:game.openingFlowLedger.generation.context.eventRules});
  const selected=['great-reset','the-purge','pokemon-auction','victory-road-choice'];
  const draws=dry.evaluations[0].draws.flatMap(draw=>
    selected.some(event=>draw.label==='trigger:'+event)?[0,0,0]:[draw.value]);
  draws.push(0); // Great Reset category.
  const rng=t.mock.method(require('../event-engine-commands'),'random',()=>draws.shift());
  await ok(opening('advance'));
  rng.mock.restore();
  assert.equal(draws.length,0);
  const evaluation=read(id).gymEventEngine.evaluations[0];
  const reset=read(id).gymEventEngine.procedures.find(row=>row.eventId==='great-reset');
  await ok(opening('advance'));
  await ok(opening('reset-restart'));
  await ok(opening('advance'));
  const rows=read(id).gymEventEngine.procedures;
  assert.equal(rows.find(row=>row.id===reset.id).resetCategory,reset.resetCategory);
  assert.equal(rows.find(row=>row.id===reset.id).status,'completed');
  assert.deepEqual(rows.filter(row=>row.id!==reset.id).map(row=>row.status),['scheduled','scheduled','scheduled']);
  await ok(opening('advance'));
  for(const playerId of read(id).openingFlowLedger.order)await ok(opening('pass',{playerId}));
  assert.equal(read(id).state.currentPhase,'action');
  assert.equal((await auction('auction-start')).status,409);
  // The fixture supplies completed battles; resume at the payout window through the state endpoint.
  const completed=read(id);
  seedCompletedActions(completed.state);
  store.write(path.join(root,'games',id+'.json'),completed);
  const stateRoute='/api/games/'+id+'/state';
  const afterOpening=(await request(stateRoute,null,'host','GET')).body.state;
  afterOpening.currentPhase=afterOpening.phase='battle-results';
  afterOpening.phaseState[gymKey]={...afterOpening.phaseState[gymKey],currentPhase:'battle-results',flowState:'gymPayout'};
  await ok(request(stateRoute,{state:afterOpening,expectedVersion:read(id).version},'host','PUT'));
  await ok(pay(id));
  const paid=read(id), paymentId=paid.gymPayments.payments[0].id;
  const correct=command=>pay(id,{command,paymentId,requestId:command+(++seq)});
  await ok(auction('auction-start'));
  const pool=read(id).state.pokemonAuction.pool;
  await ok(auction('auction-bid',{playerId:'p0',amount:500}));
  assert.equal((await correct('purge-restart')).status,409);
  await ok(auction('auction-restart'));
  await ok(correct('purge-restart'));
  const pending=read(id);
  assert.equal((await auction('auction-pass',{playerId:'p0'})).status,409);
  assert.deepEqual(read(id),pending);
  await ok(correct('purge-replay'));
  assert.deepEqual(read(id).state.pokemonAuction.pool,pool);
  for(let i=0;i<15;i++)await ok(auction('auction-pass',{playerId:read(id).state.pokemonAuction.turn}));
  const done=read(id), boundary=require('../post-payout-boundary');
  assert.deepEqual(done.state.moneyLedger,paid.state.moneyLedger);
  assert.deepEqual(done.state.pokemonRecords,paid.state.pokemonRecords);
  assert.equal(boundary.entryReason(done),'');
  assert.match(boundary.shopReason(done),/Victory Road procedure/);
  const api='/api/games/'+id;
  const snapshot=await request(api+'/state',null,'host','GET');
  snapshot.body.state.phaseState[gymKey].flowState='victoryRoad';
  await ok(request(api+'/state',{state:snapshot.body.state,expectedVersion:read(id).version},'host','PUT'));
  const runtime=require('../victory-road-runtime');
  for(const p of done.state.players){
    const gateId=runtime.gatePool(runtime.qualification(read(id).state,p.id).placement)[0].id;
    await ok(request(api+'/victory-road',{command:'choose-event-gate',playerId:p.id,gateId,
      requestId:'gate-'+p.id,expectedVersion:read(id).version}));
  }
  assert.equal(read(id).gymEventEngine.procedures.find(r=>r.eventId==='victory-road-choice').status,'completed');
  assert.deepEqual(read(id).gymEventEngine.evaluations,[evaluation]);
  assert.equal((await correct('purge-restart')).status,409);
});
test('legacy Purge restart identifies one brought Ranger rental after sessions move and retains its identity for replay',async()=>{
 const id='legacy-rental-restart',file=path.join(root,'games',id+'.json');
 const original=seed(id,3,g=>configurePurge(g));
 assert.equal((await pay(id)).status,200);
 const saved=read(id),payment=saved.gymPayments.payments[0];
 for(const change of payment.purgePatch.arena)if(change.path[0]==='actionServiceSessions')delete change.rentalId;
 const rental=saved.state.actionServiceSessions[0];
 const decoy={...structuredClone(rental),id:'other',rental:{pokemon:{id:'bench-rental',status:'Active'}}};
 saved.state.actionServiceSessions.unshift(decoy);
 const correct=(command,requestId)=>pay(id,{command,requestId,paymentId:payment.id});
 const ambiguous=structuredClone(saved);ambiguous.state.actionServiceSessions.push({...structuredClone(rental),id:'duplicate'});
 store.write(file,ambiguous);
 assert.equal((await correct('purge-restart','ambiguous')).status,409);
 assert.deepEqual(read(id).state.actionServiceSessions,ambiguous.state.actionServiceSessions);
 store.write(file,saved);
 const restarted=await correct('purge-restart','restart');assert.equal(restarted.status,200,restarted.body.error);
 const restored=read(id);
 assert.deepEqual(restored.state.actionServiceSessions,[decoy,original.state.actionServiceSessions[0]]);
 assert.ok(restored.gymPayments.payments[0].purgePatch.arena.filter(c=>c.path[0]==='actionServiceSessions').every(c=>c.rentalId==='brought0'));
 assert.equal((await correct('purge-restart','restart')).body.duplicate,true);
 const replay=await correct('purge-replay','replay');assert.equal(replay.status,200,replay.body.error);
 assert.deepEqual(read(id).state.actionServiceSessions,saved.state.actionServiceSessions);
 assert.deepEqual(read(id).state.moneyLedger,saved.state.moneyLedger);
});

test('scheduled Gym Event The Purge resolves once through HTTP payout and retains its exact Battle source',async()=>{
  const gymKey='Kanto:G3',configure=configurePurge;
  const id='gym-event-purge',original=seed(id,3,g=>{configure(g);g.state.players.forEach(p=>p.perks=['Insurance Fraud']);});
  const event=original.gymEventEngine.procedures[0];
  const boundary=require('../post-payout-boundary');
  assert.match(boundary.pendingReason(original),/post-payout Gym Event/);
  const results=await Promise.all([pay(id,{expectedVersion:1}),pay(id,{expectedVersion:1})]);
  assert.deepEqual(results.map(r=>r.status),[200,200],JSON.stringify(results.map(r=>r.body.error)));
  assert.equal(results.filter(r=>r.body.duplicate).length,1);
  const saved=read(id),resolved=saved.gymEventEngine.procedures[0];
  assert.equal(resolved.status,'completed');
  assert.equal(resolved.paymentId,saved.state.gymResults[0].paymentId);
  assert.ok(!saved.state.moneyLedger.some(row=>row.sourceType==='insurance-fraud'));
  assert.deepEqual(resolved.completedBattleSource.pokemonIds,['brought0','brought1','brought2','brought3','brought4']);
  assert.equal(saved.state.pokemonRecords.filter(p=>p.unrecoverable&&p.releasedByEffectId===event.id).length,4);
  assert.equal(saved.state.actionServiceSessions[0].rental.pokemon.unrecoverable,true);
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='bench').status,'Active');
  assert.equal(saved.state.players.every(p=>p.pokemonIds.length===0),true);
  assert.deepEqual(saved.state.interactionEvents,[]);
  assert.equal(boundary.entryReason(saved),'');
  const reload=await request('/api/games/'+id+'/state',null,'host','GET');
  assert.equal(reload.status,200);
  assert.equal(reload.body.state.log.filter(row=>row.linkedEventId===event.id).length,1);
  assert.equal(JSON.stringify(reload.body).includes('completedBattleSource'),false);
  assert.match((await undo(id)).body.error,/automatic Purge/);
  const correction=(command,requestId,user='host')=>pay(id,{command,requestId,paymentId:resolved.paymentId},user);
  assert.equal((await correction('purge-restart','guest-restart','guest')).status,403);
  const restarting=await correction('purge-restart','restart');assert.equal(restarting.status,200,restarting.body.error);
  assert.equal((await correction('purge-restart','restart')).body.duplicate,true);
  const restarted=read(id);
  assert.deepEqual(restarted.state.pokemonRecords,original.state.pokemonRecords);
  assert.deepEqual(restarted.state.actionServiceSessions,original.state.actionServiceSessions);
  assert.deepEqual(restarted.state.moneyLedger,saved.state.moneyLedger);
  assert.match(boundary.entryReason(restarted),/post-payout/);
  const forgedRestart=structuredClone(restarted.state);forgedRestart.pokemonRecords[0].trainerId='other';
  assert.match(require('../gym-payment-commands').snapshotConflict(restarted,forgedRestart),/Battle participants/);
  assert.equal((await correction('purge-replay','replay')).status,200);
  assert.deepEqual(read(id).state.pokemonRecords,saved.state.pokemonRecords);
  assert.equal(boundary.entryReason(read(id)),'');
  const altered=structuredClone(saved.state);altered.pokemonRecords[0].status='Active';
  assert.match(require('../referee-save-guard').snapshotConflict(saved,altered),/releases require/);
  altered.log=altered.log.filter(row=>row.linkedEventId!==event.id);
  assert.match(require('../gym-payment-commands').snapshotConflict(saved,altered),/resolution history/);
  const incomplete=seed('gym-event-purge-missing',3,g=>configure(g,true));
  assert.match((await pay(incomplete.id)).body.error,/missing or ambiguous/);
  assert.deepEqual(read(incomplete.id),incomplete);
  const overlap=seed('gym-event-purge-overlap',3,g=>{
    configure(g);
    const loaner=g.state.pokemonRecords.shift();
    const modifier={id:'loaner',gymKey,modifierId:'loaner-program',status:'active'};
    g.state.modifierInstances=[modifier];
    g.modifierEffectLedger={instances:[modifier]};
    g.state.loanerAssignments={p1:{instanceId:modifier.id,pokemon:loaner}};
    g.state.interactionEvents=[{id:'token-root',actorPlayerId:'p0',status:'resolved',resolution:'resolved',
      payload:{tokenId:'purge-curse',consumptionRecordId:'spend'}}];
    g.state.lingeringStatuses=[{id:'marker',type:'curse-purge',status:'active',series:'Kanto',gym:3,
      serverManaged:true,sourceEffectId:'token-root'}];
    g.refereeDeclarationReceipts={'token-root':{identity:JSON.stringify(['token-root','spend','p0'])}};
    g.refereeResolutionReceipts={'token-root':{identity:JSON.stringify(['token-root']),resolution:{result:'resolved'}}};
  });
  const paid=await pay(overlap.id);assert.equal(paid.status,200,paid.body.error);
  const combined=read(overlap.id);
  const overlapPayment=combined.gymPayments.payments[0];
  assert.equal((await pay(overlap.id,{command:'purge-restart',paymentId:overlapPayment.id,requestId:'restart-overlap'})).status,200);
  assert.deepEqual(read(overlap.id).state.pokemonRecords,combined.state.pokemonRecords);
  assert.deepEqual(read(overlap.id).state.lingeringStatuses,combined.state.lingeringStatuses);
  assert.equal((await pay(overlap.id,{command:'purge-replay',paymentId:overlapPayment.id,requestId:'replay-overlap'})).status,200);
  assert.equal(combined.state.lingeringStatuses[0].status,'resolved');
  assert.equal(combined.gymEventEngine.procedures[0].status,'completed');
  assert.equal(combined.state.log.filter(row=>row.type==='purge-post-battle').length,1);
  assert.deepEqual(combined.state.loanerAssignments,{});
  const expiredLoaner=combined.gymPayments.payments[0].modifierPatch.instances[0].removed[0].assignment.pokemon;
  assert.equal(expiredLoaner.id,'brought1');
  assert.equal(expiredLoaner.unrecoverable,true);
});
test('payment grants fixed economy once, saves receipts/history and refuses replay under a new identity',async()=>{
  seed('pay');const results=await Promise.all([pay('pay',{expectedVersion:1,placements:[{playerId:'p0',totalGymPayout:999999}],amount:999999}),pay('pay',{expectedVersion:1})]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(results.filter(r=>r.body.duplicate).length,1);assert.ok(results.find(r=>!r.body.duplicate).body.stateUpdate);
  const g=read('pay');assert.deepEqual(g.state.players.map(p=>p.balance),[10000,8750,7500,6750,6000]);
  assert.deepEqual(g.state.players.map(p=>p.sagaPoints),[3,2,1,0,0]);assert.deepEqual(g.state.players.map(p=>p.momentum),[0,0,0,1,2]);
  assert.equal(g.state.players[0].inventory.filter(i=>i.catalogId==='legacy-ticket').length,1);assert.equal(g.state.moneyLedger.length,5);assert.equal(g.gymPayments.payments.length,1);
  assert.equal((await pay('pay',{requestId:'another'})).status,409);
  const delivered=await request('/api/games/pay',null,'host','GET');assert.equal(JSON.stringify(delivered.body).includes('gymPayments'),false);
});
test('M3.2 payment expires temporary Badges and rental items, then correction restores the pre-payout Gym state',async()=>{
  seed('modifier-expiry',2,g=>{
    const gymKey='Kanto:G2',badge={id:`modifier:${gymKey}:badge-grant`,modifierId:'badge-grant',gymKey,status:'active',source:'controlled-qa',activationOrder:1,
      grants:g.state.players.map(p=>{const before=p.badgePoints;p.badgePoints++;return {playerId:p.id,before,after:p.badgePoints,amount:1};}),choices:[],parameters:{}};
    const rental={id:`modifier:${gymKey}:item-rental`,modifierId:'item-rental',gymKey,status:'active',source:'controlled-qa',activationOrder:2,grants:[],parameters:{pool:[]},choices:[]};
    for(const p of g.state.players){const item={id:`${rental.id}:${p.id}`,catalogId:'item-leftovers',name:'Leftovers',type:'ITEM',sourceType:'gym-modifier',sourceId:rental.id,temporary:true,rental:true};p.inventory.push(item);rental.choices.push({playerId:p.id,optionId:'item-leftovers',inventoryId:item.id});}
    g.modifierEffectLedger={schemaVersion:1,instances:[badge,rental],receipts:[],events:[]};
    g.state.modifierInstances=[badge,rental].map(r=>({id:r.id,modifierId:r.modifierId,gymKey:r.gymKey,status:r.status,source:r.source,activationOrder:r.activationOrder,parameters:r.parameters,completedPlayerIds:r.choices.map(c=>c.playerId)}));
  });
  assert.equal((await pay('modifier-expiry')).status,200);let g=read('modifier-expiry');
  assert.ok(g.state.players.every(p=>p.badgePoints===3&&p.inventory.every(i=>!i.rental)));
  assert.ok(g.modifierEffectLedger.instances.every(r=>r.status==='expired'));
  assert.equal((await undo('modifier-expiry')).status,200);g=read('modifier-expiry');
  assert.ok(g.state.players.every(p=>p.badgePoints===3&&p.inventory.some(i=>i.rental)));
  assert.ok(g.modifierEffectLedger.instances.every(r=>r.status==='active'));
});
test('Rule Echo rechecks prospect age at opening and pays only Trainers who field a prospect',async()=>{
 const gymKey='Kanto:G5';
 for(const eligible of [false,true]){
  const id='echo-prospects-'+eligible,file=path.join(root,'games',id+'.json');
  seed(id,5,g=>{
   const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};seedPreviousEcho(g,'prospect-showcase');
   for(const p of s.players)for(const age of ['recent','old']){
    s.pokemonRecords.push({id:p.id+'-'+age,name:'Pikachu',trainerId:p.id,status:'Active',rosterType:'Active',firstCaughtSeries:'Kanto',
     firstCaughtGym:age==='recent'&&(eligible||p.id!=='p4')?3:2});
   }
  });
  if(!eligible){
   const result=await request('/api/games/'+id+'/opening-flow',{command:'start',profile:'weighted',gymKey,requestId:'start',expectedVersion:1});
   assert.equal(result.status,200,result.body.error);assert.equal(read(id).openingFlowLedger.generation.startingLoad,0);continue;
  }
  await startEchoOpening(id,gymKey);const g=read(id),s=g.state,balances=s.players.map(p=>p.balance);
  s.battleTeams={[gymKey]:Object.fromEntries(s.players.map(p=>[p.id,{locked:true,lockedSlots:['recent','old'].map(age=>({pokemonRecordId:p.id+'-'+age}))}]))};
  for(const b of s.battleRecords)for(const side of ['player1','player2']){
   const playerId=b[side+'Id'];b[side+'Pokemon']=[{pokemonId:playerId+(playerId==='p0'?'-recent':'-old')}];
  }
  s.currentPhase='battle-results';s.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
  const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
  const settled=read(id);
  for(const p of settled.gymPayments.payments[0].result.placements){
   assert.equal(p.modifierPayout.find(row=>row.modifierId===s.modifierInstances[0].id).amount,p.playerId==='p0'?750:0);
  }
  assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.players.map(p=>p.balance),balances);
 }
});
for(const modifierId of ['prize-money','hazard-pay','knockout-bonus','high-stakes'])test('Rule Echo computes '+modifierId+' from the receiving Gym and replays the payout',async()=>{
 const id='echo-payout-'+modifierId,gymKey='Kanto:G5',file=path.join(root,'games',id+'.json');
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};seedPreviousEcho(g,modifierId);
  for(const battle of g.state.battleRecords){battle.player1Pokemon=[{kos:2}];battle.player2Pokemon=[{kos:1}];}
 });
 await startEchoOpening(id,gymKey);
 const g=read(id),source=g.state.modifierInstances[0],startingBalances=g.state.players.map(p=>p.balance);
 // A second, current-Gym source counts toward Hazard Pay and earns its own unmultiplied bonus under High Stakes.
 if(['hazard-pay','high-stakes'].includes(modifierId)){
  const result=await request('/api/games/'+id+'/gym-modifiers',{command:'apply',modifierId:'prize-money',gymKey,requestId:'prize',expectedVersion:g.version});
  assert.equal(result.status,200,result.body.error);
 }
 const ready=read(id);ready.openingFlowLedger.stage='complete';ready.state.openingFlow.stage='complete';
 ready.state.currentPhase='battle-results';ready.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,ready);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const game=read(id);
 for(const row of game.gymPayments.payments[0].result.placements){
  if(modifierId==='high-stakes'){
   assert.equal(row.highStakes.modifierId,source.id);
   assert.equal(row.winBonus,1.5*(row.wins*1250+row.losses*500));assert.equal(row.modifierMoney,1000);
  }else{
   const award=row.modifierPayout.find(entry=>entry.modifierId===source.id);
   if(modifierId==='hazard-pay')assert.equal(award.load,2);
   const kos=row.wins*2+row.losses;
   if(modifierId==='knockout-bonus')assert.equal(award.knockouts,kos);
   assert.equal(award.amount,modifierId==='knockout-bonus'?150*kos:1000);
  }
 }
 assert.equal(game.state.modifierInstances.find(r=>r.id===source.id).status,'expired');
 assert.equal((await undo(id)).status,200);const restored=read(id);
 assert.deepEqual(restored.state.players.map(p=>p.balance),startingBalances);
 assert.equal(restored.state.modifierInstances.find(r=>r.id===source.id).status,'active');
 assert.equal((await pay(id,{requestId:'repay'})).status,200);
 assert.deepEqual(read(id).state.players.map(p=>p.balance),game.state.players.map(p=>p.balance));
});
test('M4.1-M4.3 economy modifiers save evidence, expire at payment and restore on correction',async()=>{
  const initial=seed('modifier-economy-payout',2,g=>{
    const ids=['prize-money','hazard-pay','knockout-bonus','sale-week','curse-insurance'],gymKey='Kanto:G2';
    const instances=ids.map((modifierId,index)=>({id:`modifier:${gymKey}:${modifierId}`,instanceId:`modifier:${gymKey}:${modifierId}`,modifierId,gymKey,status:'active',source:'controlled-qa',activationOrder:index+1,contributesToLoad:true,awardedPlayerIds:[],awards:[]}));
    g.modifierEffectLedger={schemaVersion:1,instances:structuredClone(instances),receipts:[],events:[]};g.state.modifierInstances=structuredClone(instances);
    for(const battle of g.state.battleRecords){battle.player1Pokemon=[{kos:2}];battle.player2Pokemon=[{kos:1}];}
  });
  const paid=await pay('modifier-economy-payout');assert.equal(paid.status,200,JSON.stringify(paid.body));let g=read('modifier-economy-payout');
  const winner=g.state.gymResults[0].placements.find(row=>row.playerId==='p0');
  assert.equal(winner.modifierMoney,4700);assert.deepEqual(winner.modifierPayout.map(row=>row.type),['prize-money','hazard-pay','knockout-bonus']);
  assert.equal(g.state.players[0].balance,14700);assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='expired'));
  assert.equal((await undo('modifier-economy-payout')).status,200);g=read('modifier-economy-payout');
  assert.deepEqual(g.state.players,initial.state.players);assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='active'));
});
test('M15.2 Roulette payout modifiers settle globally from their current saved sources and restore on payout undo',async()=>{
 const id='m152-payout',gymKey='Kanto:G3';
 const initial=seed(id,3,game=>{
  game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
  const effects=require('../modifier-roulette-effects');
  const apply=operation=>effects.apply(game,operation,'2026-12-06T12:00:00Z');
  apply({addModifierId:'cost-of-living',instanceId:'canceled-cost'});
  apply({removeId:'canceled-cost',addModifierId:'prize-money',instanceId:'roulette-prize'});
  apply({addModifierId:'hazard-pay',instanceId:'roulette-hazard'});
  apply({addModifierId:'knockout-bonus',instanceId:'roulette-knockout'});
  apply({addModifierId:'high-stakes',instanceId:'roulette-high-stakes'});
  for(const battle of game.state.battleRecords){battle.player1Pokemon=[{kos:2}];battle.player2Pokemon=[{kos:1}];}
  game.state.currentPhase='battle-results';game.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
 });
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const settled=read(id);
 const placements=settled.state.gymResults.find(row=>row.key===gymKey).placements;
 for(const placement of placements){
  assert.deepEqual(placement.modifierPayout.map(row=>row.modifierId),['roulette-prize','roulette-hazard','roulette-knockout']);
  assert.equal(placement.modifierPayout[1].load,4);
  assert.equal(placement.highStakes.modifierId,'roulette-high-stakes');
  assert.equal(placement.winBonus,1.5*(placement.wins*1250+placement.losses*500));
 }
 assert.equal(placements.find(row=>row.playerId==='p0').modifierMoney,4200);
 assert.deepEqual(settled.modifierEffectLedger.instances.map(row=>row.status),['canceled','expired','expired','expired','expired']);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 const restored=read(id);
 assert.deepEqual(restored.modifierEffectLedger.instances,initial.modifierEffectLedger.instances);
 const publicStatus=state=>state.modifierInstances.map(row=>[row.id,row.modifierId,row.status]);
 assert.deepEqual(publicStatus(restored.state),publicStatus(initial.state));
 assert.deepEqual(restored.state.players,initial.state.players);
});
test('Facility and Action modifiers expire at payment and return unchanged on correction',async()=>{
 const ids=[...require('../modifier-facility-commands').supported].filter(id=>id!=='maintenance-day').concat('prize-money');
 const parameters={'power-outage':{closedLocationIds:['gamecorner','graveyard']},'transit-strike':{locationId:'ranger-base'},'express-service':{locationId:'pokemon-center'}};
 seed('modifier-facility-expiry',3,g=>{
   g.state.players[2].perks=['Income Perk'];
   parameters['type-tax']={types:['Fire','Water']};
   parameters['sponsored-types']={types:['Grass','Ice']};
   const species=['Abra','Eevee','Pikachu','Machop','Diglett','Dratini'];
   g.state.battleTeams={'Kanto:G3':Object.fromEntries(g.state.players.map(p=>[p.id,{locked:true,
     lockedSlots:species.map(name=>({pokemonRecordId:p.id+'-'+name,committedSpeciesAtLock:name}))}]))};
   for(const battle of g.state.battleRecords)for(const side of [1,2]){
     const playerId=battle['player'+side+'Id'];
     battle['player'+side+'Pokemon']=species.map((name,i)=>({pokemonId:playerId+'-'+name,alive:battle.winnerId===playerId&&i<2}));
   }
   const seasonal={residentId:'seasonal'},prior={residentId:'original'};
   g.state.v2={routeEncounterBySeriesId:{Kanto:{revision:1,routes:[{routeId:'route-1',residents:[seasonal],premiumResidentIds:[]}]}}};
   const instances=ids.map((modifierId,index)=>({id:'facility-'+index,instanceId:'facility-'+index,modifierId,gymKey:'Kanto:G3',status:'active',source:'controlled-qa',activationOrder:index+1,contributesToLoad:true,...(modifierId==='native-season'?{season:{replaced:[{routeId:'route-1',index:0,seasonal,prior}]}}:{}),...(parameters[modifierId]?{parameters:parameters[modifierId]}:{})}));g.modifierEffectLedger={schemaVersion:1,instances:structuredClone(instances),receipts:[],events:[]};g.state.modifierInstances=structuredClone(instances);});
 const payment=await pay('modifier-facility-expiry');assert.equal(payment.status,200,JSON.stringify(payment.body));let g=read('modifier-facility-expiry');
 for(const row of g.modifierEffectLedger.instances)assert.equal(row.status,require('../modifier-gym-end').settlesAtGymEnd(row.modifierId)?'active':'expired',row.modifierId);
 const action=require('../modifier-action-rules');
 assert.equal(action.closureReason(g.state,'gamecorner'),'');
 assert.equal(action.additionalActions(g.state),0);
 assert.equal(action.visitCost(g.state,'p0','ranger-base').actionCost,1);
 assert.equal(action.routeCost(g.state,'p0').actionCost,1);
 assert.equal(action.freeExploration(g.state,'p0'),null);
 for(const row of g.state.gymResults[0].placements){
   const normal=row.wins*1250+row.losses*500;
   const base=row.playerId==='p2'?normal*2:normal;
   assert.equal(row.winBonus,base*1.5);
   assert.equal(row.highStakes.bonus,base*.5);
   assert.equal(row.salary,row.placementSalary+row.winBonus);
   assert.equal(row.modifierMoney,1000);
 }
 assert.equal((await undo('modifier-facility-expiry')).status,200);g=read('modifier-facility-expiry');assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='active'));
 assert.match(action.closureReason(g.state,'gamecorner'),/Power Outage/);
 assert.equal(action.additionalActions(g.state),1);
 assert.equal(action.visitCost(g.state,'p0','ranger-base').actionCost,2);
 assert.equal(action.visitCost(g.state,'p0','pokemon-center').actionCost,0);
 assert.equal(action.routeCost(g.state,'p0').actionCost,0);
 assert.ok(action.freeExploration(g.state,'p0'));
});
test('M6.1 HTTP closes destinations without spending and lets a Trainer start and finish a fourth Action',async()=>{
 const id='modifier-action-locations',base='/api/games/'+id,gymKey='Kanto:G3',timing=require('../provisional-declaration-runtime');
 seed(id,3,g=>{g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};});
 const modifier=(modifierId,command='apply')=>request(base+'/gym-modifiers',{modifierId,command,gymKey,requestId:command+modifierId,expectedVersion:read(id).version});
 for(const effect of ['extended-hours','maintenance-day'])assert.equal((await modifier(effect)).status,200);
 const maintenance=read(id).state.modifierInstances.find(row=>row.modifierId==='maintenance-day');
 assert.equal(maintenance.parameters.closedLocationIds.length,1);
 const initialMaintenance=read(id);
 const maintained=structuredClone(initialMaintenance);maintained.state.currentPhase='action';maintained.state.phaseState[gymKey]={currentPhase:'action'};
 timing.actionGymState(maintained.state,{create:true}).turnOrderPlayerIds=['p0'];
 store.write(path.join(root,'games',id+'.json'),maintained);
 const maintenanceCommit=await request(base+'/action-destination-commits',{locationId:maintenance.parameters.closedLocationIds[0],serviceId:'visit',requestId:'maintenance-refusal',playerId:'p0',actionNumber:1,expectedVersion:maintained.version});
 assert.equal(maintenanceCommit.status,409);assert.match(maintenanceCommit.body.reason,/Maintenance Day/);
 assert.deepEqual(read(id),maintained);
 store.write(path.join(root,'games',id+'.json'),initialMaintenance);
 assert.equal((await modifier('maintenance-day','undo')).status,200);
 assert.equal((await modifier('power-outage')).status,200);
 let game=read(id);
 const closed=game.state.modifierInstances.find(row=>row.modifierId==='power-outage').parameters.closedLocationIds;
 assert.equal(new Set(closed).size,2);
 game.state.currentPhase='action';game.state.phaseState[gymKey]={currentPhase:'action'};
 const gym=timing.actionGymState(game.state,{create:true});
 gym.turnOrderPlayerIds=game.state.players.map(p=>p.id);
 for(const p of game.state.players)gym.playerVisits[p.id]=Array.from({length:p.id==='p0'?3:4},(_,i)=>({id:p.id+'-prior-'+i,playerId:p.id,locationId:'routes',actionCost:1}));
 store.write(path.join(root,'games',id+'.json'),game);
 assert.equal(timing.actionDecisionContext(game.state).allComplete,false);
 const commit=(locationId,serviceId=locationId+'-visit',actionNumber=4)=>request(base+'/action-destination-commits',{locationId,serviceId,requestId:'visit-'+locationId+actionNumber,playerId:'p0',actionNumber,expectedVersion:read(id).version});
 for(const location of closed){
  const before=read(id);
  const refused=await commit(location);
  assert.equal(refused.status,409);assert.match(refused.body.reason,/Power Outage/);
  assert.deepEqual(read(id),before);
 }
 const paths={'battle-tent':'frontier',gamecorner:'game-corner','ranger-base':'ranger','bulletin-board':'bulletin','legacy-access':'legacy',graveyard:'graveyard','pokemon-center':'pokemon-center','department-store':'department-store'};
 const direct=await request(base+'/'+paths[closed[0]],{command:'start',playerId:'p0',requestId:'closed-direct',expectedVersion:read(id).version});
 assert.equal(direct.status,409);assert.match(direct.body.error,/Power Outage/);
 const route=await commit('routes');
 assert.equal(route.status,201,route.body.error);
 const released=await request(base+'/action-destination-commits/'+route.body.commit.id+'/release',{expectedVersion:read(id).version});
 assert.equal(released.status,200,JSON.stringify(released.body));
 const open=['gamecorner','ranger-base','pokemon-center'].find(location=>!closed.includes(location));
 const reserved=await commit(open);
 assert.equal(reserved.status,201,reserved.body.error);
 const started=await request(base+'/'+paths[open],{command:'start',playerId:'p0',requestId:'fourth',expectedVersion:read(id).version});
 assert.equal(started.status,200,JSON.stringify(started.body));
 game=read(id);
 const op=timing.activeActionOperation(timing.actionGymState(game.state));
 assert.equal(op.actionNumber,4);
 const completed=await request(base+'/action-destination-commits/'+reserved.body.commit.id+'/complete',{operationId:op.id,expectedVersion:game.version});
 assert.equal(completed.status,200,JSON.stringify(completed.body));
 assert.equal(timing.actionDecisionContext(read(id).state).allComplete,true);
 assert.equal((await commit(open,open+'-visit',5)).status,409);
});
for(const [modifierId,closed] of [['maintenance-day',['gamecorner']],['power-outage',['ranger-base','gamecorner']],['extended-hours',[]]])test('Rule Echo '+modifierId+' affects Action reservations and reverses at payout',async()=>{
 const id='echo-actions-'+modifierId,gymKey='Kanto:G5',file=path.join(root,'games',id+'.json'),base='/api/games/'+id;
 const timing=require('../provisional-declaration-runtime');
 seed(id,5,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};
  seedPreviousEcho(g,modifierId,closed.length?{closedLocationIds:closed}:{});
 });
 await startEchoOpening(id,gymKey);
 let g=read(id);
 g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 const actions=timing.actionGymState(g.state,{create:true});actions.turnOrderPlayerIds=['p0'];
 actions.playerVisits.p0=Array.from({length:closed.length?0:3},(_,i)=>({id:'prior-'+i,locationId:'routes',actionCost:1,playerId:'p0'}));
 store.write(file,g);
 const reserve=locationId=>request(base+'/action-destination-commits',{locationId,serviceId:locationId+'-visit',playerId:'p0',actionNumber:closed.length?1:4,requestId:'reserve-'+locationId,expectedVersion:read(id).version});
 for(const location of closed){
  const denied=await reserve(location);assert.equal(denied.status,409);assert.match(denied.body.reason,modifierId==='power-outage'?/Power Outage/:/Maintenance Day/);
  assert.equal(read(id).version,g.version);
 }
 const open=await reserve('pokemon-center');assert.equal(open.status,201,open.body.reason);
 const release=await request(base+'/action-destination-commits/'+open.body.commit.id+'/release',{expectedVersion:read(id).version});
 assert.equal(release.status,200,release.body.error);
 g=read(id);
 g.state.currentPhase='battle-results';g.state.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.modifierInstances[0].status,'expired');
 assert.equal((await undo(id)).status,200);const restored=read(id).state.modifierInstances[0];
 assert.equal(restored.status,'active');assert.deepEqual(restored.parameters,g.state.modifierInstances[0].parameters);
});
const transitLocations={'transit-strike':'ranger-base','express-service':'gamecorner','public-transit':''};
for(const carried of [null,...Object.keys(transitLocations)])test('M6.2–M6.3 '+(carried?'Rule Echo '+carried:'named setup')+' charges saved visit costs and Public Transit restores an Action once',async()=>{
 const gym=carried?5:3,id='modifier-visit-costs-'+(carried||'named'),base='/api/games/'+id,gymKey='Kanto:G'+gym,timing=require('../provisional-declaration-runtime');
 let g=seed(id,gym,game=>{
  game.state.currentPhase='start';game.state.phaseState[gymKey]={currentPhase:'start'};game.state.testingTools={freeMode:true};
  if(carried)seedPreviousEcho(game,carried,transitLocations[carried]?{locationId:transitLocations[carried]}:{});
 });
 if(carried){
  await startEchoOpening(id,gymKey);g=read(id);g.openingFlowLedger.stage='complete';g.state.openingFlow.stage='complete';
 }
 const commands=require('../modifier-facility-commands');
 for(const [modifierId,locationId] of Object.entries(transitLocations)){
  if(modifierId===carried)continue;
  const pool=commands.pricingPool(g.state);
  const activated=commands.execute(g,'host',{command:'apply',modifierId,gymKey,expectedVersion:g.version,requestId:modifierId},{now:'now',draw:()=>pool.indexOf(locationId)});
  assert.equal(activated.ok,true,activated.reason);g=activated.game;g.version++;
 }
 g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['p0'];
 store.write(path.join(root,'games',id+'.json'),g);
 const endpoint={gamecorner:'game-corner','ranger-base':'ranger','pokemon-center':'pokemon-center'};
 const state=()=>read(id).state;
 const used=()=>timing.actionUsed(timing.actionGymState(state()),'p0',state());
 const available=()=>timing.actionAllowance(state(),'p0');
 const reserve=locationId=>request(base+'/action-destination-commits',{locationId,serviceId:locationId+'-visit',playerId:'p0',actionNumber:used()+1,requestId:'reserve'+read(id).version,expectedVersion:read(id).version});
 async function start(location){
  const reservation=await reserve(location);assert.equal(reservation.status,201,reservation.body.reason);
  const input={command:'start',playerId:'p0',requestId:'start'+read(id).version,expectedVersion:read(id).version};
  const result=await request(base+'/'+endpoint[location],input);assert.equal(result.status,200,result.body.error);
  assert.equal((await request(base+'/'+endpoint[location],input)).body.duplicate,true);
  return reservation.body.commit.id;
 }
 async function finish(commitId){
  const op=timing.activeActionOperation(timing.actionGymState(state()));
  const result=await request(base+'/action-destination-commits/'+commitId+'/complete',{operationId:op.id,expectedVersion:read(id).version});
  assert.equal(result.status,200,result.body.error);
 }
 await finish(await start('gamecorner'));assert.equal(used(),0);assert.equal(available(),3);
 await finish(await start('ranger-base'));assert.equal(used(),2);assert.equal(available(),3);
 const blocked=await reserve('ranger-base');
 assert.equal(blocked.status,409);assert.match(blocked.body.reason,/requires 2 Actions/);
 let third=await start('pokemon-center');assert.equal(used(),3);assert.equal(available(),4);
 const current=read(id),decision=current.undoFoundation.decisions.filter(row=>row.type==='undoPokemonCenterVisit'||row.type==='undoCenterVisit').at(-1);
 assert.ok(decision,'Center visit undo exists');
 const undone=await request(base+'/undo',{command:'undo',decisionId:decision.id,requestId:'undo-third',expectedVersion:current.version});
 assert.equal(undone.status,200,undone.body.error);
 assert.equal(used(),2);assert.equal(available(),3);
 third=await start('pokemon-center');
 await finish(third);
 await finish(await start('gamecorner'));assert.equal(used(),4);assert.equal(available(),4);
 assert.deepEqual(timing.actionGymState(state()).playerVisits.p0.map(row=>row.actionCost),[0,2,1,1]);
 assert.equal(timing.actionDecisionContext(state()).allComplete,true);
});
test('Gym 9 has fixed placement salary and preserves Badge and purchase counters; historical results are never repaid',async()=>{
  seed('nine',9,g=>g.state.players.forEach(p=>{p.badgePurchasesThisSeries=3;p.legacyTicketPurchasesThisSeries=2;}));
  assert.equal((await pay('nine')).status,200);const g=read('nine');assert.equal(g.state.players[0].balance,10000);assert.equal(g.state.players[0].badgePoints,2);assert.equal(g.state.players[0].badgePurchasesThisSeries,3);
  const old=seed('old',4,g=>g.state.gymResults=[{id:'legacy',series:'Kanto',gym:4,finalizedAt:'2026-10-01',placements:[]}]);
  assert.equal((await pay('old')).status,409);assert.deepEqual(read('old'),old);
});
test('payment input/result/history forgery and legacy replacement are blocked',async()=>{
  seed('guard');await pay('guard');const g=read('guard');
  for(const change of [s=>s.gymResults=[],s=>s.battleRecords[0].winnerId='p1',s=>s.moneyLedger=[],s=>s.log=[]]) {
    const state=structuredClone(g.state);change(state);assert.equal((await request('/api/games/guard/state',{state,expectedVersion:g.version},'host','PUT')).status,409);
  }
});

test('F42 exact-once payment correction preserves evidence and unrelated history across reload and repay',async()=>{
  const initial=seed('reverse');await pay('reverse');const paid=read('reverse');
  paid.state.log.unshift({id:'unrelated',type:'note',item:'Keep this history'});store.write(path.join(root,'games','reverse.json'),paid);
  assert.equal((await undo('reverse',{},'guest')).status,403);
  assert.equal((await undo('reverse',{expectedVersion:0})).status,409);
  const responses=await Promise.all([undo('reverse'),undo('reverse')]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(responses.filter(r=>r.body.duplicate).length,1);
  const reversed=read('reverse');assert.deepEqual(reversed.state.players,initial.state.players);
  assert.equal(reversed.state.moneyLedger.length,10);assert.equal(reversed.state.gymResults[0].undone,true);
  assert.ok(reversed.state.log.some(r=>r.id==='unrelated'));assert.ok(reversed.state.log.some(r=>r.id===paid.gymPayments.payments[0].log.id));
  assert.deepEqual(reversed.gymPayments.payments[0].result,paid.gymPayments.payments[0].result);
  assert.equal((await undo('reverse',{requestId:'different'})).status,409);
  assert.equal((await undo('reverse',{paymentId:'other'})).status,409);
  assert.equal((await pay('reverse')).body.duplicate,true);assert.deepEqual(read('reverse'),reversed);
  const corrected=structuredClone(reversed.state);corrected.battleRecords[0].winnerId='p1';corrected.battleRecords[0].player1Differential=-2;corrected.battleRecords[0].player2Differential=2;
  const saved=await request('/api/games/reverse/state',{state:corrected,expectedVersion:reversed.version},'host','PUT');assert.equal(saved.status,200,JSON.stringify(saved.body));
  assert.equal((await pay('reverse',{requestId:'corrected-payment'})).status,200);
  const repaid=read('reverse');assert.equal(repaid.gymPayments.payments.length,2);assert.equal(repaid.state.gymResults.filter(r=>!r.undone).length,1);
  assert.equal(repaid.state.players.find(p=>p.id==='p1').inventory.filter(i=>i.sourceType==='gym-winner').length,1);
  assert.equal(repaid.state.players.find(p=>p.id==='p0').inventory.filter(i=>i.sourceType==='gym-winner').length,0);
  for(const change of [s=>s.moneyLedger.shift(),s=>s.log=s.log.filter(r=>r.type!=='undo-review'),s=>s.gymResults=s.gymResults.filter(r=>!r.undone)]) {
    const state=structuredClone(repaid.state);change(state);assert.equal((await request('/api/games/reverse/state',{state,expectedVersion:repaid.version},'host','PUT')).status,409);
  }
});

test('F42 dependency gates reject atomically; properly reversed spending permits payment undo',async()=>{
  seed('dependencies');await pay('dependencies');const base=read('dependencies'),payment=base.gymPayments.payments[0],execute=require('../gym-payment-commands').execute;
  const run=g=>execute(g,'host',{command:'undo',gymKey:'Kanto:G1',paymentId:payment.id,requestId:'reverse',expectedVersion:g.version},'2026-11-21');
  const changes=[
    g=>g.state.players[0].balance--,
    g=>g.state.players[0].inventory.pop(),
    g=>g.state.players[0].sagaPoints++,
    g=>g.state.moneyLedger.unshift({id:'spend',amount:1,direction:'loss'}),
    g=>g.state.gymResults[0].momentumRewards[0].status='completed',
    g=>g.victoryRoad={rolls:[{resultId:payment.result.id,stage:'completed'}]},
    g=>g.state.seriesSettlements={Kanto:{id:'settled'}},
    g=>g.state.postPayoutProcedures=[{series:'Kanto',gym:1,status:'completed'}],
    g=>g.gymEventEngine={procedures:[{timing:'post-payout',status:'resolved'}]},
    g=>g.state.interactionEvents.push({id:'later-effect',status:'resolved'}),
    g=>g.latestCompletedBattleTargets={series:'Kanto',gym:2},
    g=>g.state.gym=2,
    g=>g.state.series='Johto',
    g=>g.state.battleRecords[0].winnerId='p1',
    g=>g.state.moneyLedger.pop(),
    g=>g.state.log=[],
    g=>delete g.gymPayments.payments[0].undo
  ];
  for(const change of changes){const g=structuredClone(base);change(g);const before=structuredClone(g);assert.equal(run(g).ok,false);assert.deepEqual(g,before);}
  const restored=structuredClone(base);restored.state.log.push({id:'spending-undo',type:'undo-review'});restored.state.moneyLedger.push({id:'reversed-spend',undone:true});
  assert.equal(run(restored).ok,true);
});

test('F42 known random Perk offers are not discarded or rerolled through payment undo',async()=>{
  seed('perk-undo',1,g=>g.state.players[0].sagaPoints=6);await pay('perk-undo');const before=read('perk-undo');
  const result=await undo('perk-undo');assert.equal(result.status,409);assert.match(result.body.error,/random Perk offers/);assert.deepEqual(read('perk-undo'),before);
});

test('F43 authoritative entry/exit checks reject unpaid, missing base/extra rewards, pending Events and forged completion',async()=>{
  seed('sequence');
  const status=()=>request('/api/games/sequence/gym-payment',null,'host','GET');
  assert.match((await status()).body.victoryRoadReason,/Finalize/);
  assert.equal((await request('/api/games/sequence/gym-payment',null,'guest','GET')).status,403);
  const attempt=async change=>{const g=(await request('/api/games/sequence',null,'host','GET')).body.game,state=g.state;change(state);return request('/api/games/sequence/state',{state,expectedVersion:g.version},'host','PUT');};
  assert.equal((await attempt(s=>s.phaseState['Kanto:G1'].flowState='victoryRoad')).status,409);
  await pay('sequence');assert.equal((await status()).body.victoryRoadReason,'');assert.match((await status()).body.shop,/base Victory Road/);
  assert.equal((await attempt(s=>{s.phaseState['Kanto:G1'].currentPhase='shop';s.gymResults[0].momentumRewards=[];s.victoryRoad={rolls:[]};})).status,409);
  assert.equal((await attempt(s=>s.phaseState['Kanto:G1'].flowState='victoryRoad')).status,200);
  let g=read('sequence');const result=g.state.gymResults[0];
  // Trusted test receipts stand in for future V-owned reward resolvers. There
  // is deliberately no production command that manufactures these outcomes.
  g.victoryRoad={rolls:g.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,source:'base',resultId:result.id,series:'Kanto',gym:1,playerId:p.id,placement:result.placements.find(r=>r.playerId===p.id).rank,stage:'completed'})),entitlements:[{id:'extra',resultId:result.id,playerId:'p0',source:'test'}]};
  const persist=()=>store.write(path.join(root,'games','sequence.json'),g);
  persist();assert.match((await status()).body.shop,/entitlement/);
  g.victoryRoad.rolls.push({id:'extra',resultId:result.id,series:'Kanto',gym:1,playerId:'p0',placement:1,stage:'reward-pending'});persist();assert.match((await status()).body.shop,/additional/);
  g.victoryRoad.rolls.at(-1).stage='completed';persist();assert.match((await status()).body.shop,/Momentum Wheel/);
  result.momentumRewards.forEach(r=>{if(r.kind==='momentum-wheel')r.status='completed';});g.gymPayments.payments[0].result=structuredClone(result);persist();assert.equal((await status()).body.shop,'');
  g.gymEventEngine={schemaVersion:1,evaluations:[],procedures:[{id:'pending',series:'Kanto',gym:1,timing:'post-payout',status:'pending'}]};persist();assert.match((await status()).body.shop,/Gym Event/);
  assert.equal((await attempt(s=>{s.phaseState['Kanto:G1'].currentPhase='shop';s.postPayoutProcedures=[];})).status,409);
  g.gymEventEngine.procedures[0].status='resolved';persist();
  const entered=await attempt(s=>{s.phaseState['Kanto:G1'].currentPhase='shop';s.phaseState['Kanto:G1'].flowState='shopping';s.currentPhase='shop';});assert.equal(entered.status,200,JSON.stringify(entered.body));
});

test('F43 Gym 9 cannot skip Shopping or leave unresolved base/extra/ Momentum entitlements',()=>{
  const boundary=require('../post-payout-boundary'),g=seed('nine-boundary',9);
  const paid=require('../gym-payment-commands').execute(g,'host',{command:'pay',gymKey:'Kanto:G9',requestId:'nine',expectedVersion:1},'now').game;
  const next={...paid.state,series:'Johto',gym:1,phaseState:{'Johto:G1':{currentPhase:'start'}}};
  assert.match(boundary.snapshotConflict(paid,next),/Shopping/);
  paid.state.phaseState['Kanto:G9']={currentPhase:'shop',flowState:'endGym'};
  assert.match(boundary.snapshotConflict(paid,next),/base Victory Road/);
  const preview=require('../series-transition-preview').preview(paid,'Johto');assert.ok(preview.blockers.some(r=>r.includes('Victory Road')));
  const result=paid.state.gymResults[0];paid.victoryRoad={rolls:paid.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,playerId:p.id,resultId:result.id,series:'Kanto',gym:9,stage:'completed'}))};
  result.momentumRewards.filter(r=>r.kind==='momentum-wheel').forEach(r=>r.status='completed');
  paid.state.phaseState['Kanto:G9'].flowState='shopping';assert.match(boundary.snapshotConflict(paid,next),/Shopping/);
  paid.state.phaseState['Kanto:G9'].flowState='endGym';assert.equal(boundary.snapshotConflict(paid,next),'');
});

test('shared first receives full rewards for every winner and skips occupied ranks',async()=>{
  seed('ties',1,g=>{
    // Three 3-1 Trainers: A beats B, B beats C, C beats A; identical differential.
    const b=g.state.battleRecords.find(b=>b.player1Id==='p0'&&b.player2Id==='p2');
    b.winnerId='p2';b.player1Differential=-2;b.player2Differential=2;
  });
  assert.equal((await pay('ties')).status,200);
  const g=read('ties'),rows=g.state.gymResults[0].placements;
  assert.deepEqual(rows.map(r=>r.rank),[1,1,1,4,5]);
  assert.deepEqual(rows.slice(0,3).map(r=>r.placementSalary),[4000,4000,4000]);
  assert.deepEqual(g.state.players.slice(0,3).map(p=>p.sagaPoints),[3,3,3]);
  assert.deepEqual(g.state.players.map(p=>p.inventory.filter(i=>i.catalogId==='legacy-ticket').length),[1,1,1,0,0]);
  const before=structuredClone(g);assert.equal((await pay('ties')).body.duplicate,true);assert.deepEqual(read('ties'),before);
});

test('Gym ranking uses head-to-head before differential; shared ranks are independent of roster order',()=>{
  const rank=require('../gym-placement').rank;
  const rows=[{playerId:'a',wins:2,differential:-1},{playerId:'b',wins:2,differential:8},{playerId:'c',wins:0,differential:-7}];
  assert.deepEqual(rank(rows,[{player1Id:'a',player2Id:'b',winnerId:'a'}]).map(r=>r.playerId),['a','b','c']);
  const tied=['a','b','c'].map(playerId=>({playerId,wins:1,differential:0}));
  const cycle=[{player1Id:'a',player2Id:'b',winnerId:'a'},{player1Id:'b',player2Id:'c',winnerId:'b'},{player1Id:'a',player2Id:'c',winnerId:'c'}];
  assert.ok(rank(tied,cycle).every(r=>r.rank===1&&r.sharedPlacement));
  assert.ok(rank(tied.reverse(),cycle).every(r=>r.rank===1&&r.sharedPlacement));
  tied.find(r=>r.playerId==='a').differential=2;
  assert.deepEqual(rank(tied,cycle).map(r=>r.rank),[1,2,2]);
});

test('updated Gym mini-table uses current Gym only and does not repeat head-to-head for a smaller tied subset',()=>{
  const rank=require('../gym-placement').rank;
  const rows=['a','b','c','d'].map(playerId=>({playerId,wins:2,differential:playerId==='b'?4:0}));
  const battles=[['a','b','a'],['a','c','a'],['a','d','d'],['b','c','b'],['b','d','b'],['c','d','c']]
    .map(([player1Id,player2Id,winnerId])=>({player1Id,player2Id,winnerId,series:'Kanto',gym:2}));
  battles.push(...Array.from({length:10},()=>({player1Id:'c',player2Id:'a',winnerId:'c',series:'Kanto',gym:1})));
  const ranked=rank(rows,battles,{series:'Kanto',gym:2});
  assert.deepEqual(ranked.map(r=>[r.playerId,r.rank]),[['b',1],['a',2],['c',3],['d',3]]);
});

test('Momentum pays after decay, awards every reached threshold, and retry retains the same entitlements',async()=>{
  seed('momentum',2,g=>{
    g.state.players[4].momentum=6;
    g.state.gymResults=[{id:'previous',series:'Kanto',gym:1,finalizedAt:'2026-11-20',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1,wins:0,record:'0-0'}))}];
  });
  assert.equal((await pay('momentum')).status,200);
  const g=read('momentum'),row=g.state.gymResults[0].placements.find(p=>p.playerId==='p4');
  assert.equal(row.momentumDecay,5);assert.equal(row.momentumChange,4);assert.equal(row.momentumAfter,5);
  const rewards=g.state.gymResults[0].momentumRewards.filter(r=>r.playerId==='p4');
  assert.deepEqual(rewards.map(r=>r.threshold),[2,3,5]);assert.ok(rewards.every(r=>r.status==='pending'));
  assert.equal(g.state.players[4].momentum,5);
  assert.equal((await pay('momentum')).body.duplicate,true);assert.deepEqual(read('momentum'),g);
  const result=g.state.gymResults[0];
  g.victoryRoad={rolls:g.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,playerId:p.id,resultId:result.id,series:'Kanto',gym:2,stage:'completed'}))};
  const next=structuredClone(g.state);next.currentPhase='shop';next.phaseState['Kanto:G2'].currentPhase='shop';
  assert.match(require('../post-payout-boundary').snapshotConflict(g,next),/Momentum Wheel/);
});

test('new payment and authoritative Purge commit atomically; missing participant prevents the entire payment',()=>{
  const game=require('./referee-response-fixture').undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
  game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
  Object.assign(event.payload,{tokenId:'purge-curse',effectContractId:'purge-curse',tokenName:'Purge Curse',responsesAllowed:false,targetPokemonId:'',speciesName:'',targetPlayerId:'',targetType:'table',targetScope:'tableWide'});
  Object.assign(spent,{tokenDefinitionId:'purge-curse',tokenName:'Purge Curse'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'purge-curse',name:'Purge Curse'});
  game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
  require('./rival-infamy-fixture')(game);
  const declared=require('../referee-auto-resolution').advance(game,'root','2026-11-21T14:00:00Z');assert.equal(declared.waiting,'',declared.error);
  assert.equal(declared.game.state.classStateByPlayerId.a.infamy,undefined);
  const g=declared.game;require('./revenge-test-fixture').prepare(g,'a','b');
  g.members=[{userId:'host',role:'owner'}];g.state.gymResults=[];g.state.currentPhase='battle-results';g.state.phaseState['Kanto:G1']={currentPhase:'battle-results'};
  g.state.battleRecords.forEach(b=>{b.player1Differential=2;b.player2Differential=-2;});
  g.state.players.forEach(p=>{p.sagaPoints=0;p.momentum=0;p.badgePoints=0;p.balance=1000;});
  const api=require('../gym-payment-commands'),command={command:'pay',gymKey:'Kanto:G1',expectedVersion:g.version,requestId:'purge-pay'};g.state.players.find(p=>p.id==='b').perks=['Insurance Fraud'];const before=structuredClone(g);
  const result=api.execute(g,'host',command,'2026-11-21T14:01:00Z');assert.equal(result.ok,true,result.reason);
  assert.equal(result.game.state.pokemonRecords.filter(p=>p.unrecoverable).length,18);
  assert.deepEqual([...result.game.state.classStateByPlayerId.a.infamy.credited].sort(),['b','c']);
  const lossGame=structuredClone(g);
  for(const b of lossGame.state.battleRecords)if(b.player1Id==='a'){
    b.winnerId=b.player2Id;b.player1Differential=-2;b.player2Differential=2;
  }
  const loss=api.execute(lossGame,'host',command,'now');
  assert.ok(loss.ok,loss.reason);
  assert.equal(loss.game.state.classStateByPlayerId.a.infamy.current,0);
  const back=api.execute(JSON.parse(JSON.stringify(loss.game)),'host',{command:'undo',gymKey:'Kanto:G1',expectedVersion:loss.game.version,requestId:'reverse',paymentId:loss.game.gymPayments.payments[0].id},'later');
  assert.ok(back.ok,back.reason);
  assert.deepEqual(back.game.state.classStateByPlayerId,g.state.classStateByPlayerId);
  assert.equal(result.game.state.moneyLedger.filter(r=>r.paymentId).length,3);assert.equal(result.game.gymPayments.payments[0].purgePatch.log.length,1);
  assert.deepEqual(g,before);
  assert.deepEqual(result.game.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').map(r=>[r.playerId,r.amount]),[['b',3000]]);
  const paid=result.game,payment=paid.gymPayments.payments[0],reverseCommand={command:'undo',gymKey:'Kanto:G1',expectedVersion:paid.version,requestId:'purge-undo',paymentId:payment.id};
  const reversed=api.execute(paid,'host',reverseCommand,'2026-11-21T14:02:00Z');assert.equal(reversed.ok,true,reversed.reason);
  assert.ok(!reversed.game.state.moneyLedger.some(r=>r.sourceType==='insurance-fraud'));
  assert.deepEqual(reversed.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(reversed.game.state.players,g.state.players);
  assert.deepEqual(reversed.game.state.lingeringStatuses,g.state.lingeringStatuses);assert.deepEqual(reversed.game.state.interactionEvents,g.state.interactionEvents);
  assert.equal(reversed.game.state.log.filter(r=>r.type==='purge-post-battle').length,1);assert.equal(reversed.game.state.moneyLedger.filter(r=>r.sourceType==='gym-payout-reversal').length,3);
  const dependent=structuredClone(paid);dependent.state.pokemonRecords[0].status='Active';const dependencyBefore=structuredClone(dependent);
  assert.equal(api.execute(dependent,'host',reverseCommand,'now').ok,false);assert.deepEqual(dependent,dependencyBefore);
  const broken=structuredClone(g);broken.state.pokemonRecords.pop();const original=structuredClone(broken);
  assert.equal(api.execute(broken,'host',command,'now').ok,false);assert.deepEqual(broken,original);
});

test('new Saga Point threshold creates a saved Perk offer only once',async()=>{
  seed('perk',1,g=>{g.state.players[0].sagaPoints=6;});assert.equal((await pay('perk')).status,200);
  const g=read('perk');assert.equal(g.state.players[0].sagaPoints,9);
  assert.equal(g.state.perkSystem.pendingRolls.filter(r=>r.playerId==='p0').length,1);
  assert.equal((await pay('perk')).body.duplicate,true);assert.deepEqual(read('perk').state.perkSystem,g.state.perkSystem);
});

for(const access of ['primary','copied','suppressed','lost'])test('Research Mentor automatic Gym payout and undo with '+access+' access',async()=>{
  const id='mentor-'+access,anchor=access==='lost'?14:8;
  const original=seed(id,1,g=>{
    const s=g.state,p=s.players[0];
    p.sagaPoints=access==='lost'?19:11;
    if(access==='copied')require('./double-major-test-fixture')(s,p.id,'Professor');
    else if(access!=='lost')p.trainerClass='Professor';
    if(access==='suppressed')s.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G1',status:'active'}];
    s.perkSystem={highestThresholdAwardedByPlayerId:{[p.id]:anchor},pendingRolls:[],assignments:[]};
  });
  const paid=await pay(id);assert.equal(paid.status,200,JSON.stringify(paid.body));
  const s=read(id).state,offers=s.perkSystem.pendingRolls.filter(r=>r.playerId==='p0');
  assert.deepEqual(offers.map(r=>r.sagaPointThreshold),access==='suppressed'?[]:[access==='lost'?22:14]);
  assert.equal((await pay(id)).body.duplicate,true);
  assert.deepEqual(read(id).state.perkSystem,s.perkSystem);
  const reversed=await undo(id);
  if(offers.length){
    assert.equal(reversed.status,409);assert.match(reversed.body.error,/random Perk offers/);
    assert.deepEqual(read(id).state.perkSystem,s.perkSystem);
  }else{
    assert.equal(reversed.status,200,JSON.stringify(reversed.body));
    assert.deepEqual(read(id).state.perkSystem,original.state.perkSystem);
  }
});
test('ordinary room save awards the reached Professor threshold once',async()=>{
  const id='mentor-save';
  seed(id,1,g=>{
    Object.assign(g.state.players[0],{trainerClass:'Professor',sagaPoints:14});
    g.state.perkSystem={highestThresholdAwardedByPlayerId:{p0:8},pendingRolls:[],assignments:[]};
  });
  async function save(){
    const route='/api/games/'+id+'/state',snapshot=await request(route,null,'host','GET');
    assert.equal(snapshot.status,200);
    const r=await request(route,{state:snapshot.body.state,expectedVersion:snapshot.body.version},'host','PUT');
    assert.equal(r.status,200,JSON.stringify(r.body));return read(id);
  }
  const saved=await save();
  const offers=saved.state.perkSystem.pendingRolls.filter(r=>r.playerId==='p0');
  assert.deepEqual(offers.map(r=>r.sagaPointThreshold),[14]);
  assert.deepEqual((await save()).state.perkSystem,saved.state.perkSystem);
});

test('catch-up uses the Series points leader and top-two streaks still reward shared ranks',()=>{
  const g=seed('series-leader',3);
  g.state.players[1].seriesPerformance=[{label:'Kanto',sagaPoints:20}];
  g.state.gymResults=[{id:'prior',series:'Kanto',gym:2,finalizedAt:'then',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i<2?1:i+1,wins:i===0?8:0,record:i===0?'8-0':'0-4'}))}];
  const result=require('../gym-payment-calculation').inputs(g.state);
  assert.equal(result.placements.find(r=>r.playerId==='p4').momentumChange,4,'two bottom finishes; no catch-up to a non-leading Trainer');
  assert.deepEqual(result.placements.slice(0,2).map(r=>r.topTwoBonus),[1,1]);
});

test('Advance Payment reduces finalized Gym income, persists evidence and corrects exact balances through HTTP',async()=>{
 const original=seed('advance-income',2,g=>require('./advance-payment-fixture')(g.state,'p0'));const gross=require('../gym-payment-calculation').inputs({...original.state,lingeringStatuses:[]}).placements.find(p=>p.playerId==='p0').totalGymPayout;
 assert.equal((await pay('advance-income')).status,200);const g=read('advance-income');assert.equal(g.state.players[0].balance,1000+Math.floor(gross/10)*5);assert.equal(g.state.moneyLedger.find(m=>m.playerId==='p0').grossAmount,gross);assert.equal((await pay('advance-income')).body.duplicate,true);assert.equal((await undo('advance-income')).status,200);assert.equal(read('advance-income').state.players[0].balance,1000);
});


test('Rich Kid winner charge restores through payment HTTP, retry, correction and re-payment',async()=>{
 const id='rich-winner';seed(id,1,g=>{Object.assign(g.state.players[0],{trainerClass:'Rich Kid',trainerClassInstanceId:'rich'});g.state.classStateByPlayerId={p0:{className:'Rich Kid',instanceId:'rich',premiumSelectionCharges:0}};});
 assert.equal((await pay(id,{},'guest')).status,403);let r=await pay(id);assert.equal(r.status,200,JSON.stringify(r.body));let g=read(id);assert.equal(g.state.classStateByPlayerId.p0.premiumSelectionCharges,1);assert.equal(g.gymPayments.payments[0].classRewardPatch[0].before,0);assert.match(g.gymPayments.payments[0].log.item,/Premium Selection/);
 assert.equal((await pay(id)).body.duplicate,true);assert.equal(read(id).state.classStateByPlayerId.p0.premiumSelectionCharges,1);
 const forged=structuredClone(g.state);forged.classStateByPlayerId.p0.premiumSelectionCharges=2;assert.equal((await request('/api/games/'+id+'/state',{state:forged,expectedVersion:g.version},'host','PUT')).status,409);
 r=await undo(id);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(read(id).state.classStateByPlayerId.p0.premiumSelectionCharges,0);assert.equal((await undo(id)).body.duplicate,true);
 r=await pay(id,{requestId:'repay'});assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(read(id).state.classStateByPlayerId.p0.premiumSelectionCharges,1);
});

test('Pokémon Auction uses paid cash, settles sold and unsold lots and reverses exact awards',async()=>{
 const id='auction',gymKey='Kanto:G1';
 seed(id,1,g=>{
   g.state.players.forEach((p,i)=>p.siteUserId=i===1?'guest':'host');g.members.push({userId:'guest',role:'player',playerId:'p1'});
   g.gymEventEngine={evaluations:[],procedures:[{id,eventId:'pokemon-auction',timing:'post-payout',gym:1,series:'Kanto',status:'scheduled'}]};
 });
 let seq=0;
 const send=(command,extra={},user='host')=>request('/api/games/'+id+'/pokemon-auction',{command,gymKey,requestId:'auction-'+(++seq),expectedVersion:read(id).version,...extra},user);
 const ok=async(command,extra,user)=>{const r=await send(command,extra,user);assert.equal(r.status,200,r.body.error);return r;};
 assert.equal((await send('auction-start')).status,409);
 assert.equal((await pay(id)).status,200);
 const balances=read(id).state.players.map(p=>p.balance);
 await ok('auction-start');
 const pool=read(id).state.pokemonAuction.pool;
 assert.equal(new Set(pool).size,3);
 assert.equal((await send('auction-bid',{playerId:'p0',amount:499})).status,409);
 assert.equal((await send('auction-bid',{playerId:'p0',amount:balances[0]+1})).status,409);
 await ok('auction-bid',{playerId:'p0',amount:1500,requestId:'bid'});
 assert.equal((await ok('auction-bid',{playerId:'p0',amount:1500,requestId:'bid'})).body.duplicate,true);
 assert.equal((await send('auction-pass',{playerId:'p1'})).status,403);
 await ok('auction-bid',{playerId:'p1',amount:2000},'guest');
 for(const playerId of ['p2','p3','p4','p0'])await ok('auction-pass',{playerId});
 let g=read(id);
 assert.equal(g.state.players[1].balance,balances[1]-2000);
 assert.equal(g.state.pokemonRecords[0].name,pool[0]);assert.equal(g.state.pokemonRecords[0].effectBuffs.at(-1).amount,1);
 for(let i=0;i<10;i++){
   const playerId=g.state.pokemonAuction.turn;
   await ok('auction-pass',{playerId},playerId==='p1'?'guest':'host');g=read(id);
 }
 assert.ok(g.state.pokemonAuction.completed);
 assert.equal(g.state.pokemonRecords.length,1);
 await ok('auction-undo');assert.equal(read(id).state.pokemonAuction.completed,false);
 await ok('auction-restart');g=read(id);
 assert.deepEqual(g.state.players.map(p=>p.balance),balances);
 assert.equal(g.state.pokemonRecords.length,0);
 assert.deepEqual(g.state.pokemonAuction.pool,pool);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal((await send('auction-start')).status,409);
 const replay=await pay(id,{requestId:'repay'});assert.equal(replay.status,200,replay.body.error);
 assert.deepEqual(read(id).state.pokemonAuction.pool,pool);
});

test('Victory Road Choice uses one chosen base Gate and keeps forfeitures and extra rolls independent',async()=>{
 const id='gate-choice',gymKey='Kanto:G1',route='/api/games/'+id+'/victory-road';
 seed(id,1,g=>{
   for(const p of g.state.players)p.siteUserId='host';
   g.state.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player',playerId:'p1'});
   g.gymEventEngine={evaluations:[],procedures:[{id:'choice-event',eventId:'victory-road-choice',series:'Kanto',gym:1,timing:'victory-road',status:'scheduled'}]};
 });
 assert.equal((await pay(id)).status,200);
 const initial=read(id);
 initial.state.phaseState[gymKey].flowState='victoryRoad';
 initial.victoryRoad=require('../victory-road-entitlements').issueExtra(initial,{sourceId:'extra',playerId:'p2'},'now');
 store.write(path.join(root,'games',id+'.json'),initial);
 let seq=0;
 const send=(command,playerId,extra={},user='host')=>request(route,{command,playerId,requestId:'choice-'+(++seq),expectedVersion:read(id).version,...extra},user);
 assert.equal((await send('start','p0')).status,409);
 assert.equal((await send('choose-event-gate','p1',{gateId:'training'})).status,403);
 assert.equal((await send('choose-event-gate','p0',{gateId:'chaos'})).status,409);
 const extra=initial.victoryRoad.entitlements.find(e=>e.source==='extra');
 const extraResult=require('../victory-road-ledger').start(initial,{playerId:'p2',requestId:'extra-spin',entitlementId:extra.id,expectedVersion:initial.version},{now:'now',random:()=>0});
 assert.ok(extraResult.ok,extraResult.reason);assert.equal(extraResult.roll.choiceEventId,undefined);assert.equal(extraResult.roll.gateAcceptedAt,undefined);
 const forfeited=structuredClone(initial);
 forfeited.victoryRoad.entitlements.find(e=>e.playerId==='p2'&&e.source==='base').status='forfeited';
 require('../event-victory-road-choice').project(forfeited);
 assert.ok(!forfeited.state.victoryRoadChoice.participants.includes('p2'));
 const lock=await send('choose-event-gate','p0',{gateId:'training',requestId:'lock'});assert.equal(lock.status,200,lock.body.error);
 assert.equal((await send('choose-event-gate','p0',{gateId:'training',requestId:'lock'})).body.duplicate,true);
 assert.equal((await send('restart-event-gates','p0')).status,200);
 assert.deepEqual(read(id).state.victoryRoadChoice.choices,{});
 const runtime=require('../victory-road-runtime');
 for(const p of initial.state.players){
   const gateId=p.id==='p0'?'training':runtime.gatePool(runtime.qualification(initial.state,p.id).placement)[0].id;
   const response=await send('choose-event-gate',p.id,{gateId},p.id==='p1'?'guest':'host');
   assert.equal(response.status,200,response.body.error);
 }
 assert.equal(read(id).gymEventEngine.procedures[0].status,'completed');
 const started=await send('start','p0');assert.equal(started.status,201,started.body.error);
 assert.equal(started.body.roll.gateId,'training');assert.ok(started.body.roll.gateAcceptedAt);
 assert.equal((await send('reopen-event-gate','p0')).status,409);
 const spin={rollId:started.body.roll.id,spinStage:'gate'};
 assert.equal((await send('reroll-spin','p0',spin)).status,409);
 const drawn=await send('draw-reward','p0',spin);assert.equal(drawn.status,200,drawn.body.error);
 assert.equal((await send('draw-reward','p0',spin)).status,409);
 assert.ok(read(id).victoryRoad.rolls.find(r=>r.id===spin.rollId).sliceId);
});

test('claimed Income Perk doubles Rival Battle cash through payment, retry and undo',async()=>{
 const id='income-perk-payment';
 seed(id,3,g=>{
   const choices=require('../team-access-context').perkDefinitions.filter(d=>['income-perk','ace-slot','undertaker'].includes(d.id))
     .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
   g.state.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices,claimed:false}]};
   Object.assign(g.state.battleRecords[0],{winnerId:'p1',player1Differential:-2,player2Differential:2});
 });
 const claim=await request('/api/games/'+id+'/perk',{command:'claim',playerId:'p0',rollId:'offer',perkId:'income-perk',requestId:'claim',expectedVersion:read(id).version});
 assert.equal(claim.status,200,JSON.stringify(claim.body.error));
 const before=read(id),normalCash=3*1250+500;
 for(const mode of ['suppressed','replaced','expired']){
   const state=structuredClone(before.state),assignment=state.perkSystem.assignments[0];
   if(mode==='suppressed')require('../token-control-effects').resolveColdWave(state,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
   if(mode==='expired')Object.assign(assignment,{vendingTemporary:true,series:'Kanto',gym:1});
   if(mode==='replaced')assignment.status='replaced';
   assert.equal(require('../gym-payment-calculation').inputs(state).placements.find(p=>p.playerId==='p0').winBonus,normalCash,mode);
 }
 assert.equal((await pay(id)).status,200);
 const saved=read(id),row=saved.state.gymResults[0].placements.find(p=>p.playerId==='p0');
 assert.equal(row.winBonus,normalCash*2);
 assert.equal(row.totalGymPayout,row.placementSalary+row.momentumMoney+normalCash*2);
 assert.equal(saved.state.moneyLedger.find(r=>r.playerId==='p0').incomePerkBonus,normalCash);
 assert.equal((await pay(id)).body.duplicate,true);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,before.state.players);
});

test('Battle Pass, Hype Sponsor, Fresh Rotation and Stubborn settle from completed battles and exact parties',async()=>{
 const id='party-and-battle-perks',team=ids=>({locked:true,lockedSlots:ids.map(id=>({pokemonRecordId:id,selectedBattleSpecies:'Gible'}))});
 const g=seed(id,3,game=>{
   const s=game.state;
   for(const player of s.players.slice(0,2))player.perks=['Battle Pass','Hype Sponsor','Fresh Rotation','Stubborn','Income Perk'];
   const original=['a','b','c','d','e','f'],other=original.map(id=>'other-'+id);
   s.battleTeams={'Kanto:G2':{p0:team(original),p1:team(other)},'Kanto:G3':{p0:team([...original].reverse()),p1:team([...other.slice(0,3),'new1','new2','new3'])}};
   for(const battle of s.battleRecords.filter(b=>b.player1Id==='p0').slice(0,2))Object.assign(battle,{player1Differential:6,player2Differential:-6});
   s.battleRecords.push({...s.battleRecords.find(b=>b.player1Id==='p1'),id:'undone-sweep',player1Differential:6,player2Differential:-6,undone:true});
 });
 const result=await pay(id);assert.equal(result.status,200,result.body.error);
 const saved=read(id),rows=saved.state.gymResults[0].placements;
 const expected=[{'battle-pass':2600,'hype-sponsor':2000,stubborn:2500},{'battle-pass':2300,'fresh-rotation':2000}];
 for(const [index,bonuses] of expected.entries()){
   const row=rows.find(r=>r.playerId==='p'+index),awards=row.perkPayout;
   assert.deepEqual(Object.fromEntries(awards.map(r=>[r.perkId,r.amount])),bonuses);
   assert.deepEqual(saved.state.moneyLedger.find(r=>r.playerId===row.playerId).perkPayout,awards);
   assert.equal(row.totalGymPayout,row.salary+row.momentumMoney+Object.values(bonuses).reduce((a,b)=>a+b,0));
 }
 assert.equal((await pay(id)).body.duplicate,true);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,g.state.players);
 const perks=require('../perk-runtime'),s=structuredClone(g.state),awards=()=>perks.gymResultPerks(s,'p0',s.battleRecords);
 require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 assert.deepEqual(awards().awards,[]);
 s.lingeringStatuses=[];s.players[0].perks=['Fresh Rotation','Stubborn'];
 s.battleTeams['Kanto:G3'].p0=team(['a','b','c','d','new1','new2']);
 assert.deepEqual(awards().awards,[]);
 s.seriesOrder=['Johto','Kanto'];s.gym=1;s.battleTeams['Johto:G9']=s.battleTeams['Kanto:G2'];s.battleTeams['Kanto:G1']=s.battleTeams['Johto:G9'];
 assert.equal(awards().awards[0].perkId,'stubborn');
 s.seriesOrder=['Kanto'];assert.deepEqual(awards(),{awards:[]});
 s.gym=3;delete s.battleTeams['Kanto:G2'];assert.equal(awards().pending,true);
 const archiveId='archived-party-perk';seed(archiveId,3,game=>{
   const state=game.state,ids=state.players.map(p=>p.id),six=id=>Array.from({length:6},(_,i)=>id+'-'+i);
   state.players[0].perks=['Stubborn','Homegrown'];
   state.pokemonRecords=six('p0').map(id=>({id,trainerId:'p0',name:'Abra',status:'Active',rosterType:'Active'}));
   state.battleTeams={'Kanto:G3':{p0:team(six('p0'))}};
   state.phaseState['Kanto:G2']={currentPhase:'shop'};
   state.battleRecords.push(...state.battleRecords.map(b=>({...b,id:'prior-'+b.id,gym:2,
     player1Pokemon:six(b.player1Id).map(pokemonId=>({pokemonId})),player2Pokemon:six(b.player2Id).map(pokemonId=>({pokemonId}))})));
   game.battlePreparationReceipts=[{gymId:'Kanto:G2',requestId:'old-preview',broughtPokemonByPlayer:ids.map(playerId=>({playerId,pokemonIds:six(playerId)}))}];
 });
 const archived=await pay(archiveId);assert.equal(archived.status,200,archived.body.error);
 assert.equal(read(archiveId).state.gymResults[0].placements.find(row=>row.playerId==='p0').perkPayout[0].amount,2500);
 assert.deepEqual(read(archiveId).state.pokemonRecords.map(p=>p.effectBuffs.map(buff=>buff.perkId)),Array.from({length:6},()=>['homegrown']));

});

test('Type Sponsor, Matching Outfits and Budget Build settle once from locked forms, held Items and Natural Tier',async()=>{
 const id='locked-party-perks',g=seed(id,3,game=>{
   game.state.players[0].perks=['Type Sponsor','Matching Outfits','Budget Build'];
   game.state.battleTeams={'Kanto:G3':{p0:{locked:true,lockedSlots:['Bulbasaur','Oddish','Bellsprout'].map((name,i)=>({
     pokemonRecordId:'member-'+i,selectedBattleSpecies:name,committedSpeciesAtLock:'Garchomp',assignedBadgePoints:5,
     effectiveTierCap:'Master',setSnapshot:{item:'Leftovers',itemInventoryItemId:'copy-'+i}
   }))}}};
 });
 const calculate=require('../gym-payment-calculation').inputs;
 const awards=s=>calculate(s).placements.find(r=>r.playerId==='p0').perkPayout || [];
 const expected=['type-sponsor','matching-outfits','budget-build'];
 assert.deepEqual(awards(g.state).map(r=>r.perkId),expected);
 const r=await pay(id);assert.equal(r.status,200,r.body.error);
 const saved=read(id),row=saved.state.gymResults[0].placements.find(r=>r.playerId==='p0');
 assert.equal(row.totalGymPayout,row.salary+row.momentumMoney+7000);
 assert.deepEqual(saved.state.moneyLedger.find(r=>r.playerId==='p0').perkPayout,row.perkPayout);
 assert.doesNotMatch(JSON.stringify(row.perkPayout),/Leftovers|member-|Bulbasaur/);
 assert.equal((await pay(id)).body.duplicate,true);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,g.state.players);
 const s=structuredClone(g.state),team=s.battleTeams['Kanto:G3'].p0,slots=team.lockedSlots;
 slots[2].selectedBattleSpecies='Garchomp';slots[2].setSnapshot.item='Life Orb';
 assert.deepEqual(awards(s),[]);
 slots[2].adaptiveLoadout=true;slots[2].adaptiveSets=[{item:'Life Orb'},{item:'Leftovers'}];
 team.adaptiveSelections=Object.fromEntries(s.battleRecords.filter(b=>b.player1Id==='p0').map(b=>[b.id,{setIndex:0}]));
 assert.deepEqual(awards(s),[]);
 team.adaptiveSelections[s.battleRecords[0].id].setIndex=1;
 assert.deepEqual(awards(s).map(r=>r.perkId),['matching-outfits']);
 slots.forEach(slot=>{delete slot.adaptiveLoadout;slot.setSnapshot.item='';});
 assert.deepEqual(awards(s),[]);
 slots[2].selectedBattleSpecies='unknown-party-perk-species';
 assert.throws(()=>awards(s),/Battle Party evidence/);
 require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 assert.deepEqual(awards(s),[]);
});
test('Close Game and Last Place Luck pay once before Momentum cash using shared post-Gym Series ranks',async()=>{
 const id='momentum-perks',g=seed(id,3,game=>{
   for(const p of game.state.players){p.perks=['Close Game','Last Place Luck'];p.momentum=5;}
   for(const b of game.state.battleRecords){b.player1Differential=1;b.player2Differential=-1;}
 });
 const r=await pay(id);assert.equal(r.status,200,r.body.error);
 const saved=read(id),rows=saved.state.gymResults[0].placements;
 for(const [i,row] of rows.entries()){
   const close=i>0,luck=i>=3;
   assert.deepEqual((row.perkPayout||[]).map(a=>a.perkId),[...(close?['close-game']:[]),...(luck?['last-place-luck']:[])]);
   const momentum=(i===3?1:i===4?2:0)+Number(close)+Number(luck);
   assert.equal(row.momentumAfter,momentum);
   assert.equal(row.totalGymPayout,row.salary+momentum*500+(close?1000:0));
   assert.equal(saved.state.players[i].momentum,momentum);
 }
 assert.equal((await pay(id)).body.duplicate,true);
 assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,g.state.players);
 const s=g.state;s.players[4].seriesPerformance=[{label:'Kanto',sagaPoints:50}];
 const calculate=()=>require('../gym-payment-calculation').inputs(s).placements;
 assert.equal(calculate()[4].perkPayout.some(r=>r.perkId==='last-place-luck'),false);
 assert.ok(calculate()[2].perkPayout.some(r=>r.perkId==='last-place-luck'));
 require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'p3',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 assert.equal(calculate()[3].perkPayout,undefined);
});
test('Fan Favorite settles Saga KO leaders for current owners once and preserves the fifth-place tiebreak',async()=>{
 const id='fan-favorite',g=seed(id,3,game=>{
   const s=game.state;s.players.forEach(p=>p.perks=['Fan Favorite']);
   s.pokemonRecords=['p1','p0','p0','p1','p3','p4','p2'].map((trainerId,i)=>({id:'mon'+i,name:'Species '+i,trainerId,status:i===3?'Released':'Active'}));
   const battle={...s.battleRecords[0],id:'previous-series',series:'Johto',gym:9};
   battle.player1Pokemon=[{pokemonId:'mon0',kos:6},{pokemonId:'mon1',kos:5},{pokemonId:'mon2',kos:4}];
   battle.player2Pokemon=[{pokemonId:'mon3',kos:3},{pokemonId:'mon4',kos:2}];
   s.battleRecords.push(battle,{...battle,id:'reversed',undone:true,player1Pokemon:[{pokemonId:'mon6',kos:50}],player2Pokemon:[]});
   s.battleRecords[0].player1Pokemon=[{pokemonId:'mon5',kos:2}];
 });
 const r=await pay(id);assert.equal(r.status,200,r.body.error);
 const paid=read(id),awarded=paid.state.gymResults[0].placements.filter(row=>row.perkPayout);
 assert.deepEqual(awarded.map(r=>r.playerId),['p0','p1','p4']);
 for(const row of awarded){
   assert.deepEqual(row.perkPayout,[{perkId:'fan-favorite',name:'Fan Favorite',amount:1500}]);
   assert.deepEqual(paid.state.moneyLedger.find(l=>l.playerId===row.playerId).perkPayout,row.perkPayout);
 }
 assert.equal((await pay(id)).body.duplicate,true);assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,g.state.players);
 const s=g.state;s.pokemonRecords[0].trainerId='p2';
 require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 assert.deepEqual(require('../gym-payment-calculation').inputs(s).placements.filter(row=>row.perkPayout).map(row=>row.playerId),['p2','p4']);
});
for(const [perkId,amount] of [['fan-favorite',1500],['interest',2000],['fair-play-bonus',2000]])test('Claimed '+perkId+' follows its assignment through payout and replacement',async()=>{
 const id=perkId+'-claim';
 seed(id,3,game=>{
   const s=game.state,choices=require('../team-access-context').perkDefinitions.filter(d=>[perkId,'matching-outfits','budget-build'].includes(d.id))
     .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
   s.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices,claimed:false}]};
   s.pokemonRecords=[{id:'ace',name:'Gible',trainerId:'p0',status:'Active'}];
   s.battleRecords[0].player1Pokemon=[{pokemonId:'ace',kos:2}];
 });
 const claim=await request('/api/games/'+id+'/perk',{command:'claim',playerId:'p0',rollId:'offer',perkId,requestId:'claim',expectedVersion:read(id).version});
 assert.equal(claim.status,200,claim.body.error);
 const before=read(id);
 assert.equal((await pay(id)).status,200);
 assert.equal(read(id).state.gymResults[0].placements[0].perkPayout[0].amount,amount);
 assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.players,before.state.players);
 for(const patch of [{status:'replaced'},{vendingTemporary:true,series:'Kanto',gym:1}]){
   const s=structuredClone(before.state);Object.assign(s.perkSystem.assignments[0],patch);
   assert.equal(require('../gym-payment-calculation').inputs(s).placements[0].perkPayout,undefined);
 }
});
test('Secret Badge claim funds a server team lock without banking a permanent point',async()=>{
 const id='secret-badge-lock',key='Kanto:G1';
 seed(id,1,g=>{
   const s=g.state;s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
   s.players[0].badgePoints=0;
   s.pokemonRecords=[{id:'ivy',name:'Ivysaur',trainerId:'p0',status:'Active',rosterType:'Active'}];
   s.teambuilder={activeBuildByPlayerId:{p0:'draft'},buildsByPlayerId:{p0:[{id:'draft',playerId:'p0',series:'Kanto',gym:1,slots:[{pokemonRecordId:'ivy',assignedBadgePoints:1,moves:['Tackle'],ability:'Overgrow'}]}]}};
   prepareOtherTrainers(s);
   const choices=require('../team-access-context').perkDefinitions.filter(d=>['secret-badge','ace-slot','reserve-captain'].includes(d.id)).map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
   s.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices,claimed:false}]};
 });
 const send=(route,body,user='host')=>request('/api/games/'+id+'/'+route,{playerId:'p0',expectedVersion:read(id).version,...body},user);
 const lock={command:'submit-team',gymId:key,buildId:'draft',requestId:'lock'};
 assert.equal((await send('player-teams',lock)).status,409);
 const claim=await send('perk',{command:'claim',rollId:'offer',perkId:'secret-badge',requestId:'claim'});assert.equal(claim.status,200,claim.body.error);
 const claimed=read(id),budget=s=>require('../perk-runtime').effectiveBadgePoints(s,s.players[0]);
 assert.equal(budget(claimed.state),1);
 const decision=claimed.undoFoundation.decisions.find(d=>d.type==='undoPerkDecision');
 const reversed=await send('undo',{command:'undo',decisionId:decision.id,requestId:'undo-claim'});assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(budget(read(id).state),0);
 const again=await send('perk',{command:'claim',rollId:'offer',perkId:'secret-badge',requestId:'claim-again'});assert.equal(again.status,200,again.body.error);
 const result=await send('player-teams',lock);assert.equal(result.status,200,result.body.error);
 assert.equal((await send('player-teams',lock)).body.duplicate,true);
 await confirmOtherTrainers(id,key);
 const saved=read(id),locked=saved.state.battleTeams[key].p0;
 assert.equal(locked.lockedSlots[0].assignedBadgePoints,1);assert.equal(saved.state.players[0].badgePoints,0);
 for(const change of [s=>s.perkSystem.assignments[0].status='replaced',s=>Object.assign(s.perkSystem.assignments[0],{vendingTemporary:true,series:'Johto',gym:1}),s=>require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:1})]){
   const s=structuredClone(saved.state);change(s);assert.equal(budget(s),0);
   assert.deepEqual(s.battleTeams[key].p0,locked);
   assert.equal(require('../server-team-rules').buildLockedTeam(s,'p0',s.teambuilder.buildsByPlayerId.p0[0],new Date().toISOString()).ok,false);
 }
});
test('Badge Master and Comeback Kid grant Series Badges and settle Momentum once',async()=>{
 const id='perk-badge-results',g=seed(id,9,game=>{
   const s=game.state;
   s.players.forEach(p=>p.perks=['Badge Master','Comeback Kid']);
   const prior=(series,gym,wins,undone=false)=>({series,gym,undone,finalizedAt:'before',placements:[{playerId:'p0',record:wins+'-0'}]});
   s.gymResults=[prior('Kanto',7,2),prior('Johto',1,1),prior('Kanto',6,1,true)];
 });
 const r=await pay(id);assert.equal(r.status,200,r.body.error);
 const saved=read(id),rows=saved.state.gymResults.find(x=>x.paymentId).placements;
 assert.deepEqual(rows.map(row=>row.perkBadgePoints),[2,1,0,1,1]);
 assert.deepEqual(rows.map(row=>row.momentumAfter),[0,0,0,2,4]);
 for(const [i,row] of rows.entries()){
   assert.equal(saved.state.players[i].badgePoints,g.state.players[i].badgePoints+row.perkBadgePoints);
   assert.equal(row.totalGymPayout,row.salary+row.momentumAfter*500);
   assert.deepEqual(saved.state.moneyLedger.find(l=>l.playerId===row.playerId).perkPayout,row.perkPayout);
 }
 assert.equal((await pay(id)).body.duplicate,true);assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.players,g.state.players);
 const s=g.state;
 for(const id of ['p0','p4'])require('../token-control-effects').resolveColdWave(s,{targetPlayerId:id,choiceKind:'perks',sourceEffectId:'suppress-'+id},{series:'Kanto',gym:9});
 const suppressed=require('../gym-payment-calculation').inputs(s).placements;
 assert.equal(suppressed[0].perkBadgePoints,0);assert.equal(suppressed[4].perkBadgePoints,0);assert.equal(suppressed[4].momentumAfter,3);
});
test('Claimed Badge Master and Comeback Kid stack on the same Trainer before Gym settlement',async()=>{
 const id='stacked-badge-perks';seed(id,2,g=>{
   const s=g.state,definitions=require('../team-access-context').perkDefinitions;
   const choices=ids=>definitions.filter(d=>ids.includes(d.id)).map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
   s.perkSystem={assignments:[],pendingRolls:['badge-master','comeback-kid'].map((id,i)=>({rollId:'offer'+i,playerId:'p0',choices:choices([id,'ace-slot','reserve-captain']),claimed:false}))};
   s.gymResults=[{series:'Kanto',gym:1,finalizedAt:'before',placements:[{playerId:'p0',wins:2}]}];
   for(const b of s.battleRecords.filter(b=>b.player1Id==='p0').slice(1))Object.assign(b,{winnerId:b.player2Id,player1Differential:-2,player2Differential:2});
 });
 for(const [i,perkId] of ['badge-master','comeback-kid'].entries()){
   const claim=await request('/api/games/'+id+'/perk',{command:'claim',playerId:'p0',rollId:'offer'+i,perkId,requestId:'claim'+i,expectedVersion:read(id).version});
   assert.equal(claim.status,200,claim.body.error);
 }
 const before=read(id);const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const saved=read(id),row=saved.state.gymResults.find(r=>r.paymentId).placements.find(p=>p.playerId==='p0');
 assert.deepEqual(row.perkPayout.map(r=>r.perkId),['badge-master','comeback-kid']);
 assert.equal(saved.state.players[0].badgePoints,before.state.players[0].badgePoints+3);
 assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.players,before.state.players);
 for(const patch of [{status:'replaced'},{vendingTemporary:true,series:'Kanto',gym:1}]){
   const s=structuredClone(before.state);
   if(patch.vendingTemporary){s.gym=3;s.battleRecords.forEach(b=>b.gym=3);}
   s.perkSystem.assignments.forEach(a=>Object.assign(a,patch));
   assert.equal(require('../gym-payment-calculation').inputs(s).placements.find(r=>r.playerId==='p0').perkBadgePoints,0);
 }
});
test('Punching Up and Underdog Story settle from protected Team Building entry totals',async()=>{
 const id='upset-perks',key='Kanto:G2',base='/api/games/'+id;
 seed(id,2,g=>{
   const s=g.state;s.currentPhase='action';s.phaseState[key]={currentPhase:'action'};
   s.players.forEach((p,i)=>{p.badgePoints=i===0?1:2;p.seriesPerformance=[{label:'Kanto',sagaPoints:[0,6,4,3,3][i]}];});
   s.players[0].perks=['Punching Up','Underdog Story','Secret Badge'];s.players[1].badgePoints=3;
 });
 async function save(s){const g=read(id);return request(base+'/state',{state:require('../route-private-runtime').project(s,g,'host'),expectedVersion:g.version},'host','PUT');}
 const initial=await save(read(id).state);assert.equal(initial.status,200,initial.body.error);
 const start=()=>{const s=read(id).state;s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};s.log.unshift({id:'start',type:'phase-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});return save(s);};
 const entry=await start();assert.equal(entry.status,200,entry.body.error);
 let g=read(id);const totals=g.state.phaseState[key].teamBuildingTotals;
 assert.deepEqual(totals.p0,{badges:2,rank:5});assert.equal(totals.p3.rank,3);assert.equal(totals.p4.rank,3);
 const forged=structuredClone(g.state);forged.phaseState[key].teamBuildingTotals.p0.rank=1;assert.equal((await save(forged)).status,409);
 const reversed=await request(base+'/undo',{command:'undo',decisionId:'start',requestId:'reverse',expectedVersion:g.version});assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.phaseState[key].teamBuildingTotals,undefined);
 const s=read(id).state;s.currentPhase='battle';s.phaseState[key].currentPhase='battle';assert.equal((await save(s)).status,200);
 g=read(id);g.state.players[0].badgePoints=20;g.state.players[0].seriesPerformance[0].sagaPoints=20;
 g.state.currentPhase='battle-results';g.state.phaseState[key].currentPhase='battle-results';g.state.phaseState[key].flowState='gymPayout';
 for(const b of g.state.battleRecords)b.createdAt=b.id==='b03'?'2026-01-01':'2026-01-02';
 store.write(path.join(root,'games',id+'.json'),g);
 const result=await pay(id);assert.equal(result.status,200,result.body.error);
 const saved=read(id),row=saved.state.gymResults.find(r=>r.paymentId).placements.find(r=>r.playerId==='p0');
 assert.deepEqual(row.perkPayout.map(r=>[r.perkId,r.amount,r.badges]),[['punching-up',0,1],['underdog-story',1500,undefined]]);
 assert.equal(saved.state.players[0].badgePoints,22);assert.equal((await pay(id)).body.duplicate,true);assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.players,g.state.players);
 const state=g.state;delete state.phaseState[key].teamBuildingTotals;assert.throws(()=>require('../gym-payment-calculation').inputs(state),/entry totals/);
 require('../token-control-effects').resolveColdWave(state,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:2});
 assert.equal(require('../gym-payment-calculation').inputs(state).placements[0].perkPayout,undefined);
});
test('Upset rewards use strict comparisons, first qualifying win, and recorded corrections',()=>{
 const perks=require('../perk-runtime');
 const s={series:'Kanto',gym:4,players:[{id:'a',perks:['Punching Up','Underdog Story']},{id:'b'},{id:'c'}],
   phaseState:{'Kanto:G4':{teamBuildingTotals:{a:{badges:2,rank:5},b:{badges:2,rank:5},c:{badges:3,rank:1}}}}};
 const win=(opponent,at)=>({player1Id:opponent,player2Id:'a',winnerId:'a',createdAt:at,series:'Kanto',gym:4});
 const battles=[win('c','2026-02-02'),win('b','2026-02-01')];
 const awards=()=>perks.rivalUpsetAwards(s,'a',battles).awards.map(r=>[r.perkId,r.amount]);
 assert.deepEqual(awards(),[['punching-up',0],['underdog-story',2500]]);
 s.phaseState['Kanto:G4'].teamBuildingTotals.b.rank=4;assert.deepEqual(awards(),[['punching-up',0],['underdog-story',1000]]);
 battles[0].undone=true;assert.deepEqual(awards(),[['underdog-story',1000]]);
 battles[1].winnerId='b';assert.deepEqual(awards(),[]);
});
test('Beatdown commits the chosen matchup without charging an unaffected Payday holder, reverses the choice, then awards one Badge',async()=>{
 const id='beatdown',key='Kanto:G2',base='/api/games/'+id,file=path.join(root,'games',id+'.json');
 let battles;
 seed(id,2,g=>{
   const s=g.state;battles=s.battleRecords;s.battleRecords=[];s.players[0].perks=['Beatdown'];
   s.players[0].balance=999;s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',teamBuildingTotals:Object.fromEntries(s.players.map((p,i)=>[p.id,{badges:i===1?3:i===0?2:1,rank:1}]))};
   s.battleSchedules={[key]:{generatedBattles:[{player1Id:'p0',player2Id:'p3',status:'In Progress'}]}};
   s.lingeringStatuses=[{id:'tax',type:'payday',targetPlayerId:'p1',series:'Kanto',gym:2,status:'active'}];
 });
 const choose=(targetPlayerId,requestId='choice',user='host')=>request(base+'/perk',{command:'choose-beatdown',playerId:'p0',targetPlayerId,requestId,expectedVersion:read(id).version},user);
 assert.equal((await choose('p2','guest','guest')).status,403);assert.equal((await choose('p1')).status,409);assert.equal((await choose('p3')).status,409);
 assert.equal(read(id).state.beatdownChoices,undefined);
 let g=read(id);g.state.players[0].balance=2000;store.write(file,g);
 const first=await choose('p2');assert.equal(first.status,200,first.body.error);
 assert.equal((await choose('p2')).body.duplicate,true);assert.equal((await choose('p4','again')).status,409);
 g=read(id);assert.equal(g.state.players[0].balance,2000);
 const decision=g.state.beatdownChoices[key].p0.id;
 const undoChoice=()=>request(base+'/undo',{command:'undo',decisionId:decision,requestId:'correct',expectedVersion:read(id).version});
 const forged=structuredClone(g.state);forged.beatdownChoices[key].p0.targetPlayerId='p4';
 assert.equal((await request(base+'/state',{state:forged,expectedVersion:g.version},'host','PUT')).status,409);
 const correction=await undoChoice();assert.equal(correction.status,200,correction.body.error);
 assert.equal(read(id).state.players[0].balance,2000);assert.equal(read(id).state.beatdownChoices,undefined);
 assert.equal((await choose('p4','new-choice')).status,200);
 g=read(id);g.state.battleRecords=battles;g.state.currentPhase='battle-results';g.state.phaseState[key].currentPhase='battle-results';g.state.phaseState[key].flowState='gymPayout';store.write(file,g);
 const row=s=>require('../gym-payment-calculation').inputs(s).placements.find(p=>p.playerId==='p0');
 const lost=structuredClone(g.state),b=lost.battleRecords.find(b=>b.player2Id==='p4'&&b.player1Id==='p0');
 Object.assign(b,{winnerId:'p4',player1Differential:-2,player2Differential:2});assert.equal(row(lost).perkBadgePoints,0);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);assert.equal(read(id).state.players[0].badgePoints,g.state.players[0].badgePoints+2);
 assert.equal((await pay(id)).body.duplicate,true);assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.players,g.state.players);
});
test('A claimed Beatdown uses entry Badges and cannot be declared while suppressed or undone after battle starts',async()=>{
 const id='beatdown-ownership',base='/api/games/'+id,key='Kanto:G1',file=path.join(root,'games',id+'.json');
 seed(id,1,g=>{
   const s=g.state;s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',teamBuildingTotals:{p0:{badges:3},p1:{badges:1},p2:{badges:3}}};
   s.battleRecords=[];s.players[1].badgePoints=5;
   const choices=require('../team-access-context').perkDefinitions.filter(d=>['beatdown','matching-outfits','budget-build'].includes(d.id)).map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
   s.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices,claimed:false}]};
 });
 const send=(command,body)=>request(base+'/perk',{command,playerId:'p0',requestId:command,expectedVersion:read(id).version,...body});
 const claim=await send('claim',{rollId:'offer',perkId:'beatdown'});assert.equal(claim.status,200,claim.body.error);
 const g=read(id),perks=require('../perk-runtime');
 for(const patch of [{status:'replaced'},{vendingTemporary:true,series:'Johto',gym:1}]){
   const s=structuredClone(g.state);Object.assign(s.perkSystem.assignments[0],patch);assert.deepEqual(perks.beatdownTargets(s,'p0'),[]);
 }
 const cold=structuredClone(g);require('../token-control-effects').resolveColdWave(cold.state,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:1});store.write(file,cold);
 assert.equal((await send('choose-beatdown',{targetPlayerId:'p1'})).status,409);
 store.write(file,g);assert.equal((await send('choose-beatdown',{targetPlayerId:'p2'})).status,409);
 const choice=await send('choose-beatdown',{targetPlayerId:'p1'});assert.equal(choice.status,200,choice.body.error);
 const selected=read(id);selected.state.battleSchedules={[key]:{generatedBattles:[{player1Id:'p1',player2Id:'p0',status:'In Progress'}]}};store.write(file,selected);
 const correction=await request(base+'/undo',{command:'undo',decisionId:selected.state.beatdownChoices[key].p0.id,requestId:'late-undo',expectedVersion:selected.version});
 assert.equal(correction.status,409);assert.match(correction.body.error,/dependent battle/);
});
test('Extra Action claim reopens a completed turn order for one paid visit and survives reload',async()=>{
 const id='extra-action-perk',base='/api/games/'+id,timing=require('../provisional-declaration-runtime');
 seed(id,3,g=>{
   const s=g.state;s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};
   const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=s.players.map(p=>p.id);
   for(const p of s.players)gym.playerVisits[p.id]=Array.from({length:3},(_,i)=>({id:p.id+i,playerId:p.id,locationId:'routes',actionCost:1}));
   const defs=require('../team-access-context').perkDefinitions.filter(d=>['extra-action','competitive-battler','move-maniac'].includes(d.id));
   s.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices:defs.map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses})),claimed:false}]};
 });
 function send(path,body){return request(base+'/'+path,{...body,expectedVersion:read(id).version});}
 const reserve=n=>send('action-destination-commits',{locationId:'ranger-base',serviceId:'ranger-base-visit',requestId:'reserve'+n,playerId:'p0',actionNumber:n});
 assert.equal(timing.actionDecisionContext(read(id).state).allComplete,true);
 assert.equal((await reserve(4)).status,409);
 const claimId='extra-action',claim=await send('perk',{command:'claim',playerId:'p0',rollId:'offer',perkId:claimId,requestId:'claim'});
 assert.equal(claim.status,200,claim.body.error);
 const claimed=read(id),owner='p0';
 assert.equal(timing.actionAllowance(claimed.state,owner),4);assert.equal(timing.actionAllowance(claimed.state,'p1'),3);
 const context=timing.actionDecisionContext(claimed.state);assert.equal(context.currentPlayerId,owner);assert.equal(context.actionNumber,4);
 const choice=claimed.undoFoundation.decisions.find(d=>d.type==='undoPerkDecision');
 assert.equal((await send('undo',{command:'undo',decisionId:choice.id,requestId:'undo-claim'})).status,200);
 assert.equal(timing.actionDecisionContext(read(id).state).allComplete,true);
 assert.equal((await send('perk',{command:'claim',playerId:owner,rollId:'offer',perkId:claimId,requestId:'reclaim'})).status,200);
 const reserved=await reserve(4);assert.equal(reserved.status,201,reserved.body.reason);
 const start={command:'start',playerId:owner,requestId:'fourth'};
 const started=await send('ranger',start);assert.equal(started.status,200,started.body.error);assert.equal((await send('ranger',start)).body.duplicate,true);
 const s=read(id).state,op=timing.activeActionOperation(timing.actionGymState(s));
 assert.equal(op.actionNumber,4);assert.equal(timing.actionUsed(timing.actionGymState(s),owner,s),4);
 const done=await send('action-destination-commits/'+reserved.body.commit.id+'/complete',{operationId:op.id});
 assert.equal(done.status,200,done.body.error);assert.equal(timing.actionDecisionContext(read(id).state).allComplete,true);
 assert.equal((await reserve(5)).status,409);
 for(const patch of [{status:'replaced'},{vendingTemporary:true,series:'Kanto',gym:1}]){
   const copy=structuredClone(claimed.state);Object.assign(copy.perkSystem.assignments[0],patch);assert.equal(timing.actionAllowance(copy,owner),3);
 }
 require('../token-control-effects').resolveColdWave(s,{targetPlayerId:owner,choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:3});
 assert.equal(timing.actionAllowance(s,owner),3);assert.equal(timing.actionUsed(timing.actionGymState(s),owner,s),4);
});

test('Interest pays once for a Gym without cash spending and restores balances on undo',async()=>{
 const id='interest-settlement',g=seed(id,3,game=>{
   const s=game.state;s.players.forEach(p=>p.perks=['Interest']);
   const row={playerId:'p0',series:'Kanto',gym:3,amount:-100,direction:'spend',sourceType:'pokemon-center'};
   s.moneyLedger=[row,{...row,direction:'gain',amount:500},{...row,playerId:'p1',gym:2},
     {...row,playerId:'p1',series:'Johto'},{...row,playerId:'p2',amount:0},
     {...row,playerId:'p3',sourceType:'infestation'},{...row,playerId:'p4',undone:true}].map((entry,i)=>({...entry,id:'existing-'+i}));
 });
 const result=await pay(id);assert.equal(result.status,200,result.body.error);
 const paid=read(id).state;
 for(const row of paid.gymResults[0].placements){
   const expected=row.playerId==='p0'?undefined:[{perkId:'interest',name:'Interest',amount:2000}];
   assert.deepEqual(row.perkPayout,expected);
 }
 assert.equal((await pay(id)).body.duplicate,true);const undone=await undo(id);assert.equal(undone.status,200,undone.body.error);
 assert.deepEqual(read(id).state.players,g.state.players);const ledger=read(id).state.moneyLedger;
 assert.deepEqual(ledger.filter(row=>row.id.startsWith('existing-')),g.state.moneyLedger);
 assert.equal(ledger.filter(row=>row.sourceType==='gym-payout-reversal').length,5);
});

test('Fair Play Bonus counts confirmed rival interference despite negation and excludes species sanctions',async()=>{
 const id='fair-play-settlement';
 seed(id,3,g=>{
   const s=g.state;s.players.forEach(p=>p.perks=['Fair Play Bonus']);
   let sequence=0;
   function event(actor,target,tokenId,patch={}) {
     return {createdAt:'2026-01-01T00:00:00.000Z',resolvedAt:'2026-01-01T00:01:00.000Z',id:'fair-play-'+(++sequence),series:'Kanto',gym:3,actorPlayerId:actor,targetPlayerId:target,
       sourceType:'token-use',status:'resolved',responses:[],transactions:[],promptPriority:{},promptResolutions:{},payload:{declarationStage:'confirmed',confirmedAt:'2026-01-01T00:00:00.000Z',tokenId},...patch};
   }
   s.interactionEvents=[event('p0','p1','cold-wave',{resolution:'negated'}),event('p1','p0','restrict-token'),
     event('p1','p0','extra-ban-token'),event('p1','p1','clear-smog'),event('p2','p1','rare-candy'),
     event('p2','p1','embargo',{sourceType:'perk-activation'}),event('p2','p1','embargo',{gym:2}),
     event('p2','p1','embargo',{resolution:'canceledRefunded'}),event('p3','p1','embargo',{payload:{declarationStage:'withdrawn'}}),
     event('p4','p3','clear-smog')];
 });
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const state=read(id).state;
 assert.deepEqual(state.gymResults[0].placements.filter(row=>row.perkPayout).map(row=>[row.playerId,row.perkPayout[0].amount]),
   [['p1',2000],['p2',2000],['p3',2000]]);
 assert.equal((await pay(id)).body.duplicate,true);const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
});

test('Fair Play uses the chosen Pokemon owners and selected resources at confirmation',()=>{
 const negative=require('../perk-runtime').directsNegativeEffect;
 const s={players:[{id:'a'},{id:'b'}],pokemonRecords:[{id:'own',trainerId:'a'},{id:'rival',trainerId:'b'}]};
 for(const [operation,selection,expected] of [
   ['surging-strikes',{targetPokemonIds:['own','rival']},true],
   ['clear-smog',{targetPokemonId:'own',targetPokemonIds:['own','rival']},false],
   ['clear-smog',{targetPokemonId:'rival'},true],
   ['foresight-curse',{targetPokemonIds:['rival']},false],
   ['incinerate',{resourceSelections:[]},false],
   ['incinerate',{resourceSelections:[{playerId:'b',resourceId:'tm'}]},true],
   ['purge-curse',{},true],
   ['rare-candy',{targetPokemonId:'rival'},false]
 ])assert.equal(negative(s,operation,'a',selection),expected,operation);
});

for(const secondary of [false,true])test('Blackbelt training HTTP owner choices, payment dependency, state guard and source undo '+secondary,async()=>{
 const id='blackbelt-http-'+secondary,gymKey='Kanto:G3',api='/api/games/'+id;
 seed(id,3,g=>{
  const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
  Object.assign(s.players[1],{trainerClass:'Blackbelt',trainerClassInstanceId:'blackbelt'});s.classStateByPlayerId={p1:{className:'Blackbelt',instanceId:'blackbelt'}};
  if(secondary){s.players[1].trainerClass='Guitarist';delete s.classStateByPlayerId.p1;require('./double-major-test-fixture')(s,'p1','Blackbelt');}
  s.pokemonRecords=s.players.map(p=>({id:p.id+'-mon',name:'Scyther',trainerId:p.id,status:'Active',rosterType:'Active'}));
  const party=s.players.map(p=>({playerId:p.id,pokemonIds:[p.id+'-mon']}));
  g.battlePreparationReceipts=[{gymId:gymKey,requestId:'preview',broughtPokemonByPlayer:party}];
  s.battleTeams={[gymKey]:Object.fromEntries(party.map(p=>[p.playerId,{locked:true,lockedSlots:p.pokemonIds.map(pokemonRecordId=>({pokemonRecordId}))}]))};
  for(const b of s.battleRecords)for(const side of [1,2])b['player'+side+'Pokemon']=[{pokemonId:b['player'+side+'Id']+'-mon',kos:0}];
  assert.equal(require('../completed-battle-targets').recordCompletion(g,s.series,s.gym).ok,true);
 });
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const original=read(id).state.pokemonRecords;
 const get=async user=>(await request(api+'/state',null,user,'GET')).body;
 assert.deepEqual((await get('host')).privateGameplay.blackbeltTrainingOptions,[]);
 assert.equal((await get('guest')).privateGameplay.blackbeltTrainingOptions.length,1);
 const submit=(kind,user='guest',extra={})=>request(api+'/player-teams',{command:'blackbelt-training',kind,choice:'train',playerId:'p1',pokemonId:'p1-mon',move:'Aqua Jet',requestId:kind,expectedVersion:read(id).version,...extra},user);
 assert.equal((await submit('priority-training','host')).status,403);
 for(const kind of ['priority-training','limit-break-training']){const r=await submit(kind);assert.equal(r.status,200,r.body.error);assert.equal((await submit(kind)).body.duplicate,true);}
 assert.equal((await undo(id)).status,409);
 assert.deepEqual((await get('guest')).privateGameplay.blackbeltTrainingOptions,[]);
 const incoming=(await get('host')).state;incoming.blackbeltTrainingUses=[];
 const forged=await request(api+'/state',{state:incoming,expectedVersion:read(id).version},'host','PUT');assert.equal(forged.status,409);
 for(let i=0;i<2;i++){
  const g=read(id),d=g.undoFoundation.decisions.filter(d=>d.type==='undoBlackbeltTraining'&&d.status==='available').at(-1);
  const r=await request(api+'/undo',{command:'undo',decisionId:d.id,requestId:'undo:'+d.id,expectedVersion:g.version});assert.equal(r.status,200,r.body.error);
 }
 assert.deepEqual(read(id).state.pokemonRecords,original);const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 const leaving=(await get('host')).state;leaving.currentPhase='shop';leaving.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
 const blocked=await request(api+'/state',{state:leaving,expectedVersion:read(id).version},'host','PUT');assert.equal(blocked.status,409);assert.match(blocked.body.error,/training/);
 for(const kind of ['priority-training','limit-break-training'])assert.equal((await submit(kind,'guest',{choice:'skip',requestId:'skip:'+kind})).status,200);
 assert.equal((await get('guest')).privateGameplay.blackbeltTrainingOptions.length,0);
});

test('Elite Conditioning HTTP payment records the species and preserves both Tax Collector charges through correction',async()=>{
 const tax=require('../perk-tax-collector'),history=s=>s.classStateByPlayerId.p0.eliteConditioning;
 const id='elite-conditioning-http',before=seed(id,2,g=>{
  const s=g.state;Object.assign(s.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.players[1].perks=['Tax Collector'];tax.open(s);tax.current(s).marks.push({id:'mark',playerId:'p1',targetId:'p0',status:'active'});
  s.classStateByPlayerId={p0:{className:'Ace Trainer',instanceId:'ace'}};
  s.pokemonRecords=[{id:'trained',name:'Pikachu',trainerId:'p0',status:'Active',rosterType:'Active'},
    {id:'benched',name:'Eevee',trainerId:'p0',status:'Active',rosterType:'Active'}];
  s.battleTeams={'Kanto:G2':{p0:{locked:true,lockedSlots:[{pokemonRecordId:'trained'}]}}};
 });
 assert.equal((await pay(id,{},'guest')).status,403);
 const result=await pay(id);assert.equal(result.status,200,result.body.error);
 const saved=read(id);assert.deepEqual(history(saved.state).bySpecies,{pikachu:50});
 assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(tax.current(saved.state),tax.current(before.state));
 assert.equal(saved.state.moneyLedger.some(r=>r.sourceType==='tax-collector'),false);assert.equal((await pay(id)).body.duplicate,true);
 assert.equal((await request('/api/games/'+id+'/state',null,'host','GET')).status,200);
 const forged=structuredClone(saved.state);history(forged).bySpecies.pikachu=999;assert.ok(require('../gym-payment-commands').snapshotConflict(saved,forged));
 const changed=structuredClone(saved);delete history(changed.state).bySpecies.pikachu;store.write(path.join(root,'games',id+'.json'),changed);
 assert.equal((await undo(id)).status,409);store.write(path.join(root,'games',id+'.json'),saved);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);assert.deepEqual(read(id).state.pokemonRecords,before.state.pokemonRecords);
 assert.equal(history(read(id).state),undefined);assert.deepEqual(tax.current(read(id).state),tax.current(before.state));
 assert.equal((await pay(id,{requestId:'repay'})).status,200);assert.deepEqual(history(read(id).state).bySpecies,{pikachu:50});
});

for(const gym of [2,9])test('Ace Trainer payout HTTP: Momentum Mastery, Badge Case, retry, reload, spending guard and correction Gym '+gym,async()=>{
 const id='ace-payout-'+gym;const before=seed(id,gym,g=>{for(const i of [0,4]){const p=g.state.players[i];Object.assign(p,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+p.id,momentum:4});(g.state.classStateByPlayerId||={})[p.id]={className:'Ace Trainer',instanceId:p.trainerClassInstanceId};}});
 assert.equal((await pay(id,{},'guest')).status,403);const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);const saved=read(id),result=saved.gymPayments.payments[0].result,win=result.placements.find(p=>p.playerId==='p0'),last=result.placements.find(p=>p.playerId==='p4');
 assert.equal(win.momentumRate,750);assert.equal(win.momentumMoney,win.momentumAfter*750);assert.equal(last.momentumMoney,last.momentumAfter*750);assert.equal(win.classBadgePoints,1);assert.equal(last.classBadgePoints,0);assert.equal(saved.state.players[0].badgePoints,2+(gym<9?1:0)+1);assert.equal(saved.state.players[4].badgePoints,2+(gym<9?1:0));
 const normal=require('../gym-payment-calculation').inputs({...before.state,players:before.state.players.map(p=>({...p,trainerClass:''}))});assert.deepEqual(result.placements.map(p=>p.momentumAfter),normal.placements.map(p=>p.momentumAfter));assert.equal(saved.state.moneyLedger.find(r=>r.playerId==='p0').classPayout[0].name,'Badge Case');
 assert.equal((await pay(id)).body.duplicate,true);assert.equal((await request('/api/games/'+id+'/state',null,'host','GET')).status,200);
 const changed=read(id);changed.state.players[0].badgePoints--;store.write(path.join(root,'games',id+'.json'),changed);assert.equal((await undo(id)).status,409);store.write(path.join(root,'games',id+'.json'),saved);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);for(const p of read(id).state.players){const prior=before.state.players.find(r=>r.id===p.id);assert.equal(p.balance,prior.balance);assert.equal(p.badgePoints,prior.badgePoints);assert.equal(p.momentum,prior.momentum);}
 assert.equal((await pay(id,{requestId:'repay'})).status,200);assert.equal(read(id).state.players[0].badgePoints,saved.state.players[0].badgePoints);
});

test('Ace Trainer payout rejects unknown acquisition and obeys suppression without changing base Momentum',async()=>{
 const id='ace-history',g=seed(id,2,g=>{Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',momentum:4});});assert.equal((await pay(id)).status,409);assert.deepEqual(read(id),g);
 g.state.classStateByPlayerId={p0:{className:'Ace Trainer',instanceId:'ace'}};g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:2,targetPlayerId:'p0',payload:{suppressedSystem:'class'}}];store.write(path.join(root,'games',id+'.json'),g);const r=await pay(id);assert.equal(r.status,200,r.body.error);const row=read(id).gymPayments.payments[0].result.placements.find(p=>p.playerId==='p0');assert.equal(row.momentumRate,500);assert.equal(row.classBadgePoints,0);
});

test('M12.3b secondary Ace Trainer pays Momentum and winner Badge through authoritative payout and correction',async()=>{
 const id='secondary-ace-payout',gymKey='Kanto:G3';
 const game=seed(id,3,g=>{
  Object.assign(g.state.players[0],{trainerClass:'Ninja',trainerClassInstanceId:'ninja',momentum:4});
  require('./double-major-test-fixture')(g.state,'p0','Ace Trainer');
  g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'p0',payload:{suppressedSystem:'class',suppressedClassInstanceId:'ninja'}}];
 });
 const payment=await pay(id);assert.equal(payment.status,200,payment.body.error);
 const paid=read(id),row=paid.gymPayments.payments[0].result.placements.find(entry=>entry.playerId==='p0');
 assert.equal(row.momentumRate,750);assert.equal(row.momentumMoney,row.momentumAfter*750);
 assert.deepEqual(row.classPayout,[{name:'Badge Case',badges:1,classInstanceId:paid.state.doubleMajor.byPlayerId.p0.instanceId}]);
 assert.equal((await pay(id)).body.duplicate,true);
 assert.equal(paid.state.players[0].badgePoints,4);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.players[0].badgePoints,game.state.players[0].badgePoints);
 assert.deepEqual(read(id).state.doubleMajor,game.state.doubleMajor);
 const next=read(id);next.state.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey,status:'active'});
 store.write(path.join(root,'games',id+'.json'),next);
 const suppressed=await pay(id,{requestId:'classless-payment'});assert.equal(suppressed.status,200,suppressed.body.error);
 const bare=read(id).gymPayments.payments.at(-1).result.placements.find(entry=>entry.playerId==='p0');
 assert.equal(bare.momentumRate,500);assert.equal(bare.classBadgePoints,0);
});
for(const protect of [false,true])for(const roulette of [false,true])test('Inventory Purge Presence HTTP '+(roulette?'roulette':'named')+' pauses End Shopping and protects the owner whole inventory '+protect,async()=>{
 const id='purge-presence-'+protect+'-'+roulette,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,4,g=>{g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.players[0].inventory=['one','two'].map(id=>({id,name:'Reroll',type:'TOKEN'}));g.state.players[1].inventory=[{id:'other',name:'Reroll',type:'TOKEN'}];});
 await request(api+'/state',null,'host','GET');
 if(!roulette){
  const applied=await request(api+'/gym-modifiers',{command:'apply',modifierId:'inventory-purge',gymKey,expectedVersion:read(id).version,requestId:'modifier'});
  assert.equal(applied.status,200,applied.body.error);
 }
 let g=read(id);
 if(roulette){
  require('../modifier-facilities').captureGymStart(g);
  g.state.currentPhase='action';g.state.phaseState[gymKey]={currentPhase:'action'};
  require('../modifier-roulette-effects').apply(g,{addModifierId:'inventory-purge',instanceId:'roulette-purge',
   markedTokenIds:['one','two','other']},new Date().toISOString());
 }
 g.state.currentPhase='shop';g.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',siteUserId:'host'});g.state.classStateByPlayerId={p0:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymKey}};store.write(file,g);
 const before=structuredClone(g.state.players.map(p=>p.inventory));let n=0;
 const end=()=>{const g=read(id),state=structuredClone(g.state);state.phaseState[gymKey].flowState='endGym';state.log.unshift({id:'end-'+(++n),type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});return request(api+'/state',{state:require('../route-private-runtime').project(state,g,'host'),expectedVersion:g.version},'host','PUT');};
 const paused=await end();assert.equal(paused.status,409,paused.body.error);g=read(id);assert.deepEqual(g.state.players.map(p=>p.inventory),before);assert.equal(g.state.phaseState[gymKey].flowState,'shopping');
 const e=g.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(e);const c={activityId:e.id,playerId:'p0',protect,requestId:'choose',expectedVersion:g.version};
 const chosen=await request(api+'/presence-choice',c);assert.equal(chosen.status,200,chosen.body.error);assert.equal((await request(api+'/presence-choice',c)).status,200);assert.deepEqual(read(id).state.players.map(p=>p.inventory),before);
 const ended=await end();assert.equal(ended.status,200,ended.body.error);g=read(id);assert.equal(g.state.players[0].inventory.length,protect?2:0);assert.equal(g.state.players[1].inventory.length,0);assert.equal(g.state.classStateByPlayerId.p0.presence,0);assert.equal(g.state.classStateByPlayerId.p0.presenceExpiredGymKey,gymKey);
 const decision=g.undoFoundation.decisions.find(d=>d.gymEndModifierExpiries?.some(x=>x.before.modifierId==='inventory-purge'));assert.ok(decision);
 const restored=await request(api+'/undo',{command:'undo',decisionId:decision.id,expectedVersion:g.version,requestId:'undo'});assert.equal(restored.status,200,restored.body.error);assert.deepEqual(read(id).state.players.map(p=>p.inventory),before);assert.equal(read(id).state.classStateByPlayerId.p0.presence,2);
});

for(const protect of [false,true])for(const combined of [false,true])test('Trade Deadline Presence HTTP payment, combined counters and boundary undo '+protect+' '+combined,async()=>{
 const id='deadline-presence-'+protect+'-'+combined,gymKey='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,4,g=>{g.state.testingTools={freeMode:true};g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.players[0].inventory=[{id:'one',name:'Reroll',type:'TOKEN'}];});
 await request(api+'/state',null,'host','GET');
 for(const modifierId of combined?['inventory-purge','trade-deadline']:['trade-deadline']){
  const r=await request(api+'/gym-modifiers',{command:'apply',modifierId,gymKey,expectedVersion:read(id).version,requestId:modifierId});assert.equal(r.status,200,r.body.error);
 }
 let g=read(id);g.state.currentPhase='shop';g.state.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};g.state.players.forEach(p=>p.balance=5000);
 Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',siteUserId:'host'});g.state.classStateByPlayerId={p0:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymKey}};store.write(file,g);
 const before=structuredClone(g.state.players);let n=0;
 const end=()=>{const g=read(id),state=structuredClone(g.state);state.phaseState[gymKey].flowState='endGym';state.log.unshift({id:'end-'+(++n),type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});return request(api+'/state',{state:require('../route-private-runtime').project(state,g,'host'),expectedVersion:g.version},'host','PUT');};
 const paused=await end();assert.equal(paused.status,409,paused.body.error);
 let choices=0;
 while((g=read(id)).state.interactionEvents.some(e=>e.status==='open'&&e.payload.presencePending)){
  const e=g.state.interactionEvents.find(e=>e.status==='open'&&e.payload.presencePending),c={activityId:e.id,playerId:'p0',protect,requestId:'choose-'+choices++,expectedVersion:g.version};
  assert.equal(g.state.classStateByPlayerId.p0.presence,2);assert.equal(g.state.players[0].balance,5000);
  const r=await request(api+'/presence-choice',c);assert.equal(r.status,200,r.body.error);assert.equal((await request(api+'/presence-choice',c)).body.duplicate,true);
 }
 assert.equal(choices,combined?2:1);
 const ended=await end();assert.equal(ended.status,200,ended.body.error);g=read(id);
 assert.equal(g.state.players[0].balance,protect?5000:2000);assert.equal(g.state.players[1].balance,2000);assert.equal(g.state.classStateByPlayerId.p0.presence,0);
 if(combined)assert.equal(g.state.players[0].inventory.length,protect?1:0);
 const decision=g.undoFoundation.decisions.find(d=>d.gymEndModifierExpiries?.some(x=>x.before.modifierId==='trade-deadline'));assert.ok(decision);
 const restored=await request(api+'/undo',{command:'undo',decisionId:decision.id,expectedVersion:g.version,requestId:'undo'});assert.equal(restored.status,200,restored.body.error);
 g=read(id);assert.deepEqual(g.state.players,before);assert.equal(g.state.classStateByPlayerId.p0.presence,2);assert.equal(g.state.phaseState[gymKey].flowState,'shopping');
 const replay=await end();assert.equal(replay.status,200,replay.body.error);assert.equal(read(id).state.players[0].balance,protect?5000:2000);
});

test('Pokerus and Homegrown grant and expire only their own Levels at Gym payment, including the Reserve',async()=>{
 const id='party-level-payment',file=path.join(root,'games',id+'.json');
 const prior={id:'prior',type:'levelBonus',amount:1,sourceType:'party-level-perk',sourcePlayerId:'p0',perkId:'pokerus',status:'active'};
 const other={id:'candy',type:'levelBonus',amount:2,sourceType:'rare-candy',status:'active'};
 const initial=seed(id,2,g=>{
  const s=g.state;
  s.players[0].perks=['Pokerus','Homegrown'];
  const team=ids=>({locked:true,lockedSlots:ids.map(pokemonRecordId=>({pokemonRecordId}))});
  s.battleTeams={'Kanto:G1':{p0:team(['a','b','c','bench'])},'Kanto:G2':{p0:team(['a','b','d','e','f','g','c'])}};
  s.pokemonRecords=['a','b','c','d','e','f','g','bench'].map(key=>({id:key,trainerId:'p0',name:'Abra',rosterType:'Active',status:'Active',
    ...(['a','bench'].includes(key)?{effectBuffs:[{...prior,id:'prior-'+key},other]}:{})}));
  s.battleTeams['Kanto:G2'].p1=team(['opponent']);
  s.pokemonRecords.push({id:'opponent',trainerId:'p1',name:'Gastly',status:'Active',rosterType:'Active'});
  s.pokemonRecords.find(p=>p.id==='bench').effectBuffs.splice(1,0,{...prior,id:'prior-owner',sourcePlayerId:'p1'});
  const rental=key=>({id:key,trainerId:'p0',name:'Abra',rental:true,status:'Active',effectBuffs:[]});
  s.pokemonRecords=s.pokemonRecords.filter(p=>p.id!=='e' && p.id!=='f');
  s.actionServiceSessions=[{id:'ranger-visit',locationId:'ranger-base',series:'Kanto',gym:2,playerId:'p0',rental:{pokemon:rental('e')}}];
  s.secretRentals={rented:{series:'Kanto',gym:2,playerId:'p0',pokemon:rental('f')}};
 });
 const result=await pay(id);assert.equal(result.status,200,result.body.error);
 assert.equal((await pay(id)).body.duplicate,true);
 const g=read(id),buffs=key=>g.state.pokemonRecords.find(p=>p.id===key).effectBuffs;
 assert.deepEqual(buffs('a').map(b=>b.perkId||b.id),['pokerus','candy','pokerus','homegrown']);
 assert.deepEqual(buffs('c').map(b=>b.perkId),['pokerus','homegrown']);
 assert.deepEqual(buffs('d').map(b=>b.perkId),['pokerus']);
 assert.deepEqual(buffs('bench'),[other]);
 assert.deepEqual(require('../team-rule-context').rentals(g.state).map(p=>p.effectBuffs.map(b=>b.perkId)),[['pokerus'],['pokerus']]);
 const forged=structuredClone(g.state);
 forged.pokemonRecords[0].effectBuffs.at(-1).amount=10;
 const save=await request('/api/games/'+id+'/state',{state:forged,expectedVersion:g.version},'host','PUT');
 assert.equal(save.status,409);
 assert.match(save.body.error,/Party Levels/);
 const changed=structuredClone(g);
 changed.state.pokemonRecords[0].effectBuffs.at(-1).status='removed';store.write(file,changed);
 assert.equal((await undo(id)).status,409);
 store.write(file,g);assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(read(id).state.actionServiceSessions,initial.state.actionServiceSessions);
 assert.deepEqual(read(id).state.secretRentals,initial.state.secretRentals);
 assert.equal((await pay(id,{requestId:'repay'})).status,200);
 assert.deepEqual(read(id).state.gymResults[0].partyLevels,g.state.gymResults[0].partyLevels);
});

test('Iron Wall and Specialist Bonus settle exact permanent Levels from the registered forms and current Gym KOs',async()=>{
 const id='gym-party-ko-types',file=path.join(root,'games',id+'.json');
 const names=['Bulbasaur','Ivysaur','Venusaur','Oddish','Pikachu','Muk','Abra'];
 const slots=names.map((selectedBattleSpecies,i)=>({pokemonRecordId:'mon'+i,selectedBattleSpecies}));
 const initial=seed(id,2,game=>{
  const s=game.state;
  s.players[0].perks=['Iron Wall'];
  const choices=require('../team-access-context').perkDefinitions.filter(d=>['specialist-bonus','matching-outfits','budget-build'].includes(d.id))
   .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  s.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'p0',choices,claimed:false}]};
  s.battleTeams={'Kanto:G2':{p0:{locked:true,lockedSlots:slots}}};
  s.pokemonRecords=[...slots.map(slot=>slot.pokemonRecordId),'bench'].map(key=>({id:key,name:'Abra',trainerId:'p0',status:'Active',effectBuffs:[]}));
  s.pokemonRecords.at(-1).effectBuffs=['iron-wall','specialist-bonus'].map(perkId=>({id:'old-'+perkId,perkId,amount:1,type:'levelBonus',sourceType:'party-level-perk',sourcePlayerId:'p0'}));
  for(const battle of s.battleRecords.filter(b=>b.player1Id==='p0')){
   battle.player1Pokemon=slots.slice(0,6).map(slot=>({pokemonId:slot.pokemonRecordId,kos:slot.pokemonRecordId==='mon1'?1:0}));
  }
  const first=s.battleRecords[0];
  [first.player1Id,first.player2Id]=[first.player2Id,first.player1Id];
  [first.player1Differential,first.player2Differential]=[first.player2Differential,first.player1Differential];
  first.player2Pokemon=first.player1Pokemon;delete first.player1Pokemon;
  first.player2Pokemon[4].kos='2';
  first.player2Pokemon[0].kos='0';
  const irrelevant={...first,player2Pokemon:[{pokemonId:'mon0',kos:6}]};
  s.battleRecords.push({...irrelevant,id:'earlier',gym:1},{...irrelevant,id:'reversed',undone:true});
 });
 const claim=await request('/api/games/'+id+'/perk',{command:'claim',playerId:'p0',rollId:'offer',perkId:'specialist-bonus',requestId:'claim',expectedVersion:initial.version});
 assert.equal(claim.status,200,claim.body.error);
 const ready=read(id);
 for(const [mutate,message] of [
  [s=>delete s.battleRecords[0].player2Pokemon[1].kos,/KO counts/],
  [s=>s.battleTeams['Kanto:G2'].p0.lockedSlots[0].selectedBattleSpecies='unknown-form',/locked Battle Party forms/]
 ]){
  const invalid=structuredClone(ready);mutate(invalid.state);store.write(file,invalid);
  const refused=await pay(id);assert.equal(refused.status,409);assert.match(refused.body.error,message);
  assert.deepEqual(read(id).state.moneyLedger,ready.state.moneyLedger);assert.equal(read(id).version,ready.version);
 }
 store.write(file,ready);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal((await pay(id)).body.duplicate,true);
 const saved=read(id),buffs=saved.state.pokemonRecords.map(p=>p.effectBuffs.map(b=>[b.perkId,b.amount]));
 const both=[['specialist-bonus',1],['iron-wall',2]];
 assert.deepEqual(buffs,[both,[['specialist-bonus',1]],both,both,[],both,[['iron-wall',2]],[['iron-wall',1],['specialist-bonus',1]]]);
 const changed=structuredClone(saved);changed.state.pokemonRecords[0].effectBuffs.pop();store.write(file,changed);
 assert.equal((await undo(id)).status,409);
 store.write(file,saved);assert.equal((await undo(id)).status,200);
 assert.deepEqual(read(id).state.pokemonRecords,ready.state.pokemonRecords);
 const smaller=read(id);
 smaller.state.battleTeams['Kanto:G2'].p0.lockedSlots[3].selectedBattleSpecies='Sandshrew';
 smaller.state.battleTeams['Kanto:G2'].p0.lockedSlots[5].selectedBattleSpecies='Growlithe';
 store.write(file,smaller);assert.equal((await pay(id,{requestId:'revised'})).status,200);
 assert.ok(read(id).state.pokemonRecords.slice(0,7).every(p=>p.effectBuffs.every(b=>b.perkId!=='specialist-bonus')));
});

test('Iron Wall and Specialist Bonus use active ownership and the recorded Short Match lineups',async()=>{
 const id='party-level-short-match',file=path.join(root,'games',id+'.json');
 const g=seed(id,3,game=>{
  const s=game.state,ids=['a','b','c','d','e','f'];
  s.players[0].perks=['Iron Wall','Specialist Bonus'];
  s.perkSystem={assignments:[{id:'replaced',perkId:'specialist-bonus',playerId:'p0',status:'replaced',tier:'C'}]};
  s.modifierInstances=[{id:'four',modifierId:'short-match',status:'active',gymKey:'Kanto:G3'}];
  s.battleTeams={'Kanto:G3':{p0:{locked:true,lockedSlots:ids.map(pokemonRecordId=>({pokemonRecordId,selectedBattleSpecies:'Oddish'}))}}};
  s.pokemonRecords=ids.map(id=>({id,trainerId:'p0',name:'Oddish',status:'Active'}));
  for(const battle of s.battleRecords.filter(b=>b.player1Id==='p0'))battle.player1Pokemon=ids.slice(0,4).map(pokemonId=>({pokemonId,kos:pokemonId==='d'?1:0}));
 });
 const incomplete=structuredClone(g);incomplete.state.battleRecords[0].player1Pokemon.pop();store.write(file,incomplete);
 assert.equal((await pay(id)).status,409);
 store.write(file,g);const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual(read(id).state.pokemonRecords.map(p=>(p.effectBuffs||[]).map(b=>b.amount)),[[2],[2],[2],[],[2],[2]]);
 assert.equal((await undo(id)).status,200);
 const frozen=read(id);
 frozen.state.perkSystem.assignments[0].status='active';
 require('../token-control-effects').resolveColdWave(frozen.state,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'wave'},{series:'Kanto',gym:3});
 store.write(file,frozen);
 assert.equal((await pay(id,{requestId:'frozen'})).status,200);
 assert.deepEqual(read(id).state.pokemonRecords,g.state.pokemonRecords);
});

test('Meta Maker gates Gym Start, validates rival species, schedules two Gyms and reopens in order',async()=>{
 const id='meta-maker-opening',api='/api/games/'+id,gymKey='Kanto:G1',effects=require('../token-control-effects');
 seed(id,1,g=>{
   g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
   const s=g.state;s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start'};s.testingTools={freeMode:false};
   s.players[1].perks=['Meta Maker'];
   s.pokemonRecords=[['shield','p0','Gengar'],['a','p0','Kadabra'],['b','p2','Gengar'],['c','p2','Pikachu'],['mine','p1','Mew'],['boxed','p3','Ditto']].map(([id,trainerId,name])=>({id,trainerId,name,rosterType:id==='boxed'?'Box':'Active'}));
   effects.resolveSubstitutePlacement(s,{sourceEffectId:'shield-source',targetPokemonId:'shield'},{series:'Kanto',gym:1});
 });
 const send=(command,requestId,extra={},user='host')=>request(api+'/opening-flow',{gymKey,command,requestId,expectedVersion:read(id).version,...extra},user);
 const owner='p1',pick=(pairs,requestId,user='guest')=>send('meta-maker-pick',requestId,{playerId:owner,allocations:pairs.map(([playerId,species])=>({playerId,species}))},user);
 const pair=[['p0','Gengar'],['p2','Pikachu']];
 const started=await send('start','start',{profile:'weighted'});assert.equal(started.status,200,started.body.error);
 assert.equal((await pick(pair,'early')).status,409);
 const opened=await send('advance','open');assert.equal(opened.status,200,opened.body.error);
 assert.equal(read(id).state.openingFlow.metaMakerPlayerId,owner);
 assert.match((await send('advance','wait')).body.error,/Meta Maker/);
 assert.equal((await pick(pair,'wrong','host')).status,403);
 for(const [i,invalid] of [[pair[0]],[pair[0],['p0','Kadabra']],[pair[0],['p2','Gengar']],[pair[0],['p3','Ditto']],[pair[0],['p1','Mew']]].entries())
   assert.equal((await pick(invalid,'bad-'+i)).status,409);
 const accepted=await pick(pair,'confirmed');assert.equal(accepted.status,200,accepted.body.error);
 assert.equal((await pick(pair,'confirmed')).body.duplicate,true);
 assert.equal((await pick([...pair].reverse(),'confirmed')).status,409);
 const s=read(id).state;
 assert.equal(s.openingFlow.metaMakerPlayerId,'');assert.equal(s.openingFlow.metaMakerCorrectable,owner);
 const rows=s.lingeringStatuses.filter(r=>r.payload?.perkId==='meta-maker');
 assert.equal(rows.length,2);assert.deepEqual(rows.find(r=>r.targetPokemonName==='Gengar').excludedRosterInstanceIds,['shield']);
 for(const gym of [1,2,3,4]){
   const blocked=gym===2||gym===3;
   for(const mon of s.pokemonRecords.filter(p=>['shield','b','c'].includes(p.id))){
     assert.equal(effects.battleLegality(s,mon,mon.name,{series:'Kanto',gym}).legal,mon.id==='shield'||!blocked);
     const {issues}=require('../server-team-rules').validateTeam({...s,gym},mon.trainerId,{slots:[{pokemonRecordId:mon.id}]});
     assert.equal(issues.some(issue=>/restricted/i.test(issue.message)),blocked&&mon.id!=='shield',JSON.stringify(issues));
   }
 }
 const forged=structuredClone(s);forged.lingeringStatuses=forged.lingeringStatuses.filter(r=>r.id!==rows[0].id);
 assert.equal((await request(api+'/state',{expectedVersion:read(id).version,state:forged},'host','PUT')).status,409);
 const reopen=(user,requestId)=>send('meta-maker-reopen',requestId,{playerId:owner},user);
 assert.equal((await reopen('guest','wrong-reopen')).status,403);
 const correction=await reopen('host','correct');assert.equal(correction.status,200,correction.body.error);
 assert.equal(read(id).state.lingeringStatuses.find(r=>r.sourceEffectId==='shield-source').status,'active');
 assert.equal(read(id).state.banlistHistory.length,0);assert.equal(read(id).state.openingFlow.metaMakerPlayerId,owner);
 assert.equal((await pick(pair,'again')).status,200);
 assert.equal((await send('advance','close')).status,200);assert.equal((await reopen('host','late')).status,409);
});

for(const start of [7,8,9])test('Meta Maker shortfalls and same-Series limit from Gym '+start,()=>{
 const rules=require('../perk-species-restrict'),effects=require('../token-control-effects');
 const state={series:'Kanto',gym:start,seriesOrder:['Kanto','Johto'],players:[{id:'owner',perks:['Meta Maker']},{id:'rival'}],pokemonRecords:[]};
 const trigger=rules.opening(state);
 assert.equal(rules.pendingOwner(state,trigger),'');
 state.pokemonRecords.push({id:'a',name:'Pikachu',trainerId:'rival'},{id:'b',name:'Gengar',trainerId:'rival'});
 const options=rules.metaMakerOptions(state,'owner');
 if(start===9){
   const before=structuredClone(state);
   assert.deepEqual(options,{count:0,entries:[]});
   assert.equal(rules.pendingOwner(state,trigger),'');
   assert.throws(()=>rules.confirmMetaMaker(state,'owner',[{playerId:'rival',species:'Gengar'}],'bad','now'));
   assert.deepEqual(state,before);
   return;
 }
 assert.equal(options.count,1);assert.equal(rules.pendingOwner(state,trigger),'owner');
 trigger.decisions.push(rules.confirmMetaMaker(state,'owner',[options.entries[0]],'test','now'));
 assert.equal(rules.pendingOwner(state,trigger),'');
 assert.ok(!state.lingeringStatuses[0].persistsAcrossSeries);
 assert.equal(state.lingeringStatuses[0].durationGyms,10-start);
 for(const [series,gym,active] of [['Kanto',8,start===7],['Kanto',9,true],['Johto',1,false],['Johto',2,false]])
   assert.equal(effects.statusIsActive(state.lingeringStatuses[0],{series,gym,seriesOrder:state.seriesOrder}),active);
});

test('Power Limiter uses the Gym cap for a Fast Track battle form and resolves a standard league-wide Restrict',async()=>{
 const id='power-limiter',api='/api/games/'+id,file=path.join(root,'games',id+'.json'),gymKey='Kanto:G2';
 const effects=require('../token-control-effects'),teamRules=require('../server-team-rules'),forms=require('../team-form-rules'),choices=require('../perk-battle-choices');
 seed(id,2,g=>{
   const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
   Object.assign(s.players[0],{perks:['Power Limiter'],balance:3000});s.players[1].perks=['Insurance Fraud'];
   s.pokemonRecords=[['evolving','Pichu','p1'],['capped','Gible','p0'],['bench','Gengar','p1'],['shield','Pikachu','p0'],['other','Pikachu','p2']]
     .map(([id,name,trainerId])=>({id,name,currentSpecies:name,trainerId,status:'Active',rosterType:'Active'}));
   const slot=(pokemonRecordId,selectedBattleSpecies)=>({pokemonRecordId,selectedBattleSpecies,setSnapshot:{}});
   s.battleTeams={[gymKey]:{p0:{locked:true,lockedSlots:[slot('capped','Gible')]},p1:{locked:true,lockedSlots:[slot('evolving','Pikachu'),slot('bench','Gengar')]}}};
   const match=s.battleRecords.find(b=>b.id==='b01');
   Object.assign(match,{player1Pokemon:[{pokemonId:'capped'}],player2Pokemon:[{pokemonId:'evolving',pokemonName:'Pichu'},{pokemonId:'bench',brought:false}]});
   s.lingeringStatuses.push({id:'fast-track',type:'victory-road-fast-track',status:'active',series:'Kanto',gym:1,targetPlayerId:'p1'});
   effects.resolveSubstitutePlacement(s,{targetPokemonId:'shield',sourceEffectId:'shield-source'},{series:'Kanto',gym:2});
   effects.resolvePayday(s,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'tax'},{series:'Kanto',gym:2});
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(species,requestId,user)=>send('perk',{command:'choose-battle-perk',playerId:'p0',perkId:'power-limiter',species,pokemonIds:[],requestId},user);
 const view=user=>request(api+'/state',null,user,'GET').then(r=>r.body.privateGameplay.powerLimiterOptions);
 const base=read(id),context=teamRules.createValidationContext(base.state),tier=context.battleTierForSpecies('Pikachu');
 assert.equal(forms.tierIndex(tier),forms.tierIndex(forms.personalNaturalTier(base.state,'p1')));assert.ok(forms.tierIndex(tier)>forms.tierIndex(forms.gymNaturalTier(base.state)));
 assert.deepEqual(await view('host'),{p0:['Pikachu']});assert.equal(await view('guest'),undefined);
 assert.equal((await pick('Pikachu','wrong-seat','guest')).status,403);
 for(const species of ['Gengar','Gible','Pichu'])assert.equal((await pick(species,'invalid')).status,409);
 for(const modifierId of ['ceasefire','roster-amnesty']){
   const g=structuredClone(base);g.state.modifierInstances=[{modifierId,gymKey,status:'active'}];store.write(file,g);
   assert.equal((await pick('Pikachu','prohibited')).status,409);assert.equal(read(id).state.players[0].balance,3000);
 }
 store.write(file,base);assert.match((await pay(id)).body.error,/Power Limiter/);
 const applied=await pick('Pikachu','apply');assert.equal(applied.status,200,applied.body.error);
 assert.equal((await pick('Pikachu','apply')).body.duplicate,true);assert.equal((await pick('','apply')).status,409);
 const committed=read(id),s=committed.state,row=choices.choice(s,'p0','power-limiter'),status=s.lingeringStatuses.find(v=>v.id===row.restriction.id);
 assert.equal(status.applicationScope,'globalSpecies');assert.equal(status.sourceType,'perk');assert.equal(status.durationGyms,2);
 assert.deepEqual(status.excludedRosterInstanceIds,['shield']);assert.equal(s.globalPokemonRules.pikachu.sourceType,'perk');
 assert.equal(s.players[0].balance,3000);assert.equal((s.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'),false);
 for(const [pokemonId,expected] of [['shield',true],['other',false]]){
   const p=s.pokemonRecords.find(r=>r.id===pokemonId);
   assert.equal(effects.battleLegality(s,p,'Pikachu',context.controlTokenEffectOptions()).legal,expected);
   assert.equal(teamRules.pokemonAvailableForLock(s,p,context.controlTokenEffectOptions()),expected);
 }
 const future={id:'new-copy',name:'Pikachu',trainerId:'p3'};
 assert.equal(effects.battleLegality(s,future,'Pikachu',{series:'Kanto',gym:3}).legal,false);
 assert.equal(effects.battleLegality(s,future,'Pikachu',{series:'Kanto',gym:4}).legal,true);
 assert.equal(effects.battleLegality(s,s.pokemonRecords[0],'Pikachu',context.controlTokenEffectOptions()).legal,false);
 const forged=structuredClone(s);forged.lingeringStatuses.find(r=>r.id===status.id).excludedRosterInstanceIds.push('other');
 assert.equal((await request(api+'/state',{state:forged,expectedVersion:committed.version},'host','PUT')).status,409);
 const correct=requestId=>send('undo',{command:'undo',decisionId:row.id,requestId});
 const payment=await pay(id);assert.equal(payment.status,200,payment.body.error);assert.equal((await correct('too-late')).status,409);
 assert.equal((await undo(id)).status,200);
 const reversed=await correct('undo');assert.equal(reversed.status,200,reversed.body.error);
 const restored=read(id).state;
 assert.equal(restored.lingeringStatuses.find(r=>r.type===effects.CONTROL_STATUS_TYPES.SUBSTITUTE).status,'active');
 assert.equal(restored.globalPokemonRules.pikachu,undefined);assert.equal(restored.players[0].balance,3000);
 assert.deepEqual(await view('host'),{p0:['Pikachu']});
 const pass=await pick('','pass');assert.equal(pass.status,200,pass.body.error);assert.equal(read(id).state.players[0].balance,3000);
});

test('Badge Bandit removes one ordinary Badge, protects both granted points, and corrects payment and Insurance Fraud in order',async()=>{
 const id='badge-bandit-loss',api='/api/games/'+id,file=path.join(root,'games',id+'.json'),key='Kanto:G3';
 seed(id,3,g=>{
   g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
   Object.assign(g.state.players[0],{perks:['Badge Bandit'],balance:4000});
   Object.assign(g.state.players[1],{perks:['Secret Badge','Insurance Fraud'],badgePoints:2});
   const row={id:'temporary-badge',modifierId:'badge-grant',gymKey:key,status:'active',grants:[{playerId:'p1',amount:1,before:1,after:2}]};
   g.modifierEffectLedger={instances:[row]};g.state.modifierInstances=[require('../modifier-development-commands').publicInstance(row)];
   g.state.battleTeams={[key]:{p1:{locked:true,lockedSlots:[{pokemonRecordId:'frozen',assignedBadgePoints:2}]}}};
   require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'tax'},{series:'Kanto',gym:3});
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(target,requestId,user)=>send('perk',{command:'choose-badge-bandit',playerId:'p0',targetPlayerId:target,requestId},user);
 const choice=()=>require('../perk-battle-choices').choice(read(id).state,'p0','badge-bandit');
 const correct=requestId=>send('undo',{command:'undo',decisionId:choice().id,requestId});
 const base=read(id),budget=s=>require('../perk-runtime').effectiveBadgePoints(s,s.players[1]);
 assert.match((await pay(id)).body.error,/Badge Bandit/);
 assert.equal((await pick('p1','guest','guest')).status,403);
 assert.equal((await pick('p0','self')).status,409);
 const missed=structuredClone(base);missed.state.battleRecords.find(b=>b.id==='b01').winnerId='p1';store.write(file,missed);
 assert.equal((await pick('p1','not-defeated')).status,409);
 const protectedGame=structuredClone(base);
 protectedGame.state.lingeringStatuses.push({type:'victory-road-witness-protection',status:'active',series:'Kanto',gym:2,targetPlayerId:'p1'});
 store.write(file,protectedGame);assert.equal((await pick('p1','protected')).status,409);
 store.write(file,base);
 const used=await pick('p1','take');assert.equal(used.status,200,used.body.error);assert.equal((await pick('p1','take')).body.duplicate,true);
 assert.equal((await pick('p2','take')).status,409);assert.equal((await pick('p2','another')).status,409);
 const s=read(id).state;assert.equal(s.players[1].badgePoints,1);assert.equal(budget(s),2);
 assert.equal(s.players[1].balance,5000);assert.equal(s.players[0].balance,3000);
 assert.deepEqual(s.battleTeams,base.state.battleTeams);
 const corrected=await correct('reverse');assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.players,base.state.players);assert.deepEqual(read(id).state.moneyLedger,base.state.moneyLedger);
 for(const temporary of [false,true]){
   const floor=structuredClone(base);floor.state.players[1].badgePoints=temporary?1:0;
   if(!temporary)delete floor.modifierEffectLedger;
   giveAvailablePresence(floor.state,'p1');store.write(file,floor);
   const noLoss=await pick('p1','floor');assert.equal(noLoss.status,200,noLoss.body.error);
   const after=read(id).state;assert.equal(budget(after),temporary?2:1);
   assert.equal(after.moneyLedger.some(r=>r.sourceType==='insurance-fraud'),false);
   assert.deepEqual(after.interactionEvents,[]);assert.equal(require('../class-presence-counter').offer(after,'p1').count,2);
 }
 store.write(file,base);const pass=await pick('','pass');assert.equal(pass.status,200,pass.body.error);
 assert.deepEqual(read(id).state.players,base.state.players);
});

test('Badge Bandit waits for the defeated Trainer’s Presence decision and restores protections on undo',async()=>{
 const id='badge-bandit-presence',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 seed(id,3,g=>{g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
   g.state.players[0].perks=['Badge Bandit'];g.state.players[1].perks=['Insurance Fraud'];giveAvailablePresence(g.state,'p1');});
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=requestId=>send('perk',{command:'choose-badge-bandit',playerId:'p0',targetPlayerId:'p1',requestId});
 const correct=requestId=>send('undo',{command:'undo',decisionId:require('../perk-battle-choices').choice(read(id).state,'p0','badge-bandit').id,requestId});
 const base=read(id);
 for(const protect of [true,false]){
   const used=await pick('use'+protect);assert.equal(used.status,200,used.body.error);
   const event=read(id).state.interactionEvents.at(-1);assert.equal(event.payload.presencePending.playerId,'p1');
   assert.equal((await pay(id)).status,409);
   const answer={activityId:event.id,playerId:'p1',protect,requestId:'reply'+protect};
   assert.equal((await send('presence-choice',answer)).status,403);
   const handled=await send('presence-choice',answer,'guest');assert.equal(handled.status,200,handled.body.error);
   assert.equal((await send('presence-choice',answer,'guest')).body.duplicate,true);
   const s=read(id).state;assert.equal(s.players[1].badgePoints,protect?2:1);
   assert.equal(s.players[1].balance,protect?1000:4000);assert.equal(require('../class-presence-counter').offer(s,'p1').count,protect?1:2);
   const undo=await correct('undo'+protect);assert.equal(undo.status,200,undo.body.error);
   assert.deepEqual(read(id).state.players,base.state.players);
   assert.equal(require('../class-presence-counter').offer(read(id).state,'p1').count,2);
 }
 const g=read(id);g.state=require('../guardian-angel').apply({...g.state,gym:2},{playerId:'p1',id:'angel'},'then').state;g.state.gym=3;store.write(file,g);
 assert.equal((await pick('guardian')).status,200);
 const angel=read(id).state.interactionEvents.at(-1);assert.equal(angel.payload.guardianPending.optional,true);
 assert.equal((await send('guardian-choice',{playerId:'p1',activityId:angel.id,pokemonIds:['p1'],requestId:'select-angel'},'guest')).status,200);
 assert.equal(require('../guardian-angel').available(read(id).state,'p1').length,0);
 assert.equal(read(id).state.players[1].badgePoints,2);assert.equal((await correct('undo-guardian')).status,200);
 assert.equal(require('../guardian-angel').available(read(id).state,'p1').length,1);
 store.write(file,base);const p=read(id);p.state.players[1].trainerClass='';delete p.state.classStateByPlayerId;store.write(file,p);
 assert.equal((await pick('ordinary')).status,200);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal(read(id).state.players[1].badgePoints,2);
 assert.equal((await correct('paid')).status,409);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).state.players[1].badgePoints,1);assert.equal((await correct('after-payment-undo')).status,200);
});

test('Specialist permissions bind one eligible access per Gym to an owned Party member through refund, retry and Team Lock',async()=>{
 const id='specialist-permissions',api='/api/games/'+id,file=path.join(root,'games',id+'.json'),key='Kanto:G8';
 const choices=require('../perk-battle-choices');
 seed(id,8,g=>{
   const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';s.battleRecords=[];
   Object.assign(s.players[0],{perks:['Tera Specialist','Mega Specialist','Z-Move Specialist'],balance:5000,badgePoints:12});
   s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
   s.pokemonRecords=['Venusaur','Pikachu'].map(name=>({id:name,trainerId:'p0',name,status:'Active',rosterType:'Active'}));
   s.teambuilder={activeBuildByPlayerId:{p0:'draft'},buildsByPlayerId:{p0:[{id:'draft',playerId:'p0',series:'Kanto',gym:8,
     slots:[{pokemonRecordId:'Venusaur',teraType:'Grass',item:'Venusaurite'},{pokemonRecordId:'Pikachu',item:'Pikanium Z'}]}]}};
   prepareLockDrafts(s);
   require('../token-control-effects').resolvePayday(s,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'tax'},{series:'Kanto',gym:8});
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(perkId,slotIndex,name,access,requestId,user)=>send('perk',{command:'choose-battle-perk',playerId:'p0',perkId,slotIndex,pokemonIds:[name],access,requestId},user);
 const lock=requestId=>send('player-teams',{command:'submit-team',playerId:'p0',gymId:key,buildId:'draft',requestId});
 const undoPick=(decisionId,requestId)=>send('undo',{command:'undo',decisionId,requestId});
 const permissions=[['tera-specialist',0,'Venusaur','Grass'],['mega-specialist',0,'Venusaur','Venusaurite'],['z-move-specialist',1,'Pikachu','Pikanium Z']];
 assert.equal((await lock('before')).status,409);
 assert.equal((await pick(...permissions[0],'guest','guest')).status,403);
 assert.equal((await pick('mega-specialist',1,'Pikachu','Venusaurite','wrong-species')).status,409);
 assert.equal((await pick('z-move-specialist',0,'Venusaur','Pikanium Z','signature')).status,409);
 assert.equal((await pick('tera-specialist',1,'Venusaur','Grass','wrong-holder')).status,409);
 const base=read(id),released=structuredClone(base);released.state.pokemonRecords[0].status='Released';store.write(file,released);
 assert.equal((await pick(...permissions[0],'off-roster')).status,409);store.write(file,base);
 for(const args of [permissions[0],permissions[2],permissions[1]]){
   const applied=await pick(...args,args[0]);assert.equal(applied.status,200,applied.body.error);
   assert.equal((await pick(...args,args[0])).body.duplicate,true);
 }
 assert.equal((await pick('tera-specialist',0,'Venusaur','Fire','tera-specialist')).status,409);
 assert.equal((await pick('tera-specialist',1,'Pikachu','Fire','another')).status,409);
 assert.deepEqual((await request(api+'/state',null,'guest','GET')).body.state.battlePerkChoices,{});
 const choice=()=>choices.choice(read(id).state,'p0','mega-specialist');
 assert.equal((await undoPick(choice().id,'correct')).status,200);
 assert.equal(read(id).state.players[0].balance,5000);
 assert.equal((await lock('no-stone')).status,409);
 assert.equal((await pick(...permissions[1],'replay')).status,200);
 const confirmed=read(id),wrong=structuredClone(confirmed),slots=wrong.state.teambuilder.buildsByPlayerId.p0[0].slots;
 slots[0].item='';slots[1].item='Venusaurite';slots[1].itemInventoryItemId='perk:mega-specialist';store.write(file,wrong);
 assert.equal((await lock('wrong-pokemon')).status,409);
 store.write(file,confirmed);
 const submitted=await lock('lock');assert.equal(submitted.status,200,submitted.body.error);
 assert.equal((await lock('lock')).body.duplicate,true);
 await confirmOtherTrainers(id,key);
 const s=read(id).state,sets=s.battleTeams[key].p0.lockedSlots.map(x=>x.setSnapshot);
 assert.equal(sets[0].teraType,'Grass');
 assert.deepEqual(sets.slice(0,2).map(x=>[x.item,x.itemInventoryItemId]),[['Venusaurite','perk:mega-specialist'],['Pikanium Z','perk:z-move-specialist']]);
 assert.equal(s.players[0].balance,5000);assert.deepEqual(s.players[0].inventory,[]);
 assert.equal((await undoPick(choice().id,'after-lock')).status,409);
 s.gym=9;assert.equal(choices.choice(s,'p0','mega-specialist'),undefined);
});

test('Limit Testing locks an owned over-cap Pokémon and enforces independent numbered-slot timers after reload',async()=>{
 const id='limit-testing-slots',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const testing=require('../limit-testing'),choices=require('../perk-battle-choices');
 const sets={Pikachu:{ability:'Static',moves:['Quick Attack']},Gengar:{ability:'Cursed Body',moves:['Lick']},
  Gible:{ability:'Sand Veil',moves:['Tackle']},Pichu:{ability:'Static',moves:['Thunder Shock']},
  Bulbasaur:{ability:'Overgrow',moves:['Tackle']},Charmander:{ability:'Blaze',moves:['Scratch']}};
 const slots=ids=>ids.map(pokemonRecordId=>({pokemonRecordId,...sets[pokemonRecordId]}));
 const prepare=(s,gym,ids)=>{
   s.gym=gym;s.currentPhase='battle';s.phaseState['Kanto:G'+gym]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
   s.teambuilder={activeBuildByPlayerId:{p0:'draft'},buildsByPlayerId:{p0:[{id:'draft',playerId:'p0',series:'Kanto',gym,slots:slots(ids)}]}};
  prepareLockDrafts(s);
 };
 seed(id,1,g=>{
   const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';s.battleRecords=[];
   Object.assign(s.players[0],{perks:['Limit Testing','Reinforcements'],badgePoints:0,balance:2000});
   s.pokemonRecords=['Pikachu','Gengar','Gible','Pichu','Bulbasaur','Charmander','Squirtle','Abra'].map(name=>({id:name,trainerId:'p0',name,status:'Active',rosterType:'Active'}));
   prepare(s,1,['Gible','Pikachu']);
   require('../token-control-effects').resolvePayday(s,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'tax'},{series:'Kanto',gym:1});
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(slotIndex,name,requestId,user,extra)=>send('perk',{command:'choose-battle-perk',playerId:'p0',perkId:'limit-testing',pokemonIds:[name],species:name,slotIndex,requestId,...extra},user);
 const lock=requestId=>send('player-teams',{command:'submit-team',gymId:'Kanto:G'+read(id).state.gym,playerId:'p0',buildId:'draft',requestId});
 const correct=(decisionId,requestId)=>send('undo',{command:'undo',decisionId,requestId});
 assert.equal((await lock('before')).status,409);
 assert.equal((await pick(1,'Pikachu','wrong-seat','guest')).status,403);
 for(const [index,name] of [[0,'Gible'],[1,'Gengar'],[6,'Pikachu'],[7,'Pikachu']])assert.equal((await pick(index,name,'invalid')).status,409);
 assert.equal((await pick(1,'Pikachu','stale','host',{expectedVersion:0})).status,409);
 const initial=read(id);
 for(const status of ['Banned','Restricted']){
   const variant=structuredClone(initial);
   const target=variant.state.pokemonRecords.find(p=>p.id==='Pikachu');
   target.name='Pichu';
   variant.state.teambuilder.buildsByPlayerId.p0[0].slots[1].selectedBattleSpecies='Pikachu';
   variant.state.globalPokemonRules={pikachu:{status}};
   store.write(file,variant);
   assert.equal((await pick(1,'Pikachu','unavailable-form')).status,409);
   assert.equal(read(id).state.players[0].balance,2000);
 }
 const borrowed=structuredClone(initial);
 borrowed.state.rosterLoans=[{status:'active',pokemonId:'Pikachu'}];
 store.write(file,borrowed);
 assert.equal((await pick(1,'Pikachu','borrowed')).status,409);
 store.write(file,initial);
 const activated=await pick(1,'Pikachu','activate','host',{duration:90});assert.equal(activated.status,200,activated.body.error);
 assert.equal((await pick(1,'Pikachu','activate')).body.duplicate,true);
 assert.equal((await pick(0,'Pikachu','activate')).status,409);
 const beforeLock=read(id),saved=choices.choice(beforeLock.state,'p0','limit-testing');
 assert.equal(saved.duration,2);assert.equal(beforeLock.state.players[0].balance,2000);
 assert.deepEqual((await request(api+'/state',null,'guest','GET')).body.state.battlePerkChoices,{});
 const changedDraft=structuredClone(beforeLock);
 changedDraft.state.teambuilder.buildsByPlayerId.p0[0].slots=slots(['Pikachu','Gible']);
 store.write(file,changedDraft);
 assert.equal((await lock('waiver-cannot-move')).status,409);
 changedDraft.state.teambuilder.buildsByPlayerId.p0[0].slots=slots(['','Gible']);
 store.write(file,changedDraft);
 assert.equal((await lock('field-another-member')).status,200);
 await confirmOtherTrainers(id,'Kanto:G1');
 assert.deepEqual(testing.active(read(id).state,'p0','Kanto',2),[]);
 store.write(file,beforeLock);
 assert.equal((await correct(saved.id,'undo-choice')).status,200);
 assert.equal(read(id).state.players[0].balance,2000);assert.equal((await lock('after-undo')).status,409);
 assert.equal((await pick(1,'Pikachu','again')).status,200);
 const first=await lock('first-lock');assert.equal(first.status,200,first.body.error);assert.equal((await lock('first-lock')).body.duplicate,true);
 await confirmOtherTrainers(id,'Kanto:G1');
 const g=read(id),s=g.state,firstUse=choices.choice(s,'p0','limit-testing');
 assert.equal(firstUse.fielded,true);assert.equal(s.battleTeams['Kanto:G1'].p0.lockedSlots[1].assignedBadgePoints,0);
 assert.equal((await correct(firstUse.id,'locked')).status,409);
 const forged=structuredClone(s);choices.choice(forged,'p0','limit-testing').duration=1;
 assert.equal((await request(api+'/state',{expectedVersion:g.version,state:forged},'host','PUT')).status,409);
 prepare(s,2,['Pikachu','Gible','Gengar']);s.players[0].badgePoints=10;store.write(file,g);
 assert.deepEqual(testing.active(read(id).state,'p0'),[{slotIndex:1,remaining:2}]);
 assert.equal((await pick(1,'Gible','blocked-slot')).status,409);
 const blocked=await lock('filled-hole');assert.match(blocked.body.error,/Slot 2.*empty/);
 s.teambuilder.buildsByPlayerId.p0[0].slots=slots(['Pikachu','','Gengar','Gible','Pichu','Bulbasaur','Charmander']);
 s.teambuilder.buildsByPlayerId.p0[0].slots[0].assignedBadgePoints=1;store.write(file,g);
 const again=await pick(2,'Gengar','new-gym');assert.equal(again.status,200,again.body.error);
 const second=await lock('second-lock');assert.equal(second.status,200,second.body.error);
 await confirmOtherTrainers(id,'Kanto:G2');
 const next=read(id),team=next.state.battleTeams['Kanto:G2'].p0;
 assert.deepEqual(team.selected,['Pikachu','','Gengar','Gible','Pichu','Bulbasaur','Charmander']);
 assert.equal(team.reinforcementsReserve,true);
 next.state.phaseState['Kanto:G2'].battlePhase.substep='teamPreview';
 next.state.battleSchedules={'Kanto:G2':{generatedBattles:['one','two'].map(id=>({id,player1Id:'p0',player2Id:'p1',status:'Not Started'}))}};store.write(file,next);
 const reserve=(battleId,reserveId)=>send('player-teams',{command:'prepare-reserve',gymId:'Kanto:G2',playerId:'p0',battleId,reserveId,requestId:battleId});
 assert.equal((await reserve('one','Charmander')).status,200);
 const mid=read(id);mid.state.battleSchedules['Kanto:G2'].generatedBattles[0].battleRecordId='done';store.write(file,mid);
 const swap=await reserve('two','Pikachu');assert.equal(swap.status,200,swap.body.error);
 assert.deepEqual(read(id).state.battleTeams['Kanto:G2'].p0.rangerReserve.slotPokemonIds,['Charmander','','Gengar','Gible','Pichu','Bulbasaur']);
 assert.deepEqual(testing.active(read(id).state,'p0','Kanto',3),[{slotIndex:1,remaining:1},{slotIndex:2,remaining:5}]);
 assert.deepEqual(testing.active(read(id).state,'p0','Kanto',4),[{slotIndex:2,remaining:4}]);
 assert.deepEqual(testing.active(read(id).state,'p0','Kanto',8),[]);
});

test('Low Tier Menace applies the locked form’s tier gap to its registered set and refunds its owner on undo',async()=>{
 const id='low-tier-menace-battle',key='Kanto:G4',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const choices=require('../perk-battle-choices');
 seed(id,4,g=>{
   const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
   s.players[0].perks=['Low Tier Menace'];s.players[0].balance=2000;
   s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
   s.battleRecords=[];s.pokemonRecords=['Pichu','Gible','Gengar'].map(name=>({id:name,trainerId:'p0',name,status:'Active',rosterType:'Active'}));
   s.teambuilder={activeBuildByPlayerId:{p0:'draft'},buildsByPlayerId:{p0:[{id:'draft',playerId:'p0',series:'Kanto',gym:4,
     slots:[{pokemonRecordId:'Gible',moves:[]},{pokemonRecordId:'Pichu',selectedBattleSpecies:'Pikachu',moves:[]}]}]}};
   prepareLockDrafts(s);
   require('../token-control-effects').resolvePayday(s,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'tax'},{series:'Kanto',gym:4});
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(pokemonId,requestId,user)=>send('perk',{command:'choose-battle-perk',playerId:'p0',perkId:'low-tier-menace',pokemonIds:[pokemonId],requestId},user);
 assert.equal((await pick('Pichu','early')).status,409);
 const lock=await send('player-teams',{command:'submit-team',playerId:'p0',gymId:key,buildId:'draft',requestId:'lock'});assert.equal(lock.status,200,lock.body.error);
 await confirmOtherTrainers(id,key);
 const before=read(id),team=s=>s.battleTeams[key].p0,levels=s=>team(s).lockedSlots.filter(row=>row.pokemonRecordId).map(row=>row.setSnapshot.level);
 assert.deepEqual(levels(before.state),[100,100]);
 assert.equal((await pick('Pichu','seat','guest')).status,403);assert.equal((await pick('Gengar','bench')).status,409);
 const suppressed=structuredClone(before);require('../token-control-effects').resolveColdWave(suppressed.state,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'wave'},{series:'Kanto',gym:4});
 store.write(file,suppressed);assert.equal((await pick('Pichu','suppressed')).status,409);store.write(file,before);
 const applied=await pick('Pichu','use');assert.equal(applied.status,200,applied.body.error);
 assert.equal((await pick('Pichu','use')).body.duplicate,true);
 assert.equal((await pick('Gible','use')).status,409);assert.equal((await pick('Gible','second')).status,409);
 const after=read(id),saved=choices.choice(after.state,'p0','low-tier-menace');
 assert.equal(saved.levels,1);assert.deepEqual(levels(after.state),[100,101]);assert.equal(after.state.players[0].balance,2000);
 assert.deepEqual(after.state.pokemonRecords,before.state.pokemonRecords);
 const forged=structuredClone(after.state);choices.choice(forged,'p0','low-tier-menace').levels=12;
 assert.equal((await request(api+'/state',{expectedVersion:after.version,state:forged},'host','PUT')).status,409);
 assert.deepEqual((await request(api+'/state',null,'guest','GET')).body.state.battlePerkChoices,{});
 const correct=()=>send('undo',{command:'undo',decisionId:saved.id,requestId:'undo'});
 const played=structuredClone(after);played.state.battleRecords.push({id:'played',player1Id:'p0',player2Id:'p1',series:'Kanto',gym:4});
 store.write(file,played);assert.equal((await correct()).status,409);store.write(file,after);
 assert.equal((await correct()).status,200);assert.deepEqual(levels(read(id).state),[100,100]);assert.equal(read(id).state.players[0].balance,2000);
 assert.equal((await pick('Gible','new-target')).status,200);assert.deepEqual(levels(read(id).state),[103,100]);
 const advanced=read(id).state;advanced.gym++;assert.equal(choices.choice(advanced,'p0','low-tier-menace'),undefined);
 for(const [effect,expected] of [['haze',100],['inverse-candy',97],['level-equalizer',100]]){
   const variant=structuredClone(before),s=variant.state;
   if(effect==='level-equalizer')s.modifierInstances=[{id:'eq',modifierId:effect,gymKey:key,status:'active'}];
   else s.lingeringStatuses.push({id:effect,type:'curse-'+effect,status:'active',targetPokemonId:'Gible',series:'Kanto',gym:4,
     applicationScope:'rosterInstance',duration:'gym',payload:effect==='haze'?{negateBuffs:true}:{invertLevels:true}});
   const slot=team(s).lockedSlots[0];slot.adaptiveSets=[{level:100,moves:['Tackle']},{level:100,moves:['Sand Attack']}];
   store.write(file,variant);const response=await pick('Gible',effect);assert.equal(response.status,200,response.body.error);
   const applied=team(read(id).state).lockedSlots[0];assert.equal(applied.setSnapshot.level,expected);
   assert.deepEqual(applied.adaptiveSets,slot.adaptiveSets.map(set=>({...set,level:expected})));
 }
});

test('Wildcard and Limit Removal persist private positional choices through Team Lock',async()=>{
 const id='slot-perk-lock',key='Kanto:G1',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const choices=require('../perk-battle-choices'),rules=require('../server-team-rules');
 seed(id,1,g=>{
   const s=g.state;
   g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
   s.players[0].perks=['Wildcard','Limit Removal'];s.players[0].badgePoints=0;s.players[0].balance=3000;
   s.currentPhase='battle';s.phaseState[key]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
   s.battleRecords=[];s.pokemonRecords=['Pikachu','Gengar'].map(name=>({id:name,trainerId:'p0',name,status:'Active',rosterType:'Active'}));
   s.teambuilder={activeBuildByPlayerId:{p0:'draft'},buildsByPlayerId:{p0:[{id:'draft',playerId:'p0',series:'Kanto',gym:1,
     slots:[{pokemonRecordId:'Pikachu',moves:[]},{},{pokemonRecordId:'Gengar',moves:[],slotIndex:0}]}]}};
   prepareLockDrafts(s);
   require('../token-control-effects').resolvePayday(s,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'tax'},{series:'Kanto',gym:1});
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(perkId,slotIndex,requestId,user)=>send('perk',{command:'choose-battle-perk',playerId:'p0',perkId,slotIndex,requestId},user);
 const lock=()=>send('player-teams',{command:'submit-team',gymId:key,playerId:'p0',buildId:'draft',requestId:'lock'});
 const correct=(decisionId,requestId)=>send('undo',{command:'undo',decisionId,requestId});
 assert.equal((await lock()).status,409);
 assert.equal((await pick('wildcard',0,'foreign','guest')).status,403);
 for(const index of [-1,6,null,'0'])assert.equal((await pick('wildcard',index,'invalid')).status,409);
 const first=await pick('wildcard',0,'first');assert.equal(first.status,200,first.body.error);
 assert.equal((await pick('wildcard',0,'first')).body.duplicate,true);
 assert.equal((await pick('wildcard',1,'first')).status,409);
 const firstId=choices.choice(read(id).state,'p0','wildcard').id;
 assert.equal((await correct(firstId,'undo-first')).status,200);
 assert.equal(read(id).state.players[0].balance,3000);
 assert.equal((await pick('wildcard',0,'again')).status,200);
 assert.equal((await lock()).status,409);
 assert.equal((await pick('limit-removal',2,'second')).status,200);
 const chosen=read(id),owner=chosen.state.players[0],draft=chosen.state.teambuilder.buildsByPlayerId.p0[0];
 assert.deepEqual([owner.balance,owner.badgePoints,owner.inventory],[3000,0,[]]);
 assert.deepEqual((await request(api+'/state',null,'guest','GET')).body.state.battlePerkChoices,{});
 const forged=structuredClone(chosen.state);choices.choice(forged,'p0','wildcard').slotIndex=1;
 assert.equal((await request(api+'/state',{expectedVersion:chosen.version,state:forged},'host','PUT')).status,409);
 const denied=mutate=>{
   const copy=structuredClone(chosen);mutate(copy.state,copy.state.teambuilder.buildsByPlayerId.p0[0]);
   assert.equal(rules.buildLockedTeam(copy.state,'p0',copy.state.teambuilder.buildsByPlayerId.p0[0],new Date().toISOString()).ok,false);
 };
 denied((s,b)=>{b.slots.reverse();});
 denied(s=>{s.gym=2;});
 denied(s=>{s.pokemonRecords[1].trainerId='p1';});
 denied(s=>{s.globalPokemonRules={gengar:{status:'Banned'}};});
 denied(s=>{s.globalPokemonRules={gengar:{status:'Restricted'}};});
 denied(s=>{s.modifierInstances=[{gymKey:key,modifierId:'natural-league',status:'active'}];});
 const hex=s=>s.lingeringStatuses.push({id:'hex',type:'badge-hex',status:'active',series:'Kanto',gym:1,targetPokemonId:'Gengar',
   applicationScope:'rosterInstance',duration:'permanent',payload:{badgeRequirementIncrease:1}});
 denied(hex);
 const taxed=structuredClone(chosen.state);hex(taxed);taxed.players[0].badgePoints=1;
 const taxedDraft=taxed.teambuilder.buildsByPlayerId.p0[0];taxedDraft.slots[2].assignedBadgePoints=1;
 assert.equal(rules.buildLockedTeam(taxed,'p0',taxedDraft,new Date().toISOString()).ok,true);
 denied(s=>require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'wave'},{series:'Kanto',gym:1}));
 assert.equal(rules.createValidationContext(chosen.state).teambuilderRequiredBadgePointsForSlot({...draft.slots[0],slotIndex:1}),2);
 const outside=structuredClone(chosen);outside.state.phaseState[key].flowState='teamLock';store.write(file,outside);
 const secondId=choices.choice(chosen.state,'p0','limit-removal').id;
 assert.equal((await correct(secondId,'late')).status,409);store.write(file,chosen);
 const locked=await lock();assert.equal(locked.status,200,locked.body.error);
 assert.equal((await lock()).body.duplicate,true);
 await confirmOtherTrainers(id,key);
 const slots=read(id).state.battleTeams[key].p0.lockedSlots;
 assert.deepEqual(slots.slice(0,3).map(s=>[s.pokemonRecordId,s.assignedBadgePoints,s.effectiveTierCap]),
   [['Pikachu',0,'Safari'],['',0,'LC'],['Gengar',0,'Master Elite']]);
 assert.equal((await correct(secondId,'locked')).status,409);
});

test('Bench Warmer and Small Sponsor bind owner choices to actual Gym payment and ordered correction',async()=>{
 const id='battle-choice-pair',key='Kanto:G2',file=path.join(root,'games',id+'.json'),api='/api/games/'+id;
 const initial=seed(id,2,g=>{
   const s=g.state;s.players[0].perks=['Bench Warmer','Small Sponsor'];
   g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
   s.pokemonRecords=['field','reserve','bench1','bench2','boxed','released','opponent'].map(p=>({id:p,name:'Abra',trainerId:p==='opponent'?'p1':'p0',status:p==='released'?'Released':'Active',rosterType:p==='boxed'?'Legacy':'Active'}));
   s.battleTeams={[key]:{p0:{locked:true,lockedSlots:['field','reserve'].map(pokemonRecordId=>({pokemonRecordId}))}}};
   for(const b of s.battleRecords.filter(b=>b.player1Id==='p0'))b.player1Pokemon=[{pokemonId:'field',kos:b.player2Id==='p1'?6:3},{pokemonId:'reserve',kos:0}];
 });
 const choose=(perkId,pokemonIds,targetPlayerId,requestId,user)=>request(api+'/perk',{command:'choose-battle-perk',playerId:'p0',perkId,pokemonIds,targetPlayerId,requestId,expectedVersion:read(id).version},user);
 const correct=decisionId=>{const version=read(id).version;return request(api+'/undo',{command:'undo',decisionId,requestId:'correct-'+version,expectedVersion:version});};
 const phase=(g,phase)=>{g.state.currentPhase=phase;g.state.phaseState[key].currentPhase=phase;store.write(file,g);};
 const battle=structuredClone(initial);battle.state.battleRecords=[];phase(battle,'battle');
 assert.equal((await choose('small-sponsor',['field'],'p1','seat','guest')).status,403);
 const started=structuredClone(battle);
 started.state.battleSchedules={[key]:{generatedBattles:[{player1Id:'p1',player2Id:'p0',status:'In Progress'}]}};store.write(file,started);
 assert.equal((await choose('small-sponsor',['field'],'p1','too-late')).status,409);
 const suppressed=structuredClone(battle);
 require('../token-control-effects').resolveColdWave(suppressed.state,{targetPlayerId:'p0',choiceKind:'perks',sourceEffectId:'wave'},{series:'Kanto',gym:2});
 store.write(file,suppressed);assert.equal((await choose('small-sponsor',['field'],'p1','frozen')).status,409);
 store.write(file,battle);
 assert.equal((await choose('small-sponsor',['bench1'],'p1','bench')).status,409);
 assert.equal((await choose('small-sponsor',['field'],'p0','self')).status,409);
 const picked=await choose('small-sponsor',['field'],'p1','sponsor');assert.equal(picked.status,200,picked.body.error);
 assert.equal((await choose('small-sponsor',['field'],'p1','sponsor')).body.duplicate,true);
 assert.equal((await choose('small-sponsor',['reserve'],'p1','sponsor')).status,409);
 const chosen=read(id),sponsorId=require('../perk-battle-choices').choice(chosen.state,'p0','small-sponsor').id;
 const guest=await request(api+'/state',null,'guest','GET');assert.equal(guest.status,200,guest.body.error);
 assert.deepEqual(guest.body.state.battlePerkChoices,{});
 const unchanged=require('../private-draft-snapshots').restore(chosen,guest.body.state,'guest');
 assert.equal(unchanged.ok,true);assert.deepEqual(unchanged.state.battlePerkChoices,chosen.state.battlePerkChoices);
 const forged=structuredClone(chosen.state);require('../perk-battle-choices').choice(forged,'p0','small-sponsor').targetPlayerId='p2';
 assert.equal((await request(api+'/state',{expectedVersion:chosen.version,state:forged},'host','PUT')).status,409);
 chosen.state.battleRecords=initial.state.battleRecords;store.write(file,chosen);
 assert.equal((await correct(sponsorId)).status,409);
 phase(chosen,'battle-results');
 assert.match((await pay(id)).body.error,/Bench Warmer/);
 for(const invalid of [['reserve'],['boxed'],['released'],['opponent'],['bench1','bench1']]){
   assert.equal((await choose('bench-warmer',invalid,'','bad-choice')).status,409);
 }
 assert.equal((await choose('bench-warmer',['bench1','bench2'],'','two')).status,200);
 const split=read(id),decision=require('../perk-battle-choices').choice(split.state,'p0','bench-warmer').id;
 assert.equal((await pay(id)).status,200);
 const settled=read(id),awards=settled.state.gymResults[0].placements.find(p=>p.playerId==='p0').perkPayout;
 assert.deepEqual(awards,[{perkId:'small-sponsor',name:'Small Sponsor',amount:2500}]);
 assert.deepEqual(settled.state.pokemonRecords.filter(p=>p.effectBuffs?.length).map(p=>[p.id,p.effectBuffs[0].amount]),[['bench1',1],['bench2',1]]);
 assert.equal((await pay(id)).body.duplicate,true);assert.equal((await correct(decision)).status,409);
 assert.equal((await undo(id)).status,200);assert.deepEqual(read(id).state.pokemonRecords,initial.state.pokemonRecords);
 const reversed=await correct(decision);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal((await choose('bench-warmer',['bench2'],'','one')).status,200);
 const repaired=read(id);const stats=repaired.state.battleRecords.find(b=>b.player1Id==='p0' && b.player2Id==='p1').player1Pokemon;
 delete stats[0].kos;store.write(file,repaired);assert.equal((await pay(id,{requestId:'repay'})).status,409);
 stats[0].kos=2;store.write(file,repaired);
 assert.equal((await pay(id,{requestId:'repay'})).status,200);
 const replay=read(id);assert.equal(replay.state.pokemonRecords.find(p=>p.id==='bench2').effectBuffs[0].amount,2);
 assert.equal(replay.state.gymResults[0].placements.find(p=>p.playerId==='p0').perkPayout[0].amount,1000);
 const calc=require('../gym-payment-calculation');
 for(const selectedSide of [[{pokemonId:'field',kos:0}],[{pokemonId:'reserve',kos:3}]]){
   const s=structuredClone(repaired.state);s.battleRecords.find(b=>b.player1Id==='p0' && b.player2Id==='p1').player1Pokemon=selectedSide;
   assert.ok(!(calc.inputs(s).placements.find(p=>p.playerId==='p0').perkPayout||[]).some(row=>row.perkId==='small-sponsor'));
 }
});

test('Bench Warmer recovers archived registration, ignores unrelated Payday and permits passing under Payday',async()=>{
 const id='archived-bench',api='/api/games/'+id,key='Kanto:G2',file=path.join(root,'games',id+'.json');
 const initial=seed(id,2,game=>{
   const s=game.state;s.players[0].perks=['Bench Warmer'];s.players[0].balance=999;
   const roster=playerId=>[playerId+'-field'];
   game.battlePreparationReceipts=[{gymId:key,requestId:'preview',broughtPokemonByPlayer:s.players.map(p=>({playerId:p.id,pokemonIds:roster(p.id)}))}];
   for(const b of s.battleRecords)for(const side of [1,2])b['player'+side+'Pokemon']=roster(b['player'+side+'Id']).map(pokemonId=>({pokemonId,kos:0}));
   s.pokemonRecords=[{id:'p0-field',name:'Abra',trainerId:'p0',status:'Active'},{id:'bench',name:'Kadabra',trainerId:'p0',status:'Active'}];
   require('../token-control-effects').resolvePayday(s,{actorPlayerId:'p1',targetPlayerId:'p1',sourceEffectId:'payday-bench'},{series:'Kanto',gym:2});
 });
 const pick=(pokemonIds,requestId)=>request(api+'/perk',{command:'choose-battle-perk',perkId:'bench-warmer',playerId:'p0',pokemonIds,requestId,expectedVersion:read(id).version});
 const missing=structuredClone(initial);delete missing.battlePreparationReceipts;store.write(file,missing);
 assert.equal((await pick(['bench'],'missing-party')).status,409);
 assert.equal((await pick([],'pass-missing-party')).status,200);
 assert.equal((await pay(id)).status,200);
 store.write(file,initial);
 const view=(await request(api+'/state',null,'host','GET')).body;
 assert.deepEqual(view.privateGameplay.benchPartyIds,{p0:['p0-field']});
 assert.equal((await pick(['p0-field'],'illegal')).status,409);
 assert.equal((await pick(['bench'],'free')).status,200);store.write(file,initial);
 assert.deepEqual(read(id).state.moneyLedger,initial.state.moneyLedger);
 assert.equal((await pick([],'pass')).status,200);assert.equal((await pick([],'pass')).body.duplicate,true);
 const skipped=read(id);assert.equal(skipped.state.players[0].balance,999);
 assert.equal((await pay(id)).status,200);assert.equal(read(id).state.pokemonRecords[1].effectBuffs,undefined);
 assert.equal((await undo(id)).status,200);
 const decision=require('../perk-battle-choices').choice(skipped.state,'p0','bench-warmer').id;
 assert.equal((await request(api+'/undo',{command:'undo',decisionId:decision,requestId:'undo-pass',expectedVersion:read(id).version})).status,200);
 const ready=read(id);ready.state.players[0].balance=1000;store.write(file,ready);
 const active=await pick(['bench'],'activate');assert.equal(active.status,200,active.body.error);
 assert.equal((await pick(['bench'],'activate')).body.duplicate,true);
 const charged=read(id);assert.deepEqual(charged.state.players.slice(0,2).map(p=>p.balance),[1000,1000]);
 const source=require('../perk-battle-choices').choice(charged.state,'p0','bench-warmer').id;
 assert.equal((await request(api+'/undo',{command:'undo',decisionId:source,requestId:'undo-active',expectedVersion:charged.version})).status,200);
 assert.deepEqual(read(id).state.players.slice(0,2).map(p=>p.balance),[1000,1000]);
});

test('Homegrown checks the preceding Series and requires three returning record IDs',async()=>{
 for(const returning of [2,3]){
  const id='homegrown-series-'+returning;
  seed(id,1,g=>{
   const s=g.state;
   s.seriesOrder=['Johto','Kanto'];
   s.players[0].perks=['Homegrown'];
   const lock=ids=>({locked:true,lockedSlots:ids.map(pokemonRecordId=>({pokemonRecordId}))});
   s.battleTeams={'Johto:G9':{p0:lock(['a','b',returning===3?'c':'d'])},'Kanto:G1':{p0:lock(['a','b','c'])}};
   s.pokemonRecords=['a','b','c','d'].map(key=>({id:key,trainerId:'p0',name:'Abra',rosterType:'Active',status:'Active'}));
  });
  const payment=await pay(id);
  assert.equal(payment.status,200,payment.body.error);
  const levels=read(id).state.pokemonRecords.flatMap(p=>(p.effectBuffs||[]).map(b=>[p.id,b.perkId]));
  assert.deepEqual(levels,returning===3?[['a','homegrown'],['b','homegrown'],['c','homegrown']]:[]);
 }
});

test('Pokerus and Homegrown pause awards under Cold Wave and expire Levels on omitted Pokémon',async()=>{
 const id='party-level-suppression';
 seed(id,3,g=>{
  const s=g.state;
  s.players[0].perks=['Pokerus','Homegrown'];
  s.lingeringStatuses=[{id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'p0',payload:{suppressedSystem:'perks'}}];
  s.battleTeams={'Kanto:G3':{p0:{locked:true,lockedSlots:[{pokemonRecordId:'in'}]}}};
  s.pokemonRecords=['in','out'].map(key=>({id:key,trainerId:'p0',effectBuffs:['homegrown','pokerus'].map(perkId=>({id:perkId+key,type:'levelBonus',amount:1,perkId,sourceType:'party-level-perk',sourcePlayerId:'p0'}))}));
 });
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.deepEqual(read(id).state.pokemonRecords.map(p=>p.effectBuffs.map(b=>b.id)),[['homegrownin','pokerusin'],[]]);
});

test('Tax Collector Gym Start designation and grouped Bench Warmer payment support Presence, Insurance Fraud and ordered undo',async()=>{
 const id='tax-split-bench',key='Kanto:G2',api='/api/games/'+id,file=path.join(root,'games',id+'.json');
 const tax=require('../perk-tax-collector');
 seed(id,2,g=>{
   const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
   s.players[0].perks=['Bench Warmer','Insurance Fraud'];s.players[1].perks=['Tax Collector'];giveAvailablePresence(s);
   s.currentPhase='start';s.phaseState[key]={currentPhase:'start',flowState:'gymStart'};tax.open(s);
   s.pokemonRecords=['field','abra','eevee'].map(id=>({id,name:id,trainerId:'p0',status:'Active',rosterType:'Active'}));
   s.battleTeams={[key]:{p0:{locked:true,lockedSlots:[{pokemonRecordId:'field'}]}}};
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const pick=(user='guest')=>send('perk',{command:'tax-collector-pick',playerId:'p1',targetId:'p0',requestId:'designate'},user);
 const answer=(protect,requestId,targetId=tax.pending(read(id).state)?.id,user='host')=>send('perk',{command:'tax-collector-answer',playerId:'p0',targetId,protect,requestId},user);
 const ok=reply=>assert.equal(reply.status,200,JSON.stringify(reply.body.error));
 const correct=async decisionId=>ok(await send('undo',{command:'undo',decisionId,requestId:'back-'+read(id).version}));
 const decision=()=>read(id).state.log[0].id;
 assert.equal((await pick('host')).status,403);
 ok(await pick());assert.equal((await pick()).body.duplicate,true);
 const initial=tax.pending(read(id).state).id;
 const stored=read(id),forged=structuredClone(stored.state);tax.current(forged).marks[0].status='active';
 assert.equal((await request(api+'/state',{expectedVersion:stored.version,state:forged},'host','PUT')).status,409);
 const fake={...tax.pending(stored.state),status:'resolved'};
 assert.equal((await request(api+'/activity',fake)).status,409);
 assert.equal((await answer(true,'wrong',initial,'guest')).status,403);
 ok(await answer(true,'prevent'));assert.equal(tax.current(read(id).state).marks[0].status,'prevented');
 assert.equal(read(id).state.players[0].balance,1000);await correct(decision());
 ok(await answer(false,'allow',initial));assert.equal((await answer(false,'allow',initial)).body.duplicate,true);
 const g=read(id);assert.equal(g.state.players[0].balance,4000);assert.equal(g.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').length,1);
 g.state.currentPhase='battle-results';g.state.phaseState[key]={currentPhase:'battle-results',flowState:'gymPayout'};store.write(file,g);
 ok(await send('perk',{command:'choose-battle-perk',playerId:'p0',perkId:'bench-warmer',pokemonIds:['abra','eevee'],requestId:'bench'}));
 ok(await pay(id));assert.equal((await pay(id)).body.duplicate,true);
 const settled=read(id),first=tax.pending(settled.state);
 assert.deepEqual(tax.current(settled.state).charges.map(c=>c.effectName),['Bench Warmer']);
 assert.deepEqual(settled.state.pokemonRecords.slice(1).map(p=>p.effectBuffs[0].amount),[1,1]);
 ok(await answer(true,'prevent-charge'));
 let s=read(id).state;
 assert.equal(tax.pending(s),undefined);assert.equal(tax.current(s).charges[0].status,'prevented');
 assert.equal(s.players[0].balance,settled.state.players[0].balance);
 assert.equal((await undo(id)).status,409);
 await correct(decision());assert.equal(tax.pending(read(id).state).id,first.id);
 ok(await answer(false,'pay-charge'));s=read(id).state;
 assert.equal(tax.pending(s),undefined);assert.equal(s.players[0].balance,settled.state.players[0].balance-750);
 assert.equal(s.players[1].balance,settled.state.players[1].balance+750);
 assert.equal(s.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').length,1);
 await correct(decision());ok(await undo(id));s=read(id).state;
 assert.deepEqual(tax.current(s).charges,[]);assert.equal(s.players[0].balance,4000);assert.equal(tax.pending(s),undefined);
 assert.ok(s.pokemonRecords.every(p=>!p.effectBuffs?.length));
 s.gym++;tax.open(s);assert.deepEqual(tax.current(s).marks,[]);assert.equal(tax.pendingOwner(s),'p1');
});

test('Tax Collector charges for automatic Iron Wall grants and restores the charge on Gym payment correction',async()=>{
 const id='tax-iron-wall',key='Kanto:G2',tax=require('../perk-tax-collector');
 const initial=seed(id,2,g=>{
   const s=g.state;s.players[0].perks=['Iron Wall'];s.players[1].perks=['Tax Collector'];
   tax.open(s);tax.current(s).marks.push({id:'designation',playerId:'p1',targetId:'p0',status:'active'});
   const ids=['first','second','third'];s.pokemonRecords=ids.map(id=>({id,name:'Abra',trainerId:'p0',status:'Active'}));
   s.battleTeams={[key]:{p0:{locked:true,lockedSlots:ids.map(pokemonRecordId=>({pokemonRecordId}))}}};
   for(const b of s.battleRecords.filter(b=>b.player1Id==='p0'))b.player1Pokemon=ids.map(pokemonId=>({pokemonId,kos:0}));
 });
 const response=await pay(id);assert.equal(response.status,200,response.body.error);const s=read(id).state;
 assert.deepEqual(s.pokemonRecords.map(p=>p.effectBuffs[0].amount),[2,2,2]);
 assert.deepEqual(tax.current(s).charges.map(c=>c.status),['paid']);
 assert.equal(s.moneyLedger.filter(r=>r.playerId==='p0'&&r.sourceType==='tax-collector').reduce((sum,r)=>sum+r.amount,0),-750);
 const undone=await undo(id);assert.equal(undone.status,200,undone.body.error);
 assert.deepEqual(read(id).state.players,initial.state.players);assert.deepEqual(tax.current(read(id).state).charges,[]);
});
test('Cold Storage Purge Event restart withdraws the owner choice and replay restores the original offers',async()=>{
 const id='cold-storage-event-purge';
 seed(id,3,g=>{
   configurePurge(g);
   const p=g.state.players[1];
   Object.assign(p,{trainerClass:'Fisherman',trainerClassInstanceId:'fish',inventory:[{id:'owned',canonicalId:'honey-token',type:'TOKEN'}]});
   (g.state.classStateByPlayerId||={})[p.id]={className:'Fisherman',instanceId:'fish'};
   g.state.pokemonRecords[0].name='Seel';
 });
 const settled=await pay(id);assert.equal(settled.status,200,settled.body.error);
 const paid=read(id),award=paid.coldStorageAwards[0];assert.equal(award.pokemonId,'brought1');
 const correct=(command,requestId)=>pay(id,{command,requestId,paymentId:paid.gymPayments.payments.at(-1).id});
 const restarted=await correct('purge-restart','restart');assert.equal(restarted.status,200,restarted.body.error);
 assert.equal(read(id).coldStorageAwards.length,0);
 const replay=await correct('purge-replay','replay');assert.equal(replay.status,200,replay.body.error);
 assert.deepEqual(read(id).coldStorageAwards,[award]);
 assert.equal(read(id).state.pokemonRecords[0].unrecoverable,true);
});
test('Cold Storage Purge Curse payment correction removes the pending award',async()=>{
 const id='cold-storage-curse-payment';
 seed(id,3,g=>{
   configureBattleParties(g);
   const p=g.state.players[1];
   Object.assign(p,{trainerClass:'Fisherman',trainerClassInstanceId:'fish',inventory:[{id:'owned',type:'TOKEN',canonicalId:'honey-token'}]});
   (g.state.classStateByPlayerId||={})[p.id]={className:'Fisherman',instanceId:'fish'};
   g.state.pokemonRecords[0].name='Seel';
   g.state.interactionEvents=[{id:'root',actorPlayerId:'p0',status:'resolved',resolution:'resolved',payload:{tokenId:'purge-curse',consumptionRecordId:'spend'}}];
   g.state.lingeringStatuses=[{id:'marker',type:'curse-purge',status:'active',series:'Kanto',gym:3,serverManaged:true,sourceEffectId:'root'}];
   g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spend','p0'])}};
   g.refereeResolutionReceipts={root:{identity:JSON.stringify(['root']),resolution:{result:'resolved'}}};
 });
 const result=await pay(id);assert.equal(result.status,200,result.body.error);
 assert.equal(read(id).coldStorageAwards.length,1);
 const reversed=await undo(id);assert.equal(reversed.status,200,reversed.body.error);
 assert.equal(read(id).coldStorageAwards.length,0);assert.equal(read(id).state.pokemonRecords[0].status,'Active');
});

test('Tax Collector designation offers Guardian first and preserves both defenses through ordered undo',async()=>{
 const id='tax-collector-guardian',api='/api/games/'+id,tax=require('../perk-tax-collector'),guardian=require('../guardian-angel');
 seed(id,2,g=>{
  const s=g.state;g.members.push({userId:'guest',role:'player'});s.players[1].siteUserId='guest';
  s.players[1].perks=['Tax Collector'];giveAvailablePresence(s);
  s.currentPhase='start';s.phaseState['Kanto:G2']={currentPhase:'start',flowState:'gymStart'};
  s.lingeringStatuses=[guardian.apply({...s,gym:1},{id:'policy',playerId:'p0'},'award').effect];tax.open(s);
 });
 const send=(route,body,user)=>request(api+'/'+route,{expectedVersion:read(id).version,...body},user);
 const ok=res=>assert.equal(res.status,200,JSON.stringify(res.body));
 ok(await send('perk',{command:'tax-collector-pick',playerId:'p1',targetId:'p0',requestId:'pick'},'guest'));
 const event=tax.pending(read(id).state),answer={command:'tax-collector-answer',targetId:event.id,playerId:'p0',requestId:'pass-policy',protect:false};
 assert.ok(event.payload.offer.policyId);
 ok(await send('perk',answer,'host'));assert.ok(tax.pending(read(id).state).payload.offer.count);
 const pass=read(id).state.log[0].id;
 ok(await send('undo',{command:'undo',decisionId:pass,requestId:'undo-pass'},'host'));
 assert.ok(tax.pending(read(id).state).payload.offer.policyId);
 ok(await send('perk',{...answer,requestId:'use-policy',protect:true},'host'));
 assert.equal(guardian.available(read(id).state,'p0').length,0);assert.equal(tax.pending(read(id).state),undefined);
 ok(await send('undo',{command:'undo',decisionId:read(id).state.log[0].id,requestId:'undo-policy'},'host'));
 assert.equal(guardian.available(read(id).state,'p0').length,1);
});

test('Painter Sketch Training uses private team commands, reload, payout correction and host choice undo',async()=>{
 const id='painter-sketch-training',key='Kanto:G3',api='/api/games/'+id;
 seed(id,3,g=>{
   const s=g.state;
   g.members.push({userId:'guest',role:'player'});
   const sample=require('./class-elemental-fixture')('Painter').state;
   const owner=s.players.find(p=>p.id==='p1');
   Object.assign(owner,{trainerClass:'Painter',trainerClassInstanceId:'painter',siteUserId:'guest'});
   s.classStateByPlayerId={p1:{className:'Painter',instanceId:'painter',obtainedSeries:'Kanto',obtainedGym:1}};
   s.pokemonRecords=[{...sample.pokemonRecords[0],id:'carrier',trainerId:'p1'}];
   s.currentPhase='battle';s.phaseState[key]=sample.phaseState[key];
   s.teambuilder={activeBuildByPlayerId:{p1:'draft'},buildsByPlayerId:{p1:[{id:'draft',playerId:'p1',series:'Kanto',gym:3,slots:[{pokemonRecordId:'carrier',moves:['Sketch']}]}]}};
   prepareLockDrafts(s,'p1');
 });
 const send=(command,requestId,extra={},user='guest')=>request(api+'/player-teams',{command,requestId,expectedVersion:read(id).version,playerId:'p1',gymId:key,...extra},user);
 assert.equal((await send('sketch-training','host',{pokemonId:'carrier'},'host')).status,403);
 const chosen=await send('sketch-training','select',{pokemonId:'carrier'});assert.equal(chosen.status,200,chosen.body.error);
 assert.equal((await send('sketch-training','select',{pokemonId:'carrier'})).body.duplicate,true);
 const privateState=async user=>(await request(api+'/state',null,user,'GET')).body.state;
 assert.deepEqual((await privateState('host')).classStateByPlayerId.p1.sketchTraining,{});
 assert.equal((await privateState('guest')).classStateByPlayerId.p1.sketchTraining[key].pokemonId,'carrier');
 const locked=await send('submit-team','lock',{buildId:'draft'});assert.equal(locked.status,200,locked.body.error);
 await confirmOtherTrainers(id,key,'p1');
 const g=read(id);g.state.currentPhase='battle-results';g.state.phaseState[key]={currentPhase:'battle-results',flowState:'gymPayout'};
 store.write(path.join(root,'games',id+'.json'),g);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 assert.equal((await privateState('guest')).classStateByPlayerId.p1.sketchTraining[key].earned,true);
 const reverse=await undo(id);assert.equal(reverse.status,200,reverse.body.error);
 assert.equal(read(id).state.classStateByPlayerId.p1.sketchTraining[key].earned,false);
 const decision=g.undoFoundation.decisions.find(d=>d.type==='undoSketchTraining');
 const reverted=await request(api+'/undo',{command:'undo',decisionId:decision.id,requestId:'undo-choice',expectedVersion:read(id).version});
 assert.equal(reverted.status,200,reverted.body.error);
 assert.equal(read(id).state.classStateByPlayerId.p1.sketchTraining,undefined);
});

test('Sketch Training expires on a host Gym End save and its private carrier returns on boundary undo',async()=>{
 const id='sketch-expiry',key='Kanto:G4',prior='Kanto:G3',api='/api/games/'+id;
 seed(id,4,g=>{
   const s=g.state,p=s.players[1];Object.assign(p,{siteUserId:'guest',trainerClass:'Painter',trainerClassInstanceId:'painter'});
   g.members.push({userId:'guest',role:'player'});
   s.classStateByPlayerId={p1:{instanceId:'painter',className:'Painter',sketchTraining:{[prior]:{playerId:'p1',pokemonId:'private-carrier',series:'Kanto',gym:3,earned:true}}}};
   s.currentPhase='shop';s.phaseState[key]={currentPhase:'shop',flowState:'shopping'};s.transactions=[];
 });
 const baseline=(await request(api+'/state',null,'host','GET')).body;
 const save=state=>request(api+'/state',{state,expectedVersion:read(id).version},'host','PUT');
 const initialized=await save(baseline.state);assert.equal(initialized.status,200,initialized.body.error);
 const ending=(await request(api+'/state',null,'host','GET')).body.state;
 ending.phaseState[key].flowState='endGym';
 ending.log.unshift({id:'end-sketch',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
 const ended=await save(ending);assert.equal(ended.status,200,ended.body.error);
 assert.doesNotMatch(JSON.stringify(ended.body),/private-carrier/);
 assert.equal(read(id).state.classStateByPlayerId.p1.sketchTraining,undefined);
 const corrected=await request(api+'/undo',{command:'undo',requestId:'restore-sketch',decisionId:'end-sketch',expectedVersion:read(id).version});
 assert.equal(corrected.status,200,corrected.body.error);
 assert.equal(read(id).state.classStateByPlayerId.p1.sketchTraining[prior].pokemonId,'private-carrier');
 assert.doesNotMatch(JSON.stringify(corrected.body),/private-carrier/);
});

for(const frozen of [false,true])test('Full Palette bills only uncovered Pokémon and refunds on payout undo, frozen Tera item '+frozen,async()=>{
 const id='full-palette-payment-'+frozen,gymId='Kanto:G3';
 seed(id,3,game=>{
   const s=game.state,owner=s.players[0];
   Object.assign(owner,{trainerClass:'Painter',trainerClassInstanceId:'painter'});
   owner.inventory.push({id:'water',type:'ITEM',teraType:'Water'});
   if(frozen){
     require('./double-major-test-fixture')(s,owner.id,'Firebreather');
     const plan={ownerId:s.players[1].id,targetId:owner.id,due:{series:s.series,gym:s.gym},selected:{item:'water'}};
     (s.lingeringStatuses||=[]).push(...require('../class-fully-paralyzed').resourceStatuses(plan,'frozen-water',['item']));
   }
   s.battleTeams={[gymId]:{}};
   for(const player of s.players){
     const species=player===owner?['Charmander','Torchic','Machop']:['Charmander'];
     const slots=species.map((name,index)=>{
       const pokemonRecordId=player.id+'-'+index;
       s.pokemonRecords.push({id:pokemonRecordId,name,trainerId:player.id,status:'Active',rosterType:'Active'});
       return {pokemonRecordId,teraType:player===owner?['Water','Fire','Ghost'][index]:'',moves:[],assignedBadgePoints:0};
     });
     const lock=require('../server-team-rules').buildLockedTeam(s,player.id,{slots},'2026-12-13T12:00:00Z');
     assert.ok(lock.ok,lock.error);s.battleTeams[gymId][player.id]=lock.team;
     for(const record of s.battleRecords)for(const side of [1,2])if(record['player'+side+'Id']===player.id)
       record['player'+side+'Pokemon']=slots.map(row=>({pokemonId:row.pokemonRecordId,kos:0}));
   }
   game.battlePreparationReceipts=[{gymId,requestId:'preview',...require('../completed-battle-targets').capturePreviewReceipt(s,gymId)}];
   assert.deepEqual(game.battlePreparationReceipts[0].fullPalette,{p0:{base:frozen?['p0-0','p0-2']:['p0-2']}});
   owner.inventory.push({id:'ghost',type:'ITEM',teraType:'Ghost'});
 });
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const saved=read(id),change=saved.gymPayments.payments[0].changes.find(row=>row.playerId==='p0');
 const charge=frozen?1000:500;
 assert.equal(change.fullPaletteCharge.amount,charge);
 assert.equal(saved.state.players[0].balance,change.money.balanceAfter-charge);
 assert.equal((await pay(id)).body.duplicate,true);
 assert.equal(read(id).state.moneyLedger.filter(r=>r.sourceType==='full-palette').length,1);
 const correction=await undo(id);assert.equal(correction.status,200,correction.body.error);
 const restored=read(id);
 assert.equal(restored.state.players[0].balance,change.before.balance);
 assert.equal(restored.state.moneyLedger.find(r=>r.reversesLedgerId===change.fullPaletteCharge.id).amount,charge);
 const replay=await pay(id,{requestId:'repay'});assert.equal(replay.status,200,replay.body.error);
 assert.equal(read(id).state.players[0].balance,saved.state.players[0].balance);
});

test('Painter Class Smeargle counts exceptional slots at payout, survives reload, and reverses its exact Levels',async()=>{
 const id='class-smeargle-growth',key='Kanto:G3';let recipient;
 seed(id,3,g=>{
   const s=g.state,p=s.players[0];
   require('../class-change').finalize(g,p.id,'Painter',{id:'painter-acquisition',sourceEventId:'source',targetPlayerId:p.id},{sourceEventId:'source',phase:'action',now:'now'});
   recipient=s.classStateByPlayerId[p.id].classSmearglePokemonId;
   const records=['Charmander','Pichu','Smeargle'].map((name,i)=>({id:'mon'+i,name,currentSpecies:name,trainerId:p.id,status:'Active',rosterType:'Active'}));
   s.pokemonRecords.push(...records);
   records[1].effectBuffs=[{id:'custom',type:'abilityGrant',status:'active',abilityName:'Regenerator'}];
   const slots=records.slice(0,2).map((r,index)=>({pokemonRecordId:r.id,moves:index?['Sketch']:['Sketch','Ember'],ability:index?'Regenerator':'Blaze',assignedBadgePoints:0}));
   const locked=require('../server-team-rules').buildLockedTeam(s,p.id,{slots},'2026-12-12T12:00:00Z');
   assert.ok(locked.ok,locked.error);
   s.battleTeams={[key]:{[p.id]:locked.team}};
 });
 const before=read(id).state.pokemonRecords.find(p=>p.id===recipient);
 const paid=await pay(id);assert.equal(paid.status,200,paid.body.error);
 const saved=read(id),levels=saved.state.pokemonRecords.find(p=>p.id===recipient).effectBuffs.filter(b=>b.sourceType==='class-smeargle-growth');
 assert.equal(levels.length,1);assert.equal(levels[0].amount,3);assert.equal(require('../token-control-effects').classifyBeneficialEffect(levels[0]),'Permanent Buff');
 const actual=saved.state.pokemonRecords.find(p=>p.id===recipient);
 const setRules=require('../team-set-rules').create({teambuilderRuleContextForPokemon:p=>require('../team-build-validation').ruleContext({activeEffectBuffs:p.effectBuffs||[]})});
 assert.equal(setRules.teambuilderEffectiveLevelForPokemon(actual),setRules.teambuilderEffectiveLevelForPokemon(before)+3);
 const modified=structuredClone(saved);modified.state.pokemonRecords.find(p=>p.id===recipient).effectBuffs.find(b=>b.id===levels[0].id).amount++;
 assert.match(require('../gym-payment-undo').reason(modified,saved.gymPayments.payments[0]),/Reverse later changes/);
 assert.ok(!saved.state.pokemonRecords.find(p=>p.id==='mon2').effectBuffs?.length);
 assert.equal((await pay(id)).body.duplicate,true);
 const corrected=await undo(id);assert.equal(corrected.status,200,corrected.body.error);
 assert.deepEqual(read(id).state.pokemonRecords.find(p=>p.id===recipient),before);
});

test('Painter original offers survive other owners, paid copies never cascade, and Activity Log undo restores the choice',async()=>{
 const id='painter-offers-http',api='/api/games/'+id,copy=require('../class-copy-customization');
 seed(id,1,g=>{
   g.state.currentPhase='action';g.state.phaseState['Kanto:G1']={currentPhase:'action'};
   require('../provisional-declaration-runtime').actionGymState(g.state,{create:true}).turnOrderPlayerIds=g.state.players.map(p=>p.id);
   g.members.push({userId:'guest',role:'player'});
   Object.assign(g.state.players[1],{siteUserId:'guest'});
   for(const p of g.state.players.slice(0,2))Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'painter-'+p.id,balance:2500});
   g.state.players[1].trainerClass='Sage';
   require('./double-major-test-fixture')(g.state,'p1','Painter');
   const buff={id:'original',type:'moveGrant',duration:'permanent',status:'active',moveNames:['Ember']};
   g.state.pokemonRecords=[{id:'original-mon',trainerId:'p2',name:'Charmander',effectBuffs:[buff]},
     {id:'p0-mon',trainerId:'p0',name:'Abra'},{id:'p1-mon',trainerId:'p1',name:'Ditto'}];
   for(let i=0;i<2;i++)copy.captureChanges(g,[{pokemonId:'original-mon',add:[buff]}],'now');
 });
 const rows=read(id).painterCopyOffers;assert.equal(rows.length,2);
 const owner=rows.find(r=>r.playerId==='p0'),other=rows.find(r=>r.playerId==='p1');
 const stateView=async user=>(await request(api+'/state',null,user,'GET')).body.privateGameplay.painterCopyOffersForOwner;
 assert.deepEqual((await stateView('guest')).map(r=>r.id),[other.id]);
 const command={command:'painter-copy',offerId:owner.id,choice:'copy',pokemonId:'p0-mon',playerId:'p0',gymId:'Kanto:G1',requestId:'purchase',expectedVersion:read(id).version};
 assert.equal((await request(api+'/player-teams',command,'guest')).status,403);
 const bought=await request(api+'/player-teams',command);assert.equal(bought.status,200,bought.body.error);
 assert.equal((await request(api+'/player-teams',command)).body.duplicate,true);
 let g=read(id);assert.equal(g.state.players[0].balance,500);
 copy.captureChanges(g,[{pokemonId:'p0-mon',add:g.state.pokemonRecords[1].effectBuffs}],'later');
 assert.equal(g.painterCopyOffers.length,2);
 assert.deepEqual(await stateView('host'),[]);assert.deepEqual((await stateView('guest')).map(r=>r.id),[other.id]);
 const d=g.undoFoundation.decisions.at(-1);
 const reversed=await request(api+'/undo',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:g.version});
 assert.equal(reversed.status,200,reversed.body.error);g=read(id);
 assert.equal(g.state.players[0].balance,2500);assert.deepEqual(g.state.pokemonRecords[1].effectBuffs||[],[]);
 assert.deepEqual((await stateView('host')).map(r=>r.id),[owner.id]);
 const declined=await request(api+'/player-teams',{...command,choice:'decline',requestId:'decline',expectedVersion:g.version});
 assert.equal(declined.status,200,declined.body.error);
 const undoDecline=await request(api+'/undo',{command:'undo',decisionId:read(id).undoFoundation.decisions.at(-1).id,requestId:'undo-decline',expectedVersion:read(id).version});
 assert.equal(undoDecline.status,200,undoDecline.body.error);
 const visit=await request(api+'/action-destination-commits',{playerId:'p0',locationId:'graveyard',serviceId:'graveyard',actionNumber:1,requestId:'visit',expectedVersion:read(id).version});
 assert.equal(visit.status,201,JSON.stringify(visit.body));assert.deepEqual(await stateView('host'),[]);
 assert.equal(read(id).state.players[0].balance,2500);
 assert.deepEqual((await stateView('guest')).map(r=>r.id),[other.id]);
});

test('Manual Referee pass expires only the passing Painter offer and Activity Log undo restores it',async()=>{
 const id='painter-referee-pass',api='/api/games/'+id,copy=require('../class-copy-customization');
 seed(id,1,g=>{
   const s=g.state;s.players=s.players.slice(0,2);s.players[0].perks=['Cool Move'];
   s.currentPhase='action';s.phaseState['Kanto:G1']={currentPhase:'action'};
   s.pokemonRecords=[{id:'abra',trainerId:'p0',name:'Abra',status:'Active',rosterType:'Active',naturalTier:'Ultra'}];
   for(const p of s.players)Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'painter-'+p.id});
   s.players[1].siteUserId='guest';g.members.push({userId:'guest',role:'player'});
   const declared=require('../perk-commands').execute(g,'host',{command:'declare-development-perk',requestId:'declare',expectedVersion:g.version,
     playerId:'p0',perkId:'cool-move',targetPokemonId:'abra',trait:'Ice Beam',assignmentId:'legacy-perk:p0:cool-move'},'now');
   assert.ok(declared.ok,declared.error);Object.assign(g,declared.game);
   const buff={id:'existing-gift',type:'abilityGrant',abilityName:'Blaze',status:'active',duration:'permanent'};
   g.state.pokemonRecords.push({id:'rival',name:'Vulpix',trainerId:'p1',effectBuffs:[buff]});
   copy.capture(g,[{pokemonId:'rival',buff}],'now');
 });
 const old=read(id),event=old.state.interactionEvents[0],step=require('../referee-priority').currentInteractionPromptStep(event);
 const body={activityId:event.id,promptId:step.id,playerId:'p0',expectedVersion:old.version,requestId:'manual-pass'};
 assert.equal((await request(api+'/referee/pass',body,'guest')).status,403);
 assert.equal(copy.offers(read(id),'p0').length,1);
 const passed=await request(api+'/referee/pass',body);assert.equal(passed.status,200,passed.body.error);
 assert.equal(passed.body.refereeUpdate,undefined);
 const saved=read(id);assert.deepEqual(copy.offers(saved,'p0'),[]);
 const reversed=await request(api+'/undo',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo-pass',expectedVersion:saved.version});
 assert.equal(reversed.status,200,reversed.body.error);assert.deepEqual(copy.offers(read(id),'p0'),copy.offers(old,'p0'));
});

test('Open Enrollment keeps the Painter offer until an owner commits, then restores it on reopen',async()=>{
 const id='painter-enrollment',api='/api/games/'+id+'/gym-modifiers',gymKey='Kanto:G3';
 seed(id,3,g=>{
   g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
   g.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
   g.state.pokemonRecords=[{id:'donor',trainerId:'p1',name:'Abra'}];
   givePainterOffer(g,'p0');
   const instanceId=g.state.players[0].trainerClassInstanceId;
   g.state.classStateByPlayerId={p0:{instanceId,className:'Painter',classLock:{source:'artists-toolkit',status:'active',classInstanceId:instanceId,durationGyms:2,obtainedSeries:'Kanto',obtainedGym:1}}};
 });
 const cmd=(command,extra={},user='host')=>request(api,{command,gymKey,modifierId:'open-enrollment',requestId:command,expectedVersion:read(id).version,...extra},user);
 const active=await cmd('apply');assert.equal(active.status,200,active.body.error);
 assert.equal(require('../class-copy-customization').offers(read(id),'p0').length,1);
 const choose={playerId:'p0',className:''};
 assert.equal((await cmd('choose',choose,'guest')).status,403);
 const chosen=await cmd('choose',choose);assert.equal(chosen.status,200,chosen.body.error);assert.deepEqual(chosen.body.painterCopyOffersForOwner,[]);
 assert.equal((await cmd('choose',choose)).body.duplicate,true);
 const reopened=await cmd('undo-choice',{playerId:'p0'});
 assert.equal(reopened.status,200,reopened.body.error);assert.deepEqual(reopened.body.painterCopyOffersForOwner.map(r=>r.name),['Surf']);
});

for(const modifierId of ['item-rental','move-tutor-day'])test('Painter restores only the affected choices on whole Modifier correction: '+modifierId,async()=>{
 const id='paint-whole-'+modifierId,gymKey='Kanto:G5',api='/api/games/'+id+'/gym-modifiers',copy=require('../class-copy-customization');
 seed(id,5,g=>{
   g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
   g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
   g.state.pokemonRecords=[{id:'source',name:'Abra',trainerId:'p2'},{id:'mon0',trainerId:'p0',name:'Pikachu'},{id:'mon1',trainerId:'p1',name:'Bulbasaur'}];
   for(const p of g.state.players.slice(0,2))Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'paint-'+p.id});
   givePainterOffer(g,'p0');
 });
 let seq=0;
 const send=(command,extra={},user='host')=>request(api,{command,modifierId,gymKey,expectedVersion:read(id).version,requestId:'cmd-'+(++seq),...extra},user);
 const staged=await send('apply');assert.equal(staged.status,200,staged.body.error);
 for(const playerId of ['p0','p1']){
   const g=read(id),pokemonId='mon'+playerId.slice(1),source=g.state.modifierInstances.find(r=>r.modifierId===modifierId);
   const detail=modifierId==='item-rental'?{optionId:source.parameters.pool[0].id}:{pokemonId,moveName:require('../modifier-development-commands').tutorCandidates(g.state,playerId,pokemonId)[0]};
   const r=await send('choose',{playerId,...detail},playerId==='p0'?'host':'guest');assert.equal(r.status,200,r.body.error);
   assert.deepEqual(copy.offers(read(id),playerId),[]);
 }
 assert.equal((await send('undo',{},'guest')).status,403);assert.deepEqual(copy.offers(read(id),'p0'),[]);
 const restored=await send('undo');assert.equal(restored.status,200,restored.body.error);
 for(const playerId of ['p0','p1'])assert.deepEqual(copy.offers(read(id),playerId).map(r=>r.name),['Surf']);
});
function seedParlay(id,perks=[]){
 seed(id,1,g=>{
  const s=g.state,key='Kanto:G1';
  s.players[0].trainerClass='Gambler';
  s.players[0].perks=perks;
  s.players[1].siteUserId='guest';
  g.members.push({userId:'guest',role:'member'});
  const schedule=s.battleRecords.map(b=>{
   b.scheduledBattleId='match-'+b.id;
   return {id:b.scheduledBattleId,player1Id:b.player1Id,player2Id:b.player2Id,status:'Completed',battleRecordId:b.id};
  });
  s.battleSchedules={[key]:{generatedBattles:schedule}};
  g.betSlips=[{gymId:key,playerId:'p0',picks:schedule.filter(b=>b.player1Id!=='p0').map((b,i)=>({battleId:b.id,winnerId:b.player1Id,parlay:i<3,paid:true}))}];
 });
}
for(const keep of ['original','reroll'])test('Parlay Lucky Break · single slot, shared use, privacy and stable payout correction · '+keep,async()=>{
 const id='lucky-parlay-'+keep,api='/api/games/'+id;
 seedParlay(id,['Lucky Break']);
 const paid=await pay(id);
 assert.equal(paid.status,200,paid.body.error);
 const offer=()=>require('../class-gambler-rewards').offer(read(id),'p0');
 const {paymentId,choices,canUseLuckyBreak}=offer();
 assert.ok(canUseLuckyBreak);
 const cmd=(requestId,parlayChoice,index=1)=>({command:'bet-slip',step:'parlay',playerId:'p0',requestId,parlayChoice,
   expectedVersion:read(id).version,speciesId:choices[index].id,paymentId:offer().paymentId});
 const send=(c,user)=>request(api+'/player-teams',c,user);
 const restore=(decisionId,requestId)=>request(api+'/undo',{command:'undo',decisionId,requestId,expectedVersion:read(id).version});
 const compare=cmd('compare','compare');
 assert.equal((await send(compare,'guest')).status,403);
 assert.equal((await send({...compare,speciesId:'absent'})).status,409);
 const response=await send(compare);
 assert.equal(response.status,200,response.body.error);
 assert.equal((await send(compare)).body.duplicate,true);
 assert.equal((await send({...compare,speciesId:choices[0].id})).status,409);
 const comparison=offer().comparison,reveal=read(id).undoFoundation.decisions.at(-1);
 assert.equal(comparison.index,1);
 assert.ok(!choices.some(p=>p.id===comparison.challenger.id));
 assert.ok(require('../class-typed-acquisition-pool').tierPool(read(id).state,'p0',2).some(p=>p.id===comparison.challenger.id));
 const other=await request(api,undefined,'guest','GET');
 assert.equal(other.status,200);
 assert.ok(!JSON.stringify(other.body).includes(comparison.challenger.name));
 assert.ok(!require('../perk-lucky-break').availableForPlayer(read(id).state,'p0'));
 assert.equal((await send(cmd('early'))).status,409);
 assert.equal((await send(cmd('wrong',keep,0))).status,409);
 assert.equal((await undo(id)).status,409);
 const retain=cmd('retain',keep);
 assert.equal((await send(retain)).status,200);
 assert.equal((await send(retain)).body.duplicate,true);
 const after=offer(),retained=read(id).undoFoundation.decisions.at(-1);
 assert.deepEqual(after.choices,[choices[0],keep==='original'?choices[1]:comparison.challenger,choices[2]]);
 assert.equal((await send(cmd('twice','compare',2))).status,409);
 assert.equal((await restore(reveal.id,'early-undo')).status,409);
 const claim=await send({...cmd('claim'),speciesId:after.choices[1].id});
 assert.equal(claim.status,200,claim.body.error);
 assert.equal(read(id).state.pokemonRecords.find(p=>p.source==='Parlay').name,after.choices[1].name);
 assert.equal((await restore(retained.id,'early-retain')).status,409);
 assert.equal((await restore(read(id).undoFoundation.decisions.at(-1).id,'undo-claim')).status,200);
 assert.deepEqual(offer(),after);
 assert.equal((await restore(retained.id,'undo-retain')).status,200);
 assert.deepEqual(offer().comparison,comparison);
 assert.equal((await restore(reveal.id,'undo-reveal')).status,200);
 assert.deepEqual(offer(),{paymentId,choices,canUseLuckyBreak:true});
 assert.ok(require('../perk-lucky-break').availableForPlayer(read(id).state,'p0'));
 assert.equal((await undo(id)).status,200);
 assert.equal((await pay(id,{requestId:'again'})).status,200);
 assert.deepEqual(offer().choices,choices);
 assert.equal((await send(cmd('another-slot','compare',2))).status,200);
 assert.deepEqual(offer().comparison,{...comparison,index:2});
});
test('Gambler payout, private Parlay, roster award, correction, stable replay and Jackpot',async()=>{
 const id='gambler-parlay',api='/api/games/'+id;
 seedParlay(id);
 const paid=await pay(id);assert.equal(paid.status,200,JSON.stringify(paid.body).slice(0,250));
 const offer=paid.body.betSlipOptions[0];assert.equal(offer.jackpot,true);
 const {choices,paymentId}=offer.parlay;
 assert.equal(new Set(choices.map(r=>r.id)).size,3);
 const forms=require('../team-form-rules');
 for(const p of choices)assert.ok(forms.tierIndex(p.tier)<=forms.tierIndex(forms.gymNaturalTier(read(id).state))+2);
 const current=()=>require('../class-bet-slip').view(read(id),'p0');
 assert.deepEqual(current().parlay,offer.parlay);
 assert.match(require('../post-payout-boundary').entryReason(read(id)),/Parlay/);
 const cmd={command:'bet-slip',step:'parlay',playerId:'p0',requestId:'claim',expectedVersion:read(id).version,speciesId:choices[1].id,paymentId};
 const send=c=>request(api+'/player-teams',c);
 assert.equal((await send({...cmd,speciesId:'fake'})).status,409);
 const claim=await send(cmd);assert.equal(claim.status,200,JSON.stringify(claim.body).slice(0,220));
 assert.equal((await send(cmd)).body.duplicate,true);
 const saved=read(id),mon=saved.state.pokemonRecords.find(p=>p.source==='Parlay');
 assert.equal(mon.name,choices[1].name);
 assert.equal(saved.state.rosterAcquisitions.at(-1).pokemonId,mon.id);
 assert.equal(current().parlay,undefined);
 assert.equal((await undo(id)).status,409);
 const decision=saved.undoFoundation.decisions.at(-1);
 const corrected=await request(api+'/undo',{command:'undo',decisionId:decision.id,requestId:'correct',expectedVersion:saved.version});
 assert.equal(corrected.status,200,JSON.stringify(corrected.body).slice(0,260));
 assert.deepEqual(current().parlay,offer.parlay);
 assert.ok(!read(id).state.pokemonRecords.some(p=>p.id===mon.id));
 const reversed=await undo(id);assert.equal(reversed.status,200,JSON.stringify(reversed.body).slice(0,220));
 assert.equal(current().jackpot,false);
 const replay=await pay(id,{requestId:'again'});assert.equal(replay.status,200,JSON.stringify(replay.body).slice(0,200));
 assert.deepEqual(current().parlay.choices,choices);
});

for(const modifierId of ['open-enrollment','restricted-list'])test('Opening Take Control limits private access to pending '+modifierId,async()=>{
 const id='control-'+modifierId,base='/api/games/'+id,gymKey='Kanto:G3',enroll=modifierId==='open-enrollment';
 seed(id,3,g=>{
  g.state.currentPhase='start';g.state.phaseState[gymKey]={currentPhase:'start'};g.state.testingTools={freeMode:true};
  g.classWindowLedger={gymKey,status:'complete',entries:[],receipts:[]};
  g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
  g.state.pokemonRecords=g.state.players.flatMap(p=>[0,1].map(i=>({id:p.id+'-'+i,trainerId:p.id,name:'Pikachu',status:'Active',rosterType:'Active'})));
 });
 const post=(route,body,user='host')=>request(base+'/'+route,{requestId:crypto.randomUUID(),expectedVersion:read(id).version,...body},user);
 const view=async user=>(await request(base+'/state',null,user,'GET')).body.privateGameplay;
 const seat=v=>(enroll?v.openEnrollment.choices:v.restrictedList.owners).find(p=>p.playerId==='p1');
 const command={modifierId,gymKey,command:'choose',playerId:'p1',...(enroll?{className:''}:{pokemonIds:['p0-0','p0-1']})};
 const applied=await post('gym-modifiers',{command:'apply',modifierId,gymKey});
 assert.equal(applied.status,200,applied.body.error);
 assert.equal(seat(await view('host')),undefined);
 assert.equal((await post('gym-modifiers',command)).status,403);
 const take=await post('trainer-control',{command:'take',playerId:'p1'});
 assert.equal(take.status,200,take.body.error);
 assert.ok(seat(await view('host')));
 assert.equal(seat(await view('guest')),undefined);
 assert.equal((await post('gym-modifiers',command,'guest')).status,403);
 const result=await post('gym-modifiers',command);
 assert.equal(result.status,200,result.body.error);
 assert.equal(seat(result.body),undefined);
 assert.equal(seat(await view('host')),undefined);
 const reclaim=await post('trainer-control',{command:'reclaim',playerId:'p1',controlId:take.body.control.id},'guest');
 assert.equal(reclaim.status,200,reclaim.body.error);
 assert.ok(seat(await view('guest')));
 assert.equal(seat(await view('host')),undefined);
});

// Only fill unspecified choices. Each scenario still supplies its own disputed
// moves, Abilities, forms, recipients, positions and Badge allocations.
function prepareLockDrafts(s,playerId='p0'){
 const player=s.players.find(p=>p.id===playerId);
 const builder=s.teambuilder;
 const draft=builder.buildsByPlayerId[playerId].find(b=>b.id===builder.activeBuildByPlayerId[playerId]);
 const ctx=require('../server-team-rules').createValidationContext(s);
 for(const [slotIndex,slot] of draft.slots.entries()){
  if(!slot.pokemonRecordId||(slot.ability&&slot.moves?.length))continue;
  const mon=s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
  const params={pokemonRecord:mon,partySlotIndex:slotIndex,heldSlot:slot,inheritanceDonorId:slot.inheritanceDonorId};
  const form=ctx.teambuilderBattlePokemonForSlot(slot,mon);
  if(!slot.ability)slot.ability=ctx.teambuilderAbilityOptionsForPokemon(form,params)[0];
  if(!slot.moves?.length){
   const moves=ctx.legalMoveOptionsForPokemon(form,player,params).filter(m=>m.assignable!==false);
   const move=moves.find(m=>m.category!=='Status')||moves[0];
   assert.ok(move,'Fixture needs a move for '+mon.name);
   slot.moves=[move.name];
  }
 }
 if(!s.players.every(p=>builder.activeBuildByPlayerId[p.id]))prepareOtherTrainers(s,playerId);
}
function prepareRivalDrafts(s,rosterIds){
 const ctx=require('../server-team-rules').createValidationContext(s);
 for(const {id} of s.players.slice(1)){
  const buildId=id+'-party';
  const slots=rosterIds(id).map((pokemonRecordId,slotIndex)=>{
   const slot={pokemonRecordId,slotIndex};
   return {...slot,assignedBadgePoints:ctx.teambuilderRequiredBadgePointsForSlot(slot)};
  });
  s.teambuilder.activeBuildByPlayerId[id]=buildId;
  s.teambuilder.buildsByPlayerId[id]=[{id:buildId,playerId:id,series:s.series,gym:s.gym,slots}];
 }
 for(const {id} of s.players.slice(1))prepareLockDrafts(s,id);
}
function giveRivalsSpecies(s,names){
 for(const player of s.players.slice(1)){
  player.badgePoints=40;
  const id=player.id;
  names.forEach((name,i)=>{
   const recordId=id+'-slot-'+i;
   const existing=s.pokemonRecords.find(p=>p.id===recordId);
   if(existing)existing.name=name;
   else s.pokemonRecords.push({id:recordId,trainerId:id,name,status:'Active',rosterType:'Active'});
  });
 }
 prepareRivalDrafts(s,id=>names.map((_,i)=>id+'-slot-'+i));
}
function chooseOtherDrafts(game,gymKey,sources){
 const drafts=require('../modifier-battle-drafts');
 for(const player of game.state.players.slice(1)){
  if(!player.siteUserId){
   player.siteUserId='trainer-'+player.id;
   game.members.push({userId:player.siteUserId,role:'player'});
  }
  for(const modifierId of sources){
   const playerId=player.id,userId=player.siteUserId;
   for(const command of ['draw','choose']){
    const optionId=command==='choose'?drafts.project(game,userId).offers.find(o=>o.playerId===playerId&&o.modifierId===modifierId).choices[0]:undefined;
    const result=drafts.execute(game,userId,{command,playerId,modifierId,gymKey,optionId,
     expectedVersion:game.version,requestId:[playerId,modifierId,command].join('-')},new Date().toISOString());
    assert.ok(result.ok,result.reason||result.error);
    game=result.game;
   }
  }
 }
 return game;
}
function writeTeamFixture(file,game,rosterIds){
 if(rosterIds)prepareRivalDrafts(game.state,rosterIds);
 prepareLockDrafts(game.state);
 store.write(file,game);
}
