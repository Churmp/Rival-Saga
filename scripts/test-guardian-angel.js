'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../guardian-angel'),I=require('../insurance-policy'),F=require('./referee-response-fixture'),root=require('../referee-resolution-command'),choice=require('../guardian-choice');
test('Existing Infestation hazards remain effective and do not consume Guardian',()=>{
 const g=grant(F.undeclaredFixture());g.state.lingeringStatuses.push({id:'existing',type:'infestation',status:'active',actorPlayerId:'a',targetPlayerId:'b'});
 const result=require('../infestation-runtime').trigger(g.state,{statusId:'existing',playerId:'b',category:'money',resultId:'route-result'},'now');
 assert.equal(result.encounterLost,true);assert.equal(result.rerollAllowed,false);assert.equal(result.status,'pending');assert.equal(G.available(g.state,'b').length,1);
});
test('Independent Guardian uses reset next Gym; authoritative snapshot guard rejects forged uses',()=>{
 const g=grant(F.undeclaredFixture(),'b',2),before=structuredClone(g.state);
 assert.ok(G.preventPlayer(g.state,'b','first','now'));assert.ok(G.preventPlayer(g.state,'b','second','now'));assert.equal(G.preventPlayer(g.state,'b','third','now'),false);
 assert.ok(G.snapshotConflict({state:before},g.state));assert.equal(G.snapshotConflict({state:before},g.state,{allowGuardianUsageUndo:true}),'');
 g.state.gym=2;assert.equal(G.available(g.state,'b').length,2);g.state.gym=3;assert.equal(G.available(g.state,'b').length,0);
});
function grant(g,owner='b',count=1,insurance=0){g.state.seriesOrder=['Previous',g.state.series];for(const [module,n,label] of [[G,count,'guardian'],[I,insurance,'insurance']])for(let i=0;i<n;i++)(g.state.lingeringStatuses||=[]).push(module.apply({...g.state,series:'Previous',gym:9},{id:label+i,playerId:owner},'award').effect);return g;}
function resolve(g){g=F.passAll(g);return root.apply(g,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version},'now');}
function setup(token){const g=grant(F.undeclaredFixture()),e=g.state.interactionEvents[0];g.state.players.find(p=>p.id==='b').siteUserId='bob';Object.assign(e,{targetPlayerId:'b'});Object.assign(e.payload,{tokenId:token,tokenName:token,targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Abra'});g.state.tokenConsumptions[0].tokenDefinitionId=token;g.state.tokenConsumptions[0].inventoryItem.tokenDefinitionId=token;return g;}
function choose(g,id='b-revenge-1'){return choice.execute(g,'bob',{playerId:'b',activityId:'root',pokemonIds:[id],expectedVersion:g.version,requestId:'choose'},'chosen');}
test('Revenge saves one chosen recipient and its associated Item; persists, retries and undoes',()=>{
 const g=grant(require('./revenge-test-fixture').fixture());g.state.players.find(p=>p.id==='b').siteUserId='bob';const pending=resolve(g);assert.equal(pending.ok,true,pending.error);assert.equal(pending.resolution.result,'guardianChoice');assert.equal(G.available(pending.game.state,'b').length,1);assert.equal(pending.game.state.pokemonRecords.filter(p=>p.status==='Released').length,0);
 const saved=JSON.parse(JSON.stringify(pending.game)),r=choose(saved);assert.equal(r.ok,true,r.error);assert.deepEqual(r.resolution.resultData.releasedPokemonIds,['b-revenge-0']);assert.deepEqual(r.resolution.resultData.destroyedInventoryIds,['b-item-0']);assert.equal(G.available(r.game.state,'b').length,0);assert.equal(choose({...r.game,version:saved.version}).duplicate,true);
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d,{wholeUse:true});assert.equal(G.available(r.game.state,'b').length,1);assert.equal(r.game.state.pokemonRecords.filter(p=>p.status==='Released').length,0);
});
function allocate(g,ids,kind='guardian'){
 g.state.players.find(p=>p.id==='b').siteUserId='bob';
 const pending=resolve(g);assert.equal(pending.resolution.result,kind+'Choice');
 const r=require('../'+kind+'-choice').execute(pending.game,'bob',{playerId:'b',activityId:'root',pokemonIds:ids,requestId:'pick',expectedVersion:pending.game.version},'chosen');
 assert.ok(r.ok,r.error);return r;
}
test('Owner can commit two eligible policies and preserve overlapping resources',()=>{
 const ids=['b-revenge-0','b-revenge-1'];
 const first=allocate(grant(require('./revenge-test-fixture').fixture(),'b',2),ids);
 assert.equal(first.resolution.result,'negated');assert.equal(G.available(first.game.state,'b').length,0);
 const second=allocate(grant(require('./revenge-test-fixture').fixture(),'b',1,2),ids,'insurance');
 assert.equal(second.resolution.result,'negated');assert.equal(G.available(second.game.state,'b').length,1);
});
for(const token of ['steal-token','embargo','rebrand','infestation'])test('Guardian can protect current '+token+' recipient through the actual root',()=>{
 const r=allocate(setup(token),[token==='steal-token'?'abra':'b']);
 assert.equal(r.resolution.result,'negated');assert.equal(G.available(r.game.state,'b').length,0);
});
test('Species Curse negates only chosen exact recipient; other copies remain affected',()=>{
 const g=setup('toxic-curse');g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'copy'},{...g.state.pokemonRecords[0],id:'rival-copy',trainerId:'c'});const p=resolve(g);assert.equal(p.ok,true,p.error);assert.equal(p.resolution.result,'guardianChoice');const r=choose(p.game,'copy');assert.equal(r.ok,true,r.error);const curse=r.game.state.lingeringStatuses.find(s=>s.type==='curse-toxic-orb');assert.ok(curse);assert.ok(curse.excludedRosterInstanceIds.includes('copy'));assert.ok(!curse.excludedRosterInstanceIds.includes('abra'));assert.ok(!curse.excludedRosterInstanceIds.includes('rival-copy'));
});
test('Foresight protection remains private and excludes only the chosen marked Pokémon',()=>{
 const g=setup('foresight-curse');g.state.pokemonRecords=Array.from({length:5},(_,i)=>({id:'target'+i,name:'Abra',trainerId:i<2?'b':'c',status:'Active',rosterType:'Active'}));g.state.interactionEvents[0].payload.targetPokemonIds=g.state.pokemonRecords.map(p=>p.id);const p=resolve(g);assert.equal(p.ok,true,p.error);assert.equal(p.resolution.result,'guardianChoice');const r=choose(p.game,'target1');assert.equal(r.ok,true,r.error);const marker=r.game.privateGameplayRecords.find(r=>r.kind==='foresight-marker');assert.deepEqual(marker.excludedRosterInstanceIds,['target1']);assert.equal(G.available(r.game.state,'b').length,0);
});
for(const token of ['restrict-token','extra-ban-token','move-deleter'])test(token+' does not consume Guardian',()=>{const g=setup(token);Object.assign(g.state.interactionEvents[0].payload,{moveName:'Tackle',resourceName:'Tackle'});const r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(G.available(r.game.state,'b').length,1);});

