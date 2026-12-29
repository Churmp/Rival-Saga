'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),effects=require('../token-control-effects');
function fixture(){return {series:'Kanto',gym:1,players:[{id:'a',trainerClass:'Veteran',trainerClassInstanceId:'v'},{id:'b'}],classStateByPlayerId:{a:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'friend',bestFriendEvGrowth:0}},pokemonRecords:[{id:'friend',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},{id:'other',name:'Pikachu',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[]};}
for(const type of ['ban','restrict','steal','common-candy','clear-smog','wicked-blow','surging-strikes','arena-trap','revenge','forced-release','forced-trade','knock-off-curse','haze-curse','devolve-curse','imprison-curse','badge-hex','move-seal','ability-seal','item-burial'])test('Best Friend intercepts '+type+' without protecting other copies or consuming Substitute',()=>{
 const s=fixture();s.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'friend',series:'Kanto',gym:1,payload:{blocksNextAffectingEffect:true}});
 const result=effects.interceptEffectWithSubstitute(s,{effectType:type,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:['friend','other'],affectedRosterInstanceIds:['friend','other'],sourceEffectId:'hit',sourcePlayerId:'b'},{series:'Kanto',gym:1});assert.ok(result.excludedRosterInstanceIds.includes('friend'));assert.equal(result.excludedRosterInstanceIds.includes('other'),false);assert.equal(s.lingeringStatuses[0].status,'active');
});
test('Best Friend protection follows exact ownership and Veteran tenure; beneficial grants stay available',()=>{
 const s=fixture(),p=s.pokemonRecords[0];assert.equal(effects.pokemonHasVeteranProtection(s,p),true);s.players[0].trainerClassInstanceId='new';assert.equal(effects.pokemonHasVeteranProtection(s,p),false);s.players[0].trainerClassInstanceId='v';p.trainerId='b';assert.equal(effects.pokemonHasVeteranProtection(s,p),false);
 for(const type of ['rare-candy','rage-candy-bar','substitute','unban'])assert.equal(effects.veteranBlocksEffect({effectType:type}),false);
});
test('Best Friend lock eligibility respects legacy Ban records and ends with the Class tenure',()=>{
 const s=fixture(),rules=require('../server-team-rules');
 for(const p of s.pokemonRecords)p.ruleStatus='Banned';
 assert.equal(rules.pokemonAvailableForLock(s,s.pokemonRecords[0],{}),true);
 assert.equal(rules.pokemonAvailableForLock(s,s.pokemonRecords[1],{}),false);
 s.players[0].trainerClass='Youngster';
 assert.equal(rules.pokemonAvailableForLock(s,s.pokemonRecords[0],{}),false);
});

test('Best Friend ignores structured Ban and Restrict while another copy stays affected',()=>{
 const s=fixture();s.lingeringStatuses=[{id:'ban',type:'ban',status:'active',series:'Kanto',gym:1,applicationScope:'globalSpecies',speciesId:'pikachu',targetPokemonName:'Pikachu'},{id:'restrict',type:'restrict',status:'active',series:'Kanto',gym:1,applicationScope:'globalSpecies',speciesId:'pikachu',targetPokemonName:'Pikachu'}];
 assert.equal(effects.battleLegality(s,s.pokemonRecords[0],'Pikachu',{series:'Kanto',gym:1}).legal,true);assert.equal(effects.battleLegality(s,s.pokemonRecords[1],'Pikachu',{series:'Kanto',gym:1}).legal,false);
});

