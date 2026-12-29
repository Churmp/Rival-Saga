'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
function fixture(modifierId='token-drop',gym=2){
 const state={series:'Kanto',gym,currentPhase:'start',players:[{id:'a',inventory:[]},{id:'b',inventory:[]}],pokemonRecords:[],log:[],modifierInstances:[]};
 const generation=selection.create({id:'opening',gameId:'game',series:'Kanto',gym,context:adapters.context(state),now:'now'});
 const definition=selection.catalog.entries.find(r=>r.id===modifierId);
 const legal=selection.assess(definition,generation,adapters.providers);assert.equal(legal.status,'eligible');
 const activation=adapters.providers[modifierId].activateRules(generation.context,legal.legalParameters[0]);assert.equal(activation.setupPending,true);
 generation.instances.push({instanceId:'selected',modifierId,gymKey:'Kanto:G'+gym,source:'game-master',status:'pending',contributesToLoad:true,parameters:{},activationOrder:1});
 return {id:'game',version:1,members:[{userId:'host',role:'owner'}],state,openingFlowLedger:{gymKey:'Kanto:G'+gym,stage:'modifiers',generation}};
}
const command=(g,name='apply',requestId=name)=>({command:name,requestId,expectedVersion:g.version,instanceId:'selected'});
for(const modifierId of ['cross-regional-migration','native-season'])test(modifierId+' replays on older Routes without redundant Series and premium-slot fields',()=>{
 const game=fixture(),route={routeId:'route-1',routeNumber:1,residents:[{residentId:'original',speciesId:'pikachu',permanent:true}]};
 game.state.v2={routeEncounterBySeriesId:{Kanto:{routes:[route]}}};
 game.openingFlowLedger.generation.instances[0].modifierId=modifierId;
 const apply=(g,action,id)=>{const r=adapters.resolve(g,'host',command(g,action,id),{now:'now'});assert.ok(r.ok,r.reason);return r.game;};
 const applied=apply(game,'apply','first');
 const record=g=>g.modifierEffectLedger.instances.find(row=>row.modifierId===modifierId);
 const outcome=g=>modifierId==='native-season'?record(g).season.replaced:record(g).routeAdditions.visitors;
 const original=structuredClone(outcome(applied));
 assert.equal(modifierId==='native-season'?original.length:original['route-1'].length,modifierId==='native-season'?1:2);
 const undone=apply(applied,'undo','undo');
 assert.deepEqual(undone.state.v2.routeEncounterBySeriesId.Kanto.routes[0],route);
 assert.deepEqual(outcome(apply(undone,'apply','replay')),original);
});
test('selected Open Format enables real Frontier grants and correction preserves permanent development',()=>{
 let g=fixture('open-format',3);Object.assign(g.state.players[0],{siteUserId:'host',balance:20000});
 g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'a',naturalTier:'Great',status:'Active',rosterType:'Active'}];
 const training=require('../frontier-training-commands'),offers=require('../frontier-training-data');
 const options=g=>training.options(g.state,g.state.pokemonRecords[0],offers.find(o=>o.id==='ability-injection')).map(o=>o.name);
 assert.ok(!options(g).includes('Huge Power'));
 const applied=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(applied.ok,applied.reason);g=applied.game;
 assert.ok(options(g).includes('Huge Power'));assert.ok(!options(g).includes('Wonder Guard'));
 g.state.currentPhase='action';const timing=require('../provisional-declaration-runtime');
 timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];
 assert.ok(timing.reserveDestination(g.state,{playerId:'a',locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,requestId:'reserve'},'now').ok);
 g.frontierReplay={[JSON.stringify(['Kanto',3,'a',1])]:['ability-injection','move-injection','day-care']};
 const frontier=require('../frontier-commands');let seq=0;
 const run=(command,fields={})=>{const r=frontier.execute(g,'host',{command,playerId:'a',requestId:'frontier-'+(++seq),expectedVersion:g.version,...fields},'now');assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));};
 run('enter',{pokemonId:'p'});run('purchase',{offerId:'ability-injection',useCredit:false,category:''});
 const index=g.state.actionServiceSessions[0].pending.choices[0].options.findIndex(o=>o.name==='Huge Power');assert.ok(index>=0);
 run('resolve',{choiceIndex:index});
 const pokemon=structuredClone(g.state.pokemonRecords[0]);assert.equal(pokemon.effectBuffs.at(-1).duration,'permanent');
 g.state.currentPhase='start';
 const undone=adapters.resolve(g,'host',command(g,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.ok(!options(undone.game).includes('Huge Power'));
 assert.deepEqual(undone.game.state.pokemonRecords[0],pokemon);
 assert.ok(require('../server-team-rules').createAccess(undone.game.state,Date.now()).teambuilderAbilityOptionsForPokemon(pokemon).includes('Huge Power'));
});
for(const id of ['move-embargo','ability-embargo'])test(id+' selected source suppresses only its injected trait and restores access on undo',()=>{
 const g=fixture(id,3);
 g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[
  {type:'moveGrant',status:'active',sourceName:'Beast Ball',mode:'specific-moves',moveNames:['Fishious Rend'],pokemonRecordId:'p'},
  {type:'abilityGrant',status:'active',abilityName:'Huge Power'}]}];
 const traits=s=>{
  const access=require('../server-team-rules').createAccess(s,Date.parse('2026-12-04T12:00:00Z')),p=s.pokemonRecords[0];
  return {moves:access.legalMoveOptionsForPokemon(p,s.players[0]).map(r=>r.name),abilities:access.teambuilderAbilityOptionsForPokemon(p)};
 };
 const before=traits(g.state);assert.ok(before.moves.includes('Fishious Rend'));assert.ok(before.abilities.includes('Huge Power'));
 assert.equal(adapters.resolve(g,'outsider',command(g)).ok,false);
 const applied=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game)),after=traits(saved.state);
 assert.equal(after.moves.includes('Fishious Rend'),id!=='move-embargo');
 assert.equal(after.abilities.includes('Huge Power'),id!=='ability-embargo');
 assert.ok(after.moves.includes('Quick Attack'));assert.ok(after.abilities.includes('Static'));
 assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);
 assert.equal(adapters.resolve(saved,'host',command(g)).duplicate,true);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.deepEqual(traits(undone.game.state),before);
});
for(const [id,opposite] of [['power-creep','power-recession'],['power-recession','power-creep']])test(id+' excludes the opposing tier shift during selection',()=>{
 const g=fixture(id,2),generation=g.openingFlowLedger.generation;
 const definition=selection.catalog.entries.find(row=>row.id===opposite);
 assert.equal(selection.assess(definition,generation,adapters.providers).reason,'hard_conflict');
});
for(const id of ['tera-festival','tera-embargo'])test(id+' saved source governs Tera access and excludes its conflicting rule',()=>{
 const g=fixture(id,2),rules=require('../server-team-rules');
 g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'}];
 const slot={pokemonRecordId:'p',teraType:'Fire'},build={slots:[slot]};
 const access=s=>rules.createValidationContext(s).teambuilderSlotTeraAccess(s.players[0],slot,build);
 assert.equal(access(g.state).ok,false);
 assert.equal(adapters.resolve(g,'outsider',command(g)).ok,false);
 const applied=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game));
 assert.equal(access(saved.state).status,id);assert.equal(access(saved.state).type,id==='tera-festival'?'Fire':'');
 assert.equal(adapters.resolve(saved,'host',command(g)).duplicate,true);
 const opposite=id==='tera-festival'?'tera-embargo':'tera-festival';
 assert.equal(selection.assess(selection.catalog.entries.find(r=>r.id===opposite),saved.openingFlowLedger.generation,adapters.providers).status,'ineligible');
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.equal(access(undone.game.state).ok,false);
});
for(const id of ['type-tax','sponsored-types','weather-license','terrain-license'])test(id+' offers each legal roll once and rejects a malformed saved roll atomically',()=>{
 const g=fixture(id),gen=g.openingFlowLedger.generation,def=selection.catalog.entries.find(row=>row.id===id);
 const {legalParameters}=selection.assess(def,{...gen,instances:[]},adapters.providers);
 const license=require('../team-permission-rules').abilityLicenseRules[id];
 if(license)assert.deepEqual(legalParameters.map(p=>p[license.parameter]),Object.keys(license.options));
 else{
   const types=require('../modifier-type-bounty').types;
   assert.equal(legalParameters.length,types.length*(types.length-1)/2);
   assert.ok(legalParameters.every(p=>p.types.length===2&&p.types[0]!==p.types[1]&&p.types.every(t=>types.includes(t))));
   assert.equal(new Set(legalParameters.map(p=>[...p.types].sort().join('/'))).size,legalParameters.length);
 }
 gen.instances[0].parameters=license?{[license.parameter]:'invalid'}:{types:['Ice','Ice']};
 const original=structuredClone(g);
 assert.equal(adapters.resolve(g,'host',command(g),{now:'now'}).ok,false);
 assert.deepEqual(g,original);
});
test('weighted Mystery Adoption requires a candidate for every seat',()=>{
 const g=fixture('mystery-adoption'),state=g.state,def=selection.catalog.entries.find(r=>r.id==='mystery-adoption');
 state.pokemonRecords=require('../pokemon-balance-tiers').rows.map((r,i)=>({id:'owned-'+i,name:r.displayName,status:'Active',trainerId:'b'}));
 const session={...g.openingFlowLedger.generation,instances:[],context:adapters.context(state)};
 assert.equal(selection.assess(def,session,adapters.providers).reason,'empty_trainer_adoption_pool');
});
test('weighted Inventory Purge keeps opening eligibility, marks and usage across correction',()=>{
 const g=fixture('token-drop',4),gen=g.openingFlowLedger.generation;
 const definition=selection.catalog.entries.find(r=>r.id==='inventory-purge');
 assert.equal(selection.assess(definition,gen,adapters.providers).reason,'no_markable_tokens');
 const token=id=>({id,name:'Reroll',type:'TOKEN'});
 g.state.players[0].inventory=['one','two','three','duplicate'].map(token);
 g.state.players[1].inventory=[token('duplicate'),{...token('reserved'),reserved:true}];
 gen.context=adapters.context(g.state);gen.createdAt='2026-12-04T12:00:00Z';
 assert.deepEqual(gen.context.openingConsumables,{a:['one','two','three'],b:[]});
 assert.equal(selection.assess(definition,gen,adapters.providers).status,'eligible');
 Object.assign(gen.instances[0],{modifierId:'inventory-purge',source:'natural'});
 g.state.players[1].inventory.push(token('after-opening'));
 const opts={now:'2026-12-04T12:05:00Z',draw:()=>0},applied=adapters.resolve(g,'host',command(g),opts);
 assert.ok(applied.ok,applied.reason);
 const undo=adapters.resolve(applied.game,'host',command(applied.game,'undo'),opts);assert.ok(undo.ok,undo.reason);
 const replay=adapters.resolve(undo.game,'host',command(undo.game,'apply','again'),{...opts,draw:()=>{throw Error('unexpected redraw');}});
 assert.ok(replay.ok,replay.reason);
 const saved=JSON.parse(JSON.stringify(replay.game)),instance=saved.modifierEffectLedger.instances[0];
 assert.deepEqual(instance.parameters.markedTokenIds,['one','two']);
 saved.state.tokenConsumptions=[{tokenId:'one',consumedAt:'2026-12-04T12:02:00Z',status:'restored'}];
 const patch={items:[],log:[]};
 require('../modifier-inventory-purge').settle(saved,instance,patch,'2026-12-04T13:00:00Z');
 assert.deepEqual(patch.items.map(r=>r.id),['two']);
 assert.ok(saved.state.players[1].inventory.some(t=>t.id==='after-opening'));
});
test('weighted Token Holiday correction waits for reversal of a retained Token use',()=>{
 const g=fixture('token-holiday'),holiday=require('../modifier-token-holiday');
 g.openingFlowLedger.generation.instances[0].source='natural';
 const applied=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(applied.ok,applied.reason);
 const saved=applied.game;
 saved.state.tokenConsumptions=[{id:'spend',tokenDefinitionId:'rare-candy',status:'consumed',playerId:'a',tokenId:'candy',inventoryItem:{id:'candy',name:'Rare Candy'}}];
 assert.ok(holiday.retainConfirmed(saved.state,'spend','decision'));
 const reloaded=JSON.parse(JSON.stringify(saved));
 assert.deepEqual(reloaded.state.players[0].inventory,[{id:'candy',name:'Rare Candy'}]);
 assert.match(adapters.resolve(reloaded,'host',command(reloaded,'undo'),{now:'later'}).reason,/retained Token/);
 holiday.reverse(reloaded.state,'decision');
 assert.ok(adapters.resolve(reloaded,'host',command(reloaded,'undo'),{now:'later'}).ok);
});
test('weighted Curse Purge requires a live Curse while future Curse extensions and Restrict protection remain eligible',()=>{
 const g=fixture(),state=g.state;
 const assess=id=>selection.assess(selection.catalog.entries.find(r=>r.id===id),{...g.openingFlowLedger.generation,context:adapters.context(state)},adapters.providers);
 state.lingeringStatuses=[{id:'old',status:'expired',isCurse:true},{id:'restrict',type:'restrict',status:'active'}];
 assert.equal(assess('curse-purge').reason,'no_active_curses');
 for(const id of ['lingering-curses','roster-amnesty'])assert.equal(assess(id).status,'eligible');
 state.lingeringStatuses.push({id:'live',isCurse:true,type:'curse-haze',status:'active',series:'Kanto',gym:2});
 assert.equal(assess('curse-purge').status,'eligible');
});
test('weighted Type Draft eligibility requires usable standings and at most five seats',()=>{
 const g=fixture(),s=g.state,def=selection.catalog.entries.find(r=>r.id==='type-draft');
 const assess=()=>selection.assess(def,{...g.openingFlowLedger.generation,context:adapters.context(s)},adapters.providers);
 assert.equal(assess().reason,'missing_series_standings');
 s.gymResults=[{key:'Kanto:G1',finalizedAt:'before'}];
 s.players.forEach(p=>p.seriesPerformance=[{label:'Kanto',sagaPoints:2}]);
 assert.equal(assess().status,'eligible');
 s.players.push(...['c','d','e','f'].map(id=>({id})));
 assert.equal(assess().reason,'insufficient_draft_types');
});
test('weighted Type Bounty retains its three distinct types across reload and whole-source replay',()=>{
 const g=fixture('type-bounty');g.openingFlowLedger.generation.instances[0].source='natural';
 const applied=adapters.resolve(g,'host',command(g),{now:'now',draw:()=>0});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game)),types=saved.state.modifierInstances[0].parameters.types;
 assert.equal(new Set(types).size,3);
 const undo=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undo.ok,undo.reason);
 const replay=adapters.resolve(undo.game,'host',command(undo.game,'apply','again'),{now:'again',draw:()=>{throw Error('Unexpected redraw');}});
 assert.ok(replay.ok,replay.reason);assert.deepEqual(replay.game.state.modifierInstances[0].parameters.types,types);
});
for(const id of ['trail-closure','route-festival'])test(id+' draws from open progression Routes and replays the exact saved Route',()=>{
 const game=fixture(),gen=game.openingFlowLedger.generation,other=id==='trail-closure'?'route-festival':'trail-closure';
 const routes=[1,2,3].map(routeNumber=>({routeId:'route-'+routeNumber,routeNumber}));
 game.state.v2={routeEncounterBySeriesId:{Kanto:{routes}}};
 gen.context=adapters.context(game.state);
 const row=gen.instances[0];Object.assign(row,{modifierId:id,source:'natural',parameters:{routeNumber:2}});
 const earlier={...row,instanceId:'first',modifierId:other,parameters:{routeNumber:1}};
 const def=selection.catalog.entries.find(r=>r.id===id);
 assert.deepEqual(selection.assess(def,{...gen,instances:[earlier]},adapters.providers).legalParameters,[{routeNumber:2}]);
 gen.instances.unshift(earlier);
 const opts={now:'now',draw:()=>{throw Error('Unexpected Route redraw');}};
 const applied=adapters.resolve(game,'host',command(game),opts);assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game));
 const rules=require('../modifier-action-rules');
 if(id==='trail-closure')assert.equal(rules.closedRoute(saved.state),2);
 else assert.equal(rules.routeFestival(saved.state,2).id,'selected');
 const undo=adapters.resolve(saved,'host',command(saved,'undo'),opts);assert.ok(undo.ok,undo.reason);
 const replay=adapters.resolve(undo.game,'host',command(undo.game,'apply','again'),opts);assert.ok(replay.ok,replay.reason);
 assert.equal(replay.game.state.modifierInstances[0].parameters.routeNumber,2);
 undo.game.state.v2.routeEncounterBySeriesId.Kanto.routes.splice(1,1);
 assert.equal(adapters.resolve(undo.game,'host',command(undo.game,'apply','stale'),opts).ok,false);
});
for(const id of ['catch-release','discovery-bonus'])test(id+' ties the acquisition benefit and correction to the selected source',()=>{
 const game=fixture(id),p=game.state.players[0];p.balance=1000;
 game.openingFlowLedger.generation.instances[0].source='natural';
 game.state.pokemonRecords=[{id:'old',trainerId:p.id,name:'Abra',status:'Active'}];
 game.openingFlowLedger.generation.context=adapters.openingInputs(game.state).context;
 game.state.pokemonRecords[0].status='Released';
 const opts={now:'now'},applied=adapters.resolve(game,'host',command(game),opts);assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game)),state=saved.state;
 const rewards=require('../modifier-acquisition-rewards'),caught={id:'new',trainerId:p.id,name:'Pikachu',status:'Active'};
 state.pokemonRecords.push(caught);
 const payments=rewards.award(state,state.players[0],caught,'caught','now');
 if(id==='catch-release')assert.equal(caught.catchReleaseOffer.modifierId,'selected');
 else{
   assert.deepEqual(state.modifierInstances[0].parameters.openingOwnership.a,['abra']);
   assert.equal(payments[0].modifierInstanceId,'selected');assert.equal(state.players[0].balance,2000);
 }
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo'),opts).ok,false);
 rewards.reverse(state,payments);state.pokemonRecords.pop();
 const undo=adapters.resolve(saved,'host',command(saved,'undo'),opts);assert.ok(undo.ok,undo.reason);
 const replay=adapters.resolve(undo.game,'host',command(undo.game,'apply','again'),opts);assert.ok(replay.ok,replay.reason);
 assert.equal(replay.game.state.players[0].balance,1000);
});
for(const id of ['buyback-program','trading-season'])for(const carried of [false,true])test(id+(carried?' Rule Echo':' selected opening')+' follows actual roster transactions and dependent undo',()=>{
 let game=fixture(id);
 game.members.push({userId:'alice',role:'player'},{userId:'bob',role:'player'});
 game.state.players.forEach((p,i)=>Object.assign(p,{siteUserId:i?'bob':'alice',balance:0,name:p.id}));
 game.state.pokemonRecords=[{id:'p',name:'Kadabra',trainerId:'a',status:'Active',rosterType:'Active'}];
 game.state.pokemonTierOverrides={kadabra:{balanceTier:'Safari'}};
 game.openingFlowLedger.generation.instances[0].source='natural';
 assert.equal(adapters.resolve(game,'alice',command(game),{now:'now'}).ok,false);
 if(carried){
   const prior=game.openingFlowLedger.generation.instances[0];
   Object.assign(prior,{status:'resolved',gymKey:'Kanto:G1'});
   game.state.moneyLedger=game.state.players.map(player=>({id:'old-'+player.id,series:'Kanto',gym:1,playerId:player.id,
     sourceType:id==='buyback-program'?'modifier-buyback':'modifier-trading-season',modifierInstanceId:prior.instanceId,pokemonId:'p'}));
   game.openingFlowLedger={stage:'complete',gymKey:prior.gymKey,receipts:[],generation:{gymKey:prior.gymKey,instances:[prior,
     {modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:prior.instanceId}}]}};
   game.state.testingTools={freeMode:true};
   game.state.gymResults=[{key:prior.gymKey,finalizedAt:'prior',placements:game.state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
   const opening=require('../opening-flow-commands').execute(game,'host',{command:'start',profile:'weighted',gymKey:'Kanto:G2',requestId:'start',expectedVersion:game.version},{now:'2026-01-01T00:00:00Z'});
   assert.ok(opening.ok,opening.reason);game=JSON.parse(JSON.stringify(opening.game));
 }else{
 const activation=command(game);
 const applied=adapters.resolve(game,'host',activation,{now:'now'});assert.ok(applied.ok,applied.reason);
 game=JSON.parse(JSON.stringify(applied.game));
 assert.equal(adapters.resolve(game,'host',activation,{now:'now'}).duplicate,true);
 }
 game.state.currentPhase='action';
 let result;
 if(id==='buyback-program'){
   result=require('../roster-commands').execute(game,'alice',{command:'buyback',playerId:'a',pokemonId:'p',requestId:'buyback',expectedVersion:game.version},'now');
 }else{
   const trades=require('../transaction-commands');
   const offered=trades.execute(game,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'p'}]},requestId:'offer',expectedVersion:game.version},'now');
   assert.ok(offered.ok,offered.error);
   result=trades.execute(offered.game,'bob',{command:'accept',playerId:'b',transactionId:offered.outcome.transactionId,requestId:'accept',expectedVersion:offered.game.version},'now');
 }
 assert.ok(result.ok,result.error);game=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(game.state.players.map(p=>p.balance),id==='buyback-program'?[1000,0]:[1000,1000]);
 assert.ok(game.state.moneyLedger.filter(row=>row.gym===2).every(row=>row.modifierInstanceId===(carried?'selected:echo:Kanto:G2':'selected')));
 game.state.currentPhase='start';
 const blocked=adapters.resolve(game,'host',command(game,'undo'),{now:'later'});
 assert.equal(blocked.ok,false);if(!carried)assert.match(blocked.reason,/roster transaction/);
 const decision=game.undoFoundation.decisions.at(-1);
 const reversed=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'reverse',expectedVersion:game.version},'later');
 assert.ok(reversed.ok,reversed.error);
 assert.deepEqual(reversed.game.state.players.map(p=>p.balance),[0,0]);
 assert.equal(reversed.game.state.pokemonRecords[0].trainerId,'a');
 assert.equal(reversed.game.state.pokemonRecords[0].status,'Active');
 if(carried){assert.equal(reversed.game.state.modifierInstances[0].status,'active');return;}
 const undone=adapters.resolve(reversed.game,'host',command(reversed.game,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),{now:'later'});
 assert.ok(replay.ok,replay.reason);assert.equal(replay.game.state.modifierInstances[0].id,'selected');
});
test('selected Free Exploration keeps purchase provenance through reload and dependent undo',()=>{
 const game=fixture('free-exploration');
 game.state.players[0].siteUserId='host';game.state.players[0].balance=0;
 const applied=adapters.resolve(game,'host',command(game),{now:'now'});assert.ok(applied.ok,applied.reason);
 applied.game.state.currentPhase='action';
 const purchase={command:'purchase-extra',playerId:'a',requestId:'buy',expectedVersion:applied.game.version};
 const route=require('../route-action-commands');
 const bought=route.execute(applied.game,'host',purchase,'now');assert.ok(bought.ok,bought.error);
 const saved=JSON.parse(JSON.stringify(bought.game));
 assert.equal(saved.state.moneyLedger[0].freeExplorationId,'selected');
 assert.equal(saved.state.players[0].balance,0);
 assert.equal(route.execute(saved,'host',purchase,'now').duplicate,true);
 saved.state.currentPhase='start';
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'}).ok,false);
 const decision=saved.state.log.find(row=>row.type==='v2-extra-encounter-purchase'||row.id===bought.game.state.log[0].id);
 const reversed=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:decision.id,requestId:'undo-purchase',expectedVersion:saved.version},'later');
 assert.ok(reversed.ok,reversed.error);
 assert.equal(reversed.game.state.players[0].inventory.length,0);
 const undone=adapters.resolve(reversed.game,'host',command(reversed.game,'undo'),{now:'later'});
 assert.ok(undone.ok,undone.reason);
});
test('weighted Open Season sets the paid price and Conservation Order preserves the purchased encounter',()=>{
 const game=fixture('open-season'),gen=game.openingFlowLedger.generation;
 gen.instances[0].source='natural';
 const order={...gen.instances[0],instanceId:'order',modifierId:'conservation-order',activationOrder:2};
 gen.instances.push(order);
 const early={...gen,instances:[order]};
 for(const id of ['open-season','free-exploration']){
   assert.equal(selection.assess(selection.catalog.entries.find(r=>r.id===id),early,adapters.providers).reason,'fully_suppressed');
 }
 const opts={now:'now'},apply=adapters.resolve(game,'host',command(game),opts);assert.ok(apply.ok,apply.reason);
 const live=apply.game;live.state.players[0].siteUserId='host';live.state.players[0].balance=3000;
 live.state.currentPhase='action';
 const route=require('../route-action-commands');
 const send=(g,cmd,extra={})=>route.execute(g,'host',{command:cmd,playerId:'a',requestId:cmd+'-'+g.version,expectedVersion:g.version,...extra},'now');
 const buy=send(live,'purchase-extra');assert.ok(buy.ok,buy.error);
 const saved=JSON.parse(JSON.stringify(buy.game)),token=saved.state.players[0].inventory[0];
 assert.equal(token.price,1500);assert.ok(saved.state.moneyLedger[0].gymModifierIds.includes('selected'));
 saved.state.currentPhase='start';
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo'),opts).ok,false);
 const blocked=adapters.resolve(saved,'host',{...command(saved,'apply','apply-order'),instanceId:'order'},opts);
 assert.ok(blocked.ok,blocked.reason);blocked.game.state.currentPhase='action';
 assert.match(send(blocked.game,'purchase-extra').error,/Conservation Order/);
 assert.match(send(blocked.game,'extra-encounter',{routeNumber:1,tokenId:token.id}).error,/Conservation Order/);
 assert.deepEqual(blocked.game.state.players[0].inventory,[token]);
 blocked.game.state.currentPhase='start';
 const undo=adapters.resolve(blocked.game,'host',{...command(blocked.game,'undo','undo-order'),instanceId:'order'},opts);
 assert.ok(undo.ok,undo.reason);undo.game.state.currentPhase='action';
 assert.ok(send(undo.game,'purchase-extra').ok);
});
for(const id of ['extended-hours','public-transit','route-rush','free-exploration'])test(id+' preserves the weighted benefit and prevents undo after dependent spending',()=>{
 const game=fixture(id),selectionRow=game.openingFlowLedger.generation.instances[0];
 selectionRow.source='natural';
 const opts={now:'now'},applied=adapters.resolve(game,'host',command(game),opts);
 assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game)),state=saved.state;
 assert.equal(adapters.resolve(saved,'host',command(game),opts).duplicate,true);
 const rules=require('../modifier-action-rules'),timing=require('../provisional-declaration-runtime');
 let spend;
 if(id==='free-exploration'){
   assert.equal(rules.freeExploration(state,'a').id,'selected');
   spend={sourceType:'v2-extra-encounter-purchase',series:'Kanto',gym:2,playerId:'a',freeExplorationId:'selected',amount:0};
   state.moneyLedger=[spend];
   assert.equal(rules.freeExploration(state,'a'),null);
   assert.equal(rules.freeExploration(state,'b').id,'selected');
 }else if(id==='route-rush'){
   assert.deepEqual(rules.routeCost(state,'a'),{actionCost:0,actionModifierId:'selected'});
   spend={type:'route-exploration',playerId:'a',gym:2,actionCost:0,actionModifierId:'selected'};
   state.v2={actionPhaseBySeriesId:{Kanto:{actions:[spend]}}};
   assert.equal(rules.routeCost(state,'a').actionCost,1);
   assert.equal(rules.routeCost(state,'b').actionCost,0);
 }else{
   const visits=timing.actionGymState(state,{create:true}).playerVisits;
   assert.equal(timing.actionAllowance(state,'a'),id==='extended-hours'?4:3);
   visits.a=['graveyard','ranger-base','pokemon-center'].map(locationId=>({locationId,actionCost:1}));
   assert.equal(timing.actionAllowance(state,'a'),4);
   assert.ok(adapters.resolve(saved,'host',command(saved,'undo'),opts).ok);
   spend={locationId:'graveyard',actionCost:1};visits.a.push(spend);
 }
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo'),opts).ok,false);
 spend.undone=true;
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),opts);assert.ok(undone.ok,undone.reason);
 assert.equal(undone.game.state.modifierInstances.length,0);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),opts);
 assert.ok(replay.ok,replay.reason);assert.equal(replay.game.state.modifierInstances[0].id,'selected');
});
for(const id of ['transit-strike','express-service'])test(id+' preserves the saved visit price target and guards spent Actions',()=>{
 const g=fixture(id,3),gen=g.openingFlowLedger.generation,row=gen.instances[0];
 const other=id==='express-service'?'transit-strike':'express-service';
 const pending={...row,instanceId:'first',modifierId:other,parameters:{locationId:'graveyard'}};
 const session={...gen,instances:[pending,{...row,instanceId:'closed',modifierId:'maintenance-day',parameters:{closedLocationIds:['battle-tent']}}]};
 const options=selection.assess(selection.catalog.entries.find(r=>r.id===id),session,adapters.providers).legalParameters;
 assert.ok(options.every(p=>!['graveyard','battle-tent'].includes(p.locationId)));
 row.parameters=options[0];row.source='natural';
 const opts={now:'now',draw:()=>{throw Error('Unexpected price target draw');}};
 const applied=adapters.resolve(g,'host',command(g),opts);assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game));
 assert.equal(require('../modifier-action-rules').visitCost(saved.state,'a',row.parameters.locationId).actionCost,id==='express-service'?0:2);
 const visit={locationId:row.parameters.locationId,actionModifierId:'selected'};
 saved.state.actionPhaseState={selections:{'Kanto-G3':{playerVisits:{a:[visit]}}}};
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo'),opts).ok,false);
 visit.undone=true;
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),opts);assert.ok(undone.ok,undone.reason);
 const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','replay'),opts);assert.ok(replay.ok,replay.reason);
 assert.deepEqual(replay.game.state.modifierInstances[0].parameters,row.parameters);
});
for(const [id,field] of [['intensive-training','intensiveTrainingId'],['research-breakthrough','researchBreakthroughId'],['dark-moon','darkMoonId']])test(id+' retains the weighted source and protects a dependent facility visit',()=>{
 const g=fixture(id,3);g.openingFlowLedger.generation.instances[0].source='natural';
 const result=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(result.ok,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));
 const effects=require('../modifier-facilities');
 assert.equal(effects.active(saved.state,id).id,'selected');
 if(id!=='dark-moon')assert.equal(effects.frontierRules(saved.state)[field],'selected');
 saved.state.actionServiceSessions=[{status:'completed',[field]:'selected'}];
 assert.equal(adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'}).ok,false);
 saved.state.actionServiceSessions[0].status='undone';
 const undo=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});
 assert.ok(undo.ok,undo.reason);assert.equal(effects.active(undo.game.state,id),undefined);
});
for(const id of ['maintenance-day','power-outage'])test(id+' saves a legal target tuple and replays it without another draw',()=>{
 const g=fixture('research-breakthrough',3),generation=g.openingFlowLedger.generation;
 const row=generation.instances[0];Object.assign(row,{instanceId:'frontier',gymKey:generation.gymKey,status:'pending'});
 const definition=selection.catalog.entries.find(r=>r.id===id);
 const options=selection.assess(definition,generation,adapters.providers).legalParameters;
 assert.ok(options.length);
 assert.ok(options.every(p=>!p.closedLocationIds.includes('battle-tent')&&new Set(p.closedLocationIds).size===(id==='power-outage'?2:1)));
 const parameters=options[0];
 generation.instances.push({...row,modifierId:id,source:'natural',activationOrder:2,instanceId:'selected',parameters});
 const draw=()=>{throw Error('Unexpected closure redraw');};
 let r=adapters.resolve(g,'host',command(g),{now:'now',draw});assert.ok(r.ok,r.reason);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.deepEqual(saved.state.modifierInstances[0].parameters,parameters);
 assert.equal(adapters.resolve(saved,'host',command(saved),{now:'now',draw}).duplicate,true);
 r=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later',draw});assert.ok(r.ok,r.reason);
 const replay=adapters.resolve(r.game,'host',command(r.game,'apply','again'),{now:'again',draw});assert.ok(replay.ok,replay.reason);
 assert.deepEqual(replay.game.state.modifierInstances[0].parameters,parameters);
 const changed=structuredClone(g);
 changed.state.modifierInstances=[{modifierId:'express-service',gymKey:generation.gymKey,status:'active',parameters:{locationId:parameters.closedLocationIds[0]}}];
 assert.equal(adapters.resolve(changed,'host',command(changed),{now:'now',draw}).ok,false);
});
for(const id of ['research-breakthrough','intensive-training','dark-moon'])test(id+' saved opening source, retry and correction preserve facility consumers',()=>{
 const g=fixture(id,3),r=adapters.resolve(g,'host',command(g),{now:'now'});assert.equal(r.ok,true,r.reason);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.modifierInstances[0].id,'selected');assert.equal(saved.state.modifierInstances[0].source,'game-master');
 const rules=require('../modifier-facilities').frontierRules(saved.state);
 if(id==='research-breakthrough')assert.equal(rules.researchBreakthroughId,'selected');
 if(id==='intensive-training')assert.equal(rules.intensiveTrainingId,'selected');
 assert.equal(adapters.resolve(saved,'host',command(saved),{now:'retry'}).duplicate,true);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'undo'});assert.equal(undone.ok,true,undone.reason);assert.deepEqual(undone.game.state.modifierInstances,[]);
 const closed=fixture(id,3);closed.state.modifierInstances=[{id:'closed',modifierId:'maintenance-day',gymKey:'Kanto:G3',status:'active',parameters:{closedLocationIds:[id==='dark-moon'?'graveyard':'battle-tent']}}];
 assert.equal(adapters.resolve(closed,'host',command(closed),{now:'now'}).ok,false);
});
for(const [id,pattern] of [['ability-clause',/Ability Clause/],['no-setup',/No Setup/],['tier-diversity',/Tier Diversity/]])test(id+' saved source reaches actual team validation and correction',()=>{
 const g=fixture(id,3);
 g.state.players[0].badgePoints=20;
 g.state.pokemonRecords=['Pikachu','Pikachu','Eevee'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));
 const build={slots:g.state.pokemonRecords.map((p,i)=>({pokemonRecordId:p.id,selectedBattleSpecies:p.name,ability:i===2?'Run Away':'Static',moves:['Swords Dance'],assignedBadgePoints:5}))};
 const messages=state=>require('../server-team-rules').validateTeam(state,'a',build,Date.parse('2026-12-04T12:00:00Z')).issues.map(r=>r.message).join(' ');
 assert.doesNotMatch(messages(g.state),pattern);
 assert.equal(adapters.resolve(g,'outsider',command(g),{now:'now'}).ok,false);
 const applied=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game));assert.match(messages(saved.state),pattern);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.doesNotMatch(messages(undone.game.state),pattern);
});
for(const [id,pattern] of [['restricted-division',/Restricted Division/],['tier-showcase',/Tier Showcase/],['natural-league',/Natural League/]])test(id+' saved source enforces Natural tier through reload and undo',()=>{
 const g=fixture(id,3);g.state.players[0].badgePoints=100;
 g.state.pokemonRecords=['Pikachu','Raichu','Eevee'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));
 g.state.pokemonTierOverrides=Object.fromEntries(['pikachu','raichu','eevee'].map(name=>[name,{balanceTier:'Master Elite'}]));
 const build={slots:g.state.pokemonRecords.map(p=>({pokemonRecordId:p.id,selectedBattleSpecies:p.name,assignedBadgePoints:20}))};
 const messages=state=>require('../server-team-rules').validateTeam(state,'a',build,Date.parse('2026-12-04T12:00:00Z')).issues.map(r=>r.message).join(' ');
 assert.doesNotMatch(messages(g.state),pattern);
 const applied=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game));assert.match(messages(saved.state),pattern);
 assert.equal(adapters.resolve(saved,'host',command(g),{now:'retry'}).duplicate,true);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.doesNotMatch(messages(undone.game.state),pattern);
});
for(const id of ['all-out-offense','technical-battle','item-clause','ability-clause','no-setup','tier-diversity','restricted-division','tier-showcase','natural-league'])test(id+' activates and reverses from a saved natural selection',()=>{
 const g=fixture(id,3);
 g.openingFlowLedger.generation.instances[0].source='natural';
 const result=adapters.resolve(g,'host',command(g),{now:'now'});
 assert.ok(result.ok,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));
 const clauses=require('../team-build-validation').activePartyClauses;
 assert.ok(clauses(saved.state).has(id));
 assert.equal(saved.state.modifierInstances[0].source,'natural');
 assert.equal(saved.state.modifierInstances[0].id,'selected');
 assert.equal(adapters.resolve(saved,'host',command(g),{now:'retry'}).duplicate,true);
 const undone=adapters.resolve(saved,'host',command(saved,'undo'),{now:'later'});
 assert.ok(undone.ok,undone.reason);
 assert.ok(!clauses(undone.game.state).has(id));
 assert.equal(undone.game.openingFlowLedger.generation.instances[0].status,'pending');
});
for(const id of ['casino-night','high-stakes','loyalty-program','city-pass','rescue-week','sellers-market'])test(id+' selected facility source preserves retry, dependency guards and correction',()=>{
 let g=fixture(id);g.state.players[0].inventory=[{id:'old',name:'Potion',type:'ITEM'}];
 const r=adapters.resolve(g,'host',command(g),{now:'now'});assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(g.state.modifierInstances[0].source,'game-master');assert.equal(adapters.resolve(g,'host',command(g),{now:'retry'}).duplicate,true);
 const used=structuredClone(g);used.state.moneyLedger=[{gymModifierIds:['selected']}];assert.equal(adapters.resolve(used,'host',command(used,'undo'),{now:'undo'}).ok,false);
 const undone=adapters.resolve(g,'host',command(g,'undo'),{now:'undo'});assert.equal(undone.ok,true,undone.reason);
 if(id==='sellers-market'){
  undone.game.state.players[0].inventory.push({id:'new',name:'Potion',type:'ITEM'});
  const replay=adapters.resolve(undone.game,'host',command(undone.game,'apply','reapply'),{now:'later'});assert.equal(replay.ok,true,replay.reason);
  assert.deepEqual(replay.game.modifierEffectLedger.instances[0].startingInventory.map(r=>r.itemId),['old']);
 }
});
for(const id of ['move-research-grant','ability-research-grant','frontier-vip','department-store-vip','center-subsidy','ranger-mobilization'])test(id+' saved facility selection activates outside Demo and reverses',()=>{
 let g=fixture(id);const r=adapters.resolve(g,'host',command(g),{now:'now'});assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(g.state.modifierInstances[0].source,'game-master');assert.equal(g.state.modifierInstances[0].id,'selected');
 assert.equal(adapters.resolve(g,'host',command(g),{now:'retry'}).duplicate,true);
 const undone=adapters.resolve(g,'host',command(g,'undo'),{now:'undo'});assert.equal(undone.ok,true,undone.reason);assert.deepEqual(undone.game.state.modifierInstances,[]);
 assert.equal(undone.game.openingFlowLedger.generation.instances[0].status,'pending');
});
test('City Festival uses the remaining open facility and preserves Seller’s Market inventory on replay',()=>{
 const g=fixture('city-festival',4),gymKey='Kanto:G4';
 const row={id:'closures',modifierId:'power-outage',gymKey,status:'active',
   parameters:{closedLocationIds:['battle-tent','pokemon-center','ranger-base','graveyard','gamecorner']}};
 g.state.modifierInstances.push(row);
 const generation=g.openingFlowLedger.generation,definition=selection.catalog.entries.find(d=>d.id==='city-festival');
 const options=selection.assess(definition,{...generation,instances:[],context:adapters.context(g.state)},adapters.providers).legalParameters;
 assert.deepEqual(options.map(o=>o.bonusIds),[['department-store-vip'],['sellers-market']]);
 generation.instances[0].parameters=options[1];
 g.state.players[0].inventory=[{id:'old',name:'Potion',type:'ITEM'}];
 const apply=adapters.resolve(g,'host',command(g),{now:'now'});assert.ok(apply.ok,apply.reason);
 const undo=adapters.resolve(apply.game,'host',command(apply.game,'undo'),{now:'undo'});assert.ok(undo.ok,undo.reason);
 undo.game.state.players[0].inventory.push({id:'new',name:'Potion',type:'ITEM'});
 const replay=adapters.resolve(undo.game,'host',command(undo.game,'apply','again'),{now:'later'});assert.ok(replay.ok,replay.reason);
 assert.deepEqual(replay.game.modifierEffectLedger.instances.find(row=>row.modifierId==='sellers-market').startingInventory.map(i=>i.itemId),['old']);
 const blocked=structuredClone(g);blocked.state.modifierInstances.push({id:'vip',modifierId:'department-store-vip',gymKey,status:'active'});
 assert.equal(selection.assess(definition,{...generation,instances:[],context:adapters.context(blocked.state)},adapters.providers).status,'ineligible');
 assert.equal(adapters.resolve(blocked,'host',command(blocked),{now:'later'}).ok,false);
});
test('Rule Echo preserves a shortfall Festival without adding a newly available bonus',()=>{
 const echo=require('../modifier-rule-echo'),state=fixture('city-festival',5).state,inputs=adapters.openingInputs(state);
 const target={instanceId:'festival',modifierId:'city-festival',status:'active',parameters:{bonusIds:['center-subsidy']}};
 const previous={gymKey:'Kanto:G4',instances:[target,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'festival'}}]};
 const carried=echo.carry(state,previous,inputs,adapters.providers);
 assert.deepEqual(carried.parameters,target.parameters);assert.equal(echo.children(carried).length,1);
 for(const bonusIds of [[],['center-subsidy','center-subsidy'],['center-subsidy','rescue-week']]){
  const invalid=structuredClone(previous);invalid.instances[0].parameters={bonusIds};
  assert.equal(echo.carry(state,invalid,inputs,adapters.providers),null);
 }
});