test('Guardian Angel reward source claims, retries, reloads and rejects undo after usage',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards');let g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'alice',name:'A',inventory:[]}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.8,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});g.victoryRoad=start.ledger;const select=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.25});g.victoryRoad=select.ledger;assert.equal(select.roll.sliceId,'guardian-angel');g.victoryRoad.rolls[0].sliceAcceptedAt='now';
 const c={command:'claim',playerId:'a',rollId:start.roll.id,requestId:'claim',expectedVersion:1};const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(R.execute(r.game,'alice',c).duplicate,true);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.lingeringStatuses[0].durationGyms,3);
 const undo={...c,command:'undo-reward',requestId:'undo',expectedVersion:saved.version};assert.equal(R.execute(saved,'host',undo).ok,true);saved.state.lingeringStatuses[0].payload.uses.x={sourceId:'later'};assert.equal(R.execute(saved,'host',undo).ok,false);
});
test('Guardian Angel survives actual Series finalization and expires after the next two Gyms',()=>{
 let g=require('./series-transition-fixture')();g.state=G.apply(g.state,{id:'carry',playerId:'a'},'award').state;const r=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'carry',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);for(const gym of [1,2]){r.game.state.gym=gym;assert.equal(G.available(r.game.state,'a').length,1);}r.game.state.gym=3;assert.equal(G.available(r.game.state,'a').length,0);
});

