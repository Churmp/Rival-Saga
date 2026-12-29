'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./referee-response-fixture');
const root=require('../referee-resolution-command'),choice=require('../class-presence-choice'),effects=require('../token-control-effects');
function fixture(token,secondary){
 const g=F.undeclaredFixture(),e=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];
 g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];
 Object.assign(g.state.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 if(secondary){Object.assign(g.state.players[1],{trainerClass:'Sage',trainerClassInstanceId:'sage'});g.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G1'});}
 g.state.pokemonRecords=Array.from({length:5},(_,i)=>({id:'mon'+i,name:'Gabite',trainerId:i<2?'b':'c',status:'Active',rosterType:'Active'}));
 Object.assign(e.payload,{tokenId:token,tokenName:token,targetPokemonId:'mon0',targetPlayerId:'b',speciesName:'Gabite',selectedRosterInstanceIds:['mon0'],...(token==='foresight-curse'?{targetPokemonIds:g.state.pokemonRecords.map(p=>p.id)}:{})});
 g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',e.payload.consumptionRecordId,e.actorPlayerId])}};
 Object.assign(spent,{tokenDefinitionId:token,tokenName:token});Object.assign(spent.inventoryItem,{tokenDefinitionId:token,name:token});return g;
}
function resolve(g){g=F.passAll(structuredClone(g));return root.apply(g,{activityId:'root',promptId:'event:root',playerId:'a',requestId:'resolve',expectedVersion:g.version});}
for(const token of ['haze-curse','devolve-token','foresight-curse'])for(const secondary of [false,true])for(const protect of [false,true])test(token+' Presence exact selection, reload, retry and undo '+secondary+' '+protect,()=>{
 const g=fixture(token,secondary),before=structuredClone(g),staged=resolve(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.deepEqual(g,before);assert.deepEqual(staged.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(staged.game.privateGameplayRecords?.length||0,0);
 const body={activityId:'root',playerId:'b',protect,pokemonIds:protect?['mon0']:[],requestId:'pick',expectedVersion:staged.game.version};assert.equal(choice.execute(staged.game,'host',body).status,403);assert.equal(choice.execute(staged.game,'bob',{...body,protect:true,pokemonIds:['mon4']}).status,409);
 const r=choice.execute(JSON.parse(JSON.stringify(staged.game)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(choice.execute(r.game,'bob',body).duplicate,true);
 const state=r.game.state,counter=s=>secondary?s.doubleMajor.byPlayerId.b:s.classStateByPlayerId.b;assert.equal(counter(state).presence,protect?1:2);
 if(token==='foresight-curse'){const marker=r.game.privateGameplayRecords.find(p=>p.kind==='foresight-marker');assert.equal(marker.excludedRosterInstanceIds.includes('mon0'),protect);assert.equal(marker.excludedRosterInstanceIds.includes('mon1'),false);assert.equal(state.privateEffectRecords,undefined);assert.equal(JSON.stringify(r.resolution).includes('foresight-marker'),false);}
 else if(token==='devolve-token'){assert.equal(Boolean(state.pokemonRecords[0].temporarySpeciesOverlay),!protect);assert.equal(state.pokemonRecords[1].temporarySpeciesOverlay.speciesName,'Gible');}
 else {const status=state.lingeringStatuses.find(s=>s.type==='curse-haze');assert.equal(effects.statusAffectsPokemon(status,state.pokemonRecords[0]),!protect);assert.equal(effects.statusAffectsPokemon(status,state.pokemonRecords[1]),true);}
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,staged.game.state.pokemonRecords);assert.equal(counter(saved.state).presence,2);assert.equal(saved.privateGameplayRecords?.length||0,0);
});
module.exports={fixture,resolve};

test('Presence-protected Foresight targets stay excluded at authoritative Team Preview and host cannot read reveals',()=>{
 const staged=resolve(fixture('foresight-curse',false));const r=choice.execute(staged.game,'bob',{activityId:'root',playerId:'b',protect:true,pokemonIds:['mon0'],requestId:'protect',expectedVersion:staged.game.version});assert.equal(r.ok,true,r.error);
 const g=JSON.parse(JSON.stringify(r.game)),gym='Kanto:G1';Object.assign(g.state.players[0],{siteUserId:'alice'});g.members.push({userId:'alice',role:'player'});
 g.state.phaseState={[gym]:{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}};g.serverLockedTeams={[gym]:['b','c']};g.state.battleTeams={[gym]:Object.fromEntries(['b','c'].map(id=>[id,{locked:true,lockedSlots:g.state.pokemonRecords.filter(p=>p.trainerId===id).map(p=>({pokemonRecordId:p.id,selectedBattleSpecies:p.name,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}))}]))};
 const api=require('../foresight-private');const revealed=api.settlePreview(g,'preview');assert.equal(revealed.ok,true,revealed.error);const reports=api.project(g,'alice');assert.equal(reports.length,1);assert.deepEqual(reports[0].targets.map(t=>t.pokemonRecordId),['mon1','mon2','mon3','mon4']);assert.deepEqual(api.project(g,'host'),[]);assert.deepEqual(api.project(g,'bob'),[]);assert.equal(api.settlePreview(g,'retry').count,0);
 const d=g.undoFoundation.decisions.at(-1);assert.match(require('../referee-resolution-undo').reason(g,d),/dependent|private/i);
});
for(const token of ['haze-curse','devolve-token','foresight-curse'])test(token+' excludes Substitute and Guardian protected copies before offering Presence',()=>{
 const g=fixture(token,false);g.state.gym=2;g.state.classStateByPlayerId.b.presenceGymKey='Kanto:G2';g.state.interactionEvents[0].gym=2;g.state.tokenConsumptions[0].gym=2;
 effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'mon0',targetPokemonIds:['mon0']},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 g.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const result=resolve(g);assert.equal(result.ok,true,result.error);assert.notEqual(result.resolution.result,'presenceChoice');assert.equal(result.game.state.classStateByPlayerId.b.presence,2);
});