test('Rule Echo renews a saved Move Tutor Day opportunity without carrying completed choices',()=>{
 const echo=require('../modifier-rule-echo'),state=fixture('move-tutor-day',5).state,inputs=adapters.openingInputs(state);
 const original={instanceId:'tutor',modifierId:'move-tutor-day',status:'active',parameters:{opportunities:1},choices:[{playerId:'a',pokemonId:'old'}],completedPlayerIds:['a']};
 const previous={gymKey:'Kanto:G4',instances:[original,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'tutor'}}]};
 const carried=echo.carry(state,previous,inputs,adapters.providers);
 assert.deepEqual(carried.parameters,{opportunities:1});assert.deepEqual(carried.completedPlayerIds,[]);assert.equal(carried.choices,undefined);
 assert.deepEqual(original.completedPlayerIds,['a']);assert.equal(original.choices.length,1);
});

test('Facility selection excludes closed locations and activation rejects stale closure',()=>{
 const g=fixture('frontier-vip'),definition=selection.catalog.entries.find(r=>r.id==='frontier-vip');
 g.state.modifierInstances.push({id:'closed',modifierId:'maintenance-day',gymKey:'Kanto:G2',status:'active',parameters:{closedLocationIds:['battle-tent']}});
 const session={...g.openingFlowLedger.generation,instances:[],context:adapters.context(g.state)};
 assert.equal(selection.assess(definition,session,adapters.providers).reason,'facility_closed');
 assert.equal(adapters.resolve(g,'host',command(g),{now:'now'}).ok,false);
});
for(const id of require('../modifier-economy-commands').supported)test(id+' selected economy activation retains source, retries and guarded undo',()=>{
 let g=fixture(id);g.state.players.forEach(p=>p.balance=10000);
 const r=adapters.resolve(g,'host',command(g),{now:'now'});assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(g.state.modifierInstances[0].id,'selected');assert.equal(g.state.modifierInstances[0].source,'game-master');
 assert.equal(adapters.resolve(g,'host',command(g),{now:'retry'}).duplicate,true);
 const economy=require('../modifier-economy');assert.ok(economy.active(g.state,id));
 if(id==='prize-money')assert.equal(economy.payout(g.state,[],'a').total,1000);
 if(id==='hazard-pay')assert.equal(economy.payout(g.state,[],'a').total,500);
 if(id==='cost-of-living')assert.equal(economy.actionPrice(g.state,2000).finalPrice,2500);
 if(id==='sale-week')assert.equal(economy.actionPrice(g.state,2000).finalPrice,1500);
 const dependent=structuredClone(g);dependent.modifierEffectLedger.instances[0].awards.push({playerId:'a',amount:1500});
 assert.equal(adapters.resolve(dependent,'host',command(dependent,'undo'),{now:'undo'}).ok,false);
 const undone=adapters.resolve(g,'host',command(g,'undo'),{now:'undo'});assert.equal(undone.ok,true,undone.reason);
 assert.equal(economy.active(undone.game.state,id),undefined);assert.equal(undone.game.openingFlowLedger.generation.instances[0].status,'pending');
});
for(const id of ['tm-giveaway','badge-grant','item-rental','move-tutor-day'])test(id+' selected development activation, owner choice, replay and correction',()=>{
 let g=fixture(id);g.state.players.forEach(p=>{p.badgePoints=2;p.siteUserId=p.id;});
 g.state.pokemonRecords=[{id:'mon',name:'Bulbasaur',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}];
 const tax=require('../perk-tax-collector');
 if(id==='move-tutor-day'){
  const rival=g.state.players.find(p=>p.id==='b');Object.assign(rival,{perks:['Tax Collector'],balance:0});
  g.state.players.find(p=>p.id==='a').balance=500;tax.open(g.state);
  tax.current(g.state).marks.push({id:'tutor-mark',playerId:'b',targetId:'a',status:'active'});
 }
 const initial=structuredClone(g.state.players);let r=adapters.resolve(g,'host',command(g),{now:'now',random:()=>0});assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));
 const dev=require('../modifier-development-commands'),instance=g.modifierEffectLedger.instances[0];
 assert.equal(instance.id,'selected');assert.equal(instance.source,'game-master');
 const saved=structuredClone(instance);
 if(id==='item-rental'||id==='move-tutor-day'){
  const option=id==='item-rental'?{optionId:instance.parameters.pool[0].id}:{pokemonId:'mon',moveName:dev.tutorCandidates(g.state,'a','mon')[0]};
  const body={command:'choose',modifierId:id,gymKey:'Kanto:G2',playerId:'a',requestId:'choice',expectedVersion:g.version,...option};
  assert.equal(dev.execute(g,'b',body,{now:'now'}).ok,false);
  r=dev.execute(g,'a',body,{now:'now'});assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));
  if(id==='item-rental')assert.equal(g.state.players[0].inventory[0].rental,true);
  else {
   assert.deepEqual(g.state.pokemonRecords[0].effectBuffs[0].moveNames,[option.moveName]);
   assert.deepEqual(tax.current(g.state).charges.map(c=>c.effectName),['Move Tutor Day']);
   assert.equal(g.state.players.find(p=>p.id==='a').balance,-250);assert.equal(g.state.players.find(p=>p.id==='b').balance,750);
   assert.equal(dev.execute(g,'a',body,{now:'retry'}).duplicate,true);
  }
 }
 if(id==='badge-grant'||id==='item-rental'){
  const before=structuredClone(g),expiry=dev.settleAtPayout(g,'payout');assert.ok(expiry.patch);
  // gym-payment-undo restores Trainer fields before reversing Modifier cleanup.
  if(id==='badge-grant')g.state.players.forEach(p=>p.badgePoints=before.state.players.find(b=>b.id===p.id).badgePoints);
  dev.reversePayout(g,expiry.patch);assert.deepEqual(g.state.players,before.state.players);
 }
 r=adapters.resolve(g,'host',command(g,'undo'),{now:'undo'});assert.equal(r.ok,true,r.reason);g=r.game;
 assert.deepEqual(g.state.players,initial);assert.deepEqual(g.state.pokemonRecords[0].effectBuffs,[]);
 if(id==='move-tutor-day')assert.deepEqual(tax.current(g.state).charges,[]);
 r=adapters.resolve(g,'host',command(g,'apply','reapply'),{now:'reapply',random:()=>{throw Error('discarded RNG');}});assert.equal(r.ok,true,r.reason);
 assert.deepEqual(r.game.modifierEffectLedger.instances[0].parameters,saved.parameters);
 assert.deepEqual(r.game.modifierEffectLedger.instances[0].grants,saved.grants);
});
for(const id of ['encounter-grant','reroll-grant','token-drop'])test(id+' selected source uses existing grant authority, reload, retry and undo',()=>{
 let g=fixture(id);const before=structuredClone(g.state.players),c=command(g);let calls=0;
 let r=adapters.resolve(g,'host',c,{now:'now',random:()=>{calls++;return .2;}});assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(g.openingFlowLedger.generation.instances[0].status,'resolved');assert.equal(g.state.players.every(p=>p.inventory.length===1),true);
 assert.equal(g.modifierEffectLedger.instances[0].source,'game-master');
 assert.equal(adapters.resolve(g,'host',c,{now:'retry',random:()=>{throw Error('duplicate RNG');}}).duplicate,true);
 const ids=g.state.players.map(p=>p.inventory[0].tokenDefinitionId),used=structuredClone(g);used.state.players[0].inventory=[];
 assert.equal(adapters.resolve(used,'host',command(used,'undo'),{now:'undo'}).ok,false);
 r=adapters.resolve(g,'host',command(g,'undo'),{now:'undo'});assert.equal(r.ok,true,r.reason);g=r.game;
 assert.deepEqual(g.state.players,before);assert.equal(g.openingFlowLedger.generation.instances[0].status,'pending');
 r=adapters.resolve(g,'host',command(g,'apply','reapply'),{now:'reapply',random:()=>{throw Error('must retain RNG');}});assert.equal(r.ok,true,r.reason);
 assert.deepEqual(r.game.state.players.map(p=>p.inventory[0].tokenDefinitionId),ids);assert.equal(calls,id==='token-drop'?2:0);
});
test('Rule Echo keeps all eligible targets in the draw or pauses for the missing lifecycle',()=>{
 const echo=adapters.providers['rule-echo'];
 const target=(modifierId,status='active')=>({modifierId,instanceId:modifierId,status});
 const sources=[target('gate-breach'),target('road-toll','resolved'),target('league-stimulus'),target('rule-echo'),
   {...target('open-format'),suppressed:true},target('power-creep','pending')];
 assert.deepEqual(echo.inspect({activeEchoTargetIds:['road-toll']},sources).legalParameters,
   [{targetInstanceId:'gate-breach'},{targetInstanceId:'road-toll'}]);
 assert.ok(echo.inspect({},[...sources,target('equal-road')]).legalParameters.some(row=>row.targetInstanceId==='equal-road'));
 assert.equal(echo.inspect({},[target('league-stimulus')]).status,'ineligible');
});