const commands=require('../graveyard-commands'),timing=require('../provisional-declaration-runtime');
function graveFixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'actor'}],log:[],actionServiceSessions:[]}};timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];return g;}
const cmd=g=>({command:'start',playerId:'a',requestId:'start'+g.version,expectedVersion:g.version});
function reserve(g){return timing.reserveDestination(g.state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');}


function graveReady(family='item-burial',tier=2){const g=graveFixture();reserve(g);let r=commands.execute(g,'actor',cmd(g),'now').game;r.state.players.push({id:'b',name:'B',siteUserId:'bob',inventory:[]});r.state.pokemonRecords=[{id:'one',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'},{id:'two',name:'Kadabra',trainerId:'b',status:'Active',rosterType:'Active'}];r.state.lingeringStatuses=[G.apply({...r.state,gym:2},{id:'grave',playerId:'b'},'award').effect];const session=r.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'rite',status:'targets',choice:{family,name:family,tier}}];return r;}
function presenceGrave(family='item-burial',tier=2){const g=graveReady(family,tier);g.state.lingeringStatuses=[];Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:`${g.state.series}:G${g.state.gym}`}};return g;}
for(const family of ['badge-hex','move-seal','ability-seal','item-burial','restrict-rite'])test('Presence direct Rite '+family+' preserves costs, owner choice, reload and host undo without responses',()=>{
 const g=presenceGrave(family),before=structuredClone(g),c={command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['one','two'],requestId:'rite',expectedVersion:g.version};const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const event=r.game.state.interactionEvents.find(e=>e.payload?.presencePending);assert.ok(event);assert.equal(event.payload.responsesAllowed,false);assert.equal(r.game.state.lingeringStatuses.length,0);assert.equal(commands.execute(r.game,'actor',c,'now').duplicate,true);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect:true,pokemonIds:['two'],requestId:'presence',expectedVersion:r.game.version};assert.equal(api.execute(r.game,'host',body).status,403);const done=api.execute(JSON.parse(JSON.stringify(r.game)),'bob',body,'later');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.classStateByPlayerId.b.presence,1);assert.equal(done.game.state.lingeringStatuses.some(s=>s.targetPokemonId==='two'),false);assert.equal(done.game.state.lingeringStatuses.some(s=>s.targetPokemonId==='one'),true);assert.equal(done.game.state.interactionEvents.find(e=>e.id===event.id).status,'resolved');assert.equal(api.execute(done.game,'bob',body).duplicate,true);
 const d=done.game.undoFoundation.decisions.at(-1),blocked=structuredClone(done.game);blocked.state.classStateByPlayerId.b.presence=0;assert.ok(require('../graveyard-rite-resolution').reason(blocked,d));const u=require('../undo-commands').execute(done.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:done.game.version},'undo');assert.equal(u.ok,true,u.error);assert.equal(u.game.state.classStateByPlayerId.b.presence,2);assert.equal(u.game.state.lingeringStatuses.length,0);assert.equal(u.game.state.actionServiceSessions[0].sacrificeLocked,true);
});
test('Presence Lingering Hex preserves only selected copies original expiry and undoes both counters and split statuses',()=>{
 const g=presenceGrave('lingering-hex',1);g.state.pokemonRecords[1].name='Abra';g.state.lingeringStatuses.push({id:'curse',type:'curse-toxic-orb',isCurse:true,status:'active',series:'Kanto',gym:3,durationGyms:1,expiresAtSeries:'Kanto',expiresAtGym:4,applicationScope:'globalSpecies',speciesName:'Abra',targetPokemonName:'Abra'});
 const r=commands.execute(g,'actor',{command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['curse'],requestId:'extend',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);const event=r.game.state.interactionEvents.find(e=>e.payload?.presencePending),done=require('../class-presence-choice').execute(r.game,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['two'],requestId:'protect',expectedVersion:r.game.version},'later');assert.equal(done.ok,true,done.error);
 const statuses=done.game.state.lingeringStatuses;assert.equal(statuses.find(s=>s.id==='curse').expiresAtGym,5);assert.deepEqual(statuses.find(s=>s.id==='curse').excludedRosterInstanceIds,['two']);assert.equal(statuses.find(s=>s.id!=='curse').expiresAtGym,4);assert.equal(done.game.state.classStateByPlayerId.b.presence,1);
 const d=done.game.undoFoundation.decisions.at(-1);require('../graveyard-rite-resolution').reverse(done.game,d);assert.equal(done.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(done.game.state.lingeringStatuses,g.state.lingeringStatuses);
});
test('Direct Rite resolves Guardian first, then optional Presence, without consuming either early',()=>{
 const g=presenceGrave();g.state.lingeringStatuses=[G.apply({...g.state,gym:2},{id:'combined',playerId:'b'},'award').effect];const r=commands.execute(g,'actor',{command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['one','two'],requestId:'rite',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);const event=r.game.state.interactionEvents[0];assert.ok(event.payload.guardianPending);
 const staged=choice.execute(r.game,'bob',{playerId:'b',activityId:event.id,pokemonIds:['one'],requestId:'guardian',expectedVersion:r.game.version},'later');assert.equal(staged.ok,true,staged.error);assert.deepEqual(staged.game.state.interactionEvents[0].payload.presencePending.pokemonIds,['two']);assert.equal(G.available(staged.game.state,'b').length,1);assert.equal(staged.game.state.classStateByPlayerId.b.presence,2);
 const done=require('../class-presence-choice').execute(staged.game,'bob',{playerId:'b',activityId:event.id,pokemonIds:[],protect:false,requestId:'keep',expectedVersion:staged.game.version},'later');assert.equal(done.ok,true,done.error);assert.equal(G.available(done.game.state,'b').length,0);assert.equal(done.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(done.game.state.lingeringStatuses.filter(s=>s.type==='graveyard-item-burial').map(s=>s.targetPokemonId),['two']);
});
test('Resumed Restrict Rite pays unprotected Rich Kid once and correction restores both compensation and Presence',()=>{
 const g=presenceGrave('restrict-rite');g.state.players.push({id:'rich',name:'Rich',trainerClass:'Rich Kid',trainerClassInstanceId:'rich-class',balance:1000,inventory:[]});g.state.pokemonRecords[1].trainerId='rich';g.state.classStateByPlayerId.rich={className:'Rich Kid',instanceId:'rich-class'};
 const r=commands.execute(g,'actor',{command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['one','two'],requestId:'rite',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);const event=r.game.state.interactionEvents[0],api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,pokemonIds:['one'],protect:true,requestId:'protect',expectedVersion:r.game.version},done=api.execute(r.game,'bob',body,'later');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.players.find(p=>p.id==='rich').balance,2000);assert.equal(api.execute(done.game,'bob',body).duplicate,true);assert.equal(g.state.players.find(p=>p.id==='rich').balance,1000);
 const d=done.game.undoFoundation.decisions.at(-1);assert.equal(require('../graveyard-rite-resolution').reason(done.game,d),'');require('../graveyard-rite-resolution').reverse(done.game,d);assert.equal(done.game.state.players.find(p=>p.id==='rich').balance,1000);assert.equal(done.game.state.classStateByPlayerId.b.presence,2);
});
test('Direct Graveyard multi-target choice persists and protects one recipient; undo restores usage',()=>{
 const g=graveReady(),c={command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['one','two'],requestId:'rite',expectedVersion:g.version};const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game)),event=saved.state.interactionEvents.find(e=>e.sourceType==='guardian-choice');assert.ok(event);assert.equal(saved.state.lingeringStatuses.length,1);
 const ch={playerId:'b',activityId:event.id,pokemonIds:['two'],requestId:'choose',expectedVersion:saved.version};assert.equal(choice.execute(saved,'actor',ch).ok,false);const done=choice.execute(saved,'bob',ch,'later');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.interactionEvents.find(e=>e.id===event.id).status,'resolved');assert.deepEqual(done.game.state.lingeringStatuses.filter(s=>s.type==='graveyard-item-burial').map(s=>s.targetPokemonId),['one']);assert.equal(G.available(done.game.state,'b').length,0);
 const d=done.game.undoFoundation.decisions.at(-1),u=require('../undo-commands').execute(done.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:done.game.version},'undo');assert.equal(u.ok,true,u.error);assert.equal(G.available(u.game.state,'b').length,1);
});
test('Lingering Hex preserves original expiry for the protected exact copy only',()=>{
 const g=graveReady('lingering-hex',1);g.state.pokemonRecords[1].name='Abra';g.state.lingeringStatuses.push({id:'curse',type:'curse-toxic-orb',isCurse:true,status:'active',series:'Kanto',gym:3,durationGyms:1,expiresAtSeries:'Kanto',expiresAtGym:4,applicationScope:'globalSpecies',speciesName:'Abra',targetPokemonName:'Abra'});
 const r=commands.execute(g,'actor',{command:'resolve-rite',playerId:'a',riteId:'rite',targetIds:['curse'],requestId:'extend',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);const e=r.game.state.interactionEvents[0],done=choice.execute(r.game,'bob',{playerId:'b',activityId:e.id,pokemonIds:['two'],requestId:'select',expectedVersion:r.game.version},'later');assert.equal(done.ok,true,done.error);
 const effects=require('../token-control-effects'),statuses=done.game.state.lingeringStatuses.filter(s=>s.isCurse);assert.equal(statuses.length,2);for(const [id,expected] of [['one',true],['two',false]])assert.equal(statuses.some(s=>effects.statusAffectsPokemon(s,done.game.state.pokemonRecords.find(p=>p.id===id),{series:'Kanto',gym:4,phase:'action'})),expected);
});

const undeclaredFixture=F.undeclaredFixture,passAll=F.passAll;
function surgeFixture(complete = true) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: "surging-strikes", tokenName: "Surging Strikes", targetPokemonIds: ["abra", "second"], targetPokemonId: "abra" });
  Object.assign(spent, { tokenDefinitionId: "surging-strikes", tokenName: "Surging Strikes" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "surging-strikes", name: "Surging Strikes" });
  Object.assign(game.state.pokemonRecords[0], { name: "Charizard", currentSpecies: "Charizard", buffs: ["Native Ribbon"] });
  game.state.pokemonRecords.push({ id: "second", name: "Sylveon", trainerId: "a", status: "Active", rosterType: "Active", buffs: ["Native Ribbon"] });
  game.latestCompletedBattleTargets = { series: "Kanto", gym: 1, previewRequestId: "prior", pokemonIds: ["abra", "second"] };
  require("../surging-strikes-runtime.js").bind(game, event);
  return complete ? passAll(game) : game;
}