for(const token of ['restrict-token','extra-ban-token','common-candy','clear-smog','steal-token','arena-trap','inverse-candy','silencing-curse','imprison-curse','toxic-curse','iron-ball-curse','flame-curse','haze-curse','devolve-token'])test('Best Friend actual '+token+' resolution, reload and source undo',()=>{
 const f=require('./referee-response-fixture'),root=require('../referee-resolution-command');let g=f.undeclaredFixture();
 Object.assign(g.state.players[1],{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'abra'}};
 if(token==='devolve-token'){g.state.pokemonRecords[0].name='Gabite';g.state.interactionEvents[0].payload.speciesName='Gabite';}
 g.state.pokemonRecords[0].effectBuffs=[{id:'level',type:'levelBonus',amount:3}];g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords[0]),id:'other',trainerId:'c'});
 Object.assign(g.state.interactionEvents[0].payload,{tokenId:token,tokenName:root.supportedRoots[token],targetPokemonId:'abra',targetPlayerId:'b',selectedRosterInstanceId:'abra',selectedRosterInstanceIds:['abra']});
 const spent=g.state.tokenConsumptions[0];spent.tokenDefinitionId=token;spent.inventoryItem.tokenDefinitionId=token;spent.inventoryItem.name=root.supportedRoots[token];
 g=f.passAll(g);const before=structuredClone(g.state.pokemonRecords[0]),c={requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version};const r=root.apply(g,c);assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(root.apply(saved,c).duplicate,true);assert.deepEqual(saved.state.pokemonRecords[0],before);
 const teamRules=require('../server-team-rules');assert.deepEqual(teamRules.createValidationContext(saved.state).teambuilderRuleContextForPokemon(saved.state.pokemonRecords[0]),teamRules.createValidationContext(g.state).teambuilderRuleContextForPokemon(before));
 assert.equal(effects.battleLegality(saved.state,saved.state.pokemonRecords[0],'Abra',{series:'Kanto',gym:1}).legal,true);
 const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords[0],before);
});

test('Best Friend shared set level caps at 105 across reload and excludes other Pokémon',()=>{
 const s=fixture(),server=require('../server-team-rules'),sets=require('../team-set-rules');
 for(const p of s.pokemonRecords)p.effectBuffs=[{type:'levelBonus',amount:20,duration:'permanent'}];
 const calc=state=>sets.create(server.createValidationContext(state)).teambuilderEffectiveLevelForPokemon;
 assert.equal(calc(s)(s.pokemonRecords[0]),105);assert.equal(calc(s)(s.pokemonRecords[1]),120);
 const saved=JSON.parse(JSON.stringify(s));assert.equal(calc(saved)(saved.pokemonRecords[0]),105);
 s.pokemonRecords[0].effectBuffs[0].amount=3;assert.equal(calc(s)(s.pokemonRecords[0]),103);
 s.players[0].trainerClass='Youngster';s.pokemonRecords[0].effectBuffs[0].amount=20;assert.equal(calc(s)(s.pokemonRecords[0]),120);
});

for(const token of ['wicked-blow','surging-strikes'])test('Best Friend prevents '+token+' transformation through real resolution and undo',()=>{
 const f=require('./referee-response-fixture'),root=require('../referee-resolution-command');let g=f.undeclaredFixture(),event=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];
 Object.assign(g.state.players[1],{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'abra'}};
 Object.assign(g.state.pokemonRecords[0],{name:'Charizard',currentSpecies:'Charizard',effectBuffs:[{id:'growth',type:'levelBonus',amount:3,duration:'permanent'}]});
 Object.assign(event.payload,{tokenId:token,tokenName:root.supportedRoots[token],targetPokemonId:'abra',targetPlayerId:'b'});
 Object.assign(spent,{tokenDefinitionId:token,tokenName:root.supportedRoots[token]});Object.assign(spent.inventoryItem,{tokenDefinitionId:token,name:root.supportedRoots[token]});
 g.latestCompletedBattleTargets={series:'Kanto',gym:1,previewRequestId:'prior',pokemonIds:['abra']};
 if(token==='surging-strikes'){g.state.pokemonRecords.push({id:'second',name:'Sylveon',trainerId:'a',status:'Active',rosterType:'Active'});event.payload.targetPokemonIds=['abra','second'];g.latestCompletedBattleTargets.pokemonIds.push('second');}
 require('../'+token+'-runtime').bind(g,event);g=f.passAll(g);const before=structuredClone(g.state.pokemonRecords),c={requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version};
 const r=root.apply(g,c);assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(root.apply(saved,c).duplicate,true);assert.deepEqual(saved.state.pokemonRecords[0],before[0]);
 if(token==='surging-strikes'){assert.equal(r.resolution.outcomes.find(o=>o.pokemonId==='abra').result,'negated');assert.equal(r.resolution.outcomes.find(o=>o.pokemonId==='second').result,'resolved');assert.match(r.resolution.outcomes[0].reason,/Best Friend/);}
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before);
});