test('Rule Echo exposes every catalogued one-Gym source without silently narrowing the draw',()=>{
 const sources=selection.catalog.entries.filter(row=>row.duration.kind==='current-gym').map(row=>({
  modifierId:row.id,instanceId:'catalog:'+row.id,status:'active'
 }));
 const result=adapters.providers['rule-echo'].inspect({},sources);
 assert.equal(result.status,'eligible');
 assert.deepEqual(result.legalParameters,sources.map(row=>({targetInstanceId:row.instanceId})));
});
test('Rule Echo offers each active Party clause and rechecks held-item suppression before carrying it',()=>{
 const echo=require('../modifier-rule-echo'),state={...fixture().state,series:'Kanto',gym:5};
 const inputs=adapters.openingInputs(state);
 const ids=['no-held-items','choice-embargo','open-equipment','all-out-offense','technical-battle','item-clause'];
 const targets=ids.map(modifierId=>({instanceId:'old-'+modifierId,modifierId,status:'active',gymKey:'Kanto:G4',parameters:{}}));
 for(const target of targets)assert.deepEqual(echo.provider.inspect({},[target]).legalParameters,[{targetInstanceId:target.instanceId}]);
 inputs.instances.push({modifierId:'no-held-items',instanceId:'no-items',gymKey:'Kanto:G5',status:'active',contributesToLoad:true});
 for(const target of targets){
  const previous={gymKey:'Kanto:G4',instances:[target,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:target.instanceId}}]};
  const carried=echo.carry(state,previous,inputs,adapters.providers);
  assert.equal(carried?.modifierId??null,['all-out-offense','technical-battle'].includes(target.modifierId)?target.modifierId:null);
 }
});
test('Rule Echo includes saved build and payout targets and expires an invalid saved type pair',()=>{
 const echo=require('../modifier-rule-echo'),state={...fixture().state,series:'Kanto',gym:5};
 const targets=['berry-season','level-equalizer','type-specialization','weather-license','terrain-license','type-tax','sponsored-types']
  .map(modifierId=>({modifierId,instanceId:'old-'+modifierId,gymKey:'Kanto:G4',status:'active'}));
 assert.deepEqual(echo.provider.inspect({},targets).legalParameters,targets.map(row=>({targetInstanceId:row.instanceId})));
 for(const target of targets.slice(-2)){
  const previous={gymKey:'Kanto:G4',instances:[{...target,parameters:{types:['Fire','Fire']}},{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:target.instanceId}}]};
  assert.equal(echo.carry(state,previous,adapters.openingInputs(state),adapters.providers),null);
 }
});
test('Rule Echo offers all seven active payout and pricing sources with one entry per instance',()=>{
 const ids=['prize-money','hazard-pay','knockout-bonus','high-stakes','cost-of-living','sale-week','prospect-showcase'];
 const targets=ids.map(modifierId=>({modifierId,instanceId:'source-'+modifierId,status:'resolved'}));
 const activeEchoTargetIds=targets.map(row=>row.instanceId);
 assert.deepEqual(adapters.providers['rule-echo'].inspect({activeEchoTargetIds},targets).legalParameters,
  activeEchoTargetIds.map(targetInstanceId=>({targetInstanceId})));
});
test('Rule Echo offers active ability, moveset and Battle Tier clauses by instance',()=>{
 const ids=['ability-clause','no-setup','tier-diversity','restricted-division','tier-showcase','natural-league'];
 const echo=adapters.providers['rule-echo'];
 for(const id of ids){
  const instance={modifierId:id,instanceId:'saved-'+id,status:'resolved'};
  assert.equal(echo.inspect({},[instance]).status,'ineligible');
  assert.deepEqual(echo.inspect({activeEchoTargetIds:[instance.instanceId]},[instance]).legalParameters,
   [{targetInstanceId:instance.instanceId}]);
 }
});
test('Rule Echo checks receiving Embargoes for all four exhibitions before assigning load',()=>{
 const state={...fixture().state,series:'Kanto',gym:5},inputs=adapters.openingInputs(state);
 const echo=require('../modifier-rule-echo');
 for(const modifierId of ['aaa-exhibition','alphabet-cup-exhibition','stabmons-exhibition','inheritance-exhibition']){
  const target={modifierId,instanceId:'target',status:'active',parameters:{}};
  const previous={gymKey:'Kanto:G4',instances:[target,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'target'}}]};
  for(const embargoes of [[],['move-embargo'],['ability-embargo'],['move-embargo','ability-embargo']]){
   const instances=embargoes.map(id=>({modifierId:id,instanceId:id,status:'active',gymKey:'Kanto:G5'}));
   const suppressed=modifierId==='inheritance-exhibition'?embargoes.length===2:embargoes.includes(modifierId==='aaa-exhibition'?'ability-embargo':'move-embargo');
   assert.equal(Boolean(echo.carry(state,previous,{...inputs,instances},adapters.providers)),!suppressed,modifierId+' '+embargoes.join(','));
  }
 }
});
test('Rule Echo skips a Trade Deadline suppressed by Ceasefire and a saved transit destination already priced',()=>{
 const echo=require('../modifier-rule-echo'),state={...fixture().state,series:'Kanto',gym:5},gymKey='Kanto:G5';
 for(const [modifierId,parameters,other,otherParameters] of [
  ['trade-deadline',{},'ceasefire',{}],
  ['express-service',{locationId:'ranger-base'},'transit-strike',{locationId:'ranger-base'}]
 ]){
  const inputs=adapters.openingInputs(state),previous={gymKey:'Kanto:G4',instances:[
   {instanceId:'old',modifierId,parameters,status:'active'},{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'old'}}
  ]};
  assert.ok(echo.carry(state,previous,inputs,adapters.providers));
  inputs.instances.push({instanceId:'incoming',modifierId:other,parameters:otherParameters,status:'active',gymKey});
  assert.equal(echo.carry(state,previous,inputs,adapters.providers),null);
 }
});
test('Rule Echo expires a Route target if the receiving Gym already reserves it or has not opened it yet',()=>{
 const echo=require('../modifier-rule-echo'),state={...fixture().state,series:'Kanto',gym:5},inputs=adapters.openingInputs(state);
 inputs.context.routes=[1,2,3,4,5,6].map(routeNumber=>({routeNumber,routeId:'route-'+routeNumber}));
 for(const [modifierId,opposite] of [['route-festival','trail-closure'],['trail-closure','route-festival']]){
  const target={modifierId,instanceId:'target',status:'active',parameters:{routeNumber:2}};
  const previous={gymKey:'Kanto:G4',instances:[target,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'target'}}]};
  assert.ok(echo.carry(state,previous,inputs,adapters.providers));
  const instances=[{modifierId:opposite,instanceId:'reserved',gymKey:'Kanto:G5',status:'active',parameters:{routeNumber:2}}];
  assert.equal(echo.carry(state,previous,{...inputs,instances},adapters.providers),null);
  target.parameters={routeNumber:6};assert.equal(echo.carry(state,previous,inputs,adapters.providers),null);
 }
});
test('Rule Echo skips facility offers when the receiving Gym closes their location',()=>{
 const echo=require('../modifier-rule-echo'),state={...fixture().state,series:'Kanto',gym:5},inputs=adapters.openingInputs(state);
 for(const [location,ids] of [['battle-tent',['move-research-grant','ability-research-grant','frontier-vip','research-breakthrough','intensive-training']],
  ['gamecorner',['casino-night']],['graveyard',['dark-moon']]]){
  const instances=[{instanceId:'closure',modifierId:'maintenance-day',gymKey:'Kanto:G5',status:'active',parameters:{closedLocationIds:[location]}}];
  for(const modifierId of ids){
   const target={instanceId:'source',modifierId,status:'active',parameters:{}};
   const previous={gymKey:'Kanto:G4',instances:[target,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'source'}}]};
   assert.equal(echo.carry(state,previous,{...inputs,instances},adapters.providers),null,modifierId);
  }
 }
});
test('Rule Echo revalidates saved effects, preserves Gate targets and expires each carried instance at End Shopping',()=>{
 const echo=require('../modifier-rule-echo'),boundary=require('../modifier-gym-end');
 const state={...fixture().state,series:'Kanto',gym:5},gymKey='Kanto:G5';
 const inputs=adapters.openingInputs(state);
 for(const id of ['gate-breach','gate-closure','gate-spotlight','detour','equal-road','golden-road','road-toll','victory-road-festival','open-format','power-creep','power-recession','token-holiday','token-embargo']){
  const definition=selection.catalog.entries.find(row=>row.id===id);
  const options=selection.assess(definition,{...inputs,gym:5,gymKey},adapters.providers);
  const target={instanceId:'saved',modifierId:id,status:'active',gymKey:'Kanto:G4',parameters:options.legalParameters.at(-1),contributesToLoad:true};
  const previous={gymKey:'Kanto:G4',instances:[target,{modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'saved'}}]};
  const carried=echo.carry(state,previous,inputs,adapters.providers);
  assert.deepEqual(carried.parameters,target.parameters,id);
  const shop={...state,currentPhase:'shop',phaseState:{[gymKey]:{currentPhase:'shop',flowState:'shopping'}},modifierInstances:[carried]};
  const end={...shop,phaseState:{[gymKey]:{currentPhase:'shop',flowState:'endGym'}}};
  const game={state:end,modifierEffectLedger:{instances:[structuredClone(carried)]}},patch={};
  if(id==='equal-road')assert.deepEqual(require('../victory-road-runtime').gatePool(1,shop),require('../victory-road-runtime').gatePool(4));
  boundary.settle(game,shop,patch,'now');
  assert.equal(game.state.modifierInstances[0].status,'expired',id);
  assert.ok(boundary.undoIds(game.state,shop,patch.modifiers).has(carried.id),id);
 }
});
test('Opening adapters preserve unsupported catalog entries and parameter legality',()=>{
 const g=fixture(),session=g.openingFlowLedger.generation;session.instances=[];
 const pool=selection.eligiblePool(session,adapters.providers);
 for(const id of ['encounter-grant','reroll-grant','token-drop'])assert.ok(pool.eligible.some(r=>r.modifierId===id));
 assert.ok(pool.unsupported.length>0);assert.equal(pool.eligible.length+pool.excluded.length+pool.unsupported.length,selection.catalog.entries.length);
 session.instances=[{instanceId:'existing',modifierId:'token-drop',gymKey:'Kanto:G2',status:'resolved',contributesToLoad:true}];
 assert.equal(selection.assess(selection.catalog.entries.find(r=>r.id==='token-drop'),session,adapters.providers).status,'ineligible');
});
test('Saved selection rejects unauthorized, stale, wrong-phase and forged identities without mutation',()=>{
 const g=fixture(),before=structuredClone(g);
 assert.equal(adapters.resolve(g,'guest',command(g),{now:'now'}).status,403);
 assert.equal(adapters.resolve(g,'host',{...command(g),expectedVersion:0},{now:'now'}).ok,false);
 assert.equal(adapters.resolve(g,'host',{...command(g),instanceId:'forged'},{now:'now'}).ok,false);
 assert.deepEqual(g,before);
 for(const mutate of [g=>g.state.currentPhase='action',g=>g.openingFlowLedger.stage='complete',g=>g.openingFlowLedger.generation.instances[0].parameters={amount:999}]){
  const copy=structuredClone(g);mutate(copy);assert.equal(adapters.resolve(copy,'host',command(copy),{now:'now'}).ok,false);
 }
 const raw=require('../modifier-resource-grant-commands');
 assert.equal(raw.execute(g,'host',{...command(g),modifierId:'token-drop',gymKey:'Kanto:G2',selectedInstanceId:'selected'},{now:'now'}).ok,false);
});

for(const [id,embargo] of [['alphabet-cup-exhibition','move-embargo'],['stabmons-exhibition','move-embargo'],['aaa-exhibition','ability-embargo']]){
 test(id+' is excluded after its matching Embargo and may precede it',()=>{
  const g=fixture(id,3),session=g.openingFlowLedger.generation;
  const definition=key=>selection.catalog.entries.find(row=>row.id===key);
  assert.equal(selection.assess(definition(embargo),session,adapters.providers).status,'eligible');
  const blocked={...session,instances:session.instances.map(row=>({...row,modifierId:embargo}))};
  assert.equal(selection.assess(definition(id),blocked,adapters.providers).reason,'fully_suppressed');
 });
}