function knockFixture(kind='item',guess=kind==='item'?'Leftovers':'Fire Blast') {
 const game=undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(event.payload,{tokenId:'knock-off-curse',tokenName:'Knock Off',targetPokemonId:'one',targetPlayerId:'b',speciesName:'Gible',choiceKind:kind,moveName:guess});
 Object.assign(spent,{tokenDefinitionId:'knock-off',tokenName:'Knock Off'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'knock-off',name:'Knock Off'});
 game.state.pokemonRecords=[{id:'one',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'}];
 game.state.players[1].inventory.push({id:'held',name:'Leftovers',type:'ITEM'},{id:'tm',name:'TM: Fire Blast',moveName:'Fire Blast',type:'TM'});
 game.state.teambuilder={activeBuildByPlayerId:{b:'draft'},buildsByPlayerId:{b:[{id:'draft',playerId:'b',series:'Kanto',gym:1,slots:[{pokemonRecordId:'one',item:'Leftovers',itemInventoryItemId:'held',moves:['Fire Blast'],moveProvenance:[{moveName:'Fire Blast',source:'tm',inventoryRecordId:'tm'}]}]}]}};
 return game;
}

function incinerateFixture() {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: 'incinerate', tokenName: 'Incinerate', speciesName: '',
    resourceSelections: [{ playerId: 'b', resourceId: 'b-item' }, { playerId: 'c', resourceId: 'c-tm' }] });
  Object.assign(consumption, { tokenDefinitionId: 'incinerate', tokenName: 'Incinerate' });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: 'incinerate', name: 'Incinerate' });
  game.state.players[1].inventory.push({ id: 'b-item', name: 'Leftovers', type: 'ITEM', custom: 'preserve' });
  game.state.players[2].inventory.push({ id: 'c-tm', name: 'Recover', type: 'TM', moveName: 'Recover' });
  return game;
}


test('Surging Strikes chooses one recipient before any RNG, then rolls only the other',()=>{
 const g=surgeFixture(false);g.state.pokemonRecords[1].trainerId='b';g.state.players[1].siteUserId='bob';grant(g);const r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'guardianChoice');assert.equal(Object.keys(r.game.surgingStrikesRolls||{}).length,0);const done=choose(r.game,'second');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.pokemonRecords.find(p=>p.id==='second').name,'Sylveon');assert.equal(Object.keys(done.game.surgingStrikesRolls).length,1);assert.equal(G.available(done.game.state,'b').length,0);
});
for(const kind of ['item','tm'])test('Knock Off '+kind+' protects exact recipient resources; misses preserve Guardian',()=>{
 const g=grant(knockFixture(kind)),r=allocate(g,[g.state.interactionEvents[0].payload.targetPokemonId]);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'negated');assert.deepEqual(r.game.state.players[1].inventory,g.state.players[1].inventory);assert.equal(G.available(r.game.state,'b').length,0);const miss=resolve(grant(knockFixture(kind,'Wrong guess')));assert.equal(miss.ok,true,miss.error);assert.equal(G.available(miss.game.state,'b').length,1);
});
test('Incinerate protects the affected Trainer only; Safeguard prevents unnecessary Guardian use',()=>{
 const g=grant(incinerateFixture()),r=allocate(g,['b']);assert.equal(r.ok,true,r.error);assert.ok(r.game.state.players[1].inventory.some(i=>i.id==='b-item'));assert.ok(!r.game.state.players[2].inventory.some(i=>i.id==='c-tm'));assert.equal(G.available(r.game.state,'b').length,0);const protectedGame=grant(incinerateFixture());require('../token-control-effects').resolveSafeguard(protectedGame.state,{targetPlayerId:'b',sourcePlayerId:'b'},{series:'Kanto',gym:1,makeId:()=> 'safe'});const safe=resolve(protectedGame);assert.equal(safe.ok,true,safe.error);assert.equal(G.available(safe.game.state,'b').length,1);
});
for(const token of ['haze-curse','devolve-token'])test(token+' leaves unprotected species copies affected',()=>{
 const g=setup(token);g.state.pokemonRecords[0].name='Kadabra';g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'copy'});Object.assign(g.state.interactionEvents[0].payload,{speciesName:'Kadabra',targetPokemonIds:['abra'],selectedRosterInstanceIds:['abra']});const r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'guardianChoice');const done=choose(r.game,'copy');assert.equal(done.ok,true,done.error);assert.equal(G.available(done.game.state,'b').length,0);const statuses=done.game.state.lingeringStatuses.filter(s=>s.type==='curse-haze'||s.type==='curse-devolve');assert.ok(statuses.length);assert.ok(statuses.every(s=>s.excludedRosterInstanceIds.includes('copy')));
});

const runtime=require('../temporary-action-runtime');
test('Repo Office retains the protected resource and restores Guardian through undo',()=>{
 const g=swapFixture('repo-office');g.state.players.push({id:'b',name:'B',siteUserId:'bob',inventory:[{id:'resource',name:'Reroll Token',type:'TOKEN'}]});g.state.lingeringStatuses=[G.apply({...g.state,gym:2},{id:'repo',playerId:'b'},'award').effect];
 const c={...command(g),ownerId:'b',inventoryId:'resource'},api=require('../temporary-action-commands'),r=api.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);r.game=require('./choose-defensive-resource')(r.game);assert.equal(r.game.state.players[1].inventory.length,1);assert.equal(G.available(r.game.state,'b').length,0);
 const d=r.game.undoFoundation.decisions.at(-1),u=require('../undo-commands').execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:r.game.version},'later');assert.equal(u.ok,true,u.error);assert.equal(G.available(u.game.state,'b').length,1);
});
for(const robbery of [0,1])test('Graveyard resource prevention and undo, robbery '+robbery,()=>{
 const g=graveReady();Object.assign(g.state.actionServiceSessions[0],{rites:[],destroyValue:6000,robberyRemaining:robbery});g.state.players[1].inventory=[{id:'token',name:'Reroll Token',type:'TOKEN',tokenValue:1500}];
 const c={command:'remove-token',playerId:'a',ownerId:'b',tokenId:'token',requestId:'remove',expectedVersion:g.version},pending=commands.execute(g,'actor',c,'now'),r=choice.execute(pending.game,'bob',{playerId:'b',activityId:pending.game.state.liveTable.currentPendingEventId,pokemonIds:['b'],requestId:'guardian',expectedVersion:pending.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].inventory.length,1);assert.equal(G.available(r.game.state,'b').length,0);assert.equal(r.game.state.actionServiceSessions[0].spentValue,1500);
 const d=r.game.undoFoundation.decisions.at(-1),u=require('../undo-commands').execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:r.game.version},'later');assert.equal(u.ok,true,u.error);assert.equal(G.available(u.game.state,'b').length,1);
});
function swapFixture(type = 'black-market') {
  const game = {id:'temp',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,phaseState:{phase:'action'},players:[{id:'a',name:'A',siteUserId:'actor',balance:10000,inventory:[]}],log:[],globalPokemonRules:{mew:{name:'Mew',status:'Banned'}}}};
  const s = game.state; s.currentPhase = 'action';
  const gym = timing.actionGymState(s,{create:true});
  gym.turnOrderPlayerIds = ['a']; gym.destinationCommit = {id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:type,serviceId:type+'-visit',actionNumber:1};
  runtime.grant(s,{id:'grant',playerId:'a',type,sourceId:'reward',startsAtGym:3,now:'now'});
  return game;
}
const command = (g,speciesName='') => ({command:'visit',playerId:'a',grantId:'grant',speciesName,requestId:'request',expectedVersion:g.version});


test('Swap Meet prevention is atomic, retains costs, persists and undoes once',()=>{
 const g=swapFixture('swap-meet');g.state.players.push({id:'b',name:'B',siteUserId:'bob',inventory:[]});g.state.pokemonRecords=[{id:'own',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},{id:'rival',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}];
 g.state.lingeringStatuses=[G.apply({...g.state,gym:2},{id:'swap-policy',playerId:'b'},'award').effect];
 const c={...command(g),pokemonId:'own',targetPokemonId:'rival'},commands=require('../temporary-action-commands');const r=commands.execute(g,'actor',c,'now',{random:()=>.9});assert.equal(r.ok,true,r.error);r.game=require('./choose-defensive-resource')(r.game);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(r.game.state.players[0].balance,6000);assert.equal(G.available(r.game.state,'b').length,0);assert.equal(commands.execute(r.game,'actor',c,'retry').duplicate,true);
 const saved=JSON.parse(JSON.stringify(r.game)),d=saved.undoFoundation.decisions.at(-1);const u=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo-swap',expectedVersion:saved.version},'undo');assert.equal(u.ok,true,u.error);assert.equal(G.available(u.game.state,'b').length,1);assert.equal(u.game.state.players[0].balance,10000);
});

const purge=require('../referee-purge');
function purgeFixture(){
 const game=require('./referee-response-fixture').undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
 Object.assign(event.payload,{tokenId:'purge-curse',effectContractId:'purge-curse',tokenName:'Purge Curse',responsesAllowed:false,targetPokemonId:'',speciesName:'',targetPlayerId:'',targetType:'table',targetScope:'tableWide'});
 Object.assign(spent,{tokenDefinitionId:'purge-curse',tokenName:'Purge Curse'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'purge-curse',name:'Purge Curse'});
 game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
 return game;
}
function declare(game=purgeFixture()) {return require('../referee-auto-resolution').advance(game,'root','2026-11-17T20:00:00Z');}
function purgeCompleted(){
 const declared=declare();assert.equal(declared.waiting,'',declared.error);const g=declared.game;
 // Reuse only the purgeCompleted team purgeFixture, then retain the actual Purge receipt.
 require('./revenge-test-fixture').prepare(g,'a','b');
 g.state.phaseState['Kanto:G1']={currentPhase:'battle-results'};
 return g;
}

test('Purge bypasses Guardian without consuming it',()=>{const g=grant(purgeCompleted());const before=structuredClone(g.state.lingeringStatuses.find(s=>s.type==='victory-road-guardian-angel'));purge.settle(g,{},'now');assert.equal(g.state.pokemonRecords.filter(p=>p.trainerId==='b'&&p.status==='Released').length,6);assert.deepEqual(g.state.lingeringStatuses.find(s=>s.id===before.id),before);});
